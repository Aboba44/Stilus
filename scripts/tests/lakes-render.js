'use strict';

/**
 * Headless-проверка вида озера: оно должно рисоваться тем же шейдером воды, что и
 * море, а не плоской заливкой. Признак «плоской» воды — почти одинаковый цвет по
 * всей акватории. Здесь озеро обязано иметь заметный разброс яркости: тёмная
 * линия берега, тень, светлая отмель и рябь.
 *
 * Раньше озёра рисовались отдельным слоем: `mix(seaShallow, seaDeep, .35)` плюс
 * обводка 1.2 px. Теперь полигон заливается в поле расстояний (`#rasterLakes`),
 * поэтому разброс яркости сравним с морем.
 *
 * Запуск: node scripts/tests/lakes-render.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..', '..');

global.window = {};
global.document = { createElement: () => ({ width: 0, height: 0, getContext: () => null }) };
for (const file of ['appearance.js', 'mapdoc.js', 'worldgen.js', 'hydro.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(root, 'src', 'js', file), 'utf8'), { filename: file });
}
const { MapDoc, PRESETS, WorldGen, Hydro } = global.window.AF;

const W = 2400;
const H = 1600;
const SEED = 20261127;
const MIN_RANGE = 80; // max−min яркости внутри озера

function inPoly(x, y, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const yi = pts[i][1];
    const yj = pts[j][1];
    if ((yi > y) === (yj > y)) continue;
    if (x < ((pts[j][0] - pts[i][0]) * (y - yi)) / (yj - yi) + pts[i][0]) inside = !inside;
  }
  return inside;
}

(async () => {
  const world = await WorldGen.generate({
    w: W, h: H, seed: SEED, worldType: 'pangaea', landShare: 0.45,
    clusters: 1, continents: 5, plates: 10, islands: 0.35, coast: 0.65, rivers: 0
  }, () => {});
  const hydro = Hydro.build({ mask: world.mask, w: W, h: H, seed: SEED, rivers: 0.45, carveLakes: true });
  // Озеро — вырез в маске; берём самый крупный вырезанный контур.
  const shapes = hydro._lakeShapes || [];
  let lake = null;
  let bestArea = 0;
  for (const pts of shapes) {
    if (!pts || pts.length < 3) continue;
    let area = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      area += a[0] * b[1] - b[0] * a[1];
    }
    area = Math.abs(area) * 0.5;
    if (area > bestArea) { bestArea = area; lake = { pts, area: Math.round(area) }; }
  }
  if (!lake) {
    console.log(JSON.stringify({ ok: false, fails: ['озёра не вырезались'] }, null, 2));
    process.exit(1);
    return;
  }

  const doc = new MapDoc(W, H, PRESETS[0]);
  doc.seed = SEED;
  doc.applyWorld({ seed: SEED, params: world.params, plates: world.plates, hotspots: world.hotspots, river: null, mask: hydro.carvedMask || world.mask });
  doc.setHydro(hydro);
  doc.rebuildSdfAll();

  const img = { width: W, height: H, data: new Uint8ClampedArray(W * H * 4) };
  doc.renderInto(img, W, H, 0, 0, 1);

  // ограничим скан bbox озера — этого достаточно и втрое дешевле
  let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
  for (const p of lake.pts) {
    if (p[0] < bx0) bx0 = p[0];
    if (p[0] > bx1) bx1 = p[0];
    if (p[1] < by0) by0 = p[1];
    if (p[1] > by1) by1 = p[1];
  }
  const x0 = Math.max(0, Math.floor(bx0));
  const y0 = Math.max(0, Math.floor(by0));
  const x1 = Math.min(W, Math.ceil(bx1));
  const y1 = Math.min(H, Math.ceil(by1));

  let n = 0, sum = 0, sum2 = 0, minL = 1e9, maxL = -1e9;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      if (!inPoly(x + 0.5, y + 0.5, lake.pts)) continue;
      const p = (y * W + x) << 2;
      const l = 0.299 * img.data[p] + 0.587 * img.data[p + 1] + 0.114 * img.data[p + 2];
      sum += l;
      sum2 += l * l;
      if (l < minL) minL = l;
      if (l > maxL) maxL = l;
      n++;
    }
  }
  if (!n) {
    console.log(JSON.stringify({ ok: false, fails: ['озеро не отрисовалось'] }, null, 2));
    process.exit(1);
    return;
  }
  const mean = sum / n;
  const std = Math.sqrt(Math.max(0, sum2 / n - mean * mean));
  const range = maxL - minL;
  const fails = [];
  // Решает разброс яркости: у плоской заливки он был ~64, у воды с отмелью,
  // тенью и линией берега — больше 90. std оставляем в отчёте, но порогом не
  // делаем: у большого ровного озера он ниже, чем у маленького изрезанного.
  if (range < MIN_RANGE) fails.push(`разброс яркости озера ${range.toFixed(1)} < ${MIN_RANGE} (плоская заливка)`);

  console.log(JSON.stringify({
    ok: fails.length === 0,
    seed: SEED,
    lake: { area: lake.area, pixels: n },
    lumMin: +minL.toFixed(1),
    lumMax: +maxL.toFixed(1),
    lumRange: +range.toFixed(1),
    lumStd: +std.toFixed(2),
    fails
  }, null, 2));
  if (fails.length) process.exit(1);
})();
