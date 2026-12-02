'use strict';

/**
 * Реки существуют только на суше: слой гидросети не должен менять ни одного
 * пикселя моря. Озеро и море — это вода в маске, её рисует сама вода; линия
 * реки поверх воды означала бы «реку в океане».
 *
 * Проверка сравнивает два кадра одной и той же карты: с видимыми реками и с
 * выключенным слоем «Реки». На суше кадры обязаны отличаться (река рисуется),
 * на воде — совпадать побитово. Так тест не зависит от палитры и не пытается
 * угадать цвет русла.
 *
 * Сцена нарочно содержит три русла: целиком на суше, целиком в море и
 * пересекающее берег. До исправления два последних оставляли след на воде.
 *
 * Вторая половина проверки — данные: затопленная сгенерированная река должна
 * исчезнуть, а не просто спрятаться. Иначе она снова проявится, когда поверх
 * воды нарисуют сушу (сцена «проявление на новой суше»).
 *
 * Запуск: node scripts/tests/rivers-land.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..', '..');

global.window = {};
global.document = { createElement: () => ({ width: 0, height: 0, getContext: () => null }) };
for (const file of ['appearance.js', 'mapdoc.js', 'hydro.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(root, 'src', 'js', file), 'utf8'), { filename: file });
}
const { MapDoc, PRESETS, Hydro } = global.window.AF;

const W = 400;
const H = 300;
const COAST = 200; // левее — суша, правее — море

// Русло: прямая с запасом по длине, чтобы порог «8 экранных px» не выкинул.
function river(y, x0, x1) {
  const pts = [];
  for (let x = x0; x <= x1; x += 8) pts.push([x, y]);
  return {
    id: pts.length,
    pts,
    w: 6,
    order: 2,
    kind: 'river',
    mouth: { type: 'sea', id: null },
    source: 'hand'
  };
}

const doc = new MapDoc(W, H, PRESETS[0]);
doc.seed = 20261202;
const mask = new Uint8Array(W * H);
for (let y = 0; y < H; y++) {
  for (let x = 0; x < COAST; x++) mask[y * W + x] = 255;
}
doc.setMask(mask);
doc.setHydro({
  visible: true,
  cell: 8,
  gw: Math.ceil(W / 8),
  gh: Math.ceil(H / 8),
  rivers: [
    river(80, 40, 160),    // вся на суше
    river(160, 240, 350),  // вся в море
    river(240, 150, 260)   // пересекает берег
  ],
  marshes: []
});
doc.rebuildSdfAll();

function render(riversOn) {
  doc.visibility.rivers = riversOn;
  const img = { width: W, height: H, data: new Uint8ClampedArray(W * H * 4) };
  doc.renderInto(img, W, H, 0, 0, 1);
  return img.data;
}

const withRivers = render(true).slice();
const noRivers = render(false).slice();

let seaDiff = 0;
let landDiff = 0;
let firstSea = null;
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const p = (y * W + x) << 2;
    const diff = withRivers[p] !== noRivers[p] ||
      withRivers[p + 1] !== noRivers[p + 1] ||
      withRivers[p + 2] !== noRivers[p + 2];
    if (!diff) continue;
    if (mask[y * W + x] > 127) landDiff++;
    else {
      seaDiff++;
      if (!firstSea) firstSea = [x, y];
    }
  }
}

const fails = [];
if (seaDiff) fails.push(`реки нарисованы в воде: ${seaDiff} px (например ${firstSea})`);
if (!landDiff) fails.push('реки не нарисованы на суше');

// ---------------------------------------------------------------- данные
// Скрыть реку на воде мало: она остаётся в данных и проявляется, когда поверх
// неё снова нарисуют сушу. Проверяем, что затопленные сгенерированные русла
// действительно убираются, а ручные и нормальные устья — нет.
const wetOf = (m) => (x, y) => {
  const px = Math.max(0, Math.min(W - 1, Math.round(x)));
  const py = Math.max(0, Math.min(H - 1, Math.round(y)));
  return m[py * W + px] < 128;
};
function hydroWith(rivers) {
  return { rivers, marshes: [] };
}
function mkRiver(y, x0, x1, source) {
  const r = river(y, x0, x1);
  r.source = source || 'gen';
  return r;
}

const afterMouthLand = mask.slice();
for (let y = 0; y < H; y++) for (let x = 204; x < W; x++) afterMouthLand[y * W + x] = 255;

function mouthRiver(y) {
  const r = mkRiver(y, 40, 192, 'gen');
  r.pts.push([208, y]); // единственная водная точка — устье
  return r;
}

const h = hydroWith([
  mkRiver(40, 40, 160, 'hand'),         // ручная на суше — остаётся
  mkRiver(60, 40, 160, 'gen'),          // вся на суше
  mkRiver(100, 240, 350, 'gen'),        // вся в море
  mkRiver(140, 150, 260, 'gen'),        // пересекает берег
  mkRiver(180, 240, 350, 'hand'),       // ручная, вся в море
  mouthRiver(220),                      // нормальное устье в воде
  mouthRiver(260)                       // устье стало сушей (вода была до правки)
]);
const [rHandLand, rLand, rSea, rCross, rHand, rMouth, rMouthLost] = h.rivers;
const mouthBefore = rMouth.pts.length;
const mouthLostBefore = rMouthLost.pts.length;
const crossBefore = rCross.pts.length;

const beforeLand = mask; // до правки: вода везде правее берега
Hydro.pruneSubmerged(h, wetOf(beforeLand), wetOf(mask));
// Отдельно случай «устье стало сушей»: до правки там была вода, после — суша.
Hydro.pruneSubmerged(hydroWith([rMouthLost]), wetOf(beforeLand), wetOf(afterMouthLand));

const prune = {
  landKept: rLand.pts.length === 16,
  handLandKept: h.rivers.includes(rHandLand),
  seaDropped: !h.rivers.includes(rSea),
  handDropped: !h.rivers.includes(rHand),
  crossKept: h.rivers.includes(rCross) && rCross.pts.length === crossBefore,
  mouthKept: rMouth.pts.length === mouthBefore,
  mouthLostKept: rMouthLost.pts.length === mouthLostBefore
};
if (!prune.landKept) fails.push('река на суше обрезана зря');
if (!prune.handLandKept) fails.push('ручная река на суше удалена зря');
if (!prune.seaDropped) fails.push('затопленная сгенерированная река осталась в данных');
if (!prune.handDropped) fails.push('полностью затопленная ручная река осталась в данных');
if (!prune.crossKept) fails.push('частично затопленная река обрезана — на суше остался обрубок');
if (!prune.mouthKept) fails.push('нормальное устье в воде обрезано зря');
if (!prune.mouthLostKept) fails.push('река, чьё устье стало сушей, обрезана зря');

// ---------------------------------------------------- проявление на новой суше
// Рисуем сушу поверх морской части русла и смотрим, появится ли река на ней.
function landOverSeaFixture() {
  const d = new MapDoc(W, H, PRESETS[0]);
  d.seed = 20261202;
  const m = mask.slice();
  d.setMask(m);
  const r = mkRiver(140, 220, 320, 'gen');
  d.setHydro({ visible: true, cell: 8, gw: 50, gh: 38, rivers: [r], marshes: [] });
  d.rebuildSdfAll();
  return { doc: d, mask: m };
}
function landDiffNow(d) {
  const shot = (on) => {
    d.visibility.rivers = on;
    const img = { width: W, height: H, data: new Uint8ClampedArray(W * H * 4) };
    d.renderInto(img, W, H, 0, 0, 1);
    return img.data;
  };
  const a = shot(true).slice();
  const b = shot(false).slice();
  d.visibility.rivers = true;
  let onNewLand = 0;
  for (let i = 0; i < a.length; i += 4) {
    if (a[i] === b[i] && a[i + 1] === b[i + 1] && a[i + 2] === b[i + 2]) continue;
    const px = (i / 4) % W;
    const py = ((i / 4) / W) | 0;
    // Пиксель был водой до правки и стал сушей: именно здесь баг проявлял реку.
    if (mask[py * W + px] < 128 && d.mask[py * W + px] > 127) onNewLand++;
  }
  return onNewLand;
}

// Без чистки данных река проступает на нарисованной суше — это и есть баг.
const f1 = landOverSeaFixture();
const rect1 = f1.doc.paintSegment(210, 140, 250, 140, { radius: 30, strength: 1, softness: 0, mode: 'land' });
f1.doc.updateSdf(rect1.x0, rect1.y0, rect1.x1, rect1.y1);
const beforePrune = landDiffNow(f1.doc);
// С чисткой (как в приложении: маска уже новая, before — старая).
const f3 = landOverSeaFixture();
const rect3 = f3.doc.paintSegment(210, 140, 250, 140, { radius: 30, strength: 1, softness: 0, mode: 'land' });
f3.doc.updateSdf(rect3.x0, rect3.y0, rect3.x1, rect3.y1);
Hydro.pruneSubmerged(f3.doc.hydro, wetOf(mask), wetOf(f3.doc.mask));
const afterPrune = landDiffNow(f3.doc);

if (!(beforePrune > 0)) fails.push('подготовка не воспроизвела проявление реки на новой суше');
if (afterPrune !== 0) fails.push(`после чистки река всё ещё проступает на новой суше: ${afterPrune} px`);

console.log(JSON.stringify({
  ok: !fails.length,
  seaDiff,
  landDiff,
  prune,
  resurrection: { beforePrune, afterPrune },
  fails
}, null, 2));
if (fails.length) process.exit(1);
