'use strict';

/**
 * Климат v2: проверки, которых не было у v1.
 *
 *   • на реальных мирах экватор влажный, субтропики сухие, внутренность
 *     материка не упирается в 300 мм;
 *   • восточно-западный хребет вообще реагирует на ветер (хеш осадков
 *     отличается от плоского мира), северо-южный у берега даёт тень;
 *   • симметричный мир не расходится по полушариям;
 *   • seed меняет поля, а не только берег;
 *   • «Тепло» греет океан и топит лёд;
 *   • «Влажность» — это влага источника, а не множитель готовых осадков;
 *   • старые карты без `v` остаются на v1.
 *
 * Запуск: node scripts/tests/climate-v2.js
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
for (const file of ['appearance.js', 'mapdoc.js', 'worldgen.js', 'tectonics.js', 'climate-transport.js', 'climate.js', 'ocean-flow.js', 'hydro.js', 'mountains.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(root, 'src', 'js', file), 'utf8'), { filename: file });
}
const { WorldGen, WorldTypes, Hydro, Climate } = global.window.AF;
const B = Climate.BIOME;

const fails = [];
const fail = (msg) => fails.push(msg);

function fnv(arr) {
  let h = 0x811c9dc5;
  for (let i = 0; i < arr.length; i++) {
    h ^= arr[i] & 0xff; h = Math.imul(h, 0x01000193);
    h ^= (arr[i] >>> 8) & 0xff; h = Math.imul(h, 0x01000193);
    h ^= (arr[i] >>> 16) & 0xff; h = Math.imul(h, 0x01000193);
    h ^= (arr[i] >>> 24) & 0xff; h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16);
}

function distToWater(land, gw, gh) {
  const n = gw * gh;
  const dist = new Int32Array(n).fill(-1);
  const q = new Int32Array(n);
  let head = 0;
  let tail = 0;
  for (let i = 0; i < n; i++) if (!land[i]) { dist[i] = 0; q[tail++] = i; }
  while (head < tail) {
    const i = q[head++];
    const x = i % gw;
    const y = (i / gw) | 0;
    const d = dist[i] + 1;
    if (x > 0 && dist[i - 1] < 0) { dist[i - 1] = d; q[tail++] = i - 1; }
    if (x + 1 < gw && dist[i + 1] < 0) { dist[i + 1] = d; q[tail++] = i + 1; }
    if (y > 0 && dist[i - gw] < 0) { dist[i - gw] = d; q[tail++] = i - gw; }
    if (y + 1 < gh && dist[i + gw] < 0) { dist[i + gw] = d; q[tail++] = i + gw; }
  }
  return dist;
}

function bandMean(c, from, to, pick) {
  let n = 0;
  let sum = 0;
  for (let i = 0; i < c.precip.length; i++) {
    if (!c.land[i]) continue;
    const lat = Climate.latitudeAt((i / c.gw) | 0, c.gh, c.equator, c.band);
    if (lat < from || lat >= to) continue;
    n++;
    sum += pick ? pick(i) : c.precip[i];
  }
  return { n, value: n ? sum / n : 0 };
}

function bandBiomeShare(c, from, to, biome) {
  const m = bandMean(c, from, to, (i) => (c.biome[i] === biome ? 1 : 0));
  return m.n ? m.value : 0;
}

function meanWhere(c, from, to, pred) {
  let n = 0;
  let sum = 0;
  for (let i = 0; i < c.precip.length; i++) {
    if (!c.land[i]) continue;
    const lat = Climate.latitudeAt((i / c.gw) | 0, c.gh, c.equator, c.band);
    if (lat < from || lat >= to) continue;
    if (!pred(i)) continue;
    n++;
    sum += c.precip[i];
  }
  return { n, value: n ? sum / n : 0 };
}

function simpleWorld(orientation, ridgeX) {
  const gw = 800;
  const gh = 500;
  const n = gw * gh;
  const land = new Uint8Array(n);
  const elev = new Float32Array(n);
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      const i = y * gw + x;
      const inside = x > 100 && x < 700 && y > 100 && y < 400;
      land[i] = inside ? 1 : 0;
      elev[i] = inside ? 0.2 : -1;
    }
  }
  if (orientation) {
    const cx = ridgeX || 400;
    for (let y = 100; y < 400; y++) {
      for (let x = 100; x < 700; x++) {
        const i = y * gw + x;
        if (!land[i]) continue;
        const d = orientation === 'NS' ? Math.abs(x - cx) : Math.abs(y - 250);
        if (d <= 6) elev[i] = 0.95;
        else if (d <= 16) elev[i] = 0.55;
      }
    }
  }
  return { gw, gh, land, elev };
}

function buildSynth(orientation, ridgeX, params) {
  const s = simpleWorld(orientation, ridgeX);
  const c = Climate.build({
    cell: 2,
    gw: s.gw,
    gh: s.gh,
    land: s.land,
    elev: s.elev,
    seed: 1,
    params: params || { equator: 0.5, heat: 0, wet: 1, v: 2 }
  });
  c.land = s.land;
  return c;
}

(async function main() {
  console.log('— v1 остаётся v1');
  const old = buildSynth(null, 0, { equator: 0.5, heat: 0, wet: 1 });
  if (old.version !== 1) fail(`без v версия ${old.version}, ждём 1`);
  const v2 = buildSynth(null, 0, { equator: 0.5, heat: 0, wet: 1, v: 2 });
  if (v2.version !== 2) fail(`с v:2 версия ${v2.version}, ждём 2`);
  if (fnv(old.precip) === fnv(v2.precip)) fail('v1 и v2 дают одинаковые осадки');

  console.log('— seed, симметрия, хребты');
  const seedA = buildSynth(null, 0, { equator: 0.5, heat: 0, wet: 1, v: 2 });
  // buildSynth всегда seed 1; отдельный вызов с другим seed
  const s = simpleWorld(null, 0);
  const seedC = Climate.build({
    cell: 2, gw: s.gw, gh: s.gh, land: s.land, elev: s.elev, seed: 999,
    params: { equator: 0.5, heat: 0, wet: 1, v: 2 }
  });
  if (fnv(seedA.precip) === fnv(seedC.precip)) fail('seed не меняет осадки v2');

  for (const [lat, from, to] of [[0, 0, 10], [20, 20, 30], [40, 40, 50], [60, 60, 70]]) {
    const nm = bandMean(seedA, from, to);
    const sm = bandMean(seedA, -to, -from);
    if (!nm.n || !sm.n) continue;
    const north = nm.value;
    const south = sm.value;
    const ratio = north / Math.max(1, south);
    console.log(`  ${lat}°: север ${north.toFixed(0)} / юг ${south.toFixed(0)} = ${ratio.toFixed(2)}x`);
    if (ratio < 0.85 || ratio > 1.15) fail(`симметрия ${lat}°: ${ratio.toFixed(2)}x`);
  }

  const flat = buildSynth(null, 0);
  const nsCoast = buildSynth('NS', 620);
  const ew = buildSynth('EW', 0);
  if (fnv(flat.precip) === fnv(ew.precip)) fail('восточно-западный хребет не влияет на осадки');
  const nsWind = meanWhere(nsCoast, 0, 10, (i) => {
    const x = i % nsCoast.gw;
    return x >= 650 && x < 690;
  }).value;
  const nsLee = meanWhere(nsCoast, 0, 10, (i) => {
    const x = i % nsCoast.gw;
    return x >= 550 && x < 590;
  }).value;
  const nsRatio = nsLee / Math.max(1, nsWind);
  console.log(`  С-Ю хребет у берега: наветренно ${nsWind.toFixed(0)} / подветренно ${nsLee.toFixed(0)} = ${(nsRatio * 100).toFixed(0)}%`);
  if (nsRatio > 0.7) fail(`С-Ю хребет у берега: тень ${(nsRatio * 100).toFixed(0)}%, ждём ≤70%`);

  console.log('— тепло и лёд');
  const iceOf = (c) => {
    let n = 0;
    for (let i = 0; i < c.sst.length; i++) if (!c.land[i] && c.sst[i] < -1.6) n++;
    return n;
  };
  const cold = buildSynth(null, 0, { equator: 0.5, heat: -10, wet: 1, v: 2 });
  const warm = buildSynth(null, 0, { equator: 0.5, heat: 10, wet: 1, v: 2 });
  console.log(`  лёд: heat −10 ${iceOf(cold)}, heat +10 ${iceOf(warm)}`);
  if (!(iceOf(cold) > iceOf(warm))) fail('потепление не уменьшает морской лёд');
  if (!(cold.sst[0] < warm.sst[0] - 5)) fail('тепло не доходит до температуры воды');

  console.log('— влажность');
  const dry = buildSynth(null, 0, { equator: 0.5, heat: 0, wet: 0.4, v: 2 });
  const wet = buildSynth(null, 0, { equator: 0.5, heat: 0, wet: 1.8, v: 2 });
  const dryEq = bandMean(dry, 0, 10).value;
  const wetEq = bandMean(wet, 0, 10).value;
  console.log(`  0–10°: wet 0.4 ${dryEq.toFixed(0)} мм, wet 1.8 ${wetEq.toFixed(0)} мм`);
  if (!(wetEq > dryEq * 1.4)) fail('влажность почти не меняет осадки');
  if (!(bandBiomeShare(wet, 0, 10, B.RAINFOREST) > bandBiomeShare(dry, 0, 10, B.RAINFOREST))) {
    fail('влажность не увеличивает тропический лес');
  }

  console.log('— реальные миры текущей модели');
  const current = { equator: 0.5, heat: 0, wet: 1, v: Climate.VERSION, seasonVersion: Climate.SEASON_VERSION };
  const CASES = [
    { type: 'supercontinent', seed: 4242 },
    { type: 'clusters', seed: 20261127 },
    { type: 'archipelago', seed: 771 },
    { type: 'archipelago', seed: 9876 }
  ];
  for (const tc of CASES) {
    const W = 1600;
    const H = 1000;
    const P = WorldTypes[tc.type];
    const world = await WorldGen.generate({
      w: W, h: H, seed: tc.seed, worldType: tc.type,
      landShare: P.land / 100, clusters: P.clusters, continents: P.continents, rivers: 0
    });
    const hydro = Hydro.build({
      mask: world.mask, w: W, h: H, seed: tc.seed, rivers: 0.45, carveLakes: true,
      tectonics: 1, plates: world.plates, hotspots: world.hotspots,
      climate: current
    });
    const c = hydro.climate;
    if (!c) { fail(`${tc.type}: климата нет`); continue; }
    if (c.version !== current.v) fail(`${tc.type}: версия ${c.version}`);
    const profiles = hydro.rivers.filter(r => r.source === 'gen' && r.deltaParent == null);
    if (!profiles.length || profiles.some(r => r.monthlyFlow?.length !== 12 ||
        r.monthlyFlow.some(v => !Number.isFinite(v) || v < 0) ||
        (r.monthlyFlow.some(v => v > 0) && Math.abs(r.monthlyFlow.reduce((a,b)=>a+b)-100)>0.01))) {
      fail(`${tc.type}: сезонные доли стока рек`);
    }
    const dist = distToWater(c.land, c.gw, c.gh);
    const eq = bandMean(c, 0, 10).value;
    const sub = bandMean(c, 20, 30).value;
    const mid = bandMean(c, 40, 50).value;
    const eqDesert = bandBiomeShare(c, 0, 10, B.DESERT);
    const eqForest = bandBiomeShare(c, 0, 10, B.RAINFOREST);
    let interiorN = 0;
    let interior = 0;
    let coastN = 0;
    let coast = 0;
    for (let i = 0; i < c.precip.length; i++) {
      if (!c.land[i]) continue;
      const lat = Climate.latitudeAt((i / c.gw) | 0, c.gh, c.equator, c.band);
      if (lat < 0 || lat >= 10) continue;
      if (dist[i] >= 30) { interiorN++; interior += c.precip[i]; }
      if (dist[i] <= 2) { coastN++; coast += c.precip[i]; }
    }
    const inMean = interiorN ? interior / interiorN : 0;
    const coMean = coastN ? coast / coastN : 0;
    console.log(`  ${tc.type}: 0–10° ${eq.toFixed(0)} мм, 20–30° ${sub.toFixed(0)} мм (${(eq / Math.max(1, sub)).toFixed(2)}x), 40–50° ${mid.toFixed(0)} мм, пустыня ${(eqDesert * 100).toFixed(0)}%, лес ${(eqForest * 100).toFixed(0)}%`);
    console.log(`    берег ${coMean.toFixed(0)} → глубина ${inMean.toFixed(0)} (${interiorN} кл.), рек ${hydro.rivers.length}, сухих ${hydro.rivers.filter((r) => r.mouth && r.mouth.type === 'basin').length}`);
    if (!(eq / Math.max(1, sub) >= 1.8)) fail(`${tc.type}: экватор/субтропики ${(eq / Math.max(1, sub)).toFixed(2)}x < 1.8`);
    if (eqDesert > 0.2) fail(`${tc.type}: пустыня на экваторе ${(eqDesert * 100).toFixed(0)}% > 20%`);
    if (eqForest < 0.1) fail(`${tc.type}: тропического леса на экваторе ${(eqForest * 100).toFixed(0)}% < 10%`);
    if (interiorN > 100 && inMean < 600) fail(`${tc.type}: внутренность экватора ${inMean.toFixed(0)} мм < 600`);
    if (interiorN > 100 && coMean / Math.max(1, inMean) > 5) fail(`${tc.type}: берег/глубина ${(coMean / inMean).toFixed(1)}x > 5`);
    if (mid < 350) fail(`${tc.type}: 40–50° слишком сухо (${mid.toFixed(0)} мм)`);
    if (!(hydro.rivers.length > 20)) fail(`${tc.type}: рек ${hydro.rivers.length}`);
    const dry = hydro.rivers.filter((r) => r.mouth && r.mouth.type === 'basin').length;
    if (tc.type !== 'archipelago' && dry < 1) fail(`${tc.type}: нет пересыхающих рек`);
    const closedSalt = new Set((hydro._lakes || []).filter((l) => l.endorheic).flatMap((l) => l.cells));
    if ((hydro.salt || []).some((c) => !closedSalt.has(c)) || (hydro.salt || []).length !== closedSalt.size) {
      fail(`${tc.type}: солёные клетки расходятся с балансом бессточных озёр`);
    }
    let bad = 0;
    for (let i = 0; i < c.precip.length; i++) {
      if (!Number.isFinite(c.precip[i]) || !Number.isFinite(c.temp[i])) bad++;
      if (c.precip[i] > 4200.5) bad++;
    }
    if (bad) fail(`${tc.type}: ${bad} клеток с NaN или осадками > 4200`);
    // Открытие карты: климат из грубой высоты должен совпасть с исходным,
    // включая seed-шум. Иначе после сохранения биомы поедут.
    const stored = hydro.elevCoarse;
    if (!stored) fail(`${tc.type}: нет грубой высоты`);
    else {
      const reopened = Hydro.buildClimate({
        mask: hydro.carvedMask || world.mask, w: W, h: H, seed: tc.seed,
        cell: stored.cell, elev: stored.data, max: stored.max,
        climateLand: c.land, oceanLinks: c.ocean.links, params: current
      });
      if (!reopened || !reopened.climate) fail(`${tc.type}: климат не восстановился`);
      else if (!['sst', 'precip', 'temp', 'biome'].every(key => reopened.climate[key].every((v, i) => v === c[key][i]))) {
        fail(`${tc.type}: после открытия климат другой`);
      }
    }
    if (c.stats.buildMs > 2500) fail(`${tc.type}: климат ${c.stats.buildMs} мс > 2500`);
  }

  console.log('— 24 Мп');
  {
    const W = 6000;
    const H = 4000;
    const P = WorldTypes.supercontinent;
    const world = await WorldGen.generate({
      w: W, h: H, seed: 909, worldType: 'supercontinent', rivers: 0,
      landShare: P.land / 100, clusters: P.clusters, continents: P.continents
    });
    const t = Date.now();
    const hydro = Hydro.build({
      mask: world.mask, w: W, h: H, seed: 909, rivers: 0.25, carveLakes: true,
      tectonics: 1, plates: world.plates, hotspots: world.hotspots,
      climate: current
    });
    const ms = Date.now() - t;
    const cl = hydro.climate;
    if (!cl) fail('24 Мп: климата нет');
    else {
      console.log(`  сетка ${cl.gw}×${cl.gh}, климат ${cl.stats.buildMs} мс, вся сборка ${ms} мс`);
      if (cl.version !== current.v) fail(`24 Мп: версия ${cl.version}`);
      if (cl.stats.buildMs > 3000) fail(`24 Мп: климат ${cl.stats.buildMs} мс > 3000`);
      if (cl.gw * cl.gh > 1.2e6) fail('24 Мп: сетка больше 1.2 млн клеток');
    }
  }

  if (fails.length) {
    console.log(`\n✗ провалов: ${fails.length}`);
    for (const f of fails) console.log('  • ' + f);
    process.exit(1);
  }
  console.log('\n✓ климат: совместимость и текущая модель прошли проверки');
})();
