'use strict';

/**
 * Форма литосферных плит: покрытие листа, соседства, детерминизм,
 * прямые участки и разброс площадей.
 *
 * Проверяет:
 *   • ячейки покрывают лист без дыр и наложений;
 *   • каждое внутреннее соседство найдено, у ребра ровно две ячейки;
 *   • заливка и boundary() — одна и та же ломаная;
 *   • детерминизм: два вызова дают одну геометрию;
 *   • самая длинная почти прямая часть границы и доля прямых;
 *   • разброс площадей: есть крупные и мелкие плиты, а не равные клетки;
 *   • цена cells() для 12 и 32 плит.
 *
 * Запуск: node scripts/tests/plates-shape.js [--no-timing]
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..', '..');
const noTiming = process.argv.includes('--no-timing');

global.window = {};
global.document = {
  createElement: () => ({
    width: 0,
    height: 0,
    getContext: () => ({ createImageData: () => null, putImageData: () => {} })
  })
};
for (const file of ['appearance.js', 'mapdoc.js', 'worldgen.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(root, 'src', 'js', file), 'utf8'), { filename: file });
}
const { WorldGen, PlateGeom } = global.window.AF;

const W = 1600;
const H = 1000;
const MIN_DIM = Math.min(W, H);
const fails = [];
const fail = (msg) => fails.push(msg);

const area = (poly) => {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(s) / 2;
};
const std = (arr) => {
  const m = arr.reduce((s, v) => s + v, 0) / arr.length;
  return Math.sqrt(arr.reduce((s, v) => s + (v - m) * (v - m), 0) / arr.length);
};
const vkey = (p) => Math.round(p[0] * 10) / 10 + ',' + Math.round(p[1] * 10) / 10;
const hashCells = (cells) => {
  let h = 2166136261;
  for (const poly of cells) {
    for (const p of poly) {
      h ^= (Math.round(p[0] * 100) * 73856093) ^ (Math.round(p[1] * 100) * 19349663);
      h = Math.imul(h, 16777619);
    }
  }
  return (h >>> 0).toString(16);
};

// Самая длинная часть ломаной, целиком лежащая в полосе ±2 px от своей хорды.
function longestStraight(pts) {
  let best = 0;
  for (let i = 0; i < pts.length; i++) {
    for (let j = pts.length - 1; j > i + 1; j--) {
      const ax = pts[i][0];
      const ay = pts[i][1];
      const bx = pts[j][0];
      const by = pts[j][1];
      const L = Math.hypot(bx - ax, by - ay);
      if (L <= best) break;
      let ok = true;
      for (let k = i + 1; k < j; k++) {
        const d = Math.abs((pts[k][0] - ax) * (by - ay) - (pts[k][1] - ay) * (bx - ax)) / (L || 1);
        if (d > 2) {
          ok = false;
          break;
        }
      }
      if (ok) best = L;
    }
  }
  return best;
}

function coverage(cells) {
  const buf = new Int16Array(W * H).fill(-1);
  let overlaps = 0;
  for (let ci = 0; ci < cells.length; ci++) {
    const poly = cells[ci];
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of poly) {
      if (p[1] < minY) minY = p[1];
      if (p[1] > maxY) maxY = p[1];
    }
    const y0 = Math.max(0, Math.ceil(minY - 0.5));
    const y1 = Math.min(H - 1, Math.floor(maxY - 0.5));
    for (let y = y0; y <= y1; y++) {
      const yc = y + 0.5;
      const xs = [];
      for (let k = 0; k < poly.length; k++) {
        const A = poly[k];
        const B = poly[(k + 1) % poly.length];
        if ((A[1] <= yc && B[1] > yc) || (B[1] <= yc && A[1] > yc)) {
          xs.push(A[0] + ((yc - A[1]) / (B[1] - A[1])) * (B[0] - A[0]));
        }
      }
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const xa = Math.max(0, Math.ceil(xs[k] - 0.5));
        const xb = Math.min(W - 1, Math.ceil(xs[k + 1] - 0.5) - 1);
        for (let x = xa; x <= xb; x++) {
          const idx = y * W + x;
          if (buf[idx] === -1) buf[idx] = ci;
          else if (buf[idx] !== ci) overlaps++;
        }
      }
    }
  }
  let holes = 0;
  for (let i = 0; i < buf.length; i++) if (buf[i] === -1) holes++;
  return { holes, overlaps };
}

function analyze(name, world) {
  const plates = world.plates.map((p) => ({ cx: p.x, cy: p.y, vx: p.vx, vy: p.vy }));
  const cells = PlateGeom.cells(plates, W, H, world.seed);
  const areas = cells.map(area);
  const sorted = [...areas].sort((a, b) => a - b);
  const mean = areas.reduce((s, v) => s + v, 0) / areas.length;
  const cv = std(areas) / mean;
  const maxMin = sorted[sorted.length - 1] / Math.max(1e-6, sorted[0]);

  // Соседства: пары ячеек, которые делят ребро (две общие вершины).
  const edgeCells = new Map();
  for (let i = 0; i < cells.length; i++) {
    const poly = cells[i];
    for (let k = 0; k < poly.length; k++) {
      const a = vkey(poly[k]);
      const b = vkey(poly[(k + 1) % poly.length]);
      if (a === b) continue;
      const key = a < b ? a + '|' + b : b + '|' + a;
      if (!edgeCells.has(key)) edgeCells.set(key, new Set());
      edgeCells.get(key).add(i);
    }
  }
  const expected = new Set();
  for (const set of edgeCells.values()) {
    const arr = [...set];
    for (let a = 0; a < arr.length; a++) {
      for (let b = a + 1; b < arr.length; b++) expected.add(arr[a] + ':' + arr[b]);
    }
  }
  let pairs = 0;
  let missing = 0;
  let symmetric = 0;
  let sameLine = 0;
  let longest = 0;
  let straightSum = 0;
  let totalLen = 0;
  for (let i = 0; i < cells.length; i++) {
    for (let j = i + 1; j < cells.length; j++) {
      const e = PlateGeom.sharedEdge(cells[i], cells[j]);
      if (!e) {
        if (expected.has(i + ':' + j)) missing++;
        continue;
      }
      pairs++;
      if (!expected.has(i + ':' + j)) fail(`${name}: соседство ${i}-${j} найдено, но вершины не общие`);
      const back = PlateGeom.sharedEdge(cells[j], cells[i]);
      if (back && Math.abs(back.len - e.len) < 0.01) symmetric++;
      const curve = PlateGeom.boundary(e, world.seed, MIN_DIM * 0.03);
      if (curve && curve.points === e.pts) sameLine++;
      if (!e.pts || e.pts.length < 2) continue;
      totalLen += e.len;
      const ls = longestStraight(e.pts);
      straightSum += ls;
      if (ls > longest) longest = ls;
    }
  }
  if (missing) fail(`${name}: потеряно соседств — ${missing}`);
  if (pairs !== expected.size) fail(`${name}: соседств ${pairs}, по вершинам ${expected.size}`);
  if (symmetric !== pairs) fail(`${name}: несимметричных рёбер ${pairs - symmetric}`);
  if (sameLine !== pairs) fail(`${name}: boundary() разошёлся с заливкой у ${pairs - sameLine} рёбер`);

  const cov = coverage(cells);
  if (cov.holes) fail(`${name}: дыр в покрытии — ${cov.holes} px`);
  if (cov.overlaps) fail(`${name}: наложений — ${cov.overlaps} px`);

  const cells2 = PlateGeom.cells(plates, W, H, world.seed);
  const deterministic = hashCells(cells) === hashCells(cells2);

  const straightShare = straightSum / Math.max(1, totalLen);
  const out = {
    name,
    plates: plates.length,
    seed: world.seed,
    pairs,
    expectedPairs: expected.size,
    missing,
    areaCV: +cv.toFixed(3),
    areaMaxMin: +maxMin.toFixed(2),
    areaMin: Math.round(sorted[0]),
    areaMax: Math.round(sorted[sorted.length - 1]),
    longestStraight: +longest.toFixed(1),
    straightShare: +straightShare.toFixed(3),
    holes: cov.holes,
    overlaps: cov.overlaps,
    deterministic,
    hash: hashCells(cells)
  };
  if (!deterministic) fail(`${name}: две сборки дали разную геометрию`);
  if (cv < 0.3) fail(`${name}: площади слишком равные, CV = ${cv.toFixed(2)}`);
  if (maxMin < 4) fail(`${name}: нет крупных и мелких плит, max/min = ${maxMin.toFixed(2)}`);
  if (longest > MIN_DIM * 0.18) fail(`${name}: слишком длинная прямая ${longest.toFixed(0)} px`);
  if (straightShare > 0.5) fail(`${name}: доля прямых ${straightShare.toFixed(2)}`);
  return out;
}

const gen = (plates, seed) => WorldGen.generate({
  w: W,
  h: H,
  seed,
  landShare: 0.22,
  worldType: 'clusters',
  clusters: 3,
  continents: 5,
  plates,
  islands: 0.55,
  islandFragment: 0.6,
  islandElongation: 0.55,
  coast: 0.65,
  rivers: 0
}, () => {});

(async () => {
  const out = { size: [W, H], configs: [], fails };
  for (const cfg of [
    { plates: 12, seed: 20261129 },
    { plates: 32, seed: 20261129 },
    { plates: 12, seed: 771111 }
  ]) {
    const world = await gen(cfg.plates, cfg.seed);
    out.configs.push(analyze(`p${cfg.plates}-s${cfg.seed}`, world));
  }

  // Цена холодной сборки cells() для 12 и 32 плит.
  if (!noTiming) {
    const timings = {};
    for (const n of [12, 32]) {
      const world = await gen(n, 424242);
      const plates = world.plates.map((p) => ({ cx: p.x, cy: p.y, vx: p.vx, vy: p.vy }));
      const times = [];
      for (let k = 0; k < 7; k++) {
        const t = process.hrtime.bigint();
        PlateGeom.cells(plates, W, H, world.seed + 1000 + k);
        times.push(Number(process.hrtime.bigint() - t) / 1e6);
      }
      times.sort((a, b) => a - b);
      timings[n] = { medianMs: +times[3].toFixed(2), p95Ms: +times[6].toFixed(2) };
      if (times[3] > 25) fail(`cells() для ${n} плит слишком дорогой: ${times[3].toFixed(1)} мс`);
    }
    out.cellsMs = timings;
  }

  out.ok = fails.length === 0;
  console.log(JSON.stringify(out, null, 2));
  process.exit(out.ok ? 0 : 1);
})();
