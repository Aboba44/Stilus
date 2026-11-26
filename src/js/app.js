'use strict';

/**
 * Atlas Forge — связка интерфейса, инструментов, истории и файлов.
 */
(() => {
  const { MapDoc, MapView, PRESETS, WorldGen, WorldTypes, Appearance } = window.AF;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const plural = (n, one, few, many) => {
    const m10 = n % 10;
    const m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return one;
    if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
    return many;
  };

  /**
   * Пропорции листа. Альбомные; кнопка ⇄ меняет стороны, чтобы получить
   * портрет (9:16, 1:3 …). Значок в чипе — только подпись, расчёт идёт от w/h.
   */
  const SHEET_ASPECTS = [
    { id: '1:1', label: '1:1', w: 1, h: 1 },
    { id: '5:4', label: '5:4', w: 5, h: 4 },
    { id: '4:3', label: '4:3', w: 4, h: 3 },
    { id: '3:2', label: '3:2', w: 3, h: 2 },
    { id: '16:10', label: '16:10', w: 16, h: 10 },
    { id: '16:9', label: '16:9', w: 16, h: 9 },
    { id: '2:1', label: '2:1', w: 2, h: 1 },
    { id: '21:9', label: '21:9', w: 21, h: 9 },
    { id: '3:1', label: '3:1', w: 3, h: 1 },
    { id: '4:1', label: '4:1', w: 4, h: 1 }
  ];

  /**
   * Ступени размера задаются ПЛОЩАДЬЮ, а не длинной стороной: время генерации
   * и память зависят от числа пикселей, а не от формы листа. Каждая ступень
   * вдвое больше предыдущей; 3:2 + «Огромная» — это ровно 6000 × 4000.
   */
  const SHEET_STEPS = [
    { id: 'xs', name: 'Набросок', mp: 1.5 },
    { id: 's', name: 'Малая', mp: 3 },
    { id: 'm', name: 'Стандарт', mp: 6 },
    { id: 'l', name: 'Большая', mp: 12 },
    { id: 'xl', name: 'Огромная', mp: 24 }
  ];

  /** Прежние пять размеров — как привычный ярлык, а не единственный выбор. */
  const LEGACY_SIZES = [
    { w: 1600, h: 1200, name: '1600 × 1200', note: '4:3 · быстрая' },
    { w: 2400, h: 1600, name: '2400 × 1600', note: '3:2 · баланс' },
    { w: 3200, h: 2400, name: '3200 × 2400', note: '4:3 · для печати' },
    { w: 4096, h: 2731, name: '4096 × 2731', note: '3:2 · детальный мир' },
    { w: 6000, h: 4000, name: '6000 × 4000', note: '3:2 · 24 Мп' }
  ];

  // Пределы этой версии, а не «природы»: карта целиком живёт в памяти
  // (SDF = w×h байт, экспорт = 4 байта на пиксель), поэтому 24 Мп — потолок
  // до чанков. Сторона ограничена ещё и преобразованием расстояний (dtV).
  const SHEET_LIMITS = { minSide: 320, maxSide: 16384, minMp: 0.1, maxMp: 24 };

  /**
   * Слои, которые генератор реально умеет выключать. Галочка — «слой есть»,
   * ползунок в «Расширенных» — «насколько сильно». Остального (биомы, климат,
   * подписи) в генераторе нет, и галочек на несуществующее мы не рисуем.
   */
  const LAYERS = [
    { id: 'rivers', label: 'Реки и озёра', hint: 'русла по уклону, озёра в низинах' },
    { id: 'islands', label: 'Острова', hint: 'дуги, цепочки и одиночные' },
    { id: 'coast', label: 'Изрезанный берег', hint: 'мысы и бухты; без неё линия ровная' }
  ];

  /** Сила слоя по умолчанию: подставляется, если карту открыли с выключенным слоем. */
  const LAYER_INTENSITY = { rivers: 40, islands: 55, coast: 65 };

  const DEFAULT_SHEET = { w: 3000, h: 2000 };

  // Силуэты типов мира: не превью генерации, а значок «сколько и каких пятен».
  const TYPE_GLYPHS = {
    clusters: '<ellipse cx="10" cy="10" rx="6" ry="5"/><ellipse cx="23" cy="6" rx="4" ry="3"/><ellipse cx="26" cy="15" rx="2.4" ry="2"/><ellipse cx="6" cy="18" rx="1.7" ry="1.4"/>',
    archipelago: '<ellipse cx="7" cy="6" rx="1.7" ry="1.5"/><ellipse cx="13" cy="12" rx="1.4" ry="1.2"/><ellipse cx="19" cy="6" rx="1.5" ry="1.3"/><ellipse cx="24" cy="13" rx="2" ry="1.6"/><ellipse cx="28" cy="6" rx="1.2" ry="1"/><ellipse cx="10" cy="17" rx="1.3" ry="1.1"/><ellipse cx="20" cy="17" rx="1.1" ry="0.9"/>',
    twoContinents: '<ellipse cx="9" cy="10" rx="6" ry="4.6"/><ellipse cx="24" cy="9" rx="5.4" ry="4.8"/><ellipse cx="27" cy="16" rx="1.7" ry="1.3"/>',
    supercontinent: '<ellipse cx="16" cy="10" rx="11" ry="6.2"/><ellipse cx="28" cy="16" rx="2.6" ry="1.8"/>',
    pangaea: '<ellipse cx="17" cy="10" rx="8" ry="6.4"/><ellipse cx="10" cy="6" rx="5.4" ry="4.2"/><ellipse cx="9" cy="15" rx="4.4" ry="3.6"/>',
    threeEqual: '<ellipse cx="6" cy="10" rx="4.4" ry="4.2"/><ellipse cx="16" cy="8" rx="4.6" ry="4.8"/><ellipse cx="26" cy="11" rx="4.4" ry="3.8"/>',
    shattered: '<ellipse cx="7" cy="7" rx="3.4" ry="2.8"/><ellipse cx="16" cy="6" rx="3" ry="2.6"/><ellipse cx="25" cy="8" rx="3.4" ry="3"/><ellipse cx="10" cy="15" rx="3.2" ry="2.6"/><ellipse cx="19" cy="14" rx="3.6" ry="3"/><ellipse cx="28" cy="16" rx="2.4" ry="2"/>',
    ocean: '<ellipse cx="8" cy="7" rx="1.5" ry="1.2"/><ellipse cx="19" cy="14" rx="1.9" ry="1.4"/><ellipse cx="27" cy="6" rx="1.1" ry="0.9"/><ellipse cx="14" cy="16" rx="0.9" ry="0.8"/>'
  };

  // Поля оформления карты: основные и производные цвета. Всё это лежит
  // в файле карты (palette), поэтому не смешивается с темой интерфейса.
  const MAP_COLOR_FIELDS = [
    { key: 'land', label: 'Суша' },
    { key: 'veg', label: 'Растительность' },
    { key: 'sea', label: 'Море' },
    { key: 'seaShallow', label: 'Отмель' },
    { key: 'seaFoam', label: 'Прибой' },
    { key: 'coast', label: 'Берег' },
    { key: 'river', label: 'Реки' },
    { key: 'shadow', label: 'Тени' },
    { key: 'frame', label: 'Рамка листа' }
  ];

  // Поля темы интерфейса: хранятся в theme.json, а не в карте.
  const UI_COLOR_FIELDS = [
    { key: 'bg', label: 'Фон приложения' },
    { key: 'panel', label: 'Панели' },
    { key: 'panel2', label: 'Поля и кнопки' },
    { key: 'card', label: 'Карточки и окна' },
    { key: 'line', label: 'Линии' },
    { key: 'text', label: 'Текст' },
    { key: 'textDim', label: 'Вторичный текст' },
    { key: 'textFaint', label: 'Тихий текст' },
    { key: 'accent', label: 'Акцент' }
  ];

  const state = {
    doc: null,
    view: null,
    tool: 'land',
    brush: { size: 120, strength: 0.7, soft: 0.6 },
    palette: PRESETS[0],
    mapStyle: Appearance.normalizeMapStyle(),
    textures: { land: null, water: null },
    uiTheme: Appearance.normalizeUiTheme(),
    customizeOpen: false,
    customizeTab: 'map',
    textureCache: new Map(),
    textureLibrary: [],
    textureLibraryReady: false,
    lastAppearanceTimer: 0,
    lastAppearanceLoaded: false,
    lastAppearancePromise: null,
    appearanceRaf: 0,
    previewTimer: 0,
    themeSaveTimer: 0,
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
    // Лист новой карты. Единственный источник правды — пара w×h;
    // sheet.aspect/sheet.step только подсвечивают выбранные чипы.
    sheet: { w: DEFAULT_SHEET.w, h: DEFAULT_SHEET.h, aspect: '3:2', step: 'm', lock: false },
    sheetClamped: false,
    layers: { rivers: true, islands: true, coast: true },
    seed: 0,
    empty: false,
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
    const world = doc.world;
    const type = world && world.params && WorldTypes[world.params.worldType];
    el.metaWorld.textContent = world ? (type ? type.label : 'сгенерирован') : 'вручную';
    el.metaSeed.textContent = world && world.seed != null ? String(world.seed) : '—';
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

  async function newMap(w, h, palette, opts = {}) {
    const skipWorld = !!opts.skipWorld;
    busy(skipWorld ? 'Готовим чистый лист…' : 'Создаём карту…');
    el.docName.textContent = 'Новая карта';
    state.docName = 'Новая карта';
    await new Promise((r) => setTimeout(r, 20));

    const doc = new MapDoc(w, h, palette || state.palette);
    doc.setStyle(state.mapStyle);
    doc.setTextures(state.textures);
    state.doc = doc;
    state.hasMap = true;
    state.empty = skipWorld;
    state.stamps = [];
    state.sel = [];
    state.marquee = null;
    state.undo = [];
    state.redo = [];
    state.palette = doc.palette;
    scheduleLastAppearanceSave();
    if (state.view) {
      state.view.resize();
      state.view.resetTiles();
      state.view.fit(doc);
    }
    syncCustomizer();
    updateMeta();
    drawScene();
    updateZoomLabel();

    if (!skipWorld) await generateWorld({ initial: true, seed: state.seed });
    idle();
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
  }

  // ------------------------------------------------------------- генератор

  /**
   * Генерация мира по параметрам стартового экрана. Вызывается только при
   * создании карты: в редакторе кнопки «Сгенерировать мир» больше нет, поэтому
   * в историю генерация не пишется — у новой карты чистое «отменить».
   */
  async function generateWorld(options = {}) {
    if (state.generating || !state.doc) return;
    const doc = state.doc;
    state.generating = true;

    const seed = clampSeed(options.seed != null ? options.seed : state.seed);
    state.seed = seed;
    const params = genParams();

    busy('Генерируем мир… 0%');
    try {
      const world = await WorldGen.generate(
        { w: doc.w, h: doc.h, seed, ...params },
        (stage, ratio) => setBusyText(`${stage}… ${Math.round(ratio * 100)}%`)
      );
      doc.applyWorld(world);
      doc.rebuildSdfAll();
      state.view.resetTiles();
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

  /** Параметры мира из меню: снятая галочка слоя обнуляет свой ползунок. */
  function genParams() {
    return {
      landShare: state.gen.land / 100,
      worldType: state.gen.type,
      clusters: state.gen.clusters,
      continents: state.gen.continents,
      plates: state.gen.plates,
      islands: state.layers.islands ? state.gen.islands / 100 : 0,
      coast: state.layers.coast ? state.gen.coast / 100 : 0,
      rivers: state.layers.rivers ? state.gen.rivers / 100 : 0
    };
  }

  function clampSeed(value) {
    const n = Math.abs(Math.trunc(Number(value) || 0)) | 0;
    return n > 0 ? n : randomSeed();
  }

  function randomSeed() {
    return 1 + ((Math.random() * 2147483645) | 0);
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
    if (state.customizeOpen) closeCustomize();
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

  // ------------------------------------------------------------- оформление
  //
  // Два независимых слоя:
  //  • карта — palette + mapStyle + textures, всё уезжает в .wmap;
  //  • интерфейс — uiTheme + ui-текстура, всё уезжает в theme.json.
  // Ни одна функция ниже не пишет одно в другое.

  function paletteColor(key) {
    const p = state.palette || {};
    const value = p[key];
    if (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)) return value;
    if (key === 'frame') return '#dcc8a0';
    if (key === 'sea') return '#5f8492';
    const colors = state.doc && state.doc.colors;
    const derived = {
      land: 'landMid',
      veg: 'veg',
      seaShallow: 'seaShallow',
      seaFoam: 'seaFoam',
      coast: 'coast',
      river: 'river',
      shadow: 'shadow'
    };
    const rgb = colors && colors[derived[key]];
    return rgb ? Appearance.rgbToHex(rgb) : '#000000';
  }

  function queueAppearance() {
    setDirty(true);
    schedulePreview();
    scheduleLastAppearanceSave();
    if (state.appearanceRaf) return;
    state.appearanceRaf = requestAnimationFrame(() => {
      state.appearanceRaf = 0;
      if (!state.doc) return;
      state.doc.setPalette(state.palette);
      state.doc.setStyle(state.mapStyle);
      if (state.view) {
        state.view.resetTiles();
        drawScene();
      }
    });
  }

  function setMapPalette(palette) {
    state.palette = Object.assign({}, palette);
    if (state.doc) {
      state.doc.setPalette(state.palette);
      state.palette = state.doc.palette;
    }
    syncMapControls();
    queueAppearance();
  }

  function setMapColor(key, value) {
    const current = paletteColor(key);
    if (String(current).toLowerCase() === String(value).toLowerCase()) return;
    setMapPalette(Object.assign({}, state.palette, {
      [key]: value,
      id: 'custom',
      name: 'Своя'
    }));
  }

  function applyMapPreset(preset) {
    setMapPalette(Object.assign({}, preset));
  }

  function setMapShore(value) {
    setMapPalette(Object.assign({}, state.palette, {
      shore: clamp(Math.round(Number(value) || 0), 0, 200),
      id: 'custom',
      name: 'Своя'
    }));
  }

  function applyMapStyle(patch) {
    state.mapStyle = Appearance.normalizeMapStyle(Object.assign({}, state.mapStyle, patch));
    if (state.doc) state.doc.setStyle(state.mapStyle);
    syncMapStyleControls();
    queueAppearance();
  }

  // ------------------------------------------------------ текстуры карты

  function loadImage(dataUrl) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Не удалось прочитать изображение'));
      img.src = dataUrl;
    });
  }

  /**
   * Привести любую картинку к 512×512 (степень двойки), обрезая по центру.
   * Такой размер достаточен для бесшовной текстуры и не раздувает .wmap.
   */
  function normalizeTextureImage(img, sourceDataUrl) {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    const scale = Math.max(size / img.width, size / img.height);
    const w = img.width * scale;
    const h = img.height * scale;
    ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
    const imageData = ctx.getImageData(0, 0, size, size);
    let hasAlpha = false;
    const data = imageData.data;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] < 250) {
        hasAlpha = true;
        break;
      }
    }
    // Уже нормализованную текстуру не перекодируем повторно: иначе каждое
    // сохранение и открытие карты чуть-чуть ухудшало бы JPEG. BMP/WebP и
    // непрозрачный PNG переводим в более компактный формат.
    const src = String(sourceDataUrl || '');
    const keepOriginal = img.width === size && img.height === size &&
      (/^data:image\/jpe?g/i.test(src) || (hasAlpha && /^data:image\/png/i.test(src)));
    const dataUrl = keepOriginal
      ? sourceDataUrl
      : canvas.toDataURL(hasAlpha ? 'image/png' : 'image/jpeg', 0.9);
    return { dataUrl, w: size, h: size, data };
  }

  async function makeTextureEntry(dataUrl) {
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
      throw new Error('Это не картинка');
    }
    if (state.textureCache.has(dataUrl)) return state.textureCache.get(dataUrl);
    const img = await loadImage(dataUrl);
    const entry = normalizeTextureImage(img, dataUrl);
    state.textureCache.set(dataUrl, entry);
    while (state.textureCache.size > 8) {
      state.textureCache.delete(state.textureCache.keys().next().value);
    }
    return entry;
  }

  function applyTexturesToDoc() {
    if (state.doc) state.doc.setTextures(state.textures);
    if (state.view) state.view.resetTiles();
    drawScene();
    scheduleLastAppearanceSave();
  }

  // ------------------------------------------------ личная библиотека текстур

  async function loadTextureLibrary() {
    try {
      const res = await window.api.listTextures();
      state.textureLibrary = Array.isArray(res && res.items) ? res.items : [];
      state.textureLibraryReady = true;
      renderTextureLibrary();
    } catch {
      state.textureLibrary = [];
      state.textureLibraryReady = true;
      renderTextureLibrary();
    }
  }

  async function saveTextureToLibrary(entry, name) {
    if (!entry || !entry.dataUrl) return null;
    try {
      const res = await window.api.saveTexture({
        name: name || entry.name || 'Текстура',
        dataUrl: entry.dataUrl,
        width: entry.w,
        height: entry.h
      });
      if (!res || !res.ok) return null;
      entry.libraryId = res.item.id;
      entry.name = res.item.name;
      await loadTextureLibrary();
      return res.item;
    } catch {
      return null;
    }
  }

  function libraryItemById(id) {
    return state.textureLibrary.find((item) => item.id === id) || null;
  }

  async function applyLibraryTexture(item, target) {
    if (!item) return;
    try {
      const entry = await makeTextureEntry(item.dataUrl);
      entry.libraryId = item.id;
      entry.name = item.name;
      if (target === 'ui') {
        state.uiTheme = Appearance.normalizeUiTheme(Object.assign({}, state.uiTheme, {
          texture: entry.dataUrl,
          id: 'custom',
          name: 'Своя'
        }));
        applyUiThemeToApp();
        syncUiControls();
        scheduleThemeSave();
        el.custStatus.textContent = `Текстура меню · ${item.name}`;
        return;
      }
      const kind = target === 'water' ? 'water' : 'land';
      state.textures[kind] = entry;
      applyTexturesToDoc();
      setDirty(true);
      syncTextureCards();
      schedulePreview();
      scheduleLastAppearanceSave();
      el.custStatus.textContent = `Текстура ${kind === 'water' ? 'воды' : 'суши'} · ${item.name}`;
    } catch (err) {
      alert('Не удалось применить текстуру: ' + err.message);
    }
  }

  async function deleteLibraryTexture(item) {
    if (!item) return;
    if (!window.confirm(`Удалить «${item.name}» из библиотеки? Текущая карта сохранит свою копию текстуры.`)) return;
    try {
      await window.api.deleteTexture(item.id);
      if (state.textures.land && state.textures.land.libraryId === item.id) state.textures.land.libraryId = null;
      if (state.textures.water && state.textures.water.libraryId === item.id) state.textures.water.libraryId = null;
      await loadTextureLibrary();
      scheduleLastAppearanceSave();
      el.custStatus.textContent = `«${item.name}» удалена из библиотеки`;
    } catch (err) {
      alert('Не удалось удалить текстуру: ' + err.message);
    }
  }

  async function chooseLibraryTexture() {
    const res = await window.api.chooseTexture();
    if (!res || !res.ok) {
      if (res && res.error) alert('Не удалось загрузить текстуру: ' + res.error);
      return;
    }
    try {
      el.custStatus.textContent = 'Добавляем текстуру в библиотеку…';
      const entry = await makeTextureEntry(res.dataUrl);
      const item = await saveTextureToLibrary(entry, res.name);
      if (item) {
        el.custStatus.textContent = `${item.name} · в библиотеке`;
        switchCustomizeTab('library');
      }
    } catch (err) {
      alert('Не удалось добавить текстуру: ' + err.message);
    }
  }

  function renderTextureLibrary() {
    if (!el.custLibrary) return;
    const copy = fillSection(
      el.custLibrary,
      'Мои текстуры',
      'Всё, что вы загрузили, остаётся здесь после перезапуска. Отсюда текстуру можно направить в сушу, воду или меню — это по-прежнему разные настройки.'
    );
    const toolbar = document.createElement('div');
    toolbar.className = 'cust-lib-toolbar';
    const count = document.createElement('span');
    count.className = 'cust-lib-count';
    count.textContent = state.textureLibraryReady
      ? `${state.textureLibrary.length} ${plural(state.textureLibrary.length, 'текстура', 'текстуры', 'текстур')}`
      : 'загружаем…';
    const actions = document.createElement('div');
    actions.className = 'cust-lib-toolbar-actions';
    const add = document.createElement('button');
    add.type = 'button';
    add.className = 'btn btn-ghost';
    add.textContent = 'Добавить…';
    add.addEventListener('click', chooseLibraryTexture);
    const folder = document.createElement('button');
    folder.type = 'button';
    folder.className = 'btn btn-ghost';
    folder.textContent = 'Папка текстур';
    folder.addEventListener('click', () => window.api.revealTextures());
    actions.append(add, folder);
    toolbar.append(count, actions);
    copy.appendChild(toolbar);

    if (!state.textureLibrary.length) {
      const empty = document.createElement('div');
      empty.className = 'cust-lib-empty';
      empty.textContent = state.textureLibraryReady
        ? 'Пока пусто. Загрузите PNG или JPG — текстура появится здесь и будет доступна в следующий раз.'
        : 'Читаем папку текстур…';
      copy.appendChild(empty);
      return;
    }

    const grid = document.createElement('div');
    grid.className = 'cust-lib-grid';
    for (const item of state.textureLibrary) {
      const tile = document.createElement('div');
      tile.className = 'cust-lib-tile';
      const preview = document.createElement('div');
      preview.className = 'cust-lib-preview';
      const img = document.createElement('img');
      img.alt = item.name;
      img.src = item.dataUrl;
      img.loading = 'lazy';
      preview.appendChild(img);
      const name = document.createElement('div');
      name.className = 'cust-lib-name';
      name.textContent = item.name;
      name.title = item.name;
      const row = document.createElement('div');
      row.className = 'cust-lib-actions';
      const use = (target, label, cls) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = cls || '';
        b.dataset.libUse = target;
        b.textContent = label;
        b.addEventListener('click', () => applyLibraryTexture(item, target));
        row.appendChild(b);
      };
      use('land', 'В сушу');
      use('water', 'В воду');
      use('ui', 'В меню', 'lib-wide');
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'lib-delete lib-wide';
      del.dataset.libDelete = item.id;
      del.textContent = 'Удалить из библиотеки';
      del.addEventListener('click', () => deleteLibraryTexture(item));
      row.appendChild(del);
      tile.append(preview, name, row);
      grid.appendChild(tile);
    }
    copy.appendChild(grid);
  }

  // ------------------------------------------- последнее оформление карты

  function lastAppearancePayload() {
    return {
      palette: state.palette,
      style: state.mapStyle,
      textures: {
        land: state.textures.land ? {
          dataUrl: state.textures.land.dataUrl,
          name: state.textures.land.name || '',
          libraryId: state.textures.land.libraryId || null
        } : null,
        water: state.textures.water ? {
          dataUrl: state.textures.water.dataUrl,
          name: state.textures.water.name || '',
          libraryId: state.textures.water.libraryId || null
        } : null
      }
    };
  }

  function scheduleLastAppearanceSave() {
    if (!state.lastAppearanceLoaded) return;
    clearTimeout(state.lastAppearanceTimer);
    state.lastAppearanceTimer = setTimeout(() => {
      state.lastAppearanceTimer = 0;
      saveLastAppearanceNow();
    }, 700);
  }

  async function saveLastAppearanceNow() {
    clearTimeout(state.lastAppearanceTimer);
    state.lastAppearanceTimer = 0;
    if (!state.lastAppearanceLoaded) return;
    try {
      await window.api.setAppearance(lastAppearancePayload());
    } catch {
      /* оформление проживёт до перезапуска */
    }
  }

  async function loadLastAppearance() {
    try {
      const saved = await window.api.getAppearance();
      if (!saved || typeof saved !== 'object') {
        state.lastAppearanceLoaded = true;
        if (state.hasMap) scheduleLastAppearanceSave();
        return;
      }
      const style = Appearance.normalizeMapStyle(saved.style);
      const palette = saved.palette && typeof saved.palette === 'object' ? saved.palette : null;
      const textures = { land: null, water: null };
      const savedTextures = saved.textures && typeof saved.textures === 'object' ? saved.textures : {};
      for (const kind of ['land', 'water']) {
        const tex = savedTextures[kind];
        if (!tex || typeof tex.dataUrl !== 'string') continue;
        try {
          const entry = await makeTextureEntry(tex.dataUrl);
          entry.libraryId = typeof tex.libraryId === 'string' ? tex.libraryId : null;
          entry.name = typeof tex.name === 'string' ? tex.name : '';
          textures[kind] = entry;
        } catch {
          /* битую текстуру пропускаем */
        }
      }
      if (state.hasMap) {
        state.lastAppearanceLoaded = true;
        scheduleLastAppearanceSave();
        return;
      }
      state.mapStyle = style;
      state.textures = textures;
      if (palette) state.palette = Object.assign({}, PRESETS[0], palette);
      if (state.doc) {
        state.doc.setPalette(state.palette);
        state.palette = state.doc.palette;
        state.doc.setStyle(state.mapStyle);
        state.doc.setTextures(state.textures);
      }
      if (state.view) state.view.resetTiles();
      syncCustomizer();
      drawScene();
      state.lastAppearanceLoaded = true;
    } catch {
      state.lastAppearanceLoaded = true;
    }
  }

  async function chooseMapTexture(kind) {
    const res = await window.api.chooseTexture();
    if (!res || !res.ok) {
      if (res && res.error) alert('Не удалось загрузить текстуру: ' + res.error);
      return;
    }
    try {
      el.custStatus.textContent = 'Готовим текстуру…';
      const entry = await makeTextureEntry(res.dataUrl);
      entry.name = res.name;
      await saveTextureToLibrary(entry, res.name);
      state.textures[kind] = entry;
      applyTexturesToDoc();
      setDirty(true);
      syncTextureCards();
      schedulePreview();
      el.custStatus.textContent = `${kind === 'land' ? 'Текстура суши' : 'Текстура воды'} · ${res.name} · 512×512`;
    } catch (err) {
      alert('Не удалось загрузить текстуру: ' + err.message);
      el.custStatus.textContent = 'Изменения применяются сразу';
    }
  }

  function clearMapTexture(kind) {
    state.textures[kind] = null;
    applyTexturesToDoc();
    setDirty(true);
    syncTextureCards();
    schedulePreview();
    el.custStatus.textContent = kind === 'land' ? 'Текстура суши убрана' : 'Текстура воды убрана';
  }

  // ---------------------------------------------------- тема интерфейса

  function updateViewTheme() {
    if (!state.view) return;
    const t = state.uiTheme;
    const dark = Appearance.isDark(t.bg);
    state.view.setUiTheme({
      stage1: Appearance.mixHex(t.bg, t.panel, 0.55),
      stage2: Appearance.mixHex(t.bg, '#000000', dark ? 0.45 : 0.12),
      grid: Appearance.hexToRgba(t.text, dark ? 0.075 : 0.09),
      gridMajor: Appearance.hexToRgba(t.text, dark ? 0.13 : 0.15)
    });
  }

  function applyUiThemeToApp() {
    state.uiTheme = Appearance.applyUiTheme(state.uiTheme);
    updateViewTheme();
    drawScene();
  }

  function setUiColor(key, value) {
    if (String(state.uiTheme[key]).toLowerCase() === String(value).toLowerCase()) return;
    state.uiTheme = Appearance.normalizeUiTheme(Object.assign({}, state.uiTheme, {
      [key]: value,
      id: 'custom',
      name: 'Своя'
    }));
    applyUiThemeToApp();
    syncUiControls();
    scheduleThemeSave();
  }

  function applyUiPreset(preset) {
    state.uiTheme = Appearance.normalizeUiTheme(Object.assign({}, preset, {
      id: preset.id,
      name: preset.name,
      texture: state.uiTheme.texture,
      textureOpacity: state.uiTheme.textureOpacity
    }));
    applyUiThemeToApp();
    syncUiControls();
    scheduleThemeSave();
  }

  function scheduleThemeSave() {
    clearTimeout(state.themeSaveTimer);
    state.themeSaveTimer = setTimeout(() => {
      state.themeSaveTimer = 0;
      saveThemeNow();
    }, 400);
  }

  async function saveThemeNow() {
    clearTimeout(state.themeSaveTimer);
    state.themeSaveTimer = 0;
    try {
      await window.api.setTheme(state.uiTheme);
    } catch {
      /* тема проживёт до перезапуска */
    }
  }

  async function loadTheme() {
    try {
      const saved = await window.api.getTheme();
      if (saved) {
        state.uiTheme = Appearance.normalizeUiTheme(saved);
        applyUiThemeToApp();
        syncUiControls();
      }
    } catch {
      /* остаёмся на теме по умолчанию */
    }
  }

  async function chooseUiTexture() {
    const res = await window.api.chooseTexture();
    if (!res || !res.ok) {
      if (res && res.error) alert('Не удалось загрузить текстуру: ' + res.error);
      return;
    }
    try {
      el.custStatus.textContent = 'Готовим текстуру интерфейса…';
      const entry = await makeTextureEntry(res.dataUrl);
      entry.name = res.name;
      await saveTextureToLibrary(entry, res.name);
      state.uiTheme = Appearance.normalizeUiTheme(Object.assign({}, state.uiTheme, {
        texture: entry.dataUrl,
        id: 'custom',
        name: 'Своя'
      }));
      applyUiThemeToApp();
      syncUiControls();
      scheduleThemeSave();
      el.custStatus.textContent = `Текстура интерфейса · ${res.name}`;
    } catch (err) {
      alert('Не удалось загрузить текстуру: ' + err.message);
      el.custStatus.textContent = 'Изменения применяются сразу';
    }
  }

  function clearUiTexture() {
    state.uiTheme = Appearance.normalizeUiTheme(Object.assign({}, state.uiTheme, {
      texture: null,
      id: 'custom',
      name: 'Своя'
    }));
    applyUiThemeToApp();
    syncUiControls();
    scheduleThemeSave();
    el.custStatus.textContent = 'Текстура интерфейса убрана';
  }

  function resetMapAppearance() {
    state.palette = Object.assign({}, PRESETS[0]);
    state.mapStyle = Appearance.normalizeMapStyle();
    state.textures = { land: null, water: null };
    if (state.doc) {
      state.doc.setPalette(state.palette);
      state.palette = state.doc.palette;
      state.doc.setStyle(state.mapStyle);
      state.doc.setTextures(state.textures);
    }
    if (state.view) state.view.resetTiles();
    setDirty(true);
    scheduleLastAppearanceSave();
    syncCustomizer();
    drawScene();
    el.custStatus.textContent = 'Оформление карты сброшено';
  }

  function resetUiAppearance() {
    state.uiTheme = Appearance.normalizeUiTheme(Appearance.DEFAULT_UI_THEME);
    applyUiThemeToApp();
    syncUiControls();
    scheduleThemeSave();
    el.custStatus.textContent = 'Оформление интерфейса сброшено';
  }

  /** Загрузить оформление из .wmap. Тема интерфейса сюда не входит. */
  async function applyLoadedAppearance(doc, appearance) {
    const style = Appearance.normalizeMapStyle(appearance && appearance.style);
    state.palette = doc.palette;
    state.mapStyle = style;
    doc.setStyle(style);
    state.textures = { land: null, water: null };
    const textures = appearance && appearance.textures;
    if (textures) {
      for (const kind of ['land', 'water']) {
        if (!textures[kind]) continue;
        try {
          state.textures[kind] = await makeTextureEntry(textures[kind]);
        } catch (err) {
          console.warn('Текстура из карты не загрузилась:', err.message);
        }
      }
    }
    doc.setTextures(state.textures);
    scheduleLastAppearanceSave();
  }

  // ----------------------------------------------------- разметка ателье

  function fillSection(host, title, note) {
    host.innerHTML = '';
    const head = document.createElement('div');
    head.className = 'cust-section-head';
    const copy = document.createElement('div');
    copy.className = 'cust-section-copy';
    const t = document.createElement('div');
    t.className = 'cust-section-title';
    t.textContent = title;
    copy.appendChild(t);
    if (note) {
      const n = document.createElement('div');
      n.className = 'cust-section-note';
      n.textContent = note;
      copy.appendChild(n);
    }
    head.appendChild(copy);
    host.appendChild(head);
    return copy;
  }

  function makeColorRow(parent, field, kind, onInput) {
    const row = document.createElement('label');
    row.className = 'cust-color';
    const input = document.createElement('input');
    input.type = 'color';
    input.dataset[kind === 'map' ? 'mapColor' : 'themeColor'] = field.key;
    const value = kind === 'map' ? paletteColor(field.key) : state.uiTheme[field.key];
    input.value = value;
    const text = document.createElement('span');
    text.className = 'cust-color-text';
    const name = document.createElement('span');
    name.className = 'cust-color-name';
    name.textContent = field.label;
    const code = document.createElement('span');
    code.className = 'cust-color-code';
    code.textContent = value.toUpperCase();
    text.append(name, code);
    const handler = () => {
      code.textContent = input.value.toUpperCase();
      onInput(field.key, input.value);
    };
    input.addEventListener('input', handler);
    input.addEventListener('change', handler);
    row.append(input, text);
    parent.appendChild(row);
    return { input, code };
  }

  function makeRange(parent, opts) {
    const row = document.createElement('div');
    row.className = 'cust-range';
    const head = document.createElement('div');
    head.className = 'cust-range-head';
    const label = document.createElement('span');
    label.textContent = opts.label;
    const valueEl = document.createElement('b');
    valueEl.textContent = opts.format(opts.value);
    head.append(label, valueEl);
    const input = document.createElement('input');
    input.type = 'range';
    input.min = String(opts.min);
    input.max = String(opts.max);
    input.step = String(opts.step);
    input.value = String(opts.value);
    if (opts.dataAttr) input.setAttribute(opts.dataAttr, opts.key);
    input.addEventListener('input', () => {
      const v = Number(input.value);
      valueEl.textContent = opts.format(v);
      opts.onInput(v);
    });
    row.append(head, input);
    if (opts.hint) {
      const hint = document.createElement('div');
      hint.className = 'cust-range-hint';
      hint.textContent = opts.hint;
      row.appendChild(hint);
    }
    parent.appendChild(row);
    return { input, valueEl, format: opts.format };
  }

  function makeSelect(parent, opts) {
    const row = document.createElement('div');
    row.className = 'cust-select-row';
    const label = document.createElement('span');
    label.textContent = opts.label;
    const select = document.createElement('select');
    select.className = 'cust-select';
    if (opts.dataAttr) select.setAttribute(opts.dataAttr, opts.key);
    for (const item of opts.options) {
      const option = document.createElement('option');
      option.value = item.value;
      option.textContent = item.label;
      select.appendChild(option);
    }
    select.value = opts.value;
    select.addEventListener('change', () => opts.onChange(select.value));
    row.append(label, select);
    parent.appendChild(row);
    return select;
  }

  function makeTextureCard(parent, kind) {
    const isLand = kind === 'land';
    const card = document.createElement('div');
    card.className = 'tex-card';
    const head = document.createElement('div');
    head.className = 'tex-card-head';
    const title = document.createElement('span');
    title.className = 'tex-card-title';
    title.textContent = isLand ? 'Текстура суши' : 'Текстура воды';
    const hint = document.createElement('span');
    hint.className = 'tex-card-hint';
    hint.textContent = '512 × 512';
    head.append(title, hint);

    const preview = document.createElement('div');
    preview.className = 'tex-preview';
    preview.dataset.texPreview = kind;

    const actions = document.createElement('div');
    actions.className = 'tex-actions';
    const upload = document.createElement('button');
    upload.type = 'button';
    upload.className = 'btn btn-ghost';
    upload.dataset.texUpload = kind;
    upload.textContent = 'Загрузить…';
    upload.addEventListener('click', () => chooseMapTexture(kind));
    const clear = document.createElement('button');
    clear.type = 'button';
    clear.className = 'btn btn-ghost btn-danger';
    clear.dataset.texClear = kind;
    clear.textContent = 'Убрать';
    clear.disabled = true;
    clear.addEventListener('click', () => clearMapTexture(kind));
    actions.append(upload, clear);

    card.append(head, preview, actions);
    parent.appendChild(card);
    return { preview, clear };
  }

  function buildMapPresets() {
    const host = el.custMapPresets;
    fillSection(host, 'Стиль карты', 'Готовая палитра — быстрый старт. Дальше любой цвет можно поправить вручную.');
    const grid = document.createElement('div');
    grid.className = 'cust-presets';
    for (const preset of PRESETS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'cust-preset';
      b.dataset.preset = preset.id;
      const swatch = document.createElement('span');
      swatch.className = 'cust-preset-swatch';
      swatch.style.background = `linear-gradient(135deg, ${preset.land} 0 52%, ${preset.sea} 52% 79%, ${preset.coast} 79% 100%)`;
      const name = document.createElement('span');
      name.className = 'cust-preset-name';
      name.textContent = preset.name;
      const sub = document.createElement('span');
      sub.className = 'cust-preset-sub';
      sub.textContent = `${preset.shore} px отмель`;
      b.append(swatch, name, sub);
      b.addEventListener('click', () => {
        applyMapPreset(preset);
        el.custStatus.textContent = `Палитра «${preset.name}»`;
      });
      grid.appendChild(b);
    }
    host.appendChild(grid);
    el.mapPresetButtons = Array.from(grid.children);
  }

  function buildMapPreview() {
    const host = el.custMapPreview;
    fillSection(host, 'Превью', 'Так лист выглядит с текущими цветами, текстурами и атмосферой.');
    const frame = document.createElement('div');
    frame.className = 'cust-preview-frame';
    const canvas = document.createElement('canvas');
    canvas.width = 560;
    canvas.height = 320;
    frame.appendChild(canvas);
    const caption = document.createElement('div');
    caption.className = 'cust-preview-caption';
    const left = document.createElement('span');
    left.id = 'cust-preview-note';
    left.textContent = '—';
    const right = document.createElement('span');
    right.id = 'cust-preview-size';
    right.textContent = '';
    caption.append(left, right);
    host.append(frame, caption);
    el.custPreview = canvas;
    el.custPreviewNote = left;
    el.custPreviewSize = right;
  }

  function buildMapColors() {
    const host = el.custMapColors;
    fillSection(host, 'Цвета карты', 'Почти всё, из чего складывается лист: суша, вода, берег, реки, тени и рамка.');
    const grid = document.createElement('div');
    grid.className = 'cust-color-grid';
    el.mapColorInputs = {};
    for (const field of MAP_COLOR_FIELDS) {
      el.mapColorInputs[field.key] = makeColorRow(grid, field, 'map', setMapColor);
    }
    host.appendChild(grid);
    const shore = makeRange(host, {
      label: 'Ширина отмели',
      min: 0,
      max: 200,
      step: 2,
      value: state.palette.shore == null ? 40 : state.palette.shore,
      format: (v) => `${v} px`,
      dataAttr: 'data-shore',
      key: 'shore',
      onInput: setMapShore,
      hint: 'Сколько пикселей от берега уходит на светлую отмель.'
    });
    el.shoreRange = shore.input;
    el.shoreValue = shore.valueEl;
  }

  function buildMapTextures() {
    const host = el.custMapTextures;
    fillSection(host, 'Текстуры карты', 'Свои бесшовные PNG или JPG. Каждая текстура приводится к 512 × 512 и хранится внутри .wmap — карту можно передать вместе с ней. Загруженное остаётся в «Библиотеке».');
    const grid = document.createElement('div');
    grid.className = 'cust-tex-grid';
    el.texCards = {
      land: makeTextureCard(grid, 'land'),
      water: makeTextureCard(grid, 'water')
    };
    host.appendChild(grid);

    el.textureScaleRange = makeRange(host, {
      label: 'Масштаб текстуры',
      min: 64,
      max: 2048,
      step: 32,
      value: state.mapStyle.textureScale,
      format: (v) => `${v} px`,
      dataAttr: 'data-style',
      key: 'textureScale',
      onInput: (v) => applyMapStyle({ textureScale: v }),
      hint: 'Один повтор текстуры на столько мировых пикселей.'
    });
    el.textureStrengthRange = makeRange(host, {
      label: 'Сила текстуры',
      min: 0,
      max: 100,
      step: 1,
      value: Math.round(state.mapStyle.textureStrength * 100),
      format: (v) => `${v}%`,
      dataAttr: 'data-style',
      key: 'textureStrength',
      onInput: (v) => applyMapStyle({ textureStrength: v / 100 })
    });
    el.textureBlendSelect = makeSelect(host, {
      label: 'Способ наложения',
      value: state.mapStyle.textureBlend,
      dataAttr: 'data-style',
      key: 'textureBlend',
      options: [
        { value: 'multiply', label: 'Умножение — цвет карты просвечивает' },
        { value: 'mix', label: 'Смешивание — текстура вместо цвета' },
        { value: 'overlay', label: 'Мягкий свет — контраст и фактура' }
      ],
      onChange: (v) => applyMapStyle({ textureBlend: v })
    });
  }

  function buildAtmosphere() {
    const host = el.custMapAtmosphere;
    fillSection(host, 'Атмосфера', 'Рваный край делает лист куском старой карты. Зерно и виньетка добавляют глубину — всё это попадает и в экспорт PNG.');
    el.styleRanges = {};
    el.styleRanges.ragged = makeRange(host, {
      label: 'Рваный край',
      min: 0,
      max: 100,
      step: 1,
      value: state.mapStyle.ragged,
      format: (v) => (v ? `${v}%` : 'выкл'),
      dataAttr: 'data-style',
      key: 'ragged',
      onInput: (v) => applyMapStyle({ ragged: v }),
      hint: 'Край листа выгрызается шумом; форма детерминирована seed карты.'
    });
    el.styleRanges.grain = makeRange(host, {
      label: 'Зерно бумаги',
      min: 0,
      max: 100,
      step: 1,
      value: state.mapStyle.grain,
      format: (v) => (v ? `${v}%` : 'выкл'),
      dataAttr: 'data-style',
      key: 'grain',
      onInput: (v) => applyMapStyle({ grain: v })
    });
    el.styleRanges.vignette = makeRange(host, {
      label: 'Виньетка',
      min: 0,
      max: 100,
      step: 1,
      value: state.mapStyle.vignette,
      format: (v) => (v ? `${v}%` : 'выкл'),
      dataAttr: 'data-style',
      key: 'vignette',
      onInput: (v) => applyMapStyle({ vignette: v })
    });
  }

  function buildUiPresets() {
    const host = el.custUiPresets;
    fillSection(host, 'Тема интерфейса', 'Готовые сочетания для оболочки. Они не трогают карту и её текстуры.');
    const grid = document.createElement('div');
    grid.className = 'cust-presets';
    for (const preset of Appearance.UI_PRESETS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'cust-preset';
      b.dataset.preset = preset.id;
      const swatch = document.createElement('span');
      swatch.className = 'cust-preset-swatch';
      swatch.style.background = `linear-gradient(135deg, ${preset.bg} 0 35%, ${preset.panel} 35% 70%, ${preset.accent} 70% 100%)`;
      const name = document.createElement('span');
      name.className = 'cust-preset-name';
      name.textContent = preset.name;
      const sub = document.createElement('span');
      sub.className = 'cust-preset-sub';
      sub.textContent = preset.accent;
      b.append(swatch, name, sub);
      b.addEventListener('click', () => {
        applyUiPreset(preset);
        el.custStatus.textContent = `Тема «${preset.name}»`;
      });
      grid.appendChild(b);
    }
    host.appendChild(grid);
    el.uiPresetButtons = Array.from(grid.children);
  }

  function buildUiColors() {
    const host = el.custUiColors;
    fillSection(host, 'Цвета интерфейса', 'Фон, панели, поля, линии, текст и акцент. Меняется вся оболочка, включая это окно.');
    const grid = document.createElement('div');
    grid.className = 'cust-color-grid';
    el.uiColorInputs = {};
    for (const field of UI_COLOR_FIELDS) {
      el.uiColorInputs[field.key] = makeColorRow(grid, field, 'ui', setUiColor);
    }
    host.appendChild(grid);
  }

  function buildUiTexture() {
    const host = el.custUiTexture;
    fillSection(host, 'Текстура интерфейса', 'Фон панелей и меню. Это отдельная текстура: она не связана с текстурой суши или воды и хранится в настройках приложения. Загруженное остаётся в «Библиотеке».');
    const card = document.createElement('div');
    card.className = 'tex-card';
    const head = document.createElement('div');
    head.className = 'tex-card-head';
    const title = document.createElement('span');
    title.className = 'tex-card-title';
    title.textContent = 'Фон меню';
    const hint = document.createElement('span');
    hint.className = 'tex-card-hint';
    hint.textContent = '512 × 512';
    head.append(title, hint);
    const preview = document.createElement('div');
    preview.className = 'tex-preview';
    preview.dataset.uiTexturePreview = '1';
    const actions = document.createElement('div');
    actions.className = 'tex-actions';
    const upload = document.createElement('button');
    upload.type = 'button';
    upload.className = 'btn btn-ghost';
    upload.dataset.uiTextureUpload = '1';
    upload.textContent = 'Загрузить…';
    upload.addEventListener('click', chooseUiTexture);
    const clear = document.createElement('button');
    clear.type = 'button';
    clear.className = 'btn btn-ghost btn-danger';
    clear.dataset.uiTextureClear = '1';
    clear.textContent = 'Убрать';
    clear.disabled = true;
    clear.addEventListener('click', clearUiTexture);
    actions.append(upload, clear);
    card.append(head, preview, actions);
    host.appendChild(card);
    el.uiTexPreview = preview;
    el.uiTexClear = clear;
    const opacity = makeRange(host, {
      label: 'Плотность текстуры',
      min: 0,
      max: 100,
      step: 1,
      value: Math.round(state.uiTheme.textureOpacity * 100),
      format: (v) => `${v}%`,
      dataAttr: 'data-ui-opacity',
      key: 'textureOpacity',
      onInput: (v) => {
        state.uiTheme = Appearance.normalizeUiTheme(Object.assign({}, state.uiTheme, {
          textureOpacity: v / 100,
          id: 'custom',
          name: 'Своя'
        }));
        applyUiThemeToApp();
        scheduleThemeSave();
      }
    });
    el.uiTextureOpacity = opacity;
  }

  function buildCustomizer() {
    buildMapPresets();
    buildMapPreview();
    buildMapColors();
    buildMapTextures();
    buildAtmosphere();
    buildUiPresets();
    buildUiColors();
    buildUiTexture();
    if (el.custLibrary) renderTextureLibrary();
  }

  // ------------------------------------------------------- синхронизация UI

  function syncMapStyleControls() {
    if (!el.styleRanges) return;
    const s = state.mapStyle;
    for (const key of ['ragged', 'grain', 'vignette']) {
      const ref = el.styleRanges[key];
      if (!ref) continue;
      ref.input.value = String(s[key]);
      ref.valueEl.textContent = ref.format(s[key]);
    }
    if (el.textureScaleRange) {
      el.textureScaleRange.input.value = String(s.textureScale);
      el.textureScaleRange.valueEl.textContent = `${s.textureScale} px`;
    }
    if (el.textureStrengthRange) {
      el.textureStrengthRange.input.value = String(Math.round(s.textureStrength * 100));
      el.textureStrengthRange.valueEl.textContent = `${Math.round(s.textureStrength * 100)}%`;
    }
    if (el.textureBlendSelect) el.textureBlendSelect.value = s.textureBlend;
  }

  function syncTextureCards() {
    if (!el.texCards) return;
    for (const kind of ['land', 'water']) {
      const card = el.texCards[kind];
      const entry = state.textures[kind];
      if (!card) continue;
      card.preview.style.backgroundImage = entry ? `url("${entry.dataUrl}")` : '';
      card.preview.classList.toggle('has-texture', Boolean(entry));
      card.clear.disabled = !entry;
    }
  }

  function syncMapControls() {
    if (el.mapPresetButtons) {
      for (const b of el.mapPresetButtons) b.classList.toggle('active', b.dataset.preset === state.palette.id);
    }
    if (el.mapColorInputs) {
      for (const field of MAP_COLOR_FIELDS) {
        const ref = el.mapColorInputs[field.key];
        if (!ref) continue;
        const value = paletteColor(field.key);
        ref.input.value = value;
        ref.code.textContent = value.toUpperCase();
      }
    }
    if (el.shoreRange) {
      const shore = state.palette.shore == null ? 40 : state.palette.shore;
      el.shoreRange.value = String(shore);
      el.shoreValue.textContent = `${shore} px`;
    }
    syncMapStyleControls();
    syncTextureCards();
  }

  function syncUiControls() {
    let activeId = state.uiTheme.id;
    if (activeId === 'custom') {
      // если цвета вручную совпали с готовой темой, подсвечиваем её
      const match = Appearance.UI_PRESETS.find((preset) => UI_COLOR_FIELDS.every((field) => preset[field.key] === state.uiTheme[field.key]));
      if (match) activeId = match.id;
    }
    if (el.uiPresetButtons) {
      for (const b of el.uiPresetButtons) b.classList.toggle('active', b.dataset.preset === activeId);
    }
    if (el.uiColorInputs) {
      for (const field of UI_COLOR_FIELDS) {
        const ref = el.uiColorInputs[field.key];
        if (!ref) continue;
        const value = state.uiTheme[field.key];
        ref.input.value = value;
        ref.code.textContent = value.toUpperCase();
      }
    }
    if (el.uiTexPreview) {
      const texture = state.uiTheme.texture;
      el.uiTexPreview.style.backgroundImage = texture ? `url("${texture}")` : '';
      el.uiTexPreview.classList.toggle('has-texture', Boolean(texture));
      if (el.uiTexClear) el.uiTexClear.disabled = !texture;
    }
    if (el.uiTextureOpacity) {
      const v = Math.round(state.uiTheme.textureOpacity * 100);
      el.uiTextureOpacity.input.value = String(v);
      el.uiTextureOpacity.valueEl.textContent = `${v}%`;
    }
  }

  function syncCustomizer() {
    if (!el.custNav) return;
    syncMapControls();
    syncUiControls();
    if (state.customizeOpen) schedulePreview();
  }

  // -------------------------------------------------------------- превью

  function schedulePreview() {
    if (!state.customizeOpen || !state.doc || !el.custPreview) return;
    clearTimeout(state.previewTimer);
    state.previewTimer = setTimeout(renderMapPreview, 80);
  }

  function renderMapPreview() {
    state.previewTimer = 0;
    if (!state.customizeOpen || !state.doc || !el.custPreview) return;
    try {
      renderMapPreviewInner();
    } catch (err) {
      console.error('Превью не отрисовалось:', err);
      if (el.custPreviewNote) el.custPreviewNote.textContent = 'Ошибка превью — смотрите консоль';
    }
  }

  function renderMapPreviewInner() {
    const doc = state.doc;
    const canvas = el.custPreview;
    const ctx = canvas.getContext('2d');
    const css = getComputedStyle(document.documentElement);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = (css.getPropertyValue('--stage') || '#0b0d11').trim();
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const pad = 16;
    const scale = Math.min((canvas.width - pad * 2) / doc.w, (canvas.height - pad * 2) / doc.h);
    const w = Math.max(1, Math.floor(doc.w * scale));
    const h = Math.max(1, Math.floor(doc.h * scale));
    const img = ctx.createImageData(w, h);
    doc.renderInto(img, w, h, 0, 0, 1 / scale);
    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    off.getContext('2d').putImageData(img, 0, 0);

    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 4;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(off, (canvas.width - w) / 2, (canvas.height - h) / 2);
    ctx.restore();

    const ragged = state.mapStyle.ragged > 0 ? 'рваный край' : 'ровный лист';
    const texCount = (state.textures.land ? 1 : 0) + (state.textures.water ? 1 : 0);
    if (el.custPreviewNote) el.custPreviewNote.textContent = `${ragged} · ${texCount ? `текстур: ${texCount}` : 'без текстур'}`;
    if (el.custPreviewSize) el.custPreviewSize.textContent = `${doc.w} × ${doc.h}`;
  }

  function switchCustomizeTab(tab) {
    state.customizeTab = tab === 'ui' || tab === 'library' ? tab : 'map';
    document.querySelectorAll('[data-cust-tab]').forEach((b) => {
      b.classList.toggle('active', b.dataset.custTab === state.customizeTab);
    });
    document.querySelectorAll('[data-cust-panel]').forEach((p) => {
      p.hidden = p.dataset.custPanel !== state.customizeTab;
    });
    if (el.custHeadBadge) {
      el.custHeadBadge.textContent = state.customizeTab === 'ui'
        ? 'Интерфейс'
        : state.customizeTab === 'library' ? 'Библиотека' : 'Карта';
    }
    if (state.customizeTab === 'map') schedulePreview();
    if (state.customizeTab === 'library') renderTextureLibrary();
  }

  function openCustomize() {
    if (state.customizeOpen) return;
    if (state.browserOpen) closeBrowser();
    state.customizeOpen = true;
    el.customize.hidden = false;
    loadTextureLibrary();
    syncCustomizer();
    switchCustomizeTab(state.customizeTab);
    if (el.custClose) el.custClose.focus();
  }

  function closeCustomize() {
    if (!state.customizeOpen) return;
    state.customizeOpen = false;
    el.customize.hidden = true;
    saveThemeNow();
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
      version: 2,
      w: doc.w,
      h: doc.h,
      seed: doc.seed,
      palette: doc.palette,
      // Оформление карты — отдельно от темы интерфейса (theme.json).
      appearance: {
        style: state.mapStyle,
        textures: {
          land: state.textures.land ? state.textures.land.dataUrl : null,
          water: state.textures.water ? state.textures.water.dataUrl : null
        }
      },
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
        if (state.appearanceRaf) {
          cancelAnimationFrame(state.appearanceRaf);
          state.appearanceRaf = 0;
        }
        const data = JSON.parse(res.json);
        const doc = new MapDoc(data.w, data.h, data.palette);
        doc.seed = data.seed | 0;
        doc.rebuildColors();
        const mask = await window.api.inflate(data.mask);
        doc.mask = new Uint8Array(mask);
        await applyLoadedAppearance(doc, data.appearance);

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
        state.seed = doc.world && doc.world.seed != null ? doc.world.seed : 0;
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
        // лист меню подстраивается под открытую карту: следующая «Новая»
        // начнётся с того же размера, а не с позапрошлого
        state.sheet.w = doc.w;
        state.sheet.h = doc.h;
        const openedAspect = matchAspect(ratioOf(doc.w, doc.h));
        state.sheet.aspect = openedAspect ? openedAspect.id : null;
        const openedStep = matchStep(sheetArea(doc.w, doc.h));
        state.sheet.step = openedStep ? openedStep.id : null;
        syncCustomizer();
        syncStartUI();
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
    // рваный край должен попасть и в PNG, поэтому режем уже готовое полотно:
    // карта вырезается в рендере, а здесь подрезаются ещё и символы у кромки
    if (state.mapStyle.ragged > 0) {
      const amount = Appearance.tearAmount(state.mapStyle.ragged, out.width, out.height);
      Appearance.applyTearMask(out, amount, doc.seed);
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

  // --- математика листа -------------------------------------------------

  const sheetArea = (w, h) => (w * h) / 1e6;
  const evenPx = (v) => Math.max(2, Math.round(v / 2) * 2);
  const ratioOf = (w, h) => (h > 0 ? w / h : 1);

  /** Привести пару сторон к допустимым пределам: сторона и площадь. */
  function fitSheet(w, h) {
    const L = SHEET_LIMITS;
    let a = clamp(Math.round(Number(w) || 0), L.minSide, L.maxSide);
    let b = clamp(Math.round(Number(h) || 0), L.minSide, L.maxSide);
    const max = L.maxMp * 1e6;
    const min = L.minMp * 1e6;
    const area = a * b;
    if (area > max || area < min) {
      const k = Math.sqrt((area > max ? max : min) / area);
      a = Math.round(a * k);
      b = Math.round(b * k);
    }
    a = evenPx(clamp(a, L.minSide, L.maxSide));
    b = evenPx(clamp(b, L.minSide, L.maxSide));
    // после округления площадь может вылезти за потолок — подрезаем по шагу
    for (let guard = 0; guard < 64 && a * b > max; guard++) {
      if (a >= b) a = Math.max(L.minSide, a - 2);
      else b = Math.max(L.minSide, b - 2);
    }
    return { w: a, h: b };
  }

  /** Площадь + пропорция → пара сторон (обе чётные). */
  function sheetFromArea(mp, ratio) {
    const w = Math.round(Math.sqrt(mp * 1e6 * ratio));
    return fitSheet(w, Math.round(w / ratio));
  }

  function matchAspect(ratio) {
    for (const a of SHEET_ASPECTS) {
      const r = a.w / a.h;
      if (Math.abs(ratio - r) / r < 0.004) return a;
    }
    return null;
  }

  /** Ближайшая ступень площади — только при попадании ближе 6 %. */
  function matchStep(mp) {
    let best = null;
    let bestDiff = Infinity;
    for (const s of SHEET_STEPS) {
      const d = Math.abs(Math.log(mp / s.mp));
      if (d < bestDiff) {
        bestDiff = d;
        best = s;
      }
    }
    return best && bestDiff < 0.06 ? best : null;
  }

  const gcd = (a, b) => (b ? gcd(b, a % b) : a);

  function ratioLabel(w, h) {
    const ratio = ratioOf(w, h);
    // сначала альбомные пропорции, потом они же в портрете (9:16, 1:3 …)
    for (const a of SHEET_ASPECTS) {
      const r = a.w / a.h;
      if (Math.abs(ratio - r) / r < 0.008) return a.label;
      if (Math.abs(ratio - 1 / r) * r < 0.008) return `${a.h}:${a.w}`;
    }
    const g = gcd(w, h);
    const rw = w / g;
    const rh = h / g;
    if (rw <= 24 && rh <= 24) return `${rw}:${rh}`;
    return `${ratio.toFixed(2)}:1`;
  }

  function mpLabel(mp) {
    return mp >= 9.95 ? String(Math.round(mp)) : mp.toFixed(1);
  }

  /** Оценка по факту «≈1.15 с на мегапиксель» на этой машине. */
  function estimateSeconds(mp) {
    return Math.max(1, Math.round(mp * 1.15));
  }

  // --- построение и синхронизация стартового экрана ---------------------

  function makeChip(html, cls) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = cls || 'chip';
    b.innerHTML = html;
    return b;
  }

  function renderStartScreen() {
    el.startAspects.innerHTML = '';
    for (const a of SHEET_ASPECTS) {
      const b = makeChip(a.label);
      b.dataset.aspect = a.id;
      b.title = `Пропорции ${a.label}`;
      b.addEventListener('click', () => applyAspect(a));
      el.startAspects.appendChild(b);
    }

    el.startSizes.innerHTML = '';
    for (const s of SHEET_STEPS) {
      const b = makeChip(`<b>${s.name}</b><small>${mpLabel(s.mp)} Мп</small>`, 'size-option');
      b.dataset.step = s.id;
      b.title = `${s.name} — ${mpLabel(s.mp)} Мп`;
      b.addEventListener('click', () => applyStep(s));
      el.startSizes.appendChild(b);
    }

    el.startLegacy.innerHTML = '';
    for (const g of LEGACY_SIZES) {
      const b = makeChip(`<b>${g.name}</b><small>${g.note}</small>`, 'size-option');
      b.addEventListener('click', () => applyLegacy(g));
      el.startLegacy.appendChild(b);
    }

    el.worldTypes.innerHTML = '';
    for (const [id, type] of Object.entries(WorldTypes)) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'type-option';
      b.dataset.type = id;
      b.title = type.hint || type.label;
      b.innerHTML =
        `<span class="type-glyph" aria-hidden="true"><svg viewBox="0 0 32 20">` +
        `<g class="g-land">${TYPE_GLYPHS[id] || ''}</g></svg></span>` +
        `<span class="type-name">${type.label}</span>`;
      b.addEventListener('click', () => applyType(id));
      el.worldTypes.appendChild(b);
    }

    el.startLayers.innerHTML = '';
    for (const layer of LAYERS) {
      const label = document.createElement('label');
      label.className = 'check';
      label.innerHTML =
        `<input type="checkbox" id="layer-${layer.id}" />` +
        `<span><b>${layer.label}</b><small>${layer.hint}</small></span>`;
      const input = label.querySelector('input');
      input.checked = state.layers[layer.id] !== false;
      input.addEventListener('change', () => {
        state.layers[layer.id] = input.checked;
        // включили слой, у которого ползунок остался на нуле (карта пришла
        // с выключенным слоем) — вернём ему обычную силу
        if (input.checked && !state.gen[layer.id]) state.gen[layer.id] = LAYER_INTENSITY[layer.id];
        syncLayerUI();
        syncGenUI();
      });
      el.startLayers.appendChild(label);
    }
  }

  function applyAspect(a) {
    state.sheetClamped = false;
    const area = clamp(sheetArea(state.sheet.w, state.sheet.h), SHEET_LIMITS.minMp, SHEET_LIMITS.maxMp);
    const s = sheetFromArea(area, a.w / a.h);
    state.sheet.w = s.w;
    state.sheet.h = s.h;
    state.sheet.aspect = a.id;
    const step = matchStep(sheetArea(s.w, s.h));
    state.sheet.step = step ? step.id : null;
    syncStartUI();
  }

  function applyStep(step) {
    state.sheetClamped = false;
    const s = sheetFromArea(step.mp, ratioOf(state.sheet.w, state.sheet.h));
    state.sheet.w = s.w;
    state.sheet.h = s.h;
    state.sheet.step = step.id;
    const a = matchAspect(ratioOf(s.w, s.h));
    state.sheet.aspect = a ? a.id : null;
    syncStartUI();
  }

  function applyLegacy(g) {
    state.sheetClamped = false;
    const s = fitSheet(g.w, g.h);
    state.sheet.w = s.w;
    state.sheet.h = s.h;
    const a = matchAspect(ratioOf(s.w, s.h));
    state.sheet.aspect = a ? a.id : null;
    const step = matchStep(sheetArea(s.w, s.h));
    state.sheet.step = step ? step.id : null;
    syncStartUI();
  }

  function applyType(id) {
    const preset = WorldTypes[id];
    if (!preset) return;
    state.gen.type = id;
    state.gen.land = preset.land;
    state.gen.clusters = preset.clusters;
    state.gen.continents = preset.continents;
    syncStartUI();
  }

  /** Ввод W/H: чипы снимаются, но числа в полях не переписываются. */
  function onSheetInput(which) {
    state.sheetClamped = false;
    const w = Math.round(Number(el.sheetW.value));
    const h = Math.round(Number(el.sheetH.value));
    if (!Number.isFinite(w) || !Number.isFinite(h) || w < 1 || h < 1) {
      syncSheetNote();
      return;
    }
    if (state.sheet.lock) {
      const ratio = ratioOf(state.sheet.w, state.sheet.h);
      if (which === 'w') {
        state.sheet.w = w;
        state.sheet.h = Math.max(1, Math.round(w / ratio));
      } else {
        state.sheet.h = h;
        state.sheet.w = Math.max(1, Math.round(h * ratio));
      }
      el.sheetW.value = String(state.sheet.w);
      el.sheetH.value = String(state.sheet.h);
    } else {
      state.sheet.w = w;
      state.sheet.h = h;
    }
    state.sheet.aspect = null;
    state.sheet.step = null;
    syncSheetChips();
    syncSheetPreview();
    syncSheetNote();
  }

  /** Уход из поля: подрезать к пределам и подсветить ближайшие чипы. */
  function commitSheet() {
    const beforeW = Math.round(Number(el.sheetW.value) || 0);
    const beforeH = Math.round(Number(el.sheetH.value) || 0);
    const s = fitSheet(state.sheet.w, state.sheet.h);
    state.sheet.w = s.w;
    state.sheet.h = s.h;
    state.sheetClamped = s.w !== beforeW || s.h !== beforeH;
    const a = matchAspect(ratioOf(s.w, s.h));
    state.sheet.aspect = a ? a.id : null;
    const step = matchStep(sheetArea(s.w, s.h));
    state.sheet.step = step ? step.id : null;
    syncStartUI();
  }

  function swapSheet() {
    state.sheetClamped = false;
    const w = state.sheet.w;
    state.sheet.w = state.sheet.h;
    state.sheet.h = w;
    const a = matchAspect(ratioOf(state.sheet.w, state.sheet.h));
    state.sheet.aspect = a ? a.id : null;
    syncStartUI();
  }

  function syncSheetChips() {
    el.startAspects.querySelectorAll('.chip').forEach((b) => {
      b.classList.toggle('active', b.dataset.aspect === state.sheet.aspect);
    });
    el.startSizes.querySelectorAll('.size-option').forEach((b) => {
      b.classList.toggle('active', b.dataset.step === state.sheet.step);
    });
  }

  /**
   * Пропорции листа видно по рамке. Размер считаем в пикселях сами: CSS
   * `aspect-ratio` + `max-height` в гриде не гарантируют вписывание, а рамка
   * вылезает на подписи.
   */
  function syncSheetPreview() {
    const w = Math.max(1, Number(state.sheet.w) || 1);
    const h = Math.max(1, Number(state.sheet.h) || 1);
    const box = el.sheetPreview;
    const bw = (box.clientWidth || 220) - 20;
    const bh = (box.clientHeight || 78) - 20;
    const ratio = w / h;
    let rw = bw;
    let rh = bw / ratio;
    if (rh > bh) {
      rh = bh;
      rw = bh * ratio;
    }
    el.sheetRect.style.width = Math.max(8, Math.round(rw)) + 'px';
    el.sheetRect.style.height = Math.max(8, Math.round(rh)) + 'px';
    el.sheetRect.style.aspectRatio = '';
  }

  function sheetInvalid() {
    const w = Number(el.sheetW.value);
    const h = Number(el.sheetH.value);
    return !Number.isFinite(w) || !Number.isFinite(h) || w < 1 || h < 1;
  }

  function syncSheetNote() {
    el.sheetNote.classList.remove('warn');
    if (sheetInvalid()) {
      el.sheetNote.classList.add('warn');
      el.sheetNote.textContent = 'Введите ширину и высоту в пикселях.';
      return;
    }
    const w = Math.max(1, Math.round(Number(state.sheet.w) || 0));
    const h = Math.max(1, Math.round(Number(state.sheet.h) || 0));
    const mp = sheetArea(w, h);
    const parts = [`${w} × ${h} px`, `${mpLabel(mp)} Мп`, ratioLabel(w, h)];
    const sec = estimateSeconds(mp);
    if (sec >= 5) parts.push(`≈ ${sec} с`);
    let text = parts.join(' · ');
    if (state.sheetClamped) {
      el.sheetNote.classList.add('warn');
      text += ` · подрезано до предела ${SHEET_LIMITS.maxMp} Мп / ${SHEET_LIMITS.maxSide} px`;
    }
    if (mp > SHEET_LIMITS.maxMp * 1.001 || w > SHEET_LIMITS.maxSide || h > SHEET_LIMITS.maxSide) {
      el.sheetNote.classList.add('warn');
      text += ` · предел ${SHEET_LIMITS.maxMp} Мп, сторона ${SHEET_LIMITS.maxSide} px`;
    }
    el.sheetNote.textContent = text;
  }

  function syncLayerUI() {
    for (const layer of LAYERS) {
      const box = el.startLayers.querySelector(`#layer-${layer.id}`);
      if (box) box.checked = state.layers[layer.id] !== false;
      const row = el.startScreen.querySelector(`[data-gen-row="${layer.id}"]`);
      if (!row) continue;
      const off = state.layers[layer.id] === false;
      row.classList.toggle('is-off', off);
      const input = row.querySelector('input');
      if (input) input.disabled = off;
    }
  }

  function syncSeedUI() {
    el.seedInput.value = String(state.seed || randomSeed());
  }

  function syncEmptyUI() {
    el.startEmpty.checked = state.empty;
    el.worldFields.classList.toggle('is-empty', state.empty);
    el.startCreate.textContent = state.empty ? 'Создать лист' : 'Создать мир';
  }

  /**
   * Параметры мира из файла → состояние меню. Иначе следующая карта начнётся
   * с параметров прошлой, а не той, которую только что открыли.
   */
  function applyGenParams(params) {
    if (!params) return;
    if (params.worldType && WorldTypes[params.worldType]) state.gen.type = params.worldType;
    for (const key of ['clusters', 'continents', 'plates']) {
      const v = Number(params[key]);
      if (Number.isFinite(v)) state.gen[key] = v;
    }
    const land = Number(params.landShare);
    if (Number.isFinite(land)) state.gen.land = Math.round(land * 100);
    // Нулевой ползунок в файле значит «слой выключен галочкой». Чтобы после
    // открытия карты галочка снова включала слой с разумной силой, а не с нулём,
    // подставляем обычную интенсивность вместо 0.
    for (const key of ['islands', 'coast', 'rivers']) {
      const v = Number(params[key]);
      state.gen[key] = Number.isFinite(v) && v > 0.001
        ? Math.round(v * 100)
        : LAYER_INTENSITY[key];
    }
    // нулевой ползунок = слой был выключен галочкой
    const layerOn = (v) => !Number.isFinite(Number(v)) || Number(v) > 0.001;
    state.layers.rivers = layerOn(params.rivers);
    state.layers.islands = layerOn(params.islands);
    state.layers.coast = layerOn(params.coast);
  }

  function syncGenUI() {
    el.startScreen.querySelectorAll('[data-gen]').forEach((input) => {
      input.value = String(state.gen[input.dataset.gen]);
    });
    el.startScreen.querySelectorAll('[data-gen-val]').forEach((label) => {
      const key = label.dataset.genVal;
      const v = state.gen[key];
      label.textContent = key === 'continents' || key === 'plates' || key === 'clusters' ? String(v) : v + '%';
    });
    el.worldTypes.querySelectorAll('.type-option').forEach((b) => {
      b.classList.toggle('active', b.dataset.type === state.gen.type);
    });
    const type = WorldTypes[state.gen.type];
    el.worldTypeNote.textContent = type ? type.hint || '' : '';
  }

  /** Полная синхронизация экрана: лист, тип, слои, seed, пустой лист. */
  function syncStartUI() {
    el.sheetW.value = String(Math.round(state.sheet.w));
    el.sheetH.value = String(Math.round(state.sheet.h));
    el.sheetLock.checked = !!state.sheet.lock;
    syncSheetChips();
    syncSheetPreview();
    syncSheetNote();
    syncGenUI();
    syncLayerUI();
    syncSeedUI();
    syncEmptyUI();
  }

  function bindGenInputs() {
    el.startScreen.querySelectorAll('[data-gen]').forEach((input) => {
      input.addEventListener('input', () => {
        state.gen[input.dataset.gen] = Number(input.value);
        syncGenUI();
      });
    });
  }

  function showStart() {
    if (!state.seed) state.seed = randomSeed();
    // сначала показываем экран, потом считаем предпросмотр: у скрытого блока
    // clientWidth = 0, и рамка листа получилась бы нулевой
    el.startScreen.hidden = false;
    el.startCancel.hidden = !state.hasMap;
    syncStartUI();
  }

  function hideStart() {
    el.startScreen.hidden = true;
  }

  /** Создание карты заменяет документ, поэтому при несохранённых изменениях сначала спрашиваем. */
  async function startNewMap() {
    if (sheetInvalid()) {
      el.sheetNote.classList.add('warn');
      el.sheetNote.textContent = 'Введите ширину и высоту в пикселях.';
      el.sheetW.focus();
      return;
    }
    if (state.dirty && !window.confirm('Текущая карта не сохранена — её изменения будут потеряны. Создать новую?')) {
      return;
    }
    const s = fitSheet(state.sheet.w, state.sheet.h);
    state.sheet.w = s.w;
    state.sheet.h = s.h;
    state.seed = clampSeed(el.seedInput.value);
    state.empty = el.startEmpty.checked;
    if (state.lastAppearancePromise) await state.lastAppearancePromise;
    hideStart();
    await newMap(s.w, s.h, state.palette, { skipWorld: state.empty });
    // Следующий мир — уже с другим seed: иначе второе «Создать» дало бы тот же
    // самый мир, и это выглядело бы как «кнопка не работает».
    if (!state.empty) {
      state.seed = randomSeed();
      el.seedInput.value = String(state.seed);
    }
    saveNewMapOptions();
  }

  // --- память настроек новой карты (%APPDATA%\Atlas Forge\settings.json) ---

  function saveNewMapOptions() {
    window.api.setNewMapOptions({
      sheet: {
        w: state.sheet.w,
        h: state.sheet.h,
        aspect: state.sheet.aspect,
        step: state.sheet.step,
        lock: state.sheet.lock
      },
      gen: state.gen,
      layers: state.layers,
      seed: state.seed
    }).catch(() => {});
  }

  async function loadNewMapOptions() {
    try {
      const saved = await window.api.getNewMapOptions();
      if (!saved || typeof saved !== 'object') return;
      if (saved.sheet) {
        const s = fitSheet(saved.sheet.w, saved.sheet.h);
        state.sheet.w = s.w;
        state.sheet.h = s.h;
        const a = matchAspect(ratioOf(s.w, s.h));
        state.sheet.aspect = a ? a.id : null;
        const step = matchStep(sheetArea(s.w, s.h));
        state.sheet.step = step ? step.id : null;
        state.sheet.lock = !!saved.sheet.lock;
      }
      if (saved.gen && typeof saved.gen === 'object') {
        const ranges = {
          land: [8, 60], clusters: [1, 5], continents: [2, 8], plates: [3, 24],
          islands: [0, 100], coast: [0, 100], rivers: [0, 100]
        };
        for (const key of Object.keys(ranges)) {
          const v = Number(saved.gen[key]);
          if (Number.isFinite(v)) state.gen[key] = clamp(Math.round(v), ranges[key][0], ranges[key][1]);
        }
        if (saved.gen.type && WorldTypes[saved.gen.type]) state.gen.type = saved.gen.type;
      }
      if (saved.layers && typeof saved.layers === 'object') {
        for (const layer of LAYERS) state.layers[layer.id] = saved.layers[layer.id] !== false;
      }
      if (Number(saved.seed) > 0) state.seed = clampSeed(saved.seed);
      if (!el.startScreen.hidden) syncStartUI();
    } catch (err) {
      console.warn('Не удалось прочитать настройки новой карты:', err.message);
    }
  }

  // -------------------------------------------------------------- инициализация

  function bind() {
    el.toolbarButtons = Array.from(document.querySelectorAll('.tool[data-tool]'));
    el.toolbarButtons.forEach((b) => b.addEventListener('click', () => setTool(b.dataset.tool)));

    document.querySelectorAll('[data-action]').forEach((b) => {
      b.addEventListener('click', () => handleAction(b.dataset.action));
    });

    document.querySelectorAll('[data-cust-tab]').forEach((b) => {
      b.addEventListener('click', () => switchCustomizeTab(b.dataset.custTab));
    });
    document.querySelectorAll('[data-cust-reset]').forEach((b) => {
      b.addEventListener('click', () => {
        if (b.dataset.custReset === 'ui') resetUiAppearance();
        else resetMapAppearance();
      });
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

    // лист: свой размер, замок пропорции, смена сторон
    el.sheetW.addEventListener('input', () => onSheetInput('w'));
    el.sheetH.addEventListener('input', () => onSheetInput('h'));
    el.sheetW.addEventListener('change', commitSheet);
    el.sheetH.addEventListener('change', commitSheet);
    el.sheetSwap.addEventListener('click', swapSheet);
    el.sheetLock.addEventListener('change', () => {
      state.sheet.lock = el.sheetLock.checked;
    });

    // пустой лист и seed
    el.startEmpty.addEventListener('change', () => {
      state.empty = el.startEmpty.checked;
      syncEmptyUI();
    });
    el.seedInput.addEventListener('change', () => {
      state.seed = clampSeed(el.seedInput.value);
      el.seedInput.value = String(state.seed);
    });
    el.seedRoll.addEventListener('click', () => {
      state.seed = randomSeed();
      el.seedInput.value = String(state.seed);
    });

    el.customize.addEventListener('click', (e) => {
      if (e.target === el.customize) closeCustomize();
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
      if (!el.startScreen.hidden) syncSheetPreview();
      drawScene();
    });

    window.addEventListener('keydown', (e) => {
      // ателье оформления — модальное: Esc закрывает, Ctrl+S сохраняет карту
      if (state.customizeOpen) {
        const mod = e.ctrlKey || e.metaKey;
        if (e.key === 'Escape') {
          e.preventDefault();
          closeCustomize();
        } else if (mod && e.key.toLowerCase() === 's') {
          e.preventDefault();
          if (state.hasMap) saveMap(false);
        }
        return;
      }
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
      else if (k === 'o') openCustomize();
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
      // не терять последнюю правку темы и оформления, даже если окно закрывают сразу
      window.api.setTheme(state.uiTheme).catch(() => {});
      if (state.lastAppearanceLoaded) window.api.setAppearance(lastAppearancePayload()).catch(() => {});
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
      alert('У этой карты нет плит: мир не сгенерирован. Создайте его в меню «Новая».');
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
      case 'open-customize': openCustomize(); break;
      case 'close-customize': closeCustomize(); break;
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
    el.metaSize = $('meta-size');
    el.metaWorld = $('meta-world');
    el.metaSeed = $('meta-seed');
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
    el.startScreen = $('start-screen');
    el.startAspects = $('start-aspects');
    el.startSizes = $('start-sizes');
    el.startLegacy = $('start-legacy');
    el.startCreate = $('start-create');
    el.startOpen = $('start-open');
    el.startCancel = $('start-cancel');
    el.sheetRect = $('sheet-rect');
    el.sheetPreview = $('sheet-preview');
    el.sheetNote = $('sheet-note');
    el.sheetW = $('sheet-w');
    el.sheetH = $('sheet-h');
    el.sheetSwap = $('sheet-swap');
    el.sheetLock = $('sheet-lock');
    el.startEmpty = $('start-empty');
    el.worldFields = $('world-fields');
    el.worldTypes = $('world-types');
    el.worldTypeNote = $('world-type-note');
    el.startLayers = $('start-layers');
    el.seedInput = $('seed-input');
    el.seedRoll = $('seed-roll');
    el.customize = $('customize-modal');
    el.custClose = document.querySelector('#customize-modal [data-action="close-customize"]');
    el.custHeadBadge = $('cust-head-badge');
    el.custStatus = $('cust-status');
    el.custMapPresets = $('cust-map-presets');
    el.custMapPreview = $('cust-map-preview');
    el.custMapColors = $('cust-map-colors');
    el.custMapTextures = $('cust-map-textures');
    el.custMapAtmosphere = $('cust-map-atmosphere');
    el.custUiPresets = $('cust-ui-presets');
    el.custUiColors = $('cust-ui-colors');
    el.custUiTexture = $('cust-ui-texture');
    el.custLibrary = $('cust-library');
    el.custNav = $('cust-nav');

    state.view = new MapView(el.canvas, el.stage);
    window.__atlas = state; // доступ для отладки и автотестов

    buildCustomizer();
    applyUiThemeToApp();

    state.seed = randomSeed();
    renderStartScreen();
    bind();
    setTool('land');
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
    const blank = new MapDoc(DEFAULT_SHEET.w, DEFAULT_SHEET.h, PRESETS[0]);
    blank.setStyle(state.mapStyle);
    blank.setTextures(state.textures);
    state.doc = blank;
    state.palette = blank.palette;
    state.view.resize();
    state.view.fit(blank);
    syncCustomizer();
    updateMeta();
    drawScene();
    updateZoomLabel();
    showStart();

    loadFavorites();
    loadAssets();
    loadTextureLibrary();
    loadNewMapOptions();
    state.lastAppearancePromise = loadLastAppearance();
    loadTheme();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
