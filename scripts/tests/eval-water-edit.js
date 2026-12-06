/**
 * Ручная вода: провести реку, обвести озеро, выбрать, подвинуть, поменять
 * ширину и имя, удалить и отменить, пересчитать с сохранением ручного.
 * Возвращает JSON с проверками; падает по списку fails, если что-то не так.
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
  const seed = document.getElementById('seed-input');
  seed.value = '20261127';
  seed.dispatchEvent(new Event('change', { bubbles: true }));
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
      clientX: rect.left + p.x,
      clientY: rect.top + p.y,
      bubbles: true,
      pointerId: 21,
      isPrimary: true,
      pointerType: 'mouse',
      button: 0,
      buttons: type === 'pointerup' ? 0 : 1
    }));
  };
  const drag = async (worldPts, pause = true) => {
    send('pointerdown', worldPts[0][0], worldPts[0][1]);
    for (let i = 1; i < worldPts.length; i++) {
      send('pointermove', worldPts[i][0], worldPts[i][1]);
      if (pause) await frame();
    }
    send('pointerup', worldPts[worldPts.length - 1][0], worldPts[worldPts.length - 1][1]);
    await wait(220);
  };
  const tool = (name) => {
    document.querySelector(`[data-tool="${name}"]`).click();
    return document.getElementById('status-hint').textContent;
  };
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
  const key = (k, extra = {}) => window.dispatchEvent(new KeyboardEvent('keydown', {
    key: k, bubbles: true, ...extra
  }));

  const cx = doc.w / 2;
  const cy = doc.h / 2;
  // Точка суши рядом с центром: озеро вырезаем именно в суше, иначе проверка
  // «кисть режет воду» ничего не проверяет.
  let landX = cx;
  let landY = cy;
  find: for (let r = 0; r < 500; r += 10) {
    for (let a = 0; a < 24; a++) {
      const x = Math.round(cx + Math.cos(a) * r);
      const y = Math.round(cy + Math.sin(a) * r);
      if (x > 100 && y > 100 && x < doc.w - 100 && y < doc.h - 100 && doc.mask[y * doc.w + x] >= 128) {
        landX = x;
        landY = y;
        break find;
      }
    }
  }

  // Проверка выбора должна попадать в уцелевшее русло. В центре случайной
  // карты бывает море, а ниже сценарий ещё и вырезает озеро у landX/landY.
  let riverPts;
  search: for (let y = 100; y < doc.h - 100; y += 12) {
    for (let x = 110; x < doc.w - 110; x += 12) {
      if (Math.hypot(x - landX, y - landY) < 260) continue;
      const pts = Array.from({ length: 13 }, (_, i) => [x + (i - 6) * 12, y + Math.round(Math.sin(i / 2) * 12)]);
      if (pts.every(([px, py]) => doc.mask[py * doc.w + px] >= 128)) {
        riverPts = pts;
        break search;
      }
    }
  }
  if (!riverPts) return { ok: false, fails: ['не найден сухой участок для ручной реки'] };

  // 1. Река
  out.hintRiver = tool('river');
  const riversBefore = (doc.hydro ? doc.hydro.rivers.length : 0);
  await drag(riverPts);
  out.riversAfter = doc.hydro ? doc.hydro.rivers.length : 0;
  const handRiver = doc.hydro && doc.hydro.rivers[doc.hydro.rivers.length - 1];
  out.river = handRiver
    ? {
        source: handRiver.source,
        points: handRiver.pts.length,
        width: handRiver.w[1],
        kind: handRiver.kind,
        mouth: handRiver.mouth && handRiver.mouth.type
      }
    : null;
  if (out.riversAfter !== riversBefore + 1) fail('река не добавилась');
  if (!handRiver || handRiver.source !== 'hand') fail('у реки нет source=hand');

  // 2. Озеро — это кисть воды: вырезаем сушу
  out.hintLake = tool('lake');
  // В разделе «Озеро» показывается своя кисть, а не старые панели воды/кисти.
  out.lakePanels = {
    lakeVisible: !document.getElementById('lake-block').hidden,
    brushHidden: document.getElementById('brush-block').hidden,
    waterHidden: document.getElementById('water-block').hidden
  };
  if (!out.lakePanels.lakeVisible) fail('панель «Кисть озера» не показалась');
  if (!out.lakePanels.brushHidden) fail('в разделе озера осталась обычная кисть');
  if (!out.lakePanels.waterHidden) fail('в разделе озера осталась панель воды');
  const lakeCx = landX;
  const lakeCy = landY;
  const lakeRect = [lakeCx - 90, lakeCy - 70, 180, 140];
  const lakeWater0 = waterIn(...lakeRect);
  await drag([[lakeCx - 30, lakeCy], [lakeCx + 30, lakeCy]]);
  await wait(250);
  const lakeWater1 = waterIn(...lakeRect);
  out.lake = {
    carved: lakeWater1 - lakeWater0,
    lakesInHydro: doc.hydro && doc.hydro.lakes ? doc.hydro.lakes.length : 0
  };
  if (lakeWater1 - lakeWater0 < 200) fail('кисть «Озеро» почти не вырезала воду: ' + (lakeWater1 - lakeWater0));
  if (doc.hydro && doc.hydro.lakes && doc.hydro.lakes.length) fail('озёра всё ещё объекты');

  // 2а. Ползунки кисти озера доходят до состояния
  const roughEl = document.getElementById('lake-rough');
  roughEl.value = '100';
  roughEl.dispatchEvent(new Event('input', { bubbles: true }));
  const detailEl = document.getElementById('lake-detail');
  detailEl.value = '6';
  detailEl.dispatchEvent(new Event('input', { bubbles: true }));
  await wait(60);
  out.lakeBrush = { rough: st.lakeBrush.rough, detail: st.lakeBrush.detail };
  if (st.lakeBrush.rough !== 1) fail('шероховатость не применилась: ' + st.lakeBrush.rough);
  if (st.lakeBrush.detail !== 6) fail('детализация не применилась: ' + st.lakeBrush.detail);

  // 2б. Кисть «Суша» заливает вырезанное озеро: вода и суша живут по одному
  // правилу (это и был исходный баг — объект закрасить было нельзя).
  tool('land');
  const lakeFillBefore = waterIn(...lakeRect);
  await drag([[lakeCx - 30, lakeCy], [lakeCx + 30, lakeCy]]);
  await wait(250);
  const lakeFillAfter = waterIn(...lakeRect);
  out.landFillsLake = { before: lakeFillBefore, after: lakeFillAfter };
  if (!(lakeFillAfter < lakeFillBefore)) fail('кисть «Суша» не залила вырезанное озеро');

  // 3. Ширина и имя
  tool('select');
  send('pointerdown', riverPts[6][0], riverPts[6][1]);
  send('pointerup', riverPts[6][0], riverPts[6][1]);
  await wait(120);
  out.selected = st.waterSel ? { ...st.waterSel } : null;
  if (!out.selected || out.selected.kind !== 'river') fail('река не выбралась инструментом «Правка»');

  const widthEl = document.getElementById('water-width');
  widthEl.value = '9';
  widthEl.dispatchEvent(new Event('input', { bubbles: true }));
  widthEl.dispatchEvent(new Event('change', { bubbles: true }));
  await wait(150);
  out.widthAfter = handRiver ? handRiver.w[1] : null;
  if (out.widthAfter !== 9) fail('ширина не применилась: ' + out.widthAfter);

  const nameEl = document.getElementById('water-name');
  nameEl.value = 'Тестовая';
  nameEl.dispatchEvent(new Event('change', { bubbles: true }));
  await wait(100);
  out.nameAfter = handRiver ? handRiver.name : null;
  if (out.nameAfter !== 'Тестовая') fail('имя не сохранилось: ' + out.nameAfter);
  out.panelSelected = document.getElementById('water-selected').textContent;

  // 4. Перетаскивание: за узел
  const ptsBefore = handRiver ? handRiver.pts.map((p) => p.slice()) : [];
  await drag([[riverPts[6][0], riverPts[6][1]], [riverPts[6][0] + 20, riverPts[6][1] + 12]]);
  out.vertexMoved = !!(handRiver && handRiver.pts.some((p, i) =>
    Math.abs(p[0] - ptsBefore[i][0]) + Math.abs(p[1] - ptsBefore[i][1]) > 5));
  if (!out.vertexMoved) fail('правка узла не сдвинула реку');

  // 5. Отмена возвращает геометрию
  document.querySelector('[data-action="undo"]').click();
  await wait(200);
  const riverAfterUndo = doc.hydro && doc.hydro.rivers.find((r) => r.id === handRiver.id);
  out.undoRestored = !!(riverAfterUndo && Math.abs(riverAfterUndo.pts[0][0] - ptsBefore[0][0]) < 0.01);
  if (!out.undoRestored) fail('отмена не вернула узел');

  // 6. Удаление и отмена удаления
  tool('select');
  send('pointerdown', riverPts[6][0], riverPts[6][1]);
  send('pointerup', riverPts[6][0], riverPts[6][1]);
  await wait(100);
  if (!st.waterSel) fail('перед удалением река не выбралась');
  key('Delete');
  await wait(200);
  out.deleted = !(doc.hydro.rivers.some((r) => r.id === handRiver.id));
  if (!out.deleted) fail('Del не удалил реку');
  document.querySelector('[data-action="undo"]').click();
  await wait(200);
  out.undeleted = doc.hydro.rivers.some((r) => r.id === handRiver.id && r.name === 'Тестовая');
  if (!out.undeleted) fail('отмена не вернула удалённую реку');

  // 7. Пересчёт не трогает ни ручное, ни вырезанную воду
  const handRiversBefore = doc.hydro.rivers.filter((r) => r.source === 'hand').length;
  const carvedBefore = waterIn(...lakeRect);
  document.querySelector('[data-action="rebuild-hydro"]').click();
  await wait(200);
  await idle();
  await wait(400);
  out.afterRebuild = {
    handRivers: doc.hydro.rivers.filter((r) => r.source === 'hand').length,
    carvedWater: waterIn(...lakeRect),
    generated: doc.hydro.rivers.filter((r) => r.source === 'gen').length,
    stale: !!doc.hydroStale
  };
  // Пересчёт рвёт связи по id — ручные устья обязаны привязаться заново.
  const afterValidate = window.AF.Hydro && window.AF.Hydro.validate
    ? window.AF.Hydro.validate(doc.hydro)
    : { ok: true, total: 0 };
  out.afterRebuild.validate = afterValidate.total;
  if (!afterValidate.ok) fail('после пересчёта нарушения связей: ' + JSON.stringify(afterValidate.counts));
  if (out.afterRebuild.handRivers !== handRiversBefore) fail('пересчёт потерял ручные реки');
  if (out.afterRebuild.carvedWater < carvedBefore) fail('пересчёт стёр вырезанную воду');
  if (out.afterRebuild.stale) fail('после пересчёта осталась пометка «устарело»');

  // 8. Правка берега помечает воду устаревшей
  tool('land');
  await drag([[cx - 60, cy + 200], [cx + 60, cy + 200]]);
  await wait(300);
  out.staleAfterPaint = !!doc.hydroStale;
  out.metaHydro = document.getElementById('meta-hydro').textContent;
  out.note = document.getElementById('water-note').textContent;
  if (!out.staleAfterPaint) fail('правка берега не пометила воду устаревшей');
  if (!/устарело/.test(out.metaHydro)) fail('в сводке нет пометки «устарело»');

  out.history = st.undo.length;
  out.ok = out.fails.length === 0;
  return out;
})()
