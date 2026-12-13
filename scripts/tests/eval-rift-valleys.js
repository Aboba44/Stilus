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
    { x: 500, y: 80, vx: 0, vy: 2, c: 1 }, { x: 490, y: 575, vx: 0, vy: -1, c: 0 }
  ];
  const world = await WorldGen.generate({ w, h, seed, worldType: 'supercontinent', plates: 4, plateData, landShare: 0.64, rivers: 0 });
  check(world.params.tectonicVersion === 6 && world.params.crust.shapes.length, 'Версия нового мира и области коры');
  delete world.params.crust;
  delete world.params.bathymetryVersion;
  Object.assign(world.params, { tectonicVersion: 2, rivers: 0.55, climate: {} });
  const water = Hydro.build({ ...world.params, w, h, seed, mask: world.mask, plates: world.plates, hotspots: world.hotspots });
  const hand = water.rivers[0];
  hand.name = 'Контрольный приток';
  hand.source = 'hand';
  const file = { app: 'stilus', version: 2, w, h, seed: 991, palette: s.palette, mask: await window.api.deflate(world.mask),
    world: { seed, params: world.params, plates: world.plates, hotspots: world.hotspots }, hydro: Hydro.toJSON(water) };
  const saved = await window.api.saveMap({ json: JSON.stringify(file) });
  check(saved.ok, 'Создание старой карты');
  await open();
  check(s.doc.world.params.tectonicVersion === 2, 'Открытие изменило версию');
  check(!s.doc.oceanDepths(), 'На старой карте самопроизвольно изменились глубины');
  file.world.params.tectonicVersion = 3;
  const previousWater = Hydro.build({ ...file.world.params, w, h, seed, mask: world.mask, plates: world.plates, hotspots: world.hotspots });
  Object.assign(previousWater.rivers[0], { name: hand.name, source: 'hand' });
  file.hydro = Hydro.toJSON(previousWater);
  const coarse = previousWater.elevCoarse;
  file.world.terrainCoarse = { w: coarse.gw, h: coarse.gh, cell: coarse.cell, max: coarse.max,
    elev: await window.api.deflate(coarse.data) };
  check((await window.api.saveMap({ json: JSON.stringify(file) })).ok, 'Сохранение карты v3');
  await open();
  const restored = s.doc.hydro?.elevCoarse;
  check(s.doc.world.params.tectonicVersion === 3 && restored?.max === coarse.max &&
    restored.data.length === coarse.data.length && coarse.data.every((v, i) => v === restored.data[i]), 'Открытие карты v3 изменило рельеф');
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
  check(doc.world.params.tectonicVersion === 6 && depths && doc.climate === hydro.climate, 'Рельеф после пересборки');
  const foreland = hydro.tectonics.forelandDepth;
  check(foreland?.some(v => v > 0.01), 'На материке нет предгорного прогиба');
  // Миниатюра показывает рельеф плит. После построения островов генератор
  // также добавляет поднятия горячих точек. Сверяем вклад самих плит отдельно.
  const crust = doc.world.params.crust;
  const plateRelief = build({ w, h, seed, plates: doc.world.plates, tectonicVersion: 6, crust });
  check(foreland.every((v, i) => v === 0 || v === preview.forelandDepth[i]) &&
    plateRelief.uplift.every((v, i) => v === preview.uplift[i] && hydro.tectonics.uplift[i] >= v),
    'Рельеф плит в предпросмотре и после пересборки');
  let dry = 0;
  for (let i = 0; i < depths.length; i++) if (depths[i] > 0) {
    check(preview.riftDepth[i] === depths[i], 'Дно сместилось относительно предпросмотра');
    if (doc._terrain.land[i]) check(doc._terrain.tectonics.riftDepth[i] === depths[i], 'Редактор использовал seed фактуры');
    dry++;
  }
  check(dry > 10, 'На материке нет долины');
  check(hydro.rivers.some(r => r.source === 'hand' && r.name === hand.name), 'Потеря ручной реки');
  const savedHeights = hydro.elevCoarse.data.slice(), savedRivers = JSON.stringify(hydro.rivers);
  const bottom = doc.oceanDepths().data.slice();
  act('save'); await until(() => !s.dirty && !$('busy').classList.contains('show'), 'Сохранение');
  await open();
  check(s.doc.world.params.tectonicVersion === 6 && JSON.stringify(crust) === JSON.stringify(s.doc.world.params.crust) &&
    savedHeights.every((v, i) => v === s.doc.hydro.elevCoarse.data[i]),
    'Высоты изменились при открытии');
  check(JSON.stringify(s.doc.hydro.rivers) === savedRivers, 'Русла изменились при открытии');
  $('map-mode').value = 'heights';
  $('map-mode').dispatchEvent(new Event('change', { bubbles: true }));
  check(s.visibility.heights, 'Не включился вид высот');
  await until(() => !$('depth-legend').hidden && !$('height-legend').hidden, 'Шкала глубин');
  const grid = s.doc.oceanDepths();
  check(grid.data.length === bottom.length && bottom.every((v, i) => v === grid.data[i]), 'Сохранение глубин');
  const sample = bottom.findIndex((v, i) => v > 4000 && i % grid.gw > 35 && i % grid.gw < grid.gw - 35 &&
    Math.floor(i / grid.gw) > 35 && Math.floor(i / grid.gw) < grid.gh - 35);
  check(sample >= 0, 'Контрольная точка в океане');
  const x = (sample % grid.gw + 0.5) * grid.cell, y = (Math.floor(sample / grid.gw) + 0.5) * grid.cell;
  const image = new ImageData(w, h);
  s.doc.renderInto(image, w, h, 0, 0, 1, 1);
  act('export');
  await until(() => $('status-dirty').textContent.includes('PNG'), 'Экспорт глубин');
  const png = new Image();
  png.src = new URL('export.png', 'file:///' + saved.path.replaceAll('\\', '/')).href;
  await png.decode();
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(png, 0, 0);
  const pixels = ctx.getImageData(0, 0, w, h).data;
  let compared = 0;
  for (let i = 0; i < bottom.length; i++) {
    if (!bottom[i]) continue;
    const px = (i % grid.gw + 0.5) * grid.cell, py = (Math.floor(i / grid.gw) + 0.5) * grid.cell;
    const start = (py * w + px) * 4;
    if (image.data[start + 3] !== 255) continue;
    for (let c = 0; c < 3; c++) check(pixels[start + c] === image.data[start + c], 'Цвет глубины в PNG');
    compared++;
  }
  check(compared > 1000, 'Проверка экспорта океана');
  $('atlas-inspect').click();
  const point = s.view.worldToScreen(x, y), bounds = $('view').getBoundingClientRect();
  for (const type of ['pointerdown', 'pointerup']) $('view').dispatchEvent(new PointerEvent(type, {
    bubbles: true, pointerId: 81, pointerType: 'mouse', button: 0, buttons: type === 'pointerdown' ? 1 : 0,
    clientX: bounds.left + point.x, clientY: bounds.top + point.y
  }));
  const chosen = window.AF.SeasonView.point;
  check(chosen && $('climate-inspection').textContent.includes('Глубина океана · ' +
    s.doc.oceanDepthAt(chosen.x, chosen.y) + ' м'), 'Глубина в карточке');
  $('climate-close').click();
  document.querySelector('[data-tool="land"]').click();
  document.querySelector('[data-draw-method="rectangle"]').click();
  const history = s.undo.length;
  for (const [type, delta] of [['pointerdown', -8], ['pointermove', 8], ['pointerup', 8]]) {
    const p = s.view.worldToScreen(x + delta, y + delta);
    const rect = $('view').getBoundingClientRect();
    $('view').dispatchEvent(new PointerEvent(type, {
      bubbles: true, pointerId: 82, pointerType: 'mouse', button: 0, buttons: type === 'pointerup' ? 0 : 1,
      clientX: rect.left + p.x, clientY: rect.top + p.y
    }));
  }
  await until(() => s.undo.length === history + 1, 'Новый остров');
  check(s.doc.oceanDepths().data[sample] === 0, 'Обновление дна после мазка');
  act('undo');
  await until(() => s.redo.length, 'Отмена острова');
  check(bottom.every((v, i) => v === s.doc.oceanDepths().data[i]), 'Восстановление дна после отмены');
  act('edit-plates');
  if ($('geo-volcanoes').checked) $('geo-volcanoes').click();
  const zones = s.geoLayer.data.zones.filter(z => z.a === 0 && z.b === 2 && z.motion === 'converge');
  function inspect(zone, description) {
    check(zone, 'Отсутствует участок ' + description);
    const view = $('view'), rect = view.getBoundingClientRect();
    const p = s.view.worldToScreen((zone.from[0] + zone.to[0]) / 2, (zone.from[1] + zone.to[1]) / 2);
    view.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0,
      clientX: rect.left + p.x, clientY: rect.top + p.y }));
    check($('geo-card').textContent.includes(description), 'Карточка границы: ' + description);
  }
  inspect(zones.find(z => z.crustA && z.crustB), 'Столкновение континентальной коры');
  inspect(zones.find(z => z.crustA !== z.crustB), 'погружается под соседнюю');
  const selected = s.geoSelection;
  return { ok: true, dry, compared, depth: bottom[sample], rivers: hydro.rivers.length, cells: savedHeights.length,
    subduction: selected.from, collision: zones.find(z => z.crustA && z.crustB).from };
})();
