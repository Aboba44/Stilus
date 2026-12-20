/** Обычная карта с контрольным косым руслом. Запуск через STILUS_EVAL_FILE и STILUS_TEST_DIR. */
(async () => {
  const st = window.__stilus, cp = window.AF.CityPreview;
  const el = id => document.getElementById(id);
  const assert = (test, message) => { if (!test) throw Error(message); };
  const until = async (test, message) => {
    for (let i = 0; i < 900; i++) {
      if (test()) return;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw Error(message);
  };
  const tool = name => document.querySelector('[data-tool="' + name + '"]').click();
  const action = name => document.querySelector('[data-action="' + name + '"]').click();
  const change = (id, value) => { el(id).value = value; el(id).dispatchEvent(new Event('change', { bubbles: true })); };
  document.querySelector('#start-sizes [data-step="xs"]').click();
  change('seed-input', '7');
  el('start-create').click();
  await until(() => st.hasMap && !st.generating && el('start-screen').hidden && !el('busy').classList.contains('show'), 'Создание карты');
  const doc = st.doc;
  let center;
  for (let y = 40; y < doc.h - 40 && !center; y += 17) for (let x = 40; x < doc.w - 40; x += 17) {
    const site = cp.sampleSite({ w: doc.w, h: doc.h, mask: doc.mask }, { x, y }, 48);
    if (site.land.every(Boolean)) { center = { x, y }; break; }
  }
  assert(center, 'Нет места под контрольную реку');
  const { x, y } = center;
  doc.setHydro({ ...doc.hydro, elevCoarse: null, rivers: [{ id: 1, source: 'hand', order: 1, routeFinal: true,
    pts: [[x - 10, y - 40], [x + 22, y + 40]], w: [3, 3] }] });
  if (!st.toolsOpen) el('tools-toggle').click();
  tool('city');
  change('city-size', '64'); change('city-form', 'market'); change('city-seed', '7');
  function clickWorld(x, y) {
    const map = el('view'), box = map.getBoundingClientRect(), p = st.view.worldToScreen(x, y);
    for (const type of ['pointerdown', 'pointerup']) map.dispatchEvent(new PointerEvent(type, {
      bubbles: true, pointerId: 1, pointerType: 'mouse', button: 0, clientX: box.left + p.x, clientY: box.top + p.y
    }));
  }
  clickWorld(x, y);
  await until(()=>st.citySite && !el('city-place').disabled,'Первый план у воды');
  const marketStreets = JSON.stringify(st.citySite.plan.blocks);
  assert(getComputedStyle(el('city-wall-field')).display === 'none', 'Материал стен показан у торгового города');
  change('city-character', 'fortified');
  assert(!el('city-wall-field').hidden && el('city-wall-material').value === 'wood', 'Выбор укреплений');
  change('city-size', '128');
  change('city-wall-material', 'stone');
  await until(() => st.citySite?.size === 128 && !el('city-place').disabled, 'Характер в worker');
  assert(st.citySite.plan.character === 'fortified' && st.citySite.plan.walls?.material === 'stone' &&
    st.citySite.plan.objects.some(o => o.kind === 'watchtower'),
    'Большой укреплённый город не получил башню');
  change('city-size', '64');
  change('city-character', 'port');
  await until(()=>st.citySite && !el('city-place').disabled,'Портовый квартал');
  const port = st.citySite?.plan;
  assert(port?.character === 'port' && port.objects.some(o => o.kind === 'boatShed') &&
    JSON.stringify(port.blocks) === marketStreets && !port.walls, 'Портовый характер или сохранение планировки');
  change('city-character', 'fortified');
  await until(()=>st.citySite && !el('city-place').disabled,'План со стеной');
  const plan = st.citySite?.plan;
  function acrossRiver(ring) {
    const qx = st.citySite.x + (ring[0] / plan.extent - .5) * st.citySite.size;
    const qy = st.citySite.y + (ring[1] / plan.extent - .5) * st.citySite.size;
    return qx > x + 6 + (qy - y) * .4;
  }
  const farSquares = plan.square.filter(acrossRiver);
  assert(farSquares.length && plan.houses.filter(acrossRiver).length > 4, 'Нет нового района с площадью на втором берегу');
  assert(plan?.walls?.gates.length && plan.walls.runs.length, 'Частокол и ворота в предпросмотре');
  const geometry = JSON.stringify({ ...plan, walls: { ...plan.walls, material: undefined } });
  const stonePreview = el('city-preview').toDataURL();
  change('city-wall-material', 'wood');
  assert(plan.walls.material === 'wood' && el('city-preview').toDataURL() !== stonePreview, 'Вид частокола');
  change('city-wall-material', 'stone');
  assert(el('city-preview').toDataURL() === stonePreview && geometry === JSON.stringify({
    ...st.citySite.plan, walls: { ...st.citySite.plan.walls, material: undefined }
  }), 'Материал изменил расположение построек или улиц');
  assert(plan?.bridge && plan.objects.some(o => o.kind === 'pier'), 'Нет моста или причала в предпросмотре');
  el('city-place').click();
  const saved = JSON.stringify(doc.cities);
  action('save');
  await until(() => !st.dirty && !el('busy').classList.contains('show'), 'Сохранение');
  const path = await window.api.currentPath();
  assert(JSON.stringify(JSON.parse((await window.api.openMapPath(path)).json).cities) === saved, 'Геометрия в файле');
  action('open');
  await until(() => st.doc !== doc && !el('busy').classList.contains('show'), 'Открытие');
  assert(JSON.stringify(st.doc.cities) === saved, 'Геометрия после открытия');
  action('export');
  await until(() => el('status-dirty').textContent.includes('PNG'), 'Экспорт');
  const img = new Image();
  img.src = new URL('export.png', 'file:///' + path.replaceAll('\\', '/')).href;
  await img.decode();
  assert(img.width === doc.w && img.height === doc.h, 'Размер PNG');
  const city = st.doc.cities[0];
  const out = document.createElement('canvas'); out.width = out.height = city.size;
  const ctx = out.getContext('2d', { willReadFrequently: true });
  const left = Math.floor(city.x - city.size / 2), top = Math.floor(city.y - city.size / 2);
  ctx.drawImage(img, -left, -top);
  const actual = ctx.getImageData(0, 0, out.width, out.height).data;
  const terrain = st.doc.renderAllToCanvas();
  function reference(p) {
    ctx.drawImage(terrain, -left, -top);
    cp.drawPlan(ctx, p, city.x - left, city.y - top, city.size);
    return ctx.getImageData(0, 0, out.width, out.height).data;
  }
  const full = reference(plan);
  function verifyPixels(without, name) {
    const base = reference(without);
    let matches = 0;
    for (let i = 0; i < full.length; i += 4) {
      const delta = Math.abs(full[i] - base[i]) + Math.abs(full[i + 1] - base[i + 1]) + Math.abs(full[i + 2] - base[i + 2]);
      if (delta < 18) continue;
      const error = Math.abs(full[i] - actual[i]) + Math.abs(full[i + 1] - actual[i + 1]) + Math.abs(full[i + 2] - actual[i + 2]);
      if (error < 9) matches++;
    }
    assert(matches > 0, 'В экспортированном PNG не виден ' + name);
    return matches;
  }
  const bridgePixels = verifyPixels({ ...plan, bridge: null }, 'мост');
  const wallPixels = verifyPixels({ ...plan, walls: undefined }, 'стена');
  const stonePixels = verifyPixels({ ...plan, walls: { ...plan.walls, material: 'wood' } }, 'каменная кладка');
  const pierPixels = verifyPixels({ ...plan, objects: plan.objects.filter(o => o.kind !== 'pier') }, 'причал');
  const townPixels = verifyPixels({ ...plan, objects: plan.objects.filter(o => o.kind === 'pier') }, 'ансамбль');
  const bankPixels = verifyPixels({ ...plan, square: plan.square.filter(r => !farSquares.includes(r)) }, 'вторая площадь');
  tool('select'); clickWorld(city.x, city.y); el('city-edit-open').click();
  assert(el('city-editor').open, 'Редактор города после открытия');
  const pier = plan.objects.find(o => o.kind === 'pier'), map = el('city-edit-map');
  const rect = map.getBoundingClientRect();
  function screenPoint(r) {
    const p = new DOMPoint((r[0] + r[2] + r[4] + r[6]) / 4, (r[1] + r[3] + r[5] + r[7]) / 4)
      .matrixTransform(map.getContext('2d').getTransform());
    return { clientX: rect.left + p.x / devicePixelRatio, clientY: rect.top + p.y / devicePixelRatio };
  }
  for (const [r, name] of [[plan.bridge.ring, 'Дорожный мост'], [pier.ring, 'Рыбацкий причал']]) {
    map.dispatchEvent(new PointerEvent('pointermove', screenPoint(r)));
    assert(map.title === window.AF.I18n.t(name), 'Подсказка у воды: ' + name);
  }
  // Проверяем силуэт на прозрачном фоне: лодка и площадка занимают только часть воды.
  const sprite = document.createElement('canvas'); sprite.width = 60; sprite.height = 120;
  const brush = sprite.getContext('2d', { willReadFrequently: true });
  const ring = [0, 0, 60, 0, 60, 120, 0, 120];
  window.AF.CityDetails.draw(brush, { objects: [{ kind: 'pier', ring }] });
  const alpha = (x, y) => brush.getImageData(x, y, 1, 1).data[3];
  assert(!alpha(55, 25) && alpha(42, 65) === 255 && alpha(55, 108) === 255, 'Силуэт лодки и Т-образного причала');
  const testWalls = { runs: [[-6, 0, 0, 0], [8, 0, 16, 0]], gates: [[0, 0, 8, 0]] };
  function gateSprite(walls) {
    brush.setTransform(1, 0, 0, 1, 0, 0); brush.clearRect(0, 0, sprite.width, sprite.height);
    brush.setTransform(4, 0, 0, 4, 12, 24);
    window.AF.CityWalls.draw(brush, walls, 4);
    return sprite.toDataURL();
  }
  const legacy = gateSprite(testWalls);
  assert(gateSprite({ ...testWalls, material: 'wood' }) === legacy, 'Изменился вид ворот старой карты');
  assert(gateSprite({ ...testWalls, material: 'stone' }) !== legacy && alpha(28, 24) === 0 &&
    alpha(9, 24) && alpha(47, 24), 'Башни или свободный проезд в каменных воротах');
  map.dispatchEvent(new WheelEvent('wheel', { ...screenPoint(plan.bridge.ring), deltaY: -1 }));
  change('city-work-tool','network');
  const ringBefore = plan.bridge.ring;
  const end = {x:(ringBefore[0]+ringBefore[2])/2,y:(ringBefore[1]+ringBefore[3])/2};
  function bridgePointer(type,dx) {
    const r = Array.from({length:8},(_,i)=>i%2?end.y:end.x+dx);
    const box=map.getBoundingClientRect(), p=new DOMPoint(r[0],r[1]).matrixTransform(map.getContext('2d').getTransform());
    map.dispatchEvent(new PointerEvent(type,{isPrimary:true,bubbles:true,button:0,pointerId:1,altKey:true,
      clientX:box.left+p.x/devicePixelRatio,clientY:box.top+p.y/devicePixelRatio}));
  }
  bridgePointer('pointerdown',0);bridgePointer('pointermove',4);bridgePointer('pointerup',4);
  el('city-edit-done').click();
  const moved=st.doc.cities[0].plan;
  assert(moved.network && JSON.stringify(moved.bridge.ring)!==JSON.stringify(ringBefore),'Конец моста не сдвинулся');
  assert(moved.network.roads.some(r=>r.changed && r.nodes.includes(moved.network.bridgeEnds[0])),'Подъезд не связан с мостом');
  cp.readCities(st.doc.cities);
  action('save');await until(()=>!st.dirty,'Запись правки моста');
  const beforeReload=st.doc;action('open');await until(()=>st.doc!==beforeReload,'Открытие правки моста');
  assert(JSON.stringify(st.doc.cities[0].plan)===JSON.stringify(moved),'Связи моста изменились при открытии');
  tool('select');clickWorld(city.x,city.y);el('city-edit-open').click();
  return { bridge: plan.bridge.kind, objects: plan.objects.map(o => o.kind), houses: plan.houses.length,
    material: plan.walls.material, gates: plan.walls.gates.length, wallPixels, stonePixels, bridgePixels, pierPixels, townPixels, bankPixels };
})()
