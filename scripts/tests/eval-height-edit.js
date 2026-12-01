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

  // --- 1. инструмент и панель
  const btn = document.querySelector('[data-tool="height"]');
  out.hasTool = !!btn;
  if (!btn) return out;
  btn.click();
  await wait(80);
  out.tool = state.tool;
  const block = document.getElementById('height-block');
  out.panel = !!block && !block.hidden;
  if (out.tool !== 'height') fail('инструмент не переключился');
  if (!out.panel) fail('панель «Кисть высоты» не показалась');

  // --- 2. мазок по холсту
  const canvas = document.getElementById('view');
  const rect = canvas.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const before = Uint8Array.from(doc.hydro.elevCoarse.data);
  const ev = (type, x, y) => canvas.dispatchEvent(new PointerEvent(type, {
    clientX: x, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1,
    pointerId: 7, pointerType: 'mouse', bubbles: true
  }));
  ev('pointerdown', cx, cy);
  ev('pointermove', cx + 12, cy + 6);
  ev('pointerup', cx + 12, cy + 6);
  await wait(80);
  let changed = 0;
  for (let i = 0; i < before.length; i++) if (doc.hydro.elevCoarse.data[i] !== before[i]) changed++;
  out.changedCells = changed;
  out.stale = state.heightStale === true;
  out.recalcEnabled = !document.getElementById('height-recalc').disabled;
  console.log('changed', changed, 'stale', state.heightStale);
  if (!changed) fail('мазок не изменил высоту');
  if (!out.stale) fail('правка не помечена как «есть правки»');
  if (!out.recalcEnabled) fail('кнопка «Пересчитать климат» не включилась');

  // --- 3. пересчёт климата
  const altBefore = doc.climate.alt.slice();
  document.getElementById('height-recalc').click();
  await wait(400);
  let altDiff = 0;
  for (let i = 0; i < altBefore.length; i++) if (Math.abs(doc.climate.alt[i] - altBefore[i]) > 1) altDiff++;
  out.altDiff = altDiff;
  out.recalcDisabled = document.getElementById('height-recalc').disabled;
  if (!altDiff) fail('климат не пересчитался: высоты те же');
  if (!out.recalcDisabled) fail('кнопка осталась включённой после пересчёта');

  // --- 4. undo возвращает высоту
  const afterPaint = Uint8Array.from(doc.hydro.elevCoarse.data);
  document.querySelector('[data-action="undo"]').click();
  await wait(500);
  let same = true;
  for (let i = 0; i < before.length; i++) if (doc.hydro.elevCoarse.data[i] !== before[i]) { same = false; break; }
  out.undoRestored = same;
  if (!same) fail('undo не вернул исходные высоты');
  document.querySelector('[data-action="redo"]').click();
  await wait(500);
  let redone = true;
  for (let i = 0; i < afterPaint.length; i++) if (doc.hydro.elevCoarse.data[i] !== afterPaint[i]) { redone = false; break; }
  out.redoBack = redone;
  if (!redone) fail('redo не вернул правку');

  out.ok = out.fails.length === 0;
  return out;
})();
