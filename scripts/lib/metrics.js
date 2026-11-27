'use strict';

/**
 * Метрики силуэта суши: по ним видно, «блин» это или континент.
 *  - components   — сколько отдельных массивов суши (проливы, острова);
 *  - largestShare — доля крупнейшего массива (1.0 = всё слиплось);
 *  - coastDim     — фрактальная размерность берега (у реальных карт ~1.15–1.35);
 *  - hullRatio    — площадь выпуклой оболочки / площадь суши (изрезанность).
 *
 * Для островов отдельно: самые крупные массивы считаются материками
 * (`mainCount`), всё остальное — острова. Так метрика не зависит от того,
 * какие именно капсулы генератор назвал островными.
 */
function analyzeLand(mask, w, h, opts) {
  const options = opts || {};
  const N = w * h;
  const comp = new Int32Array(N).fill(-1);
  const stack = new Int32Array(N);
  const stats = [];

  for (let i = 0; i < N; i++) {
    if (mask[i] <= 127 || comp[i] >= 0) continue;
    const id = stats.length;
    let sp = 0;
    let size = 0;
    let sx = 0;
    let sy = 0;
    let sxx = 0;
    let syy = 0;
    let sxy = 0;
    let minX = w;
    let maxX = -1;
    let minY = h;
    let maxY = -1;
    stack[sp++] = i;
    comp[i] = id;
    while (sp > 0) {
      const c = stack[--sp];
      const x = c % w;
      const y = (c / w) | 0;
      size++;
      sx += x;
      sy += y;
      sxx += x * x;
      syy += y * y;
      sxy += x * y;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (x > 0 && mask[c - 1] > 127 && comp[c - 1] < 0) { comp[c - 1] = id; stack[sp++] = c - 1; }
      if (x < w - 1 && mask[c + 1] > 127 && comp[c + 1] < 0) { comp[c + 1] = id; stack[sp++] = c + 1; }
      if (y > 0 && mask[c - w] > 127 && comp[c - w] < 0) { comp[c - w] = id; stack[sp++] = c - w; }
      if (y < h - 1 && mask[c + w] > 127 && comp[c + w] < 0) { comp[c + w] = id; stack[sp++] = c + w; }
    }
    stats.push({ id, size, sx, sy, sxx, syy, sxy, minX, maxX, minY, maxY });
  }

  let landArea = 0;
  for (const st of stats) landArea += st.size;
  const order = stats.slice().sort((a, b) => b.size - a.size);
  const largestShare = landArea ? order[0].size / landArea : 0;

  const requestedMain = Math.max(0, Math.min(order.length, Math.round(Number(options.mainCount) || 0)));
  // Крупный обломок материка или спутник размером с континент — это не
  // «остров», даже если генератор назвал его отдельным ядром. Всё, что
  // занимает хотя бы 8 % суши, считаем материком.
  let autoMain = 0;
  for (const st of order) {
    if (landArea && st.size / landArea >= 0.08) autoMain++;
    else break;
  }
  const mainCount = Math.max(requestedMain, autoMain);
  const main = order.slice(0, mainCount);
  const islandsRaw = order.slice(mainCount);
  let mainArea = 0;
  for (const st of main) mainArea += st.size;
  let islandArea = 0;
  for (const st of islandsRaw) islandArea += st.size;

  const elongationOf = (st) => {
    const n = st.size;
    if (n < 2) return 1;
    const mx = st.sx / n;
    const my = st.sy / n;
    const cxx = st.sxx / n - mx * mx;
    const cyy = st.syy / n - my * my;
    const cxy = st.sxy / n - mx * my;
    const tr = cxx + cyy;
    const det = cxx * cyy - cxy * cxy;
    const disc = Math.sqrt(Math.max(0, tr * tr / 4 - det));
    const l1 = tr / 2 + disc;
    const l2 = Math.max(1e-9, tr / 2 - disc);
    // у мелкого пиксельного пятна ковариация почти нулевая: без потолка
    // «вытянутость» улетает в тысячи и портит среднее
    return Math.min(12, Math.sqrt(Math.max(1, l1 / l2)));
  };
  const angleOf = (st) => {
    const n = st.size;
    if (n < 2) return 0;
    const mx = st.sx / n;
    const my = st.sy / n;
    const cxx = st.sxx / n - mx * mx;
    const cyy = st.syy / n - my * my;
    const cxy = st.sxy / n - mx * my;
    return 0.5 * Math.atan2(2 * cxy, cxx - cyy);
  };

  const islands = islandsRaw.map((st) => ({
    area: st.size,
    shareOfLand: landArea ? st.size / landArea : 0,
    shareOfMap: st.size / N,
    elong: +elongationOf(st).toFixed(2),
    angle: +angleOf(st).toFixed(3),
    bbox: [st.minX, st.minY, st.maxX - st.minX + 1, st.maxY - st.minY + 1]
  }));
  const islandShares = islands.map((o) => o.shareOfLand).sort((a, b) => a - b);
  const islandMaxShare = islandShares.length ? islandShares[islandShares.length - 1] : 0;
  const islandMedianShare = islandShares.length
    ? islandShares[Math.floor(islandShares.length / 2)]
    : 0;
  const islandMaxMapShare = islands.length
    ? Math.max.apply(null, islands.map((o) => o.shareOfMap))
    : 0;

  // берег: пиксели суши, у которых есть сосед-вода
  const coast = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (mask[i] <= 127) continue;
      const l = x > 0 ? mask[i - 1] : 0;
      const r = x < w - 1 ? mask[i + 1] : 0;
      const u = y > 0 ? mask[i - w] : 0;
      const d = y < h - 1 ? mask[i + w] : 0;
      if (l <= 127 || r <= 127 || u <= 127 || d <= 127) coast.push(i);
    }
  }

  // фрактальная размерность берега: box counting
  const boxes = [2, 4, 8, 16, 32];
  const counts = [];
  for (const b of boxes) {
    const seen = new Set();
    for (const i of coast) {
      const x = i % w;
      const y = (i / w) | 0;
      seen.add(((y / b) | 0) * 100000 + ((x / b) | 0));
    }
    counts.push(seen.size);
  }
  const xs = boxes.map((b) => Math.log(1 / b));
  const ys = counts.map((c) => Math.log(Math.max(1, c)));
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i] - mx) * (ys[i] - my);
    den += (xs[i] - mx) * (xs[i] - mx);
  }
  const coastDim = den ? num / den : 0;

  // выпуклая оболочка по береговым точкам (каждая 5-я, чтобы не тормозить)
  const pts = [];
  for (let k = 0; k < coast.length; k += 5) {
    const i = coast[k];
    pts.push([i % w, (i / w) | 0]);
  }
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper = [];
  for (let k = pts.length - 1; k >= 0; k--) {
    const p = pts[k];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  const hull = lower.slice(0, -1).concat(upper.slice(0, -1));
  let hullArea = 0;
  for (let k = 0; k < hull.length; k++) {
    const a = hull[k];
    const b = hull[(k + 1) % hull.length];
    hullArea += a[0] * b[1] - b[0] * a[1];
  }
  hullArea = Math.abs(hullArea) / 2;
  const hullRatio = landArea ? hullArea / landArea : 0;

  // Средняя вытянутость по заметным островам: пиксельный мусор не учитываем.
  const notice = Math.max(40, N * 2e-5);
  const noticeable = islands.filter((o) => o.area >= notice);
  const islandMeanElong = noticeable.length
    ? noticeable.reduce((s, o) => s + o.elong, 0) / noticeable.length
    : 0;

  return {
    components: stats.length,
    largestShare: +largestShare.toFixed(3),
    coastDim: +coastDim.toFixed(3),
    hullRatio: +hullRatio.toFixed(2),
    landShare: +(landArea / N).toFixed(3),
    coastPixels: coast.length,
    // Островная часть: mainCount — сколько крупнейших массивов считать
    // материками. При mainCount = 0 островами считается всё.
    mainCount,
    mainShare: +(landArea ? mainArea / landArea : 0).toFixed(3),
    islandCount: islands.length,
    islandShare: +(landArea ? islandArea / landArea : 0).toFixed(3),
    islandMaxShare: +islandMaxShare.toFixed(3),
    islandMedianShare: +islandMedianShare.toFixed(4),
    islandMaxMapShare: +islandMaxMapShare.toFixed(4),
    islandMeanElong: +islandMeanElong.toFixed(2),
    islands: islands.slice(0, 12)
  };
}

module.exports = { analyzeLand };
