'use strict';

/**
 * Atlas Forge — связка интерфейса, инструментов, истории и файлов.
 */
(() => {
  const { MapDoc, MapView, PRESETS, WorldGen } = window.AF;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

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
    selectedAsset: null,
    gen: { land: 25, clusters: 3, continents: 5, plates: 10, islands: 55, coast: 65, rivers: 40 },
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
    pendingRect: null,
    rafId: 0,
    newSize: SIZES[1],
    generating: false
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
    const showBrush = state.pointer.inside && !state.panning && state.tool !== 'pan' && state.spaceDown === false;
    let ghost = null;
    if (state.tool === 'stamp' && state.selectedAsset && state.selectedAsset.img && state.pointer.inside) {
      ghost = {
        img: state.selectedAsset.img,
        x: world.x,
        y: world.y,
        scale: state.brush.size / 220
      };
    }
    state.view.draw(state.doc, {
      grid: state.grid,
      stamps: state.stamps,
      ghost,
      brush: showBrush && state.tool !== 'stamp' ? {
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
    state.stamps = [];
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

    if (entry.type === 'stamp') {
      if (reverse) state.stamps.splice(entry.index, 1);
      else state.stamps.splice(entry.index, 0, entry.item);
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
            { w: doc.w, h: doc.h, seed: params.seed, ...params.params },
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
      clusters: state.gen.clusters,
      continents: state.gen.continents,
      plates: state.gen.plates,
      islands: state.gen.islands / 100,
      coast: state.gen.coast / 100,
      rivers: state.gen.rivers / 100
    };
    const maskBefore = doc.mask.slice();
    const paramsBefore = doc.world ? { seed: doc.world.seed, params: doc.world.params } : null;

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
          paramsAfter: { seed, params }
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
    if (e.button !== 0 && e.button !== 2) return;

    const world = worldFromEvent(e);
    const pressure = e.pointerType === 'pen' ? clamp(e.pressure || 0.5, 0.08, 1) : 1;

    if (state.tool === 'stamp') {
      if (e.button === 2) return;
      placeStamp(world);
      return;
    }

    const mode = e.button === 2 || state.tool === 'water' ? 'water' : 'land';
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

  function placeStamp(world) {
    const asset = state.selectedAsset;
    if (!asset || !asset.img) return;
    const item = {
      name: asset.name,
      rel: asset.rel,
      img: asset.img,
      x: world.x,
      y: world.y,
      scale: state.brush.size / 220
    };
    state.stamps.push(item);
    state.undo.push({ type: 'stamp', index: state.stamps.length - 1, item });
    if (state.undo.length > 40) state.undo.shift();
    state.redo.length = 0;
    setDirty(true);
    updateMeta();
    drawScene();
  }

  async function loadAssets() {
    const res = await window.api.listAssets();
    state.assetsDir = res.dir;
    state.assets = res.items.map((it) => ({ ...it, img: null }));
    renderAssetGrid();
    el.assetsCount.textContent = res.items.length ? `${res.items.length}` : 'пусто';

    for (const item of state.assets) {
      const data = await window.api.readAsset(item.file);
      if (!data.ok) continue;
      const img = new Image();
      img.onload = () => {
        item.img = img;
        const tile = el.assetGrid.querySelector(`[data-rel="${CSS.escape(item.rel)}"] img`);
        if (tile) tile.src = data.dataUrl;
        drawScene();
      };
      img.src = data.dataUrl;
    }
  }

  function renderAssetGrid() {
    const grid = el.assetGrid;
    grid.innerHTML = '';
    if (!state.assets.length) {
      const empty = document.createElement('div');
      empty.className = 'asset-empty';
      empty.textContent = 'Положите PNG в папку символов (кнопка «Папка») или укажите свою папку кнопкой «Сменить» — горы, деревья, города.';
      grid.appendChild(empty);
      return;
    }
    for (const item of state.assets) {
      const tile = document.createElement('button');
      tile.className = 'asset-tile';
      tile.dataset.rel = item.rel;
      tile.title = item.name;
      const img = document.createElement('img');
      img.alt = item.name;
      if (item.img) img.src = item.img.src;
      tile.appendChild(img);
      tile.addEventListener('click', () => {
        state.selectedAsset = item;
        setTool('stamp');
        el.assetGrid.querySelectorAll('.asset-tile').forEach((t) => t.classList.remove('active'));
        tile.classList.add('active');
        drawScene();
      });
      grid.appendChild(tile);
    }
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

  function setTool(tool) {
    state.tool = tool;
    el.toolbarButtons.forEach((b) => b.classList.toggle('active', b.dataset.tool === tool));
    el.stage.classList.toggle('pan-tool', tool === 'pan');
    const names = { land: 'Кисть суши', water: 'Кисть воды', stamp: 'Штамп символа', pan: 'Перемещение' };
    el.statusTool.textContent = names[tool] || tool;
    el.stageBadge.textContent = tool === 'stamp'
      ? 'ЛКМ — поставить символ · колесо — размер · ПКМ — вода'
      : 'ЛКМ — суша · ПКМ — вода · Пробел — сдвиг · Колесо — зум';
    drawScene();
  }

  function updateZoomLabel() {
    const z = Math.round(state.view.zoom * 100);
    el.zoomLabel.textContent = z + '%';
    el.statusZoom.textContent = z + '%';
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
      world: doc.world ? { seed: doc.world.seed, params: doc.world.params } : null,
      stamps: state.stamps.map((s) => ({ name: s.name, rel: s.rel, x: s.x, y: s.y, scale: s.scale }))
    };
    const res = await window.api.saveMap({ json: JSON.stringify(payload), saveAs });
    idle();
    if (!res.ok) return false;
    state.docName = res.name;
    el.docName.textContent = res.name;
    setDirty(false);
    return true;
  }

  async function openMap() {
    const res = await window.api.openMap();
    if (!res.ok) return;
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
            { w: doc.w, h: doc.h, seed: data.world.seed | 0, ...data.world.params },
            (stage, ratio) => setBusyText(`${stage}… ${Math.round(ratio * 100)}%`)
          );
          world.mask = new Uint8Array(mask);
          doc.applyWorld(world);
          doc.rebuildSdfAll();
        }

        state.doc = doc;
        state.palette = doc.palette;
        state.stamps = [];
        state.undo = [];
        state.redo = [];
        state.docName = res.name;
        el.docName.textContent = res.name;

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
          if (img) state.stamps.push({ name: s.name, rel: s.rel, img, x: s.x, y: s.y, scale: s.scale });
        }

        state.view.resize();
        state.view.resetTiles();
        state.view.fit(doc);
        syncPaletteInputs();
        renderPresets();
        updateMeta();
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
      ctx.drawImage(s.img, s.x - w / 2, s.y - h / 2, w, h);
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
      b.innerHTML = `<span><b>${size.name}</b> <small>${size.w} × ${size.h}</small></span>`;
      b.addEventListener('click', () => {
        state.newSize = size;
        el.startSizes.querySelectorAll('.size-option').forEach((x) => x.classList.remove('active'));
        b.classList.add('active');
      });
      el.startSizes.appendChild(b);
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
  }

  function bindGenInputs() {
    document.querySelectorAll('[data-gen]').forEach((input) => {
      input.addEventListener('input', () => {
        state.gen[input.dataset.gen] = Number(input.value);
        syncGenUI();
      });
    });
  }

  function showStart() {
    renderSizeOptions();
    syncGenUI();
    el.startScreen.hidden = false;
  }

  function hideStart() {
    el.startScreen.hidden = true;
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

    el.startCreate.addEventListener('click', () => {
      hideStart();
      newMap(state.newSize.w, state.newSize.h, state.palette);
    });
    el.startOpen.addEventListener('click', () => {
      hideStart();
      openMap();
    });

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
      if (mod) return;
      const k = e.key.toLowerCase();
      if (k === 'b') setTool('land');
      else if (k === 'e') setTool('water');
      else if (k === 's') setTool('stamp');
      else if (k === 'h') setTool('pan');
      else if (k === 'g') toggleGrid();
      else if (k === '[') adjustBrush(-8);
      else if (k === ']') adjustBrush(8);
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
  }

  function adjustBrush(delta) {
    state.brush.size = clamp(state.brush.size + delta, 10, 700);
    el.brushSize.value = String(state.brush.size);
    el.sizeVal.textContent = String(state.brush.size);
    drawScene();
  }

  function toggleGrid() {
    state.grid = !state.grid;
    el.gridToggle.classList.toggle('active', state.grid);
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
      case 'refresh-assets': loadAssets(); break;
      case 'reveal-assets': window.api.revealAssets(); break;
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
    el.statusZoom = $('status-zoom');
    el.statusDirty = $('status-dirty');
    el.docName = $('doc-name');
    el.zoomLabel = $('zoom-label');
    el.gridToggle = $('grid-toggle');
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
    el.stageBadge = $('stage-badge');
    el.startScreen = $('start-screen');
    el.startSizes = $('start-sizes');
    el.startCreate = $('start-create');
    el.startOpen = $('start-open');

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
    el.gridToggle.classList.add('active');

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

    loadAssets();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
