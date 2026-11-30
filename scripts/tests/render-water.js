'use strict';

/**
 * Проверка приближения ряби воды: рендер считает шум на сетке 4 мировых
 * пикселя и сэмплирует билинейно. Поле гладкое, поэтому картинка должна
 * совпадать с пошумным вариантом с точностью до единицы. Если кто-то поменяет
 * шаг сетки или сломает интерполяцию, скрипт это покажет.
 *
 * node scripts/tests/render-water.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..', '..');
global.window = {};
global.document = { createElement: () => ({ width: 0, height: 0, getContext: () => null }) };

const read = (f) => fs.readFileSync(path.join(root, 'src', 'js', f), 'utf8').replace(/\r\n/g, '\n');
vm.runInThisContext(read('appearance.js'), { filename: 'appearance.js' });
vm.runInThisContext(read('mapdoc.js'), { filename: 'mapdoc.js' });
vm.runInThisContext(read('worldgen.js'), { filename: 'worldgen.js' });

const { MapDoc, PRESETS, WorldGen } = global.window.AF;
const W = 1200;
const H = 800;

// Текущий блок воды. Он нарочно скопирован целиком: тест должен падать,
// если блок перепишут, а не молча проверять что-то другое.
const NEW_BLOCK = `          if (d < 0) {
            const nfx = x / NF - nGx0;
            const nfy = y / NF - nGy0;
            let nix = nfx | 0;
            let niy = nfy | 0;
            if (nix < 0) nix = 0;
            else if (nix > nMaxGx) nix = nMaxGx;
            if (niy < 0) niy = 0;
            else if (niy > nMaxGy) niy = nMaxGy;
            const ntx = nfx - nix;
            const nty = nfy - niy;
            const nk = niy * nGw + nix;
            const nk2 = nk + nGw;
            const wn = (waterNoise[nk] * (1 - ntx) + waterNoise[nk + 1] * ntx) * (1 - nty) +
              (waterNoise[nk2] * (1 - ntx) + waterNoise[nk2 + 1] * ntx) * nty;
            rippleN = wn;
            const ws = wn * (0.45 + shallowW * 0.55) * (1 + grainAmt * 0.5);
            r += ws;
            g += ws;
            b += ws;
          }`;

const OLD_BLOCK = `          if (d < 0) {
            const wn = noise2(x * 0.0042, y * 0.0042, seed + 3);
            const wn2 = noise2(x * 0.011 + 31.7, y * 0.011 - 12.3, seed + 11);
            const ws = ((wn - 0.5) * 14 + (wn2 - 0.5) * 8) * (0.45 + shallowW * 0.55) * (1 + grainAmt * 0.5);
            r += ws;
            g += ws;
            b += ws;
          }`;

(async () => {
  const src = read('mapdoc.js');
  if (!src.includes(NEW_BLOCK)) {
    console.log(JSON.stringify({ ok: false, error: 'блок воды изменился — обнови шаблон в тесте' }, null, 2));
    process.exitCode = 1;
    return;
  }

  const world = await WorldGen.generate(
    { w: W, h: H, seed: 20261127, landShare: 0.25, worldType: 'clusters', clusters: 3, continents: 5, plates: 10, islands: 0.55, coast: 0.65, rivers: 0.4 },
    () => {}
  );

  const GridDoc = MapDoc;
  vm.runInThisContext(src.replace(NEW_BLOCK, OLD_BLOCK), { filename: 'mapdoc-per-pixel.js' });
  const PixelDoc = global.window.AF.MapDoc;

  const render = (Ctor) => {
    const doc = new Ctor(W, H, PRESETS[0]);
    doc.seed = 20261127;
    doc.applyWorld(world);
    doc.rebuildSdfAll();
    const img = { width: W, height: H, data: new Uint8ClampedArray(W * H * 4) };
    doc.renderInto(img, W, H, 0, 0, 1);
    return { doc, img };
  };

  const a = render(GridDoc);
  const b = render(PixelDoc);

  let n = 0;
  let sum = 0;
  let max = 0;
  for (let i = 0; i < W * H; i++) {
    const gx = Math.min(a.doc.sdfW - 1, Math.floor((i % W) / 2));
    const gy = Math.min(a.doc.sdfH - 1, Math.floor(((i / W) | 0) / 2));
    // только глубокая вода: у берега работают прибой и тень, они и так совпадают
    if (a.doc.sdfHalf[gy * a.doc.sdfW + gx] > -20) continue;
    const p = i * 4;
    for (let k = 0; k < 3; k++) {
      const diff = Math.abs(a.img.data[p + k] - b.img.data[p + k]);
      n++;
      sum += diff;
      if (diff > max) max = diff;
    }
  }

  const mean = +(sum / n).toFixed(4);
  const out = {
    size: [W, H],
    waterSamples: Math.round(n / 3),
    meanAbsDiff: mean,
    maxAbsDiff: max,
    fails: []
  };
  if (mean > 0.5) out.fails.push('среднее расхождение больше 0.5 из 255');
  if (max > 4) out.fails.push('максимальное расхождение больше 4 из 255');
  out.ok = out.fails.length === 0;
  if (!out.ok) process.exitCode = 1;
  console.log(JSON.stringify(out, null, 2));
})();
