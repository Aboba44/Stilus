/**
 * Редактор рек: ручное русло само доходит до воды, узел вставляется и
 * удаляется, река делится и разворачивается, проверка физики включается.
 * Возвращает JSON; падает по fails.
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
  await wait(300);

  const doc = st.doc;
  const canvas = document.getElementById('view');
  const rect = canvas.getBoundingClientRect();
  const send = (type, wx, wy, extra = {}) => {
    const p = st.view.worldToScreen(wx, wy);
    canvas.dispatchEvent(new PointerEvent(type, {
      clientX: rect.left + p.x,
      clientY: rect.top + p.y,
      bubbles: true,
      pointerId: 31,
      isPrimary: true,
      pointerType: 'mouse',
      button: 0,
      buttons: type === 'pointerup' ? 0 : 1,
      ...extra
    }));
  };
  const dbl = (wx, wy) => {
    const p = st.view.worldToScreen(wx, wy);
    canvas.dispatchEvent(new MouseEvent('dblclick', {
      clientX: rect.left + p.x,
      clientY: rect.top + p.y,
      bubbles: true,
      button: 0
    }));
  };
  const tool = (name) => document.querySelector(`[data-tool="${name}"]`).click();
  const drag = async (pts) => {
    send('pointerdown', pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) {
      send('pointermove', pts[i][0], pts[i][1]);
      await frame();
    }
    send('pointerup', pts[pts.length - 1][0], pts[pts.length - 1][1]);
    await wait(400);
  };
  const distToRiver = (x, y) => {
    let best = Infinity;
    for (const r of doc.hydro.rivers) {
      const pts = r.pts || [];
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1];
        const b = pts[i];
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const l2 = dx * dx + dy * dy;
        let t = l2 > 0 ? ((x - a[0]) * dx + (y - a[1]) * dy) / l2 : 0;
        t = Math.max(0, Math.min(1, t));
        best = Math.min(best, Math.hypot(a[0] + dx * t - x, a[1] + dy * t - y));
      }
    }
    return best;
  };
  const waterDist = (x, y) => {
    for (let r = 4; r <= 240; r += 8) {
      for (let a = 0; a < 24; a++) {
        const xx = Math.round(x + Math.cos(a) * r);
        const yy = Math.round(y + Math.sin(a) * r);
        if (xx < 0 || yy < 0 || xx >= doc.w || yy >= doc.h) continue;
        if (doc.mask[yy * doc.w + xx] < 128) return r;
      }
    }
    return Infinity;
  };

  // Точка суши, от которой далеко до рек, но близко до воды: проверяем
  // именно доводку русла, а не привязку к случайной соседней реке.
  let px = -1;
  let py = -1;
  outer:
  for (let y = 160; y < doc.h - 160; y += 32) {
    for (let x = 160; x < doc.w - 160; x += 32) {
      if (doc.mask[y * doc.w + x] < 128) continue;
      if (distToRiver(x, y) < 25) continue;
      const wd = waterDist(x, y);
      if (wd < 60 || wd > 260) continue;
      // линия проверки не должна сама упираться в воду
      if (doc.mask[y * doc.w + x - 24] < 128 || doc.mask[y * doc.w + x + 24] < 128) continue;
      px = x;
      py = y;
      break outer;
    }
  }
  out.spot = [px, py];
  if (px < 0) {
    out.ok = false;
    out.fails.push('не нашли точку для проверки доводки');
    return out;
  }

  // 1. Ручная река: конец сам доходит до воды/реки.
  tool('river');
  out.snapChecked = document.getElementById('water-snap').checked;
  if (!out.snapChecked) fail('галочка «Доводить реку до воды» не включена по умолчанию');
  await drag([[px - 20, py], [px, py]]);
  const hand = doc.hydro.rivers[doc.hydro.rivers.length - 1];
  out.hand = hand ? { points: hand.pts.length, mouth: hand.mouth.type, source: hand.source } : null;
  if (!hand || hand.source !== 'hand') fail('ручная река не создалась');
  if (hand && hand.mouth.type === 'basin') fail('река не дошла до воды: mouth=basin');
  if (hand && hand.pts.length < 4) fail('река не удлинилась по рельефу: ' + hand.pts.length);

  // 2. Выбор и вставка узла двойным кликом.
  tool('select');
  const mid = hand.pts[Math.floor(hand.pts.length / 2)];
  send('pointerdown', mid[0], mid[1]);
  send('pointerup', mid[0], mid[1]);
  await wait(150);
  if (!st.waterSel) fail('река не выбралась');
  const n0 = hand.pts.length;
  const segA = hand.pts[Math.floor(hand.pts.length / 2) - 1];
  const segB = hand.pts[Math.floor(hand.pts.length / 2)];
  dbl((segA[0] + segB[0]) / 2, (segA[1] + segB[1]) / 2);
  await wait(250);
  out.inserted = hand.pts.length - n0;
  if (out.inserted !== 1) fail('двойной клик не вставил узел: ' + out.inserted);

  // 3. Alt+клик удаляет узел.
  const inserted = hand.pts[Math.floor(hand.pts.length / 2)];
  send('pointerdown', inserted[0], inserted[1], { altKey: true });
  await wait(200);
  out.deletedNode = n0 - hand.pts.length;
  if (hand.pts.length !== n0) fail('Alt+клик не удалил узел: ' + hand.pts.length + ' вместо ' + n0);

  // 4. Разделение в узле.
  const splitAt = hand.pts[Math.floor(hand.pts.length / 2)];
  send('pointerdown', splitAt[0], splitAt[1]);
  send('pointerup', splitAt[0], splitAt[1]);
  await wait(150);
  const riversBefore = doc.hydro.rivers.length;
  document.getElementById('water-split').click();
  await wait(300);
  out.split = doc.hydro.rivers.length - riversBefore;
  if (out.split !== 1) fail('река не разделилась: +' + out.split);

  // 5. Разворот выбранной (второй) части.
  const sel = st.waterSel && doc.hydro.rivers.find((r) => r.id === st.waterSel.id);
  if (!sel) fail('после разделения нет выбранной реки');
  else {
    const beforeFirst = sel.pts[0].slice();
    const beforeLast = sel.pts[sel.pts.length - 1].slice();
    document.getElementById('water-reverse').click();
    await wait(250);
    out.reversed = Math.hypot(sel.pts[0][0] - beforeLast[0], sel.pts[0][1] - beforeLast[1]) < 1 &&
      Math.hypot(sel.pts[sel.pts.length - 1][0] - beforeFirst[0], sel.pts[sel.pts.length - 1][1] - beforeFirst[1]) < 1;
    if (!out.reversed) fail('река не развернулась');
  }

  // 6. Проверка физики.
  const phys = document.getElementById('water-physics');
  phys.checked = true;
  phys.dispatchEvent(new Event('change', { bubbles: true }));
  await wait(400);
  out.physics = {
    on: !!st.waterPhysics,
    noteHidden: document.getElementById('water-physics-note').hidden,
    text: document.getElementById('water-physics-note').textContent
  };
  if (!out.physics.on) fail('проверка физики не включилась');
  if (out.physics.noteHidden) fail('строка проверки физики скрыта');
  if (!out.physics.text || !/Проверка:/.test(out.physics.text)) fail('нет текста проверки физики');

  out.ok = out.fails.length === 0;
  return out;
})()
