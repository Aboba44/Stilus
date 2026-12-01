'use strict';

/**
 * Снег на суше: у него должна быть кромка, а не градиент на сотню пикселей,
 * и реки не должны в нём исчезать.
 *
 * Раньше снег мешался в цвет биома с порогом −6 °C и шириной 10 °C: белое
 * пятно расползалось, а замёрзшая река рисовалась почти тем же цветом, что и
 * снег, — линии пропадали. Теперь снег считается отдельным проходом ПОСЛЕ
 * размытия цветов, с переходом 0.35 °C и шумом по границе, а замёрзшая река
 * подмешивает воду.
 *
 * Запуск: node scripts/tests/snowline.js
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
const SNOW = [238, 243, 248];
const dist = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
const lum = (a) => 0.3 * a[0] + 0.59 * a[1] + 0.11 * a[2];

(async () => {
  const W = 1600;
  const H = 1000;
  const seed = 20261201;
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

  const img = { width: W, height: H, data: new Uint8ClampedArray(W * H * 4) };
  doc.renderInto(img, W, H, 0, 0, 1);
  const px = (x, y) => {
    const i = (y * W + x) * 4;
    return [img.data[i], img.data[i + 1], img.data[i + 2]];
  };

  // 1. кромка снега узкая: промежуточных пикселей мало по сравнению с самим снегом
  let landPx = 0, snowPx = 0, halfPx = 0;
  for (let i = 0; i < W * H; i++) {
    if (doc.mask[i] <= 127) continue;
    landPx++;
    const p = [img.data[i * 4], img.data[i * 4 + 1], img.data[i * 4 + 2]];
    const d = dist(p, SNOW);
    if (d < 28) snowPx++;
    else if (d < 95) halfPx++;
  }
  const snowShare = 100 * snowPx / landPx;
  const halfShare = 100 * halfPx / landPx;
  console.log(`  суша ${landPx} px: снег ${snowShare.toFixed(1)}%, кромка ${halfShare.toFixed(2)}%`);
  if (snowShare < 10 || snowShare > 35) fail(`снег занимает ${snowShare.toFixed(1)}% суши — вне 10–35%`);
  if (halfShare > 3) fail(`кромка снега размазана: ${halfShare.toFixed(2)}% промежуточных пикселей`);

  // 2. граница снега не линейка по широте: по колонкам она гуляет
  const rows = [];
  for (let x = 0; x < W; x += 4) {
    let prevSnow = false;
    for (let y = 0; y < 400; y++) {
      if (doc.mask[y * W + x] <= 127) { prevSnow = false; continue; }
      const isSnow = dist(px(x, y), SNOW) < 28;
      if (prevSnow && !isSnow) { rows.push(y); break; }
      prevSnow = isSnow;
    }
  }
  if (rows.length < 40) {
    fail(`мало колонок с кромкой снега: ${rows.length}`);
  } else {
    const mean = rows.reduce((a, b) => a + b, 0) / rows.length;
    const sd = Math.sqrt(rows.reduce((a, b) => a + (b - mean) ** 2, 0) / rows.length);
    console.log(`  кромка снега: y=${mean.toFixed(0)}±${sd.toFixed(1)} px, колонок ${rows.length}`);
    if (sd < 6) fail(`кромка снега слишком ровная (σ ${sd.toFixed(1)} px)`);
  }

  // 3. река во льду видна: у её точки есть пиксель заметно темнее снега
  const cl = doc.climate;
  const cell = cl.cell;
  let checked = 0;
  let visible = 0;
  for (const r of doc.hydro.rivers) {
    for (const p of r.pts) {
      const gx = Math.floor(p[0] / cell);
      const gy = Math.floor(p[1] / cell);
      if (gx < 0 || gy < 0 || gx >= cl.gw || gy >= cl.gh) continue;
      const k = gy * cl.gw + gx;
      if (!cl.land[k] || cl.temp[k] > -8) continue;
      const cx = Math.round(p[0]);
      const cy = Math.round(p[1]);
      if (cx < 2 || cy < 2 || cx >= W - 2 || cy >= H - 2) continue;
      if (doc.mask[cy * W + cx] <= 127) continue;
      let minL = 999;
      for (let oy = -2; oy <= 2; oy++) {
        for (let ox = -2; ox <= 2; ox++) {
          const l = lum(px(cx + ox, cy + oy));
          if (l < minL) minL = l;
        }
      }
      checked++;
      if (minL < lum(SNOW) - 25) visible++;
    }
  }
  if (checked < 20) {
    fail(`мало проверенных рек во льду: ${checked}`);
  } else {
    console.log(`  реки во льду: видны ${visible} из ${checked}`);
    if (visible / checked < 0.8) fail(`реки тонут в снегу: видны ${visible} из ${checked}`);
  }

  // 4. шов тайла и детерминизм
  const M = 160;
  const tile = { width: M, height: M, data: new Uint8ClampedArray(M * M * 4) };
  doc.renderInto(tile, M, M, 900, 0, 1);
  let diff = 0;
  for (let y = 0; y < M; y++) {
    for (let x = 0; x < M; x++) {
      const i1 = (y * W + (900 + x)) * 4;
      const i2 = (y * M + x) * 4;
      if (img.data[i1] !== tile.data[i2] || img.data[i1 + 1] !== tile.data[i2 + 1] ||
        img.data[i1 + 2] !== tile.data[i2 + 2]) diff++;
    }
  }
  console.log(`  шов: ${diff} отличающихся пикселей`);
  if (diff > 0) fail(`шов тайла: ${diff} px`);

  if (fails.length) {
    console.error('\nПРОВАЛ:');
    for (const f of fails) console.error('  • ' + f);
    process.exit(1);
  }
  console.log('\nOK: у снега есть кромка, реки в нём видны, шва нет.');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
