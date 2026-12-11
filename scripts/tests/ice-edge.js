'use strict';

/**
 * Кромка пакового льда: она не должна идти линейкой по изотерме.
 *
 * Проверка по готовому кадру: для каждой чисто морской колонки ищется первая
 * смена «лёд → вода» сверху (и снизу), по этой линии считается разброс и самая
 * длинная почти прямая полоса. Раньше разброс был 2–3 px, а полоса — 300 px:
 * граница шла по широте. Теперь её ведёт шум, и лёд остаётся льдом.
 *
 * Запуск: node scripts/tests/ice-edge.js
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
for (const file of ['appearance.js', 'mapdoc.js', 'worldgen.js', 'tectonics.js', 'climate.js', 'hydro.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(root, 'src', 'js', file), 'utf8'), { filename: file });
}
const { MapDoc, PRESETS, WorldGen, WorldTypes, Hydro } = global.window.AF;

const fails = [];
const fail = (m) => fails.push(m);
const dist = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);

async function build(W, H, seed, type) {
  const P = WorldTypes[type];
  const world = await WorldGen.generate({
    w: W, h: H, seed, worldType: type,
    landShare: P.land / 100, clusters: P.clusters, continents: P.continents, rivers: 0
  });
  const hydro = Hydro.build({
    mask: world.mask, w: W, h: H, seed, rivers: 0.45, carveLakes: true,
    tectonics: 1, plates: world.plates, hotspots: world.hotspots,
    climate: { equator: 0.5, heat: 0, wet: 1 }
  });
  const doc = new MapDoc(W, H, PRESETS[0]);
  doc.seed = seed;
  doc.applyWorld(world);
  if (hydro.carvedMask) doc.mask = hydro.carvedMask;
  doc.setHydro(hydro);
  doc.setClimate(hydro.climate);
  doc.rebuildSdfAll();
  return doc;
}

function render(doc, W, H) {
  const img = { width: W, height: H, data: new Uint8ClampedArray(W * H * 4) };
  doc.renderInto(img, W, H, 0, 0, 1);
  return img;
}

function edgeRows(doc, img, W, H, half, band) {
  const c = doc.colors;
  const ice = c.ice;
  const deep = c.seaDeep;
  const land = c.landMid;
  const rows = [];
  for (let x = 0; x < W; x += 4) {
    // только чисто морские колонки: суша искажает поиск кромки
    let sea = true;
    for (let y = 0; y < band; y++) {
      const my = half > 0 ? y : H - 1 - y;
      if (doc.mask && doc.mask[my * W + x] > 127) { sea = false; break; }
    }
    if (!sea) continue;
    let found = -1;
    let wasIce = false;
    for (let yy = 0; yy < band; yy++) {
      const i = ((half > 0 ? yy : H - 1 - yy) * W + x) * 4;
      const p = [img.data[i], img.data[i + 1], img.data[i + 2]];
      const di = dist(p, ice);
      const isIce = di < dist(p, deep) && di < dist(p, land);
      if (isIce) wasIce = true;
      if (wasIce && !isIce) { found = yy; break; }
    }
    if (found >= 0) rows.push(found);
  }
  return rows;
}

function straightRun(rows) {
  let run = 0;
  let best = 0;
  for (let i = 1; i < rows.length; i++) {
    if (Math.abs(rows[i] - rows[i - 1]) <= 1) { run += 4; if (run > best) best = run; }
    else run = 0;
  }
  return best;
}

(async () => {
  const W = 1600;
  const H = 1000;
  const seed = 20261201;
  const doc = await build(W, H, seed, 'supercontinent');
  const img = render(doc, W, H);

  // 0. шов: отдельный тайл против вырезки из целого кадра. Шум кромки живёт в
  // мировых координатах, поэтому тайл не должен зависеть от угла, с которого
  // начат кадр. Проверяем сразу, пока документ в том же виде, что и кадр.
  {
    const M = 160;
    const tile = { width: M, height: M, data: new Uint8ClampedArray(M * M * 4) };
    doc.renderInto(tile, M, M, 300, 0, 1);
    let diff = 0;
    for (let y = 0; y < M; y++) {
      for (let x = 0; x < M; x++) {
        const i1 = (y * W + (300 + x)) * 4;
        const i2 = (y * M + x) * 4;
        if (img.data[i1] !== tile.data[i2] || img.data[i1 + 1] !== tile.data[i2 + 1] ||
          img.data[i1 + 2] !== tile.data[i2 + 2]) diff++;
      }
    }
    console.log(`  шов: ${diff} отличающихся пикселей`);
    if (diff > 0) fail(`шов тайла: ${diff} px`);
  }

  // 1. кромка не линейка: замер по северу и югу
  for (const [name, half] of [['север', 1], ['юг', -1]]) {
    const rows = edgeRows(doc, img, W, H, half, 300);
    if (rows.length < 40) { fail(`${name}: мало морских колонок с кромкой (${rows.length})`); continue; }
    const mean = rows.reduce((a, b) => a + b, 0) / rows.length;
    const sd = Math.sqrt(rows.reduce((a, b) => a + (b - mean) ** 2, 0) / rows.length);
    const range = Math.max(...rows) - Math.min(...rows);
    const straight = straightRun(rows);
    console.log(`  ${name}: y=${mean.toFixed(0)}±${sd.toFixed(1)} px, разброс ${range}, прямая полоса ${straight} px`);
    if (sd < 12) fail(`${name}: кромка слишком прямая (σ ${sd.toFixed(1)} px)`);
    if (range < 30) fail(`${name}: кромка почти не гуляет (разброс ${range} px)`);
    if (straight > 240) fail(`${name}: прямая полоса ${straight} px`);
  }

  // 2. лёд остался льдом: у полюса сплошной, у 45° широты его нет
  const c = doc.colors;
  const iceFrac = (y0, y1) => {
    let ice = 0;
    let n = 0;
    for (let y = y0; y < y1; y++) {
      for (let x = 0; x < W; x += 3) {
        if (doc.mask[y * W + x] > 127) continue;
        const i = (y * W + x) * 4;
        const p = [img.data[i], img.data[i + 1], img.data[i + 2]];
        if (dist(p, c.ice) < dist(p, c.seaDeep)) ice++;
        n++;
      }
    }
    return n ? ice / n : 0;
  };
  const pole = iceFrac(0, 60);
  const mid = iceFrac(400, 460);
  console.log(`  доля льда: 0–60 px ${(pole * 100).toFixed(0)}%, 400–460 px ${(mid * 100).toFixed(0)}%`);
  if (pole < 0.85) fail(`у полюса льда только ${(pole * 100).toFixed(0)}%: шум проел шапку`);
  if (mid > 0.02) fail(`лёд на 45° широте: ${(mid * 100).toFixed(1)}%`);

  // 3. детерминизм и галочка «Лёд»
  const img2 = render(doc, W, H);
  let same = true;
  for (let i = 0; i < img.data.length; i++) if (img.data[i] !== img2.data[i]) { same = false; break; }
  if (!same) fail('два кадра с одним seed не совпали');

  doc.setVisibility({ ...doc.visibility, ice: false });
  const noIce = render(doc, W, H);
  let iceLeft = 0;
  let openWater = 0;
  for (let y = 0; y < 120; y++) {
    for (let x = 0; x < W; x += 3) {
      // Проверяем открытую воду: антиалиасинг светлой суши у кромки
      // даёт пиксели ближе к цвету льда даже при выключенном слое.
      if (doc.sampleSdf(x, y) > -2 || doc.mask[y * W + x] > 127) continue;
      openWater++;
      const i = (y * W + x) * 4;
      const p = [noIce.data[i], noIce.data[i + 1], noIce.data[i + 2]];
      if (dist(p, c.ice) < dist(p, c.seaDeep)) iceLeft++;
    }
  }
  if (!openWater) fail('нет открытой воды для проверки переключателя льда');
  if (iceLeft > 0) fail(`галочка «Лёд» выключена, а лёд остался: ${iceLeft} px`);

  if (fails.length) {
    console.error('\nПРОВАЛ:');
    for (const f of fails) console.error('  • ' + f);
    process.exit(1);
  }
  console.log('\nOK: кромка льда рваная, лёд на месте, шва нет.');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
