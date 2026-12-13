'use strict';

const assert = require('node:assert/strict');
global.window = {};
global.document = { createElement: () => ({ getContext: () => ({}) }) };
for (const name of ['appearance', 'mapdoc', 'worldgen', 'tectonics', 'ocean-flow', 'hydro']) {
  require('../../src/js/' + name);
}
const { MapDoc, PRESETS, Hydro, WorldGen, Tectonics } = window.AF;
const w = 800, h = 480;
const mask = new Uint8Array(w * h);
for (let y = 100; y < 380; y++) {
  mask.fill(255, y * w + 30, y * w + 180);
  if (y >= 200 && y < 240) mask.fill(0, y * w + 80, y * w + 120);
}
function worldFor(seed, vx, vy = 0) {
  return {
    seed, mask, params: { tectonicVersion: 6, tectonics: 1, bathymetryVersion: 1 },
    plates: [{ x: 200, y: 240, vx, vy, c: 0 }, { x: 600, y: 240, vx: -vx, vy: -vy, c: 0 }]
  };
}
for (const seed of [457, 771, 4242]) {
  const convergent = worldFor(seed, 1);
  const divergent = worldFor(seed, -1);
  const baseline = Hydro.bathymetry(mask, w, h, worldFor(seed, 0));
  const trench = Hydro.bathymetry(mask, w, h, convergent);
  const ridge = Hydro.bathymetry(mask, w, h, divergent);
  assert.deepEqual(Hydro.bathymetry(mask, w, h, worldFor(seed, 0, 1)), baseline);
  assert.deepEqual(Hydro.bathymetry(mask, w, h, convergent), trench);
  const { gw, cell } = trench;
  const zones = Tectonics.geology(convergent.plates, w, h, seed, [], false, 6).zones;
  let samples = 0;
  for (const z of zones) {
    if (z.sinking == null || Math.abs(z.nx) < 0.95) continue;
    const x = (z.from[0] + z.to[0]) / 2, y = (z.from[1] + z.to[1]) / 2;
    const at = offset => Math.floor(y / cell) * gw + Math.floor((x + offset) / cell);
    const side = z.sinking === 0 ? -1 : 1;
    const deep = at(side * 5);
    assert(trench.data[deep] > baseline.data[deep] + 2000);
    assert(trench.data[deep] > trench.data[at(-side * 5)] + 1500);
    assert(ridge.data[at(0)] < baseline.data[at(0)] - 2000);
    samples++;
  }
  assert(samples > 10);
  const doc = new MapDoc(w, h, PRESETS[0]);
  doc.applyWorld(convergent);
  assert.equal(doc.oceanDepthAt(50, 220), 0);
  assert.equal(doc.oceanDepthAt(95, 220), 0);
  assert(doc.oceanDepthAt(182, 220) < doc.oceanDepthAt(260, 220));
  assert.equal(doc.oceanDepthAt(799, 479), trench.data.at(-1));
  const old = worldFor(seed, 1);
  delete old.params.bathymetryVersion;
  doc.applyWorld(old);
  assert.equal(doc.oceanDepths(), null);
  console.log(seed, samples, 'сечений, суша, озеро, шельф, сдвиг и старая карта');
}

(async () => {
  const world = await WorldGen.generate({ w, h, seed: 771, rivers: 0 });
  assert.equal(world.params.bathymetryVersion, 1);
  const doc = new MapDoc(w, h, PRESETS[0]);
  doc.applyWorld(world);
  doc.setVisibility({ heights: true, climate: true });
  const render = (x, y, width, height) => {
    const img = { data: new Uint8ClampedArray(width * height * 4), width, height };
    doc.renderInto(img, width, height, x, y, 1);
    return img.data;
  };
  const full = render(0, 0, w, h);
  const tile = render(300, 100, 144, 144);
  for (let y = 0; y < 144; y++) {
    const start = ((y + 100) * w + 300) * 4;
    assert.deepEqual(tile.subarray(y * 576, (y + 1) * 576), full.subarray(start, start + 576));
  }
  const saved = JSON.parse(JSON.stringify(doc.world));
  const depth = doc.oceanDepths();
  doc.applyWorld({ ...saved, mask: world.mask });
  assert.deepEqual(doc.oceanDepths(), depth);
  doc.setVisibility({ heights: false });
  const normal = render(0, 0, w, h);
  assert(normal.some((v, i) => v !== full[i]));
  console.log('Сетка после открытия, тайл и переключение вида проверены');
})();
