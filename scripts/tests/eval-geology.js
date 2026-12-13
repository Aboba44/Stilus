/* Запуск через STILUS_EVAL_FILE с изолированными TEST_DIR и USER_DATA. */
(async () => {
  const $ = id => document.getElementById(id);
  const state = window.__stilus;
  const act = name => window.__stilusAction(name);
  const assert = (v, message) => { if (!v) throw Error(message); };
  async function until(test, message) {
    for (let i = 0; i < 1200; i++) {
      if (test()) return;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw Error(message);
  }
  document.querySelector('#start-sizes [data-step="xs"]').click();
  $('start-create').click();
  await until(() => state.hasMap && !state.generating && $('start-screen').hidden &&
    !$('busy').classList.contains('show'), 'Не создана карта');
  const doc = state.doc, w = doc.w, h = doc.h;
  doc.world.seed = 457;
  // Фикстура задаёт тип всей плиты по правилам прежнего формата.
  doc.world.params.tectonicVersion = 4;
  delete doc.world.params.crust;
  const spot = { x: w * .2, y: h * .5, strength: 1 };
  doc.world.hotspots = [spot];
  doc.world.plates = [
    { x: w * .2, y: h * .5, vx: 1, vy: 0, c: 0 },
    { x: w * .52, y: h * .5, vx: -1, vy: 0, c: 1 },
    { x: w * .85, y: h * .5, vx: -1, vy: 2, c: 1 }
  ];
  act('edit-plates');
  const data = state.geoLayer.data;
  const arcCenters = data.volcanoes.filter(v => !v.hotspot);
  assert(arcCenters.length && arcCenters.every(v => v.upper === 1), 'Сторона дуги');
  assert(data.oldCenters.length === 4 && data.oldCenters.every(p => p.x > spot.x && p.y === spot.y), 'След на восток');
  assert(data.zones.some(z => z.high && z.from[0] > w * .6), 'Нет активной полосы сдвига');
  assert(!data.zones.some(z => Math.abs(z.from[0] - w * .2) < data.width), 'Полоса в глубине плиты');
  const arc = JSON.stringify(data.volcanoes);
  function clickAt(x, y) {
    const view = $('view'), rect = view.getBoundingClientRect(), p = state.view.worldToScreen(x, y);
    view.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0,
      clientX: rect.left + p.x, clientY: rect.top + p.y }));
  }
  const card = () => $('geo-card').textContent;
  const middle = z => Math.abs((z.from[1] + z.to[1]) / 2 - h / 2);
  const boundary = test => data.zones.filter(test).sort((a, b) => middle(a) - middle(b))[0];
  function selectZone(z) { clickAt((z.from[0] + z.to[0]) / 2, (z.from[1] + z.to[1]) / 2); }
  $('geo-volcanoes').click();
  selectZone(boundary(z => z.sinking === 0));
  assert(card().includes('Сближение') && card().includes('Плита 1 погружается'), 'Карточка субдукции');
  const transform = boundary(z => z.motion === 'slide' && z.a === 1);
  selectZone(transform);
  assert(card().includes('Сдвиг вдоль границы') && card().includes('Высокая'), 'Карточка разлома');
  clickAt(w * .8, h * .6);
  assert(!state.geoSelection, 'Выбрана далёкая граница');
  $('geo-volcanoes').click();
  const old = data.oldCenters.at(-1);
  clickAt(old.x, old.y);
  assert(card().includes('Центр 5 из 5') && state.geoSelection.chain === 0, 'Порядок центров');
  const arcVolcano = arcCenters[Math.floor(arcCenters.length / 2)];
  clickAt(arcVolcano.x, arcVolcano.y);
  assert(card().includes('дуги субдукции'), 'Происхождение дуги');
  const section = name => {
    $('tectonics-toggle').click();
    document.querySelector('[data-tectonics-section="' + name + '"]').click();
  };
  async function startEditing(name) {
    section(name);
    if (!state.plateEdit) {
      $('tectonics-edit').click();
      if (!$('message-dialog').hidden) $('message-ok').click();
      await until(() => state.plateEdit, 'Редактирование ' + name);
    }
  }
  assert($('geo-new').hidden && !$('geo-card').querySelector('button'), 'В просмотре доступны правки');
  await startEditing('events');
  $('geo-new').click();
  selectZone(transform);
  $('geo-date').value = '312';
  $('geo-note').value = 'Обрушилась башня';
  $('geo-add').click();
  assert(doc.plateEdits.geologicEvents?.length === 1, 'Нет землетрясения');
  $('geo-new').click();
  selectZone(transform);
  $('geo-date').value = 'Год кометы';
  $('geo-add').click();
  selectZone(transform);
  const choices = $('geo-card').querySelectorAll('button');
  assert(choices.length === 2, 'Выбор двух событий в одном месте');
  choices[1].click();
  assert($('geo-date').value === 'Год кометы', 'Выбрана другая запись');
  $('geo-date').value = 'Весна года кометы';
  $('geo-note').value = 'Восстановили гавань';
  $('geo-add').click();
  assert(doc.plateEdits.geologicEvents[1].note === 'Восстановили гавань', 'Исправление последствий');
  await act('undo');
  assert(!doc.plateEdits.geologicEvents[1].note && doc.plateEdits.geologicEvents[1].date === 'Год кометы', 'Отмена исправления');
  await act('redo');
  $('geo-events').querySelector('button').click();
  assert(state.view.cx === doc.plateEdits.geologicEvents[0].x && $('geo-date').value === '312', 'Переход из журнала');
  $('geo-delete').click();
  assert(doc.plateEdits.geologicEvents.length === 1 && doc.plateEdits.geologicEvents[0].date === 'Весна года кометы', 'Удаление соседней записи');
  await act('undo');
  assert(doc.plateEdits.geologicEvents.length === 2 && doc.plateEdits.geologicEvents[0].date === '312', 'Отмена удаления');
  await act('redo');
  state.view.fit(doc);
  section('volcano');
  const volcano = data.volcanoes.find(v => v.hotspot);
  clickAt(volcano.x, volcano.y);
  $('view').dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0 }));
  assert(card().includes('Вулкан горячей точки'), 'Происхождение горячей точки');
  $('geo-card').querySelector('button').click();
  assert($('geo-kind').value === 'eruption' && !$('geo-add').disabled, 'Извержение из карточки');
  $('geo-add').click();
  assert(doc.plateEdits.geologicEvents.length === 2 && doc.plateEdits.geologicEvents[1].x === spot.x && doc.plateEdits.geologicEvents[1].y === spot.y, 'Извержение горячей точки');
  const events = JSON.stringify(doc.plateEdits.geologicEvents);
  await act('undo');
  assert(doc.plateEdits.geologicEvents.length === 1, 'Отмена');
  await act('redo');
  assert(JSON.stringify(doc.plateEdits.geologicEvents) === events, 'Повтор');
  assert(!doc.geologicEvents?.length, 'Изменения попали в документ до применения');
  $('plate-apply').click();
  assert(JSON.stringify(doc.geologicEvents) === events, 'Применение журнала');
  await act('save');
  await until(() => !state.dirty, 'Сохранение');
  await act('open');
  await until(() => state.doc !== doc && !$('busy').classList.contains('show'), 'Открытие');
  assert(JSON.stringify(state.doc.geologicEvents) === events, 'События изменились после открытия');
  act('edit-plates');
  assert(JSON.stringify(state.geoLayer.data.volcanoes) === arc, 'Сдвинулась дуга');
  await startEditing('events');
  clickAt(spot.x, spot.y);
  assert(state.geoEditing?.kind === 'eruption', 'Открытие записи по метке');
  assert(state.geoEditing.source && $('geo-position').textContent.includes('Источник сейчас'), 'Связь с вулканом в файле');
  assert(JSON.stringify(state.geoLayer.data.oldCenters) === JSON.stringify(data.oldCenters), 'След после открытия');
  section('plate');
  $('plate-angle').value = '90';
  $('plate-angle').dispatchEvent(new Event('input'));
  const turned = state.geoLayer.data;
  assert(turned.oldCenters.length === 4 && turned.oldCenters.every(p =>
    Math.abs(p.x - spot.x) < 1e-8 && p.y > spot.y), 'След после поворота');
  assert(turned.volcanoes.some(v => v.hotspot && v.x === spot.x && v.y === spot.y), 'Сместился активный центр');
  let previewParams;
  const generate = window.AF.WorldGen.generate;
  window.AF.WorldGen.generate = (...args) => { previewParams = args[0]; return generate(...args); };
  try {
    $('plate-preview').click();
    await until(() => previewParams && !state.platePreviewBusy, 'Предпросмотр');
    assert(previewParams.plateData.every((p, i) => Math.abs(p.x / previewParams.w - state.plateDraft[i].x / w) < 1e-8
      && Math.abs(p.y / previewParams.h - state.plateDraft[i].y / h) < 1e-8), 'Координаты превью');
    assert(previewParams.hotspotData[0].x / previewParams.w === spot.x / w, 'Горячая точка в превью');
  } finally { window.AF.WorldGen.generate = generate; }
  $('plate-cancel').click();
  act('edit-plates');
  assert(JSON.stringify(state.geoLayer.data.oldCenters) === JSON.stringify(data.oldCenters), 'Отмена правки направления');
  await startEditing('volcano');
  clickAt(arcVolcano.x, arcVolcano.y);
  $('view').dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0 }));
  $('geo-card').querySelector('button').click();
  $('geo-date').value = 'До перестройки';
  $('geo-add').click();
  const historical = JSON.stringify(state.doc.plateEdits.geologicEvents.at(-1));
  section('plate');
  $('plate-continental').click();
  $('plate-apply').click();
  $('message-ok').click();
  await until(() => !state.plateEdit && !state.generating && !$('busy').classList.contains('show'), 'Пересборка плит');
  await startEditing('events');
  clickAt(arcVolcano.x, arcVolcano.y);
  assert($('geo-position').textContent.includes('Источник отсутствует') && JSON.stringify(state.geoEditing) === historical,
    'Историческая запись потерялась после исчезновения вулкана');
  $('plate-cancel').click();
  // Обычная большая карта прежнего формата: реальный файл без поля событий.
  const legacy = JSON.parse((await window.api.openMap()).json);
  delete legacy.geologicEvents;
  legacy.w = 4800;
  legacy.h = 3200;
  legacy.mask = await window.api.deflate(new Uint8Array(legacy.w * legacy.h));
  Object.assign(legacy, { hydro: null, mountains: null });
  legacy.world.terrainCoarse = null;
  legacy.world.hotspots = [];
  delete legacy.world.params.tectonicVersion;
  for (const p of legacy.world.plates) {
    p.x *= legacy.w / w;
    p.y *= legacy.h / h;
    p.c = 1;
  }
  assert((await window.api.saveMap({ json: JSON.stringify(legacy) })).ok, 'Тестовая старая карта');
  const previous = state.doc;
  act('open');
  if (state.dirty) $('message-ok').click();
  await until(() => state.doc !== previous && !$('busy').classList.contains('show'), 'Загрузка старой карты');
  act('edit-plates');
  assert(!state.doc.geologicEvents.length && !state.geoLayer.data.volcanoes.length, 'Совместимость');
  await startEditing('events');
  $('geo-new').click();
  $('geo-kind').value = 'eruption';
  $('geo-kind').dispatchEvent(new Event('change'));
  assert($('geo-position').textContent.includes('нет активных вулканов') && $('geo-add').disabled, 'Мир без вулканов');
  $('geo-cancel').click();
  $('plate-cancel').click();
  act('edit-plates');
  const canvas = $('view'), rect = canvas.getBoundingClientRect();
  const zone = state.geoLayer.data.zones.filter(z => z.motion === 'slide' && z.a === 1)
    .sort((a, b) => Math.abs(a.from[1] - legacy.h / 2) - Math.abs(b.from[1] - legacy.h / 2))[0];
  const mid = { x: (zone.from[0] + zone.to[0]) / 2, y: (zone.from[1] + zone.to[1]) / 2 };
  const screen = state.view.worldToScreen(mid.x, mid.y);
  const mouse = { clientX: rect.left + screen.x, clientY: rect.top + screen.y };
  const cached = state.geoLayer.data;
  const initialZoom = state.view.zoom;
  canvas.dispatchEvent(new WheelEvent('wheel', { ...mouse, deltaY: -120, bubbles: true, cancelable: true }));
  const cxBeforePan = state.view.cx;
  canvas.dispatchEvent(new PointerEvent('pointerdown', { ...mouse, button: 1, bubbles: true }));
  for (let i = 1; i <= 25; i++) canvas.dispatchEvent(new PointerEvent('pointermove', {
    ...mouse, clientX: mouse.clientX + i, buttons: 4, bubbles: true }));
  canvas.dispatchEvent(new PointerEvent('pointerup', { ...mouse, button: 1, bubbles: true }));
  selectZone(zone);
  assert(state.view.zoom !== initialZoom && state.view.cx !== cxBeforePan, 'Камера не переместилась');
  assert(state.geoLayer.data === cached && card().includes('Сдвиг вдоль границы'), 'Выбор после зума и сдвига на 4800×3200');
  $('tectonics-overview-close').click();
  act('project-save');
  await until(() => state.chunkProject && !state.doc.mask && !$('busy').classList.contains('show'), 'Открытие проекта-чанков');
  act('edit-plates');
  selectZone(zone);
  assert(state.tectonicsOverview && card().includes('Сдвиг вдоль границы') && $('tectonics-edit').hidden &&
    $('geo-history').hidden && !state.dirty, 'Обзор плит в чанках');
  return { ok: true, arc: arcCenters.length, oldCenters: turned.oldCenters.length, largeMap: [legacy.w, legacy.h] };
})();
