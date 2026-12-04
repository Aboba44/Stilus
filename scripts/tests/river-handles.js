'use strict';

/**
 * Ручки редактора реки: скелет ломаной и изгиб участка.
 *
 *   • скелет из 4–20 точек держит форму: каждая выброшенная вершина лежит не
 *     дальше допуска от своей хорды;
 *   • концы реки всегда ручки, индексы отсортированы и в границах;
 *   • изгиб двигает дугу до соседних ручек, а сами соседние ручки — нет;
 *   • смещение максимально в ручке и монотонно падает к краям участка.
 *
 * Запуск: node scripts/tests/river-handles.js [W] [H] [seed]
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..', '..');
global.window = {};
global.document = {
  createElement: () => ({
    width: 0,
    height: 0,
    getContext: () => ({
      createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
      putImageData: () => {}
    })
  })
};
for (const file of ['appearance.js', 'mapdoc.js', 'worldgen.js', 'hydro.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(root, 'src', 'js', file), 'utf8'), { filename: file });
}
const { WorldGen, WorldTypes, Hydro } = global.window.AF;

const W = Number(process.argv[2] || 1600);
const H = Number(process.argv[3] || 1000);
const seed = Number(process.argv[4] || 20261127);
const type = process.env.WORLD_TYPE || 'clusters';
const failures = [];
const fail = (msg) => failures.push(msg);

const lineDist = (p, a, b) => {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy) || 1e-9;
  return Math.abs((p[0] - a[0]) * dy - (p[1] - a[1]) * dx) / len;
};

(async () => {
  const P = WorldTypes[type] || WorldTypes.clusters;
  const world = await WorldGen.generate({
    w: W, h: H, seed, worldType: type,
    landShare: P.land / 100, clusters: P.clusters, continents: P.continents,
    plates: 10, islands: 0.55, coast: 0.65, rivers: 0
  }, () => {});
  const hydro = Hydro.build({ mask: world.mask, w: W, h: H, seed, rivers: 0.45, carveLakes: true });
  if (!hydro.rivers.length) fail('гидросеть не построилась');

  const counts = [];
  let worstTol = 0;
  let checked = 0;
  for (const r of hydro.rivers) {
    const pts = r.pts;
    const w = Array.isArray(r.w) && r.w.length ? r.w[(r.w.length / 2) | 0] : Number(r.w) || 2;
    const tol = Math.max(0.75, Math.min(8, w * 0.6));
    const h = Hydro.simplifyIdx(pts, tol);
    counts.push(h.length);
    if (h[0] !== 0) fail(`река ${r.id}: первая точка не ручка`);
    if (h[h.length - 1] !== pts.length - 1) fail(`река ${r.id}: последняя точка не ручка`);
    for (let i = 1; i < h.length; i++) {
      if (h[i] <= h[i - 1]) fail(`река ${r.id}: ручки не по порядку`);
    }
    // Каждая вершина обязана быть в допуске от хорды своей пары ручек.
    let k = 0;
    for (let i = 0; i < pts.length; i++) {
      while (k + 1 < h.length - 1 && h[k + 1] < i) k++;
      const d = lineDist(pts[i], pts[h[k]], pts[h[k + 1]]);
      if (d > worstTol) worstTol = d;
      if (d > tol + 1e-6) {
        fail(`река ${r.id}: вершина ${i} ушла на ${d.toFixed(2)} при допуске ${tol.toFixed(2)}`);
        break;
      }
    }
    checked++;
  }
  counts.sort((a, b) => a - b);
  const q = (p) => counts[Math.min(counts.length - 1, Math.floor(p * (counts.length - 1)))];

  // Изгиб: берём реку с достаточным скелетом и тянем среднюю ручку.
  let bend = null;
  const sample = hydro.rivers
    .filter((r) => r.pts.length > 40)
    .sort((a, b) => b.pts.length - a.pts.length)[0];
  if (sample) {
    const w = Array.isArray(sample.w) ? sample.w[(sample.w.length / 2) | 0] : 2;
    const tol = Math.max(0.75, Math.min(8, w * 0.6));
    const h = Hydro.simplifyIdx(sample.pts, tol);
    if (h.length >= 3) {
      const pos = (h.length / 2) | 0;
      const index = h[pos];
      const from = h[pos - 1];
      const to = h[pos + 1];
      const pts = sample.pts.map((p) => [p[0], p[1]]);
      const before = pts.map((p) => [p[0], p[1]]);
      const dx = 6;
      const dy = -4;
      Hydro.bendInto(pts, from, to, index, dx, dy);
      const moved = (i) => Math.hypot(pts[i][0] - before[i][0], pts[i][1] - before[i][1]);
      const atIndex = Math.hypot(pts[index][0] - before[index][0] - dx, pts[index][1] - before[index][1] - dy);
      if (atIndex > 1e-6) fail(`изгиб: ручка не сдвинулась на дельту (${atIndex.toFixed(3)})`);
      if (moved(from) > 1e-6) fail('изгиб: соседняя ручка слева сдвинулась');
      if (moved(to) > 1e-6) fail('изгиб: соседняя ручка справа сдвинулась');
      let prev = moved(index);
      for (let i = index + 1; i <= to; i++) {
        const m = moved(i);
        if (m > prev + 1e-6) fail(`изгиб: смещение растёт к краю (${i})`);
        prev = m;
      }
      prev = moved(index);
      for (let i = index - 1; i >= from; i--) {
        const m = moved(i);
        if (m > prev + 1e-6) fail(`изгиб: смещение растёт к краю (${i})`);
        prev = m;
      }
      bend = { index, from, to, atIndex: +moved(index).toFixed(3), atFrom: +moved(from).toFixed(3), atTo: +moved(to).toFixed(3) };
    }
  }

  const out = {
    size: `${W}×${H}`,
    type,
    rivers: hydro.rivers.length,
    checked,
    handles: { min: q(0), p50: q(0.5), p90: q(0.9), max: q(1) },
    worstTol: +worstTol.toFixed(3),
    bend,
    fails: failures.slice(0, 8)
  };
  console.log(JSON.stringify(out, null, 1));
  if (failures.length) process.exit(1);
})();
