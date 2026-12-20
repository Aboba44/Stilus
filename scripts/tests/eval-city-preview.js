/** Предпросмотр города в обычном редакторе Electron. */
(async () => {
  const byId = id => document.getElementById(id);
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const tool = name => document.querySelector('[data-tool="' + name + '"]').click();
  const assert = (ok, message) => { if (!ok) throw Error(message); };
  const st = window.__stilus;
  document.querySelector('#start-sizes [data-step="xs"]').click();
  byId('seed-input').value = '7';
  byId('seed-input').dispatchEvent(new Event('change', { bubbles: true }));
  byId('start-create').click();
  for (let i = 0; i < 600 && (!st.hasMap || st.generating || !byId('start-screen').hidden || byId('busy').classList.contains('show')); i++) await wait(100);
  const doc = st.doc;
  const yMid = Math.floor(doc.h / 2);
  let shore;
  for (let j = 0; j < doc.h / 2 && !shore; j += 2) {
    const y = yMid + j;
    for (let x = 32; x < doc.w - 32; x += 4) {
      if (doc.mask[y * doc.w + x] <= 128 || doc.mask[y * doc.w + x + 20] >= 128) continue;
      const site = window.AF.CityPreview.sampleSite(doc, { x: x + 0.5, y: y + 0.5 }, 64);
      const layout = window.AF.CityPreview.generate(site, 'market', 42);
      if (layout.reduce((sum, v) => sum + Number(v === 1), 0) > 7500) { shore = { x, y }; break; }
    }
  }
  assert(shore, 'Не найден тестовый берег');
  const map = byId('view');
  const click = (x, y) => {
    const rect = map.getBoundingClientRect(), p = st.view.worldToScreen(x, y);
    for (const type of ['pointerdown', 'pointerup']) {
      map.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, pointerType: 'mouse', button: 0,
        clientX: rect.left + p.x, clientY: rect.top + p.y }));
    }
  };
  const before = [st.dirty, st.undo.length, st.redo.length].join();
  const canvas = byId('city-preview');
  if (!st.toolsOpen) byId('tools-toggle').click();
  tool('city');
  const place = byId('city-place');
  async function ready() {
    for (let i=0;i<600 && place.disabled;i++) await wait(50);
    assert(!place.disabled && st.citySite, 'Предпросмотр не готов. '+byId('city-help').textContent);
    assert(byId('city-summary').textContent.includes(String(st.citySite.plan.houses.length)), 'Число домов');
  }
  assert(place.disabled, 'Можно поставить город без черновика');
  click(shore.x + 0.5, shore.y + 0.5);
  assert(place.disabled && !st.citySite, 'Генерация заняла поток интерфейса');
  await ready();
  assert(!byId('city-block').hidden && !canvas.hidden && st.citySite, 'План не открылся');
  const market = canvas.toDataURL();
  const change = (id, value) => {
    byId(id).value = value;
    byId(id).dispatchEvent(new Event('change', { bubbles: true }));
  };
  change('city-form', 'road');
  await ready();
  assert(canvas.toDataURL() !== market, 'Обе формы одинаковы');
  const initialSeed = byId('city-seed').value;
  const variants = new Set();
  for (const form of ['grid', 'radial', 'old-town', 'coastal', 'terraced', 'multi-centre']) {
    change('city-form', form);
    await ready();
    assert(st.citySite.form === form && st.citySite.plan.houses.length, 'Не построен город ' + form);
    variants.add(canvas.toDataURL());
    window.AF.CityPreview.readCities([{ ...st.citySite, id: form }]);
  }
  assert(variants.size === 6, 'Шаблоны совпали');
  byId('city-seed-roll').click();
  await ready();
  assert(st.citySite.seed === Number(byId('city-seed').value), 'Бросок не обновил предпросмотр');
  change('city-seed', initialSeed);
  change('city-form', 'market');
  await ready();
  assert(canvas.toDataURL() === market, 'Исходный план не восстановился');
  const density = byId('city-density');
  const originalPlan = st.citySite.plan;
  const base = JSON.stringify([originalPlan.footprint, originalPlan.blocks, originalPlan.square]);
  const setDensity = value => {
    density.value = String(value);
    density.dispatchEvent(new Event('input', { bubbles: true }));
  };
  setDensity(0);
  assert(!originalPlan.houses.length && byId('city-density-val').textContent === '0%', 'Нулевая плотность не очистила дома');
  setDensity(100);
  assert(originalPlan.houses.length > 0 && canvas.toDataURL() !== market, 'Плотная застройка не отобразилась');
  setDensity(70);
  assert(canvas.toDataURL() === market && base === JSON.stringify([originalPlan.footprint, originalPlan.blocks, originalPlan.square]),
    'Плотность изменила план или набор домов');
  change('city-size', '128');
  assert(place.disabled, 'Во время роста доступна постановка старого плана');
  change('city-size', '32');
  await ready();
  const small = canvas.toDataURL();
  await wait(100);
  assert(st.citySite?.size === 32 && canvas.toDataURL() === small, 'Отменённый расчёт подменил меньший город');
  change('city-size', '128');
  for (let i = 0; i < 600 && place.disabled; i++) await wait(50);
  assert(st.citySite.size === 128 && canvas.toDataURL() !== market, 'Не меняется размер');
  change('city-size', '64');
  change('city-seed', '42');
  await ready();
  assert(canvas.toDataURL() !== market, 'Seed не меняет план');
  click(shore.x + 20.5, shore.y + 0.5);
  assert(!st.citySite && canvas.hidden && place.disabled, 'На воде остался город');
  click(shore.x + 0.5, shore.y + 0.5);
  document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Escape' }));
  assert(!st.citySite && canvas.hidden && place.disabled, 'Esc не очистил предпросмотр');
  tool('land');
  assert(byId('city-block').hidden, 'Панель не закрылась');
  tool('city');
  click(shore.x + 0.5, shore.y + 0.5);
  assert(before === [st.dirty, st.undo.length, st.redo.length].join(), 'Предпросмотр изменил карту или историю');
  change('city-form', 'old-town');
  await ready();
  assert(st.citySite.form === 'old-town', 'Старогородская планировка недоступна');
  const unturned = JSON.stringify(st.citySite.plan.blocks);
  change('city-rotation', '90');
  await ready();
  assert(st.citySite.rotation === 90 && JSON.stringify(st.citySite.plan.blocks) !== unturned, 'Поворот не изменил предпросмотр');
  change('city-rotation', '0');
  await ready();
  assert(JSON.stringify(st.citySite.plan.blocks) === unturned, 'Нулевой угол не вернул исходный план');
  const approved = st.citySite.plan;
  place.click();
  assert(doc.cities.length === 1 && doc.cities[0].plan === approved && place.disabled && !st.citySite,
    'Поставлен другой план или сохранился черновик');
  place.click();
  assert(doc.cities.length === 1, 'Повторное нажатие создало копию');
  const first = doc.cities[0];
  for (let x = Math.ceil(shore.x + 80); x < doc.w - 32 && !st.citySite; x += 8) {
    if (doc.mask[shore.y * doc.w + x] > 128) {
      const site=window.AF.CityPreview.sampleSite(doc,{x:x+.5,y:shore.y+.5},64);
      if (site.land.every(Boolean)) { click(x + 0.5, shore.y + 0.5); await ready(); }
    }
  }
  // У восточного берега правее первого города может быть только океан.
  for (let y = 65; y < doc.h - 65 && !st.citySite; y += 16) {
    for (let x = 65; x < doc.w - 65 && !st.citySite; x += 16) {
      if (Math.hypot(x-shore.x,y-shore.y)<100 || doc.mask[y*doc.w+x]<=128) continue;
      const site=window.AF.CityPreview.sampleSite(doc,{x:x+.5,y:y+.5},64);
      if (site.land.every(Boolean)) { click(x+.5,y+.5); await ready(); }
    }
  }
  assert(st.citySite, 'Нет суши для второго города');
  change('city-form', 'multi-centre');
  change('city-rotation', '45');
  change('city-size', '128');
  for (let i = 0; i < 600 && place.disabled; i++) await wait(50);
  place.click();
  assert(doc.cities.length === 2 && first.id !== doc.cities[1].id && doc.cities[1].form === 'multi-centre', 'Многоцентровый город не поставлен');
  const pos = st.view.worldToScreen(first.x, first.y);
  st.view.zoomAt(pos.x, pos.y, 6);
  tool('land');
  const dpr = st.view.dpr, p = st.view.worldToScreen(first.x, first.y);
  const pixels = st.view.ctx.getImageData(Math.round(p.x * dpr) - 2, Math.round(p.y * dpr) - 2, 5, 5).data;
  assert(pixels.some((v, i) => i % 4 === 0 && v >= 216 && v > pixels[i + 1] &&
    pixels[i + 1] - pixels[i + 2] >= 16 && pixels[i + 2] >= 173),
    'После приближения и смены инструмента площадь исчезла с карты');
  const action = name => document.querySelector('[data-action="' + name + '"]').click();
  const key = (name, code, ctrlKey = false) =>
    document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: name, code, ctrlKey }));
  const until = async (test, message) => {
    for (let i = 0; i < 600; i++) {
      if (test()) return;
      await wait(50);
    }
    throw Error(message);
  };
  const snapshot = JSON.stringify(doc.cities), second = doc.cities[1];
  const undoBefore = st.undo.length;
  key('z', 'KeyZ', true);
  await until(() => st.redo.length === 1, 'Отмена постановки не попала в историю');
  assert(doc.cities.length === 1 && doc.cities[0] === first && st.undo.length === undoBefore - 1, 'Отмена затронула другой город');
  key('y', 'KeyY', true);
  await until(() => st.undo.length === undoBefore, 'Повтор постановки не вернул запись');
  assert(JSON.stringify(doc.cities) === snapshot, 'Изменился план после повтора');

  tool('city');
  change('city-size', '64');
  click(first.x, first.y);
  change('city-seed', '99');
  await ready();
  assert(st.citySite && !place.disabled, 'Нет третьего черновика');
  action('save');
  await until(() => !st.dirty && !byId('busy').classList.contains('show'), 'Карта не сохранена');
  const path = await window.api.currentPath();
  const saved = await window.api.openMapPath(path);
  const file = JSON.parse(saved.json);
  assert(JSON.stringify(file.cities) === snapshot, 'В файл попал черновик или изменилась геометрия');
  assert(file.cities.every(city => city.density === 70 && city.plan.houses.length > 0 &&
    city.plan.yards.length === city.plan.houses.length) && file.cities[0].plan.hall.length === 1 &&
    file.cities[1].size === 128 && file.cities[1].rotation === 45, 'В файле не хватает застройки, поворота или результата расширения');
  action('open');
  await until(() => st.doc !== doc && !byId('busy').classList.contains('show'), 'Карта не открылась');
  assert(!st.citySite && !st.citySel && JSON.stringify(st.doc.cities) === snapshot, 'Нарушено восстановление городов');
  tool('select');
  click(first.x, first.y);
  assert(st.citySel === first.id, 'Правка не выбрала город');
  key('Escape', 'Escape');
  assert(!st.citySel && !st.dirty, 'Снятие выбора изменило документ');
  click(first.x, first.y);
  key('Delete', 'Delete');
  assert(st.dirty && st.undo.length === 1 && !st.citySel &&
    JSON.stringify(st.doc.cities) === JSON.stringify([second]), 'Del не удалил только выбранный город');
  key('z', 'KeyZ', true);
  await until(() => st.redo.length === 1, 'Нет повтора удаления');
  assert(JSON.stringify(st.doc.cities) === snapshot, 'Отмена удаления изменила план или порядок');
  key('y', 'KeyY', true);
  await until(() => st.undo.length === 1, 'Повтор удаления не записан');
  assert(JSON.stringify(st.doc.cities) === JSON.stringify([second]), 'Повторно удалён другой город');
  action('save');
  await until(() => !st.dirty && !byId('busy').classList.contains('show'), 'Удаление не сохранилось');
  assert(JSON.parse((await window.api.openMapPath(path)).json).cities.length === 1, 'Удалённый город остался в файле');

  const editor = byId('city-editor'), editMap = byId('city-edit-map');
  const editButton = id => byId('city-edit-' + id).click();
  const pointAt = (ring, types = ['pointerdown', 'pointerup']) => {
    const x = (ring[0] + ring[2] + ring[4] + ring[6]) / 4;
    const y = (ring[1] + ring[3] + ring[5] + ring[7]) / 4;
    const p = new DOMPoint(x, y).matrixTransform(editMap.getContext('2d').getTransform());
    const r = editMap.getBoundingClientRect();
    for (const type of types) editMap.dispatchEvent(new PointerEvent(type, { bubbles: true, isPrimary: true,
      pointerId: 1, button: 0, clientX: r.left + p.x / devicePixelRatio, clientY: r.top + p.y / devicePixelRatio }));
  };
  const startEditing = () => {
    assert(!byId('city-selection-block').hidden, 'Не появилась кнопка редактирования выбранного города');
    editButton('open'); assert(editor.open, 'Редактор города не открылся');
  };
  // Города из первой версии сохраняют пустые кварталы при открытии.
  for (const city of file.cities) {
    delete city.plan.objects; delete city.plan.bridge; delete city.plan.character; delete city.plan.town;
    delete city.plan.hall; delete city.plan.houses; delete city.plan.yards; delete city.density;
  }
  assert((await window.api.saveMap({ json: JSON.stringify(file) })).ok, 'Не подготовлены города прежней версии');
  const beforeLegacy = st.doc;
  action('open');
  await until(() => st.doc !== beforeLegacy && !byId('busy').classList.contains('show'), 'Города прежней версии не открылись');
  assert(JSON.stringify(st.doc.cities) === JSON.stringify(file.cities), 'Старые города самопроизвольно застроены');
  const emptyCity = st.doc.cities[0], legacyApi = window.AF.CityPreview;
  tool('select'); click(emptyCity.x, emptyCity.y); startEditing(); editButton('add');
  const legacyGrid = legacyApi.editGrid(emptyCity.plan, legacyApi.sampleSite(st.doc, emptyCity, emptyCity.size));
  const firstSlot = legacyApi.streetLots(emptyCity.plan, legacyGrid, emptyCity.seed)[0];
  pointAt(firstSlot.house); editButton('done');
  assert(st.doc.cities[0].plan.houses?.length === 1 && st.doc.cities[0].plan.yards?.length === 1 &&
    st.doc.cities[0].plan.blocks === emptyCity.plan.blocks, 'Не удалось застроить свободный участок старого города');
  action('save');
  await until(() => !st.dirty && !byId('busy').classList.contains('show'), 'Правка старого города не сохранена');
  // Эмулируем старый .wmap без секции городов в отдельной тестовой папке.
  delete file.cities;
  const legacyWrite=await window.api.saveMap({ json: JSON.stringify(file) });
  assert(legacyWrite.ok, 'Старая карта не подготовлена. '+JSON.stringify(legacyWrite));
  const previous = st.doc;
  action('open');
  await until(() => st.doc !== previous && !byId('busy').classList.contains('show'), 'Старая карта не открылась');
  assert(st.doc.cities.length === 0 && st.doc.w === doc.w && st.doc.world.seed === doc.world.seed,
    'Карта без раздела городов открылась некорректно');
  assert((await window.api.saveMap({ json: saved.json })).ok, 'Не восстановлен файл застроенных городов');
  const oldMap = st.doc;
  action('open');
  await until(() => st.doc !== oldMap && !byId('busy').classList.contains('show'), 'Не открылась карта с домами');
  const [a, b] = st.doc.cities;
  // Правим город именно после загрузки .wmap. Клики проходят через окно
  // редактора и его реальный масштаб, в том числе выбор дома через двор.
  tool('select'); click(a.x, a.y);
  startEditing();
  pointAt(a.plan.yards[0]); editButton('remove'); editButton('cancel');
  assert(!st.dirty && !st.undo.length && JSON.stringify(st.doc.cities) === snapshot, 'Отмена изменила карту');
  startEditing();
  pointAt(a.plan.yards[0]);
  assert(!byId('city-edit-turn').disabled, 'Двор не выбрал свой дом');
  editButton('symbol');
  assert(byId('symbols-browser').matches(':modal'), 'Библиотека не открылась поверх плана города');
  byId('browser-close').click();
  assert(editor.open && st.tool === 'select' && byId('city-edit-default').hidden, 'Отмена выбора изменила дом');
  editButton('symbol');
  const tile = document.querySelector('#browser-grid .sprite-tile[data-rel$="town-01.png"]') ||
    document.querySelector('#browser-grid .sprite-tile');
  assert(tile, 'Для проверки нужен демо-набор в изолированном профиле');
  const symbol = tile.dataset.rel, plain = editMap.toDataURL();
  tile.click();
  await until(() => !byId('city-edit-default').hidden, 'Символ не назначен дому');
  assert(plain !== editMap.toDataURL() && editor.open && st.tool === 'select' && !st.stamps.length, 'Замена не видна или создала отдельный штамп');
  editButton('turn');
  pointAt(a.plan.houses[1]); editButton('remove'); editButton('add');
  const cp = window.AF.CityPreview;
  // Один и тот же квадрат: силуэт вдали, черепица вблизи. Сохранённая
  // геометрия и выбор символа не должны зависеть от масштаба просмотра.
  const sample = document.createElement('canvas');
  sample.width = sample.height = 96;
  const brush = sample.getContext('2d', { willReadFrequently: true });
  const square = [1, 1, 9, 1, 9, 9, 1, 9];
  const colours = (x, y, side) => new Set(new Uint32Array(brush.getImageData(x, y, side, side).data.buffer)).size;
  brush.scale(0.5, 0.5);
  cp.paintRoof(brush, square, 0.5);
  assert(colours(1, 1, 3) === 1 && brush.getImageData(2, 2, 1, 1).data[3] === 255, 'Мелкая крыша потеряла силуэт');
  brush.setTransform(10, 0, 0, 10, 0, 0);
  cp.paintRoof(brush, square, 10);
  assert(colours(20, 20, 55) > 12, 'При приближении не видны ряды черепицы');
  const grid = cp.editGrid(a.plan, cp.sampleSite(st.doc, a, a.size));
  const candidates = cp.streetLots(a.plan, grid, a.seed);
  for (const lot of candidates) {
    if (a.plan.houses.some(ring => JSON.stringify(ring) === JSON.stringify(lot.house))) continue;
    pointAt(lot.house, ['pointermove', 'pointerdown', 'pointerup']);
    if (!byId('city-edit-turn').disabled) break;
  }
  assert(!byId('city-edit-turn').disabled, 'Не удалось добавить дом на новый участок');
  assert(!st.dirty && !st.undo.length, 'Черновик изменил историю до подтверждения');
  editButton('done');
  const edited = st.doc.cities[0], district = edited.plan, modified = JSON.stringify(st.doc.cities);
  assert(district.houseAssets[1] === symbol && district.houseAssets.filter(Boolean).length === 1,
    'При изменении соседних участков символ перешёл другому дому');
  assert(!editor.open && st.undo.length === 1 && st.doc.cities[1] === b && district.houses.length === a.plan.houses.length &&
    district.yards.length === district.houses.length && district.blocks === a.plan.blocks && district.square === a.plan.square,
    'Изменились соседний город, контуры кварталов или число участков');
  assert(JSON.stringify(district.houses[1].slice(0, 4)) === JSON.stringify(a.plan.yards[0].slice(4)) &&
    !district.houses.includes(a.plan.houses[1]) && !district.yards.includes(a.plan.yards[1]) &&
    district.houses.slice(2).every((ring, i) => ring === a.plan.houses[i + 2]), 'Не сохранились поворот и удаление');
  key('z', 'KeyZ', true);
  await until(() => JSON.stringify(st.doc.cities) === snapshot, 'Общая отмена не восстановила весь город');
  key('y', 'KeyY', true);
  await until(() => JSON.stringify(st.doc.cities) === modified, 'Повтор не вернул все правки');
  action('save');
  await until(() => !st.dirty && !byId('busy').classList.contains('show'), 'Правки не сохранены');
  const editedDoc = st.doc;
  action('open');
  await until(() => st.doc !== editedDoc && !byId('busy').classList.contains('show'), 'Правки не загрузились');
  assert(JSON.stringify(st.doc.cities) === modified, 'После открытия геометрия изменилась');
  assert(st.assetImages.peek(symbol)?.img, 'После открытия не загружена картинка дома');
  action('export');
  await until(() => byId('status-dirty').textContent.includes('PNG'), 'Не выполнен экспорт карты с символом');
  tool('select'); click(a.x, a.y); startEditing();
  pointAt(district.houses[1]); editButton('default'); editButton('done');
  assert(!st.doc.cities[0].plan.houseAssets && st.doc.cities[0].plan.houses.length === district.houses.length, 'Сброс символа изменил застройку');
  const view = st.view;
  const midpoint = view.worldToScreen((a.x + b.x) / 2, (a.y + b.y) / 2);
  view.panBy(view.vw / 2 - midpoint.x, view.vh / 2 - midpoint.y);
  view.zoomAt(view.vw / 2, view.vh / 2, Math.min(8, view.vw / (view.zoom * (Math.abs(a.x - b.x) + a.size * 1.5))));
  tool('pan');
  return { ok: true, houses: [a.plan.houses.length, b.plan.houses.length], savedWithDraft: 2,
    undoRedo: true, savedAfterDelete: 1, legacy: true, houseEditor: true, houseSymbol: symbol };
})()
