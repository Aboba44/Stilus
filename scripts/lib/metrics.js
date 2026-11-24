'use strict';

/**
 * Метрики силуэта суши: по ним видно, «блин» это или континент.
 *  - components   — сколько отдельных массивов суши (проливы, острова);
 *  - largestShare — доля крупнейшего массива (1.0 = всё слиплось);
 *  - coastDim     — фрактальная размерность берега (у реальных карт ~1.15–1.35);
 *  - hullRatio    — площадь выпуклой оболочки / площадь суши (изрезанность).
 */
function analyzeLand(mask, w, h) {
  const N = w * h;
  const comp = new Int32Array(N).fill(-1);
  const sizes = [];
  const stack = new Int32Array(N);
  let sp = 0;

  for (let i = 0; i < N; i++) {
    if (mask[i] <= 127 || comp[i] >= 0) continue;
    const id = sizes.length;
    let size = 0;
    stack[sp++] = i;
    comp[i] = id;
    while (sp > 0) {
      const c = stack[--sp];
      size++;
      const x = c % w;
      const y = (c / w) | 0;
      if (x > 0 && mask[c - 1] > 127 && comp[c - 1] < 0) { comp[c - 1] = id; stack[sp++] = c - 1; }
      if (x < w - 1 && mask[c + 1] > 127 && comp[c + 1] < 0) { comp[c + 1] = id; stack[sp++] = c + 1; }
      if (y > 0 && mask[c - w] > 127 && comp[c - w] < 0) { comp[c - w] = id; stack[sp++] = c - w; }
      if (y < h - 1 && mask[c + w] > 127 && comp[c + w] < 0) { comp[c + w] = id; stack[sp++] = c + w; }
    }
    sizes.push(size);
  }

  let landArea = 0;
  for (const s of sizes) landArea += s;
  const big = sizes.slice().sort((a, b) => b - a);
  const largestShare = landArea ? big[0] / landArea : 0;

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

  return {
    components: sizes.length,
    largestShare: +largestShare.toFixed(3),
    coastDim: +coastDim.toFixed(3),
    hullRatio: +hullRatio.toFixed(2),
    landShare: +(landArea / N).toFixed(3),
    coastPixels: coast.length
  };
}

module.exports = { analyzeLand };
