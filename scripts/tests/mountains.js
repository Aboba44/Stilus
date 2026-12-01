'use strict';

/**
 * Горы: тектонические пояса, форма, детерминизм, вода, LOD и стык.
 *
 * Проверяет, что горы — это данные, а не пиксель: цепи строятся по поясам
 * тектоники (`tectonics.js`), треугольники лежат на суше и в пределах пояса,
 * рендер тайла совпадает с вырезкой из монолита, на дальнем плане знак не
 * исчезает, при tectonics=0 гор нет, а старые карты остаются без них.
 *
 * Запуск: node scripts/tests/mountains.js [out.png]
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { encodePng } = require('../lib/png');

const root = path.resolve(__dirname, '..', '..');
const out = process.argv[2] || path.join(root, 'shots', 'mountains-test.png');

global.window = {};
let full = null;
let sheetW = 0;
let sheetH = 0;
global.document = {
  createElement: () => {
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => ({
        createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
        putImageData: (img, dx, dy) => {
          if (!full) {
            sheetW = canvas.width;
            sheetH = canvas.height;
            full = new Uint8ClampedArray(sheetW * sheetH * 4);
          }
          for (let y = 0; y < img.height; y++) {
            const src = img.data.subarray(y * img.width * 4, (y + 1) * img.width * 4);
            full.set(src, ((dy + y) * sheetW + dx) * 4);
          }
        }
      })
    };
    return canvas;
  }
};

for (const file of ['appearance.js', 'mapdoc.js', 'worldgen.js', 'tectonics.js', 'hydro.js', 'mountains.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(root, 'src', 'js', file), 'utf8'), { filename: file });
}

const { MapDoc, PRESETS, WorldGen, WorldTypes, Hydro, Tectonics, Mountains } = global.window.AF;
const W = 1600;
const H = 1000;
const CASES = [
  { type: 'clusters', seed: 20261127 },
  { type: 'archipelago', seed: 771 },
  { type: 'supercontinent', seed: 4242 }
];

const fails = [];
const fail = (msg) => fails.push(msg);

/** Рендер региона в отдельный RGBA (без общего буфера). */
function renderRegion(doc, x, y, rw, rh, stride) {
  const saved = full;
  full = new Uint8ClampedArray(rw * rh * 4);
  sheetW = rw;
  sheetH = rh;
  const canvas = {
    width: rw,
    height: rh,
    getContext: () => ({
      createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
      putImageData: (img, dx, dy) => {
        for (let yy = 0; yy < img.height; yy++) {
          const src = img.data.subarray(yy * img.width * 4, (yy + 1) * img.width * 4);
          full.set(src, ((dy + yy) * rw + dx) * 4);
        }
      }
    })
  };
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(rw, rh);
  doc.renderInto(img, rw, rh, x, y, stride);
  ctx.putImageData(img, 0, 0);
  const result = full;
  full = saved;
  return result;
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

(async () => {
  let firstDoc = null;
  for (const c of CASES) {
    const P = WorldTypes[c.type];
    const world = await WorldGen.generate({
      w: W, h: H, seed: c.seed, worldType: c.type,
      landShare: P.land / 100, clusters: P.clusters, continents: P.continents, rivers: 0
    });
    const plates = world.plates;
    const hotspots = world.hotspots;
    const hydro = Hydro.build({
      mask: world.mask, w: W, h: H, seed: c.seed, rivers: 0.45, carveLakes: true,
      tectonics: 1, plates, hotspots
    });
    const mask = hydro.carvedMask || world.mask;
    const terrain = Hydro.terrain({
      mask, w: W, h: H, seed: c.seed, tectonics: 1, plates, hotspots
    });
    const tec = terrain.tectonics;
    if (!tec) {
      fail(`${c.type}: рельеф без тектоники`);
      continue;
    }
    const m1 = Mountains.build({ w: W, h: H, seed: c.seed, terrain, tectonics: 1, plates, hotspots });
    const m2 = Mountains.build({ w: W, h: H, seed: c.seed, terrain, tectonics: 1, plates, hotspots });
    const mOld = Mountains.build({ w: W, h: H, seed: c.seed, terrain, tectonics: 0 });

    // детерминизм: тот же рельеф и seed — те же треугольники (stats.buildMs
    // намеренно не сравниваем: это замер, а не данные)
    const geom = (m) => JSON.stringify({ cell: m.cell, triangles: m.triangles });
    if (geom(m1) !== geom(m2)) fail(`${c.type}: горы не детерминированы`);
    if (!m1.triangles.length) fail(`${c.type}: треугольников нет`);
    if (m1.chains < 2) fail(`${c.type}: цепей ${m1.chains}, ожидалось >= 2`);
    if (mOld.triangles.length) fail(`${c.type}: при tectonics=0 горы не пустые`);

    // треугольники на суше, в пределах листа и в пределах пояса
    let water = 0;
    let outside = 0;
    let farFromBelt = 0;
    let maxBeltWidth = 0;
    for (const belt of tec.belts) maxBeltWidth = Math.max(maxBeltWidth, belt.width);
    for (const t of m1.triangles) {
      const gx = Math.min(terrain.gw - 1, Math.max(0, Math.floor(t.x / terrain.cell)));
      const gy = Math.min(terrain.gh - 1, Math.max(0, Math.floor(t.y / terrain.cell)));
      if (!terrain.land[gy * terrain.gw + gx]) water++;
      if (t.x < 0 || t.y < 0 || t.x >= W || t.y >= H) outside++;
      if (t.src !== 'relief' && distToBelt(t, tec.belts) > maxBeltWidth + 8) farFromBelt++;
      if (!(t.w > 0) || !(t.h > 0)) fail(`${c.type}: треугольник без размера`);
      if (!(t.rank >= 0 && t.rank <= 1)) fail(`${c.type}: ранг вне 0..1`);
    }
    if (water) fail(`${c.type}: ${water} треугольников в воде`);
    if (outside) fail(`${c.type}: ${outside} треугольников за листом`);
    if (farFromBelt) fail(`${c.type}: ${farFromBelt} треугольников вне поясов`);
    // Горы бывают не только на поясах: высокие гряды базового рельефа тоже
    // получают знак, иначе пятно выше 900 м остаётся без единого треугольника.
    const relief = m1.triangles.filter((t) => t.src === 'relief');
    if (!relief.length) fail(`${c.type}: нет рельефных гор вне поясов`);
    let reliefLow = 0;
    let medianElev = 0;
    {
      const vals = [];
      for (let i = 0; i < terrain.land.length; i++) if (terrain.land[i]) vals.push(terrain.elev[i]);
      vals.sort((a, b) => a - b);
      medianElev = vals[Math.floor(vals.length * 0.5)] || 0;
    }
    for (const t of relief) {
      const gx = Math.min(terrain.gw - 1, Math.max(0, Math.floor(t.x / terrain.cell)));
      const gy = Math.min(terrain.gh - 1, Math.max(0, Math.floor(t.y / terrain.cell)));
      if (terrain.elev[gy * terrain.gw + gx] <= medianElev) reliefLow++;
    }
    if (reliefLow) fail(`${c.type}: ${reliefLow} рельефных гор ниже медианы высоты`);

    // расстояние между соседними знаками одной цепи примерно постоянное
    const byChain = new Map();
    for (const t of m1.triangles) {
      if (t.chain < 0) continue; // рельефные не в цепи: у них свой шаг
      if (!byChain.has(t.chain)) byChain.set(t.chain, []);
      byChain.get(t.chain).push(t);
    }
    let gaps = 0;
    for (const list of byChain.values()) {
      for (let i = 1; i < list.length; i++) {
        const d = Math.hypot(list[i].x - list[i - 1].x, list[i].y - list[i - 1].y);
        if (d > Math.max(W, H) * 0.2) gaps++;
      }
    }
    if (gaps) fail(`${c.type}: разрывы внутри цепи (${gaps})`);

    // рендер: без гор и с горами; все изменённые пиксели обязаны быть сушей
    const doc = new MapDoc(W, H, PRESETS[0]);
    doc.applyWorld(world);
    doc.mask = mask;
    doc.setHydro(hydro);
    doc.rebuildSdfAll();
    const bare = renderRegion(doc, 0, 0, W, H, 1);
    doc.setMountains(m1);
    const withM = renderRegion(doc, 0, 0, W, H, 1);
    let changed = 0;
    let changedWater = 0;
    for (let i = 0; i < W * H; i++) {
      const p = i * 4;
      if (bare[p] === withM[p] && bare[p + 1] === withM[p + 1] && bare[p + 2] === withM[p + 2]) continue;
      changed++;
      if (mask[i] < 128) changedWater++;
    }
    if (!changed) fail(`${c.type}: горы не рисуются`);
    if (changedWater) fail(`${c.type}: горы закрасили воду (${changedWater} px)`);

    // стык: та же геометрия, но регион отрисован как тайл — разница с
    // вырезкой из монолита должна быть нулевой
    const tx = 400;
    const ty = 260;
    const tw = 480;
    const th = 320;
    const tile = renderRegion(doc, tx, ty, tw, th, 1);
    let seam = 0;
    for (let y = 0; y < th; y++) {
      for (let x = 0; x < tw; x++) {
        const a = ((y + ty) * W + (x + tx)) * 4;
        const b = (y * tw + x) * 4;
        if (withM[a] !== tile[b] || withM[a + 1] !== tile[b + 1] || withM[a + 2] !== tile[b + 2]) seam++;
      }
    }
    if (seam) fail(`${c.type}: шов тайла и монолита — ${seam} px`);

    // LOD: на дальнем плане цепь не исчезает полностью
    const far = renderRegion(doc, 0, 0, W >> 2, H >> 2, 4);
    let farChanged = 0;
    const bareFar = (() => {
      doc.setMountains(null);
      const img = renderRegion(doc, 0, 0, W >> 2, H >> 2, 4);
      doc.setMountains(m1);
      return img;
    })();
    for (let i = 0; i < (W >> 2) * (H >> 2); i++) {
      const p = i * 4;
      if (far[p] !== bareFar[p] || far[p + 1] !== bareFar[p + 1] || far[p + 2] !== bareFar[p + 2]) farChanged++;
    }
    if (!farChanged) fail(`${c.type}: на дальнем плане горы исчезли`);

    if (!firstDoc) {
      firstDoc = { doc, m1, world };
      fs.writeFileSync(out, encodePng(withM, W, H));
    }
    console.log(
      `${c.type}: цепи ${m1.chains}, треугольники ${m1.triangles.length}, ` +
      `поясов ${tec.belts.length}, изменено ${changed} px, далеко ${farChanged} px, ` +
      `шов ${seam}, сборка ${m1.stats.buildMs} мс`
    );
  }

  // старые карты: поля нет — гор нет
  if (Mountains.fromJSON(null) !== null) fail('fromJSON(null) должен давать null');
  if (Mountains.fromJSON({}) !== null) fail('fromJSON({}) должен давать null');

  if (fails.length) {
    console.error('ПРОВАЛ:\n - ' + fails.join('\n - '));
    process.exit(1);
  }
  console.log(`\nВсё зелено. Картинка: ${out}`);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
