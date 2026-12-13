/* Electron с изолированными STILUS_TEST_DIR и STILUS_USER_DATA. */
(async () => {
  const s = window.__stilus, act = window.__stilusAction, $ = id => document.getElementById(id);
  const { WorldGen, Hydro, PlateGeom } = window.AF;
  const check = (value, name) => { if (!value) throw Error(name); };
  async function until(fn, name) {
    for (let n = 0; n < 900; n++) {
      if (fn()) return;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw Error(name);
  }
  async function open() {
    const doc = s.doc;
    act('open');
    await until(() => s.doc !== doc && !$('busy').classList.contains('show'), 'Открытие карты');
  }
  async function edit() {
    act('edit-plates');
    $('tectonics-edit').click();
    $('message-ok').click();
    await until(() => s.plateEdit && s.doc.plateEdits, 'Вход в редактор');
  }
  const click = id => $(id).click();
  const change = (id, value, type = 'change') => {
    $(id).value = value;
    $(id).dispatchEvent(new Event(type, { bubbles: true }));
  };
  const mode = value => {
    click('tectonics-toggle');
    document.querySelector('[data-tectonics-section="' + value + '"]').click();
  };
  const slide = value => {
    change('plate-value', value, 'input');
    change('plate-value', value);
  };
  function pointer(type, x, y) {
    const canvas = $('view'), rect = canvas.getBoundingClientRect(), pos = s.view.worldToScreen(x, y);
    canvas.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0,
      buttons: type === 'pointerup' ? 0 : 1, clientX: rect.left + pos.x, clientY: rect.top + pos.y }));
  }
  function place(x, y) {
    click('plate-place');
    pointer('pointerdown', x, y);
    pointer('pointerup', x, y);
  }
  const w = 900, h = 600, seed = 772;
  const world = await WorldGen.generate({ w, h, seed, plates: 4, rivers: 0, landShare: 0.53,
    plateData: [120, 320, 550, 780].map((x, i) => ({ x, y: 300, c: i % 2, vx: i % 2 ? 1 : -1, vy: 0 })) });
  Object.assign(world.params, { rivers: 0.6, climate: {} });
  const water = Hydro.build({ ...world.params, w, h, seed, mask: world.mask, plates: world.plates, hotspots: world.hotspots });
  const file = { app: 'stilus', version: 2, w, h, seed: 991, palette: s.palette, mask: await window.api.deflate(world.mask),
    world: { seed, params: world.params, plates: world.plates, hotspots: world.hotspots }, hydro: Hydro.toJSON(water) };
  check((await window.api.saveMap({ json: JSON.stringify(file) })).ok, 'Исходный файл');
  await open();
  const doc = s.doc, original = JSON.stringify(doc.world), history = s.undo.length;
  const layers = () => [doc.world, doc.mask, doc.hydro, doc.mountains, doc.climate, doc.generatedBiomes, doc.hydroStale];
  const before = layers();
  const shown = s.showPlates;
  await edit();
  mode('hotspot');
  click('plate-remove');
  mode('crust');
  place(435, 300);
  click('plate-cancel');
  check(!doc.plateEdits && !s.plateEdit && s.showPlates === shown &&
    JSON.stringify(doc.world) === original && s.undo.length === history, 'Отмена всего черновика');
  await edit();
  mode('hotspot');
  const draft = doc.plateEdits;
  for (let i = doc.world.hotspots.length; i > 0; i--) click('plate-remove');
  check(!doc.plateDraftHotspots.length && $('plate-value').disabled, 'Удаление всех точек');
  place(170, 250);
  const p = doc.plateDraftHotspots[0];
  check(p && Math.abs(p.x - 170) < 2, 'Добавление точки');
  const step = draft.undo.length;
  pointer('pointerdown', p.x, p.y);
  pointer('pointermove', 200, 210);
  pointer('pointermove', 235, 215);
  pointer('pointerup', 235, 215);
  check(draft.undo.length === step + 1 && Math.abs(doc.plateDraftHotspots[0].x - 235) < 2, 'Перенос одним шагом');
  act('undo');
  check(doc.plateDraftHotspots[0].x === p.x && !s.dirty, 'Отмена переноса');
  click('plate-redo');
  change('plate-value', 0.6, 'input');
  slide(1.6);
  check(doc.plateDraftHotspots[0].strength === 1.6 && draft.undo.length === step + 2, 'Сила одним шагом');
  mode('crust');
  place(435, 300);
  pointer('pointerdown', 435, 300);
  pointer('pointermove', 450, 290);
  pointer('pointerup', 450, 290);
  check(Math.abs(draft.handShapes[0].x - 450) < 2, 'Перенос участка');
  slide(105);
  click('plate-crust-land');
  check(draft.handShapes[0].r === 105 && !draft.handShapes[0].continental, 'Участок коры');
  click('plate-remove');
  click('plate-undo');
  check(draft.handShapes.length === 1, 'Отмена удаления коры');
  mode('boundary');
  const key = PlateGeom.boundaryKey(s.plateDraft, 1, 2);
  const z = s.geoLayer.data.zones.find(z => z.a === 1 && z.b === 2);
  pointer('pointerdown', ...z.to);
  pointer('pointerup', ...z.to);
  check(draft.pair === key, 'Выбор границы на карте');
  slide(80);
  click('plate-remove');
  check(!draft.boundaryOverrides[key], 'Сброс изгиба');
  click('plate-undo');
  check(draft.boundaryOverrides[key] === 0.8 && $('plate-value').value === '80', 'Восстановление изгиба');
  mode('plate');
  document.querySelector('[data-plate="1"]').click();
  click('plate-delete');
  check(!draft.boundaryOverrides[key], 'Удаление связанной границы');
  click('plate-undo');
  check(draft.boundaryOverrides[key] === 0.8 && s.plateDraft.length === 4, 'Восстановление плиты');
  mode('boundary');
  const generate = WorldGen.generate;
  let preview;
  WorldGen.generate = (opts, cb) => { preview = opts; return generate(opts, cb); };
  try {
    click('plate-preview');
    slide(65);
    await until(() => !s.platePreviewBusy, 'Устаревшее превью');
    check(!s.platePreviewShown, 'Принята устаревшая миниатюра');
    click('plate-preview');
    await until(() => !s.platePreviewBusy && s.platePreviewShown, 'Предпросмотр');
    check(preview.hotspotData.length === 1 && preview.hotspotData[0].strength === 1.6 &&
      preview.crust.handShapes[0].r === 42 && preview.crust.boundaryOverrides[key] === 0.65, 'Масштаб предпросмотра');
  } finally { WorldGen.generate = generate; }
  check(JSON.stringify(doc.world) === original && !s.dirty, 'Утечка черновика');
  act('save');
  await until(() => !$('busy').classList.contains('show'), 'Сохранение при открытом черновике');
  const unedited = JSON.parse((await window.api.openMap()).json);
  check(s.plateEdit && !unedited.world.params.crust.handShapes && !unedited.world.params.crust.boundaryOverrides &&
    JSON.stringify(unedited.world.hotspots) === JSON.stringify(doc.world.hotspots), 'Файл содержит неприменённые правки');
  const coast = JSON.stringify(s.geoLayer.data.zones.map(z => z.from));
  const track = JSON.stringify(s.geoLayer.data.oldCenters.map(p => [p.x, p.y]));
  const build = Hydro.build;
  try {
    Hydro.build = () => { throw Error('Проверка отката гидросети'); };
    click('plate-apply'); click('message-ok');
    await until(() => !s.generating && $('message-text').textContent.includes('Проверка отката гидросети'), 'Обработка ошибки');
    click('message-ok');
    check(before.every((v, i) => v === layers()[i]) && s.plateEdit && draft === doc.plateEdits &&
      s.undo.length === history && !s.dirty, 'Откат после ошибки пересборки');
  } finally { Hydro.build = build; }
  click('plate-apply'); click('message-ok');
  await until(() => !s.plateEdit && !s.generating, 'Пересборка');
  const after = layers(), crust = doc.world.params.crust;
  check(!doc.plateEdits && doc.world.hotspots.length === 1 && doc.world.hotspots[0].strength === 1.6 &&
    crust.handShapes[0].r === 105 && crust.boundaryOverrides[key] === 0.65, 'Данные после применения');
  check(s.undo.length === history + 1 && doc.hydro !== before[2] && doc.climate && doc.mountains, 'Связанные слои');
  check(doc.world.hotspots[0].centers.length && track === JSON.stringify(doc.world.hotspots[0].centers.map(p => [p.x, p.y])),
    'Цепочка островов отличается от черновика');
  const depth = doc.oceanDepths().data.slice();
  act('undo');
  await until(() => s.redo.length, 'Отмена пересборки');
  check(before.every((v, i) => v === layers()[i]), 'Не все слои вернулись');
  act('redo');
  await until(() => s.undo.length === history + 1, 'Повтор пересборки');
  check(after.every((v, i) => v === layers()[i]), 'Не все слои повторились');
  act('save');
  await until(() => !s.dirty && !$('busy').classList.contains('show'), 'Сохранение');
  await open();
  check(JSON.stringify(s.doc.world.params.crust) === JSON.stringify(crust) &&
    JSON.stringify(s.doc.world.hotspots) === JSON.stringify(doc.world.hotspots) &&
    doc.mask.every((v, i) => v === s.doc.mask[i]) && depth.every((v, i) => v === s.doc.oceanDepths().data[i]), 'Повторное открытие');
  await edit();
  mode('boundary');
  change('plate-object', key);
  check($('plate-value').value === '65' && JSON.stringify(s.geoLayer.data.zones.map(z => z.from)) === coast, 'Геометрия после открытия');
  const boundaries = $('plate-object').length, bend = $('plate-value').value;
  mode('hotspot');
  click('plate-remove');
  mode('crust');
  click('plate-remove');
  mode('boundary');
  click('plate-remove');
  click('plate-apply'); click('message-ok');
  await until(() => !s.plateEdit && !s.generating, 'Применение удаления');
  act('save');
  await until(() => !s.dirty && !$('busy').classList.contains('show'), 'Сохранение удаления');
  await open();
  check(s.doc.world.hotspots.length === 0 && !s.doc.world.params.crust.handShapes &&
    !s.doc.world.params.crust.boundaryOverrides, 'Удалённые данные появились снова');
  await edit();
  mode('hotspot');
  check($('plate-object').disabled && $('plate-remove').disabled && !$('plate-place').disabled, 'Пустой список');
  place(245, 180);
  slide(1.25);
  click('plate-preview');
  await until(() => !s.platePreviewBusy && s.platePreviewShown, 'Повторный предпросмотр');
  return { ok: true, seed, boundaries, bend, depth: depth.length, emptyAfterOpen: s.doc.world.hotspots.length === 0 };
})()
