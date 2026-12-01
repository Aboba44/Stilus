'use strict';

/**
 * Слой течений: стрелки на воде не зависят от того, с какого угла начат кадр
 * (иначе на стыке тайлов был бы шов), гасятся видимостью и не лезут на сушу.
 *
 * Стрелки ищутся не по цвету (цвет воды, суши и стрелки пересекаются), а
 * разницей кадров с включённым и выключенным слоем — это точная маска слоя.
 *
 * Запуск: node scripts/tests/currents.js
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

(async () => {
  const W = 1600;
  const H = 1000;
  const seed = 20261127;
  const P = WorldTypes.clusters;
  const world = await WorldGen.generate({
    w: W, h: H, seed, worldType: 'clusters',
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
  // Течения и экватор по умолчанию выключены (это диагностические слои),
  // поэтому тест включает их явно — иначе проверять нечего.
  doc.setVisibility({ ...doc.visibility, currents: true, equator: true });
  doc.rebuildSdfAll();

  const render = (wx0, w, h) => {
    const img = { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
    doc.renderInto(img, w, h, wx0, 0, 1);
    return img;
  };
  const same = (a, b, ia, ib) => a[ia] === b[ib] && a[ia + 1] === b[ib + 1] && a[ia + 2] === b[ib + 2];

  // 1. кадр не зависит от начала координат: общая часть двух кадров совпадает
  // Кадр A шире сравниваемой полосы: стрелка у правого края B может
  // вылезти за границу кадра A, и это не шов, а обрезка кадра.
  const A = render(600, 280, H);
  const B = render(700, 260, H);
  let diff = 0;
  let first = null;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < 160; x++) {
      const ia = (y * 280 + x + 100) * 4;
      const ib = (y * 260 + x) * 4;
      if (same(A.data, B.data, ia, ib)) continue;
      diff++;
      if (!first) first = { x: x + 700, y };
    }
  }
  if (diff) fail('кадр зависит от начала координат: ' + diff + ' px, первый ' + JSON.stringify(first));

  // 2. слой вообще есть и его можно выключить
  doc.setVisibility({ ...doc.visibility, currents: false });
  const off = render(600, 280, H);
  doc.setVisibility({ ...doc.visibility, currents: true });
  let arrows = 0;
  let onLand = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < 260; x++) {
      const i = (y * 280 + x) * 4;
      if (same(A.data, off.data, i, i)) continue;
      arrows++;
      if (doc.mask[y * W + (x + 600)] >= 128) onLand++;
    }
  }
  if (!(arrows > 200)) fail('стрелок почти нет: ' + arrows + ' px');
  // 1–2 пикселя у кромки — сглаживание берега, а не стрелка на суше
  if (onLand > 3) fail('стрелки на суше: ' + onLand + ' px');

  // 3. лёд — отдельный вид: гашение меняет полярные полосы и ничего не ломает,
  // возврат даёт кадр, побитово равный исходному.
  const full = render(0, W, H);
  doc.setVisibility({ ...doc.visibility, ice: false });
  const noIce = render(0, W, H);
  doc.setVisibility({ ...doc.visibility, ice: true });
  const back = render(0, W, H);
  let icePx = 0;
  let polarPx = 0;
  let restored = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      if (!same(full.data, noIce.data, i, i)) {
        icePx++;
        if (y < 120 || y > H - 120) polarPx++;
      }
      if (!same(full.data, back.data, i, i)) restored++;
    }
  }
  if (!(icePx > 1000)) fail('лёд не гасится: изменилось ' + icePx + ' px');
  // лёд живёт у полюсов, у краёв листа: там и должна быть основная часть
  if (polarPx * 2 < icePx) fail('лёд меняется не у полюсов: ' + polarPx + ' из ' + icePx);
  if (restored) fail('после возврата льда кадр не совпал: ' + restored + ' px');

  // 4. течения и лёд гасятся независимо: две галочки — два разных кадра
  doc.setVisibility({ ...doc.visibility, currents: false, ice: true });
  const noCur = render(0, W, H);
  doc.setVisibility({ ...doc.visibility, currents: false, ice: false });
  const bothOff = render(0, W, H);
  doc.setVisibility({ ...doc.visibility, currents: true, ice: true });
  let onlyCur = 0;
  let onlyIce = 0;
  for (let i = 0; i < full.data.length; i += 4) {
    // только течения: их гашение меняет пиксель, а гашение льда — нет
    if (!same(full.data, noCur.data, i, i) && same(full.data, noIce.data, i, i)) onlyCur++;
    // только лёд: наоборот
    if (!same(full.data, noIce.data, i, i) && same(full.data, noCur.data, i, i)) onlyIce++;
  }
  if (!(onlyCur > 0)) fail('выключение течений не даёт своего кадра');
  if (!(onlyIce > 1000)) fail('выключение льда не даёт своего кадра');
  // обе галочки вместе гасят и то, и другое
  let bothDiff = 0;
  for (let i = 0; i < full.data.length; i += 4) if (!same(full.data, bothOff.data, i, i)) bothDiff++;
  if (!(bothDiff >= onlyCur + onlyIce)) fail('вместе гасится меньше, чем по отдельности');

  // 5. линия экватора — подсказка редактора: гасится видимостью и не рвётся
  let eqPx = 0;
  let eqRestored = 0;
  doc.setVisibility({ ...doc.visibility, equator: false });
  const noEq = render(0, W, H);
  doc.setVisibility({ ...doc.visibility, equator: true });
  const eqBack = render(0, W, H);
  for (let i = 0; i < full.data.length; i += 4) {
    if (!same(full.data, noEq.data, i, i)) eqPx++;
    if (!same(full.data, eqBack.data, i, i)) eqRestored++;
  }
  if (!(eqPx > 100)) fail('линия экватора не гасится: ' + eqPx + ' px');
  if (eqRestored) fail('после возврата экватора кадр не совпал: ' + eqRestored + ' px');

  console.log(JSON.stringify({
    ok: fails.length === 0,
    fails,
    seamDiff: diff,
    arrowsPx: arrows,
    onLand,
    icePx,
    polarPx,
    onlyCur,
    onlyIce,
    eqPx
  }, null, 2));
  process.exit(fails.length ? 1 : 0);
})();
