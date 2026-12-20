'use strict';

/**
 * Stilus — связка интерфейса, инструментов, истории и файлов.
 */
(() => {
  const { MapDoc, MapView, PRESETS, WorldGen, WorldSketch, WorldTypes, Appearance, Hydro, Mountains, Countries, CoastSnap, Hotkeys, Tools, Region, Autosave } = window.AF;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const Forests = window.AF.Forests;
  let forestEditor = null;

  /**
   * Перевод строки. Ключ — русский текст (см. `src/locales/en.js`), поэтому
   * код читается как раньше, а непереведённое остаётся по-русски.
   */
  const T = (msgid, params) => window.AF.I18n.t(msgid, params);

  /**
   * «N чего-то» с правильной формой числа на обоих языках: ключ склеивается
   * из трёх русских форм, как их и раньше передавали в `plural`.
   */
  const count = (n, one, few, many) =>
    window.AF.I18n.t('{n} ' + one + '|{n} ' + few + '|{n} ' + many, { n });

  /**
   * Существительное по числу: формы те же, что были, но для английского их
   * выбирает i18n по Intl.PluralRules (словарь знает ключи вида
   * `'болото|болота|болот'`).
   */
  const plural = (n, one, few, many) => window.AF.I18n.plural(n, one, few, many);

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
   * и память зависят от числа пикселей, а не от формы листа. До 24 Мп ступени
   * удваиваются; 36 — промежуточная между 24 и 48, сам 48 — снова вдвое от 24.
   * 3:2 + «Огромная» — это ровно 6000 × 4000, 3:2 + «Колоссальная» — 8000 × 6000.
   */
  const SHEET_STEPS = [
    { id: 'xs', name: 'Набросок', mp: 1.5 },
    { id: 's', name: 'Малая', mp: 3 },
    { id: 'm', name: 'Стандарт', mp: 6 },
    { id: 'l', name: 'Большая', mp: 12 },
    { id: 'xl', name: 'Огромная', mp: 24 },
    { id: 'xxl', name: 'Гигантская', mp: 36 },
    { id: 'xxxl', name: 'Колоссальная', mp: 48 }
  ];

  // Пределы этой версии, а не «природы»: карта целиком живёт в памяти
  // (SDF = w×h байт, экспорт = 4 байта на пиксель), поэтому 48 Мп — потолок
  // до чанков. Сторона ограничена ещё и преобразованием расстояний (dtV).
  const SHEET_LIMITS = { minSide: 320, maxSide: 16384, minMp: 0.1, maxMp: 48 };

  /**
   * Слои, которые генератор реально умеет выключать. Галочка — «слой есть»,
   * ползунок в «Расширенных» — «насколько сильно». Остального (биомы, климат,
   * подписи) в генераторе нет, и галочек на несуществующее мы не рисуем.
   */
  const LAYERS = [
    { id: 'rivers', label: 'Реки и озёра', hint: 'русла по уклону, озёра в низинах' },
    { id: 'islands', label: 'Острова', hint: 'дуги, цепочки и одиночные' },
    { id: 'coast', label: 'Изрезанный берег', hint: 'мысы и бухты; без неё линия ровная' },
    { id: 'climate', label: 'Климат', hint: 'широтные пояса, пустыни и дождевая тень' }
  ];

  /** Сила слоя по умолчанию: подставляется, если карту открыли с выключенным слоем. */
  const GEN_DEFAULTS_SRC = window.AF.WorldTypePresets.GEN_DEFAULTS;
  const LAYER_INTENSITY = {
    rivers: GEN_DEFAULTS_SRC.rivers,
    islands: GEN_DEFAULTS_SRC.islands,
    coast: GEN_DEFAULTS_SRC.coast
  };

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

  /**
   * Производные цвета, которые `MapDoc.rebuildColors` и так умеет читать из
   * палитры, но в окне их не было. Лежат под раскрытием «Ещё цвета»: без
   * надобности они не нужны, а со надобностью — есть. Ключи совпадают с
   * `doc.colors`, поэтому пустое поле показывает настоящий оттенок, а не чёрный.
   */
  const MAP_EXTRA_COLOR_FIELDS = [
    { key: 'landLo', label: 'Суша: низины' },
    { key: 'landHi', label: 'Суша: возвышенности' },
    { key: 'landDry', label: 'Суша: сухие места' },
    { key: 'seaDeep', label: 'Море: глубина' },
    { key: 'seaShadow', label: 'Море: тень у берега' },
    { key: 'seaWarm', label: 'Море: тёплое' },
    { key: 'seaCold', label: 'Море: холодное' },
    { key: 'ice', label: 'Лёд' },
    { key: 'riverDry', label: 'Русло: пересохшее' },
    { key: 'riverMud', label: 'Река: мутная' },
    { key: 'riverDeep', label: 'Река: тёмная' },
    { key: 'salt', label: 'Солёное озеро' },
    { key: 'currentWarm', label: 'Течение: тёплое' },
    { key: 'currentCold', label: 'Течение: холодное' },
    { key: 'equatorLine', label: 'Линия экватора' }
  ];

  /**
   * Цвета биомов в порядке `Climate.BIOME` и шкала высот. Ключи `biomeN` и
   * `heightN` ложатся в палитру карты рядом с остальными цветами; без ключа
   * `MapDoc` берёт зашитый оттенок, поэтому старые карты не меняются.
   */
  const BIOME_FIELD_LABELS = [
    'Ледник', 'Тундра', 'Тайга', 'Холодная степь',
    'Умеренный лес', 'Степь', 'Холодная пустыня', 'Саванна',
    'Сухой тропический лес', 'Пустыня', 'Тропический лес', 'Высокогорье',
    'Полупустыня', 'Лесостепь', 'Умеренный дождевой лес', 'Горный пояс',
    'Тропический листопадный лес'
  ];
  const MAP_BIOME_FIELDS = BIOME_FIELD_LABELS.map((label, i) => ({
    key: 'biome' + i,
    label: 'Биом: ' + label
  }));

  const MAP_HEIGHT_FIELDS = [
    'Низина', 'Равнина', 'Холмы', 'Предгорья', 'Горы', 'Высокогорье'
  ].map((label, i) => ({ key: 'height' + i, label: 'Высота: ' + label }));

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
    // Открытый проект-чанки: { path, name } или null. Пока он открыт, бета
    // работает только на просмотр — инструменты правки выключены.
    chunkProject: null,
    projectRegions: [],
    projectRegionActive: null,
    projectWorldCamera: null,
    projectRegionSaveTimer: 0,
    chunkCreate: { active: false, canceling: false, startedAt: 0, timer: 0, done: 0, total: 0, stored: 0 },
    chunkPreview: { key: '', world: null, building: false, modified: false },
    worldSketch: { source: null, seed: 0, preview: null, worker: null, applying: false, origins: [] },
    tectonicsOverview: false,
    tectonicsOpen: false,
    tectonicsSection: 'overview',
    geoInspect: false,
    geoProbe: null,
    geoLayer: null,
    geoPoint: null,
    geoSelection: null,
    geoNearby: [],
    geoForm: null,
    geoEditing: null,
    view: null,
    tool: 'land',
    brush: Object.assign({}, Tools.DEFAULTS.brush),
    // Кисть озера живёт отдельно: у неё свои шероховатость и детализация
    // (изрезанность берега), чтобы не ломать настройки обычной кисти воды.
    lakeBrush: Object.assign({}, Tools.DEFAULTS.lake),
    // Кисть высоты: правит грубую высоту мира, из которой считается климат.
    heightBrush: Object.assign({ raise: true }, Tools.DEFAULTS.height),
    heightStroke: null,
    heightStale: false,
    palette: PRESETS[0],
    mapStyle: Appearance.normalizeMapStyle(),
    textures: { land: null, water: null },
    uiTheme: Appearance.normalizeUiTheme(),
    customizeOpen: false,
    customizeTab: 'map',
    // Окно настроек (управление): пока оно открыто, горячие клавиши карты
    // не работают, а нажатие после клика по строке записывается в привязку.
    settingsOpen: false,
    hotkeyCapture: null,
    // true — нажатие добавляет комбинацию к команде, false — заменяет все.
    hotkeyAppend: false,
    // Мышь и жесты: значения из настроек, см. `AF.Controls`.
    controls: window.AF && window.AF.Controls ? window.AF.Controls.normalize(null) : {},
    // Режим интерфейса и масштаб: см. `AF.UiMode`.
    ui: window.AF && window.AF.UiMode
      ? window.AF.UiMode.normalize(null)
      : { mode: 'full', scale: 100 },
    // окно «сохранить перед выходом»: main присылает запрос вместо нативного
    // message box, решение принимает эта разметка
    exitPromptOpen: false,
    // автосохранение: таймер, время последней копии и время последнего
    // действия человека (по нему решается, что он отошёл и можно писать)
    autosave: { timer: 0, lastAt: 0, lastActivity: 0 },
    // окно «есть несохранённая работа, восстановить?» и её описание из main
    recovery: { open: false, meta: null },
    // выдвижной ящик инструментов у правой панели и вылет «Река/Озеро»
    toolsOpen: false,
    climateOpen: false,
    waterFlyoutOpen: false,
    landFlyoutOpen: false,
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
    // Видимость слоёв — только просмотр: ничего не пишется в `.wmap` и историю.
    // Течения и экватор — диагностика, а не содержание карты: по умолчанию
    // выключены. Течения включаются в панели «Видимость», экватор — там же
    // или автоматически при открытии панели «Климат».
    // Значения по умолчанию — из `AF.ViewModes` (режим «Физическая»), чтобы
    // пресет и стартовое состояние не разъезжались.
    visibility: window.AF.ViewModes.defaults(),
    // Вид карты — пресет видимости (см. `src/js/viewmodes.js`). Хранится в
    // `settings.json`, а не в карте: это настройка просмотра, а не данные.
    viewMode: 'physical',
    // Свои пресеты: имя + вид. Тоже настройка программы, не карты.
    viewPresets: [],
    viewLoaded: false,
    presetOpen: false,
    // id пресета, для которого открыто подтверждение «заменить вид»
    presetConfirmId: null,
    hiddenGroups: [],
    visibilityOpen: false,
    stamps: [],
    // Надписи и слои — отдельные данные карты. Слои задают стопку, видимость
    // и замок для символов и надписей; карта (суша/вода/реки) лежит под ними.
    labels: [],
    labelSel: null,
    labelDefaults: Object.assign({}, Tools.DEFAULTS.label),
    labelEditBefore: null,
    dragLabel: null,
    labelHandleDrag: null,
    labelBonesOn: false,
    nextLabelId: 1,
    mapLayers: [],
    mapLayerSel: null,
    nextLayerId: 1,
    layerEditBefore: null,
    assets: [],
    assetsDir: '',
    assetPacks: {},
    assetPackOverrides: {},
    assetIndex: new Map(),
    assetIndexLower: new Map(),
    assetHidden: [],
    assetRecent: [],
    assetSizeMul: {},
    assetShowHidden: false,
    assetAutoRefresh: true,
    assetCache: null,
    assetCacheMB: 256,
    assetGroup: 'all',
    assetQuery: '',
    assetSort: 'name',
    assetTile: 'm',
    assetsLoaded: false,
    selectedAsset: null,
    stampSize: Tools.DEFAULTS.stamp.size,
    stampJitter: Tools.DEFAULTS.stamp.jitter,
    // Память инструментов: загружена ли секция `tools` и подпись последнего
    // сохранённого снимка — чтобы не писать файл на каждый мазок.
    toolsLoaded: false,
    toolsSignature: '',
    sel: [],
    nextStampId: 1,
    dragStamp: null,
    pendingStamp: null,
    marquee: null,
    // лассо: обведённый контур, линия в процессе обводки и перетаскивание
    region: null,
    regionDraw: null,
    regionSel: null,
    regionDrag: null,
    stampDrag: null,
    favorites: [],
    browserOpen: false,
    // Все умолчания генерации — из одного места (`WorldTypePresets`), а не
    // копией чисел здесь: иначе стартовый экран, сброс и HTML расходятся.
    gen: Object.assign({}, window.AF.WorldTypePresets.GEN_DEFAULTS, {
      shore: PRESETS[0].shore == null ? 40 : PRESETS[0].shore
    }),
    // Свои типы мира: { id, name, values } — настройка программы.
    worldTypes: [],
    worldTypesReady: false,
    generating: false,
    undo: [],
    redo: [],
    dirty: false,
    docName: 'Новая карта',
    pointer: { x: 0, y: 0, inside: false },
    // Линейка — временный экранный жест, в карту и историю не записывается.
    ruler: null,
    citySite: null,
    citySel: null,
    drawing: false,
    drawingMode: 'land',
    drawMethod: 'brush',
    drawPicker: false,
    areaDraw: null,
    panning: false,
    strokeBefore: null,
    strokeRect: null,
    lastWorld: null,
    spaceDown: false,
    showPlates: false,
    // Редактор плит: черновик, выбранная плита и текущее перетаскивание.
    // Пока черновик не применён, doc.world.plates остаётся прежним.
    plateEdit: false,
    plateDraft: null,
    plateSel: -1,
    plateDrag: null,
    platePreviewDirty: true,
    platePreviewBusy: false,
    platePreviewShown: false,
    // Панель «Климат»: ползунки экватора, тепла и влажности. Открывается
    // кнопкой в шапке, как редактор плит, и занимает правую панель целиком.
    climatePanel: false,
    climateSection: 'world',
    biomePanel: false,
    // тянут ли линию экватора мышью (только при открытой панели «Климат»)
    equatorDrag: false,
    // Ручная вода: ширина новой реки, выбранная фича и незаконченный жест.
    waterWidth: Tools.DEFAULTS.water.width,
    waterSel: null,
    waterDraw: null,
    riverEraseBrush: { size: 36 },
    riverErase: null,
    waterDrag: null,
    waterWidthEdit: null,
    waterSnap: Tools.DEFAULTS.water.snap,
    waterPhysics: Tools.DEFAULTS.water.physics,
    waterIssues: null,
    waterNodeSel: null,
    // Болото: незаконченный контур, перетаскивание и плотность.
    marshDraw: null,
    marshDrawing: false,
    marshDensity: Tools.DEFAULTS.marsh.density,
    marshEdit: null,
    // Страны: незаконченный контур, выбранная страна и перетаскивание.
    // Сами страны живут на документе (`doc.countries`), как гидросеть.
    countryDraw: null,
    countryDrawing: false,
    countrySel: null,
    countryNodeSel: null,
    countryDrag: null,
    countryStyleEdit: null,
    // Результат последней проверки границ; сбрасывается любой правкой.
    countryIssues: null,
    // Перо границы: толщина будущей страны (или выбранной — ползунок общий),
    // дрожание «от руки» и сглаживание. Это настройка инструмента, не карты,
    // поэтому в историю и файл не попадает.
    countryBrush: Object.assign({}, Tools.DEFAULTS.country),
    // Обхват берега: новая страна ложится только на сушу, граница идёт по
    // берегу. Настройка инструмента, в файл не пишется; у страны остаётся
    // флаг `coast` — признак, что контур снят с берега.
    coastSnap: Tools.DEFAULTS.coastSnap,
    // Прилипание к границам соседей: зазор в несколько пикселей закрывается,
    // и кромки становятся общими. Тоже настройка инструмента, не карты.
    countrySnap: Tools.DEFAULTS.countrySnap,
    pendingRect: null,
    rafId: 0,
    // Лист новой карты. Единственный источник правды — пара w×h;
    // sheet.aspect/sheet.step только подсвечивают выбранные чипы.
    sheet: { w: DEFAULT_SHEET.w, h: DEFAULT_SHEET.h, aspect: '3:2', step: 'm', lock: false },
    sheetClamped: false,
    layers: { rivers: true, islands: true, coast: true, climate: true },
    seed: 0,
    empty: false,
    hasMap: false
  };

  // Значения по умолчанию новой карты — снимок стартового состояния. Нужны
  // сбросу раздела «Новая карта»: после удаления settings.json загрузчик
  // ничего не находит и просто оставил бы прежние числа.
  const GEN_DEFAULTS = Object.assign({}, state.gen);
  const SHEET_DEFAULTS = Object.assign({}, state.sheet);
  const LAYERS_DEFAULTS = Object.assign({}, state.layers);

  const el = {};
  const $ = (id) => document.getElementById(id);

  // ---------------------------------------------------------------- утилиты

  function setDirty(dirty) {
    if (dirty) Forests.invalidateWater();
    if (dirty && (state.citySite || pendingCity)) clearCityPreview();
    const changed = state.dirty !== dirty;
    state.dirty = dirty;
    el.statusDirty.textContent = dirty ? T('Не сохранено') : T('Сохранено');
    el.statusDirty.className = dirty ? 'unsaved' : 'saved';
    if (changed) window.api.markDirty(dirty || !!state.doc?.plateEdits?.modified);
  }

  function busy(text) {
    el.busyText.textContent = text || T('Обработка…');
    el.busy.classList.add('show');
  }

  function setBusyText(text) {
    el.busyText.textContent = text;
  }

  function idle() {
    el.busy.classList.remove('show');
  }

  let worldProgressStarted = 0;
  let worldProgressTimer = null;

  function worldTypeLabel(id) {
    const builtin = WorldTypes[id];
    if (builtin) return T(builtin.label);
    const custom = state.worldTypes.find((type) => type.id === id);
    return custom ? custom.name : T('Сгенерированный мир');
  }

  function updateWorldProgress(stage, ratio) {
    if (!el.worldProgress || el.worldProgress.hidden) return;
    const value = clamp(Number(ratio) || 0, 0, 1);
    el.worldProgressStage.textContent = stage || T('Строим общую форму мира…');
    el.worldProgressBar.style.width = Math.round(value * 100) + '%';
    el.worldProgressPercent.textContent = Math.round(value * 100) + '%';
  }

  function updateWorldProgressTime() {
    if (!worldProgressStarted || !el.worldProgress || el.worldProgress.hidden) return;
    const sec = Math.max(0, Math.floor((Date.now() - worldProgressStarted) / 1000));
    el.worldProgressTime.textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
  }

  function showWorldProgress(options = {}) {
    if (!el.worldProgress || !state.doc) return;
    worldProgressStarted = Date.now();
    clearInterval(worldProgressTimer);
    el.worldProgressTitle.textContent = options.title || T('Создаём карту');
    el.worldProgressSize.textContent = `${state.doc.w} × ${state.doc.h}`;
    el.worldProgressType.textContent = worldTypeLabel(options.worldType || state.gen.type);
    el.worldProgressSeed.textContent = String(options.seed ?? state.seed ?? '—');
    el.worldProgressTime.textContent = '0:00';
    el.worldProgress.hidden = false;
    updateWorldProgress(options.stage || T('Строим общую форму мира…'), 0);
    worldProgressTimer = setInterval(updateWorldProgressTime, 250);
  }

  function hideWorldProgress() {
    clearInterval(worldProgressTimer);
    worldProgressTimer = null;
    worldProgressStarted = 0;
    if (el.worldProgress) el.worldProgress.hidden = true;
  }

  function updateMeta() {
    const doc = state.doc;
    if (!doc) return;
    el.metaSize.textContent = `${doc.w} × ${doc.h}`;
    const world = doc.world;
    if (el.sketchPlates) el.sketchPlates.hidden = !world?.params?.sketch || !!world.plates?.length;
    const type = world && world.params && WorldTypes[world.params.worldType];
    el.metaWorld.textContent = world?.params?.sketch ? T('из наброска') :
      world?.params?.manual ? T('вручную') : world ? (type ? T(type.label) : T('сгенерирован')) : T('вручную');
    el.metaSeed.textContent = world && !world.params?.manual && world.seed != null ? String(world.seed) : '—';
    el.metaStamps.textContent = String(state.stamps.length);
    if (el.metaLabels) el.metaLabels.textContent = String(state.labels.length);
    if (el.labelCount) el.labelCount.textContent = state.labels.length ? String(state.labels.length) : '—';
    if (el.metaHydro) {
      const h = doc.hydro;
      const stale = h && doc.hydroStale ? ' · ' + T('устарело') : '';
      // У проекта маски в памяти нет: число озёр пришло из index.json.
      if (doc.mask) doc.lakeCount = countLakes(doc);
      const marshes = h ? (h.marshes || []).length : 0;
      const rivers = h ? (h.stats && h.stats.rivers ? h.stats.rivers : h.rivers.length) : 0;
      el.metaHydro.textContent = h
        ? `${count(rivers, 'река', 'реки', 'рек')} · ${count(doc.lakeCount, 'озеро', 'озера', 'озёр')} · ${count(marshes, 'болото', 'болота', 'болот')}${stale}`
        : count(doc.lakeCount, 'озеро', 'озера', 'озёр');
    }
    const hist = state.undo.length;
    el.metaHistory.textContent = hist ? count(hist, 'шаг', 'шага', 'шагов') : T('пусто');
    if (el.layerList) renderLayerPanel();
    syncLabelPanel();
    syncWaterPanel();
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
    if (state.doc.updateSdf) state.doc.updateSdf(dirty.x0, dirty.y0, dirty.x1, dirty.y1);
    if (state.drawing || state.regionDrag) {
      // во время мазка и переноса лассо рисуем только задетый прямоугольник —
      // дешёво и ровно; полное качество вернётся после отпускания
      state.view.paintScratch(state.doc, dirty);
    } else {
      state.view.invalidateRect(dirty);
      state.view.renderNow(state.doc, dirty);
    }
    drawScene();
  }

  function drawScene() {
    if (!state.doc || !state.view) return;
    if (!canChooseDrawMethod()) cancelAreaDraw();
    // живой черновой слой есть у кисти, у перетаскивания воды и у ползунка ширины
    const liveScratch = state.drawing || !!state.waterDrag || !!state.waterWidthEdit || !!state.marshEdit ||
      !!state.countryDrag || !!state.countryStyleEdit || !!state.regionDrag;
    if (!liveScratch) state.view.clearScratch();
    const world = state.view.screenToWorld(state.pointer.x, state.pointer.y);
    if (state.climatePanel) updateBiomeTip(world);
    syncDrawMethod();
    const showBrush = !state.climatePanel && !state.drawPicker && !paintWithArea() && !state.tectonicsOverview && !state.plateEdit && state.pointer.inside && !state.panning && !state.spaceDown &&
      (state.tool === 'land' || state.tool === 'water' || state.tool === 'lake' ||
        state.tool === 'height' || state.tool === 'river-erase' || ['marsh','country','forest'].includes(state.tool));
    let ghost = null;
    if (state.tool === 'stamp' && state.selectedAsset && state.selectedAsset.img && state.pointer.inside) {
      const mult = assetSizeMulOf(state.selectedAsset);
      const scale = (state.stampSize / 220) * mult;
      const pack = packMetaOf(state.selectedAsset);
      ghost = {
        img: state.selectedAsset.img,
        x: world.x + pack.offsetX * scale,
        y: world.y + pack.offsetY * scale,
        scale
      };
    }
    state.view.draw(state.doc, {
      previewOcean: state.climatePanel && state.climateSection === 'currents',
      seasonOverlay: state.climatePanel && !state.biomePanel ? window.AF.SeasonView.overlay : null,
      seasonPoint: state.climatePanel && !state.biomePanel ? window.AF.SeasonView.point : null,
      climateInspection: state.climatePanel && !state.biomePanel ? window.AF.SeasonView.inspection : null,
      forestLayer: forestEditor?.drawLayer,
      forestOverlay: forestEditor?.overlay,
      grid: state.grid,
      showPlates: state.plateEdit || state.tectonicsOverview
        ? ['plate', 'boundary', 'crust'].includes(state.tectonicsSection) : state.showPlates,
      geology: state.tectonicsOverview || state.plateEdit ? geologyOverlay() : null,
      stamps: state.stamps,
      labels: state.labels,
      layers: state.mapLayers,
      selectedLabel: state.tool === 'select' || state.tool === 'text' ? selectedLabel() : null,
      showBones: state.tool === 'select' && state.labelBonesOn,
      ghost,
      selected: state.tool === 'select' ? state.sel : [],
      marquee: state.marquee,
      region: state.areaDraw ? { pts: state.areaDraw.pts, draw: state.areaDraw.method !== 'rectangle',
        radius: state.areaDraw.method === 'brush' ? state.areaDraw.radius : null } : state.region || state.regionDraw
        ? { pts: state.region ? state.region.pts : state.regionDraw, draw: !!state.regionDraw }
        : null,
      workRegion: activeProjectRegion(),
      water: waterEditState(),
      countries: countryEditState(),
      ruler: rulerViewState(),
      citySite: state.tool === 'city' && !state.plateEdit && !state.climatePanel ? state.citySite : null,
      cityRefresh: drawScene,
      citySel: state.tool === 'select' && !state.plateEdit && !state.climatePanel ? state.citySel : null,
      cityImage: cityAssetImage,
      brush: state.climatePanel && state.biomePanel ? (
        !state.drawPicker && !paintWithArea() && state.pointer.inside && !state.panning && $('biome-mode').value !== 'pick'
          ? { x: world.x, y: world.y, radius: Number($('biome-diameter').value) / 2, visible: true, mode: 'land' }
          : null) : showBrush ? {
        x: world.x,
        y: world.y,
        radius: state.riverErase ? state.riverErase.radius : activeBrush().size / 2,
        visible: true,
        mode: state.tool === 'river-erase' ? 'erase' :
          state.tool === 'water' || state.tool === 'lake' ? 'water' : 'land'
      } : null
    });
    el.statusCoords.textContent = `${Math.round(world.x)}, ${Math.round(world.y)}`;
    syncHeightLegend();
    syncOceanLegend();

    // карта доотрисовывается порциями: интерфейс не замирает на большом зуме.
    // во время мазка очередь не трогаем — приоритет у отклика кисти.
    // Последняя порция тоже требует кадра: иначе готовые тайлы остаются
    // невидимыми, а на их месте висит заливка «нет данных» (цвет моря).
    if (!liveScratch) {
      const renderedBefore = state.view.renderedTiles;
      const more = state.view.pump(state.doc, 8);
      const drew = state.view.renderedTiles !== renderedBefore;
      if ((more || drew) && !state.pumpScheduled) {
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

  /**
   * Выйти из проекта-чанков: вернуть обычный режим правки. Сам проект только
   * читался, поэтому закрываем его без вопросов о сохранении.
   */
  function leaveChunkProject() {
    if (!state.chunkProject) return;
    state.chunkProject = null;
    state.projectRegions = [];
    state.projectRegionActive = null;
    state.projectWorldCamera = null;
    if (el.projectRegions) el.projectRegions.hidden = true;
    document.body.classList.remove('chunk-view');
    // main закрывает проект отдельно: при переходе «проект → другой проект»
    // нельзя гасить уже новый путь (см. openChunkProject).
    if (state.tool === 'pan') setTool('land');
  }

  function normalizeProjectRegions(raw, doc) {
    if (!Array.isArray(raw)) return [];
    const ids = new Set();
    return raw.slice(0, 200).map((r, i) => {
      if (!r || typeof r !== 'object') return null;
      let id = String(r.id || `region-${i + 1}`).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
      if (!id || ids.has(id)) id = `region-${i + 1}`;
      ids.add(id);
      const x0 = clamp(Math.round(Number(r.x0) || 0), 0, doc.w - 1);
      const y0 = clamp(Math.round(Number(r.y0) || 0), 0, doc.h - 1);
      const x1 = clamp(Math.round(Number(r.x1) || doc.w), x0 + 1, doc.w);
      const y1 = clamp(Math.round(Number(r.y1) || doc.h), y0 + 1, doc.h);
      const camera = r.camera || {};
      return { id, name: String(r.name || T('Регион {n}', { n: i + 1 })).trim().slice(0, 80), x0, y0, x1, y1,
        camera: { cx: clamp(Number(camera.cx) || (x0 + x1) / 2, x0, x1),
          cy: clamp(Number(camera.cy) || (y0 + y1) / 2, y0, y1), zoom: clamp(Number(camera.zoom) || 1, 0.02, 12) } };
    }).filter(Boolean);
  }

  async function saveProjectRegions() {
    const res = await window.api.updateProjectMeta({ regions: state.projectRegions });
    if (!res || !res.ok) alert(T('Не удалось сохранить регионы:') + ' ' + ((res && res.error) || ''));
    return !!(res && res.ok);
  }

  function currentCamera() { return { cx: state.view.cx, cy: state.view.cy, zoom: state.view.zoom }; }

  function activeProjectRegion() { return state.projectRegions.find(r => r.id === state.projectRegionActive) || null; }

  function rememberProjectRegionCamera() {
    const region = activeProjectRegion(); if (!region) return;
    region.camera = currentCamera();
    clearTimeout(state.projectRegionSaveTimer);
    state.projectRegionSaveTimer = setTimeout(() => saveProjectRegions(), 500);
  }

  function renderProjectRegions() {
    if (!el.projectRegions) return;
    el.projectRegions.hidden = !state.chunkProject;
    el.projectRegionExit.hidden = !state.projectRegionActive;
    el.projectRegionList.textContent = '';
    if (!state.projectRegions.length) {
      const empty = document.createElement('div'); empty.className = 'country-list-empty'; empty.textContent = T('Регионов пока нет');
      el.projectRegionList.appendChild(empty); return;
    }
    for (const region of state.projectRegions) {
      const row = document.createElement('div'); row.className = 'project-region-row' + (region.id === state.projectRegionActive ? ' active' : '');
      const name = document.createElement('input'); name.className = 'project-region-name'; name.value = region.name;
      name.addEventListener('change', async () => { region.name = name.value.trim().slice(0, 80) || T('Без имени'); await saveProjectRegions(); renderProjectRegions(); });
      const go = document.createElement('button'); go.className = 'btn btn-ghost project-region-go'; go.textContent = '›'; go.title = T('Открыть регион');
      go.addEventListener('click', () => enterProjectRegion(region.id));
      const del = document.createElement('button'); del.className = 'btn btn-ghost project-region-delete'; del.textContent = '×'; del.title = T('Удалить');
      del.addEventListener('click', async () => { if (!await appConfirm(T('Удалить регион «{name}»?', { name: region.name }))) return;
        if (state.projectRegionActive === region.id) exitProjectRegion(); state.projectRegions = state.projectRegions.filter(r => r.id !== region.id);
        await saveProjectRegions(); renderProjectRegions(); drawScene(); });
      row.append(name, go, del); el.projectRegionList.appendChild(row);
    }
  }

  async function addProjectRegion() {
    if (!state.chunkProject || !state.doc) return;
    const rect = state.view.visibleWorldRect(state.doc);
    if (rect.x1 - rect.x0 < 2 || rect.y1 - rect.y0 < 2) return;
    const n = state.projectRegions.length + 1;
    state.projectRegions.push({ id: `region-${Date.now().toString(36)}-${n}`, name: T('Регион {n}', { n }), ...rect, camera: currentCamera() });
    if (await saveProjectRegions()) { renderProjectRegions(); drawScene(); }
  }

  function enterProjectRegion(id) {
    const region = state.projectRegions.find(r => r.id === id); if (!region) return;
    if (state.projectRegionActive) {
      const old = state.projectRegions.find(r => r.id === state.projectRegionActive); if (old) old.camera = currentCamera();
    } else state.projectWorldCamera = currentCamera();
    state.projectRegionActive = id;
    state.view.cx = region.camera.cx; state.view.cy = region.camera.cy; state.view.zoom = region.camera.zoom;
    saveProjectRegions(); renderProjectRegions(); updateZoomLabel(); drawScene();
  }

  function exitProjectRegion() {
    const region = state.projectRegions.find(r => r.id === state.projectRegionActive); if (region) region.camera = currentCamera();
    state.projectRegionActive = null;
    if (state.projectWorldCamera) { Object.assign(state.view, state.projectWorldCamera); state.projectWorldCamera = null; }
    saveProjectRegions(); renderProjectRegions(); updateZoomLabel(); drawScene();
  }

  async function newMap(w, h, palette, opts = {}) {
    if (state.tectonicsOverview || state.plateEdit) closeTectonicsOverview();
    state.recovery.token = null;
    leaveChunkProject();
    state.missingAssets = [];
    state.pendingStamp = null;
    if (assetImages) assetImages.unpinAll();
    await window.api.adopt(null);
    const skipWorld = !!opts.skipWorld;
    busy(skipWorld ? T('Готовим чистый лист…') : T('Создаём карту…'));
    el.docName.textContent = T('Новая карта');
    state.docName = T('Новая карта');
    state.docNameAuto = true;
    await new Promise((r) => setTimeout(r, 20));

    const doc = new MapDoc(w, h, palette || state.palette);
    if (!skipWorld && opts.generation.climate) {
      let id = 65536;
      for (const select of $('start-biome-options').querySelectorAll('select')) {
        if (!select.value) continue;
        const biome = readLibraryBiome(select.dataset.libraryId);
        if (biome) doc.customBiomes.set(id++, { ...biome, generate: select.value });
      }
    }
    doc.volcanoImage = cityAssetImage;
    if (skipWorld) {
      doc.world = { seed: null, params: { manual: true, widthKm: state.gen.widthKm }, plates: null, hotspots: null, river: null };
    }
    doc.setStyle(state.mapStyle);
    doc.setTextures(state.textures);
    doc.setCountries([]);
    state.doc = doc;
    clearCityPreview();
    state.citySel = null;
    state.hasMap = true;
    state.empty = skipWorld;
    resetVisibility();
    state.stamps = [];
    state.sel = [];
    state.marquee = null;
    // выделение лассо живёт в координатах старой карты — на новой оно мусор
    state.areaDraw = null;
    state.drawPicker = false;
    state.region = null;
    state.regionSel = null;
    state.regionDraw = null;
    state.regionDrag = null;
    state.waterSel = null;
    state.waterDraw = null;
    state.riverErase = null;
    state.waterDrag = null;
    state.waterWidthEdit = null;
    state.waterIssues = null;
    state.waterNodeSel = null;
    state.countrySel = null;
    state.countryNodeSel = null;
    state.countryDraw = null;
    state.countryDrawing = false;
    state.countryDrag = null;
    state.countryStyleEdit = null;
    state.labelSel = null;
    state.labelEditBefore = null;
    state.dragLabel = null;
    state.labels = [];
    state.nextLabelId = 1;
    resetMapLayers();
    state.undo = [];
    state.redo = [];
    state.heightStale = false;
    state.heightStroke = null;
    state.palette = doc.palette;
    state.gen.shore = clamp(Math.round(state.palette.shore == null ? 40 : state.palette.shore), 0, 200);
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

    if (!skipWorld) await generateWorld(opts.generation);
    syncMountainsToggle();
    state.climatePanel = false;
    syncClimatePanel();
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
    const doc = state.doc;
    let rect = state.strokeRect;
    let before;
    let after;
    let hydro = null;
    if (doc.strokeEntry) {
      // Проект-чанки: снимок прямоугольника уже лежит в куске, маски
      // целиком в памяти нет.
      const done = doc.strokeEntry();
      if (!done) {
        state.strokeBefore = null;
        state.strokeRect = null;
        return;
      }
      rect = done.rect;
      before = done.before;
      after = done.after;
    } else {
      before = extractRect(state.strokeBefore, rect, doc.w);
      after = extractRect(doc.mask, rect, doc.w);
      // Правка берега могла затопить сгенерированные реки — убираем их из
      // данных, иначе они проявятся, когда поверх воды снова нарисуют сушу.
      hydro = pruneHydroToLand(state.strokeBefore);
    }
    const entry = { type: 'mask', rect, before, after };
    if (hydro) entry.hydro = hydro;
    state.undo.push(entry);
    if (state.undo.length > 40) state.undo.shift();
    state.redo.length = 0;
    state.strokeBefore = null;
    state.strokeRect = null;
    // после мазка перерисовываем задетые тайлы в полном разрешении
    state.view.clearScratch();
    state.view.invalidateRect(rect);
    requestFlush(rect);
    setDirty(true);
    markHydroStale();
    updateMeta();
  }

  async function undo() {
    if (state.doc?.plateEdits) return plateHistory(true);
    if (state.generating || climateRebuildBusy || !state.undo.length) return;
    const entry = state.undo.pop();
    await applyEntry(entry, true);
    state.redo.push(entry);
    updateMeta();
    setDirty(true);
  }

  async function redo() {
    if (state.doc?.plateEdits) return plateHistory(false);
    if (state.generating || climateRebuildBusy || !state.redo.length) return;
    const entry = state.redo.pop();
    await applyEntry(entry, false);
    state.undo.push(entry);
    updateMeta();
    setDirty(true);
  }

  async function applyEntry(entry, reverse) {
    const doc = state.doc;
    if (!doc) return;
    if (entry.type === 'plate-rebuild') {
      const overview = state.tectonicsOverview, section = state.tectonicsSection;
      if (overview) closeTectonicsOverview();
      const current = rebuiltMapSnapshot(doc);
      restoreRebuiltMap(doc, entry.saved);
      entry.saved = current;
      if (overview) openTectonicsOverview(section);
      return;
    }
    if (entry.type === 'geology') {
      Object.assign(doc, reverse ? entry.before : entry.after);
      pinMapAssets();
      state.view.resetTiles();
      if (state.tectonicsOverview) resetGeoInteraction();
      drawScene();
      return;
    }
    if (entry.type === 'climate') {
      const snap = reverse ? entry.before : entry.after;
      if (snap.inputs) await runClimateCalculation(() => restoreClimateSnapshot(snap));
      else restoreClimateSnapshot(snap);
      return;
    }
    if (entry.type === 'custom-biome') {
      applyCustomBiome(doc, entry.id, reverse ? entry.before : entry.after);
      return;
    }
    if (entry.type === 'biome-paint') {
      for (const [key, old] of entry.before) {
        const value = reverse ? old : entry.value;
        if (value === undefined) doc.biomePaint.delete(key);
        else doc.biomePaint.set(key, value);
      }
      state.view.resetTiles();
      drawScene();
      return;
    }
    if (entry.type === 'geologic-event') {
      doc.geologicEvents = reverse ? entry.before : entry.after;
      state.view.resetTiles();
      if (state.tectonicsOverview) resetGeoInteraction();
      drawScene();
      return;
    }
    if (entry.type === 'volcano-asset') {
      applyVolcanoAsset(doc, entry.source, reverse ? entry.before : entry.after);
      return;
    }

    if (entry.type === 'forest') {
      const value = reverse ? entry.before : entry.after;
      const old = reverse ? entry.after : entry.before;
      doc.forests ||= [];
      const index = old ? doc.forests.findIndex(f => f.id === old.id) : -1;
      if (index >= 0) doc.forests.splice(index, 1);
      if (value) doc.forests.splice(Math.min(entry.index, doc.forests.length), 0, value);
      forestEditor?.cancel();
      pinMapAssets(); drawScene(); return;
    }

    if (entry.type === 'city') {
      applyCityChange(entry, reverse);
      syncPanelModes();
      updateHint();
      drawScene();
      return;
    }

    if (entry.type === 'mask') {
      const data = reverse ? entry.before : entry.after;
      if (doc.restoreRect) {
        doc.restoreRect(entry.rect, data);
      } else {
        restoreRect(doc.mask, entry.rect, data, doc.w);
        doc.updateSdf(entry.rect.x0, entry.rect.y0, entry.rect.x1, entry.rect.y1);
      }
      // Вместе с берегом возвращаем и затопленные реки, которые правка убрала.
      if (entry.hydro) {
        doc.hydro.rivers = JSON.parse(JSON.stringify(reverse ? entry.hydro.before : entry.hydro.after));
        updateHydroStats(doc.hydro);
        if (state.waterSel && !hydroFeature(state.waterSel.kind, state.waterSel.id)) {
          state.waterSel = null;
          state.waterNodeSel = null;
          state.waterIssues = null;
        }
        if (state.view) state.view.resetTiles();
      }
      requestFlush(entry.rect);
      markHydroStale();
      return;
    }

    if (entry.type === 'mask2') {
      // Перенос лассо — две области (дырка на старом месте и материк на новом).
      // При отмене идём от последней к первой: если области пересекаются,
      // восстановление источника должно лечь поверх восстановления цели.
      const parts = (entry.parts || []).slice();
      if (reverse) parts.reverse();
      for (const part of parts) {
        restoreRect(doc.mask, part.rect, reverse ? part.before : part.after, doc.w);
        doc.updateSdf(part.rect.x0, part.rect.y0, part.rect.x1, part.rect.y1);
        requestFlush(part.rect);
      }
      // рельеф возвращается вместе с берегом, иначе климат остался бы от нового
      if (entry.height) {
        const ec = doc.hydro && doc.hydro.elevCoarse;
        const data = reverse ? entry.height.before : entry.height.after;
        if (ec && ec.data && data && ec.data.length === data.length) {
          ec.data.set(data);
          recalcClimateFromHeights();
        }
      }
      if (entry.hydro) {
        doc.hydro.rivers = JSON.parse(JSON.stringify(reverse ? entry.hydro.before : entry.hydro.after));
        updateHydroStats(doc.hydro);
        if (state.waterSel && !hydroFeature(state.waterSel.kind, state.waterSel.id)) {
          state.waterSel = null;
          state.waterNodeSel = null;
          state.waterIssues = null;
        }
        if (state.view) state.view.resetTiles();
      }
      markHydroStale();
      return;
    }

    if (entry.type === 'hydro') {
      // Гидросеть маленькая: снимок целиком дешевле, чем журнал операций.
      const hydro = cloneHydro(reverse ? entry.before : entry.after);
      // Высота хранится отдельно и меняется через собственный шаг истории.
      if (hydro && doc.hydro?.elevCoarse) hydro.elevCoarse = doc.hydro.elevCoarse;
      doc.setHydro(hydro);
      state.waterSel = null;
      state.waterWidthEdit = null;
      state.marshEdit = null;
      state.waterIssues = null;
      state.waterNodeSel = null;
      if (state.view) {
        state.view.resetTiles();
        state.view.clearScratch();
      }
      syncWaterPanel();
      syncMarshPanel();
      updateMeta();
      drawScene();
      return;
    }

    if (entry.type === 'height') {
      // Высота живёт байтами: снимок возвращаем целиком и пересчитываем
      // климат, иначе карта останется от старой высоты.
      const ec = doc.hydro && doc.hydro.elevCoarse;
      if (ec && ec.data) {
        ec.data.set(reverse ? entry.before : entry.after);
        recalcClimateFromHeights();
        state.heightStale = false;
        syncHeightPanel();
      }
      updateMeta();
      drawScene();
      return;
    }

    if (entry.type === 'countries') {
      // Стран немного, они легче гидросети: снимок списка целиком дешевле
      // журнала правок, как у болот и рек.
      doc.setCountries(cloneCountries(reverse ? entry.before : entry.after));
      state.countrySel = null;
      state.countryNodeSel = null;
      state.countryDraw = null;
      state.countryDrawing = false;
      state.countryDrag = null;
      state.countryStyleEdit = null;
      if (state.view) {
        state.view.resetTiles();
        state.view.clearScratch();
      }
      syncCountryPanel();
      updateHint();
      drawScene();
      updateMeta();
      return;
    }

    if (entry.type === 'appearance') {
      // Оформление — данные карты: палитра, стиль и текстуры. Держим ссылки на
      // готовые снимки, а не копии текстур: объекты не меняются на месте.
      const snap = reverse ? entry.before : entry.after;
      state.palette = Object.assign({}, snap.palette);
      state.mapStyle = Appearance.normalizeMapStyle(snap.style);
      state.textures = snap.textures || { land: null, water: null };
      doc.setPalette(state.palette);
      state.palette = doc.palette;
      doc.setStyle(state.mapStyle);
      doc.setTextures(state.textures);
      if (state.view) {
        state.view.resetTiles();
        state.view.clearScratch();
      }
      scheduleLastAppearanceSave();
      syncCustomizer();
      drawScene();
      updateMeta();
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

    if (entry.type === 'labels') {
      state.labels = (reverse ? entry.before : entry.after).map((l) => ({ ...l }));
      if (!state.labels.some((l) => l.id === state.labelSel)) state.labelSel = null;
      syncLabelPanel();
      updateHint();
      drawScene();
      updateMeta();
      return;
    }

    if (entry.type === 'layers') {
      state.mapLayers = (reverse ? entry.before : entry.after).map((l) => ({ ...l }));
      if (!layerById(state.mapLayerSel)) state.mapLayerSel = state.mapLayers[0].id;
      if (state.view) state.view.invalidateSprites();
      syncLabelPanel();
      drawScene();
      updateMeta();
      return;
    }

    if (entry.type === 'objects') {
      const snap = reverse ? entry.before : entry.after;
      state.stamps = snap.stamps.map((s) => ({ ...s }));
      state.labels = snap.labels.map((l) => ({ ...l }));
      if (state.view) state.view.invalidateSprites();
      pruneSelection();
      if (!state.labels.some((l) => l.id === state.labelSel)) state.labelSel = null;
      syncLabelPanel();
      updateHint();
      drawScene();
      updateMeta();
      return;
    }

    if (entry.type === 'layer-bundle') {
      const snap = reverse ? entry.before : entry.after;
      state.mapLayers = snap.layers.map((l) => ({ ...l }));
      state.stamps = snap.stamps.map((s) => ({ ...s }));
      state.labels = snap.labels.map((l) => ({ ...l }));
      if (snap.forests) doc.forests = Forests.readAll(snap.forests);
      forestEditor?.cancel();
      if (!layerById(state.mapLayerSel)) state.mapLayerSel = state.mapLayers[0].id;
      if (!state.labels.some((l) => l.id === state.labelSel)) state.labelSel = null;
      pruneSelection();
      if (state.view) state.view.invalidateSprites();
      syncLabelPanel();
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
  async function generateWorld({ seed, params, climate }) {
    if (state.generating || !state.doc) return;
    const doc = state.doc;
    state.generating = true;

    state.seed = seed;

    busy(T('Генерируем мир… 0%'));
    showWorldProgress({ seed, worldType: params.worldType, title: T('Создаём карту') });
    try {
      // Растровые реки генератора больше не нужны: вода считается отдельно и
      // становится данными (см. hydro.js). Заодно мир создаётся быстрее.
      const world = await WorldGen.generate(
        { w: doc.w, h: doc.h, seed, ...params, rivers: 0 },
        (stage, ratio) => {
          setBusyText(`${stage}… ${Math.round(ratio * 100)}%`);
          updateWorldProgress(stage + '…', ratio * 0.9);
        }
      );
      // Климат — параметр карты, а не формата файла: слой включён галочкой на
      // стартовом экране, у новых карт по умолчанию. Старые `.wmap` без поля
      // остаются без климата и не пересчитываются.
      if (climate) world.params.climate = climate;
      world.params.reliefVersion = 2;
      // Озёрность — параметр гидросети, а не климата: порог впадины.
      world.params.lakes = clamp(Math.round(params.lakes), 0, 100);
      world.params.widthKm = clamp(Math.round(params.widthKm), 1000, 1000000);
      doc.applyWorld(world);
      if (world.params) world.params.rivers = params.rivers;
      updateWorldProgress(T('Реки и озёра…'), 0.92);
      await new Promise((resolve) => setTimeout(resolve, 20));
      buildWorldHydro(doc, world.mask, seed, params.rivers);
      updateWorldProgress(T('Горы…'), 0.97);
      await new Promise((resolve) => setTimeout(resolve, 20));
      buildWorldMountains(doc);
      updateWorldProgress(T('Подготавливаем отображение…'), 0.99);
      doc.rebuildSdfAll();
      syncMountainsToggle();
      syncClimatePanel();
      state.view.resetTiles();
      updateMeta();
      drawScene();
      updateWorldProgress(T('Карта готова'), 1);
    } catch (err) {
      console.error(err);
      alert(T('Генерация не удалась:') + ' ' + err.message);
    } finally {
      hideWorldProgress();
      idle();
      state.generating = false;
    }
  }

  /**
   * Включена ли у карты тектоника. 1 — только у новых карт (`worldgen`
   * пишет `params.tectonics`), старые `.wmap` без поля считаются нулём.
   * Значение 2 из промежуточной версии гор тоже читаем как 0: у тех карт
   * рельеф строился без поднятий, и менять их задним числом нельзя.
   */
  function worldTectonics(doc) {
    const params = doc && doc.world && doc.world.params;
    return params && Number(params.tectonics) === 1 ? 1 : 0;
  }

  // У листа свой seed фактуры; ось рифта должна совпадать с геометрией плит мира.
  function terrainSeed(doc) {
    return doc.world?.params?.tectonicVersion >= 3 ? doc.world.seed ?? doc.seed : doc.seed;
  }

  /** Параметры климата карты или null, если климат не включён. */
  function worldClimate(doc) {
    const params = doc && doc.world && doc.world.params;
    const c = params && params.climate;
    return c && typeof c === 'object' ? c : null;
  }

  function climateSeed(doc) {
    return doc.climate?.seed ?? doc.world?.seed ?? doc.seed;
  }

  function newWorldClimate() {
    const gen = state.gen;
    return {
      equator: clamp(gen.climateEq / 100, 0.15, 0.85),
      heat: clamp(gen.climateHeat, -10, 10),
      wet: clamp(gen.climateWet / 100, 0.4, 1.8),
      band: clamp(gen.climateBand / 100, 0.4, 2.5),
      preset: gen.climatePreset, quality: gen.climateQuality,
      v: window.AF.Climate.VERSION, seasonVersion: window.AF.Climate.SEASON_VERSION, tilt: 23.5
    };
  }

  // У карт, сохранённых до появления ползунка, остаётся исходный порог впадины.
  function lakeMinShareFrom(value) {
    const t = Number(value);
    return value != null && Number.isFinite(t) ? Hydro.lakeMinShareFrom(t) : 0.0005;
  }

  function worldLakeMinShare(doc) {
    const params = doc && doc.world && doc.world.params;
    return lakeMinShareFrom(params && params.lakes);
  }

  /**
   * Ширина мира в километрах. Новые карты хранят её в `world.params.widthKm`;
   * старые без поля считаются Землёй (40 000 км), чтобы не менять их вид.
   */
  function worldWidthKm(doc) {
    const params = doc && doc.world && doc.world.params;
    const v = Number(params && params.widthKm);
    return Number.isFinite(v) && v > 0 ? clamp(v, 1000, 1000000) : 40000;
  }

  /**
   * Считает гидросеть мира и кладёт её в документ. Ошибка не должна валить
   * карту: без воды карта остаётся рабочей.
   */
  function buildWorldHydro(doc, mask, seed, density, strict = false) {
    const climateParams = worldClimate(doc);
    if (!Hydro) {
      doc.setHydro(null);
      doc.hydroStale = false;
      doc.setClimate(null);
      return null;
    }
    if (!(density > 0.02)) {
      doc.setHydro(null);
      doc.hydroStale = false;
      // Климат не зависит от рек. Если он включён, а реки выключены — считаем
      // его «через» обычную сборку с минимальной плотностью (рельеф и
      // квантование тогда ровно те же, что при включённых реках), а реки и
      // болота выбрасываем: человек их не заказывал.
      doc.setClimate(null);
      if (!climateParams) return null;
      try {
        const stub = Hydro.build({
          world: doc.world,
          mask,
          w: doc.w,
          h: doc.h,
          seed,
          rivers: 0.05,
          widthKm: worldWidthKm(doc),
          carveLakes: false,
          tectonics: worldTectonics(doc),
          tectonicVersion: doc.world?.params?.tectonicVersion ?? 1,
          crust: doc.world?.params?.crust,
          plates: doc.world && doc.world.plates,
          hotspots: doc.world && doc.world.hotspots,
          climate: climateParams
        });
        stub.rivers = [];
        stub.marshes = [];
        stub.falls = [];
        if (stub.stats) stub.stats.rivers = 0;
        doc.setHydro(stub);
        doc.setClimate(stub.climate || null);
      } catch (err) {
        if (strict) throw err;
        console.warn('Климат без рек не посчитался:', err);
      }
      return null;
    }
    try {
      setBusyText(T('Реки и озёра… 92%'));
      // Озёра вырезаются в маске: маска становится единственной правдой о воде.
      // Тектоника — из параметров карты: у старой карты её нет (0), поэтому
      // рельеф и реки остаются прежними, а горы пустыми.
      const hydro = Hydro.build({
        world: doc.world,
        mask,
        w: doc.w,
        h: doc.h,
        seed,
        rivers: density,
        widthKm: worldWidthKm(doc),
        carveLakes: true,
        cleanSourceLakes: true,
        tectonics: worldTectonics(doc),
        tectonicVersion: doc.world?.params?.tectonicVersion ?? 1,
        crust: doc.world?.params?.crust,
        plates: doc.world && doc.world.plates,
        hotspots: doc.world && doc.world.hotspots,
        climate: worldClimate(doc),
        lakeMinShare: worldLakeMinShare(doc)
      });
      if (hydro.carvedMask) {
        doc.mask = hydro.carvedMask;
        doc._terrain = null;
      }
      doc.setHydro(hydro);
      doc.setClimate(hydro.climate || null);
      doc.hydroStale = false;
      return hydro;
    } catch (err) {
      if (strict) throw err;
      console.error(err);
      doc.setHydro(null);
      doc.hydroStale = false;
      return null;
    }
  }

  /**
   * Горы — векторный слой из цепочек треугольников, а не спрайты. Считаются
   * по тому же рельефу, что и реки (`Hydro.terrain`): пояса тектоники дают и
   * поднятие для стока, и линию для гор, поэтому реки обходят хребет.
   * Ошибка не должна валить карту: без гор карта остаётся рабочей.
   */
  function buildWorldMountains(doc, strict = false) {
    if (!doc || !Mountains || !Mountains.build) return null;
    // Без тектоники гор нет: старые карты остаются пустыми, как договорено.
    if (worldTectonics(doc) !== 1) {
      doc.setMountains(null);
      return null;
    }
    try {
      setBusyText(T('Горы…'));
      const terrain = ensureTerrain(doc);
      if (!terrain) {
        doc.setMountains(null);
        return null;
      }
      const built = Mountains.build({
        w: doc.w,
        h: doc.h,
        seed: terrainSeed(doc),
        terrain,
        tectonics: 1,
        tectonicVersion: doc.world?.params?.tectonicVersion ?? 1,
        crust: doc.world?.params?.crust,
        plates: doc.world && doc.world.plates,
        hotspots: doc.world && doc.world.hotspots,
        rivers: doc.hydro && doc.hydro.rivers
      });
      doc.setMountains(built);
      return built;
    } catch (err) {
      if (strict) throw err;
      console.error('Горы не посчитались:', err);
      doc.setMountains(null);
      return null;
    }
  }

  /** Кнопка «Горы»: она же галочка видимости, ничего не пишет в историю. */
  function syncMountainsToggle() {
    if (!el.mountainsToggle) return;
    const m = state.doc && state.doc.mountains;
    const has = !!(m && m.triangles && m.triangles.length);
    const on = !!(has && m.visible !== false);
    el.mountainsToggle.disabled = !has;
    el.mountainsToggle.classList.toggle('active', on);
    el.mountainsToggle.setAttribute('aria-pressed', String(on));
    el.mountainsToggle.title = has ? T('Показывать горы') : T('У этой карты гор нет');
  }

  function toggleMountains() {
    const doc = state.doc;
    if (!doc || !doc.mountains || !doc.mountains.triangles || !doc.mountains.triangles.length) return;
    const on = doc.mountains.visible !== false;
    doc.mountains.visible = !on;
    syncMountainsToggle();
    // Тайлы кэшируют готовый пиксель: без сброса гора осталась бы на месте.
    if (state.view) state.view.resetTiles();
    if (state.visibilityOpen) renderVisibilityList();
    drawScene();
    markViewCustom();
  }


  // ------------------------------------------------------------- климат
  // Панель — как редактор плит: открывается кнопкой в шапке и занимает правую
  // панель целиком. Ползунки пересобирают климат из уже сохранённой грубой
  // высоты (дёшево), реки меняются отдельной кнопкой: они зависят от осадков.

  function syncBiomeLock() {
    const button = $('biome-lock');
    const locked = state.doc?.biomePaintLocked !== false;
    const label = locked ? T('Ручные биомы защищены при пересчёте климата') : T('Ручные биомы сбрасываются при пересчёте климата');
    button.setAttribute('aria-pressed', String(locked));
    button.setAttribute('aria-label', label);
    button.title = label;
  }

  function resetUnlockedBiomePaint(doc, recordUndo = true) {
    if (doc.biomePaintLocked !== false || !doc.biomePaint?.size) return;
    finishBiomeStroke();
    const before = new Map(doc.biomePaint);
    doc.biomePaint.clear();
    if (recordUndo) pushUndo({ type: 'biome-paint', before, value: undefined });
    setDirty(true);
  }

  /** Климат из грубой высоты документа: без рек и без геометрии. */
  function rebuildClimateNow(recordBiomeUndo = true) {
    const doc = state.doc;
    const cp = worldClimate(doc);
    if (!doc || !cp || !Hydro || !Hydro.buildClimate) return false;
    const ec = doc.hydro?.elevCoarse ?? doc.climate?.elevCoarse;
    if (!ec) {
      alert(T('У этой карты нет сохранённой высоты рельефа — климат не из чего пересобрать.'));
      return false;
    }
    try {
      const built = Hydro.buildClimate({
        world: doc.world,
        mask: doc.mask,
        w: doc.w,
        h: doc.h,
        seed: climateSeed(doc),
        cell: ec.cell,
        elev: ec.data,
        max: ec.max,
        params: cp
      });
      if (!built) return false;
      doc.setClimate(built.climate);
      state.heightStale = false;
      resetUnlockedBiomePaint(doc, recordBiomeUndo);
      if (doc.hydro) {
        if ((built.climate.settings || built.climate.seasons?.snow) && doc.hydro.rivers?.length) doc.hydroStale = true;
        doc.hydro.climate = built.climate;
        doc.hydro.elevCoarse = built.elevCoarse;
      }
      if (state.view) state.view.resetTiles();
      drawScene();
      syncClimatePanel();
      return true;
    } catch (err) {
      console.error('Климат не пересобрался:', err);
      return false;
    }
  }

  /** Значения ползунков → параметры карты. */
  function readClimateSliders() {
    const cp = worldClimate(state.doc);
    if (!cp) return null;
    if (el.climateEquator) cp.equator = clamp(Number(el.climateEquator.value) / 100, 0.15, 0.85);
    if (el.climateBand) cp.band = clamp(Number(el.climateBand.value) / 100, 0.4, 2.5);
    if (el.climateHeat) cp.heat = clamp(Number(el.climateHeat.value) || 0, -10, 10);
    if (el.climateWet) cp.wet = clamp(Number(el.climateWet.value) / 100, 0.4, 1.8);
    if (el.climateStrength) cp.strength = clamp(Number(el.climateStrength.value) / 100, 0, 1);
    return cp;
  }

  // Один жест ползунка — один шаг истории. Поля климата при пересчёте
  // заменяются целиком: снимок разделяет их массивы, копируя только параметры.
  let climateEdit = null;
  let climateRebuildBusy = false;

  // Даём окну показать состояние до синхронного прохода по крупной
  // сетке. Между кадрами нельзя записать смесь новых параметров и
  // старых полей или отменить ещё не завершённую операцию.
  async function runClimateCalculation(operation, always = false) {
    const doc = state.doc;
    if (!doc || climateRebuildBusy || state.generating) return;
    if (!always && doc.climate?.land.length < 65536) return operation();
    climateRebuildBusy = true;
    busy(T('Считаем климат…'));
    try {
      await new Promise(resolve => setTimeout(resolve, 30));
      if (state.doc === doc) return await operation();
    } finally {
      climateRebuildBusy = false;
      idle();
    }
  }

  // Кисть меняет метры на месте. Если эти высоты нужны истории, отделяем
  // рабочий массив один раз при первой правке, даже после отмены/повтора.
  const savedAltitudes = new WeakSet();
  function refreshPaintedHeights(doc, rect) {
    const cl = doc.climate;
    if (cl && savedAltitudes.has(cl.alt)) cl.alt = cl.alt.slice();
    return doc.refreshHeights(rect);
  }

  function climateSnapshot(withHydro = false) {
    const doc = state.doc;
    const snap = {
      params: { ...worldClimate(doc) },
      climate: doc.climate ? { ...doc.climate } : null,
      heightStale: state.heightStale,
      generatedBiomes: doc.generatedBiomes,
      biomePaint: doc.biomePaintLocked === false ? new Map(doc.biomePaint) : null,
      hydroStale: doc.hydroStale
    };
    if (snap.climate?.alt) savedAltitudes.add(snap.climate.alt);
    // Байтами высот распоряжается история рельефа или снимок гидросети.
    if (snap.climate && doc.hydro?.elevCoarse) delete snap.climate.elevCoarse;
    if (withHydro) {
      const h = doc.hydro;
      snap.hydro = h ? { ...h, ...cloneHydro(h), climate: null,
        elevCoarse: h.elevCoarse ? { ...h.elevCoarse, data: h.elevCoarse.data.slice() } : null } : null;
    }
    return snap;
  }

  // Держим полностью два ближайших набора полей. Для предыдущих шагов
  // v5 достаточны метры высоты, связность воды, дно и параметры. Старую
  // модель и незаконченные правки рельефа всегда восстанавливаем буквально.
  function compactClimateHistory() {
    const recent = new Set();
    for (let i = state.undo.length - 1; i >= 0 && recent.size < 2; i--) {
      const entry = state.undo[i];
      if (entry.type !== 'climate') continue;
      for (const snap of [entry.after, entry.before]) {
        if (snap.climate?.settings && !snap.heightStale) recent.add(snap.climate.temp);
        if (recent.size === 2) break;
      }
    }
    // Идём от старых к новым, чтобы переиспользовать сетки уже упакованных
    // шагов. Сравнение требуется только один раз при упаковке снимка.
    let previous;
    for (const entry of state.undo) {
      if (entry.type !== 'climate') continue;
      for (const snap of [entry.before, entry.after]) {
        if (snap.inputs) { previous = snap.inputs; continue; }
        const cl = snap.climate;
        if (!cl?.settings || snap.heightStale || recent.has(cl.temp)) continue;
        snap.inputs = window.AF.Climate.rebuildInputs(cl, previous);
        previous = snap.inputs;
        snap.elevCoarse = cl.elevCoarse;
        snap.climate = null;
      }
    }
  }

  function beginClimateEdit(withHydro = false) {
    if (!climateEdit || climateEdit.doc !== state.doc) {
      climateEdit = { doc: state.doc, before: climateSnapshot(withHydro), withHydro };
    }
  }

  function finishClimateEdit(force = false) {
    const edit = climateEdit;
    climateEdit = null;
    if (!edit || edit.doc !== state.doc) return;
    const after = climateSnapshot(edit.withHydro);
    if (!force && sameJson(edit.before.params, after.params) &&
        sameJson(edit.before.biomePaint ? [...edit.before.biomePaint] : null,
          after.biomePaint ? [...after.biomePaint] : null)) return;
    pushUndo({ type: 'climate', before: edit.before, after });
    compactClimateHistory();
    setDirty(true);
    updateMeta();
  }

  function restoreClimateSnapshot(snap) {
    const doc = state.doc, params = worldClimate(doc);
    let climate = snap.climate ? { ...snap.climate } : null;
    if (snap.inputs) {
      climate = window.AF.Climate.build(snap.inputs);
      if (snap.elevCoarse) climate.elevCoarse = snap.elevCoarse;
    }
    climateEdit = null;
    for (const key of Object.keys(params)) delete params[key];
    Object.assign(params, snap.params);
    if ('hydro' in snap) {
      const h = snap.hydro;
      doc.setHydro(h ? { ...h, ...cloneHydro(h),
        elevCoarse: h.elevCoarse ? { ...h.elevCoarse, data: h.elevCoarse.data.slice() } : null } : null);
      state.waterSel = null; state.waterNodeSel = null; state.waterIssues = null;
      state.waterWidthEdit = null; state.marshEdit = null;
    }
    if (climate && doc.hydro?.elevCoarse) climate.elevCoarse = doc.hydro.elevCoarse;
    doc.setClimate(climate);
    state.heightStale = snap.heightStale;
    if (snap.generatedBiomes?.length === doc.generatedBiomes?.length && snap.generatedBiomes)
      doc.generatedBiomes = snap.generatedBiomes;
    if (doc.hydro) doc.hydro.climate = doc.climate;
    if (snap.biomePaint) doc.biomePaint = new Map(snap.biomePaint);
    doc.hydroStale = snap.hydroStale;
    state.view.resetTiles(); state.view.clearScratch();
    syncClimatePanel(); syncWaterPanel(); syncMarshPanel();
    updateHint(); drawScene();
  }

  function applyClimateSliders() {
    return runClimateCalculation(() => {
      beginClimateEdit();
      if (readClimateSliders() && rebuildClimateNow(false)) finishClimateEdit();
      else restoreClimateSnapshot(climateEdit.before);
    });
  }

  function updateBiomeTip(world) {
    const tip = el.biomeTip;
    const doc = state.doc;
    const cl = doc.climate;
    const { x, y, inside } = state.pointer;
    if (!inside || !cl || state.panning || state.equatorDrag ||
        world.x < 0 || world.y < 0 || world.x >= doc.w || world.y >= doc.h) {
      tip.hidden = true;
      return;
    }
    const water = doc.mask[Math.floor(world.y) * doc.w + Math.floor(world.x)] < 128;
    const biome = water ? -1 : doc.atlasBiomeAt(world.x, world.y);
    const label = water ? 'Вода' : biome >= 0 ? cl.biomeLabels[biome] : 'Биом не определён';
    let name = doc.customBiomes.get(biome)?.name ?? T(label);
    if (!state.biomePanel) name = window.AF.SeasonView.tip(world.x, world.y) || name;
    const selected = state.biomePanel && !water && doc.customBiomes.get(Number($('biome-choice').value));
    if (selected?.conditions && Object.keys(selected.conditions).length && $('biome-form').hidden &&
        !state.drawPicker && $('biome-mode').value === 'paint') {
      const i = Math.floor(world.y / cl.cell) * cl.gw + Math.floor(world.x / cl.cell);
      const miss = cl.land[i] && doc.biomeMismatch(selected, i);
      const status = !cl.land[i] ? T('Нет данных об условиях') : miss?.unavailable ?
        T(miss.key === 'minSoil' && cl.seasons ? 'Для проверки обновите модель климата' : 'Для проверки включите сезонность') : miss
        ? T(ENV_FIELDS[miss.key][0]) + ': ' + Math.round(miss.value) + ' ' + T(ENV_FIELDS[miss.key][1]) +
          (miss.low ? T(', нужно от {value}', { value: miss.bound }) : T(', нужно до {value}', { value: miss.bound }))
        : T('Условия подходят');
      name += ' · ' + selected.name + ' — ' + status;
    }
    if (tip.textContent !== name) tip.textContent = name;
    tip.hidden = false;
    tip.style.left = Math.max(0, Math.min(x + 14, el.canvas.clientWidth - tip.offsetWidth)) + 'px';
    tip.style.top = (y + 16 + tip.offsetHeight > el.canvas.clientHeight
      ? Math.max(0, y - tip.offsetHeight - 8) : y + 16) + 'px';
  }

  function syncClimatePanel() {
    if (!state.climatePanel) {
      el.biomeTip.hidden = true;
      $('biome-form').hidden = true;
    }
    const doc = state.doc;
    const cp = worldClimate(doc);
    const has = !!cp;
    const available = has && !state.chunkProject;
    el.climateMenuToggle.disabled = !available;
    if (!available && state.climateOpen) setToolsOpen(null);
    for (const button of el.climateDrawer.querySelectorAll('[data-climate-section]')) {
      const selected = available && state.climatePanel && button.dataset.climateSection === state.climateSection;
      button.disabled = !available;
      button.classList.toggle('active', selected);
      button.setAttribute('aria-pressed', String(selected));
    }
    const parameters = state.climateSection === 'world';
    $('climate-heading').dataset.i18n = climateSectionName();
    $('climate-heading').textContent = T(climateSectionName());
    $('climate-parameters').hidden = $('climate-parameter-note').hidden = !parameters;
    $('climate-maps').hidden = parameters;
    if (has && state.climatePanel) syncBiomeLock();
    if (!el.climateBlock) return;
    el.climateBlock.hidden = !(has && state.climatePanel && !state.biomePanel);
    window.AF.SeasonView.sync(has && state.climatePanel ? doc : null, state.climateSection);
    if (has && state.climatePanel) syncBiomeChoices();
    if (!has) return;
    const eq = Math.round(clamp(cp.equator == null ? 0.5 : Number(cp.equator), 0.15, 0.85) * 100);
    const bnd = Math.round(clamp(cp.band == null ? 1 : Number(cp.band), 0.4, 2.5) * 100);
    const heat = Math.round(clamp(Number(cp.heat) || 0, -10, 10));
    const wet = Math.round(clamp(cp.wet == null ? 1 : Number(cp.wet), 0.4, 1.8) * 100);
    const cl = doc && doc.climate;
    $('climate-settings').hidden = !cl?.settings;
    $('climate-biome-warning').hidden = doc.biomePaintLocked !== false || !doc.biomePaint?.size;
    if (cl?.settings) {
      $('climate-preset').value = cl.settings.preset;
      $('climate-quality').value = cl.settings.quality;
    }
    const strength = Math.round(clamp(cl && Number.isFinite(cl.strength) ? cl.strength : 0.5, 0, 1) * 100);
    if (el.climateEquator) el.climateEquator.value = String(eq);
    if (el.climateBand) el.climateBand.value = String(bnd);
    if (el.climateHeat) el.climateHeat.value = String(heat);
    if (el.climateWet) el.climateWet.value = String(wet);
    if (el.climateStrength) el.climateStrength.value = String(strength);
    if (el.climateEquatorVal) el.climateEquatorVal.textContent = eq + '%';
    if (el.climateBandVal) el.climateBandVal.textContent = bnd + '%';
    if (el.climateHeatVal) el.climateHeatVal.textContent = (heat > 0 ? '+' : '') + heat + ' °C';
    if (el.climateWetVal) el.climateWetVal.textContent = wet + '%';
    if (el.climateStrengthVal) el.climateStrengthVal.textContent = strength + '%';
    if (el.climateHint) {
      const grid = cl ? `${cl.gw}×${cl.gh}` : '—';
      el.climateHint.textContent = T('сетка') + ' ' + grid;
    }
  }

  function climateSectionName() {
    return el.climateDrawer.querySelector('[data-climate-section="' + state.climateSection + '"] span').dataset.i18n;
  }

  function openClimatePanel(section = 'world') {
    const biomes = section === 'biomes';
    if (state.chunkProject) {
      alert(T('В проекте-чанках климат пока не правится: бета — только просмотр.'));
      return;
    }
    const cp = worldClimate(state.doc);
    if (!cp) {
      alert(T('У этой карты климата нет: он появляется у новых миров (галочка «Климат» на стартовом экране).'));
      return;
    }
    if (confirmDraftExit(() => openClimatePanel(section))) return;
    if (state.climatePanel && state.biomePanel && !biomes) finishBiomeStroke();
    cancelAreaDraw();
    if (state.plateEdit) closePlateEditor();
    if (state.tectonicsOverview) closeTectonicsOverview();
    state.climatePanel = true;
    state.biomePanel = biomes;
    state.climateSection = section;
    if (state.climateOpen) {
      setToolsOpen(null);
      el.climateMenuToggle.focus();
    }
    // Экватор — диагностическая линия, по умолчанию выключена. Пока открыта
    // панель климата, она нужна: по ней тянут мышью.
    if (section === 'world' && state.visibility.equator !== true) {
      state.visibility.equator = true;
      if (state.doc) state.doc.setVisibility(state.visibility);
      if (state.view) state.view.resetTiles();
      drawScene();
      markViewCustom();
    }
    syncPanelModes();
    syncClimatePanel();
    syncDrawMethod();
    updateHint();
    drawScene();
  }

  function closeClimatePanel() {
    cancelAreaDraw();
    if (!state.climatePanel) return;
    finishBiomeStroke();
    state.climatePanel = false;
    state.biomePanel = false;
    syncPanelModes();
    syncClimatePanel();
    syncDrawMethod();
    updateHint();
    drawScene();
  }

  let biomeStroke = null;

  function syncBiomeRestore() {
    const button = $('biome-restore');
    if (!button) return;
    const active = $('biome-mode').value === 'restore';
    button.setAttribute('aria-pressed', String(active));
    button.classList.toggle('btn-accent', active);
    button.classList.toggle('btn-ghost', !active);
  }

  function finishBiomeStroke() {
    if (!biomeStroke) return;
    const { before, value, doc } = biomeStroke;
    biomeStroke = null;
    if (before.size && doc === state.doc) {
      pushUndo({ type: 'biome-paint', before, value });
      setDirty(true);
      updateMeta();
    }
  }

  function paintBiomeSegment(point) {
    const stroke = biomeStroke;
    const doc = stroke.doc;
    const cell = doc.biomePaintCell, columns = Math.ceil(doc.w / cell);
    const start = stroke.last, r = stroke.radius;
    const dx = point.x - start.x, dy = point.y - start.y;
    const distance = Math.hypot(dx, dy);
    const steps = Math.max(1, Math.ceil(distance / (r / 2)));
    for (let s = 1; s <= steps; s++) {
      const x = start.x + dx * s / steps, y = start.y + dy * s / steps;
      for (let j = Math.max(0, Math.floor((y-r)/cell)); j < Math.ceil(doc.h/cell) && j*cell <= y+r; j++) {
        const wy = Math.min(doc.h-1, j*cell + cell/2);
        for (let i = Math.max(0, Math.floor((x-r)/cell)); i < columns && i*cell <= x+r; i++) {
          const wx = Math.min(doc.w-1, i*cell + cell/2);
          if ((wx-x)**2 + (wy-y)**2 > r*r || doc.mask[wy*doc.w+wx] < 128) continue;
          const key = j*columns+i, old = doc.biomePaint.get(key);
          if (old === stroke.value) continue;
          if (!stroke.before.has(key)) stroke.before.set(key, old);
          if (stroke.value === undefined) doc.biomePaint.delete(key);
          else doc.biomePaint.set(key, stroke.value);
        }
      }
    }
    state.view.invalidateRect({ x0: Math.min(start.x,point.x)-r-cell, y0: Math.min(start.y,point.y)-r-cell,
      x1: Math.max(start.x,point.x)+r+cell, y1: Math.max(start.y,point.y)+r+cell });
    stroke.last = point;
    drawScene();
  }

  function fillBiomeArea(draft) {
    const doc = state.doc, cell = doc.biomePaintCell, columns = Math.ceil(doc.w / cell);
    const rect = Region.bboxOf(draft.pts, doc.w, doc.h), before = new Map();
    if (!rect) return;
    for (let y = Math.max(0, Math.floor(rect.y0/cell)); y < Math.ceil(rect.y1/cell); y++)
      for (let x = Math.max(0, Math.floor(rect.x0/cell)); x < Math.ceil(rect.x1/cell); x++) {
        const wx = Math.min(doc.w-1, x*cell+cell/2), wy = Math.min(doc.h-1, y*cell+cell/2);
        if (!Region.pointInPoly(draft.pts, wx, wy) || doc.mask[Math.floor(wy)*doc.w+Math.floor(wx)] < 128) continue;
        const key = y*columns+x, old = doc.biomePaint.get(key);
        if (old === draft.value) continue;
        before.set(key, old);
        if (draft.value === undefined) doc.biomePaint.delete(key); else doc.biomePaint.set(key, draft.value);
      }
    if (before.size) {
      pushUndo({ type: 'biome-paint', before, value: draft.value }); setDirty(true); updateMeta();
      state.view.invalidateRect({ x0: rect.x0-cell, y0: rect.y0-cell, x1: rect.x1+cell, y1: rect.y1+cell });
    }
    drawScene();
  }

  function syncBiomeChoices(selected = Number($('biome-choice').value)) {
    const choice = $('biome-choice');
    choice.replaceChildren();
    window.AF.Climate.BIOME_LABELS.forEach((name, id) => choice.add(new Option(T(name), id)));
    for (const [id, biome] of state.doc.customBiomes) choice.add(new Option(biome.name, id));
    choice.value = String(selected);
    if (choice.selectedIndex < 0) choice.selectedIndex = 0;
    const builtins = $('biome-builtins');
    const custom = $('biome-custom');
    builtins.replaceChildren();
    custom.replaceChildren();
    const tints = state.doc.biomeTints();
    for (const option of choice.options) {
      const id = Number(option.value);
      const biome = state.doc.customBiomes.get(id);
      const color = biome ? biome.color : '#' + tints[id].map(v => v.toString(16).padStart(2, '0')).join('');
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'biome-list-item';
      button.dataset.biomeId = String(id);
      button.setAttribute('aria-pressed', String(option.selected));
      const swatch = document.createElement('span');
      swatch.className = 'biome-swatch';
      swatch.style.backgroundColor = color;
      swatch.setAttribute('aria-hidden', 'true');
      const name = document.createElement('span');
      name.textContent = option.textContent;
      button.append(swatch, name);
      button.addEventListener('click', () => {
        choice.value = String(id);
        choice.onchange();
      });
      (biome ? custom : builtins).append(button);
    }
    $('biome-properties').hidden = !state.doc.customBiomes.has(Number(choice.value));
  }

  function applyCustomBiome(doc, id, biome) {
    if (biome) doc.customBiomes.set(id, biome);
    else doc.customBiomes.delete(id);
    doc.buildClimateColors();
    syncBiomeChoices(id);
    $('biome-form').hidden = true;
    state.view.resetTiles();
    drawScene();
  }

  const ENV_FIELDS = {
    temp: ['Среднегодовая температура', '°C'], precip: ['Годовые осадки', 'мм/год'], alt: ['Высота', 'м'],
    coldTemp: ['Самый холодный месяц', '°C'], warmTemp: ['Самый тёплый месяц', '°C'],
    warmRain: ['Осадки тёплого полугодия', 'мм'], coldRain: ['Осадки холодного полугодия', 'мм'],
    minSoil: ['Влажность почвы в самый сухой месяц', '%']
  };
  const LIBRARY_PREFIX = 'stilus.biome.';

  function readLibraryBiome(key) {
    try {
      const item = JSON.parse(localStorage.getItem(LIBRARY_PREFIX + key));
      return item?.libraryId === key && typeof item.name === 'string' && /^#[0-9a-f]{6}$/i.test(item.color) ? item : null;
    } catch { return null; }
  }

  function renderStartBiomes() {
    const list = $('start-biome-options');
    list.replaceChildren();
    for (const key of Object.keys(localStorage).filter(k => k.startsWith(LIBRARY_PREFIX)).sort()) {
      const item = readLibraryBiome(key.slice(LIBRARY_PREFIX.length));
      if (!item) continue;
      const label = document.createElement('label'), select = document.createElement('select');
      select.dataset.libraryId = item.libraryId;
      for (const [key, value] of [['Не подключать', ''], ['Пятнами', 'patches'], ['Вся подходящая территория', 'all']]) {
        const option = new Option(T(key), value);
        option.dataset.i18n = key;
        select.add(option);
      }
      label.append(item.name + ' ', select);
      list.append(label);
    }
    $('start-biome-library').hidden = !list.children.length;
  }

  function bindClimatePanel() {
    if (!el.climateBlock) return;
    window.AF.SeasonView.bind(() => { updateHint(); drawScene(); }, (x,y) => {
      if (state.visibility.rivers === false) return null;
      const hit = nearestRiverHit(state.doc,[x,y],Math.max(2,5/state.view.zoom));
      return hit && state.doc.hydro.rivers.find(r => r.id === hit.id);
    });
    $('atlas-inspect').onclick = () => {
      openClimatePanel('currents');
      if (!window.AF.SeasonView.inspection) $('climate-inspect').click();
    };
    function setSeasonTilt(tilt) {
      const doc = state.doc, cl = doc?.climate, cp = worldClimate(doc);
      if (!cl || !cp || !Number.isFinite(tilt) || cl.seasons?.tilt === tilt) return;
      beginClimateEdit();
      cp.seasonVersion = cl.seasons?.version ?? window.AF.Climate.SEASON_VERSION;
      cp.tilt = tilt;
      doc.setClimate(window.AF.Climate.withSeasonTilt(cl, tilt, cp.seasonVersion));
      if (doc.climate.settings) state.heightStale = false;
      if (doc.climate.seasons.snow && doc.hydro?.rivers?.length) doc.hydroStale = true;
      if (doc.hydro) doc.hydro.climate = doc.climate;
      resetUnlockedBiomePaint(doc, false);
      finishClimateEdit();
      state.view.resetTiles();
      syncClimatePanel();
      drawScene();
    }
    $('season-enable').onclick = () => runClimateCalculation(() => setSeasonTilt(23.5));
    $('climate-upgrade').onclick = () => runClimateCalculation(() => {
      const cp = worldClimate(state.doc);
      if (!cp) return;
      beginClimateEdit();
      cp.v = window.AF.Climate.VERSION;
      const { preset, quality } = window.AF.ClimateTransport.settings(cp);
      Object.assign(cp, { preset, quality });
      if (state.doc.climate.seasons) cp.seasonVersion = window.AF.Climate.SEASON_VERSION;
      if (rebuildClimateNow(false)) finishClimateEdit();
      else restoreClimateSnapshot(climateEdit.before);
    });
    // Оба параметра принадлежат карте. До завершения тяжёлого пересчёта
    // ни сохранение, ни отмена не должны увидеть промежуточный климат.
    async function changeClimateSettings() {
      const doc = state.doc, cp = worldClimate(doc);
      if (!cp || !doc.climate?.settings || climateRebuildBusy || state.generating) return;
      const preset = $('climate-preset').value, quality = $('climate-quality').value;
      if (doc.climate.settings.preset === preset && doc.climate.settings.quality === quality) return;
      finishClimateEdit();
      await runClimateCalculation(() => {
        beginClimateEdit();
        Object.assign(cp, { preset, quality });
        if (rebuildClimateNow(false)) finishClimateEdit();
        else {
          restoreClimateSnapshot(climateEdit.before);
          alert(T('Не удалось пересчитать климат. Прежние настройки восстановлены.'));
        }
      }, true);
    }
    $('climate-preset').onchange = $('climate-quality').onchange = changeClimateSettings;
    $('season-tilt').onchange = e => {
      if (e.target.value !== '' && e.target.reportValidity()) {
        const tilt = e.target.valueAsNumber;
        runClimateCalculation(() => setSeasonTilt(tilt));
      }
    };
    const choice = $('biome-choice');
    const form = $('biome-form');
    for (const [key, [label, unit]] of Object.entries(ENV_FIELDS)) {
      const row = document.createElement('fieldset');
      const legend = document.createElement('legend');
      legend.dataset.envKey = key;
      legend.textContent = T(label) + ' (' + T(unit) + ')';
      row.append(legend);
      for (const end of ['min', 'max']) {
        const field = document.createElement('label'), input = document.createElement('input');
        input.id = 'biome-' + key + '-' + end;
        input.type = 'number'; input.step = 'any';
        if (['precip','coldRain','warmRain'].includes(key)) input.min = '0';
        if (key === 'minSoil') { input.min = '0'; input.max = '100'; }
        field.dataset.i18nLabel = end === 'min' ? 'От' : 'До';
        field.append(T(field.dataset.i18nLabel), input);
        row.append(field);
      }
      $('biome-ranges').append(row);
    }
    choice.onchange = () => {
      $('biome-mode').value = 'paint';
      syncBiomeRestore();
      $('biome-properties').hidden = !state.doc.customBiomes.has(Number(choice.value));
      for (const button of document.querySelectorAll('.biome-list-item')) {
        button.setAttribute('aria-pressed', String(button.dataset.biomeId === choice.value));
      }
      form.hidden = true;
      updateHint();
    };
    function editBiome(create) {
      const id = Number(choice.value);
      const source = state.doc.customBiomes.get(id);
      form.dataset.id = create ? '' : String(id);
      $('biome-name').value = create ? '' : source.name;
      $('biome-color').value = source?.color ?? ('#' + state.doc.biomeTints()[id]
        .map(v => v.toString(16).padStart(2, '0')).join(''));
      $('biome-description').value = source?.description ?? '';
      $('biome-library-save').checked = false;
      for (const key of Object.keys(ENV_FIELDS)) for (const end of ['min', 'max']) {
        const field = $('biome-' + key + '-' + end);
        field.setCustomValidity('');
        field.value = source?.conditions?.[key]?.[end] ?? '';
      }
      form.hidden = false;
      $('biome-name').focus();
    }
    $('biome-create').onclick = () => editBiome(true);
    $('biome-lock').onclick = () => {
      state.doc.biomePaintLocked = !state.doc.biomePaintLocked;
      syncBiomeLock();
      setDirty(true);
    };
    $('biome-properties').onclick = () => editBiome(false);
    $('biome-cancel').onclick = () => { form.hidden = true; };
    $('biome-apply').onclick = () => {
      const doc = state.doc, input = $('biome-name');
      const name = input.value.trim();
      if (!name) { input.value = ''; input.reportValidity(); return; }
      let id = Number(form.dataset.id);
      if (!id) {
        id = 65536;
        while (doc.customBiomes.has(id)) id++;
      }
      const before = doc.customBiomes.get(id);
      const conditions = {};
      for (const key of Object.keys(ENV_FIELDS)) {
        const min = $('biome-' + key + '-min'), max = $('biome-' + key + '-max');
        max.setCustomValidity(min.value && max.value && min.valueAsNumber > max.valueAsNumber ? T('Верхняя граница ниже нижней') : '');
        for (const field of [min, max]) if (!field.validity.valid) {
          field.closest('details').open = true; field.reportValidity(); return;
        }
        if (min.value || max.value) conditions[key] = { min: min.value ? min.valueAsNumber : null, max: max.value ? max.valueAsNumber : null };
      }
      const after = { ...before, name, color: $('biome-color').value, description: $('biome-description').value.trim(), conditions };
      if ($('biome-library-save').checked) {
        after.libraryId ||= crypto.randomUUID();
        try {
          const { generate, ...definition } = after;
          localStorage.setItem(LIBRARY_PREFIX + after.libraryId, JSON.stringify(definition));
        } catch { alert(T('Не удалось сохранить биом в личной библиотеке.')); return; }
      }
      applyCustomBiome(doc, id, after);
      $('biome-mode').value = 'paint';
      pushUndo({ type: 'custom-biome', id, before, after });
      setDirty(true);
      updateMeta();
    };
    $('biome-diameter').oninput = e => { $('biome-size').textContent = e.target.value + ' px'; drawScene(); };
    $('biome-restore').onclick = () => {
      finishBiomeStroke(); cancelAreaDraw(); state.drawPicker = false;
      $('biome-mode').value = $('biome-mode').value === 'restore' ? 'paint' : 'restore';
      syncBiomeRestore(); syncPanelModes(); updateHint(); drawScene();
    };
    // Перенос тепла и влаги считаем по отпусканию ползунка.
    const heavy = () => applyClimateSliders();
    for (const input of [el.climateEquator, el.climateBand, el.climateHeat, el.climateWet]) {
      if (!input) continue;
      input.addEventListener('input', () => {
        if (climateRebuildBusy) return;
        beginClimateEdit();
        readClimateSliders();
        syncClimatePanel();
      });
      input.addEventListener('change', heavy);
    }
    if (el.climateStrength) {
      // Сила цвета — только вид: пересобираются цвета биомов, а не климат.
      el.climateStrength.addEventListener('input', () => {
        if (climateRebuildBusy) return;
        beginClimateEdit();
        const cp = readClimateSliders();
        const doc = state.doc;
        if (!cp || !doc || !doc.climate) return;
        doc.climate.strength = cp.strength;
        doc.setClimate(doc.climate);
        syncClimatePanel();
        if (state.view) state.view.resetTiles();
        drawScene();
        setDirty(true);
      });
      el.climateStrength.addEventListener('change', () => { if (!climateRebuildBusy) finishClimateEdit(); });
    }
    if (el.climateApply) {
      el.climateApply.addEventListener('click', () => runClimateCalculation(async () => {
        finishClimateEdit();
        beginClimateEdit(true);
        try {
          if (!readClimateSliders() || !rebuildClimateNow(false)) {
            restoreClimateSnapshot(climateEdit.before);
            return;
          }
          await rebuildHydro(state.doc.climate);
          syncClimatePanel();
          finishClimateEdit(true);
        } finally {
          climateEdit = null;
        }
      }, true));
    }
    if (el.climateClose) el.climateClose.addEventListener('click', () => closeClimatePanel());
    $('biome-close').addEventListener('click', () => closeClimatePanel());
  }

  async function rebuildHydro(runoffClimate = null) {
    if (state.chunkProject) {
      alert(T('В проекте-чанках реки пока не пересчитываются: бета — только просмотр.'));
      return;
    }
    const doc = state.doc;
    if (!doc || state.generating || !Hydro) return;
    const params = (doc.world && doc.world.params) || genParams();
    const density = params.rivers != null ? params.rivers : state.gen.rivers / 100;
    if (!(density > 0.02)) {
      alert(T('У этой карты слой «Реки и озёра» выключен — пересчитывать нечего.'));
      return;
    }
    busy(T('Считаем реки…'));
    try {
      // даём интерфейсу показать «Считаем…», иначе окно замирает молча
      await new Promise((r) => setTimeout(r, 30));
      const built = Hydro.build({
        world: doc.world,
        mask: doc.mask,
        w: doc.w,
        h: doc.h,
        seed: terrainSeed(doc),
        rivers: density,
        climateSeed: climateSeed(doc),
        cell: runoffClimate?.cell,
        runoffClimate,
        widthKm: worldWidthKm(doc),
        tectonics: worldTectonics(doc),
        tectonicVersion: doc.world?.params?.tectonicVersion ?? 1,
        crust: doc.world?.params?.crust,
        plates: doc.world && doc.world.plates,
        hotspots: doc.world && doc.world.hotspots,
        climate: worldClimate(doc),
        lakeMinShare: worldLakeMinShare(doc)
      });
      // Ручное — неприкосновенно: генератор меняет только source:'gen'.
      const hydro = preserveHandHydro(built, doc.hydro);
      doc.setHydro(hydro);
      doc.hydroStale = false;
      state.waterSel = null;
      state.waterWidthEdit = null;
      state.waterIssues = null;
      state.waterNodeSel = null;
      state.view.resetTiles();
      syncWaterPanel();
      syncMarshPanel();
      drawScene();
      updateMeta();
      setDirty(true);
    } catch (err) {
      console.error(err);
      alert(T('Не удалось пересчитать реки:') + ' ' + err.message);
    } finally {
      idle();
    }
  }

  // ------------------------------------------------------ ручная вода
  // Река и озеро — векторные фичи в мировых координатах (см. hydro.js).
  // Человек владеет тем, что нарисовал (`source:'hand'`), поэтому пересчёт
  // гидросети никогда не стирает ручную правку: он заменяет только `gen`.
  // История — снимок всей гидросети: она маленькая, а журнал операций
  // пришлось бы учить слияниям, стокам и ссылкам по id.

  function cloneHydro(h) {
    if (!h || !Hydro) return h || null;
    return Hydro.fromJSON(JSON.parse(JSON.stringify(Hydro.toJSON(h))));
  }

  function ensureHydro(doc) {
    if (doc.hydro) return doc.hydro;
    const cell = Hydro.pickCell(doc.w, doc.h);
    const hydro = {
      version: 2,
      cell,
      gw: Math.ceil(doc.w / cell),
      gh: Math.ceil(doc.h / cell),
      rivers: [],
      falls: [],
      marshes: [],
      stats: null
    };
    doc.setHydro(hydro);
    updateHydroStats(hydro);
    return hydro;
  }

  function nextHydroId(list) {
    let max = -1;
    for (const item of list) if (item && item.id > max) max = item.id;
    return max + 1;
  }

  /** Ширина воды: массив по точкам, пара [исток, устье] или число. */
  function widthSpan(w) {
    if (typeof w === 'number') return w;
    if (!Array.isArray(w) || !w.length) return 0;
    let max = 0;
    for (const v of w) if (v > max) max = v;
    return max;
  }

  /** Пересчитывает только сводку; геометрия уже изменена вызывающим. */
  function updateHydroStats(hydro) {
    if (!hydro) return;
    if (state.doc?.hydro === hydro) state.doc.invalidateBanks?.();
    let length = 0;
    let widthMax = 0;
    for (const river of hydro.rivers) {
      const pts = river.pts || [];
      for (let i = 1; i < pts.length; i++) {
        length += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      }
      widthMax = Math.max(widthMax, widthSpan(river.w));
    }
    const paper = (state.doc ? state.doc.w * state.doc.h : 1) / 1e6 || 1;
    let marshArea = 0;
    for (const m of hydro.marshes || []) {
      const pts = m.pts || [];
      let a = 0;
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        const q = pts[(i + 1) % pts.length];
        a += p[0] * q[1] - q[0] * p[1];
      }
      marshArea += Math.abs(a) * 0.5;
    }
    hydro.stats = {
      rivers: hydro.rivers.length,
      lakesCarved: (hydro.stats && hydro.stats.lakesCarved) || 0,
      marshes: (hydro.marshes || []).length,
      marshArea: Math.round(marshArea),
      marshMs: (hydro.stats && hydro.stats.marshMs) || 0,
      length: Math.round(length),
      lengthPerMp: Math.round(length / paper),
      widthMax: +widthMax.toFixed(2),
      buildMs: (hydro.stats && hydro.stats.buildMs) || 0
    };
  }

  /**
   * Свежая генерация + вся ручная вода из старой. Id ручных рек выдаются
   * заново, чтобы не столкнуться с id генератора.
   */
  function preserveHandHydro(fresh, old) {
    if (!old || !fresh) return fresh;
    const handRivers = (old.rivers || []).filter((r) => r && r.source === 'hand');
    const handMarshes = (old.marshes || []).filter((m) => m && m.source === 'hand');
    if (!handRivers.length && !handMarshes.length) return fresh;
    let riverId = nextHydroId(fresh.rivers) - 1;
    for (const river of handRivers) {
      const copy = JSON.parse(JSON.stringify(river));
      copy.id = ++riverId;
      if (!copy.mouth || copy.mouth.type === 'lake') copy.mouth = { type: 'basin', id: null };
      // Связь со стволом у старой сборки указывала на её id; в новой сборке
      // те же номера — другие реки. Связь сбрасываем, `Hydro.repair` найдёт
      // ствол заново по геометрии.
      if (copy.mouth) {
        delete copy.mouth.node;
        delete copy.mouth.parent;
        delete copy.mouth.at;
      }
      delete copy.jn;
      fresh.rivers.push(copy);
    }
    // Болото — такой же ручной слой: пересчёт заменяет только 'gen'.
    fresh.marshes = fresh.marshes || [];
    let marshId = nextHydroId(fresh.marshes) - 1;
    for (const marsh of handMarshes) {
      if (!marsh.pts || marsh.pts.length < 3) continue;
      const copy = JSON.parse(JSON.stringify(marsh));
      copy.id = ++marshId;
      fresh.marshes.push(copy);
    }
    // Новая сборка — новые id: ручные устья заново привязываем к стволам.
    if (AF.Hydro && AF.Hydro.repair) {
      try {
        AF.Hydro.repair(fresh, {});
      } catch (err) {
        console.warn('Связи рек не восстановились:', err);
      }
    }
    updateHydroStats(fresh);
    return fresh;
  }

  function markHydroStale() {
    const doc = state.doc;
    if (!doc) return;
    window.AF.OceanFlow.invalidate(doc);
    const hadDepths = !!doc._bathymetry;
    doc._bathymetry = null;
    if (state.visibility.oceanFlow || (hadDepths && state.visibility.heights)) state.view?.resetTiles();
    doc._terrain = null;
    if (!doc.hydro || doc.hydroStale) return;
    doc.hydroStale = true;
    syncWaterPanel();
    updateMeta();
  }

  /** Вода по маске: предикат для `Hydro.pruneSubmerged`. */
  function maskWaterFn(mask, w, h) {
    if (!mask || mask.length < w * h) return null;
    return (x, y) => {
      const px = clamp(Math.round(x), 0, w - 1);
      const py = clamp(Math.round(y), 0, h - 1);
      return mask[py * w + px] < 128;
    };
  }

  /**
   * После правки берега убрать из данных сгенерированные реки, попавшие в
   * воду. Одного рендера мало: скрытая река снова проявится, когда поверх неё
   * нарисуют сушу. Ручные реки не трогаем — рендер их и так режет по берегу.
   *
   * Возвращает снимок гидросети для истории (before/after) или null, если
   * ничего не изменилось: тогда лишний снимок в undo не нужен.
   */
  function pruneHydroToLand(beforeMask) {
    const doc = state.doc;
    if (!doc || !doc.hydro || !Hydro || !Hydro.hasSubmerged) return null;
    const before = maskWaterFn(beforeMask, doc.w, doc.h);
    const after = maskWaterFn(doc.mask, doc.w, doc.h);
    if (!Hydro.hasSubmerged(doc.hydro, before, after)) return null;
    // Снимок только рек: остальное в гидросети (высоты, соль, болота) правка
    // берега не меняет, и терять это при отмене нельзя.
    const snapshot = JSON.parse(JSON.stringify(doc.hydro.rivers));
    Hydro.pruneSubmerged(doc.hydro, before, after);
    const sel = state.waterSel;
    if (sel && !hydroFeature(sel.kind, sel.id)) {
      state.waterSel = null;
      state.waterNodeSel = null;
      state.waterIssues = null;
    }
    updateHydroStats(doc.hydro);
    if (state.view) state.view.resetTiles();
    return { before: snapshot, after: JSON.parse(JSON.stringify(doc.hydro.rivers)) };
  }

  function hydroFeature(kind, id) {
    const hydro = state.doc && state.doc.hydro;
    if (!hydro) return null;
    const list = kind === 'marsh' ? (hydro.marshes || []) : hydro.rivers;
    const index = list.findIndex((item) => item && item.id === id);
    if (index < 0) return null;
    return { kind: kind === 'marsh' ? 'marsh' : 'river', item: list[index], index, list };
  }

  function selectedWater() {
    const sel = state.waterSel;
    if (!sel) return null;
    return hydroFeature(sel.kind, sel.id);
  }

  function hydroBounds(feature) {
    if (!feature) return null;
    const pts = feature.item.pts || [];
    if (!pts.length) return null;
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const p of pts) {
      if (p[0] < x0) x0 = p[0];
      if (p[1] < y0) y0 = p[1];
      if (p[0] > x1) x1 = p[0];
      if (p[1] > y1) y1 = p[1];
    }
    const pad = feature.kind === 'river' ? Math.max(2, widthSpan(feature.item.w)) : 4;
    return { x0: x0 - pad, y0: y0 - pad, x1: x1 + pad, y1: y1 + pad };
  }

  function distToSegmentSq(px, py, ax, ay, bx, by) {
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let t = len2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
    t = clamp(t, 0, 1);
    const qx = ax + dx * t - px;
    const qy = ay + dy * t - py;
    return qx * qx + qy * qy;
  }

  function pointInPolygon(x, y, pts) {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const xi = pts[i][0];
      const yi = pts[i][1];
      const xj = pts[j][0];
      const yj = pts[j][1];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi || 1e-9) + xi) {
        inside = !inside;
      }
    }
    return inside;
  }

  /** Верхняя фича под точкой: сначала река (она поверх болота), затем болото. */
  function waterHitAt(world) {
    const hydro = state.doc && state.doc.hydro;
    if (!hydro) return null;
    const zoom = state.view ? state.view.zoom : 1;
    let best = null;
    let bestD = Infinity;
    for (let i = hydro.rivers.length - 1; i >= 0; i--) {
      const river = hydro.rivers[i];
      if (!river || !river.pts || river.pts.length < 2) continue;
      const limit = Math.max(widthSpan(river.w) / 2, 5 / zoom);
      const limit2 = limit * limit;
      for (let s = 1; s < river.pts.length; s++) {
        const a = river.pts[s - 1];
        const b = river.pts[s];
        const d = distToSegmentSq(world.x, world.y, a[0], a[1], b[0], b[1]);
        if (d <= limit2 && d < bestD) {
          bestD = d;
          best = { kind: 'river', id: river.id };
        }
      }
    }
    if (best) return best;
    for (let i = (hydro.marshes || []).length - 1; i >= 0; i--) {
      const marsh = hydro.marshes[i];
      if (!marsh || !marsh.pts || marsh.pts.length < 3) continue;
      // У выбранного болота вершина хватается даже на самой кромке: иначе
      // луч point-in-polygon на границе может не сработать и узел «не тянется».
      if (state.waterSel && state.waterSel.kind === 'marsh' && state.waterSel.id === marsh.id) {
        const grab = 10 / zoom;
        for (const p of marsh.pts) {
          if (Math.hypot(world.x - p[0], world.y - p[1]) <= grab) {
            return { kind: 'marsh', id: marsh.id };
          }
        }
      }
      if (pointInPolygon(world.x, world.y, marsh.pts)) {
        return { kind: 'marsh', id: marsh.id };
      }
    }
    return null;
  }

  function selectWater(hit) {
    state.waterSel = hit ? { kind: hit.kind, id: hit.id } : null;
    state.waterWidthEdit = null;
    // у воды и символов одно и то же Del, поэтому выделение не смешиваем
    state.sel = [];
    const feature = selectedWater();
    if (feature && feature.kind === 'river' && feature.item.w) {
      state.waterWidth = clamp(Math.round(widthSpan(feature.item.w)), 1, 48);
      if (el.waterWidth) el.waterWidth.value = String(state.waterWidth);
      if (el.waterWidthVal) el.waterWidthVal.textContent = `${Math.round(widthSpan(feature.item.w))} px`;
    }
    if (feature && feature.kind === 'marsh') {
      state.marshDensity = clamp(Math.round((feature.item.density || 0) * 100), 0, 100);
      if (el.marshDensity) el.marshDensity.value = String(state.marshDensity);
      if (el.marshDensityVal) el.marshDensityVal.textContent = `${state.marshDensity}%`;
    }
    state.marshEdit = null;
    state.waterNodeSel = null;
    refreshWaterIssues();
    syncWaterPanel();
    syncMarshPanel();
    syncPanelModes();
    updateHint();
    drawScene();
  }

  function startWaterDraw(world, pointerId) {
    const doc = state.doc;
    if (!doc) return;
    if (!state.waterDraw) {
      state.waterDraw = { pts: [], gesture: null, extension: null };
      state.waterSel = null;
      state.waterNodeSel = null;
      refreshWaterIssues();
      syncWaterPanel();
    }
    const draft = state.waterDraw;
    if (draft.gesture) return;
    const point = [clamp(world.x, 0, doc.w - 1), clamp(world.y, 0, doc.h - 1)];
    const last = draft.pts.at(-1);
    draft.gesture = { pointerId, count: draft.pts.length, start: point, dragged: false };
    draft.extension = null;
    if (!last || Math.hypot(point[0] - last[0], point[1] - last[1]) >= 0.05) draft.pts.push(point);
    syncWaterDraftButton();
    drawScene();
  }

  function appendWaterPoint(world, final = false) {
    const draft = state.waterDraw;
    const doc = state.doc;
    if (!draft?.gesture || !doc) return;
    const last = draft.pts[draft.pts.length - 1];
    const zoom = state.view ? state.view.zoom : 1;
    const step = Math.max(1.5, 3 / zoom);
    const point = [clamp(world.x, 0, doc.w - 1), clamp(world.y, 0, doc.h - 1)];
    const start = draft.gesture.start;
    if (!draft.gesture.dragged && Math.hypot(point[0] - start[0], point[1] - start[1]) < step) return;
    draft.gesture.dragged = true;
    if (Math.hypot(point[0] - last[0], point[1] - last[1]) >= (final ? 0.05 : step)) draft.pts.push(point);
  }

  function waterDraftRoute(draft) {
    const pts = draft.pts.map((p) => [+p[0].toFixed(1), +p[1].toFixed(1)]);
    return state.waterSnap ? extendWaterDownhill(state.doc, pts) : { pts, junction: false };
  }

  function syncWaterDraftButton() {
    const draft = state.waterDraw;
    el.waterFinish.hidden = state.tool !== 'river' || !draft;
    el.waterFinish.disabled = !draft || !!draft.gesture || draft.pts.length < 2;
  }

  function refreshWaterDraft() {
    const draft = state.waterDraw;
    if (draft && !draft.gesture) {
      draft.extension = state.waterSnap && draft.pts.length >= 2
        ? waterDraftRoute(draft).pts.slice(draft.pts.length - 1)
        : null;
    }
    syncWaterDraftButton();
    drawScene();
  }

  function endWaterGesture(e) {
    const draft = state.waterDraw;
    const gesture = draft?.gesture;
    if (e.pointerId !== gesture?.pointerId) return;
    if (e.type === 'pointercancel') {
      draft.pts.length = gesture.count;
      if (!draft.pts.length) state.waterDraw = null;
    } else {
      appendWaterPoint(worldFromEvent(e), true);
    }
    draft.gesture = null;
    if (e.type !== 'pointercancel' && gesture.count === 0 && gesture.dragged) finishWaterDraw();
    else refreshWaterDraft();
  }

  function appendRiverErase(world) {
    const stroke = state.riverErase;
    const last = stroke.pts[stroke.pts.length - 1];
    if (last[0] !== world.x || last[1] !== world.y) stroke.pts.push([world.x, world.y]);
  }

  function finishRiverErase() {
    const stroke = state.riverErase;
    state.riverErase = null;
    const hydro = state.doc.hydro;
    const cut = Hydro.eraseRivers(hydro, stroke.pts, stroke.radius);
    if (cut) {
      const before = cloneHydro(hydro);
      hydro.rivers = cut.rivers;
      updateHydroStats(hydro);
      // Кисть сохраняет координаты узлов и уже обновила ссылки.
      commitHydro(before, cut.rect, { repair: false, updateSdf: false });
    }
    drawScene();
  }

  // ------------------------------------------------------------- болото

  /** Начать контур болота: клики или протяжка, замыкание у первой точки. */
  function startMarshDraw(world) {
    const doc = state.doc;
    if (!doc) return;
    if (!state.marshDraw) {
      state.marshDraw = {
        pts: [[clamp(world.x, 0, doc.w - 1), clamp(world.y, 0, doc.h - 1)]],
        before: cloneHydro(doc.hydro)
      };
    } else {
      appendMarshPoint(world);
    }
    state.marshDrawing = true;
  }

  function appendMarshPoint(world) {
    const draft = state.marshDraw;
    const doc = state.doc;
    if (!draft || !doc) return;
    const last = draft.pts[draft.pts.length - 1];
    const zoom = state.view ? state.view.zoom : 1;
    const step = Math.max(1.5, 2.5 / zoom);
    if (Math.hypot(world.x - last[0], world.y - last[1]) < step) return;
    draft.pts.push([clamp(world.x, 0, doc.w - 1), clamp(world.y, 0, doc.h - 1)]);
    drawScene();
  }

  function marshNearFirst(world) {
    const draft = state.marshDraw;
    if (!draft || draft.pts.length < 3) return false;
    const first = draft.pts[0];
    const zoom = state.view ? state.view.zoom : 1;
    return Math.hypot(world.x - first[0], world.y - first[1]) <= 12 / zoom;
  }

  /** Замкнуть контур и создать ручное болото. */
  function finishMarshDraw() {
    const draft = state.marshDraw;
    state.marshDraw = null;
    state.marshDrawing = false;
    const doc = state.doc;
    if (!draft || !doc) {
      drawScene();
      return;
    }
    let pts = draft.pts;
    if (pts.length > 3 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 6) {
      pts = pts.slice(0, -1);
    }
    pts = Hydro.simplifyClosed(Hydro.smoothClosed(pts, 2), 1.2);
    if (pts.length < 3) {
      drawScene();
      return;
    }
    const hydro = ensureHydro(doc);
    const marsh = {
      id: nextHydroId(hydro.marshes),
      pts: pts.map((p) => [+p[0].toFixed(1), +p[1].toFixed(1)]),
      density: +clamp(state.marshDensity / 100, 0.05, 1).toFixed(2),
      source: 'hand',
      name: null
    };
    hydro.marshes.push(marsh);
    updateHydroStats(hydro);
    commitHydro(draft.before, hydroBounds({ kind: 'marsh', item: marsh }));
    state.waterSel = { kind: 'marsh', id: marsh.id };
    state.marshEdit = null;
    refreshWaterIssues();
    syncWaterPanel();
    syncMarshPanel();
    syncPanelModes();
    updateHint();
    drawScene();
  }

  function cancelMarshDraw() {
    if (!state.marshDraw) return false;
    state.marshDraw = null;
    state.marshDrawing = false;
    drawScene();
    return true;
  }

  /** Двойной клик по кромке выбранного болота вставляет узел. */
  function insertMarshNode(world) {
    const feature = selectedWater();
    const doc = state.doc;
    if (!feature || feature.kind !== 'marsh' || !doc) return;
    const pts = feature.item.pts || [];
    if (pts.length < 3) return;
    const zoom = state.view ? state.view.zoom : 1;
    let best = Infinity;
    let bi = -1;
    let bx = 0;
    let by = 0;
    for (let i = 1; i <= pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i % pts.length];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const l2 = dx * dx + dy * dy;
      let t = l2 > 0 ? ((world.x - a[0]) * dx + (world.y - a[1]) * dy) / l2 : 0;
      t = clamp(t, 0, 1);
      const qx = a[0] + dx * t;
      const qy = a[1] + dy * t;
      const d = Math.hypot(qx - world.x, qy - world.y);
      if (d < best) {
        best = d;
        bi = i;
        bx = qx;
        by = qy;
      }
    }
    if (bi < 0 || best > 12 / zoom) return;
    const before = cloneHydro(doc.hydro);
    const rect = hydroBounds(feature);
    pts.splice(bi, 0, [+bx.toFixed(1), +by.toFixed(1)]);
    feature.item.source = 'hand';
    state.waterNodeSel = { id: feature.item.id, index: bi };
    updateHydroStats(doc.hydro);
    commitHydro(before, rect);
    syncMarshPanel();
    drawScene();
  }

  /** Alt+клик по узлу выбранного болота удаляет узел (но не последние три). */
  function deleteMarshNode(world) {
    const feature = selectedWater();
    const doc = state.doc;
    if (!feature || feature.kind !== 'marsh' || !doc) return;
    const pts = feature.item.pts || [];
    if (pts.length <= 3) return;
    const zoom = state.view ? state.view.zoom : 1;
    let idx = state.waterNodeSel && state.waterNodeSel.id === feature.item.id
      ? state.waterNodeSel.index
      : -1;
    if (idx < 0 || idx >= pts.length) {
      let best = 10 / zoom;
      idx = -1;
      for (let i = 0; i < pts.length; i++) {
        const d = Math.hypot(pts[i][0] - world.x, pts[i][1] - world.y);
        if (d < best) {
          best = d;
          idx = i;
        }
      }
    }
    if (idx < 0) return;
    const before = cloneHydro(doc.hydro);
    const rect = hydroBounds(feature);
    pts.splice(idx, 1);
    feature.item.source = 'hand';
    state.waterNodeSel = null;
    updateHydroStats(doc.hydro);
    commitHydro(before, rect);
    syncMarshPanel();
    drawScene();
  }

  /** Плотность выбранного болота. Пока тянут ползунок — без записи в историю. */
  function setMarshDensity(value, commit) {
    state.marshDensity = clamp(Math.round(value), 0, 100);
    if (el.marshDensity) el.marshDensity.value = String(state.marshDensity);
    if (el.marshDensityVal) el.marshDensityVal.textContent = `${state.marshDensity}%`;
    const feature = selectedWater();
    const doc = state.doc;
    if (!feature || feature.kind !== 'marsh' || !doc) {
      drawScene();
      return;
    }
    if (!state.marshEdit) {
      state.marshEdit = { before: cloneHydro(doc.hydro), rect: hydroBounds(feature) };
    }
    feature.item.density = +clamp(state.marshDensity / 100, 0.05, 1).toFixed(2);
    feature.item.source = 'hand';
    const rect = unionRect(state.marshEdit.rect, hydroBounds(feature));
    state.marshEdit.rect = rect;
    if (commit) {
      const edit = state.marshEdit;
      state.marshEdit = null;
      updateHydroStats(doc.hydro);
      commitHydro(edit.before, rect);
      if (state.view) state.view.renderNow(doc, rect);
    } else if (state.view) {
      state.view.paintScratch(doc, rect);
    }
    drawScene();
  }

  function syncMarshPanel() {
    if (!el.marshCount) return;
    const hydro = state.doc && state.doc.hydro;
    const marshes = (hydro && hydro.marshes) || [];
    el.marshCount.textContent = count(marshes.length, 'болото', 'болота', 'болот');
    const feature = selectedWater();
    if (!feature || feature.kind !== 'marsh') {
      el.marshSelected.textContent = T('Ничего не выбрано');
      el.marshDelete.disabled = true;
    } else {
      const item = feature.item;
      el.marshSelected.innerHTML =
        T('<b>Болото</b> · {points} · {percent} %', {
          points: count((item.pts || []).length, 'точка', 'точки', 'точек'),
          percent: Math.round((item.density || 0) * 100)
        }) +
        (item.source === 'hand' ? ' · ' + T('ручное') : '');
      el.marshDelete.disabled = false;
      state.marshDensity = clamp(Math.round((item.density || 0) * 100), 0, 100);
      el.marshDensity.value = String(state.marshDensity);
      el.marshDensityVal.textContent = `${state.marshDensity}%`;
    }
  }

  // ------------------------------------------------------------ страны

  /**
   * Цвета новых стран. Палитра не из оформления карты: граница — это
   * политика, и соседние страны должны различаться даже на одной палитре.
   */
  const COUNTRY_PALETTE = ['#8a4b2a', '#2f5d8a', '#6b7a3a', '#7a3a6b', '#a05a2c', '#3a7a6b', '#8a7a2f', '#5a3a8a'];

  /** Список стран документа. Живёт на документе, как гидросеть и горы. */
  function countryList(doc) {
    if (!doc) return [];
    if (!Array.isArray(doc.countries)) doc.countries = [];
    return doc.countries;
  }

  function cloneCountries(list) {
    return JSON.parse(JSON.stringify(list || []));
  }

  function selectedCountry() {
    const doc = state.doc;
    if (!doc || state.countrySel == null) return null;
    return countryList(doc).find((c) => c.id === state.countrySel) || null;
  }

  function countryById(id) {
    const doc = state.doc;
    if (!doc) return null;
    return countryList(doc).find((c) => c.id === id) || null;
  }

  function countryBoundsOf(country) {
    return Countries.bounds(country);
  }

  /** Выбор страны: только панель и оверлей, данные не меняются. */
  function selectCountry(id) {
    if (state.countryDraw?.provinceOf != null) cancelCountryDraw();
    if (state.countrySel !== id) state.provinceIndex = -1;
    state.countrySel = id == null ? null : id;
    state.countryNodeSel = null;
    syncCountryPanel();
    syncPanelModes();
  }

  /**
   * Что под курсором. В инструменте «Страны» клик внутри контура выбирает
   * страну; в «Правке» — только кромка, иначе страна перекрывала бы символы
   * и реки, которые лежат поверх неё.
   */
  function countryHitAt(world, opts = {}) {
    const doc = state.doc;
    if (!doc) return null;
    const list = countryList(doc);
    if (!list.length) return null;
    const zoom = state.view ? state.view.zoom : 1;
    const pick = (opts.pick || 10) / zoom;
    if (opts.inside !== false) {
      for (let i = list.length - 1; i >= 0; i--) {
        if (Countries.pointIn(list[i], world.x, world.y)) return { country: list[i], index: i, mode: 'fill' };
      }
    }
    let best = Infinity;
    let hit = null;
    for (const c of list) {
      const d = Countries.distanceToBorderSq(c, world.x, world.y);
      if (d < best) {
        best = d;
        hit = c;
      }
    }
    if (hit && Math.sqrt(best) <= pick) return { country: hit, mode: 'border' };
    return null;
  }

  /** Узел выбранной страны под курсором. */
  function countryNodeAt(world) {
    const country = selectedCountry();
    if (!country) return null;
    const zoom = state.view ? state.view.zoom : 1;
    const pick = 9 / zoom;
    let best = Infinity;
    let res = null;
    const parts = country.parts || [];
    for (let pi = 0; pi < parts.length; pi++) {
      const pts = parts[pi];
      for (let i = 0; i < pts.length; i++) {
        const d = Math.hypot(pts[i][0] - world.x, pts[i][1] - world.y);
        if (d <= pick && d < best) {
          best = d;
          res = { part: pi, index: i };
        }
      }
    }
    return res;
  }

  function commitCountries(before, rect) {
    const doc = state.doc;
    if (!doc) return;
    // геометрия или порядок изменились — старый отчёт проверки уже неверен
    clearCountryIssues();
    state.undo.push({ type: 'countries', before, after: cloneCountries(countryList(doc)) });
    if (state.undo.length > 40) state.undo.shift();
    state.redo.length = 0;
    setDirty(true);
    updateMeta();
    syncCountryPanel();
    if (rect && state.view) {
      state.view.invalidateRect(rect);
      requestFlush(rect);
    }
  }

  /**
   * Кромки всех стран, кроме указанной, — препятствия для общей границы.
   * Порядок стран не важен: вычитается объединение их площадей.
   */
  function countryBlockerParts(list, skipId) {
    const out = [];
    for (const country of list || []) {
      if (!country || (skipId != null && country.id === skipId)) continue;
      for (const part of country.parts || []) {
        if (Array.isArray(part) && part.length >= 3) out.push(part);
      }
    }
    return out;
  }

  /**
   * Допуск прилипания к соседней границе, мировые px. Привязан к короткой
   * стороне листа: на 1500 px это ~8 px, на 8000 — 12 px. Это меньше
   * типичной толщины границы, поэтому форма страны не «жуётся».
   */
  function countrySnapTolerance(doc) {
    if (!doc) return 0;
    return clamp(Math.min(doc.w, doc.h) * 0.006, 3, 12);
  }

  /**
   * Свести контур с соседями: сначала прилипание (закрывает зазор), затем
   * вычитание (убирает пересечение). Результат — одна общая кромка.
   */
  function conformCountryParts(parts, blockers, tol) {
    let out = parts;
    let changed = false;
    if (state.countrySnap !== false && tol > 0) {
      const snapped = Countries.snapParts(out, blockers, tol);
      if (snapped.moved || snapped.inserted) {
        out = snapped.parts;
        changed = true;
      }
    }
    const cut = Countries.subtract(out, blockers);
    if (cut.changed && cut.parts.length) {
      out = cut.parts;
      changed = true;
    }
    return { parts: out, changed };
  }

  /**
   * Обрезать контур страны по соседям. Граница, нарисованная поверх чужой,
   * не пересекает её, а ложится на неё: получается одна общая линия.
   * Вложенную страну без пересечения кромок не трогаем — анклав остаётся.
   */
  function clipCountryToNeighbors(country, list) {
    if (!country || !Array.isArray(country.parts) || !country.parts.length) return false;
    const blockers = countryBlockerParts(list, country.id);
    if (!blockers.length) return false;
    const doc = state.doc;
    const res = conformCountryParts(country.parts, blockers, countrySnapTolerance(doc));
    if (!res.changed || !res.parts.length) return false;
    country.parts = res.parts;
    country.source = 'hand';
    return true;
  }

  /**
   * «Сшить границы»: пройти страны в порядке списка и каждую следующую
   * подтянуть и обрезать по всем предыдущим. Порядок и есть старшинство: кто
   * нарисован раньше, тот сохраняет территорию, поздний подстраивается. После
   * прохода ни одна пара кромок не пересекается, а общие участки совпадают.
   */
  function stitchCountryBorders() {
    const doc = state.doc;
    if (!doc) return false;
    const list = countryList(doc);
    if (list.length < 2) return false;
    const before = cloneCountries(list);
    const blockers = [];
    const tol = countrySnapTolerance(doc);
    let changed = false;
    let rect = null;
    for (const country of list) {
      const oldRect = countryBoundsOf(country);
      const res = conformCountryParts(country.parts || [], blockers, tol);
      if (res.changed && res.parts.length) {
        country.parts = res.parts;
        country.source = 'hand';
        changed = true;
        rect = unionRect(rect, oldRect);
        rect = unionRect(rect, countryBoundsOf(country));
      }
      for (const part of country.parts || []) {
        if (Array.isArray(part) && part.length >= 3) blockers.push(part);
      }
    }
    if (!changed) return false;
    commitCountries(before, rect);
    if (state.view && rect) state.view.renderNow(doc, rect);
    syncCountryPanel();
    updateHint();
    drawScene();
    return true;
  }

  // --- список стран, порядок старшинства и проверка границ

  function countryNameOf(country) {
    if (!country) return T('Страна {id}', { id: '—' });
    return country.name || T('Страна {id}', { id: country.id });
  }

  /** Строка списка: цвет, имя, число точек и кнопки порядка/перехода. */
  function renderCountryList() {
    const box = el.countryList;
    if (!box) return;
    const scrollTop = box.scrollTop;
    const list = state.doc ? countryList(state.doc) : [];
    box.textContent = '';
    if (!list.length) {
      const empty = document.createElement('div');
      empty.className = 'country-list-empty';
      empty.textContent = T('Стран пока нет');
      box.appendChild(empty);
      return;
    }
    list.forEach((country, index) => {
      const row = document.createElement('div');
      row.className = 'layer-row country-row' + (state.countrySel === country.id ? ' active' : '');
      row.dataset.id = String(country.id);
      row.title = T('Показать страну на карте');

      const swatch = document.createElement('span');
      swatch.className = 'country-swatch';
      swatch.style.background = country.color || Countries.DEFAULT_COLOR;

      const name = document.createElement('span');
      name.className = 'country-row-name';
      name.textContent = countryNameOf(country);

      const points = (country.parts || []).reduce((s, p) => s + p.length, 0);
      const meta = document.createElement('span');
      meta.className = 'country-row-meta';
      meta.textContent = String(points);
      meta.title = count(points, 'точка', 'точки', 'точек');

      const up = document.createElement('button');
      up.type = 'button';
      up.className = 'layer-icon';
      up.dataset.act = 'up';
      up.textContent = '↑';
      up.title = T('Выше (старше)');
      up.disabled = index === 0;

      const down = document.createElement('button');
      down.type = 'button';
      down.className = 'layer-icon';
      down.dataset.act = 'down';
      down.textContent = '↓';
      down.title = T('Ниже (моложе)');
      down.disabled = index === list.length - 1;

      const locate = document.createElement('button');
      locate.type = 'button';
      locate.className = 'layer-icon';
      locate.dataset.act = 'locate';
      locate.textContent = '◎';
      locate.title = T('Показать страну на карте');

      row.append(swatch, name, meta, up, down, locate);
      box.appendChild(row);
    });
    box.scrollTop = scrollTop;
  }

  /** Переставить страну в списке: выше — старше при сшивании границ. */
  function moveCountryOrder(id, delta) {
    const doc = state.doc;
    if (!doc) return false;
    const list = countryList(doc);
    const i = list.findIndex((c) => c.id === id);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= list.length) return false;
    const before = cloneCountries(list);
    [list[i], list[j]] = [list[j], list[i]];
    commitCountries(before, null);
    drawScene();
    return true;
  }

  function focusCountryOnMap(country) {
    const view = state.view;
    const b = country ? countryBoundsOf(country) : null;
    if (!view || !b) return false;
    const pad = Math.max(20, Math.min(200, Math.max(b.x1 - b.x0, b.y1 - b.y0) * 0.18));
    const w = Math.max(1, b.x1 - b.x0 + pad * 2);
    const h = Math.max(1, b.y1 - b.y0 + pad * 2);
    view.zoom = clamp(Math.min(view.vw / w, view.vh / h), 0.02, 8);
    view.centerOn((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2);
    view.resetTiles();
    drawScene();
    updateZoomLabel();
    return true;
  }

  function countryIssueText(issue) {
    if (!issue) return '';
    const a = countryNameOf(countryById(issue.a));
    if (issue.type === 'degenerate') return T('Вырожденный контур: «{a}»', { a });
    if (issue.type === 'self') return T('Самопересечение: «{a}» · {n}', { a, n: issue.count || 1 });
    return T('Пересечение границ: «{a}» и «{b}» · {n}', {
      a,
      b: countryNameOf(countryById(issue.b)),
      n: issue.count || 1
    });
  }

  function renderCountryIssues(issues) {
    const box = el.countryIssues;
    if (!box) return;
    box.textContent = '';
    box.hidden = false;
    if (!issues.length) {
      const ok = document.createElement('div');
      ok.className = 'country-issue country-issue-ok';
      ok.textContent = T('Пересечений и самопересечений нет');
      box.appendChild(ok);
      return;
    }
    const head = document.createElement('div');
    head.className = 'country-issue-head';
    head.textContent = T('Найдено проблем: {n}', { n: issues.length });
    box.appendChild(head);
    for (const issue of issues) {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'country-issue';
      item.title = T('Показать место на карте');
      item.textContent = countryIssueText(issue);
      item.addEventListener('click', () => focusCountryIssue(issue));
      box.appendChild(item);
    }
  }

  function focusCountryIssue(issue) {
    if (!issue) return;
    if (issue.a != null) selectCountry(issue.a);
    const view = state.view;
    if (!view || !issue.at) return;
    view.zoom = clamp(Math.max(view.zoom, 0.8), 0.02, 8);
    view.centerOn(issue.at[0], issue.at[1]);
    view.resetTiles();
    drawScene();
    updateZoomLabel();
  }

  function checkCountryBorders() {
    const doc = state.doc;
    if (!doc) return false;
    const issues = Countries.findIssues(countryList(doc));
    state.countryIssues = issues;
    renderCountryIssues(issues);
    return true;
  }

  function clearCountryIssues() {
    state.countryIssues = null;
    if (!el.countryIssues) return;
    el.countryIssues.hidden = true;
    el.countryIssues.textContent = '';
  }

  // --- контур: клики или протяжка, замыкание у первой точки

  function startCountryDraw(world) {
    const doc = state.doc;
    if (!doc) return;
    if (!state.countryDraw) {
      state.countryDraw = {
        pts: [[clamp(world.x, 0, doc.w - 1), clamp(world.y, 0, doc.h - 1)]],
        before: cloneCountries(countryList(doc))
      };
    } else {
      appendCountryPoint(world);
    }
    state.countryDrawing = true;
  }

  function appendCountryPoint(world) {
    const draft = state.countryDraw;
    const doc = state.doc;
    if (!draft || !doc) return;
    const last = draft.pts[draft.pts.length - 1];
    const zoom = state.view ? state.view.zoom : 1;
    const step = Math.max(1.5, 2.5 / zoom);
    if (last && Math.hypot(world.x - last[0], world.y - last[1]) < step) return;
    draft.pts.push([clamp(world.x, 0, doc.w - 1), clamp(world.y, 0, doc.h - 1)]);
    drawScene();
  }

  function countryNearFirst(world) {
    const draft = state.countryDraw;
    if (!draft || draft.pts.length < 3) return false;
    const first = draft.pts[0];
    const zoom = state.view ? state.view.zoom : 1;
    return Math.hypot(world.x - first[0], world.y - first[1]) <= 12 / zoom;
  }

  /** Замкнуть контур и создать страну. */
  function finishCountryDraw() {
    const draft = state.countryDraw;
    state.countryDraw = null;
    state.countryDrawing = false;
    const doc = state.doc;
    if (!draft || !doc) {
      drawScene();
      return;
    }
    let pts = draft.pts;
    if (draft.provinceOf != null) {
      const country = selectedCountry();
      if (!country || country.id !== draft.provinceOf) return;
      pts = Countries.simplifyClosed(pts, 0.5);
      if (pts.length > 3 && Math.hypot(pts[0][0] - pts.at(-1)[0], pts[0][1] - pts.at(-1)[1]) < 1) pts.pop();
      pts = pts.map(([x, y]) => [+x.toFixed(1), +y.toFixed(1)]);
      if (!Countries.fitsProvince(country, pts)) {
        state.countryDraw = draft;
        el.provinceHint.textContent = T('Контур должен лежать внутри страны, без пересечений. Backspace убирает последнюю точку.');
      } else {
        const provinces = country.provinces ||= [];
        state.provinceIndex = provinces.length;
        provinces.push({ name: '', pts });
        country.source = 'hand';
        commitCountries(draft.before, countryBoundsOf(country));
        el.provinceName.focus();
      }
      drawScene();
      return;
    }
    if (pts.length > 3 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 6) {
      pts = pts.slice(0, -1);
    }
    // Перо: сглаживание задаёт, сколько изгибов руки остаётся, а шероховатость
    // добавляет дрожание уже после сглаживания — иначе оно бы его съело.
    const brush = state.countryBrush;
    const passes = draft.parts ? 0 : brush.smooth >= 60 ? 2 : brush.smooth >= 25 ? 1 : 0;
    pts = Hydro.smoothClosed(pts, passes);
    pts = Hydro.simplifyClosed(pts, 0.5 + (brush.smooth / 100) * 2.5);
    if (!draft.parts && brush.rough > 0 && pts.length >= 3) {
      const shortSide = Math.min(doc.w, doc.h);
      const amp = (brush.rough / 100) * Math.max(1.5, Math.min(24, shortSide * 0.004));
      const wave = Math.max(20, shortSide * 0.02);
      pts = Countries.wobbleClosed(pts, amp, wave, (doc.seed | 0) + 911);
    }
    if (pts.length < 3) {
      drawScene();
      return;
    }
    // Части страны: обычно одна, но обхват берега может вернуть архипелаг.
    let parts = draft.parts || [pts.map((p) => [+p[0].toFixed(1), +p[1].toFixed(1)])];
    let coast = 0;
    if (!draft.brushArea && state.coastSnap && CoastSnap && doc.mask) {
      const snapped = CoastSnap.snap(parts, doc.mask, doc.w, doc.h);
      // null — на контуре и внутри нет воды: ручную линию не трогаем.
      // Пустой список — вода есть, суши нет: оставляем как нарисовано.
      if (snapped && snapped.parts.length) {
        parts = snapped.parts;
        coast = 1;
      }
    }
    // Новая страна подтягивается к соседям и не заходит на них: зазор
    // закрывается, пересекающаяся часть отрезается, а общий участок кромки
    // становится точной копией кромки соседа.
    // Вложенная без пересечения кромок страна остаётся анклавом.
    const list = countryList(doc);
    const blockers = countryBlockerParts(list, null);
    if (blockers.length) {
      const conformed = conformCountryParts(parts, blockers, countrySnapTolerance(doc));
      if (conformed.changed && conformed.parts.length) parts = conformed.parts;
    }
    const country = {
      id: Countries.nextId(list),
      name: null,
      // части: страна может занимать материк и острова
      parts,
      color: COUNTRY_PALETTE[list.length % COUNTRY_PALETTE.length],
      width: +clamp(brush.width, 1, 12).toFixed(2),
      dash: 0,
      coast,
      capital: null,
      source: 'hand'
    };
    list.push(country);
    commitCountries(draft.before, countryBoundsOf(country));
    state.countrySel = country.id;
    state.countryNodeSel = null;
    syncCountryPanel();
    syncPanelModes();
    updateHint();
    drawScene();
  }

  function cancelCountryDraw() {
    if (!state.countryDraw) return false;
    state.countryDraw = null;
    state.countryDrawing = false;
    syncCountryPanel();
    drawScene();
    return true;
  }

  /** Двойной клик по кромке выбранной страны вставляет узел. */
  function insertCountryNode(world) {
    const country = selectedCountry();
    const doc = state.doc;
    if (!country || !doc) return false;
    const zoom = state.view ? state.view.zoom : 1;
    let best = Infinity;
    let target = null;
    const parts = country.parts || [];
    for (let pi = 0; pi < parts.length; pi++) {
      const pts = parts[pi];
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const l2 = dx * dx + dy * dy;
        let t = l2 > 0 ? ((world.x - a[0]) * dx + (world.y - a[1]) * dy) / l2 : 0;
        t = clamp(t, 0, 1);
        const qx = a[0] + dx * t;
        const qy = a[1] + dy * t;
        const d = Math.hypot(qx - world.x, qy - world.y);
        if (d < best) {
          best = d;
          target = { part: pi, index: i + 1, point: [+qx.toFixed(1), +qy.toFixed(1)] };
        }
      }
    }
    if (!target || best > 12 / zoom) return false;
    const before = cloneCountries(countryList(doc));
    const rect = countryBoundsOf(country);
    parts[target.part].splice(target.index, 0, target.point);
    country.source = 'hand';
    state.countryNodeSel = { part: target.part, index: target.index };
    commitCountries(before, unionRect(rect, countryBoundsOf(country)));
    drawScene();
    return true;
  }

  /** Alt+клик по узлу выбранной страны удаляет узел (но не последние три). */
  function deleteCountryNode(world) {
    const country = selectedCountry();
    const doc = state.doc;
    if (!country || !doc) return false;
    const parts = country.parts || [];
    let target = state.countryNodeSel;
    if (!target || !parts[target.part] || target.index >= parts[target.part].length) target = countryNodeAt(world);
    if (!target) return false;
    const pts = parts[target.part];
    if (!pts || pts.length <= 3) return false;
    const before = cloneCountries(countryList(doc));
    const rect = countryBoundsOf(country);
    pts.splice(target.index, 1);
    // после удаления узла кромка может пересечь соседа
    clipCountryToNeighbors(country, countryList(doc));
    country.source = 'hand';
    state.countryNodeSel = null;
    commitCountries(before, unionRect(rect, countryBoundsOf(country)));
    drawScene();
    return true;
  }

  // --- перетаскивание: страна целиком или один узел

  function beginCountryDrag(world, hit) {
    const country = hit && hit.country ? hit.country : selectedCountry();
    const doc = state.doc;
    if (!country || !doc) return;
    const node = countryNodeAt(world);
    state.countryDrag = {
      id: country.id,
      mode: node ? 'vertex' : 'move',
      node,
      startX: world.x,
      startY: world.y,
      parts0: (country.parts || []).map((pts) => pts.map((p) => [p[0], p[1]])),
      provinces0: (country.provinces || []).map(p => p.pts.map(point => point.slice())),
      before: cloneCountries(countryList(doc)),
      moved: false,
      rect: countryBoundsOf(country)
    };
    state.countryNodeSel = node;
  }

  function moveCountryDrag(world) {
    const drag = state.countryDrag;
    if (!drag) return;
    const country = countryById(drag.id);
    const doc = state.doc;
    if (!country || !doc) return;
    let dx = world.x - drag.startX;
    let dy = world.y - drag.startY;
    if (drag.mode === 'vertex' && drag.node) {
      const p0 = drag.parts0[drag.node.part] && drag.parts0[drag.node.part][drag.node.index];
      const pts = country.parts[drag.node.part];
      if (!p0 || !pts) return;
      pts[drag.node.index] = [
        +clamp(p0[0] + dx, 0, doc.w - 1).toFixed(1),
        +clamp(p0[1] + dy, 0, doc.h - 1).toFixed(1)
      ];
    } else {
      // сдвиг целиком: не даём стране уехать за лист
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const part of drag.parts0) {
        for (const p of part) {
          if (p[0] < minX) minX = p[0];
          if (p[1] < minY) minY = p[1];
          if (p[0] > maxX) maxX = p[0];
          if (p[1] > maxY) maxY = p[1];
        }
      }
      dx = clamp(dx, -minX, doc.w - 1 - maxX);
      dy = clamp(dy, -minY, doc.h - 1 - maxY);
      drag.provinces0.forEach((pts, i) => {
        country.provinces[i].pts = pts.map(([x, y]) => [+(x + dx).toFixed(1), +(y + dy).toFixed(1)]);
      });
      for (let pi = 0; pi < drag.parts0.length; pi++) {
        const part = drag.parts0[pi];
        for (let i = 0; i < part.length; i++) {
          country.parts[pi][i] = [+(part[i][0] + dx).toFixed(1), +(part[i][1] + dy).toFixed(1)];
        }
      }
    }
    drag.moved = drag.moved || Math.abs(world.x - drag.startX) > 0.2 || Math.abs(world.y - drag.startY) > 0.2;
    // тронутая рукой сгенерированная страна становится ручной: иначе будущий
    // пересчёт молча вернул бы её на старое место
    if (drag.moved) country.source = 'hand';
    drag.rect = unionRect(drag.rect, countryBoundsOf(country));
    if (state.view) state.view.paintScratch(doc, drag.rect);
    drawScene();
  }

  function endCountryDrag() {
    const drag = state.countryDrag;
    state.countryDrag = null;
    if (!drag) return;
    if (state.view) state.view.clearScratch();
    if (drag.moved) {
      // кромку двигали — не даём ей снова пересечь соседа
      const country = countryById(drag.id);
      if (country) {
        const oldRect = countryBoundsOf(country);
        if (clipCountryToNeighbors(country, countryList(state.doc))) {
          // контур перестроен — старый номер узла больше не указывает на него
          state.countryNodeSel = null;
          drag.rect = unionRect(drag.rect, oldRect, countryBoundsOf(country));
        }
      }
      commitCountries(drag.before, drag.rect);
      if (state.view) {
        state.view.invalidateRect(drag.rect);
        state.view.renderNow(state.doc, drag.rect);
      }
    }
    updateHint();
    drawScene();
  }

  function setCountryName(value) {
    const country = selectedCountry();
    if (!country) return;
    const name = String(value == null ? '' : value).trim().slice(0, 120);
    if ((country.name || '') === name) return;
    const before = cloneCountries(countryList(state.doc));
    country.name = name || null;
    country.source = 'hand';
    commitCountries(before, null);
    updateHint();
    drawScene();
  }

  /** Цвет, толщина и пунктир: пока тянут ползунок — без записи в историю. */
  function setCountryStyle(patch, commit) {
    const country = selectedCountry();
    const doc = state.doc;
    if (!doc) {
      drawScene();
      return;
    }
    if (!country) {
      // ничего не выбрано — ползунок толщины настраивает перо для новой страны
      if (patch.width != null) setCountryBrush({ width: patch.width });
      return;
    }
    if (!state.countryStyleEdit) {
      state.countryStyleEdit = { before: cloneCountries(countryList(doc)), rect: countryBoundsOf(country) };
    }
    if (patch.color != null) country.color = patch.color;
    if (patch.width != null) country.width = +clamp(patch.width, 1, 12).toFixed(2);
    if (patch.dash != null) country.dash = patch.dash ? 1 : 0;
    country.source = 'hand';
    state.countryStyleEdit.rect = unionRect(state.countryStyleEdit.rect, countryBoundsOf(country));
    if (commit) {
      const edit = state.countryStyleEdit;
      state.countryStyleEdit = null;
      commitCountries(edit.before, edit.rect);
      if (state.view) state.view.renderNow(doc, edit.rect);
      syncCountryPanel();
    } else if (state.view) {
      state.view.paintScratch(doc, state.countryStyleEdit.rect);
    }
    drawScene();
  }

  /**
   * Перо границы: толщина будущей страны, шероховатость и сглаживание.
   * Это настройка инструмента, поэтому в историю и `.wmap` не пишется.
   */
  function setCountryBrush(patch) {
    const b = state.countryBrush;
    if (patch.width != null) b.width = +clamp(patch.width, 1, 12).toFixed(2);
    if (patch.rough != null) b.rough = Math.round(clamp(patch.rough, 0, 100));
    if (patch.smooth != null) b.smooth = Math.round(clamp(patch.smooth, 0, 100));
    syncCountryPanel();
    drawScene();
  }

  /**
   * «Обхватить берег заново»: переснять контур выбранной страны с суши.
   * Нужно после того, как берег правили кистью, и для старых стран.
   */
  function snapCountryToCoast() {
    const country = selectedCountry();
    const doc = state.doc;
    if (!country || !doc || !doc.mask || !CoastSnap) return false;
    const snapped = CoastSnap.snap(country.parts, doc.mask, doc.w, doc.h);
    if (!snapped || !snapped.parts.length) return false;
    const before = cloneCountries(countryList(doc));
    const rect = countryBoundsOf(country);
    country.parts = snapped.parts;
    country.coast = 1;
    // после пересъёма берега кромка могла снова залезть на соседа
    clipCountryToNeighbors(country, countryList(doc));
    country.source = 'hand';
    const full = unionRect(rect, countryBoundsOf(country));
    commitCountries(before, full);
    if (state.view) state.view.renderNow(doc, full);
    syncCountryPanel();
    updateHint();
    drawScene();
    return true;
  }

  function deleteCountry() {
    const doc = state.doc;
    const country = selectedCountry();
    if (!doc || !country) return;
    const before = cloneCountries(countryList(doc));
    const rect = countryBoundsOf(country);
    const list = countryList(doc);
    const i = list.indexOf(country);
    if (i >= 0) list.splice(i, 1);
    state.countrySel = null;
    state.countryNodeSel = null;
    state.countryStyleEdit = null;
    commitCountries(before, rect);
    if (state.view && rect) state.view.renderNow(doc, rect);
    syncPanelModes();
    updateHint();
    drawScene();
  }

  function syncCountryPanel() {
    if (!el.countryCount) return;
    const list = state.doc ? countryList(state.doc) : [];
    el.countryCount.textContent = `${list.length} ${plural(list.length, 'страна', 'страны', 'стран')}`;
    const country = selectedCountry();
    const has = !!country;
    el.countryBlock.classList.toggle('has-country', has);
    syncProvincePanel(country);
    if (el.countryDelete) el.countryDelete.disabled = !has;
    if (el.countryName) {
      el.countryName.disabled = !has;
      if (document.activeElement !== el.countryName) el.countryName.value = has ? (country.name || '') : '';
    }
    if (el.countryColor) {
      el.countryColor.disabled = !has;
      if (has) el.countryColor.value = country.color || Countries.DEFAULT_COLOR;
    }
    if (el.countryWidth) {
      // без выбранной страны ползунок задаёт толщину пера для новой страны
      const w = has ? (country.width || state.countryBrush.width) : state.countryBrush.width;
      if (document.activeElement !== el.countryWidth) el.countryWidth.value = String(w);
    }
    if (el.countryWidthVal) {
      el.countryWidthVal.textContent = String(has ? (country.width || state.countryBrush.width) : state.countryBrush.width);
    }
    if (el.countryRough) {
      if (document.activeElement !== el.countryRough) el.countryRough.value = String(state.countryBrush.rough);
      if (el.countryRoughVal) el.countryRoughVal.textContent = `${state.countryBrush.rough}%`;
    }
    if (el.countrySmooth) {
      if (document.activeElement !== el.countrySmooth) el.countrySmooth.value = String(state.countryBrush.smooth);
      if (el.countrySmoothVal) el.countrySmoothVal.textContent = `${state.countryBrush.smooth}%`;
    }
    if (el.countryDash) {
      el.countryDash.disabled = !has;
      el.countryDash.checked = has && !!country.dash;
    }
    if (el.countryCoast) el.countryCoast.checked = state.coastSnap !== false;
    if (el.countrySnap) el.countrySnap.checked = state.countrySnap !== false;
    if (el.countryCoastSnap) el.countryCoastSnap.disabled = !has;
    if (el.countryStitch) el.countryStitch.disabled = list.length < 2;
    if (el.countryCheck) el.countryCheck.disabled = list.length < 1;
    renderCountryList();
    if (el.countrySelected) {
      if (!has) el.countrySelected.textContent = T('Ничего не выбрано');
      else {
        const points = (country.parts || []).reduce((s, p) => s + p.length, 0);
        const name = country.name ? `«${country.name}»` : T('Страна {id}', { id: country.id });
        el.countrySelected.textContent =
          T('{name} · {points} · {source}', {
            name,
            points: count(points, 'точка', 'точки', 'точек'),
            source: T(country.source === 'hand' ? 'ручная' : 'сгенерированная')
          });
      }
    }
  }

  /** Что нарисовать поверх карты: черновик контура и выбранная страна. */
  function countryEditState() {
    const out = {};
    if (state.countryDraw && state.countryDraw.pts.length) {
      const cursor = state.view && state.pointer.inside
        ? state.view.screenToWorld(state.pointer.x, state.pointer.y)
        : null;
      out.draft = { pts: state.countryDraw.pts, cursor };
    }
    const country = selectedCountry();
    if (country) {
      out.selected = { parts: country.parts, color: country.color, node: state.countryNodeSel };
      out.province = country.provinces?.[state.provinceIndex]?.pts;
    }
    return out.draft || out.selected ? out : null;
  }

  /** Панель «Страны»: имя, цвет, толщина, пунктир, удаление. */
  function syncProvincePanel(country) {
    const provinces = country?.provinces || [];
    const selected = provinces[state.provinceIndex];
    const drawing = state.countryDraw?.provinceOf != null;
    el.provinceList.replaceChildren(...provinces.map((p, i) =>
      new Option(p.name || T('Провинция {n}', { n: i + 1 }), String(i))));
    el.provinceList.selectedIndex = selected ? state.provinceIndex : -1;
    el.provinceList.hidden = !provinces.length;
    el.provinceList.disabled = drawing;
    el.provinceCreate.disabled = drawing;
    el.provinceNameField.hidden = !selected || drawing;
    if (document.activeElement !== el.provinceName) el.provinceName.value = selected?.name || '';
    el.provinceHint.textContent = drawing ? T('Обведите провинцию внутри страны. Enter — замкнуть, Esc — отменить.') : '';
  }

  function bindCountryPanel() {
    el.provinceCreate.onclick = () => {
      const country = selectedCountry();
      if (!country) return;
      setTool('country');
      selectCountry(country.id);
      state.countryDraw = { provinceOf: country.id, pts: [], before: cloneCountries(countryList(state.doc)) };
      syncCountryPanel();
      drawScene();
    };
    el.provinceList.onchange = () => {
      state.provinceIndex = el.provinceList.selectedIndex;
      syncCountryPanel();
      drawScene();
    };
    el.provinceName.onchange = () => {
      const province = selectedCountry()?.provinces?.[state.provinceIndex];
      const name = el.provinceName.value.trim();
      if (!province || name === province.name) return;
      const before = cloneCountries(countryList(state.doc));
      province.name = name;
      commitCountries(before, null);
    };
    if (el.countryName) {
      el.countryName.addEventListener('change', () => setCountryName(el.countryName.value));
    }
    if (el.countryColor) {
      el.countryColor.addEventListener('input', () => setCountryStyle({ color: el.countryColor.value }, false));
      el.countryColor.addEventListener('change', () => setCountryStyle({ color: el.countryColor.value }, true));
    }
    if (el.countryWidth) {
      el.countryWidth.addEventListener('input', () => {
        const v = Number(el.countryWidth.value);
        if (el.countryWidthVal) el.countryWidthVal.textContent = String(v);
        if (selectedCountry()) setCountryStyle({ width: v }, false);
        else setCountryBrush({ width: v });
      });
      el.countryWidth.addEventListener('change', () => {
        const v = Number(el.countryWidth.value);
        if (selectedCountry()) setCountryStyle({ width: v }, true);
        else setCountryBrush({ width: v });
      });
    }
    if (el.countryRough) {
      el.countryRough.addEventListener('input', () => setCountryBrush({ rough: Number(el.countryRough.value) }));
    }
    if (el.countrySmooth) {
      el.countrySmooth.addEventListener('input', () => setCountryBrush({ smooth: Number(el.countrySmooth.value) }));
    }
    if (el.countryDash) {
      el.countryDash.addEventListener('change', () => setCountryStyle({ dash: el.countryDash.checked }, true));
    }
    if (el.countryCoast) {
      el.countryCoast.addEventListener('change', () => {
        state.coastSnap = !!el.countryCoast.checked;
        updateHint();
      });
    }
    if (el.countrySnap) {
      el.countrySnap.addEventListener('change', () => {
        state.countrySnap = !!el.countrySnap.checked;
        updateHint();
      });
    }
    if (el.countryCoastSnap) {
      el.countryCoastSnap.addEventListener('click', () => snapCountryToCoast());
    }
    if (el.countryStitch) {
      el.countryStitch.addEventListener('click', () => stitchCountryBorders());
    }
    if (el.countryList) {
      el.countryList.addEventListener('click', (event) => {
        const row = event.target.closest('.country-row');
        if (!row) return;
        const id = Number(row.dataset.id);
        const act = event.target.closest('[data-act]');
        if (act) {
          const kind = act.dataset.act;
          if (kind === 'up') moveCountryOrder(id, -1);
          else if (kind === 'down') moveCountryOrder(id, 1);
          else if (kind === 'locate') {
            const country = countryById(id);
            if (country) {
              selectCountry(id);
              focusCountryOnMap(country);
            }
          }
          return;
        }
        selectCountry(id);
      });
      el.countryList.addEventListener('dblclick', (event) => {
        const row = event.target.closest('.country-row');
        if (!row) return;
        const country = countryById(Number(row.dataset.id));
        if (country) focusCountryOnMap(country);
      });
    }
    if (el.countryCheck) {
      el.countryCheck.addEventListener('click', () => checkCountryBorders());
    }
    if (el.countryDelete) el.countryDelete.addEventListener('click', () => deleteCountry());
  }

  /** Куда вода впадает в конечной точке: море или бессточная впадина. */
  function waterMouthAt(doc, p) {
    const x = clamp(Math.round(p[0]), 0, doc.w - 1);
    const y = clamp(Math.round(p[1]), 0, doc.h - 1);
    return doc.mask[y * doc.w + x] >= 128 ? { type: 'basin', id: null } : { type: 'sea', id: null };
  }

  // ------------------------------------------------- рельеф для редактора

  function ensureTerrain(doc) {
    if (!doc || !Hydro || !Hydro.terrain) return null;
    if (!doc._terrain) {
      try {
        // Один и тот же рельеф у рек и гор: те же плиты, тот же seed и то же
        // включение тектоники, что у Hydro.build. Иначе редактор рек разойдётся
        // с генерацией.
        doc._terrain = Hydro.terrain({
          world: doc.world,
          mask: doc.mask,
          w: doc.w,
          h: doc.h,
          seed: terrainSeed(doc),
          tectonics: worldTectonics(doc),
          tectonicVersion: doc.world?.params?.tectonicVersion ?? 1,
          crust: doc.world?.params?.crust,
          plates: doc.world && doc.world.plates,
          hotspots: doc.world && doc.world.hotspots
        });
      } catch (err) {
        console.warn('Рельеф для рек не посчитался:', err);
        return null;
      }
    }
    return doc._terrain;
  }

  /** Море, озеро или суша в точке — по той же воде, что видит гидросеть. */
  function waterKindAt(doc, p) {
    const t = ensureTerrain(doc);
    if (t) {
      const lab = t.waterAt(p[0], p[1]);
      if (lab === 1) return { type: 'sea', id: null };
      if (lab > 1) return { type: 'lake', id: null };
      // Конец русла — середина между сушей и водой; на грубой сетке она
      // может попасть в сухую клетку берега. Смотрим ещё на клетку вокруг,
      // иначе устье «на воде» помечается обрывом.
      let lake = false;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const l = t.waterAt(p[0] + dx * t.cell, p[1] + dy * t.cell);
          if (l === 1) return { type: 'sea', id: null };
          if (l > 1) lake = true;
        }
      }
      if (lake) return { type: 'lake', id: null };
      return { type: 'basin', id: null };
    }
    return waterMouthAt(doc, p);
  }

  /** Ближайшая точка существующей реки — чтобы ручное русло впадало в неё. */
  function nearestRiverHit(doc, p, maxDist) {
    if (!doc || !doc.hydro) return null;
    let best = null;
    let best2 = maxDist * maxDist;
    for (const r of doc.hydro.rivers) {
      const pts = r.pts || [];
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1];
        const b = pts[i];
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const len2 = dx * dx + dy * dy;
        let t = len2 > 0 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2 : 0;
        t = clamp(t, 0, 1);
        const qx = a[0] + dx * t - p[0];
        const qy = a[1] + dy * t - p[1];
        const d2 = qx * qx + qy * qy;
        if (d2 < best2) {
          best2 = d2;
          best = { x: a[0] + dx * t, y: a[1] + dy * t, id: r.id };
        }
      }
    }
    return best;
  }

  const RIVER_DX = [-1, 0, 1, -1, 1, -1, 0, 1];
  const RIVER_DY = [-1, -1, -1, 0, 0, 1, 1, 1];
  const RIVER_D = [Math.SQRT2, 1, Math.SQRT2, 1, 1, Math.SQRT2, 1, Math.SQRT2];

  /**
   * Поле «куда идти к воде»: multi-source BFS от всей воды по суше. Нужно
   * только как запасной путь, когда русло встало на плоской низине и вниз
   * идти некуда; иначе ручная река заканчивается «обрывом» в двух шагах
   * от воды.
   */
  function waterParentField(t) {
    if (t._waterParent) return t._waterParent;
    const n = t.gw * t.gh;
    const parent = new Int32Array(n).fill(-1);
    const queue = new Int32Array(n);
    let qh = 0;
    let qt = 0;
    for (let i = 0; i < n; i++) {
      if (!t.land[i]) {
        parent[i] = i;
        queue[qt++] = i;
      }
    }
    while (qh < qt) {
      const i = queue[qh++];
      const x = i % t.gw;
      const y = (i / t.gw) | 0;
      if (x > 0 && t.land[i - 1] && parent[i - 1] < 0) { parent[i - 1] = i; queue[qt++] = i - 1; }
      if (x < t.gw - 1 && t.land[i + 1] && parent[i + 1] < 0) { parent[i + 1] = i; queue[qt++] = i + 1; }
      if (y > 0 && t.land[i - t.gw] && parent[i - t.gw] < 0) { parent[i - t.gw] = i; queue[qt++] = i - t.gw; }
      if (y < t.gh - 1 && t.land[i + t.gw] && parent[i + t.gw] < 0) { parent[i + t.gw] = i; queue[qt++] = i + t.gw; }
    }
    t._waterParent = parent;
    return parent;
  }

  /**
   * Довести ручное русло до воды вниз по рельефу. Человек рисует только
   * начало; устье — не «где кончилась рука», а первая вода по уклону.
   */
  function extendWaterDownhill(doc, pts) {
    const t = ensureTerrain(doc);
    if (!t) return { pts, junction: false };
    const last = pts[pts.length - 1];
    if (t.waterAt(last[0], last[1]) > 0) return { pts, junction: false };
    const hit = nearestRiverHit(doc, last, Math.max(5, t.cell * 2));
    if (hit) {
      return { pts: pts.concat([[+hit.x.toFixed(1), +hit.y.toFixed(1)]]), junction: true };
    }
    const gw = t.gw;
    const gh = t.gh;
    const cell = t.cell;
    const gx = clamp(Math.floor(last[0] / cell), 0, gw - 1);
    const gy = clamp(Math.floor(last[1] / cell), 0, gh - 1);
    let cur = gy * gw + gx;
    if (!t.land[cur]) return { pts, junction: false };
    const seen = new Set([cur]);
    const tail = [];
    let reachedWater = false;
    for (let step = 0; step < 4000; step++) {
      const x = cur % gw;
      const y = (cur / gw) | 0;
      let best = -1;
      let bestLevel = t.filled[cur];
      let water = -1;
      let waterD = 0;
      for (let k = 0; k < 8; k++) {
        const xx = x + RIVER_DX[k];
        const yy = y + RIVER_DY[k];
        if (xx < 0 || yy < 0 || xx >= gw || yy >= gh) continue;
        const j = yy * gw + xx;
        if (!t.land[j]) {
          if (water < 0 || RIVER_D[k] < waterD) {
            water = j;
            waterD = RIVER_D[k];
          }
          continue;
        }
        if (t.filled[j] < bestLevel - 1e-9) {
          bestLevel = t.filled[j];
          best = j;
        }
      }
      if (water >= 0) {
        const wx = water % gw;
        const wy = (water / gw) | 0;
        tail.push([(x + wx + 1) * cell * 0.5, (y + wy + 1) * cell * 0.5]);
        reachedWater = true;
        break;
      }
      // Плоская низина: у priority-flood бывают клетки с равным уровнем.
      // Идём по равному, иначе русло встаёт в двух шагах от воды.
      if (best < 0) {
        for (let k = 0; k < 8; k++) {
          const xx = x + RIVER_DX[k];
          const yy = y + RIVER_DY[k];
          if (xx < 0 || yy < 0 || xx >= gw || yy >= gh) continue;
          const j = yy * gw + xx;
          if (!t.land[j] || seen.has(j)) continue;
          if (Math.abs(t.filled[j] - bestLevel) <= 1e-7) {
            best = j;
            break;
          }
        }
      }
      if (best < 0 || seen.has(best)) break;
      cur = best;
      seen.add(cur);
      tail.push([(cur % gw) * cell + cell * 0.5, ((cur / gw) | 0) * cell + cell * 0.5]);
      if (step % 10 === 0 && tail.length) {
        const near = nearestRiverHit(doc, tail[tail.length - 1], Math.max(5, cell * 2));
        if (near) {
          tail.push([+near.x.toFixed(1), +near.y.toFixed(1)]);
          return { pts: pts.concat(tail), junction: true };
        }
      }
    }
    // Если уклон кончился на плоской низине, идём к ближайшей воде по BFS.
    // Это не «вниз по склону», поэтому проверка физики честно подсветит
    // возможный подъём; но река не обрывается в поле.
    if (!reachedWater && t.land[cur]) {
      const parent = waterParentField(t);
      let c = cur;
      let guard = 0;
      while (t.land[c] && parent[c] >= 0 && guard++ <= gw * gh) {
        const p = parent[c];
        if (!t.land[p]) {
          const cx = c % gw;
          const cy = (c / gw) | 0;
          const px = p % gw;
          const py = (p / gw) | 0;
          tail.push([(cx + px + 1) * cell * 0.5, (cy + py + 1) * cell * 0.5]);
          reachedWater = true;
          break;
        }
        tail.push([(p % gw) * cell + cell * 0.5, ((p / gw) | 0) * cell + cell * 0.5]);
        c = p;
      }
    }
    if (tail.length && Math.hypot(tail[0][0] - last[0], tail[0][1] - last[1]) < 0.5) tail.shift();
    // D8 — лестница; два прохода сглаживания делают доведённое русло
    // похожим на нарисованное, не меняя его концы.
    for (let it = 0; it < 2; it++) {
      for (let i = 1; i < tail.length - 1; i++) {
        tail[i] = [
          (tail[i - 1][0] + tail[i][0] * 2 + tail[i + 1][0]) / 4,
          (tail[i - 1][1] + tail[i][1] * 2 + tail[i + 1][1]) / 4
        ];
      }
    }
    return { pts: pts.concat(tail), junction: false };
  }

  // --------------------------------------------- проверка физики и правка

  function segmentsCross(a, b, c, d) {
    const d1 = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const d2 = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]);
    const d3 = (d[0] - c[0]) * (a[1] - c[1]) - (d[1] - c[1]) * (a[0] - c[0]);
    const d4 = (d[0] - c[0]) * (b[1] - c[1]) - (d[1] - c[1]) * (b[0] - c[0]);
    if (!(((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0)))) return null;
    const t = d1 / (d1 - d2 || 1e-9);
    return [c[0] + (d[0] - c[0]) * t, c[1] + (d[1] - c[1]) * t];
  }

  function computeWaterIssues(feature) {
    const doc = state.doc;
    const t = ensureTerrain(doc);
    const issues = { segments: [], mouth: null, text: '' };
    if (!t || !feature) {
      issues.text = 'рельеф не посчитан';
      return issues;
    }
    const pts = feature.item.pts || [];
    const up = new Set();
    for (let i = 1; i < pts.length; i++) {
      const b = pts[i];
      if (!t.landAt(b[0], b[1])) continue;
      const ea = t.levelAt(pts[i - 1][0], pts[i - 1][1]);
      const eb = t.levelAt(b[0], b[1]);
      if (Number.isFinite(ea) && Number.isFinite(eb) && eb > ea + 0.004) up.add(i);
    }
    for (const i of up) issues.segments.push({ i, kind: 'up' });

    const cross = new Set();
    const mine = [];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      mine.push({
        i,
        a,
        b,
        x0: Math.min(a[0], b[0]),
        x1: Math.max(a[0], b[0]),
        y0: Math.min(a[1], b[1]),
        y1: Math.max(a[1], b[1])
      });
    }
    for (const r of doc.hydro.rivers) {
      if (r.id === feature.item.id) continue;
      const other = r.pts || [];
      for (let j = 1; j < other.length; j++) {
        const c = other[j - 1];
        const d = other[j];
        const bx0 = Math.min(c[0], d[0]);
        const bx1 = Math.max(c[0], d[0]);
        const by0 = Math.min(c[1], d[1]);
        const by1 = Math.max(c[1], d[1]);
        for (const s of mine) {
          if (s.x1 < bx0 || bx1 < s.x0 || s.y1 < by0 || by1 < s.y0) continue;
          const q = segmentsCross(s.a, s.b, c, d);
          if (!q) continue;
          const near = (p) => Math.hypot(q[0] - p[0], q[1] - p[1]) <= 1.5;
          if (near(s.a) || near(s.b) || near(c) || near(d)) continue;
          cross.add(s.i);
        }
      }
    }
    for (const i of cross) if (!up.has(i)) issues.segments.push({ i, kind: 'cross' });
    if (feature.item.mouth && feature.item.mouth.type === 'basin') issues.mouth = 'basin';

    const parts = [];
    if (up.size) parts.push(T('подъёмов: {n}', { n: up.size }));
    if (cross.size) parts.push(T('пересечений: {n}', { n: cross.size }));
    if (issues.mouth) parts.push(T('обрыв в суше'));
    issues.text = parts.length ? parts.join(' · ') : T('физика в порядке');
    return issues;
  }

  function refreshWaterIssues() {
    const feature = state.waterPhysics ? selectedWater() : null;
    state.waterIssues = feature && feature.kind === 'river' ? computeWaterIssues(feature) : null;
  }
  function insertWaterNode(world) {
    const feature = selectedWater();
    const doc = state.doc;
    if (!feature || !doc) return;
    const pts = feature.item.pts;
    const zoom = state.view ? state.view.zoom : 1;
    let best = Infinity;
    let bi = -1;
    let bx = 0;
    let by = 0;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const l2 = dx * dx + dy * dy;
      let tt = l2 > 0 ? ((world.x - a[0]) * dx + (world.y - a[1]) * dy) / l2 : 0;
      tt = clamp(tt, 0, 1);
      const qx = a[0] + dx * tt;
      const qy = a[1] + dy * tt;
      const d = Math.hypot(qx - world.x, qy - world.y);
      if (d < best) {
        best = d;
        bi = i;
        bx = qx;
        by = qy;
      }
    }
    if (bi < 0 || best > 12 / zoom) return;
    const before = cloneHydro(doc.hydro);
    const rect = hydroBounds(feature);
    const oldLen = pts.length;
    pts.splice(bi, 0, [+bx.toFixed(1), +by.toFixed(1)]);
    const w = feature.item.w;
    if (Array.isArray(w) && w.length === oldLen) {
      const mid = +(((w[bi - 1] || 0) + (w[bi] || 0)) / 2).toFixed(2);
      w.splice(bi, 0, mid);
    }
    feature.item.source = 'hand';
    state.waterNodeSel = { id: feature.item.id, index: bi };
    updateHydroStats(doc.hydro);
    refreshWaterIssues();
    commitHydro(before, rect);
    drawScene();
  }

  function deleteWaterNode(world) {
    const feature = selectedWater();
    const doc = state.doc;
    if (!feature || !doc) return;
    const pts = feature.item.pts;
    if (pts.length <= 2) return;
    const zoom = state.view ? state.view.zoom : 1;
    let idx = -1;
    if (world) {
      let best = 8 / zoom;
      for (let i = 0; i < pts.length; i++) {
        const d = Math.hypot(pts[i][0] - world.x, pts[i][1] - world.y);
        if (d < best) {
          best = d;
          idx = i;
        }
      }
    } else if (state.waterNodeSel?.id === feature.item.id) {
      idx = state.waterNodeSel.index;
    }
    if (idx < 0 || idx >= pts.length) return;
    const before = cloneHydro(doc.hydro);
    const rect = hydroBounds(feature);
    const oldLen = pts.length;
    pts.splice(idx, 1);
    const w = feature.item.w;
    if (Array.isArray(w) && w.length === oldLen) w.splice(idx, 1);
    feature.item.source = 'hand';
    if (idx === oldLen - 1) feature.item.mouth = waterKindAt(doc, pts[pts.length - 1]);
    state.waterNodeSel = null;
    updateHydroStats(doc.hydro);
    refreshWaterIssues();
    commitHydro(before, rect);
    drawScene();
  }

  function splitWater() {
    const feature = selectedWater();
    const doc = state.doc;
    if (!feature || !doc) return;
    const item = feature.item;
    const pts = item.pts || [];
    if (pts.length < 3) return;
    let idx = state.waterNodeSel && state.waterNodeSel.id === item.id ? state.waterNodeSel.index : -1;
    if (idx <= 0 || idx >= pts.length - 1) idx = Math.floor(pts.length / 2);
    if (idx <= 0 || idx >= pts.length - 1) return;
    const before = cloneHydro(doc.hydro);
    const rect = hydroBounds(feature);
    let wPer;
    if (Array.isArray(item.w) && item.w.length === pts.length) wPer = item.w.slice();
    else if (Array.isArray(item.w) && item.w.length === 2) {
      wPer = pts.map((p, i) => +(item.w[0] + (item.w[1] - item.w[0]) * (i / (pts.length - 1))).toFixed(2));
    } else {
      const w0 = widthSpan(item.w) || state.waterWidth;
      wPer = pts.map(() => +w0.toFixed(2));
    }
    const second = {
      ...item,
      id: nextHydroId(doc.hydro.rivers),
      pts: pts.slice(idx),
      w: wPer.slice(idx),
      mouth: item.mouth,
      source: 'hand',
      name: item.name
    };
    item.pts = pts.slice(0, idx + 1);
    item.w = wPer.slice(0, idx + 1);
    item.mouth = { type: 'junction', id: second.id };
    item.name = null;
    item.source = 'hand';
    doc.hydro.rivers.push(second);
    state.waterSel = { kind: 'river', id: second.id };
    state.waterNodeSel = null;
    updateHydroStats(doc.hydro);
    refreshWaterIssues();
    const box = unionRect(rect, hydroBounds({ kind: 'river', item: second }));
    commitHydro(before, box);
    drawScene();
  }

  function reverseWater() {
    const feature = selectedWater();
    const doc = state.doc;
    if (!feature || !doc) return;
    const item = feature.item;
    const pts = item.pts || [];
    if (pts.length < 2) return;
    const before = cloneHydro(doc.hydro);
    const rect = hydroBounds(feature);
    pts.reverse();
    if (Array.isArray(item.w) && item.w.length === pts.length) item.w.reverse();
    else if (Array.isArray(item.w) && item.w.length === 2) item.w = [item.w[1], item.w[0]];
    item.mouth = waterKindAt(doc, pts[pts.length - 1]);
    item.source = 'hand';
    state.waterNodeSel = null;
    updateHydroStats(doc.hydro);
    refreshWaterIssues();
    commitHydro(before, rect);
    drawScene();
  }

  function finishWaterDraw() {
    const draft = state.waterDraw;
    const doc = state.doc;
    if (!doc || !draft || draft.gesture || draft.pts.length < 2) return;
    // Ручная река не обязана обрываться там, где кончилась рука: доводим
    // русло вниз по рельефу до первой воды или до существующей реки. Это
    // ровно то же поведение, что у генератора, только старт задаёт человек.
    const ext = waterDraftRoute(draft);
    const outPts = ext.pts;
    let length = 0;
    for (let i = 1; i < outPts.length; i++) length += Math.hypot(outPts[i][0] - outPts[i - 1][0], outPts[i][1] - outPts[i - 1][1]);
    if (outPts.length < 2 || length < 3) {
      return;
    }
    state.waterDraw = null;
    syncWaterDraftButton();
    const before = cloneHydro(doc.hydro);
    const lastPt = outPts[outPts.length - 1];
    const hydro = ensureHydro(doc);
    const width = clamp(state.waterWidth, 1, 48);
    const river = {
      id: nextHydroId(hydro.rivers),
      pts: outPts.map((p) => [+p[0].toFixed(1), +p[1].toFixed(1)]),
      w: [+Math.max(0.5, width * 0.6).toFixed(2), +width.toFixed(2)],
      order: 2,
      kind: width <= 1.5 ? 'stream' : 'river',
      mouth: ext.junction ? { type: 'junction', id: null } : waterKindAt(doc, lastPt),
      source: 'hand',
      name: null
    };
    hydro.rivers.push(river);
    updateHydroStats(hydro);
    commitHydro(before, hydroBounds({ kind: 'river', item: river }));
    state.waterSel = { kind: 'river', id: river.id };
    state.waterNodeSel = null;
    refreshWaterIssues();
    syncWaterPanel();
    updateHint();
    drawScene();
  }

  function beginWaterDrag(world) {
    const feature = selectedWater();
    const doc = state.doc;
    if (!feature || !doc) return;
    let mode = 'move';
    let index = -1;
    let from = -1;
    let to = -1;
    const pts = feature.item.pts || [];
    const zoom = state.view ? state.view.zoom : 1;
    const pick = 9 / zoom;
    // Ручка — точка скелета, а не любая вершина: иначе за реку нельзя
    // взяться «между ручками», и одна и та же точка ловит курсор по-разному
    // в зависимости от того, как часто её пересэмплила трассировка.
    const handles = feature.kind === 'river' ? waterHandleIndices(feature) : null;
    if (handles && handles.length) {
      let best = Infinity;
      for (const i of handles) {
        const d = Math.hypot(pts[i][0] - world.x, pts[i][1] - world.y);
        if (d <= pick && d < best) {
          best = d;
          index = i;
        }
      }
      if (index >= 0) {
        mode = 'vertex';
        // Радиус изгиба — доля длины реки, а не расстояние до соседней ручки:
        // у извилистого русла ручки стоят часто, и «до соседней» давало бы
        // изгиб в три пикселя. Тянем участок ~5 % длины (10–60 px).
        let len = 0;
        for (let i = 1; i < pts.length; i++) {
          len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
        }
        const radius = clamp(len * 0.05, 10, 60);
        from = index;
        let d = 0;
        while (from > 0) {
          d += Math.hypot(pts[from][0] - pts[from - 1][0], pts[from][1] - pts[from - 1][1]);
          if (d > radius) break;
          from--;
        }
        to = index;
        d = 0;
        while (to < pts.length - 1) {
          d += Math.hypot(pts[to + 1][0] - pts[to][0], pts[to + 1][1] - pts[to][1]);
          if (d > radius) break;
          to++;
        }
      }
    }
    state.waterDrag = {
      kind: feature.kind,
      id: feature.item.id,
      mode,
      index,
      from,
      to,
      startX: world.x,
      startY: world.y,
      pts0: pts.map((p) => [p[0], p[1]]),
      before: cloneHydro(doc.hydro),
      moved: false,
      rect: hydroBounds(feature)
    };
    state.waterNodeSel = mode === 'vertex' ? { id: feature.item.id, index } : null;
  }

  function moveWaterDrag(world) {
    const drag = state.waterDrag;
    if (!drag) return;
    const feature = hydroFeature(drag.kind, drag.id);
    const doc = state.doc;
    if (!feature || !doc) return;
    let dx = world.x - drag.startX;
    let dy = world.y - drag.startY;
    if (drag.mode === 'vertex') {
      const from = drag.from >= 0 ? drag.from : drag.index;
      const to = drag.to >= 0 ? drag.to : drag.index;
      // Тянем не одну вершину, а дугу до соседних ручек: сначала возвращаем
      // участок к исходной форме, потом накладываем сдвиг с затуханием.
      for (let i = from; i <= to; i++) {
        const p = drag.pts0[i];
        feature.item.pts[i] = [p[0], p[1]];
      }
      if (AF.Hydro && AF.Hydro.bendInto) {
        AF.Hydro.bendInto(feature.item.pts, from, to, drag.index, dx, dy);
      } else {
        const p0 = drag.pts0[drag.index];
        feature.item.pts[drag.index] = [p0[0] + dx, p0[1] + dy];
      }
      for (let i = from; i <= to; i++) {
        const p = feature.item.pts[i];
        feature.item.pts[i] = [
          +clamp(p[0], 0, doc.w - 1).toFixed(1),
          +clamp(p[1], 0, doc.h - 1).toFixed(1)
        ];
      }
    } else {
      // сдвиг целиком: не даём фиче уехать за лист
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const p of drag.pts0) {
        if (p[0] < minX) minX = p[0];
        if (p[1] < minY) minY = p[1];
        if (p[0] > maxX) maxX = p[0];
        if (p[1] > maxY) maxY = p[1];
      }
      dx = clamp(dx, -minX, doc.w - 1 - maxX);
      dy = clamp(dy, -minY, doc.h - 1 - maxY);
      for (let i = 0; i < drag.pts0.length; i++) {
        const p = drag.pts0[i];
        feature.item.pts[i] = [+(p[0] + dx).toFixed(1), +(p[1] + dy).toFixed(1)];
      }
    }
    drag.moved = drag.moved || Math.abs(world.x - drag.startX) > 0.2 || Math.abs(world.y - drag.startY) > 0.2;
    // тронутая рукой сгенерированная фича становится ручной: иначе следующий
    // пересчёт молча вернул бы её на старое место
    if (drag.moved) feature.item.source = 'hand';
    const rect = unionRect(drag.rect, hydroBounds(feature));
    drag.rect = rect;
    // Черновой слой перерисовывает задетый прямоугольник по текущей гидросети:
    // так река едет под курсором, а тайлы не пересчитываются на каждый кадр.
    if (state.view) state.view.paintScratch(doc, rect);
    drawScene();
  }

  function endWaterDrag() {
    const drag = state.waterDrag;
    state.waterDrag = null;
    if (!drag) return;
    if (state.view) state.view.clearScratch();
    if (drag.moved) {
      const rect = commitHydro(drag.before, drag.rect) || drag.rect;
      if (state.view) {
        state.view.invalidateRect(rect);
        state.view.renderNow(state.doc, rect);
      }
    }
    refreshWaterIssues();
    syncWaterPanel();
    syncMarshPanel();
    updateHint();
    drawScene();
  }

  function commitHydro(before, rect, { repair = true, updateSdf = true } = {}) {
    const doc = state.doc;
    if (!doc || !doc.hydro) return rect;
    // Система: устья притоков держатся за стволы. Ремонт идёт до снимка
    // «после», чтобы отмена возвращала уже починенное состояние; если ремонт
    // задел соседей, перерисовываем и их.
    if (repair && AF.Hydro && AF.Hydro.repair) {
      try {
        const rep = AF.Hydro.repair(doc.hydro, rect ? { rect } : {});
        if (rep && rep.rect) rect = rect ? unionRect(rect, rep.rect) : rep.rect;
      } catch (err) {
        console.warn('Ремонт гидросети не удался:', err);
      }
    }
    doc.invalidateBanks();
    state.undo.push({ type: 'hydro', before, after: cloneHydro(doc.hydro) });
    if (state.undo.length > 40) state.undo.shift();
    state.redo.length = 0;
    setDirty(true);
    updateMeta();
    syncWaterPanel();
    syncMarshPanel();
    if (rect && state.view) {
      state.view.invalidateRect(rect);
      if (updateSdf) requestFlush(rect);
    }
    return rect;
  }

  function deleteWater() {
    if (state.chunkProject) return;
    const doc = state.doc;
    const feature = selectedWater();
    if (!doc || !doc.hydro || !feature) return;
    const before = cloneHydro(doc.hydro);
    const rect = hydroBounds(feature);
    feature.list.splice(feature.index, 1);
    updateHydroStats(doc.hydro);
    state.waterSel = null;
    state.waterWidthEdit = null;
    state.marshEdit = null;
    state.waterIssues = null;
    state.waterNodeSel = null;
    commitHydro(before, rect);
    syncMarshPanel();
    if (state.view && rect) state.view.renderNow(doc, rect);
    updateHint();
    drawScene();
  }

  function renameWater(name) {
    const feature = selectedWater();
    const doc = state.doc;
    if (!feature || !doc) return;
    const clean = String(name || '').trim() || null;
    if (feature.item.name === clean) return;
    const before = cloneHydro(doc.hydro);
    feature.item.name = clean;
    feature.item.source = 'hand';
    commitHydro(before, null);
  }

  /** Ширина новой/выбранной реки. Пока тянут ползунок — без записи в историю. */
  function setWaterWidth(width, commit) {
    state.waterWidth = clamp(Math.round(width), 1, 48);
    if (el.waterWidth) el.waterWidth.value = String(state.waterWidth);
    if (el.waterWidthVal) el.waterWidthVal.textContent = `${state.waterWidth} px`;
    const feature = selectedWater();
    const doc = state.doc;
    if (!feature || feature.kind !== 'river' || !doc) {
      drawScene();
      return;
    }
    const river = feature.item;
    if (!state.waterWidthEdit) {
      state.waterWidthEdit = { before: cloneHydro(doc.hydro), rect: hydroBounds(feature) };
    }
    const w = state.waterWidth;
    river.w = [+Math.max(0.5, w * 0.6).toFixed(2), +w.toFixed(2)];
    river.kind = w <= 1.5 ? 'stream' : river.kind === 'canal' ? 'canal' : 'river';
    river.source = 'hand';
    const rect = unionRect(state.waterWidthEdit.rect, hydroBounds(feature));
    state.waterWidthEdit.rect = rect;
    if (commit) {
      const edit = state.waterWidthEdit;
      state.waterWidthEdit = null;
      updateHydroStats(doc.hydro);
      refreshWaterIssues();
      commitHydro(edit.before, rect);
      if (state.view) state.view.renderNow(doc, rect);
    } else {
      if (state.view) state.view.paintScratch(doc, rect);
    }
    drawScene();
  }

  /**
   * Ручки редактора реки: не каждая вершина плотной ломаной (их сотни, шаг
   * меньше пикселя), а скелет из 4–20 точек, который держит форму. Геометрия
   * остаётся плотной: ручки — это вид и способ правки, а не данные, поэтому
   * `.wmap`, рендер и проверка физики не меняются.
   */
  function waterHandleIndices(feature) {
    const pts = feature.item.pts || [];
    const all = pts.map((_, i) => i);
    if (feature.kind !== 'river' || pts.length < 3 || !AF.Hydro || !AF.Hydro.simplifyIdx) {
      return all;
    }
    const cache = state.waterHandles;
    if (cache && cache.id === feature.item.id && cache.n === pts.length) return cache.indices;
    const w = Array.isArray(feature.item.w) && feature.item.w.length
      ? feature.item.w[(feature.item.w.length / 2) | 0]
      : Number(feature.item.w) || 2;
    // Допуск — около половины ширины русла: изгиб уже ширины на карте не
    // читается, а излучины сохраняются.
    const tol = clamp(w * 0.6, 0.75, 8);
    const indices = AF.Hydro.simplifyIdx(pts, tol);
    state.waterHandles = { id: feature.item.id, n: pts.length, indices };
    return indices;
  }

  /** Что нарисовать поверх карты: черновик жеста и/или выбранная фича. */
  function waterEditState() {
    const out = {};
    if (state.riverErase) out.erase = state.riverErase;
    if (state.waterDraw && state.waterDraw.pts.length) {
      const { pts, gesture, extension } = state.waterDraw;
      const cursor = !gesture && state.pointer.inside && !state.panning && !state.spaceDown
        ? state.view.screenToWorld(state.pointer.x, state.pointer.y)
        : null;
      out.draft = { pts, w: state.waterWidth, cursor, extension, showNodes: !gesture || gesture.count > 0 };
    }
    if (state.marshDraw && state.marshDraw.pts.length) {
      const cursor = state.view && state.pointer.inside
        ? state.view.screenToWorld(state.pointer.x, state.pointer.y)
        : null;
      out.marshDraft = { pts: state.marshDraw.pts, cursor };
    }
    const feature = selectedWater();
    if (feature) {
      out.selected = {
        kind: feature.kind,
        pts: feature.item.pts,
        w: feature.kind === 'river' ? feature.item.w : null,
        density: feature.kind === 'marsh' ? feature.item.density : null
      };
      if (feature.kind === 'river') out.handles = waterHandleIndices(feature);
      if (state.waterPhysics && state.waterIssues) out.issues = state.waterIssues;
      out.node = state.waterNodeSel && state.waterNodeSel.id === feature.item.id
        ? state.waterNodeSel.index
        : -1;
    }
    return out.draft || out.marshDraft || out.selected || out.erase ? out : null;
  }

  /**
   * Сколько на карте замкнутых водоёмов: вода, не связанная с краем листа.
   * Озёра — не объекты, а дырки в суше, поэтому считаем их по маске на грубой
   * сетке (не больше ~250 тыс. клеток — несколько миллисекунд).
   */
  function countLakes(doc) {
    if (!doc || !doc.mask) return 0;
    const w = doc.w;
    const h = doc.h;
    const step = Math.max(2, Math.round(Math.sqrt((w * h) / 250000)));
    const gw = Math.ceil(w / step);
    const gh = Math.ceil(h / step);
    const n = gw * gh;
    const water = new Uint8Array(n);
    for (let gy = 0; gy < gh; gy++) {
      const y = Math.min(h - 1, gy * step + (step >> 1));
      for (let gx = 0; gx < gw; gx++) {
        const x = Math.min(w - 1, gx * step + (step >> 1));
        water[gy * gw + gx] = doc.mask[y * w + x] < 128 ? 1 : 0;
      }
    }
    const seen = new Uint8Array(n);
    const stack = new Int32Array(n);
    const flood = (start) => {
      let sp = 0;
      let area = 0;
      stack[sp++] = start;
      seen[start] = 1;
      while (sp) {
        const c = stack[--sp];
        area++;
        const cx = c % gw;
        const cy = (c / gw) | 0;
        if (cx > 0 && water[c - 1] && !seen[c - 1]) { seen[c - 1] = 1; stack[sp++] = c - 1; }
        if (cx < gw - 1 && water[c + 1] && !seen[c + 1]) { seen[c + 1] = 1; stack[sp++] = c + 1; }
        if (cy > 0 && water[c - gw] && !seen[c - gw]) { seen[c - gw] = 1; stack[sp++] = c - gw; }
        if (cy < gh - 1 && water[c + gw] && !seen[c + gw]) { seen[c + gw] = 1; stack[sp++] = c + gw; }
      }
      return area;
    };
    // 1. океан — вода, связанная с краем листа
    for (let i = 0; i < n; i++) {
      if (!water[i] || seen[i]) continue;
      const x = i % gw;
      const y = (i / gw) | 0;
      if (x !== 0 && y !== 0 && x !== gw - 1 && y !== gh - 1) continue;
      flood(i);
    }
    // 2. всё, что осталось, — озёра
    let lakes = 0;
    for (let i = 0; i < n; i++) {
      if (!water[i] || seen[i]) continue;
      if (flood(i) >= 2) lakes++;
    }
    return lakes;
  }

  function syncWaterPanel() {
    if (!el.waterCount) return;
    syncWaterDraftButton();
    const doc = state.doc;
    const hydro = doc && doc.hydro;
    if (doc && !doc.lakeCount) doc.lakeCount = countLakes(doc);
    const marshCount = hydro ? (hydro.marshes || []).length : 0;
    el.waterCount.textContent = doc
      ? `${count(hydro ? hydro.rivers.length : 0, 'река', 'реки', 'рек')} · ${count(doc.lakeCount || 0, 'озеро', 'озера', 'озёр')} · ${count(marshCount, 'болото', 'болота', 'болот')}`
      : T('нет');
    if (el.lakeCount) el.lakeCount.textContent = doc ? count(doc.lakeCount || 0, 'озеро', 'озера', 'озёр') : '—';
    const feature = selectedWater();
    if (el.waterSnap) el.waterSnap.checked = !!state.waterSnap;
    if (el.waterPhysics) el.waterPhysics.checked = !!state.waterPhysics;
    if (el.waterSplit) el.waterSplit.disabled = feature?.kind !== 'river' || feature.item.pts.length < 3;
    if (el.waterReverse) el.waterReverse.disabled = !feature || feature.kind !== 'river';
    el.waterRemoveNode.disabled = feature?.kind !== 'river' || feature.item.pts.length < 3 ||
      state.waterNodeSel?.id !== feature.item.id;
    if (!feature || feature.kind !== 'river') {
      el.waterSelected.textContent = feature ? T('Выбрано болото — правьте в блоке «Болото»') : T('Ничего не выбрано');
      el.waterNameRow.hidden = true;
      el.waterDelete.disabled = true;
    } else {
      const item = feature.item;
      const width = item.w ? Math.round(widthSpan(item.w)) : 0;
      const mouth = item.mouth && item.mouth.type === 'lake' ? ' · ' + T('в озеро')
        : item.mouth && item.mouth.type === 'junction' ? ' · ' + T('приток')
        : item.mouth && item.mouth.type === 'sea' ? ' · ' + T('в море')
        : item.mouth && item.mouth.type === 'basin' ? ' · ' + T('обрыв') : '';
      el.waterSelected.innerHTML =
        T('<b>Река</b> · {points} · {width} px{mouth}', {
          points: count((item.pts || []).length, 'точка', 'точки', 'точек'),
          width,
          mouth
        }) +
        (item.name ? ` · ${escapeHtml(item.name)}` : '');
      el.waterNameRow.hidden = false;
      el.waterName.value = item.name || '';
      el.waterDelete.disabled = false;
    }
    if (el.waterPhysicsNote) {
      el.waterPhysicsNote.hidden = !state.waterPhysics;
      if (state.waterPhysics) {
        el.waterPhysicsNote.textContent = state.waterIssues
          ? T('Проверка: {text}', { text: state.waterIssues.text })
          : T('Проверка: выбери реку');
      }
    }
    if (hydro && doc.hydroStale) {
      el.waterNote.textContent =
        T('Берег изменился — реки помечены как устаревшие. «Пересчитать реки» обновит только сгенерированное, ручное останется.');
    } else {
      el.waterNote.textContent =
        T('Клики задают русло. Enter завершает реку, Backspace убирает точку, Esc отменяет черновик. В режиме «Правка» двойной клик вставляет узел, Alt+клик удаляет.');
    }
    syncMarshPanel();
  }

  function escapeHtml(text) {
    return String(text).replace(/[&<>"']/g, (ch) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }

  /** Параметры мира из меню: снятая галочка слоя обнуляет свой ползунок. */
  function genParams() {
    return {
      landShare: state.gen.land / 100,
      worldType: state.gen.type,
      clusters: Math.min(state.gen.clusters, state.gen.continents),
      continents: state.gen.continents,
      continentsMode: 'total',
      silhouette: selectedWorldSilhouette(),
      plates: state.gen.plates,
      islands: state.layers.islands ? state.gen.islands / 100 : 0,
      islandFragment: state.gen.islandFragment / 100,
      islandElongation: state.gen.islandElongation / 100,
      coast: state.layers.coast ? state.gen.coast / 100 : 0,
      rivers: state.layers.rivers ? state.gen.rivers / 100 : 0,
      lakes: state.gen.lakes,
      widthKm: state.gen.widthKm,
      // Скрытая форма мира: едет в параметрах карты, поэтому «Пересобрать мир»
      // и открытие старой карты дают тот же силуэт без своих типов в настройках.
      profile: {
        massDecay: state.gen.massDecay / 100,
        mainSize: state.gen.mainSize / 100,
        islandGain: state.gen.islandGain / 100,
        islandShare: state.gen.islandShare / 100,
        islandSize: state.gen.islandSize / 100
      }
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

  function rulerDistanceKm(a, b, doc = state.doc) {
    if (!a || !b || !doc) return 0;
    return Math.hypot(b.x - a.x, b.y - a.y) * worldWidthKm(doc) / Math.max(1, doc.w);
  }

  function cityHelp(key) {
    const help = $('city-help');
    help.dataset.i18n = key;
    help.textContent = T(key);
  }

  let cityDraft = null;
  let pendingCity = null;

  function syncCityWallMaterial() {
    const plan = state.citySite?.plan;
    $('city-wall-field').hidden = $('city-character').value !== 'fortified' && !plan?.walls;
    if (plan?.walls) plan.walls.material = $('city-wall-material').value;
  }

  function clearCityPreview() {
    if (state.citySite) window.AF.CityScreen.releaseDraft(state.citySite.plan);
    pendingCity?.worker.terminate();
    pendingCity = null;
    cityDraft = null;
    state.citySite = null;
    syncCityWallMaterial();
    $('city-place').disabled = $('city-blank').disabled = true;
    $('city-preview').hidden = true;
    $('city-inspect').hidden = true;
    $('city-summary').hidden = true;
    cityHelp('Щёлкните по суше, чтобы разместить город.');
  }

  function previewCity(center) {
    const doc = state.doc;
    if (!center || (!doc?.mask && !doc?.readMaskRect)) return;
    clearCityPreview();
    const size = Number($('city-size').value);
    const seedField = $('city-seed');
    const seed = clamp(Math.round(Number(seedField.value) || 0), 0, 4294967295);
    seedField.value = String(seed);
    const { CityPreview } = window.AF;
    const site = CityPreview.sampleSite(doc, center, size);
    if (!site.land[site.centerIndex]) {
      cityHelp('Для центра города выберите точку на суше.');
      drawScene();
      return;
    }
    const form = $('city-form').value;
    const character = $('city-character').value;
    const rotation = Number($('city-rotation').value);
    const fail = () => {
      clearCityPreview();
      cityHelp('Не удалось построить город. Выберите другой участок или измените параметры.');
      drawScene();
    };
    const finish = (result) => {
      if (!result?.plan?.footprint.length) { fail(); return; }
      const {plan,lots}=result;
      pendingCity?.worker.terminate();
      pendingCity = null;
      cityDraft = { site, lots };
      state.citySite = { x: center.x, y: center.y, size, form, seed, rotation, plan };
      syncCityWallMaterial();
      const canvas = $('city-preview');
      refreshCityHouses(result.preview);
      $('city-place').disabled = $('city-blank').disabled = false;
      canvas.hidden = false;
      $('city-inspect').hidden = false;
      cityHelp('Щелчок по карте переносит город. Esc очищает предпросмотр.');
      drawScene();
    };
    if (typeof Worker === 'function') {
      try {
        const worker = new Worker('js/city-worker.js');
        pendingCity = { x: center.x, y: center.y, worker };
        worker.onmessage = ({ data }) => { if (pendingCity?.worker === worker) finish(data); };
        worker.onerror = () => { if (pendingCity?.worker === worker) fail(); };
        worker.postMessage({ site, form, seed, rotation, character, material:$('city-wall-material').value });
        cityHelp('Строим кварталы…');
        drawScene();
        return;
      } catch { fail(); return; }
    }
    finish(CityPreview.buildDistricts(site, form, seed, rotation, character));
  }

  function refreshCityHouses(preview) {
    const density = Number($('city-density').value);
    $('city-density-val').textContent = density + '%';
    if (!cityDraft || !state.citySite) return;
    state.citySite.density = density;
    state.citySite.plan.houses = window.AF.CityPreview.housesAt(cityDraft.lots, density);
    state.citySite.plan.yards = window.AF.CityPreview.housesAt(cityDraft.lots, density, 'yard');
    const {town,houses}=state.citySite.plan;
    window.AF.CityScreen.acceptPreview(state.citySite.plan,density,preview);
    const summary=$('city-summary');
    summary.hidden=!town;
    if (town) {
      summary.textContent=T('Дома')+' · '+houses.length+'   /   '+T('Типы районов')+' · '+town.wards.length;
      summary.title=town.wards.map(w=>T(window.AF.CityQuarters.profiles[w.kind].name)).join(', ');
    }
    window.AF.CityPreview.draw($('city-preview'), cityDraft.site, state.citySite.plan);
  }

  function placeCity() {
    if (!state.citySite || state.tool !== 'city' || !state.hasMap ||
        state.plateEdit || state.climatePanel) return;
    commitCityChange({ ...state.citySite, id: crypto.randomUUID() }, state.doc.cities.length, true);
    clearCityPreview();
    cityHelp('Город поставлен. Щёлкните по суше для следующего города.');
    drawScene();
  }

  // Запись хранит только изменённый город и его место в порядке отрисовки.
  function applyCityChange(entry, reverse) {
    const cities = state.doc.cities;
    if (entry.previous) cities[entry.index] = reverse ? entry.previous : entry.city;
    else if (entry.add !== reverse) cities.splice(entry.index, 0, entry.city);
    else {
      cities.splice(entry.index, 1);
      if (state.citySel === entry.city.id) state.citySel = null;
    }
    if (entry.city.plan.houseAssets || entry.previous?.plan.houseAssets) pinMapAssets();
  }

  function commitCityChange(city, index, add, previous) {
    const entry = { type: 'city', city, index, add, previous };
    applyCityChange(entry, false);
    state.undo.push(entry);
    if (state.undo.length > 40) state.undo.shift();
    state.redo.length = 0;
    setDirty(true);
    updateMeta();
  }

  function formatDistance(km) {
    if (km < 1) return `${Math.round(km * 1000).toLocaleString(window.AF.I18n.getLang() === 'en' ? 'en-US' : 'ru-RU')} ${T('м')}`;
    const digits = km < 100 ? 1 : 0;
    return `${km.toLocaleString(window.AF.I18n.getLang() === 'en' ? 'en-US' : 'ru-RU', { minimumFractionDigits: digits, maximumFractionDigits: digits })} ${T('км')}`;
  }

  function rulerViewState() {
    const r = state.ruler;
    if (!r || !r.a || !r.b) return null;
    return { a: r.a, b: r.b, label: formatDistance(rulerDistanceKm(r.a, r.b)), done: !!r.done };
  }

  function trackPointer(e) {
    const rect = el.canvas.getBoundingClientRect();
    state.pointer.x = e.clientX - rect.left;
    state.pointer.y = e.clientY - rect.top;
    state.pointer.inside = true;
  }

  /** Какая кисть активна: у «Озера» и «Высоты» свои, у остальных — обычная. */
  function activeBrush() {
    if (state.tool === 'river-erase') return state.riverEraseBrush;
    if (state.tool === 'lake') return state.lakeBrush;
    if (state.tool === 'height') return state.heightBrush;
    return state.brush;
  }

  function brushOpts(mode) {
    const b = activeBrush();
    return {
      radius: Math.max(2, b.size / 2),
      strength: b.strength,
      softness: b.soft,
      rough: mode === 'water' && b.rough != null ? b.rough : 0,
      detail: b.detail || 1,
      mode
    };
  }

  // ---------------------------------------------------------- кисть высоты
  //
  // Правит `hydro.elevCoarse` — 1 байт высоты на клетку климата. Климат, реки
  // и горы зависят от неё, но пересчитывать их на каждый мазок нельзя:
  // мазок меняет данные и помечает их устаревшими, климат считает кнопка.
  const HEIGHT_STEP = 10; // байт высоты на полную силу за шаг

  function heightAmount() {
    const b = state.heightBrush;
    const invert = !!(state.heightStroke && state.heightStroke.invert);
    const up = invert ? !b.raise : b.raise;
    return (up ? 1 : -1) * b.strength * HEIGHT_STEP;
  }

  function fillHeightArea(draft) {
    const doc = state.doc, ec = doc.hydro?.elevCoarse;
    if (!ec?.data) return;
    state.heightStroke = { before: Uint8Array.from(ec.data), invert: draft.invert, rect: null };
    const rect = doc.stampHeight({ polygon: draft.pts, amount: heightAmount(),
      landOnly: state.heightBrush.landOnly, liftLowland: true });
    state.heightStroke.rect = rect;
    commitHeightStroke();
    if (rect) requestFlush(rect);
    drawScene();
  }

  function startHeightStroke(world, invert) {
    const doc = state.doc;
    const ec = doc && doc.hydro && doc.hydro.elevCoarse;
    if (!ec || !ec.data) return false;
    state.heightStroke = { before: Uint8Array.from(ec.data), last: world, invert: !!invert, rect: null, pending: null };
    state.drawing = true;
    heightStrokeTo(world);
    return true;
  }

  /** Мазок по отрезку: шаги вдоль линии, чтобы быстрый жест не рвал пятно. */
  function heightStrokeTo(world) {
    const doc = state.doc;
    const st = state.heightStroke;
    if (!doc || !st) return;
    const b = state.heightBrush;
    const from = st.last || world;
    const dx = world.x - from.x;
    const dy = world.y - from.y;
    const dist = Math.hypot(dx, dy);
    const spacing = Math.max(4, b.size * 0.2);
    const steps = Math.max(1, Math.ceil(dist / spacing));
    for (let k = 1; k <= steps; k++) {
      const t = k / steps;
      const rect = doc.stampHeight({
        x: from.x + dx * t,
        y: from.y + dy * t,
        radius: b.size / 2,
        amount: heightAmount(),
        softness: b.soft,
        landOnly: b.landOnly,
        liftLowland: true
      });
      if (rect) {
        st.rect = unionRect(st.rect, rect);
        // Показываем только то, что изменилось с прошлого кадра: длинный мазок
        // не должен превращаться в пересчёт всего Union-прямоугольника.
        st.pending = unionRect(st.pending, rect);
      }
    }
    st.last = world;
    // Показываем правку сразу: пересчитываем только высоты, климат — по кнопке.
    const now = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
    if (st.pending && (!st.lastPaint || now - st.lastPaint > 150)) {
      st.lastPaint = now;
      const paintRect = st.pending;
      st.pending = null;
      refreshPaintedHeights(doc, paintRect);
      if (state.view) state.view.invalidateRect(paintRect);
      requestFlush(paintRect);
      drawScene();
    }
    syncHeightPanel();
  }

  function commitHeightStroke() {
    const st = state.heightStroke;
    state.heightStroke = null;
    state.drawing = false;
    const doc = state.doc;
    if (!st || !doc) return;
    const ec = doc.hydro && doc.hydro.elevCoarse;
    if (!ec || !ec.data) return;
    const after = Uint8Array.from(ec.data);
    let changed = false;
    for (let i = 0; i < after.length; i++) if (after[i] !== st.before[i]) { changed = true; break; }
    if (!changed) {
      syncHeightPanel();
      return;
    }
    state.undo.push({ type: 'height', before: st.before, after });
    if (state.undo.length > 40) state.undo.shift();
    state.redo.length = 0;
    state.heightStale = true;
    // Финальный пересчёт высот: за время мазка он мог отставать.
    if (refreshPaintedHeights(doc) && st.rect) {
      if (state.view) state.view.invalidateRect(st.rect);
    }
    setDirty(true);
    updateMeta();
    syncHeightPanel();
  }

  /**
   * Пересчёт климата из правленых высот. Реки и горы не пересобираются: для
   * них есть отдельные шаги, иначе один мазок тянул бы за собой весь мир.
   */
  function recalcClimateFromHeights(resetBiomes = false) {
    const doc = state.doc;
    const ec = doc && doc.hydro && doc.hydro.elevCoarse;
    if (!ec || !ec.data || !doc.world) return false;
    const params = doc.world.params && doc.world.params.climate;
    const out = Hydro.buildClimate({
      world: doc.world,
      mask: doc.mask,
      w: doc.w,
      h: doc.h,
      seed: climateSeed(doc),
      cell: ec.cell,
      elev: ec.data,
      max: ec.max,
      params
    });
    if (!out || !out.climate) return false;
    doc.hydro.elevCoarse = out.elevCoarse || ec;
    doc.hydro.climate = out.climate;
    doc.setClimate(out.climate);
    if ((out.climate.settings || out.climate.seasons?.snow) && doc.hydro.rivers?.length) doc.hydroStale = true;
    if (resetBiomes) resetUnlockedBiomePaint(doc);
    state.heightStale = false;
    if (state.view) {
      state.view.resetTiles();
      state.view.clearScratch();
    }
    drawScene();
    syncHeightPanel();
    return true;
  }

  function syncHeightPanel() {
    if (!el.heightState) return;
    const b = state.heightBrush;
    const doc = state.doc;
    const ready = !!(doc && doc.hydro && doc.hydro.elevCoarse);
    if (!ready) {
      el.heightState.textContent = T('нет высот');
    } else if (state.heightStale) {
      el.heightState.textContent = T('есть правки');
    } else {
      el.heightState.textContent = T('OK');
    }
    if (el.heightRecalc) el.heightRecalc.disabled = !ready || !state.heightStale;
  }

  function startPaint(world, mode, pressure) {
    const work = activeProjectRegion();
    if (work) {
      const radius = Math.min(activeBrush().size / 2, (work.x1 - work.x0) / 2, (work.y1 - work.y0) / 2);
      world = { x: clamp(world.x, work.x0 + radius, work.x1 - radius), y: clamp(world.y, work.y0 + radius, work.y1 - radius) };
    }
    state.drawing = true;
    state.drawingMode = mode;
    state.strokeBefore = state.doc.beginStroke ? state.doc.beginStroke() : state.doc.mask.slice();
    state.strokeRect = null;
    state.lastWorld = world;
    paintTo(world, pressure);
  }

  function paintTo(world, pressure) {
    const opts = brushOpts(state.drawingMode);
    const work = activeProjectRegion();
    if (work) {
      const radius = Math.min(opts.size / 2, (work.x1 - work.x0) / 2, (work.y1 - work.y0) / 2);
      world = { x: clamp(world.x, work.x0 + radius, work.x1 - radius), y: clamp(world.y, work.y0 + radius, work.y1 - radius) };
    }
    opts.pressure = pressure == null ? 1 : pressure;
    const from = state.lastWorld || world;
    const rect = state.doc.paintSegment(from.x, from.y, world.x, world.y, opts);
    state.lastWorld = world;
    if (rect) {
      state.strokeRect = unionRect(state.strokeRect, rect);
      requestFlush(rect);
    }
  }

  // ------------------------------------------------------------------ лассо

  function areaTool() {
    return state.climatePanel && state.biomePanel ? 'biome' : state.tool;
  }

  // Способ рисования независим от содержимого области.
  function canChooseDrawMethod() {
    return state.hasMap && !state.chunkProject && !state.plateEdit && !state.tectonicsOverview &&
      (!state.climatePanel || state.biomePanel) &&
      ['land', 'water', 'lake', 'marsh', 'country', 'forest', 'height', 'biome'].includes(areaTool());
  }

  function paintWithArea() {
    return canChooseDrawMethod() && state.drawMethod !== 'brush';
  }

  function canPickDrawingSample() {
    return canChooseDrawMethod() && areaTool() !== 'height';
  }

  function pickDrawingSample(point) {
    const doc = state.doc;
    if (!doc?.mask || point.x < 0 || point.y < 0 || point.x >= doc.w || point.y >= doc.h) return false;
    const land = doc.mask[Math.floor(point.y)*doc.w+Math.floor(point.x)] >= 128;
    const tool = areaTool();
    if (['land','water','lake'].includes(tool)) {
      setTool(land ? 'land' : 'water');
    } else if (tool === 'biome') {
      const id = doc.atlasBiomeAt(point.x, point.y);
      if (!land || id < 0) return false;
      $('biome-choice').value = String(id); $('biome-choice').onchange();
      $('biome-mode').value = 'paint';
    } else if (tool === 'country') {
      const hit = countryHitAt(point, { pick: 0.01 });
      if (!hit) return false;
      selectCountry(hit.country.id);
    } else if (tool === 'marsh') {
      const marsh = doc.hydro?.marshes?.findLast(m => pointInPolygon(point.x, point.y, m.pts));
      if (!marsh) return false;
      selectWater({ kind: 'marsh', id: marsh.id });
    } else if (tool === 'forest') {
      const forest = forestEditor.hit(point);
      if (!forest) return false;
      forestEditor.open(forest);
    } else return false;
    state.drawPicker = false;
    syncPanelModes(); updateHint(); drawScene();
    return true;
  }

  function setDrawMethodOpen(open) {
    const popup = $('draw-method-popup'), toggle = $('draw-method-toggle');
    if (!popup || !toggle) return;
    open = !!open && canChooseDrawMethod();
    popup.hidden = !open;
    popup.inert = !open;
    toggle.setAttribute('aria-expanded', String(open));
    if (open) positionHeaderMenu(toggle, popup);
  }

  function syncDrawMethod() {
    syncBiomeRestore();
    if (!canPickDrawingSample()) state.drawPicker = false;
    const current = state.drawPicker ? 'pick' : state.drawMethod;
    for (const button of document.querySelectorAll('[data-draw-method]')) {
      const active = button.dataset.drawMethod === current;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
      button.disabled = button.dataset.drawMethod === 'pick' ? !canPickDrawingSample() : !canChooseDrawMethod();
    }
    const toggle = $('draw-method-toggle');
    if (toggle) {
      toggle.disabled = !canChooseDrawMethod();
      const selected = document.querySelector(`[data-draw-method="${current}"]`);
      if (selected && toggle.dataset.method !== current) {
        toggle.replaceChildren(selected.querySelector('svg').cloneNode(true));
        toggle.dataset.method = current;
      }
      const label = T('Способ рисования') + ': ' + (selected?.title || '');
      toggle.title = label; toggle.setAttribute('aria-label', label);
      if (toggle.disabled) setDrawMethodOpen(false);
    }
    const vectorBrush = canChooseDrawMethod() && !paintWithArea() && ['marsh','country','forest'].includes(areaTool());
    for (const id of ['brush-strength','brush-soft']) if ($(id)) $(id).closest('.field').hidden = vectorBrush;
    for (const id of ['country-rough','country-smooth']) if ($(id)) $(id).closest('.field').hidden = state.tool === 'country' && vectorBrush;
    for (const id of ['height-size','height-soft']) if ($(id)) $(id).closest('.field').hidden = state.tool === 'height' && paintWithArea();
    if ($('biome-diameter')) $('biome-diameter').closest('label').hidden = areaTool() === 'biome' && paintWithArea();
    const note = document.querySelector('#country-block .panel-note.country-draw-only');
    if (note) note.textContent = vectorBrush && state.tool === 'country'
      ? T('Кисть добавляет территорию выбранной стране. Для отдельной страны нажмите «Новая страна».')
      : T('Обведите территорию и отпустите кнопку мыши.');
    if (el.statusTool) el.statusTool.textContent = state.plateEdit || state.tectonicsOverview ? tectonicsTitle()
      : state.climatePanel && !state.biomePanel ? T(climateSectionName())
      : areaTool() === 'biome' ? T('Биомы') : paintWithArea()
      ? T(state.tool === 'land' ? 'Суша' : state.tool === 'water' ? 'Вода' : TOOL_NAMES[state.tool])
      : T(TOOL_NAMES[state.tool] || state.tool);
  }

  function setDrawMethod(method) {
    if (!canChooseDrawMethod() || !['brush', 'lasso', 'rectangle', 'pick'].includes(method) ||
      (method === 'pick' && !canPickDrawingSample())) return;
    if (state.heightStroke) commitHeightStroke();
    else if (state.drawing) { state.drawing = false; commitStroke(); }
    finishBiomeStroke();
    cancelAreaDraw();
    cancelMarshDraw();
    cancelCountryDraw();
    state.drawPicker = method === 'pick';
    if (!state.drawPicker) {
      state.drawMethod = method;
      if (areaTool() === 'biome' && $('biome-mode').value === 'pick') $('biome-mode').value = 'paint';
    }
    setDrawMethodOpen(false);
    if (state.tool === 'forest') forestEditor?.sync();
    syncPanelModes();
    updateHint();
    drawScene();
  }

  function cancelAreaDraw() {
    const forest = state.areaDraw?.tool === 'forest';
    state.areaDraw = null;
    if (forest) forestEditor?.cancel();
  }

  function startAreaDraw(world, e, tool = areaTool()) {
    if (tool === 'forest' && !forestEditor.beginShape(world)) return;
    state.areaDraw = { pts: [], method: state.drawMethod, tool, pointerId: e.pointerId,
      radius: activeBrush().size / 2, mode: tool === 'water' || tool === 'lake' ? 'water' : 'land',
      country: tool === 'country' && state.drawMethod === 'brush' ? state.countrySel : null,
      invert: !!e.altKey, value: tool === 'biome' ? ($('biome-mode').value === 'restore' ? undefined : Number($('biome-choice').value)) : null };
    appendAreaPoint(world, e.shiftKey);
    try { el.canvas.setPointerCapture(e.pointerId); } catch { /* синтетическое событие */ }
    drawScene();
  }

  function appendAreaPoint(world, square = false) {
    const pts = state.areaDraw.pts, doc = state.doc;
    if (pts.length >= 16000) return;
    const point = [clamp(world.x, 0, doc.w), clamp(world.y, 0, doc.h)];
    if (state.areaDraw.method === 'rectangle') {
      const draft = state.areaDraw;
      const a = draft.anchor ||= point;
      draft.cursor = { x: world.x, y: world.y };
      let [x, y] = point;
      if (square) {
        const sx = world.x < a[0] ? -1 : 1, sy = world.y < a[1] ? -1 : 1;
        const size = Math.min(Math.max(Math.abs(x-a[0]), Math.abs(y-a[1])),
          sx > 0 ? doc.w-a[0] : a[0], sy > 0 ? doc.h-a[1] : a[1]);
        x = a[0] + sx*size; y = a[1] + sy*size;
      }
      draft.pts = [[a[0],a[1]], [x,a[1]], [x,y], [a[0],y]];
      return;
    }
    const last = pts[pts.length - 1];
    if (!last || Math.hypot(point[0] - last[0], point[1] - last[1]) >= 2 / Math.max(.05, state.view.zoom)) pts.push(point);
  }

  function finishAreaDraw() {
    const draft = state.areaDraw, doc = state.doc;
    state.areaDraw = null;
    const emptyRectangle = draft?.method === 'rectangle' &&
      (draft.pts[0][0] === draft.pts[2][0] || draft.pts[0][1] === draft.pts[2][1]);
    if (!draft || (draft.method !== 'brush' && draft.pts.length < 3) || emptyRectangle) {
      if (draft?.tool === 'forest') forestEditor.cancel();
      drawScene(); return;
    }
    const country = draft.country == null ? null : countryById(draft.country);
    const parts = draft.method === 'brush' ? window.AF.DrawShapes.stroke(draft.pts, draft.radius, doc.w, doc.h, {
      parts: country?.parts, mask: draft.tool === 'country' && state.coastSnap ? doc.mask : null
    }) : [draft.pts];
    if (!parts.length) { if (draft.tool === 'forest') forestEditor.cancel(); drawScene(); return; }
    if (draft.tool === 'forest') { forestEditor.finishShape(parts[0]); return; }
    if (draft.tool === 'marsh') {
      const before = cloneHydro(doc.hydro), hydro = ensureHydro(doc);
      for (const pts of parts) hydro.marshes.push({ id: nextHydroId(hydro.marshes), pts,
        density: state.marshDensity / 100, source: 'hand', name: null });
      updateHydroStats(hydro);
      commitHydro(before, Region.bboxOf(parts.flat(), doc.w, doc.h));
      state.waterSel = { kind: 'marsh', id: hydro.marshes.at(-1).id };
      syncWaterPanel(); syncMarshPanel(); drawScene(); return;
    }
    if (draft.tool === 'country') {
      if (country) {
        const before = cloneCountries(countryList(doc));
        const previous = countryBoundsOf(country);
        country.parts = parts;
        clipCountryToNeighbors(country, countryList(doc));
        country.source = 'hand';
        commitCountries(before, unionRect(previous, countryBoundsOf(country)));
        syncCountryPanel(); drawScene();
      } else {
        state.countryDraw = { pts: parts[0], parts: draft.method !== 'lasso' ? parts : undefined,
          brushArea: draft.method === 'brush', before: cloneCountries(countryList(doc)) };
        finishCountryDraw();
      }
      return;
    }
    if (draft.tool === 'biome') { fillBiomeArea(draft); return; }
    if (draft.tool === 'height') { fillHeightArea(draft); return; }
    const rect = Region.bboxOf(draft.pts, doc.w, doc.h);
    if (!rect) { drawScene(); return; }
    const coverage = Region.coverage(draft.pts, rect);
    const before = extractRect(doc.mask, rect, doc.w);
    const after = before.slice();
    let changed = false;
    for (let i = 0; i < after.length; i++) {
      after[i] = draft.mode === 'land' ? Math.max(before[i], coverage[i]) : Math.round(before[i] * (255 - coverage[i]) / 255);
      if (after[i] !== before[i]) changed = true;
    }
    if (changed) {
      restoreRect(doc.mask, rect, after, doc.w);
      const entry = { type: 'mask', rect, before, after };
      const hydro = draft.mode === 'water' ? pruneHydroToLand(null) : null;
      if (hydro) entry.hydro = hydro;
      state.undo.push(entry);
      if (state.undo.length > 40) state.undo.shift();
      state.redo.length = 0;
      markHydroStale();
      requestFlush(rect);
      setDirty(true);
      updateMeta();
    }
    updateHint();
    drawScene();
  }

  /**
   * Доля листа под выделением, в процентах.
   *
   * Считается по готовому покрытию (`state.regionSel`), а не по маске на каждом
   * кадре: подсказка обновляется часто, а покрытие — сотни тысяч байт.
   */
  function regionPercent() {
    const doc = state.doc;
    const sel = state.regionSel;
    if (!doc || !sel) return 0;
    return (Region.area(sel) / (doc.w * doc.h)) * 100;
  }

  function syncRegionPanel() {
    if (!el.regionInfo) return;
    const has = !!state.region;
    el.regionInfo.textContent = has
      ? T('Выделено {p}% листа', { p: regionPercent().toFixed(1) })
      : T('Обведите область карты');
    if (el.regionLand) el.regionLand.disabled = !has;
    if (el.regionWater) el.regionWater.disabled = !has;
    if (el.regionClear) el.regionClear.disabled = !has;
  }

  function bindRegionPanel() {
    if (el.regionLand) el.regionLand.addEventListener('click', () => fillRegionWithLand());
    if (el.regionWater) el.regionWater.addEventListener('click', () => fillRegionWithWater());
    if (el.regionClear) el.regionClear.addEventListener('click', () => cancelRegion());
  }

  function startRegionDraw(world) {
    state.region = null;
    state.regionSel = null;
    state.regionDrag = null;
    state.regionDraw = [[world.x, world.y]];
    syncRegionPanel();
  }

  function appendRegionPoint(world) {
    const pts = state.regionDraw;
    if (!pts || !pts.length) return;
    const last = pts[pts.length - 1];
    // шаг в экранных пикселях: на большом зуме контур не должен ловить каждый пиксель
    const minStep = 2 / Math.max(0.05, state.view.zoom);
    if (Math.hypot(world.x - last[0], world.y - last[1]) < minStep) return;
    pts.push([world.x, world.y]);
  }

  /** Замкнуть контур: без трёх точек выделения нет. */
  function finishRegionDraw() {
    const pts = state.regionDraw || [];
    state.regionDraw = null;
    const doc = state.doc;
    if (!doc || pts.length < 3 || !Region) {
      state.region = null;
      state.regionSel = null;
    } else {
      state.region = { pts };
      state.regionSel = Region.pieceOf(doc.mask, doc.w, doc.h, pts);
      if (!state.regionSel) {
        state.region = null;
        state.regionSel = null;
      }
    }
    syncRegionPanel();
    updateHint();
    drawScene();
  }

  function cancelRegion() {
    state.region = null;
    state.regionSel = null;
    state.regionDraw = null;
    state.regionDrag = null;
    syncRegionPanel();
    updateHint();
    drawScene();
  }

  /**
   * Начать перенос. Копия маски (`base`) нужна, чтобы каждый кадр драга
   * пересобирать картинку с нуля: источник вырезается из base, а не вычитается
   * из уже вырезанного, иначе повторный проход съедал бы сушу по краю.
   */
  function beginRegionDrag(world) {
    const doc = state.doc;
    if (!doc || !state.region || !Region) return false;
    const sel = Region.pieceOf(doc.mask, doc.w, doc.h, state.region.pts);
    if (!sel) return false;
    state.regionDrag = {
      x0: world.x,
      y0: world.y,
      dx: 0,
      dy: 0,
      sel,
      srcBefore: null,
      destRect: null,
      destBefore: null,
      moved: false,
      base: doc.mask.slice()
    };
    return true;
  }

  function applyRegionDrag(world) {
    const drag = state.regionDrag;
    const doc = state.doc;
    if (!drag || !doc || !Region) return;
    const rawX = Math.round(world.x - drag.x0);
    const rawY = Math.round(world.y - drag.y0);
    if (!drag.moved && Math.abs(rawX) < 2 && Math.abs(rawY) < 2) return;
    const src = drag.sel.rect;
    // не даём утащить материк за лист: за краем он просто исчез бы
    const dx = clamp(rawX, -src.x0, doc.w - src.x1);
    const dy = clamp(rawY, -src.y0, doc.h - src.y1);
    if (drag.moved && dx === drag.dx && dy === drag.dy) return;
    if (!drag.srcBefore) drag.srcBefore = extractRect(drag.base, src, doc.w);
    let dirty = null;
    if (drag.destRect && drag.destBefore) {
      restoreRect(doc.mask, drag.destRect, drag.destBefore, doc.w);
      dirty = unionRect(dirty, drag.destRect);
    }
    Region.clearSource(doc.mask, drag.base, doc.w, drag.sel);
    const dest = Region.shiftRect(src, dx, dy, doc.w, doc.h);
    drag.destRect = dest;
    drag.destBefore = dest ? extractRect(doc.mask, dest, doc.w) : null;
    if (dest) {
      Region.paste(doc.mask, doc.w, doc.h, drag.sel, dx, dy);
      dirty = unionRect(dirty, dest);
    }
    drag.dx = dx;
    drag.dy = dy;
    drag.moved = true;
    // одна перерисовка на кадр: requestFlush сам объединяет области
    requestFlush(unionRect(dirty, src));
  }

  function endRegionDrag() {
    const drag = state.regionDrag;
    state.regionDrag = null;
    const doc = state.doc;
    if (!drag || !doc || !Region) {
      updateHint();
      drawScene();
      return;
    }
    if (!drag.moved) {
      updateHint();
      drawScene();
      return;
    }

    const src = drag.sel.rect;
    const parts = [{
      rect: src,
      before: drag.srcBefore || extractRect(drag.base, src, doc.w),
      after: extractRect(doc.mask, src, doc.w)
    }];
    if (drag.destRect && drag.destBefore) {
      parts.push({
        rect: drag.destRect,
        before: drag.destBefore,
        after: extractRect(doc.mask, drag.destRect, doc.w)
      });
    }
    // Высота едет вместе с сушей: иначе климат считался бы по прежнему рельефу.
    // Снимок высот кладём в ту же запись истории — отмена обязана вернуть не
    // только берег, но и рельеф. Сетка грубая: 1 байт на клетку, около мегабайта.
    const ecBefore = doc.hydro && doc.hydro.elevCoarse;
    const heightsBefore = ecBefore && ecBefore.data ? ecBefore.data.slice() : null;
    const heightsMoved = moveRegionHeights(drag.dx, drag.dy, src);
    if (heightsMoved) {
      state.heightStale = true;
      if (recalcClimateFromHeights()) state.heightStale = false;
    }
    const ecAfter = doc.hydro && doc.hydro.elevCoarse;
    const heightsAfter = heightsMoved && ecAfter && ecAfter.data ? ecAfter.data.slice() : null;

    const entry = { type: 'mask2', parts };
    if (heightsBefore && heightsAfter && heightsBefore.length === heightsAfter.length) {
      entry.height = { before: heightsBefore, after: heightsAfter };
    }
    // Старое место материка стало водой: его сгенерированные реки больше не
    // существуют. Новые появятся после «Пересчитать реки».
    const hydro = pruneHydroToLand(drag.base);
    if (hydro) entry.hydro = hydro;
    state.undo.push(entry);
    if (state.undo.length > 40) state.undo.shift();
    state.redo.length = 0;

    // выделение едет вместе с материком, иначе рамка остаётся на старом месте
    if (state.region) {
      state.region.pts = state.region.pts.map((p) => [p[0] + drag.dx, p[1] + drag.dy]);
      state.regionSel = Region.pieceOf(doc.mask, doc.w, doc.h, state.region.pts);
    }

    markHydroStale();
    if (state.view) state.view.clearScratch();
    requestFlush(unionRect(src, drag.destRect));
    setDirty(true);
    syncRegionPanel();
    updateMeta();
    updateHint();
    drawScene();
  }

  /**
   * Сдвинуть грубую высоту вместе с материком. Сетка высот не совпадает с
   * пикселями, поэтому сдвиг считается в её клетках: это ошибка до половины
   * клетки (на 24 Мп — единицы пикселей), зато климат не остаётся на воде.
   */
  function moveRegionHeights(dx, dy, rect) {
    const doc = state.doc;
    const ec = doc && doc.hydro && doc.hydro.elevCoarse;
    if (!ec || !ec.data || !ec.cell || !ec.gw || !ec.gh || !rect) return false;
    const ox = Math.round(dx / ec.cell);
    const oy = Math.round(dy / ec.cell);
    if (!ox && !oy) return false;
    const cx0 = Math.max(0, Math.floor(rect.x0 / ec.cell));
    const cy0 = Math.max(0, Math.floor(rect.y0 / ec.cell));
    const cx1 = Math.min(ec.gw, Math.ceil(rect.x1 / ec.cell));
    const cy1 = Math.min(ec.gh, Math.ceil(rect.y1 / ec.cell));
    const cw = cx1 - cx0;
    const ch = cy1 - cy0;
    if (cw <= 0 || ch <= 0) return false;
    const block = new Uint8Array(cw * ch);
    for (let y = 0; y < ch; y++) {
      const src = (cy0 + y) * ec.gw + cx0;
      block.set(ec.data.subarray(src, src + cw), y * cw);
      ec.data.fill(0, src, src + cw);
    }
    for (let y = 0; y < ch; y++) {
      const ty = cy0 + y + oy;
      if (ty < 0 || ty >= ec.gh) continue;
      for (let x = 0; x < cw; x++) {
        const tx = cx0 + x + ox;
        if (tx < 0 || tx >= ec.gw) continue;
        ec.data[ty * ec.gw + tx] = block[y * cw + x];
      }
    }
    return true;
  }

  /** Залить выделение водой: единственное разрушающее действие лассо. */
  function fillRegionWithWater() {
    const doc = state.doc;
    const region = state.region;
    if (!doc || !region || !Region) return;
    const sel = Region.pieceOf(doc.mask, doc.w, doc.h, region.pts);
    if (!sel) return;
    const rect = sel.rect;
    const before = extractRect(doc.mask, rect, doc.w);
    Region.eraseBySel(doc.mask, doc.w, sel);
    const after = extractRect(doc.mask, rect, doc.w);
    const hydro = pruneHydroToLand(null);
    const entry = { type: 'mask', rect, before, after };
    if (hydro) entry.hydro = hydro;
    state.undo.push(entry);
    if (state.undo.length > 40) state.undo.shift();
    state.redo.length = 0;
    state.regionSel = Region.pieceOf(doc.mask, doc.w, doc.h, region.pts);
    markHydroStale();
    if (state.view) state.view.clearScratch();
    requestFlush(rect);
    setDirty(true);
    syncRegionPanel();
    updateMeta();
    updateHint();
    drawScene();
  }

  /** Заполнить лассо сушей, сохранив мягкий край контура и одну отмену. */
  function fillRegionWithLand() {
    const doc = state.doc;
    const region = state.region;
    if (!doc || !region || !Region) return;
    const rect = Region.bboxOf(region.pts, doc.w, doc.h);
    if (!rect) return;
    const cov = Region.coverage(region.pts, rect);
    const before = extractRect(doc.mask, rect, doc.w);
    const rw = rect.x1 - rect.x0;
    let changed = false;
    for (let y = rect.y0; y < rect.y1; y++) {
      const row = y * doc.w + rect.x0;
      const src = (y - rect.y0) * rw;
      for (let x = 0; x < rw; x++) {
        const value = cov[src + x];
        if (value > doc.mask[row + x]) {
          doc.mask[row + x] = value;
          changed = true;
        }
      }
    }
    if (!changed) return;
    const after = extractRect(doc.mask, rect, doc.w);
    state.undo.push({ type: 'mask', rect, before, after });
    if (state.undo.length > 40) state.undo.shift();
    state.redo.length = 0;
    state.regionSel = Region.pieceOf(doc.mask, doc.w, doc.h, region.pts);
    markHydroStale();
    if (state.view) state.view.clearScratch();
    requestFlush(rect);
    setDirty(true);
    syncRegionPanel();
    updateMeta();
    updateHint();
    drawScene();
  }

  // --------------------------------------------------------------- события

  function onPointerDown(e) {
    trackPointer(e);
    if (heldWater && e.button === 0 && !state.spaceDown) heldWater.used = true;
    if (state.climatePanel && !state.biomePanel && e.button === 0 && !state.spaceDown) {
      const world = worldFromEvent(e);
      if (window.AF.SeasonView.select(world.x, world.y)) drawScene();
      else if (state.climateSection === 'world' && state.doc?.climate) {
        const eq = state.doc.equatorAt();
        const tolerance = 10 / Math.max(0.05, state.view.zoom);
        if (eq != null && state.doc.visibility?.equator !== false && Math.abs(world.y - eq * state.doc.h) <= tolerance) {
          beginClimateEdit();
          state.equatorDrag = true;
          try { el.canvas.setPointerCapture(e.pointerId); } catch { /* синтетическое событие */ }
        }
      }
      e.preventDefault();
      return;
    }
    if (state.areaDraw) { e.preventDefault(); return; }
    if (state.drawPicker && canPickDrawingSample() && e.button === 0 && !state.spaceDown && !state.panning) {
      pickDrawingSample(worldFromEvent(e)); e.preventDefault(); return;
    }
    if (state.climatePanel && state.biomePanel && e.button === 0 && !state.spaceDown) {
      if (biomeStroke) return;
      const point = worldFromEvent(e), doc = state.doc, mode = $('biome-mode').value;
      if (point.x < 0 || point.y < 0 || point.x >= doc.w || point.y >= doc.h) return;
      if (mode === 'pick') {
        const id = doc.atlasBiomeAt(point.x, point.y);
        if (id >= 0 && doc.mask[Math.floor(point.y)*doc.w+Math.floor(point.x)] >= 128) {
          $('biome-choice').value = String(id);
          $('biome-choice').onchange();
          $('biome-mode').value = 'paint';
        }
      } else {
        if (paintWithArea()) {
          startAreaDraw(point, e, 'biome');
          e.preventDefault(); return;
        }
        biomeStroke = { doc, pointer: e.pointerId, last: point, before: new Map(),
          value: mode === 'restore' ? undefined : Number($('biome-choice').value),
          radius: Number($('biome-diameter').value)/2 };
        try { el.canvas.setPointerCapture(e.pointerId); } catch { /* синтетическое событие */ }
        paintBiomeSegment(point);
      }
      e.preventDefault();
      return;
    }
    if ((state.tectonicsOverview || (state.plateEdit && (state.geoInspect || state.tectonicsSection === 'events'))) &&
        e.button === 0 && !state.spaceDown) {
      if (state.plateEdit && state.geoForm === 'new') pickGeologicPoint(worldFromEvent(e));
      else inspectGeology(worldFromEvent(e));
      e.preventDefault();
      return;
    }
    if (state.chunkProject && e.button === 0 && !chunkTools.has(state.tool) && !state.spaceDown) return;
    if (e.button === 1 || (e.button === 2 && state.controls && state.controls.rightPan) ||
      (state.tool === 'pan' && !state.plateEdit) || state.spaceDown) {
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

    if (state.tool === 'ruler' && !state.plateEdit) {
      if (!state.ruler || state.ruler.done) state.ruler = { a: world, b: world, done: false };
      else state.ruler = { ...state.ruler, b: world, done: true };
      updateHint();
      drawScene();
      e.preventDefault();
      return;
    }

    // Редактор плит перехватывает левую кнопку: клик по ядру — выбор и
    // перетаскивание, по концу стрелки — скорость. Пустой клик снимает выбор,
    // но не начинает мазок.
    if (state.plateEdit) {
      if (state.doc.plateEdits && state.doc.plateEdits.mode !== 'plate') {
        plateObjectDown(world, e);
        e.preventDefault();
        return;
      }
      const hit = plateHitAt(world);
      if (hit) {
        state.plateSel = hit.index;
        if (state.doc) state.doc.plateSel = hit.index;
        state.plateDrag = { index: hit.index, mode: hit.mode };
        syncPlatePanel();
        updateHint();
        drawScene();
        try { el.canvas.setPointerCapture(e.pointerId); } catch { /* синтетическое событие */ }
      } else {
        state.plateSel = -1;
        if (state.doc) state.doc.plateSel = -1;
        state.plateDrag = null;
        syncPlatePanel();
        updateHint();
        drawScene();
      }
      e.preventDefault();
      return;
    }

    if (canChooseDrawMethod() && !state.climatePanel &&
      (['marsh','forest'].includes(state.tool) || (state.tool === 'country' && state.countryDraw?.provinceOf == null) ||
        (state.tool === 'height' && paintWithArea()))) {
      startAreaDraw(world, e);
      e.preventDefault(); return;
    }
    if (state.tool === 'forest' && !state.plateEdit && !state.climatePanel) {
      forestEditor.down(world);
      try { el.canvas.setPointerCapture(e.pointerId); } catch { /* синтетическое событие */ }
      e.preventDefault(); return;
    }
    if (state.tool === 'city') {
      if (!state.climatePanel) previewCity(world);
      e.preventDefault();
      return;
    }

    if (state.tool === 'lasso') {
      // клик внутри готового выделения тянет материк, клик снаружи начинает
      // новое лассо: иначе готовое выделение нечем ни сдвинуть, ни перерисовать
      if (state.region && Region && Region.pointInPoly(state.region.pts, world.x, world.y) &&
        beginRegionDrag(world)) {
        try { el.canvas.setPointerCapture(e.pointerId); } catch { /* синтетическое событие */ }
        updateHint();
        drawScene();
        e.preventDefault();
        return;
      }
      startRegionDraw(world);
      try { el.canvas.setPointerCapture(e.pointerId); } catch { /* синтетическое событие */ }
      updateHint();
      drawScene();
      e.preventDefault();
      return;
    }

    if (state.tool === 'country') {
      // Пока контур не замкнут, каждый клик добавляет точку (протяжка — много),
      // а клик по первой точке замыкает. До начала контура клик внутри страны
      // выбирает её и тянет: иначе готовую границу нечем поправить.
      if (state.countryDraw) {
        if (countryNearFirst(world)) finishCountryDraw();
        else {
          appendCountryPoint(world);
          state.countryDrawing = true;
        }
      } else {
        const hit = countryHitAt(world);
        if (hit) {
          selectCountry(hit.country.id);
          state.provinceIndex = (hit.country.provinces || []).findIndex(p =>
            Countries.pointIn({ parts: [p.pts] }, world.x, world.y));
          syncProvincePanel(hit.country);
          beginCountryDrag(world, hit);
        } else {
          if (state.countrySel != null) selectCountry(null);
          startCountryDraw(world);
        }
      }
      try { el.canvas.setPointerCapture(e.pointerId); } catch { /* синтетическое событие */ }
      e.preventDefault();
      return;
    }

    if (state.tool === 'marsh') {
      // контур: каждый клик добавляет точку, протяжка — много точек;
      // замыкание — клик у первой точки, двойной клик или Enter
      startMarshDraw(world);
      try { el.canvas.setPointerCapture(e.pointerId); } catch { /* синтетическое событие */ }
      e.preventDefault();
      return;
    }

    if (state.tool === 'river-erase') {
      if (!state.riverErase && state.doc) {
        state.riverErase = { pointerId: e.pointerId, radius: state.riverEraseBrush.size / 2, pts: [[world.x, world.y]] };
        try { el.canvas.setPointerCapture(e.pointerId); } catch { /* синтетическое событие */ }
        drawScene();
      }
      e.preventDefault();
      return;
    }

    if (state.tool === 'river') {
      startWaterDraw(world, e.pointerId);
      try { el.canvas.setPointerCapture(e.pointerId); } catch { /* синтетическое событие */ }
      e.preventDefault();
      return;
    }

    if (state.tool === 'text') {
      // клик по надписи — выбрать её, клик по пустому месту — поставить новую
      const hit = labelAt(world);
      if (hit) {
        selectLabel(hit.id);
        updateHint();
        drawScene();
        if (el.labelText) el.labelText.focus();
      } else {
        const created = addLabel(world);
        if (!created) return;
        updateHint();
        drawScene();
        // сразу в фокус: человек набирает текст, а не ищет поле
        if (el.labelText) {
          el.labelText.focus();
          el.labelText.select();
        }
      }
      e.preventDefault();
      return;
    }

    if (state.tool === 'stamp') {
      const asset = state.selectedAsset;
      if (!asset) return;
      // Картинка могла ещё не догрузиться: не теряем клик, а ставим символ,
      // когда она придёт. Если человек успел выбрать другой — отменяем.
      if (!asset.img) {
        const target = { x: world.x, y: world.y };
        const pending = state.pendingStamp;
        if (pending && pending.asset === asset) {
          pending.targets.push(target);
        } else {
          state.pendingStamp = { asset, before: snapshotStamps(), targets: [target] };
        }
        updateHint();
        ensureAssetImage(asset).then((img) => {
          const job = state.pendingStamp;
          if (!job || job.asset !== asset || state.tool !== 'stamp') return;
          state.pendingStamp = null;
          if (!img) {
            updateHint();
            return;
          }
          for (const point of job.targets) addStamp(point);
          commitStamps(job.before);
          updateHint();
          drawScene();
        });
        e.preventDefault();
        return;
      }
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
      // В чанках остальные объекты доступны только для просмотра.
      if (state.chunkProject) {
        state.citySel = state.doc.cities.findLast(c => window.AF.CityPreview.contains(c, world))?.id || null;
        syncPanelModes();
        updateHint();
        drawScene();
        e.preventDefault();
        return;
      }
      if (state.citySel) {
        state.citySel = null;
        syncPanelModes();
      }
      const hit = waterHitAt(world);
      // Уже выбранная вода хватается первой: за неё тянут узлы/фичу целиком.
      const held = hit && state.waterSel && hit.kind === state.waterSel.kind && hit.id === state.waterSel.id;
      // Ручки выбранной надписи ловятся раньше самой надписи: за уголок тянут
      // масштаб, за кружок — поворот, за кость — изгиб.
      const activeLabel = held ? null : selectedLabel();
      const handle = activeLabel ? labelHandleAt(world, activeLabel) : null;
      if (handle) {
        beginLabelHandle(handle, world);
        try { el.canvas.setPointerCapture(e.pointerId); } catch { /* синтетическое событие */ }
        updateHint();
        drawScene();
        e.preventDefault();
        return;
      }
      // Надписи лежат поверх карты и воды: клик по ним должен выбирать надпись.
      const labelHit = held ? null : labelAt(world);
      if (labelHit) {
        selectLabel(labelHit.id);
        state.dragLabel = {
          id: labelHit.id,
          ox: labelHit.x,
          oy: labelHit.y,
          startX: world.x,
          startY: world.y,
          before: snapshotLabels(),
          moved: false
        };
        try { el.canvas.setPointerCapture(e.pointerId); } catch { /* синтетическое событие */ }
        updateHint();
        drawScene();
        e.preventDefault();
        return;
      }
      // Alt+клик по узлу удаляет узел у страны, реки или болота, а не тянет фичу.
      if (e.altKey && state.countrySel && deleteCountryNode(world)) {
        e.preventDefault();
        return;
      }
      if (e.altKey && state.waterSel) {
        if (state.waterSel.kind === 'marsh') deleteMarshNode(world);
        else deleteWaterNode(world);
        e.preventDefault();
        return;
      }
      const index = held ? -1 : stampIndexAt(world);
      const forest = index < 0 && !held && !hit && forestEditor?.hit(world);
      if (forest) {
        setTool('forest'); forestEditor.open(forest);
        e.preventDefault(); return;
      }
      const city = index < 0 && !held && state.doc.cities?.findLast(c => window.AF.CityPreview.contains(c, world));
      if (city) {
        state.citySel = city.id;
        state.sel = [];
        state.labelSel = null;
        state.waterSel = null;
        state.waterNodeSel = null;
        state.countrySel = null;
        state.countryNodeSel = null;
        syncWaterPanel();
        syncLabelPanel();
        syncCountryPanel();
        syncPanelModes();
        updateHint();
        drawScene();
        e.preventDefault();
        return;
      }
      if (index < 0 && hit) {
        selectWater(hit);
        state.labelSel = null;
        syncLabelPanel();
        beginWaterDrag(world);
        try { el.canvas.setPointerCapture(e.pointerId); } catch { /* синтетическое событие */ }
        updateHint();
        drawScene();
        e.preventDefault();
        return;
      }
      // Страна в «Правке» ловится только за кромку: иначе её контур
      // перекрывал бы символы, реки и надписи, которые лежат поверх карты.
      if (index < 0 && !hit) {
        const countryHit = countryHitAt(world, { inside: false });
        if (countryHit) {
          selectCountry(countryHit.country.id);
          beginCountryDrag(world, countryHit);
          try { el.canvas.setPointerCapture(e.pointerId); } catch { /* синтетическое событие */ }
          updateHint();
          drawScene();
          e.preventDefault();
          return;
        }
      }

      if (index < 0) {
        // протяжка по пустому месту — рамка выделения
        state.waterSel = null;
        state.labelSel = null;
        state.countrySel = null;
        state.countryNodeSel = null;
        syncWaterPanel();
        syncLabelPanel();
        syncCountryPanel();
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

      state.waterSel = null;
      state.labelSel = null;
      syncWaterPanel();
      syncLabelPanel();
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

    if (state.tool === 'height') {
      if (!(state.doc && state.doc.hydro && state.doc.hydro.elevCoarse)) {
        updateHint();
        return;
      }
      try { el.canvas.setPointerCapture(e.pointerId); } catch { /* синтетическое событие */ }
      startHeightStroke(world, e.altKey);
      updateHint();
      drawScene();
      e.preventDefault();
      return;
    }

    const mode = state.tool === 'water' || state.tool === 'lake' ? 'water' : 'land';
    try { el.canvas.setPointerCapture(e.pointerId); } catch { /* синтетическое событие */ }
    if (paintWithArea()) {
      startAreaDraw(world, e);
      e.preventDefault();
      return;
    }
    startPaint(world, mode, pressure);
    e.preventDefault();
  }

  function onPointerMove(e) {
    trackPointer(e);
    if (state.areaDraw) {
      if (e.pointerId === state.areaDraw.pointerId) appendAreaPoint(worldFromEvent(e), e.shiftKey);
      drawScene();
      return;
    }
    if (biomeStroke && biomeStroke.pointer === e.pointerId) {
      paintBiomeSegment(worldFromEvent(e));
      return;
    }

    if (!state.panning && forestEditor?.drawing) {
      forestEditor.move(worldFromEvent(e)); e.preventDefault(); return;
    }

    if (state.panning) {
      const dx = e.clientX - state.panStart.x;
      const dy = e.clientY - state.panStart.y;
      state.panStart = { x: e.clientX, y: e.clientY };
      state.view.panBy(dx, dy);
      drawScene();
      return;
    }

    if ((state.plateEdit || state.tectonicsOverview) && !state.panning) {
      if (state.plateDrag) movePlateDrag(worldFromEvent(e));
      else if (state.doc.plateEdits?.placing) drawScene();
      return;
    }
    if (state.tool === 'ruler' && state.ruler && !state.ruler.done) {
      state.ruler.b = worldFromEvent(e);
      updateHint();
      drawScene();
      return;
    }

    // лассо: тянем выделение или дорисовываем контур
    if (state.regionDrag) {
      applyRegionDrag(worldFromEvent(e));
      return;
    }
    if (state.regionDraw) {
      appendRegionPoint(worldFromEvent(e));
      drawScene();
      return;
    }

    if (state.equatorDrag) {
      const world = worldFromEvent(e);
      const cp = worldClimate(state.doc);
      if (cp && state.doc) {
        const eq = clamp(world.y / Math.max(1, state.doc.h), 0.15, 0.85);
        cp.equator = eq;
        // линия и стрелки читают живое значение, поля климата — старое, пока
        // палец не отпущен: пересборка стоит 0.1–0.4 с
        if (state.doc.climate) state.doc.climate.equator = eq;
        syncClimatePanel();
        drawScene();
      }
      return;
    }


    if (state.labelHandleDrag) {
      moveLabelHandle(worldFromEvent(e));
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

    if (state.dragLabel) {
      const drag = state.dragLabel;
      const world = worldFromEvent(e);
      const label = state.labels.find((l) => l.id === drag.id);
      if (label) {
        const dx = world.x - drag.startX;
        const dy = world.y - drag.startY;
        label.x = drag.ox + dx;
        label.y = drag.oy + dy;
        drag.moved = drag.moved || Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5;
        drawScene();
      }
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

    if (state.countryDrag) {
      moveCountryDrag(worldFromEvent(e));
      return;
    }

    if (state.countryDraw && state.countryDrawing) {
      appendCountryPoint(worldFromEvent(e));
      return;
    }

    if (state.marshDraw && state.marshDrawing) {
      appendMarshPoint(worldFromEvent(e));
      return;
    }

    if (state.waterDrag) {
      const world = worldFromEvent(e);
      moveWaterDrag(world);
      return;
    }

    if (state.riverErase) {
      if (e.pointerId === state.riverErase.pointerId) {
        appendRiverErase(worldFromEvent(e));
        drawScene();
      }
      return;
    }

    if (state.waterDraw) {
      if (state.waterDraw.gesture?.pointerId === e.pointerId) appendWaterPoint(worldFromEvent(e));
      drawScene();
      return;
    }

    if (state.heightStroke) {
      heightStrokeTo(worldFromEvent(e));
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
    if (state.areaDraw) {
      if (e.pointerId !== state.areaDraw.pointerId) return;
      if (e.type === 'pointercancel') { cancelAreaDraw(); drawScene(); }
      else { appendAreaPoint(worldFromEvent(e), e.shiftKey); finishAreaDraw(); }
      return;
    }
    if (biomeStroke && biomeStroke.pointer === e.pointerId) {
      if (e.type === 'pointerup') paintBiomeSegment(worldFromEvent(e));
      finishBiomeStroke();
      return;
    }
    if (!state.panning && forestEditor?.drawing) {
      forestEditor.up(worldFromEvent(e)); e.preventDefault(); return;
    }
    if (state.equatorDrag) {
      state.equatorDrag = false;
      applyClimateSliders();
      updateHint();
      drawScene();
      return;
    }
    if (state.panning) {
      state.panning = false;
      el.stage.classList.remove('panning');
      rememberProjectRegionCamera();
      drawScene();
      return;
    }
    if (state.plateDrag) {
      const volcano = state.plateDrag.mode === 'volcano';
      state.plateDrag = null;
      finishPlateChange();
      if (volcano) syncGeoCard();
      updateHint();
      drawScene();
      return;
    }
    if (state.regionDrag) {
      endRegionDrag();
      return;
    }
    if (state.regionDraw) {
      finishRegionDraw();
      return;
    }
    if (state.countryDrag) {
      endCountryDrag();
      return;
    }
    if (state.countryDraw) {
      state.countryDrawing = false;
      const world = worldFromEvent(e);
      if (countryNearFirst(world)) finishCountryDraw();
      else drawScene();
      return;
    }
    if (state.marshDraw) {
      state.marshDrawing = false;
      const world = worldFromEvent(e);
      if (marshNearFirst(world)) finishMarshDraw();
      else drawScene();
      return;
    }
    if (state.waterDrag) {
      endWaterDrag();
      return;
    }
    if (state.riverErase) {
      if (e.pointerId !== state.riverErase.pointerId) return;
      if (e.type === 'pointercancel') {
        state.riverErase = null;
        drawScene();
      } else {
        appendRiverErase(worldFromEvent(e));
        finishRiverErase();
      }
      return;
    }
    if (state.waterDraw?.gesture) {
      endWaterGesture(e);
      return;
    }
    if (state.labelHandleDrag) {
      const drag = state.labelHandleDrag;
      state.labelHandleDrag = null;
      if (drag.moved) finishLabelEdit();
      else state.labelEditBefore = null;
      updateHint();
      drawScene();
      return;
    }
    if (state.dragLabel) {
      const drag = state.dragLabel;
      state.dragLabel = null;
      if (drag.moved) commitLabels(drag.before);
      updateHint();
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
    if (state.heightStroke) {
      commitHeightStroke();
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
    // Ctrl+колесо — размер активной кисти (если не выключено в настройках мыши).
    // Обычное колесо зумит с учётом скорости и инверсии, Shift+колесо — панорама.
    const C = window.AF.Controls;
    const controls = C ? C.normalize(state.controls) : null;
    if ((e.ctrlKey || e.metaKey) && (!controls || controls.wheelBrush)) {
      wheelBrush(e.deltaY);
      return;
    }
    if (!e.shiftKey) {
      const factor = C ? C.zoomFactor(e.deltaY, controls) : Math.exp(-e.deltaY * 0.0016);
      state.view.zoomAt(state.pointer.x, state.pointer.y, factor);
      rememberProjectRegionCamera();
      drawScene();
      updateZoomLabel();
      return;
    }
    state.view.panBy(-e.deltaX, -e.deltaY);
    rememberProjectRegionCamera();
    drawScene();
  }

  /** Размер кисти от колеса: шаг пропорционален текущему размеру, 10–700 px. */
  function wheelBrush(deltaY) {
    if (!Number.isFinite(deltaY) || deltaY === 0) return;
    const C = window.AF.Controls;
    const factor = C ? C.brushFactor(deltaY, state.controls) : Math.exp(-deltaY * 0.0015);
    const tool = brushContext();
    if (tool === 'river') {
      if (state.waterSel) return;
      setWaterWidth(state.waterWidth + Math.sign(factor - 1), true);
      maybeSaveTools();
    } else if (tool === 'biome') {
      const size = $('biome-diameter');
      size.value = Number(size.value) + Math.sign(factor - 1) * Number(size.step);
      size.dispatchEvent(new Event('input'));
    } else {
      setBrushSize(activeBrush().size * factor);
    }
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

  /** Натуральные размеры символа: у пропавшего файла — сохранённые в карте. */
  function stampDims(s) {
    return {
      w: (s.img && s.img.width) || s.w || 120,
      h: (s.img && s.img.height) || s.h || 120
    };
  }

  /** Верхний символ под точкой: проверка в локальных координатах с учётом поворота. */
  function stampIndexAt(world) {
    for (let i = state.stamps.length - 1; i >= 0; i--) {
      const s = state.stamps[i];
      if (!layerEditable(layerOf(s))) continue;
      const dims = stampDims(s);
      const w = dims.w * s.scale;
      const h = dims.h * s.scale;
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
    const dims = stampDims(s);
    const hw = (dims.w * s.scale) / 2;
    const hh = (dims.h * s.scale) / 2;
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
      if (!layerEditable(layerOf(s))) return false;
      const b = stampBounds(s);
      return b.x1 >= rect.x0 && b.x0 <= rect.x1 && b.y1 >= rect.y0 && b.y0 <= rect.y1;
    });
  }

  /** Поставить символ без записи в историю: её пишет вызывающий (клик или мазок-рассыпка). */
  function addStamp(world) {
    const asset = state.selectedAsset;
    if (!asset || !asset.img) return false;
    const layer = layerForNewObject();
    if (!layer) {
      alert(T('Все слои заперты или скрыты — снимите замок хотя бы с одного слоя.'));
      return false;
    }
    const jitter = state.stampJitter;
    const mult = assetSizeMulOf(asset);
    const scale = jitter ? stampScale() * mult * (0.86 + Math.random() * 0.28) : stampScale() * mult;
    const rot = jitter ? (Math.random() * 2 - 1) * 0.26 : 0;
    const pack = packMetaOf(asset);
    state.stamps.push({
      id: state.nextStampId++,
      name: asset.name,
      rel: asset.rel,
      img: asset.img,
      w: asset.w || (asset.img && asset.img.width) || 0,
      h: asset.h || (asset.img && asset.img.height) || 0,
      x: world.x + pack.offsetX * scale,
      y: world.y + pack.offsetY * scale,
      scale,
      rot,
      layer: layer.id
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
    if (state.chunkProject) return;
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
    if (state.chunkProject) return;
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

  // ---------------------------------------------------------- слои и надписи

  const LAYER_MAIN = 'layer-main';

  function normalizeMapLayers(raw) {
    const list = Array.isArray(raw) ? raw : [];
    const out = [];
    const used = new Set();
    list.forEach((item, i) => {
      if (!item || typeof item !== 'object') return;
      let id = String(item.id || '').replace(/[^a-zA-Z0-9_-]/g, '') || `layer-${i + 1}`;
      while (used.has(id)) id += '-2';
      used.add(id);
      out.push({
        id,
        // Пустое имя — «слой по умолчанию»: подпись собирается при показе на
        // текущем языке и в файл не пишется, иначе карта запоминает язык.
        name: String(item.name || '').slice(0, 60),
        visible: item.visible !== false,
        locked: item.locked === true,
        opacity: clamp(Number(item.opacity == null ? 1 : item.opacity), 0, 1)
      });
    });
    if (!out.length) out.push({ id: LAYER_MAIN, name: '', visible: true, locked: false, opacity: 1 });
    return out;
  }

  /**
   * Имя слоя для показа: своё или вычисленное по месту в стопке.
   * Так один и тот же слой называется «Основной» по-русски и `Main`
   * по-английски, а в файле не остаётся чужого языка.
   */
  function layerName(layer, index) {
    const own = String((layer && layer.name) || '').trim();
    if (own) return own;
    const i = typeof index === 'number' ? index : state.mapLayers.indexOf(layer);
    return i <= 0 ? T('Основной') : T('Слой {n}', { n: i + 1 });
  }

  function resetMapLayers() {
    state.mapLayers = normalizeMapLayers(null);    state.mapLayerSel = state.mapLayers[0].id;
    state.nextLayerId = 2;
  }

  function nextLayerIdFromLayers() {
    let max = 1;
    for (const layer of state.mapLayers) {
      const m = /^layer-(\d+)$/.exec(layer.id);
      if (m) max = Math.max(max, Number(m[1]));
    }
    return max + 1;
  }

  function layerById(id) {
    return state.mapLayers.find((layer) => layer.id === id) || null;
  }

  /** Слой объекта; объекты старых карт без layer попадают в нижний слой. */
  function layerOf(item) {
    return layerById(item && item.layer) || state.mapLayers[0] || null;
  }

  function activeMapLayer() {
    return layerById(state.mapLayerSel) || state.mapLayers[0] || null;
  }

  const layerEditable = (layer) => !!layer && layer.visible !== false && layer.locked !== true;

  /** Слой для нового объекта: активный, если он не заперт и виден; иначе первый подходящий. */
  function layerForNewObject() {
    const active = activeMapLayer();
    if (layerEditable(active)) return active;
    return state.mapLayers.find(layerEditable) || null;
  }

  let labelMeasureCtx = null;
  function labelMeasure() {
    if (!labelMeasureCtx) labelMeasureCtx = document.createElement('canvas').getContext('2d');
    return labelMeasureCtx;
  }

  function measureLabelDim(label) {
    return window.AF.measureLabel(labelMeasure(), label);
  }

  function normalizeBones(raw) {
    const b = raw && typeof raw === 'object' ? raw : {};
    return {
      left: clamp(Number(b.left) || 0, -4000, 4000),
      mid: clamp(Number(b.mid) || 0, -4000, 4000),
      right: clamp(Number(b.right) || 0, -4000, 4000)
    };
  }

  function boneRange(label) {
    const b = normalizeBones(label.bones);
    return {
      ...b,
      lo: Math.min(0, b.left, b.mid, b.right),
      hi: Math.max(0, b.left, b.mid, b.right)
    };
  }

  /** Рамка выделения с учётом костей: кости могут выйти за обычный текст. */
  function labelFrameDims(label, zoom) {
    const dim = measureLabelDim(label);
    const b = boneRange(label);
    const pad = 5 / (zoom || 1);
    return {
      dim,
      b,
      pad,
      left: -dim.w / 2 - pad,
      right: dim.w / 2 + pad,
      top: -dim.h / 2 + b.lo - pad,
      bottom: dim.h / 2 + b.hi + pad
    };
  }

  function labelBounds(label) {
    const dim = measureLabelDim(label);
    const b = boneRange(label);
    const hw = dim.w / 2 + 2;
    const top = -dim.h / 2 + b.lo - 2;
    const bottom = dim.h / 2 + b.hi + 2;
    const c = Math.cos(label.rot || 0);
    const sn = Math.sin(label.rot || 0);
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const dx = sx * hw;
      const dy = sy > 0 ? bottom : top;
      const px = label.x + dx * c - dy * sn;
      const py = label.y + dx * sn + dy * c;
      if (px < x0) x0 = px;
      if (py < y0) y0 = py;
      if (px > x1) x1 = px;
      if (py > y1) y1 = py;
    }
    return { x0, y0, x1, y1 };
  }

  /** Верхняя надпись под точкой на видимом и незапертом слое. */
  function labelAt(world) {
    for (let i = state.mapLayers.length - 1; i >= 0; i--) {
      const layer = state.mapLayers[i];
      if (!layerEditable(layer)) continue;
      for (let j = state.labels.length - 1; j >= 0; j--) {
        const l = state.labels[j];
        if (layerOf(l) !== layer) continue;
        let dx = world.x - l.x;
        let dy = world.y - l.y;
        if (l.rot) {
          const c = Math.cos(-l.rot);
          const sn = Math.sin(-l.rot);
          const rx = dx * c - dy * sn;
          const ry = dx * sn + dy * c;
          dx = rx;
          dy = ry;
        }
        const dim = measureLabelDim(l);
        const b = boneRange(l);
        const top = -dim.h / 2 + b.lo;
        const bottom = dim.h / 2 + b.hi;
        if (Math.abs(dx) <= dim.w / 2 && dy >= top && dy <= bottom) return l;
      }
    }
    return null;
  }

  /** Локальные координаты точки внутри надписи (до поворота). */
  function labelLocalPoint(label, world) {
    const dx = world.x - label.x;
    const dy = world.y - label.y;
    const c = Math.cos(-(label.rot || 0));
    const sn = Math.sin(-(label.rot || 0));
    return { x: dx * c - dy * sn, y: dx * sn + dy * c };
  }

  /** Какая ручка надписи под точкой: поворот, уголок или кость. */
  function labelHandleAt(world, label) {
    const zoom = state.view ? state.view.zoom : 1;
    const f = labelFrameDims(label, zoom);
    const tol = 10 / zoom;
    const points = [{ mode: 'rotate', x: 0, y: f.top - 12 / zoom }];
    if (state.labelBonesOn) {
      const half = f.dim.w / 2;
      points.push(
        { mode: 'bone', bone: 'left', x: -half, y: f.b.left },
        { mode: 'bone', bone: 'mid', x: 0, y: f.b.mid },
        { mode: 'bone', bone: 'right', x: half, y: f.b.right }
      );
    }
    points.push(
      { mode: 'scale', x: f.left, y: f.top },
      { mode: 'scale', x: f.right, y: f.top },
      { mode: 'scale', x: f.left, y: f.bottom },
      { mode: 'scale', x: f.right, y: f.bottom }
    );
    const c = Math.cos(label.rot || 0);
    const sn = Math.sin(label.rot || 0);
    let best = null;
    let bestDist = tol;
    for (const p of points) {
      const px = label.x + p.x * c - p.y * sn;
      const py = label.y + p.x * sn + p.y * c;
      const d = Math.hypot(world.x - px, world.y - py);
      if (d <= bestDist) {
        bestDist = d;
        best = p;
      }
    }
    return best;
  }

  function syncLabelGeometryFields() {
    const label = selectedLabel();
    if (!label) return;
    if (el.labelSize) {
      el.labelSize.value = String(clamp(Number(label.size) || 48, 8, 400));
      el.labelSizeVal.textContent = `${Math.round(Number(label.size) || 48)} px`;
    }
    if (el.labelRot) {
      const deg = Math.round(((label.rot || 0) * 180) / Math.PI);
      el.labelRot.value = String(Math.max(-180, Math.min(180, deg)));
      el.labelRotVal.textContent = `${deg}°`;
    }
    if (el.labelBend) {
      const mid = Math.round(normalizeBones(label.bones).mid);
      el.labelBend.value = String(Math.max(-500, Math.min(500, mid)));
      el.labelBendVal.textContent = `${mid} px`;
    }
  }

  function beginLabelHandle(handle, world) {
    const label = selectedLabel();
    if (!label) return false;
    beginLabelEdit();
    const startLocal = labelLocalPoint(label, world);
    state.labelHandleDrag = {
      ...handle,
      labelId: label.id,
      startSize: clamp(Number(label.size) || 48, 8, 400),
      startRot: label.rot || 0,
      startBones: normalizeBones(label.bones),
      startLocal,
      startDist: Math.max(0.001, Math.hypot(world.x - label.x, world.y - label.y)),
      startAngle: Math.atan2(world.y - label.y, world.x - label.x),
      moved: false
    };
    return true;
  }

  function moveLabelHandle(world) {
    const drag = state.labelHandleDrag;
    if (!drag) return;
    const label = state.labels.find((l) => l.id === drag.labelId);
    if (!label) return;
    if (drag.mode === 'rotate') {
      const angle = Math.atan2(world.y - label.y, world.x - label.x);
      label.rot = wrapAngle(drag.startRot + (angle - drag.startAngle));
    } else if (drag.mode === 'scale') {
      const dist = Math.hypot(world.x - label.x, world.y - label.y);
      const ratio = Math.max(0.05, dist / drag.startDist);
      const size = clamp(drag.startSize * ratio, 8, 400);
      const shape = size / drag.startSize;
      label.size = size;
      label.bones = {
        left: drag.startBones.left * shape,
        mid: drag.startBones.mid * shape,
        right: drag.startBones.right * shape
      };
    } else if (drag.mode === 'bone') {
      const local = labelLocalPoint(label, world);
      const delta = local.y - drag.startLocal.y;
      const bones = normalizeBones(label.bones);
      bones[drag.bone] = clamp(drag.startBones[drag.bone] + delta, -4000, 4000);
      label.bones = bones;
    }
    drag.moved = true;
    setDirty(true);
    drawScene();
    syncLabelGeometryFields();
  }

  function selectedLabel() {
    return state.labels.find((l) => l.id === state.labelSel) || null;
  }

  function selectLabel(id) {
    state.labelSel = id || null;
    if (id) {
      state.sel = [];
      state.waterSel = null;
      state.waterWidthEdit = null;
      state.marquee = null;
    }
    syncWaterPanel();
    syncLabelPanel();
    syncPanelModes();
    updateHint();
    drawScene();
  }

  function snapshotLabels() {
    return state.labels.map((l) => ({ ...l, bones: { ...normalizeBones(l.bones) } }));
  }

  const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

  function pushUndo(entry) {
    state.undo.push(entry);
    if (state.undo.length > 40) state.undo.shift();
    state.redo.length = 0;
  }

  function commitLabels(before) {
    const after = snapshotLabels();
    if (sameJson(before, after)) return;
    pushUndo({ type: 'labels', before, after });
    setDirty(true);
    updateMeta();
    syncLabelPanel();
  }

  function commitLayers(before) {
    const after = state.mapLayers.map((l) => ({ ...l }));
    if (sameJson(before, after)) return;
    pushUndo({ type: 'layers', before, after });
    setDirty(true);
    updateMeta();
  }

  /** Добавить надпись и сразу выбрать её: текст набирается в панели справа. */
  function addLabel(world) {
    const layer = layerForNewObject();
    if (!layer) {
      alert(T('Все слои заперты или скрыты — снимите замок хотя бы с одного слоя.'));
      return null;
    }
    const before = snapshotLabels();
    const label = {
      id: state.nextLabelId++,
      text: T('Надпись'),
      x: world.x,
      y: world.y,
      size: state.labelDefaults.size,
      font: state.labelDefaults.font,
      color: state.labelDefaults.color || paletteColor('coast'),
      halo: state.labelDefaults.halo,
      haloColor: state.labelDefaults.haloColor || paletteColor('land'),
      bold: !!state.labelDefaults.bold,
      italic: !!state.labelDefaults.italic,
      rot: 0,
      bones: { left: 0, mid: 0, right: 0 },
      layer: layer.id
    };
    state.labels.push(label);
    state.labelSel = label.id;
    state.sel = [];
    state.waterSel = null;
    commitLabels(before);
    syncWaterPanel();
    syncLabelPanel();
    return label;
  }

  function editSelectedLabel(mutate) {
    const label = selectedLabel();
    if (!label) return;
    const before = state.labelEditBefore || snapshotLabels();
    mutate(label);
    state.labelEditBefore = before;
    setDirty(true);
    drawScene();
  }

  function beginLabelEdit() {
    if (!state.labelEditBefore) state.labelEditBefore = snapshotLabels();
  }

  function finishLabelEdit() {
    if (!state.labelEditBefore) return;
    const before = state.labelEditBefore;
    state.labelEditBefore = null;
    // последняя правка становится образцом для следующей надписи
    const label = selectedLabel();
    if (label) {
      state.labelDefaults.size = label.size;
      state.labelDefaults.font = label.font;
      state.labelDefaults.color = label.color;
      state.labelDefaults.halo = label.halo;
      state.labelDefaults.haloColor = label.haloColor;
      state.labelDefaults.bold = !!label.bold;
      state.labelDefaults.italic = !!label.italic;
    }
    commitLabels(before);
  }

  function deleteLabel() {
    const label = selectedLabel();
    if (!label) return;
    const before = snapshotLabels();
    state.labels = state.labels.filter((l) => l.id !== label.id);
    state.labelSel = null;
    commitLabels(before);
    updateHint();
    drawScene();
  }

  function duplicateLabel() {
    const label = selectedLabel();
    if (!label) return;
    const before = snapshotLabels();
    const offset = 18 / Math.max(0.05, state.view ? state.view.zoom : 1);
    const copy = {
      ...label,
      id: state.nextLabelId++,
      x: label.x + offset,
      y: label.y + offset,
      bones: { ...normalizeBones(label.bones) }
    };
    state.labels.push(copy);
    state.labelSel = copy.id;
    commitLabels(before);
    updateHint();
    drawScene();
  }

  function transformLabel(kind, amount) {
    const label = selectedLabel();
    if (!label) return;
    const before = state.labelEditBefore || snapshotLabels();
    if (kind === 'rotate') label.rot = wrapAngle((label.rot || 0) + amount);
    else if (kind === 'size') {
      const prev = clamp(Number(label.size) || 48, 8, 400);
      const next = clamp(prev * amount, 8, 400);
      const ratio = next / prev;
      const b = normalizeBones(label.bones);
      label.size = next;
      label.bones = { left: b.left * ratio, mid: b.mid * ratio, right: b.right * ratio };
    }
    state.labelEditBefore = before;
    setDirty(true);
    drawScene();
    syncLabelPanel();
  }

  // ------------------------------------------------------------- символы
  //
  // Библиотека не грузит пиксели на старте: только имена (`assets:scan`).
  // Миниатюры — 160 px из кэша на диске; полная картинка — по требованию.
  // Панель и большое окно создают DOM только для видимых строк.

  let assetThumbs = null;
  let assetImages = null;
  let assetsReady = Promise.resolve();
  let browserLayout = { cols: 0, h: 0 };
  let assetHoverTimer = 0;
  let assetHoverRel = '';
  let assetScrollRaf = 0;
  let assetReloadTimer = 0;
  let cityPicker = null, cityArtFrame = 0;
  const cityArtRequests = new WeakMap();

  function cityAssetRels() {
    return (state.doc?.cities || []).flatMap(c => c.plan.houseAssets?.filter(Boolean) || []);
  }

  function mapAssetRels() {
    return new Set([...state.stamps.map(s => s.rel), ...cityAssetRels(), ...forestAssetRels(), ...volcanoAssetRels()]);
  }

  function volcanoAssetRels() {
    return Object.values(state.doc?.volcanoAssets || {});
  }

  function forestAssetRels() {
    return [...new Set((state.doc?.forests || []).flatMap(f => f.species.map(s => s.rel)))];
  }

  function pinMapAssets() {
    if (!assetImages) return;
    assetImages.unpinAll();
    assetImages.pin(Array.from(mapAssetRels(), rel => assetByRel(rel)?.rel || rel));
  }

  function loadCityImage(item) {
    const cached = assetImages.peek(item.rel);
    if (cached) return Promise.resolve(cached);
    let pending = cityArtRequests.get(item);
    if (!pending) {
      pending = assetImages.get(item.rel).catch(() => null).then(entry => {
        if (entry) {
          cityArtRequests.delete(item);
          if (volcanoAssetRels().some(rel => assetByRel(rel)?.rel === item.rel)) state.view?.resetTiles();
          if (!cityArtFrame) cityArtFrame = requestAnimationFrame(() => {
            cityArtFrame = 0;
            drawScene();
            $('city-editor').dispatchEvent(new Event('city-art-ready'));
          });
        }
        return entry;
      });
      cityArtRequests.set(item, pending);
    }
    return pending;
  }

  function cityAssetImage(rel) {
    const item = assetByRel(rel);
    if (!item) return null;
    const img = assetImages.peek(item.rel)?.img;
    if (!img) loadCityImage(item);
    return img;
  }

  function chooseCitySymbol(rel) {
    return new Promise(resolve => {
      cityPicker = { rel, resolve };
      openBrowser();
    });
  }

  function scheduleAssetReload() {
    if (state.assetAutoRefresh === false) return;
    if (assetReloadTimer) clearTimeout(assetReloadTimer);
    assetReloadTimer = setTimeout(() => {
      assetReloadTimer = 0;
      assetsReady = loadAssets();
    }, 300);
  }

  function ensureAssetCaches() {
    if (assetThumbs) return;
    assetThumbs = new AF.Assets.ThumbCache({
      api: window.api,
      onReady: onThumbReady,
      concurrency: 4,
      max: 240
    });
    assetImages = new AF.Assets.ImageCache({
      api: window.api,
      maxBytes: 256 * 1024 * 1024
    });
    // Для отладки и тестов: кэши видны рядом с состоянием.
    state.assetThumbs = assetThumbs;
    state.assetImages = assetImages;
  }

  function assetByRel(rel) {
    if (!rel) return null;
    const key = String(rel).replace(/\\/g, '/').normalize('NFC');
    return state.assetIndex.get(key) || state.assetIndexLower.get(key.toLowerCase()) || null;
  }

  function topGroup(item) {
    const g = String(item.group || '').split('/')[0];
    return g || T('Без группы');
  }

  function packNameOf(group) {
    const key = group && group !== T('Без группы') ? group : '.';
    const override = state.assetPackOverrides && state.assetPackOverrides[key];
    if (override && override.name) return override.name;
    const pack = state.assetPacks && state.assetPacks[key];
    return pack && pack.name ? pack.name : '';
  }

  function isHiddenAsset(item) {
    return (state.assetHidden || []).includes(item.rel);
  }

  /** Смещение и размер набора: `.wonderdraft_symbols` + ручные правки. */
  function packMetaOf(asset) {
    if (!asset) return { offsetX: 0, offsetY: 0, sizeMul: 0 };
    const keys = [asset.group, topGroup(asset), '.'].filter((key, i, all) => key && all.indexOf(key) === i);
    let scan = {};
    let over = {};
    for (const key of keys) {
      if (!over || !Object.keys(over).length) over = (state.assetPackOverrides && state.assetPackOverrides[key]) || {};
      if (!scan || !Object.keys(scan).length) scan = (state.assetPacks && state.assetPacks[key]) || {};
    }
    return {
      offsetX: Number(over.offsetX != null ? over.offsetX : scan.offsetX) || 0,
      offsetY: Number(over.offsetY != null ? over.offsetY : scan.offsetY) || 0,
      sizeMul: Number(over.sizeMul) || 0
    };
  }
  function assetColumns() {
    return state.assetTile === 's' ? 6 : state.assetTile === 'l' ? 2 : 4;
  }

  /** Множитель размера: свой у символа, поверх него — у набора. */
  function assetSizeMulOf(asset) {
    if (!asset) return 1;
    const own = Number(state.assetSizeMul && state.assetSizeMul[asset.rel]) || 1;
    const packMul = Number(packMetaOf(asset).sizeMul) || 1;
    return Math.max(0.05, Math.min(8, own * packMul));
  }

  let assetMetaTimer = 0;
  function saveAssetMetaSoon(changes) {
    state.pendingAssetMeta = Object.assign({}, state.pendingAssetMeta || {}, changes);
    if (assetMetaTimer) clearTimeout(assetMetaTimer);
    assetMetaTimer = setTimeout(() => {
      assetMetaTimer = 0;
      const patch = state.pendingAssetMeta || {};
      state.pendingAssetMeta = null;
      window.api.setAssetMeta(patch).catch(() => {});
    }, 400);
  }

  function touchRecent(rel) {
    if (!rel) return;
    const list = [rel, ...(state.assetRecent || []).filter((x) => x !== rel)].slice(0, 12);
    state.assetRecent = list;
    saveAssetMetaSoon({ recent: list });
  }

  function groupLabel(group) {
    if (!group || group === T('Без группы')) return group || T('Без группы');
    return packNameOf(group) || group.split('/').pop() || group;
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
    const group = state.assetGroup;
    const usedRels = mapAssetRels();
    const missingRels = new Set(state.stamps.filter((s) => s.missing || !s.img).map((s) => s.rel));
    const list = state.assets.filter((item) => {
      if (group === 'recent') {
        if (!(state.assetRecent || []).includes(item.rel)) return false;
      } else if (group === 'map') {
        if (!usedRels.has(item.rel)) return false;
      } else if (group === 'missing') {
        if (!missingRels.has(item.rel)) return false;
      } else if (group === 'hidden') {
        if (!isHiddenAsset(item)) return false;
      } else {
        if (!state.assetShowHidden && isHiddenAsset(item)) return false;
        if (group === 'fav') {
          if (!isFavorite(item)) return false;
        } else if (group !== 'all') {
          if (group.includes('/')) {
            if (String(item.group || '') !== group) return false;
          } else if (topGroup(item) !== group) {
            return false;
          }
        }
      }
      if (!q) return true;
      const hay = `${item.name} ${item.group || ''} ${packNameOf(topGroup(item))}`.toLowerCase();
      return hay.includes(q);
    });
    const by = state.assetSort || 'name';
    if (by === 'date') {
      list.sort((a, b) => (b.mtime || 0) - (a.mtime || 0) || a.name.localeCompare(b.name, 'ru'));
    } else if (by === 'size') {
      list.sort((a, b) => (b.size || 0) - (a.size || 0) || a.name.localeCompare(b.name, 'ru'));
    } else {
      list.sort((a, b) => a.name.localeCompare(b.name, 'ru') || a.rel.localeCompare(b.rel, 'ru'));
    }
    return list;
  }

  /** Какие символы сейчас на экране: их миниатюры не вытесняются. */
  function retainVisibleThumbs() {
    if (!assetThumbs) return;
    const rels = [];
    document.querySelectorAll('#asset-grid [data-rel], #browser-grid [data-rel]').forEach((node) => {
      if (node.dataset && node.dataset.rel) rels.push(node.dataset.rel);
    });
    assetThumbs.retain(rels);
  }

  function onThumbReady(rel, url) {
    const item = assetByRel(rel);
    if (item) item.thumb = url || null;
    document.querySelectorAll(`img[data-asset-thumb="${CSS.escape(rel)}"]`).forEach((img) => {
      if (url) {
        img.src = url;
        img.classList.remove('broken');
      } else {
        img.classList.add('broken');
      }
    });
  }

  function requestThumb(item) {
    if (!item) return;
    if (item.thumb && !assetThumbs.has(item.rel)) item.thumb = null;
    if (item.thumb) return;
    const url = assetThumbs.get(item.rel);
    if (url) item.thumb = url;
  }

  function scheduleHover(item) {
    if (!item || assetHoverRel === item.rel) return;
    cancelHover();
    assetHoverRel = item.rel;
    assetHoverTimer = setTimeout(() => {
      assetHoverTimer = 0;
      ensureAssetImage(item);
    }, 120);
  }

  function cancelHover() {
    if (assetHoverTimer) clearTimeout(assetHoverTimer);
    assetHoverTimer = 0;
    assetHoverRel = '';
  }

  /** Полная картинка для выбранного символа: грузится один раз, живёт в кэше. */
  function ensureAssetImage(item) {
    if (!item) return Promise.resolve(null);
    if (item.img) return Promise.resolve(item.img);
    ensureAssetCaches();
    // Плитки подождут: выбранный символ важнее.
    assetThumbs.pause();
    return assetImages.get(item.rel)
      .then((entry) => {
        if (!entry) return null;
        item.img = entry.img;
        item.w = entry.w;
        item.h = entry.h;
        if (state.selectedAsset === item) updateHint();
        if (state.selectedAsset === item || state.stamps.some((s) => s.rel === item.rel)) drawScene();
        return entry.img;
      })
      .catch(() => null)
      .finally(() => {
        if (assetThumbs) assetThumbs.resume();
      });
  }

  /** Загрузка набора картинок с ограничением параллельности: карта и экспорт. */
  async function ensureAssetImages(rels) {
    ensureAssetCaches();
    const unique = Array.from(new Set((rels || []).filter(Boolean)));
    const out = new Map();
    let next = 0;
    const worker = async () => {
      while (next < unique.length) {
        const rel = unique[next++];
        const entry = await assetImages.get(rel).catch(() => null);
        if (entry) out.set(rel, entry);
      }
    };
    await Promise.all(Array.from({ length: Math.min(4, unique.length) }, worker));
    return out;
  }

  function selectAsset(item, closeBrowserAfter) {
    if (!item) return;
    if (state.tool === 'forest' && !cityPicker) {
      ensureAssetImage(item).then(() => { if (state.tool === 'forest') forestEditor.addAsset(item); drawScene(); });
      if (closeBrowserAfter) closeBrowser();
      return;
    }
    if (cityPicker) {
      const selection = cityPicker;
      selection.pending = item;
      loadCityImage(item).then(entry => {
        if (selection !== cityPicker || selection.pending !== item) return;
        if (entry) assetImages.pin([item.rel]);
        cityPicker = null;
        closeBrowser();
        selection.resolve({ ok: !!entry, rel: item.rel });
      });
      return;
    }
    state.pendingStamp = null;
    state.selectedAsset = item;
    setTool('stamp');
    touchRecent(item.rel);
    ensureAssetImage(item);
    if (closeBrowserAfter) closeBrowser();
    refreshAssetUI();
    drawScene();
    updateHint();
  }

  function selectAssetGroup(key) {
    state.assetGroup = key;
    el.assetGrid.scrollTop = 0;
    el.browserGrid.scrollTop = 0;
    refreshAssetUI();
  }

  function assetEmpty(text) {
    const empty = document.createElement('div');
    empty.className = 'asset-empty';
    empty.textContent = text;
    return empty;
  }

  function gridSpacer(height) {
    const spacer = document.createElement('div');
    spacer.className = 'asset-spacer';
    spacer.style.height = `${Math.max(0, Math.round(height))}px`;
    return spacer;
  }

  /** Окно видимых строк для обеих сеток: только оно попадает в DOM. */
  function gridWindow(container, count, columns, rowHeight) {
    const rows = Math.max(1, Math.ceil(count / Math.max(1, columns)));
    const viewport = container.clientHeight || 220;
    // Высота строки могла измениться после измерения: старый scrollTop
    // больше нового предела, и окно посчиталось бы пустым.
    const maxScroll = Math.max(0, rows * rowHeight - viewport);
    const scroll = Math.min(maxScroll, Math.max(0, container.scrollTop || 0));
    const firstRow = Math.max(0, Math.floor(scroll / Math.max(1, rowHeight)) - 1);
    const lastRow = Math.min(rows, firstRow + Math.ceil(viewport / Math.max(1, rowHeight)) + 2);
    return {
      first: firstRow * columns,
      last: Math.min(count, lastRow * columns),
      top: firstRow * rowHeight,
      bottom: (rows - lastRow) * rowHeight
    };
  }

  function bindAssetVirtualScroll() {
    const onScroll = () => {
      if (assetScrollRaf) return;
      assetScrollRaf = requestAnimationFrame(() => {
        assetScrollRaf = 0;
        if (state.browserOpen) renderBrowserWindow();
        renderAssetGrid();
      });
    };
    el.assetGrid.addEventListener('scroll', onScroll, { passive: true });
    el.browserGrid.addEventListener('scroll', onScroll, { passive: true });
    if (typeof ResizeObserver === 'function') {
      const ro = new ResizeObserver(() => {
        browserLayout = { cols: 0, h: 0 };
        renderAssetGrid();
        if (state.browserOpen) renderBrowserWindow();
      });
      ro.observe(el.assetGrid);
      ro.observe(el.browserGrid);
    }
  }


  /** Группы = верхний уровень папок набора; имя набора — из `.wonderdraft_symbols`. */
  function renderAssetGroups() {
    const box = el.assetGroups;
    box.innerHTML = '';

    const make = (key, label, count) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'asset-group' + (state.assetGroup === key ? ' active' : '');
      b.title = key === 'fav' ? T('Избранные символы') : (key === 'all' ? T('Все символы') : label);
      b.textContent = `${label} ${count}`;
      b.addEventListener('click', () => selectAssetGroup(key));
      return b;
    };

    const allCount = state.assets.reduce((n, item) => n + (state.assetShowHidden || !isHiddenAsset(item) ? 1 : 0), 0);
    box.appendChild(make('all', T('Все'), allCount));
    const favs = favoriteCount();
    if (favs) box.appendChild(make('fav', '★', favs));
    const recent = (state.assetRecent || []).filter((rel) => assetByRel(rel)).length;
    if (recent) box.appendChild(make('recent', T('Недавние'), recent));
    const used = mapAssetRels();
    if (used.size) box.appendChild(make('map', T('В карте'), used.size));
    const hidden = state.assets.reduce((n, item) => n + (isHiddenAsset(item) ? 1 : 0), 0);
    if (hidden) box.appendChild(make('hidden', T('Скрытые'), hidden));
    const missing = new Set(state.stamps.filter((s) => s.missing).map((s) => s.rel)).size;
    if (missing) box.appendChild(make('missing', T('Не найдены'), missing));
    const counts = groupCounts();
    Array.from(counts.keys())
      .sort((a, b) => groupLabel(a).localeCompare(groupLabel(b), 'ru'))
      .forEach((g) => box.appendChild(make(g, groupLabel(g), counts.get(g))));
  }

  async function loadAssets() {
    ensureAssetCaches();
    state.assetsLoaded = false;
    let res;
    try {
      res = await window.api.scanAssets();
    } catch {
      return;
    }
    if (!res || !Array.isArray(res.items)) return;
    state.assetsDir = res.dir;
    state.assetPacks = res.packs && typeof res.packs === 'object' ? res.packs : {};
    const prevRel = state.selectedAsset ? state.selectedAsset.rel : null;
    state.assets = res.items.map((it) => ({ ...it, img: null, thumb: null }));
    state.assetIndex = new Map(state.assets.map((it) => [it.rel, it]));
    state.assetIndexLower = new Map(state.assets.map((it) => [it.rel.toLowerCase(), it]));
    // после перечитывания папки объекты новые — выбранный символ ищем по пути
    state.selectedAsset = prevRel ? assetByRel(prevRel) : null;
    const dirName = String(res.dir).split(/[\\/]/).filter(Boolean).pop() || res.dir;
    el.assetsDir.textContent = dirName;
    el.assetsDir.title = res.dir;
    // старые object URL миниатюр больше не нужны; полные картинки на карте
    // не трогаем — ими владеют поставленные символы.
    assetThumbs.clear();
    refreshAssetUI();
    state.assetsLoaded = true;
    if (state.assetSort !== 'name') {
      loadAssetInfo().then(() => refreshAssetUI()).catch(() => {});
    }
    if (state.selectedAsset) ensureAssetImage(state.selectedAsset);
    if (volcanoAssetRels().length) {
      state.view?.resetTiles();
      drawScene();
    }
    if (cityAssetRels().length || $('city-editor').open) {
      drawScene();
      $('city-editor').dispatchEvent(new Event('city-art-ready'));
    }
  }

  function assetTile(item) {
    const tile = document.createElement('button');
    tile.type = 'button';
    tile.className = 'asset-tile' + (state.selectedAsset === item ? ' active' : '');
    tile.dataset.rel = item.rel;
    tile.title = item.group ? `${groupLabel(topGroup(item))} / ${item.name}` : item.name;
    const img = document.createElement('img');
    img.alt = item.name;
    img.dataset.assetThumb = item.rel;
    if (item.thumb) img.src = item.thumb;
    img.addEventListener('error', () => img.classList.add('broken'));
    tile.appendChild(img);
    if (isFavorite(item)) {
      const star = document.createElement('span');
      star.className = 'tile-fav';
      star.textContent = '★';
      tile.appendChild(star);
    }
    tile.addEventListener('click', () => selectAsset(item, false));
    tile.addEventListener('pointerenter', () => scheduleHover(item));
    tile.addEventListener('pointerleave', cancelHover);
    tile.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
      openAssetMenu(item, ev.clientX, ev.clientY);
    });
    return tile;
  }

  function renderAssetGrid() {
    const grid = el.assetGrid;
    const list = filteredAssets();
    const filtering = state.assetGroup !== 'all' || state.assetQuery.trim() !== '';
    el.assetsCount.textContent = state.assets.length
      ? (filtering ? T('{shown} из {total}', { shown: list.length, total: state.assets.length }) : String(state.assets.length))
      : T('пусто');

    if (!state.assets.length) {
      grid.replaceChildren(assetEmpty(T('Положите PNG в папку символов (ссылка выше) или укажите свою кнопкой «Сменить папку» — горы, деревья, города.')));
      if (assetThumbs) assetThumbs.retain([]);
      return;
    }
    if (!list.length) {
      grid.replaceChildren(assetEmpty(state.assetGroup === 'fav'
        ? T('В избранном пусто — отметьте звёздочкой символы в окне «Все символы».')
        : T('Ничего не найдено — измените запрос или группу.')));
      if (assetThumbs) assetThumbs.retain([]);
      return;
    }

    const gap = 6;
    const cols = assetColumns();
    grid.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
    const width = Math.max(120, grid.clientWidth || 220);
    const cell = (width - gap * (cols - 1)) / cols;
    const rowHeight = Math.max(20, cell + gap);
    const win = gridWindow(grid, list.length, cols, rowHeight);
    const frag = document.createDocumentFragment();
    if (win.top > 0) frag.appendChild(gridSpacer(win.top));
    for (let i = win.first; i < win.last; i++) frag.appendChild(assetTile(list[i]));
    if (win.bottom > 0) frag.appendChild(gridSpacer(win.bottom));
    grid.replaceChildren(frag);

    const visible = list.slice(win.first, win.last);
    visible.forEach(requestThumb);
    retainVisibleThumbs();
  }

  /** Большое окно со всеми символами: крупные плитки, группы, избранное. */
  function renderBrowser() {
    if (!state.browserOpen) return;
    const list = filteredAssets();

    el.browserCount.textContent = list.length === state.assets.length
      ? String(state.assets.length)
      : T('{shown} из {total}', { shown: list.length, total: state.assets.length });
    el.browserDir.textContent = state.assetsDir;
    el.browserShown.textContent = list.length === state.assets.length
      ? T('показаны все {n}', { n: state.assets.length })
      : T('показано {shown} из {total}', { shown: list.length, total: state.assets.length });

    const selected = cityPicker ? assetByRel(cityPicker.rel) : state.selectedAsset;
    el.browserCurrent.textContent = T('Выбрано:') + ' ';
    if (selected) {
      const name = document.createElement('b');
      name.textContent = selected.name;
      el.browserCurrent.appendChild(name);
    } else {
      el.browserCurrent.textContent = T('Выбрано: —');
    }

    el.browserGroups.innerHTML = '';
    const nav = (key, label, count, parent) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.group = key;
      b.className = 'browser-group' + (state.assetGroup === key ? ' active' : '');
      const name = document.createElement('span');
      name.textContent = label;
      const num = document.createElement('b');
      num.textContent = String(count);
      b.append(name, num);
      b.addEventListener('click', () => selectAssetGroup(key));
      (parent || el.browserGroups).appendChild(b);
      return b;
    };
    nav('all', T('Все символы'), state.assets.reduce((n, item) => n + (state.assetShowHidden || !isHiddenAsset(item) ? 1 : 0), 0));
    nav('fav', T('★ Избранное'), favoriteCount());
    const recent = (state.assetRecent || []).filter((rel) => assetByRel(rel)).length;
    if (recent) nav('recent', T('Недавние'), recent);
    const used = mapAssetRels();
    if (used.size) nav('map', T('В карте'), used.size);
    const hidden = state.assets.reduce((n, item) => n + (isHiddenAsset(item) ? 1 : 0), 0);
    if (hidden) nav('hidden', T('Скрытые'), hidden);
    const missing = new Set(state.stamps.filter((s) => s.missing).map((s) => s.rel)).size;
    if (missing) nav('missing', T('Не найдены'), missing);

    const caption = document.createElement('div');
    caption.className = 'browser-nav-caption';
    caption.textContent = T('Папки набора');
    el.browserGroups.appendChild(caption);

    const counts = groupCounts();
    const subs = new Map();
    for (const item of state.assets) {
      const top = topGroup(item);
      if (!subs.has(top)) subs.set(top, new Map());
      const m = subs.get(top);
      const full = String(item.group || '');
      m.set(full, (m.get(full) || 0) + 1);
    }
    Array.from(counts.keys())
      .sort((a, b) => groupLabel(a).localeCompare(groupLabel(b), 'ru'))
      .forEach((g) => {
        nav(g, groupLabel(g), counts.get(g));
        const inner = Array.from((subs.get(g) || new Map()).keys()).filter((full) => full && full !== g);
        if (inner.length > 1) {
          const details = document.createElement('details');
          details.className = 'browser-sub';
          const summary = document.createElement('summary');
          summary.textContent = T('Подпапки');
          details.appendChild(summary);
          inner
            .sort((a, b) => groupLabel(a).localeCompare(groupLabel(b), 'ru'))
            .forEach((full) => nav(full, groupLabel(full), subs.get(g).get(full), details));
          details.open = inner.includes(state.assetGroup);
          el.browserGroups.appendChild(details);
        }
      });

    renderBrowserWindow();
  }

  function spriteCell(item) {
    const cell = document.createElement('div');
    cell.className = 'sprite-cell';

    const tile = document.createElement('button');
    tile.type = 'button';
    tile.dataset.rel = item.rel;
    tile.className = 'sprite-tile' + ((cityPicker ? assetByRel(cityPicker.rel) : state.selectedAsset) === item ? ' active' : '');
    tile.title = `${item.group ? `${groupLabel(topGroup(item))} / ` : ''}${item.name} — ${T('клик, чтобы выбрать')}`;

    const thumb = document.createElement('span');
    thumb.className = 'sprite-thumb';
    const img = document.createElement('img');
    img.alt = item.name;
    img.loading = 'lazy';
    img.dataset.assetThumb = item.rel;
    if (item.thumb) img.src = item.thumb;
    img.addEventListener('error', () => img.classList.add('broken'));
    thumb.appendChild(img);

    const caption = document.createElement('span');
    caption.className = 'sprite-name';
    // подчёркивания в именах файлов мешают переносу — показываем их пробелами
    caption.textContent = item.name.replace(/_/g, ' ');

    tile.append(thumb, caption);
    tile.addEventListener('click', () => selectAsset(item, true));
    tile.addEventListener('pointerenter', () => scheduleHover(item));
    tile.addEventListener('pointerleave', cancelHover);
    tile.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
      openAssetMenu(item, ev.clientX, ev.clientY);
    });

    const star = document.createElement('button');
    star.type = 'button';
    star.className = 'sprite-star';
    star.dataset.rel = item.rel;
    star.textContent = '★';
    star.title = isFavorite(item) ? T('Убрать из избранного') : T('В избранное');
    star.setAttribute('aria-pressed', String(isFavorite(item)));
    star.addEventListener('click', (ev) => {
      ev.stopPropagation();
      toggleFavorite(item);
    });

    cell.append(tile, star);
    if (state.selectedAsset === item) {
      const mark = document.createElement('span');
      mark.className = 'sprite-check';
      mark.textContent = '✓';
      mark.title = T('Сейчас выбран');
      cell.appendChild(mark);
    }
    return cell;
  }

  /** Видимая часть большого окна: высота строки измеряется один раз на ширину. */
  function renderBrowserWindow() {
    if (!state.browserOpen) return;
    const grid = el.browserGrid;
    const list = filteredAssets();
    if (!state.assets.length) {
      grid.replaceChildren(assetEmpty(T('Папка символов пуста — добавьте PNG и обновите папку.')));
      return;
    }
    if (!list.length) {
      grid.replaceChildren(assetEmpty(state.assetGroup === 'fav'
        ? T('В избранном пока пусто: наведите на символ и нажмите ★.')
        : T('Ничего не найдено — измените запрос или группу.')));
      return;
    }

    const gap = 10;
    const minCell = 92;
    const width = Math.max(200, (grid.clientWidth || 900) - 28);
    const cols = Math.max(1, Math.floor((width + gap) / (minCell + gap)));
    const cell = (width - gap * (cols - 1)) / cols;
    const estimate = Math.max(70, Math.round(cell + 52));
    const rowHeight = browserLayout.cols === cols && browserLayout.h ? browserLayout.h : estimate;
    const win = gridWindow(grid, list.length, cols, rowHeight);
    const frag = document.createDocumentFragment();
    if (win.top > 0) frag.appendChild(gridSpacer(win.top));
    for (let i = win.first; i < win.last; i++) frag.appendChild(spriteCell(list[i]));
    if (win.bottom > 0) frag.appendChild(gridSpacer(win.bottom));
    grid.replaceChildren(frag);

    const visible = list.slice(win.first, win.last);
    visible.forEach(requestThumb);
    retainVisibleThumbs();

    // Первая отрисовка идёт с оценкой высоты; после измерения повторяем окно,
    // иначе прокрутка «прыгает» на несколько строк.
    const first = grid.querySelector('.sprite-cell');
    if (first) {
      const measured = Math.round(first.getBoundingClientRect().height);
      if (measured > 20 && (browserLayout.cols !== cols || Math.abs((browserLayout.h || 0) - measured) > 2)) {
        browserLayout = { cols, h: measured };
        requestAnimationFrame(() => {
          if (state.browserOpen) renderBrowserWindow();
        });
      }
    }
  }

  function scrollBrowserToSelected() {
    const selected = cityPicker ? assetByRel(cityPicker.rel) : state.selectedAsset;
    if (!selected) return;
    const list = filteredAssets();
    const index = list.indexOf(selected);
    if (index < 0) return;
    const cols = browserLayout.cols || 4;
    const rowHeight = browserLayout.h || 130;
    el.browserGrid.scrollTop = Math.max(0, Math.floor(index / cols) * rowHeight - el.browserGrid.clientHeight / 2 + rowHeight / 2);
    renderBrowserWindow();
  }

  function refreshAssetUI() {
    renderAssetGroups();
    renderAssetGrid();
    renderBrowser();
  }

  function openBrowser() {
    if (state.browserOpen) return;
    if (state.customizeOpen) closeCustomize();
    if (state.visibilityOpen) closeVisibilityPanel();
    // если выбранный символ скрыт фильтром группы — показываем весь набор,
    // чтобы окно открылось на том, чем пользователь рисует; поиск не трогаем
    const selected = cityPicker ? assetByRel(cityPicker.rel) : state.selectedAsset;
    if (selected && !filteredAssets().includes(selected) && !state.assetQuery.trim()) {
      state.assetGroup = 'all';
    }
    state.browserOpen = true;
    el.symbolsBrowser.hidden = false;
    if (cityPicker) el.symbolsBrowser.showModal();
    else el.symbolsBrowser.show();
    el.browserSearch.value = state.assetQuery;
    refreshAssetUI();
    // Окно виртуализировано: узла выбранного символа может ещё не быть,
    // поэтому прыгаем по номеру строки, а не через scrollIntoView.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (state.browserOpen) scrollBrowserToSelected();
    }));
    el.browserSearch.focus();
    el.browserSearch.select();
  }

  function closeBrowser() {
    if (!state.browserOpen) return;
    state.browserOpen = false;
    el.symbolsBrowser.close();
    el.symbolsBrowser.hidden = true;
    if (cityPicker) {
      cityPicker.resolve(null);
      cityPicker = null;
    }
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

    if (['fav', 'recent', 'map', 'missing', 'hidden'].includes(state.assetGroup)) {
      refreshAssetUI();
    } else if (state.browserOpen) {
      const star = el.browserGrid.querySelector(`.sprite-star[data-rel="${CSS.escape(item.rel)}"]`);
      if (star) {
        star.setAttribute('aria-pressed', String(added));
        star.title = added ? T('Убрать из избранного') : T('В избранное');
      }
      const navCount = el.browserGroups.querySelector('.browser-group[data-group="fav"] b');
      if (navCount) navCount.textContent = String(favoriteCount());
    }

    try {
      await window.api.setFavorites(state.favorites);
    } catch {
      /* настройки недоступны — избранное проживёт до перезапуска */
    }
  }

  async function loadFavorites() {
    try {
      const meta = await window.api.getAssetMeta();
      state.favorites = Array.isArray(meta.favorites) ? meta.favorites : [];
      state.assetHidden = Array.isArray(meta.hidden) ? meta.hidden : [];
      state.assetRecent = Array.isArray(meta.recent) ? meta.recent : [];
      state.assetSizeMul = meta.sizeMul && typeof meta.sizeMul === 'object' ? meta.sizeMul : {};
      state.assetPackOverrides = meta.packs && typeof meta.packs === 'object' ? meta.packs : {};
    } catch {
      try {
        const list = await window.api.getFavorites();
        state.favorites = Array.isArray(list) ? list : [];
      } catch {
        state.favorites = [];
      }
    }
    refreshAssetUI();
  }

  let assetSettingsTimer = 0;

  function assetSettingsSnapshot() {
    return {
      tile: state.assetTile,
      sort: state.assetSort,
      autoRefresh: !!state.assetAutoRefresh,
      showHidden: !!state.assetShowHidden,
      cacheMB: Number(state.assetCacheMB) || 256
    };
  }

  function syncAssetSettingsUI() {
    if (el.assetTileSize) el.assetTileSize.value = state.assetTile || 'm';
    if (el.assetShowHidden) el.assetShowHidden.checked = !!state.assetShowHidden;
    if (el.assetAutoRefresh) el.assetAutoRefresh.checked = state.assetAutoRefresh !== false;
    if (el.assetCacheMB) el.assetCacheMB.value = String(state.assetCacheMB || 256);
    if (el.browserSort) el.browserSort.value = state.assetSort || 'name';
  }

  function saveAssetSettingsSoon() {
    if (assetSettingsTimer) clearTimeout(assetSettingsTimer);
    assetSettingsTimer = setTimeout(() => {
      assetSettingsTimer = 0;
      window.api.setAssetSettings(assetSettingsSnapshot()).catch(() => {});
    }, 300);
  }

  async function loadAssetSettings() {
    let src = {};
    try { src = await window.api.getAssetSettings(); } catch { src = {}; }
    state.assetTile = ['s', 'm', 'l'].includes(src.tile) ? src.tile : 'm';
    state.assetSort = ['name', 'date', 'size'].includes(src.sort) ? src.sort : 'name';
    state.assetAutoRefresh = src.autoRefresh !== false;
    state.assetShowHidden = Boolean(src.showHidden);
    state.assetCacheMB = Number(src.cacheMB) || 256;
    syncAssetSettingsUI();
    refreshAssetUI();
    refreshAssetCacheInfo();
  }

  async function refreshAssetCacheInfo() {
    if (!el.assetCacheInfo) return;
    try {
      const stats = await window.api.assetCacheStats();
      el.assetCacheInfo.textContent = T('Кэш миниатюр: {mb} МБ из {limit}', {
        mb: stats.mb, limit: stats.limitMb
      });
    } catch {
      el.assetCacheInfo.textContent = T('Кэш миниатюр: —');
    }
  }

  async function clearAssetCache() {
    try {
      const res = await window.api.assetThumbClear();
      if (assetThumbs) assetThumbs.clear();
      await refreshAssetCacheInfo();
      refreshAssetUI();
      el.statusHint.textContent = T('Кэш миниатюр очищен: {mb} МБ', { mb: res.freedMB || 0 });
      setTimeout(() => updateHint(), 3000);
    } catch { /* кэш — производное */ }
  }

  async function checkAssetLibrary() {
    try {
      const info = await window.api.assetInfo(state.assets.map((item) => item.rel));
      const broken = [];
      const empty = [];
      const byName = new Map();
      for (const row of info || []) {
        if (!row.ok) broken.push(row.rel);
        else if (!row.size) empty.push(row.rel);
      }
      for (const item of state.assets) {
        byName.set(item.name, (byName.get(item.name) || 0) + 1);
      }
      const duplicates = Array.from(byName.values()).filter((n) => n > 1).length;
      const parts = [
        T('проверено: {n}', { n: state.assets.length }),
        T('битых: {n}', { n: broken.length }),
        T('пустых: {n}', { n: empty.length }),
        T('имён-дублей: {n}', { n: duplicates })
      ];
      el.statusHint.textContent = T('Библиотека: {text}', { text: parts.join(' · ') });
      if (broken.length) console.warn('[assets] битые файлы:', broken.slice(0, 50));
      setTimeout(() => updateHint(), 8000);
    } catch (err) {
      el.statusHint.textContent = T('Не удалось проверить библиотеку');
      setTimeout(() => updateHint(), 4000);
    }
  }



  let assetNoticeEl = null;
  let assetNoticeTimer = 0;

  function hideAssetNotice() {
    if (assetNoticeTimer) clearTimeout(assetNoticeTimer);
    assetNoticeTimer = 0;
    if (assetNoticeEl) assetNoticeEl.hidden = true;
  }

  /** Немодальное уведомление о пропавших символах: видно, пока не закроют. */
  function showAssetNotice(text, detail) {
    if (!assetNoticeEl) {
      const box = document.createElement('div');
      box.id = 'asset-notice';
      box.className = 'asset-notice';
      const label = document.createElement('span');
      label.className = 'asset-notice-text';
      const pick = document.createElement('button');
      pick.type = 'button';
      pick.className = 'btn btn-ghost';
      pick.textContent = T('Указать папку');
      pick.addEventListener('click', async () => {
        hideAssetNotice();
        try {
          const res = await window.api.chooseAssets();
          if (res && res.ok) {
            assetsReady = loadFavorites().then(() => loadAssets());
          }
        } catch { /* папка не выбрана */ }
      });
      const close = document.createElement('button');
      close.type = 'button';
      close.className = 'icon-btn';
      close.textContent = '✕';
      close.title = T('Закрыть');
      close.addEventListener('click', hideAssetNotice);
      box.append(label, pick, close);
      document.body.appendChild(box);
      assetNoticeEl = box;
    }
    assetNoticeEl.querySelector('.asset-notice-text').textContent = text;
    assetNoticeEl.title = detail || '';
    assetNoticeEl.hidden = false;
    if (assetNoticeTimer) clearTimeout(assetNoticeTimer);
    assetNoticeTimer = setTimeout(hideAssetNotice, 30000);
  }


  // --------------------------------------------------------- метаданные и меню
  let assetInfoPromise = null;
  let assetMenuEl = null;

  async function loadAssetInfo() {
    if (assetInfoPromise) return assetInfoPromise;
    assetInfoPromise = (async () => {
      const rels = state.assets.map((item) => item.rel);
      if (!rels.length) return;
      const info = await window.api.assetInfo(rels);
      const by = new Map((info || []).map((it) => [it.rel, it]));
      for (const item of state.assets) {
        const row = by.get(item.rel);
        if (!row || !row.ok) continue;
        item.size = row.size;
        item.mtime = row.mtime;
        if (row.w) item.w = row.w;
        if (row.h) item.h = row.h;
      }
    })().finally(() => { assetInfoPromise = null; });
    return assetInfoPromise;
  }

  async function setAssetSort(value) {
    state.assetSort = ['name', 'date', 'size'].includes(value) ? value : 'name';
    saveAssetSettingsSoon();
    if (state.assetSort !== 'name') await loadAssetInfo();
    el.browserGrid.scrollTop = 0;
    refreshAssetUI();
  }

  function currentGroupPath() {
    const g = state.assetGroup;
    if (!g || ['all', 'fav', 'recent', 'map', 'hidden', 'missing'].includes(g)) return '';
    return g === T('Без группы') ? '' : g;
  }

  async function afterImport(res) {
    await loadAssets();
    if (res && res.added) {
      el.statusHint.textContent = T('Добавлено символов: {n}', { n: res.added });
      setTimeout(() => updateHint(), 4000);
    }
    if (res && res.errors && res.errors.length) {
      alert(T('Не удалось добавить {n} файл(ов): {error}', {
        n: res.errors.length,
        error: res.errors[0].error || ''
      }));
    }
  }

  async function importAssetsDialog() {
    try {
      const res = await window.api.importAssetsDialog();
      if (res && res.ok) await afterImport(res);
    } catch (err) {
      alert(T('Не удалось добавить символы:') + ' ' + (err && err.message ? err.message : err));
    }
  }

  async function importAssetPaths(paths) {
    if (!paths || !paths.length) return;
    const res = await window.api.importAssets({ paths, group: currentGroupPath() });
    await afterImport(res);
  }

  function bindAssetExtras() {
    if (el.assetTileSize) {
      el.assetTileSize.addEventListener('change', () => {
        state.assetTile = ['s', 'm', 'l'].includes(el.assetTileSize.value) ? el.assetTileSize.value : 'm';
        saveAssetSettingsSoon();
        refreshAssetUI();
      });
    }
    if (el.assetShowHidden) {
      el.assetShowHidden.addEventListener('change', () => {
        state.assetShowHidden = el.assetShowHidden.checked;
        saveAssetSettingsSoon();
        refreshAssetUI();
      });
    }
    if (el.assetAutoRefresh) {
      el.assetAutoRefresh.addEventListener('change', () => {
        state.assetAutoRefresh = el.assetAutoRefresh.checked;
        saveAssetSettingsSoon();
      });
    }
    if (el.assetCacheMB) {
      el.assetCacheMB.addEventListener('change', () => {
        const n = Number(el.assetCacheMB.value);
        state.assetCacheMB = Number.isFinite(n) ? Math.max(64, Math.min(2048, Math.round(n))) : 256;
        el.assetCacheMB.value = String(state.assetCacheMB);
        saveAssetSettingsSoon();
        refreshAssetCacheInfo();
      });
    }
    if (el.assetCacheClear) el.assetCacheClear.addEventListener('click', clearAssetCache);
    if (el.assetCheck) el.assetCheck.addEventListener('click', checkAssetLibrary);
    if (el.assetSettings) {
      el.assetSettings.addEventListener('toggle', () => {
        if (el.assetSettings.open) refreshAssetCacheInfo();
      });
    }
    if (el.browserSort) {
      el.browserSort.value = state.assetSort || 'name';
      el.browserSort.addEventListener('change', () => setAssetSort(el.browserSort.value));
    }
    for (const target of [el.assetGrid, el.browserGrid]) {
      target.addEventListener('dragover', (ev) => {
        ev.preventDefault();
        target.classList.add('drop');
      });
      target.addEventListener('dragleave', () => target.classList.remove('drop'));
      target.addEventListener('drop', async (ev) => {
        ev.preventDefault();
        target.classList.remove('drop');
        const files = Array.from((ev.dataTransfer && ev.dataTransfer.files) || []);
        const paths = [];
        for (const file of files) {
          try {
            const path = window.api.filePath(file);
            if (path) paths.push(path);
          } catch { /* не файл с диска */ }
        }
        if (paths.length) await importAssetPaths(paths);
      });
      target.addEventListener('scroll', closeAssetMenu, { passive: true });
    }
    document.addEventListener('pointerdown', (ev) => {
      if (assetMenuEl && !assetMenuEl.contains(ev.target)) closeAssetMenu();
    }, true);
    window.addEventListener('blur', closeAssetMenu);
    // На Linux recursive watch может быть недоступен — подстраховываемся
    // перечитыванием при возврате в окно (не чаще раза в 5 секунд).
    if (/Linux/i.test(String(navigator.platform || ''))) {
      let lastFocusReload = 0;
      window.addEventListener('focus', () => {
        if (state.assetAutoRefresh === false) return;
        const now = Date.now();
        if (now - lastFocusReload < 5000) return;
        lastFocusReload = now;
        scheduleAssetReload();
      });
    }
  }

  function closeAssetMenu() {
    if (!assetMenuEl) return;
    assetMenuEl.remove();
    assetMenuEl = null;
  }

  function menuButton(label, action, danger) {
    const b = document.createElement('button');
    b.type = 'button';
    if (danger) b.className = 'danger';
    b.textContent = label;
    b.addEventListener('click', () => {
      closeAssetMenu();
      action();
    });
    return b;
  }

  function openAssetMenu(item, x, y) {
    if (cityPicker) return;
    closeAssetMenu();
    const menu = document.createElement('div');
    menu.className = 'asset-menu';
    const fav = isFavorite(item);
    menu.append(
      menuButton(fav ? T('Убрать из избранного') : T('В избранное'), () => toggleFavorite(item)),
      menuButton(isHiddenAsset(item) ? T('Показать в библиотеке') : T('Скрыть из библиотеки'), () => toggleHiddenAsset(item)),
      menuButton(T('Нормализовать размер'), () => normalizeAssetSize(item)),
      menuButton(T('Свой размер…'), () => promptAssetSize(item)),
      menuButton(T('Смещение набора по Y…'), () => promptPackOffset(item)),
      menuButton(T('Размер набора…'), () => promptPackSize(item))
    );
    const sep = document.createElement('div');
    sep.className = 'asset-menu-sep';
    menu.append(sep,
      menuButton(T('Переименовать…'), () => renameAssetUI(item)),
      menuButton(T('Удалить в корзину…'), () => deleteAssetUI(item), true),
      menuButton(T('Открыть в проводнике'), () => window.api.revealAsset(item.rel))
    );
    document.body.appendChild(menu);
    const rect = menu.getBoundingClientRect();
    menu.style.left = `${Math.max(6, Math.min(x, window.innerWidth - rect.width - 8))}px`;
    menu.style.top = `${Math.max(6, Math.min(y, window.innerHeight - rect.height - 8))}px`;
    assetMenuEl = menu;
  }

  function toggleHiddenAsset(item) {
    const list = (state.assetHidden || []).slice();
    const i = list.indexOf(item.rel);
    if (i < 0) list.push(item.rel);
    else list.splice(i, 1);
    state.assetHidden = list;
    saveAssetMetaSoon({ hidden: list });
    refreshAssetUI();
  }

  async function normalizeAssetSize(item) {
    await ensureAssetImage(item);
    const w = Number(item.w) || 0;
    if (!w) return;
    const mul = Math.round((220 / w) * 1000) / 1000;
    state.assetSizeMul = Object.assign({}, state.assetSizeMul, { [item.rel]: Math.max(0.05, Math.min(8, mul)) });
    saveAssetMetaSoon({ sizeMul: state.assetSizeMul });
    refreshAssetUI();
  }

  /** Ввод строки: window.prompt в Electron выбрасывает исключение. */
  function askText(title, value) {
    return new Promise((resolve) => {
      const overlay = document.createElement('div');
      overlay.className = 'ask-overlay';
      const card = document.createElement('div');
      card.className = 'ask-card';
      const label = document.createElement('div');
      label.className = 'ask-title';
      label.textContent = title;
      const input = document.createElement('input');
      input.className = 'text-input';
      input.type = 'text';
      input.value = value == null ? '' : String(value);
      const row = document.createElement('div');
      row.className = 'ask-actions';
      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.className = 'btn btn-ghost';
      cancel.textContent = T('Отмена');
      const ok = document.createElement('button');
      ok.type = 'button';
      ok.className = 'btn';
      ok.textContent = T('OK');
      row.append(cancel, ok);
      card.append(label, input, row);
      overlay.appendChild(card);
      document.body.appendChild(overlay);
      const finish = (result) => {
        overlay.remove();
        document.removeEventListener('keydown', onKey, true);
        resolve(result);
      };
      const onKey = (ev) => {
        if (ev.key === 'Escape') {
          ev.preventDefault();
          finish(null);
        } else if (ev.key === 'Enter') {
          ev.preventDefault();
          finish(input.value);
        }
      };
      ok.addEventListener('click', () => finish(input.value));
      cancel.addEventListener('click', () => finish(null));
      overlay.addEventListener('pointerdown', (ev) => {
        if (ev.target === overlay) finish(null);
      });
      document.addEventListener('keydown', onKey, true);
      input.focus();
      input.select();
    });
  }


  async function promptAssetSize(item) {
    const current = Number(state.assetSizeMul[item.rel]) || 1;
    const raw = await askText(T('Множитель размера (0.05–8). 1 — как в ползунке «Размер символа».'), String(current));
    if (raw == null) return;
    const mul = Number(String(raw).replace(',', '.').trim());
    if (!Number.isFinite(mul) || mul < 0.05 || mul > 8) return;
    state.assetSizeMul = Object.assign({}, state.assetSizeMul, { [item.rel]: Math.round(mul * 1000) / 1000 });
    saveAssetMetaSoon({ sizeMul: state.assetSizeMul });
    refreshAssetUI();
  }

  function setPackMeta(item, patch) {
    const group = String(item.group || '.');
    const current = Object.assign({}, (state.assetPackOverrides && state.assetPackOverrides[group]) || {});
    Object.assign(current, patch);
    state.assetPackOverrides = Object.assign({}, state.assetPackOverrides, { [group]: current });
    saveAssetMetaSoon({ packs: state.assetPackOverrides });
    refreshAssetUI();
  }

  async function promptPackOffset(item) {
    const current = packMetaOf(item).offsetY;
    const raw = await askText(T('Смещение набора по Y в пикселях спрайта (минус — вверх).'), String(current));
    if (raw == null) return;
    const value = Number(String(raw).replace(',', '.').trim());
    if (!Number.isFinite(value) || value < -1000 || value > 1000) return;
    setPackMeta(item, { offsetY: Math.round(value) });
  }

  async function promptPackSize(item) {
    const current = Number(packMetaOf(item).sizeMul) || 1;
    const raw = await askText(T('Множитель размера набора (0.05–8).'), String(current));
    if (raw == null) return;
    const value = Number(String(raw).replace(',', '.').trim());
    if (!Number.isFinite(value) || value < 0.05 || value > 8) return;
    setPackMeta(item, { sizeMul: Math.round(value * 1000) / 1000 });
  }

  async function renameAssetUI(item) {
    const raw = await askText(T('Новое имя символа'), item.name);
    if (raw == null) return;
    const name = String(raw).trim();
    if (!name) return;
    const res = await window.api.renameAsset(item.rel, name);
    if (!res || !res.ok) {
      alert((res && res.error) || T('Не удалось переименовать символ'));
      return;
    }
    const nextRel = res.rel;
    const nextName = nextRel.slice(nextRel.lastIndexOf('/') + 1).replace(/\.[^.]+$/, '');
    for (const s of state.stamps) {
      if (s.rel !== item.rel) continue;
      s.rel = nextRel;
      s.name = nextName;
    }
    // Переименование файла относится и к городам в истории этой карты.
    const plans = new Set((state.doc?.cities || []).map(city => city.plan));
    for (const entry of [...state.undo, ...state.redo]) {
      if (entry.type !== 'city') continue;
      plans.add(entry.city.plan);
      if (entry.previous) plans.add(entry.previous.plan);
    }
    for (const plan of plans) {
      if (plan.houseAssets?.includes(item.rel)) plan.houseAssets = plan.houseAssets.map(rel => rel === item.rel ? nextRel : rel);
    }
    const forests = new Set(state.doc?.forests || []);
    for (const entry of [...state.undo, ...state.redo]) if (entry.type === 'forest') {
      if (entry.before) forests.add(entry.before);
      if (entry.after) forests.add(entry.after);
    }
    for (const forest of forests) forest.species = forest.species.map(s => s.rel === item.rel ? { ...s, rel: nextRel } : s);
    forestEditor?.renameRel(item.rel, nextRel);
    for (const [source, rel] of Object.entries(state.doc?.volcanoAssets || {})) {
      if (rel === item.rel) state.doc.volcanoAssets[source] = nextRel;
    }
    for (const entry of [...state.undo, ...state.redo]) if (entry.type === 'volcano-asset') {
      if (entry.before === item.rel) entry.before = nextRel;
      if (entry.after === item.rel) entry.after = nextRel;
    }
    pinMapAssets();
    await loadFavorites();
    await loadAssets();
    const found = assetByRel(nextRel);
    if (found) selectAsset(found, false);
    setDirty(true);
  }

  async function deleteAssetUI(item) {
    const used = state.stamps.filter(s => s.rel === item.rel).length + cityAssetRels().filter(rel => rel === item.rel).length +
      (state.doc?.forests || []).filter(f => f.species.some(s => s.rel === item.rel)).length +
      volcanoAssetRels().filter(rel => rel === item.rel).length;
    const message = used
      ? T('Удалить «{name}» в корзину? В этой карте он стоит {n} раз(а) и станет пропавшим.', { name: item.name, n: used })
      : T('Удалить «{name}» в корзину?', { name: item.name });
    if (!await appConfirm(message)) return;
    const res = await window.api.deleteAsset(item.rel);
    if (!res || !res.ok) {
      alert((res && res.error) || T('Не удалось удалить символ'));
      return;
    }
    for (const s of state.stamps) {
      if (s.rel === item.rel) s.missing = true;
    }
    await loadFavorites();
    await loadAssets();
    drawScene();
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
    // Биомы и шкала высот по умолчанию лежат в MapDoc, а не в палитре.
    const biomeMatch = /^biome(\d+)$/.exec(key);
    if (biomeMatch) {
      const rgb = MapDoc.BIOME_TINTS[Number(biomeMatch[1])];
      return rgb ? Appearance.rgbToHex(rgb) : '#000000';
    }
    const heightMatch = /^height(\d+)$/.exec(key);
    if (heightMatch) {
      const rgb = MapDoc.HEIGHT_RAMP[Number(heightMatch[1])];
      return rgb ? Appearance.rgbToHex(rgb) : '#000000';
    }
    const colors = state.doc && state.doc.colors;
    // Имена в `MapDoc.colors` — те же, что ключи палитры, кроме основных.
    const derived = {
      land: 'landMid',
      veg: 'veg',
      seaShallow: 'seaShallow',
      seaFoam: 'seaFoam',
      coast: 'coast',
      river: 'river',
      shadow: 'shadow',
      landLo: 'landLo',
      landHi: 'landHi',
      landDry: 'landDry',
      seaDeep: 'seaDeep',
      seaShadow: 'seaShadow',
      seaWarm: 'seaWarm',
      seaCold: 'seaCold',
      ice: 'ice',
      riverDry: 'riverDry',
      riverMud: 'riverMud',
      riverDeep: 'riverDeep',
      salt: 'salt',
      currentWarm: 'currentWarm',
      currentCold: 'currentCold',
      equatorLine: 'equatorLine'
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
    if (state.gen && state.palette) {
      state.gen.shore = clamp(Math.round(state.palette.shore == null ? 40 : state.palette.shore), 0, 200);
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
      img.onerror = () => reject(new Error(T('Не удалось прочитать изображение')));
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
      throw new Error(T('Это не картинка'));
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
        name: name || entry.name || T('Текстура'),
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
          name: T('Своя')
        }));
        applyUiThemeToApp();
        syncUiControls();
        scheduleThemeSave();
        el.custStatus.textContent = T('Текстура меню · {name}', { name: item.name });
        return;
      }
      const kind = target === 'water' ? 'water' : 'land';
      state.textures[kind] = entry;
      applyTexturesToDoc();
      setDirty(true);
      syncTextureCards();
      schedulePreview();
      scheduleLastAppearanceSave();
      el.custStatus.textContent = T('Текстура {kind} · {name}', {
        kind: T(kind === 'water' ? 'воды' : 'суши'),
        name: item.name
      });
    } catch (err) {
      alert(T('Не удалось применить текстуру:') + ' ' + err.message);
    }
  }

  async function deleteLibraryTexture(item) {
    if (!item) return;
    if (!await appConfirm(T('Удалить «{name}» из библиотеки? Текущая карта сохранит свою копию текстуры.', { name: item.name }))) return;
    try {
      await window.api.deleteTexture(item.id);
      if (state.textures.land && state.textures.land.libraryId === item.id) state.textures.land.libraryId = null;
      if (state.textures.water && state.textures.water.libraryId === item.id) state.textures.water.libraryId = null;
      await loadTextureLibrary();
      scheduleLastAppearanceSave();
      el.custStatus.textContent = T('«{name}» удалена из библиотеки', { name: item.name });
    } catch (err) {
      alert(T('Не удалось удалить текстуру:') + ' ' + err.message);
    }
  }

  async function chooseLibraryTexture() {
    const res = await window.api.chooseTexture();
    if (!res || !res.ok) {
      if (res && res.error) alert(T('Не удалось загрузить текстуру:') + ' ' + res.error);
      return;
    }
    try {
      el.custStatus.textContent = T('Добавляем текстуру в библиотеку…');
      const entry = await makeTextureEntry(res.dataUrl);
      const item = await saveTextureToLibrary(entry, res.name);
      if (item) {
        el.custStatus.textContent = T('{name} · в библиотеке', { name: item.name });
        switchCustomizeTab('library');
      }
    } catch (err) {
      alert(T('Не удалось добавить текстуру:') + ' ' + err.message);
    }
  }

  function renderTextureLibrary() {
    if (!el.custLibrary) return;
    const copy = fillSection(
      el.custLibrary,
      T('Мои текстуры'),
      T('Всё, что вы загрузили, остаётся здесь после перезапуска. Отсюда текстуру можно направить в сушу, воду или меню — это по-прежнему разные настройки.')
    );
    const toolbar = document.createElement('div');
    toolbar.className = 'cust-lib-toolbar';
    const countEl = document.createElement('span');
    countEl.className = 'cust-lib-count';
    countEl.textContent = state.textureLibraryReady
      ? count(state.textureLibrary.length, 'текстура', 'текстуры', 'текстур')
      : T('загружаем…');
    const actions = document.createElement('div');
    actions.className = 'cust-lib-toolbar-actions';
    const add = document.createElement('button');
    add.type = 'button';
    add.className = 'btn btn-ghost';
    add.textContent = T('Добавить…');
    add.addEventListener('click', chooseLibraryTexture);
    const folder = document.createElement('button');
    folder.type = 'button';
    folder.className = 'btn btn-ghost';
    folder.textContent = T('Папка текстур');
    folder.addEventListener('click', () => window.api.revealTextures());
    actions.append(add, folder);
    toolbar.append(countEl, actions);
    copy.appendChild(toolbar);

    if (!state.textureLibrary.length) {
      const empty = document.createElement('div');
      empty.className = 'cust-lib-empty';
      empty.textContent = state.textureLibraryReady
        ? T('Пока пусто. Загрузите PNG или JPG — текстура появится здесь и будет доступна в следующий раз.')
        : T('Читаем папку текстур…');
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
      use('land', T('В сушу'));
      use('water', T('В воду'));
      use('ui', T('В меню'), 'lib-wide');
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'lib-delete lib-wide';
      del.dataset.libDelete = item.id;
      del.textContent = T('Удалить из библиотеки');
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
      if (res && res.error) alert(T('Не удалось загрузить текстуру:') + ' ' + res.error);
      return;
    }
    try {
      el.custStatus.textContent = T('Готовим текстуру…');
      const entry = await makeTextureEntry(res.dataUrl);
      entry.name = res.name;
      await saveTextureToLibrary(entry, res.name);
      state.textures[kind] = entry;
      applyTexturesToDoc();
      setDirty(true);
      syncTextureCards();
      schedulePreview();
      el.custStatus.textContent = T('{kind} · {name} · 512×512', {
        kind: T(kind === 'land' ? 'Текстура суши' : 'Текстура воды'),
        name: res.name
      });
    } catch (err) {
      alert(T('Не удалось загрузить текстуру:') + ' ' + err.message);
      el.custStatus.textContent = T('Изменения применяются сразу');
    }
  }

  function clearMapTexture(kind) {
    state.textures[kind] = null;
    applyTexturesToDoc();
    setDirty(true);
    syncTextureCards();
    schedulePreview();
    el.custStatus.textContent = kind === 'land' ? T('Текстура суши убрана') : T('Текстура воды убрана');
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
      if (res && res.error) alert(T('Не удалось загрузить текстуру:') + ' ' + res.error);
      return;
    }
    try {
      el.custStatus.textContent = T('Готовим текстуру интерфейса…');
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
      el.custStatus.textContent = T('Текстура интерфейса · {name}', { name: res.name });
    } catch (err) {
      alert(T('Не удалось загрузить текстуру:') + ' ' + err.message);
      el.custStatus.textContent = T('Изменения применяются сразу');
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
    el.custStatus.textContent = T('Текстура интерфейса убрана');
  }

  function resetMapAppearance() {
    // Снимок до сброса: оформление карты — данные, и вернуть его можно Ctrl+Z.
    const before = state.doc ? {
      palette: Object.assign({}, state.palette),
      style: Object.assign({}, state.mapStyle),
      textures: state.textures
    } : null;
    state.palette = Object.assign({}, PRESETS[0]);
    state.mapStyle = Appearance.normalizeMapStyle();
    state.textures = { land: null, water: null };
    if (state.doc) {
      state.doc.setPalette(state.palette);
      state.palette = state.doc.palette;
      state.doc.setStyle(state.mapStyle);
      state.doc.setTextures(state.textures);
    }
    if (state.doc && before) {
      state.undo.push({
        type: 'appearance',
        before,
        after: {
          palette: Object.assign({}, state.palette),
          style: Object.assign({}, state.mapStyle),
          textures: state.textures
        }
      });
      if (state.undo.length > 40) state.undo.shift();
      state.redo.length = 0;
    }
    if (state.view) state.view.resetTiles();
    setDirty(true);
    scheduleLastAppearanceSave();
    syncCustomizer();
    drawScene();
    el.custStatus.textContent = T('Оформление карты сброшено');
  }

  function resetUiAppearance() {
    state.uiTheme = Appearance.normalizeUiTheme(Appearance.DEFAULT_UI_THEME);
    applyUiThemeToApp();
    syncUiControls();
    scheduleThemeSave();
    el.custStatus.textContent = T('Оформление интерфейса сброшено');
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
    name.textContent = T(field.label);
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
    title.textContent = isLand ? T('Текстура суши') : T('Текстура воды');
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
    upload.textContent = T('Загрузить…');
    upload.addEventListener('click', () => chooseMapTexture(kind));
    const clear = document.createElement('button');
    clear.type = 'button';
    clear.className = 'btn btn-ghost btn-danger';
    clear.dataset.texClear = kind;
    clear.textContent = T('Убрать');
    clear.disabled = true;
    clear.addEventListener('click', () => clearMapTexture(kind));
    actions.append(upload, clear);

    card.append(head, preview, actions);
    parent.appendChild(card);
    return { preview, clear };
  }

  function buildMapPresets() {
    const host = el.custMapPresets;
    fillSection(host, T('Стиль карты'), T('Готовая палитра — быстрый старт. Дальше любой цвет можно поправить вручную.'));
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
      name.textContent = T(preset.name);
      const sub = document.createElement('span');
      sub.className = 'cust-preset-sub';
      sub.textContent = T('{n} px отмель', { n: preset.shore });
      b.append(swatch, name, sub);
      b.addEventListener('click', () => {
        applyMapPreset(preset);
        el.custStatus.textContent = T('Палитра «{name}»', { name: preset.name });
      });
      grid.appendChild(b);
    }
    host.appendChild(grid);
    el.mapPresetButtons = Array.from(grid.children);
  }

  function buildMapPreview() {
    const host = el.custMapPreview;
    fillSection(host, T('Превью'), T('Так лист выглядит с текущими цветами, текстурами и атмосферой.'));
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
    fillSection(host, T('Цвета карты'), T('Почти всё, из чего складывается лист: суша, вода, берег, реки, тени и рамка.'));
    const grid = document.createElement('div');
    grid.className = 'cust-color-grid';
    el.mapColorInputs = {};
    for (const field of MAP_COLOR_FIELDS) {
      el.mapColorInputs[field.key] = makeColorRow(grid, field, 'map', setMapColor);
    }
    host.appendChild(grid);

    // Производные цвета — под раскрытием: их много, а нужны они редко.
    const more = document.createElement('details');
    more.className = 'cust-more';
    const summary = document.createElement('summary');
    summary.textContent = T('Ещё цвета');
    more.appendChild(summary);
    const moreGrid = document.createElement('div');
    moreGrid.className = 'cust-color-grid';
    for (const field of MAP_EXTRA_COLOR_FIELDS) {
      el.mapColorInputs[field.key] = makeColorRow(moreGrid, field, 'map', setMapColor);
    }
    more.appendChild(moreGrid);
    host.appendChild(more);

    // Биомы и шкала высот: правятся редко, поэтому тоже под раскрытием.
    const climateColors = document.createElement('details');
    climateColors.className = 'cust-more';
    const climateSummary = document.createElement('summary');
    climateSummary.textContent = T('Биомы и шкала высот');
    climateColors.appendChild(climateSummary);

    const biomeCaption = document.createElement('div');
    biomeCaption.className = 'cust-more-caption';
    biomeCaption.textContent = T('Биомы');
    const biomeGrid = document.createElement('div');
    biomeGrid.className = 'cust-color-grid';
    for (const field of MAP_BIOME_FIELDS) {
      el.mapColorInputs[field.key] = makeColorRow(biomeGrid, field, 'map', setMapColor);
    }
    climateColors.append(biomeCaption, biomeGrid);

    const heightCaption = document.createElement('div');
    heightCaption.className = 'cust-more-caption';
    heightCaption.textContent = T('Шкала высот');
    const heightGrid = document.createElement('div');
    heightGrid.className = 'cust-color-grid';
    for (const field of MAP_HEIGHT_FIELDS) {
      el.mapColorInputs[field.key] = makeColorRow(heightGrid, field, 'map', setMapColor);
    }
    climateColors.append(heightCaption, heightGrid);
    host.appendChild(climateColors);

    const shore = makeRange(host, {
      label: T('Ширина отмели'),
      min: 0,
      max: 200,
      step: 2,
      value: state.palette.shore == null ? 40 : state.palette.shore,
      format: (v) => `${v} px`,
      dataAttr: 'data-shore',
      key: 'shore',
      onInput: setMapShore,
      hint: T('Сколько пикселей от берега уходит на светлую отмель.')
    });
    el.shoreRange = shore.input;
    el.shoreValue = shore.valueEl;
  }

  function buildMapTextures() {
    const host = el.custMapTextures;
    fillSection(host, T('Текстуры карты'), T('Свои бесшовные PNG или JPG. Каждая текстура приводится к 512 × 512 и хранится внутри .wmap — карту можно передать вместе с ней. Загруженное остаётся в «Библиотеке».'));
    const grid = document.createElement('div');
    grid.className = 'cust-tex-grid';
    el.texCards = {
      land: makeTextureCard(grid, 'land'),
      water: makeTextureCard(grid, 'water')
    };
    host.appendChild(grid);

    el.textureScaleRange = makeRange(host, {
      label: T('Масштаб текстуры'),
      min: 64,
      max: 2048,
      step: 32,
      value: state.mapStyle.textureScale,
      format: (v) => `${v} px`,
      dataAttr: 'data-style',
      key: 'textureScale',
      onInput: (v) => applyMapStyle({ textureScale: v }),
      hint: T('Один повтор текстуры на столько мировых пикселей.')
    });
    el.textureStrengthRange = makeRange(host, {
      label: T('Сила текстуры'),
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
      label: T('Способ наложения'),
      value: state.mapStyle.textureBlend,
      dataAttr: 'data-style',
      key: 'textureBlend',
      options: [
        { value: 'multiply', label: T('Умножение — цвет карты просвечивает') },
        { value: 'mix', label: T('Смешивание — текстура вместо цвета') },
        { value: 'overlay', label: T('Мягкий свет — контраст и фактура') }
      ],
      onChange: (v) => applyMapStyle({ textureBlend: v })
    });
  }

  function buildAtmosphere() {
    const host = el.custMapAtmosphere;
    fillSection(host, T('Атмосфера'), T('Рваный край делает лист куском старой карты. Зерно и виньетка добавляют глубину — всё это попадает и в экспорт PNG.'));
    el.styleRanges = {};
    el.styleRanges.ragged = makeRange(host, {
      label: T('Рваный край'),
      min: 0,
      max: 100,
      step: 1,
      value: state.mapStyle.ragged,
      format: (v) => (v ? `${v}%` : T('выкл')),
      dataAttr: 'data-style',
      key: 'ragged',
      onInput: (v) => applyMapStyle({ ragged: v }),
      hint: T('Край листа выгрызается шумом; форма детерминирована seed карты.')
    });
    el.styleRanges.grain = makeRange(host, {
      label: T('Зерно бумаги'),
      min: 0,
      max: 100,
      step: 1,
      value: state.mapStyle.grain,
      format: (v) => (v ? `${v}%` : T('выкл')),
      dataAttr: 'data-style',
      key: 'grain',
      onInput: (v) => applyMapStyle({ grain: v })
    });
    el.styleRanges.vignette = makeRange(host, {
      label: T('Виньетка'),
      min: 0,
      max: 100,
      step: 1,
      value: state.mapStyle.vignette,
      format: (v) => (v ? `${v}%` : T('выкл')),
      dataAttr: 'data-style',
      key: 'vignette',
      onInput: (v) => applyMapStyle({ vignette: v })
    });
  }

  function buildUiPresets() {
    const host = el.custUiPresets;
    fillSection(host, T('Тема интерфейса'), T('Готовые сочетания для оболочки. Они не трогают карту и её текстуры.'));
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
      name.textContent = T(preset.name);
      const sub = document.createElement('span');
      sub.className = 'cust-preset-sub';
      sub.textContent = preset.accent;
      b.append(swatch, name, sub);
      b.addEventListener('click', () => {
        applyUiPreset(preset);
        el.custStatus.textContent = T('Тема «{name}»', { name: preset.name });
      });
      grid.appendChild(b);
    }
    host.appendChild(grid);
    el.uiPresetButtons = Array.from(grid.children);
  }

  function buildUiColors() {
    const host = el.custUiColors;
    fillSection(host, T('Цвета интерфейса'), T('Фон, панели, поля, линии, текст и акцент. Меняется вся оболочка, включая это окно.'));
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
    fillSection(host, T('Текстура интерфейса'), T('Фон панелей и меню. Это отдельная текстура: она не связана с текстурой суши или воды и хранится в настройках приложения. Загруженное остаётся в «Библиотеке».'));
    const card = document.createElement('div');
    card.className = 'tex-card';
    const head = document.createElement('div');
    head.className = 'tex-card-head';
    const title = document.createElement('span');
    title.className = 'tex-card-title';
    title.textContent = T('Фон меню');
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
    upload.textContent = T('Загрузить…');
    upload.addEventListener('click', chooseUiTexture);
    const clear = document.createElement('button');
    clear.type = 'button';
    clear.className = 'btn btn-ghost btn-danger';
    clear.dataset.uiTextureClear = '1';
    clear.textContent = T('Убрать');
    clear.disabled = true;
    clear.addEventListener('click', clearUiTexture);
    actions.append(upload, clear);
    card.append(head, preview, actions);
    host.appendChild(card);
    el.uiTexPreview = preview;
    el.uiTexClear = clear;
    const opacity = makeRange(host, {
      label: T('Плотность текстуры'),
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
          name: T('Своя')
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
      for (const field of MAP_COLOR_FIELDS.concat(
        MAP_EXTRA_COLOR_FIELDS, MAP_BIOME_FIELDS, MAP_HEIGHT_FIELDS
      )) {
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
      if (el.custPreviewNote) el.custPreviewNote.textContent = T('Ошибка превью — смотрите консоль');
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

    const ragged = state.mapStyle.ragged > 0 ? T('рваный край') : T('ровный лист');
    const texCount = (state.textures.land ? 1 : 0) + (state.textures.water ? 1 : 0);
    if (el.custPreviewNote) el.custPreviewNote.textContent = `${ragged} · ${texCount ? T('текстур: {n}', { n: texCount }) : T('без текстур')}`;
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
        ? T('Интерфейс')
        : state.customizeTab === 'library' ? T('Библиотека') : T('Карта');
    }
    if (state.customizeTab === 'map') schedulePreview();
    if (state.customizeTab === 'library') renderTextureLibrary();
  }

  function openCustomize() {
    if (state.chunkProject) {
      alert(T('Оформление проекта пока не сохраняется: бета правит только маску.'));
      return;
    }
    if (state.customizeOpen) return;
    if (state.settingsOpen) closeSettings();
    if (state.visibilityOpen) closeVisibilityPanel();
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

  // ------------------------------------------------------------- настройки
  //
  // «Настройки» сейчас — это управление. Привязки читаются из
  // %APPDATA%\Stilus\settings.json (секция hotkeys) и работают во всей
  // программе: карта их не хранит, как и тему интерфейса.

  function hotkeyStatus(text) {
    if (el.settingsStatus) el.settingsStatus.textContent = text;
  }

  // ------------------------------------------ сброс и перенос настроек
  //
  // Реестр разделов — `AF.Prefs` (`src/js/prefs.js`). Он знает, где лежит
  // раздел и какую поверхность перечитать; здесь — перечитывание и разметка.
  // Сброс удаляет ключ/файл, а не пишет значение по умолчанию: умолчание
  // живёт в коде и не тянется назад старым файлом настроек.

  // Строка состояния окна настроек — та же, что у клавиш: раздел один.
  const prefsStatus = hotkeyStatus;

  /** Строки разделов: название, пояснение и своя кнопка сброса. */
  function renderPrefsList() {
    if (!el.prefsList || !window.AF || !window.AF.Prefs) return;
    const rows = [];
    for (const section of window.AF.Prefs.list()) {
      const note = section.warn
        ? T(section.note) + ' ' + T('Вместе с разделом удалится: {what}.', { what: T(section.warn) })
        : T(section.note);
      rows.push(
        `<div class="pref-row" data-pref-row="${section.id}">` +
        `<span class="pref-text"><b class="pref-name">${escapeHtml(T(section.title))}</b>` +
        `<span class="pref-note">${escapeHtml(note)}</span></span>` +
        `<button type="button" class="btn btn-ghost btn-danger" data-pref-reset="${section.id}">` +
        `${T('Сбросить')}</button>` +
        `</div>`
      );
    }
    el.prefsList.innerHTML = rows.join('');
  }

  // --- мышь и жесты -----------------------------------------------
  //
  // Значения — `AF.Controls`; строка «Мышь и жесты» в реестре сбрасывает их
  // вместе с ключом `controls`. Формулы зума и кисти тоже там, чтобы проверять
  // их headless.

  const CONTROL_ROWS = [
    { key: 'invertZoom', kind: 'check', label: 'Инвертировать зум колесом' },
    { key: 'wheelBrush', kind: 'check', label: 'Ctrl + колесо меняет размер кисти' },
    { key: 'rightPan', kind: 'check', label: 'Панорама правой кнопкой мыши' },
    {
      key: 'zoomSpeed', kind: 'range', min: 25, max: 300, step: 5,
      label: 'Скорость зума'
    },
    {
      key: 'brushSpeed', kind: 'range', min: 25, max: 300, step: 5,
      label: 'Шаг кисти от колеса'
    }
  ];

  function saveControls() {
    const api = window.api;
    if (!api || !api.setControls) return;
    try {
      api.setControls(state.controls).catch(() => {});
    } catch {
      /* настройка проживёт до перезапуска */
    }
  }

  /** Перестроить блок «Мышь и жесты» из `state.controls`. */
  function renderControlsSettings() {
    const host = el.controlsSettings;
    const C = window.AF.Controls;
    if (!host || !C) return;
    const c = C.normalize(state.controls);
    host.innerHTML = '';
    const caption = document.createElement('div');
    caption.className = 'controls-caption';
    caption.textContent = T('Мышь и жесты');
    host.appendChild(caption);
    for (const row of CONTROL_ROWS) {
      const label = document.createElement('label');
      label.className = row.kind === 'check' ? 'check controls-row' : 'field controls-row';
      const text = document.createElement('span');
      if (row.kind === 'check') {
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.checked = c[row.key] === true;
        input.addEventListener('change', () => {
          state.controls = C.normalize(Object.assign({}, state.controls, { [row.key]: input.checked }));
          if (row.key === 'rightPan' && state.hasMap) updateHint();
          saveControls();
        });
        text.textContent = T(row.label);
        label.append(input, text);
        host.appendChild(label);
        continue;
      }
      const value = document.createElement('b');
      const shown = (v) => String(Math.round(Number(v) * 100)) + '%';
      text.textContent = T(row.label) + ' ';
      value.textContent = shown(c[row.key]);
      text.appendChild(value);
      if (row.hint) {
        const hint = document.createElement('small');
        hint.className = 'controls-hint';
        hint.textContent = ' ' + T(row.hint);
        text.appendChild(hint);
      }
      const input = document.createElement('input');
      input.type = 'range';
      input.min = String(row.min);
      input.max = String(row.max);
      input.step = String(row.step);
      input.value = String(Math.round(Number(c[row.key]) * 100));
      input.addEventListener('input', () => {
        state.controls = C.normalize(Object.assign({}, state.controls, {
          [row.key]: Number(input.value) / 100
        }));
        value.textContent = shown(state.controls[row.key]);
      });
      input.addEventListener('change', saveControls);
      label.append(text, input);
      host.appendChild(label);
    }
  }

  /** Мышь из настроек; null — значения по умолчанию. */
  async function loadControls() {
    const C = window.AF.Controls;
    if (!C) return;
    let saved = null;
    try {
      saved = await window.api.getControls();
    } catch {
      saved = null;
    }
    state.controls = C.normalize(saved);
    renderControlsSettings();
  }

  // --- режим интерфейса и масштаб ------------------------------------
  //
  // `simple` прячет инструменты уровня мира (высота, плиты, климат, горы), но
  // ничего не удаляет: данные и настройки те же, режим переключается обратно.
  // Масштаб — зум страницы Electron, вместе с ним растёт и холст.

  const UI_MODE_LABELS = { simple: 'Простой', full: 'Полный' };
  const UI_SCALES = [80, 90, 100, 110, 125, 150];

  function uiApi() {
    return window.AF.UiMode || null;
  }

  function saveUi() {
    const api = window.api;
    if (!api || !api.setUi) return;
    try {
      api.setUi(state.ui).catch(() => {});
    } catch {
      /* режим проживёт до перезапуска */
    }
  }

  function applyUiMode() {
    const simple = state.ui.mode === 'simple';
    document.body.classList.toggle('simple-mode', simple);
    if (!simple) return;
    if (state.climateOpen || state.tectonicsOpen || state.landFlyoutOpen || state.waterFlyoutOpen) setToolsOpen(null);
    if (state.tectonicsOverview) closeTectonicsOverview();
    // если человек был в «продвинутом» редакторе — выходим в обычную кисть
    if (state.plateEdit) closePlateEditor();
    if (state.climatePanel) closeClimatePanel();
    if (state.tool === 'height') setTool('land');
  }

  function applyUiScale() {
    const api = window.api;
    if (!api || !api.setZoom) return;
    try {
      api.setZoom(state.ui.scale / 100).catch(() => {});
    } catch {
      /* масштаб проживёт до перезапуска */
    }
  }

  function setUiMode(mode) {
    const API = uiApi();
    if (!API) return;
    const next = API.normalize(Object.assign({}, state.ui, { mode }));
    if (next.mode === state.ui.mode) return;
    if (next.mode === 'simple' && confirmDraftExit(() => setUiMode(mode))) return;
    state.ui = next;
    applyUiMode();
    saveUi();
    renderUiSettings();
  }

  function setUiScale(scale) {
    const API = uiApi();
    if (!API) return;
    const next = API.normalize(Object.assign({}, state.ui, { scale }));
    if (next.scale === state.ui.scale) return;
    state.ui = next;
    applyUiScale();
    saveUi();
    renderUiSettings();
  }

  /** Блок «Интерфейс» в окне настроек: режим и масштаб чипами. */
  function renderUiSettings() {
    const host = el.uiSettings;
    if (!host) return;
    host.innerHTML = '';
    const caption = document.createElement('div');
    caption.className = 'controls-caption';
    caption.textContent = T('Интерфейс');
    host.appendChild(caption);

    const modeRow = document.createElement('div');
    modeRow.className = 'ui-row';
    const modeLabel = document.createElement('span');
    modeLabel.className = 'ui-row-label';
    modeLabel.textContent = T('Набор инструментов');
    const modeChips = document.createElement('div');
    modeChips.className = 'chips';
    for (const mode of ['simple', 'full']) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip' + (state.ui.mode === mode ? ' active' : '');
      btn.dataset.uiMode = mode;
      btn.textContent = T(UI_MODE_LABELS[mode]);
      btn.addEventListener('click', () => setUiMode(mode));
      modeChips.appendChild(btn);
    }
    modeRow.append(modeLabel, modeChips);
    host.appendChild(modeRow);

    const scaleRow = document.createElement('div');
    scaleRow.className = 'ui-row';
    const scaleLabel = document.createElement('span');
    scaleLabel.className = 'ui-row-label';
    scaleLabel.textContent = T('Масштаб');
    const scaleChips = document.createElement('div');
    scaleChips.className = 'chips';
    for (const scale of UI_SCALES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip' + (state.ui.scale === scale ? ' active' : '');
      btn.dataset.uiScale = String(scale);
      btn.textContent = scale + '%';
      btn.addEventListener('click', () => setUiScale(scale));
      scaleChips.appendChild(btn);
    }
    scaleRow.append(scaleLabel, scaleChips);
    host.appendChild(scaleRow);

    const note = document.createElement('div');
    note.className = 'controls-hint';
    note.textContent = T('Простой режим прячет высоту, плиты, климат и горы; карта и история не меняются.');
    host.appendChild(note);
  }

  async function loadUi() {
    const API = uiApi();
    if (!API) return;
    let saved = null;
    try {
      saved = await window.api.getUi();
    } catch {
      saved = null;
    }
    state.ui = API.normalize(saved);
    applyPanelWidth(state.ui.panelWidth);
    applyUiMode();
    applyUiScale();
    renderUiSettings();
  }

  // --- память инструментов ------------------------------------------
  //
  // Кисти, перо границы, ширина реки, плотность болота, штамп и умолчания
  // подписей хранятся в секции `tools` (`AF.Tools`). Снимок сравнивается с
  // последним сохранённым, поэтому мазок кистью не пишет файл: запись идёт
  // только когда числа действительно изменились, и с задержкой.

  function toolsSnapshot() {
    const b = state.brush;
    const l = state.lakeBrush;
    const h = state.heightBrush;
    const c = state.countryBrush;
    const lab = state.labelDefaults;
    return {
      brush: { size: b.size, strength: b.strength, soft: b.soft, rough: b.rough, detail: b.detail },
      lake: { size: l.size, strength: l.strength, soft: l.soft, rough: l.rough, detail: l.detail },
      height: { size: h.size, strength: h.strength, soft: h.soft, landOnly: !!h.landOnly },
      country: { width: c.width, rough: c.rough, smooth: c.smooth },
      water: { width: state.waterWidth, snap: !!state.waterSnap, physics: !!state.waterPhysics },
      marsh: { density: state.marshDensity },
      stamp: { size: state.stampSize, jitter: !!state.stampJitter },
      label: {
        size: lab.size, font: lab.font, color: lab.color, halo: lab.halo !== false,
        haloColor: lab.haloColor, bold: !!lab.bold, italic: !!lab.italic
      },
      coastSnap: !!state.coastSnap,
      countrySnap: !!state.countrySnap
    };
  }

  function toolsSignatureOf(snapshot) {
    return Tools ? JSON.stringify(Tools.normalize(snapshot)) : '';
  }

  function applyTools(saved) {
    if (!Tools) return;
    const t = Tools.normalize(saved);
    state.brush = Object.assign({}, t.brush);
    state.lakeBrush = Object.assign({}, t.lake);
    state.heightBrush = Object.assign({}, state.heightBrush, t.height);
    state.countryBrush = Object.assign({}, t.country);
    state.waterWidth = t.water.width;
    state.waterSnap = t.water.snap;
    state.waterPhysics = t.water.physics;
    state.marshDensity = t.marsh.density;
    state.stampSize = t.stamp.size;
    state.stampJitter = t.stamp.jitter;
    state.labelDefaults = Object.assign({}, t.label);
    state.coastSnap = t.coastSnap;
    state.countrySnap = t.countrySnap;
  }

  /** Разложить загруженные значения по ползункам и галочкам. */
  function syncToolControls() {
    const pct = (v) => String(Math.round(Number(v) * 100));
    if (el.brushSize) {
      el.brushSize.value = String(state.brush.size);
      if (el.sizeVal) el.sizeVal.textContent = String(state.brush.size) + ' px';
      el.brushStrength.value = pct(state.brush.strength);
      if (el.strengthVal) el.strengthVal.textContent = pct(state.brush.strength) + '%';
      el.brushSoft.value = pct(state.brush.soft);
      if (el.softVal) el.softVal.textContent = pct(state.brush.soft) + '%';
    }
    if (el.lakeSize) {
      el.lakeSize.value = String(state.lakeBrush.size);
      el.lakeSizeVal.textContent = String(state.lakeBrush.size) + ' px';
      el.lakeRough.value = pct(state.lakeBrush.rough);
      el.lakeRoughVal.textContent = pct(state.lakeBrush.rough) + '%';
      el.lakeDetail.value = String(state.lakeBrush.detail);
      el.lakeDetailVal.textContent = String(state.lakeBrush.detail);
      el.lakeStrength.value = pct(state.lakeBrush.strength);
      el.lakeStrengthVal.textContent = pct(state.lakeBrush.strength) + '%';
      el.lakeSoft.value = pct(state.lakeBrush.soft);
      el.lakeSoftVal.textContent = pct(state.lakeBrush.soft) + '%';
    }
    if (el.heightSize) {
      el.heightSize.value = String(state.heightBrush.size);
      el.heightSizeVal.textContent = String(state.heightBrush.size) + ' px';
      el.heightStrength.value = pct(state.heightBrush.strength);
      el.heightStrengthVal.textContent = pct(state.heightBrush.strength) + '%';
      el.heightSoft.value = pct(state.heightBrush.soft);
      el.heightSoftVal.textContent = pct(state.heightBrush.soft) + '%';
      el.heightLandOnly.checked = state.heightBrush.landOnly !== false;
    }
    if (el.waterWidth) {
      el.waterWidth.value = String(state.waterWidth);
      if (el.waterWidthVal) el.waterWidthVal.textContent = state.waterWidth + ' px';
      if (el.waterSnap) el.waterSnap.checked = !!state.waterSnap;
      if (el.waterPhysics) el.waterPhysics.checked = !!state.waterPhysics;
    }
    if (el.marshDensity) {
      el.marshDensity.value = String(state.marshDensity);
      el.marshDensityVal.textContent = state.marshDensity + '%';
    }
    if (el.countryWidth) {
      el.countryWidth.value = String(state.countryBrush.width);
      el.countryWidthVal.textContent = String(state.countryBrush.width);
      el.countryRough.value = String(state.countryBrush.rough);
      el.countryRoughVal.textContent = state.countryBrush.rough + '%';
      el.countrySmooth.value = String(state.countryBrush.smooth);
      el.countrySmoothVal.textContent = state.countryBrush.smooth + '%';
      if (el.countryCoast) el.countryCoast.checked = !!state.coastSnap;
      if (el.countrySnap) el.countrySnap.checked = !!state.countrySnap;
    }
    if (el.stampSize) {
      el.stampSize.value = String(state.stampSize);
      el.stampSizeVal.textContent = String(state.stampSize);
      el.stampJitter.checked = !!state.stampJitter;
    }
  }

  async function loadTools() {
    let saved = null;
    try {
      saved = await window.api.getTools();
    } catch {
      saved = null;
    }
    applyTools(saved);
    syncToolControls();
    state.toolsLoaded = true;
    state.toolsSignature = toolsSignatureOf(toolsSnapshot());
  }

  let toolsSaveTimer = 0;

  function scheduleToolsSave() {
    if (!state.toolsLoaded) return;
    clearTimeout(toolsSaveTimer);
    toolsSaveTimer = setTimeout(saveToolsNow, 500);
  }

  function saveToolsNow() {
    clearTimeout(toolsSaveTimer);
    toolsSaveTimer = 0;
    if (!state.toolsLoaded) return;
    try {
      const api = window.api;
      if (api && api.setTools) api.setTools(toolsSnapshot()).catch(() => {});
    } catch {
      /* настройки инструментов проживут до перезапуска */
    }
  }

  /** Сохранить, только если снимок действительно изменился. */
  function maybeSaveTools() {
    if (!state.toolsLoaded || !Tools) return;
    const signature = toolsSignatureOf(toolsSnapshot());
    if (signature === state.toolsSignature) return;
    state.toolsSignature = signature;
    scheduleToolsSave();
  }

  function bindToolsMemory() {
    // жадная фаза: правки ползунков, перетаскивание и клавиши ловятся до
    // того, как панели успеют что-то перерисовать
    window.addEventListener('change', maybeSaveTools, true);
    window.addEventListener('pointerup', maybeSaveTools, true);
    window.addEventListener('keyup', maybeSaveTools, true);
  }

  /**
   * Перечитать один раздел после сброса или импорта. Сброс уже случился в
   * файлах; здесь состояние в памяти приводится к тому, что теперь на диске,
   * иначе следующий автосейв вернул бы старые значения.
   */
  async function reloadPref(id) {
    const section = window.AF.Prefs && window.AF.Prefs.section(id);
    if (!section) return;
    switch (section.reload) {
      case 'hotkeys':
        await loadHotkeys();
        break;
      case 'mapview':
        await reloadViewPrefs();
        break;
      case 'newmap':
        await reloadNewMapPrefs();
        break;
      case 'worldtypes':
        await loadWorldTypes();
        if (!WorldTypes[state.gen.type] && !state.worldTypes.some((t) => t.id === state.gen.type)) {
          applyType('clusters');
        }
        syncStartUI();
        break;
      case 'lang':
        await loadLang();
        refreshTranslatedUi();
        break;
      case 'controls':
        await loadControls();
        break;
      case 'ui':
        await loadUi();
        break;
      case 'tools':
        await loadTools();
        break;
      case 'assets':
        await loadAssetSettings();
        break;
      case 'theme':
        await reloadThemePrefs();
        break;
      case 'appearance':
        await reloadAppearancePrefs();
        break;
      default:
        break;
    }
  }

  /** Вид карты: файла нет — «Физическая» без своих пресетов. */
  async function reloadViewPrefs() {
    const M = window.AF.ViewModes;
    if (!M) return;
    // отложенная запись вида не должна вернуть только что сброшенный файл
    clearTimeout(viewSaveTimer);
    viewSaveTimer = 0;
    let saved = null;
    try {
      saved = await window.api.getMapView();
    } catch {
      saved = null;
    }
    state.viewLoaded = true;
    const view = M.restore(saved);
    state.viewMode = view.mode;
    state.viewPresets = view.presets;
    state.visibility = view.visibility;
    state.hiddenGroups = view.hiddenGroups;
    if (state.doc) {
      state.doc.setVisibility(state.visibility);
      const on = M.mountainsOn(view.mode, view.presets);
      if (state.doc.mountains && on != null) state.doc.mountains.visible = on;
    }
    if (state.view) {
      state.view.resetTiles();
      state.view.invalidateSprites();
    }
    syncMountainsToggle();
    if (state.visibilityOpen) renderVisibilityList();
    renderModeSelect();
    drawScene();
  }

  /** Новая карта: файла нет — снимок стартовых значений, затем импорт поверх. */
  async function reloadNewMapPrefs() {
    state.gen = Object.assign({}, GEN_DEFAULTS);
    state.sheet = Object.assign({}, SHEET_DEFAULTS);
    state.layers = Object.assign({}, LAYERS_DEFAULTS);
    state.seed = 0;
    await loadNewMapOptions();
    syncStartUI();
    syncSheetChips();
    syncSheetPreview();
    syncLayerUI();
    syncSeedUI();
  }

  /** Тема: файла нет — тема «Ночь» из `Appearance.DEFAULT_UI_THEME`. */
  async function reloadThemePrefs() {
    clearTimeout(state.themeSaveTimer);
    state.themeSaveTimer = 0;
    let saved = null;
    try {
      saved = await window.api.getTheme();
    } catch {
      saved = null;
    }
    state.uiTheme = Appearance.normalizeUiTheme(saved || Appearance.DEFAULT_UI_THEME);
    applyUiThemeToApp();
    syncUiControls();
  }

  /** Оформление новой карты: открытую карту сброс не трогает. */
  async function reloadAppearancePrefs() {
    clearTimeout(state.lastAppearanceTimer);
    state.lastAppearanceTimer = 0;
    state.lastAppearanceLoaded = true;
    if (state.hasMap) return;
    state.mapStyle = Appearance.normalizeMapStyle();
    state.textures = { land: null, water: null };
    state.palette = Object.assign({}, PRESETS[0]);
    if (state.doc) {
      state.doc.setPalette(state.palette);
      state.palette = state.doc.palette;
      state.doc.setStyle(state.mapStyle);
      state.doc.setTextures(state.textures);
    }
    if (state.view) state.view.resetTiles();
    syncCustomizer();
    drawScene();
  }

  async function resetPrefSection(id) {
    if (!window.AF.Prefs) return;
    const section = window.AF.Prefs.section(id);
    if (!section) return;
    const res = await window.AF.Prefs.reset(id);
    if (!res.ok) {
      prefsStatus(T('Не удалось сбросить: {error}', { error: res.error || '?' }));
      return;
    }
    await reloadPref(id);
    prefsStatus(T('Раздел «{title}» вернулся к умолчаниям.', { title: T(section.title) }));
  }

  async function resetAllPrefsFromUi() {
    if (!window.AF.Prefs) return;
    if (!await appConfirm(T('Вернуть к умолчаниям все настройки программы? Карты, шрифты, текстуры и библиотека символов не пострадают.'))) return;
    const res = await window.AF.Prefs.resetAll();
    if (!res.ok) {
      prefsStatus(T('Не удалось сбросить: {error}', { error: res.error || '?' }));
      return;
    }
    for (const section of window.AF.Prefs.list()) await reloadPref(section.id);
    prefsStatus(T('Все настройки вернулись к умолчаниям. Резервная копия — в папке backups.'));
  }

  async function exportPrefsFromUi() {
    if (!window.AF.Prefs) return;
    const res = await window.AF.Prefs.exportFile();
    if (!res.ok) {
      if (!res.canceled) prefsStatus(T('Экспорт не удался: {error}', { error: res.error || '?' }));
      return;
    }
    prefsStatus(T('Настройки сохранены: {path}', { path: res.path }));
  }

  async function importPrefsFromUi() {
    if (!window.AF.Prefs) return;
    if (!await appConfirm(T('Заменить настройки программы файлом? Текущие сначала сохранятся в резервную копию.'))) return;
    const res = await window.AF.Prefs.importFile();
    if (!res.ok) {
      if (!res.canceled) prefsStatus(T('Импорт не удался: {error}', { error: res.error || '?' }));
      return;
    }
    for (const id of res.sections) await reloadPref(id);
    prefsStatus(T('Настройки импортированы.'));
  }

  /** Список команд с текущими клавишами. Группы идут в порядке таблицы. */
  function renderHotkeyList() {
    if (!el.settingsList) return;
    const rows = [];
    let group = null;
    for (const action of Hotkeys.ACTIONS) {
      if (action.group !== group) {
        group = action.group;
        rows.push(`<div class="hk-group">${T(group)}</div>`);
      }
      const capturing = state.hotkeyCapture === action.id;
      const keys = Hotkeys.keysOf(action.id);
      const text = capturing ? T('Нажмите…') : Hotkeys.display(action.id);
      const cls = ['hk-key'];
      if (capturing) cls.push('is-capturing');
      if (!keys.length) cls.push('is-empty');
      rows.push(
        `<div class="hk-row" data-hk-row="${action.id}">` +
        `<span class="hk-name">${T(action.label)}</span>` +
        `<button type="button" class="${cls.join(' ')}" data-hk="${action.id}" ` +
        `title="${T('Заменить все клавиши команды')}">${text}</button>` +
        `<button type="button" class="hk-add" data-hk-add="${action.id}" ` +
        `title="${T('Добавить ещё одну клавишу')}"${capturing ? ' disabled' : ''}>+</button>` +
        `<button type="button" class="hk-reset" data-hk-reset="${action.id}" ` +
        `title="${T('Вернуть клавиши по умолчанию')}"${Hotkeys.isDefault(action.id) ? ' disabled' : ''}>↺</button>` +
        `<button type="button" class="hk-clear" data-hk-clear="${action.id}" ` +
        `title="${T('Снять все клавиши команды')}"${keys.length ? '' : ' disabled'}>×</button>` +
        `</div>`
      );
    }
    el.settingsList.innerHTML = rows.join('');
  }

  function startHotkeyCapture(id, append) {
    if (!state.settingsOpen) return;
    if (!Hotkeys.ACTIONS.some((a) => a.id === id)) return;
    state.hotkeyCapture = id;
    state.hotkeyAppend = !!append;
    renderHotkeyList();
    hotkeyStatus(append
      ? T('Добавьте клавишу для «{label}»: прежние останутся. Esc — отмена, Backspace — снять все.', { label: T(Hotkeys.labelOf(id)) })
      : T('Нажмите новую клавишу для «{label}». Esc — отмена, Backspace — снять.', { label: T(Hotkeys.labelOf(id)) }));
  }

  /** Нажатие во время записи: окно не должно выполнять команду карты. */
  function onHotkeyCapture(e) {
    if (!state.settingsOpen || !state.hotkeyCapture) return;
    if (e.key === 'Control' || e.key === 'Shift' || e.key === 'Alt' || e.key === 'Meta') return;
    e.preventDefault();
    // именно immediate: обработчик карты висит на том же window и без этого
    // увидел бы Esc/букву и выполнил команду под окном
    e.stopImmediatePropagation();
    const id = state.hotkeyCapture;
    const append = state.hotkeyAppend;
    if (e.key === 'Escape') {
      state.hotkeyCapture = null;
      state.hotkeyAppend = false;
      renderHotkeyList();
      hotkeyStatus(T('Назначение отменено'));
      return;
    }
    if (e.key === 'Backspace' || e.key === 'Delete') {
      Hotkeys.clear(id);
      state.hotkeyCapture = null;
      state.hotkeyAppend = false;
      afterHotkeysChanged();
      hotkeyStatus(T('«{label}»: клавиша снята', { label: T(Hotkeys.labelOf(id)) }));
      return;
    }
    const combo = Hotkeys.combo(e);
    if (!combo || !Hotkeys.isBindable(combo)) {
      hotkeyStatus(T('Эту клавишу назначить нельзя: Esc, Enter, Tab, Space и Backspace заняты программой.'));
      return;
    }
    const res = append ? Hotkeys.add(id, combo) : Hotkeys.assign(id, combo);
    if (!res.ok) {
      hotkeyStatus(T('Не удалось назначить клавишу'));
      return;
    }
    state.hotkeyCapture = null;
    state.hotkeyAppend = false;
    afterHotkeysChanged();
    if (res.duplicate) {
      hotkeyStatus(T('«{label}»: эта комбинация уже назначена', { label: T(Hotkeys.labelOf(id)) }));
      return;
    }
    const freed = res.displaced.map((other) => T(Hotkeys.labelOf(other)));
    hotkeyStatus(freed.length
      ? T('{combo} теперь у «{label}»; у «{freed}» эта клавиша снята.', {
        combo,
        label: T(Hotkeys.labelOf(id)),
        freed: freed.join('», «')
      })
      : T('«{label}»: {combo}', { label: T(Hotkeys.labelOf(id)), combo }));
  }

  function afterHotkeysChanged() {
    renderHotkeyList();
    applyHotkeyTitles();
    saveHotkeys();
  }

  /** Подсказки кнопок: базовая часть запоминается один раз, ключ — из привязки. */
  function applyHotkeyTitles() {
    for (const action of Hotkeys.ACTIONS) {
      if (!action.selector) continue;
      const node = document.querySelector(action.selector);
      if (!node) continue;
      if (node.dataset.hkTitle === undefined) {
        // База — русский ключ из разметки, а не готовый title: иначе после
        // смены языка кэш держал бы подпись прежнего языка.
        const base = node.getAttribute('data-i18n-title')
          || String(node.title || '').replace(/\s*\([^()]*\)\s*$/, '');
        node.dataset.hkTitle = base;
      }
      const keys = Hotkeys.keysOf(action.id);
      const hint = keys.length
        ? ` (${Hotkeys.display(action.id)}${T(action.titleExtra || '')})`
        : '';
      node.title = T(node.dataset.hkTitle) + hint;
    }
  }

  function saveHotkeys() {
    try {
      window.api.setHotkeys(Hotkeys.serialize()).catch(() => {});
    } catch {
      /* настройки недоступны — привязки проживут до перезапуска */
    }
  }

  async function loadHotkeys() {
    try {
      Hotkeys.apply(await window.api.getHotkeys());
    } catch {
      Hotkeys.apply(null);
    }
    applyHotkeyTitles();
    renderHotkeyList();
  }

  /** Чипы языка: «как в системе», русский, английский. */
  function renderLangChips() {
    const mode = window.AF.I18n.getMode();
    document.querySelectorAll('#lang-chips [data-lang]').forEach((btn) => {
      const on = btn.dataset.lang === mode;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-checked', on ? 'true' : 'false');
    });
  }

  /**
   * Строки, собранные в JS, живут в DOM до следующей отрисовки, поэтому после
   * смены языка обходим все поверхности: список шрифтов, слои, панели воды,
   * болот, стран, климата, плит, видимость, оформление, стартовый экран.
   *
   * Каждая поверхность вызывается под защитой: панель в промежуточном
   * состоянии (нет карты, нет выделения, идёт генерация) не должна ломать
   * смену языка целиком.
   */
  function refreshTranslatedUi() {
    const safe = (fn) => {
      try {
        fn();
      } catch (err) {
        console.warn('Перерисовка после смены языка:', err);
      }
    };
    document.querySelectorAll('[data-hk-title]').forEach((node) => {
      delete node.dataset.hkTitle;
    });
    // имя ещё не сохранённого документа — тоже подпись, а не данные
    if (state.docNameAuto) {
      state.docName = T('Новая карта');
      if (el.docName) el.docName.textContent = state.docName;
    }
    safe(populateFontOptions);
    safe(renderUserFonts);
    safe(renderStartScreen);
    safe(renderUserTypes);
    safe(syncSheetChips);
    safe(syncSheetPreview);
    safe(syncSheetNote);
    safe(syncLayerUI);
    for (const legend of document.querySelectorAll('#biome-ranges legend[data-env-key]')) {
      const [label, unit] = ENV_FIELDS[legend.dataset.envKey];
      legend.textContent = T(label) + ' (' + T(unit) + ')';
    }
    if (state.doc && $('biome-choice').options.length) safe(syncBiomeChoices);
    safe(syncHeightPanel);
    safe(() => forestEditor?.sync());
    safe(syncGenUI);
    safe(syncSeedUI);
    safe(syncEmptyUI);
    safe(syncStartUI);
    safe(renderLayerPanel);
    safe(renderHotkeyList);
    safe(renderPrefsList);
    safe(renderControlsSettings);
    safe(renderUiSettings);
    safe(renderVisibilityList);
    safe(renderModeSelect);
    safe(renderPresetList);
    safe(renderTextureLibrary);
    safe(buildCustomizer);
    safe(syncCustomizer);
    safe(syncLabelPanel);
    safe(syncWaterPanel);
    safe(syncMarshPanel);
    safe(syncCountryPanel);
    safe(syncClimatePanel);
    safe(syncPlatePanel);
    safe(syncMountainsToggle);
    safe(syncPanelModes);
    safe(applyHotkeyTitles);
    safe(refreshAssetUI);
    safe(renderBrowser);
    safe(updateMeta);
    safe(updateHint);
    safe(updateZoomLabel);
  }

  /** Язык из настроек приложения; без настройки — как в системе. */
  async function loadLang() {
    let mode = 'auto';
    try {
      mode = await window.api.getLang();
    } catch {
      /* настроек нет — остаётся система */
    }
    window.AF.I18n.init({ lang: mode });
    renderLangChips();
  }

  /** Смена языка: разметка, затем строки из JS; выбор пишется в настройки. */
  async function setUiLang(mode) {
    window.AF.I18n.init({ lang: mode });
    renderLangChips();
    refreshTranslatedUi();
    try {
      await window.api.setLang(mode);
    } catch {
      /* до перезапуска */
    }
  }

  function openSettings() {
    if (state.settingsOpen) return;
    if (state.visibilityOpen) closeVisibilityPanel();
    if (state.browserOpen) closeBrowser();
    if (state.customizeOpen) closeCustomize();
    state.settingsOpen = true;
    state.hotkeyCapture = null;
    state.hotkeyAppend = false;
    renderPrefsList();
    renderControlsSettings();
    renderUiSettings();
    renderHotkeyList();
    hotkeyStatus(T('Изменения сохраняются сразу'));
    el.settings.hidden = false;
    const focus = el.settings.querySelector('[data-action="close-settings"]');
    if (focus) focus.focus();
  }

  function closeSettings() {
    if (!state.settingsOpen) return;
    state.settingsOpen = false;
    state.hotkeyCapture = null;
    state.hotkeyAppend = false;
    el.settings.hidden = true;
    applyHotkeyTitles();
  }

  /** Выполнить команду из таблицы горячих клавиш. */
  function runHotkey(id) {
    // Простой режим — это и доступность, а не только видимость кнопок:
    // спрятанные инструменты не должны открываться по клавише.
    if (state.ui && state.ui.mode === 'simple' && (id === 'tool-height' || id === 'plates')) return;
    switch (id) {
      case 'new': showStart(); break;
      case 'open': openMap(); break;
      case 'save': if (state.hasMap) saveMap(false); break;
      case 'save-as': if (state.hasMap) saveMap(true); break;
      case 'export': if (state.hasMap) exportPng(); break;
      case 'undo': undo(); break;
      case 'redo': redo(); break;
      case 'duplicate':
        if (state.labelSel) duplicateLabel();
        else if (state.tool === 'select') duplicateSelection();
        break;
      case 'zoom-in': zoomBy(1.25); break;
      case 'zoom-out': zoomBy(1 / 1.25); break;
      case 'fit': fitView(); break;
      case 'grid': toggleGrid(); break;
      case 'plates': togglePlates(); break;
      case 'customize': openCustomize(); break;
      case 'visibility': toggleVisibilityPanel(); break;
      case 'settings': openSettings(); break;
      case 'browser': openBrowser(); break;
      case 'brush-smaller': adjustSize(-8); break;
      case 'brush-larger': adjustSize(8); break;
      case 'tool-land': setTool('land'); break;
      case 'tool-water': setTool('water'); break;
      case 'tool-river': setTool('river'); break;
      case 'tool-lake': setTool('lake'); break;
      case 'tool-height': setTool('height'); break;
      case 'tool-marsh': setTool('marsh'); break;
      case 'tool-country': setTool('country'); break;
      case 'tool-lasso': setTool('lasso'); break;
      case 'tool-stamp': setTool('stamp'); break;
      case 'tool-text': setTool('text'); break;
      case 'tool-select': setTool('select'); break;
      case 'tool-pan': setTool('pan'); break;
      default: break;
    }
  }

  /** Обработчики окна настроек. */
  function bindSettings() {
    el.settings.addEventListener('click', (e) => {
      if (e.target === el.settings) closeSettings();
    });
    if (el.settingsReset) {
      el.settingsReset.addEventListener('click', () => {
        Hotkeys.resetAll();
        state.hotkeyCapture = null;
        afterHotkeysChanged();
        hotkeyStatus(T('Все клавиши снова по умолчанию'));
      });
    }
    if (el.prefsList) {
      el.prefsList.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-pref-reset]');
        if (btn) resetPrefSection(btn.dataset.prefReset);
      });
    }
    if (el.prefsExport) el.prefsExport.addEventListener('click', exportPrefsFromUi);
    if (el.prefsImport) el.prefsImport.addEventListener('click', importPrefsFromUi);
    if (el.prefsResetAll) el.prefsResetAll.addEventListener('click', resetAllPrefsFromUi);
    if (el.settingsList) {
      el.settingsList.addEventListener('click', (e) => {
        const key = e.target.closest('[data-hk]');
        if (key) {
          startHotkeyCapture(key.dataset.hk, false);
          return;
        }
        const add = e.target.closest('[data-hk-add]');
        if (add) {
          startHotkeyCapture(add.dataset.hkAdd, true);
          return;
        }
        const reset = e.target.closest('[data-hk-reset]');
        if (reset) {
          const id = reset.dataset.hkReset;
          Hotkeys.resetOne(id);
          if (state.hotkeyCapture === id) {
            state.hotkeyCapture = null;
            state.hotkeyAppend = false;
          }
          afterHotkeysChanged();
          hotkeyStatus(T('«{label}»: клавиши по умолчанию', { label: T(Hotkeys.labelOf(id)) }));
          return;
        }
        const clear = e.target.closest('[data-hk-clear]');
        if (clear) {
          const id = clear.dataset.hkClear;
          Hotkeys.clear(id);
          if (state.hotkeyCapture === id) state.hotkeyCapture = null;
          afterHotkeysChanged();
          hotkeyStatus(T('«{label}»: клавиша снята', { label: T(Hotkeys.labelOf(id)) }));
        }
      });
    }
    // capture-фаза: пока идёт запись, ни одна команда карты не должна сработать
    window.addEventListener('keydown', onHotkeyCapture, true);
  }

  // ------------------------------------------------------------- видимость
  //
  // Панель «Видимость» — только просмотр: флаги живут в state.visibility и
  // в doc.visibility, в `.wmap` не пишутся. Символы скрываются категориями
  // по верхней папке набора ассетов (trees, towns, mountains…).

  const VIS_EYE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.6 12s3.5-6 9.4-6 9.4 6 9.4 6-3.5 6-9.4 6-9.4-6-9.4-6z"/><circle cx="12" cy="12" r="2.7"/></svg>';
  const VIS_EYE_OFF = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.6 12s3.5-6 9.4-6c2 0 3.7.7 5.1 1.6M21.4 12s-3.5 6-9.4 6c-2 0-3.7-.7-5.1-1.6"/><path d="m4 4 16 16"/></svg>';

  /** Категория символа — верхняя папка набора (`trees`, `towns`, …). */
  function stampCategory(s) {
    const rel = String((s && s.rel) || '').replace(/\\/g, '/');
    return rel.split('/')[0] || 'Без группы';
  }

  function visibilityGroupCounts() {
    const counts = new Map();
    for (const s of state.stamps) {
      const group = stampCategory(s);
      counts.set(group, (counts.get(group) || 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => a[0].localeCompare(b[0], 'ru'));
  }

  function renderVisibilityList() {
    if (!el.visibilityList) return;
    const v = state.visibility;
    const rows = [];
    const push = (kind, key, label, on, opts = {}) => {
      const cls = ['vis-row'];
      if (!on) cls.push('off');
      if (opts.sub) cls.push('sub');
      const count = opts.count === '' || opts.count == null
        ? ''
        : `<span class="vis-count">${escapeHtml(String(opts.count))}</span>`;
      const disabled = opts.disabled ? ' disabled' : '';
      rows.push(
        `<button type="button" class="${cls.join(' ')}" data-vis-kind="${kind}" ` +
        `data-vis-key="${escapeHtml(key)}"${opts.hint ? ' title="' + escapeHtml(opts.hint) + '"' : ''}${disabled}>` +
        `<span class="vis-eye">${on ? VIS_EYE : VIS_EYE_OFF}</span>` +
        `<span class="vis-name">${escapeHtml(label)}</span>${count}</button>`
      );
    };

    push('base', 'land', T('Суша'), v.land);
    push('base', 'water', T('Вода'), v.water);
    push('base', 'rivers', T('Реки'), v.rivers);
    push('base', 'marshes', T('Болота'), v.marshes);
    push('base', 'countries', T('Границы стран'), v.countries);
    // Климат — вид, а не данные: гасит цвет биомов и снег, поля остаются.
    const hasClimate = !!(state.doc && state.doc.climate);
    push('base', 'climate', T('Климат (биомы)'), hasClimate && v.climate !== false, { disabled: !hasClimate });
    // Высоты — тот же слой климата, но суша красится высотой: подменяет
    // цвет биомов, поэтому «Климат» при этом не гасится.
    push('base', 'heights', T('Высоты (рельеф)'), hasClimate && v.heights === true, { disabled: !hasClimate });
    // Горизонтали: линии по высоте. Работают и без цветовой шкалы.
    push('base', 'contours', T('Горизонтали'), hasClimate && v.contours === true, { disabled: !hasClimate });
    // Отмывка рельефа: свет с северо-запада по склонам.
    push('base', 'relief', T('Отмывка рельефа'), hasClimate && v.relief === true, { disabled: !hasClimate });
    // Течения — тоже вид: стрелки по воде из полей климата.
    push('base', 'currents', T('Течения'), hasClimate && v.currents !== false, { disabled: !hasClimate });
    push('base', 'oceanFlow', T('Атлас течений'), hasClimate && v.oceanFlow === true,
      { disabled: !hasClimate, hint: T('Стрелки показывают направление, цвет — отклонение от годовой широтной нормы.') });
    // Лёд — тоже вид: паковый лёд у полюсов и лёд на озёрах/реках.
    push('base', 'ice', T('Лёд'), hasClimate && v.ice !== false, { disabled: !hasClimate });
    // Экватор — подсказка редактора мира (пунктир на карте).
    push('base', 'equator', T('Экватор'), hasClimate && v.equator !== false, { disabled: !hasClimate });

    const hasPlates = !!(state.doc?.world?.plates?.length);
    if (hasPlates && !state.chunkProject) {
      push('base', 'volcanoes', T('Вулканический рельеф'), v.volcanoes !== false);
      push('base', 'submarineVolcanoes', T('Подводные вулканы'), v.submarineVolcanoes === true);
    }
    push('plates', '', T('Границы плит'), hasPlates && state.showPlates, { disabled: !hasPlates });

    const m = state.doc && state.doc.mountains;
    const hasMountains = !!(m && m.triangles && m.triangles.length);
    push('mountains', '', T('Горы (значки)'), hasMountains && m.visible !== false, {
      disabled: !hasMountains,
      count: hasMountains ? m.triangles.length : ''
    });
    if (hasMountains && !state.chunkProject) {
      push('base', 'reliefMountains', T('Рельефные горы'), v.reliefMountains === true, { sub: true, disabled: m.visible === false });
    }

    push('symbols', '', T('Символы'), v.symbols, { count: state.stamps.length || '' });
    if (v.symbols) {
      for (const [group, count] of visibilityGroupCounts()) {
        push('group', group, group, !state.hiddenGroups.includes(group), { sub: true, count });
      }
    }
    push('labels', '', T('Надписи'), v.labels, { count: state.labels.length || '' });

    el.visibilityList.innerHTML = rows.join('');
  }

  /** Суша/вода/реки/болота: тайлы кэшируют пиксель, их надо сбросить. */
  function applyBaseVisibility() {
    if (state.doc) state.doc.setVisibility(state.visibility);
    if (state.view) state.view.resetTiles();
    drawScene();
  }

  /** Символы рисуются поверх тайлов — достаточно сбросить спрайтовый кэш. */
  function applySymbolVisibility() {
    if (state.view) state.view.invalidateSprites();
    drawScene();
  }

  // Легенда высот: видна только в режиме «Высоты». Подписи — метры, но
  // положение на шкале — доля суши ниже (см. `MapDoc.heightRamp`), поэтому
  // метры на делениях неравномерные: так и должно быть.
  let heightLegendKey = '';
  let oceanLegendColors = null;
  function syncOceanLegend() {
    const box = el.oceanLegend, doc = state.doc;
    if (!box) return;
    box.hidden = !doc?.climate || !(state.visibility.oceanFlow || (state.climatePanel && state.climateSection === 'currents')) || state.visibility.water === false;
    if (box.hidden) return;
    $('atlas-inspect').hidden = !!state.chunkProject;
    if (oceanLegendColors !== doc.colors) {
      oceanLegendColors = doc.colors;
      const inks = window.AF.OceanAtlas.colors(doc.colors);
      for (const key of ['cold','neutral','warm']) box.style.setProperty('--ocean-'+key,'rgb('+inks[key].join(',')+')');
    }
    el.oceanUnknown.hidden = !window.AF.OceanAtlas.hasUnratedWater(doc);
  }
  function syncHeightLegend() {
    if (!el.heightLegend) return;
    const doc = state.doc;
    const on = !!(doc && doc.climate && state.visibility.heights === true &&
      state.visibility.climate !== false);
    const ramp = on && doc.heightRamp ? doc.heightRamp() : null;
    const depths = ramp && state.visibility.water !== false && doc.hasBathymetry?.();
    const key = ramp
      ? ramp.stops.map((s) => s.m).join(',') + '|' + (doc.palette?.id || '') +
        (depths ? '|' + doc.colors.seaShallow + '|' + doc.colors.seaDeep : '')
      : 'off';
    if (key === heightLegendKey) return;
    heightLegendKey = key;
    $('depth-legend').hidden = !depths;
    if (depths) {
      const { seaShallow, seaDeep } = doc.colors;
      const trench = seaDeep.map(c => Math.round(c * 0.4));
      $('depth-legend-bar').style.background = `linear-gradient(90deg, rgb(${seaShallow}) 0%, rgb(${seaDeep}) 45.45%, rgb(${trench}) 100%)`;
      $('depth-legend-ticks').replaceChildren(...[0, 5, 11].map(km => {
        const tick = document.createElement('span');
        tick.textContent = km + ' ' + T('км');
        return tick;
      }));
    }
    if (!ramp) {
      el.heightLegend.hidden = true;
      return;
    }
    const stops = ramp.stops;
    el.heightLegendBar.style.background = 'linear-gradient(90deg, ' + stops.map((s) => {
      const c = s.rgb.map((v) => Math.round(v)).join(',');
      return `rgb(${c}) ${Math.round(s.f * 100)}%`;
    }).join(', ') + ')';
    el.heightLegendTicks.textContent = '';
    for (const s of stops) {
      const span = document.createElement('span');
      span.textContent = s.m >= 1000 ? `${(s.m / 1000).toFixed(1)} ${T('км')}` : `${s.m} ${T('м')}`;
      el.heightLegendTicks.appendChild(span);
    }
    el.heightLegend.hidden = false;
  }

  function toggleVisibilityItem(kind, key) {
    const v = state.visibility;
    if (kind === 'base' && Object.prototype.hasOwnProperty.call(v, key)) {
      v[key] = !v[key];
      if (key === 'oceanFlow' && v[key]) v.currents = false;
      if (key === 'currents' && v[key]) v.oceanFlow = false;
      applyBaseVisibility();
    } else if (kind === 'mountains') {
      toggleMountains();
    } else if (kind === 'plates') {
      togglePlates();
    } else if (kind === 'symbols') {
      v.symbols = !v.symbols;
      applySymbolVisibility();
    } else if (kind === 'group') {
      const i = state.hiddenGroups.indexOf(key);
      if (i >= 0) state.hiddenGroups.splice(i, 1);
      else state.hiddenGroups.push(key);
      applySymbolVisibility();
    } else if (kind === 'labels') {
      v.labels = !v.labels;
      drawScene();
    }
    renderVisibilityList();
    markViewCustom();
  }

  function showAllVisibility() {
    for (const key of Object.keys(state.visibility)) state.visibility[key] = true;
    state.visibility.currents = false;
    state.hiddenGroups = [];
    if (state.doc) {
      state.doc.setVisibility(state.visibility);
      if (state.doc.mountains) state.doc.mountains.visible = true;
    }
    if (state.doc?.world?.plates?.length) state.showPlates = true;
    syncMountainsToggle();
    if (state.view) {
      state.view.resetTiles();
      state.view.invalidateSprites();
    }
    drawScene();
    renderVisibilityList();
    markViewCustom();
  }

  /**
   * Видимость — вид, а не данные. Новый лист (и открытая карта) получает
   * последний выбранный вид из `settings.json`: это настройка просмотра,
   * а не свойство файла карты.
   */
  function resetVisibility() {
    const M = window.AF.ViewModes;
    let preset = null;
    if (!state.viewLoaded || !M) {
      state.viewMode = 'physical';
      state.visibility = M ? M.defaults() : state.visibility;
      preset = M ? M.byId('physical') : null;
    } else {
      preset = M.byId(state.viewMode, state.viewPresets);
      if (preset) {
        state.visibility = M.flagsOf(state.viewMode, state.viewPresets);
        const groups = M.hiddenGroupsOf(state.viewMode, state.viewPresets);
        if (groups) state.hiddenGroups = groups;
      }
      // «Своя»: флаги уже те, что выбрал пользователь, — их и оставляем.
    }
    if (state.doc) {
      state.doc.setVisibility(state.visibility);
      if (state.doc.mountains && preset) state.doc.mountains.visible = preset.mountains;
    }
    if (state.visibilityOpen) renderVisibilityList();
    renderModeSelect();
  }

  // ------------------------------------------------------- вид карты
  //
  // Режим — это пресет видимости, а не формат данных: он не меняет карту и
  // не попадает в историю. Список живёт в статусбаре, рядом с «Видимостью»:
  // пресет ставит набор галочек одним выбором, а ручная правка любой из них
  // переводит список в «Свою».

  /** Подписи режимов: живут здесь, потому что их видит и переводит интерфейс. */
  function viewModeLabel(id) {
    switch (id) {
      case 'physical': return T('Физическая');
      case 'political': return T('Политическая');
      case 'biomes': return T('Биомы');
      case 'heights': return T('Высоты');
      case 'hydro': return T('Гидрография');
      case 'land': return T('Только суша');
      case 'custom': return T('Своя');
      default: return id;
    }
  }

  /** Список режимов: встроенные, свои, «Своя» и служебные пункты. */
  function renderModeSelect() {
    if (!el.mapMode || !window.AF.ViewModes) return;
    const M = window.AF.ViewModes;
    const sel = el.mapMode;
    sel.textContent = '';
    const add = (value, text, disabled) => {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = text;
      if (disabled) option.disabled = true;
      sel.appendChild(option);
    };
    for (const mode of M.modes(state.viewPresets)) {
      add(mode.id, mode.kind === 'user' ? mode.name : viewModeLabel(mode.id));
    }
    if (state.viewMode === 'custom') add('custom', viewModeLabel('custom'));
    add('__sep', '──────────', true);
    add('__save', T('＋ Сохранить текущий вид…'));
    if (state.viewPresets.length) add('__manage', T('Мои пресеты…'));
    sel.value = state.viewMode;
  }

  /** Поставить режим: флаги видимости, скрытые категории и значки гор. */
  function applyViewMode(id) {
    const M = window.AF.ViewModes;
    const preset = M && M.byId(id, state.viewPresets);
    if (!preset) return false;
    state.viewMode = preset.id;
    state.visibility = M.flagsOf(preset.id, state.viewPresets);
    if (preset.hiddenGroups) state.hiddenGroups = preset.hiddenGroups.slice();
    if (state.doc) {
      state.doc.setVisibility(state.visibility);
      if (state.doc.mountains) state.doc.mountains.visible = preset.mountains;
    }
    syncMountainsToggle();
    if (state.view) {
      state.view.resetTiles();
      state.view.invalidateSprites();
    }
    drawScene();
    if (state.visibilityOpen) renderVisibilityList();
    renderModeSelect();
    saveMapViewSoon();
    return true;
  }

  /**
   * Галочки правили руками: если набор совпал с пресетом — показываем его,
   * иначе «Своя». Течения и экватор режим не меняют: это подсказки.
   */
  function markViewCustom() {
    const M = window.AF.ViewModes;
    if (!M) return;
    const m = state.doc && state.doc.mountains;
    const hasMountains = !!(m && Array.isArray(m.triangles) && m.triangles.length);
    const view = {
      visibility: state.visibility,
      mountains: hasMountains ? m.visible !== false : null,
      hiddenGroups: state.hiddenGroups
    };
    state.viewMode = M.match(view, hasMountains, state.viewPresets);
    renderModeSelect();
    saveMapViewSoon();
  }

  function mapViewPayload() {
    return {
      mode: state.viewMode,
      visibility: Object.assign({}, state.visibility),
      hiddenGroups: state.hiddenGroups.slice(0, 200),
      presets: state.viewPresets.map((p) => ({
        id: p.id,
        name: p.name,
        visibility: Object.assign({}, p.visibility),
        hiddenGroups: p.hiddenGroups.slice(0, 200),
        mountains: p.mountains !== false
      }))
    };
  }

  let viewSaveTimer = 0;

  /** Настройка программы: файл маленький, но писать на каждый клик незачем. */
  function saveMapViewSoon() {
    if (!state.viewLoaded) return;
    clearTimeout(viewSaveTimer);
    viewSaveTimer = setTimeout(() => {
      viewSaveTimer = 0;
      saveMapViewNow();
    }, 250);
  }

  function saveMapViewNow() {
    if (!state.viewLoaded) return;
    const api = window.api;
    if (!api || !api.setMapView) return;
    try {
      api.setMapView(mapViewPayload()).catch(() => {});
    } catch (err) {
      // настройка просмотра не должна ломать работу с картой
    }
  }

  /** Вид из настроек: пресет — флагами, «Своя» — сохранённым набором. */
  async function loadMapView() {
    const M = window.AF.ViewModes;
    let saved = null;
    try {
      saved = await window.api.getMapView();
    } catch (err) {
      saved = null;
    }
    state.viewLoaded = true;
    if (saved && typeof saved === 'object' && M) {
      const view = M.restore(saved);
      state.viewMode = view.mode;
      state.viewPresets = view.presets;
      state.visibility = view.visibility;
      state.hiddenGroups = view.hiddenGroups;
      if (state.doc) {
        state.doc.setVisibility(state.visibility);
        const on = M.mountainsOn(view.mode, view.presets);
        if (state.doc.mountains && on != null) state.doc.mountains.visible = on;
        if (state.view) {
          state.view.resetTiles();
          state.view.invalidateSprites();
        }
        drawScene();
      }
      syncMountainsToggle();
      if (state.visibilityOpen) renderVisibilityList();
    }
    renderModeSelect();
  }

  function bindModeSelect() {
    if (!el.mapMode) return;
    el.mapMode.addEventListener('change', () => {
      const id = el.mapMode.value;
      // «Своя» — состояние, а не выбор: поставить его руками нельзя
      if (id === 'custom') {
        renderModeSelect();
        return;
      }
      // служебные пункты списка открывают окно пресетов
      if (id === '__save' || id === '__manage') {
        renderModeSelect();
        openPresetDialog(id === '__manage' ? 'manage' : 'save');
        return;
      }
      applyViewMode(id);
    });
  }

  // ---------------------------------------------------- свои пресеты вида
  //
  // Пресет — имя плюс текущий вид. Хранится в `settings.json`, в карту не
  // пишется: это настройка просмотра. Диалог открывается из списка «Карта».

  /** Значки гор текущей карты: `null`, если гор у неё нет. */
  function currentViewMountains() {
    const m = state.doc && state.doc.mountains;
    if (!m || !Array.isArray(m.triangles) || !m.triangles.length) return null;
    return m.visible !== false;
  }

  /** Свободное имя по умолчанию — «Пресет N», чтобы не плодить тёзок. */
  function presetNameDefault() {
    const taken = new Set(state.viewPresets.map((p) => p.name.toLowerCase()));
    for (let n = state.viewPresets.length + 1; n < state.viewPresets.length + 50; n++) {
      const name = T('Пресет {n}', { n });
      if (!taken.has(name.toLowerCase())) return name;
    }
    return T('Пресет');
  }

  function presetHint(text) {
    if (!el.presetHint) return;
    el.presetHint.textContent = text || '';
    el.presetHint.hidden = !text;
  }

  /** Уникальный id своего пресета: список маленький, хватает времени и счётчика. */
  function nextPresetId() {
    const used = new Set(state.viewPresets.map((p) => p.id));
    let n = 0;
    let id = '';
    do {
      id = 'user-' + Date.now().toString(36) + '-' + (n++).toString(36);
    } while (used.has(id));
    return id;
  }

  function renderPresetList() {
    if (!el.presetList) return;
    el.presetList.textContent = '';
    if (!state.viewPresets.length) {
      const empty = document.createElement('p');
      empty.className = 'preset-empty';
      empty.textContent = T('Пока нет своих пресетов: настройте вид и сохраните его.');
      el.presetList.appendChild(empty);
      return;
    }
    for (const preset of state.viewPresets) {
      const row = document.createElement('div');
      row.className = 'preset-row';
      if (preset.id === state.viewMode) row.classList.add('active');
      const input = document.createElement('input');
      input.className = 'preset-row-name';
      input.type = 'text';
      input.maxLength = 40;
      input.value = preset.name;
      input.dataset.presetId = preset.id;
      input.setAttribute('aria-label', T('Имя пресета'));
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'preset-del';
      del.textContent = '✕';
      del.dataset.presetDel = preset.id;
      del.title = T('Удалить пресет');
      del.setAttribute('aria-label', T('Удалить пресет'));
      const upd = document.createElement('button');
      upd.type = 'button';
      upd.className = 'preset-upd';
      upd.textContent = '↻';
      upd.dataset.presetUpd = preset.id;
      upd.title = T('Заменить вид текущим');
      upd.setAttribute('aria-label', T('Заменить вид текущим'));
      row.append(input, upd, del);
      el.presetList.appendChild(row);
    }
  }

  /**
   * Открыть окно пресетов. `mode`: `'save'` — сразу к полю имени нового
   * пресета, `'manage'` — к списку (имя не подставляется, чтобы Enter не
   * создал пресет случайно).
   */
  function openPresetDialog(mode) {
    if (state.presetOpen) {
      el.presetName.focus();
      el.presetName.select();
      return;
    }
    if (state.settingsOpen) closeSettings();
    if (state.visibilityOpen) closeVisibilityPanel();
    if (state.browserOpen) closeBrowser();
    if (state.customizeOpen) closeCustomize();
    const manage = mode === 'manage';
    state.presetOpen = true;
    clearPresetConfirm();
    presetHint('');
    el.presetName.value = manage ? '' : presetNameDefault();
    renderPresetList();
    el.presetDialog.hidden = false;
    if (manage && state.viewPresets.length) {
      const first = el.presetList.querySelector('[data-preset-id]');
      if (first) {
        first.focus();
        first.select();
        return;
      }
    }
    el.presetName.focus();
    if (!manage) el.presetName.select();
  }

  function closePresetDialog() {
    if (!state.presetOpen) return;
    clearPresetConfirm();
    state.presetOpen = false;
    el.presetDialog.hidden = true;
    // фокус не должен остаться в скрытом поле: иначе буквы-инструменты молчат
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  }

  /** Сохранить текущий вид под введённым именем. */
  function createPreset() {
    const M = window.AF.ViewModes;
    if (!M) return;
    clearPresetConfirm();
    const name = M.cleanName(el.presetName.value);
    if (!name) {
      presetHint(T('Введите имя пресета.'));
      el.presetName.focus();
      return;
    }
    if (state.viewPresets.length >= M.MAX_USER) {
      presetHint(T('Можно не больше {n} пресетов.', { n: M.MAX_USER }));
      return;
    }
    if (state.viewPresets.some((p) => p.name.toLowerCase() === name.toLowerCase())) {
      presetHint(T('Пресет с таким именем уже есть.'));
      el.presetName.focus();
      el.presetName.select();
      return;
    }
    const preset = M.snapshot({
      visibility: state.visibility,
      mountains: currentViewMountains(),
      hiddenGroups: state.hiddenGroups
    }, name, nextPresetId());
    state.viewPresets.push(preset);
    state.viewMode = preset.id;
    presetHint(T('Пресет сохранён.'));
    el.presetName.value = presetNameDefault();
    renderPresetList();
    renderModeSelect();
    saveMapViewSoon();
    el.presetName.focus();
    el.presetName.select();
  }

  function renamePreset(id, value) {
    const M = window.AF.ViewModes;
    const preset = state.viewPresets.find((p) => p.id === id);
    if (!M || !preset) return;
    const name = M.cleanName(value);
    if (!name) {
      presetHint(T('Имя пресета не может быть пустым.'));
      renderPresetList();
      return;
    }
    if (state.viewPresets.some((p) => p !== preset && p.name.toLowerCase() === name.toLowerCase())) {
      presetHint(T('Пресет с таким именем уже есть.'));
      renderPresetList();
      return;
    }
    if (name === preset.name) return;
    preset.name = name;
    presetHint(T('Пресет переименован.'));
    renderPresetList();
    renderModeSelect();
    saveMapViewSoon();
  }

  /** Спросить подтверждение, прежде чем заменить вид пресета. */
  function askUpdatePreset(id) {
    const preset = state.viewPresets.find((p) => p.id === id);
    if (!preset || !el.presetConfirm) return;
    state.presetConfirmId = preset.id;
    presetHint('');
    el.presetConfirmText.textContent = T('Заменить вид пресета «{name}» текущим?', { name: preset.name });
    el.presetConfirm.hidden = false;
    // фокус на безопасной кнопке: случайный Enter не перезапишет пресет
    el.presetConfirmCancel.focus();
  }

  function clearPresetConfirm() {
    state.presetConfirmId = null;
    if (!el.presetConfirm) return;
    if (el.presetConfirm.contains(document.activeElement)) document.activeElement.blur();
    el.presetConfirm.hidden = true;
  }

  /** Заменить вид существующего пресета текущим; имя и id остаются. */
  function updatePreset(id) {
    const M = window.AF.ViewModes;
    const preset = state.viewPresets.find((p) => p.id === id);
    if (!M || !preset) return;
    clearPresetConfirm();
    const next = M.snapshot({
      visibility: state.visibility,
      mountains: currentViewMountains(),
      hiddenGroups: state.hiddenGroups
    }, preset.name, preset.id);
    preset.visibility = next.visibility;
    preset.hiddenGroups = next.hiddenGroups;
    preset.mountains = next.mountains;
    state.viewMode = preset.id;
    presetHint(T('Пресет «{name}» обновлён текущим видом.', { name: preset.name }));
    renderPresetList();
    renderModeSelect();
    saveMapViewSoon();
  }

  function deletePreset(id) {
    const i = state.viewPresets.findIndex((p) => p.id === id);
    if (i < 0) return;
    const [gone] = state.viewPresets.splice(i, 1);
    if (state.presetConfirmId === gone.id) clearPresetConfirm();
    presetHint(T('Пресет удалён.'));
    if (state.viewMode === gone.id) {
      // вид остаётся на экране; режим становится «Своей» или совпавшим пресетом
      markViewCustom();
    } else {
      renderModeSelect();
      saveMapViewSoon();
    }
    renderPresetList();
  }

  function bindPresetDialog() {
    if (!el.presetDialog) return;
    el.presetCreate.addEventListener('click', createPreset);
    el.presetName.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        createPreset();
      }
    });
    el.presetList.addEventListener('click', (e) => {
      const del = e.target.closest('[data-preset-del]');
      if (del) {
        deletePreset(del.dataset.presetDel);
        return;
      }
      const upd = e.target.closest('[data-preset-upd]');
      if (upd) askUpdatePreset(upd.dataset.presetUpd);
    });
    el.presetConfirmOk.addEventListener('click', () => {
      const id = state.presetConfirmId;
      clearPresetConfirm();
      if (id) updatePreset(id);
    });
    el.presetConfirmCancel.addEventListener('click', clearPresetConfirm);
    el.presetList.addEventListener('change', (e) => {
      const input = e.target.closest('[data-preset-id]');
      if (input) renamePreset(input.dataset.presetId, input.value);
    });
    el.presetDialog.addEventListener('click', (e) => {
      if (e.target === el.presetDialog) closePresetDialog();
    });
    el.presetDialog.querySelectorAll('[data-action="close-presets"]').forEach((btn) => {
      btn.addEventListener('click', closePresetDialog);
    });
  }

  function openVisibilityPanel() {
    if (state.visibilityOpen) return;
    if (state.settingsOpen) closeSettings();
    if (state.browserOpen) closeBrowser();
    if (state.customizeOpen) closeCustomize();
    state.visibilityOpen = true;
    renderVisibilityList();
    el.visibilityPanel.hidden = false;
    el.visibilityToggle.classList.add('active');
    el.visibilityToggle.setAttribute('aria-pressed', 'true');
  }

  function closeVisibilityPanel() {
    if (!state.visibilityOpen) return;
    state.visibilityOpen = false;
    el.visibilityPanel.hidden = true;
    el.visibilityToggle.classList.remove('active');
    el.visibilityToggle.setAttribute('aria-pressed', 'false');
  }

  function toggleVisibilityPanel() {
    if (state.visibilityOpen) closeVisibilityPanel();
    else openVisibilityPanel();
  }

  function bindVisibilityPanel() {
    if (!el.visibilityPanel) return;
    el.visibilityList.addEventListener('click', (e) => {
      const row = e.target.closest('[data-vis-kind]');
      if (!row || row.disabled) return;
      toggleVisibilityItem(row.dataset.visKind, row.dataset.visKey || '');
    });
    el.visibilityAll.addEventListener('click', showAllVisibility);
    document.addEventListener('pointerdown', (e) => {
      if (!state.visibilityOpen) return;
      if (e.target.closest('#visibility-panel') || e.target.closest('#visibility-toggle')) return;
      closeVisibilityPanel();
    });
  }

  // ------------------------------------------------------ выход из программы

  // Все обычные сообщения renderer проходят через одно окно в теме Stilus.
  // Очередь важна: несколько ошибок загрузки могут прийти почти одновременно.
  const messageQueue = [];
  let messageActive = null;
  const nativeConfirm = window.confirm;

  function messageLooksDangerous(text) {
    return /удал|потер|нельзя отменить|необрат|вернуть к умолчаниям|заменить настройки/i.test(String(text));
  }

  function showNextMessage() {
    if (messageActive || !messageQueue.length || !el.messageDialog) return;
    messageActive = messageQueue.shift();
    const item = messageActive;
    const danger = item.danger ?? messageLooksDangerous(item.text);
    el.messageTitle.textContent = item.title || T(item.confirm ? 'Подтвердите действие' : (/не удалось|ошиб/i.test(item.text) ? 'Ошибка' : 'Сообщение'));
    el.messageText.textContent = String(item.text || '');
    el.messageIcon.classList.toggle('danger', !!danger);
    el.messageCancel.hidden = !item.confirm;
    const deleteAction = /^\s*удал/i.test(String(item.text));
    el.messageOk.textContent = item.okLabel || T(item.confirm ? (deleteAction ? 'Удалить' : 'Продолжить') : 'Понятно');
    el.messageOk.classList.toggle('btn-accent', !danger);
    el.messageOk.classList.toggle('btn-danger', !!danger);
    el.messageDialog.hidden = false;
    el.messageOk.focus();
  }

  function closeMessageDialog(result) {
    if (!messageActive) return;
    const item = messageActive;
    messageActive = null;
    el.messageDialog.hidden = true;
    item.resolve(!!result);
    showNextMessage();
  }

  function appMessage(text, options = {}) {
    return new Promise((resolve) => {
      messageQueue.push({ text, ...options, resolve });
      showNextMessage();
    });
  }

  function appAlert(text, options = {}) {
    return appMessage(text, { ...options, confirm: false });
  }

  function appConfirm(text, options = {}) {
    // Старые Electron-сценарии подменяют window.confirm, чтобы автоматически
    // принимать решения. В приложении остаётся нативная функция и сюда не зовётся.
    if (window.confirm !== nativeConfirm) return Promise.resolve(!!window.confirm(text));
    return appMessage(text, { ...options, confirm: true });
  }

  // Существующие информационные ветки остаются простыми, но больше не зовут
  // белое браузерное окно. Подтверждения ниже переведены на await отдельно.
  window.alert = (text) => { appAlert(text); };

  function openExitPrompt() {
    if (state.exitPromptOpen) return;
    if (state.settingsOpen) closeSettings();
    if (state.visibilityOpen) closeVisibilityPanel();
    if (state.browserOpen) closeBrowser();
    if (state.customizeOpen) closeCustomize();
    state.exitPromptOpen = true;
    const name = el.docName ? el.docName.textContent.trim() : '';
    el.exitDocName.textContent = name || T('Новая карта');
    el.exitDialog.hidden = false;
    el.exitSave.focus();
  }

  function closeExitPrompt() {
    state.exitPromptOpen = false;
    el.exitDialog.hidden = true;
  }

  /** Ответ в окне выхода: сохранить и закрыть, закрыть без сохранения, остаться. */
  function answerExit(choice) {
    if (!state.exitPromptOpen) return;
    closeExitPrompt();
    if (choice === 'save') {
      // если пользователь отменил диалог сохранения — программа остаётся открытой
      saveMap(false).then((ok) => {
        if (ok) window.api.confirmClose();
      });
    } else if (choice === 'discard') {
      window.api.confirmClose();
    }
  }

  // ------------------------------------------------ кнопки окна в шапке

  function setWindowMaximized(max) {
    if (!el.winMaximize) return;
    el.winMaximize.classList.toggle('is-max', max);
    const label = max ? T('Восстановить') : T('Развернуть');
    el.winMaximize.title = label;
    el.winMaximize.setAttribute('aria-label', label);
  }

  const TOOL_NAMES = {
    none: 'Выберите инструмент',
    forest: 'Лес',
    land: 'Кисть суши',
    water: 'Кисть воды',
    river: 'Река',
    'river-erase': 'Ластик рек',
    lake: 'Озеро',
    height: 'Высота',
    marsh: 'Болото',
    country: 'Страны',
    lasso: 'Выделение области',
    stamp: 'Символ',
    text: 'Надпись',
    ruler: 'Линейка',
    city: 'Город',
    select: 'Правка',
    pan: 'Перемещение'
  };
  // подсказка живёт в статусбаре: одно место вместо плашки поверх карты
  const TOOL_HINTS = {
    none: 'Выберите инструмент',
    forest: 'Обведите участок или щёлкните по существующему лесу.',
    land: 'ЛКМ — суша · E — вода · Пробел — сдвиг · Колесо — зум',
    water: 'ЛКМ — вода убирает сушу · B — суша · Пробел — сдвиг',
    river: 'Клики — точки · Enter — готово · протяжка — провести сразу · [ ] — ширина',
    'river-erase': 'ЛКМ — стереть участок русла · [ ] — диаметр · Esc — отменить мазок',
    lake: 'ЛКМ — вырезать воду (озеро) · [ ] — размер · B — суша',
    height: 'ЛКМ — поднять, Alt — опустить · [ ] — размер · климат пересчитывается кнопкой справа',
    marsh: 'Клики/протяжка — контур · замкнуть: у первой точки, двойной клик или Enter · Backspace — убрать точку · V — выбрать, двойной клик по кромке — узел',
    country: 'Зажмите и ведите по кромке — страна замкнётся у начала · клики тоже работают · берег обхватывается сам · толщина/шероховатость/сглаживание справа · V у кромки — выбрать и тянуть',
    text: 'ЛКМ — поставить надпись · текст справа · V — двигать · Del — удалить',
    ruler: 'Первый клик — начало · второй — конец · Esc — очистить',
    city: 'Щёлкните по суше, чтобы разместить город.',
    pan: 'ЛКМ — сдвиг · Колесо — зум · 0 — вписать карту'
  };

  function updateHint() {
    let hint;
    const plates = state.doc && state.doc.world && state.doc.world.plates;
    if (state.chunkProject && state.tool === 'select') {
      hint = state.citySel ? T('Город выбран · Del — удалить · Esc — снять выбор')
        : T('В проекте-чанках щёлкните по городу для правки.');
    } else if (state.chunkProject && state.tool !== 'forest' && state.tool !== 'city') {
      hint = T('Проект-чанки (бета): ЛКМ — кисть · Пробел — сдвиг · колесо — зум · Ctrl+S — сохранить');
    } else if ((state.plateEdit || state.tectonicsOverview) && state.geoInspect) {
      hint = T('Нажмите на карту для сведений о плите, коре и ближайшей границе. Esc — выход.');
    } else if (state.plateEdit) {
      hint = state.doc.plateEdits && state.doc.plateEdits.mode !== 'plate' ? el.plateHelp.textContent
        : T('Плиты: тяните ядро · конец стрелки — скорость · «Пересобрать мир» применит');
    } else if (state.tectonicsOverview) {
      hint = tectonicsTitle() + ' · ' + T('Что здесь?');
    } else if (state.climatePanel && !state.biomePanel) {
      hint = window.AF.SeasonView.inspection ? T('Выберите точку в море или на суше.') :
        window.AF.SeasonView.overlay ? T('Нажмите на карту, чтобы посмотреть год в этой точке.') :
        state.climateSection !== 'world' ? T('Выберите вид карты или нажмите «Что здесь?».') :
        T('Климат: параметры справа · тяните экватор на карте · Ctrl+Z — отмена');
    } else if (state.showPlates && plates && plates.length) {
      hint = T('Плиты: {n} · оранжевая — континентальная · синяя — океаническая · красная — горячая точка', { n: plates.length });
    } else if (state.drawPicker && canPickDrawingSample()) {
      hint = T('Щёлкните по образцу · после выбора вернётся рисование · Esc — отмена');
    } else if (canChooseDrawMethod() && state.drawMethod === 'rectangle') {
      hint = T('Тяните рамку от угла к углу · Shift — квадрат · Esc — отмена');
    } else if (paintWithArea()) {
      hint = T('Обведите область · отпустите — залить · Esc — отмена');
    } else if (areaTool() === 'biome') {
      hint = $('biome-mode').value === 'restore'
        ? T('ЛКМ — вернуть биом по климату · размер справа')
        : T('ЛКМ — рисовать биом · размер справа');
    } else if (canChooseDrawMethod() && ['marsh','country','forest'].includes(areaTool())) {
      hint = T('Зажмите ЛКМ и рисуйте кистью · [ ] — размер · Esc — отмена');
    } else if (state.tool === 'lasso') {
      if (state.region) {
        hint = T('Выделено {p}% листа · тяните мышью — материк переедет · Del — залить водой · Esc — снять', {
          p: (regionPercent() || 0).toFixed(1)
        });
      } else if (state.regionDraw) {
        hint = T('Ведите по кромке · отпустите — контур замкнётся · Esc — отмена');
      } else {
        hint = T('Обведите материк лассо: зажмите ЛКМ и ведите по кромке, отпустите — замкнётся');
      }
    } else if (state.tool === 'ruler' && state.ruler) {
      hint = T('{distance} · {action}', {
        distance: formatDistance(rulerDistanceKm(state.ruler.a, state.ruler.b)),
        action: state.ruler.done ? T('клик — новое измерение · Esc — очистить') : T('второй клик — зафиксировать · Esc — очистить')
      });
    } else if (state.tool === 'stamp') {
      hint = !state.selectedAsset
        ? T('Выберите символ в панели справа')
        : (!state.selectedAsset.img
          ? T('Символ загружается…')
          : T('{name} · ЛКМ — поставить · тянуть — рассыпать · [ ] — размер', { name: state.selectedAsset.name }));
    } else if (state.tool === 'text') {
      hint = selectedLabel()
        ? T('Текст справа · V — тянуть · R — поворот · Del — удалить')
        : T('ЛКМ — поставить надпись · текст справа');
    } else if (state.tool === 'select') {
      const water = selectedWater();
      const items = selectedStamps();
      const label = selectedLabel();
      const country = selectedCountry();
      if (label) {
        const name = String(label.text || '').split(/\r?\n/)[0].slice(0, 28) || T('надпись');
        hint = T('«{name}» · тяните · уголки — масштаб · кружок — поворот · {bones} · Del удалить', {
          name,
          bones: state.labelBonesOn ? T('кости — изгиб') : T('«Кости» — изгиб')
        });
      } else if (water) {
        const item = water.item;
        const name = item.name
          ? '«' + item.name + '»'
          : water.kind === 'river' ? T('река') : water.kind === 'marsh' ? T('болото') : T('озеро');
        hint = water.kind === 'river'
          ? T('{name} · тяните целиком или за ручку · [ ] ширина · Del удалить · Esc снять', { name })
          : water.kind === 'marsh'
            ? T('{name} · тяните целиком или за узел · плотность справа · Del удалить · Esc снять', { name })
            : T('{name} · тяните целиком · Del удалить · Esc снять', { name });
      } else if (state.citySel) {
        hint = T('Город выбран · Del — удалить · Esc — снять выбор');
      } else if (!items.length) {
        hint = country
          ? T('{name} · тяните целиком или за узел · цвет и толщина справа · Del удалить · Esc снять', {
            name: country.name ? '«' + country.name + '»' : T('Страна {id}', { id: country.id })
          })
          : T('Кликните по символу, воде или обведите рамкой');
      }
      else if (items.length === 1) hint = T('{name} · тяните · [ ] размер · R поворот · Del удалить', { name: items[0].name });
      else hint = T('{symbols} · тяните · [ ] размер · R поворот · Del удалить', { symbols: count(items.length, 'символ', 'символа', 'символов') });
    } else {
      hint = T(TOOL_HINTS[state.tool] || '');
    }
    if (canOpenBrushMenu()) hint += ' · ' + T(['river', 'river-erase'].includes(brushContext()) ? 'ПКМ — меню реки' : 'ПКМ — меню кисти');
    el.statusHint.textContent = hint;
  }

  // ------------------------------------------------- инструменты и режимы

  // Какие блоки правой панели относятся к текущему инструменту. «Карта» —
  // справочная и остаётся всегда; всё остальное появляется только по делу.
  const PANEL_BLOCKS = {
    plates: 'plate-block',
    climate: 'climate-block',
    biome: 'biome-block',
    brush: 'brush-block',
    lakeBrush: 'lake-block',
    height: 'height-block',
    water: 'water-block',
    riverErase: 'river-erase-block',
    marsh: 'marsh-block',
    country: 'country-block',
    city: 'city-block',
    forest: 'forest-block',
    citySelection: 'city-selection-block',
    region: 'region-block',
    labels: 'label-block',
    layers: 'layers-block',
    assets: 'assets-block'
  };
  const PANEL_BY_TOOL = {
    land: ['brush'],
    water: ['brush', 'water'],
    river: ['water'],
    'river-erase': ['riverErase'],
    lake: ['lakeBrush'],
    height: ['height'],
    marsh: ['marsh'],
    country: ['country'],
    city: ['city'],
    forest: ['forest', 'assets', 'layers'],
    lasso: ['region'],
    stamp: ['assets', 'layers'],
    text: ['labels', 'layers'],
    select: ['layers'],
    pan: []
  };

  let panelContext = null;

  function syncPanelModes() {
    // В редакторе плит правая панель показывает только плиты: иначе
    // кисти, вода и символы отвлекают от того, что сейчас меняется.
    const keys = new Set((state.plateEdit || state.tectonicsOverview)
      ? ['plates']
      : (state.climatePanel ? [state.biomePanel ? 'biome' : 'climate'] : (PANEL_BY_TOOL[state.tool] || [])));
    if (paintWithArea() || state.drawPicker) { keys.delete('brush'); keys.delete('lakeBrush'); }
    else if (canChooseDrawMethod() && ['marsh','country','forest'].includes(areaTool())) keys.add('brush');
    if (!state.plateEdit && !state.tectonicsOverview && !state.climatePanel && state.tool === 'select') {
      if (state.chunkProject) keys.delete('layers');
      if (state.citySel) keys.add('citySelection');
      if (state.waterSel) keys.add(state.waterSel.kind === 'marsh' ? 'marsh' : 'water');
      if (state.countrySel) keys.add('country');
      if (state.labelSel) keys.add('labels');
    }
    for (const key of Object.keys(PANEL_BLOCKS)) {
      const block = document.getElementById(PANEL_BLOCKS[key]);
      if (block) block.hidden = !keys.has(key);
    }
    const context = state.plateEdit || state.tectonicsOverview ? 'tectonics-' + state.tectonicsSection
      : state.climatePanel ? state.climateSection : state.tool;
    if (context !== panelContext) {
      document.querySelector('.panel').scrollTop = 0;
      panelContext = context;
    }
  }

  function toolDrawers() {
    return [
      [el.toolsToggle, el.toolsDrawer, state.toolsOpen],
      [el.landTool, el.landFlyout, state.landFlyoutOpen],
      [el.waterTool, el.waterFlyout, state.waterFlyoutOpen],
      [el.platesEdit, el.tectonicsDrawer, state.tectonicsOpen],
      [el.climateMenuToggle, el.climateDrawer, state.climateOpen]
    ];
  }

  function positionHeaderMenu(toggle, menu) {
    const box = window.AF.BrushControls.menuBounds(el.stage);
    const anchor = toggle.getBoundingClientRect();
    const drawer = menu.classList.contains('tools-drawer');
    // Панели разделов масштабируются через CSS zoom внутри рабочей области.
    // Меню шапки с position: fixed используют координаты окна напрямую.
    const scale = drawer ? Number(getComputedStyle(menu).zoom) || 1 : 1;
    const origin = drawer ? menu.parentElement.getBoundingClientRect() : { left: 0, top: 0 };
    menu.style.maxWidth = box.width / scale + 'px';
    menu.style.maxHeight = box.height / scale + 'px';
    if (drawer) {
      const preferred = parseFloat(getComputedStyle(menu).getPropertyValue('--drawer-width'));
      menu.classList.toggle('wrapped', preferred * scale > box.width);
    }
    const width = menu.getBoundingClientRect().width;
    const left = Math.max(box.left, Math.min(anchor.left, box.right - width));
    menu.style.left = (left - origin.left) / scale + 'px';
    menu.style.top = (box.top - origin.top) / scale + 'px';
  }

  function positionToolsDrawer() {
    const current = toolDrawers().find(([, , open]) => open);
    if (current) positionHeaderMenu(current[0], current[1]);
  }

  function repositionMenus() {
    positionToolsDrawer();
    for (const [toggle, popup] of [[el.fileMenuToggle, el.fileMenuPopup],
      [el.projectMenuToggle, el.projectMenuPopup], [$('draw-method-toggle'), $('draw-method-popup')]]) {
      if (popup && !popup.hidden) positionHeaderMenu(toggle, popup);
    }
    positionBrushMenu();
  }

  function resizePanels() {
    const scale = Math.max(0.8, Math.min(1.6, window.innerWidth / 1366));
    document.querySelector('.workspace').style.setProperty('--panel-scale', String(scale));
    repositionMenus();
  }

  function setToolsOpen(panel) {
    state.toolsOpen = panel === 'map';
    state.landFlyoutOpen = panel === 'land';
    state.waterFlyoutOpen = panel === 'water';
    if (state.landFlyoutOpen || state.waterFlyoutOpen) {
      const menu = state.landFlyoutOpen ? el.landFlyout : el.waterFlyout;
      for (const button of menu.children) {
        const selected = button.dataset.tool ? button.dataset.tool === state.tool :
          state.tool === 'height' && state.heightBrush.raise === (button.dataset.action === 'set-height-raise');
        button.classList.toggle('active', selected);
        button.setAttribute('aria-pressed', String(selected));
        button.disabled = !!state.chunkProject && !chunkTools.has(button.dataset.tool);
      }
    }
    state.climateOpen = panel === 'climate';
    state.tectonicsOpen = panel === 'tectonics';
    el.side.classList.toggle('tools-open', state.toolsOpen);
    for (const [toggle, drawer, open] of toolDrawers()) {
      drawer.classList.toggle('open', open);
      drawer.inert = !open;
      drawer.setAttribute('aria-hidden', String(!open));
      toggle.setAttribute('aria-expanded', String(open));
    }
    positionToolsDrawer();
    setStampFlyout(false);
    setUtilityFlyout(false);
  }

  function setStampFlyout(open) {
    if (open) closeOtherToolFlyouts('stamp');
    setToolbarFlyout(el.stampTool, el.stampFlyout, open);
  }

  function setUtilityFlyout(open) {
    if (open) closeOtherToolFlyouts('utility');
    setToolbarFlyout(el.utilityTool, el.utilityFlyout, open);
  }

  /** В ящике одновременно открыт только один список инструментов. */
  function closeOtherToolFlyouts(except) {
    if (except !== 'stamp') setStampFlyout(false);
    if (except !== 'utility') setUtilityFlyout(false);
  }

  /** Группа — не инструмент: перед выбором подпункта активный инструмент снимается. */
  function toggleToolGroup(kind) {
    const flyout = kind === 'stamp' ? el.stampFlyout : el.utilityFlyout;
    const open = !flyout.classList.contains('open');
    if (open && !state.chunkProject) setTool('none');
    if (kind === 'stamp') setStampFlyout(open);
    else setUtilityFlyout(open);
  }

  function setToolbarFlyout(button, flyout, open) {
    flyout.classList.toggle('open', open);
    button.setAttribute('aria-expanded', String(open));
    button.closest('.tool-group').classList.toggle('flyout-open', open);
  }

  const chunkTools = new Set(['pan', 'land', 'water', 'lake', 'forest', 'city', 'select']);
  function setTool(tool) {
    if (state.chunkProject && !chunkTools.has(tool)) return;
    if (confirmDraftExit(() => setTool(tool))) return;
    heldWater = null;
    cancelAreaDraw();
    if (state.tool === 'forest' && tool !== 'forest') forestEditor?.cancel();
    if (tool !== 'stamp') state.pendingStamp = null;
    if (tool !== 'river-erase') state.riverErase = null;
    if (tool !== 'river') state.waterDraw = null;
    if (tool !== 'ruler') state.ruler = null;
    if (state.tool === 'city' && tool !== 'city') clearCityPreview();
    if (tool !== 'select') state.citySel = null;
    state.tool = tool;
    if (tool === 'forest') forestEditor?.sync();
    // панель «Климат» — как редактор плит: уход к инструменту её закрывает
    if (state.climatePanel) closeClimatePanel();
    if (state.plateEdit) closePlateEditor();
    if (state.tectonicsOverview) closeTectonicsOverview();
    state.marquee = null;
    pruneSelection();
    // незаконченное лассо и само выделение не переживают смену инструмента
    if (tool !== 'lasso') {
      state.region = null;
      state.regionDraw = null;
      state.regionDrag = null;
      state.regionSel = null;
    }
    // незаконченный контур болота не переживает смену инструмента
    if (tool !== 'marsh') {
      state.marshDraw = null;
      state.marshDrawing = false;
    }
    // незаконченный контур страны тоже не переживает смену инструмента
    if (tool !== 'country') {
      state.countryDraw = null;
      state.countryDrawing = false;
    }
    // надпись можно держать выбранной только в «Правке» и «Надписи»:
    // в остальных инструментах рамка мешала бы рисовать
    if (tool !== 'select' && tool !== 'text') state.labelSel = null;
    el.toolbarButtons.forEach((b) => b.classList.toggle('active', b.dataset.tool === tool));
    el.stampTool.classList.toggle('active', ['stamp', 'forest', 'city'].includes(tool));
    el.utilityTool.classList.toggle('active', ['pan', 'lasso', 'ruler'].includes(tool));
    setUtilityFlyout(false);
    setStampFlyout(false);
    if (state.landFlyoutOpen || state.waterFlyoutOpen) setToolsOpen(null);
    el.stage.classList.toggle('pan-tool', tool === 'pan');
    el.stage.classList.toggle('edit-tool', tool === 'select');
    el.stage.classList.toggle('text-tool', tool === 'text');
    el.stage.classList.toggle('marsh-tool', tool === 'marsh');
    el.stage.classList.toggle('country-tool', tool === 'country');
    el.stage.classList.toggle('lasso-tool', tool === 'lasso');
    el.stage.classList.toggle('ruler-tool', tool === 'ruler');
    el.stage.classList.toggle('city-tool', tool === 'city');
    el.statusTool.textContent = T(TOOL_NAMES[tool] || tool);
    if (tool !== 'select') {
      state.waterSel = null;
      state.waterWidthEdit = null;
      state.marshEdit = null;
      syncWaterPanel();
    }
    // страну держим выбранной только в «Странах» и «Правке»
    if (tool !== 'select' && tool !== 'country') {
      state.countrySel = null;
      state.countryNodeSel = null;
    }
    syncLabelPanel();
    syncPanelModes();
    syncMarshPanel();
    syncCountryPanel();
    syncRegionPanel();
    syncHeightPanel();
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

  /**
   * Грубая высота для климата в файл: сетка та же, что у гидросети, 1 байт на
   * клетку. Климат от неё детерминирован, поэтому поля в `.wmap` не пишутся.
   */
  async function terrainCoarsePayload(doc) {
    const ec = doc.hydro?.elevCoarse ?? doc.climate?.elevCoarse;
    if (!ec || !ec.data || !ec.data.length) return null;
    return {
      climateLand: !doc.climate?.ocean && (doc.climate?.seasons || doc.climate?.version >= 4)
        ? await window.api.deflate(doc.climate.land) : undefined,
      oceanLinks: doc.climate?.ocean ? await window.api.deflate(doc.climate.ocean.links) : undefined,
      climateSeed: doc.climate?.seed,
      cell: ec.cell,
      max: ec.max,
      w: ec.gw,
      h: ec.gh,
      elev: await window.api.deflate(ec.data)
    };
  }

  /** Всё, что уходит в `.wmap` и в index.json проекта, без записи на диск. */
  async function buildMapPayload(doc = state.doc, includeObjects = true) {
    const maskB64 = await window.api.deflate(doc.mask);
    return {
      app: 'stilus',
      version: 2,
      w: doc.w,
      h: doc.h,
      seed: doc.seed,
      // Число озёр считается по маске; в проекте маски нет, поэтому число
      // едет в index.json вместе с остальными данными.
      lakeCount: doc.mask ? countLakes(doc) : (doc.lakeCount || 0),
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
      biomePaint: doc.biomePaint?.size ? Array.from(doc.biomePaint) : undefined,
      biomePaintLocked: doc.biomePaintLocked !== false,
      customBiomes: doc.customBiomes?.size ? Array.from(doc.customBiomes) : undefined,
      generatedBiomeGrid: doc.generatedBiomes ? await window.api.deflate(new Uint8Array(doc.generatedBiomes.buffer)) : undefined,
      world: doc.world
        ? {
            seed: doc.world.seed,
            params: doc.world.params,
            plates: doc.world.plates,
            hotspots: doc.world.hotspots,
            // Грубая высота для климата: 1 байт на клетку. Поля климата в файл
            // не пишутся — они пересчитываются при открытии из этих данных.
            terrainCoarse: await terrainCoarsePayload(doc)
          }
        : null,
      // Вода — данные, а не пересчёт: открытие карты больше не генерирует мир.
      hydro: doc.hydro ? Hydro.toJSON(doc.hydro) : null,
      hydroStale: !!doc.hydroStale,
      // Горы — тоже данные: старые карты приходят без них и остаются пустыми.
      mountains: doc.mountains && Mountains ? Mountains.toJSON(doc.mountains) : null,
      // Страны — такие же данные: контуры в мировых координатах.
      countries: includeObjects && Countries ? Countries.toJSON(doc.countries) : null,
      cities: includeObjects ? window.AF.CityPreview.readCities(doc.cities) : [],
      geologicEvents: includeObjects ? doc.geologicEvents || [] : [],
      volcanoEdits: includeObjects && Object.keys(doc.volcanoEdits || {}).length ? doc.volcanoEdits : undefined,
      volcanoAssets: includeObjects && Object.keys(doc.volcanoAssets || {}).length ? doc.volcanoAssets : undefined,
      forests: includeObjects ? Forests.readAll(doc.forests) : [],
      stamps: (includeObjects ? state.stamps : []).map((s) => ({
        name: s.name,
        rel: s.rel,
        w: s.w || (s.img && s.img.width) || 0,
        h: s.h || (s.img && s.img.height) || 0,
        x: s.x,
        y: s.y,
        scale: s.scale,
        rot: s.rot || 0,
        layer: s.layer || (state.mapLayers[0] && state.mapLayers[0].id) || LAYER_MAIN
      })),
      // Слои: порядок в массиве — стопка снизу вверх. Надписи лежат в слоях
      // рядом с символами и переживают сохранение вместе с картой.
      layers: (includeObjects ? state.mapLayers : []).map((l) => ({
        id: l.id,
        name: l.name,
        visible: l.visible !== false,
        locked: l.locked === true,
        opacity: clamp(Number(l.opacity == null ? 1 : l.opacity), 0, 1)
      })),
      labels: (includeObjects ? state.labels : []).map((l) => ({
        id: l.id,
        text: l.text,
        x: l.x,
        y: l.y,
        size: l.size,
        font: l.font,
        color: l.color,
        halo: l.halo !== false,
        haloColor: l.haloColor,
        bold: !!l.bold,
        italic: !!l.italic,
        rot: l.rot || 0,
        bones: normalizeBones(l.bones),
        layer: l.layer
      }))
    };
  }

  /** Текст ошибки без обёртки Electron: «Error invoking remote method 'x': Error: …». */
  function errText(err) {
    const raw = (err && (err.message || String(err))) || '';
    return raw
      .replace(/^Error invoking remote method '[^']*':\s*/, '')
      .replace(/^Error:\s*/, '');
  }

  async function saveMap(saveAs) {
    const doc = state.doc;
    if (!doc || climateRebuildBusy) return false;
    if (state.chunkProject) return saveChunkProject();
    busy(T('Сохраняем…'));
    try {
      const payload = await buildMapPayload();
      const sketch = doc.world?.params?.sketch === true;
      const res = await window.api.saveMap({ json: JSON.stringify(payload), saveAs, sketch, recoveryToken: state.recovery.token });
      if (!res || !res.ok) {
        // Отмена диалога выбора файла — не ошибка и не повод для сообщения.
        if (res && res.canceled) return false;
        if (res?.exists) {
          alert(T('Выберите имя нового файла.'));
          return false;
        }
        alert(T('Не удалось сохранить карту:') + ' ' + ((res && res.error) || ''));
        return false;
      }
      state.docName = res.name;
      state.recovery.token = null;
      state.docNameAuto = false;
      el.docName.textContent = res.name;
      setDirty(false);
      return true;
    } catch (err) {
      // Раньше сбой здесь оставлял «Сохраняем…» навсегда и молчал: сюда
      // попадают нехватка памяти на строку JSON, сбой сжатия, обрыв IPC.
      alert(T('Не удалось сохранить карту:') + ' ' + errText(err));
      return false;
    } finally {
      idle();
    }
  }

  /**
   * Сохранить проект-чанки: пишутся только правленые чанки. Мипы для них
   * собирает main из level0, поэтому в IPC уходит 1 МБ на чанк, а не все уровни.
   */
  async function saveChunkProject() {
    const doc = state.doc;
    if (!doc || !doc.dirtyChunks) return false;
    const chunks = doc.dirtyChunks();
    busy(T('Сохраняем чанки…'));
    try {
      const meta = await window.api.updateProjectMeta({
        forests: Forests.readAll(doc.forests), layers: state.mapLayers, cities: doc.cities
      });
      if (!meta?.ok) throw new Error(meta?.error || T('Не удалось сохранить данные проекта'));
      const res = await window.api.saveChunks(chunks);
      idle();
      if (!res || !res.ok) {
        alert(T('Не удалось сохранить чанки:') + ' ' + ((res && res.error) || ''));
        return false;
      }
      doc.clearDirty();
      setDirty(false);
      updateHint();
      return true;
    } catch (err) {
      idle();
      alert(T('Не удалось сохранить чанки:') + ' ' + err.message);
      return false;
    }
  }

  /** Нарезать открытую `.wmap` в проект-папку и, если согласятся, открыть его. */
  async function saveAsChunkProject() {
    const doc = state.doc;
    if (!doc || !doc.mask) {
      alert(T('Проект-чанки создаётся из обычной карты: откройте .wmap и повторите.'));
      return;
    }
    busy(T('Нарезаем проект на чанки…'));
    try {
      const payload = await buildMapPayload();
      const res = await window.api.createProject({ json: JSON.stringify(payload) });
      idle();
      if (!res.ok) {
        if (!res.canceled) alert(T('Не удалось сохранить проект:') + ' ' + (res.error || ''));
        return;
      }
      // Проект — это текущее состояние карты: сразу открываем его, иначе
      // человек останется на `.wmap` и не поймёт, куда делась папка.
      openMapData({ ok: true, path: res.path, name: res.name, json: res.json });
    } catch (err) {
      idle();
      alert(T('Не удалось сохранить проект:') + ' ' + err.message);
    }
  }

  function chunkWizardPreset(id) {
    return WorldTypes[id] || WorldTypes.clusters || Object.values(WorldTypes)[0];
  }

  function chunkWorldDimensions() {
    const w = Number(el.chunkWorldSize.value) || 32768;
    const aspect = Math.max(1, Number(el.chunkWorldAspect.value) || 1);
    const h = Math.max(1024, Math.round((w / aspect) / 256) * 256);
    return { w, h, coarseW: w / 16, coarseH: h / 16 };
  }

  function chunkParamValues() {
    const out = {};
    for (const input of el.chunkParamInputs) out[input.dataset.chunkParam] = Number(input.value);
    return out;
  }

  function syncChunkParamLabels() {
    const presetId = el.chunkWorldType.value;
    const clusterInput = el.chunkWizard.querySelector('[data-chunk-param="clusters"]');
    const continents = Number(el.chunkWizard.querySelector('[data-chunk-param="continents"]').value);
    clusterInput.disabled = presetId !== 'clusters';
    clusterInput.max = Math.min(5, continents);
    if (clusterInput.disabled) clusterInput.value = String(chunkWizardPreset(presetId).clusters);
    for (const input of el.chunkParamInputs) {
      const key = input.dataset.chunkParam;
      const label = el.chunkWizard.querySelector(`[data-chunk-val="${key}"]`);
      if (label) label.textContent = ['clusters', 'continents', 'plates'].includes(key) ? input.value : `${input.value}%`;
    }
    el.chunkTypeState.textContent = state.chunkPreview.modified ? T('изменённый') : T('пресет');
  }

  function invalidateChunkPreview(modified = true) {
    state.chunkPreview.key = '';
    state.chunkPreview.world = null;
    if (modified) state.chunkPreview.modified = true;
    el.chunkWizardCreate.disabled = true;
    el.chunkPreviewFrame.classList.remove('ready');
    el.chunkPreviewEmpty.textContent = T('Постройте превью перед созданием проекта');
    syncChunkParamLabels();
  }

  function updateChunkWizard() {
    if (!el.chunkWizard || el.chunkWizard.hidden) return;
    const dims = chunkWorldDimensions();
    const size = dims.w;
    const land = Number(el.chunkWorldLand.value) || 22;
    const islands = Number(el.chunkWorldIslands.value) || 0;
    const coast = Number(el.chunkWorldCoast.value) || 0;
    const chunks = Math.ceil(dims.w / 1024) * Math.ceil(dims.h / 1024);
    const storedRatio = clamp(land / 100 + 0.18 + islands / 1000, 0.12, 0.82);
    const middleMb = chunks * storedRatio * 1.333;
    const lowMb = Math.max(8, middleMb * 0.72);
    const highMb = middleMb * 1.32;
    const time = size === 8192 ? T('около 20–60 секунд') : size === 16384 ? T('около 1–3 минут') : T('около 4–8 минут');
    el.chunkLandValue.textContent = `${land}%`;
    el.chunkIslandsValue.textContent = `${islands}%`;
    el.chunkCoastValue.textContent = `${coast}%`;
    const disk = lowMb >= 1024
      ? `${(lowMb / 1024).toFixed(1)}–${(highMb / 1024).toFixed(1)} ГБ`
      : `${Math.round(lowMb)}–${Math.round(highMb)} МБ`;
    el.chunkWizardSummary.innerHTML =
      `<div class="chunk-summary-item"><span>${escapeHtml(T('Чанков'))}</span><b>${chunks.toLocaleString()}</b></div>` +
      `<div class="chunk-summary-item"><span>${escapeHtml(T('Место на диске'))}</span><b>${escapeHtml(disk)}</b></div>` +
      `<div class="chunk-summary-item"><span>${escapeHtml(T('Ориентир по времени'))}</span><b>${escapeHtml(time)}</b></div>` +
      `<p class="chunk-summary-note"><b>${dims.w.toLocaleString()} × ${dims.h.toLocaleString()} px</b> · ${escapeHtml(T('Оценка приблизительная: океанские миры занимают меньше, изрезанный берег — больше. Генерация использует два worker’а.'))}</p>`;
  }

  function openChunkWizard() {
    if (!el.chunkWizard || state.generating) return;
    el.chunkWorldType.textContent = '';
    for (const [id, type] of Object.entries(WorldTypes)) {
      const option = document.createElement('option');
      option.value = id;
      option.textContent = T(type.label || id);
      el.chunkWorldType.appendChild(option);
    }
    const type = WorldTypes[state.gen.type] ? state.gen.type : 'clusters';
    el.chunkWorldType.value = type;
    el.chunkWorldSeed.value = clampSeed(state.seed);
    el.chunkWorldLand.value = clamp(Math.round(state.gen.land), 8, 60);
    el.chunkWorldIslands.value = clamp(Math.round(state.gen.islands), 0, 100);
    el.chunkWorldCoast.value = clamp(Math.round(state.gen.coast), 0, 100);
    el.chunkWorldAspect.value = '1';
    el.chunkWizard.hidden = false;
    state.chunkPreview.modified = false;
    applyChunkWizardType(false);
    invalidateChunkPreview(false);
    updateChunkWizard();
  }

  function closeChunkWizard() {
    if (el.chunkWizard) el.chunkWizard.hidden = true;
  }

  function applyChunkWizardType(invalidate = true) {
    const preset = chunkWizardPreset(el.chunkWorldType.value);
    if (preset && Number.isFinite(preset.land)) el.chunkWorldLand.value = preset.land;
    if (preset && Number.isFinite(preset.islandShare)) el.chunkWorldIslands.value = Math.round(preset.islandShare * 100);
    const defaults = {
      clusters: preset.clusters, continents: preset.continents, plates: state.gen.plates,
      islandFragment: preset.islandFragment * 100, islandElongation: preset.islandElongation * 100,
      massDecay: preset.massDecay * 100, mainSize: preset.mainSize * 100,
      islandGain: preset.islandGain * 100, islandShare: (preset.referenceIslandShare ?? preset.islandShare) * 100,
      islandSize: preset.islandSize * 100
    };
    for (const input of el.chunkParamInputs) {
      if (input.dataset.chunkParam === 'clusters') input.max = 5;
      input.value = Math.round(Number(defaults[input.dataset.chunkParam]) || Number(input.min));
    }
    state.chunkPreview.modified = false;
    if (invalidate) invalidateChunkPreview(false);
    syncChunkParamLabels();
    updateChunkWizard();
  }

  function chunkWizardOptions() {
    const dims = chunkWorldDimensions();
    const seed = clampSeed(el.chunkWorldSeed.value);
    const id = el.chunkWorldType.value;
    const values = chunkParamValues();
    const params = genParams();
    params.tectonicVersion = 4;
    params.worldType = id;
    params.silhouette = chunkWizardPreset(id).silhouette;
    params.landShare = clamp(Number(el.chunkWorldLand.value) / 100, 0.08, 0.6);
    params.islands = clamp(Number(el.chunkWorldIslands.value) / 100, 0, 1);
    params.coast = clamp(Number(el.chunkWorldCoast.value) / 100, 0, 1);
    params.clusters = Math.min(values.continents, id === 'clusters' ? values.clusters : chunkWizardPreset(id).clusters);
    params.continents = values.continents;
    params.plates = values.plates;
    params.islandFragment = values.islandFragment / 100;
    params.islandElongation = values.islandElongation / 100;
    params.profile = { massDecay: values.massDecay / 100, mainSize: values.mainSize / 100,
      islandGain: values.islandGain / 100, islandShare: values.islandShare / 100, islandSize: values.islandSize / 100 };
    const key = JSON.stringify({ dims, seed, params });
    return { ...dims, seed, params, key };
  }

  function drawMaskPreview(canvas, world, maxW, maxH) {
    const k = Math.min(maxW / world.w, maxH / world.h);
    canvas.width = Math.max(1, Math.round(world.w * k));
    canvas.height = Math.max(1, Math.round(world.h * k));
    const ctx = canvas.getContext('2d');
    const image = ctx.createImageData(canvas.width, canvas.height);
    for (let y = 0; y < canvas.height; y++) {
      const sy = Math.min(world.h - 1, Math.floor(y * world.h / canvas.height));
      for (let x = 0; x < canvas.width; x++) {
        const sx = Math.min(world.w - 1, Math.floor(x * world.w / canvas.width));
        const land = world.mask[sy * world.w + sx] >= 128;
        const i = (y * canvas.width + x) * 4;
        image.data[i] = land ? 205 : 72; image.data[i + 1] = land ? 181 : 111;
        image.data[i + 2] = land ? 126 : 125; image.data[i + 3] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);
  }

  function drawChunkPreview(world, dims) {
    const canvas = el.chunkPreviewCanvas;
    drawMaskPreview(canvas, world, 384, 180);
    el.chunkPreviewFrame.classList.add('ready');
    canvas.setAttribute('aria-label', `${dims.w} × ${dims.h}`);
  }

  function openWorldSketch() {
    const doc = state.doc;
    if (!state.hasMap || !doc?.mask || state.chunkProject || state.generating || el.worldSketch.open) return;
    const land = doc.countLand();
    if (land === 0 || land === 1) {
      alert(T('Нарисуйте на листе сушу и воду, чтобы построить мир из наброска.'));
      return;
    }
    const draft = state.worldSketch;
    draft.source = doc;
    draft.seed = clampSeed(doc.world?.seed || doc.seed || 1);
    el.worldSketchKeep.value = '50';
    drawMaskPreview(el.worldSketchBefore, doc, 320, 220);
    el.worldSketch.showModal();
    updateWorldSketchPreview();
  }

  function clearWorldSketch() {
    const draft = state.worldSketch;
    draft.worker?.terminate();
    draft.worker = null;
    draft.source = null;
    draft.preview = null;
  }

  function invalidateWorldSketchPreview() {
    const draft = state.worldSketch;
    el.worldSketchValue.textContent = el.worldSketchKeep.value + '%';
    el.worldSketchStatus.textContent = T('Считаем предварительный берег…');
    el.worldSketchCreate.disabled = true;
    el.worldSketchAfter.hidden = true;
    draft.preview = null;
    draft.worker?.terminate();
    draft.worker = null;
  }

  function updateWorldSketchPreview() {
    const draft = state.worldSketch;
    const doc = draft.source;
    if (!doc || draft.applying) return;
    invalidateWorldSketchPreview();
    const worker = new Worker('js/worldsketch-worker.js');
    draft.worker = worker;
    const complete = (mask) => {
      if (draft.worker !== worker) return;
      worker.terminate();
      draft.worker = null;
      draft.preview = mask;
      drawMaskPreview(el.worldSketchAfter, { mask, w: doc.w, h: doc.h }, 320, 220);
      el.worldSketchAfter.hidden = false;
      el.worldSketchCreate.disabled = false;
      el.worldSketchStatus.textContent = T('Берег готов к применению.');
    };
    const opts = { w: doc.w, h: doc.h, seed: draft.seed, strength: 1 - Number(el.worldSketchKeep.value) / 100 };
    worker.onmessage = (event) => complete(event.data);
    worker.onerror = (event) => {
      event.preventDefault();
      if (draft.worker !== worker) return;
      try {
        complete(WorldSketch.refine({ ...opts, mask: doc.mask }));
      } catch (err) {
        worker.terminate();
        draft.worker = null;
        console.error(err);
        el.worldSketchStatus.textContent = T('Не удалось построить берег.');
      }
    };
    const mask = new Uint8Array(doc.mask);
    worker.postMessage({ ...opts, mask }, [mask.buffer]);
  }

  async function applyWorldSketch() {
    const draft = state.worldSketch;
    const doc = draft.source;
    if (!doc || doc !== state.doc || !draft.preview || draft.applying) return;
    draft.applying = true;
    state.generating = true;
    for (const input of [el.worldSketchCreate, el.worldSketchKeep, el.worldSketchCancel]) input.disabled = true;
    try {
      el.worldSketchStatus.textContent = T('Строим мир из наброска…');
      await new Promise((resolve) => setTimeout(resolve, 30));
      const params = {
        sketch: true, tectonics: 0, tectonicVersion: 4,
        rivers: Math.max(0.1, doc.world?.params?.rivers || state.gen.rivers / 100),
        climate: worldClimate(doc) || newWorldClimate(),
        widthKm: worldWidthKm(doc),
        lakes: doc.world?.params?.lakes ?? state.gen.lakes
      };
      const built = WorldSketch.build({
        w: doc.w, h: doc.h, mask: draft.preview, seed: draft.seed, params,
        lakeMinShare: lakeMinShareFrom(params.lakes)
      });
      if (!built) throw new Error(T('Для расчёта рельефа нужно больше суши.'));
      const result = { ...built.world, world: built.world, hydro: built.hydro, mountains: built.mountains, palette: doc.palette };
      const json = JSON.stringify(await buildMapPayload(result, false));
      const path = await window.api.currentPath();
      let original = { path };
      if (!path || state.dirty) {
        const snapshot = JSON.stringify(await buildMapPayload());
        const stash = await window.api.stashSketch({
          json: snapshot, name: state.docName, w: doc.w, h: doc.h, recoveryToken: state.recovery.token
        });
        if (!stash.ok) throw new Error(stash.error || T('Не удалось сохранить копию наброска для возврата.'));
        original = { id: stash.id };
      }
      draft.origins.push(original);
      el.worldSketchReturn.hidden = false;
      el.worldSketch.close();
      openMapData({ ok: true, name: T('Мир из наброска'), json, unsaved: true });
    } catch (err) {
      console.error(err);
      el.worldSketchStatus.textContent = errText(err);
    } finally {
      state.generating = false;
      draft.applying = false;
      for (const input of [el.worldSketchCreate, el.worldSketchKeep, el.worldSketchCancel]) input.disabled = false;
    }
  }

  async function returnToWorldSketch() {
    const origins = state.worldSketch.origins;
    const origin = origins[origins.length - 1];
    if (!origin || state.generating || el.busy.classList.contains('show')) return;
    if (state.dirty && !await appConfirm(T('Текущая карта не сохранена. Вернуться к наброску?'))) return;
    busy(T('Открываем карту…'));
    try {
      const res = origin.id ? await window.api.returnToSketch(origin.id) : await window.api.openMapPath(origin.path);
      if (!res?.ok) throw new Error(res?.error || T('Не удалось открыть набросок.'));
      origins.pop();
      el.worldSketchReturn.hidden = !origins.length;
      openMapData(res);
    } catch (err) {
      idle();
      alert(errText(err));
    }
  }

  async function buildChunkPreview() {
    if (state.chunkPreview.building) return;
    const options = chunkWizardOptions();
    state.chunkPreview.building = true;
    el.chunkPreviewBuild.disabled = true;
    el.chunkPreviewBuild.textContent = T('Строим…');
    el.chunkPreviewEmpty.textContent = T('Строим общую форму мира…');
    try {
      const world = await WorldGen.generate({ w: options.coarseW, h: options.coarseH, seed: options.seed, ...options.params, rivers: 0 });
      const current = chunkWizardOptions();
      if (current.key !== options.key) return;
      state.chunkPreview.key = options.key;
      state.chunkPreview.world = world;
      drawChunkPreview(world, options);
      el.chunkWizardCreate.disabled = false;
    } catch (err) {
      console.error(err);
      el.chunkPreviewEmpty.textContent = T('Не удалось построить превью');
    } finally {
      state.chunkPreview.building = false;
      el.chunkPreviewBuild.disabled = false;
      el.chunkPreviewBuild.textContent = T('Обновить превью');
    }
  }

  function formatElapsed(ms) {
    const sec = Math.max(0, Math.floor(ms / 1000));
    return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
  }

  function showChunkProgress() {
    const p = state.chunkCreate;
    p.active = true; p.canceling = false; p.startedAt = Date.now(); p.done = 0; p.total = 0; p.stored = 0;
    el.chunkProgress.hidden = false;
    el.chunkProgressCancel.disabled = false;
    el.chunkProgressCancel.textContent = T('Отменить создание');
    updateChunkProgress('coarse', 0);
    clearInterval(p.timer);
    p.timer = setInterval(() => { el.chunkProgressTime.textContent = formatElapsed(Date.now() - p.startedAt); }, 500);
  }

  function updateChunkProgress(stage, ratio, data) {
    const p = state.chunkCreate;
    if (!p.active) return;
    if (data) { p.done = data.done || 0; p.total = data.total || 0; p.stored = data.stored || 0; }
    const overall = stage === 'chunks' ? 0.15 + clamp(ratio, 0, 1) * 0.85 : clamp(ratio, 0, 1) * 0.15;
    el.chunkProgressStage.textContent = p.canceling
      ? T('Останавливаем worker’ы и удаляем временные файлы…')
      : stage === 'chunks' ? T('Записываем независимые чанки…') : T('Строим общую форму мира…');
    el.chunkProgressBar.style.width = `${Math.round(overall * 100)}%`;
    el.chunkProgressPercent.textContent = `${Math.round(overall * 100)}%`;
    el.chunkProgressDone.textContent = `${p.done.toLocaleString()} / ${p.total.toLocaleString()}`;
    el.chunkProgressStored.textContent = p.stored.toLocaleString();
    el.chunkProgressWater.textContent = Math.max(0, p.done - p.stored).toLocaleString();
    el.chunkProgressTime.textContent = formatElapsed(Date.now() - p.startedAt);
  }

  function hideChunkProgress() {
    clearInterval(state.chunkCreate.timer);
    state.chunkCreate.timer = 0;
    state.chunkCreate.active = false;
    el.chunkProgress.hidden = true;
  }

  async function cancelChunkCreation() {
    const p = state.chunkCreate;
    if (!p.active || p.canceling) return;
    p.canceling = true;
    el.chunkProgressCancel.disabled = true;
    el.chunkProgressCancel.textContent = T('Отменяем…');
    updateChunkProgress(p.total ? 'chunks' : 'coarse', p.total ? p.done / p.total : 0);
    try { await window.api.cancelLargeProject(); } catch (_) { /* createLargeProject сообщит итог */ }
  }

  async function createLargeChunkProject(options) {
    if (state.generating) return;
    state.generating = true;
    const worldW = options && options.w ? options.w : 32768;
    const worldH = options && options.h ? options.h : worldW;
    const seed = clampSeed(options && options.seed != null ? options.seed : state.seed);
    state.seed = seed;
    const params = { ...(options?.params || genParams()), tectonicVersion: 4 };
    const coarseW = options && options.coarseW ? options.coarseW : worldW / 16;
    const coarseH = options && options.coarseH ? options.coarseH : worldH / 16;
    showChunkProgress();
    try {
      const cached = options && state.chunkPreview.key === options.key ? state.chunkPreview.world : null;
      const coarse = cached || await WorldGen.generate(
        { w: coarseW, h: coarseH, seed, ...params, rivers: 0 },
        (_stage, ratio) => updateChunkProgress('coarse', ratio)
      );
      if (cached) updateChunkProgress('coarse', 1);
      if (state.chunkCreate.canceling) return;
      const index = {
        palette: state.palette,
        appearance: state.doc && state.doc.style ? { style: state.doc.style } : undefined,
        world: {
          seed,
          params: Object.assign({}, coarse.params || params, { profile: Object.assign({}, params.profile) }),
          ...window.AF.PlateGeom.scaleLayout(coarse.plates, coarse.hotspots, worldW / coarseW, worldH / coarseH)
        },
        hydro: null,
        mountains: null,
        countries: [], labels: [], mapLayers: [], regions: []
      };
      const res = await window.api.createLargeProject({
        w: worldW, h: worldH, coarseW, coarseH, seed,
        coarseMask: coarse.mask, index
      });
      if (!res.ok) {
        if (!res.canceled) alert(T('Не удалось сохранить проект:') + ' ' + (res.error || ''));
        return;
      }
      state.chunkPreview.world = null;
      state.chunkPreview.key = '';
      openMapData({ ok: true, path: res.path, name: res.name, json: res.json });
    } catch (err) {
      console.error(err);
      alert(T('Не удалось сохранить проект:') + ' ' + err.message);
    } finally {
      hideChunkProgress();
      state.generating = false;
    }
  }

  async function openChunkProject() {
    if (confirmDraftExit(openChunkProject)) return;
    if (state.dirty && !await appConfirm(T('Текущая карта не сохранена — её изменения будут потеряны. Открыть проект?'))) {
      return;
    }
    // Снимаем старый проект до открытия нового: иначе отложенный
    // `project:close` погасит уже новый путь в main.
    leaveChunkProject();
    const res = await window.api.openProject();
    if (!res.ok) {
      if (res.error) alert(T('Не удалось открыть проект:') + ' ' + res.error);
      return;
    }
    openMapData(res);
  }

  /**
   * Климат проекта: маски целиком в памяти нет, поэтому суша берётся с
   * грубого уровня чанков, а высота — из `world.terrainCoarse`. Сетка климата
   * и так coarse, точности хватает; на 48 Мп это читает ~3 МБ чанков.
   */
  async function buildChunkClimate(doc, data) {
    const tc = data.world && data.world.terrainCoarse;
    const cp = doc.world && doc.world.params && doc.world.params.climate;
    if (!tc || !cp || !window.AF.Climate || !doc.levelMask) return null;
    const w = doc.w;
    const h = doc.h;
    const cell = Number(tc.cell) || 0;
    const gw = Number(tc.w) || 0;
    const gh = Number(tc.h) || 0;
    if (!cell || !gw || !gh) return null;
    const oceanLinks = Number(cp.v) >= 4 && tc.oceanLinks ? new Uint8Array(await window.api.inflate(tc.oceanLinks)) : null;
    const oceanLand = window.AF.OceanFlow.landFromLinks(oceanLinks,gw,gh);
    let land = oceanLand, raster = null;
    if (!land && Number(cp.v) >= 4 && tc.climateLand) {
      const savedLand = new Uint8Array(await window.api.inflate(tc.climateLand));
      if (savedLand.length === gw * gh) land = savedLand;
    }
    if (!land) {
      let scale = 1;
      while (Math.ceil(w / scale) * Math.ceil(h / scale) > 4e6) scale *= 2;
      const level = Math.log2(scale);
      if (level >= doc.levels) return null;
      raster = { ...doc.levelMask(level), worldW: w, worldH: h, scale };
      land = new Uint8Array(gw * gh);
      for (let gy = 0; gy < gh; gy++) {
        const ly = Math.floor(Math.min(h - 1, (gy + 0.5) * cell) / scale);
        for (let gx = 0; gx < gw; gx++) {
          const lx = Math.floor(Math.min(w - 1, (gx + 0.5) * cell) / scale);
          land[gy * gw + gx] = raster.data[ly * raster.w + lx] >= 128 ? 1 : 0;
        }
      }
    }
    const src = await window.api.inflate(tc.elev);
    const max = Number(tc.max) > 0 ? Number(tc.max) : 1;
    const elev = new Float32Array(gw * gh);
    for (let i = 0; i < elev.length; i++) {
      if (land[i] && src[i] > 0) elev[i] = (src[i] / 255) * max;
    }
    const climate = window.AF.Climate.build({
      world: doc.world, w, h, widthKm: doc.world.params.widthKm,
      cell,
      gw,
      gh,
      land,
      raster,
      oceanLinks: oceanLand ? oceanLinks : null,
      elev,
      seed: Number.isInteger(tc.climateSeed) ? tc.climateSeed : doc.world.seed,
      params: cp
    });
    if (!climate) return null;
    doc.setClimate(climate);
    if (doc.hydro) {
      doc.hydro.climate = climate;
      doc.hydro.elevCoarse = { max, cell, gw, gh, data: new Uint8Array(src) };
    }
    return climate;
  }

  /**
   * Загружает карту из ответа main-процесса: { json, name, path }.
   * Одним путём идёт и «Файл → Открыть», и двойной клик по .wmap в проводнике.
   */
  // ---------------------------------------------------------- автосохранение
  //
  // Копия пишется не в файл карты, а в папку восстановления (main.js), поэтому
  // «не нажал Сохранить» и «потерял работу» — больше не одно и то же.
  // Решение «пора / не пора» живёт в `AF.Autosave`; здесь только таймер и запись.

  /** Любое действие человека отодвигает копию: она не должна снимать мазок половинкой. */
  function markActivity() {
    state.autosave.lastActivity = Date.now();
  }

  async function runAutosave() {
    if (!Autosave || !window.api.autosave) return;
    const now = Date.now();
    const due = Autosave.shouldSave({
      dirty: state.dirty,
      hasMap: state.hasMap,
      doc: state.doc,
      chunkProject: !!state.chunkProject,
      generating: state.generating,
      busy: el.busy.classList.contains('show'),
      now,
      lastAt: state.autosave.lastAt,
      lastActivityAt: state.autosave.lastActivity
    });
    if (!due) return;
    // Время отмечаем до записи: если она сорвётся, следующая попытка будет
    // через интервал, а не каждую минуту.
    state.autosave.lastAt = now;
    try {
      const payload = await buildMapPayload();
      const res = await window.api.autosave({
        json: JSON.stringify(payload),
        name: state.docName,
        w: state.doc.w,
        h: state.doc.h
      });
      if (res && res.ok) state.autosave.lastAt = res.savedAt || now;
    } catch (err) {
      // Молча: автосохранение не имеет права отвлекать диалогами.
      console.warn('Автосохранение не удалось:', (err && err.message) || err);
    }
  }

  function startAutosave() {
    if (!Autosave || state.autosave.timer) return;
    state.autosave.timer = setInterval(runAutosave, Autosave.INTERVAL_MS);
    for (const evt of ['pointerdown', 'keydown', 'wheel']) {
      window.addEventListener(evt, markActivity, { capture: true, passive: true });
    }
    markActivity();
  }

  // -------------------------------------------------- восстановление работы

  function openRecoveryPrompt(meta) {
    state.recovery.open = true;
    state.recovery.meta = meta || null;
    el.recoveryName.textContent = (meta && meta.name) || T('Без имени');
    el.recoveryTime.textContent = meta && meta.savedAt
      ? new Date(meta.savedAt).toLocaleString(undefined, {
        day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'
      })
      : '';
    el.recoveryDialog.hidden = false;
    el.recoveryOpen.focus();
  }

  function closeRecoveryPrompt() {
    state.recovery.open = false;
    el.recoveryDialog.hidden = true;
  }

  /** Спросить про копию несохранённой работы, если она есть. */
  async function checkRecovery() {
    if (!window.api.recoveryInfo) return;
    let info = null;
    try {
      info = await window.api.recoveryInfo();
    } catch {
      return;
    }
    if (info && info.exists && info.meta) openRecoveryPrompt(info.meta);
  }

  async function answerRecovery(choice) {
    if (!state.recovery.open) return;
    if (choice === 'later') {
      const res = await window.api.recoveryLater();
      if (!res || !res.ok) {
        alert(T('Не удалось отложить копию:') + ' ' + ((res && res.error) || ''));
        return;
      }
      closeRecoveryPrompt();
      return;
    }
    closeRecoveryPrompt();
    if (choice === 'drop') {
      if (!await appConfirm(T('Удалить копию несохранённой работы? Вернуть её будет нельзя.'))) {
        openRecoveryPrompt(state.recovery.meta);
        return;
      }
      await window.api.recoveryDrop();
      return;
    }
    const res = await window.api.recoveryOpen();
    if (!res || !res.ok) {
      alert(T('Не удалось открыть восстановленную карту:') + ' ' + ((res && res.error) || ''));
      return;
    }
    openMapData(res);
  }

  // ------------------------------------------------------ сообщения о сбое

  function showAppError(text) {
    if (!el.appError || !text) return;
    el.appErrorText.textContent = text;
    el.appError.hidden = false;
  }

  /**
   * Необработанные ошибки рендерера раньше уходили только в консоль, которой
   * пользователь не видит. Теперь — полоса внизу: работа не блокируется,
   * но человек знает, что что-то пошло не так.
   */
  function installErrorHandlers() {
    window.addEventListener('error', (e) => {
      // Сбой загрузки картинки или шрифта — не сбой программы.
      if (!e || !e.message) return;
      console.error(e.message);
      showAppError(T('Что-то сломалось:') + ' ' + e.message);
    });
    window.addEventListener('unhandledrejection', (e) => {
      const reason = e && e.reason;
      const msg = (reason && (reason.message || String(reason))) || T('Неизвестная ошибка');
      console.error(msg);
      showAppError(T('Что-то сломалось:') + ' ' + msg);
    });
    if (el.appErrorClose) {
      el.appErrorClose.addEventListener('click', () => {
        el.appError.hidden = true;
      });
    }
  }

  function openMapData(res) {
    state.drawPicker = false;
    state.areaDraw = null;
    if (state.tectonicsOverview) closeTectonicsOverview();
    leaveChunkProject();
    if (state.plateEdit) closePlateEditor();
    busy(T('Открываем карту…'));
    setTimeout(async () => {
      try {
        if (state.appearanceRaf) {
          cancelAnimationFrame(state.appearanceRaf);
          state.appearanceRaf = 0;
        }
        const data = JSON.parse(res.json);
        const isProject = data.format === 'chunk-project';
        let doc;
        if (isProject) {
          if (!window.AF.ChunkDoc) throw new Error(T('Модуль чанков не загружен.'));
          doc = new window.AF.ChunkDoc({
            w: data.w,
            h: data.h,
            palette: data.palette,
            seed: data.seed | 0,
            chunk: data.chunk || 1024,
            levels: data.levels || 7,
            pad: 64,
            budget: 96 * 1024 * 1024,
            provider: {
              readChunk: (cx, cy, level) => window.api.readChunk(cx, cy, level)
            }
          });
          doc.rebuildColors();
          doc.lakeCount = Number(data.lakeCount) || 0;
          await applyLoadedAppearance(doc, data.appearance);
        } else {
          // На случай, если main всё ещё считает открытым старый проект.
          if (window.api.closeProject) window.api.closeProject();
          doc = new MapDoc(data.w, data.h, data.palette);
          doc.biomePaintLocked = data.biomePaintLocked !== false;
          doc.seed = data.seed | 0;
          doc.rebuildColors();
          const mask = await window.api.inflate(data.mask);
          doc.mask = new Uint8Array(mask);
          for (const pair of Array.isArray(data.customBiomes) ? data.customBiomes : []) {
            if (!Array.isArray(pair)) continue;
            const [id, biome] = pair;
            if (Number.isSafeInteger(id) && id >= 65536 && typeof biome?.name === 'string' &&
                biome.name.trim() && /^#[0-9a-f]{6}$/i.test(biome.color)) {
              doc.customBiomes.set(id, { name: biome.name, color: biome.color,
                description: typeof biome.description === 'string' ? biome.description : '',
                conditions: biome.conditions ?? {}, libraryId: typeof biome.libraryId === 'string' ? biome.libraryId : undefined,
                generate: ['all','patches'].includes(biome.generate) ? biome.generate : undefined });
            }
          }
          if (Array.isArray(data.biomePaint)) {
            const cells = Math.ceil(doc.w/doc.biomePaintCell)*Math.ceil(doc.h/doc.biomePaintCell);
            for (const pair of data.biomePaint) {
              if (!Array.isArray(pair)) continue;
              const [key, id] = pair;
              if (Number.isInteger(key) && key >= 0 && key < cells && Number.isInteger(id) &&
                  id >= 0 && (id < window.AF.Climate.BIOME_LABELS.length || doc.customBiomes.has(id))) doc.biomePaint.set(key, id);
            }
          }
          await applyLoadedAppearance(doc, data.appearance);
        }

        // Вода — из файла. Только старые карты без секции hydro восстанавливают
        // растровые реки пересчётом мира (это долго, но случается один раз).
        const hydroData = data.hydro && Hydro ? Hydro.fromJSON(data.hydro) : null;
        const hydroSaved = Object.prototype.hasOwnProperty.call(data, 'hydro');
        if (hydroData || hydroSaved) {
          // Старые карты хранили озёра объектами. Озеро теперь — вырез в суше,
          // поэтому разово заливаем их полигоны в маску и живём по одной правде.
          const legacy = data.hydro && Array.isArray(data.hydro.lakes) ? data.hydro.lakes : null;
          // В проекте маски в памяти нет: старых карт с озёрами-объектами
          // там и быть не может, проект создаётся из текущей карты.
          if (!isProject && legacy && legacy.length && Hydro && Hydro.carveMask) {
            const shapes = legacy.map((lake) => lake && lake.pts).filter((pts) => pts && pts.length >= 3);
            if (shapes.length) doc.mask = Hydro.carveMask(doc.mask, doc.w, doc.h, shapes);
            // У старых рек устье могло ссылаться на озеро-объект. Теперь озеро —
            // это вода, поэтому устье просто «в море». Только для карт со
            // старыми озёрами: у новых `mouth: lake` — настоящий сток из озера,
            // и открытие карты не должно его переписывать.
            if (hydroData && hydroData.rivers) {
              for (const river of hydroData.rivers) {
                if (river.mouth && river.mouth.type === 'lake') river.mouth = { type: 'sea', id: null };
              }
            }
          }
          doc.world = data.world
            ? {
                seed: data.world.seed | 0,
                params: data.world.params,
                plates: data.world.plates,
                hotspots: data.world.hotspots,
                river: null
              }
            : null;
          doc.setHydro(hydroData || null);
          // Старая карта без узлов: связи восстанавливаем из геометрии —
          // устья прижимаются к стволам, дальше система следит за ними сама.
          if (hydroData && Hydro && Hydro.relink && !hydroData.nodes.length &&
            hydroData.rivers.some((river) => river.mouth?.type === 'junction')) {
            try {
              Hydro.relink(doc.hydro);
            } catch (err) {
              console.warn('Связи рек не восстановились:', err);
            }
          }
          doc.hydroStale = !!data.hydroStale && !!hydroData;
          // Климат — из сохранённой грубой высоты: поля не пишутся, но и не
          // зависят от версии генератора. Старые карты без блока остаются без
          // климата и не досчитываются молча. В проекте маски нет, поэтому
          // суша для климата берётся с грубого уровня чанков.
          const tc = data.world && data.world.terrainCoarse;
          const cp = doc.world && doc.world.params && doc.world.params.climate;
          if (isProject) {
            try {
              await buildChunkClimate(doc, data);
            } catch (err) {
              console.warn('Климат проекта не восстановлен:', err);
            }
          } else if (tc && cp && Hydro && Hydro.buildClimate) {
            try {
              const elev = await window.api.inflate(tc.elev);
              const climateLand = tc.climateLand
                ? new Uint8Array(await window.api.inflate(tc.climateLand)) : null;
              const built = Hydro.buildClimate({
                world: doc.world,
                mask: doc.mask,
                climateLand,
                oceanLinks: tc.oceanLinks ? new Uint8Array(await window.api.inflate(tc.oceanLinks)) : null,
                w: doc.w,
                h: doc.h,
                seed: Number.isInteger(tc.climateSeed) ? tc.climateSeed : doc.world.seed,
                cell: tc.cell,
                elev,
                max: tc.max,
                params: cp
              });
              if (built) {
                doc.setClimate(built.climate);
                if (data.generatedBiomeGrid && doc.generatedBiomes) {
                  const bytes = new Uint8Array(await window.api.inflate(data.generatedBiomeGrid));
                  if (bytes.byteLength === doc.generatedBiomes.byteLength)
                    new Uint8Array(doc.generatedBiomes.buffer).set(bytes);
                }
                if (doc.hydro) {
                  doc.hydro.climate = built.climate;
                  doc.hydro.elevCoarse = built.elevCoarse;
                }
              }
            } catch (err) {
              console.warn('Климат не восстановлен:', err);
            }
          }
          if (!isProject) doc.rebuildSdfAll();
        } else if (!isProject && data.world && data.world.seed != null) {
          busy(T('Восстанавливаем рельеф…'));
          const world = await WorldGen.generate(
            {
              w: doc.w,
              h: doc.h,
              seed: data.world.seed | 0,
              ...data.world.params,
              tectonicVersion: data.world.params?.tectonicVersion ?? 1,
              plateData: data.world.plates,
              hotspotData: data.world.hotspots
            },
            (stage, ratio) => setBusyText(`${stage}… ${Math.round(ratio * 100)}%`)
          );
          world.mask = doc.mask;
          world.hotspots = data.world.hotspots ?? world.hotspots.map(({ x, y, strength }) => ({ x, y, strength }));
          // Тектоника — из старого файла, а не из сегодняшнего генератора:
          // у карты без поля её не было, и открытие не должно её включать.
          world.params.tectonics = data.world.params && Number(data.world.params.tectonics) === 1 ? 1 : 0;
          if (data.world.params?.bathymetryVersion !== 1) delete world.params.bathymetryVersion;
          doc.applyWorld(world);
          doc.rebuildSdfAll();
        }
        // Старые карты приходят без гор: они остаются пустыми, пока мир не
        // пересоберут заново. Ничего не досчитываем молча при открытии.
        doc.setMountains(Mountains ? Mountains.fromJSON(data.mountains) : null);
        // Старые карты приходят без стран: пустой список, ничего не досчитываем.
        doc.setCountries(Countries ? Countries.fromJSON(data.countries) : []);
        // Города — глобальные векторные объекты. Они лежат в index.json проекта
        // и не требуют загрузки всей маски в память.
        doc.cities = window.AF.CityPreview.readCities(data.cities);
        if (!isProject) {
          doc.volcanoImage = cityAssetImage;
          doc.volcanoAssets = Object.fromEntries(Object.entries(data.volcanoAssets || {}).filter(([source, rel]) =>
            /^(arc|hotspot|manual)\//.test(source) && typeof rel === 'string' && rel.length));
          doc.volcanoEdits = readVolcanoEdits(data.volcanoEdits, doc);
        }
        doc.forests = Forests.readAll(data.forests);
        doc.geologicEvents = Array.isArray(data.geologicEvents) ? data.geologicEvents.filter(e =>
          e && ['quake', 'eruption'].includes(e.kind) && Number.isFinite(e.x) && Number.isFinite(e.y) &&
          typeof e.date === 'string' && typeof e.note === 'string') : [];

        state.doc = doc;
        forestEditor?.reset();
        clearCityPreview();
        state.citySel = null;
        state.hasMap = true;
        state.chunkProject = isProject ? { path: res.path, name: res.name } : null;
        state.projectRegions = isProject ? normalizeProjectRegions(data.regions, doc) : [];
        state.projectRegionActive = null;
        state.projectWorldCamera = null;
        resetVisibility();
        syncMountainsToggle();
        state.climatePanel = false;
        syncClimatePanel();
        state.seed = doc.world && doc.world.seed != null ? doc.world.seed : 0;
        state.palette = doc.palette;
        state.gen.shore = clamp(Math.round(state.palette.shore == null ? 40 : state.palette.shore), 0, 200);
        state.stamps = [];
        state.sel = [];
        state.waterSel = null;
        state.waterDraw = null;
        state.riverErase = null;
        state.waterDrag = null;
        state.waterWidthEdit = null;
        state.waterIssues = null;
        state.waterNodeSel = null;
        state.countrySel = null;
        state.countryNodeSel = null;
        state.countryDraw = null;
        state.countryDrawing = false;
        state.countryDrag = null;
        state.countryStyleEdit = null;
        state.labelSel = null;
        state.labelEditBefore = null;
        state.dragLabel = null;
        // Слои и надписи: старые карты приходят без них — получают «Основной»
        // слой, а надписи просто отсутствуют.
        state.mapLayers = normalizeMapLayers(data.layers);
        for (const forest of doc.forests || []) if (!state.mapLayers.some(l => l.id === forest.layer)) forest.layer = state.mapLayers[0].id;
        // активным делаем верхний слой: новые объекты не прячутся под старыми
        state.mapLayerSel = state.mapLayers[state.mapLayers.length - 1].id;
        state.nextLayerId = nextLayerIdFromLayers();
        state.nextLabelId = 1;
        state.labels = [];
        for (const raw of Array.isArray(data.labels) ? data.labels : []) {
          if (!raw || typeof raw !== 'object') continue;
          const rawFont = typeof raw.font === 'string' && raw.font ? raw.font : 'serif';
          const l = {
            id: state.nextLabelId++,
            text: String(raw.text == null ? '' : raw.text).slice(0, 4000),
            x: Number(raw.x) || 0,
            y: Number(raw.y) || 0,
            size: clamp(Number(raw.size) || 48, 8, 400),
            font: window.AF.Fonts ? window.AF.Fonts.resolveId(rawFont) : rawFont,
            color: typeof raw.color === 'string' ? raw.color : paletteColor('coast'),
            halo: raw.halo !== false,
            haloColor: typeof raw.haloColor === 'string' ? raw.haloColor : paletteColor('land'),
            bold: raw.bold === true,
            italic: raw.italic === true,
            rot: Number(raw.rot) || 0,
            bones: normalizeBones(raw.bones),
            layer: raw.layer
          };
          l.layer = layerById(l.layer) ? l.layer : state.mapLayers[0].id;
          state.labels.push(l);
        }
        // стиль последней надписи становится образцом для новой
        const lastLabel = state.labels[state.labels.length - 1];
        if (lastLabel) {
          state.labelDefaults.size = lastLabel.size;
          state.labelDefaults.font = lastLabel.font;
          state.labelDefaults.color = lastLabel.color;
          state.labelDefaults.halo = lastLabel.halo;
          state.labelDefaults.haloColor = lastLabel.haloColor;
          state.labelDefaults.bold = lastLabel.bold;
          state.labelDefaults.italic = lastLabel.italic;
        }
        state.undo = [];
        state.redo = [];
        state.docName = res.name;
        state.docNameAuto = false;
        el.docName.textContent = isProject ? `${res.name} · ${T('проект-чанки (бета)')}` : res.name;
        hideStart();

        await assetsReady.catch(() => {});
        const stampData = Array.isArray(data.stamps) ? data.stamps : [];
        const canonical = (rel) => {
          const found = assetByRel(rel);
          return found ? found.rel : String(rel || '').replace(/\\/g, '/');
        };
        const stampRels = Array.from(new Set(stampData.map((s) => canonical(s.rel)).filter(Boolean)));
        const artRels = [...cityAssetRels(), ...volcanoAssetRels()].map(rel => assetByRel(rel)?.rel).filter(Boolean);
        const forestRels = forestAssetRels();
        assetImages?.unpinAll();
        assetImages?.pin([...stampRels, ...artRels, ...forestRels]);
        if (assetThumbs) assetThumbs.pause();
        const loadedStamps = await ensureAssetImages([...stampRels, ...artRels, ...forestRels]);
        if (assetThumbs) assetThumbs.resume();
        const missingStamps = [];
        for (const s of stampData) {
          const rel = canonical(s.rel);
          const entry = loadedStamps.get(rel);
          const w = (entry && entry.w) || s.w || 0;
          const h = (entry && entry.h) || s.h || 0;
          if (!entry) missingStamps.push(s);
          state.stamps.push({
            id: state.nextStampId++,
            name: s.name,
            rel,
            img: entry ? entry.img : null,
            missing: !entry,
            w,
            h,
            x: s.x,
            y: s.y,
            scale: s.scale,
            rot: s.rot || 0,
            layer: layerById(s.layer) ? s.layer : state.mapLayers[0].id
          });
        }
        state.missingAssets = missingStamps;
        const missingForests = forestRels.filter(rel => !loadedStamps.has(rel));
        if (missingForests.length) showAssetNotice(T('Не найдены символы: {n}', { n: missingForests.length }), missingForests.join('\n'));
        if (missingStamps.length) {
          const list = missingStamps.slice(0, 20).map((s) => s.rel);
          console.warn('[assets] не найдены символы:', list);
          showAssetNotice(
            T('Не найдены символы: {n}', { n: missingStamps.length }),
            list.join('\n')
          );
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
        renderProjectRegions();
        updateHint();
        // путь запоминаем только после удачной загрузки: иначе Ctrl+S перезапишет
        // чужой файл, который пользователь открывать передумал. Проект-чанки
        // живёт папкой: main уже запомнил её, `.wmap`-путь сбрасывать нечего.
        // Восстановленная карта уже привязана к своему файлу в main, но
        // «грязная» она по определению: в файле этих правок ещё нет.
        if (res.unsaved) await window.api.adopt(null, true);
        else if (!isProject && res.path && !res.recovery) await window.api.adopt(res.path);
        state.recovery.token = res.recovery ? res.recoveryToken : null;
        setDirty(res.unsaved === true || res.recovery === true);
        if (isProject) {
          document.body.classList.add('chunk-view');
          setTool('land');
        } else {
          document.body.classList.remove('chunk-view');
        }
        drawScene();
        updateZoomLabel();
        idle();
      } catch (err) {
        idle();
        alert(T('Не удалось открыть карту:') + ' ' + err.message);
      }
    }, 30);
  }

  async function openMap() {
    if (confirmDraftExit(openMap)) return;
    if (state.dirty && !await appConfirm(T('Текущая карта не сохранена — её изменения будут потеряны. Открыть другую?'))) {
      return;
    }
    const res = await window.api.openMap();
    if (!res.ok) return;
    openMapData(res);
  }

  /** Двойной клик по .wmap в проводнике: файл прислал main-процесс. */
  async function openMapFromShell(res) {
    if (!res || !res.ok || state.worldSketch.applying) return;
    if (confirmDraftExit(() => openMapFromShell(res))) return;
    const editor = $('city-editor');
    if (editor.open) await new Promise(resolve => editor.addEventListener('close', resolve, { once: true }));
    if (state.dirty && !await appConfirm(T('Текущая карта не сохранена — её изменения будут потеряны. Открыть другую?'))) {
      return;
    }
    if (el.worldSketch?.open) el.worldSketch.close();
    openMapData(res);
  }

  async function exportChunkPng() {
    const doc = state.doc;
    const defaultName = (state.docNameAuto ? 'Map' : state.docName.replace(/\.(wmap|stilus)$/i, '')) + '.png';
    let started = false;
    const oldCacheBudget = doc.budget;
    try {
      const begin = await window.api.beginPngStream({ width: doc.w, height: doc.h, defaultName });
      if (!begin.ok) { if (!begin.canceled) throw new Error(begin.error); return; }
      started = true;
      // Экспорт идёт строго слева направо и сверху вниз: уже пройденные маски
      // больше не понадобятся. Большой интерактивный LRU здесь только держал
      // до 96 МБ и поднимал пик памяти без ускорения следующей полосы.
      if (doc.clearCache) doc.clearCache();
      if (doc.setCacheBudget) doc.setCacheBudget(12 * 1024 * 1024);
      busy(T('Готовим PNG ({mp} Мп)…', { mp: ((doc.w * doc.h) / 1e6).toFixed(1) }));
      const houseRels = cityAssetRels();
      const rels = Array.from(new Set([...state.stamps.map(s => s.rel), ...houseRels.map(rel => assetByRel(rel)?.rel),
        ...forestAssetRels()].filter(Boolean)));
      if (rels.length) {
        if (assetThumbs) assetThumbs.pause();
        try {
          const loaded = await ensureAssetImages(rels);
          for (const s of state.stamps) {
            const asset = loaded.get(s.rel);
            if (asset) { s.img = asset.img; s.w = asset.w; s.h = asset.h; }
          }
        } finally { if (assetThumbs) assetThumbs.resume(); }
      }
      const layers = state.mapLayers.length ? state.mapLayers : [{ id: LAYER_MAIN, visible: true, opacity: 1 }];
      const baseLayer = layers[0].id;
      const canvas = document.createElement('canvas');
      const tear = Appearance.tearAmount(state.mapStyle.ragged, doc.w, doc.h);
      const stripeRows = 64;
      for (let y = 0; y < doc.h; y += stripeRows) {
        const rows = Math.min(stripeRows, doc.h - y);
        const stripe = new Uint8Array(doc.w * rows * 4);
        for (let x = 0; x < doc.w; x += 256) {
          const width = Math.min(256, doc.w - x);
          canvas.width = width; canvas.height = rows;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          const img = ctx.createImageData(width, rows);
          doc.renderInto(img, width, rows, x, y, 1, 1);
          ctx.putImageData(img, 0, 0);
          ctx.save(); ctx.translate(-x, -y);
          // Города — векторный слой проекта. Рисуем только пересекающиеся с
          // текущей полосой, поэтому экспорт не собирает весь мир в память.
          for (const city of doc.cities || []) {
            const reach = city.size / 2 + 4;
            if (city.x + reach < x || city.x - reach > x + width ||
                city.y + reach < y || city.y - reach > y + rows) continue;
            window.AF.CityPreview.drawPlan(ctx, city.plan, city.x, city.y, city.size, 0, cityAssetImage);
          }
          for (const layer of layers) {
            if (layer.visible === false) continue;
            const opacity = clamp(Number(layer.opacity == null ? 1 : layer.opacity), 0, 1);
            if (opacity <= 0.001) continue;
            forestEditor?.drawLayer(ctx, { x0: x, y0: y, x1: x + width, y1: y + rows }, layer, 1, state.visibility, state.hiddenGroups, false);
            if (state.visibility.symbols !== false) for (const s of state.stamps) {
              if (!s.img || state.hiddenGroups.includes(stampCategory(s)) || (s.layer || baseLayer) !== layer.id) continue;
              const w = s.img.width * s.scale, h = s.img.height * s.scale;
              ctx.save(); ctx.globalAlpha = opacity * (s.alpha == null ? 1 : s.alpha);
              ctx.translate(s.x, s.y); if (s.rot) ctx.rotate(s.rot);
              ctx.drawImage(s.img, -w / 2, -h / 2, w, h); ctx.restore();
            }
            if (state.visibility.labels !== false) for (const l of state.labels) {
              if ((l.layer || baseLayer) === layer.id) window.AF.drawLabel(ctx, l, opacity);
            }
          }
          if (tear > 0) {
            ctx.globalCompositeOperation = 'destination-in'; ctx.fillStyle = '#fff';
            ctx.beginPath(); Appearance.traceTear(ctx, doc.w, doc.h, tear, doc.seed, 0); ctx.fill();
          }
          ctx.restore();
          const pixels = ctx.getImageData(0, 0, width, rows).data;
          for (let row = 0; row < rows; row++) stripe.set(pixels.subarray(row * width * 4, (row + 1) * width * 4), (row * doc.w + x) * 4);
        }
        const written = await window.api.writePngStream({ bytes: stripe, rows });
        if (!written.ok) throw new Error(written.error);
      }
      const result = await window.api.endPngStream();
      if (!result.ok) throw new Error(result.error);
      started = false;
      const missing = state.stamps.filter(s => !s.img).length +
        houseRels.filter(rel => !assetImages?.peek(assetByRel(rel)?.rel)).length +
        forestAssetRels().filter(rel => !assetImages?.peek(rel)).length;
      el.statusDirty.textContent = missing ? T('PNG сохранён без {n} символов', { n: missing }) : T('PNG сохранён');
      setTimeout(() => setDirty(state.dirty), missing ? 4000 : 1600);
    } catch (err) {
      alert(T('Не удалось сохранить PNG:') + ' ' + errText(err));
    } finally {
      if (started) await window.api.abortPngStream();
      if (doc.setCacheBudget) doc.setCacheBudget(oldCacheBudget);
      if (doc.clearCache) doc.clearCache();
      idle();
    }
  }

  async function exportPng() {
    if (state.chunkProject) {
      return exportChunkPng();
    }
    const doc = state.doc;
    if (!doc) return;
    const megapixels = (doc.w * doc.h) / 1e6;
    busy(T('Готовим PNG ({mp} Мп)…', { mp: megapixels.toFixed(1) }));
    await new Promise((r) => setTimeout(r, 20));
    // Полные картинки символов могли ещё не загрузиться: библиотека ленивая.
    const houseRels = cityAssetRels();
    const artRels = [...houseRels, ...volcanoAssetRels()].map(rel => assetByRel(rel)?.rel).filter(Boolean);
    const exportRels = [...state.stamps.map(s => s.rel), ...artRels, ...forestAssetRels()];
    if (exportRels.length) {
      if (assetThumbs) assetThumbs.pause();
      const loaded = await ensureAssetImages(exportRels);
      if (assetThumbs) assetThumbs.resume();
      for (const s of state.stamps) {
        const entry = loaded.get(s.rel);
        if (entry) {
          s.img = entry.img;
          s.w = entry.w;
          s.h = entry.h;
        }
      }
    }
    const exportMissing = state.stamps.filter(s => !s.img).length +
      houseRels.filter(rel => !assetImages?.peek(assetByRel(rel)?.rel)).length + forestAssetRels().filter(rel => !assetImages?.peek(rel)).length;
    // рендерим полную карту полосами: одним куском это сотни мегабайт
    const out = doc.renderAllToCanvas();
    const ctx = out.getContext('2d');
    for (const city of doc.cities || []) {
      window.AF.CityPreview.drawPlan(ctx, city.plan, city.x, city.y, city.size, 0, cityAssetImage);
    }
    // Слои и надписи — в том же порядке, что и на экране: скрытые слои
    // не попадают в PNG, прозрачность слоя умножается на прозрачность объекта.
    const layers = state.mapLayers.length
      ? state.mapLayers
      : [{ id: LAYER_MAIN, visible: true, opacity: 1 }];
    const baseLayer = layers[0].id;
    // Скрытое на экране не должно попадать и в PNG: экспорт — это «что вижу».
    const showSymbols = state.visibility.symbols !== false;
    const showLabels = state.visibility.labels !== false;
    const hiddenGroups = state.hiddenGroups;
    for (const layer of layers) {
      if (layer.visible === false) continue;
      const opacity = clamp(Number(layer.opacity == null ? 1 : layer.opacity), 0, 1);
      if (opacity <= 0.001) continue;
      // Даже для обычной карты лес рисуется окнами: полного массива деревьев нет.
      if (doc.forests?.length) for (let fy = 0; fy < doc.h; fy += 512) for (let fx = 0; fx < doc.w; fx += 512) {
        const fw = Math.min(512, doc.w - fx), fh = Math.min(512, doc.h - fy);
        ctx.save(); ctx.beginPath(); ctx.rect(fx, fy, fw, fh); ctx.clip();
        forestEditor?.drawLayer(ctx, { x0: fx, y0: fy, x1: fx + fw, y1: fy + fh }, layer, 1, state.visibility, hiddenGroups, false);
        ctx.restore();
      }
      if (showSymbols) {
        for (const s of state.stamps) {
          if (!s.img) continue;
          if (hiddenGroups.includes(stampCategory(s))) continue;
          if ((s.layer || baseLayer) !== layer.id) continue;
          const w = s.img.width * s.scale;
          const h = s.img.height * s.scale;
          ctx.globalAlpha = opacity * (s.alpha == null ? 1 : s.alpha);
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
      }
      if (!showLabels) continue;
      for (const l of state.labels) {
        if ((l.layer || baseLayer) !== layer.id) continue;
        window.AF.drawLabel(ctx, l, opacity);
      }
    }
    ctx.globalAlpha = 1;
    // рваный край должен попасть и в PNG, поэтому режем уже готовое полотно:
    // карта вырезается в рендере, а здесь подрезаются ещё и символы у кромки
    if (state.mapStyle.ragged > 0) {
      const amount = Appearance.tearAmount(state.mapStyle.ragged, out.width, out.height);
      Appearance.applyTearMask(out, amount, doc.seed);
    }
    // PNG собираем в Blob и отдаём байтами: строка base64 на 24 Мп — это
    // лишние десятки мегабайт в памяти и заметное время на кодирование
    const blob = await new Promise((resolve) => out.toBlob(resolve, 'image/png'));
    if (!blob) {
      idle();
      alert(T('Не удалось собрать PNG — попробуйте другой размер листа.'));
      return;
    }
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const res = await window.api.exportPng({
      bytes,
      defaultName: (state.docNameAuto ? 'Map' : state.docName.replace(/\.wmap$/i, '')) + '.png'
    });
    idle();
    if (res.ok) {
      el.statusDirty.textContent = exportMissing
        ? T('PNG сохранён без {n} символов', { n: exportMissing })
        : T('PNG сохранён');
      setTimeout(() => setDirty(state.dirty), exportMissing ? 4000 : 1600);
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
    arrangeStartAdvanced();
    el.startAspects.innerHTML = '';
    for (const a of SHEET_ASPECTS) {
      const b = makeChip(a.label);
      b.dataset.aspect = a.id;
      b.title = T('Пропорции {label}', { label: a.label });
      b.addEventListener('click', () => applyAspect(a));
      el.startAspects.appendChild(b);
    }

    el.startSizes.innerHTML = '';
    for (const s of SHEET_STEPS) {
      const b = makeChip(`<b>${T(s.name)}</b><small>${mpLabel(s.mp)} ${T('Мп')}</small>`, 'size-option');
      b.dataset.step = s.id;
      b.title = T('{name} — {mp} Мп', { name: T(s.name), mp: mpLabel(s.mp) });
      b.addEventListener('click', () => applyStep(s));
      el.startSizes.appendChild(b);
    }

    el.worldTypes.innerHTML = '';
    for (const [id, type] of Object.entries(WorldTypes)) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'type-option';
      b.dataset.type = id;
      b.title = type.hint ? T(type.hint) : T(type.label);
      b.innerHTML =
        `<span class="type-glyph" aria-hidden="true"><svg viewBox="0 0 32 20">` +
        `<g class="g-land">${TYPE_GLYPHS[id] || ''}</g></svg></span>` +
        `<span class="type-name">${T(type.label)}</span>`;
      b.addEventListener('click', () => applyType(id));
      el.worldTypes.appendChild(b);
    }

    el.startLayers.innerHTML = '';
    for (const layer of LAYERS) {
      const label = document.createElement('label');
      label.className = 'check';
      label.innerHTML =
        `<input type="checkbox" id="layer-${layer.id}" />` +
        `<span><b>${T(layer.label)}</b><small>${T(layer.hint)}</small></span>`;
      const input = label.querySelector('input');
      input.checked = state.layers[layer.id] !== false;
      input.addEventListener('change', () => {
        state.layers[layer.id] = input.checked;
        // включили слой, у которого ползунок остался на нуле (карта пришла
        // с выключенным слоем) — вернём ему обычную силу
        if (input.checked && !state.gen[layer.id]) state.gen[layer.id] = LAYER_INTENSITY[layer.id];
        syncLayerUI();
        syncGenUI();
        scheduleStartPreview();
      });
      el.startLayers.appendChild(label);
    }
  }

  function arrangeStartAdvanced() {
    const source = $('start-advanced-source');
    if (!source || source.dataset.arranged) return;
    const groups = {
      basis: ['land', 'continents', 'clusters', 'plates', 'coast'],
      fine: ['massDecay', 'mainSize'],
      islands: ['islands', 'islandShare', 'islandSize', 'islandGain', 'islandFragment', 'islandElongation'],
      water: ['rivers', 'lakes', 'shore', 'widthKm'],
      climate: ['climatePreset', 'climateQuality', 'climateEq', 'climateHeat', 'climateWet', 'climateBand']
    };
    const panelGrid = (name, selector = '.start-advanced-grid') =>
      el.startScreen.querySelector(`[data-start-advanced-panel="${name}"] ${selector}`);
    const targets = {
      basis: panelGrid('basis'),
      fine: panelGrid('basis', '.start-fine-grid'),
      islands: panelGrid('islands'),
      water: panelGrid('water'),
      climate: panelGrid('climate')
    };
    for (const [group, keys] of Object.entries(groups)) {
      for (const key of keys) {
        const input = key === 'widthKm' ? source.querySelector('.field-world-width') : source.querySelector(`[data-gen="${key}"]`);
        if (input) targets[group].appendChild(input.classList.contains('field') ? input : input.closest('.field'));
      }
    }
    const userSlot = el.startScreen.querySelector('.start-user-slot');
    for (const node of [el.startUserTypes, el.worldTypeName?.closest('.user-type-form')]) {
      if (node) userSlot.appendChild(node);
    }
    source.dataset.arranged = '1';
    source.remove();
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

  function applyType(id) {
    const preset = WorldTypes[id];
    if (!preset) return;
    state.gen.type = id;
    state.gen.land = preset.land;
    state.gen.clusters = preset.clusters;
    state.gen.continents = preset.continents;
    if (preset.islandFragment != null) state.gen.islandFragment = Math.round(preset.islandFragment * 100);
    if (preset.islandElongation != null) state.gen.islandElongation = Math.round(preset.islandElongation * 100);
    // Скрытые поля профиля: у каждого типа свои, ползунки показывают их как есть.
    if (preset.massDecay != null) state.gen.massDecay = Math.round(preset.massDecay * 100);
    if (preset.mainSize != null) state.gen.mainSize = Math.round(preset.mainSize * 100);
    if (preset.islandGain != null) state.gen.islandGain = Math.round(preset.islandGain * 100);
    if (preset.islandShare != null) state.gen.islandShare = Math.round((preset.referenceIslandShare ?? preset.islandShare) * 100);
    if (preset.islandSize != null) state.gen.islandSize = Math.round(preset.islandSize * 100);
    syncStartUI();
  }

  function resetStartWorld() {
    state.gen = Object.assign({}, GEN_DEFAULTS);
    state.layers = Object.assign({}, LAYERS_DEFAULTS);
    syncGenUI();
    syncLayerUI();
    scheduleStartPreview();
    saveNewMapOptions();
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
    scheduleStartPreview();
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

  let startPreviewWorker = null;
  let startPreviewTimer = 0;

  function scheduleStartPreview() {
    clearTimeout(startPreviewTimer);
    startPreviewWorker?.terminate();
    startPreviewWorker = null;
    if (!el.sheetWorldPreview || el.startScreen.hidden) return;
    if (state.empty) {
      el.sheetWorldPreview.hidden = true;
      el.sheetPreviewState.hidden = true;
      return;
    }
    el.sheetPreviewState.hidden = false;
    el.sheetPreviewState.textContent = T('Считаем вид…');
    startPreviewTimer = setTimeout(buildStartPreview, 280);
  }

  function buildStartPreview() {
    const ratio = Math.max(0.1, state.sheet.w / state.sheet.h);
    let w = 360;
    let h = Math.max(80, Math.round(w / ratio));
    if (h > 220) { h = 220; w = Math.max(80, Math.round(h * ratio)); }
    const params = genParams();
    const worker = new Worker('js/world-preview-worker.js');
    startPreviewWorker = worker;
    worker.onmessage = ({ data }) => {
      if (startPreviewWorker !== worker) return;
      worker.terminate();
      startPreviewWorker = null;
      if (!data?.ok) {
        el.sheetPreviewState.textContent = T('Предпросмотр недоступен');
        return;
      }
      drawMaskPreview(el.sheetWorldPreview, data, 360, 220);
      el.sheetWorldPreview.hidden = false;
      el.sheetPreviewState.hidden = true;
    };
    worker.onerror = () => {
      if (startPreviewWorker !== worker) return;
      worker.terminate();
      startPreviewWorker = null;
      el.sheetPreviewState.textContent = T('Предпросмотр недоступен');
    };
    worker.postMessage({ w, h, seed: clampSeed(state.seed), ...params, rivers: 0 });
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
      el.sheetNote.textContent = T('Введите ширину и высоту в пикселях.');
      return;
    }
    const w = Math.max(1, Math.round(Number(state.sheet.w) || 0));
    const h = Math.max(1, Math.round(Number(state.sheet.h) || 0));
    const mp = sheetArea(w, h);
    const parts = [`${w} × ${h} px`, `${mpLabel(mp)} ${T('Мп')}`, ratioLabel(w, h)];
    const sec = estimateSeconds(mp);
    if (sec >= 5) parts.push(T('≈ {sec} с', { sec }));
    let text = parts.join(' · ');
    if (state.sheetClamped) {
      el.sheetNote.classList.add('warn');
      text += ' · ' + T('подрезано до предела {mp} Мп / {side} px', { mp: SHEET_LIMITS.maxMp, side: SHEET_LIMITS.maxSide });
    }
    if (mp > SHEET_LIMITS.maxMp * 1.001 || w > SHEET_LIMITS.maxSide || h > SHEET_LIMITS.maxSide) {
      el.sheetNote.classList.add('warn');
      text += ' · ' + T('предел {mp} Мп, сторона {side} px', { mp: SHEET_LIMITS.maxMp, side: SHEET_LIMITS.maxSide });
    }
    el.sheetNote.textContent = text;
  }

  function syncLayerUI() {
    for (const layer of LAYERS) {
      const box = el.startLayers.querySelector(`#layer-${layer.id}`);
      if (box) box.checked = state.layers[layer.id] !== false;
      // у слоя «Острова» два ползунка формы: гасим оба, а не первый.
      const rows = el.startScreen.querySelectorAll(`[data-gen-row="${layer.id}"]`);
      for (const row of rows) {
        const off = state.layers[layer.id] === false;
        row.classList.toggle('is-off', off);
        const input = row.querySelector('input, select');
        if (input) input.disabled = off;
      }
    }
  }

  function syncSeedUI() {
    el.seedInput.value = String(state.seed || randomSeed());
  }

  function syncEmptyUI() {
    el.startEmpty.checked = state.empty;
    el.worldFields.classList.toggle('is-empty', state.empty);
    el.startCreate.textContent = state.empty ? T('Создать лист') : T('Создать мир');
  }

  /**
   * Параметры мира из файла → состояние меню. Иначе следующая карта начнётся
   * с параметров прошлой, а не той, которую только что открыли.
   */
  function applyGenParams(params) {
    if (!params) return;
    if (params.worldType) {
      const known = WorldTypes[params.worldType] ||
        state.worldTypes.some((t) => t.id === params.worldType);
      if (known) state.gen.type = params.worldType;
    }
    for (const key of ['clusters', 'continents', 'plates']) {
      const v = Number(params[key]);
      if (Number.isFinite(v)) state.gen[key] = v;
    }
    state.gen.continents = window.AF.WorldTypePresets.totalContinents(params) ?? state.gen.continents;
    const land = Number(params.landShare);
    if (Number.isFinite(land)) state.gen.land = Math.round(land * 100);
    // Форма островов появилась позже старых карт: без параметров оставляем
    // текущие значения, а не обнуляем ползунки.
    for (const key of ['islandFragment', 'islandElongation']) {
      const v = Number(params[key]);
      if (Number.isFinite(v)) state.gen[key] = Math.round(clamp(v, 0, 1) * 100);
    }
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
    // Климат и озёрность появились на старте позже старых карт.
    const cp = params.climate;
    if (cp && typeof cp === 'object') {
      const settings = window.AF.ClimateTransport.settings(cp);
      state.gen.climatePreset = settings.preset;
      state.gen.climateQuality = settings.quality;
      if (Number.isFinite(Number(cp.equator))) state.gen.climateEq = Math.round(clamp(Number(cp.equator), 0.15, 0.85) * 100);
      if (Number.isFinite(Number(cp.heat))) state.gen.climateHeat = Math.round(clamp(Number(cp.heat), -10, 10));
      if (Number.isFinite(Number(cp.wet))) state.gen.climateWet = Math.round(clamp(Number(cp.wet), 0.4, 1.8) * 100);
      if (Number.isFinite(Number(cp.band))) state.gen.climateBand = Math.round(clamp(Number(cp.band), 0.4, 2.5) * 100);
    }
    if (Number.isFinite(Number(params.lakes))) state.gen.lakes = Math.round(clamp(Number(params.lakes), 0, 100));
    if (Number.isFinite(Number(params.widthKm))) {
      state.gen.widthKm = Math.round(clamp(Number(params.widthKm), 1000, 1000000));
    } else {
      state.gen.widthKm = 40000;
    }
    // Скрытая форма мира: старые карты поля не знают — остаются значения типа.
    const prof = params.profile;
    if (prof && typeof prof === 'object' && !Array.isArray(prof)) {
      for (const key of ['massDecay', 'mainSize', 'islandGain', 'islandShare', 'islandSize']) {
        const v = Number(prof[key]);
        if (!Number.isFinite(v)) continue;
        state.gen[key] = Math.round(clamp(v * 100, 1, 400));
      }
    }
  }

  function syncGenUI() {
    const type = WorldTypes[state.gen.type];
    const clusterInput = el.startScreen.querySelector('[data-gen="clusters"]');
    clusterInput.disabled = state.gen.type !== 'clusters';
    clusterInput.max = Math.min(5, state.gen.continents);
    if (clusterInput.disabled && type) state.gen.clusters = type.clusters;
    if (!clusterInput.disabled) state.gen.clusters = Math.min(state.gen.clusters, Number(clusterInput.max));
    el.startScreen.querySelectorAll('[data-gen]').forEach((input) => {
      input.value = String(state.gen[input.dataset.gen]);
    });
    el.startScreen.querySelectorAll('[data-gen-val]').forEach((label) => {
      const key = label.dataset.genVal;
      const v = key === 'clusters' ? Math.min(state.gen.clusters, state.gen.continents) : state.gen[key];
      if (key === 'continents' || key === 'plates' || key === 'clusters') label.textContent = String(v);
      else if (key === 'climateHeat') label.textContent = (v > 0 ? '+' : '') + v + ' °C';
      else if (key === 'shore') label.textContent = v + ' px';
      else if (key === 'widthKm') label.textContent = v.toLocaleString(window.AF.I18n.getLang() === 'en' ? 'en-US' : 'ru-RU') + ' ' + T('км');
      else label.textContent = v + '%';
    });
    if (el.worldWidthScale) el.worldWidthScale.value = String(worldWidthToScale(state.gen.widthKm));
    if (el.worldWidthKm && document.activeElement !== el.worldWidthKm) el.worldWidthKm.value = String(state.gen.widthKm);
    el.worldTypes.querySelectorAll('.type-option').forEach((b) => {
      b.classList.toggle('active', b.dataset.type === state.gen.type);
    });
    const userType = state.worldTypes.find((t) => t.id === state.gen.type);
    const hint = type ? T(type.hint || '') : '';
    const changed = type && (state.gen.continents !== type.continents || state.gen.clusters !== type.clusters);
    el.worldTypeNote.textContent = userType
      ? T('Свой тип «{name}». Ползунки можно поправить и сохранить заново.', { name: userType.name })
      : changed ? T('Изменённый референс') : hint;
    renderUserTypes();
  }

  function worldWidthFromScale(value) {
    const t = clamp(Number(value) / 1000, 0, 1);
    return Math.round((1000 * Math.pow(1000, t)) / 1000) * 1000;
  }

  function worldWidthToScale(value) {
    const km = clamp(Number(value) || 40000, 1000, 1000000);
    return Math.round(1000 * Math.log(km / 1000) / Math.log(1000));
  }

  function setStartWorldWidth(value) {
    state.gen.widthKm = Math.round(clamp(Number(value) || 40000, 1000, 1000000) / 1000) * 1000;
    syncGenUI();
    scheduleStartPreview();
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
    scheduleStartPreview();
  }

  function bindGenInputs() {
    el.startScreen.querySelectorAll('[data-gen]').forEach((input) => {
      input.addEventListener('input', () => {
        if (input.disabled) return;
        state.gen[input.dataset.gen] = input.tagName === 'SELECT' ? input.value : Number(input.value);
        // ручная правка ползунков у своего типа делает его «настроенным»:
        // тип остаётся выбранным, пока человек не сохранит или не выберет другой
        syncGenUI();
        scheduleStartPreview();
      });
    });
    el.worldWidthScale.addEventListener('input', () => setStartWorldWidth(worldWidthFromScale(el.worldWidthScale.value)));
    el.worldWidthKm.addEventListener('change', () => setStartWorldWidth(el.worldWidthKm.value));
    if (el.worldTypeSave) el.worldTypeSave.addEventListener('click', saveCurrentWorldType);
    if (el.worldTypeName) {
      el.worldTypeName.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          saveCurrentWorldType();
        }
      });
    }
    if (el.startUserTypes) {
      el.startUserTypes.addEventListener('click', (e) => {
        const del = e.target.closest('[data-user-type-del]');
        if (del) {
          deleteUserWorldType(del.dataset.userTypeDel);
          return;
        }
        const use = e.target.closest('[data-user-type]');
        if (use) applyUserWorldType(use.dataset.userType);
      });
    }
  }

  function showStart() {
    if (confirmDraftExit(showStart)) return;
    renderStartBiomes();
    if (state.plateEdit) closePlateEditor();
    if (!state.seed) state.seed = randomSeed();
    // сначала показываем экран, потом считаем предпросмотр: у скрытого блока
    // clientWidth = 0, и рамка листа получилась бы нулевой
    el.startScreen.hidden = false;
    el.startCancel.hidden = !state.hasMap;
    syncStartUI();
  }

  function hideStart() {
    el.startScreen.hidden = true;
    clearTimeout(startPreviewTimer);
    startPreviewWorker?.terminate();
    startPreviewWorker = null;
  }

  /** Создание карты заменяет документ, поэтому при несохранённых изменениях сначала спрашиваем. */
  async function startNewMap() {
    if (sheetInvalid()) {
      el.sheetNote.classList.add('warn');
      el.sheetNote.textContent = T('Введите ширину и высоту в пикселях.');
      el.sheetW.focus();
      return;
    }
    if (state.dirty && !await appConfirm(T('Текущая карта не сохранена — её изменения будут потеряны. Создать новую?'))) {
      return;
    }
    const s = fitSheet(state.sheet.w, state.sheet.h);
    state.sheet.w = s.w;
    state.sheet.h = s.h;
    state.seed = clampSeed(el.seedInput.value);
    state.empty = el.startEmpty.checked;
    // Генератор отдаёт управление интерфейсу между этапами. Берег, плиты
    // и климат должны получить один и тот же выбор на момент нажатия.
    const generation = state.empty ? null : {
      seed: state.seed, params: genParams(), climate: state.layers.climate ? newWorldClimate() : null
    };
    if (state.lastAppearancePromise) await state.lastAppearancePromise;
    // Ширина отмели — параметр палитры, но задаётся на старте вместе с миром.
    state.palette = Object.assign({}, state.palette, {
      shore: clamp(Math.round(state.gen.shore), 0, 200)
    });
    hideStart();
    await newMap(s.w, s.h, state.palette, { skipWorld: !generation, generation });
    // Следующий мир — уже с другим seed: иначе второе «Создать» дало бы тот же
    // самый мир, и это выглядело бы как «кнопка не работает».
    if (!state.empty) {
      state.seed = randomSeed();
      el.seedInput.value = String(state.seed);
    }
    saveNewMapOptions();
  }

  // --- память настроек новой карты (%APPDATA%\Stilus\settings.json) ---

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
      continentsMode: 'total',
      layers: state.layers,
      seed: state.seed
    }).catch(() => {});
  }

  async function loadNewMapOptions(signal) {
    try {
      const saved = await window.api.getNewMapOptions();
      if (signal?.aborted || !saved || typeof saved !== 'object') return;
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
        // Единый список пределов: добавили настройку — она сразу читается и
        // сохраняется, без второго списка, где widthKm когда-то потерялся.
        const ranges = window.AF.WorldTypePresets.GEN_RANGES;
        for (const [key, choices] of Object.entries(window.AF.WorldTypePresets.GEN_CHOICES)) {
          if (choices.includes(saved.gen[key])) state.gen[key] = saved.gen[key];
        }
        for (const key of Object.keys(ranges)) {
          const v = Number(saved.gen[key]);
          if (Number.isFinite(v)) state.gen[key] = clamp(Math.round(v), ranges[key][0], ranges[key][1]);
        }
        state.gen.continents = window.AF.WorldTypePresets.totalContinents({
          ...saved.gen, continentsMode: saved.continentsMode
        }) ?? state.gen.continents;
        if (saved.gen.type) {
          const userType = state.worldTypes.some((t) => t.id === saved.gen.type);
          if (WorldTypes[saved.gen.type] || userType) state.gen.type = saved.gen.type;
        }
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

  // --- свои типы мира ------------------------------------------------
  //
  // Тип — это имя и снимок ползунков формы. Хранится в настройках программы
  // (`worldTypes`), а в карте остаются сами числа (`world.params.profile`):
  // карту можно открыть там, где своих типов нет, и силуэт не изменится.

  const worldTypeApi = () => window.AF.WorldTypePresets || null;

  function selectedWorldSilhouette() {
    return WorldTypes[state.gen.type]?.silhouette ?? state.worldTypes.find((type) => type.id === state.gen.type)?.silhouette;
  }

  function renderUserTypes() {
    if (!el.startUserTypes) return;
    el.startUserTypes.innerHTML = '';
    if (!state.worldTypes.length) {
      const empty = document.createElement('div');
      empty.className = 'start-note user-types-empty';
      empty.textContent = T('Пока нет своих типов: настройте ползунки и сохраните.');
      el.startUserTypes.appendChild(empty);
      return;
    }
    for (const type of state.worldTypes) {
      const row = document.createElement('div');
      row.className = 'user-type-row';
      const use = document.createElement('button');
      use.type = 'button';
      use.className = 'chip user-type-name' + (state.gen.type === type.id ? ' active' : '');
      use.dataset.userType = type.id;
      use.textContent = type.name;
      use.title = T('Применить свой тип мира');
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'icon-btn user-type-del';
      remove.dataset.userTypeDel = type.id;
      remove.title = T('Удалить свой тип');
      remove.textContent = '×';
      row.append(use, remove);
      el.startUserTypes.appendChild(row);
    }
  }

  function saveWorldTypes() {
    const api = window.api;
    const API = worldTypeApi();
    if (!api || !api.setWorldTypes || !API) return;
    try {
      api.setWorldTypes(API.cleanList(state.worldTypes)).catch(() => {});
    } catch {
      /* свои типы проживут до перезапуска */
    }
  }

  async function loadWorldTypes() {
    const API = worldTypeApi();
    if (!API) return;
    let saved = null;
    try {
      saved = await window.api.getWorldTypes();
    } catch {
      saved = null;
    }
    state.worldTypes = API.cleanList(saved);
    state.worldTypesReady = true;
    renderUserTypes();
  }

  function applyUserWorldType(id) {
    const type = state.worldTypes.find((t) => t.id === id);
    if (!type) return;
    state.gen.type = id;
    Object.assign(state.gen, type.values);
    syncStartUI();
  }

  function saveCurrentWorldType() {
    const API = worldTypeApi();
    if (!API || !el.worldTypeName) return;
    const name = API.cleanName(el.worldTypeName.value);
    if (!name) {
      el.worldTypeName.focus();
      el.worldTypeNote.textContent = T('Введите имя своего типа мира.');
      return;
    }
    if (state.worldTypes.some((t) => t.name.toLowerCase() === name.toLowerCase())) {
      el.worldTypeNote.textContent = T('Тип с таким именем уже есть.');
      return;
    }
    const id = 'user-' + Date.now().toString(36);
    state.worldTypes.push(API.snapshot(state.gen, name, id, selectedWorldSilhouette()));
    if (state.worldTypes.length > API.MAX) state.worldTypes.shift();
    state.worldTypes = API.cleanList(state.worldTypes);
    state.gen.type = id;
    el.worldTypeName.value = '';
    saveWorldTypes();
    renderUserTypes();
    syncGenUI();
  }

  function deleteUserWorldType(id) {
    state.worldTypes = state.worldTypes.filter((t) => t.id !== id);
    if (state.gen.type === id) applyType('clusters');
    saveWorldTypes();
    renderUserTypes();
    syncGenUI();
  }

  // -------------------------------------------------------------- инициализация

  // --- панели «Надписи» и «Слои» -----------------------------------------

  const fontRegistry = () => (window.AF && window.AF.Fonts) || null;

  /** Заполнить список шрифтов; выбранное значение сохраняется. */
  function populateFontOptions() {
    const Fonts = fontRegistry();
    if (!el.labelFont) return;
    const label = selectedLabel();
    const raw = (label && label.font) || state.labelDefaults.font || 'serif';
    const wanted = Fonts ? Fonts.resolveId(raw) : raw;
    el.labelFont.innerHTML = '';
    const fonts = Fonts ? Fonts.list() : [{ id: 'serif', name: 'PT Serif' }];
    for (const font of fonts) {
      const opt = document.createElement('option');
      opt.value = font.id;
      opt.textContent = T(font.name);
      if (Fonts) opt.style.fontFamily = Fonts.family(font.id);
      el.labelFont.appendChild(opt);
    }
    // шрифт из старой карты мог не найтись: показываем это честно, но
    // надпись всё равно рисуется запасным семейством
    if (wanted && !Array.from(el.labelFont.options).some((o) => o.value === wanted)) {
      const opt = document.createElement('option');
      opt.value = wanted;
      opt.textContent = T('{font} · нет в системе', { font: wanted });
      el.labelFont.appendChild(opt);
    }
    if (wanted) el.labelFont.value = wanted;
  }

  function renderUserFonts() {
    const Fonts = fontRegistry();
    if (!el.userFontsList) return;
    const list = Fonts ? Fonts.list().filter((font) => font.custom) : [];
    el.userFontsList.innerHTML = '';
    el.userFontsList.hidden = !list.length;
    for (const font of list) {
      const row = document.createElement('div');
      row.className = 'user-font-row';
      const name = document.createElement('span');
      name.className = 'name';
      name.textContent = font.name;
      name.title = font.file || '';
      if (Fonts) name.style.fontFamily = Fonts.family(font.id);
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'font-remove';
      remove.textContent = '×';
      remove.title = T('Удалить шрифт из своих');
      remove.addEventListener('click', () => removeUserFont(font));
      row.append(name, remove);
      el.userFontsList.appendChild(row);
    }
  }

  async function addUserFonts() {
    if (!window.api || !window.api.addFonts) return;
    busy(T('Добавляем шрифт…'));
    let res;
    try {
      res = await window.api.addFonts();
    } catch (err) {
      idle();
      alert(T('Не удалось добавить шрифт:') + ' ' + err.message);
      return;
    }
    idle();
    if (!res || res.canceled) return;
    if (!res.ok && res.errors && res.errors.length) {
      alert(T('Шрифт не добавлен:') + '\n' + res.errors.join('\n'));
      return;
    }
    await fontRegistry().refresh();
    populateFontOptions();
    renderUserFonts();
    syncLabelPanel();
    const first = res.added && res.added.length ? 'user:' + res.added[0] : null;
    if (first) {
      const label = selectedLabel();
      if (label) {
        beginLabelEdit();
        label.font = first;
        finishLabelEdit();
      } else {
        state.labelDefaults.font = first;
        syncLabelPanel();
      }
      populateFontOptions();
      drawScene();
    }
    if (res.errors && res.errors.length) alert(T('Не всё добавлено:') + '\n' + res.errors.join('\n'));
  }

  async function removeUserFont(font) {
    const used = state.labels.filter((l) => l.font === font.id).length;
    const note = used
      ? T('Шрифт используют {labels}. Они останутся в карте, но будут рисоваться запасным PT Serif.',
        { labels: count(used, 'надпись', 'надписи', 'надписей') })
      : T('Файл будет удалён из личной папки шрифтов.');
    if (!await appConfirm(T('Удалить шрифт «{name}»? {note}', { name: font.name, note }))) return;
    const res = await window.api.deleteFont(font.file);
    if (!res || !res.ok) {
      alert(T('Не удалось удалить шрифт:') + ' ' + ((res && res.error) || T('неизвестная ошибка')));
      return;
    }
    await fontRegistry().refresh();
    populateFontOptions();
    renderUserFonts();
    syncLabelPanel();
    drawScene();
  }

  function syncLabelPanel() {
    if (!el.labelText) return;
    const label = selectedLabel();
    const on = !!label;
    if (el.labelBonesOn) el.labelBonesOn.checked = !!state.labelBonesOn;
    for (const node of [el.labelText, el.labelFont, el.labelSize, el.labelColor,
      el.labelHalo, el.labelHaloColor, el.labelRot, el.labelBend,
      el.labelBold, el.labelItalic, el.labelLayer, el.labelDelete, el.labelStraighten]) {
      if (node) node.disabled = !on;
    }
    if (!on) {
      if (document.activeElement !== el.labelText) el.labelText.value = '';
      el.labelNote.textContent = T('Надпись не выбрана. Поставьте её инструментом «Надпись» (T).');
      el.labelSizeVal.textContent = '—';
      el.labelRotVal.textContent = '—';
      if (el.labelBendVal) el.labelBendVal.textContent = '—';
      return;
    }
    if (document.activeElement !== el.labelText) el.labelText.value = label.text || '';
    const rawFont = label.font || 'serif';
    const fontId = window.AF.Fonts ? window.AF.Fonts.resolveId(rawFont) : rawFont;
    if (!Array.from(el.labelFont.options).some((opt) => opt.value === fontId)) {
      const opt = document.createElement('option');
      opt.value = fontId;
      opt.textContent = T('{font} · нет в системе', { font: fontId });
      el.labelFont.appendChild(opt);
    }
    el.labelFont.value = fontId;
    el.labelSize.value = String(clamp(Number(label.size) || 48, 8, 400));
    el.labelSizeVal.textContent = `${Math.round(Number(label.size) || 48)} px`;
    el.labelColor.value = /^#[0-9a-f]{6}$/i.test(label.color || '') ? label.color : '#3a2a18';
    el.labelHalo.checked = label.halo !== false;
    el.labelHaloColor.value = /^#[0-9a-f]{6}$/i.test(label.haloColor || '') ? label.haloColor : '#f4ecd8';
    el.labelHaloColor.disabled = label.halo === false;
    el.labelRot.value = String(Math.round(((label.rot || 0) * 180) / Math.PI));
    el.labelRotVal.textContent = `${Math.round(((label.rot || 0) * 180) / Math.PI)}°`;
    const bend = Math.round(normalizeBones(label.bones).mid);
    el.labelBend.value = String(Math.max(-500, Math.min(500, bend)));
    el.labelBendVal.textContent = `${bend} px`;
    el.labelBold.checked = !!label.bold;
    el.labelItalic.checked = !!label.italic;
    // список слоёв в панели надписи: переносит выбранную надпись
    if (el.labelLayer) {
      el.labelLayer.innerHTML = '';
      for (let i = state.mapLayers.length - 1; i >= 0; i--) {
        const layer = state.mapLayers[i];
        const opt = document.createElement('option');
        opt.value = layer.id;
        opt.textContent = layerName(layer, i) + (layer.locked ? ' · ' + T('замок') : '') + (layer.visible === false ? ' · ' + T('скрыт') : '');
        el.labelLayer.appendChild(opt);
      }
      el.labelLayer.value = label.layer;
    }
    el.labelNote.textContent = T('Надпись живёт в слое: видимость, замок и прозрачность слоя действуют и на неё.');
  }

  function renderLayerPanel() {
    if (!el.layerList) return;
    const active = activeMapLayer();
    el.layerList.innerHTML = '';
    for (let i = state.mapLayers.length - 1; i >= 0; i--) {
      const layer = state.mapLayers[i];
      const count = state.stamps.filter((s) => layerOf(s) === layer).length +
        state.labels.filter((l) => layerOf(l) === layer).length;

      const row = document.createElement('div');
      row.className = 'layer-row' + (layer.id === active.id ? ' active' : '');
      row.dataset.id = layer.id;
      row.title = T('Сделать слоем для новых объектов');

      const eye = document.createElement('button');
      eye.type = 'button';
      eye.className = 'layer-icon';
      eye.textContent = layer.visible === false ? '◌' : '◉';
      eye.title = layer.visible === false ? T('Показать слой') : T('Скрыть слой');
      eye.addEventListener('click', (e) => {
        e.stopPropagation();
        layer.visible = layer.visible === false;
        if (layer.visible === false) {
          state.sel = state.sel.filter((id) => {
            const s = state.stamps.find((item) => item.id === id);
            return s && layerOf(s) !== layer;
          });
          const label = selectedLabel();
          if (label && layerOf(label) === layer) state.labelSel = null;
        }
        setDirty(true);
        if (state.view) state.view.invalidateSprites();
        syncLabelPanel();
        drawScene();
        updateMeta();
      });

      const name = document.createElement('button');
      name.type = 'button';
      name.className = 'layer-name';
      name.textContent = layerName(layer, i);
      name.title = T('Двойной клик — переименовать');
      name.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        renameLayer(layer);
      });
      name.addEventListener('click', (e) => {
        e.stopPropagation();
        setActiveLayer(layer);
      });

      const meta = document.createElement('span');
      meta.className = 'layer-count';
      meta.textContent = String(count);

      const lock = document.createElement('button');
      lock.type = 'button';
      lock.className = 'layer-icon' + (layer.locked ? ' on' : '');
      lock.textContent = layer.locked ? '▣' : '▢';
      lock.title = layer.locked ? T('Снять замок') : T('Запереть слой от правки');
      lock.addEventListener('click', (e) => {
        e.stopPropagation();
        layer.locked = !layer.locked;
        if (layer.locked) {
          state.sel = state.sel.filter((id) => {
            const s = state.stamps.find((item) => item.id === id);
            return s && layerOf(s) !== layer;
          });
          const label = selectedLabel();
          if (label && layerOf(label) === layer) state.labelSel = null;
        }
        setDirty(true);
        if (state.view) state.view.invalidateSprites();
        syncLabelPanel();
        drawScene();
        updateMeta();
      });

      row.append(eye, name, meta, lock);
      row.addEventListener('click', () => setActiveLayer(layer));
      el.layerList.appendChild(row);
    }

    if (el.layerOpacity) {
      const value = Math.round((active.opacity == null ? 1 : active.opacity) * 100);
      el.layerOpacity.value = String(value);
      el.layerOpacityVal.textContent = value + '%';
      el.layerOpacity.disabled = false;
    }
    if (el.layerActiveName) el.layerActiveName.textContent = active.name;
  }

  function setActiveLayer(layer) {
    state.mapLayerSel = layer.id;
    updateHint();
    renderLayerPanel();
    drawScene();
  }

  function renameLayer(layer) {
    if (!layer || !el.layerList) return;
    const row = el.layerList.querySelector(`.layer-row[data-id="${CSS.escape(layer.id)}"]`);
    if (!row) return;
    const name = row.querySelector('.layer-name');
    if (!name) return;
    // Electron не поддерживает window.prompt: имя правится прямо в строке слоя.
    const input = document.createElement('input');
    input.className = 'text-input layer-rename';
    input.value = layerName(layer);
    input.spellcheck = false;
    name.replaceWith(input);
    input.focus();
    input.select();

    let done = false;
    const finish = (save) => {
      if (done) return;
      done = true;
      const clean = String(input.value || '').trim().slice(0, 60);
      // Пустое поле или подпись, совпавшая с вычисленной, — снова «по умолчанию».
      if (save && clean !== layerName(layer)) {
        const before = state.mapLayers.map((l) => ({ ...l }));
        layer.name = clean;
        commitLayers(before);
      }
      renderLayerPanel();
      syncLabelPanel();
    };
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        e.preventDefault();
        finish(true);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        finish(false);
      }
    });
    input.addEventListener('blur', () => finish(true));
    input.addEventListener('click', (e) => e.stopPropagation());
  }

  function addLayer() {
    const before = state.mapLayers.map((l) => ({ ...l }));
    const active = activeMapLayer();
    const index = state.mapLayers.indexOf(active);
    const layer = {
      id: 'layer-' + state.nextLayerId++,
      name: '',
      visible: true,
      locked: false,
      opacity: 1
    };
    state.mapLayers.splice(index + 1, 0, layer);
    state.mapLayerSel = layer.id;
    commitLayers(before);
    syncLabelPanel();
    renderLayerPanel();
    drawScene();
  }

  function moveLayer(delta) {
    const active = activeMapLayer();
    const i = state.mapLayers.indexOf(active);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= state.mapLayers.length) return;
    const before = state.mapLayers.map((l) => ({ ...l }));
    const [layer] = state.mapLayers.splice(i, 1);
    state.mapLayers.splice(j, 0, layer);
    commitLayers(before);
    syncLabelPanel();
    renderLayerPanel();
    drawScene();
  }

  async function deleteLayer() {
    const layer = activeMapLayer();
    if (state.mapLayers.length <= 1) {
      alert(T('Последний слой удалить нельзя: в нём живут все символы и надписи.'));
      return;
    }
    const index = state.mapLayers.indexOf(layer);
    const fallback = state.mapLayers[index - 1] || state.mapLayers[index + 1];
    const objects = state.stamps.filter((s) => layerOf(s) === layer).length +
      state.labels.filter((l) => layerOf(l) === layer).length + (state.doc.forests || []).filter(f => f.layer === layer.id).length;
    const note = objects
      ? T('В слое «{name}» {objects} — они перейдут в «{fallback}».',
        { name: layerName(layer, index), objects: count(objects, 'объект', 'объекта', 'объектов'), fallback: layerName(fallback, index - 1) })
      : T('Слой «{name}» пуст.', { name: layerName(layer, index) });
    if (!await appConfirm(T('Удалить слой «{name}»? {note}', { name: layerName(layer, index), note }))) return;

    const before = {
      layers: state.mapLayers.map((l) => ({ ...l })),
      stamps: snapshotStamps(),
      labels: snapshotLabels(),
      forests: Forests.readAll(state.doc.forests)
    };
    state.mapLayers.splice(index, 1);
    for (const s of state.stamps) if (s.layer === layer.id) s.layer = fallback.id;
    for (const l of state.labels) if (l.layer === layer.id) l.layer = fallback.id;
    for (const f of state.doc.forests || []) if (f.layer === layer.id) f.layer = fallback.id;
    forestEditor?.cancel();
    state.mapLayerSel = fallback.id;
    const after = {
      layers: state.mapLayers.map((l) => ({ ...l })),
      stamps: snapshotStamps(),
      labels: snapshotLabels(),
      forests: Forests.readAll(state.doc.forests)
    };
    pushUndo({ type: 'layer-bundle', before, after });
    setDirty(true);
    if (state.view) state.view.invalidateSprites();
    updateMeta();
    syncLabelPanel();
    renderLayerPanel();
    drawScene();
  }

  /** Перенести выделенные символы и надпись в активный слой. */
  function moveSelectionToLayer() {
    const layer = activeMapLayer();
    if (!layerEditable(layer)) {
      alert(T('Слой «{name}» скрыт или заперт — выберите другой слой.', { name: layerName(layer) }));
      return;
    }
    const stamps = selectedStamps();
    const label = selectedLabel();
    if (!stamps.length && !label) {
      alert(T('Сначала выберите символы или надпись инструментом «Правка» (V).'));
      return;
    }
    const before = {
      layers: state.mapLayers.map((l) => ({ ...l })),
      stamps: snapshotStamps(),
      labels: snapshotLabels()
    };
    for (const s of stamps) s.layer = layer.id;
    if (label) label.layer = layer.id;
    const after = {
      layers: state.mapLayers.map((l) => ({ ...l })),
      stamps: snapshotStamps(),
      labels: snapshotLabels()
    };
    pushUndo({ type: 'layer-bundle', before, after });
    setDirty(true);
    if (state.view) state.view.invalidateSprites();
    updateMeta();
    drawScene();
  }

  // ---- обработчики интерфейса ---------------------------------------
  /** Навешивает все обработчики интерфейса.
   *  Тело разбито по областям: правка одной панели не требует читать остальные
   *  сотни строк. Порядок вызовов повторяет исходный порядок блоков. */
  function bind() {
    forestEditor = window.AF.createForestEditor({
      t: T, doc: () => state.doc, tool: () => state.tool, zoom: () => state.view?.zoom || 1,
      method: () => state.drawMethod,
      image: cityAssetImage, draw: drawScene, region: activeProjectRegion,
      newLayer: layerForNewObject,
      editable: id => layerEditable(layerById(id)),
      commit: entry => {
        const doc = state.doc;
        doc.forests ||= [];
        if (entry.before) doc.forests.splice(entry.index, 1);
        if (entry.after) doc.forests.splice(entry.index, 0, entry.after);
        state.undo.push(entry); if (state.undo.length > 40) state.undo.shift();
        state.redo.length = 0; setDirty(true); pinMapAssets(); drawScene();
      }
    });
    bindToolbar();
    bindBrushes();
    bindCountryPanel();
    bindRegionPanel();
    bindProjectRegions();
    bindPlateEditor();
    bindClimatePanel();
    bindLabelPanel();
    bindLayerPanel();
    bindGenInputs();
    bindAssetPanel();
    bindStartScreen();
    bindDialogs();
    bindSettings();
    bindToolsMemory();
    bindVisibilityPanel();
    bindModeSelect();
    bindPresetDialog();
    bindCanvasInput();
    bindHotkeys();
    bindShellEvents();
  }

  function bindProjectRegions() {
    if (el.projectRegionAdd) el.projectRegionAdd.addEventListener('click', addProjectRegion);
    if (el.projectRegionExit) el.projectRegionExit.addEventListener('click', exitProjectRegion);
  }

  /** Шапка, панель инструментов, кнопки действий и окна. */
  function bindToolbar() {
    $('country-new').onclick = () => { cancelAreaDraw(); cancelCountryDraw(); selectCountry(null); syncPanelModes(); drawScene(); };
    const methodGroup = document.querySelector('.draw-method');
    const methodToggle = $('draw-method-toggle'), methodPopup = $('draw-method-popup');
    // При смещении панели влево курсор пересекает свободное место под шапкой.
    let methodCloseTimer;
    methodGroup.addEventListener('pointerenter', () => {
      clearTimeout(methodCloseTimer);
      setDrawMethodOpen(true);
    });
    methodGroup.addEventListener('pointerleave', () => {
      methodCloseTimer = setTimeout(() => {
        if (!methodPopup.contains(document.activeElement)) setDrawMethodOpen(false);
      }, 300);
    });
    methodToggle.addEventListener('click', () => setDrawMethodOpen(methodPopup.hidden));
    methodGroup.addEventListener('focusout', e => {
      if (!methodGroup.contains(e.relatedTarget)) setDrawMethodOpen(false);
    });
    methodGroup.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        e.preventDefault(); e.stopPropagation(); setDrawMethodOpen(false); methodToggle.focus();
      } else if (e.key === 'ArrowDown' && e.target === methodToggle && !methodToggle.disabled) {
        e.preventDefault(); setDrawMethodOpen(true); methodPopup.querySelector('.active').focus();
      }
    });
    document.addEventListener('pointerdown', e => {
      if (!methodGroup.contains(e.target)) setDrawMethodOpen(false);
    });
    document.querySelectorAll('[data-draw-method]').forEach(button =>
      button.addEventListener('click', () => {
        setDrawMethod(button.dataset.drawMethod); methodToggle.focus();
      }));
    const openCityEditor = window.AF.CityEditor.bind((original, plan) => {
      const index = state.doc.cities.indexOf(original);
      if (index >= 0) commitCityChange({ ...original, plan }, index, false, original);
      else if (original.plan.manual && state.tool === 'city' && state.citySite) {
        commitCityChange({ ...original, plan }, state.doc.cities.length, true);
        clearCityPreview();
      }
      drawScene();
    }, chooseCitySymbol, cityAssetImage);
    $('city-editor').addEventListener('close', pinMapAssets);
    $('city-edit-open').onclick = () => {
      const city = state.doc?.cities?.find(c => c.id === state.citySel);
      if (city && state.tool === 'select') openCityEditor(state.doc, city);
    };
    $('city-place').addEventListener('click', placeCity);
    $('city-inspect').onclick = () => {
      if (state.citySite && cityDraft && state.tool==='city')
        openCityEditor(state.doc,state.citySite,cityDraft.site);
    };
    $('city-blank').onclick = () => {
      const site = state.citySite;
      if (site && state.tool === 'city') openCityEditor(state.doc, {
        ...site, id: crypto.randomUUID(), plan: { extent: site.plan.extent, manual: true,
          footprint: [], blocks: [], square: [], houses: [], yards: [], objects: [] }
      });
    };
    $('city-character').addEventListener('change', () => {
      if (!state.citySite) syncCityWallMaterial();
    });
    $('city-wall-material').addEventListener('change', () => {
      syncCityWallMaterial();
      if (!cityDraft || !state.citySite?.plan.walls) return;
      window.AF.CityPreview.draw($('city-preview'), cityDraft.site, state.citySite.plan);
      drawScene();
    });
    $('city-density').addEventListener('input', () => {
      refreshCityHouses();
      if (state.citySite) drawScene();
    });
    $('city-rotation').addEventListener('input', () => {
      $('city-rotation-val').textContent = $('city-rotation').value + '°';
    });
    for (const id of ['city-form', 'city-character', 'city-size', 'city-seed', 'city-rotation']) {
      $(id).addEventListener('change', () => previewCity(state.citySite || pendingCity));
    }
    $('city-seed-roll').onclick = () => {
      $('city-seed').value = String(randomSeed());
      previewCity(state.citySite || pendingCity);
    };
    el.toolbarButtons = Array.from(document.querySelectorAll('[data-tool]'));
    el.toolbarButtons.forEach((b) => b.addEventListener('click', () => {
      const tool = b.dataset.tool;
      if (tool === 'stamp') {
        toggleToolGroup('stamp');
        return;
      }
      setTool(tool);
    }));

    el.platesEdit.addEventListener('click', () => setToolsOpen(state.tectonicsOpen ? null : 'tectonics'));
    for (const button of el.tectonicsDrawer.querySelectorAll('[data-tectonics-section]')) {
      button.addEventListener('click', () => {
        setToolsOpen(null);
        el.platesEdit.focus();
        openTectonicsOverview(button.dataset.tectonicsSection);
      });
    }
    el.climateMenuToggle.addEventListener('click', () => setToolsOpen(state.climateOpen ? null : 'climate'));
    for (const button of el.climateDrawer.querySelectorAll('[data-climate-section]:not([data-action])')) {
      button.addEventListener('click', () => openClimatePanel(button.dataset.climateSection));
    }
    document.addEventListener('pointerdown', e => {
      if (e.target === $('panel-resizer')) return;
      for (const [toggle, drawer, open] of toolDrawers()) {
        if (open && toggle !== el.toolsToggle && !drawer.contains(e.target) && !toggle.contains(e.target)) setToolsOpen(null);
      }
    });
    el.toolsToggle.addEventListener('click', () => setToolsOpen(state.toolsOpen ? null : 'map'));
    el.landTool.addEventListener('click', () => {
      if (state.ui.mode === 'simple') {
        setToolsOpen(null);
        setTool('land');
      } else setToolsOpen(state.landFlyoutOpen ? null : 'land');
    });
    el.waterTool.addEventListener('click', () => setToolsOpen(state.waterFlyoutOpen ? null : 'water'));
    el.utilityTool.addEventListener('click', () => toggleToolGroup('utility'));

    document.addEventListener('pointerdown', (e) => {
      if (!el.stampFlyout.classList.contains('open') && !el.utilityFlyout.classList.contains('open')) return;
      if (e.target.closest('.tool-group') || e.target.closest('.tools-toggle')) return;
      setUtilityFlyout(false);
      setStampFlyout(false);
    });

    // Редкие действия проекта живут в одном меню в шапке.
    document.addEventListener('pointerdown', (e) => {
      if (el.projectMenu?.classList.contains('open') && !e.target.closest('#project-menu')) setProjectMenu(false);
      if (el.fileMenu?.classList.contains('open') && !e.target.closest('#file-menu')) setFileMenu(false);
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && el.projectMenu?.classList.contains('open')) setProjectMenu(false);
      if (e.key === 'Escape' && el.fileMenu?.classList.contains('open')) setFileMenu(false);
    });

    document.querySelectorAll('[data-action]').forEach((b) => {
      b.addEventListener('click', () => handleAction(b.dataset.action));
    });

    document.querySelectorAll('[data-win]').forEach((b) => {
      b.addEventListener('click', () => window.api.windowControl(b.dataset.win));
    });
    window.api.windowState()
      .then((s) => setWindowMaximized(!!(s && s.maximized)))
      .catch(() => {});
    window.api.onWindowState((s) => setWindowMaximized(!!(s && s.maximized)));

    document.querySelectorAll('[data-cust-tab]').forEach((b) => {
      b.addEventListener('click', () => switchCustomizeTab(b.dataset.custTab));
    });
    document.querySelectorAll('[data-cust-reset]').forEach((b) => {
      b.addEventListener('click', () => {
        if (b.dataset.custReset === 'ui') resetUiAppearance();
        else resetMapAppearance();
      });
    });
  }

  const brushTitles = {
    land: 'Кисть суши', water: 'Кисть воды', river: 'Реки', 'river-erase': 'Реки',
    lake: 'Кисть озера', height: 'Кисть высоты', marsh: 'Болото', forest: 'Лес', biome: 'Биомы'
  };

  function brushContext() {
    if (!state.hasMap || state.plateEdit || state.tectonicsOverview || state.drawPicker) return null;
    if (state.climatePanel) return state.biomePanel ? 'biome' : null;
    if (state.tool === 'select' && state.waterSel) return state.waterSel.kind;
    return state.tool;
  }

  function canOpenBrushMenu() {
    return !!brushTitles[brushContext()] && !state.controls?.rightPan;
  }

  function brushGestureFields() {
    if (paintWithArea() || (state.tool === 'select' && !state.climatePanel)) return [];
    switch (brushContext()) {
      case 'land': case 'water': return [el.brushSize, el.brushSoft];
      case 'lake': return [el.lakeSize, el.lakeSoft];
      case 'height': return [el.heightSize, el.heightSoft];
      case 'river': return state.waterSel ? [] : [el.waterWidth];
      case 'river-erase': return [el.riverEraseSize];
      case 'biome': return [$('biome-diameter')];
      case 'forest': case 'marsh': return [el.brushSize];
      default: return [];
    }
  }

  function brushIdle(e) {
    return !state.spaceDown && !state.panning && !state.drawing && !state.areaDraw &&
      !state.riverErase && !state.waterDraw?.gesture && !state.waterDrag && !state.marshDrawing &&
      !biomeStroke && !forestEditor?.drawing && !(e.buttons & 1);
  }

  function fillBrushMenu(panel, tool, world, hide) {
    const addField = source => panel.append(window.AF.BrushControls.field(source));
    const action = (label, fn, active = false) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn ' + (active ? 'btn-accent' : 'btn-ghost');
      button.textContent = T(label);
      button.onclick = () => { hide(); fn(); };
      return button;
    };
    function pair(...choices) {
      const row = document.createElement('div');
      row.className = 'brush-menu-actions';
      for (const [label, run, selected] of choices) {
        const button = action(label, run, selected);
        button.setAttribute('aria-pressed', String(!!selected));
        row.append(button);
      }
      panel.append(row);
    }
    function command(label, run, disabled = false) {
      const button = action(label, run);
      button.classList.add('btn-wide');
      button.disabled = disabled;
      panel.append(button);
    }
    const choose = kind => () => setTool(kind);
    const area = paintWithArea();
    const waterKey = Hotkeys.keysOf('tool-water').find(key => !key.includes('+'));
    switch (tool) {
      case 'land': case 'water':
        pair(['Суша', choose('land'), tool === 'land'], ['Вода', choose('water'), tool === 'water']);
        if (!area) [el.brushSize, el.brushStrength, el.brushSoft].forEach(addField);
        break;
      case 'river': case 'river-erase':
        if (!state.waterDraw) {
          pair(['Рисовать реку', choose('river'), state.tool === 'river'],
            ['Ластик рек', choose('river-erase'), tool === 'river-erase']);
        }
        if (tool === 'river-erase') addField(el.riverEraseSize);
        else {
          [el.waterWidth, el.waterSnap, el.waterPhysics].forEach(addField);
          if (state.waterDraw) {
            command('Завершить реку', finishWaterDraw, el.waterFinish.disabled);
            command('Отменить черновик реки', () => {
              state.waterDraw = null;
              refreshWaterDraft();
              updateHint();
            });
          }
        }
        break;
      case 'height':
        pair(['Поднять рельеф', () => handleAction('set-height-raise'), state.heightBrush.raise],
          ['Опустить рельеф', () => handleAction('set-height-lower'), !state.heightBrush.raise]);
        if (!area) addField(el.heightSize);
        [el.heightStrength, el.heightSoft, el.heightLandOnly].forEach(addField);
        break;
      case 'lake':
        command('Закрасить сушей', choose('land'));
        if (!area) [el.lakeSize, el.lakeRough, el.lakeDetail, el.lakeStrength, el.lakeSoft].forEach(addField);
        break;
      case 'marsh': {
        if (state.tool === 'select') command('Болото', choose('marsh'));
        else if (!state.marshDraw) {
          const hit = waterHitAt(world);
          command('Править болото', () => {
            setTool('select');
            if (hit?.kind === 'marsh') selectWater(hit);
          });
        }
        if (!area && state.tool === 'marsh') addField(el.brushSize);
        addField(el.marshDensity);
        break;
      }
      case 'forest':
        if (!area) addField(el.brushSize);
        addField($('forest-density'));
        addField($('forest-size'));
        for (const id of ['forest-new', 'forest-apply', 'forest-delete']) {
          const source = $(id);
          command(source.dataset.i18n, () => source.click(), source.disabled);
        }
        break;
      case 'biome': {
        const restore = $('biome-mode').value === 'restore';
        const toggle = () => $('biome-restore').click();
        pair(['Кисть', restore ? toggle : drawScene, !restore],
          ['Вернуть по климату', restore ? drawScene : toggle, restore]);
        if (!area) addField($('biome-diameter'));
        break;
      }
    }
    const [size, soft] = brushGestureFields();
    if (size) {
      const help = document.createElement('p');
      help.className = 'panel-note';
      help.textContent = T(soft ? 'Alt + ПКМ ↔ размер · ↕ мягкость' :
        tool === 'river' ? 'Alt + ПКМ ↔ ширина' : 'Alt + ПКМ ↔ размер');
      panel.append(help);
    }
    if (tool === 'land' && waterKey) {
      const hint = document.createElement('p');
      hint.className = 'panel-note';
      hint.textContent = T('Удерживайте {key} для временного перехода на воду', { key: waterKey });
      panel.append(hint);
    }
  }

  let brushMenuAnchor;
  function positionBrushMenu() {
    const menu = $('brush-menu');
    if (menu?.open && brushMenuAnchor) {
      window.AF.BrushControls.place(menu, brushMenuAnchor.x, brushMenuAnchor.y, el.stage);
    }
  }

  function bindBrushMenu() {
    const menu = document.createElement('dialog');
    menu.id = 'brush-menu';
    window.AF.BrushControls.bindGestures(el.canvas, {
      allowed: brushIdle, fields: brushGestureFields, track: trackPointer,
      done: () => { maybeSaveTools(); drawScene(); }
    });
    menu.setAttribute('aria-modal', 'true');
    document.body.append(menu);
    const hide = () => {
      menu.close();
      state.pointer.inside = false;
    };
    const close = () => {
      if (!menu.open) return;
      hide();
      drawScene();
    };
    menu.addEventListener('pointerdown', e => {
      if (e.target === menu || e.button === 2) {
        e.preventDefault();
        close();
      }
    });
    menu.addEventListener('contextmenu', e => e.preventDefault());
    menu.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key === 'Tab') {
        const controls = menu.querySelectorAll('button:enabled, input:enabled');
        const first = controls[0], last = controls[controls.length - 1];
        if (document.activeElement === (e.shiftKey ? first : last)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        }
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
      }
    });
    window.addEventListener('blur', close);
    el.canvas.addEventListener('pointerdown', e => {
      if (e.button !== 2 || !canOpenBrushMenu() || !brushIdle(e)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      trackPointer(e);
      const tool = brushContext();
      const title = T(brushTitles[tool]);
      menu.setAttribute('aria-label', title);
      const panel = document.createElement('section');
      panel.className = 'panel-block';
      const heading = document.createElement('h3');
      heading.textContent = title;
      const dismiss = document.createElement('button');
      dismiss.className = 'icon-btn';
      dismiss.textContent = '×';
      dismiss.setAttribute('aria-label', T('Закрыть'));
      dismiss.onclick = close;
      heading.append(dismiss);
      panel.append(heading);
      if (canChooseDrawMethod() && !state.marshDraw) {
        const methods = document.createElement('div');
        methods.className = 'brush-menu-methods';
        methods.setAttribute('role', 'group');
        methods.setAttribute('aria-label', T('Способ рисования'));
        for (const method of ['brush', 'lasso', 'rectangle']) {
          const button = document.querySelector('[data-draw-method="' + method + '"]').cloneNode(true);
          delete button.dataset.drawMethod;
          button.onclick = () => {
            hide();
            setDrawMethod(method); // Сам перерисует карту с выбранным способом.
          };
          methods.append(button);
        }
        panel.append(methods);
      }
      fillBrushMenu(panel, tool, worldFromEvent(e), hide);
      menu.replaceChildren(panel);
      menu.show();
      brushMenuAnchor = { x: e.clientX, y: e.clientY };
      positionBrushMenu();
      (panel.querySelector('input') || panel.querySelector('.active') || dismiss).focus();
      drawScene();
    }, true);
  }

  function bindBrushes() {
    bindBrushMenu();
    el.brushSize.addEventListener('input', () => {
      state.brush.size = Number(el.brushSize.value);
      el.sizeVal.textContent = String(state.brush.size) + ' px';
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

    // Кисть озера: размер, изрезанность берега, детализация, сила, мягкость.
    el.lakeSize.addEventListener('input', () => {
      state.lakeBrush.size = Number(el.lakeSize.value);
      el.lakeSizeVal.textContent = String(state.lakeBrush.size) + ' px';
      drawScene();
    });
    el.lakeRough.addEventListener('input', () => {
      state.lakeBrush.rough = Number(el.lakeRough.value) / 100;
      el.lakeRoughVal.textContent = el.lakeRough.value + '%';
    });
    el.lakeDetail.addEventListener('input', () => {
      state.lakeBrush.detail = Number(el.lakeDetail.value);
      el.lakeDetailVal.textContent = el.lakeDetail.value;
    });
    el.lakeStrength.addEventListener('input', () => {
      state.lakeBrush.strength = Number(el.lakeStrength.value) / 100;
      el.lakeStrengthVal.textContent = el.lakeStrength.value + '%';
    });
    el.lakeSoft.addEventListener('input', () => {
      state.lakeBrush.soft = Number(el.lakeSoft.value) / 100;
      el.lakeSoftVal.textContent = el.lakeSoft.value + '%';
    });

    // Кисть высоты: размер, сила, мягкость и «только суша».
    if (el.heightSize) {
      el.heightSize.addEventListener('input', () => {
        state.heightBrush.size = Number(el.heightSize.value);
        el.heightSizeVal.textContent = String(state.heightBrush.size) + ' px';
        drawScene();
      });
      el.heightStrength.addEventListener('input', () => {
        state.heightBrush.strength = Number(el.heightStrength.value) / 100;
        el.heightStrengthVal.textContent = el.heightStrength.value + '%';
      });
      el.heightSoft.addEventListener('input', () => {
        state.heightBrush.soft = Number(el.heightSoft.value) / 100;
        el.heightSoftVal.textContent = el.heightSoft.value + '%';
      });
      el.heightLandOnly.addEventListener('change', () => {
        state.heightBrush.landOnly = !!el.heightLandOnly.checked;
      });
      el.heightRecalc.addEventListener('click', () => {
        if (recalcClimateFromHeights(true)) setDirty(true);
      });
    }

    el.riverEraseSize.addEventListener('input', () => setBrushSize(Number(el.riverEraseSize.value)));
    el.waterWidth.addEventListener('input', () => setWaterWidth(Number(el.waterWidth.value), false));
    el.waterWidth.addEventListener('change', () => setWaterWidth(Number(el.waterWidth.value), true));
    el.waterFinish.addEventListener('click', finishWaterDraw);
    el.waterRemoveNode.addEventListener('click', () => deleteWaterNode());
    el.waterName.addEventListener('change', () => renameWater(el.waterName.value));
    el.waterDelete.addEventListener('click', () => deleteWater());
    if (el.waterSnap) {
      el.waterSnap.addEventListener('change', () => {
        state.waterSnap = !!el.waterSnap.checked;
        if (state.waterDraw) refreshWaterDraft();
        updateHint();
      });
    }
    if (el.waterPhysics) {
      el.waterPhysics.addEventListener('change', () => {
        state.waterPhysics = !!el.waterPhysics.checked;
        refreshWaterIssues();
        syncWaterPanel();
        drawScene();
      });
    }
    if (el.waterSplit) el.waterSplit.addEventListener('click', () => splitWater());
    if (el.waterReverse) el.waterReverse.addEventListener('click', () => reverseWater());
    if (el.marshDensity) {
      el.marshDensity.addEventListener('input', () => setMarshDensity(Number(el.marshDensity.value), false));
      el.marshDensity.addEventListener('change', () => setMarshDensity(Number(el.marshDensity.value), true));
    }
    if (el.marshDelete) el.marshDelete.addEventListener('click', () => deleteWater());
    if (el.canvas) {
      el.canvas.addEventListener('dblclick', (e) => {
        if (state.tool === 'country') {
          if (state.countryDraw && state.countryDraw.pts.length >= 3) finishCountryDraw();
          e.preventDefault();
          return;
        }
        if (state.tool === 'marsh') {
          if (state.marshDraw && state.marshDraw.pts.length >= 3) finishMarshDraw();
          e.preventDefault();
          return;
        }
        if (state.tool === 'select' && state.countrySel && !state.waterSel) {
          insertCountryNode(worldFromEvent(e));
          e.preventDefault();
          return;
        }
        if (state.tool !== 'select' || !state.waterSel) return;
        const world = worldFromEvent(e);
        if (state.waterSel.kind === 'marsh') insertMarshNode(world);
        else insertWaterNode(world);
        e.preventDefault();
      });
    }
  }

  /** Редактор плит. */
  function bindPlateEditor() {
    bindPlateObjects();
    el.plateList.addEventListener('click', (e) => {
      const row = e.target.closest('[data-plate]');
      if (row) selectPlate(Number(row.dataset.plate));
    });
    el.plateBlock.querySelectorAll('[data-plate-act]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.plateAct === 'add') addPlate();
        else if (btn.dataset.plateAct === 'delete') deletePlate();
      });
    });
    el.plateContinental.addEventListener('change', () => {
      const p = state.plateDraft && state.plateDraft[state.plateSel];
      if (!p) return;
      p.c = el.plateContinental.checked ? 1 : 0;
      refreshPlateControls(true);
    });
    el.plateSpeed.addEventListener('input', () => {
      const p = state.plateDraft && state.plateDraft[state.plateSel];
      if (!p) return;
      const speed = clamp(Number(el.plateSpeed.value), 0.05, 2.5);
      const a = Math.atan2(p.vy, p.vx);
      p.vx = Math.cos(a) * speed;
      p.vy = Math.sin(a) * speed;
      p.a = a;
      el.plateSpeedVal.textContent = speed.toFixed(2);
      invalidatePlatePreview();
      syncPlatePanel(false);
      drawScene();
    });
    el.plateAngle.addEventListener('input', () => {
      const p = state.plateDraft && state.plateDraft[state.plateSel];
      if (!p) return;
      const a = (Number(el.plateAngle.value) * Math.PI) / 180;
      const speed = Math.max(0.05, Math.hypot(p.vx, p.vy));
      p.vx = Math.cos(a) * speed;
      p.vy = Math.sin(a) * speed;
      p.a = a;
      el.plateAngleVal.textContent = `${Math.round(Number(el.plateAngle.value))}°`;
      invalidatePlatePreview();
      syncPlatePanel(false);
      drawScene();
    });
    el.plateCancel.addEventListener('click', () => closePlateEditor());
    el.plateApply.addEventListener('click', () => applyPlateEdits());
    el.platePreviewBtn.addEventListener('click', () => previewPlates());
    el.tectonicsEdit.addEventListener('click', () => beginPlateEditing());
    $('tectonics-view').onclick = () => switchTectonics(state.tectonicsSection, false);
    $('tectonics-inspect').onclick = () => {
      state.geoInspect = !state.geoInspect;
      if (state.doc.plateEdits) state.doc.plateEdits.placing = false;
      resetGeoInteraction();
      syncPlatePanel();
      syncTectonicsSection();
    };
    bindVolcanoEditor();
    for (const id of ['geo-volcanoes', 'geo-zones']) $(id).addEventListener('change', () => {
      state.geoSelection = null;
      syncGeologicEvents();
      drawScene();
    });
    $('geo-history').addEventListener('toggle', () => {
      if (!state.plateEdit || state.tectonicsSection !== 'events') return;
      if (!$('geo-history').open) closeGeoForm();
    });
    $('geo-kind').addEventListener('change', () => {
      state.geoPoint = null;
      syncGeologicEvents();
      drawScene();
    });
    $('geo-add').addEventListener('click', () => {
      if (!state.plateEdit || !state.geoPoint || !state.geoForm) return;
      const before = state.doc.plateEdits.geologicEvents;
      const event = { ...state.geoPoint, kind: $('geo-kind').value,
        date: $('geo-date').value.trim(), note: $('geo-note').value.trim() };
      if (event.kind === 'eruption') {
        const effects = {};
        for (const kind of ['ash', 'lava']) {
          const value = $('geo-' + kind).value;
          if (value !== '') effects[kind] = Number(value);
        }
        if (Object.keys(effects).length) event.effects = effects;
      }
      const after = state.geoEditing ? before.map(e => e === state.geoEditing ? event : e) : [...before, event];
      if (sameJson(before, after)) closeGeoForm();
      else commitGeoEvents(before, after);
    });
    $('geo-new').addEventListener('click', () => openGeoForm('quake'));
    $('geo-delete').addEventListener('click', () => {
      const before = state.doc.plateEdits?.geologicEvents || [];
      if (before.includes(state.geoEditing)) commitGeoEvents(before, before.filter(e => e !== state.geoEditing));
    });
    $('geo-cancel').addEventListener('click', closeGeoForm);
    el.tectonicsOverviewClose.addEventListener('click', () => closeTectonicsOverview());
  }

  /** Панель надписей. */
  function bindLabelPanel() {
    if (el.labelText) {
      el.fontAdd.addEventListener('click', () => addUserFonts());
      el.fontFolder.addEventListener('click', () => window.api.revealFonts());
      el.labelText.addEventListener('focus', () => beginLabelEdit());
      el.labelText.addEventListener('input', () => {
        const label = selectedLabel();
        if (!label) return;
        editSelectedLabel((l) => { l.text = el.labelText.value; });
        updateHint();
      });
      el.labelText.addEventListener('change', finishLabelEdit);
      el.labelText.addEventListener('blur', finishLabelEdit);
      el.labelFont.addEventListener('change', () => {
        const label = selectedLabel();
        if (!label) return;
        beginLabelEdit();
        label.font = el.labelFont.value;
        finishLabelEdit();
        drawScene();
      });
      el.labelSize.addEventListener('input', () => {
        const label = selectedLabel();
        if (!label) return;
        beginLabelEdit();
        label.size = clamp(Number(el.labelSize.value), 8, 400);
        el.labelSizeVal.textContent = Math.round(label.size) + ' px';
        setDirty(true);
        drawScene();
      });
      el.labelSize.addEventListener('change', finishLabelEdit);
      el.labelRot.addEventListener('input', () => {
        const label = selectedLabel();
        if (!label) return;
        beginLabelEdit();
        label.rot = (Number(el.labelRot.value) * Math.PI) / 180;
        el.labelRotVal.textContent = el.labelRot.value + '°';
        setDirty(true);
        drawScene();
      });
      el.labelRot.addEventListener('change', finishLabelEdit);
      el.labelBend.addEventListener('input', () => {
        const label = selectedLabel();
        if (!label) return;
        beginLabelEdit();
        const bones = normalizeBones(label.bones);
        bones.mid = clamp(Number(el.labelBend.value), -500, 500);
        label.bones = bones;
        el.labelBendVal.textContent = el.labelBend.value + ' px';
        setDirty(true);
        drawScene();
      });
      el.labelBend.addEventListener('change', finishLabelEdit);
      el.labelBonesOn.addEventListener('change', () => {
        state.labelBonesOn = el.labelBonesOn.checked;
        drawScene();
      });
      el.labelStraighten.addEventListener('click', () => {
        const label = selectedLabel();
        if (!label) return;
        beginLabelEdit();
        label.bones = { left: 0, mid: 0, right: 0 };
        finishLabelEdit();
        syncLabelPanel();
        drawScene();
      });
      el.labelColor.addEventListener('input', () => {
        const label = selectedLabel();
        if (!label) return;
        beginLabelEdit();
        label.color = el.labelColor.value;
        setDirty(true);
        drawScene();
      });
      el.labelColor.addEventListener('change', finishLabelEdit);
      el.labelHaloColor.addEventListener('input', () => {
        const label = selectedLabel();
        if (!label) return;
        beginLabelEdit();
        label.haloColor = el.labelHaloColor.value;
        setDirty(true);
        drawScene();
      });
      el.labelHaloColor.addEventListener('change', finishLabelEdit);
      el.labelHalo.addEventListener('change', () => {
        const label = selectedLabel();
        if (!label) return;
        beginLabelEdit();
        label.halo = el.labelHalo.checked;
        el.labelHaloColor.disabled = !label.halo;
        finishLabelEdit();
        drawScene();
      });
      el.labelBold.addEventListener('change', () => {
        const label = selectedLabel();
        if (!label) return;
        beginLabelEdit();
        label.bold = el.labelBold.checked;
        finishLabelEdit();
        drawScene();
      });
      el.labelItalic.addEventListener('change', () => {
        const label = selectedLabel();
        if (!label) return;
        beginLabelEdit();
        label.italic = el.labelItalic.checked;
        finishLabelEdit();
        drawScene();
      });
      el.labelLayer.addEventListener('change', () => {
        const label = selectedLabel();
        if (!label) return;
        const target = layerById(el.labelLayer.value);
        if (!target) return;
        beginLabelEdit();
        label.layer = target.id;
        finishLabelEdit();
        renderLayerPanel();
        drawScene();
      });
      el.labelDelete.addEventListener('click', () => deleteLabel());
    }
  }

  /** Панель слоёв. */
  function bindLayerPanel() {
    if (el.layerOpacity) {
      el.layerOpacity.addEventListener('input', () => {
        const layer = activeMapLayer();
        layer.opacity = clamp(Number(el.layerOpacity.value) / 100, 0, 1);
        el.layerOpacityVal.textContent = Math.round(layer.opacity * 100) + '%';
        setDirty(true);
        if (state.view) state.view.invalidateSprites();
        drawScene();
      });
    }
    document.querySelectorAll('[data-layer-act]').forEach((b) => {
      b.addEventListener('click', () => {
        const act = b.dataset.layerAct;
        if (act === 'add') addLayer();
        else if (act === 'up') moveLayer(1);
        else if (act === 'down') moveLayer(-1);
        else if (act === 'rename') renameLayer(activeMapLayer());
        else if (act === 'delete') deleteLayer();
        else if (act === 'move-selection') moveSelectionToLayer();
      });
    });
  }

  /** Поиск и большая галерея символов, размер и разброс штампа. */
  function bindAssetPanel() {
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
    el.symbolsBrowser.addEventListener('cancel', e => { e.preventDefault(); closeBrowser(); });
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
  }

  /** Стартовый экран: лист,seed, пустой лист, создание и открытие. */
  function bindStartScreen() {
    renderStartBiomes();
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
      scheduleStartPreview();
    });
    el.seedInput.addEventListener('change', () => {
      state.seed = clampSeed(el.seedInput.value);
      el.seedInput.value = String(state.seed);
      scheduleStartPreview();
    });
    el.seedRoll.addEventListener('click', () => {
      state.seed = randomSeed();
      el.seedInput.value = String(state.seed);
      scheduleStartPreview();
    });
    el.startWorldReset.addEventListener('click', resetStartWorld);

    el.startScreen.querySelectorAll('[data-start-advanced-tab]').forEach((button) => {
      button.addEventListener('click', () => {
        const tab = button.dataset.startAdvancedTab;
        el.startScreen.querySelectorAll('[data-start-advanced-tab]').forEach((item) => item.classList.toggle('active', item === button));
        el.startScreen.querySelectorAll('[data-start-advanced-panel]').forEach((panel) => { panel.hidden = panel.dataset.startAdvancedPanel !== tab; });
      });
    });
  }

  /** Окна оформления и выхода, клик мимо окна. */
  function bindDialogs() {
    el.customize.addEventListener('click', (e) => {
      if (e.target === el.customize) closeCustomize();
    });

    el.exitDialog.querySelectorAll('[data-exit-choice]').forEach((b) => {
      b.addEventListener('click', () => answerExit(b.dataset.exitChoice));
    });

    el.recoveryDialog.querySelectorAll('[data-recovery-choice]').forEach((b) => {
      b.addEventListener('click', () => answerRecovery(b.dataset.recoveryChoice));
    });

    el.messageOk.addEventListener('click', () => closeMessageDialog(true));
    el.messageCancel.addEventListener('click', () => closeMessageDialog(false));
  }

  function applyPanelWidth(width) {
    const workspace = el.side.parentElement;
    if (width == null) workspace.style.removeProperty('--panel-width');
    else workspace.style.setProperty('--panel-width', width + 'px');
  }

  function bindWorkspacePanels() {
    const info = $('map-block'), toggle = $('map-info-toggle');
    function showInfo(open) {
      info.inert = !open;
      info.setAttribute('aria-hidden', String(!open));
      toggle.setAttribute('aria-expanded', String(open));
    }
    toggle.addEventListener('click', () => showInfo(info.inert));
    toggle.addEventListener('keydown', e => {
      if (e.key === 'Escape' && !info.inert) {
        e.stopPropagation();
        showInfo(false);
      }
    });

    const handle = $('panel-resizer'), workspace = el.side.parentElement;
    const maxWidth = () => Math.floor(workspace.clientWidth * .45);
    const limit = width => clamp(Math.round(width), 220, maxWidth());
    function save(width) {
      if (width == null) delete state.ui.panelWidth;
      else state.ui.panelWidth = width;
      applyPanelWidth(width);
      saveUi();
    }
    let drag = null;
    function finish(cancel) {
      if (!drag) return;
      const { id, width } = drag;
      drag = null;
      handle.classList.remove('dragging');
      if (handle.hasPointerCapture(id)) handle.releasePointerCapture(id);
      if (cancel) applyPanelWidth(state.ui.panelWidth);
      else if (width != null) save(width);
    }
    handle.addEventListener('pointerdown', e => {
      if (drag || e.button !== 0) return;
      drag = { id: e.pointerId, x: e.clientX, start: el.side.getBoundingClientRect().width };
      if (e.isTrusted) handle.setPointerCapture(e.pointerId);
      handle.classList.add('dragging');
    });
    handle.addEventListener('pointermove', e => {
      if (!drag || drag.id !== e.pointerId) return;
      drag.width = limit(drag.start + drag.x - e.clientX);
      applyPanelWidth(drag.width);
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      handle.addEventListener(type, e => {
        if (drag?.id === e.pointerId) finish(type !== 'pointerup');
      });
    }
    window.addEventListener('blur', () => finish(true));
    handle.addEventListener('dblclick', () => save(null));
    handle.addEventListener('keydown', e => {
      if (e.key === 'Escape' && drag) finish(true);
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        save(limit(el.side.offsetWidth + (e.key === 'ArrowLeft' ? 10 : -10)));
      } else if (e.key === 'Home') save(220);
      else if (e.key === 'End') save(maxWidth());
      else if (e.key === 'Enter') save(null);
      else return;
      e.preventDefault();
      e.stopPropagation();
    });

    // ResizeObserver объединяет движения до следующего кадра. resize() меняет
    // буфер холста, но не центр камеры и не масштаб карты.
    const observer = new ResizeObserver(() => {
      handle.setAttribute('aria-valuemin', '220');
      handle.setAttribute('aria-valuemax', String(maxWidth()));
      handle.setAttribute('aria-valuenow', String(el.side.offsetWidth));
      const view = state.view;
      if (view && (view.vw !== el.stage.clientWidth || view.vh !== el.stage.clientHeight)) {
        view.resize();
        drawScene();
      }
      repositionMenus();
    });
    observer.observe(el.stage);
    observer.observe(el.side);
  }

  /** Холст: указатель, колесо, контекстное меню, изменение размера окна. */
  function bindCanvasInput() {
    resizePanels();
    bindWorkspacePanels();
    el.canvas.addEventListener('pointerdown', onPointerDown);
    el.canvas.addEventListener('pointermove', onPointerMove);
    el.canvas.addEventListener('pointerup', onPointerUp);
    el.canvas.addEventListener('pointercancel', onPointerUp);
    el.canvas.addEventListener('pointerleave', () => {
      if ($('brush-menu').open) return;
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
      resizePanels();
      state.view.resize();
      if (!el.startScreen.hidden) syncSheetPreview();
      drawScene();
    });
  }

  // Короткое нажатие сохраняет привычный выбор воды. Если успели начать
  // мазок, то даже короткое нажатие считается временным переключением.
  let heldWater = null;
  function releaseWater(force = false) {
    const hold = heldWater;
    if (!hold) return;
    heldWater = null;
    if (!force && !hold.used && performance.now() - hold.start < 220) return;
    if (brushContext() !== 'water' || hold.doc !== state.doc) return;
    if (state.drawing || state.areaDraw) {
      hold.released = true;
      heldWater = hold;
      return;
    }
    if ($('brush-menu').open) $('brush-menu').close();
    setTool('land');
  }

  /** Горячие клавиши (keydown/keyup). */
  function bindHotkeys() {
    const afterStroke = () => { if (heldWater?.released) releaseWater(true); };
    el.canvas.addEventListener('pointerup', afterStroke);
    el.canvas.addEventListener('pointercancel', afterStroke);
    window.addEventListener('blur', () => releaseWater(true));
    for (const type of ['keydown','keyup']) window.addEventListener(type, e => {
      const draft = state.areaDraw;
      if (e.key === 'Shift' && draft?.method === 'rectangle' && draft.cursor) {
        appendAreaPoint(draft.cursor, type === 'keydown'); drawScene();
      }
    });
    window.addEventListener('keydown', (e) => {
      if (el.worldSketch?.open || $('city-editor').open) return;
      if (el.worldProgress && !el.worldProgress.hidden) {
        e.preventDefault();
        return;
      }
      if (messageActive) {
        if (e.key === 'Escape') {
          e.preventDefault();
          closeMessageDialog(false);
        } else if (e.key === 'Enter') {
          e.preventDefault();
          closeMessageDialog(true);
        } else if (e.key === 'Tab') {
          const buttons = [el.messageCancel, el.messageOk].filter((button) => !button.hidden);
          const i = buttons.indexOf(document.activeElement);
          const next = e.shiftKey
            ? (i <= 0 ? buttons.length - 1 : i - 1)
            : (i === buttons.length - 1 ? 0 : i + 1);
          e.preventDefault();
          buttons[next].focus();
        } else {
          e.preventDefault();
        }
        return;
      }
      if (el.chunkProgress && !el.chunkProgress.hidden) {
        e.preventDefault();
        return;
      }
      if (el.chunkWizard && !el.chunkWizard.hidden) {
        if (e.key === 'Escape') closeChunkWizard();
        if (e.key === 'Escape' || !e.ctrlKey || e.key !== 'F12') e.preventDefault();
        return;
      }
      // окно восстановления — модальное: Esc откладывает решение
      if (state.recovery.open) {
        if (e.key === 'Escape') {
          e.preventDefault();
          answerRecovery('later');
        } else if (e.key === 'Tab') {
          // фокус не должен уйти на карту под окном
          const buttons = Array.from(el.recoveryDialog.querySelectorAll('button'));
          const i = buttons.indexOf(document.activeElement);
          const next = e.shiftKey
            ? (i <= 0 ? buttons.length - 1 : i - 1)
            : (i === buttons.length - 1 ? 0 : i + 1);
          e.preventDefault();
          buttons[next].focus();
        }
        return;
      }
      // окно выхода — модальное: Esc оставляет карту открытой, остальные
      // горячие клавиши под ним не работают
      if (state.exitPromptOpen) {
        if (e.key === 'Escape') {
          e.preventDefault();
          answerExit('cancel');
        } else if (e.key === 'Tab') {
          // фокус не должен уйти на карту под окном
          const buttons = Array.from(el.exitDialog.querySelectorAll('button'));
          const i = buttons.indexOf(document.activeElement);
          const next = e.shiftKey
            ? (i <= 0 ? buttons.length - 1 : i - 1)
            : (i === buttons.length - 1 ? 0 : i + 1);
          e.preventDefault();
          buttons[next].focus();
        }
        return;
      }
      // окно «Мои пресеты» — модальное: Esc закрывает, остальные клавиши под
      // ним не работают (у поля имени свои Enter и стрелки)
      if (state.presetOpen) {
        if (e.key === 'Escape') {
          e.preventDefault();
          // сначала отменяем подтверждение, и только потом закрываем окно
          if (state.presetConfirmId) clearPresetConfirm();
          else closePresetDialog();
        }
        return;
      }
      // вылет «Река/Озеро» закрывается Esc, не мешая остальным горячим клавишам
      if (el.utilityFlyout.classList.contains('open') && e.key === 'Escape') {
        e.preventDefault();
        setUtilityFlyout(false);
        el.utilityTool.focus();
        return;
      }
      if (el.stampFlyout.classList.contains('open') && e.key === 'Escape') {
        e.preventDefault();
        setStampFlyout(false);
        el.stampTool.focus();
        return;
      }
      if ((state.waterFlyoutOpen || state.landFlyoutOpen) && e.key === 'Escape') {
        e.preventDefault();
        const toggle = state.landFlyoutOpen ? el.landTool : el.waterTool;
        setToolsOpen(null);
        toggle.focus();
        return;
      }
      // «Видимость» — не модальное окно: Esc только закрывает панель,
      // остальные клавиши продолжают работать с картой.
      if (state.visibilityOpen && e.key === 'Escape') {
        e.preventDefault();
        closeVisibilityPanel();
        return;
      }
      // окно настроек — модальное: под ним карта не реагирует на клавиши.
      // Запись новой привязки перехватывается раньше, в capture-фазе (bindSettings).
      if (state.settingsOpen) {
        if (e.key === 'Escape' && !state.hotkeyCapture) {
          e.preventDefault();
          closeSettings();
        }
        return;
      }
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
      // Системного меню у окна больше нет: горячие клавиши живут в таблице
      // `hotkeys.js`. Команды с Ctrl/Alt работают и во время ввода текста.
      const modHit = Hotkeys.resolve(e, { modified: true });
      if (modHit) {
        e.preventDefault();
        runHotkey(modHit.id);
        return;
      }
      // незнакомое сочетание с Ctrl/Alt не должно срабатывать как одиночная клавиша
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      // поле поиска и выпадающие списки не должны перехватываться
      // горячими клавишами карты: у select свои стрелки, буквы и Esc
      const t = e.target;
      const typing = t && (t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' ||
        (t.tagName === 'INPUT' && !['range', 'checkbox', 'radio', 'button'].includes(t.type)));
      if (typing) return;

      if (e.key === 'Escape' && state.tectonicsOpen) {
        setToolsOpen(null); el.platesEdit.focus(); e.preventDefault(); return;
      }
      if (e.key === 'Escape' && (state.geoInspect || state.geoForm) && (state.plateEdit || state.tectonicsOverview)) {
        state.geoInspect = false;
        resetGeoInteraction(); syncTectonicsSection(); e.preventDefault(); return;
      }
      if (e.key === 'Escape' && state.doc?.plateEdits?.placing) {
        state.doc.plateEdits.placing = false;
        refreshPlateControls(); syncTectonicsSection(); e.preventDefault(); return;
      }
      if (e.key === 'Escape' && state.climateOpen) {
        setToolsOpen(null); el.climateMenuToggle.focus(); e.preventDefault(); return;
      }
      if (e.key === 'Escape' && window.AF.SeasonView.closeLayer()) {
        updateHint(); drawScene(); e.preventDefault(); return;
      }
      if (e.key === 'Escape' && state.drawPicker) {
        e.preventDefault(); state.drawPicker = false; syncPanelModes(); updateHint(); drawScene(); return;
      }
      if (e.key === 'Escape' && state.areaDraw) {
        e.preventDefault(); cancelAreaDraw(); afterStroke(); drawScene(); return;
      }
      if (forestEditor?.key(e)) { e.preventDefault(); return; }

      if (e.key === 'Escape' && state.tool === 'city') {
        e.preventDefault();
        clearCityPreview();
        drawScene();
        return;
      }

      if (e.key === 'Escape' && state.tool === 'ruler' && state.ruler) {
        e.preventDefault();
        state.ruler = null;
        updateHint();
        drawScene();
        return;
      }

      if (e.code === 'Space' && !e.repeat) {
        state.spaceDown = true;
        el.stage.classList.add('pan-tool');
        e.preventDefault();
        return;
      }

      // контур болота: Esc отменяет, Enter замыкает
      if (e.key === 'Escape' && state.marshDraw) {
        e.preventDefault();
        cancelMarshDraw();
        return;
      }
      if (e.key === 'Escape' && state.riverErase) {
        e.preventDefault();
        state.riverErase = null;
        drawScene();
        return;
      }
      if (state.waterDraw && ['Escape', 'Enter', 'Backspace'].includes(e.key)) {
        e.preventDefault();
        if (e.key === 'Enter') finishWaterDraw();
        else {
          if (e.key === 'Escape') state.waterDraw = null;
          else if (!state.waterDraw.gesture) {
            state.waterDraw.pts.pop();
            if (!state.waterDraw.pts.length) state.waterDraw = null;
          }
          refreshWaterDraft();
        }
        return;
      }
      if (e.key === 'Enter' && state.marshDraw && state.marshDraw.pts.length >= 3) {
        e.preventDefault();
        finishMarshDraw();
        return;
      }
      // Backspace/Delete во время обводки убирают последнюю точку, а не фичу
      if ((e.key === 'Backspace' || e.key === 'Delete') && state.marshDraw) {
        e.preventDefault();
        if (state.marshDraw.pts.length <= 1) cancelMarshDraw();
        else {
          state.marshDraw.pts.pop();
          drawScene();
        }
        return;
      }

      // контур страны: те же клавиши, что у болота
      if (e.key === 'Escape' && state.countryDraw) {
        e.preventDefault();
        cancelCountryDraw();
        return;
      }
      if (e.key === 'Enter' && state.countryDraw && state.countryDraw.pts.length >= 3) {
        e.preventDefault();
        finishCountryDraw();
        return;
      }
      if ((e.key === 'Backspace' || e.key === 'Delete') && state.countryDraw) {
        e.preventDefault();
        if (state.countryDraw.pts.length <= 1) cancelCountryDraw();
        else {
          state.countryDraw.pts.pop();
          drawScene();
        }
        return;
      }

      if (e.key === 'Escape' && (state.region || state.regionDraw)) {
        e.preventDefault();
        cancelRegion();
        return;
      }

      if (e.key === 'Escape' && state.labelSel) {
        e.preventDefault();
        selectLabel(null);
        return;
      }

      if (state.tool === 'select' && state.citySel && ['Escape', 'Delete', 'Backspace'].includes(e.key)) {
        e.preventDefault();
        const index = state.doc.cities.findIndex(city => city.id === state.citySel);
        if (index >= 0 && e.key !== 'Escape') commitCityChange(state.doc.cities[index], index, false);
        state.citySel = null;
        syncPanelModes();
        updateHint();
        drawScene();
        return;
      }

      if (e.key === 'Escape' && state.waterSel) {
        e.preventDefault();
        selectWater(null);
        return;
      }

      if (e.key === 'Escape' && state.countrySel) {
        e.preventDefault();
        selectCountry(null);
        updateHint();
        drawScene();
        return;
      }

      // выделенный лассо материк удаляется в воду тем же Del
      if (state.tool === 'lasso' && state.region &&
        (e.key === 'Delete' || e.key === 'Backspace')) {
        e.preventDefault();
        fillRegionWithWater();
        return;
      }

      // надпись удаляется тем же Del, что и символы, но выбор у неё свой
      if (state.labelSel && (state.tool === 'select' || state.tool === 'text') &&
        (e.key === 'Delete' || e.key === 'Backspace')) {
        e.preventDefault();
        deleteLabel();
        return;
      }

      // клавиши правки надписи: двигать, поворачивать, менять размер
      if (state.labelSel && (state.tool === 'select' || state.tool === 'text')) {
        if (e.key.startsWith('Arrow')) {
          const step = e.shiftKey ? 10 : 1;
          const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
          const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
          e.preventDefault();
          beginLabelEdit();
          editSelectedLabel((l) => { l.x += dx; l.y += dy; });
          finishLabelEdit();
          return;
        }
        if (e.key.toLowerCase() === 'r') {
          e.preventDefault();
          transformLabel('rotate', e.shiftKey ? -0.0873 : 0.0873);
          finishLabelEdit();
          return;
        }
        if (e.key === '[' || e.key === ']') {
          e.preventDefault();
          transformLabel('size', e.key === ']' ? 1.08 : 1 / 1.08);
          finishLabelEdit();
          return;
        }
      }

      // вода удаляется тем же Del, что и символы, но выбор у неё свой
      if (state.waterSel && (e.key === 'Delete' || e.key === 'Backspace')) {
        e.preventDefault();
        deleteWater();
        return;
      }

      // страна удаляется тем же Del, что и вода
      if (state.countrySel && (e.key === 'Delete' || e.key === 'Backspace')) {
        e.preventDefault();
        deleteCountry();
        return;
      }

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

      // Одиночные клавиши (буквы инструментов, [ ] и т. п.) — из той же
      // таблицы. Сюда доходят только нажатия без Ctrl/Alt: сочетания уже
      // разобраны выше, а контекстные клавиши (стрелки, R у надписи, Del)
      // перехвачены раньше.
      const bareHit = Hotkeys.resolve(e, { bare: true });
      if (bareHit) {
        e.preventDefault();
        if (bareHit.id === 'tool-water') {
          if (e.repeat || heldWater) return;
          if (brushContext() === 'land' && !bareHit.combo.includes('+')) {
            if (state.drawing || state.areaDraw || state.panning) return;
            setTool('water');
            heldWater = { key: e.code || e.key, start: performance.now(), doc: state.doc };
            return;
          }
        }
        runHotkey(bareHit.id);
      }
    });

    window.addEventListener('keyup', (e) => {
      if (heldWater && heldWater.key === (e.code || e.key)) releaseWater();
      if (e.code === 'Space') {
        state.spaceDown = false;
        if (state.tool !== 'pan') el.stage.classList.remove('pan-tool');
      }
    });
  }

  /** События оболочки: закрытие, меню, открытие .wmap из проводника. */
  function bindShellEvents() {
    window.addEventListener('beforeunload', () => {
      window.api.markDirty(state.dirty);
      // не терять последнюю правку темы и оформления, даже если окно закрывают сразу
      window.api.setTheme(state.uiTheme).catch(() => {});
      if (state.lastAppearanceLoaded) window.api.setAppearance(lastAppearancePayload()).catch(() => {});
      // вид карты — настройка программы, но закрыть окно могут в первые 250 мс
      if (state.viewLoaded) window.api.setMapView(mapViewPayload()).catch(() => {});
      // инструменты: последний снимок мог ждать своей задержки
      saveToolsNow();
    });

    window.api.onMenu((action) => {
      // main перехватил закрытие окна с несохранённой картой
      if (action === 'exit-request') {
        if (confirmDraftExit(() => state.dirty ? openExitPrompt() : window.api.confirmClose())) return;
        if ($('city-editor').open) $('city-editor').addEventListener('close', openExitPrompt, { once: true });
        else openExitPrompt();
        return;
      }
      handleAction(action);
    });

    // карту открыли двойным кликом в проводнике (ассоциация .wmap)
    window.api.onOpenFile((res) => openMapFromShell(res));
  }

  /** Задать размер активной кисти и обновить её ползунок (шаг 2 px). */
  function setBrushSize(size) {
    const b = activeBrush();
    const next = clamp(Math.round(size / 2) * 2, 10, state.tool === 'height' ? 600 : 700);
    if (next === b.size) return;
    b.size = next;
    if (state.tool === 'river-erase') {
      el.riverEraseSize.value = String(b.size);
      el.riverEraseSizeVal.textContent = b.size + ' px';
    } else if (state.tool === 'height') {
      el.heightSize.value = String(b.size);
      el.heightSizeVal.textContent = b.size + ' px';
    } else if (state.tool === 'lake') {
      el.lakeSize.value = String(b.size);
      el.lakeSizeVal.textContent = String(b.size) + ' px';
    } else {
      el.brushSize.value = String(b.size);
      el.sizeVal.textContent = String(b.size) + ' px';
    }
    drawScene();
    // колесо и [ ] меняют размер без pointerup — сохраняем здесь
    maybeSaveTools();
  }

  function adjustBrush(delta) {
    setBrushSize(activeBrush().size + delta);
  }

  /** [ ] меняют то, что сейчас важно: размер кисти, штампа или выбранных символов. */
  function adjustSize(delta) {
    if (state.tool === 'river' ||
      (state.tool === 'select' && state.waterSel && state.waterSel.kind === 'river')) {
      setWaterWidth(state.waterWidth + (delta > 0 ? 1 : -1), true);
      return;
    }
    if (state.tool === 'select' && state.labelSel) {
      beginLabelEdit();
      transformLabel('size', 1 + delta / 100);
      finishLabelEdit();
      return;
    }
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

  // В историю черновика попадают векторы. Рассчитанные цепочки островов
  // доступны по ссылке до первой правки их источника.
  function startPlateDraft(doc) {
    if (doc.world.params?.sketch) return;
    const crust = doc.world.params?.crust;
    doc.plateDraftHotspots = (doc.plateDraftHotspots || []).map(h => ({ ...h }));
    doc.plateEdits = {
      mode: 'plate', index: 0, pair: '', placing: false,
      ...geoSnapshot(doc), volcanoSource: null,
      handShapes: (crust?.handShapes || []).map(c => ({ ...c })),
      boundaryOverrides: { ...crust?.boundaryOverrides },
      undo: [], redo: [], revision: 0
    };
    doc.plateEdits.last = plateSnapshot(doc);
    doc.plateEdits.initial = doc.plateEdits.last;
  }

  function plateSnapshot(doc) {
    const edit = doc.plateEdits;
    return {
      plates: state.plateDraft.map(p => ({ ...p })), sel: state.plateSel,
      ...geoSnapshot(edit), volcanoSource: edit.volcanoSource,
      hotspots: doc.plateDraftHotspots.slice(),
      handShapes: edit.handShapes.slice(), boundaryOverrides: { ...edit.boundaryOverrides },
      mode: edit.mode, index: edit.index, pair: edit.pair
    };
  }

  function invalidatePlatePreview() {
    const edit = state.doc?.plateEdits;
    if (edit) edit.revision++;
    state.platePreviewDirty = true;
    if (state.platePreviewShown) {
      const canvas = el.platePreviewCanvas;
      canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
      state.platePreviewShown = false;
    }
  }

  function finishPlateChange() {
    const doc = state.doc, edit = doc?.plateEdits;
    if (!edit) return;
    const next = plateSnapshot(doc);
    if (sameJson(edit.last, next)) return;
    edit.undo.push(edit.last);
    if (edit.undo.length > 40) edit.undo.shift();
    edit.redo.length = 0;
    edit.last = next;
    $('plate-undo').disabled = false;
    $('plate-redo').disabled = true;
    syncDraftAction();
  }

  function plateHistory(back) {
    const doc = state.doc, edit = doc.plateEdits;
    if (state.generating || state.plateDrag) return;
    const saved = (back ? edit.undo : edit.redo).pop();
    if (!saved) return;
    (back ? edit.redo : edit.undo).push(plateSnapshot(doc));
    state.plateDraft = doc.plateDraft = saved.plates.map(p => ({ ...p }));
    state.plateSel = doc.plateSel = saved.sel;
    doc.plateDraftHotspots = saved.hotspots.slice();
    Object.assign(edit, { ...geoSnapshot(saved), volcanoSource: saved.volcanoSource,
      mode: saved.mode, index: saved.index, pair: saved.pair, handShapes: saved.handShapes.slice(),
      boundaryOverrides: { ...saved.boundaryOverrides }, placing: false, last: saved });
    invalidatePlatePreview();
    state.tectonicsSelections[saved.mode] = saved.index;
    switchTectonics(saved.mode, state.plateEdit && saved.mode !== 'overview');
  }

  function plateInputs(doc, sx = 1, sy = 1) {
    const edit = doc.plateEdits;
    const crust = {};
    if (edit.handShapes.length) crust.handShapes = edit.handShapes.map(c =>
      ({ ...c, x: c.x * sx, y: c.y * sy, r: c.r * Math.min(sx, sy) }));
    if (Object.keys(edit.boundaryOverrides).length) crust.boundaryOverrides = { ...edit.boundaryOverrides };
    const hotspotData = doc.plateDraftHotspots.map(({ x, y, strength, source }) =>
      ({ x: x * sx, y: y * sy, strength, source }));
    return { crust, hotspotData };
  }

  function plateItems(doc) {
    return doc.plateEdits.mode === 'crust' ? doc.plateEdits.handShapes : doc.plateDraftHotspots;
  }

  function refreshPlateControls(changed = false) {
    if (changed) {
      invalidatePlatePreview();
      finishPlateChange();
    }
    syncPlatePanel();
    updateHint();
    drawScene();
  }

  function syncPlateObjects(doc, full) {
    const edit = doc.plateEdits;
    const mode = edit?.mode || 'plate';
    $('plate-authoring').hidden = !edit;
    $('plate-cores').hidden = mode !== 'plate';
    $('plate-objects').hidden = !['hotspot', 'crust', 'boundary'].includes(mode);
    $('volcano-controls').hidden = mode !== 'volcano';
    el.stage.classList.toggle('plate-place', !!edit?.placing);
    if (!edit) return;
    $('plate-undo').disabled = !edit.undo.length;
    $('plate-redo').disabled = !edit.redo.length;
    const boundary = mode === 'boundary', crust = mode === 'crust';
    if (mode === 'volcano' || mode === 'events') {
      el.plateHelp.textContent = mode === 'events' ? T('Выберите запись или добавьте событие.')
        : edit.placing ? T('Нажмите на карту, чтобы добавить объект. Esc — отмена.')
        : T('Выберите вулкан или перетащите его центр на карте.');
    }
    if (!$('plate-objects').hidden) {
      const list = $('plate-object');
      const items = plateItems(doc);
      if (full) {
        const options = [];
        if (boundary) {
          const plates = state.plateDraft;
          const geom = AF.PlateGeom;
          const cells = geom.cells(plates, doc.w, doc.h, doc.world.seed, 2, edit.boundaryOverrides);
          for (let i = 0; i < plates.length; i++) for (let j = i + 1; j < plates.length; j++) {
            if (!geom.sharedEdge(cells[i], cells[j])) continue;
            const key = geom.boundaryKey(plates, i, j);
            const ids = JSON.parse(key).map(id => plates.findIndex(p => p.id === id) + 1);
            options.push(new Option(ids.join(' ↔ '), key));
          }
          if (!options.some(o => o.value === edit.pair)) edit.pair = options[0]?.value || '';
        } else {
          edit.index = clamp(edit.index, 0, Math.max(0, items.length - 1));
          items.forEach((p, i) => options.push(new Option(crust
            ? T('Участок {n}', { n: i + 1 }) : T('Точка {n}', { n: i + 1 }), i)));
        }
        list.replaceChildren(...options);
        list.value = boundary ? edit.pair : String(edit.index);
      }
      const item = items[edit.index];
      list.disabled = !list.length;
      $('plate-object-label').textContent = boundary ? T('Соседние плиты') : crust ? T('Участок коры') : T('Горячая точка');
      $('plate-place').hidden = boundary;
      $('plate-place').textContent = edit.placing ? T('Отмена') : T('Добавить');
      $('plate-remove').textContent = boundary ? T('Сбросить изгиб') : T('Удалить');
      $('plate-remove').disabled = boundary ? !edit.boundaryOverrides[edit.pair] : !item;
      $('plate-crust-kind').hidden = !crust;
      $('plate-crust-land').disabled = !item;
      $('plate-crust-land').checked = !!item?.continental;
      const range = $('plate-value');
      const value = boundary ? Math.round((edit.boundaryOverrides[edit.pair] || 0) * 100)
        : crust ? item?.r ?? 1 : item?.strength ?? 1;
      Object.assign(range, { min: boundary ? -100 : crust ? 1 : 0.2,
        max: boundary ? 100 : crust ? Math.ceil(Math.min(doc.w, doc.h) / 2) : 2,
        step: boundary || crust ? 1 : 0.05, value, disabled: list.disabled });
      $('plate-value-label').textContent = boundary ? T('Изгиб') : crust ? T('Радиус') : T('Сила');
      $('plate-value-text').textContent = list.disabled ? '—' : boundary ? value + '%' : crust ? value + ' px' : value.toFixed(2);
      el.plateHelp.textContent = edit.placing ? T('Нажмите на карту, чтобы добавить объект. Esc — отмена.')
        : boundary ? T('Выберите границу на карте. Ползунок смещает её к первой или второй плите.')
        : T('Перетаскивайте центр на карте. Чтобы создать новый, нажмите «Добавить».');
      el.plateNote.textContent = crust ? T('При наложении действует последний добавленный участок. Кора влияет на процессы вдоль границ.')
        : boundary ? T('Стыки плит закреплены. Изгиб ограничен расстоянием до соседних границ.')
        : T('Сила задаёт размер островов и расстояние между ними. Цепочка зависит от движения плиты.');
    }
    // Выбор в списке или на карте сам по себе не создаёт шага истории.
    Object.assign(edit.last, { mode, index: edit.index, pair: edit.pair, sel: state.plateSel, volcanoSource: edit.volcanoSource });
    syncDraftAction();
  }

  function changePlateItem(patch) {
    const doc = state.doc, edit = doc.plateEdits;
    const items = plateItems(doc), p = items[edit.index];
    if (!p) return;
    if (edit.mode === 'hotspot') {
      // Прошлые извержения остаются на месте, идентификатор источника сохраняется.
      items[edit.index] = { x: p.x, y: p.y, strength: p.strength ?? 1,
        source: p.source || 'hotspot/' + p.x + '/' + p.y, ...patch };
    } else items[edit.index] = { ...p, ...patch };
  }

  function plateObjectDown(pos, e) {
    const doc = state.doc, edit = doc.plateEdits;
    if (pos.x < 0 || pos.y < 0 || pos.x >= doc.w || pos.y >= doc.h) return;
    if (edit.mode === 'volcano') return volcanoDown(pos, e);
    const hit = 12 / state.view.zoom;
    if (edit.mode === 'boundary') {
      const zone = AF.Tectonics.pickGeology({ data: geologyOverlay().data, zones: true }, pos, hit);
      if (zone) edit.pair = AF.PlateGeom.boundaryKey(state.plateDraft, zone.a, zone.b);
      refreshPlateControls();
      return;
    }
    const items = plateItems(doc);
    if (edit.placing) {
      const x = Math.floor(pos.x), y = Math.floor(pos.y);
      items.push(edit.mode === 'crust'
        ? { x, y, r: Math.max(1, Math.round(Math.min(doc.w, doc.h) / 10)), continental: true }
        : { x, y, strength: 1, source: 'hotspot/' + crypto.randomUUID() });
      edit.index = items.length - 1;
      edit.placing = false;
      refreshPlateControls(true);
      return;
    }
    let best = hit, index = -1;
    items.forEach((p, i) => {
      const d = Math.hypot(p.x - pos.x, p.y - pos.y);
      if (d <= best) { best = d; index = i; }
    });
    if (index < 0) return;
    edit.index = index;
    state.plateDrag = { mode: 'object', dx: items[index].x - pos.x, dy: items[index].y - pos.y };
    try { el.canvas.setPointerCapture(e.pointerId); } catch { /* синтетическое событие */ }
    refreshPlateControls();
  }

  function bindPlateObjects() {
    $('plate-undo').onclick = undo;
    $('plate-redo').onclick = redo;
    $('plate-object').onchange = () => {
      const edit = state.doc.plateEdits;
      if (edit.mode === 'boundary') edit.pair = $('plate-object').value;
      else edit.index = Number($('plate-object').value);
      edit.placing = false;
      refreshPlateControls();
    };
    $('plate-place').onclick = () => {
      const edit = state.doc.plateEdits;
      state.geoInspect = false;
      edit.placing = !edit.placing;
      refreshPlateControls();
      syncTectonicsSection();
    };
    $('plate-remove').onclick = () => {
      const edit = state.doc.plateEdits;
      if (edit.mode === 'boundary') delete edit.boundaryOverrides[edit.pair];
      else plateItems(state.doc).splice(edit.index, 1);
      edit.placing = false;
      refreshPlateControls(true);
    };
    $('plate-crust-land').onchange = () => {
      changePlateItem({ continental: $('plate-crust-land').checked });
      refreshPlateControls(true);
    };
    $('plate-value').oninput = () => {
      const edit = state.doc.plateEdits;
      const value = Number($('plate-value').value);
      if (edit.mode === 'boundary') {
        if (value) edit.boundaryOverrides[edit.pair] = value / 100;
        else delete edit.boundaryOverrides[edit.pair];
      } else changePlateItem(edit.mode === 'crust' ? { r: value } : { strength: value });
      invalidatePlatePreview();
      syncPlateObjects(state.doc, false);
      drawScene();
    };
    for (const slider of [el.plateSpeed, el.plateAngle, $('plate-value')]) {
      slider.addEventListener('change', finishPlateChange);
    }
  }

  async function previewPlates() {
    const doc = state.doc;
    const draft = state.plateDraft;
    if (!doc || !draft || doc.world?.params?.sketch || state.platePreviewBusy || state.generating) return;
    state.platePreviewBusy = true;
    const btn = el.platePreviewBtn;
    const oldLabel = btn.textContent;
    btn.disabled = true;
    btn.textContent = T('Считаем…');
    try {
      // Низкое разрешение: это именно черновой предпросмотр, а не финальная
      // маска. Ширина 360 px достаточно, чтобы увидеть, куда едут материки.
      const pw = 360;
      const ph = Math.max(160, Math.min(480, Math.round((pw * doc.h) / doc.w)));
      const layout = AF.PlateGeom.scaleLayout(draft, [], pw / doc.w, ph / doc.h);
      const revision = doc.plateEdits.revision;
      const params = Object.assign({}, doc.world.params, {
        plates: draft.length,
        tectonicVersion: AF.Tectonics.VERSION,
        plateData: layout.plates,
        ...plateInputs(doc, pw / doc.w, ph / doc.h),
        rivers: 0
      });
      const world = await WorldGen.generate(
        { w: pw, h: ph, seed: doc.world.seed, ...params },
        () => {}
      );

      const canvas = el.platePreviewCanvas;
      if (state.doc !== doc || state.plateDraft !== draft || doc.plateEdits?.revision !== revision) return;
      const ctx = canvas.getContext('2d');
      const off = document.createElement('canvas');
      off.width = pw;
      off.height = ph;
      const octx = off.getContext('2d');
      const img = octx.createImageData(pw, ph);
      const land = (doc.colors && doc.colors.landMid) || [216, 201, 163];
      const sea = (doc.colors && doc.colors.seaDeep) || [63, 143, 216];
      // Берег в миниатюре приблизительный, ось долины берём в координатах
      // окончательного листа: изгиб границы зависит от его размера.
      const relief = worldTectonics(doc) ? AF.Tectonics.build({
        w: doc.w, h: doc.h, seed: doc.world.seed, plates: draft, tectonicVersion: params.tectonicVersion,
        crust: state.geoLayer?.plan?.crust ?? draftTectonics(doc, draft).crust
      }) : null;
      for (let i = 0; i < pw * ph; i++) {
        const isLand = world.mask[i] > 127;
        const c = isLand ? land : sea;
        const j = i * 4;
        let shade = 1;
        if (isLand && relief) {
          const gx = Math.floor((i % pw + 0.5) * doc.w / (pw * relief.cell));
          const gy = Math.floor((Math.floor(i / pw) + 0.5) * doc.h / (ph * relief.cell));
          const k = gy * relief.gw + gx;
          shade += 0.55 * relief.uplift[k] - Math.max(relief.riftDepth?.[k] || 0,
            relief.forelandDepth?.[k] || 0, relief.transformDepth?.[k] || 0);
        }
        img.data[j] = c[0] * shade;
        img.data[j + 1] = c[1] * shade;
        img.data[j + 2] = c[2] * shade;
        img.data[j + 3] = 255;
      }
      octx.putImageData(img, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(off, 0, 0, canvas.width, canvas.height);
      state.platePreviewDirty = false;
      state.platePreviewShown = true;
      btn.textContent = T('Обновить предпросмотр');
    } catch (err) {
      console.warn('Предпросмотр плит не удался:', err);
      btn.textContent = oldLabel;
      alert(T('Предпросмотр не удался:') + ' ' + err.message);
    } finally {
      state.platePreviewBusy = false;
      btn.disabled = false;
      btn.textContent = state.platePreviewShown ? T('Обновить предпросмотр') : T('Предпросмотр суши');
    }
  }

  // ------------------------------------------------------------ плиты
  // Плиты правятся в черновике: doc.world.plates не меняется, пока человек
  // не нажмёт «Пересобрать мир». Оверлей рисует именно черновик.

  function plateSpeed(p) {
    return Math.hypot(p.vx, p.vy);
  }

  function plateAngleDeg(p) {
    return Math.round((Math.atan2(p.vy, p.vx) * 180) / Math.PI);
  }

  function syncPlatePanel(full = true) {
    if (!el.plateList) return;
    const draft = state.plateDraft;
    if (!draft) {
      el.plateList.innerHTML = '';
      el.plateCount.textContent = '—';
      return;
    }
    const sketch = !!state.doc?.world?.params?.sketch;
    const localCrust = !sketch && !state.chunkProject && (state.plateEdit || state.doc?.world?.params?.tectonicVersion >= 5);
    const role = p => localCrust
      ? T(p.c ? 'ядро суши' : 'без ядра суши') : T(p.c ? 'контин.' : 'океан.');
    const roleLabel = el.plateContinental.nextElementSibling;
    roleLabel.dataset.i18n = localCrust ? 'Размещать материки на плите' : 'Континентальная плита';
    roleLabel.textContent = T(roleLabel.dataset.i18n);
    el.plateHelp.textContent = sketch
      ? T('Черновые плиты показаны поверх берега. Тяните ядро или конец стрелки, чтобы изменить раскладку.')
      : T('Тяните ядро и конец стрелки. Суша пересоберётся по кнопке; до неё видно только границы и черновой предпросмотр.');
    el.platePreviewBox.hidden = sketch;
    el.plateApply.textContent = sketch ? T('Применить плиты') : T('Пересобрать мир');
    el.plateCount.textContent = String(draft.length);
    if (full) {
      el.plateList.innerHTML = draft.map((p, i) => {
        const active = i === state.plateSel ? ' active' : '';
        const cont = p.c ? ' is-cont' : '';
        return `<button type="button" class="plate-row${active}${cont}" data-plate="${i}">` +
          `<span class="plate-dot" aria-hidden="true"></span>` +
          `<span>${T('Плита {n}', { n: i + 1 })}</span>` +
          `<small>${role(p)} · ${plateSpeed(p).toFixed(2)}</small>` +
          `</button>`;
      }).join('');
    } else {
      // При перетаскивании не перестраиваем список: иначе он прыгает вверх.
      const row = el.plateList.querySelector(`[data-plate="${state.plateSel}"] small`);
      const p = draft[state.plateSel];
      if (row && p) row.textContent = `${role(p)} · ${plateSpeed(p).toFixed(2)}`;
    }

    const p = draft[state.plateSel];
    const has = !!p;
    const speed = has ? plateSpeed(p) : 1;
    const deg = has ? plateAngleDeg(p) : 0;
    el.plateContinental.disabled = !has;
    el.plateSpeed.disabled = !has;
    el.plateAngle.disabled = !has;
    el.plateDelete.disabled = !has || draft.length <= 3;
    el.plateContinental.checked = has && !!p.c;
    el.plateSpeed.value = String(Math.max(0.05, Math.min(2.5, speed)));
    el.plateAngle.value = String(deg);
    el.plateSpeedVal.textContent = has ? speed.toFixed(2) : '—';
    el.plateAngleVal.textContent = has ? `${deg}°` : '—';
    if (el.platePreviewBtn && !state.platePreviewBusy) {
      el.platePreviewBtn.textContent = state.platePreviewShown ? T('Обновить предпросмотр') : T('Предпросмотр суши');
    }
    if (has) {
      el.plateNote.textContent =
        (localCrust ? T('Тип коры вдоль границы зависит от положения материков.') :
          T('Плита {n}: {kind}.', { n: state.plateSel + 1, kind: T(p.c ? 'континентальная' : 'океаническая') })) + ' ' +
        (sketch ? T('При применении пересчитаются рельеф, климат и реки. Берег и озёра сохранятся.') :
          T('Пересборку мира можно отменить одним шагом.'));
    } else {
      el.plateNote.textContent = T('Выберите плиту в списке или на карте.');
    }
    syncPlateObjects(state.doc, full);
  }

  function selectPlate(index) {
    if (!state.plateDraft || index < 0 || index >= state.plateDraft.length) return;
    state.plateSel = index;
    if (state.doc) state.doc.plateSel = index;
    syncPlatePanel();
    const row = el.plateList && el.plateList.querySelector(`[data-plate="${index}"]`);
    if (row && row.scrollIntoView) row.scrollIntoView({ block: 'nearest' });
    updateHint();
    drawScene();
  }

  function draftTectonics(doc, plates) {
    const inputs = plateInputs(doc);
    const opts = { ...doc.world.params, w: doc.w, h: doc.h, seed: doc.world.seed,
      plates: plates.length, plateData: plates, ...inputs, rivers: 0 };
    // На старой карте при повороте плиты до обновления показываем её сохранённый след.
    if ((doc.world.params.tectonicVersion ?? 1) < 6 && !inputs.crust.handShapes &&
        !inputs.crust.boundaryOverrides && !inputs.hotspotData.some(p => p.source)) {
      return { crust: WorldGen.planCrust(opts), hotspots: doc.plateDraftHotspots };
    }
    return WorldGen.planTectonics(opts);
  }

  function geoSnapshot(source) {
    return { geologicEvents: source.geologicEvents || [], volcanoAssets: source.volcanoAssets || {},
      volcanoEdits: source.volcanoEdits || {} };
  }

  function needsPlateRebuild(edit) {
    const initial = edit.initial;
    return !sameJson(initial.plates, state.plateDraft) || !sameJson(initial.hotspots, state.doc.plateDraftHotspots) ||
      !sameJson(initial.handShapes, edit.handShapes) || !sameJson(initial.boundaryOverrides, edit.boundaryOverrides);
  }

  function syncDraftAction() {
    const doc = state.doc, edit = doc?.plateEdits;
    if (!edit) return;
    const structural = needsPlateRebuild(edit);
    const local = !sameJson(geoSnapshot(doc), geoSnapshot(edit));
    const modified = structural || local || !!state.geoForm || !!edit.form;
    if (!!edit.modified !== modified) {
      edit.modified = modified;
      window.api.markDirty(state.dirty || modified);
    }
    const rebuild = structural || !local;
    $('tectonics-draft').hidden = !modified;
    el.plateApply.disabled = !!state.geoForm || (!modified && ['events', 'volcano'].includes(edit.mode));
    el.plateApply.textContent = edit.form ? T('Продолжить запись события') : rebuild ? T('Пересобрать мир') : T('Применить');
    el.platePreviewBox.hidden = !rebuild || ['volcano', 'events'].includes(edit.mode);
  }

  function confirmDraftExit(proceed) {
    const edit = state.doc?.plateEdits;
    if (!edit?.modified && !state.geoForm) return false;
    if (state.generating) return true;
    setToolsOpen(null);
    appConfirm(T('Выйти из тектоники и удалить неприменённые правки всех разделов?')).then(ok => {
      if (!ok || !edit || state.doc?.plateEdits !== edit) return;
      closeTectonicsOverview();
      proceed();
    });
    return true;
  }

  function readVolcanoEdits(raw, doc) {
    const edits = {};
    for (const [source, value] of Object.entries(raw || {})) {
      if (!/^(arc|hotspot|manual)\//.test(source) || !value || typeof value !== 'object') continue;
      if (value.removed) {
        if (!source.startsWith('manual/')) edits[source] = { removed: true };
        continue;
      }
      const v = {};
      if (Number.isFinite(value.x) && Number.isFinite(value.y)) {
        v.x = clamp(value.x, 0, doc.w - 1);
        v.y = clamp(value.y, 0, doc.h - 1);
      } else if (source.startsWith('manual/')) continue;
      if (Number.isFinite(value.radius)) v.radius = clamp(value.radius, 4, 100);
      if (typeof value.name === 'string') v.name = value.name.slice(0, 80);
      if (typeof value.active === 'boolean') v.active = value.active;
      edits[source] = v;
    }
    return edits;
  }

  function syncVolcanoControls() {
    const doc = state.doc, edit = doc.plateEdits;
    const list = $('volcano-choice'), items = geologyOverlay().data.volcanoes;
    const v = items.find(p => p.source === edit.volcanoSource) || items[0];
    edit.volcanoSource = v?.source ?? null;
    edit.last.volcanoSource = edit.volcanoSource;
    list.replaceChildren(...items.map((p, i) => new Option(p.name || T('Вулкан {n}', { n: i + 1 }), p.source)));
    list.value = v?.source || '';
    for (const id of ['volcano-choice', 'volcano-remove', 'volcano-name', 'volcano-active', 'volcano-radius']) $(id).disabled = !v;
    $('volcano-name').value = v?.name || '';
    $('volcano-active').checked = !!v && v.active !== false;
    $('volcano-radius').value = v?.radius ?? AF.Volcanoes.radius(doc, v);
    $('volcano-radius-text').textContent = v ? $('volcano-radius').value + ' px' : '—';
    $('volcano-add').textContent = edit.placing ? T('Отмена') : T('Добавить');
    if (!state.geoInspect) state.geoSelection = v || null;
  }

  function updateVolcano(patch, finish = true) {
    const edit = state.doc.plateEdits, source = edit.volcanoSource;
    if (!source) return;
    edit.volcanoEdits = { ...edit.volcanoEdits, [source]: { ...edit.volcanoEdits[source], ...patch } };
    state.geoSelection = geologyOverlay().data.volcanoes.find(v => v.source === source);
    if (finish) {
      finishPlateChange();
      syncVolcanoControls();
      syncGeoCard();
    }
    drawScene();
  }

  function volcanoDown(pos, event) {
    const doc = state.doc, edit = doc.plateEdits;
    if (edit.placing) {
      edit.volcanoSource = 'manual/' + crypto.randomUUID();
      edit.placing = false;
      updateVolcano({ x: Math.floor(pos.x), y: Math.floor(pos.y), radius: Math.round(clamp(Math.min(doc.w, doc.h) * .015, 4, 100)),
        active: true, name: '' });
      refreshPlateControls();
      return;
    }
    const layer = geologyOverlay();
    const item = AF.Tectonics.pickGeology({ ...layer, zones: false }, pos, 12 / state.view.zoom);
    if (!item) return;
    if (item.age) {
      state.geoSelection = item;
      syncGeoCard();
      drawScene();
      return;
    }
    edit.volcanoSource = item.source;
    state.plateDrag = { mode: 'volcano', dx: item.x - pos.x, dy: item.y - pos.y };
    try { el.canvas.setPointerCapture(event.pointerId); } catch { /* синтетическое событие */ }
    syncVolcanoControls();
    syncGeoCard();
    drawScene();
  }

  function bindVolcanoEditor() {
    $('volcano-choice').onchange = () => {
      const edit = state.doc.plateEdits;
      edit.volcanoSource = $('volcano-choice').value;
      edit.placing = false;
      state.geoInspect = false;
      refreshPlateControls();
      syncTectonicsSection();
      drawScene();
    };
    $('volcano-add').onclick = () => {
      const edit = state.doc.plateEdits;
      state.geoInspect = false;
      edit.placing = !edit.placing;
      syncVolcanoControls();
      refreshPlateControls();
      syncTectonicsSection();
    };
    $('volcano-remove').onclick = () => {
      const edit = state.doc.plateEdits, source = edit.volcanoSource;
      if (!source) return;
      edit.volcanoEdits = { ...edit.volcanoEdits };
      if (source.startsWith('manual/')) delete edit.volcanoEdits[source];
      else edit.volcanoEdits[source] = { removed: true };
      edit.volcanoAssets = { ...edit.volcanoAssets };
      delete edit.volcanoAssets[source];
      edit.placing = false;
      finishPlateChange();
      syncVolcanoControls();
      syncGeoCard();
      refreshPlateControls();
    };
    $('volcano-name').onchange = () => updateVolcano({ name: $('volcano-name').value.trim() });
    $('volcano-active').onchange = () => updateVolcano({ active: $('volcano-active').checked });
    $('volcano-radius').oninput = () => {
      $('volcano-radius-text').textContent = $('volcano-radius').value + ' px';
      updateVolcano({ radius: Number($('volcano-radius').value) }, false);
    };
    $('volcano-radius').onchange = finishPlateChange;
  }

  function geologyOverlay() {
    const doc = state.doc, plates = state.plateDraft;
    if (!doc || !plates?.length) return null;
    const edit = doc.plateEdits, section = state.tectonicsSection;
    const seed = doc.world?.seed || doc.seed || 1;
    const hotspots = doc.plateDraftHotspots ?? doc.world?.hotspots ?? [];
    const key = edit?.revision ?? (doc.plateDraft ? JSON.stringify(plates) : 'overview');
    const geo = edit || doc, cached = state.geoLayer;
    const reusePlan = cached?.draft === plates && cached.key === key;
    if (!reusePlan || cached.events !== geo.geologicEvents || cached.assets !== geo.volcanoAssets || cached.changes !== geo.volcanoEdits) {
      // Журнал и оформление вулканов не меняют модель старой карты.
      const rebuild = reusePlan ? cached.rebuild : edit && needsPlateRebuild(edit);
      const version = rebuild ? AF.Tectonics.VERSION : doc.world?.params?.tectonicVersion ?? 1;
      const plan = reusePlan ? cached.plan : rebuild ? draftTectonics(doc, plates) : { crust: doc.world?.params?.crust, hotspots };
      const data = AF.Tectonics.geology(plates, doc.w, doc.h, seed, plan.hotspots, !!rebuild || !!doc.world?.params?.sketch && state.plateEdit, version,
        geo.geologicEvents, geo.volcanoAssets, plan.crust, geo.volcanoEdits);
      state.geoLayer = { key, draft: plates, rebuild, events: geo.geologicEvents, assets: geo.volcanoAssets, changes: geo.volcanoEdits, data, plan };
      if (edit) state.geoLayer.preview = { data, ...geoSnapshot(edit) };
    }
    const pickingVolcano = state.geoForm === 'new' && $('geo-kind').value === 'eruption';
    const overview = section === 'overview', data = state.geoLayer.data;
    // Положение источника островной цепочки независимо от ручного положения конуса.
    const layerData = section === 'hotspot' ? { ...data, volcanoes: hotspots.map((p, chain) =>
      ({ x: p.x, y: p.y, chain, hotspot: true, strength: p.strength })) } : data;
    return { data: layerData, section, crust: state.geoLayer.plan.crust, plates,
      preview: ['volcano', 'events', 'overview'].includes(section) ? state.geoLayer.preview : null,
      placing: edit?.placing && state.pointer.inside ? state.view.screenToWorld(state.pointer.x, state.pointer.y) : null,
      zones: overview ? $('geo-zones').checked : ['boundary', 'events'].includes(section),
      volcanoes: overview ? $('geo-volcanoes').checked : ['volcano', 'hotspot'].includes(section) || pickingVolcano,
      selected: section === 'hotspot' && state.plateEdit && !state.geoInspect ? layerData.volcanoes[edit.index] : state.geoSelection,
      events: overview || section === 'events' ? geo.geologicEvents || [] : [],
      point: state.geoPoint || state.geoProbe };
  }

  function pickGeologicPoint(pos) {
    const doc = state.doc;
    if (pos.x < 0 || pos.y < 0 || pos.x >= doc.w || pos.y >= doc.h) return;
    state.geoPoint = { x: Math.round(pos.x * 10) / 10, y: Math.round(pos.y * 10) / 10 };
    if ($('geo-kind').value === 'eruption') {
      state.geoPoint = null;
      let nearest = 12 / state.view.zoom;
      for (const v of geologyOverlay().data.volcanoes) {
        const distance = Math.hypot(v.x - pos.x, v.y - pos.y);
        if (distance <= nearest) {
          nearest = distance;
          state.geoPoint = { x: v.x, y: v.y, source: v.source };
        }
      }
    }
    syncGeologicEvents();
    drawScene();
  }

  function inspectGeology(pos) {
    const doc = state.doc;
    if (pos.x < 0 || pos.y < 0 || pos.x >= doc.w || pos.y >= doc.h) return;
    const radius = 9 / state.view.zoom;
    const layer = geologyOverlay();
    state.geoProbe = pos;
    state.geoSelection = AF.Tectonics.pickGeology(layer, pos, radius, geologyLandAt(pos));
    state.geoNearby = layer.events.filter(e => Math.hypot(e.x - pos.x, e.y - pos.y) <= radius);
    if (state.geoNearby.length === 1 && state.plateEdit && !state.geoInspect && layer.section === 'events')
      openGeoForm(state.geoNearby[0].kind, state.geoNearby[0]);
    else closeGeoForm();
  }

  function closeGeoForm() {
    state.geoForm = null;
    state.geoEditing = null;
    state.geoPoint = null;
    el.stage.classList.toggle('tectonics-pick', state.geoInspect);
    syncDraftAction();
    syncGeologicEvents();
    drawScene();
  }

  function geologyLandAt(pos) {
    const doc = state.doc;
    return pos.x >= 0 && pos.y >= 0 && pos.x < doc.w && pos.y < doc.h &&
      (doc.mask ? doc.mask[Math.floor(pos.y) * doc.w + Math.floor(pos.x)] : doc.sample(pos.x, pos.y)) > 127;
  }

  function resetGeoInteraction() {
    state.geoProbe = null;
    state.geoNearby = [];
    state.geoSelection = null;
    closeGeoForm();
  }

  function openGeoForm(kind, event = null, point = null) {
    if (!state.plateEdit || !state.doc.plateEdits || state.chunkProject) return;
    if (state.tectonicsSection !== 'events') switchTectonics('events', true);
    state.geoInspect = false;
    state.geoProbe = null;
    $('tectonics-inspect').setAttribute('aria-pressed', 'false');
    el.stage.classList.toggle('tectonics-pick', !event);
    state.geoForm = event ? 'edit' : 'new';
    state.geoEditing = event;
    const pos = event || point;
    state.geoPoint = pos ? { x: pos.x, y: pos.y } : null;
    if (pos?.source) state.geoPoint.source = pos.source;
    $('geo-kind').value = kind;
    $('geo-date').value = event?.date || '';
    $('geo-note').value = event?.note || '';
    const directions = [T('Север'), T('Северо-восток'), T('Восток'), T('Юго-восток'),
      T('Юг'), T('Юго-запад'), T('Запад'), T('Северо-запад')];
    for (const effect of ['ash', 'lava']) {
      const select = $('geo-' + effect);
      select.replaceChildren(new Option(T('Без следа'), ''),
        ...directions.map((label, i) => new Option(label, String(i))));
      select.value = event ? String(event.effects?.[effect] ?? '') : effect === 'ash' ? '2' : '4';
    }
    $('geo-history').open = true;
    syncDraftAction();
    syncGeologicEvents();
    drawScene();
  }

  function commitGeoEvents(before, after) {
    if (!state.plateEdit || !state.doc.plateEdits) return;
    state.doc.plateEdits.geologicEvents = after;
    finishPlateChange();
    resetGeoInteraction();
  }

  function geoButton(text, action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn btn-ghost btn-wide';
    button.textContent = text;
    button.addEventListener('click', action);
    return button;
  }

  function geoEventButton(e) {
    const text = [e.kind === 'quake' ? T('Землетрясение') : T('Извержение'), e.date,
      `(${Math.round(e.x)}, ${Math.round(e.y)})`, e.note].filter(Boolean).join(' · ');
    return geoButton(text, () => {
      state.view.cx = e.x;
      state.view.cy = e.y;
      state.geoNearby = [];
      state.geoSelection = null;
      if (state.plateEdit && !state.geoInspect) openGeoForm(e.kind, e);
      else {
        state.geoProbe = e;
        state.geoNearby = [e];
        closeGeoForm();
      }
    });
  }

  function applyVolcanoAsset(doc, source, rel) {
    const assets = { ...doc.volcanoAssets };
    if (rel) assets[source] = rel;
    else delete assets[source];
    doc.volcanoAssets = assets;
    pinMapAssets();
    state.view.resetTiles();
    if (state.tectonicsOverview) syncGeoCard();
    drawScene();
  }

  function changeVolcanoAsset(doc, source, rel) {
    const edit = doc.plateEdits;
    if (state.doc !== doc || !edit || !state.plateEdit || edit.volcanoAssets[source] === rel) return;
    edit.volcanoAssets = { ...edit.volcanoAssets };
    if (rel) edit.volcanoAssets[source] = rel;
    else delete edit.volcanoAssets[source];
    finishPlateChange();
    syncGeoCard();
    drawScene();
  }

  function syncGeoCard() {
    const card = $('geo-card');
    const item = state.geoSelection;
    const lines = [];
    card.replaceChildren();
    if (state.geoProbe) {
      const doc = state.doc, layer = geologyOverlay();
      const info = AF.Tectonics.inspect(layer.plates, doc.w, doc.h, doc.world.seed || doc.seed || 1,
        layer.crust, layer.data, state.geoProbe);
      const p = layer.plates[info.index];
      lines.push(T('Плита {n}', { n: info.index + 1 }) + ' · ' +
        (info.continental ? T('Континентальная кора') : T('Океаническая кора')));
      lines.push(T('Скорость') + ' ' + plateSpeed(p).toFixed(2) + ' · ' + plateAngleDeg(p) + '°');
      if (info.nearest) {
        const z = info.nearest;
        const motion = { converge: T('Сближение'), diverge: T('Расхождение'), slide: T('Сдвиг вдоль границы'), quiet: T('Слабое относительное движение') };
        lines.push(T('Ближайшая граница') + ' ' + (z.a + 1) + ' ↔ ' + (z.b + 1) + ' · ' + Math.round(info.distance) + ' px · ' + motion[z.motion]);
      }
      if (!item?.from) lines.push(info.activity === 'high' ? T('Высокая сейсмическая активность')
        : info.activity === 'low' ? T('Низкая сейсмическая активность') : T('Средняя сейсмическая активность'));
      if (state.geoNearby.length === 1) {
        const event = state.geoNearby[0];
        lines.push([event.kind === 'quake' ? T('Землетрясение') : T('Извержение'), event.date, event.note].filter(Boolean).join(' · '));
      }
    }
    if (item?.from) {
      const movement = { converge: T('Сближение'), diverge: T('Расхождение'),
        slide: T('Сдвиг вдоль границы'), quiet: T('Слабое относительное движение') };
      const describe = (i, continental) => {
        return T('Плита {n}', { n: i + 1 }) + ' · ' +
          (continental ? T('Континентальная кора') : T('Океаническая кора'));
      };
      lines.push(movement[item.motion], describe(item.a, item.crustA), describe(item.b, item.crustB));
      lines.push(T('Поперёк границы: {n} · вдоль: {s}', { n: item.normal.toFixed(2), s: Math.abs(item.shear).toFixed(2) }));
      lines.push(item.high ? T('Высокая сейсмическая активность') : item.activity === 'low'
        ? T('Низкая сейсмическая активность') : T('Средняя сейсмическая активность'));
      if (item.motion === 'converge' && item.crustA && item.crustB) lines.push(T('Столкновение континентальной коры.'));
      if (item.sinking != null) lines.push(T('Плита {n} погружается под соседнюю.', { n: item.sinking + 1 }));
    } else if (item) {
      if (item.name) lines.push(item.name);
      lines.push(item.manual ? T('Вулкан автора') : item.age ? T('Старый центр горячей точки') : item.hotspot ? T('Вулкан горячей точки') : T('Вулкан дуги субдукции'));
      if (item.strength != null) lines.push(T('Сила') + ' ' + item.strength.toFixed(2));
      else if (!item.age) lines.push((item.active === false ? T('Потухший вулкан') : T('Действующий вулкан')) +
        ' · ' + T('Радиус') + ' ' + Math.round(AF.Volcanoes.radius(state.doc, item)) + ' px');
      if (item.chain != null) {
        lines.push(T('Горячая точка №{n}', { n: item.chain + 1 }));
        lines.push(geologyLandAt(item) ? T('Центр на суше') : T('Подводный вулканический центр'));
        const count = state.geoLayer.data.oldCenters.filter(p => p.chain === item.chain).length + 1;
        lines.push(T('Центр {n} из {total}, от молодого к старому.', { n: (item.age || 0) + 1, total: count }));
      }
    } else if (!lines.length && !state.geoNearby.length && !state.geoForm) {
      lines.push(state.tectonicsSection === 'overview' ? T('Выберите на карте границу, вулкан или метку события.')
        : T('Нажмите на карту для сведений о месте.'));
    }
    for (const text of lines) {
      const line = document.createElement('div');
      line.textContent = text;
      card.append(line);
    }
    const author = state.plateEdit && !state.geoInspect && state.doc.plateEdits && !state.geoForm;
    if (item && !item.from && !item.age && author && !state.doc.plateEdits.form) {
      card.append(geoButton(T('Записать извержение'), () => openGeoForm('eruption', null, item)));
    }
    if (item?.source && author && state.tectonicsSection === 'volcano') {
      const doc = state.doc, source = item.source, rel = doc.plateEdits.volcanoAssets?.[source];
      card.append(geoButton(T('Выбрать спрайт'), async () => {
        const choice = await chooseCitySymbol(rel);
        if (choice?.ok) changeVolcanoAsset(doc, source, choice.rel);
      }));
      if (rel) card.append(geoButton(T('Вернуть стандартный вид'), () => changeVolcanoAsset(doc, source, null)));
    }
    if (state.geoNearby.length > 1 && !state.chunkProject) {
      card.append(document.createTextNode(T('События в этом месте')));
      for (const e of state.geoNearby) card.append(geoEventButton(e));
    }
  }

  function syncGeologicEvents() {
    syncGeoCard();
    $('geo-form').hidden = !state.geoForm;
    $('geo-effects').hidden = $('geo-kind').value !== 'eruption';
    $('geo-new').hidden = !state.plateEdit || state.tectonicsSection !== 'events' || state.geoForm === 'new';
    $('geo-delete').hidden = !state.geoEditing;
    $('geo-kind').disabled = !!state.geoEditing;
    $('geo-add').textContent = state.geoEditing ? T('Сохранить изменения') : T('Записать событие');
    const point = state.geoPoint;
    $('geo-position').textContent = point ? `(${Math.round(point.x)}, ${Math.round(point.y)})`
      : $('geo-kind').value === 'quake' ? T('Укажите эпицентр на карте.')
      : geologyOverlay().data.volcanoes.length ? T('Выберите вулкан на карте.') : T('На этих плитах нет активных вулканов.');
    if (typeof state.geoEditing?.source === 'string') {
      const current = geologyOverlay().data.volcanoes.find(v => v.source === state.geoEditing.source);
      const origin = state.geoEditing.source.startsWith('manual/') ? T('Вулкан автора') :
        state.geoEditing.source.startsWith('hotspot/') ? T('Вулкан горячей точки') : T('Вулкан дуги субдукции');
      $('geo-position').textContent += ' · ' + origin + ' · ' + (current
        ? T('Источник сейчас: {x}, {y}', { x: Math.round(current.x), y: Math.round(current.y) })
        : T('Источник отсутствует на нынешней карте'));
    }
    $('geo-add').disabled = !point;
    const list = $('geo-events');
    list.replaceChildren();
    for (const e of state.doc.plateEdits?.geologicEvents ?? state.doc.geologicEvents ?? []) {
      const row = document.createElement('li');
      row.append(geoEventButton(e));
      list.append(row);
    }
  }

  /** Безопасный вход в тектонику: видим состояние, но ещё ничего не правим. */
  function openTectonicsOverview(section = 'overview') {
    if (state.generating) return;
    if (state.plateEdit || state.tectonicsOverview) {
      switchTectonics(section, state.plateEdit && section !== 'overview');
      return;
    }
    const doc = state.doc;
    let plates = doc?.world?.plates, hotspots = doc?.world?.hotspots;
    if (!plates?.length && doc?.world?.params?.sketch && !state.chunkProject) {
      ({ plates, hotspots } = WorldSketch.suggestTectonics({
        w: doc.w, h: doc.h, mask: doc.mask, seed: doc.seed, count: state.gen.plates
      }));
    }
    if (!plates || plates.length < 3) {
      alert(state.chunkProject ? T('В этом проекте не сохранены плиты.')
        : T('У этой карты нет плит: мир не сгенерирован. Создайте его в меню «Новая».'));
      return;
    }
    cancelAreaDraw();
    if (state.climatePanel) closeClimatePanel();
    state.plateDraft = plates.map((p, i) => ({ ...p, id: p.id ?? i }));
    state.plateSel = 0;
    doc.plateDraftHotspots = hotspots;
    state.tectonicsSelections = {};
    switchTectonics(section, false);
  }

  function tectonicsTitle() {
    const section = state.tectonicsSection;
    if (section === 'overview') return T('Обзор тектоники');
    if (section === 'events') return T('Геологические события');
    return el.tectonicsDrawer.querySelector('[data-tectonics-section="' + section + '"] span').textContent;
  }

  function canEditTectonics(section) {
    if (state.chunkProject) return false;
    return !state.doc.world?.params?.sketch || ['overview', 'plate'].includes(section);
  }

  function switchTectonics(section, editing) {
    const doc = state.doc, edit = doc.plateEdits;
    const scroll = document.querySelector('.panel').scrollTop;
    const sameSection = section === state.tectonicsSection && (state.plateEdit || state.tectonicsOverview);
    // Незаконченная запись переживает просмотр и переход в соседний раздел.
    if (edit && state.geoForm) {
      edit.form = { kind: $('geo-kind').value, event: state.geoEditing, point: state.geoPoint,
        fields: ['geo-date', 'geo-note', 'geo-ash', 'geo-lava'].map(id => [id, $(id).value]) };
    }
    if (state.plateDrag) { state.plateDrag = null; finishPlateChange(); }
    if (edit) {
      state.tectonicsSelections[edit.mode] = edit.index;
      edit.mode = section;
      edit.index = state.tectonicsSelections[section] ?? 0;
      edit.placing = false;
    }
    state.tectonicsSection = section;
    state.plateEdit = editing && canEditTectonics(section);
    state.tectonicsOverview = !state.plateEdit;
    state.geoInspect = false;
    state.geoProbe = state.geoSelection = state.geoPoint = state.geoEditing = state.geoForm = null;
    state.geoNearby = [];
    $('geo-history').open = section === 'events';
    el.stage.classList.toggle('plate-edit', state.plateEdit);
    syncPanelModes();
    syncDrawMethod();
    syncPlatePanel();
    syncTectonicsSection();
    if (edit?.form && section === 'events' && state.plateEdit) {
      const { kind, event, point, fields } = edit.form;
      edit.form = null;
      if (!event || edit.geologicEvents.includes(event)) {
        openGeoForm(kind, event, point);
        for (const [id, value] of fields) $(id).value = value;
      } else syncDraftAction();
    }
    if (sameSection) document.querySelector('.panel').scrollTop = scroll;
    drawScene();
  }

  function syncTectonicsSection() {
    const doc = state.doc, edit = doc.plateEdits, section = state.tectonicsSection;
    const editing = state.plateEdit, overview = section === 'overview';
    const draft = !!doc.plateDraft;
    const events = section === 'events', volcano = section === 'volcano';
    for (const button of el.tectonicsDrawer.children) {
      const active = button.dataset.tectonicsSection === section;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    }
    el.platesEdit.classList.add('active');
    el.statusTool.textContent = $('tectonics-heading').textContent = tectonicsTitle();
    el.plateCount.hidden = section !== 'plate';
    $('tectonics-view').setAttribute('aria-pressed', String(!editing));
    el.tectonicsEdit.setAttribute('aria-pressed', String(editing));
    el.tectonicsEdit.hidden = !canEditTectonics(section);
    el.tectonicsEdit.textContent = overview ? T('Править плиты') : T('Редактирование');
    $('tectonics-controls').hidden = !editing || state.geoInspect;
    $('plate-note').hidden = !editing || events || volcano;
    $('tectonics-apply').hidden = !draft;
    el.plateApply.disabled = false;
    $('tectonics-draft').hidden = !draft;
    $('tectonics-inspect').setAttribute('aria-pressed', String(state.geoInspect));
    el.stage.classList.toggle('tectonics-pick', state.geoInspect || state.geoForm === 'new');
    el.tectonicsOverviewClose.hidden = draft;
    $('geo-layers').hidden = !overview;
    $('geo-history').hidden = !events || !!state.chunkProject;
    $('tectonics-legacy').hidden = (doc.world.params?.tectonicVersion ?? 1) >=
      (doc.world.params?.sketch || state.chunkProject ? 4 : AF.Tectonics.VERSION);
    const legends = {
      plate: T('Стрелки показывают движение плит. Нажмите на карту для сведений о плите.'),
      crust: T('Охра — континентальная кора, синий — океаническая.'),
      boundary: T('Красный — сближение, синий — расхождение, жёлтый — сдвиг.'),
      hotspot: T('Треугольник — горячая точка, кружки — след движения плиты.'),
      volcano: T('Красные конусы действующие, серые — потухшие.'),
      events: T('Выберите событие в журнале или на карте.')
    };
    $('tectonics-legend').textContent = !canEditTectonics(section)
      ? T('Для этой карты доступен только просмотр раздела.') : legends[section] || '';
    el.tectonicsOverview.hidden = editing && !state.geoInspect && !events && !volcano;
    if (edit && volcano && editing) syncVolcanoControls();
    syncGeologicEvents();
    syncDraftAction();
    updateHint();
  }

  async function beginPlateEditing() {
    if (!state.tectonicsOverview || !state.plateDraft || !canEditTectonics(state.tectonicsSection)) return;
    const doc = state.doc;
    const section = state.tectonicsSection === 'overview' ? 'plate' : state.tectonicsSection;
    if (!doc.plateDraft) {
      const text = T('Открыть общий черновик тектоники? Изменения можно проверить и отменить до применения.');
      if (!await appConfirm(text) || state.doc !== doc || !state.tectonicsOverview) return;
      state.platePreviewDirty = true;
      state.platePreviewShown = false;
      doc.plateDraft = state.plateDraft;
      doc.plateSel = state.plateSel;
      startPlateDraft(doc);
    }
    switchTectonics(section, true);
  }

  function closeTectonicsOverview() {
    if (!state.tectonicsOverview && !state.plateEdit) return;
    const doc = state.doc;
    if (doc.plateEdits?.modified) window.api.markDirty(state.dirty);
    doc.plateDraft = doc.plateEdits = doc.plateDraftHotspots = null;
    doc.plateSel = undefined;
    state.plateEdit = state.tectonicsOverview = state.geoInspect = false;
    state.geoLayer = state.geoPoint = state.geoSelection = state.geoProbe = state.geoEditing = state.geoForm = null;
    state.geoNearby = [];
    state.plateDrag = state.plateDraft = null;
    state.plateSel = -1;
    invalidatePlatePreview();
    el.platesEdit.classList.remove('active');
    for (const button of el.tectonicsDrawer.children) {
      button.classList.remove('active');
      button.setAttribute('aria-pressed', 'false');
    }
    el.stage.classList.remove('plate-edit', 'plate-place', 'tectonics-pick');
    syncPanelModes();
    syncDrawMethod();
    updateHint();
    drawScene();
  }

  function closePlateEditor() {
    closeTectonicsOverview();
  }

  function plateHitAt(world) {
    const draft = state.plateDraft;
    if (!draft) return null;
    const zoom = state.view ? state.view.zoom || 1 : 1;
    const hit = 12 / zoom;
    const selected = draft[state.plateSel];
    if (selected && plateSpeed(selected) > 0.03) {
      const speed = plateSpeed(selected);
      const tipX = selected.x + (selected.vx / speed) * (30 / zoom);
      const tipY = selected.y + (selected.vy / speed) * (30 / zoom);
      if (Math.hypot(world.x - tipX, world.y - tipY) <= hit * 1.6) {
        return { index: state.plateSel, mode: 'velocity' };
      }
    }
    let best = -1;
    let bestD = hit;
    for (let i = 0; i < draft.length; i++) {
      const d = Math.hypot(world.x - draft[i].x, world.y - draft[i].y);
      if (d <= bestD) {
        bestD = d;
        best = i;
      }
    }
    return best >= 0 ? { index: best, mode: 'move' } : null;
  }

  function movePlateDrag(world) {
    const drag = state.plateDrag;
    const draft = state.plateDraft;
    if (drag?.mode === 'volcano') {
      updateVolcano({ x: clamp(world.x + drag.dx, 0, state.doc.w - 1), y: clamp(world.y + drag.dy, 0, state.doc.h - 1) }, false);
      return;
    }
    if (drag?.mode === 'object') {
      const doc = state.doc;
      changePlateItem({ x: clamp(world.x + drag.dx, 0, doc.w - 1), y: clamp(world.y + drag.dy, 0, doc.h - 1) });
      invalidatePlatePreview();
      drawScene();
      return;
    }
    if (!drag || !draft || !draft[drag.index]) return;
    const p = draft[drag.index];
    if (drag.mode === 'velocity') {
      const dx = world.x - p.x;
      const dy = world.y - p.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 0.5) return;
      const zoom = state.view ? state.view.zoom || 1 : 1;
      const speed = clamp((dist * zoom) / 30, 0.05, 2.5);
      const a = Math.atan2(dy, dx);
      p.vx = Math.cos(a) * speed;
      p.vy = Math.sin(a) * speed;
      p.a = a;
    } else {
      p.x = clamp(world.x, 1, state.doc.w - 1);
      p.y = clamp(world.y, 1, state.doc.h - 1);
    }
    invalidatePlatePreview();
    syncPlatePanel(false);
    drawScene();
  }

  function addPlate() {
    const draft = state.plateDraft;
    if (!draft || !state.doc) return;
    if (draft.length >= 32) {
      alert(T('Больше 32 плит генератор не поддерживает.'));
      return;
    }
    const a = Math.random() * Math.PI * 2;
    const speed = 0.4 + Math.random() * 0.8;
    draft.push({
      id: crypto.randomUUID(),
      x: state.doc.w * (0.25 + Math.random() * 0.5),
      y: state.doc.h * (0.25 + Math.random() * 0.5),
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed,
      a,
      c: 0
    });
    state.plateSel = draft.length - 1;
    state.doc.plateSel = state.plateSel;
    refreshPlateControls(true);
  }

  function deletePlate() {
    const draft = state.plateDraft;
    if (!draft || draft.length <= 3) {
      alert(T('Меньше трёх плит нельзя: ячейки Вороного и границы перестанут работать.'));
      return;
    }
    const index = state.plateSel >= 0 ? state.plateSel : draft.length - 1;
    const overrides = state.doc.plateEdits?.boundaryOverrides;
    if (overrides) for (let j = 0; j < draft.length; j++) {
      if (index !== j) delete overrides[AF.PlateGeom.boundaryKey(draft, index, j)];
    }
    draft.splice(index, 1);
    state.plateSel = Math.min(index, draft.length - 1);
    if (state.doc) state.doc.plateSel = state.plateSel;
    refreshPlateControls(true);
  }

  async function applySketchPlates(doc, draft) {
    const text = T('Применить {n} плит и пересчитать рельеф, климат и реки? Берег, озёра и ручные объекты сохранятся.', {
      n: draft.length
    }) + '\n\n' + T('Отменить пересборку нельзя.');
    if (!await appConfirm(text)) return;
    const plates = draft.map((p) => ({ ...p }));
    const hotspots = (doc.plateDraftHotspots || []).map((spot) => ({ ...spot }));
    state.generating = true;
    busy(T('Пересчитываем рельеф, климат и реки…'));
    showWorldProgress({
      seed: doc.seed,
      worldType: doc.world?.params?.worldType,
      title: T('Пересобираем карту'),
      stage: T('Пересчитываем рельеф, климат и реки…')
    });
    try {
      await new Promise((resolve) => setTimeout(resolve, 30));
      const built = WorldSketch.build({
        w: doc.w, h: doc.h, mask: doc.mask, seed: doc.seed, plates, hotspots,
        params: { ...doc.world.params, tectonics: 1, tectonicVersion: 4, plates: plates.length }
      });
      if (!built) throw new Error(T('Для расчёта рельефа нужно больше суши.'));
      if (doc !== state.doc) return;
      const hydro = preserveHandHydro(built.hydro, doc.hydro);
      doc.applyWorld(built.world);
      doc.setHydro(hydro);
      doc.setClimate(hydro.climate);
      doc.setMountains(built.mountains);
      doc.hydroStale = false;
      doc.rebuildSdfAll();
      state.view.resetTiles();
      syncMountainsToggle();
      syncClimatePanel();
      updateMeta();
      setDirty(true);
      closePlateEditor();
      updateWorldProgress(T('Карта готова'), 1);
    } catch (err) {
      console.error(err);
      alert(T('Пересборка не удалась:') + ' ' + err.message);
    } finally {
      hideWorldProgress();
      idle();
      state.generating = false;
    }
  }

  // На каждый шаг храним только вытесненное состояние. При отмене и повторе
  // меняем его местами с картой без повторной генерации и копирования сеток.
  function rebuiltMapSnapshot(doc) {
    const { world, mask, hydro, climate, mountains, generatedBiomes, hydroStale } = doc;
    return { world, mask, hydro, climate, mountains, generatedBiomes, hydroStale, ...geoSnapshot(doc) };
  }

  function refreshRebuiltMap(doc) {
    doc.rebuildSdfAll();
    AF.OceanFlow.invalidate(doc);
    state.geoLayer = null;
    state.waterSel = state.waterNodeSel = state.waterIssues = null;
    state.waterWidthEdit = state.marshEdit = null;
    state.view.resetTiles();
    state.view.clearScratch();
    applyGenParams(doc.world.params);
    syncMountainsToggle();
    syncClimatePanel();
    syncWaterPanel();
    syncMarshPanel();
  }

  function restoreRebuiltMap(doc, saved) {
    Object.assign(doc, geoSnapshot(saved));
    pinMapAssets();
    doc.world = saved.world;
    doc.setMask(saved.mask);
    doc.setHydro(saved.hydro);
    doc.setClimate(saved.climate);
    doc.generatedBiomes = saved.generatedBiomes;
    doc.setMountains(saved.mountains);
    doc.hydroStale = saved.hydroStale;
    refreshRebuiltMap(doc);
    updateHint();
    drawScene();
  }

  async function applyPlateEdits() {
    if (state.chunkProject) return;
    const doc = state.doc;
    const draft = state.plateDraft;
    if (!doc || !draft || state.generating) return;
    if (doc.world?.params?.sketch) return applySketchPlates(doc, draft);
    const edit = doc.plateEdits;
    if (!edit || state.geoForm) return;
    if (edit.form) return switchTectonics('events', true);
    if (!needsPlateRebuild(edit) && !sameJson(geoSnapshot(doc), geoSnapshot(edit))) {
      const before = geoSnapshot(doc), after = geoSnapshot(edit);
      Object.assign(doc, after);
      pushUndo({ type: 'geology', before, after });
      pinMapAssets();
      state.view.resetTiles();
      closePlateEditor();
      setDirty(true);
      updateMeta();
      return;
    }
    const handWater = !!(doc.hydro && doc.hydro.rivers && doc.hydro.rivers.some((r) => r && r.source === 'hand'));
    const text =
      T('Пересобрать мир по {n} плитам?', { n: draft.length }) + '\n\n' +
      T('Берег, острова и реки изменятся. Символы и надписи останутся на своих местах.') + ' ' +
      (handWater ? T('Ручная вода сохранится, но может оказаться не на месте.') + ' ' : '') +
      T('Пересборку мира можно отменить одним шагом.');
    if (!await appConfirm(text)) return;

    const oldDensity = doc.world.params && doc.world.params.rivers != null
      ? doc.world.params.rivers
      : state.gen.rivers / 100;
    const params = Object.assign({}, doc.world.params, {
      plates: draft.length,
      tectonicVersion: AF.Tectonics.VERSION,
      plateData: draft,
      ...plateInputs(doc),
      rivers: 0
    });

    const before = rebuiltMapSnapshot(doc);
    state.generating = true;
    busy(T('Пересобираем мир… 0%'));
    showWorldProgress({
      seed: doc.world.seed,
      worldType: params.worldType,
      title: T('Пересобираем карту')
    });
    try {
      const world = await WorldGen.generate(
        { w: doc.w, h: doc.h, seed: doc.world.seed, ...params },
        (stage, ratio) => {
          setBusyText(`${stage}… ${Math.round(ratio * 100)}%`);
          updateWorldProgress(stage + '…', ratio * 0.9);
        }
      );
      // Тектоника — из параметров карты, а не из новой генерации: «Пересобрать
      // мир» на старой карте не должен молча включить тектонику.
      const tec = params.tectonics === 1 ? 1 : 0;
      world.params.rivers = oldDensity;
      world.params.tectonics = tec;
      // Пересборка мира не должна молча терять климат и озёрность: это
      // параметры карты, а WorldGen о них не знает.
      world.params.climate = params.climate ? { ...params.climate } : params.climate;
      if (params.reliefVersion === 2) world.params.reliefVersion = 2;
      world.params.lakes = params.lakes;
      world.params.widthKm = params.widthKm;
      doc.applyWorld(world);
      Object.assign(doc, geoSnapshot(edit));
      pinMapAssets();
      if (Hydro && (oldDensity > 0.02 || worldClimate(doc))) {
        setBusyText(T('Реки и озёра…'));
        updateWorldProgress(T('Реки и озёра…'), 0.92);
        await new Promise(resolve => setTimeout(resolve, 20));
        buildWorldHydro(doc, doc.mask, world.seed, oldDensity, true);
        doc.setHydro(preserveHandHydro(doc.hydro, before.hydro));
      } else if (doc.hydro) {
        doc.setHydro({ ...doc.hydro, ...cloneHydro(doc.hydro) });
        doc.hydroStale = true;
      }
      updateWorldProgress(T('Горы…'), 0.97);
      await new Promise(resolve => setTimeout(resolve, 20));
      buildWorldMountains(doc, true);
      updateWorldProgress(T('Подготавливаем отображение…'), 0.99);
      refreshRebuiltMap(doc);
      closePlateEditor();
      pushUndo({ type: 'plate-rebuild', saved: before });
      if (state.visibilityOpen) renderVisibilityList();
      updateMeta();
      setDirty(true);
      updateWorldProgress(T('Карта готова'), 1);
    } catch (err) {
      if (doc.world !== before.world) restoreRebuiltMap(doc, before);
      console.error(err);
      alert(T('Пересборка не удалась:') + ' ' + err.message);
    } finally {
      hideWorldProgress();
      idle();
      state.generating = false;
    }
  }

  function togglePlates() {
    const plates = state.doc && state.doc.world && state.doc.world.plates;
    if (!plates?.length && state.doc?.world?.params?.sketch) {
      openTectonicsOverview();
      return;
    }
    if (!plates || !plates.length) {
      alert(T('У этой карты нет плит: мир не сгенерирован. Создайте его в меню «Новая».'));
      return;
    }
    if (state.plateEdit) {
      alert(T('Сначала закройте редактор плит: «Отмена» или «Пересобрать мир».'));
      return;
    }
    state.showPlates = !state.showPlates;
    if (el.platesToggle) {
      el.platesToggle.classList.toggle('active', state.showPlates);
      el.platesToggle.setAttribute('aria-pressed', String(state.showPlates));
    }
    updateHint();
    drawScene();
  }

  function fitView() {
    state.view.fit(state.doc);
    drawScene();
    updateZoomLabel();
  }

  function setProjectMenu(open) {
    if (!el.projectMenu || !el.projectMenuPopup || !el.projectMenuToggle) return;
    el.projectMenu.classList.toggle('open', open);
    el.projectMenuPopup.hidden = !open;
    el.projectMenuToggle.setAttribute('aria-expanded', String(open));
    if (open) {
      positionHeaderMenu(el.projectMenuToggle, el.projectMenuPopup);
      el.projectMenuPopup.querySelector('button:not([hidden])')?.focus();
    }
  }

  async function renderRecentMaps() {
    if (!el.fileRecentList) return;
    el.fileRecentList.replaceChildren();
    const files = await window.api.recentMaps().catch(() => []);
    if (!files.length) {
      const empty = document.createElement('button');
      empty.type = 'button';
      empty.disabled = true;
      empty.textContent = T('Нет недавних карт');
      el.fileRecentList.appendChild(empty);
      return;
    }
    for (const file of files) {
      const button = document.createElement('button');
      button.type = 'button';
      button.role = 'menuitem';
      button.title = file;
      const name = document.createElement('span');
      name.className = 'recent-map-name';
      name.textContent = file.split(/[\\/]/).pop();
      button.appendChild(name);
      button.addEventListener('click', async () => {
        setFileMenu(false);
        openMapFromShell(await window.api.openMapPath(file));
      });
      el.fileRecentList.appendChild(button);
    }
  }

  function setFileMenu(open) {
    if (!el.fileMenu || !el.fileMenuPopup || !el.fileMenuToggle) return;
    if (open) setProjectMenu(false);
    el.fileMenu.classList.toggle('open', open);
    el.fileMenuPopup.hidden = !open;
    el.fileMenuToggle.setAttribute('aria-expanded', String(open));
    if (open) {
      positionHeaderMenu(el.fileMenuToggle, el.fileMenuPopup);
      window.api.currentPath().then((path) => { if (el.revealMap) el.revealMap.disabled = !path; }).catch(() => {});
      renderRecentMaps();
      el.fileMenuPopup.querySelector('button:not([disabled])')?.focus();
    }
  }

  function handleAction(action) {
    if (climateRebuildBusy || el.worldSketch?.open || $('city-editor').open) return;
    if (action !== 'toggle-project-menu') setProjectMenu(false);
    if (action !== 'toggle-file-menu') setFileMenu(false);
    switch (action) {
      case 'toggle-file-menu': setFileMenu(!el.fileMenu.classList.contains('open')); break;
      case 'toggle-project-menu': setProjectMenu(!el.projectMenu.classList.contains('open')); break;
      case 'select-free-stamp':
        setTool('stamp');
        setStampFlyout(false);
        openBrowser();
        break;
      case 'set-height-raise': setTool('height'); state.heightBrush.raise = true; syncHeightPanel(); break;
      case 'set-height-lower': setTool('height'); state.heightBrush.raise = false; syncHeightPanel(); break;
      case 'new': showStart(); break;
      case 'rebuild-hydro': rebuildHydro(); break;
      case 'world-sketch': openWorldSketch(); break;
      case 'world-sketch-return': returnToWorldSketch(); break;
      case 'delete-water': deleteWater(); break;
      case 'open': openMap(); break;
      case 'import-map': openMap(); break;
      case 'project-open': openChunkProject(); break;
      case 'project-save': saveAsChunkProject(); break;
      case 'project-create-large': openChunkWizard(); break;
      case 'save': saveMap(false); break;
      case 'save-as': saveMap(true); break;
      case 'export': exportPng(); break;
      case 'reveal-map': window.api.revealMap(); break;
      case 'reveal-project': window.api.revealProject(); break;
      case 'undo': undo(); break;
      case 'redo': redo(); break;
      case 'zoom-in': zoomBy(1.25); break;
      case 'zoom-out': zoomBy(1 / 1.25); break;
      case 'zoom-fit': fitView(); break;
      case 'toggle-grid': toggleGrid(); break;
      case 'toggle-plates': togglePlates(); break;
      case 'toggle-mountains': toggleMountains(); break;
      case 'edit-plates': openTectonicsOverview(); break;
      case 'edit-climate': openClimatePanel(); break;
      case 'edit-biomes':
        openClimatePanel('biomes');
        break;
      case 'refresh-assets': loadAssets(); break;
      case 'import-assets': importAssetsDialog(); break;
      case 'reveal-assets': window.api.revealAssets(); break;
      case 'open-browser': openBrowser(); break;
      case 'open-customize': openCustomize(); break;
      case 'close-customize': closeCustomize(); break;
      case 'open-settings': openSettings(); break;
      case 'close-settings': closeSettings(); break;
      case 'toggle-visibility': toggleVisibilityPanel(); break;
      case 'close-visibility': closeVisibilityPanel(); break;
      case 'choose-assets':
        window.api.chooseAssets().then((res) => {
          if (res && res.ok) loadAssets();
        });
        break;
    }
  }

  async function init() {
    el.canvas = $('view');
    el.stage = $('stage');
    el.fileMenu = $('file-menu');
    el.fileMenuToggle = $('file-menu-toggle');
    el.fileMenuPopup = $('file-menu-popup');
    el.fileRecentList = $('file-recent-list');
    el.revealMap = $('reveal-map');
    el.projectMenu = $('project-menu');
    el.projectMenuToggle = $('project-menu-toggle');
    el.projectMenuPopup = $('project-menu-popup');
    el.busy = $('busy');
    el.busyText = $('busy-text');
    el.chunkWizard = $('chunk-wizard');
    el.worldSketch = $('world-sketch');
    el.worldSketchReturn = $('world-sketch-return');
    el.worldSketchBefore = $('world-sketch-before');
    el.worldSketchAfter = $('world-sketch-after');
    el.worldSketchKeep = $('world-sketch-keep');
    el.worldSketchValue = $('world-sketch-value');
    el.worldSketchStatus = $('world-sketch-status');
    el.worldSketchCreate = $('world-sketch-create');
    el.worldSketchCancel = $('world-sketch-cancel');
    el.chunkWizardClose = $('chunk-wizard-close');
    el.chunkWizardCancel = $('chunk-wizard-cancel');
    el.chunkWizardCreate = $('chunk-wizard-create');
    el.chunkWorldSize = $('chunk-world-size');
    el.chunkWorldAspect = $('chunk-world-aspect');
    el.chunkWorldType = $('chunk-world-type');
    el.chunkWorldSeed = $('chunk-world-seed');
    el.chunkWorldSeedRoll = $('chunk-world-seed-roll');
    el.chunkWorldLand = $('chunk-world-land');
    el.chunkWorldIslands = $('chunk-world-islands');
    el.chunkWorldCoast = $('chunk-world-coast');
    el.chunkLandValue = $('chunk-land-value');
    el.chunkIslandsValue = $('chunk-islands-value');
    el.chunkCoastValue = $('chunk-coast-value');
    el.chunkWizardSummary = $('chunk-wizard-summary');
    el.chunkTypeState = $('chunk-type-state');
    el.chunkParamInputs = Array.from(document.querySelectorAll('[data-chunk-param]'));
    el.chunkPreviewBuild = $('chunk-preview-build');
    el.chunkPreviewCanvas = $('chunk-preview-canvas');
    el.chunkPreviewFrame = el.chunkPreviewCanvas.parentElement;
    el.chunkPreviewEmpty = $('chunk-preview-empty');
    el.chunkProgress = $('chunk-progress');
    el.chunkProgressStage = $('chunk-progress-stage');
    el.chunkProgressBar = $('chunk-progress-bar');
    el.chunkProgressPercent = $('chunk-progress-percent');
    el.chunkProgressDone = $('chunk-progress-done');
    el.chunkProgressStored = $('chunk-progress-stored');
    el.chunkProgressWater = $('chunk-progress-water');
    el.chunkProgressTime = $('chunk-progress-time');
    el.chunkProgressCancel = $('chunk-progress-cancel');
    el.worldProgress = $('world-progress');
    el.worldProgressTitle = $('world-progress-title');
    el.worldProgressStage = $('world-progress-stage');
    el.worldProgressBar = $('world-progress-bar');
    el.worldProgressPercent = $('world-progress-percent');
    el.worldProgressSize = $('world-progress-size');
    el.worldProgressType = $('world-progress-type');
    el.worldProgressSeed = $('world-progress-seed');
    el.worldProgressTime = $('world-progress-time');
    el.statusTool = $('status-tool');
    el.statusCoords = $('status-coords');
    el.statusHint = $('status-hint');
    el.statusDirty = $('status-dirty');
    el.docName = $('doc-name');
    el.zoomLabel = $('zoom-label');
    el.gridToggle = $('grid-toggle');
    el.platesToggle = null;
    el.platesEdit = $('tectonics-toggle');
    el.tectonicsDrawer = $('tectonics-drawer');
    el.mountainsToggle = null;
    el.plateBlock = $('plate-block');
    el.plateCount = $('plate-count');
    el.plateList = $('plate-list');
    el.plateContinental = $('plate-continental');
    el.plateSpeed = $('plate-speed');
    el.plateSpeedVal = $('plate-speed-val');
    el.plateAngle = $('plate-angle');
    el.plateAngleVal = $('plate-angle-val');
    el.plateDelete = $('plate-delete');
    el.plateCancel = $('plate-cancel');
    el.plateApply = $('plate-apply');
    el.plateNote = $('plate-note');
    el.platePreviewCanvas = $('plate-preview-canvas');
    el.platePreviewBox = $('plate-preview-box');
    el.plateHelp = $('plate-help');
    el.platePreviewBtn = $('plate-preview');
    el.tectonicsOverview = $('tectonics-overview');
    el.tectonicsEdit = $('tectonics-edit');
    el.tectonicsOverviewClose = $('tectonics-overview-close');
    el.climateMenuToggle = $('climate-toggle');
    el.climateDrawer = $('climate-drawer');
    el.climateBlock = $('climate-block');
    el.climateHint = $('climate-hint');
    el.climateEquator = $('climate-equator');
    el.climateEquatorVal = $('climate-equator-val');
    el.climateBand = $('climate-band');
    el.climateBandVal = $('climate-band-val');
    el.climateHeat = $('climate-heat');
    el.climateHeatVal = $('climate-heat-val');
    el.climateWet = $('climate-wet');
    el.climateWetVal = $('climate-wet-val');
    el.climateStrength = $('climate-strength');
    el.climateStrengthVal = $('climate-strength-val');
    el.climateApply = $('climate-apply');
    el.climateClose = $('climate-close');
    el.winMaximize = $('win-maximize');
    el.side = $('side');
    el.toolsToggle = $('tools-toggle');
    el.toolsDrawer = $('tools-drawer');
    el.waterTool = $('water-tool');
    el.waterFlyout = $('water-flyout');
    el.stampFlyout = $('stamp-flyout');
    el.stampTool = el.stampFlyout.previousElementSibling;
    el.utilityTool = $('utility-tool');
    el.utilityFlyout = $('utility-flyout');
    el.landTool = $('land-tool');
    el.landFlyout = $('land-flyout');
    el.metaSize = $('meta-size');
    el.projectRegions = $('project-regions');
    el.projectRegionList = $('project-region-list');
    el.projectRegionAdd = $('project-region-add');
    el.projectRegionExit = $('project-region-exit');
    el.metaWorld = $('meta-world');
    el.sketchPlates = $('sketch-plates');
    el.metaSeed = $('meta-seed');
    el.metaStamps = $('meta-stamps');
    el.metaHydro = $('meta-hydro');
    el.metaHistory = $('meta-history');
    el.sizeVal = $('size-val');
    el.strengthVal = $('strength-val');
    el.softVal = $('soft-val');
    el.brushSize = $('brush-size');
    el.brushStrength = $('brush-strength');
    el.brushSoft = $('brush-soft');
    el.lakeSize = $('lake-size');
    el.lakeSizeVal = $('lake-size-val');
    el.heightSize = $('height-size');
    el.heightSizeVal = $('height-size-val');
    el.heightStrength = $('height-strength');
    el.heightStrengthVal = $('height-strength-val');
    el.heightSoft = $('height-soft');
    el.heightSoftVal = $('height-soft-val');
    el.heightLandOnly = $('height-land-only');
    el.heightRecalc = $('height-recalc');
    el.heightState = $('height-state');
    el.lakeCount = $('lake-count');
    el.lakeRough = $('lake-rough');
    el.lakeRoughVal = $('lake-rough-val');
    el.lakeDetail = $('lake-detail');
    el.lakeDetailVal = $('lake-detail-val');
    el.lakeStrength = $('lake-strength');
    el.lakeStrengthVal = $('lake-strength-val');
    el.lakeSoft = $('lake-soft');
    el.lakeSoftVal = $('lake-soft-val');
    el.waterWidth = $('water-width');
    el.waterFinish = $('water-finish');
    el.waterRemoveNode = $('water-remove-node');
    el.riverEraseSize = $('river-erase-size');
    el.riverEraseSizeVal = $('river-erase-size-val');
    el.waterWidthVal = $('water-width-val');
    el.waterCount = $('water-count');
    el.waterSelected = $('water-selected');
    el.waterNameRow = $('water-name-row');
    el.waterName = $('water-name');
    el.waterSnap = $('water-snap');
    el.waterPhysics = $('water-physics');
    el.waterPhysicsNote = $('water-physics-note');
    el.waterSplit = $('water-split');
    el.waterReverse = $('water-reverse');
    el.waterDelete = $('water-delete');
    el.waterNote = $('water-note');
    el.marshDensity = $('marsh-density');
    el.marshDensityVal = $('marsh-density-val');
    el.marshCount = $('marsh-count');
    el.marshSelected = $('marsh-selected');
    el.marshDelete = $('marsh-delete');
    el.regionInfo = $('region-info');
    el.regionWater = $('region-water');
    el.regionLand = $('region-land');
    el.regionClear = $('region-clear');
    el.countryBlock = $('country-block');
    el.provinceCreate = $('province-create');
    el.provinceName = $('province-name');
    el.provinceNameField = $('province-name-field');
    el.provinceList = $('province-list');
    el.provinceHint = $('province-hint');
    el.countryCount = $('country-count');
    el.countryName = $('country-name');
    el.countryColor = $('country-color');
    el.countryWidth = $('country-width');
    el.countryWidthVal = $('country-width-val');
    el.countryRough = $('country-rough');
    el.countryRoughVal = $('country-rough-val');
    el.countrySmooth = $('country-smooth');
    el.countrySmoothVal = $('country-smooth-val');
    el.countryDash = $('country-dash');
    el.countryCoast = $('country-coast');
    el.countrySnap = $('country-snap');
    el.countryCoastSnap = $('country-coast-snap');
    el.countryStitch = $('country-stitch');
    el.countryList = $('country-list');
    el.countryCheck = $('country-check');
    el.countryIssues = $('country-issues');
    el.countrySelected = $('country-selected');
    el.countryDelete = $('country-delete');
    el.labelText = $('label-text');
    el.labelFont = $('label-font');
    el.fontAdd = $('font-add');
    el.fontFolder = $('font-folder');
    el.userFontsList = $('user-fonts-list');
    el.labelSize = $('label-size');
    el.labelSizeVal = $('label-size-val');
    el.labelColor = $('label-color');
    el.labelHalo = $('label-halo');
    el.labelHaloColor = $('label-halo-color');
    el.labelRot = $('label-rot');
    el.labelRotVal = $('label-rot-val');
    el.labelBend = $('label-bend');
    el.labelBendVal = $('label-bend-val');
    el.labelBonesOn = $('label-bones-on');
    el.labelStraighten = $('label-straighten');
    el.labelBold = $('label-bold');
    el.labelItalic = $('label-italic');
    el.labelLayer = $('label-layer');
    el.labelDelete = $('label-delete');
    el.labelNote = $('label-note');
    el.labelCount = $('label-count');
    el.layerList = $('layer-list');
    el.layerOpacity = $('layer-opacity');
    el.layerOpacityVal = $('layer-opacity-val');
    el.layerActiveName = $('layer-active-name');
    el.metaLabels = $('meta-labels');
    el.assetGrid = $('asset-grid');
    el.assetsCount = $('assets-count');
    el.assetsDir = $('assets-dir');
    el.assetGroups = $('asset-groups');
    el.assetSearch = $('asset-search');
    el.assetTileSize = $('asset-tile-size');
    el.assetShowHidden = $('asset-show-hidden');
    el.assetAutoRefresh = $('asset-auto-refresh');
    el.assetCacheMB = $('asset-cache-mb');
    el.assetCacheInfo = $('asset-cache-info');
    el.assetCacheClear = $('asset-cache-clear');
    el.assetCheck = $('asset-check');
    el.assetSettings = $('asset-settings');
    el.symbolsBrowser = $('symbols-browser');
    el.browserGroups = $('browser-groups');
    el.browserGrid = $('browser-grid');
    el.browserSearch = $('browser-search');
    el.browserSort = $('browser-sort');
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
    el.startCreate = $('start-create');
    el.startOpen = $('start-open');
    el.startCancel = $('start-cancel');
    el.sheetRect = $('sheet-rect');
    el.sheetPreview = $('sheet-preview');
    el.sheetWorldPreview = $('sheet-world-preview');
    el.sheetPreviewState = $('sheet-preview-state');
    el.sheetNote = $('sheet-note');
    el.sheetW = $('sheet-w');
    el.sheetH = $('sheet-h');
    el.sheetSwap = $('sheet-swap');
    el.sheetLock = $('sheet-lock');
    el.startEmpty = $('start-empty');
    el.worldFields = $('world-fields');
    el.worldTypes = $('world-types');
    el.worldTypeNote = $('world-type-note');
    el.startUserTypes = $('start-user-types');
    el.worldTypeName = $('world-type-name');
    el.worldTypeSave = $('world-type-save');
    el.startLayers = $('start-layers');
    el.seedInput = $('seed-input');
    el.seedRoll = $('seed-roll');
    el.startWorldReset = $('start-world-reset');
    el.worldWidthScale = $('world-width-scale');
    el.worldWidthKm = $('world-width-km');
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
    el.settings = $('settings-modal');
    el.settingsList = $('settings-list');
    el.settingsStatus = $('settings-status');
    el.settingsReset = $('settings-reset');
    el.prefsList = $('prefs-list');
    el.prefsExport = $('prefs-export');
    el.prefsImport = $('prefs-import');
    el.prefsResetAll = $('prefs-reset-all');
    el.controlsSettings = $('controls-settings');
    el.uiSettings = $('ui-settings');
    el.visibilityPanel = $('visibility-panel');
    el.visibilityList = $('visibility-list');
    el.visibilityToggle = $('visibility-toggle');
    el.visibilityAll = $('visibility-all');
    el.mapMode = $('map-mode');
    el.heightLegend = $('height-legend');
    el.oceanLegend = $('ocean-legend');
    el.oceanUnknown = $('ocean-unknown');
    el.biomeTip = $('biome-tip');
    el.heightLegendBar = $('height-legend-bar');
    el.heightLegendTicks = $('height-legend-ticks');
    el.presetDialog = $('preset-dialog');
    el.presetName = $('preset-name');
    el.presetCreate = $('preset-create');
    el.presetHint = $('preset-hint');
    el.presetList = $('preset-list');
    el.presetConfirm = $('preset-confirm');
    el.presetConfirmText = $('preset-confirm-text');
    el.presetConfirmOk = $('preset-confirm-ok');
    el.presetConfirmCancel = $('preset-confirm-cancel');
    el.exitDialog = $('exit-dialog');
    el.exitDocName = $('exit-doc-name');
    el.exitSave = el.exitDialog.querySelector('[data-exit-choice="save"]');
    el.recoveryDialog = $('recovery-dialog');
    el.recoveryName = $('recovery-name');
    el.recoveryTime = $('recovery-time');
    el.recoveryOpen = el.recoveryDialog.querySelector('[data-recovery-choice="open"]');
    el.messageDialog = $('message-dialog');
    el.messageTitle = $('message-title');
    el.messageText = $('message-text');
    el.messageIcon = $('message-icon');
    el.messageCancel = $('message-cancel');
    el.messageOk = $('message-ok');
    el.appError = $('app-error');
    el.appErrorText = $('app-error-text');
    el.appErrorClose = $('app-error-close');

    state.view = new MapView(el.canvas, el.stage);
    window.__stilus = state; // доступ для отладки и автотестов
    window.__stilusAction = handleAction; // меню/кнопки в автотестах
    window.__stilusConfirm = appConfirm;
    window.__stilusWorldProgress = { show: showWorldProgress, update: updateWorldProgress, hide: hideWorldProgress };

    // Язык читаем до первой отрисовки: иначе подписи, собранные в JS, родятся
    // по-русски и сами не перерисуются.
    await loadLang();
    // Вид карты — тоже до первой отрисовки: пустой лист и новая карта должны
    // получить последний выбранный пресет, а не «Физическую» на один кадр.
    await loadMapView();
    // Мышь — до первого колеса: инверсия и скорость должны работать сразу.
    await loadControls();
    // Режим и масштаб — до первой отрисовки: простой режим не должен мигнуть
    // полным набором кнопок.
    await loadUi();
    // Инструменты — до первого мазка: размеры кистей и пера должны быть те,
    // с которыми человек работал в прошлый раз.
    await loadTools();

    // шрифты надписей: сначала встроенные, затем пользовательские из
    // %APPDATA%\Stilus\fonts — они подгружаются асинхронно
    populateFontOptions();
    resetMapLayers();

    const langChipsEl = $('lang-chips');
    if (langChipsEl) {
      langChipsEl.addEventListener('click', (event) => {
        const btn = event.target.closest('[data-lang]');
        if (btn) setUiLang(btn.dataset.lang);
      });
    }

    buildCustomizer();
    applyUiThemeToApp();

    state.seed = randomSeed();
    renderStartScreen();
    bind();
    setTool('land');
    el.brushSize.value = String(state.brush.size);
    el.brushStrength.value = String(Math.round(state.brush.strength * 100));
    el.brushSoft.value = String(Math.round(state.brush.soft * 100));
    el.sizeVal.textContent = String(state.brush.size) + ' px';
    el.strengthVal.textContent = Math.round(state.brush.strength * 100) + '%';
    el.softVal.textContent = Math.round(state.brush.soft * 100) + '%';
    const lb = state.lakeBrush;
    el.lakeSize.value = String(lb.size);
    el.lakeRough.value = String(Math.round(lb.rough * 100));
    el.lakeDetail.value = String(lb.detail);
    el.lakeStrength.value = String(Math.round(lb.strength * 100));
    el.lakeSoft.value = String(Math.round(lb.soft * 100));
    el.lakeSizeVal.textContent = String(lb.size) + ' px';
    el.lakeRoughVal.textContent = Math.round(lb.rough * 100) + '%';
    el.lakeDetailVal.textContent = String(lb.detail);
    el.lakeStrengthVal.textContent = Math.round(lb.strength * 100) + '%';
    el.lakeSoftVal.textContent = Math.round(lb.soft * 100) + '%';
    el.stampSize.value = String(state.stampSize);
    el.stampSizeVal.textContent = String(state.stampSize);
    el.stampJitter.checked = state.stampJitter;
    el.gridToggle.classList.add('active');
    el.gridToggle.setAttribute('aria-pressed', 'true');

    // пустой лист-заглушка: мир создаётся только после выбора параметров
    const blank = new MapDoc(DEFAULT_SHEET.w, DEFAULT_SHEET.h, PRESETS[0]);
    blank.setStyle(state.mapStyle);
    blank.setTextures(state.textures);
    blank.setVisibility(state.visibility);
    state.doc = blank;
    state.palette = blank.palette;
    state.view.resize();
    state.view.fit(blank);
    syncCustomizer();
    updateMeta();
    drawScene();
    updateZoomLabel();
    showStart();

    if (window.AF.Fonts) {
      window.AF.Fonts.init().then(() => {
        populateFontOptions();
        renderUserFonts();
        syncLabelPanel();
        drawScene();
      }).catch(() => { /* без своих шрифтов программа работает */ });
    }

    ensureAssetCaches();
    const closeWizard = () => closeChunkWizard();
    el.chunkWizardClose.addEventListener('click', closeWizard);
    el.chunkWizardCancel.addEventListener('click', closeWizard);
    el.chunkWizard.addEventListener('pointerdown', (e) => { if (e.target === el.chunkWizard) closeWizard(); });
    for (const input of [el.chunkWorldSize, el.chunkWorldAspect, el.chunkWorldSeed, el.chunkWorldLand, el.chunkWorldIslands, el.chunkWorldCoast]) {
      input.addEventListener('input', () => {
        invalidateChunkPreview(input === el.chunkWorldLand || input === el.chunkWorldIslands || input === el.chunkWorldCoast);
        updateChunkWizard();
      });
    }
    el.chunkWorldType.addEventListener('change', applyChunkWizardType);
    for (const input of el.chunkParamInputs) input.addEventListener('input', () => {
      if (input.disabled) return;
      invalidateChunkPreview(true);
      updateChunkWizard();
    });
    el.chunkWorldSeedRoll.addEventListener('click', () => { el.chunkWorldSeed.value = randomSeed(); invalidateChunkPreview(false); });
    el.chunkPreviewBuild.addEventListener('click', buildChunkPreview);
    el.chunkWizardCreate.addEventListener('click', () => {
      const options = chunkWizardOptions();
      closeChunkWizard();
      createLargeChunkProject(options);
    });
    el.chunkProgressCancel.addEventListener('click', cancelChunkCreation);
    el.worldSketchKeep.addEventListener('input', invalidateWorldSketchPreview);
    el.worldSketchKeep.addEventListener('change', updateWorldSketchPreview);
    el.worldSketchCancel.addEventListener('click', () => el.worldSketch.close());
    el.worldSketchCreate.addEventListener('click', applyWorldSketch);
    el.worldSketch.addEventListener('cancel', (event) => {
      if (state.worldSketch.applying) event.preventDefault();
    });
    el.worldSketch.addEventListener('close', clearWorldSketch);
    bindAssetVirtualScroll();
    bindAssetExtras();
    if (window.api.onAssetsChanged) window.api.onAssetsChanged(scheduleAssetReload);
    if (window.api.onProjectCreateProgress) {
      window.api.onProjectCreateProgress((p) => {
        if (state.generating && p && p.total) updateChunkProgress('chunks', p.done / p.total, p);
      });
    }
    // Библиотека ленивая: список без пикселей, картинки — по требованию.
    // `assetsReady` ждёт открытие карты, чтобы не искать символы в пустом списке.
    assetsReady = loadAssetSettings()
      .then(() => loadFavorites())
      .then(() => loadAssets());
    loadHotkeys();
    loadTextureLibrary();
    // свои типы читаем до настроек новой карты: иначе выбранный тип не узнается
    // Чтение настроек может закончиться после ручного выбора или сброса.
    // В этом случае запоздалый ответ не должен перезаписать форму.
    const initialOptions = new AbortController();
    const onEdit = () => initialOptions.abort();
    const watch = { signal: initialOptions.signal, capture: true };
    el.startScreen.addEventListener('input', onEdit, watch);
    el.startScreen.addEventListener('click', e => {
      if (e.target.closest('button:not([data-start-advanced-tab])')) onEdit();
    }, watch);
    loadWorldTypes().then(() => loadNewMapOptions(initialOptions.signal)).finally(onEdit);
    state.lastAppearancePromise = loadLastAppearance();
    loadTheme();

    // Сохранность: ошибки должны быть видны, копия — писаться сама,
    // а несохранённая работа прошлого запуска — предлагаться к восстановлению.
    installErrorHandlers();
    startAutosave();
    checkRecovery();
  }

  // Сбой инициализации раньше давал пустое окно без единого слова: разметка
  // не достроена, обработчики не навешены, спросить некого. Теперь причина
  // видна на экране и в консоли.
  document.addEventListener('DOMContentLoaded', () => {
    init().catch((err) => {
      console.error(err);
      const box = document.getElementById('app-error');
      const text = document.getElementById('app-error-text');
      if (box && text) {
        text.textContent = T('Stilus не смог запуститься:') + ' ' + ((err && err.message) || err);
        box.hidden = false;
      }
    });
  });
})();
