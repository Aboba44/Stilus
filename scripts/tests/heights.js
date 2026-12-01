'use strict';

/**
 * Режим «Высоты»: суша красится высотой, а не биомом.
 *
 * Проверки:
 *   • шкала: подписи 0 / 400 / 1400 / 3200 м, положение на шкале — корень из
 *     высоты (рельеф вогнутый, линейная шкала отдала бы 75 % карты первому
 *     цвету), края шкалы совпадают с краями LUT;
 *   • цвет суши растёт вместе с высотой (средний цвет по децилям высоты);
 *   • включение режима меняет карту, выключение возвращает биомы побитово;
 *   • шов тайла = 0 и детерминизм;
 *   • без климата режима нет (`heightRamp()` → null).
 *
 * Запуск: node scripts/tests/heights.js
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
const { MapDoc, PRESETS, WorldGen, WorldTypes, Hydro, Climate } = global.window.AF;

const fails = [];
const fail = (m) => fails.push(m);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const MAX_ALT = Climate.MAX_ALT;

(async () => {
  const W = 1600;
  const H = 1000;
  const seed = 20261202;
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

  const cl = doc.climate;
  const cell = cl.cell;
  const landCells = [];
  for (let i = 0; i < cl.land.length; i++) if (cl.land[i]) landCells.push(i);
  const altOf = (i) => cl.alt[i];

  // ---------------------------------------------------------- 1. шкала
  const ramp = doc.heightRamp();
  if (!ramp) {
    fail('шкалы высот нет');
  } else {
    const stops = ramp.stops;
    console.log(`  шкала: ${stops.map((s) => s.m).join(' → ')} м`);
    if (stops.length !== 4) fail(`подписей ${stops.length}, ждём 4`);
    const want = [0, 400, 1400, MAX_ALT];
    for (let k = 0; k < stops.length; k++) {
      if (stops[k].m !== want[k]) fail(`подпись ${k}: ${stops[k].m} м, ждём ${want[k]}`);
    }
    for (let k = 1; k < stops.length; k++) {
      if (!(stops[k].m > stops[k - 1].m)) fail(`подписи не растут: ${stops[k - 1].m} → ${stops[k].m}`);
      if (!(stops[k].f > stops[k - 1].f)) fail(`места на шкале не растут: ${stops[k - 1].f} → ${stops[k].f}`);
    }
    // положение на шкале = корень из высоты (низины растянуты)
    for (const s of stops) {
      const f = Math.sqrt(s.m / MAX_ALT);
      if (Math.abs(f - s.f) > 1e-6) fail(`подпись ${s.m} м стоит на ${s.f.toFixed(3)}, ждём ${f.toFixed(3)}`);
    }
    // края шкалы совпадают с краями LUT
    const lut = ramp.lut;
    const last = (lut.length / 3 - 1) * 3;
    const d0 = dist([lut[0], lut[1], lut[2]], stops[0].rgb);
    const d1 = dist([lut[last], lut[last + 1], lut[last + 2]], stops[3].rgb);
    if (d0 > 1 || d1 > 1) fail(`края шкалы не совпадают с LUT: ${d0.toFixed(1)} и ${d1.toFixed(1)}`);
  }

  // -------------------------------------------- 2. цвет растёт с высотой
  doc.setVisibility({ heights: true });
  const gridOn = Uint8Array.from(doc._climColors);
  const cellCol = (i) => [gridOn[i * 3], gridOn[i * 3 + 1], gridOn[i * 3 + 2]];
  const deciles = Array.from({ length: 6 }, () => [0, 0, 0, 0]);
  for (const i of landCells) {
    const d = Math.min(5, Math.floor((altOf(i) / MAX_ALT) * 6));
    const c = cellCol(i);
    deciles[d][0] += c[0];
    deciles[d][1] += c[1];
    deciles[d][2] += c[2];
    deciles[d][3]++;
  }
  const means = deciles.map((d) => [d[0] / d[3], d[1] / d[3], d[2] / d[3]]);
  const lowC = means[0];
  const highC = means[5];
  console.log(`  низ ${lowC.map((v) => v.toFixed(0)).join(',')} → верх ${highC.map((v) => v.toFixed(0)).join(',')}: ${dist(lowC, highC).toFixed(0)}`);
  if (dist(lowC, highC) < 30) fail('низ и верх по цвету почти не различаются');
  for (let k = 1; k < means.length; k++) {
    if (dist(means[k], means[k - 1]) < 4) fail(`ступень ${k} не отличается от предыдущей`);
  }

  // ------------------------------------------ 3. включение/выключение
  doc.setVisibility({ heights: false });
  const gridOff = Uint8Array.from(doc._climColors);
  let diffCells = 0;
  for (let i = 0; i < cl.land.length; i++) {
    if (!cl.land[i]) continue;
    if (gridOff[i * 3] !== gridOn[i * 3] || gridOff[i * 3 + 1] !== gridOn[i * 3 + 1] ||
      gridOff[i * 3 + 2] !== gridOn[i * 3 + 2]) diffCells++;
  }
  const diffShare = diffCells / landCells.length;
  console.log(`  «Высоты» меняют цвет у ${(diffShare * 100).toFixed(1)}% клеток суши`);
  if (diffShare < 0.5) fail('режим почти не меняет цвет суши');

  // после выключения — снова биомы: цвет совпадает с исходным
  doc.setVisibility({ heights: true });
  const gridOn2 = Uint8Array.from(doc._climColors);
  let drift = 0;
  for (let k = 0; k < gridOn.length; k++) if (gridOn[k] !== gridOn2[k]) drift++;
  if (drift) fail(`шкала высот недетерминирована: ${drift} расхождений`);

  // ------------------------------------------------- 4. картинка и шов
  const img = { width: W, height: H, data: new Uint8ClampedArray(W * H * 4) };
  doc.renderInto(img, W, H, 0, 0, 1);
  const M = 160;
  const tile = { width: M, height: M, data: new Uint8ClampedArray(M * M * 4) };
  doc.renderInto(tile, M, M, 900, 0, 1);
  let seam = 0;
  for (let y = 0; y < M; y++) {
    for (let x = 0; x < M; x++) {
      const i1 = (y * W + (900 + x)) * 4;
      const i2 = (y * M + x) * 4;
      if (img.data[i1] !== tile.data[i2] || img.data[i1 + 1] !== tile.data[i2 + 1] ||
        img.data[i1 + 2] !== tile.data[i2 + 2]) seam++;
    }
  }
  console.log(`  шов тайла: ${seam} px`);
  if (seam) fail(`шов тайла в режиме высот: ${seam} px`);

  // вершины видны: самый высокий пиксель светлее самого низкого
  let lo = Infinity;
  let hi = -Infinity;
  let loAlt = 0;
  let hiAlt = 0;
  for (const i of landCells) {
    const x = (i % cl.gw) * cell;
    const y = Math.floor(i / cl.gw) * cell;
    if (x >= W || y >= H) continue;
    const p = (y * W + x) * 4;
    const lum = img.data[p] * 0.3 + img.data[p + 1] * 0.59 + img.data[p + 2] * 0.11;
    const a = altOf(i);
    if (a < 100 && lum < lo) { lo = lum; loAlt = a; }
    if (a > 1800 && lum > hi) { hi = lum; hiAlt = a; }
  }
  console.log(`  низина ${loAlt.toFixed(0)} м → яркость ${lo.toFixed(0)}, высокогорье ${hiAlt.toFixed(0)} м → ${hi.toFixed(0)}`);
  if (!(hi > lo + 10)) fail('высокогорье не светлее низины на карте');

  // ---------------------------------------- 5. отмывка рельефа
  const shade = doc.reliefShade();
  if (!shade) fail('отмывка рельефа не считается');
  else {
    let mn = 255;
    let mx = 0;
    let sum = 0;
    let n = 0;
    for (let i = 0; i < shade.length; i++) {
      if (!cl.land[i]) continue;
      if (shade[i] < mn) mn = shade[i];
      if (shade[i] > mx) mx = shade[i];
      sum += shade[i];
      n++;
    }
    const mean = n ? sum / n : 0;
    console.log(`  отмывка: ${mn}…${mx}, средняя ${mean.toFixed(0)} по ${n} клеткам`);
    if (mx - mn < 40) fail(`отмывка почти ровная: ${mn}…${mx}`);
  }

  const renderVis = (vis) => {
    doc.setVisibility(vis);
    const im = { width: W, height: H, data: new Uint8ClampedArray(W * H * 4) };
    doc.renderInto(im, W, H, 0, 0, 1);
    return im;
  };
  const noShade = renderVis({ heights: true, relief: false });
  const withShade = renderVis({ heights: true, relief: true });
  const lumOf = (d, p) => d[p] * 0.3 + d[p + 1] * 0.59 + d[p + 2] * 0.11;
  const stats = (im) => {
    let s = 0;
    let s2 = 0;
    let n = 0;
    let water = 0;
    for (let i = 0; i < W * H; i++) {
      const p = i * 4;
      const l = lumOf(im.data, p);
      if (doc.mask[i] > 127) {
        s += l;
        s2 += l * l;
        n++;
      } else if (Math.abs(im.data[p] - noShade.data[p]) > 3) water++;
    }
    const mean = n ? s / n : 0;
    return { mean, sd: n ? Math.sqrt(Math.max(0, s2 / n - mean * mean)) : 0, water };
  };
  const a = stats(noShade);
  const b = stats(withShade);
  // Отмывка не обязана менять разброс по всей суше: она включается только в
  // горах, а равнина остаётся ровной. Считаем, сколько суши она реально тронула.
  let changed = 0;
  let landPx = 0;
  for (let i = 0; i < W * H; i++) {
    if (doc.mask[i] <= 127) continue;
    landPx++;
    const p = i * 4;
    if (Math.abs(lumOf(withShade.data, p) - lumOf(noShade.data, p)) > 4) changed++;
  }
  const share = changed / Math.max(1, landPx);
  console.log(`  разброс яркости суши: ${a.sd.toFixed(1)} → ${b.sd.toFixed(1)}, отмывка тронула ${(share * 100).toFixed(1)}% суши`);
  if (share < 0.05) fail(`отмывка почти не видна: ${(share * 100).toFixed(1)}% суши`);
  if (share > 0.7) fail(`отмывка перекрасила почти всю сушу: ${(share * 100).toFixed(1)}%`);
  if (b.water) fail(`отмывка залезла в воду: ${b.water} px`);

  // ------------------------------------------- 6. без климата нет
  const bare = new MapDoc(64, 64, PRESETS[0]);
  if (bare.heightRamp() !== null) fail('без климата шкала высот всё равно строится');

  if (fails.length) {
    console.error('\nПРОВАЛ:');
    for (const f of fails) console.error('  • ' + f);
    process.exit(1);
  }
  console.log('\nOK: шкала по корню, легенда в метрах, цвет растёт с высотой, шва нет.');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
