'use strict';

/**
 * Вьюпорт карты: камера (зум/пан), сетка, спрайты и курсор кисти.
 */
(() => {
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  class MapView {
    constructor(canvas, stage) {
      this.canvas = canvas;
      this.stage = stage;
      this.ctx = canvas.getContext('2d');
      this.dpr = window.devicePixelRatio || 1;
      this.zoom = 1;
      this.cx = 0;
      this.cy = 0;
      this.vw = 0;
      this.vh = 0;

      // Кэш тайлов: карта рисуется кусками 256×256 на своём уровне детализации,
      // поэтому память и время кадра не зависят от размера карты.
      this.TILE = 256;
      this.tiles = new Map();
      this.tileBudget = 140;
      this.renderedTiles = 0;
      this.lastTileMs = 0;

      // Спрайты на отдалённой камере копятся в тайлы: рисуем их один раз,
      // а не каждый кадр (как и тайлы карты).
      this.spriteTiles = new Map();
      this.spriteTileBudget = 160;
      this.stats = { drawn: 0, culled: 0, tiles: 0, mode: 'sprites' };

      // Цвета сцены приходят из темы интерфейса: фон, сетка, линии.
      this.ui = {
        stage1: '#141922',
        stage2: '#0a0c10',
        grid: 'rgba(255, 255, 255, 0.055)',
        gridMajor: 'rgba(255, 255, 255, 0.09)'
      };

      this.resize();
    }

    setUiTheme(ui) {
      if (!ui) return;
      Object.assign(this.ui, ui);
    }

    resetTiles() {
      this.tiles.clear();
      this.spriteTiles.clear();
      if (this.queue) this.queue.length = 0;
      if (this.queued) this.queued.clear();
      this.clearScratch();
    }

    /** Черновой слой: во время мазка рисуем только задетый прямоугольник. */
    clearScratch() {
      if (!this.scratch) return;
      const sctx = this.scratch.getContext('2d');
      sctx.clearRect(0, 0, this.scratch.width, this.scratch.height);
      this.scratchDirty = false;
    }

    paintScratch(doc, worldRect) {
      if (!this.scratch || this.scratch.width !== this.vw || this.scratch.height !== this.vh) {
        this.scratch = document.createElement('canvas');
        this.scratch.width = this.vw;
        this.scratch.height = this.vh;
      }
      const p0 = this.worldToScreen(worldRect.x0, worldRect.y0);
      const p1 = this.worldToScreen(worldRect.x1, worldRect.y1);
      const sx = Math.max(0, Math.floor(p0.x) - 1);
      const sy = Math.max(0, Math.floor(p0.y) - 1);
      const w = Math.min(this.vw - sx, Math.ceil(p1.x) - sx + 2);
      const h = Math.min(this.vh - sy, Math.ceil(p1.y) - sy + 2);
      if (w <= 0 || h <= 0) return;

      const stride = 1 / this.zoom;
      const origin = this.screenToWorld(sx, sy);
      const img = this.ctx.createImageData(w, h);
      doc.renderInto(img, w, h, origin.x, origin.y, stride);
      const sctx = this.scratch.getContext('2d');
      sctx.putImageData(img, sx, sy);
      this.scratchDirty = true;
    }

    /** Сбросить тайлы, пересекающиеся с мировым прямоугольником. */
    invalidateRect(rect) {
      if (!rect || !this.tiles.size) return;
      for (let mip = 0; mip <= 6; mip++) {
        const tileWorld = this.TILE * (1 << mip);
        const tx0 = Math.floor(rect.x0 / tileWorld);
        const tx1 = Math.floor((rect.x1 - 0.001) / tileWorld);
        const ty0 = Math.floor(rect.y0 / tileWorld);
        const ty1 = Math.floor((rect.y1 - 0.001) / tileWorld);
        for (let ty = ty0; ty <= ty1; ty++) {
          for (let tx = tx0; tx <= tx1; tx++) this.tiles.delete(`${mip}:${tx}:${ty}`);
        }
      }
    }

    #tile(doc, tx, ty, mip) {
      const key = `${mip}:${tx}:${ty}`;
      let canvas = this.tiles.get(key);
      if (canvas) {
        this.tiles.delete(key);
        this.tiles.set(key, canvas);
        return canvas;
      }

      const t0 = performance.now();
      const size = this.TILE;
      const stride = 1 << mip;
      const tileWorld = size * stride;
      canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const tctx = canvas.getContext('2d');
      const img = tctx.createImageData(size, size);
      doc.renderInto(img, size, size, tx * tileWorld, ty * tileWorld, stride);
      tctx.putImageData(img, 0, 0);
      this.lastTileMs = performance.now() - t0;
      this.renderedTiles++;

      this.tiles.set(key, canvas);
      while (this.tiles.size > this.tileBudget) {
        const oldest = this.tiles.keys().next().value;
        this.tiles.delete(oldest);
      }
      return canvas;
    }

    /** Тайл из ближайшего готового уровня — чтобы зум не ждал полной отрисовки. */
    #fallbackTile(tx, ty, mip) {
      for (let d = 1; d <= 4; d++) {
        for (const m of [mip - d, mip + d]) {
          if (m < 0 || m > 6) continue;
          const scale = 1 << Math.abs(m - mip);
          const fx = m < mip ? tx * scale : Math.floor(tx / scale);
          const fy = m < mip ? ty * scale : Math.floor(ty / scale);
          const c = this.tiles.get(`${m}:${fx}:${fy}`);
          if (c) return { canvas: c, mip: m, fx, fy };
        }
      }
      return null;
    }

    /** Доотрисовать очередь тайлов в пределах бюджета кадра. */
    pump(doc, budgetMs = 12) {
      if (!this.queue || !this.queue.length) return false;
      const started = performance.now();
      const queued = this.queued || (this.queued = new Set());
      while (this.queue.length && performance.now() - started < budgetMs) {
        const job = this.queue.shift();
        queued.delete(job.key);
        this.#tile(doc, job.tx, job.ty, job.mip);
      }
      return this.queue.length > 0;
    }

    /**
     * Синхронно перерисовать тайлы под прямоугольником (для мазка кистью).
     * fast=true — рисуем на уровень детализации ниже: вчетверо дешевле,
     * а полный тайл догрузится после отпускания кисти.
     */
    renderNow(doc, rect, fast = false) {
      const zoom = this.zoom;
      let mip = Math.floor(Math.log2(1 / zoom));
      mip = Math.max(0, Math.min(6, mip));
      const useMip = fast ? Math.min(6, mip + 1) : mip;
      const tileWorld = this.TILE * (1 << useMip);
      const tx0 = Math.floor(rect.x0 / tileWorld);
      const tx1 = Math.floor(rect.x1 / tileWorld);
      const ty0 = Math.floor(rect.y0 / tileWorld);
      const ty1 = Math.floor(rect.y1 / tileWorld);
      for (let ty = ty0; ty <= ty1; ty++) {
        for (let tx = tx0; tx <= tx1; tx++) this.#tile(doc, tx, ty, useMip);
      }
    }

    #drawMap(ctx, doc, zoom) {
      const TILE = this.TILE;
      let mip = Math.floor(Math.log2(1 / zoom));
      mip = Math.max(0, Math.min(6, mip));
      const stride = 1 << mip;
      const tileWorld = TILE * stride;

      const tl = this.screenToWorld(0, 0);
      const br = this.screenToWorld(this.vw, this.vh);
      const x0 = Math.max(0, Math.floor(tl.x / tileWorld));
      const x1 = Math.min(Math.ceil(doc.w / tileWorld) - 1, Math.floor(br.x / tileWorld));
      const y0 = Math.max(0, Math.floor(tl.y / tileWorld));
      const y1 = Math.min(Math.ceil(doc.h / tileWorld) - 1, Math.floor(br.y / tileWorld));
      if (x1 < x0 || y1 < y0) return;

      const bleed = 0.5 / zoom; // перекрытие в мировых пикселях, чтобы не было швов
      this.queue = this.queue || [];
      const queued = this.queued || (this.queued = new Set());
      for (let ty = y0; ty <= y1; ty++) {
        for (let tx = x0; tx <= x1; tx++) {
          const key = `${mip}:${tx}:${ty}`;
          const wx = tx * tileWorld;
          const wy = ty * tileWorld;
          const ww = Math.min(tileWorld, doc.w - wx);
          const wh = Math.min(tileWorld, doc.h - wy);

          const cached = this.tiles.get(key);
          if (cached) {
            ctx.drawImage(cached, 0, 0, Math.ceil(ww / stride), Math.ceil(wh / stride), wx, wy, ww + bleed, wh + bleed);
            continue;
          }

          // нет готового тайла — рисуем увеличенный кусок соседнего уровня,
          // а полный тайл ставим в очередь (карта «доотрисовывается» кадрами)
          const fb = this.#fallbackTile(tx, ty, mip);
          if (fb) {
            const fbStride = 1 << fb.mip;
            const fbTileWorld = TILE * fbStride;
            const sx = (wx - fb.fx * fbTileWorld) / fbStride;
            const sy = (wy - fb.fy * fbTileWorld) / fbStride;
            const sw = ww / fbStride;
            const sh = wh / fbStride;
            if (sw > 0 && sh > 0 && sx >= 0 && sy >= 0 && sx + sw <= TILE + 0.5 && sy + sh <= TILE + 0.5) {
              ctx.drawImage(fb.canvas, sx, sy, sw, sh, wx, wy, ww + bleed, wh + bleed);
            }
          } else {
            // совсем нет данных — закрываем дырку цветом моря, чтобы не было чёрных квадратов
            const sea = (doc.colors && doc.colors.seaDeep) || [70, 110, 130];
            ctx.fillStyle = `rgb(${sea[0] | 0}, ${sea[1] | 0}, ${sea[2] | 0})`;
            ctx.fillRect(wx, wy, ww + bleed, wh + bleed);
          }

          if (!queued.has(key)) {
            queued.add(key);
            this.queue.push({ mip, tx, ty, key });
          }
        }
      }
    }


    resize() {
      const rect = this.stage.getBoundingClientRect();
      this.dpr = window.devicePixelRatio || 1;
      this.vw = Math.max(1, Math.round(rect.width));
      this.vh = Math.max(1, Math.round(rect.height));
      this.canvas.width = Math.round(this.vw * this.dpr);
      this.canvas.height = Math.round(this.vh * this.dpr);
      this.canvas.style.width = this.vw + 'px';
      this.canvas.style.height = this.vh + 'px';
    }

    fit(doc) {
      const pad = 0.92;
      this.zoom = clamp(Math.min(this.vw / doc.w, this.vh / doc.h) * pad, 0.02, 8);
      this.cx = doc.w / 2;
      this.cy = doc.h / 2;
    }

    centerOn(x, y) {
      this.cx = x;
      this.cy = y;
    }

    zoomAt(sx, sy, factor) {
      const before = this.screenToWorld(sx, sy);
      this.zoom = clamp(this.zoom * factor, 0.02, 12);
      const after = this.screenToWorld(sx, sy);
      this.cx += before.x - after.x;
      this.cy += before.y - after.y;
    }

    panBy(dxScreen, dyScreen) {
      this.cx -= dxScreen / this.zoom;
      this.cy -= dyScreen / this.zoom;
    }

    screenToWorld(sx, sy) {
      return {
        x: (sx - this.vw / 2) / this.zoom + this.cx,
        y: (sy - this.vh / 2) / this.zoom + this.cy
      };
    }

    worldToScreen(wx, wy) {
      return {
        x: (wx - this.cx) * this.zoom + this.vw / 2,
        y: (wy - this.cy) * this.zoom + this.vh / 2
      };
    }

    visibleWorldRect(doc) {
      const tl = this.screenToWorld(0, 0);
      const br = this.screenToWorld(this.vw, this.vh);
      return {
        x0: Math.max(0, Math.floor(tl.x)),
        y0: Math.max(0, Math.floor(tl.y)),
        x1: Math.min(doc.w, Math.ceil(br.x)),
        y1: Math.min(doc.h, Math.ceil(br.y))
      };
    }

    gridStep() {
      let step = 100;
      while (step * this.zoom < 46) step *= 2;
      while (step * this.zoom > 190 && step > 8) step /= 2;
      return step;
    }

    // ------------------------------------------------------------------ draw

    draw(doc, state) {
      const ctx = this.ctx;
      const { vw, vh, dpr, zoom } = this;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, vw, vh);

      // фон рабочей области
      const bg = ctx.createRadialGradient(vw / 2, vh / 2, 40, vw / 2, vh / 2, Math.max(vw, vh) * 0.75);
      bg.addColorStop(0, this.ui.stage1);
      bg.addColorStop(1, this.ui.stage2);
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, vw, vh);

      const A = window.AF && window.AF.Appearance;
      const style = doc.style || {};
      const tearAmp = A ? A.tearAmount(style.ragged, doc.w, doc.h) : 0;
      const seed = doc.seed || 0;

      ctx.save();
      ctx.translate(vw / 2, vh / 2);
      ctx.scale(zoom, zoom);
      ctx.translate(-this.cx, -this.cy);

      // тень листа карты: у рваного листа — по его контуру, а не по прямоугольнику
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.75)';
      ctx.shadowBlur = 28 / zoom;
      ctx.shadowOffsetY = 8 / zoom;
      ctx.fillStyle = '#05070a';
      if (tearAmp > 0 && A) {
        ctx.beginPath();
        A.traceTear(ctx, doc.w, doc.h, tearAmp, seed, 0);
        ctx.fill();
      } else {
        ctx.fillRect(0, 0, doc.w, doc.h);
      }
      ctx.restore();

      // всё содержимое карты — под тем же рваным контуром, что и рендер
      const clipped = tearAmp > 0 && A;
      if (clipped) {
        ctx.save();
        ctx.beginPath();
        A.traceTear(ctx, doc.w, doc.h, tearAmp, seed, 1.5 / zoom);
        ctx.clip();
      }

      ctx.imageSmoothingEnabled = zoom < 3;
      this.#drawMap(ctx, doc, zoom);

      if (state.grid) this.#drawGrid(ctx, doc);
      if (state.showPlates) this.#drawPlates(ctx, doc, zoom);

      // спрайты
      this.#drawSprites(ctx, doc, state.stamps, zoom);

      // рамки выбранных символов
      if (state.selected && state.selected.length) {
        const ids = new Set(state.selected);
        for (const s of state.stamps) {
          if (ids.has(s.id)) this.#drawSelection(ctx, s, zoom);
        }
      }

      // рамка выделения
      if (state.marquee) {
        const m = state.marquee;
        const x = Math.min(m.x0, m.x1);
        const y = Math.min(m.y0, m.y1);
        const w = Math.abs(m.x1 - m.x0);
        const h = Math.abs(m.y1 - m.y0);
        ctx.fillStyle = 'rgba(217, 164, 65, 0.1)';
        ctx.fillRect(x, y, w, h);
        ctx.lineWidth = 1.2 / zoom;
        ctx.setLineDash([6 / zoom, 4 / zoom]);
        ctx.strokeStyle = 'rgba(217, 164, 65, 0.9)';
        ctx.strokeRect(x, y, w, h);
        ctx.setLineDash([]);
      }

      // призрак штампа под курсором
      if (state.ghost && state.ghost.img) {
        const g = state.ghost;
        const w = g.img.width * g.scale;
        const h = g.img.height * g.scale;
        ctx.globalAlpha = 0.55;
        if (g.rot) {
          ctx.save();
          ctx.translate(g.x, g.y);
          ctx.rotate(g.rot);
          ctx.drawImage(g.img, -w / 2, -h / 2, w, h);
          ctx.restore();
        } else {
          ctx.drawImage(g.img, g.x - w / 2, g.y - h / 2, w, h);
        }
        ctx.globalAlpha = 1;
      }

      if (clipped) ctx.restore();

      // рамка листа — по рваному контуру, если он включён
      ctx.save();
      ctx.lineWidth = 1 / zoom;
      ctx.globalAlpha = 0.3;
      ctx.strokeStyle = (doc.palette && doc.palette.frame) || '#dcc8a0';
      ctx.beginPath();
      if (A) A.traceTear(ctx, doc.w, doc.h, tearAmp, seed, 0);
      else ctx.rect(0, 0, doc.w, doc.h);
      ctx.stroke();
      ctx.restore();

      ctx.restore();

      // черновой слой мазка — в экранных координатах, поверх карты
      if (this.scratchDirty && this.scratch) {
        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.drawImage(this.scratch, 0, 0);
        ctx.restore();
      }

      // курсор кисти
      if (state.brush && state.brush.visible) {
        const p = this.worldToScreen(state.brush.x, state.brush.y);
        const r = state.brush.radius * zoom;
        ctx.save();
        ctx.lineWidth = 1;
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.55)';
        ctx.beginPath();
        ctx.arc(p.x, p.y, r + 0.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = state.brush.mode === 'water' ? 'rgba(140, 205, 220, 0.9)' : 'rgba(240, 226, 190, 0.9)';
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.stroke();
        if (r > 12) {
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
          ctx.beginPath();
          ctx.moveTo(p.x - 5, p.y);
          ctx.lineTo(p.x + 5, p.y);
          ctx.moveTo(p.x, p.y - 5);
          ctx.lineTo(p.x, p.y + 5);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    /**
     * Спрайты на карте. На отдалённой камере они рисуются в тайлы —
     * как и сама карта: шесть сотен символов превращаются в один-два блита.
     * Вблизи (зум >= 1) рисуем поштучно, но отсекаем всё за пределами экрана.
     */
    #drawSprites(ctx, doc, stamps, zoom) {
      this.stats = { drawn: 0, culled: 0, tiles: 0, mode: 'sprites' };
      if (!stamps || !stamps.length) return;

      if (zoom < 1 && stamps.length >= 30) {
        this.stats.mode = 'tiles';
        this.#drawSpriteTiles(ctx, doc, stamps, zoom);
        return;
      }

      const tl = this.screenToWorld(0, 0);
      const br = this.screenToWorld(this.vw, this.vh);
      let alpha = 1;
      ctx.globalAlpha = 1;
      for (const s of stamps) {
        if (!s.img) continue;
        const w = s.img.width * s.scale;
        const h = s.img.height * s.scale;
        // повёрнутый спрайт вписан в окружность — по ней и отсекаем невидимое
        const r = Math.hypot(w, h) / 2 + 1;
        if (s.x + r < tl.x || s.x - r > br.x || s.y + r < tl.y || s.y - r > br.y) {
          this.stats.culled++;
          continue;
        }
        if (Math.max(w, h) * zoom < 1.2) {
          this.stats.culled++;
          continue;
        }
        const a = s.alpha == null ? 1 : s.alpha;
        if (a !== alpha) {
          alpha = a;
          ctx.globalAlpha = a;
        }
        this.stats.drawn++;
        if (s.rot) {
          ctx.save();
          ctx.translate(s.x, s.y);
          ctx.rotate(s.rot);
          ctx.drawImage(s.img, -w / 2, -h / 2, w, h);
          ctx.restore();
        } else {
          ctx.drawImage(s.img, s.x - w / 2, s.y - h / 2, w, h);
        }
      }
      if (alpha !== 1) ctx.globalAlpha = 1;
    }

    #drawSpriteTiles(ctx, doc, stamps, zoom) {
      const TILE = this.TILE;
      let mip = Math.floor(Math.log2(1 / zoom));
      mip = Math.max(0, Math.min(6, mip));
      const stride = 1 << mip;
      const tileWorld = TILE * stride;
      const tl = this.screenToWorld(0, 0);
      const br = this.screenToWorld(this.vw, this.vh);
      const x0 = Math.max(0, Math.floor(tl.x / tileWorld));
      const x1 = Math.min(Math.ceil(doc.w / tileWorld) - 1, Math.floor(br.x / tileWorld));
      const y0 = Math.max(0, Math.floor(tl.y / tileWorld));
      const y1 = Math.min(Math.ceil(doc.h / tileWorld) - 1, Math.floor(br.y / tileWorld));
      if (x1 < x0 || y1 < y0) return;
      const bleed = 0.5 / zoom;

      for (let ty = y0; ty <= y1; ty++) {
        for (let tx = x0; tx <= x1; tx++) {
          const wx = tx * tileWorld;
          const wy = ty * tileWorld;
          const ww = Math.min(tileWorld, doc.w - wx);
          const wh = Math.min(tileWorld, doc.h - wy);
          const tile = this.#spriteTile(stamps, tx, ty, mip);
          this.stats.tiles++;
          ctx.drawImage(
            tile,
            0, 0, Math.ceil(ww / stride), Math.ceil(wh / stride),
            wx, wy, ww + bleed, wh + bleed
          );
        }
      }
    }

    #spriteTile(stamps, tx, ty, mip) {
      const key = `${mip}:${tx}:${ty}`;
      let canvas = this.spriteTiles.get(key);
      if (canvas) {
        this.spriteTiles.delete(key);
        this.spriteTiles.set(key, canvas);
        return canvas;
      }

      const size = this.TILE;
      const stride = 1 << mip;
      const tileWorld = size * stride;
      const wx = tx * tileWorld;
      const wy = ty * tileWorld;
      canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const tctx = canvas.getContext('2d');
      tctx.imageSmoothingEnabled = true;
      tctx.imageSmoothingQuality = 'high';

      for (const s of stamps) {
        if (!s.img) continue;
        const w = s.img.width * s.scale;
        const h = s.img.height * s.scale;
        const r = Math.hypot(w, h) / 2;
        if (s.x + r < wx || s.x - r > wx + tileWorld || s.y + r < wy || s.y - r > wy + tileWorld) continue;
        tctx.save();
        tctx.translate((s.x - wx) / stride, (s.y - wy) / stride);
        if (s.rot) tctx.rotate(s.rot);
        tctx.globalAlpha = s.alpha == null ? 1 : s.alpha;
        tctx.drawImage(s.img, -w / (2 * stride), -h / (2 * stride), w / stride, h / stride);
        tctx.restore();
        this.stats.drawn++;
      }

      this.spriteTiles.set(key, canvas);
      while (this.spriteTiles.size > this.spriteTileBudget) {
        this.spriteTiles.delete(this.spriteTiles.keys().next().value);
      }
      return canvas;
    }

    /** Сбросить кэш спрайтовых тайлов: вызывается после любой правки символов. */
    invalidateSprites() {
      this.spriteTiles.clear();
    }

    /** Рамка выделенного символа: повёрнутый прямоугольник с уголками. */
    #drawSelection(ctx, s, zoom) {
      if (!s || !s.img) return;
      const pad = 4 / zoom;
      const w = s.img.width * s.scale + pad * 2;
      const h = s.img.height * s.scale + pad * 2;
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.rot || 0);
      ctx.lineWidth = 1.4 / zoom;
      ctx.setLineDash([7 / zoom, 5 / zoom]);
      ctx.strokeStyle = 'rgba(217, 164, 65, 0.95)';
      ctx.strokeRect(-w / 2, -h / 2, w, h);
      ctx.setLineDash([]);
      const tick = Math.min(w, h) * 0.18;
      ctx.lineWidth = 2.2 / zoom;
      ctx.strokeStyle = 'rgba(240, 200, 120, 1)';
      ctx.beginPath();
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const cx = (sx * w) / 2;
        const cy = (sy * h) / 2;
        ctx.moveTo(cx, cy + (sy > 0 ? -tick : tick));
        ctx.lineTo(cx, cy);
        ctx.lineTo(cx + (sx > 0 ? -tick : tick), cy);
      }
      ctx.stroke();
      ctx.restore();
    }

    #drawGrid(ctx, doc) {
      const step = this.gridStep();
      const vis = this.visibleWorldRect(doc);
      ctx.save();
      ctx.lineWidth = 1 / this.zoom;
      ctx.strokeStyle = this.ui.grid;
      ctx.beginPath();
      const startX = Math.floor(vis.x0 / step) * step;
      const startY = Math.floor(vis.y0 / step) * step;
      for (let x = startX; x <= vis.x1; x += step) {
        ctx.moveTo(x, vis.y0);
        ctx.lineTo(x, vis.y1);
      }
      for (let y = startY; y <= vis.y1; y += step) {
        ctx.moveTo(vis.x0, y);
        ctx.lineTo(vis.x1, y);
      }
      ctx.stroke();

      // крупные линии каждые 5 шагов
      const major = step * 5;
      ctx.strokeStyle = this.ui.gridMajor;
      ctx.beginPath();
      const mx = Math.floor(vis.x0 / major) * major;
      const my = Math.floor(vis.y0 / major) * major;
      for (let x = mx; x <= vis.x1; x += major) {
        ctx.moveTo(x, vis.y0);
        ctx.lineTo(x, vis.y1);
      }
      for (let y = my; y <= vis.y1; y += major) {
        ctx.moveTo(vis.x0, y);
        ctx.lineTo(vis.x1, y);
      }
      ctx.stroke();
      ctx.restore();
    }

    /**
     * Оверлей литосферных плит: границы Вороного, ядра с направлением
     * движения и горячие точки. Рисуется только для просмотра и ничего
     * не меняет в данных.
     */
    #drawPlates(ctx, doc, zoom) {
      const plates = doc.world && doc.world.plates;
      if (!plates || !plates.length) return;
      const hotspots = doc.world.hotspots || [];

      // Ячейка Вороного, обрезанная по листу: полуплоскости «ближе к p,
      // чем к q». Полигонов всего несколько, поэтому это дешевле выборки
      // по пикселям и не зависит от зума.
      const clip = (poly, A, B, C) => {
        const out = [];
        for (let i = 0; i < poly.length; i++) {
          const cur = poly[i];
          const prev = poly[(i + poly.length - 1) % poly.length];
          const fc = A * cur[0] + B * cur[1] - C;
          const fp = A * prev[0] + B * prev[1] - C;
          if (fc <= 0) {
            if (fp > 0) {
              const t = fp / (fp - fc);
              out.push([prev[0] + (cur[0] - prev[0]) * t, prev[1] + (cur[1] - prev[1]) * t]);
            }
            out.push(cur);
          } else if (fp <= 0) {
            const t = fp / (fp - fc);
            out.push([prev[0] + (cur[0] - prev[0]) * t, prev[1] + (cur[1] - prev[1]) * t]);
          }
        }
        return out;
      };

      const cells = [];
      for (const p of plates) {
        let poly = [[0, 0], [doc.w, 0], [doc.w, doc.h], [0, doc.h]];
        for (const q of plates) {
          if (q === p) continue;
          const A = 2 * (q.x - p.x);
          const B = 2 * (q.y - p.y);
          const C = q.x * q.x + q.y * q.y - p.x * p.x - p.y * p.y;
          poly = clip(poly, A, B, C);
          if (!poly.length) break;
        }
        cells.push({ p, poly });
      }

      ctx.save();
      ctx.lineWidth = 1.25 / zoom;
      ctx.strokeStyle = 'rgba(14, 18, 24, 0.55)';
      for (const { p, poly } of cells) {
        if (poly.length < 3) continue;
        ctx.beginPath();
        ctx.moveTo(poly[0][0], poly[0][1]);
        for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i][0], poly[i][1]);
        ctx.closePath();
        ctx.fillStyle = p.c ? 'rgba(224, 138, 60, 0.14)' : 'rgba(63, 143, 216, 0.12)';
        ctx.fill();
        ctx.stroke();
      }

      // ядра плит: цвет — тип, стрелка — движение
      for (const p of plates) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, 4.5 / zoom, 0, Math.PI * 2);
        ctx.fillStyle = p.c ? '#e08a3c' : '#3f8fd8';
        ctx.fill();
        ctx.lineWidth = 1.5 / zoom;
        ctx.strokeStyle = 'rgba(8, 10, 14, 0.9)';
        ctx.stroke();

        const speed = Math.hypot(p.vx, p.vy);
        if (speed > 0.03) {
          const dx = p.vx / speed;
          const dy = p.vy / speed;
          const len = 30 / zoom;
          const ax = p.x + dx * len;
          const ay = p.y + dy * len;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(ax, ay);
          ctx.lineWidth = 1.6 / zoom;
          ctx.strokeStyle = 'rgba(8, 10, 14, 0.9)';
          ctx.stroke();
          const h = 5 / zoom;
          ctx.beginPath();
          ctx.moveTo(ax, ay);
          ctx.lineTo(ax - dx * h - dy * h * 0.6, ay - dy * h + dx * h * 0.6);
          ctx.lineTo(ax - dx * h + dy * h * 0.6, ay - dy * h - dx * h * 0.6);
          ctx.closePath();
          ctx.fillStyle = 'rgba(8, 10, 14, 0.9)';
          ctx.fill();
        }
      }

      // горячие точки
      for (const hs of hotspots) {
        ctx.beginPath();
        ctx.arc(hs.x, hs.y, 6 / zoom, 0, Math.PI * 2);
        ctx.lineWidth = 1.8 / zoom;
        ctx.strokeStyle = '#ff5a36';
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(hs.x, hs.y, 2.2 / zoom, 0, Math.PI * 2);
        ctx.fillStyle = '#ff5a36';
        ctx.fill();
      }
      ctx.restore();
    }
  }

  window.AF = window.AF || {};
  window.AF.MapView = MapView;
})();
