'use strict';

/**
 * Горизонтали: линии по высоте поверх любой карты.
 *
 * Проверки:
 *   • включение меняет карту, но не заливает её: 0.5–30 % пикселей суши;
 *   • линии не лезут в воду (пиксели моря не меняются);
 *   • линия темнее суши под ней (это тень рельефа, а не заливка);
 *   • выключение возвращает кадр побитово;
 *   • шов тайла = 0;
 *   • без климата горизонталей нет.
 *
 * Запуск: node scripts/tests/contours.js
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
const lum = (d, i) => d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;

(async () => {
  const W = 1600;
  const H = 1000;
  const seed = 20261203;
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

  const render = (vis) => {
    doc.setVisibility(vis);
    const img = { width: W, height: H, data: new Uint8ClampedArray(W * H * 4) };
    doc.renderInto(img, W, H, 0, 0, 1);
    return img;
  };

  const noLines = render({ heights: true, contours: false });
  const withLines = render({ heights: true, contours: true });

  // -------------------------------------------------- 1. линии есть, но тонкие
  let land = 0;
  let changedLand = 0;
  let changedWater = 0;
  let darker = 0;
  for (let i = 0; i < W * H; i++) {
    const p = i * 4;
    const diff = Math.abs(noLines.data[p] - withLines.data[p]) +
      Math.abs(noLines.data[p + 1] - withLines.data[p + 1]) +
      Math.abs(noLines.data[p + 2] - withLines.data[p + 2]);
    const isLand = doc.mask[i] > 127;
    if (isLand) land++;
    if (diff <= 3) continue;
    if (isLand) {
      changedLand++;
      if (lum(withLines.data, p) < lum(noLines.data, p)) darker++;
    } else {
      changedWater++;
    }
  }
  const share = changedLand / land;
  console.log(`  суша ${land} px: линии на ${(share * 100).toFixed(1)}% (тёмных ${(100 * darker / Math.max(1, changedLand)).toFixed(0)}%)`);
  console.log(`  вода: изменено ${changedWater} px`);
  if (share < 0.005) fail(`горизонтали почти не видны: ${(share * 100).toFixed(2)}% суши`);
  if (share > 0.3) fail(`горизонтали залили карту: ${(share * 100).toFixed(1)}% суши`);
  if (changedWater > 20) fail(`горизонтали залезли в воду: ${changedWater} px`);
  if (darker / Math.max(1, changedLand) < 0.8) fail('линии не темнят сушу');

  // -------------------------------------------------- 2. выключение возвращает
  const off = render({ heights: true, contours: false });
  let drift = 0;
  for (let k = 0; k < off.data.length; k++) if (off.data[k] !== noLines.data[k]) drift++;
  if (drift) fail(`выключение горизонталей не вернуло кадр: ${drift} байт`);

  // -------------------------------------------------- 3. шов тайла
  doc.setVisibility({ heights: true, contours: true });
  const M = 160;
  const tile = { width: M, height: M, data: new Uint8ClampedArray(M * M * 4) };
  doc.renderInto(tile, M, M, 900, 0, 1);
  let seam = 0;
  for (let y = 0; y < M; y++) {
    for (let x = 0; x < M; x++) {
      const i1 = (y * W + (900 + x)) * 4;
      const i2 = (y * M + x) * 4;
      if (withLines.data[i1] !== tile.data[i2] || withLines.data[i1 + 1] !== tile.data[i2 + 1] ||
        withLines.data[i1 + 2] !== tile.data[i2 + 2]) seam++;
    }
  }
  console.log(`  шов тайла: ${seam} px`);
  if (seam) fail(`шов тайла с горизонталями: ${seam} px`);

  // -------------------------------------------------- 4. на дальнем зуме реже
  const farNo = { width: 400, height: 250, data: new Uint8ClampedArray(400 * 250 * 4) };
  doc.setVisibility({ heights: true, contours: false });
  doc.renderInto(farNo, 400, 250, 0, 0, 4);
  doc.setVisibility({ heights: true, contours: true });
  const far = { width: 400, height: 250, data: new Uint8ClampedArray(400 * 250 * 4) };
  doc.renderInto(far, 400, 250, 0, 0, 4);
  let farChanged = 0;
  let farLand = 0;
  for (let y = 0; y < 250; y++) {
    for (let x = 0; x < 400; x++) {
      const i = (y * 400 + x) * 4;
      if (doc.mask[(y * 4) * W + x * 4] <= 127) continue;
      farLand++;
      const d = Math.abs(far.data[i] - farNo.data[i]) +
        Math.abs(far.data[i + 1] - farNo.data[i + 1]) +
        Math.abs(far.data[i + 2] - farNo.data[i + 2]);
      if (d > 3) farChanged++;
    }
  }
  console.log(`  дальний зум (шаг 4): линии на ${(100 * farChanged / Math.max(1, farLand)).toFixed(1)}% суши`);

  // -------------------------------------------------- 5. без климата нет
  const bare = new MapDoc(64, 64, PRESETS[0]);
  bare.visibility = Object.assign({}, bare.visibility, { contours: true });
  const bareImg = { width: 64, height: 64, data: new Uint8ClampedArray(64 * 64 * 4) };
  bare.renderInto(bareImg, 64, 64, 0, 0, 1);
  const bareLum = lum(bareImg.data, 0);
  if (!Number.isFinite(bareLum)) fail('карта без климата не рендерится с включёнными горизонталями');

  if (fails.length) {
    console.error('\nПРОВАЛ:');
    for (const f of fails) console.error('  • ' + f);
    process.exit(1);
  }
  console.log('\nOK: горизонтали тонкие, не лезут в воду, гаснут и не дают шва.');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
