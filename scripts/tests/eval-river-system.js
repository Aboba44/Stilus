/**
 * Система рек в UI: сдвинули ствол — устья притоков поехали за ним, проверка
 * не находит висящих устьев, отмена возвращает всё.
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
  const hydro = doc.hydro;
  const AF = window.AF;
  if (!hydro || !hydro.rivers.length) return { fails: ['гидросеть не построилась'] };
  const before = AF.Hydro.validate(hydro);
  if (!before.ok) fail('генерация с нарушениями: ' + JSON.stringify(before.counts));

  // Ствол, который сам впадает в море: его можно двигать целиком.
  const kidsOf = new Map();
  for (const r of hydro.rivers) {
    if (r.mouth && r.mouth.type === 'junction' && r.mouth.parent != null) {
      kidsOf.set(r.mouth.parent, (kidsOf.get(r.mouth.parent) || 0) + 1);
    }
  }
  let parent = null;
  for (const r of hydro.rivers) {
    if (r.mouth && r.mouth.type === 'sea' && (kidsOf.get(r.id) || 0) >= 1 && r.pts.length > 20) {
      if (!parent || kidsOf.get(r.id) > kidsOf.get(parent.id)) parent = r;
    }
  }
  if (!parent) return { fails: ['не нашлось ствола с притоками'] };
  const kids = hydro.rivers.filter((r) => r.mouth && r.mouth.parent === parent.id);
  out.parent = { id: parent.id, kids: kids.length, pts: parent.pts.length };

  const canvas = document.getElementById('view');
  const rect = canvas.getBoundingClientRect();
  const send = (type, wx, wy, extra = {}) => {
    const p = st.view.worldToScreen(wx, wy);
    canvas.dispatchEvent(new PointerEvent(type, {
      clientX: rect.left + p.x,
      clientY: rect.top + p.y,
      bubbles: true,
      pointerId: 51,
      isPrimary: true,
      pointerType: 'mouse',
      button: 0,
      buttons: type === 'pointerup' ? 0 : 1,
      ...extra
    }));
  };
  const tool = (name) => document.querySelector(`[data-tool="${name}"]`).click();
  tool('select');

  // Клик по стволу: выбираем.
  const mid = parent.pts[(parent.pts.length / 2) | 0];
  send('pointerdown', mid[0], mid[1]);
  send('pointerup', mid[0], mid[1]);
  await frame();
  if (!st.waterSel || st.waterSel.id !== parent.id) return { fails: ['ствол не выбрался'] };
  const handles = (st.waterHandles && st.waterHandles.indices) || [];
  out.handles = handles.length;

  // Точка подальше от ручек, чтобы тянуть фичу целиком, а не изгиб.
  let grab = parent.pts[0];
  let far = -1;
  for (const p of parent.pts) {
    let d = Infinity;
    for (const h of handles) d = Math.min(d, Math.hypot(p[0] - parent.pts[h][0], p[1] - parent.pts[h][1]));
    // ещё и не у самого конца: там устье
    const edge = Math.min(Math.hypot(p[0] - parent.pts[0][0], p[1] - parent.pts[0][1]),
      Math.hypot(p[0] - parent.pts[parent.pts.length - 1][0], p[1] - parent.pts[parent.pts.length - 1][1]));
    const score = Math.min(d, edge);
    if (score > far) { far = score; grab = p; }
  }

  const beforeMouths = kids.map((k) => k.pts[k.pts.length - 1].slice());
  const dx = 26;
  const dy = 0;
  send('pointerdown', grab[0], grab[1]);
  send('pointermove', grab[0] + dx * 0.5, grab[1]);
  send('pointermove', grab[0] + dx, grab[1] + dy);
  send('pointerup', grab[0] + dx, grab[1] + dy);
  await frame();
  await wait(120);

  const after = AF.Hydro.validate(doc.hydro);
  out.validate = { total: after.total, counts: after.counts };
  if (!after.ok) fail('после сдвига ствола нарушения: ' + JSON.stringify(after.counts));

  let moved = 0;
  let offLine = 0;
  kids.forEach((k, i) => {
    const p = k.pts[k.pts.length - 1];
    if (Math.hypot(p[0] - beforeMouths[i][0], p[1] - beforeMouths[i][1]) > 5) moved++;
    const b = AF.Hydro; // проверяем привязку к стволу
    let d = Infinity;
    for (let j = 1; j < parent.pts.length; j++) {
      const a0 = parent.pts[j - 1];
      const b0 = parent.pts[j];
      const vx = b0[0] - a0[0];
      const vy = b0[1] - a0[1];
      const l2 = vx * vx + vy * vy || 1;
      let t = ((p[0] - a0[0]) * vx + (p[1] - a0[1]) * vy) / l2;
      t = Math.max(0, Math.min(1, t));
      d = Math.min(d, Math.hypot(a0[0] + vx * t - p[0], a0[1] + vy * t - p[1]));
    }
    if (d > 1.5) offLine++;
  });
  out.moved = moved;
  out.offLine = offLine;
  if (kids.length && moved === 0) fail('притоки не поехали за стволом');
  if (offLine) fail('устья оторвались от ствола: ' + offLine);

  // Отмена возвращает и ствол, и устья.
  if (st.undo.length) {
    window.__stilusAction('undo');
    await frame();
    await wait(120);
    const back = AF.Hydro.validate(doc.hydro);
    if (!back.ok) fail('после отмены нарушения: ' + JSON.stringify(back.counts));
    const undone = doc.hydro.rivers.filter((r) => kids.some((k) => k.id === r.id));
    if (undone.some((r) => {
      const i = kids.findIndex((k) => k.id === r.id);
      const p = r.pts[r.pts.length - 1];
      return Math.hypot(p[0] - beforeMouths[i][0], p[1] - beforeMouths[i][1]) > 0.02;
    })) fail('отмена не вернула исходные устья');
    window.__stilusAction('redo');
    await frame();
    await wait(120);
    const redone = AF.Hydro.validate(doc.hydro);
    if (!redone.ok) fail('после повтора нарушения: ' + JSON.stringify(redone.counts));
    out.redo = redone.ok && doc.hydro.rivers.some((r) => {
      const i = kids.findIndex((k) => k.id === r.id);
      if (i < 0) return false;
      const p = r.pts[r.pts.length - 1];
      return Math.hypot(p[0] - beforeMouths[i][0], p[1] - beforeMouths[i][1]) > 5;
    });
    if (!out.redo) fail('повтор не вернул сдвиг устьев');
  } else {
    fail('сдвиг не попал в историю');
  }

  return out;
})();
