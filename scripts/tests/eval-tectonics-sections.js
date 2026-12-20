/* Electron с изолированными STILUS_TEST_DIR и STILUS_USER_DATA. */
(async () => {
  const s = window.__stilus, act = window.__stilusAction, $ = id => document.getElementById(id);
  const { WorldGen, Hydro } = window.AF;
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
  const click = id => $(id).click();
  const change = (id, value, type = 'change') => {
    $(id).value = value;
    $(id).dispatchEvent(new Event(type, { bubbles: true }));
  };
  const mode = value => {
    click('tectonics-toggle');
    document.querySelector('[data-tectonics-section="' + value + '"]').click();
  };
  function pointer(type, x, y) {
    const canvas = $('view'), rect = canvas.getBoundingClientRect(), pos = s.view.worldToScreen(x, y);
    canvas.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0,
      buttons: type === 'pointerup' ? 0 : 1, clientX: rect.left + pos.x, clientY: rect.top + pos.y }));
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
  const camera = () => [s.view.cx, s.view.cy, s.view.zoom].join('/');
  const clickMap = (x, y) => {
    pointer('pointerdown', x, y);
    pointer('pointerup', x, y);
  };
  const start = async () => {
    click('tectonics-edit');
    if (!$('message-dialog').hidden) click('message-ok');
    await until(() => s.plateEdit && s.doc.plateEdits, 'Общий черновик');
  };
  const sections = ['overview', 'plate', 'boundary', 'crust', 'volcano', 'hotspot', 'events'];
  check($('tectonics-toggle').nextElementSibling === $('climate-toggle') &&
    $('tectonics-drawer').contains($('tectonics-tool')), 'Расположение меню');
  click('tectonics-toggle');
  document.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Escape' }));
  check($('tectonics-drawer').inert, 'Esc закрывает меню');
  const startCamera = camera();
  for (const section of sections) {
    mode(section);
    check(s.tectonicsSection === section && s.tectonicsOverview && !s.plateEdit &&
      $('tectonics-controls').hidden && $('geo-new').hidden && !$('tectonics-inspect').hidden, 'Защита просмотра ' + section);
    check($('draw-method-toggle').disabled && $('tectonics-drawer').inert && camera() === startCamera, 'Контекст ' + section);
    clickMap(395, 270);
    const info = $('geo-card').textContent;
    check(info.includes('Плита') && info.includes('кора') && info.includes('граница') &&
      info.includes('активность'), 'Сведения о месте ' + section + ' ' + info);
  }
  check(s.undo.length === history && !s.dirty && original === JSON.stringify(doc.world), 'Просмотр изменил мир');
  mode('volcano');
  await start();
  const edit = doc.plateEdits;
  const prior = s.geoLayer.data.volcanoes.length;
  click('volcano-add');
  clickMap(350, 250);
  const source = edit.volcanoSource;
  check(source.startsWith('manual/') && s.geoLayer.data.volcanoes.length === prior + 1, 'Размещение');
  change('volcano-name', 'Этна');
  change('volcano-radius', 18, 'input');
  change('volcano-radius', 26, 'input');
  change('volcano-radius', 26);
  click('volcano-active');
  const cone = () => edit.volcanoEdits[source];
  check(cone().name === 'Этна' && cone().radius === 26 && !cone().active && edit.undo.length === 4, 'Свойства вулкана');
  click('plate-undo');
  check(cone().active, 'Отмена активности');
  click('plate-redo');
  check(!cone().active, 'Повтор активности');
  click('volcano-active');
  pointer('pointerdown', cone().x, cone().y);
  pointer('pointermove', 365, 280);
  pointer('pointermove', 385, 295);
  pointer('pointerup', 385, 295);
  check(Math.abs(cone().x - 385) < 2 && edit.undo.length === 6, 'Перенос вулкана');
  click('tectonics-view');
  check(!s.plateEdit && s.tectonicsOverview && doc.plateEdits === edit, 'Сохранение черновика в просмотре');
  click('tectonics-inspect');
  clickMap(cone().x, cone().y);
  check($('geo-card').textContent.includes('Этна') && !$('geo-card').querySelector('button'), 'Просмотр вулкана');
  await start();
  clickMap(cone().x, cone().y);
  $('geo-card').querySelector('button').click();
  check(s.tectonicsSection === 'events' && s.geoPoint.source === source, 'Переход из вулкана в журнал');
  change('geo-date', '312');
  change('geo-note', 'Облако пепла');
  mode('crust');
  check($('plate-apply').textContent === 'Продолжить запись события', 'Защита незаписанного события');
  click('plate-apply');
  check(s.tectonicsSection === 'events' && $('plate-apply').disabled, 'Возврат к незавершённой записи');
  check($('geo-date').value === '312' && $('geo-note').value === 'Облако пепла' &&
    s.geoPoint?.source === source, 'Черновик незавершённой записи');
  click('geo-add');
  check(edit.geologicEvents[0].source === source && !doc.geologicEvents.length, 'Черновая запись');
  check(s.view.geoPreview?.geologicEvents === edit.geologicEvents, 'Предпросмотр журнала');
  click('climate-toggle'); click('climate-tool');
  check(!$('message-dialog').hidden && $('message-text').textContent.includes('неприменённые'), 'Предупреждение о потере черновика');
  click('message-cancel');
  check(!s.climatePanel && doc.plateEdits === edit, 'Отказ от выхода');
  mode('plate');
  click('plate-continental');
  mode('crust');
  click('plate-place');
  clickMap(410, 300);
  mode('hotspot');
  mode('boundary');
  mode('overview');
  check(s.tectonicsOverview && doc.plateEdits === edit && camera() === startCamera && !s.dirty &&
    $('plate-apply').textContent === 'Пересобрать мир' && !edit.placing, 'Общий черновик и камера');
  mode('events');
  check(!s.plateEdit && $('geo-events').children.length === 1 && $('geo-new').hidden, 'Журнал в просмотре');
  click('plate-apply'); click('message-ok');
  await until(() => !s.generating && !doc.plateDraft, 'Общая пересборка');
  const verify = d => d.volcanoEdits?.[source]?.name === 'Этна' && d.volcanoEdits[source].radius === 26 &&
    d.geologicEvents?.[0]?.source === source && d.world.params.crust.handShapes?.length === 1;
  check(!s.view.geoPreview && verify(doc) && s.undo.length === history + 1, 'Общий шаг применения');
  act('undo');
  await until(() => s.redo.length, 'Отмена');
  check(!doc.volcanoEdits?.[source] && !doc.geologicEvents.length && JSON.stringify(doc.world) === original, 'Отмена всех слоёв');
  act('redo');
  await until(() => !s.redo.length, 'Повтор');
  check(verify(doc), 'Повтор всех слоёв');
  act('save');
  await until(() => !s.dirty && !$('busy').classList.contains('show'), 'Сохранение');
  await open();
  check(verify(s.doc), 'Восстановление ручного вулкана и его истории из файла');
  const mask = s.doc.mask;
  mode('volcano');
  await start();
  change('volcano-choice', source);
  click('volcano-remove');
  check(!s.geoLayer.data.volcanoes.some(v => v.source === source), 'Удаление конуса');
  click('plate-apply');
  check(!s.plateEdit && s.doc.mask === mask && !s.doc.volcanoEdits[source] &&
    s.doc.geologicEvents[0].source === source, 'Применение без изменения берега');
  act('undo');
  await until(() => s.redo.length, 'Возврат конуса');
  check(verify(s.doc), 'Отмена удаления');
  mode('crust');
  click('climate-toggle'); click('climate-tool');
  check(s.climatePanel && !s.tectonicsOverview && $('plate-block').hidden, 'Переход в климат');
  mode('volcano');
  check(!s.climatePanel && s.tectonicsOverview, 'Возврат из климата');
  const v = s.doc.volcanoEdits[source];
  clickMap(v.x, v.y);
  click('tectonics-toggle');
  await new Promise(resolve => setTimeout(resolve, 450));
  const bounds = $('tectonics-drawer').getBoundingClientRect();
  check(document.querySelector('.topbar').scrollWidth <= innerWidth &&
    $('tectonics-toggle').getBoundingClientRect().right <= $('climate-toggle').getBoundingClientRect().left, 'Шапка выходит за край');
  check($('plate-block').scrollWidth <= $('plate-block').clientWidth + 1, 'Обрезана боковая панель');
  check(bounds.left >= 0 && bounds.right <= innerWidth && [...$('tectonics-drawer').children].every(b =>
    b.scrollWidth <= b.clientWidth + 1), 'Размещение меню');
  return { ok: true, sections: sections.length, sharedHistory: true, source, radius: v.radius, width: innerWidth };
})()
