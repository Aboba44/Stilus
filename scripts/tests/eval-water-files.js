/**
 * Ручная вода переживает сохранение и открытие `.wmap`: река с шириной и
 * именем, озеро, пометка «устарело». Сохраняет карту дважды (после правки
 * берега) и открывает её заново; проверяет фичи в документе и в панели.
 */
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const busyEl = document.getElementById('busy');
  const idle = async (limit = 120000) => {
    const t0 = Date.now();
    while (busyEl.classList.contains('show') && Date.now() - t0 < limit) await wait(100);
  };
  const st = window.__stilus;
  const out = { fails: [] };
  const fail = (msg) => out.fails.push(msg);

  document.querySelector('#start-sizes .size-option[data-step="xs"]').click();
  document.getElementById('start-create').click();
  await wait(250);
  await idle();
  await wait(300);

  const doc = st.doc;
  const canvas = document.getElementById('view');
  const rect = canvas.getBoundingClientRect();
  const send = (type, wx, wy) => {
    const p = st.view.worldToScreen(wx, wy);
    canvas.dispatchEvent(new PointerEvent(type, {
      clientX: rect.left + p.x, clientY: rect.top + p.y, bubbles: true,
      pointerId: 41, isPrimary: true, pointerType: 'mouse', button: 0,
      buttons: type === 'pointerup' ? 0 : 1
    }));
  };
  const drag = async (pts) => {
    send('pointerdown', pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) {
      send('pointermove', pts[i][0], pts[i][1]);
      await new Promise((r) => requestAnimationFrame(r));
    }
    send('pointerup', pts[pts.length - 1][0], pts[pts.length - 1][1]);
    await wait(250);
  };
  const tool = (name) => document.querySelector(`[data-tool="${name}"]`).click();
  const waterIn = (x0, y0, w, h) => {
    const d = st.doc;
    let c = 0;
    for (let y = Math.max(0, y0); y < Math.min(d.h, y0 + h); y++) {
      for (let x = Math.max(0, x0); x < Math.min(d.w, x0 + w); x++) {
        if (d.mask[y * d.w + x] < 128) c++;
      }
    }
    return c;
  };

  let px = 0;
  let py = 0;
  find: for (let r = 0; r < 500; r += 10) {
    for (let a = 0; a < 24; a++) {
      const x = Math.round(doc.w / 2 + Math.cos(a) * r);
      const y = Math.round(doc.h / 2 + Math.sin(a) * r);
      if (x > 20 && y > 20 && x < doc.w - 20 && y < doc.h - 20 && doc.mask[y * doc.w + x] >= 128) {
        px = x; py = y; break find;
      }
    }
  }

  tool('river');
  const riverPts = [];
  for (let i = 0; i <= 10; i++) riverPts.push([px - 120 + i * 24, py + Math.sin(i / 2) * 16]);
  await drag(riverPts);

  tool('lake');
  // Озеро — это вырезанная вода кистью, а не объект.
  const lakeCx = px;
  const lakeCy = py;
  const lakeRect = [lakeCx - 90, lakeCy - 70, 180, 140];
  const lakeWaterBefore = waterIn(...lakeRect);
  await drag([[lakeCx - 30, lakeCy], [lakeCx + 30, lakeCy]]);
  await wait(250);
  const lakeWaterCarved = waterIn(...lakeRect);
  out.lakeCarved = lakeWaterCarved - lakeWaterBefore;
  if (lakeWaterCarved - lakeWaterBefore < 200) fail('кисть «Озеро» почти не вырезала воду: ' + (lakeWaterCarved - lakeWaterBefore));

  tool('select');
  send('pointerdown', riverPts[5][0], riverPts[5][1]);
  send('pointerup', riverPts[5][0], riverPts[5][1]);
  await wait(150);
  const widthEl = document.getElementById('water-width');
  widthEl.value = '7';
  widthEl.dispatchEvent(new Event('input', { bubbles: true }));
  widthEl.dispatchEvent(new Event('change', { bubbles: true }));
  const nameEl = document.getElementById('water-name');
  nameEl.value = 'Исток';
  nameEl.dispatchEvent(new Event('change', { bubbles: true }));
  await wait(200);

  document.querySelector('[data-action="save"]').click();
  await wait(1400);
  out.dirtyAfterSave = document.getElementById('status-dirty').textContent;

  // правка берега → «устарело»; сохраняем уже с пометкой
  tool('land');
  await drag([[px - 60, py + 160], [px + 60, py + 160]]);
  await wait(300);
  out.staleBeforeSave = !!doc.hydroStale;
  document.querySelector('[data-action="save"]').click();
  await wait(1400);

  // открытие заново: подтверждение не спрашивается, карта сохранена
  document.querySelector('[data-action="open"]').click();
  await wait(300);
  await idle();
  await wait(600);

  const h = st.doc.hydro;
  const river = h && h.rivers.find((r) => r.source === 'hand');
  const lakeWaterAfter = waterIn(...lakeRect);
  out.reopened = {
    size: [st.doc.w, st.doc.h],
    rivers: h ? h.rivers.length : 0,
    river: river ? { name: river.name, width: river.w[1], points: river.pts.length } : null,
    lakeWater: { before: lakeWaterBefore, after: lakeWaterAfter },
    stale: !!st.doc.hydroStale,
    meta: document.getElementById('meta-hydro').textContent
  };
  if (!river) fail('после открытия пропала ручная река');
  else {
    if (river.name !== 'Исток') fail('имя реки не сохранилось: ' + river.name);
    if (river.w[1] !== 7) fail('ширина реки не сохранилась: ' + river.w[1]);
    if (river.pts.length < 2) fail('у реки нет геометрии');
  }
  if (lakeWaterAfter < lakeWaterBefore) {
    fail(`вырезанное озеро не пережило сохранение: ${lakeWaterBefore} → ${lakeWaterAfter} px`);
  }
  if (!out.reopened.stale) fail('пометка «устарело» не пережила сохранение');
  if (out.reopened.stale && !/устарело/.test(out.reopened.meta)) fail('в сводке нет «устарело» после открытия');

  out.ok = out.fails.length === 0;
  return out;
})()
