'use strict';

/**
 * Atlas Forge — связка интерфейса, инструментов, истории и файлов.
 */
(() => {
  const { MapDoc, MapView, PRESETS, WorldGen, WorldTypes } = window.AF;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const plural = (n, one, few, many) => {
    const m10 = n % 10;
    const m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return one;
    if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
    return many;
  };

  const SIZES = [
    { w: 1600, h: 1200, name: 'Малая', note: '1600 × 1200 — быстрая' },
    { w: 2400, h: 1600, name: 'Стандарт', note: '2400 × 1600 — баланс' },
    { w: 3200, h: 2400, name: 'Большая', note: '3200 × 2400 — для печати' },
    { w: 4096, h: 2731, name: 'Огромная', note: '4096 × 2731 — детальный мир' },
    { w: 6000, h: 4000, name: 'Мир', note: '6000 × 4000 — 24 Мп' }
  ];

  const state = {
    doc: null,
    view: null,
    tool: 'land',
    brush: { size: 120, strength: 0.7, soft: 0.6 },
    palette: PRESETS[0],
    grid: true,
    stamps: [],
    assets: [],
    assetsDir: '',
    assetGroup: 'all',
    assetQuery: '',
    selectedAsset: null,
    stampSize: 120,
    stampJitter: false,
    sel: [],
    nextStampId: 1,
    dragStamp: null,
    marquee: null,
    stampDrag: null,
    favorites: [],
    browserOpen: false,
    gen: { type: 'clusters', land: 25, clusters: 3, continents: 5, plates: 10, islands: 55, coast: 65, rivers: 40 },
    generating: false,
    undo: [],
    redo: [],
    dirty: false,
    docName: 'Новая карта',
    pointer: { x: 0, y: 0, inside: false },
    drawing: false,
    drawingMode: 'land',
    panning: false,
    strokeBefore: null,
    strokeRect: null,
    lastWorld: null,
    spaceDown: false,
    showPlates: false,
    pendingRect: null,
    rafId: 0,
    newSize: SIZES[1],
    hasMap: false
  };

  const el = {};
  const $ = (id) => document.getElementById(id);

  // ---------------------------------------------------------------- утилиты

  function setDirty(dirty) {
    const changed = state.dirty !== dirty;
    state.dirty = dirty;
    el.statusDirty.textContent = dirty ? 'Не сохранено' : 'Сохранено';
    el.statusDirty.className = dirty ? 'unsaved' : 'saved';
    if (changed) window.api.markDirty(dirty);
  }

  function busy(text) {
    el.busyText.textContent = text || 'Обработка…';
    el.busy.classList.add('show');
  }

  function setBusyText(text) {
    el.busyText.textContent = text;
  }

  function idle() {
    el.busy.classList.remove('show');
  }

  function updateMeta() {
    const doc = state.doc;
    if (!doc) return;
    el.metaSize.textContent = `${doc.w} × ${doc.h}`;
    el.metaWorld.textContent = doc.world ? 'сгенерирован' : 'вручную';
    el.metaStamps.textContent = String(state.stamps.length);
    const hist = state.undo.length;
    el.metaHistory.textContent = hist ? `${hist} шаг(ов)` : 'пусто';
  }

  function unionRect(a, b) {
    if (!b) return a;
    if (!a) return { x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1 };
    return {
      x0: Math.min(a.x0, b.x0),
      y0: Math.min(a.y0, b.y0),
      x1: Math.max(a.x1, b.x1),
      y1: Math.max(a.y1, b.y1)
    };
  }

  function requestFlush(rect) {
    state.pendingRect = unionRect(state.pendingRect, rect);
    if (state.rafId) return;
    state.rafId = requestAnimationFrame(flush);
  }

  function flush() {
    state.rafId = 0;
    const rect = state.pendingRect;
    state.pendingRect = null;
    if (!rect || !state.doc) return;
    const pad = 2;
    // мазок: сбрасываем и сразу перерисовываем только задетые тайлы
    const dirty = {
      x0: rect.x0 - pad,
      y0: rect.y0 - pad,
      x1: rect.x1 + pad,
      y1: rect.y1 + pad
    };
    state.doc.updateSdf(dirty.x0, dirty.y0, dirty.x1, dirty.y1);
    if (state.drawing) {
      // во время мазка рисуем только задетый прямоугольник — дёшево и ровно
      state.view.paintScratch(state.doc, dirty);
    } else {
      state.view.invalidateRect(dirty);
      state.view.renderNow(state.doc, dirty);
    }
    drawScene();
  }

  function drawScene() {
    if (!state.doc || !state.view) return;
    if (!state.drawing) state.view.clearScratch();
    const world = state.view.screenToWorld(state.pointer.x, state.pointer.y);
    // кисть видна только у инструментов, которые действительно рисуют маску
    const showBrush = state.pointer.inside && !state.panning && !state.spaceDown &&
      (state.tool === 'land' || state.tool === 'water');
    let ghost = null;
    if (state.tool === 'stamp' && state.selectedAsset && state.selectedAsset.img && state.pointer.inside) {
      ghost = {
        img: state.selectedAsset.img,
        x: world.x,
        y: world.y,
        scale: state.stampSize / 220
      };
    }
    state.view.draw(state.doc, {
      grid: state.grid,
      showPlates: state.showPlates,
      stamps: state.stamps,
      ghost,
      selected: state.tool === 'select' ? state.sel : [],
      marquee: state.marquee,
      brush: showBrush ? {
        x: world.x,
        y: world.y,
        radius: state.brush.size / 2,
        visible: true,
        mode: state.tool === 'water' ? 'water' : 'land'
      } : null
    });
    el.statusCoords.textContent = `${Math.round(world.x)}, ${Math.round(world.y)}`;

    // карта доотрисовывается порциями: интерфейс не замирает на большом зуме.
    // во время мазка очередь не трогаем — приоритет у отклика кисти
    if (!state.drawing && state.view.pump(state.doc, 8)) {
      if (!state.pumpScheduled) {
        state.pumpScheduled = true;
        requestAnimationFrame(() => {
          state.pumpScheduled = false;
          drawScene();
        });
      }
    }
  }

  // ------------------------------------------------------------------ карта

  function extractRect(src, rect, w) {
    const rw = rect.x1 - rect.x0;
    const rh = rect.y1 - rect.y0;
    const out = new Uint8Array(rw * rh);
    for (let y = 0; y < rh; y++) {
      const s = (rect.y0 + y) * w + rect.x0;
      out.set(src.subarray(s, s + rw), y * rw);
    }
    return out;
  }

  function restoreRect(dst, rect, data, w) {
    const rw = rect.x1 - rect.x0;
    const rh = rect.y1 - rect.y0;
    for (let y = 0; y < rh; y++) {
      dst.set(data.subarray(y * rw, y * rw + rw), (rect.y0 + y) * w + rect.x0);
    }
  }

  async function newMap(w, h, palette) {
    busy('Создаём карту…');
    el.docName.textContent = 'Новая карта';
    state.docName = 'Новая карта';
    await new Promise((r) => setTimeout(r, 20));

    const doc = new MapDoc(w, h, palette || state.palette);
    state.doc = doc;
    state.hasMap = true;
    state.stamps = [];
    state.sel = [];
    state.marquee = null;
    state.undo = [];
    state.redo = [];
    state.palette = doc.palette;
    if (state.view) {
      state.view.resize();
      state.view.resetTiles();
      state.view.fit(doc);
    }
    syncPaletteInputs();
    updateMeta();
    drawScene();
    updateZoomLabel();

    await generateWorld({ initial: true });
    updateMeta();
    updateHint();
    setDirty(false);
    drawScene();
  }

  function commitStroke() {
    if (!state.strokeRect || !state.strokeBefore || !state.doc) {
      state.strokeBefore = null;
      state.strokeRect = null;
      return;
    }
    const rect = state.strokeRect;
    const before = extractRect(state.strokeBefore, rect, state.doc.w);
    const after = extractRect(state.doc.mask, rect, state.doc.w);
    state.undo.push({ type: 'mask', rect, before, after });
    if (state.undo.length > 40) state.undo.shift();
    state.redo.length = 0;
    state.strokeBefore = null;
    state.strokeRect = null;
    // после мазка перерисовываем задетые тайлы в полном разрешении
    state.view.clearScratch();
    state.view.invalidateRect(rect);
    requestFlush(rect);
    setDirty(true);
    updateMeta();
  }

  async function undo() {
    if (state.generating || !state.undo.length) return;
    const entry = state.undo.pop();
    await applyEntry(entry, true);
    state.redo.push(entry);
    updateMeta();
    setDirty(true);
  }

  async function redo() {
    if (state.generating || !state.redo.length) return;
    const entry = state.redo.pop();
    await applyEntry(entry, false);
    state.undo.push(entry);
    updateMeta();
    setDirty(true);
  }

  async function applyEntry(entry, reverse) {
    const doc = state.doc;
    if (!doc) return;

    if (entry.type === 'mask') {
      const data = reverse ? entry.before : entry.after;
      restoreRect(doc.mask, entry.rect, data, doc.w);
      doc.updateSdf(entry.rect.x0, entry.rect.y0, entry.rect.x1, entry.rect.y1);
      requestFlush(entry.rect);
      return;
    }

    if (entry.type === 'stamps') {
      const list = reverse ? entry.before : entry.after;
      state.stamps = list.map((s) => ({ ...s }));
      if (state.view) state.view.invalidateSprites();
      pruneSelection();
      updateHint();
      drawScene();
      updateMeta();
      return;
    }

    if (entry.type === 'world') {
      const params = reverse ? entry.paramsBefore : entry.paramsAfter;
      const mask = reverse ? entry.maskBefore : entry.maskAfter;
      if (!params) {
        doc.world = null;
        doc.mask = new Uint8Array(mask);
        state.view.resetTiles();
      } else {
        busy('Восстанавливаем мир…');
        try {
          const world = await WorldGen.generate(
            {
              w: doc.w,
              h: doc.h,
              seed: params.seed,
              ...params.params,
              plateData: params.plates,
              hotspotData: params.hotspots
            },
            (stage, ratio) => setBusyText(`${stage}… ${Math.round(ratio * 100)}%`)
          );
          world.mask = new Uint8Array(mask);
          doc.applyWorld(world);
          doc.rebuildSdfAll();
        } catch (err) {
          console.error(err);
          alert('Не удалось восстановить мир: ' + err.message);
        } finally {
          idle();
        }
      }
      updateMeta();
      drawScene();
    }
  }

  // ------------------------------------------------------------- генератор

  async function generateWorld(options = {}) {
    if (state.generating || !state.doc) return;
    const doc = state.doc;
    state.generating = true;

    const seed = (Math.random() * 2147483646) | 0;
    const params = {
      landShare: state.gen.land / 100,
      worldType: state.gen.type,
      clusters: state.gen.clusters,
      continents: state.gen.continents,
      plates: state.gen.plates,
      islands: state.gen.islands / 100,
      coast: state.gen.coast / 100,
      rivers: state.gen.rivers / 100
    };
    const maskBefore = doc.mask.slice();
    const paramsBefore = doc.world
      ? {
          seed: doc.world.seed,
          params: doc.world.params,
          plates: doc.world.plates,
          hotspots: doc.world.hotspots
        }
      : null;

    busy('Генерируем мир… 0%');
    try {
      const world = await WorldGen.generate(
        { w: doc.w, h: doc.h, seed, ...params },
        (stage, ratio) => setBusyText(`${stage}… ${Math.round(ratio * 100)}%`)
      );
      doc.applyWorld(world);
      doc.rebuildSdfAll();
      state.view.resetTiles();
      if (!options.initial) {
        state.undo.push({
          type: 'world',
          maskBefore,
          paramsBefore,
          maskAfter: world.mask.slice(),
          paramsAfter: {
            seed,
            params,
            plates: world.plates,
            hotspots: world.hotspots
          }
        });
        if (state.undo.length > 40) state.undo.shift();
        state.redo.length = 0;
        setDirty(true);
      }
      updateMeta();
      drawScene();
    } catch (err) {
      console.error(err);
      alert('Генерация не удалась: ' + err.message);
    } finally {
      idle();
      state.generating = false;
    }
  }

  // ---------------------------------------------------------------- кисть

  function worldFromEvent(e) {
    const rect = el.canvas.getBoundingClientRect();
    return state.view.screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
  }

  function trackPointer(e) {
    const rect = el.canvas.getBoundingClientRect();
    state.pointer.x = e.clientX - rect.left;
    state.pointer.y = e.clientY - rect.top;
    state.pointer.inside = true;
  }

  function brushOpts(mode) {
    return {
      radius: Math.max(2, state.brush.size / 2),
      strength: state.brush.strength,
      softness: state.brush.soft,
      mode
    };
  }

  function startPaint(world, mode, pressure) {
    state.drawing = true;
    state.drawingMode = mode;
    state.strokeBefore = state.doc.mask.slice();
    state.strokeRect = null;
    state.lastWorld = world;
    paintTo(world, pressure);
  }

  function paintTo(world, pressure) {
    const opts = brushOpts(state.drawingMode);
    opts.pressure = pressure == null ? 1 : pressure;
    const from = state.lastWorld || world;
    const rect = state.doc.paintSegment(from.x, from.y, world.x, world.y, opts);
    state.lastWorld = world;
    if (rect) {
      state.strokeRect = unionRect(state.strokeRect, rect);
      requestFlush(rect);
    }
  }

  // --------------------------------------------------------------- события

  function onPointerDown(e) {
    trackPointer(e);
    if (e.button === 1 || state.tool === 'pan' || state.spaceDown) {
      state.panning = true;
      state.panStart = { x: e.clientX, y: e.clientY };
      el.stage.classList.add('panning');
      try { el.canvas.setPointerCapture(e.pointerId); } catch { /* синтетическое событие */ }
      e.preventDefault();
      return;
    }
    // рисует и штампует только левая кнопка: что именно делает кисть,
    // задаёт выбранный инструмент, а не кнопка мыши
    if (e.button !== 0) return;

    const world = worldFromEvent(e);
    const pressure = e.pointerType === 'pen' ? clamp(e.pressure || 0.5, 0.08, 1) : 1;

    if (state.tool === 'stamp') {
      if (!state.selectedAsset || !state.selectedAsset.img) return;
      // клик ставит один символ, протяжка — рассыпает группу (одна запись в истории)
      state.stampDrag = { before: snapshotStamps(), lastX: world.x, lastY: world.y };
      addStamp(world);
      updateHint();
      drawScene();
      try { el.canvas.setPointerCapture(e.pointerId); } catch { /* синтетическое событие */ }
      e.preventDefault();
      return;
    }

    if (state.tool === 'select') {
      const index = stampIndexAt(world);
      if (index < 0) {
        // протяжка по пустому месту — рамка выделения
        state.marquee = {
          x0: world.x,
          y0: world.y,
          x1: world.x,
          y1: world.y,
          additive: e.shiftKey,
          base: e.shiftKey ? state.sel.slice() : []
        };
        if (!e.shiftKey) state.sel = [];
        try { el.canvas.setPointerCapture(e.pointerId); } catch { /* синтетическое событие */ }
        updateHint();
        drawScene();
        e.preventDefault();
        return;
      }

      const s = state.stamps[index];
      if (e.shiftKey) {
        // shift добавляет/убирает символ из выделения
        state.sel = isSelected(s) ? state.sel.filter((id) => id !== s.id) : state.sel.concat(s.id);
      } else if (!isSelected(s)) {
        state.sel = [s.id];
      }

      const items = selectedStamps().map((item) => ({ id: item.id, ox: item.x, oy: item.y }));
      if (items.length) {
        state.dragStamp = { items, startX: world.x, startY: world.y, before: snapshotStamps(), moved: false };
        try { el.canvas.setPointerCapture(e.pointerId); } catch { /* синтетическое событие */ }
      }
      updateHint();
      drawScene();
      e.preventDefault();
      return;
    }

    const mode = state.tool === 'water' ? 'water' : 'land';
    try { el.canvas.setPointerCapture(e.pointerId); } catch { /* синтетическое событие */ }
    startPaint(world, mode, pressure);
    e.preventDefault();
  }

  function onPointerMove(e) {
    trackPointer(e);

    if (state.panning) {
      const dx = e.clientX - state.panStart.x;
      const dy = e.clientY - state.panStart.y;
      state.panStart = { x: e.clientX, y: e.clientY };
      state.view.panBy(dx, dy);
      drawScene();
      return;
    }

    if (state.stampDrag) {
      const world = worldFromEvent(e);
      const asset = state.selectedAsset;
      const baseW = asset && asset.img ? asset.img.width * stampScale() : state.stampSize;
      const spacing = Math.max(6, baseW * 0.5);
      if (Math.hypot(world.x - state.stampDrag.lastX, world.y - state.stampDrag.lastY) >= spacing) {
        addStamp(world);
        state.stampDrag.lastX = world.x;
        state.stampDrag.lastY = world.y;
        drawScene();
      }
      return;
    }

    if (state.marquee) {
      const world = worldFromEvent(e);
      state.marquee.x1 = world.x;
      state.marquee.y1 = world.y;
      drawScene();
      return;
    }

    if (state.dragStamp) {
      const drag = state.dragStamp;
      const world = worldFromEvent(e);
      const dx = world.x - drag.startX;
      const dy = world.y - drag.startY;
      const byId = new Map(state.stamps.map((s) => [s.id, s]));
      for (const item of drag.items) {
        const s = byId.get(item.id);
        if (!s) continue;
        s.x = item.ox + dx;
        s.y = item.oy + dy;
      }
      drag.moved = Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5;
      if (state.view) state.view.invalidateSprites();
      drawScene();
      return;
    }

    if (state.drawing) {
      const world = worldFromEvent(e);
      const pressure = e.pointerType === 'pen' ? clamp(e.pressure || 0.5, 0.08, 1) : 1;
      paintTo(world, pressure);
    }
    drawScene();
  }

  function onPointerUp(e) {
    if (state.panning) {
      state.panning = false;
      el.stage.classList.remove('panning');
      drawScene();
      return;
    }
    if (state.marquee) {
      const m = state.marquee;
      state.marquee = null;
      const rect = {
        x0: Math.min(m.x0, m.x1),
        y0: Math.min(m.y0, m.y1),
        x1: Math.max(m.x0, m.x1),
        y1: Math.max(m.y0, m.y1)
      };
      const tiny = (rect.x1 - rect.x0) * state.view.zoom < 3 && (rect.y1 - rect.y0) * state.view.zoom < 3;
      if (!tiny) {
        const hits = stampsInRect(rect).map((s) => s.id);
        state.sel = m.additive ? Array.from(new Set(m.base.concat(hits))) : hits;
      }
      updateHint();
      drawScene();
      return;
    }
    if (state.stampDrag) {
      const drag = state.stampDrag;
      state.stampDrag = null;
      commitStamps(drag.before);
      updateHint();
      drawScene();
      return;
    }
    if (state.dragStamp) {
      const drag = state.dragStamp;
      state.dragStamp = null;
      if (drag.moved) commitStamps(drag.before);
      updateHint();
      drawScene();
      return;
    }
    if (state.drawing) {
      state.drawing = false;
      commitStroke();
      drawScene();
    }
  }

  function onWheel(e) {
    e.preventDefault();
    if (e.ctrlKey || !e.shiftKey) {
      const factor = Math.exp(-e.deltaY * 0.0016);
      state.view.zoomAt(state.pointer.x, state.pointer.y, factor);
    } else {
      state.view.panBy(-e.deltaX, -e.deltaY);
    }
    drawScene();
    updateZoomLabel();
  }

  // ---------------------------------------------------------------- штампы

  const stampScale = () => state.stampSize / 220;

  function snapshotStamps() {
    return state.stamps.map((s) => ({ ...s }));
  }

  /** История для спрайтов: снимок массива до и после операции (img — общая ссылка). */
  function commitStamps(before) {
    state.undo.push({ type: 'stamps', before, after: snapshotStamps() });
    if (state.undo.length > 40) state.undo.shift();
    state.redo.length = 0;
    if (state.view) state.view.invalidateSprites();
    setDirty(true);
    updateMeta();
  }

  /** Верхний символ под точкой: проверка в локальных координатах с учётом поворота. */
  function stampIndexAt(world) {
    for (let i = state.stamps.length - 1; i >= 0; i--) {
      const s = state.stamps[i];
      if (!s.img) continue;
      const w = s.img.width * s.scale;
      const h = s.img.height * s.scale;
      let dx = world.x - s.x;
      let dy = world.y - s.y;
      if (s.rot) {
        const c = Math.cos(-s.rot);
        const sn = Math.sin(-s.rot);
        const rx = dx * c - dy * sn;
        const ry = dx * sn + dy * c;
        dx = rx;
        dy = ry;
      }
      if (Math.abs(dx) <= w / 2 && Math.abs(dy) <= h / 2) return i;
    }
    return -1;
  }

  function selectedStamp() {
    const id = state.sel[state.sel.length - 1];
    return state.stamps.find((s) => s.id === id) || null;
  }

  function isSelected(s) {
    return state.sel.includes(s.id);
  }

  function selectedStamps() {
    if (!state.sel.length) return [];
    const ids = new Set(state.sel);
    return state.stamps.filter((s) => ids.has(s.id));
  }

  /** После отмены или удаления часть id могла исчезнуть — чистим без потери остальных. */
  function pruneSelection() {
    if (!state.sel.length) return;
    const alive = new Set(state.stamps.map((s) => s.id));
    state.sel = state.sel.filter((id) => alive.has(id));
  }

  /** Ограничивающий прямоугольник спрайта с учётом поворота. */
  function stampBounds(s) {
    const hw = (s.img.width * s.scale) / 2;
    const hh = (s.img.height * s.scale) / 2;
    const c = Math.cos(s.rot || 0);
    const sn = Math.sin(s.rot || 0);
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const dx = sx * hw;
      const dy = sy * hh;
      const px = s.x + dx * c - dy * sn;
      const py = s.y + dx * sn + dy * c;
      if (px < x0) x0 = px;
      if (py < y0) y0 = py;
      if (px > x1) x1 = px;
      if (py > y1) y1 = py;
    }
    return { x0, y0, x1, y1 };
  }

  function stampsInRect(rect) {
    return state.stamps.filter((s) => {
      if (!s.img) return false;
      const b = stampBounds(s);
      return b.x1 >= rect.x0 && b.x0 <= rect.x1 && b.y1 >= rect.y0 && b.y0 <= rect.y1;
    });
  }

  /** Поставить символ без записи в историю: её пишет вызывающий (клик или мазок-рассыпка). */
  function addStamp(world) {
    const asset = state.selectedAsset;
    if (!asset || !asset.img) return false;
    const jitter = state.stampJitter;
    const scale = jitter ? stampScale() * (0.86 + Math.random() * 0.28) : stampScale();
    const rot = jitter ? (Math.random() * 2 - 1) * 0.26 : 0;
    state.stamps.push({
      id: state.nextStampId++,
      name: asset.name,
      rel: asset.rel,
      img: asset.img,
      x: world.x,
      y: world.y,
      scale,
      rot
    });
    state.sel = [state.stamps[state.stamps.length - 1].id];
    if (state.view) state.view.invalidateSprites();
    return true;
  }

  /** Любая правка выделения проходит через один снимок истории. */
  function editSelected(mutate) {
    const items = selectedStamps();
    if (!items.length) return;
    const before = snapshotStamps();
    for (const s of items) {
      mutate(s);
      s.scale = clamp(s.scale, 0.02, 8);
    }
    commitStamps(before);
    updateHint();
    drawScene();
  }

  function selectionCenter(items) {
    let x = 0;
    let y = 0;
    for (const s of items) {
      x += s.x;
      y += s.y;
    }
    return { x: x / items.length, y: y / items.length };
  }

  /** Масштаб и поворот группы считаются вокруг общего центра выделения. */
  function transformSelected(kind, amount) {
    const items = selectedStamps();
    if (!items.length) return;
    const before = snapshotStamps();
    const c = selectionCenter(items);
    if (kind === 'scale') {
      for (const s of items) {
        s.x = c.x + (s.x - c.x) * amount;
        s.y = c.y + (s.y - c.y) * amount;
        s.scale = clamp(s.scale * amount, 0.02, 8);
      }
    } else if (kind === 'rotate') {
      const cos = Math.cos(amount);
      const sin = Math.sin(amount);
      for (const s of items) {
        const dx = s.x - c.x;
        const dy = s.y - c.y;
        s.x = c.x + dx * cos - dy * sin;
        s.y = c.y + dx * sin + dy * cos;
        s.rot = (s.rot || 0) + amount;
      }
    }
    commitStamps(before);
    updateHint();
    drawScene();
  }

  function deleteSelection() {
    const ids = new Set(state.sel);
    if (!ids.size) return;
    const before = snapshotStamps();
    state.stamps = state.stamps.filter((s) => !ids.has(s.id));
    state.sel = [];
    commitStamps(before);
    updateHint();
    drawScene();
  }

  function duplicateSelection() {
    const items = selectedStamps();
    if (!items.length) return;
    const before = snapshotStamps();
    const offset = 18 / Math.max(0.05, state.view.zoom);
    const copies = items.map((s) => ({
      ...s,
      id: state.nextStampId++,
      x: s.x + offset,
      y: s.y + offset
    }));
    state.stamps.push(...copies);
    state.sel = copies.map((s) => s.id);
    commitStamps(before);
    updateHint();
    drawScene();
  }

  /** Переставить выбранный символ в стопке: +1 — выше, -1 — ниже. */
  function reorderSelection(delta) {
    if (state.sel.length !== 1) return;
    const i = state.stamps.findIndex((s) => s.id === state.sel[0]);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= state.stamps.length) return;
    const before = snapshotStamps();
    const [s] = state.stamps.splice(i, 1);
    state.stamps.splice(j, 0, s);
    commitStamps(before);
    drawScene();
  }

  function topGroup(item) {
    const g = String(item.group || '').split('/')[0];
    return g || 'Без группы';
  }

  function groupCounts() {
    const counts = new Map();
    for (const item of state.assets) {
      const g = topGroup(item);
      counts.set(g, (counts.get(g) || 0) + 1);
    }
    return counts;
  }

  function isFavorite(item) {
    return state.favorites.includes(item.rel);
  }

  function favoriteCount() {
    return state.assets.reduce((n, item) => n + (isFavorite(item) ? 1 : 0), 0);
  }

  function filteredAssets() {
    const q = state.assetQuery.trim().toLowerCase();
    return state.assets.filter((item) => {
      if (state.assetGroup === 'fav') {
        if (!isFavorite(item)) return false;
      } else if (state.assetGroup !== 'all' && topGroup(item) !== state.assetGroup) {
        return false;
      }
      if (!q) return true;
      return (item.name + ' ' + (item.group || '')).toLowerCase().includes(q);
    });
  }

  /** Группы = верхний уровень папок набора (mountains, trees, towns…). */
  function renderAssetGroups() {
    const box = el.assetGroups;
    box.innerHTML = '';

    const make = (key, label, count) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'asset-group' + (state.assetGroup === key ? ' active' : '');
      b.title = key === 'fav' ? 'Избранные символы' : label;
      b.textContent = `${label} ${count}`;
      b.addEventListener('click', () => {
        state.assetGroup = key;
        refreshAssetUI();
      });
      return b;
    };

    box.appendChild(make('all', 'Все', state.assets.length));
    const favs = favoriteCount();
    if (favs) box.appendChild(make('fav', '★', favs));
    Array.from(groupCounts().keys())
      .sort((a, b) => a.localeCompare(b, 'ru'))
      .forEach((g) => box.appendChild(make(g, g, groupCounts().get(g))));
  }

  async function loadAssets() {
    const res = await window.api.listAssets();
    state.assetsDir = res.dir;
    const prevRel = state.selectedAsset ? state.selectedAsset.rel : null;
    state.assets = res.items.map((it) => ({ ...it, img: null }));
    // после перечитывания папки объекты новые — выбранный символ ищем по пути
    state.selectedAsset = prevRel ? state.assets.find((a) => a.rel === prevRel) || null : null;
    const dirName = String(res.dir).split(/[\\/]/).filter(Boolean).pop() || res.dir;
    el.assetsDir.textContent = dirName;
    el.assetsDir.title = res.dir;
    refreshAssetUI();

    for (const item of state.assets) {
      const data = await window.api.readAsset(item.file);
      if (!data.ok) continue;
      const img = new Image();
      img.onload = () => {
        item.img = img;
        const tile = el.assetGrid.querySelector(`[data-rel="${CSS.escape(item.rel)}"] img`);
        if (tile) tile.src = data.dataUrl;
        if (state.browserOpen) {
          const big = el.browserGrid.querySelector(`[data-rel="${CSS.escape(item.rel)}"] img`);
          if (big) big.src = data.dataUrl;
        }
        if (state.selectedAsset === item) drawScene();
      };
      img.src = data.dataUrl;
    }
  }

  function assetEmpty(text) {
    const empty = document.createElement('div');
    empty.className = 'asset-empty';
    empty.textContent = text;
    return empty;
  }

  function renderAssetGrid() {
    const grid = el.assetGrid;
    grid.innerHTML = '';
    const list = filteredAssets();
    const filtering = state.assetGroup !== 'all' || state.assetQuery.trim() !== '';
    el.assetsCount.textContent = state.assets.length
      ? (filtering ? `${list.length} из ${state.assets.length}` : String(state.assets.length))
      : 'пусто';

    if (!state.assets.length) {
      grid.appendChild(assetEmpty('Положите PNG в папку символов (ссылка выше) или укажите свою кнопкой «Сменить папку» — горы, деревья, города.'));
      return;
    }
    if (!list.length) {
      grid.appendChild(assetEmpty(state.assetGroup === 'fav'
        ? 'В избранном пусто — отметьте звёздочкой символы в окне «Все символы».'
        : 'Ничего не найдено — измените запрос или группу.'));
      return;
    }

    for (const item of list) {
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'asset-tile' + (state.selectedAsset === item ? ' active' : '');
      tile.dataset.rel = item.rel;
      tile.title = item.group ? `${item.group} / ${item.name}` : item.name;
      const img = document.createElement('img');
      img.alt = item.name;
      if (item.img) img.src = item.img.src;
      tile.appendChild(img);
      if (isFavorite(item)) {
        const star = document.createElement('span');
        star.className = 'tile-fav';
        star.textContent = '★';
        tile.appendChild(star);
      }
      tile.addEventListener('click', () => {
        state.selectedAsset = item;
        setTool('stamp');
        renderAssetGrid();
        drawScene();
      });
      grid.appendChild(tile);
    }
  }

  /** Большое окно со всеми символами: крупные плитки, группы, избранное. */
  function renderBrowser() {
    if (!state.browserOpen) return;
    const list = filteredAssets();

    el.browserCount.textContent = list.length === state.assets.length
      ? String(state.assets.length)
      : `${list.length} из ${state.assets.length}`;
    el.browserDir.textContent = state.assetsDir;
    el.browserShown.textContent = list.length === state.assets.length
      ? `показаны все ${state.assets.length}`
      : `показано ${list.length} из ${state.assets.length}`;

    const selected = state.selectedAsset;
    el.browserCurrent.textContent = 'Выбрано: ';
    if (selected) {
      const name = document.createElement('b');
      name.textContent = selected.name;
      el.browserCurrent.appendChild(name);
    } else {
      el.browserCurrent.textContent = 'Выбрано: —';
    }

    el.browserGroups.innerHTML = '';
    const nav = (key, label, count) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.group = key;
      b.className = 'browser-group' + (state.assetGroup === key ? ' active' : '');
      const name = document.createElement('span');
      name.textContent = label;
      const num = document.createElement('b');
      num.textContent = String(count);
      b.append(name, num);
      b.addEventListener('click', () => {
        state.assetGroup = key;
        refreshAssetUI();
      });
      el.browserGroups.appendChild(b);
    };
    nav('all', 'Все символы', state.assets.length);
    nav('fav', '★ Избранное', favoriteCount());

    const caption = document.createElement('div');
    caption.className = 'browser-nav-caption';
    caption.textContent = 'Папки набора';
    el.browserGroups.appendChild(caption);

    Array.from(groupCounts().keys())
      .sort((a, b) => a.localeCompare(b, 'ru'))
      .forEach((g) => nav(g, g, groupCounts().get(g)));

    const grid = el.browserGrid;
    grid.innerHTML = '';
    if (!state.assets.length) {
      grid.appendChild(assetEmpty('Папка символов пуста — добавьте PNG и обновите папку.'));
      return;
    }
    if (!list.length) {
      grid.appendChild(assetEmpty(state.assetGroup === 'fav'
        ? 'В избранном пока пусто: наведите на символ и нажмите ★.'
        : 'Ничего не найдено — измените запрос или группу.'));
      return;
    }

    for (const item of list) {
      const cell = document.createElement('div');
      cell.className = 'sprite-cell';

      const tile = document.createElement('button');
      tile.type = 'button';
      tile.dataset.rel = item.rel;
      const active = state.selectedAsset === item;
      tile.className = 'sprite-tile' + (active ? ' active' : '');
      tile.title = `${item.group ? `${item.group} / ` : ''}${item.name} — клик, чтобы выбрать`;

      const thumb = document.createElement('span');
      thumb.className = 'sprite-thumb';
      const img = document.createElement('img');
      img.alt = item.name;
      img.loading = 'lazy';
      if (item.img) img.src = item.img.src;
      thumb.appendChild(img);

      const caption = document.createElement('span');
      caption.className = 'sprite-name';
      // подчёркивания в именах файлов мешают переносу — показываем их пробелами
      caption.textContent = item.name.replace(/_/g, ' ');

      tile.append(thumb, caption);
      tile.addEventListener('click', () => {
        state.selectedAsset = item;
        setTool('stamp');
        renderAssetGrid();
        closeBrowser();
      });

      const star = document.createElement('button');
      star.type = 'button';
      star.className = 'sprite-star';
      star.dataset.rel = item.rel;
      star.textContent = '★';
      star.title = isFavorite(item) ? 'Убрать из избранного' : 'В избранное';
      star.setAttribute('aria-pressed', String(isFavorite(item)));
      star.addEventListener('click', (ev) => {
        ev.stopPropagation();
        toggleFavorite(item);
      });

      cell.append(tile, star);
      if (active) {
        const mark = document.createElement('span');
        mark.className = 'sprite-check';
        mark.textContent = '✓';
        mark.title = 'Сейчас выбран';
        cell.appendChild(mark);
      }
      grid.appendChild(cell);
    }
  }

  function refreshAssetUI() {
    renderAssetGroups();
    renderAssetGrid();
    renderBrowser();
  }

  function openBrowser() {
    if (state.browserOpen) return;
    // если выбранный символ скрыт фильтром группы — показываем весь набор,
    // чтобы окно открылось на том, чем пользователь рисует; поиск не трогаем
    const selected = state.selectedAsset;
    if (selected && !filteredAssets().includes(selected) && !state.assetQuery.trim()) {
      state.assetGroup = 'all';
    }
    state.browserOpen = true;
    el.symbolsBrowser.hidden = false;
    el.browserSearch.value = state.assetQuery;
    refreshAssetUI();
    const active = el.browserGrid.querySelector('.sprite-tile.active');
    if (active) active.scrollIntoView({ block: 'center' });
    el.browserSearch.focus();
    el.browserSearch.select();
  }

  function closeBrowser() {
    if (!state.browserOpen) return;
    state.browserOpen = false;
    el.symbolsBrowser.hidden = true;
  }

  async function toggleFavorite(item) {
    const i = state.favorites.indexOf(item.rel);
    const added = i < 0;
    if (added) state.favorites.unshift(item.rel);
    else state.favorites.splice(i, 1);

    // обновляем точечно: полный re-render списка сбрасывал бы прокрутку
    renderAssetGroups();
    const panelTile = el.assetGrid.querySelector(`.asset-tile[data-rel="${CSS.escape(item.rel)}"]`);
    if (panelTile) {
      const badge = panelTile.querySelector('.tile-fav');
      if (added && !badge) {
        const star = document.createElement('span');
        star.className = 'tile-fav';
        star.textContent = '★';
        panelTile.appendChild(star);
      } else if (!added && badge) {
        badge.remove();
      }
    }

    if (state.browserOpen) {
      if (state.assetGroup === 'fav') {
        renderBrowser();
      } else {
        const star = el.browserGrid.querySelector(`.sprite-star[data-rel="${CSS.escape(item.rel)}"]`);
        if (star) {
          star.setAttribute('aria-pressed', String(added));
          star.title = added ? 'Убрать из избранного' : 'В избранное';
        }
        const navCount = el.browserGroups.querySelector('.browser-group[data-group="fav"] b');
        if (navCount) navCount.textContent = String(favoriteCount());
      }
    }

    try {
      await window.api.setFavorites(state.favorites);
    } catch {
      /* настройки недоступны — избранное проживёт до перезапуска */
    }
  }

  async function loadFavorites() {
    try {
      const list = await window.api.getFavorites();
      state.favorites = Array.isArray(list) ? list : [];
    } catch {
      state.favorites = [];
    }
    refreshAssetUI();
  }

  // ------------------------------------------------------------- палитра/UI

  function renderPresets() {
    el.presetList.innerHTML = '';
    for (const preset of PRESETS) {
      const b = document.createElement('button');
      b.className = 'swatch' + (preset.id === state.palette.id ? ' active' : '');
      b.title = preset.name;
      b.style.background = `linear-gradient(135deg, ${preset.land} 0 55%, ${preset.sea} 55% 100%)`;
      b.addEventListener('click', () => {
        state.palette = preset;
        state.doc.setPalette(preset);
        state.view.resetTiles();
        syncPaletteInputs();
        renderPresets();
        drawScene();
      });
      el.presetList.appendChild(b);
    }
  }

  function syncPaletteInputs() {
    const p = state.palette;
    el.colLand.value = p.land;
    el.colSea.value = p.sea;
    el.colCoast.value = p.coast;
    el.shoreWidth.value = p.shore;
    el.shoreVal.textContent = p.shore;
  }

  function applyCustomPalette(patch) {
    state.palette = Object.assign({}, state.palette, patch, { id: 'custom', name: 'Своя' });
    state.doc.setPalette(state.palette);
    if (state.view) state.view.resetTiles();
    renderPresets();
    drawScene();
  }

  const TOOL_NAMES = { land: 'Кисть суши', water: 'Кисть воды', stamp: 'Символ', select: 'Правка символов', pan: 'Перемещение' };
  // подсказка живёт в статусбаре: одно место вместо плашки поверх карты
  const TOOL_HINTS = {
    land: 'ЛКМ — суша · E — вода · Пробел — сдвиг · Колесо — зум',
    water: 'ЛКМ — вода убирает сушу · B — суша · Пробел — сдвиг',
    pan: 'ЛКМ — сдвиг · Колесо — зум · 0 — вписать карту'
  };

  function updateHint() {
    let hint;
    const plates = state.doc && state.doc.world && state.doc.world.plates;
    if (state.showPlates && plates && plates.length) {
      hint = `Плиты: ${plates.length} · оранжевая — континентальная · синяя — океаническая · красная — горячая точка`;
    } else if (state.tool === 'stamp') {
      hint = state.selectedAsset
        ? `${state.selectedAsset.name} · ЛКМ — поставить · тянуть — рассыпать · [ ] — размер`
        : 'Выберите символ в панели справа';
    } else if (state.tool === 'select') {
      const items = selectedStamps();
      if (!items.length) hint = 'Кликните по символу или обведите рамкой';
      else if (items.length === 1) hint = `${items[0].name} · тяните · [ ] размер · R поворот · Del удалить`;
      else hint = `${items.length} ${plural(items.length, 'символ', 'символа', 'символов')} · тяните · [ ] размер · R поворот · Del удалить`;
    } else {
      hint = TOOL_HINTS[state.tool] || '';
    }
    el.statusHint.textContent = hint;
  }

  function setTool(tool) {
    state.tool = tool;
    state.marquee = null;
    pruneSelection();
    el.toolbarButtons.forEach((b) => b.classList.toggle('active', b.dataset.tool === tool));
    el.stage.classList.toggle('pan-tool', tool === 'pan');
    el.stage.classList.toggle('edit-tool', tool === 'select');
    el.statusTool.textContent = TOOL_NAMES[tool] || tool;
    updateHint();
    drawScene();
  }

  function updateZoomLabel() {
    el.zoomLabel.textContent = Math.round(state.view.zoom * 100) + '%';
  }

  function zoomBy(factor) {
    state.view.zoomAt(state.view.vw / 2, state.view.vh / 2, factor);
    drawScene();
    updateZoomLabel();
  }

  // -------------------------------------------------------------- файлы

  async function saveMap(saveAs) {
    const doc = state.doc;
    if (!doc) return false;
    busy('Сохраняем…');
    const maskB64 = await window.api.deflate(doc.mask);
    const payload = {
      app: 'atlas-forge',
      version: 1,
      w: doc.w,
      h: doc.h,
      seed: doc.seed,
      palette: doc.palette,
      mask: maskB64,
      world: doc.world
        ? {
            seed: doc.world.seed,
            params: doc.world.params,
            plates: doc.world.plates,
            hotspots: doc.world.hotspots
          }
        : null,
      stamps: state.stamps.map((s) => ({
        name: s.name,
        rel: s.rel,
        x: s.x,
        y: s.y,
        scale: s.scale,
        rot: s.rot || 0
      }))
    };
    const res = await window.api.saveMap({ json: JSON.stringify(payload), saveAs });
    idle();
    if (!res.ok) return false;
    state.docName = res.name;
    el.docName.textContent = res.name;
    setDirty(false);
    return true;
  }

  /**
   * Загружает карту из ответа main-процесса: { json, name, path }.
   * Одним путём идёт и «Файл → Открыть», и двойной клик по .wmap в проводнике.
   */
  function openMapData(res) {
    busy('Открываем карту…');
    setTimeout(async () => {
      try {
        const data = JSON.parse(res.json);
        const doc = new MapDoc(data.w, data.h, data.palette);
        doc.seed = data.seed | 0;
        doc.rebuildColors();
        const mask = await window.api.inflate(data.mask);
        doc.mask = new Uint8Array(mask);

        // рельеф, биомы и реки восстанавливаются из seed + параметров
        if (data.world && data.world.seed != null) {
          busy('Восстанавливаем рельеф…');
          const world = await WorldGen.generate(
            {
              w: doc.w,
              h: doc.h,
              seed: data.world.seed | 0,
              ...data.world.params,
              plateData: data.world.plates,
              hotspotData: data.world.hotspots
            },
            (stage, ratio) => setBusyText(`${stage}… ${Math.round(ratio * 100)}%`)
          );
          world.mask = new Uint8Array(mask);
          doc.applyWorld(world);
          doc.rebuildSdfAll();
        }

        state.doc = doc;
        state.hasMap = true;
        state.palette = doc.palette;
        state.stamps = [];
        state.sel = [];
        state.undo = [];
        state.redo = [];
        state.docName = res.name;
        el.docName.textContent = res.name;
        hideStart();

        for (const s of data.stamps || []) {
          const asset = state.assets.find((a) => a.rel === s.rel);
          let img = asset && asset.img;
          if (!img && asset) {
            const rd = await window.api.readAsset(asset.file);
            if (rd.ok) {
              img = new Image();
              await new Promise((resolve) => {
                img.onload = resolve;
                img.onerror = resolve;
                img.src = rd.dataUrl;
              });
            }
          }
          if (img) {
            state.stamps.push({
              id: state.nextStampId++,
              name: s.name,
              rel: s.rel,
              img,
              x: s.x,
              y: s.y,
              scale: s.scale,
              rot: s.rot || 0
            });
          }
        }

        state.view.resize();
        state.view.resetTiles();
        state.view.fit(doc);
        if (data.world && data.world.params) applyGenParams(data.world.params);
        syncPaletteInputs();
        renderPresets();
        syncGenUI();
        updateMeta();
        updateHint();
        // путь запоминаем только после удачной загрузки: иначе Ctrl+S перезапишет
        // чужой файл, который пользователь открывать передумал
        if (res.path) await window.api.adopt(res.path);
        setDirty(false);
        drawScene();
        updateZoomLabel();
        idle();
      } catch (err) {
        idle();
        alert('Не удалось открыть карту: ' + err.message);
      }
    }, 30);
  }

  async function openMap() {
    if (state.dirty && !window.confirm('Текущая карта не сохранена — её изменения будут потеряны. Открыть другую?')) {
      return;
    }
    const res = await window.api.openMap();
    if (!res.ok) return;
    openMapData(res);
  }

  /** Двойной клик по .wmap в проводнике: файл прислал main-процесс. */
  function openMapFromShell(res) {
    if (!res || !res.ok) return;
    if (state.dirty && !window.confirm('Текущая карта не сохранена — её изменения будут потеряны. Открыть другую?')) {
      return;
    }
    openMapData(res);
  }

  async function exportPng() {
    const doc = state.doc;
    if (!doc) return;
    const megapixels = (doc.w * doc.h) / 1e6;
    busy(`Готовим PNG (${megapixels.toFixed(1)} Мп)…`);
    await new Promise((r) => setTimeout(r, 20));
    // рендерим полную карту полосами: одним куском это сотни мегабайт
    const out = doc.renderAllToCanvas();
    const ctx = out.getContext('2d');
    for (const s of state.stamps) {
      if (!s.img) continue;
      const w = s.img.width * s.scale;
      const h = s.img.height * s.scale;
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
    const dataUrl = out.toDataURL('image/png');
    const res = await window.api.exportPng({ dataUrl, defaultName: state.docName.replace(/\.wmap$/i, '') + '.png' });
    idle();
    if (res.ok) {
      el.statusDirty.textContent = 'PNG сохранён';
      setTimeout(() => setDirty(state.dirty), 1600);
    }
  }

  // ------------------------------------------------------------- старт-экран

  function renderSizeOptions() {
    el.startSizes.innerHTML = '';
    for (const size of SIZES) {
      const b = document.createElement('button');
      b.className = 'size-option' + (size.w === state.newSize.w ? ' active' : '');
      b.innerHTML = `<b>${size.name}</b><small>${size.w} × ${size.h}</small>`;
      b.addEventListener('click', () => {
        state.newSize = size;
        el.startSizes.querySelectorAll('.size-option').forEach((x) => x.classList.remove('active'));
        b.classList.add('active');
      });
      el.startSizes.appendChild(b);
    }
  }

  /**
   * Параметры мира из файла → ползунки панели. Без этого карта открывается
   * правильно, а панель показывает параметры прошлой карты: и сводка врёт,
   * и следующая генерация идёт уже не в том стиле.
   */
  function applyGenParams(params) {
    if (!params) return;
    if (params.worldType && WorldTypes[params.worldType]) state.gen.type = params.worldType;
    for (const key of ['clusters', 'continents', 'plates']) {
      const v = Number(params[key]);
      if (Number.isFinite(v)) state.gen[key] = v;
    }
    for (const key of ['landShare', 'islands', 'coast', 'rivers']) {
      const v = Number(params[key]);
      if (Number.isFinite(v)) state.gen[key === 'landShare' ? 'land' : key] = Math.round(v * 100);
    }
  }

  function syncGenUI() {
    document.querySelectorAll('[data-gen]').forEach((input) => {
      input.value = String(state.gen[input.dataset.gen]);
    });
    document.querySelectorAll('[data-gen-val]').forEach((label) => {
      const key = label.dataset.genVal;
      const v = state.gen[key];
      label.textContent = key === 'continents' || key === 'plates' || key === 'clusters' ? String(v) : v + '%';
    });
    const typeSelect = $('world-type');
    if (typeSelect) typeSelect.value = state.gen.type;
    // та же сводка видна и в свёрнутом блоке генератора, и на стартовом экране
    const typeLabel = (WorldTypes[state.gen.type] || {}).label || 'Мир';
    const brief = `${typeLabel} · ${state.gen.land}% суши · ${state.gen.clusters}×${state.gen.continents} материков`;
    el.genSummary.textContent = brief;
    el.startGenSummary.textContent =
      `Параметры мира: ${brief} · ${state.gen.plates} плит. ` +
      'Их можно менять в панели «Генератор мира» после создания карты.';
  }

  function bindGenInputs() {
    document.querySelectorAll('[data-gen]').forEach((input) => {
      input.addEventListener('input', () => {
        state.gen[input.dataset.gen] = Number(input.value);
        syncGenUI();
      });
    });
    // Тип мира — это профиль формы: при выборе подставляем рекомендованные
    // «Суша / Скопления / Материков», дальше ползунки можно крутить свободно.
    const typeSelect = $('world-type');
    if (typeSelect) {
      typeSelect.addEventListener('change', () => {
        const type = typeSelect.value;
        state.gen.type = type;
        const preset = WorldTypes[type];
        if (preset) {
          state.gen.land = preset.land;
          state.gen.clusters = preset.clusters;
          state.gen.continents = preset.continents;
        }
        syncGenUI();
      });
    }
  }

  function showStart() {
    renderSizeOptions();
    syncGenUI();
    el.startCancel.hidden = !state.hasMap;
    el.startScreen.hidden = false;
  }

  function hideStart() {
    el.startScreen.hidden = true;
  }

  /** Создание карты заменяет документ, поэтому при несохранённых изменениях сначала спрашиваем. */
  async function startNewMap() {
    if (state.dirty && !window.confirm('Текущая карта не сохранена — её изменения будут потеряны. Создать новую?')) {
      return;
    }
    hideStart();
    await newMap(state.newSize.w, state.newSize.h, state.palette);
  }

  // -------------------------------------------------------------- инициализация

  function bind() {
    el.toolbarButtons = Array.from(document.querySelectorAll('.tool[data-tool]'));
    el.toolbarButtons.forEach((b) => b.addEventListener('click', () => setTool(b.dataset.tool)));

    document.querySelectorAll('[data-action]').forEach((b) => {
      b.addEventListener('click', () => handleAction(b.dataset.action));
    });

    el.brushSize.addEventListener('input', () => {
      state.brush.size = Number(el.brushSize.value);
      el.sizeVal.textContent = String(state.brush.size);
      drawScene();
    });
    el.brushStrength.addEventListener('input', () => {
      state.brush.strength = Number(el.brushStrength.value) / 100;
      el.strengthVal.textContent = el.brushStrength.value + '%';
    });
    el.brushSoft.addEventListener('input', () => {
      state.brush.soft = Number(el.brushSoft.value) / 100;
      el.softVal.textContent = el.brushSoft.value + '%';
    });

    bindGenInputs();

    el.assetSearch.addEventListener('input', () => {
      state.assetQuery = el.assetSearch.value;
      if (el.browserSearch.value !== state.assetQuery) el.browserSearch.value = state.assetQuery;
      refreshAssetUI();
    });
    el.browserSearch.addEventListener('input', () => {
      state.assetQuery = el.browserSearch.value;
      if (el.assetSearch.value !== state.assetQuery) el.assetSearch.value = state.assetQuery;
      refreshAssetUI();
    });
    el.browserClose.addEventListener('click', () => closeBrowser());
    el.symbolsBrowser.addEventListener('click', (e) => {
      if (e.target === el.symbolsBrowser) closeBrowser();
    });
    el.stampSize.addEventListener('input', () => {
      state.stampSize = Number(el.stampSize.value);
      el.stampSizeVal.textContent = String(state.stampSize);
      drawScene();
    });
    el.stampJitter.addEventListener('change', () => {
      state.stampJitter = el.stampJitter.checked;
    });

    el.startCreate.addEventListener('click', () => startNewMap());
    el.startOpen.addEventListener('click', () => openMap());
    el.startCancel.addEventListener('click', () => hideStart());

    el.colLand.addEventListener('input', () => applyCustomPalette({ land: el.colLand.value }));
    el.colSea.addEventListener('input', () => applyCustomPalette({ sea: el.colSea.value }));
    el.colCoast.addEventListener('input', () => applyCustomPalette({ coast: el.colCoast.value }));
    el.shoreWidth.addEventListener('input', () => {
      el.shoreVal.textContent = el.shoreWidth.value;
      applyCustomPalette({ shore: Number(el.shoreWidth.value) });
    });

    el.canvas.addEventListener('pointerdown', onPointerDown);
    el.canvas.addEventListener('pointermove', onPointerMove);
    el.canvas.addEventListener('pointerup', onPointerUp);
    el.canvas.addEventListener('pointercancel', onPointerUp);
    el.canvas.addEventListener('pointerleave', () => {
      state.pointer.inside = false;
      drawScene();
    });
    el.canvas.addEventListener('pointerenter', (e) => {
      trackPointer(e);
      drawScene();
    });
    el.canvas.addEventListener('wheel', onWheel, { passive: false });
    el.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('resize', () => {
      state.view.resize();
      drawScene();
    });

    window.addEventListener('keydown', (e) => {
      // большое окно символов — модальное: работает только Esc
      if (state.browserOpen) {
        if (e.key === 'Escape') {
          e.preventDefault();
          closeBrowser();
        }
        return;
      }
      // пока открыт стартовый экран, карта под ним не должна реагировать на горячие клавиши:
      // доступны только возврат к карте и файловые команды из шапки
      if (!el.startScreen.hidden) {
        const startMod = e.ctrlKey || e.metaKey;
        if (e.key === 'Escape' && state.hasMap) {
          e.preventDefault();
          hideStart();
        } else if (startMod && e.key.toLowerCase() === 'o') {
          e.preventDefault();
          openMap();
        } else if (startMod && e.key.toLowerCase() === 'n') {
          e.preventDefault();
          showStart();
        }
        return;
      }
      // поле поиска не должно перехватываться горячими клавишами карты
      const t = e.target;
      const typing = t && (t.tagName === 'TEXTAREA' ||
        (t.tagName === 'INPUT' && !['range', 'checkbox', 'radio', 'button'].includes(t.type)));
      if (typing) return;

      if (e.code === 'Space' && !e.repeat) {
        state.spaceDown = true;
        el.stage.classList.add('pan-tool');
        e.preventDefault();
        return;
      }
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        e.shiftKey ? redo() : undo();
        return;
      }
      if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
        return;
      }
      if (mod && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        if (state.tool === 'select') duplicateSelection();
        return;
      }
      if (mod) return;

      // клавиши правки символов работают, только когда есть выделение
      if (state.tool === 'select' && state.sel.length) {
        if (e.key === 'Delete' || e.key === 'Backspace') {
          e.preventDefault();
          deleteSelection();
          return;
        }
        if (e.key === 'PageUp' || e.key === 'PageDown') {
          e.preventDefault();
          reorderSelection(e.key === 'PageUp' ? 1 : -1);
          return;
        }
        if (e.key.startsWith('Arrow')) {
          const step = e.shiftKey ? 10 : 1;
          const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
          const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
          e.preventDefault();
          editSelected((s) => { s.x += dx; s.y += dy; });
          return;
        }
        if (e.key.toLowerCase() === 'r') {
          e.preventDefault();
          transformSelected('rotate', e.shiftKey ? -0.0873 : 0.0873);
          return;
        }
      }

      const k = e.key.toLowerCase();
      if (k === 'b') setTool('land');
      else if (k === 'e') setTool('water');
      else if (k === 's') setTool('stamp');
      else if (k === 'v') setTool('select');
      else if (k === 'y') openBrowser();
      else if (k === 'h') setTool('pan');
      else if (k === 'g') toggleGrid();
      else if (k === 'p') togglePlates();
      else if (k === '[') adjustSize(-8);
      else if (k === ']') adjustSize(8);
      else if (k === '0') fitView();
    });

    window.addEventListener('keyup', (e) => {
      if (e.code === 'Space') {
        state.spaceDown = false;
        if (state.tool !== 'pan') el.stage.classList.remove('pan-tool');
      }
    });

    window.addEventListener('beforeunload', () => {
      window.api.markDirty(state.dirty);
    });

    window.api.onMenu((action) => {
      if (action === 'save-then-close') {
        saveMap(false).then((ok) => {
          if (ok) window.api.confirmClose();
        });
        return;
      }
      handleAction(action);
    });

    // карту открыли двойным кликом в проводнике (ассоциация .wmap)
    window.api.onOpenFile((res) => openMapFromShell(res));
  }

  function adjustBrush(delta) {
    state.brush.size = clamp(state.brush.size + delta, 10, 700);
    el.brushSize.value = String(state.brush.size);
    el.sizeVal.textContent = String(state.brush.size);
    drawScene();
  }

  /** [ ] меняют то, что сейчас важно: размер кисти, штампа или выбранных символов. */
  function adjustSize(delta) {
    if (state.tool === 'select' && state.sel.length) {
      transformSelected('scale', 1 + delta / 100);
      return;
    }
    if (state.tool === 'stamp') {
      state.stampSize = clamp(state.stampSize + delta, 20, 600);
      el.stampSize.value = String(state.stampSize);
      el.stampSizeVal.textContent = String(state.stampSize);
      drawScene();
      return;
    }
    adjustBrush(delta);
  }

  function toggleGrid() {
    state.grid = !state.grid;
    el.gridToggle.classList.toggle('active', state.grid);
    el.gridToggle.setAttribute('aria-pressed', String(state.grid));
    drawScene();
  }

  function togglePlates() {
    const plates = state.doc && state.doc.world && state.doc.world.plates;
    if (!plates || !plates.length) {
      alert('У этой карты нет плит: сгенерируйте мир.');
      return;
    }
    state.showPlates = !state.showPlates;
    el.platesToggle.classList.toggle('active', state.showPlates);
    el.platesToggle.setAttribute('aria-pressed', String(state.showPlates));
    updateHint();
    drawScene();
  }

  function fitView() {
    state.view.fit(state.doc);
    drawScene();
    updateZoomLabel();
  }

  function handleAction(action) {
    switch (action) {
      case 'new': showStart(); break;
      case 'generate-world': generateWorld(); break;
      case 'open': openMap(); break;
      case 'save': saveMap(false); break;
      case 'save-as': saveMap(true); break;
      case 'export': exportPng(); break;
      case 'undo': undo(); break;
      case 'redo': redo(); break;
      case 'zoom-in': zoomBy(1.25); break;
      case 'zoom-out': zoomBy(1 / 1.25); break;
      case 'zoom-fit': fitView(); break;
      case 'toggle-grid': toggleGrid(); break;
      case 'toggle-plates': togglePlates(); break;
      case 'refresh-assets': loadAssets(); break;
      case 'reveal-assets': window.api.revealAssets(); break;
      case 'open-browser': openBrowser(); break;
      case 'choose-assets':
        window.api.chooseAssets().then((res) => {
          if (res && res.ok) loadAssets();
        });
        break;
    }
  }

  function init() {
    el.canvas = $('view');
    el.stage = $('stage');
    el.busy = $('busy');
    el.busyText = $('busy-text');
    el.statusTool = $('status-tool');
    el.statusCoords = $('status-coords');
    el.statusHint = $('status-hint');
    el.statusDirty = $('status-dirty');
    el.docName = $('doc-name');
    el.zoomLabel = $('zoom-label');
    el.gridToggle = $('grid-toggle');
    el.platesToggle = $('plates-toggle');
    el.presetList = $('preset-list');
    el.colLand = $('col-land');
    el.colSea = $('col-sea');
    el.colCoast = $('col-coast');
    el.shoreWidth = $('shore-width');
    el.shoreVal = $('shore-val');
    el.metaSize = $('meta-size');
    el.metaWorld = $('meta-world');
    el.metaStamps = $('meta-stamps');
    el.metaHistory = $('meta-history');
    el.sizeVal = $('size-val');
    el.strengthVal = $('strength-val');
    el.softVal = $('soft-val');
    el.brushSize = $('brush-size');
    el.brushStrength = $('brush-strength');
    el.brushSoft = $('brush-soft');
    el.assetGrid = $('asset-grid');
    el.assetsCount = $('assets-count');
    el.assetsDir = $('assets-dir');
    el.assetGroups = $('asset-groups');
    el.assetSearch = $('asset-search');
    el.symbolsBrowser = $('symbols-browser');
    el.browserGroups = $('browser-groups');
    el.browserGrid = $('browser-grid');
    el.browserSearch = $('browser-search');
    el.browserClose = $('browser-close');
    el.browserCount = $('browser-count');
    el.browserDir = $('browser-dir');
    el.browserShown = $('browser-shown');
    el.browserCurrent = $('browser-current');
    el.stampSize = $('stamp-size');
    el.stampSizeVal = $('stamp-size-val');
    el.stampJitter = $('stamp-jitter');
    el.genSummary = $('gen-summary');
    el.startScreen = $('start-screen');
    el.startSizes = $('start-sizes');
    el.startCreate = $('start-create');
    el.startOpen = $('start-open');
    el.startCancel = $('start-cancel');
    el.startGenSummary = $('start-gen-summary');

    state.view = new MapView(el.canvas, el.stage);
    window.__atlas = state; // доступ для отладки и автотестов

    bind();
    setTool('land');
    renderPresets();
    el.brushSize.value = String(state.brush.size);
    el.brushStrength.value = String(Math.round(state.brush.strength * 100));
    el.brushSoft.value = String(Math.round(state.brush.soft * 100));
    el.sizeVal.textContent = String(state.brush.size);
    el.strengthVal.textContent = Math.round(state.brush.strength * 100) + '%';
    el.softVal.textContent = Math.round(state.brush.soft * 100) + '%';
    el.stampSize.value = String(state.stampSize);
    el.stampSizeVal.textContent = String(state.stampSize);
    el.stampJitter.checked = state.stampJitter;
    el.gridToggle.classList.add('active');
    el.gridToggle.setAttribute('aria-pressed', 'true');

    // пустой лист-заглушка: мир создаётся только после выбора параметров
    const blank = new MapDoc(SIZES[1].w, SIZES[1].h, PRESETS[0]);
    state.doc = blank;
    state.palette = blank.palette;
    state.view.resize();
    state.view.fit(blank);
    syncPaletteInputs();
    updateMeta();
    drawScene();
    updateZoomLabel();
    showStart();

    loadFavorites();
    loadAssets();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
