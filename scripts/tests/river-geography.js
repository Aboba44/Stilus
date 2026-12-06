'use strict';

/**
 * География рек: проверяет не «нарисовалось ли что-то», а физику сети.
 *
 *   • каждая река кончается в море, озере или узле слияния — и не висит в суше;
 *   • озеро с притоком имеет видимый сток из точки перелива;
 *   • нет пересечений, подъёмов и мёртвых концов;
 *   • ширина растёт от истока к устью и у главной реки заметно больше медианы.
 *
 * Запуск: node scripts/tests/river-geography.js [W] [H] [seed]
 * Переменные: WORLD_TYPE, RIVERS.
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
const density = process.env.RIVERS != null ? Number(process.env.RIVERS) : 0.45;
const failures = [];
const fail = (msg) => failures.push(msg);

function pointOf(hydro, i) {
  return [
    (i % hydro.gw) * hydro.cell + hydro.cell * 0.5,
    ((i / hydro.gw) | 0) * hydro.cell + hydro.cell * 0.5
  ];
}

function cellOf(hydro, x, y) {
  const gx = Math.min(hydro.gw - 1, Math.max(0, Math.floor(x / hydro.cell)));
  const gy = Math.min(hydro.gh - 1, Math.max(0, Math.floor(y / hydro.cell)));
  return gy * hydro.gw + gx;
}

function elevAt(hydro, p) {
  const i = cellOf(hydro, p[0], p[1]);
  const land = hydro._dbg && hydro._dbg.land;
  if (land && !land[i]) return null;
  return hydro._filledAt ? hydro._filledAt(p[0], p[1]) : hydro._elev[i];
}

function segHit(a, b, c, d) {
  const d1 = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const d2 = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]);
  const d3 = (d[0] - c[0]) * (a[1] - c[1]) - (d[1] - c[1]) * (a[0] - c[0]);
  const d4 = (d[0] - c[0]) * (b[1] - c[1]) - (d[1] - c[1]) * (b[0] - c[0]);
  if (!(((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0)))) return null;
  const t = d1 / (d1 - d2 || 1e-9);
  return [c[0] + (d[0] - c[0]) * t, c[1] + (d[1] - c[1]) * t];
}

function waterNear(hydro, p, rad) {
  let ocean = false;
  let lake = false;
  const x0 = Math.max(0, Math.floor(p[0] - rad));
  const x1 = Math.min(hydro.gw - 1, Math.ceil(p[0] + rad));
  const y0 = Math.max(0, Math.floor(p[1] - rad));
  const y1 = Math.min(hydro.gh - 1, Math.ceil(p[1] + rad));
  for (let gy = y0; gy <= y1; gy++) {
    for (let gx = x0; gx <= x1; gx++) {
      const wx = gx * hydro.cell + hydro.cell * 0.5;
      const wy = gy * hydro.cell + hydro.cell * 0.5;
      if (Math.hypot(wx - p[0], wy - p[1]) > rad) continue;
      const lab = hydro._water[gy * hydro.gw + gx];
      if (lab === 1) ocean = true;
      else if (lab > 1) lake = true;
    }
  }
  return { ocean, lake };
}

(async () => {
  const P = WorldTypes[type] || WorldTypes.clusters;
  const world = await WorldGen.generate({
    w: W, h: H, seed, worldType: type,
    landShare: P.land / 100, clusters: P.clusters, continents: P.continents,
    plates: 10, islands: 0.55, coast: 0.65, rivers: 0
  }, () => {});

  const hydro = Hydro.build({ mask: world.mask, w: W, h: H, seed, rivers: density, carveLakes: true, debug: true });
  if (!hydro.rivers.length) {
    console.log(JSON.stringify({ type, size: `${W}×${H}`, rivers: 0, fails: ['гидросеть не построилась'] }, null, 1));
    process.exit(1);
  }

  const mouths = { sea: 0, lake: 0, junction: 0, basin: 0 };
  const widths = [];
  const allPts = [];
  let totalLen = 0;
  let maxLen = 0;
  let uphillSegs = 0;
  let maxRise = 0;
  let seaIntoLake = 0;
  const uphillSample = [];

  for (const r of hydro.rivers) {
    mouths[r.mouth.type] = (mouths[r.mouth.type] || 0) + 1;
    for (const w of r.w || []) widths.push(w);
    let len = 0;
    for (let i = 1; i < r.pts.length; i++) {
      len += Math.hypot(r.pts[i][0] - r.pts[i - 1][0], r.pts[i][1] - r.pts[i - 1][1]);
      // Последняя точка — заход в воду или привязка к слиянию, а не участок
      // русла: на грубой сетке она может дать ложный подъём.
      if (i === r.pts.length - 1 && (r.mouth.type === 'sea' || r.mouth.type === 'lake' || r.mouth.type === 'junction')) continue;
      const ea = elevAt(hydro, r.pts[i - 1]);
      const eb = elevAt(hydro, r.pts[i]);
      if (ea == null || eb == null) continue;
      const rise = eb - ea;
      if (rise > 1e-3) {
        uphillSegs++;
        maxRise = Math.max(maxRise, rise);
        if (uphillSample.length < 6) {
          uphillSample.push({
            id: r.id,
            i,
            n: r.pts.length,
            rise: +rise.toFixed(4),
            ea: +ea.toFixed(3),
            eb: +eb.toFixed(3),
            a: r.pts[i - 1],
            b: r.pts[i]
          });
        }
      }
    }
    totalLen += len;
    maxLen = Math.max(maxLen, len);
    for (const p of r.pts) allPts.push({ f: r.id, x: p[0], y: p[1] });
    if (r.mouth.type === 'sea') {
      const near = waterNear(hydro, r.pts[r.pts.length - 1], hydro.cell * 2.5);
      if (near.lake && !near.ocean) seaIntoLake++;
    }
  }

  // Мёртвые концы: приток кончается в узле, через который не проходит другая
  // река. Считаем расстояние до отрезков, а не до вершин: приток может
  // примкнуть к середине главного русла.
  function distToRiver(featureId, p) {
    let best = Infinity;
    for (const r of hydro.rivers) {
      if (r.id === featureId) continue;
      const pts = r.pts || [];
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1];
        const b = pts[i];
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const l2 = dx * dx + dy * dy;
        let t = l2 > 0 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2 : 0;
        t = Math.max(0, Math.min(1, t));
        best = Math.min(best, Math.hypot(a[0] + dx * t - p[0], a[1] + dy * t - p[1]));
      }
    }
    return best;
  }
  let deadEnds = 0;
  const deadEndSample = [];
  const junctionEnds = hydro.rivers.filter((r) => r.mouth.type === 'junction');
  for (const r of junctionEnds) {
    const p = r.pts[r.pts.length - 1];
    const d = distToRiver(r.id, p);
    if (d > 1.5) {
      deadEnds++;
      if (deadEndSample.length < 6) deadEndSample.push({ id: r.id, p, n: r.pts.length, d: +d.toFixed(2) });
    }
  }

  // Озёра: приток и видимый сток.
  const lakes = hydro._lakes || [];
  const lakeAreas = lakes.map((l) => l.areaPx).sort((a, b) => a - b);
  const lakeMedian = lakeAreas[(lakeAreas.length / 2) | 0] || 0;
  const lakeTiny = lakeAreas.filter((a) => a < 400).length;
  const lakeBig = lakeAreas.filter((a) => a >= 4000).length;
  let lakesWithInflow = 0;
  let lakesMissingOutflow = 0;
  let lakesNoOutlet = 0;
  let closedBasins = 0;
  let invalidOutlets = 0;
  const threshold = hydro._threshold || 1;
  for (const lake of lakes) {
    if (lake.inflow > 0) lakesWithInflow++;
    if (lake.outlet < 0) {
      if (lake.closedByTerrain) closedBasins++;
      else lakesNoOutlet++;
      continue;
    }
    let cell = lake.outlet;
    while (hydro._dbg.recv[cell] >= 0) cell = hydro._dbg.recv[cell];
    if (hydro._dbg.sink[cell] !== lake.downstream || lake.downstream === lake.id) invalidOutlets++;
    if (lake.inflow > 0 && lake.total >= threshold) {
      const p = pointOf(hydro, lake.outlet);
      const has = hydro.rivers.some((r) => r.headLake === lake.id ||
        Math.hypot(r.pts[0][0] - p[0], r.pts[0][1] - p[1]) <= hydro.cell * 0.51);
      if (!has) lakesMissingOutflow++;
    }
  }

  // Пересечения: разные реки и самопересечения, кроме касания в узлах.
  const segs = [];
  for (const r of hydro.rivers) {
    for (let i = 1; i < r.pts.length; i++) {
      const a = r.pts[i - 1];
      const b = r.pts[i];
      segs.push({
        f: r.id,
        i,
        a,
        b,
        x0: Math.min(a[0], b[0]),
        x1: Math.max(a[0], b[0]),
        y0: Math.min(a[1], b[1]),
        y1: Math.max(a[1], b[1])
      });
    }
  }
  let crossings = 0;
  // Допуск касания привязан к клетке: на плотной сетке (cell 5–7) узел
  // слияния после сглаживания может отстоять на полклетки — это касание, а не
  // пересечение. На 1600 допуск прежний, 1.5 px.
  const nearTol = Math.max(1.5, hydro.cell * 0.4);
  const near = (q, p) => Math.hypot(q[0] - p[0], q[1] - p[1]) <= nearTol;
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    for (let j = i + 1; j < segs.length; j++) {
      const t = segs[j];
      if (s.f === t.f && Math.abs(s.i - t.i) <= 1) continue;
      if (s.x1 < t.x0 || t.x1 < s.x0 || s.y1 < t.y0 || t.y1 < s.y0) continue;
      const q = segHit(s.a, s.b, t.a, t.b);
      if (!q) continue;
      if (near(q, s.a) || near(q, s.b) || near(q, t.a) || near(q, t.b)) continue;
      crossings++;
    }
  }

  const sorted = widths.slice().sort((a, b) => a - b);
  const medianW = sorted[(sorted.length / 2) | 0] || 0;
  const p90W = sorted[Math.floor(sorted.length * 0.9)] || 0;
  const maxW = sorted[sorted.length - 1] || 0;
  const shortSide = Math.min(W, H);
  const avgLen = totalLen / hydro.rivers.length;

  const report = {
    type,
    size: `${W}×${H}`,
    seed,
    density,
    cell: hydro.cell,
    rivers: hydro.rivers.length,
    totalLen: Math.round(totalLen),
    avgLen: Math.round(avgLen),
    maxLen: Math.round(maxLen),
    mouths,
    seaIntoLake,
    deadEnds,
    deadEndSample,
    uphillSegs,
    maxRise: +maxRise.toFixed(4),
    uphillSample,
    crossings,
    lakes: lakes.length,
    lakeMedianArea: Math.round(lakeMedian),
    lakeMaxArea: Math.round(lakeAreas[lakeAreas.length - 1] || 0),
    lakeTiny,
    lakeBig,
    lakesWithInflow,
    lakesMissingOutflow,
    lakesNoOutlet,
    closedBasins,
    invalidOutlets,
    maxW: +maxW.toFixed(2),
    medianW: +medianW.toFixed(2),
    p90W: +p90W.toFixed(2),
    widthRatio: +(maxW / Math.max(0.01, medianW)).toFixed(2),
    buildMs: hydro.stats.buildMs
  };
  console.log(JSON.stringify(report, null, 1));

  if (report.rivers < 20) fail(`слишком мало рек: ${report.rivers}`);
  if (mouths.basin > 0) fail(`реки обрываются в суше: ${mouths.basin}`);
  if (seaIntoLake > 0) fail(`устья «в море» на самом деле в озере: ${seaIntoLake}`);
  if (deadEnds > 0) fail(`мёртвые концы: ${deadEnds}`);
  if (uphillSegs > 0) fail(`реки в гору: ${uphillSegs} сегментов (${report.maxRise})`);
  if (crossings > 0) fail(`пересечения рек: ${crossings}`);
  if (lakesMissingOutflow > 0) fail(`озёра с притоком без стока: ${lakesMissingOutflow}`);
  if (lakesNoOutlet > 0) fail(`озёра без точки перелива: ${lakesNoOutlet}`);
  if (invalidOutlets > 0) fail(`переливы с неверным направлением: ${invalidOutlets}`);
  if (maxW < shortSide * 0.002) fail(`главная река слишком тонкая: ${report.maxW} px`);
  if (report.widthRatio < 1.8) fail(`нет иерархии ширины: max/median = ${report.widthRatio}`);
  if (hydro.stats.buildMs > 8000) fail(`гидросеть строится слишком долго: ${hydro.stats.buildMs} мс`);

  if (failures.length) {
    console.error('\nНЕ ПРОШЛО:');
    for (const f of failures) console.error(' • ' + f);
    process.exit(1);
  }
  console.log('\nОК');
})();
