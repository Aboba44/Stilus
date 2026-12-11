/**
 * Панель «Климат»: кнопка в шапке, ползунки, пересборка климата и рек,
 * закрытие. Запуск:
 *
 *   $env:STILUS_SHOT="shots/eval-climate.png"
 *   $env:STILUS_EVAL_FILE="scripts/tests/eval-climate.js"
 *   npm start
 */
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const busyEl = document.getElementById('busy');
  const idle = async (limit = 240000) => {
    const t0 = Date.now();
    while (busyEl.classList.contains('show') && Date.now() - t0 < limit) await wait(100);
    return Date.now() - t0;
  };
  const out = { fails: [] };
  const fail = (m) => out.fails.push(m);

  // --- 1. новая карта с климатом (1.5 Мп — быстро)
  [...document.querySelectorAll('#start-aspects .chip')]
    .find((b) => b.textContent.trim() === '3:2').click();
  document.querySelector('#start-sizes .size-option[data-step="xs"]').click();
  // Прошлый прогон мог оставить реки выключенными в настройках новой карты.
  for (const id of ['layer-rivers', 'layer-climate']) {
    const box = document.getElementById(id);
    if (box && !box.checked) {
      box.checked = true;
      box.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }
  const seedEl = document.getElementById('seed-input');
  seedEl.value = '4242';
  seedEl.dispatchEvent(new Event('change', { bubbles: true }));
  // Озёрность — стартовый параметр гидросети; проверяем, что он доходит.
  const lakesEl = document.querySelector('[data-gen="lakes"]');
  lakesEl.value = '80';
  lakesEl.dispatchEvent(new Event('input', { bubbles: true }));
  document.getElementById('start-create').click();
  await wait(250);
  await idle(240000);

  const state = window.__stilus;
  const doc = state.doc;
  const cp = doc && doc.world && doc.world.params && doc.world.params.climate;
  out.created = !!cp;
  if (!out.created) {
    out.fails.push('у новой карты нет params.climate');
    return out;
  }
  out.climateField = !!doc.climate;
  out.hasSst = !!doc.climate.sst;
  if (!out.climateField) fail('климат не посчитан');
  out.lakesParam = doc.world.params.lakes;
  out.lakesCarved = doc.hydro && doc.hydro.stats ? doc.hydro.stats.lakesCarved : null;
  if (Number(out.lakesParam) !== 80) fail('стартовая озёрность не дошла до параметров: ' + out.lakesParam);
  if (!Number.isFinite(Number(out.lakesCarved))) fail('озёрность не дошла до гидросети');

  // --- 2. кнопка в шапке открывает панель
  const btn = document.getElementById('climate-tool');
  const block = document.getElementById('climate-block');
  out.buttonEnabled = !!btn && !btn.disabled;
  out.blockHiddenAtStart = block.hidden;
  btn.click();
  await wait(60);
  out.opened = state.climatePanel === true && !block.hidden;
  out.toggleActive = btn.classList.contains('active');
  const brush = document.getElementById('brush-block');
  out.otherBlocksHidden = !brush || brush.hidden;
  if (!out.opened) fail('панель не открылась');

  // --- 3. ползунок экватора пересобирает климат
  const eq = document.getElementById('climate-equator');
  const eqBefore = Number(cp.equator);
  const tempBefore = doc.climate.temp.slice();
  eq.value = '35';
  eq.dispatchEvent(new Event('input', { bubbles: true }));
  eq.dispatchEvent(new Event('change', { bubbles: true }));
  await wait(700);
  out.equatorSaved = Math.abs(Number(cp.equator) - 0.35) < 1e-6;
  let changed = 0;
  for (let i = 0; i < tempBefore.length; i++) {
    if (Math.abs(doc.climate.temp[i] - tempBefore[i]) > 0.5) changed++;
  }
  out.tempChangedShare = +(changed / Math.max(1, tempBefore.length)).toFixed(2);
  out.equatorMoved = eqBefore !== Number(cp.equator);
  if (!out.equatorSaved) fail('экватор не сохранился в параметры');
  if (!(out.tempChangedShare > 0.3)) fail('сдвиг экватора не изменил температуру');

  // --- 4. сила цвета меняет только вид
  const str = document.getElementById('climate-strength');
  // Сравниваем цвета на СУШЕ: у воды заливка нейтральная и от силы цвета
  // не зависит, поэтому первая клетка сетки ничего не доказывает.
  const landIdx = [];
  for (let i = 0; i < doc.climate.land.length && landIdx.length < 4000; i++) {
    if (doc.climate.land[i]) landIdx.push(i);
  }
  const snap = () => landIdx.map((i) => (doc._climColors ? doc._climColors[i * 3] : 0));
  const tempBeforeStrength = doc.climate.temp.slice();
  const colorsBefore = snap();
  str.value = '10';
  str.dispatchEvent(new Event('input', { bubbles: true }));
  await wait(200);
  const colorsAfter = snap();
  let colorDiffs = 0;
  for (let k = 0; k < colorsBefore.length; k++) {
    if (Math.abs(colorsBefore[k] - colorsAfter[k]) > 2) colorDiffs++;
  }
  out.colorChangedShare = +(colorDiffs / Math.max(1, colorsBefore.length)).toFixed(2);
  out.strengthSaved = Math.abs(Number(cp.strength) - 0.1) < 0.02;
  out.colorsChanged = out.colorChangedShare > 0.3;
  let tempDiffs = 0;
  for (let i = 0; i < tempBeforeStrength.length; i++) {
    if (doc.climate.temp[i] !== tempBeforeStrength[i]) tempDiffs++;
  }
  out.strengthKeepsFields = tempDiffs === 0;
  if (!out.strengthSaved) fail('сила цвета не сохранилась');
  if (!out.colorsChanged) fail('сила цвета не перекрасила карту');
  if (!out.strengthKeepsFields) fail('сила цвета пересчитала климат (не должна)');

  // --- 5. «Пересобрать климат и реки»: гидросеть пересобрана и валидна
  const riversBefore = doc.hydro ? doc.hydro.rivers.length : 0;
  document.getElementById('climate-apply').click();
  await wait(400);
  await idle(240000);
  out.riversBefore = riversBefore;
  out.riversAfter = doc.hydro ? doc.hydro.rivers.length : 0;
  out.hydroKept = !!doc.hydro;
  out.climateKept = !!doc.climate;
  out.widthsOk = !doc.hydro || doc.hydro.rivers.every((r) => !r.w || r.w.every((v) => v > 0));
  if (!out.hydroKept) fail('после пересборки климата пропали реки');
  if (!out.climateKept) fail('после пересборки климата пропал климат');
  if (!out.widthsOk) fail('после пересборки у рек нулевая ширина');

  // --- 5a. ширина пояса: ползунок пересобирает климат, льда/полярных
  // биомов становится меньше
  const bandInput = document.getElementById('climate-band');
  out.bandSlider = !!bandInput;
  if (!out.bandSlider) fail('нет ползунка «Ширина пояса»');
  const polarShare = () => {
    const cl = doc.climate;
    if (!cl || !cl.biome) return 0;
    let polar = 0;
    let land = 0;
    for (let i = 0; i < cl.biome.length; i++) {
      if (!cl.land[i]) continue;
      land++;
      if (cl.biome[i] === 0 || cl.biome[i] === 1) polar++;
    }
    return land ? polar / land : 0;
  };
  const polarBefore = polarShare();
  bandInput.value = '150';
  bandInput.dispatchEvent(new Event('input', { bubbles: true }));
  bandInput.dispatchEvent(new Event('change', { bubbles: true }));
  await wait(400);
  await idle(240000);
  out.bandSaved = Math.abs(Number(doc.world.params.climate.band) - 1.5) < 1e-6;
  out.bandApplied = !!doc.climate && Math.abs(doc.climate.band - 1.5) < 1e-6;
  const polarAfter = polarShare();
  out.bandPolarDown = polarAfter < polarBefore + 1e-9;
  if (!out.bandSaved) fail('ширина пояса не ушла в параметры карты');
  if (!out.bandApplied) fail('климат не пересобрался с новой шириной пояса');
  if (!out.bandPolarDown) fail('расширение пояса не уменьшило полярные биомы');
  bandInput.value = '100';
  bandInput.dispatchEvent(new Event('input', { bubbles: true }));
  bandInput.dispatchEvent(new Event('change', { bubbles: true }));
  await wait(400);
  await idle(240000);

  // --- 5b. экватор тянется мышью прямо на карте (панель открыта)
  const canvas = document.getElementById('view');
  const rect = canvas.getBoundingClientRect();
  const view = state.view;
  const eqY0 = doc.equatorAt();
  const screenY0 = view.worldToScreen(0, eqY0 * doc.h).y + rect.top;
  const cx = rect.left + rect.width * 0.5;
  const send = (type, clientY) => canvas.dispatchEvent(new PointerEvent(type, {
    clientX: cx, clientY, bubbles: true, cancelable: true, pointerId: 1,
    pointerType: 'mouse', button: 0, buttons: type === 'pointerup' ? 0 : 1
  }));
  send('pointerdown', screenY0);
  send('pointermove', screenY0 + 40);
  const liveEq = Number(doc.world.params.climate.equator);
  send('pointerup', screenY0 + 40);
  await wait(400);
  await idle(240000);
  out.eqDragged = Math.abs(liveEq - Number(doc.world.params.climate.equator)) <= 0.01 && liveEq > eqY0;
  out.eqApplied = !!doc.climate && Math.abs(doc.climate.equator - Number(doc.world.params.climate.equator)) < 1e-6;
  if (!out.eqDragged) fail('экватор не тянется мышью');
  if (!out.eqApplied) fail('после перетаскивания экватор не пересобрался');

  // --- 6. закрытие по «Готово»
  document.getElementById('climate-close').click();
  await wait(50);
  out.closed = state.climatePanel === false && block.hidden;
  if (!out.closed) fail('панель не закрылась');

  // --- 7. климат остаётся данными карты, а не видом
  out.paramsSaved = !!(doc.world.params.climate && typeof doc.world.params.climate.equator === 'number');
  out.coarseSaved = !!(doc.hydro && doc.hydro.elevCoarse && doc.hydro.elevCoarse.data);
  if (!out.paramsSaved) fail('параметры климата не в карте');
  if (!out.coarseSaved) fail('грубая высота не сохранилась в документе');

  // --- 7a. «Течения» и «Лёд» — отдельные галочки в панели «Видимость»
  document.getElementById('visibility-toggle').click();
  await wait(40);
  const visRow = (key) => document.querySelector(
    `#visibility-list [data-vis-kind="base"][data-vis-key="${key}"]`
  );
  const curRow = visRow('currents');
  const iceRow = visRow('ice');
  out.curRow = !!curRow && !curRow.disabled;
  out.iceRow = !!iceRow && !iceRow.disabled;
  if (!out.curRow) fail('в «Видимости» нет включённой строки «Течения»');
  if (!out.iceRow) fail('в «Видимости» нет включённой строки «Лёд»');
  // Течения по умолчанию выключены (диагностический слой). Сначала включаем,
  // чтобы проверить именно гашение, а не исходное состояние.
  if (state.visibility.currents === false) {
    visRow('currents').click();
    await wait(40);
  }
  // панель перерисовывается после каждого клика — строку берём заново
  visRow('currents').click();
  await wait(40);
  visRow('ice').click();
  await wait(60);
  out.curOff = state.visibility.currents === false && doc.visibility.currents === false;
  out.iceOff = state.visibility.ice === false && doc.visibility.ice === false;
  if (!out.curOff) fail('«Течения» не гасятся');
  if (!out.iceOff) fail('«Лёд» не гасится');
  visRow('currents').click();
  await wait(40);
  visRow('ice').click();
  await wait(60);
  out.curBack = state.visibility.currents !== false && doc.visibility.currents !== false;
  out.iceBack = state.visibility.ice !== false && doc.visibility.ice !== false;
  if (!out.curBack) fail('«Течения» не вернулись');
  if (!out.iceBack) fail('«Лёд» не вернулся');
  const savedClimate = doc.climate, rain = savedClimate.precip.slice(), biomes = savedClimate.biome.slice();
  const historyBeforeFlow = state.undo.length;
  visRow('oceanFlow').click();
  const flow = window.AF.OceanFlow.forMap(doc);
  out.oceanFlow = doc.visibility.oceanFlow === true && !doc.visibility.currents &&
    flow.east.some(v => v > 0.1) && flow.south.some(v => v < -0.1);
  if (!out.oceanFlow) fail('Поле циркуляции не открылось через «Видимость»');
  visRow('currents').click();
  if (doc.visibility.oceanFlow || !doc.visibility.currents || state.undo.length !== historyBeforeFlow ||
      doc.climate !== savedClimate || !rain.every((v,i)=>v===savedClimate.precip[i]) ||
      !biomes.every((v,i)=>v===savedClimate.biome[i])) fail('Смена вида течений изменила документ');
  document.getElementById('visibility-toggle').click();
  await wait(30);

  // --- 8. реки выключены, а климат всё равно есть
  // (галочка «Реки» на стартовом экране не должна гасить биомы)
  state.dirty = false; // иначе «Новая» спросит про несохранённые правки
  document.querySelector('[data-action="new"]').click();
  await wait(200);
  const riversBox = document.getElementById('layer-rivers');
  if (riversBox.checked) {
    riversBox.checked = false;
    riversBox.dispatchEvent(new Event('change', { bubbles: true }));
  }
  const seedEl2 = document.getElementById('seed-input');
  seedEl2.value = '4243';
  seedEl2.dispatchEvent(new Event('change', { bubbles: true }));
  document.getElementById('start-create').click();
  await wait(250);
  await idle(240000);
  const doc2 = state.doc;
  out.noRiversClimate = !!(doc2 && doc2.world && doc2.world.params.climate && doc2.climate);
  out.noRiversStub = !!(doc2 && doc2.hydro);
  out.noRiversEmpty = !doc2 || !doc2.hydro || !doc2.hydro.rivers || doc2.hydro.rivers.length === 0;
  out.noRiversCoarse = !!(doc2 && doc2.hydro && doc2.hydro.elevCoarse);
  if (!out.noRiversClimate) fail('без рек климат не посчитался');
  if (!out.noRiversEmpty) fail('без рек в документе остались реки');
  if (!out.noRiversCoarse) fail('без рек нет грубой высоты для сохранения');

  return out;
})()
