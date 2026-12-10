/* Electron, отдельные STILUS_TEST_DIR и STILUS_USER_DATA. */
(async () => {
  const s = window.__stilus, act = window.__stilusAction, $ = id => document.getElementById(id);
  const { WorldGen, Hydro } = window.AF;
  const check = (v, message) => { if (!v) throw Error(message); };
  async function until(fn, message) {
    for (let i = 0; i < 1200; i++) {
      if (fn()) return;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw Error(message);
  }
  async function open() {
    const previous = s.doc;
    act('open');
    await until(() => s.doc !== previous && !$('busy').classList.contains('show'), 'Карта не открылась');
  }
  const w = 1000, h = 640, seed = 772;
  const plateData = [
    { x: 350, y: 310, vx: -1, vy: 0, c: 1 }, { x: 650, y: 310, vx: 1, vy: 0, c: 1 },
    { x: 500, y: 80, vx: 0, vy: 1, c: 1 }, { x: 490, y: 575, vx: 0, vy: -1, c: 0 }
  ];
  const world = await WorldGen.generate({ w, h, seed, worldType: 'supercontinent', plates: 4, plateData, landShare: 0.64, rivers: 0 });
  check(world.params.tectonicVersion === 3, 'Версия нового мира');
  Object.assign(world.params, { tectonicVersion: 2, rivers: 0.55, climate: {} });
  const water = Hydro.build({ ...world.params, w, h, seed, mask: world.mask, plates: world.plates, hotspots: world.hotspots });
  const hand = water.rivers[0];
  hand.name = 'Контрольный приток';
  hand.source = 'hand';
  const file = { app: 'stilus', version: 2, w, h, seed: 991, palette: s.palette, mask: await window.api.deflate(world.mask),
    world: { seed, params: world.params, plates: world.plates, hotspots: world.hotspots }, hydro: Hydro.toJSON(water) };
  check((await window.api.saveMap({ json: JSON.stringify(file) })).ok, 'Создание старой карты');
  await open();
  check(s.doc.world.params.tectonicVersion === 2, 'Открытие изменило версию');
  act('edit-plates');
  $('tectonics-edit').click(); $('message-ok').click();
  await until(() => s.plateEdit, 'Редактирование плит');
  $('plate-speed').value = '1.1';
  $('plate-speed').dispatchEvent(new Event('input'));
  let preview;
  const tectonics = window.AF.Tectonics, build = tectonics.build;
  tectonics.build = opts => (preview = build(opts));
  try {
    $('plate-preview').click();
    await until(() => preview && !s.platePreviewBusy, 'Расчёт предпросмотра');
  } finally { tectonics.build = build; }
  check(preview.riftDepth?.some(v => v > 0.1), 'В черновике нет рифта');
  $('plate-apply').click(); $('message-ok').click();
  await until(() => !s.plateEdit && !s.generating, 'Пересборка');
  const doc = s.doc, hydro = doc.hydro, depths = hydro.tectonics?.riftDepth;
  check(doc.world.params.tectonicVersion === 3 && depths && doc.climate === hydro.climate, 'Рельеф после пересборки');
  let dry = 0;
  for (let i = 0; i < depths.length; i++) if (depths[i] > 0) {
    check(preview.riftDepth[i] === depths[i], 'Дно сместилось относительно предпросмотра');
    if (doc._terrain.land[i]) check(doc._terrain.tectonics.riftDepth[i] === depths[i], 'Редактор использовал seed фактуры');
    dry++;
  }
  check(dry > 10, 'На материке нет долины');
  check(hydro.rivers.some(r => r.source === 'hand' && r.name === hand.name), 'Потеря ручной реки');
  const savedHeights = hydro.elevCoarse.data.slice(), savedRivers = JSON.stringify(hydro.rivers);
  act('save'); await until(() => !s.dirty && !$('busy').classList.contains('show'), 'Сохранение');
  await open();
  check(s.doc.world.params.tectonicVersion === 3 && savedHeights.every((v, i) => v === s.doc.hydro.elevCoarse.data[i]),
    'Высоты изменились при открытии');
  check(JSON.stringify(s.doc.hydro.rivers) === savedRivers, 'Русла изменились при открытии');
  return { ok: true, dry, rivers: hydro.rivers.length, cells: savedHeights.length };
})();
