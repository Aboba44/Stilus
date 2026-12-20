/**
 * Кисть высоты: инструмент в ящике, панель, мазок по холсту, пересчёт климата,
 * undo. Запуск:
 *
 *   $env:STILUS_SHOT="shots/eval-height-edit.png"
 *   $env:STILUS_EVAL_FILE="scripts/tests/eval-height-edit.js"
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

  // --- маленькая карта с климатом
  [...document.querySelectorAll('#start-aspects .chip')]
    .find((b) => b.textContent.trim() === '3:2').click();
  document.querySelector('#start-sizes .size-option[data-step="xs"]').click();
  for (const id of ['layer-rivers', 'layer-climate']) {
    const box = document.getElementById(id);
    if (box && !box.checked) {
      box.checked = true;
      box.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }
  const seedEl = document.getElementById('seed-input');
  seedEl.value = '909';
  seedEl.dispatchEvent(new Event('change', { bubbles: true }));
  document.getElementById('start-create').click();
  await wait(250);
  await idle(240000);

  const state = window.__stilus;
  const doc = state.doc;
  if (!doc || !doc.hydro || !doc.hydro.elevCoarse) {
    out.fails.push('карта без грубой высоты');
    return out;
  }

  // История климата хранит последний расчёт. Следующий мазок высоты
  // не должен менять его массивы ни при первой правке, ни после повтора.
  document.querySelector('[data-climate-section="world"]').click();
  const quality = document.getElementById('climate-quality');
  quality.value = 'economy';
  quality.dispatchEvent(new Event('change', { bubbles: true }));
  await idle();
  if (doc.climate.settings?.quality !== 'economy') fail('качество климата не сменилось');
  document.getElementById('climate-close').click();

  // --- 1. инструмент и панель
  const landBtn = document.getElementById('land-tool');
  out.hasLandFlyout = !!document.getElementById('land-flyout');
  if (landBtn) {
    landBtn.click();
    await wait(60);
  }
  out.flyoutOpen = state.landFlyoutOpen === true;
  const btn = document.querySelector('[data-action="set-height-raise"]');
  out.hasTool = !!btn;
  if (!btn) return out;
  btn.click();
  await wait(80);
  out.tool = state.tool;
  const block = document.getElementById('height-block');
  out.panel = !!block && !block.hidden;
  if (out.tool !== 'height') fail('инструмент не переключился');
  if (!out.panel) fail('панель «Кисть высоты» не показалась');
  if (document.getElementById('height-raise') || document.getElementById('height-lower')) fail('дублирующие кнопки остались');
  if (!state.heightBrush.raise) fail('режим поднятия не выбран');
  landBtn.click();
  document.querySelector('[data-action="set-height-lower"]').click();
  if (state.heightBrush.raise) fail('режим опускания не выбран');
  landBtn.click();
  btn.click();
  if (!state.heightBrush.raise) fail('режим поднятия не восстановился');

  // --- 2. мазок по холсту
  const canvas = document.getElementById('view');
  const rect = canvas.getBoundingClientRect();
  // Проверяем подъём низины, где раньше первые мазки не меняли высоту.
  const ec = doc.hydro.elevCoarse;
  let point = null;
  for (let y = 2; y < ec.gh - 2; y++) {
    for (let x = 2; x < ec.gw - 2; x++) {
      const i = y * ec.gw + x;
      if (!doc.climate.land[i] || doc.climate.alt[i] !== 0 || ec.data[i] < 30 || ec.data[i] > 50) continue;
      const screen = state.view.worldToScreen((x + 0.5) * ec.cell, (y + 0.5) * ec.cell);
      if (screen.x < 30 || screen.y < 30 || screen.x > rect.width - 30 || screen.y > rect.height - 30) continue;
      point = screen;
      break;
    }
    if (point) break;
  }
  if (!point) { fail('нет доступной точки низины'); return out; }
  const cx = rect.left + point.x;
  const cy = rect.top + point.y;
  const before = Uint8Array.from(doc.hydro.elevCoarse.data);
  const altBefore = Float32Array.from(doc.climate.alt);
  const tempBefore = Float32Array.from(doc.climate.temp);
  const rainBefore = doc.climate.precip.slice(), climateSeed = doc.climate.seed;
  const ev = (type, x, y) => canvas.dispatchEvent(new PointerEvent(type, {
    clientX: x, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1,
    pointerId: 7, pointerType: 'mouse', bubbles: true
  }));
  ev('pointerdown', cx, cy);
  ev('pointermove', cx + 12, cy + 6);
  ev('pointerup', cx + 12, cy + 6);
  await wait(120);
  let changed = 0;
  for (let i = 0; i < before.length; i++) if (doc.hydro.elevCoarse.data[i] !== before[i]) changed++;
  out.changedCells = changed;
  out.stale = state.heightStale === true;
  out.recalcEnabled = !document.getElementById('height-recalc').disabled;
  // Высота должна быть видна сразу, до кнопки: alt пересчитан из байтов.
  out.altRefreshed = doc.climate.alt.some((v, i) => Math.abs(v - altBefore[i]) > 0.00001);
  console.log('changed', changed, 'stale', state.heightStale, 'alt', out.altRefreshed);
  if (!changed) fail('мазок не изменил высоту');
  if (!out.stale) fail('правка не помечена как «есть правки»');
  if (!out.recalcEnabled) fail('кнопка «Пересчитать климат» не включилась');
  if (!out.altRefreshed) fail('высота не пересчиталась сразу после мазка');

  // --- 3. пересчёт климата: температура должна измениться (высота уже видна)
  document.getElementById('height-recalc').click();
  await wait(400);
  let tempDiff = 0;
  for (let i = 0; i < tempBefore.length; i++) if (Math.abs(doc.climate.temp[i] - tempBefore[i]) > 0.000001) tempDiff++;
  out.tempDiff = tempDiff;
  out.recalcDisabled = document.getElementById('height-recalc').disabled;
  if (!tempDiff) fail('климат не пересчитался: температура та же');
  if (!out.recalcDisabled) fail('кнопка осталась включённой после пересчёта');

  // --- 4. undo возвращает высоту
  const afterPaint = Uint8Array.from(doc.hydro.elevCoarse.data);
  document.querySelector('[data-action="undo"]').click();
  await wait(500);
  let same = true;
  for (let i = 0; i < before.length; i++) if (doc.hydro.elevCoarse.data[i] !== before[i]) { same = false; break; }
  out.undoRestored = same;
  if (!same) fail('undo не вернул исходные высоты');
  if (doc.climate.seed !== climateSeed || !rainBefore.every((v,i) => v === doc.climate.precip[i]))
    fail('После отмены высот не восстановились осадки');
  document.querySelector('[data-action="undo"]').click();
  await idle();
  if (doc.climate.settings?.quality !== 'standard') fail('не вернулось стандартное качество');
  document.querySelector('[data-action="redo"]').click();
  await idle();
  out.climateHistory = doc.climate.settings?.quality === 'economy' &&
    altBefore.every((v, i) => doc.climate.alt[i] === v) &&
    rainBefore.every((v, i) => doc.climate.precip[i] === v) &&
    before.every((v, i) => doc.hydro.elevCoarse.data[i] === v);
  if (!out.climateHistory) fail('мазок высоты повредил предыдущий шаг истории климата');
  document.querySelector('[data-action="redo"]').click();
  await wait(500);
  let redone = true;
  for (let i = 0; i < afterPaint.length; i++) if (doc.hydro.elevCoarse.data[i] !== afterPaint[i]) { redone = false; break; }
  out.redoBack = redone;
  if (!redone) fail('redo не вернул правку');

  out.ok = out.fails.length === 0;
  return out;
})();
