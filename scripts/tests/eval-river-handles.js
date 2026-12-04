/**
 * Ручки реки: у выбранной реки их 4–25, а не сотни; ручка тянет дугу, а не
 * одну вершину. Возвращает JSON; падает по fails.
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

  document.querySelector('#start-sizes .size-option[data-step="xs"]').click();
  const seedEl = document.getElementById('seed-input');
  seedEl.value = '20261127';
  seedEl.dispatchEvent(new Event('change', { bubbles: true }));
  document.getElementById('start-create').click();
  await wait(250);
  await idle();
  await wait(400);

  const doc = st.doc;
  if (!doc || !doc.hydro || !doc.hydro.rivers.length) {
    return { fails: ['гидросеть не построилась'] };
  }
  const river = doc.hydro.rivers.slice().sort((a, b) => b.pts.length - a.pts.length)[0];
  out.river = { id: river.id, points: river.pts.length };

  const canvas = document.getElementById('view');
  const rect = canvas.getBoundingClientRect();
  const send = (type, wx, wy, extra = {}) => {
    const p = st.view.worldToScreen(wx, wy);
    canvas.dispatchEvent(new PointerEvent(type, {
      clientX: rect.left + p.x,
      clientY: rect.top + p.y,
      bubbles: true,
      pointerId: 41,
      isPrimary: true,
      pointerType: 'mouse',
      button: 0,
      buttons: type === 'pointerup' ? 0 : 1,
      ...extra
    }));
  };
  document.querySelector('[data-tool="select"]').click();

  // Выбрать реку: клик по её вершине (там же лежит ручка).
  const p0 = river.pts[0];
  send('pointerdown', p0[0], p0[1]);
  send('pointerup', p0[0], p0[1]);
  await frame();

  if (!st.waterSel || st.waterSel.id !== river.id) fail('река не выбралась');
  const cache = st.waterHandles;
  if (!cache || cache.id !== river.id) fail('ручки не посчитались');
  const handles = cache ? cache.indices.slice() : [];
  out.handles = handles.length;
  out.pointsPerHandle = +(river.pts.length / Math.max(1, handles.length)).toFixed(1);
  if (!handles.length) return { fails: out.fails.concat('ручек нет'), ...out };
  if (handles.length < 2) fail('ручек меньше двух');
  if (handles.length > 40) fail('ручек всё ещё слишком много: ' + handles.length);
  if (handles[0] !== 0 || handles[handles.length - 1] !== river.pts.length - 1) {
    fail('концы реки не ручки');
  }

  const mid = handles[(handles.length / 2) | 0];
  // Приблизиться к середине реки: на общем плане ручки — точки, и на скриншоте
  // ничего не разобрать. Обычное колесо — зум.
  const focus = river.pts[mid];
  const fp = st.view.worldToScreen(focus[0], focus[1]);
  for (let k = 0; k < 5; k++) {
    canvas.dispatchEvent(new WheelEvent('wheel', {
      deltaY: -240,
      clientX: rect.left + fp.x,
      clientY: rect.top + fp.y,
      bubbles: true,
      cancelable: true
    }));
    await frame();
  }
  out.zoom = +st.view.zoom.toFixed(2);

  // Потянуть среднюю ручку на 18 px: гнётся дуга, а не одна вершина.
  const before = river.pts.map((p) => [p[0], p[1]]);
  const origin = before[mid];
  const dx = 18;
  const dy = -10;
  send('pointerdown', origin[0], origin[1]);
  send('pointermove', origin[0] + dx * 0.5, origin[1] + dy * 0.5);
  send('pointermove', origin[0] + dx, origin[1] + dy);
  send('pointerup', origin[0] + dx, origin[1] + dy);
  await frame();

  const moved = (i) => Math.hypot(river.pts[i][0] - before[i][0], river.pts[i][1] - before[i][1]);
  const movedPoints = river.pts.filter((p, i) => moved(i) > 0.3).length;
  out.movedPoints = movedPoints;
  out.movedAtHandle = +moved(mid).toFixed(2);
  out.undo = !!st.undo.length && st.undo[st.undo.length - 1].type === 'hydro';
  out.source = river.source;
  if (moved(mid) < 5) fail('ручка не сдвинулась');
  if (movedPoints < 3) fail('гнётся одна вершина, а не дуга: ' + movedPoints);
  if (out.source !== 'hand') fail('река не помечена ручной');
  if (!out.undo) fail('изгиб не попал в историю');

  // Вернуть как было, чтобы скриншот показывал штатный вид.
  return out;
})();
