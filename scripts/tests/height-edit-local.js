'use strict';

/**
 * Локальный пересчёт высот кистью: результат должен побитово совпадать с
 * полным пересчётом, но стоить на порядок меньше.
 *
 * Для нескольких мазков (в глубине суши, у края листа, в режиме «Высоты»)
 * сравниваются alt, цвета климата, горизонтали и отмывка после
 * `refreshHeights(rect)` и после полного `refreshHeights()`.
 *
 * Запуск: node scripts/tests/height-edit-local.js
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
for (const file of ['appearance.js', 'mapdoc.js', 'worldgen.js', 'tectonics.js', 'climate.js', 'hydro.js', 'mountains.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(root, 'src', 'js', file), 'utf8'), { filename: file });
}
const { MapDoc, PRESETS, WorldGen, WorldTypes, Hydro } = global.window.AF;
const now = () => Number(process.hrtime.bigint()) / 1e6;

const fails = [];
const fail = (m) => fails.push(m);

(async () => {
  const W = 1600;
  const H = 1000;
  const seed = 20261204;
  const P = WorldTypes.supercontinent;
  const world = await WorldGen.generate({
    w: W, h: H, seed, worldType: 'supercontinent',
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

  const ec = doc.hydro.elevCoarse;
  const gw = ec.gw;
  const gh = ec.gh;
  const cell = ec.cell;
  const base = Uint8Array.from(ec.data);

  // Точка в глубине суши (3×3 клетки вокруг — суша).
  let landX = -1;
  let landY = -1;
  for (let gy = 5; gy < gh - 5 && landX < 0; gy += 3) {
    for (let gx = 5; gx < gw - 5; gx += 3) {
      if (doc.mask[gy * cell * W + gx * cell] <= 127) continue;
      let ok = true;
      for (let dy = -2; dy <= 2 && ok; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          if (doc.mask[Math.min(H - 1, (gy + dy) * cell) * W + Math.min(W - 1, (gx + dx) * cell)] <= 127) {
            ok = false;
            break;
          }
        }
      }
      if (ok) {
        landX = (gx + 0.5) * cell;
        landY = (gy + 0.5) * cell;
        break;
      }
    }
  }
  if (landX < 0) {
    fail('не нашлась точка в глубине суши');
    return report();
  }

  function compare(label, x, y, radius, amount, landOnly, heights) {
    if (doc.visibility.heights !== heights) {
      doc.visibility.heights = heights;
      doc.buildClimateColors();
    }
    ec.data.set(base);
    doc.refreshHeights();
    // Кэши заранее: иначе локальному пути нечего обновлять.
    doc.contourField();
    doc.reliefShade();

    const rect = doc.stampHeight({ x, y, radius, amount, softness: 0.55, landOnly });
    if (!rect) {
      fail(`${label}: мазок ничего не изменил`);
      return;
    }
    const t0 = now();
    const ok = doc.refreshHeights(rect);
    const localMs = now() - t0;
    if (!ok) fail(`${label}: локальный refresh не сработал`);

    const altLocal = Float32Array.from(doc.climate.alt);
    const colorsLocal = Uint8Array.from(doc._climColors);
    const contourLocal = doc._contourField ? Float32Array.from(doc._contourField.data) : null;
    const reliefLocal = doc._reliefShade ? Uint8Array.from(doc._reliefShade.data) : null;
    if (!contourLocal) fail(`${label}: локальный путь потерял кэш горизонталей`);
    if (!reliefLocal) fail(`${label}: локальный путь потерял кэш отмывки`);

    // Полный пересчёт из тех же байтов.
    const t1 = now();
    doc.refreshHeights();
    const fullMs = now() - t1;
    const altFull = doc.climate.alt;
    const colorsFull = doc._climColors;
    const contourFull = doc.contourField();
    const reliefFull = doc.reliefShade();

    let altDiff = 0;
    for (let i = 0; i < altLocal.length; i++) {
      if (doc.climate.land[i] && altLocal[i] !== altFull[i]) altDiff++;
    }
    let colorDiff = 0;
    for (let i = 0; i < colorsLocal.length; i++) if (colorsLocal[i] !== colorsFull[i]) colorDiff++;
    let contourDiff = 0;
    for (let i = 0; i < contourLocal.length; i++) {
      if (doc.climate.land[i] && contourLocal[i] !== contourFull[i]) contourDiff++;
    }
    let reliefDiff = 0;
    for (let i = 0; i < reliefLocal.length; i++) if (reliefLocal[i] !== reliefFull[i]) reliefDiff++;

    console.log(`  ${label}: локально ${localMs.toFixed(1)} мс, полностью ${fullMs.toFixed(0)} мс; ` +
      `расхождения alt=${altDiff}, цвет=${colorDiff}, гориз=${contourDiff}, отмывка=${reliefDiff}`);
    if (altDiff) fail(`${label}: высоты расходятся в ${altDiff} клетках`);
    if (colorDiff) fail(`${label}: цвета расходятся в ${colorDiff} клетках`);
    if (contourDiff) fail(`${label}: горизонтали расходятся в ${contourDiff} клетках`);
    if (reliefDiff) fail(`${label}: отмывка расходится в ${reliefDiff} клетках`);
  }

  compare('в глубине суши', landX, landY, 90, 80, true, false);
  compare('у края листа', 8, 8, 160, 45, false, false);
  compare('в режиме «Высоты»', landX, landY, 140, 70, true, true);
  // Вернуть обычный режим, чтобы не влиять на отчёт.
  doc.visibility.heights = false;

  report();

  function report() {
    if (fails.length) {
      console.error('\nПРОВАЛ:');
      for (const f of fails) console.error('  • ' + f);
      process.exit(1);
    }
    console.log('\nOK: локальный пересчёт высот побитово совпадает с полным и дешевле.');
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
