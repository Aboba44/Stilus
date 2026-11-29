'use strict';

/**
 * Болота: генерация, география и детерминизм.
 *
 * Проверяется не «нарисовалось ли что-то», а свойства слоя:
 *   • болота есть на сверхконтиненте, Пангере и скоплениях;
 *   • все вершины контура лежат на суше (не в море и не в озере);
 *   • уклон под болотом ниже порога — это низина, а не склон;
 *   • рядом есть вода или река;
 *   • density в разумных пределах, площадь и число не взрываются;
 *   • повторная сборка по тому же seed даёт ровно те же полигоны.
 *
 * Запуск: node scripts/tests/marsh-test.js [W] [H] [seed]
 * Переменные: WORLD_TYPE (один тип), RIVERS.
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
const SEED = Number(process.argv[4] || 20261127);
const TYPES = process.env.WORLD_TYPE ? [process.env.WORLD_TYPE] : ['supercontinent', 'pangaea', 'clusters'];
const density = process.env.RIVERS != null ? Number(process.env.RIVERS) : 0.45;
const fails = [];
const fail = (msg) => fails.push(msg);
const num = (v, d = 3) => +Number(v).toFixed(d);

function polygonArea(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return Math.abs(a) * 0.5;
}

function landPixels(mask) {
  let n = 0;
  for (let i = 0; i < mask.length; i++) if (mask[i] >= 128) n++;
  return n;
}

/** Уклон по заполненному рельефу: максимальный перепад на 6 px. */
function slopeAt(hydro, p) {
  const e0 = hydro._filledAt(p[0], p[1]);
  if (e0 == null || !Number.isFinite(e0)) return null;
  const d = 6;
  let m = 0;
  for (const [dx, dy] of [[d, 0], [-d, 0], [0, d], [0, -d]]) {
    const e = hydro._filledAt(p[0] + dx, p[1] + dy);
    if (e == null || !Number.isFinite(e)) continue;
    const s = Math.abs(e - e0) / d;
    if (s > m) m = s;
  }
  return m;
}

/** Ближайшая вода в маске, px (грубый поиск по квадрату). */
function waterNearPx(mask, w, h, p, rad) {
  const x0 = Math.max(0, Math.floor(p[0] - rad));
  const x1 = Math.min(w - 1, Math.ceil(p[0] + rad));
  const y0 = Math.max(0, Math.floor(p[1] - rad));
  const y1 = Math.min(h - 1, Math.ceil(p[1] + rad));
  let best = Infinity;
  for (let y = y0; y <= y1; y++) {
    const row = y * w;
    for (let x = x0; x <= x1; x++) {
      if (mask[row + x] >= 128) continue;
      const d = Math.hypot(x - p[0], y - p[1]);
      if (d < best) best = d;
    }
  }
  return best;
}

function riverNearPx(hydro, p, rad) {
  let best = Infinity;
  for (const r of hydro.rivers) {
    for (const q of r.pts) {
      const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (d < best) best = d;
      if (best <= rad) return best;
    }
  }
  return best;
}

