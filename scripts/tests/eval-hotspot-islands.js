/* Сквозная проверка .wmap. Запуск с отдельными STILUS_TEST_DIR и STILUS_USER_DATA. */
(async () => {
  const state = window.__stilus, act = window.__stilusAction;
  const $ = id => document.getElementById(id);
  const assert = (v, msg) => { if (!v) throw Error(msg); };
  const until = async (test, msg) => {
    for (let i = 0; i < 1200; i++) {
      if (test()) return;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw Error(msg);
  };
  const w = 1200, h = 800, seed = 772;
  const world = await window.AF.WorldGen.generate({ w, h, seed, worldType: 'archipelago', rivers: 0 });
  const file = { app: 'stilus', version: 2, w, h, seed, palette: state.palette, hydro: null,
    mask: await window.api.deflate(world.mask), world: { seed, params: world.params, plates: world.plates, hotspots: world.hotspots } };
  let expectedMask = world.mask;
  const write = async file => assert((await window.api.saveMap({ json: JSON.stringify(file) })).ok, 'Запись контрольного файла');
  const open = async () => {
    const before = state.doc;
    act('open');
    await until(() => state.doc !== before && !$('busy').classList.contains('show'), 'Открытие карты');
    assert(state.doc.mask.length === expectedMask.length && state.doc.mask.every((v, i) => v === expectedMask[i]), 'Изменилась маска берега');
    act('edit-plates');
  };
  function select(p) {
    const screen = state.view.worldToScreen(p.x, p.y), rect = $('view').getBoundingClientRect();
    $('view').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0,
      clientX: rect.left + screen.x, clientY: rect.top + screen.y }));
    return $('geo-card').textContent;
  }
  await write(file);
  await open();
  const old = state.geoLayer.data.oldCenters;
  const land = p => world.mask[Math.floor(p.y) * w + Math.floor(p.x)] > 127;
  const island = old.find(p => p.shapes?.length && land(p));
  const underwater = old.find(p => !land(p));
  assert(island && underwater, 'Нет контрольных центров');
  assert(select(underwater).includes('Подводный вулканический центр'), 'Описание подводного центра');
  const card = select(island);
  assert(card.includes('Центр на суше') && card.includes('№' + (island.chain + 1)) &&
    card.includes('Центр ' + (island.age + 1) + ' из'), 'Происхождение и возраст острова');
  const chain = JSON.stringify(old);
  $('tectonics-overview-close').click();
  await act('save');
  await until(() => !$('busy').classList.contains('show'), 'Сохранение');
  await open();
  assert(JSON.stringify(state.geoLayer.data.oldCenters) === chain && select(island) === card, 'Цепь после открытия');
  $('tectonics-overview-close').click();
  const saved = JSON.parse((await window.api.openMap()).json);
  assert(JSON.stringify(saved.world.hotspots) === JSON.stringify(world.hotspots), 'Данные центров в файле');
  const original = JSON.stringify(saved);
  saved.world.hotspots = saved.world.hotspots.map(({ x, y, strength }) => ({ x, y, strength }));
  delete saved.world.params.tectonicVersion;
  expectedMask = world.mask.slice();
  // След ручной правки: регенерация по seed не сможет случайно пройти проверку.
  expectedMask.fill(255, 8 * w + 20, 8 * w + 35);
  saved.mask = await window.api.deflate(expectedMask);
  await write(saved);
  await open();
  assert(state.geoLayer.data.oldCenters.length && state.doc.world.hotspots.every(p => !p.centers), 'Старый формат');
  $('tectonics-overview-close').click();
  delete saved.hydro;
  await write(saved);
  await open();
  assert(state.doc.world.hotspots.every(p => !p.centers), 'Старый формат без сохранённой гидрографии');
  $('tectonics-overview-close').click();
  expectedMask = world.mask;
  await write(JSON.parse(original));
  await open();
  select(island);
  return { ok: true, seed, center: [island.x, island.y], chain: island.chain + 1, ageOrder: island.age + 1 };
})();
