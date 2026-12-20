'use strict';

/**
 * Вьюпорт карты: камера (зум/пан), сетка, спрайты и курсор кисти.
 */
(() => {
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  // Шрифт берётся из общего реестра (js/fonts.js): встроенные OFL-семейства
  // и шрифты, добавленные пользователем. Фолбэк — запасной системный шрифт.
  const labelFont = (label) => {
    const stack = window.AF && window.AF.Fonts
      ? window.AF.Fonts.family(label.font)
      : 'Georgia, "Times New Roman", serif';
    const size = clamp(Number(label.size) || 48, 6, 900);
    const weight = label.bold ? '700 ' : '';
    const style = label.italic ? 'italic ' : '';
    return `${style}${weight}${size}px ${stack}`;
  };

  const labelLines = (label) => String(label.text == null ? '' : label.text).split(/\r?\n/);

  // Размер текста меряется один раз на сочетание «текст + шрифт + размер»:
  // иначе на сотнях надписей measureText считается каждый кадр.
  const labelMetrics = new Map();

  /** Размер блока текста в мировых пикселях: нужен и для отрисовки, и для клика. */
  function measureLabel(ctx, label) {
    const key = `${label.font || ''}|${label.size || 0}|${label.bold ? 1 : 0}|${label.italic ? 1 : 0}|${label.text || ''}`;
    const cached = labelMetrics.get(key);
    if (cached) return cached;
    const size = clamp(Number(label.size) || 48, 6, 900);
    ctx.save();
    ctx.font = labelFont(label);
    let w = 0;
    for (const line of labelLines(label)) {
      const m = ctx.measureText(line || ' ');
      if (m.width > w) w = m.width;
    }
    ctx.restore();
    const lines = Math.max(1, labelLines(label).length);
    const dim = { w: Math.max(1, w), h: lines * size * 1.18, size };
    if (labelMetrics.size > 1500) labelMetrics.clear();
    labelMetrics.set(key, dim);
    return dim;
  }

  /** Надпись в мировых координатах: заливка и, если включено, светлый ободок. */
  function drawLabel(ctx, label, mul = 1) {
    const text = String(label.text == null ? '' : label.text);
    if (!text) return;
    const dim = measureLabel(ctx, label);
    const alpha = (label.alpha == null ? 1 : label.alpha) * mul;
    if (alpha <= 0.001) return;
    ctx.save();
    ctx.translate(label.x || 0, label.y || 0);
    if (label.rot) ctx.rotate(label.rot);
    ctx.font = labelFont(label);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.globalAlpha = alpha;
    const lines = labelLines(label);
    const step = dim.size * 1.18;
    const bones = label.bones || {};
    const boneL = Number(bones.left) || 0;
    const boneM = Number(bones.mid) || 0;
    const boneR = Number(bones.right) || 0;
    const bent = boneL !== 0 || boneM !== 0 || boneR !== 0;

    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;
    const haloWidth = Math.max(2, dim.size * 0.14);
    const haloColor = label.haloColor || 'rgba(255,255,255,0.85)';
    const drawHalo = !!label.halo;
    ctx.fillStyle = label.color || '#2b1d10';

    if (!bent) {
      if (drawHalo) {
        ctx.lineWidth = haloWidth;
        ctx.strokeStyle = haloColor;
        for (let i = 0; i < lines.length; i++) {
          ctx.strokeText(lines[i], 0, (i - (lines.length - 1) / 2) * step);
        }
      }
      for (let i = 0; i < lines.length; i++) {
        ctx.fillText(lines[i], 0, (i - (lines.length - 1) / 2) * step);
      }
      ctx.restore();
      return;
    }

    // «Кости»: три точки на одной квадратичной кривой. Текст кладётся
    // по одной букве вдоль неё, поэтому середина может провиснуть, а края —
    // подняться. X растёт линейно, поэтому буква находится по доле ширины.
    ctx.lineWidth = haloWidth;
    ctx.strokeStyle = haloColor;
    for (let li = 0; li < lines.length; li++) {
      const chars = Array.from(lines[li]);
      if (!chars.length) continue;
      const widths = chars.map((ch) => ctx.measureText(ch).width);
      let total = 0;
      for (const w of widths) total += w;
      if (total <= 0.001) continue;
      const lineY = (li - (lines.length - 1) / 2) * step;
      const p0y = lineY + boneL;
      const p2y = lineY + boneR;
      const midY = lineY + boneM;
      // контрольная точка такова, чтобы B(0.5) = середина кости
      const cy = 2 * midY - (p0y + p2y) / 2;
      let cum = 0;
      for (let i = 0; i < chars.length; i++) {
        const w = widths[i];
        const t = (cum + w / 2) / total;
        const x = -total / 2 + t * total;
        const it = 1 - t;
        const y = it * it * p0y + 2 * it * t * cy + t * t * p2y;
        const dy = 2 * it * (cy - p0y) + 2 * t * (p2y - cy);
        const angle = Math.atan2(dy, total);
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(angle);
        if (drawHalo) ctx.strokeText(chars[i], 0, 0);
        ctx.fillText(chars[i], 0, 0);
        ctx.restore();
        cum += w;
      }
    }
    ctx.restore();
  }

  /** Диапазон, на который кости выходят за обычный прямоугольник текста. */
  function boneRange(label) {
    const b = label.bones || {};
    const left = Number(b.left) || 0;
    const mid = Number(b.mid) || 0;
    const right = Number(b.right) || 0;
    return { left, mid, right, lo: Math.min(0, left, mid, right), hi: Math.max(0, left, mid, right) };
  }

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

      // Черновой слой обязан показывать ТО ЖЕ, что и тайлы, иначе при мазке
      // внутри кисти всплывают реки другого LOD/ширины: тайл рисуется на
      // целочисленном stride (mip), а экран — на 1/zoom. Раньше здесь был
      // stride = 1/zoom, и на зуме 200 % в прямоугольнике кисти появлялись
      // более подробные реки, которых на карте нет. Теперь рендерим на mip-
      // stride и лишь растягиваем результат до экранного прямоугольника.
      const mip = Math.max(0, Math.min(6, Math.floor(Math.log2(1 / this.zoom))));
      const stride = 1 << mip;
      const origin = this.screenToWorld(sx, sy);
      const outW = Math.max(1, Math.ceil((w / this.zoom) / stride));
      const outH = Math.max(1, Math.ceil((h / this.zoom) / stride));
      const img = this.ctx.createImageData(outW, outH);
      doc.renderInto(img, outW, outH, origin.x, origin.y, stride, 1 / this.zoom, this.previewOcean);
      const sctx = this.scratch.getContext('2d');
      if (outW === w && outH === h) {
        sctx.putImageData(img, sx, sy);
      } else {
        if (!this._scratchTile) this._scratchTile = document.createElement('canvas');
        const tmp = this._scratchTile;
        if (tmp.width !== outW || tmp.height !== outH) {
          tmp.width = outW;
          tmp.height = outH;
        }
        tmp.getContext('2d').putImageData(img, 0, 0);
        sctx.imageSmoothingEnabled = true;
        sctx.drawImage(tmp, 0, 0, outW, outH, sx, sy, w, h);
      }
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
      doc.renderInto(img, size, size, tx * tileWorld, ty * tileWorld, stride, 1 / this.zoom, this.previewOcean, this.geoPreview);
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
              // Запасной тайл растянут: билинейное сглаживание размазывало
              // тёмную линию реки с суши на соседние пиксели моря — на зуме
              // это читалось как река в океане, пока не догрузится чёткий
              // тайл. Ближайший сосед даёт ступеньки, зато не переносит цвет
              // через берег.
              const smooth = ctx.imageSmoothingEnabled;
              ctx.imageSmoothingEnabled = false;
              ctx.drawImage(fb.canvas, sx, sy, sw, sh, wx, wy, ww + bleed, wh + bleed);
              ctx.imageSmoothingEnabled = smooth;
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
      // При увеличении тайлы остаются на mip 0, но у атласа появляются
      // местные ветви. Меняем тайлы только при переходе на другой уровень.
      const atlasPixel = state.previewOcean || doc.visibility?.oceanFlow ? window.AF.OceanAtlas.pixelSize(1,1/zoom) : 1;
      if (this.atlasPixel !== undefined && (this.atlasPixel !== atlasPixel || this.previewOcean !== state.previewOcean)) this.resetTiles();
      this.previewOcean = state.previewOcean;
      const geoPreview = state.geology?.preview;
      if (this.geoPreview !== geoPreview) this.resetTiles();
      this.geoPreview = geoPreview;
      this.atlasPixel = atlasPixel;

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

      if (state.workRegion) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(state.workRegion.x0, state.workRegion.y0,
          state.workRegion.x1 - state.workRegion.x0, state.workRegion.y1 - state.workRegion.y0);
        ctx.clip();
      }

      ctx.imageSmoothingEnabled = zoom < 3;
      this.#drawMap(ctx, doc, zoom);
      if (state.seasonOverlay) {
        const cl = doc.climate;
        ctx.save();
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(state.seasonOverlay, 0, 0, doc.w/cl.cell, doc.h/cl.cell, 0, 0, doc.w, doc.h);
        ctx.restore();
      }
      if (state.climateInspection) {
        const cl=doc.climate, rect=this.visibleWorldRect(doc);
        const step=Math.max(1,Math.round(56/(zoom*cl.cell)));
        ctx.save(); ctx.beginPath();
        if (state.climateInspection.wind) {
          for (let y=step*Math.ceil(rect.y0/(step*cl.cell));y<cl.gh && y*cl.cell<rect.y1;y+=step) {
            for (let x=step*Math.ceil(rect.x0/(step*cl.cell));x<cl.gw && x*cl.cell<rect.x1;x+=step) {
              const i=y*cl.gw+x;
              const cx=(x+0.5)*cl.cell, cy=(y+0.5)*cl.cell;
              if (!cl.land[i] || cx>=doc.w || cy>=doc.h || doc.mask[Math.floor(cy)*doc.w+Math.floor(cx)]<128) continue;
              const wind=window.AF.Climate.windAt(cl,i,state.climateInspection.month);
              const speed=Math.hypot(wind.x,wind.y);
              if (speed<0.025) continue;
              const u=wind.x/speed/zoom, v=wind.y/speed/zoom;
              ctx.moveTo(cx-8*u,cy-8*v); ctx.lineTo(cx+8*u,cy+8*v);
              ctx.lineTo(cx+3*u+3*v,cy+3*v-3*u); ctx.moveTo(cx+8*u,cy+8*v);
              ctx.lineTo(cx+3*u-3*v,cy+3*v+3*u);
            }
          }
          ctx.strokeStyle='#243743'; ctx.lineWidth=3/zoom; ctx.stroke();
          ctx.strokeStyle='#f0f6ef'; ctx.lineWidth=1.4/zoom; ctx.stroke();
        }
        const path=state.climateInspection.path;
        if (path?.length>1) {
          ctx.beginPath(); ctx.moveTo(...path[0]);
          for (let j=1;j<path.length;j++) ctx.lineTo(...path[j]);
          ctx.strokeStyle='#253840'; ctx.lineWidth=4/zoom; ctx.stroke();
          ctx.strokeStyle='#ffde82'; ctx.lineWidth=2.2/zoom; ctx.stroke();
        }
        ctx.restore();
      }
      if (state.seasonPoint) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(state.seasonPoint.x, state.seasonPoint.y, 5 / zoom, 0, 2 * Math.PI);
        ctx.lineWidth = 3 / zoom; ctx.strokeStyle = '#23323b'; ctx.stroke();
        ctx.lineWidth = 1.5 / zoom; ctx.strokeStyle = '#fff'; ctx.stroke();
        ctx.restore();
      }

      window.AF.CityScreen?.begin(ctx);
      for (const city of doc.cities || []) {
        if (Math.abs(city.x - this.cx) > (vw / zoom + city.size) / 2 ||
            Math.abs(city.y - this.cy) > (vh / zoom + city.size) / 2) continue;
        window.AF.CityPreview.drawView(ctx, city.plan, city.x, city.y, city.size, state.citySel === city.id ? 4 / zoom : 0, state.cityImage, state.cityRefresh);
      }

      if (state.grid) this.#drawGrid(ctx, doc);
      if (state.showPlates) this.#drawPlates(ctx, doc, zoom, state.geology);
      if (state.geology) this.#drawGeology(ctx, state.geology, zoom, doc);

      // Слои карты: снизу вверх. Внутри слоя символы, над ними — надписи.
      // Слой хранит видимость, замок и прозрачность, порядок задаёт стопку.
      const layers = state.layers && state.layers.length
        ? state.layers
        : [{ id: 'layer-main', name: (window.AF.I18n ? window.AF.I18n.t('Основной') : 'Основной'), visible: true, locked: false, opacity: 1 }];
      const baseLayer = layers[0].id;
      const labels = state.labels || [];
      // Видимость символов: общий выключатель и категории по папкам ассетов.
      // Скрытое не рисуется и не получает рамку выделения.
      const showSymbols = !state.visibility || state.visibility.symbols !== false;
      const showLabels = !state.visibility || state.visibility.labels !== false;
      const hiddenGroups = new Set(state.hiddenGroups || []);
      const stampGroup = (s) => {
        const rel = String(s.rel || '').replace(/\\/g, '/');
        return rel.split('/')[0] || (window.AF.I18n ? window.AF.I18n.t('Без группы') : 'Без группы');
      };
      const visibleStamps = showSymbols
        ? state.stamps.filter((s) => !hiddenGroups.has(stampGroup(s)))
        : [];
      this.stats = { drawn: 0, culled: 0, tiles: 0, mode: 'sprites' };

      for (const layer of layers) {
        if (layer.visible === false) continue;
        const op = layer.opacity == null ? 1 : layer.opacity;
        if (op <= 0.001) continue;
        if (state.forestLayer) {
          const tl = this.screenToWorld(0, 0), br = this.screenToWorld(vw, vh);
          state.forestLayer(ctx, { x0: tl.x, y0: tl.y, x1: br.x, y1: br.y }, layer, zoom, state.visibility, state.hiddenGroups);
        }
        const stamps = visibleStamps.filter((s) => (s.layer || baseLayer) === layer.id);
        if (stamps.length) this.#drawSprites(ctx, doc, stamps, zoom, layer);
        if (!showLabels) continue;
        for (const l of labels) {
          if ((l.layer || baseLayer) !== layer.id) continue;
          drawLabel(ctx, l, op);
        }
      }

      if (state.forestOverlay) state.forestOverlay(ctx, zoom);
      // Пропавшие символы: рамка с «?» поверх всего, что бы ни делал LOD.
      if (showSymbols) {
        const missing = visibleStamps.filter((s) => {
          const layer = layers.find((l) => l.id === (s.layer || baseLayer));
          return layer && layer.visible !== false && (layer.opacity == null ? 1 : layer.opacity) > 0.001;
        });
        this.#drawMissingStamps(ctx, missing, zoom);
      }

      // рамки выбранных символов
      if (showSymbols && state.selected && state.selected.length) {
        const ids = new Set(state.selected);
        for (const s of visibleStamps) {
          if (ids.has(s.id)) this.#drawSelection(ctx, s, zoom);
        }
      }

      // рамка выбранной надписи
      if (showLabels && state.selectedLabel) this.#drawLabelSelection(ctx, state.selectedLabel, zoom, state.showBones);

      // ручная вода: черновик жеста и выбранная река/озеро
      if (state.water) this.#drawWaterEdit(ctx, state.water, zoom);
      // страны: черновик контура и выбранная страна
      if (state.countries) this.#drawCountryEdit(ctx, state.countries, zoom);

      // рамка выделения
      if (state.marquee) {        const m = state.marquee;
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

      // выделение лассо: контур без заливки, чтобы под ним читалась карта
      if (state.region?.radius && state.region.pts?.length) {
        const rp = state.region.pts;
        ctx.save(); ctx.beginPath(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.lineWidth = state.region.radius * 2; ctx.strokeStyle = 'rgba(240, 200, 120, 0.3)';
        ctx.moveTo(rp[0][0],rp[0][1]);
        for (let i=1;i<rp.length;i++) ctx.lineTo(rp[i][0],rp[i][1]);
        if (rp.length===1) { ctx.arc(rp[0][0],rp[0][1],state.region.radius,0,Math.PI*2); ctx.fillStyle=ctx.strokeStyle; ctx.fill(); }
        else ctx.stroke();
        ctx.restore();
      } else if (state.region && state.region.pts && state.region.pts.length > 1) {
        const rp = state.region.pts;
        ctx.beginPath();
        ctx.moveTo(rp[0][0], rp[0][1]);
        for (let i = 1; i < rp.length; i++) ctx.lineTo(rp[i][0], rp[i][1]);
        if (!state.region.draw) ctx.closePath();
        ctx.fillStyle = 'rgba(217, 164, 65, 0.07)';
        ctx.fill();
        ctx.lineWidth = 1.4 / zoom;
        ctx.setLineDash([7 / zoom, 5 / zoom]);
        ctx.strokeStyle = 'rgba(240, 200, 120, 0.95)';
        ctx.stroke();
        ctx.setLineDash([]);
      }

      if (state.citySite) {
        const { x, y, size } = state.citySite;
        ctx.save();
        window.AF.CityPreview.drawView(ctx, state.citySite.plan, x, y, size, 0, null, state.cityRefresh);
        ctx.lineWidth = 2.5 / zoom;
        ctx.strokeStyle = '#443b30';
        ctx.strokeRect(x - size / 2, y - size / 2, size, size);
        ctx.lineWidth = 1 / zoom;
        ctx.strokeStyle = '#ffdd98';
        ctx.strokeRect(x - size / 2, y - size / 2, size, size);
        ctx.restore();
      }
      window.AF.CityScreen?.end(ctx);

      // Линейка — временная аннотация, не часть документа.
      if (state.ruler && state.ruler.a && state.ruler.b) {
        const r = state.ruler;
        ctx.save();
        ctx.lineWidth = 2 / zoom;
        ctx.setLineDash(r.done ? [] : [7 / zoom, 5 / zoom]);
        ctx.strokeStyle = 'rgba(244, 194, 88, 0.98)';
        ctx.beginPath();
        ctx.moveTo(r.a.x, r.a.y);
        ctx.lineTo(r.b.x, r.b.y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(244, 194, 88, 1)';
        for (const p of [r.a, r.b]) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, 4 / zoom, 0, Math.PI * 2);
          ctx.fill();
        }
        const mx = (r.a.x + r.b.x) / 2;
        const my = (r.a.y + r.b.y) / 2;
        ctx.font = `${12 / zoom}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        const pad = 5 / zoom;
        const tw = ctx.measureText(r.label || '').width;
        ctx.fillStyle = 'rgba(16, 19, 24, 0.9)';
        ctx.fillRect(mx - tw / 2 - pad, my - 25 / zoom, tw + pad * 2, 20 / zoom);
        ctx.fillStyle = '#f2d58f';
        ctx.fillText(r.label || '', mx, my - 8 / zoom);
        ctx.restore();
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

      if (state.workRegion) ctx.restore();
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
        ctx.strokeStyle = state.brush.mode === 'erase' ? 'rgba(255, 154, 135, 0.95)' :
          state.brush.mode === 'water' ? 'rgba(140, 205, 220, 0.9)' : 'rgba(240, 226, 190, 0.9)';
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
    #drawSprites(ctx, doc, stamps, zoom, layer) {
      if (!stamps || !stamps.length) return;
      const layerOp = layer && layer.opacity != null ? layer.opacity : 1;

      if (zoom < 1 && stamps.length >= 30) {
        this.stats.mode = 'tiles';
        this.#drawSpriteTiles(ctx, doc, stamps, zoom, layer);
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
        const a = (s.alpha == null ? 1 : s.alpha) * layerOp;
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

    #drawSpriteTiles(ctx, doc, stamps, zoom, layer) {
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
          const tile = this.#spriteTile(stamps, tx, ty, mip, layer);
          this.stats.tiles++;
          ctx.drawImage(
            tile,
            0, 0, Math.ceil(ww / stride), Math.ceil(wh / stride),
            wx, wy, ww + bleed, wh + bleed
          );
        }
      }
    }

    #spriteTile(stamps, tx, ty, mip, layer) {
      const layerOp = layer && layer.opacity != null ? layer.opacity : 1;
      const key = `${layer ? layer.id : 'main'}:${layerOp}:${mip}:${tx}:${ty}`;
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
        tctx.globalAlpha = (s.alpha == null ? 1 : s.alpha) * layerOp;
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

    /** Заглушка пропавшего ассета: пунктирная рамка и «?» в экранных px. */
    #drawMissingStamps(ctx, stamps, zoom) {
      if (!stamps || !stamps.length) return;
      let any = false;
      for (const s of stamps) {
        if (s.img) continue;
        if (!any) {
          ctx.save();
          ctx.setLineDash([5, 4]);
          ctx.lineWidth = 1.2;
          ctx.strokeStyle = 'rgba(217, 164, 65, 0.95)';
          ctx.fillStyle = 'rgba(217, 164, 65, 0.12)';
          ctx.font = '600 14px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          any = true;
        }
        const p = this.worldToScreen(s.x, s.y);
        const w = Math.max(18, (s.w || 120) * s.scale * zoom);
        const h = Math.max(18, (s.h || 120) * s.scale * zoom);
        ctx.fillRect(p.x - w / 2, p.y - h / 2, w, h);
        ctx.strokeRect(p.x - w / 2, p.y - h / 2, w, h);
        ctx.fillStyle = 'rgba(240, 200, 120, 1)';
        ctx.fillText('?', p.x, p.y + 1);
        ctx.fillStyle = 'rgba(217, 164, 65, 0.12)';
      }
      if (any) ctx.restore();
    }

    /** Сбросить кэш спрайтовых тайлов: вызывается после любой правки символов. */
    invalidateSprites() {
      this.spriteTiles.clear();
    }

    /** Рамка выделенного символа: повёрнутый прямоугольник с уголками. */
    #drawSelection(ctx, s, zoom) {
      if (!s) return;
      const sw = s.img ? s.img.width : (s.w || 0);
      const sh = s.img ? s.img.height : (s.h || 0);
      if (!sw || !sh) return;
      const pad = 4 / zoom;
      const w = sw * s.scale + pad * 2;
      const h = sh * s.scale + pad * 2;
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

    /** Рамка выбранной надписи: повёрнутый прямоугольник по размеру текста. */
    #drawLabelSelection(ctx, label, zoom, showBones) {
      const dim = measureLabel(ctx, label);
      const b = boneRange(label);
      const pad = 5 / zoom;
      const left = -dim.w / 2 - pad;
      const right = dim.w / 2 + pad;
      const top = -dim.h / 2 + b.lo - pad;
      const bottom = dim.h / 2 + b.hi + pad;
      const w = right - left;
      const h = bottom - top;
      ctx.save();
      ctx.translate(label.x || 0, label.y || 0);
      ctx.rotate(label.rot || 0);
      ctx.lineWidth = 1.4 / zoom;
      ctx.setLineDash([7 / zoom, 5 / zoom]);
      ctx.strokeStyle = 'rgba(217, 164, 65, 0.95)';
      ctx.strokeRect(left, top, w, h);
      ctx.setLineDash([]);

      // уголки — масштаб, кружок сверху — поворот
      const corner = 3.2 / zoom;
      ctx.fillStyle = 'rgba(240, 200, 120, 1)';
      for (const [cx, cy] of [[left, top], [right, top], [left, bottom], [right, bottom]]) {
        ctx.fillRect(cx - corner / 2, cy - corner / 2, corner, corner);
      }
      ctx.lineWidth = 1.2 / zoom;
      ctx.strokeStyle = 'rgba(217, 164, 65, 0.95)';
      ctx.beginPath();
      ctx.moveTo(0, top);
      ctx.lineTo(0, top - 12 / zoom);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, top - 12 / zoom, 3.2 / zoom, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(240, 200, 120, 1)';
      ctx.fill();

      // «Кости»: три точки, по которым гнётся текст
      if (showBones) {
        const half = dim.w / 2;
        const cy = 2 * b.mid - (b.left + b.right) / 2;
        ctx.lineWidth = 1.2 / zoom;
        ctx.setLineDash([4 / zoom, 4 / zoom]);
        ctx.strokeStyle = 'rgba(120, 200, 220, 0.9)';
        ctx.beginPath();
        ctx.moveTo(-half, b.left);
        ctx.quadraticCurveTo(0, cy, half, b.right);
        ctx.stroke();
        ctx.setLineDash([]);
        for (const [bx, by] of [[-half, b.left], [0, b.mid], [half, b.right]]) {
          ctx.beginPath();
          ctx.moveTo(bx, by - 4.2 / zoom);
          ctx.lineTo(bx + 4.2 / zoom, by);
          ctx.lineTo(bx, by + 4.2 / zoom);
          ctx.lineTo(bx - 4.2 / zoom, by);
          ctx.closePath();
          ctx.fillStyle = 'rgba(120, 200, 220, 0.95)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(20, 40, 50, 0.8)';
          ctx.lineWidth = 0.8 / zoom;
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    /**
     * Страны: черновик контура и выбранная страна. Рисуется поверх карты в
     * экранных координатах, поэтому толщина и узелки здесь не зависят от
     * того, как граница ляжет в тайл.
     */
    #drawCountryEdit(ctx, data, zoom) {
      if (data.province?.length) {
        ctx.save();
        ctx.fillStyle = 'rgba(217, 164, 65, .30)';
        ctx.beginPath();
        data.province.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      const accent = 'rgba(217, 164, 65, 0.92)';
      const trace = (pts, close) => {
        ctx.beginPath();
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
        if (close) ctx.closePath();
      };

      if (data.draft) {
        const pts = data.draft.pts;
        if (!pts || !pts.length) return;
        ctx.save();
        ctx.strokeStyle = accent;
        ctx.lineWidth = Math.max(1.2, 1.6 / zoom);
        if (pts.length >= 2) {
          ctx.setLineDash([7 / zoom, 5 / zoom]);
          trace(pts, pts.length >= 3);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        // первая точка: клик по ней замыкает контур
        ctx.beginPath();
        ctx.arc(pts[0][0], pts[0][1], Math.max(3, 5 / zoom), 0, Math.PI * 2);
        ctx.stroke();
        const cursor = data.draft.cursor;
        if (cursor) {
          const last = pts[pts.length - 1];
          ctx.setLineDash([4 / zoom, 5 / zoom]);
          ctx.globalAlpha = 0.55;
          ctx.beginPath();
          ctx.moveTo(last[0], last[1]);
          ctx.lineTo(cursor[0], cursor[1]);
          ctx.stroke();
          ctx.setLineDash([]);
          if (pts.length >= 3 && Math.hypot(cursor[0] - pts[0][0], cursor[1] - pts[0][1]) <= 12 / zoom) {
            ctx.globalAlpha = 0.3;
            ctx.beginPath();
            ctx.arc(pts[0][0], pts[0][1], Math.max(8, 12 / zoom), 0, Math.PI * 2);
            ctx.fillStyle = accent;
            ctx.fill();
          }
        }
        ctx.restore();
        return;
      }

      const sel = data.selected;
      if (!sel) return;
      const color = sel.color || '#8a4b2a';
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(1.4, 2 / zoom);
      for (const part of sel.parts || []) {
        if (!part || part.length < 3) continue;
        trace(part, true);
        ctx.stroke();
      }
      const node = sel.node;
      for (let pi = 0; pi < (sel.parts || []).length; pi++) {
        const part = sel.parts[pi];
        if (!part || part.length < 3 || part.length > 900) continue;
        const step = part.length <= 160 ? 1 : 3;
        const r = Math.max(1.6, 3 / zoom);
        for (let i = 0; i < part.length; i += step) {
          const active = node && node.part === pi && node.index === i;
          ctx.beginPath();
          ctx.arc(part[i][0], part[i][1], active ? r * 1.6 : r, 0, Math.PI * 2);
          ctx.fillStyle = active ? 'rgba(255, 196, 80, 0.98)' : 'rgba(255, 240, 210, 0.95)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(30, 24, 14, 0.85)';
          ctx.lineWidth = Math.max(1, 0.8 / zoom);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    /**
     * Ширина реки — в мировых пикселях, поэтому в мировых координатах
     * она и рисуется как есть; тонкие вещи (узелки, осевая) — в экранных.
     */
    #drawWaterEdit(ctx, water, zoom) {
      const accent = 'rgba(217, 164, 65, 0.92)';
      const marshAccent = 'rgba(132, 168, 86, 0.95)';
      const trace = (pts, close) => {
        ctx.beginPath();
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
        if (close) ctx.closePath();
      };

      if (water.erase) {
        const { pts, radius } = water.erase;
        ctx.save();
        ctx.strokeStyle = ctx.fillStyle = 'rgba(255, 143, 124, 0.28)';
        ctx.lineWidth = radius * 2;
        ctx.lineCap = ctx.lineJoin = 'round';
        if (pts.length > 1) {
          trace(pts, false);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(pts[0][0], pts[0][1], radius, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
        return;
      }

      if (water.marshDraft) {
        const pts = water.marshDraft.pts;
        ctx.save();
        ctx.fillStyle = marshAccent;
        ctx.strokeStyle = marshAccent;
        if (pts.length >= 2) {
          ctx.globalAlpha = 0.16;
          trace(pts, true);
          ctx.fill();
          ctx.globalAlpha = 1;
          ctx.lineWidth = Math.max(1.2, 1.4 / zoom);
          ctx.setLineDash([6 / zoom, 5 / zoom]);
          trace(pts, true);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        // первая точка — «щелчок здесь замкнёт»
        ctx.globalAlpha = 1;
        ctx.beginPath();
        ctx.arc(pts[0][0], pts[0][1], Math.max(3, 5 / zoom), 0, Math.PI * 2);
        ctx.lineWidth = Math.max(1.2, 1.6 / zoom);
        ctx.stroke();
        // резинка от последней точки к курсору: видно, где замкнётся контур
        const cursor = water.marshDraft.cursor;
        if (cursor && pts.length) {
          const last = pts[pts.length - 1];
          ctx.setLineDash([4 / zoom, 5 / zoom]);
          ctx.globalAlpha = 0.55;
          ctx.beginPath();
          ctx.moveTo(last[0], last[1]);
          ctx.lineTo(cursor[0], cursor[1]);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.globalAlpha = 0.9;
          ctx.beginPath();
          ctx.arc(cursor[0], cursor[1], Math.max(2, 2.5 / zoom), 0, Math.PI * 2);
          ctx.fillStyle = marshAccent;
          ctx.fill();
          const nearFirst = Math.hypot(cursor[0] - pts[0][0], cursor[1] - pts[0][1]) <= 12 / zoom;
          if (nearFirst && pts.length >= 3) {
            ctx.globalAlpha = 0.35;
            ctx.beginPath();
            ctx.arc(pts[0][0], pts[0][1], Math.max(8, 12 / zoom), 0, Math.PI * 2);
            ctx.fillStyle = marshAccent;
            ctx.fill();
          }
        }
        ctx.restore();
        return;
      }

      if (water.draft) {
        const { pts, w, cursor, extension, showNodes } = water.draft;
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        if (pts.length >= 2) {
          ctx.strokeStyle = accent;
          ctx.lineWidth = Math.max(w, 2.5 / zoom);
          trace(pts, false);
          ctx.stroke();
        }
        ctx.setLineDash([5 / zoom, 4 / zoom]);
        ctx.lineWidth = 1.5 / zoom;
        if (extension?.length > 1) {
          ctx.strokeStyle = 'rgba(111, 220, 247, 0.95)';
          trace(extension, false);
          ctx.stroke();
        }
        if (cursor) {
          ctx.strokeStyle = 'rgba(255, 244, 220, 0.85)';
          trace([pts.at(-1), [cursor.x, cursor.y]], false);
          ctx.stroke();
        }
        if (showNodes) {
          ctx.fillStyle = 'rgba(255, 244, 220, 0.98)';
          ctx.setLineDash([]);
          for (const [x, y] of pts) {
            ctx.beginPath();
            ctx.arc(x, y, 3 / zoom, 0, 2 * Math.PI);
            ctx.fill();
          }
        }
        ctx.restore();
        return;
      }

      if (!water.selected) return;
      const sel = water.selected;
      const pts = sel.pts || [];
      if (pts.length < 2) return;
      ctx.save();
      if (sel.kind === 'marsh') {
        ctx.globalAlpha = 0.14;
        ctx.fillStyle = marshAccent;
        trace(pts, true);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.lineWidth = Math.max(1.2, 1.4 / zoom);
        ctx.strokeStyle = marshAccent;
        ctx.setLineDash([7 / zoom, 5 / zoom]);
        trace(pts, true);
        ctx.stroke();
        ctx.setLineDash([]);
        if (pts.length <= 900) {
          const step = pts.length <= 160 ? 1 : 3;
          ctx.fillStyle = 'rgba(255, 240, 210, 0.95)';
          ctx.strokeStyle = 'rgba(30, 24, 14, 0.85)';
          ctx.lineWidth = Math.max(1, 0.8 / zoom);
          const r = Math.max(1.6, 3 / zoom);
          for (let i = 0; i < pts.length; i += step) {
            const active = water.node === i;
            ctx.fillStyle = active ? 'rgba(255, 196, 80, 0.98)' : 'rgba(255, 240, 210, 0.95)';
            ctx.beginPath();
            ctx.arc(pts[i][0], pts[i][1], active ? r * 1.6 : r, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
        }
        ctx.restore();
        return;
      }
      if (sel.kind === 'lake') {
        ctx.globalAlpha = 0.14;
        ctx.fillStyle = accent;
        trace(pts, true);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.lineWidth = Math.max(1.4 / zoom, 1);
        ctx.strokeStyle = accent;
        ctx.setLineDash([7 / zoom, 5 / zoom]);
        trace(pts, true);
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        const span = typeof sel.w === 'number'
          ? sel.w
          : Array.isArray(sel.w) && sel.w.length ? Math.max(...sel.w) : 1;
        ctx.globalAlpha = 0.28;
        ctx.strokeStyle = accent;
        ctx.lineWidth = Math.max(span, 4 / zoom);
        trace(pts, false);
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.lineWidth = Math.max(1, 1.1 / zoom);
        ctx.setLineDash([7 / zoom, 5 / zoom]);
        ctx.strokeStyle = accent;
        trace(pts, false);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // физические ошибки выбранной реки: подъём — красный, пересечение — сиреневое
      if (water.issues) {
        const issues = water.issues;
        ctx.setLineDash([]);
        ctx.lineCap = 'round';
        for (const issue of issues.segments || []) {
          const i = issue.i;
          if (i < 1 || i >= pts.length) continue;
          ctx.strokeStyle = issue.kind === 'up' ? 'rgba(214, 62, 52, 0.95)' : 'rgba(196, 74, 196, 0.92)';
          ctx.lineWidth = Math.max(2, 3.2 / zoom);
          ctx.beginPath();
          ctx.moveTo(pts[i - 1][0], pts[i - 1][1]);
          ctx.lineTo(pts[i][0], pts[i][1]);
          ctx.stroke();
        }
        if (issues.mouth === 'basin' && pts.length) {
          const p = pts[pts.length - 1];
          ctx.strokeStyle = 'rgba(230, 190, 60, 0.95)';
          ctx.fillStyle = 'rgba(230, 190, 60, 0.18)';
          ctx.lineWidth = Math.max(1.5, 2.4 / zoom);
          ctx.beginPath();
          ctx.arc(p[0], p[1], Math.max(4, 7 / zoom), 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }

      // Ручки: у реки — скелет (4–20 точек), а не каждая вершина плотной
      // ломаной. Раньше кружок рисовался на каждую из сотен вершин с шагом
      // меньше пикселя: выбранная река превращалась в цепочку бус, и за неё
      // нельзя было взяться. У полигонов (озеро, болото) — прореженные вершины.
      const handles = Array.isArray(water.handles) ? water.handles : null;
      let nodes = null;
      if (handles && handles.length) {
        nodes = handles;
      } else if (pts.length <= 600) {
        nodes = [];
        const step = sel.kind === 'lake' ? 3 : 1;
        for (let i = 0; i < pts.length; i += step) nodes.push(i);
      }
      if (nodes) {
        ctx.fillStyle = 'rgba(255, 240, 210, 0.95)';
        ctx.strokeStyle = 'rgba(30, 24, 14, 0.85)';
        ctx.lineWidth = Math.max(1, 0.8 / zoom);
        const r = Math.max(1.4, 2.4 / zoom);
        for (const i of nodes) {
          const active = water.node === i;
          const head = sel.kind === 'river' && i === 0;
          const mouth = sel.kind === 'river' && i === pts.length - 1;
          const size = Math.max(r, (head || mouth ? (active ? 6 : 4.5) : (active ? 4 : 2.4)) / zoom);
          ctx.fillStyle = active ? '#ffc450' : head ? '#bce5fa' : mouth ? '#77c9ee' : '#fff0d2';
          const [x, y] = pts[i];
          ctx.beginPath();
          if (mouth) {
            trace([[x, y - size], [x + size, y], [x, y + size], [x - size, y]], true);
          } else {
            ctx.arc(x, y, size, 0, Math.PI * 2);
          }
          ctx.fill();
          ctx.stroke();
        }
      }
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
     *
     * Ячейки считает `AF.PlateGeom` из worldgen.js — тот же код, по которому
     * генератор решает, где ставить рифт, шов коллизии и дуги. Иначе оверлей
     * показывал бы одну границу, а формы стояли бы на другой.
     */
    #drawGeology(ctx, layer, zoom, doc) {
      const { data } = layer;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, doc.w, doc.h);
      ctx.clip();
      ctx.lineCap = 'round';
      if (layer.section === 'crust') {
        // Векторные области коры рисуем в порядке наложения без растра на весь мир.
        ctx.save();
        ctx.globalAlpha = .4;
        ctx.fillStyle = '#227ed5';
        ctx.fillRect(0, 0, doc.w, doc.h);
        ctx.fillStyle = '#ffac39';
        ctx.beginPath();
        for (const c of layer.crust?.shapes || []) {
          const a = Math.atan2(c.y2 - c.y1, c.x2 - c.x1) + Math.PI / 2;
          ctx.moveTo(c.x1 + Math.cos(a) * c.r1, c.y1 + Math.sin(a) * c.r1);
          ctx.arc(c.x1, c.y1, c.r1, a, a + Math.PI);
          ctx.arc(c.x2, c.y2, c.r2, a + Math.PI, a + 2 * Math.PI);
          ctx.closePath();
        }
        ctx.fill();
        for (const p of layer.crust?.handShapes || []) {
          ctx.fillStyle = p.continental ? '#ffac39' : '#227ed5';
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
      if (layer.zones) {
        const band = (include, width, color) => {
          ctx.beginPath();
          for (const zone of data.zones) {
            if (!include(zone)) continue;
            ctx.moveTo(...zone.from);
            ctx.lineTo(...zone.to);
          }
          ctx.lineWidth = width;
          ctx.strokeStyle = color;
          ctx.stroke();
        };
        const width = Math.max(2.5 / zoom, Math.min(data.width, 7 / zoom));
        if (layer.section === 'boundary') {
          band(z => z.motion === 'converge', 3 / zoom, '#cd4833');
          band(z => z.motion === 'diverge', 3 / zoom, '#3281c4');
          band(z => z.motion === 'slide', 3 / zoom, '#e7b234');
          band(z => z.motion === 'quiet', 2 / zoom, '#67717a');
        } else {
          band(z => z.activity === 'low', 1 / zoom, 'rgba(105,107,108,.55)');
          band(z => z.activity !== 'low', width, 'rgba(230,155,46,.40)');
          band(z => z.high, width * 0.5, 'rgba(177,53,57,.66)');
        }
      }
      ctx.lineWidth = 1.5 / zoom;
      if (layer.volcanoes) {
        const r = 5 / zoom;
        ctx.strokeStyle = '#574641';
        ctx.fillStyle = '#dfcbbb';
        for (const { x, y, age } of data.oldCenters) {
          ctx.beginPath();
          ctx.arc(x, y, Math.max(1.8, 3.8 - age * 0.4) / zoom, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        ctx.fillStyle = '#642e24';
        ctx.strokeStyle = '#fff0ce';
        for (const { x, y, active } of data.volcanoes) {
          ctx.fillStyle = active === false ? '#626975' : '#a53623';
          ctx.beginPath();
          ctx.moveTo(x, y - r);
          ctx.lineTo(x + r, y + r);
          ctx.lineTo(x - r, y + r);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
      }
      const ring = (p, color, radius) => {
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius / zoom, 0, Math.PI * 2);
        ctx.strokeStyle = color;
        ctx.stroke();
      };
      for (const e of layer.events) {
        ring(e, '#fff4cf', 8);
        ring(e, e.kind === 'quake' ? '#492840' : '#aa3826', 6);
      }
      const selected = layer.selected;
      if (selected?.from) {
        ctx.beginPath();
        ctx.moveTo(...selected.from);
        ctx.lineTo(...selected.to);
        ctx.strokeStyle = '#126776';
        ctx.lineWidth = 3 / zoom;
        ctx.stroke();
      } else if (selected) {
        if (layer.section === 'volcano' && !selected.age) {
          ring(selected, '#fff0ce', window.AF.Volcanoes.radius(doc, selected) * zoom);
        }
        if (selected.chain != null) {
          for (const centers of [data.volcanoes, data.oldCenters]) {
            for (const p of centers) if (p.chain === selected.chain) ring(p, '#126776', 6);
          }
        }
        ring(selected, '#21edfc', 9);
      }
      if (layer.point) ring(layer.point, '#21edfc', 10);
      if (layer.placing) {
        const size = Math.min(doc.w, doc.h);
        const r = layer.section === 'crust' ? size / 10 * zoom :
          layer.section === 'volcano' ? window.AF.Volcanoes.radius(doc, { radius: Math.round(size * .015) }) * zoom : 9;
        ctx.setLineDash([4 / zoom, 3 / zoom]);
        ring(layer.placing, '#fff4cf', r);
        ctx.setLineDash([]);
        ring(layer.placing, '#243342', 3);
      }
      ctx.restore();
    }

    #drawPlates(ctx, doc, zoom, layer) {
      // В редакторе плит рисуем черновик, а не сохранённые плиты: правка
      // должна быть видна до пересборки мира.
      const plates = layer?.plates || ((doc.plateDraft && doc.plateDraft.length)
        ? doc.plateDraft
        : (doc.world && doc.world.plates));
      if (!plates || !plates.length) return;
      const geom = window.AF.PlateGeom;
      if (!geom) return;
      const hotspots = doc.plateDraftHotspots ?? doc.world.hotspots ?? [];
      const edit = doc.plateEdits;
      const selected = layer && layer.section !== 'plate' ? -1 : doc.plateSel;

      const params = doc.world.params;
      const boundaryVersion = (layer ? layer.crust : params?.crust)?.boundaryVersion ?? 1;
      const polys = geom.cells(plates, doc.w, doc.h, doc.world.seed || doc.seed || 1, boundaryVersion,
        edit?.boundaryOverrides ?? params?.crust?.boundaryOverrides);
      const cells = plates.map((p, i) => ({ p, poly: polys[i] }));

      ctx.save();
      ctx.lineWidth = 1.25 / zoom;
      ctx.strokeStyle = 'rgba(14, 18, 24, 0.55)';
      for (const { p, poly } of cells) {
        if (layer && layer.section !== 'plate' && (layer.section !== 'crust' || layer.crust)) continue;
        if (poly.length < 3) continue;
        ctx.beginPath();
        ctx.moveTo(poly[0][0], poly[0][1]);
        for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i][0], poly[i][1]);
        ctx.closePath();
        ctx.fillStyle = p.c ? 'rgba(224, 138, 60, 0.14)' : 'rgba(63, 143, 216, 0.12)';
        ctx.fill();
      }

      // Границы рисуем тем же изрезанным путём, по которому генератор
      // ставит дуги и рифты: иначе оверлей показывал бы одну линию, а формы
      // стояли бы на другой. Каждая пара ячеек — один раз.
      const seed = doc.world.seed || doc.seed || 1;
      const maxAmp = Math.min(doc.w, doc.h) * 0.03;
      for (let i = 0; i < plates.length; i++) {
        for (let j = i + 1; j < plates.length; j++) {
          const edge = geom.sharedEdge(polys[i], polys[j]);
          if (!edge) continue;
          const curve = geom.boundary(edge, seed, maxAmp);
          if (!curve) continue;
          const active = edit?.mode === 'boundary' && edit.pair === geom.boundaryKey(plates, i, j);
          ctx.lineWidth = (active ? 8 : 1.25) / zoom;
          ctx.strokeStyle = active ? '#fff197' : 'rgba(14, 18, 24, 0.55)';
          ctx.beginPath();
          ctx.moveTo(curve.points[0][0], curve.points[0][1]);
          for (let k = 1; k < curve.points.length; k++) {
            ctx.lineTo(curve.points[k][0], curve.points[k][1]);
          }
          ctx.stroke();
        }
      }

      // ядра плит: цвет — тип, стрелка — движение
      for (let pi = 0; pi < plates.length; pi++) {
        if (layer && layer.section !== 'plate') break;
        const p = plates[pi];
        const isSel = pi === selected;
        ctx.beginPath();
        ctx.arc(p.x, p.y, (isSel ? 6 : 4.5) / zoom, 0, Math.PI * 2);
        ctx.fillStyle = p.c ? '#e08a3c' : '#3f8fd8';
        ctx.fill();
        ctx.lineWidth = 1.5 / zoom;
        ctx.strokeStyle = 'rgba(8, 10, 14, 0.9)';
        ctx.stroke();
        if (isSel) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, 10 / zoom, 0, Math.PI * 2);
          ctx.lineWidth = 2 / zoom;
          ctx.strokeStyle = '#f0c060';
          ctx.stroke();
        }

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
          // у выбранной плиты конец стрелки — ручка скорости, её видно
          if (isSel) {
            ctx.beginPath();
            ctx.arc(ax, ay, 4 / zoom, 0, Math.PI * 2);
            ctx.fillStyle = '#f0c060';
            ctx.fill();
            ctx.lineWidth = 1.4 / zoom;
            ctx.strokeStyle = 'rgba(8, 10, 14, 0.9)';
            ctx.stroke();
          }
        }
      }

      if (edit?.mode === 'crust') {
        edit.handShapes.forEach((p, i) => {
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.strokeStyle = i === edit.index ? '#fff197' : '#283342';
          ctx.lineWidth = (i === edit.index ? 3 : 1) / zoom;
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(p.x, p.y, 6 / zoom, 0, Math.PI * 2);
          ctx.fillStyle = p.continental ? '#e08a3c' : '#3f8fd8';
          ctx.fill();
          ctx.stroke();
        });
      }
      // горячие точки
      for (const hs of layer ? [] : hotspots) {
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
  window.AF.labelFont = labelFont;
  window.AF.measureLabel = measureLabel;
  window.AF.drawLabel = drawLabel;
  window.AF.clearLabelMetrics = () => labelMetrics.clear();
})();
