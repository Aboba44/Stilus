/**
 * Страны в приложении: инструмент, панель, выбор у кромки, узлы,
 * перетаскивание, видимость, сохранение и открытие.
 *
 * Запускать с тестовой папкой (для сохранения/открытия):
 *   $env:STILUS_SHOT="shots/countries-edit.png"
 *   $env:STILUS_EVAL_FILE="scripts/tests/eval-countries.js"
 *   $env:STILUS_TEST_DIR="shots/countriestest"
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

  // Мир детерминирован: иначе река может оказаться ровно под точкой захвата
  // кромки, и «V» выберет воду вместо страны.
  document.getElementById('seed-input').value = '20261129';
  document.getElementById('seed-input').dispatchEvent(new Event('change'));
  // Пропорции задаём явно: сохранённые настройки новой карты могли изменить
  // соотношение, и тогда генератор даёт другой мир — тест становится плавающим.
  document.querySelector('#start-aspects .chip[data-aspect="3:2"]').click();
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
      pointerId: 61,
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
    await wait(100);
  };
  const dblclick = async (wx, wy) => {
    const p = st.view.worldToScreen(wx, wy);
    canvas.dispatchEvent(new MouseEvent('dblclick', {
      clientX: rect.left + p.x,
      clientY: rect.top + p.y,
      bubbles: true
    }));
    await wait(160);
  };
  const drag = async (pts) => {
    send('pointerdown', pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) {
      send('pointermove', pts[i][0], pts[i][1]);
      await frame();
    }
    send('pointerup', pts[pts.length - 1][0], pts[pts.length - 1][1]);
    await wait(240);
  };
  const tool = (name) => {
    document.querySelector(`[data-tool="${name}"]`).click();
    return document.getElementById('status-hint').textContent;
  };
  const key = (k, extra = {}) => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, ...extra }));
  };
  const riverDist = (x, y) => {
    let best = Infinity;
    for (const r of doc.hydro ? doc.hydro.rivers : []) {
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
  /**
   * Точка на кромке, за которую страну тянут целиком: подальше от вершин
   * (иначе схватится узел) и подальше от воды (иначе V выберет реку).
   */
  const borderGrab = (country) => {
    const part = country.parts[0];
    const zoom = st.view ? st.view.zoom : 1;
    const near = 10 / zoom;
    let best = null;
    let bestScore = -Infinity;
    const fallback = [];
    for (let i = 0; i < part.length; i++) {
      const a = part[i];
      const b = part[(i + 1) % part.length];
      for (const t of [0.5, 0.4, 0.6, 0.3, 0.7]) {
        const x = a[0] + (b[0] - a[0]) * t;
        const y = a[1] + (b[1] - a[1]) * t;
        let clearance = Infinity;
        for (const p of part) clearance = Math.min(clearance, Math.hypot(p[0] - x, p[1] - y));
        const score = riverDist(x, y);
        fallback.push({ x, y, score, clearance });
        if (clearance < near) continue;
        if (score < 24 / zoom) continue;
        // приоритет — чистая от рек кромка, при равенстве — дальше от вершин
        const total = score + clearance * 0.01;
        if (total > bestScore) {
          bestScore = total;
          best = [x, y];
        }
      }
    }
    if (best) return best;
    // запасной путь: главное — не схватить вершину, а не «чистота от рек»
    fallback.sort((p, q) => {
      const pc = p.clearance >= near ? 1 : 0;
      const qc = q.clearance >= near ? 1 : 0;
      return qc - pc || q.score - p.score || q.clearance - p.clearance;
    });
    return fallback.length ? [fallback[0].x, fallback[0].y] : null;
  };
  /** Все точки кромки, где не схватится узел; сначала самые чистые от рек. */
  const borderCandidates = (country) => {
    const part = country.parts[0];
    const zoom = st.view ? st.view.zoom : 1;
    const near = 10 / zoom;
    const list = [];
    for (let i = 0; i < part.length; i++) {
      const a = part[i];
      const b = part[(i + 1) % part.length];
      for (const t of [0.5, 0.4, 0.6, 0.3, 0.7]) {
        const x = a[0] + (b[0] - a[0]) * t;
        const y = a[1] + (b[1] - a[1]) * t;
        let clearance = Infinity;
        for (const p of part) clearance = Math.min(clearance, Math.hypot(p[0] - x, p[1] - y));
        if (clearance < near) continue;
        list.push({ x, y, score: riverDist(x, y), clearance });
      }
    }
    list.sort((p, q) => q.score - p.score || q.clearance - p.clearance);
    return list.map((p) => [p.x, p.y]);
  };

  /** Вершина подальше от воды: за неё тянут узел. */
  const cleanVertex = (country) => {
    let best = country.parts[0][0];
    let bestScore = -Infinity;
    for (const p of country.parts[0]) {
      const score = riverDist(p[0], p[1]);
      if (score > bestScore) {
        bestScore = score;
        best = p;
      }
    }
    return best;
  };
  const insideCount = (country, x, y) => {
    const part = country.parts[0];
    let inside = false;
    for (let i = 0, j = part.length - 1; i < part.length; j = i++) {
      const xi = part[i][0];
      const yi = part[i][1];
      const xj = part[j][0];
      const yj = part[j][1];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi || 1e-9) + xi) inside = !inside;
    }
    return inside;
  };
  const partBounds = (country) => {
    const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    for (const p of country.parts[0]) {
      b.x0 = Math.min(b.x0, p[0]); b.x1 = Math.max(b.x1, p[0]);
      b.y0 = Math.min(b.y0, p[1]); b.y1 = Math.max(b.y1, p[1]);
    }
    return b;
  };
  /**
   * Точка внутри страны. Обхват берега может разбить нарисованную область на
   * несколько частей (материк и острова), поэтому центр исходной площадки не
   * обязан оказаться внутри: берём самую крупную часть и ищем точку в ней.
   */
  const insidePoint = (country) => {
    const CAC = window.AF.Countries;
    let best = null;
    let bestArea = -1;
    for (const part of country.parts || []) {
      const area = Math.abs(CAC.signedArea(part));
      if (area > bestArea) {
        bestArea = area;
        best = part;
      }
    }
    const bb = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    for (const p of best || []) {
      bb.x0 = Math.min(bb.x0, p[0]); bb.x1 = Math.max(bb.x1, p[0]);
      bb.y0 = Math.min(bb.y0, p[1]); bb.y1 = Math.max(bb.y1, p[1]);
    }
    const sx = Math.max(3, (bb.x1 - bb.x0) / 24);
    const sy = Math.max(3, (bb.y1 - bb.y0) / 24);
    for (let y = bb.y0 + sy / 2; y < bb.y1; y += sy) {
      for (let x = bb.x0 + sx / 2; x < bb.x1; x += sx) {
        if (CAC.pointIn({ parts: [best] }, x, y)) return [x, y];
      }
    }
    // совсем тонкая часть — берём середину ребра: клик по кромке тоже выбирает
    const a = best && best[0];
    const b = best && best[1 % best.length];
    return a && b ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] : [cx, cy];
  };

  // Площадка на суше, вокруг которой нет воды: иначе обхват берега превратит
  // ручной контур в трассированный и края станут короткими.
  let cx = doc.w / 2;
  let cy = doc.h / 2;
  const drySpot = (x, y) => {
    for (let dy = -160; dy <= 160; dy += 16) {
      for (let dx = -160; dx <= 160; dx += 16) {
        const xx = x + dx;
        const yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= doc.w || yy >= doc.h) return false;
        if (doc.mask[yy * doc.w + xx] < 128) return false;
      }
    }
    return true;
  };
  find: for (let r = 0; r < 700; r += 20) {
    for (let a = 0; a < 32; a++) {
      const x = Math.round(doc.w / 2 + Math.cos(a / 32 * Math.PI * 2) * r);
      const y = Math.round(doc.h / 2 + Math.sin(a / 32 * Math.PI * 2) * r);
      if (x < 220 || y < 220 || x > doc.w - 220 || y > doc.h - 220) continue;
      if (!drySpot(x, y)) continue;
      cx = x;
      cy = y;
      break find;
    }
  }

  // 1. Инструмент и панель
  const countryBtn = document.querySelector('#tools-drawer [data-tool="country"]');
  out.tool = {
    exists: !!countryBtn,
    inFlyout: !!document.querySelector('#water-flyout [data-tool="country"]'),
    title: countryBtn ? countryBtn.getAttribute('title') : ''
  };
  if (!countryBtn) {
    out.ok = false;
    return out;
  }
  if (out.tool.inFlyout) fail('страны попали в вылет «Вода»');
  if (!/\(C\)/.test(out.tool.title)) fail('у кнопки нет подсказки про клавишу C');

  out.hint = tool('country');
  out.panels = {
    countryShown: !document.getElementById('country-block').hidden,
    marshHidden: document.getElementById('marsh-block').hidden,
    waterHidden: document.getElementById('water-block').hidden,
    brushHidden: document.getElementById('brush-block').hidden,
    lakeHidden: document.getElementById('lake-block').hidden
  };
  if (!out.panels.countryShown) fail('панель «Страны» не показалась');
  for (const k of ['marshHidden', 'waterHidden', 'brushHidden', 'lakeHidden']) {
    if (!out.panels[k]) fail(`в инструменте стран показан лишний блок: ${k}`);
  }
  out.brushDefaults = {
    width: st.countryBrush.width,
    rough: st.countryBrush.rough,
    smooth: st.countryBrush.smooth,
    panelWidth: document.getElementById('country-width').value,
    panelRough: document.getElementById('country-rough').value,
    panelSmooth: document.getElementById('country-smooth').value
  };
  out.coastDefaults = {
    exists: !!document.getElementById('country-coast'),
    checked: document.getElementById('country-coast').checked,
    state: st.coastSnap
  };
  if (!out.coastDefaults.exists) fail('нет галочки «Обхватывать берег»');
  if (!out.coastDefaults.checked) fail('галочка «Обхватывать берег» выключена по умолчанию');
  if (st.coastSnap !== true) fail('обхват берега выключен в состоянии инструмента');
  if (!(st.countryBrush.width > 0)) fail('у пера нет толщины по умолчанию');

  // 2. Контур кликами и замыкание у первой точки
  // Здесь нужна площадка для правки узлов и провинции; обхват берега проверяется отдельно.
  document.getElementById('country-coast').click();
  const before = (doc.countries || []).length;
  const pts = [
    [cx - 90, cy - 55],
    [cx + 80, cy - 62],
    [cx + 96, cy + 52],
    [cx - 10, cy + 74],
    [cx - 98, cy + 28]
  ];
  for (const p of pts) await click(p[0], p[1]);
  await click(pts[0][0], pts[0][1]);
  await wait(280);
  document.getElementById('country-coast').click();

  const list = doc.countries || [];
  out.created = { before, after: list.length, selected: st.countrySel };
  if (list.length !== before + 1) fail(`контур не создал страну: ${before} → ${list.length}`);
  const country = list[list.length - 1];
  if (!country) {
    out.ok = false;
    return out;
  }
  out.country = {
    id: country.id,
    parts: (country.parts || []).length,
    points: country.parts[0].length,
    source: country.source,
    color: country.color,
    width: country.width
  };
  if (country.source !== 'hand') fail('у страны нет source=hand');
  // Обхват берега может законно вернуть несколько частей (материк и острова),
  // поэтому здесь проверяем, что контур вообще есть, а не что он один.
  if (!(country.parts || []).length) fail('у нарисованной страны нет ни одной части');
  if (!(country.parts[0].length >= 3)) fail('в контуре меньше трёх точек');
  if (st.countrySel !== country.id) fail('созданная страна не выбралась');

  // 2б. Граница реально попала в рендер
  const b0 = partBounds(country);
  const rx0 = Math.floor(b0.x0) - 20;
  const ry0 = Math.floor(b0.y0) - 20;
  const rw = Math.ceil(b0.x1 - rx0) + 20;
  const rh = Math.ceil(b0.y1 - ry0) + 20;
  doc.renderInto({ width: rw, height: rh, data: new Uint8ClampedArray(rw * rh * 4) }, rw, rh, rx0, ry0, 1);
  let renderedPixels = 0;
  if (doc._cLayer) for (let i = 3; i < doc._cLayer.length; i += 4) if (doc._cLayer[i] > 0) renderedPixels++;
  out.rendered = renderedPixels;
  if (!(renderedPixels > 50)) fail('граница не попала в рендер: пикселей ' + renderedPixels);

  // 3. Панель: цвет, толщина, имя, пунктир
  const colorEl = document.getElementById('country-color');
  colorEl.value = '#2f5d8a';
  colorEl.dispatchEvent(new Event('input', { bubbles: true }));
  colorEl.dispatchEvent(new Event('change', { bubbles: true }));
  const widthEl = document.getElementById('country-width');
  widthEl.value = '5.5';
  widthEl.dispatchEvent(new Event('input', { bubbles: true }));
  widthEl.dispatchEvent(new Event('change', { bubbles: true }));
  const nameEl = document.getElementById('country-name');
  nameEl.value = 'Ардения';
  nameEl.dispatchEvent(new Event('change', { bubbles: true }));
  const dashEl = document.getElementById('country-dash');
  dashEl.checked = true;
  dashEl.dispatchEvent(new Event('change', { bubbles: true }));
  await wait(240);
  out.style = {
    color: country.color,
    width: country.width,
    name: country.name,
    dash: country.dash,
    selectedText: document.getElementById('country-selected').textContent
  };
  if (country.color !== '#2f5d8a') fail('цвет не применился: ' + country.color);
  if (Math.abs(country.width - 5.5) > 0.01) fail('толщина не применилась: ' + country.width);
  if (country.name !== 'Ардения') fail('имя не применилось: ' + country.name);
  if (country.dash !== 1) fail('пунктир не применился');

  // 4. «Правка»: страна берётся за кромку и тянется целиком
  tool('select');
  const edge = borderGrab(country);
  if (!edge) {
    fail('у страны не нашлось точки кромки для захвата');
    out.ok = false;
    return out;
  }
  await click(edge[0], edge[1]);
  await wait(150);
  out.selectedByV = st.countrySel;
  if (st.countrySel !== country.id) fail('V не выбрал страну у кромки');
  out.panelOnSelect = !document.getElementById('country-block').hidden;
  if (!out.panelOnSelect) fail('при выбранной стране нет панели «Страны»');

  const pts0 = country.parts[0].map((p) => p.slice());
  // Приближаем камеру: у мелких рёбер середина ближе к узлу, чем радиус
  // захвата узла, и страну «за кромку» не ухватить.
  st.view.zoomAt(st.view.vw / 2, st.view.vh / 2, 1.4 / st.view.zoom);
  canvas.dispatchEvent(new PointerEvent('pointermove', {
    clientX: rect.left + 8, clientY: rect.top + 8, bubbles: true, pointerId: 90, pointerType: 'mouse'
  }));
  await wait(320);
  out.dragZoom = +st.view.zoom.toFixed(2);
  // Под курсором может оказаться река — тогда V выберет воду. Пробуем точки
  // кромки по очереди, пока не найдётся чистая.
  const candidates = borderCandidates(country);
  out.grabCandidates = candidates.length;
  let grab = null;
  for (const cand of candidates) {
    send('pointerdown', cand[0], cand[1]);
    const gotWater = !!st.waterSel;
    send('pointerup', cand[0], cand[1]);
    await wait(70);
    if (gotWater) continue;
    grab = cand;
    break;
  }
  if (!grab) {
    fail('не нашлось точки кромки без реки под курсором');
  } else {
    await drag([[grab[0], grab[1]], [grab[0] + 18, grab[1] + 12]]);
    out.movedWhole = country.parts[0].every((p, i) =>
      Math.abs(p[0] - pts0[i][0] - 18) < 3 && Math.abs(p[1] - pts0[i][1] - 12) < 3);
    if (!out.movedWhole) fail('страна не сдвинулась целиком');
    if (country.source !== 'hand') fail('сдвинутая страна не стала ручной');
  }

  // 5. Узлы: двойной клик вставляет, Alt+клик удаляет
  tool('select');
  const selPoint = borderGrab(country);
  await click(selPoint[0], selPoint[1]);
  await wait(140);
  const pointsBeforeNode = country.parts[0].length;
  const e2 = borderGrab(country);
  await dblclick(e2[0], e2[1]);
  out.insertedNode = country.parts[0].length === pointsBeforeNode + 1;
  if (!out.insertedNode) fail(`двойной клик не вставил узел: ${pointsBeforeNode} → ${country.parts[0].length}`);
  if (out.insertedNode) {
    const selNode = st.countryNodeSel;
    const node = selNode ? country.parts[0][selNode.index] : country.parts[0][pointsBeforeNode];
    send('pointerdown', node[0], node[1], { altKey: true });
    send('pointerup', node[0], node[1]);
    await wait(200);
    out.deletedNode = country.parts[0].length === pointsBeforeNode;
    if (!out.deletedNode) fail('Alt+клик не удалил узел страны');
  }

  // 6. Узел тянется отдельно от страны
  tool('select');
  const ev = borderGrab(country);
  await click(ev[0], ev[1]);
  await wait(140);
  const node = cleanVertex(country);
  const nodeIdx = country.parts[0].indexOf(node);
  const node0 = [node[0], node[1]];
  await drag([[node0[0], node0[1]], [node0[0] + 14, node0[1] + 9]]);
  out.movedNode = Math.abs(country.parts[0][nodeIdx][0] - node0[0] - 14) < 3 &&
    Math.abs(country.parts[0][nodeIdx][1] - node0[1] - 9) < 3;
  if (!out.movedNode) fail('узел страны не сдвинулся');

  // 7. Видимость: строка есть и реально скрывает границы
  // Список перерисовывается целиком, поэтому после клика строку ищем заново.
  const visRow = () => document.querySelector('[data-vis-kind="base"][data-vis-key="countries"]');
  document.getElementById('visibility-toggle').click();
  await wait(160);
  out.visibilityRow = !!visRow();
  if (!out.visibilityRow) fail('в панели «Видимость» нет строки «Границы стран»');
  if (out.visibilityRow) {
    visRow().click();
    await wait(160);
    out.hiddenFlag = st.visibility.countries;
    if (st.visibility.countries !== false) fail('строка видимости не выключила страны');
    visRow().click();
    await wait(160);
    out.shownFlag = st.visibility.countries;
    if (st.visibility.countries !== true) fail('строка видимости не включила страны обратно');
  }
  document.querySelector('[data-action="close-visibility"]').click();
  await wait(100);

  // 8. Esc снимает выбор страны
  tool('select');
  const e3 = borderGrab(country);
  await click(e3[0], e3[1]);
  await wait(120);
  if (st.countrySel !== country.id) fail('перед Esc страна не выбралась');
  key('Escape');
  await wait(120);
  out.escCleared = !st.countrySel;
  if (!out.escCleared) fail('Esc не снял выбор страны');

  // 9. Backspace убирает точку контура (на пустом месте, не внутри страны)
  const cb = partBounds(country);
  let sx2 = 0;
  let sy2 = 0;
  let found = false;
  for (let r = 180; r < 800 && !found; r += 20) {
    for (let a = 0; a < 32 && !found; a++) {
      const x = Math.round(cx + Math.cos(a / 32 * Math.PI * 2) * r);
      const y = Math.round(cy + Math.sin(a / 32 * Math.PI * 2) * r);
      if (x < 60 || y < 60 || x > doc.w - 61 || y > doc.h - 61) continue;
      if (x > cb.x0 - 40 && x < cb.x1 + 40 && y > cb.y0 - 40 && y < cb.y1 + 40) continue;
      if (doc.mask[y * doc.w + x] < 128) continue;
      sx2 = x; sy2 = y; found = true;
    }
  }
  out.draftSite = found ? [sx2, sy2] : null;
  tool('country');
  if (!found) {
    fail('не нашлось пустого места для нового контура');
  } else {
    await click(sx2 - 70, sy2 - 40);
    await click(sx2 + 60, sy2 - 50);
    await click(sx2 + 70, sy2 + 45);
    const draftLen = st.countryDraw ? st.countryDraw.pts.length : 0;
    out.draftLen = draftLen;
    key('Backspace');
    await wait(140);
    out.backspacePoint = !!st.countryDraw && st.countryDraw.pts.length === draftLen - 1;
    if (!out.backspacePoint) fail('Backspace не убрал точку контура');
    key('Escape');
    await wait(140);
    out.draftCancelled = !st.countryDraw;
    if (!out.draftCancelled) fail('Esc не отменил незаконченный контур');
  }

  // 9б. Перо: без выбранной страны ползунок задаёт толщину новой, а контур
  // можно нарисовать от руки одним движением.
  tool('country');
  key('Escape');
  await wait(100);
  const brushWidth = document.getElementById('country-width');
  brushWidth.value = '6';
  brushWidth.dispatchEvent(new Event('input', { bubbles: true }));
  brushWidth.dispatchEvent(new Event('change', { bubbles: true }));
  const roughEl = document.getElementById('country-rough');
  roughEl.value = '100';
  roughEl.dispatchEvent(new Event('input', { bubbles: true }));
  const smoothEl = document.getElementById('country-smooth');
  smoothEl.value = '0';
  smoothEl.dispatchEvent(new Event('input', { bubbles: true }));
  await wait(160);
  out.brush = {
    width: st.countryBrush.width,
    rough: st.countryBrush.rough,
    smooth: st.countryBrush.smooth,
    widthLabel: document.getElementById('country-width-val').textContent
  };
  if (Math.abs(out.brush.width - 6) > 0.01) fail('толщина пера не применилась: ' + out.brush.width);
  if (out.brush.rough !== 100) fail('шероховатость не применилась: ' + out.brush.rough);
  if (out.brush.smooth !== 0) fail('сглаживание не применилось: ' + out.brush.smooth);

  if (found) {
    const fx = sx2;
    const fy = sy2;
    const loop = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      loop.push([fx + Math.cos(a) * 60, fy + Math.sin(a) * 55]);
    }
    send('pointerdown', loop[0][0], loop[0][1]);
    for (let i = 1; i < loop.length; i++) {
      send('pointermove', loop[i][0], loop[i][1]);
      await frame();
    }
    // отпускаем ровно у начала: контур должен замкнуться сам
    send('pointerup', loop[0][0], loop[0][1]);
    await wait(320);
    const made = (doc.countries || []).find((c) => c.id === st.countrySel);
    out.freehand = {
      count: (doc.countries || []).length,
      selected: st.countrySel,
      draftOpen: !!st.countryDraw,
      width: made ? made.width : null,
      points: made ? made.parts[0].length : 0
    };
    if (!made) fail('рисование от руки не создало страну');
    if (st.countryDraw) fail('контур не замкнулся при отпускании у начала');
    if (made && Math.abs(made.width - 6) > 0.01) fail('новая страна не получила толщину пера: ' + made.width);
    if (made && made.parts[0].length < 3) fail('у нарисованной страны меньше трёх точек');
    if (made) {
      key('Delete');
      await wait(240);
    }
  }

  // 10. Удаление и отмена
  tool('country');
  const inside = insidePoint(country);
  out.insidePoint = inside;
  await click(inside[0], inside[1]);
  await wait(140);
  out.selectedInside = st.countrySel;
  if (st.countrySel !== country.id) fail('в инструменте стран клик внутри не выбрал страну');
  const countBeforeDelete = (doc.countries || []).length;
  key('Delete');
  await wait(240);
  out.deleted = !(doc.countries || []).some((c) => c.id === country.id);
  if (!out.deleted) fail('Del не удалил страну');
  document.querySelector('[data-action="undo"]').click();
  await wait(320);
  out.undone = (doc.countries || []).some((c) => c.id === country.id);
  if (!out.undone) fail('отмена не вернула страну');
  out.countRestored = (doc.countries || []).length;
  if (out.countRestored !== countBeforeDelete) fail('после отмены другое число стран');

  // 11. Сохранение и открытие
  await click(...inside);
  const originalParts = JSON.stringify(st.doc.countries.find(c => c.id === country.id).parts);
  document.getElementById('province-create').click();
  const box = AF.Countries.bounds(country);
  let triangle;
  for (let y = box.y0; y < box.y1 && !triangle; y += 4) {
    for (let x = box.x0; x < box.x1; x += 4) {
      const pts = [[x,y],[x+12,y],[x+8,y+12]];
      if (AF.Countries.fitsProvince(country, pts)) { triangle = pts; break; }
    }
  }
  if (!triangle) throw Error('Не найден участок для проверки провинции');
  for (const point of triangle) await click(...point);
  if (st.countryDraw) key('Enter');
  const provinceName = document.getElementById('province-name');
  provinceName.value = 'Северный кряж';
  provinceName.dispatchEvent(new Event('change'));
  provinceName.blur();
  const provinceOf = () => st.doc.countries.find(c => c.id === country.id).provinces?.[0];
  if (provinceOf()?.name !== 'Северный кряж') fail('провинция не создана или не названа');
  const action = async name => {
    document.querySelector('[data-action="' + name + '"]').click();
    await wait(150);
  };
  await action('undo'); await action('undo');
  if (provinceOf()) fail('отмена не убрала провинцию');
  await action('redo'); await action('redo');
  if (provinceOf()?.name !== 'Северный кряж') fail('повтор не вернул провинцию');
  if (JSON.stringify(st.doc.countries.find(c => c.id === country.id).parts) !== originalParts) fail('изменился контур страны');
  const saved = (doc.countries || []).find((c) => c.id === country.id);
  document.querySelector('[data-action="save"]').click();
  await wait(1600);
  out.dirtyAfterSave = document.getElementById('status-dirty').textContent;
  document.querySelector('[data-action="open"]').click();
  await wait(350);
  await idle();
  await wait(800);
  const opened = (st.doc.countries || []).slice();
  const back = opened.find((c) => c.id === country.id);
  if (JSON.stringify(back?.provinces) !== JSON.stringify(saved.provinces) || !back?.provinces?.length) fail('провинция не пережила файл');
  out.reopened = {
    size: [st.doc.w, st.doc.h],
    count: opened.length,
    found: !!back,
    name: back && back.name,
    color: back && back.color,
    width: back && back.width,
    dash: back && back.dash,
    parts: back ? (back.parts || []).length : 0,
    points: back && back.parts ? back.parts[0].length : 0,
    panel: document.getElementById('country-count').textContent
  };
  if (!back) fail('после открытия страна пропала');
  if (back && back.name !== (saved.name || null)) fail('имя не пережило файл: ' + (back && back.name));
  if (back && back.color !== saved.color) fail('цвет не пережил файл');
  if (back && Math.abs(back.width - saved.width) > 0.01) fail('толщина не пережила файл');
  if (back && back.dash !== saved.dash) fail('пунктир не пережил файл');
  if (back && (back.parts || []).length !== (saved.parts || []).length) fail('части не пережили файл');
  if (back && back.parts[0].length !== saved.parts[0].length) fail('точки контура не пережили файл');

  // 12. После открытия страна снова выбирается
  if (back) {
    tool('country');
    const p = insidePoint(back);
    await click(p[0], p[1]);
    await wait(160);
    out.reopenedSelected = st.countrySel;
    if (st.countrySel !== back.id) fail('после открытия страна не выбирается');
  }

  // 13. Обхват берега: страна, залезшая в море, ложится на сушу.
  // Карта уже переоткрыта в шаге 11, поэтому берём живой документ, а не
  // ссылку на старый.
  const live = st.doc;
  const findCoast = (avoid) => {
    for (let y = 80; y < live.h - 80; y += 6) {
      for (let x = 110; x < live.w - 120; x += 3) {
        if (live.mask[y * live.w + x] < 128) continue;
        if (live.mask[y * live.w + x + 40] >= 128) continue;
        let c = x;
        while (c < live.w - 1 && live.mask[y * live.w + c] >= 128) c++;
        if (c < 110 || c > live.w - 80) continue;
        if (avoid && c > avoid.x0 - 120 && c < avoid.x1 + 120 && y > avoid.y0 - 120 && y < avoid.y1 + 120) continue;
        return { x: c, y };
      }
    }
    return null;
  };
  const drawRect = async (x0, y0, x1, y1) => {
    await click(x0, y0);
    await click(x1, y0);
    await click(x1, y1);
    await click(x0, y1);
    await click(x0, y0);
    await wait(400);
  };
  const bboxOf = (c) => {
    const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    for (const part of c.parts) {
      for (const p of part) {
        b.x0 = Math.min(b.x0, p[0]); b.x1 = Math.max(b.x1, p[0]);
        b.y0 = Math.min(b.y0, p[1]); b.y1 = Math.max(b.y1, p[1]);
      }
    }
    return b;
  };
  /** Доля точек контура, рядом с которыми нет суши. */
  const waterPoints = (c, radius) => {
    let wet = 0;
    let total = 0;
    for (const part of c.parts) {
      for (const p of part) {
        total++;
        let land = false;
        for (let dy = -radius; dy <= radius && !land; dy++) {
          for (let dx = -radius; dx <= radius; dx++) {
            const px = Math.round(p[0]) + dx;
            const py = Math.round(p[1]) + dy;
            if (px < 0 || py < 0 || px >= live.w || py >= live.h) continue;
            if (live.mask[py * live.w + px] >= 128) {
              land = true;
              break;
            }
          }
        }
        if (!land) wet++;
      }
    }
    return { wet, total, frac: total ? wet / total : 1 };
  };

  const first = (live.countries || []).find((c) => c.id === country.id);
  const fb = first ? bboxOf(first) : null;
  const coastSite = findCoast(fb);
  out.coastSite = coastSite;
  if (!coastSite) {
    fail('не нашлось берега для проверки обхвата');
  } else {
    tool('country');
    key('Escape');
    await wait(100);
    await drawRect(coastSite.x - 90, coastSite.y - 60, coastSite.x + 70, coastSite.y + 60);
    const made = (live.countries || []).find((c) => c.id === st.countrySel);
    const mb = made ? bboxOf(made) : null;
    const wet = made ? waterPoints(made, 3) : null;
    out.coastSnap = {
      flag: made ? made.coast : null,
      parts: made ? made.parts.length : 0,
      maxX: mb ? Math.round(mb.x1) : null,
      coastX: coastSite.x,
      waterFrac: wet ? +wet.frac.toFixed(3) : null
    };
    if (!made) fail('страна с обхватом берега не создалась');
    if (made && made.coast !== 1) fail('граница не отмечена как снятая с берега');
    // Каждая точка границы должна стоять на берегу: суша в пределах 3 px.
    if (wet && wet.frac > 0.05) {
      fail(`граница ушла в море: ${wet.wet} из ${wet.total} точек без суши рядом`);
    }

    // Выключенная галочка: граница остаётся там, где нарисована.
    const checkbox = document.getElementById('country-coast');
    checkbox.checked = false;
    checkbox.dispatchEvent(new Event('change', { bubbles: true }));
    await wait(120);
    const site2 = findCoast({
      x0: Math.min(fb.x0, mb ? mb.x0 : fb.x0),
      y0: Math.min(fb.y0, mb ? mb.y0 : fb.y0),
      x1: Math.max(fb.x1, mb ? mb.x1 : fb.x1),
      y1: Math.max(fb.y1, mb ? mb.y1 : fb.y1)
    });
    out.coastOffSite = site2;
    if (site2) {
      tool('country');
      key('Escape');
      await wait(100);
      await drawRect(site2.x - 90, site2.y - 55, site2.x + 70, site2.y + 55);
      const made2 = (live.countries || []).find((c) => c.id === st.countrySel);
      const mb2 = made2 ? bboxOf(made2) : null;
      const wet2 = made2 ? waterPoints(made2, 2) : null;
      out.noCoastSnap = {
        flag: made2 ? made2.coast : null,
        maxX: mb2 ? Math.round(mb2.x1) : null,
        coastX: site2.x,
        waterFrac: wet2 ? +wet2.frac.toFixed(3) : null
      };
      if (!made2) fail('страна без обхвата не создалась');
      if (made2 && made2.coast !== 0) fail('при выключенной галочке граница всё равно снята с берега');
      // Без обхвата часть контура обязана остаться в море.
      if (wet2 && wet2.frac < 0.15) {
        fail(`без обхвата граница не осталась в море: ${wet2.wet} из ${wet2.total} точек`);
      }
    }
  }

  // 13б. Общая граница: поздняя страна обрезается по ранней, участок кромки
  // становится общим, а кнопка «Сшить границы» сводит уже нарисованные страны.
  key('Escape');
  await wait(80);
  const keepCountries = live.countries;
  const square = (id, x0, y0, x1, y1) => ({
    id,
    name: null,
    parts: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1]]],
    color: '#8a4b2a',
    width: 2,
    dash: 0,
    coast: 0,
    capital: null,
    source: 'hand'
  });
  const areaOf = (c) => (c.parts || []).reduce((s, p) => s + Math.abs(window.AF.Countries.signedArea(p)), 0);
  const hasPoint = (c, x, y) => (c.parts || []).some((p) => p.some((q) =>
    Math.abs(q[0] - x) < 0.3 && Math.abs(q[1] - y) < 0.3));
  const gx = Math.round(live.w * 0.55);
  const gy = Math.round(live.h * 0.55);
  const c1 = square(9101, gx, gy, gx + 160, gy + 160);
  const c2 = square(9102, gx + 90, gy + 90, gx + 250, gy + 250);
  live.countries = [c1, c2];
  st.countrySel = null;
  tool('country');
  await click(gx + 10, gy + 10);
  await wait(180);
  const stitchBtn = document.getElementById('country-stitch');
  out.stitchButton = { exists: !!stitchBtn, enabled: !!stitchBtn && !stitchBtn.disabled };
  if (!stitchBtn) fail('нет кнопки «Сшить границы»');
  if (stitchBtn && stitchBtn.disabled) fail('кнопка «Сшить границы» выключена при двух странах');
  if (stitchBtn && !stitchBtn.disabled) {
    stitchBtn.click();
    await wait(420);
  }
  out.stitch = {
    c2area: +areaOf(c2).toFixed(1),
    sharedA: hasPoint(c2, gx + 160, gy + 90),
    sharedB: hasPoint(c2, gx + 90, gy + 160),
    c1area: +areaOf(c1).toFixed(1)
  };
  // 160×160 − 70×70 = 20700; старшая страна не меняется.
  if (Math.abs(out.stitch.c2area - 20700) > 2) fail('кнопка «Сшить границы» не обрезала позднюю страну: ' + out.stitch.c2area);
  if (!out.stitch.sharedA || !out.stitch.sharedB) fail('у стран нет общих углов границы');
  if (Math.abs(out.stitch.c1area - 25600) > 2) fail('старшая страна изменилась при сшивании');

  // Автоматически: новая страна, заходящая на старую, обрезается при замыкании.
  const cob = document.getElementById('country-coast');
  cob.checked = false;
  cob.dispatchEvent(new Event('change', { bubbles: true }));
  const rough = document.getElementById('country-rough');
  rough.value = '0';
  rough.dispatchEvent(new Event('input', { bubbles: true }));
  const smooth = document.getElementById('country-smooth');
  smooth.value = '0';
  smooth.dispatchEvent(new Event('input', { bubbles: true }));

  // Прилипание к соседу: зазор 4 px закрывается, кромка садится на чужую.
  const snapBox = document.getElementById('country-snap');
  out.snapSetting = { exists: !!snapBox, checked: !!snapBox && snapBox.checked, state: st.countrySnap };
  if (!snapBox) fail('нет галочки «Прилипать к границам соседей»');
  if (snapBox && !snapBox.checked) fail('прилипание к соседям выключено по умолчанию');
  if (st.countrySnap !== true) fail('в состоянии прилипание к соседям выключено');
  const maxXOf = (c) => (c.parts || []).reduce((m, p) => p.reduce((mm, q) => Math.max(mm, q[0]), m), -Infinity);
  live.countries = [square(9104, gx, gy, gx + 160, gy + 160)];
  st.countrySel = null;
  tool('country');
  key('Escape');
  await wait(100);
  await drawRect(gx - 80, gy + 20, gx - 4, gy + 80);
  const gapMade = (live.countries || []).find((c) => c.id === st.countrySel);
  out.snapGap = {
    created: !!gapMade,
    right: gapMade ? +maxXOf(gapMade).toFixed(1) : null,
    area: gapMade ? +areaOf(gapMade).toFixed(1) : 0
  };
  if (!gapMade) fail('страна с зазором не создалась');
  if (gapMade && Math.abs(maxXOf(gapMade) - gx) > 0.6) fail('зазор не закрылся прилипанием: ' + maxXOf(gapMade));
  if (gapMade && Math.abs(areaOf(gapMade) - 4800) > 120) fail('прилипание неверно изменило площадь: ' + areaOf(gapMade));

  // Выключенное прилипание: зазор остаётся зазором.
  snapBox.checked = false;
  snapBox.dispatchEvent(new Event('change', { bubbles: true }));
  live.countries = [square(9105, gx, gy, gx + 160, gy + 160)];
  st.countrySel = null;
  tool('country');
  key('Escape');
  await wait(100);
  await drawRect(gx - 80, gy + 20, gx - 4, gy + 80);
  const gapOff = (live.countries || []).find((c) => c.id === st.countrySel);
  out.snapOff = {
    created: !!gapOff,
    right: gapOff ? +maxXOf(gapOff).toFixed(1) : null,
    area: gapOff ? +areaOf(gapOff).toFixed(1) : 0
  };
  if (!gapOff) fail('страна без прилипания не создалась');
  if (gapOff && Math.abs(maxXOf(gapOff) - (gx - 4)) > 0.6) fail('выключенное прилипание сдвинуло кромку: ' + maxXOf(gapOff));
  snapBox.checked = true;
  snapBox.dispatchEvent(new Event('change', { bubbles: true }));

  live.countries = [square(9103, gx, gy, gx + 160, gy + 160)];
  st.countrySel = null;
  tool('country');
  key('Escape');
  await wait(100);
  await drawRect(gx - 80, gy + 20, gx + 120, gy + 80);
  const autoMade = (live.countries || []).find((c) => c.id === st.countrySel);
  const autoArea = autoMade ? areaOf(autoMade) : 0;
  out.autoClip = {
    created: !!autoMade,
    area: +autoArea.toFixed(1),
    inside: autoMade ? autoMade.parts.some((p) => p.some((q) =>
      q[0] > gx + 0.5 && q[1] > gy + 0.5)) : false
  };
  // 200×60 минус заход 120×60 = 4800; внутри старой страны вершин быть не должно.
  if (!autoMade) fail('страна поверх соседа не создалась');
  if (autoMade && Math.abs(autoArea - 4800) > 260) fail('новая страна не обрезалась по соседу при замыкании: ' + autoArea);
  if (out.autoClip.inside) fail('у новой страны остались вершины внутри соседа');

  // 13в. Список стран, порядок старшинства и проверка границ.
  const cA = square(9201, gx, gy, gx + 160, gy + 160);
  const cB = square(9202, gx + 90, gy + 90, gx + 250, gy + 250);
  cA.name = 'A';
  cB.name = 'B';
  live.countries = [cA, cB];
  st.countrySel = null;
  tool('country');
  await wait(120);
  const rows = [...document.querySelectorAll('#country-list .country-row')];
  out.countryList = {
    rows: rows.length,
    names: rows.map((r) => r.querySelector('.country-row-name').textContent)
  };
  if (rows.length !== 2) fail(`в списке стран ${rows.length} строк вместо 2`);
  if (out.countryList.names.join('|') !== 'A|B') fail('список стран неверного порядка: ' + out.countryList.names.join('|'));
  if (rows.length === 2) {
    rows[1].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await wait(140);
    out.listSelect = st.countrySel;
    if (st.countrySel !== 9202) fail('клик по строке списка не выбрал страну: ' + st.countrySel);
    // после выбора список перерисован — берём живую строку заново
    const liveRows = [...document.querySelectorAll('#country-list .country-row')];
    const up = liveRows[1] ? liveRows[1].querySelector('[data-act="up"]') : null;
    if (!up) fail('в строке нет кнопки «выше»');
    else {
      up.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await wait(180);
    }
    out.countryOrder = live.countries.map((c) => c.name);
    if (out.countryOrder.join('|') !== 'B|A') fail('порядок старшинства не поменялся: ' + out.countryOrder.join('|'));
  }
  document.getElementById('country-check').click();
  await wait(220);
  const issueEls = [...document.querySelectorAll('#country-issues .country-issue')];
  out.check = {
    issues: issueEls.length,
    text: issueEls[0] ? issueEls[0].textContent : ''
  };
  if (issueEls.length !== 1) fail(`проверка границ нашла ${issueEls.length} проблем вместо 1`);
  if (issueEls[0] && out.check.text.indexOf('Пересечение') < 0) fail('проблема названа не пересечением: ' + out.check.text);
  if (issueEls[0]) {
    issueEls[0].click();
    await wait(180);
    out.issueFocus = {
      selected: st.countrySel,
      zoom: +st.view.zoom.toFixed(2)
    };
    if (st.countrySel !== 9201 && st.countrySel !== 9202) fail('переход к проблеме не выбрал страну');
  }
  // «Сшить границы» должна убрать пересечение, и повторная проверка — чистая.
  document.getElementById('country-stitch').click();
  await wait(320);
  document.getElementById('country-check').click();
  await wait(220);
  out.checkClean = !!document.querySelector('#country-issues .country-issue-ok');
  if (!out.checkClean) fail('после сшивания проверка всё ещё находит проблемы');

  live.countries = keepCountries;
  st.countrySel = null;
  st.countryNodeSel = null;
  tool('country');

  // 14. Оставляем панель стран открытой для снимка
  if (!document.getElementById('side').classList.contains('tools-open')) {
    document.getElementById('tools-toggle').click();
    await wait(160);
  }
  tool('country');
  await wait(200);

  out.history = st.undo.length;
  out.ok = out.fails.length === 0;
  return out;
})();
