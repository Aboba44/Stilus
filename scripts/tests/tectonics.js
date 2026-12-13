'use strict';

/**
 * Тектоника: один рельеф для рек и гор.
 *
 *   • поднятие есть у сходящихся границ и нулевое у расходящихся;
 *   • горы стоят на линии пояса, а не в случайных местах;
 *   • реки не идут в гору, мёртвых концов нет;
 *   • поле детерминировано: те же плиты и seed — те же числа;
 *   • tectonics=0 даёт побитово прежний рельеф и реки (сверка с хешами
 *     версии до тектоники);
 *   • замер 1600×1000 и 6000×4000.
 *
 * Запуск: node scripts/tests/tectonics.js [--no-big]
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const root = path.resolve(__dirname, '..', '..');
const skipBig = process.argv.includes('--no-big');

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
for (const file of ['appearance.js', 'mapdoc.js', 'worldgen.js', 'tectonics.js', 'hydro.js', 'mountains.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(root, 'src', 'js', file), 'utf8'), { filename: file });
}
const { WorldGen, WorldTypes, Hydro, Tectonics, Mountains, PlateGeom } = global.window.AF;

const fails = [];
const fail = (msg) => fails.push(msg);

// ------------------------------------------------------------------ хеши
// Те же функции, что в снимке «до тектоники»: рельеф квантуется в 1e-6,
// реки и болота сравниваются по JSON (ширина и координаты — данные).

function fnv(arr, pick) {
  let h = 0x811c9dc5;
  for (let i = 0; i < arr.length; i++) {
    const v = pick ? pick(arr[i]) : arr[i];
    h ^= v & 0xff; h = Math.imul(h, 0x01000193);
    h ^= (v >>> 8) & 0xff; h = Math.imul(h, 0x01000193);
    h ^= (v >>> 16) & 0xff; h = Math.imul(h, 0x01000193);
    h ^= (v >>> 24) & 0xff; h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16);
}

function sha16(obj) {
  return crypto.createHash('sha1').update(JSON.stringify(obj)).digest('hex').slice(0, 16);
}

function hashCode(elev, filled) {
  const e = new Int32Array(elev.length);
  for (let i = 0; i < e.length; i++) e[i] = Math.round(elev[i] * 1e6);
  const f = new Int32Array(filled.length);
  for (let i = 0; i < f.length; i++) f[i] = Math.round(filled[i] * 1e6);
  return { terrainElev: fnv(e), terrainFilled: fnv(f) };
}

function upliftHash(uplift) {
  const q = new Int32Array(uplift.length);
  for (let i = 0; i < uplift.length; i++) q[i] = Math.round(uplift[i] * 1e6);
  return fnv(q);
}

// Контроль режима без поднятия для трёх генераций 1200×800 по модели v1.
// Значения измерены в рабочем дереве до исправления знака движения (2026-12-09).
// Чтение уже сохранённой маски и её ручных правок проверяет eval-hotspot-islands.
const LEGACY = {
  clusters: {
    terrainElev: 'b41ad5c', terrainFilled: 'a1c192f6', land: 'e4cd5c54', water: '1adb0fc5',
    riversCount: 84, riversPts: '64a379bc', riversJson: 'beafbd3dd2f3a532',
    marshes: 4, marshesJson: 'bb4a27a5f47e63c0'
  },
  archipelago: {
    terrainElev: '59807da9', terrainFilled: '468aebe3', land: '2e3c72b4', water: 'c286b9f4',
    riversCount: 92, riversPts: 'b619b490', riversJson: '1b66d11baca9d1e9',
    marshes: 6, marshesJson: 'c4787edfcea5b820'
  },
  supercontinent: {
    terrainElev: 'ed1be4ff', terrainFilled: 'a0b252f6', land: 'e9314584', water: '16f2ba87',
    riversCount: 88, riversPts: 'df96aea0', riversJson: '16ac701af23642aa',
    marshes: 3, marshesJson: '95f28aaadb2da6e7'
  }
};

// ------------------------------------------------------------ измерения

function boundaryUplift(world, tec, terrain) {
  const plates = world.plates;
  const cells = PlateGeom.cells(plates.map((p) => ({ cx: p.x, cy: p.y, vx: p.vx, vy: p.vy })), world.w, world.h, world.seed);
  const upliftAt = (x, y) => {
    const gx = Math.min(terrain.gw - 1, Math.max(0, Math.floor(x / terrain.cell)));
    const gy = Math.min(terrain.gh - 1, Math.max(0, Math.floor(y / terrain.cell)));
    return tec.uplift[gy * terrain.gw + gx];
  };
  const out = { convN: 0, convSum: 0, divN: 0, divSum: 0, segments: 0, belts: tec.belts.length };
  for (let i = 0; i < plates.length; i++) {
    for (let j = i + 1; j < plates.length; j++) {
      const edge = PlateGeom.sharedEdge(cells[i], cells[j]);
      if (!edge) continue;
      const curve = PlateGeom.boundary(edge, world.seed, Math.min(world.w, world.h) * 0.03);
      if (!curve) continue;
      // Та же линия, что у Tectonics.build, и тот же шаг ~20 отрезков.
      const dense = curve.points;
      const step = Math.max(1, Math.ceil((dense.length - 1) / 20));
      const pts = [];
      for (let k = 0; k < dense.length; k += step) pts.push(dense[k]);
      if (pts[pts.length - 1] !== dense[dense.length - 1]) pts.push(dense[dense.length - 1]);
      const A = { cx: plates[i].x, cy: plates[i].y, vx: plates[i].vx, vy: plates[i].vy };
      const B = { cx: plates[j].x, cy: plates[j].y, vx: plates[j].vx, vy: plates[j].vy };
      for (let s = 0; s + 1 < pts.length; s++) {
        const a = pts[s];
        const b = pts[s + 1];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (len < 1e-6) continue;
        const ux = (b[0] - a[0]) / len;
        const uy = (b[1] - a[1]) / len;
        const mx = (a[0] + b[0]) / 2;
        const my = (a[1] + b[1]) / 2;
        const conv = PlateGeom.convergenceAt(A, B, mx, my, ux, uy);
        out.segments++;
        const u = upliftAt(mx, my);
        if (conv > 0.05) { out.convN++; out.convSum += u; }
        else { out.divN++; out.divSum += u; }
      }
    }
  }
  out.convMean = out.convSum / Math.max(1, out.convN);
  out.divMean = out.divSum / Math.max(1, out.divN);
  return out;
}

function riverPhysics(hydro, mask, w) {
  let uphill = 0;
  let segs = 0;
  let basin = 0;
  let dead = 0;
  const elevAt = (p) => hydro._filledAt(p[0], p[1]);
  for (const r of hydro.rivers) {
    // Первая точка перелива может лежать внутри водного пикселя. Там
    // интерполяция соседних склонов даёт высоту берега. Уровень зеркала
    // для проверки исходящего русла берём не ниже порога этого озера.
    const head = r.pts[0];
    const lake = r.headLake && mask[Math.floor(head[1]) * w + Math.floor(head[0])] < 128
      ? hydro._lakes.find(l => l.id === r.headLake) : null;
    const { gw, cell } = hydro._grid;
    const outlet = lake && lake.outlet >= 0 ? [
      (lake.outlet % gw + 0.5) * cell, (Math.floor(lake.outlet / gw) + 0.5) * cell
    ] : null;
    if (r.mouth.type === 'basin') basin++;
    for (let i = 1; i < r.pts.length; i++) {
      if (i === r.pts.length - 1 && r.mouth.type !== 'basin') continue;
      const fromMirror = i === 1 && outlet && r.pts[i][0] === outlet[0] && r.pts[i][1] === outlet[1];
      const ea = fromMirror ? elevAt(outlet) : elevAt(r.pts[i - 1]);
      const eb = elevAt(r.pts[i]);
      if (!(ea >= 0) || !(eb >= 0)) continue;
      segs++;
      if (eb - ea > 1e-3) uphill++;
    }
  }
  for (const r of hydro.rivers) {
    if (r.mouth.type !== 'junction') continue;
    const p = r.pts[r.pts.length - 1];
    let best = Infinity;
    for (const o of hydro.rivers) {
      if (o.id === r.id) continue;
      for (let i = 1; i < o.pts.length; i++) {
        const a = o.pts[i - 1];
        const b = o.pts[i];
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const l2 = dx * dx + dy * dy;
        let q = l2 > 0 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2 : 0;
        q = Math.max(0, Math.min(1, q));
        best = Math.min(best, Math.hypot(a[0] + dx * q - p[0], a[1] + dy * q - p[1]));
      }
    }
    if (best > 1.5) dead++;
  }
  return { uphill, segs, basin, dead };
}

function distToBelt(tri, belts) {
  let best = Infinity;
  for (const belt of belts) {
    const pts = belt.pts;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const l2 = dx * dx + dy * dy;
      let t = l2 > 0 ? ((tri.x - a[0]) * dx + (tri.y - a[1]) * dy) / l2 : 0;
      t = Math.max(0, Math.min(1, t));
      const d = Math.hypot(a[0] + dx * t - tri.x, a[1] + dy * t - tri.y);
      if (d < best) best = d;
    }
  }
  return best;
}

function ms(fn) {
  const t = Date.now();
  const r = fn();
  return { r, ms: Date.now() - t };
}

// -------------------------------------------------------------------- тест

(async () => {
  const report = [];
  // Точные направления и классы проверяются независимо от случайной географии.
  const assert = require('node:assert/strict');
  const a = { x: 100, y: 200, continental: true, vx: 1, vy: 0 };
  const b = { x: 300, y: 200, continental: false, vx: -1, vy: 0 };
  const segment = (left, right, version) => PlateGeom.segment(left, right, 0, 1, 200, 200, 0, 1, 457, version);
  assert.equal(segment(a, b).normal, 2);
  assert.equal(segment(a, b).upper, 0);
  assert.equal(segment(a, b, 1).normal, -2);
  assert.equal(segment({ ...a, vx: -1 }, { ...b, vx: 1 }).motion, 'diverge');
  assert.equal(segment(a, { ...b, vx: 1 }).motion, 'quiet');
  assert.equal(segment(a, { ...b, vx: 1, vy: 0.1 }).activity, 'low');
  assert.equal(segment(a, { ...b, vx: 1, vy: 0.6 }).activity, 'medium');
  assert.equal(segment(a, { ...b, vx: 1, vy: 2 }).activity, 'high');
  assert.equal(segment(a, { ...b, vy: 3 }).upper, 0);
  for (const [left, right, type] of [[true, true, 'collision'], [false, true, 'subduction'], [false, false, 'oceanic']]) {
    const plates = [{ ...a, continental: left }, { ...b, continental: right }];
    const model = Tectonics.build({ w: 400, h: 400, seed: 457, plates });
    assert(model.belts.some(belt => belt.type === type), 'Пропал пояс ' + type);
    const layer = Tectonics.geology(plates, 400, 400, 457);
    if (type !== 'collision') {
      const top = segment(...plates).upper;
      assert(layer.volcanoes.length && layer.volcanoes.every(v => v.upper === top), 'Сторона дуги');
    }
    if (type === 'subduction') {
      const arcs = layer.volcanoes;
      assert(arcs.every((v, index) => arcs.slice(0, index).every(p =>
        Math.hypot(v.x - p.x, v.y - p.y) >= 48)), 'Слишком плотная дуга');
      const source = 'arc/0/1/2';
      assert(!arcs.some(p => p.source === source));
      for (const event of [{ source }, { x: 203.3, y: 39.7 }]) {
        const saved = Tectonics.geology(plates, 400, 400, 457, [], false, 2, [{ kind: 'eruption', ...event }]);
        assert(saved.volcanoes.some(p => p.source === source), 'Потерян источник старого извержения');
        assert.deepEqual(saved.volcanoes.filter(p => p.source !== source), arcs);
      }
    }
  }
  const ocean = await WorldGen.generate({ w: 520, h: 360, seed: 771, plates: 3, plateData: [
    { ...a, continental: false }, b, { ...b, x: 240, y: 310 }
  ], rivers: 0 });
  assert(ocean.plates.every(p => p.c === 0));
  assert.equal(ocean.stats.nuclei, 0);
  assert(ocean.mask.some(Boolean), 'В океаническом мире должны остаться вулканические острова');

  // --- 1. Старые карты: tectonics=0 даёт побитово тот же рельеф и реки.
  for (const type of Object.keys(LEGACY)) {
    const w = 1200;
    const h = 800;
    const world = await WorldGen.generate({ w, h, seed: type === 'clusters' ? 20261127 : type === 'archipelago' ? 771 : 4242, worldType: type, tectonicVersion: 1, rivers: 0 });
    const hydro = Hydro.build({ mask: world.mask, w, h, seed: world.seed, rivers: 0.45, carveLakes: true });
    const mask = hydro.carvedMask || world.mask;
    const terrain = Hydro.terrain({ mask, w, h, seed: world.seed });
    const hc = hashCode(terrain.elev, terrain.filled);
    const L = LEGACY[type];
    const got = {
      terrainElev: hc.terrainElev,
      terrainFilled: hc.terrainFilled,
      land: fnv(terrain.land),
      water: fnv(terrain.water),
      riversCount: hydro.rivers.length,
      riversPts: fnv(new Int32Array(hydro.rivers.map((r) => r.pts.length))),
      riversJson: sha16(hydro.rivers),
      marshes: hydro.marshes.length,
      marshesJson: sha16(hydro.marshes)
    };
    for (const k of Object.keys(L)) {
      if (got[k] !== L[k]) fail(`tectonics=0, ${type}: ${k} изменился (${L[k]} → ${got[k]})`);
    }
    if (terrain.tectonics) fail(`tectonics=0, ${type}: рельеф посчитал тектонику`);
  }

  // --- 2. Три мира: поднятие, горы, реки, детерминизм.
  const CASES = [
    { type: 'clusters', seed: 20261127 },
    { type: 'archipelago', seed: 771 },
    { type: 'supercontinent', seed: 4242 }
  ];
  for (const c of CASES) {
    const W = 1600;
    const H = 1000;
    const P = WorldTypes[c.type];
    const world = await WorldGen.generate({
      w: W, h: H, seed: c.seed, worldType: c.type,
      landShare: P.land / 100, clusters: P.clusters, continents: P.continents, rivers: 0
    });
    const plates = world.plates;
    const hotspots = world.hotspots;

    const model = { tectonicVersion: world.params.tectonicVersion, crust: world.params.crust, plates, hotspots };
    const tec = Tectonics.build({ ...model, mask: world.mask, w: W, h: H, seed: c.seed });
    const tec2 = Tectonics.build({ ...model, mask: world.mask, w: W, h: H, seed: c.seed });
    if (upliftHash(tec.uplift) !== upliftHash(tec2.uplift)) fail(`${c.type}: поле поднятия не детерминировано`);
    if (tec.stats.upliftMax <= 0.01) fail(`${c.type}: поднятий нет (${tec.stats.upliftMax})`);
    if (!tec.belts.length) fail(`${c.type}: нет поясов`);
    const b = boundaryUplift(world, tec, { gw: tec.gw, gh: tec.gh, cell: tec.cell });
    if (b.convN < 5) fail(`${c.type}: слишком мало сходящихся сегментов (${b.convN})`);
    if (b.convMean <= 0.02) fail(`${c.type}: у сходящихся границ поднятие ${b.convMean.toFixed(4)}`);
    if (b.divMean > b.convMean * 0.25) {
      fail(`${c.type}: у расходящихся границ поднятие ${b.divMean.toFixed(4)} против ${b.convMean.toFixed(4)}`);
    }

    const hydro = Hydro.build({
      mask: world.mask, w: W, h: H, seed: c.seed, rivers: 0.45, carveLakes: true,
      tectonics: 1, ...model
    });
    if (!hydro.tectonics) fail(`${c.type}: Hydro.build не вернул тектонику`);
    else if (upliftHash(hydro.tectonics.uplift) !== upliftHash(tec.uplift)) fail(`${c.type}: Hydro и Tectonics дали разные поля`);
    if (!hydro.rivers.length) fail(`${c.type}: рек нет`);

    const phys = riverPhysics(hydro, hydro.carvedMask || world.mask, W);
    if (phys.uphill > 0) fail(`${c.type}: реки в гору — ${phys.uphill} сегментов из ${phys.segs}`);
    if (phys.dead > 0) fail(`${c.type}: мёртвых концов — ${phys.dead}`);
    if (phys.basin > 0) fail(`${c.type}: реки обрываются в суше — ${phys.basin}`);

    // Горы — из того же рельефа: тот же terrain.tectonics, что у Hydro.
    const mask = hydro.carvedMask || world.mask;
    const terrain = Hydro.terrain({
      mask, w: W, h: H, seed: c.seed, tectonics: 1, ...model
    });
    if (!terrain.tectonics) fail(`${c.type}: Hydro.terrain не вернул тектонику`);
    else if (upliftHash(terrain.tectonics.uplift) !== upliftHash(tec.uplift)) {
      fail(`${c.type}: рельеф редактора и Tectonics дали разные поля`);
    }
    const m = Mountains.build({ w: W, h: H, seed: c.seed, terrain, tectonics: 1, plates, hotspots });
    if (!m.triangles.length) fail(`${c.type}: горы не построились`);
    if (m.chains < 1) fail(`${c.type}: нет ни одной горной цепи`);

    let water = 0;
    let outside = 0;
    let farFromBelt = 0;
    let maxBeltWidth = 0;
    for (const belt of tec.belts) maxBeltWidth = Math.max(maxBeltWidth, belt.width);
    for (const t of m.triangles) {
      const gx = Math.min(terrain.gw - 1, Math.max(0, Math.floor(t.x / terrain.cell)));
      const gy = Math.min(terrain.gh - 1, Math.max(0, Math.floor(t.y / terrain.cell)));
      if (!terrain.land[gy * terrain.gw + gx]) water++;
      if (t.x < 0 || t.y < 0 || t.x >= W || t.y >= H) outside++;
      if (t.src === 'belt' && distToBelt(t, tec.belts) > maxBeltWidth + 8) farFromBelt++;
    }
    if (water) fail(`${c.type}: ${water} треугольников в воде`);
    if (outside) fail(`${c.type}: ${outside} треугольников за листом`);
    if (farFromBelt) fail(`${c.type}: ${farFromBelt} треугольников вне поясов`);

    const off = Mountains.build({ w: W, h: H, seed: c.seed, terrain, tectonics: 0 });
    if (off.triangles.length) fail(`${c.type}: при tectonics=0 горы не пустые`);

    report.push({
      type: c.type,
      cell: tec.cell,
      belts: tec.belts.length,
      types: { collision: tec.stats.collision, subduction: tec.stats.subduction, oceanic: tec.stats.oceanic },
      upliftMax: tec.stats.upliftMax,
      convMean: +b.convMean.toFixed(4),
      divMean: +b.divMean.toFixed(4),
      rivers: hydro.rivers.length,
      lakes: hydro.stats.lakesCarved,
      lakesInMask: (hydro._lakes || []).length,
      marshes: hydro.stats.marshes,
      uphill: phys.uphill,
      dead: phys.dead,
      mountains: m.triangles.length,
      chains: m.chains
    });
  }

  // --- 3. Замеры: 1600×1000 и 6000×4000.
  const perf = [];
  const perfCase = async (W, H, type, seed) => {
    const P = WorldTypes[type];
    const tg = Date.now();
    const world = await WorldGen.generate({
      w: W, h: H, seed, worldType: type,
      landShare: P.land / 100, clusters: P.clusters, continents: P.continents, rivers: 0
    });
    const genMs = Date.now() - tg;
    // Два прогона каждого варианта: один прогрев JIT и кэшей, второй в зачёт.
    // Порядок «старый, новый» одинаковый, поэтому разница не от прогрева.
    const oldRuns = [];
    const newRuns = [];
    let tecMs = 0;
    let tecLast = null;
    for (let run = 0; run < 2; run++) {
      const oldT = ms(() => Hydro.build({ mask: world.mask, w: W, h: H, seed, rivers: 0.45, carveLakes: true }));
      const tecT = ms(() => Tectonics.build({ crust: world.params.crust, plates: world.plates, hotspots: world.hotspots, mask: world.mask, w: W, h: H, seed }));
      const newT = ms(() => Hydro.build({
        mask: world.mask, w: W, h: H, seed, rivers: 0.45, carveLakes: true,
        tectonics: 1, crust: world.params.crust, plates: world.plates, hotspots: world.hotspots
      }));
      oldRuns.push(oldT.ms);
      newRuns.push(newT.ms);
      tecMs = tecT.ms;
      tecLast = tecT.r;
    }
    const oldMs = Math.min(...oldRuns);
    const newMs = Math.min(...newRuns);
    // Время Hydro шумит от JIT и GC сильнее, чем стоит сама тектоника,
    // поэтому цена считается по вкладу Tectonics.build: это та работа,
    // которой при tectonics=0 не было.
    const share = (tecMs / Math.max(1, oldMs)) * 100;
    perf.push({
      size: `${W}×${H}`,
      genMs,
      hydroOldMs: oldMs,
      hydroOldRuns: oldRuns,
      tectonicsMs: tecMs,
      tectonicsSharePct: +share.toFixed(1),
      genSharePct: +((tecMs / Math.max(1, genMs)) * 100).toFixed(1),
      hydroNewMs: newMs,
      hydroNewRuns: newRuns,
      belts: tecLast.stats.belts,
      upliftMax: tecLast.stats.upliftMax
    });
    return share / 100;
  };
  const smallCost = await perfCase(1600, 1000, 'clusters', 20261127);
  // 2026-11-29: Hydro на 1600 стал быстрее, а Tectonics.build теперь включает
  // холодную тесселяцию плит (cells), поэтому доля выросла. Абсолютная цена
  // остаётся единицами миллисекунд; в приложении cells кэшируется между
  // генерацией и тектоникой.
  if (smallCost > 0.15) fail(`1600×1000: тектоника занимает ${(smallCost * 100).toFixed(1)} % Hydro`);
  if (!skipBig) {
    const bigCost = await perfCase(6000, 4000, 'clusters', 20261127);
    if (bigCost > 0.15) fail(`6000×4000: тектоника занимает ${(bigCost * 100).toFixed(1)} % Hydro`);
  }

  const out = { worlds: report, perf };
  console.log(JSON.stringify(out, null, 1));
  if (fails.length) {
    console.error('\nПРОВАЛ:\n - ' + fails.join('\n - '));
    process.exit(1);
  }
  console.log('\nВсё зелено.');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