(async () => {
  const out = { size: `${W}×${H}`, seed: SEED, worlds: [], fails };
  for (const type of TYPES) {
    const P = WorldTypes[type] || WorldTypes.clusters;
    const world = await WorldGen.generate({
      w: W, h: H, seed: SEED, worldType: type,
      landShare: P.land / 100, clusters: P.clusters, continents: P.continents,
      plates: 10, islands: 0.55, coast: 0.65, rivers: 0
    }, () => {});
    const t0 = Date.now();
    const hydro = Hydro.build({ mask: world.mask, w: W, h: H, seed: SEED, rivers: density, carveLakes: true, debug: true });
    const buildMs = Date.now() - t0;
    const mask = hydro.carvedMask || world.mask;
    const landPx = landPixels(mask);
    const landArea = landPx;

    const marshes = hydro.marshes || [];
    const totalArea = marshes.reduce((s, m) => s + polygonArea(m.pts), 0);
    const row = {
      type,
      rivers: hydro.rivers.length,
      marshes: marshes.length,
      areaShare: num(totalArea / Math.max(1, landArea), 4),
      minArea: marshes.length ? num(Math.min(...marshes.map((m) => polygonArea(m.pts))), 0) : 0,
      maxArea: marshes.length ? num(Math.max(...marshes.map((m) => polygonArea(m.pts))), 0) : 0,
      densityMin: marshes.length ? num(Math.min(...marshes.map((m) => m.density)), 2) : 0,
      densityMax: marshes.length ? num(Math.max(...marshes.map((m) => m.density)), 2) : 0,
      marshMs: hydro.stats.marshMs || 0,
      buildMs
    };

    if (marshes.length < 2) fail(`${type}: болот ${marshes.length} — слишком мало`);
    if (marshes.length > 80) fail(`${type}: болот ${marshes.length} — слишком много`);
    if (totalArea <= 0) fail(`${type}: болота нулевой площади`);
    if (landPx > 0 && (totalArea / landPx < 0.0015 || totalArea / landPx > 0.16)) {
      fail(`${type}: доля болот ${(totalArea / landPx * 100).toFixed(2)} % суши — вне 0.15…16 %`);
    }

    let badLand = 0;
    let badSlope = 0;
    let badNear = 0;
    let maxSlope = 0;
    let maxWaterDist = 0;
    const badSamples = [];
    for (const m of marshes) {
      if (!m.pts || m.pts.length < 3) fail(`${type}: контур из ${m.pts ? m.pts.length : 0} точек`);
      if (m.source !== 'gen') fail(`${type}: source=${m.source}`);
      if (!(m.density >= 0.2 && m.density <= 1)) fail(`${type}: density=${m.density}`);
      if (!m.pts) continue;
      const a = polygonArea(m.pts);
      if (a < 900) fail(`${type}: болото площадью ${a.toFixed(0)} px²`);
      let near = false;
      for (const p of m.pts) {
        const x = Math.round(p[0]);
        const y = Math.round(p[1]);
        if (x < 0 || y < 0 || x >= W || y >= H) {
          badLand++;
          if (badSamples.length < 5) badSamples.push({ p, why: 'outside' });
          continue;
        }
        if (mask[y * W + x] < 128) {
          badLand++;
          if (badSamples.length < 5) badSamples.push({ p, why: 'water', v: mask[y * W + x] });
        }
        const s = slopeAt(hydro, p);
        if (s != null) {
          if (s > maxSlope) maxSlope = s;
          if (s > 0.025) badSlope++;
        }
        const dw = waterNearPx(mask, W, H, p, 18);
        if (dw > maxWaterDist) maxWaterDist = dw;
        if (dw <= 18) near = true;      }
      if (!near) {
        let riverNear = Infinity;
        for (const p of m.pts) riverNear = Math.min(riverNear, riverNearPx(hydro, p, 24));
        if (riverNear > 24) badNear++;
      }
    }
    row.badLand = badLand;
    row.badSlope = badSlope;
    row.badNear = badNear;
    row.maxSlope = num(maxSlope, 4);
    row.maxWaterDist = Number.isFinite(maxWaterDist) ? num(maxWaterDist, 1) : '>18';
    row.badSamples = badSamples;
    if (badLand > 0) fail(`${type}: ${badLand} вершин болот не на суше`);
    if (badSlope > 0) fail(`${type}: ${badSlope} вершин на уклоне > 0.025`);
    if (badNear > 0) fail(`${type}: ${badNear} болот без воды/реки рядом`);

    // Детерминизм: та же маска и seed обязаны дать те же полигоны.
    const again = Hydro.build({ mask: world.mask, w: W, h: H, seed: SEED, rivers: density, carveLakes: true });
    const a = JSON.stringify(marshes);
    const b = JSON.stringify(again.marshes || []);
    row.deterministic = a === b;
    if (a !== b) fail(`${type}: повторная сборка дала другие болота`);

    out.worlds.push(row);
  }
  console.log(JSON.stringify(out, null, 1));
  if (fails.length) {
    console.error(`\nПРОВАЛ (${fails.length}):`);
    for (const f of fails) console.error('  • ' + f);
    process.exit(1);
  }
  console.log('\nБолота: все проверки пройдены.');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
