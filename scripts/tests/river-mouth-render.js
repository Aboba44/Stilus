'use strict';

// Устье должно оставаться видимым на берегу при растеризации и в тайле.
const assert = require('node:assert/strict');
const path = require('node:path');
global.window = {};
require(path.resolve(__dirname, '../../src/js/appearance.js'));
require(path.resolve(__dirname, '../../src/js/mapdoc.js'));
const { MapDoc, PRESETS } = window.AF;
const W = 192, H = 128, SHORE = 96;
const mask = new Uint8Array(W * H);
for (let y = 0; y < H; y++) mask.fill(255, y * W, y * W + SHORE);
const doc = new MapDoc(W, H, PRESETS[0]);
doc.applyWorld({ seed: 7, params: {}, mask });
doc.rebuildSdfAll();

function render(stride, river) {
  doc.setHydro({ rivers: river ? [river] : [] });
  const width = 48, height = 20;
  const x0 = SHORE - 24 * stride, y0 = 64 - 10 * stride;
  const img = { width, height, data: new Uint8ClampedArray(width * height * 4) };
  doc.renderInto(img, width, height, x0, y0, stride, stride);
  return img;
}

const river = { id: 1, pts: [[30, 64], [64, 64], [98, 64]], w: [3, 3, 3], order: 6,
  source: 'gen', routeFinal: true, mouth: { type: 'sea' } };
for (const stride of [0.25, 0.5, 1, 2]) {
  const base = render(stride);
  const current = render(stride, river);
  const legacy = render(stride, { ...river, routeFinal: false });
  const delta = (a, b, x, y) => {
    const i = (y * a.width + x) * 4;
    return Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]);
  };
  for (const x of [22, 23, 24]) assert.ok(delta(current, base, x, 10) > 5, `щель у берега: stride=${stride}, x=${x}`);
  assert.equal(delta(legacy, base, 24, 10), 0, `старая карта изменилась при stride=${stride}`);
  assert.equal(delta(current, base, Math.max(32, Math.ceil(24 + 5 / stride)), 10), 0,
    `русло вылезло в море при stride=${stride}`);
}

// Даже в мире с большим числом км на пиксель короткий приток виден вместе
// со стволом. Сравниваем пиксели русла, без выделения и ручек редактора.
const short = { ...river, pts: [[40, 64], [48, 64]], w: [2, 2], order: 2, mouth: { type: 'basin' } };
function renderOverview(rivers, stride, kmPerPx, showRivers = true) {
  doc.setHydro({ rivers, kmPerPx });
  doc.visibility.rivers = showRivers;
  const width = 96 / stride, height = 64 / stride;
  const img = { width, height, data: new Uint8ClampedArray(width * height * 4) };
  doc.renderInto(img, width, height, 0, 32, stride, stride);
  return img.data;
}
const stem = { ...river, pts: [[48, 40], [48, 80]], w: [4, 4] };
const tributary = { ...short, id: 2, order: 1, mouth: { type: 'junction', parent: stem.id } };
for (const [stride, kmPerPx] of [[1, 20], [4, 20], [4, 0], [1, 0.2]]) {
  const base = renderOverview([stem], stride, kmPerPx);
  for (const branch of [tributary, { ...tributary, source: 'hand' },
    { ...tributary, source: undefined, routeFinal: undefined, order: undefined }]) {
    const data = renderOverview([stem, branch], stride, kmPerPx);
    const i = ((32 / stride) * (96 / stride) + Math.floor(41 / stride)) * 4;
    assert.ok(data.subarray(i, i + 3).some((v, k) => Math.abs(v - base[i + k]) > 5),
      `Пропало русло: source=${branch.source}, stride=${stride}, kmPerPx=${kmPerPx}`);
  }
  assert.deepEqual(renderOverview([stem, tributary], stride, kmPerPx, false), renderOverview([], stride, kmPerPx));
}
console.log('Устья и короткие притоки видны на разных масштабах.');
