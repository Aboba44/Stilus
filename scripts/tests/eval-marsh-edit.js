/**
 * Редактор болот: контур, выбор, плотность, перетаскивание целиком и за узел,
 * удаление и отмена. Возвращает JSON с проверками; падает по списку fails.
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
      pointerId: 51,
      isPrimary: true,
      pointerType: 'mouse',
      button: 0,
      buttons: type === 'pointerup' ? 0 : 1,
      ...extra
    }));
  };
  const click = async (wx, wy) => {
    send('pointerdown', wx, wy);
    send('pointerup', wx, wy);
    await wait(90);
  };
  const dblclick = async (wx, wy) => {
    const p = st.view.worldToScreen(wx, wy);
    canvas.dispatchEvent(new MouseEvent('dblclick', {
      clientX: rect.left + p.x,
      clientY: rect.top + p.y,
      bubbles: true
    }));
    await wait(150);
  };
  const drag = async (pts) => {
    send('pointerdown', pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) {
      send('pointermove', pts[i][0], pts[i][1]);
      await frame();
    }
    send('pointerup', pts[pts.length - 1][0], pts[pts.length - 1][1]);
    await wait(220);
  };
  const tool = (name) => {
    document.querySelector(`[data-tool="${name}"]`).click();
    return document.getElementById('status-hint').textContent;
  };
  const inPoly = (x, y, poly) => {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i][0];
      const yi = poly[i][1];
      const xj = poly[j][0];
      const yj = poly[j][1];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi || 1e-9) + xi) inside = !inside;
    }
    return inside;
  };
  const riverDist = (x, y) => {
    let best = Infinity;
    for (const r of st.doc.hydro ? st.doc.hydro.rivers : []) {
      const pts = r.pts || [];
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1];
        const b = pts[i];
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const l2 = dx * dx + dy * dy;
        let t = l2 > 0 ? ((x - a[0]) * dx + (y - a[1]) * dy) / l2 : 0;
        t = Math.max(0, Math.min(1, t));
        const d = Math.hypot(a[0] + dx * t - x, a[1] + dy * t - y);
        if (d < best) best = d;
      }
    }
    return best;
  };
  /** Точка внутри болота, но не на реке: иначе V выберет реку поверх. */
  const safeInside = (m) => {
    const zoom = st.view ? st.view.zoom : 1;
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    for (const p of m.pts) {
      x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]);
      y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]);
    }
    for (let y = y0 + 6; y < y1 - 6; y += 8) {
      for (let x = x0 + 6; x < x1 - 6; x += 8) {
        if (!inPoly(x, y, m.pts)) continue;
        if (riverDist(x, y) <= 12 / zoom) continue;
        let vd = Infinity;
        for (const p of m.pts) vd = Math.min(vd, Math.hypot(p[0] - x, p[1] - y));
        if (vd > 14 / zoom) return [x, y];
      }
    }
    const c = [0, 0];
    for (const p of m.pts) { c[0] += p[0]; c[1] += p[1]; }
    c[0] /= m.pts.length;
    c[1] /= m.pts.length;
    // запасной путь: сдвиг вершины внутрь к центроиду
    for (const p of m.pts) {
      const q = [p[0] * 0.82 + c[0] * 0.18, p[1] * 0.82 + c[1] * 0.18];
      if (inPoly(q[0], q[1], m.pts) && riverDist(q[0], q[1]) > 8 / zoom) return q;
    }
    return c;
  };
  /** Вершина подальше от реки: тогда V точно схватит узел болота. */
  const safeVertex = (m) => {
    const zoom = st.view ? st.view.zoom : 1;
    for (const p of m.pts) {
      if (riverDist(p[0], p[1]) > 14 / zoom) return p;
    }
    return m.pts[0];
  };

  // Площадка на суше: болото ставим на землю, а не в океан.
  let cx = doc.w / 2;
  let cy = doc.h / 2;
  find: for (let r = 0; r < 500; r += 10) {
    for (let a = 0; a < 24; a++) {
      const x = Math.round(doc.w / 2 + Math.cos(a) * r);
      const y = Math.round(doc.h / 2 + Math.sin(a) * r);
      if (x > 120 && y > 120 && x < doc.w - 120 && y < doc.h - 120 && doc.mask[y * doc.w + x] >= 128) {
        cx = x;
        cy = y;
        break find;
      }
    }
  }

  // 1. Инструмент «Болото» и его панель
  const marshBtn = document.querySelector('#water-flyout [data-tool="marsh"]');
  out.flyoutMarsh = {
    inWaterFlyout: !!marshBtn,
    standalone: !!document.querySelector('#tools-drawer > [data-tool="marsh"]'),
    nextToLake: !!(marshBtn && marshBtn.previousElementSibling &&
      marshBtn.previousElementSibling.dataset.tool === 'lake')
  };
  if (!out.flyoutMarsh.inWaterFlyout) fail('болото не в вылете «Вода»');
  if (out.flyoutMarsh.standalone) fail('осталась отдельная кнопка болота в ящике');
  if (!out.flyoutMarsh.nextToLake) fail('болото стоит не рядом с озером');
  out.hintMarsh = tool('marsh');
  out.panels = {
    marsh: !document.getElementById('marsh-block').hidden,
    brush: document.getElementById('brush-block').hidden,
    water: document.getElementById('water-block').hidden,
    lake: document.getElementById('lake-block').hidden
  };
  if (!out.panels.marsh) fail('панель «Болото» не показалась');
  if (!out.panels.brush) fail('в болоте осталась кисть суши');
  if (!out.panels.water) fail('в болоте осталась панель воды');
  if (!out.panels.lake) fail('в болоте осталась кисть озера');

  // 2. Контур кликами и замыкание у первой точки
  const before = doc.hydro ? (doc.hydro.marshes || []).length : 0;
  const pts = [
    [cx - 70, cy - 45],
    [cx + 62, cy - 52],
    [cx + 74, cy + 40],
    [cx - 8, cy + 58],
    [cx - 76, cy + 22]
  ];
  for (const p of pts) await click(p[0], p[1]);
  await click(pts[0][0], pts[0][1]);
  await wait(250);

  const marshes = st.doc.hydro ? (st.doc.hydro.marshes || []) : [];
  out.created = {
    before,
    after: marshes.length,
    selected: st.waterSel ? { ...st.waterSel } : null
  };
  if (marshes.length !== before + 1) fail(`контур не создал болото: ${before} → ${marshes.length}`);
  const marsh = marshes[marshes.length - 1];
  out.marsh = marsh
    ? {
        id: marsh.id,
        points: marsh.pts.length,
        density: marsh.density,
        source: marsh.source,
        first: marsh.pts[0]
      }
    : null;
  if (!marsh) {
    out.ok = false;
    return out;
  }
  if (marsh.source !== 'hand') fail('у болота нет source=hand');
  if (!(marsh.pts.length >= 3)) fail('в контуре меньше трёх точек');
  if (!(marsh.density >= 0.4 && marsh.density <= 0.7)) fail('плотность по умолчанию вне 40–70 %: ' + marsh.density);
  if (!(st.waterSel && st.waterSel.kind === 'marsh' && st.waterSel.id === marsh.id)) {
    fail('созданное болото не выбралось');
  }

  // 3. V выбирает болото, панель показывает плотность
  tool('select');
  const inside = safeInside(marsh);
  await click(inside[0], inside[1]);
  await wait(150);
  out.selected = st.waterSel ? { ...st.waterSel } : null;
  out.marshPanelAfterSelect = {
    visible: !document.getElementById('marsh-block').hidden,
    waterHidden: document.getElementById('water-block').hidden,
    text: document.getElementById('marsh-selected').textContent
  };
  if (!out.selected || out.selected.kind !== 'marsh') fail('V не выбрал болото');
  if (!out.marshPanelAfterSelect.visible) fail('при выбранном болоте нет панели болота');
  if (!out.marshPanelAfterSelect.waterHidden) fail('при выбранном болоте показана панель реки');

  // 4. Плотность
  const densityEl = document.getElementById('marsh-density');
  densityEl.value = '82';
  densityEl.dispatchEvent(new Event('input', { bubbles: true }));
  densityEl.dispatchEvent(new Event('change', { bubbles: true }));
  await wait(220);
  out.densityAfter = marsh.density;
  if (Math.abs(marsh.density - 0.82) > 0.011) fail('плотность не применилась: ' + marsh.density);

  // 4б. density реально меняет непрозрачность слоя, а не только цифру в файле
  const renderAlphaMax = () => {
    const img = { width: 280, height: 280, data: new Uint8ClampedArray(280 * 280 * 4) };
    st.doc.renderInto(img, 280, 280, Math.round(marsh.pts[0][0]) - 140, Math.round(marsh.pts[0][1]) - 140, 1);
    const layer = st.doc._mLayer;
    let mx = 0;
    if (layer) for (let i = 3; i < layer.length; i += 4) if (layer[i] > mx) mx = layer[i];
    return mx;
  };
  const alphaHigh = renderAlphaMax();
  densityEl.value = '20';
  densityEl.dispatchEvent(new Event('input', { bubbles: true }));
  densityEl.dispatchEvent(new Event('change', { bubbles: true }));
  await wait(200);
  const alphaLow = renderAlphaMax();
  out.densityPixels = { high: alphaHigh, low: alphaLow };
  if (!(alphaHigh > alphaLow + 20)) fail(`плотность не меняет непрозрачность: ${alphaHigh} → ${alphaLow}`);
  densityEl.value = '82';
  densityEl.dispatchEvent(new Event('input', { bubbles: true }));
  densityEl.dispatchEvent(new Event('change', { bubbles: true }));
  await wait(200);

  // 4в. Двойной клик по кромке вставляет узел, Alt+клик удаляет
  const pointsBeforeNode = marsh.pts.length;
  const edge = [
    (marsh.pts[0][0] + marsh.pts[1][0]) / 2,
    (marsh.pts[0][1] + marsh.pts[1][1]) / 2
  ];
  await dblclick(edge[0], edge[1]);
  out.insertedNode = marsh.pts.length === pointsBeforeNode + 1;
  if (!out.insertedNode) fail(`двойной клик не вставил узел: ${pointsBeforeNode} → ${marsh.pts.length}`);
  if (out.insertedNode) {
    const insertedIndex = st.waterNodeSel ? st.waterNodeSel.index : pointsBeforeNode;
    const node = marsh.pts[insertedIndex];
    send('pointerdown', node[0], node[1], { altKey: true });
    send('pointerup', node[0], node[1]);
    await wait(180);
    out.deletedNode = marsh.pts.length === pointsBeforeNode;
    if (!out.deletedNode) fail('Alt+клик не удалил узел болота');
  }

  // 5. Перетаскивание целиком
  const pts0 = marsh.pts.map((p) => p.slice());
  await drag([[inside[0], inside[1]], [inside[0] + 18, inside[1] + 12]]);
  out.movedWhole = marsh.pts.every((p, i) =>
    Math.abs(p[0] - pts0[i][0] - 18) < 3 && Math.abs(p[1] - pts0[i][1] - 12) < 3);
  if (!out.movedWhole) fail('болото не сдвинулось целиком');
  if (marsh.source !== 'hand') fail('сдвинутое болото не стало ручным');

  // 6. Перетаскивание за узел (берём вершину подальше от реки)
  tool('select');
  const node = safeVertex(marsh);
  send('pointerdown', node[0], node[1]);
  send('pointerup', node[0], node[1]);
  await wait(80);
  const p0 = marsh.pts[marsh.pts.indexOf(node)] ? marsh.pts[marsh.pts.indexOf(node)].slice() : marsh.pts[0].slice();
  const p0i = marsh.pts.indexOf(node);
  await drag([[node[0], node[1]], [node[0] + 14, node[1] + 9]]);
  out.movedNode = Math.abs(marsh.pts[p0i][0] - p0[0] - 14) < 3 && Math.abs(marsh.pts[p0i][1] - p0[1] - 9) < 3;
  if (!out.movedNode) fail('узел болота не сдвинулся');

  // 7. Удаление и отмена
  const countBeforeDelete = st.doc.hydro.marshes.length;
  keyDelete();
  await wait(220);
  out.deleted = !(st.doc.hydro.marshes || []).some((m) => m.id === marsh.id);
  if (!out.deleted) fail('Del не удалил болото');
  document.querySelector('[data-action="undo"]').click();
  await wait(250);
  out.undeleted = (st.doc.hydro.marshes || []).some((m) => m.id === marsh.id && m.source === 'hand');
  if (!out.undeleted) fail('отмена не вернула болото');
  out.countRestored = st.doc.hydro.marshes.length;
  if (out.countRestored !== countBeforeDelete) fail('после отмены другое число болот');

  // 8. Esc снимает выбор, контур отменяется
  tool('select');
  await click(marsh.pts[0][0] + 2, marsh.pts[0][1] + 2);
  await wait(100);
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await wait(100);
  out.escCleared = !st.waterSel;
  if (!out.escCleared) fail('Esc не снял выбор болота');

  tool('marsh');
  await click(cx - 40, cy - 40);
  await click(cx + 40, cy - 40);
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await wait(100);
  out.draftCancelled = !st.marshDraw && (st.doc.hydro.marshes || []).length === countBeforeDelete;
  if (!out.draftCancelled) fail('Esc не отменил незаконченный контур');

  // 8б. Backspace убирает последнюю точку контура, не создавая болото
  tool('marsh');
  await click(cx - 50, cy - 50);
  await click(cx, cy - 55);
  await click(cx + 50, cy - 50);
  const draftLen = st.marshDraw ? st.marshDraw.pts.length : 0;
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true }));
  await wait(120);
  out.backspacePoint = !!st.marshDraw && st.marshDraw.pts.length === draftLen - 1;
  if (!out.backspacePoint) fail('Backspace не убрал точку контура');
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await wait(100);

  // 9. Пересчёт: сгенерированные болота заменяются, ручное остаётся
  const handBefore = (st.doc.hydro.marshes || []).filter((m) => m.source === 'hand').length;
  document.querySelector('[data-action="rebuild-hydro"]').click();
  await wait(200);
  await idle();
  await wait(500);
  const afterRebuild = st.doc.hydro.marshes || [];
  out.rebuild = {
    hand: afterRebuild.filter((m) => m.source === 'hand').length,
    gen: afterRebuild.filter((m) => m.source === 'gen').length,
    density: (afterRebuild.find((m) => m.source === 'hand') || {}).density
  };
  if (out.rebuild.hand !== handBefore) fail(`пересчёт потерял ручные болота: ${handBefore} → ${out.rebuild.hand}`);
  if (!out.rebuild.gen) fail('после пересчёта нет сгенерированных болот');
  if (Math.abs(out.rebuild.density - 0.82) > 0.011) fail('пересчёт изменил плотность ручного болота: ' + out.rebuild.density);

  // 10. Сохранение и открытие: болото переживает файл
  document.querySelector('[data-action="save"]').click();
  await wait(1500);
  out.dirtyAfterSave = document.getElementById('status-dirty').textContent;
  document.querySelector('[data-action="open"]').click();
  await wait(350);
  await idle();
  await wait(700);
  const opened = st.doc.hydro ? (st.doc.hydro.marshes || []) : [];
  out.reopened = {
    size: [st.doc.w, st.doc.h],
    marshes: opened.length,
    hand: opened.filter((m) => m.source === 'hand').length,
    gen: opened.filter((m) => m.source === 'gen').length,
    density: (opened.find((m) => m.source === 'hand') || {}).density,
    panel: document.getElementById('marsh-count').textContent
  };
  if (!out.reopened.marshes) fail('после открытия болота пропали');
  if (!out.reopened.hand) fail('после открытия пропало ручное болото');
  if (!out.reopened.gen) fail('после открытия пропали сгенерированные болота');
  if (Math.abs(out.reopened.density - 0.82) > 0.011) fail('плотность болота не пережила файл: ' + out.reopened.density);

  // 11. После открытия болото снова выбирается (и экран остаётся с панелью)
  const handOpened = opened.find((m) => m.source === 'hand');
  if (handOpened) {
    tool('select');
    const p = safeInside(handOpened);
    await click(p[0], p[1]);
    await wait(150);
    out.reopenedSelected = st.waterSel ? { ...st.waterSel } : null;
    if (!out.reopenedSelected || out.reopenedSelected.kind !== 'marsh') {
      fail('после открытия болото не выбирается');
    }
  }

  // 12. Вылет «Вода» с болотом рядом — оставляем открытым для снимка
  if (!document.getElementById('side').classList.contains('tools-open')) {
    document.getElementById('tools-toggle').click();
    await wait(160);
  }
  document.getElementById('water-tool').click();
  await wait(220);
  out.flyoutOpen = document.getElementById('water-flyout').classList.contains('open');
  if (!out.flyoutOpen) fail('вылет «Вода» не открылся');

  out.history = st.undo.length;
  out.ok = out.fails.length === 0;
  return out;

  function keyDelete() {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
  }
})()
