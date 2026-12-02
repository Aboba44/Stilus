/**
 * Лассо: выделение, перенос материка, отмена, заливка водой.
 *
 * Запускать с тестовой папкой:
 *   $env:STILUS_SHOT="shots/region.png"
 *   $env:STILUS_EVAL_FILE="scripts/tests/eval-region.js"
 *   $env:STILUS_TEST_DIR="shots/regiontest"
 *   node scripts/launch.js
 */
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const frame = () => Promise.race([
    new Promise((r) => requestAnimationFrame(r)),
    new Promise((r) => setTimeout(r, 60))
  ]);
  const busyEl = document.getElementById('busy');
  const idle = async (limit = 120000) => {
    const t0 = Date.now();
    while (busyEl.classList.contains('show') && Date.now() - t0 < limit) await wait(100);
  };
  const st = window.__stilus;
  const out = { fails: [] };
  const fail = (msg) => out.fails.push(msg);
  const ok = (cond, msg) => { if (!cond) fail(msg); };

  document.getElementById('seed-input').value = '20261129';
  document.querySelector('#start-aspects .chip[data-aspect="3:2"]').click();
  document.querySelector('#start-sizes .size-option[data-step="xs"]').click();
  document.getElementById('start-create').click();
  await wait(250);
  await idle();
  await wait(300);

  const doc = st.doc;
  const mask = () => doc.mask;
  const W = doc.w;
  const H = doc.h;
  const canvas = document.getElementById('view');
  const rect = canvas.getBoundingClientRect();
  const send = (type, wx, wy) => {
    const p = st.view.worldToScreen(wx, wy);
    canvas.dispatchEvent(new PointerEvent(type, {
      clientX: rect.left + p.x,
      clientY: rect.top + p.y,
      bubbles: true,
      pointerId: 71,
      isPrimary: true,
      pointerType: 'mouse',
      button: 0,
      buttons: type === 'pointerup' ? 0 : 1
    }));
  };
  const drawLasso = async (pts) => {
    send('pointerdown', pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) {
      send('pointermove', pts[i][0], pts[i][1]);
      await frame();
    }
    send('pointerup', pts[pts.length - 1][0], pts[pts.length - 1][1]);
    await wait(260);
  };
  const key = (k, extra = {}) => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, ...extra }));
  };
  const total = () => {
    const m = doc.mask;
    let s = 0;
    for (let i = 0; i < m.length; i++) s += m[i];
    return s;
  };
  const same = (a, b) => {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  };

  // Суша подальше от края: у края лассо обрезается листом и проверка плывёт.
  const m0 = doc.mask;
  let px = -1;
  let py = -1;
  for (let y = 120; y < H - 120 && px < 0; y += 3) {
    for (let x = 120; x < W - 120; x += 3) {
      if (m0[y * W + x] === 255 && m0[(y - 60) * W + (x - 60)] < 8 &&
        m0[(y + 60) * W + (x + 60)] < 8) { px = x; py = y; break; }
    }
  }
  ok(px > 0, 'на карте нашлась суша для выделения');
  if (px < 0) return { ok: false, fails: out.fails };

  const half = 46;
  const poly = [
    [px - half, py - half],
    [px + half, py - half],
    [px + half, py + half],
    [px - half, py + half]
  ];

  // 1. Инструмент и панель
  document.querySelector('[data-tool="lasso"]').click();
  await wait(120);
  ok(st.tool === 'lasso', 'инструмент «Лассо» включился');
  ok(!document.getElementById('region-block').hidden, 'панель «Материк» видна');
  out.hint = document.getElementById('status-hint').textContent;

  // 2. Обводка контура
  const before = doc.mask.slice();
  const landBefore = total();
  await drawLasso(poly);
  ok(!!st.region, 'контур замкнулся в выделение');
  ok(st.region && st.region.pts.length >= 4, 'в контуре есть точки: ' + (st.region ? st.region.pts.length : 0));
  ok(!!st.regionSel, 'покрытие выделения посчитано');
  const info = document.getElementById('region-info').textContent;
  ok(/%/.test(info), 'панель показывает долю листа: ' + info);
  out.info = info;

  // 3. Перенос: цель подбираем по воде, чтобы точно видеть, что кусок приехал
  let dx = 0;
  for (const cand of [90, -90, 120, -120, 150, -150]) {
    const tx = px + cand;
    if (tx < 10 || tx > W - 10) continue;
    if (doc.mask[py * W + tx] === 0) { dx = cand; break; }
  }
  ok(dx !== 0, 'нашлось свободное место для переноса');
  if (dx !== 0) {
    const p = st.view.worldToScreen(px, py + 20);
    canvas.dispatchEvent(new PointerEvent('pointerdown', {
      clientX: rect.left + p.x,
      clientY: rect.top + p.y,
      bubbles: true,
      pointerId: 72,
      isPrimary: true,
      pointerType: 'mouse',
      button: 0,
      buttons: 1
    }));
    for (let i = 1; i <= 6; i++) {
      const q = st.view.worldToScreen(px + (dx * i) / 6, py + 20);
      canvas.dispatchEvent(new PointerEvent('pointermove', {
        clientX: rect.left + q.x,
        clientY: rect.top + q.y,
        bubbles: true,
        pointerId: 72,
        isPrimary: true,
        pointerType: 'mouse',
        button: 0,
        buttons: 1
      }));
      await frame();
    }
    const e = st.view.worldToScreen(px + dx, py + 20);
    canvas.dispatchEvent(new PointerEvent('pointerup', {
      clientX: rect.left + e.x,
      clientY: rect.top + e.y,
      bubbles: true,
      pointerId: 72,
      isPrimary: true,
      pointerType: 'mouse',
      button: 0,
      buttons: 0
    }));
    await wait(400);

    ok(doc.mask[py * W + px] === 0, 'на старом месте суши нет');
    ok(doc.mask[py * W + px + dx] > 240, 'на новом месте суша есть: ' + doc.mask[py * W + px + dx]);
    const landAfter = total();
    ok(Math.abs(landAfter - landBefore) / 255 < 400,
      `суша почти сохранилась: было ${(landBefore / 255) | 0}, стало ${(landAfter / 255) | 0}`);
    out.undoDepth = st.undo.length;
    out.entry = st.undo.length ? st.undo[st.undo.length - 1].type : null;
    ok(out.entry === 'mask2', 'в историю лёг перенос из двух областей: ' + out.entry);

    // 4. Отмена возвращает карту побитово
    document.querySelector('[data-action="undo"]').click();
    await wait(500);
    ok(same(doc.mask, before), 'отмена вернула маску побитово');

    document.querySelector('[data-action="redo"]').click();
    await wait(500);
    ok(doc.mask[py * W + px] === 0 && doc.mask[py * W + px + dx] > 240, 'повтор снова переносит');

    // 5. Del заливает выделение водой
    const beforeDel = doc.mask.slice();
    key('Delete');
    await wait(400);
    ok(doc.mask[py * W + px + dx] === 0, 'Del залил выделение водой');
    ok(!!st.undo.length, 'заливка попала в историю');
    document.querySelector('[data-action="undo"]').click();
    await wait(500);
    ok(same(doc.mask, beforeDel), 'отмена вернула залитое');

    // 6. Esc снимает выделение, смена инструмента тоже
    key('Escape');
    await wait(160);
    ok(!st.region, 'Esc снял выделение');
    ok(document.getElementById('region-water').disabled, 'кнопки панели снова неактивны');
  }

  // Оставляем панель открытой для снимка
  if (!document.getElementById('side').classList.contains('tools-open')) {
    document.getElementById('tools-toggle').click();
    await wait(160);
  }
  document.querySelector('[data-tool="lasso"]').click();
  await wait(200);

  out.ok = out.fails.length === 0;
  return out;
})();
