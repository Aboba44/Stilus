'use strict';
const assert = require('node:assert/strict');
const F = require('../../src/js/forests');
const forest = F.read({ id: 'test', version: 1, seed: 42, density: 65, treeSize: 40,
  polygon: [-100, -100, 1700, -100, 1700, 1200, -100, 1200],
  species: [{ rel: 'trees/a.png', w: 256, h: 256 }, { rel: 'trees/b.png', w: 190, h: 256 }] });
const rect = { x0: 0, y0: 0, x1: 1200, y1: 900 };
const first = F.generate(forest, rect);
assert(first.length > 1000);
assert.deepEqual(first, F.generate(forest, rect));
assert.notDeepEqual(first, F.generate({ ...forest, seed: 2 }, rect));
assert.deepEqual(F.generate({ ...forest, density: 0 }, rect), []);
const dense = new Map(F.generate({ ...forest, density: 100 }, rect).map(t => [t.id, t]));
for (const tree of first) assert.deepEqual(tree, dense.get(tree.id));
const split = new Map();
for (let y = 0; y < 900; y += 60) for (let x = 0; x < 1200; x += 256) {
  for (const tree of F.generate(forest, { x0: x, y0: y, x1: Math.min(1200, x + 256), y1: Math.min(900, y + 60) })) split.set(tree.id, tree);
}
assert.deepEqual([...split.values()].sort((a, b) => a.y - b.y || a.x - b.x), first, 'Генерация по блокам отличается от монолита');
const land = { w: 1800, h: 1400, mask: new Uint8Array(1800 * 1400).fill(255),
  hydro: { rivers: [{ pts: [[300, 0], [300, 1400]], w: [40, 40] }] } };
for (let y = 0; y < land.h; y++) land.mask.fill(0, y * land.w, y * land.w + 100);
const trees = F.generate(forest, rect, F.suitableFor(land));
assert(trees.length < first.length);
for (const tree of trees) {
  assert(tree.x >= 100 && Math.abs(tree.x - 300) > 20);
  assert(F.contains(forest.polygon, tree.x, tree.y));
}
land.hydro.rivers[0].pts = [[700, 0], [700, 1400]];
F.invalidateWater();
assert(!F.suitableFor(land)(700, 100));
assert(F.suitableFor(land)(300, 100));
assert.equal(F.read({ ...forest, version: 2 }), null);
assert.equal(F.read({ ...forest, species: [{ rel: '../escape.png' }] }), null);
assert.equal(F.read({ ...forest, polygon: [0, 0, NaN, 5, 10, 10] }), null);
assert.deepEqual(F.readAll(JSON.parse(JSON.stringify([forest]))), [forest]);
// Точный и грубый доступ к маске чанка используют один мировой адрес.
global.window = { AF: { MapDoc: class { constructor() { this.palette = {}; this.colors = {}; } } } };
require('../../src/js/chunkdoc');
const chunks = new window.AF.ChunkDoc({ w: 2048, h: 2048, levels: 7, provider: {
  readChunk: (cx, cy, level) => {
    const n = 1024 / 2 ** level, mask = new Uint8Array(n * n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) mask[y * n + x] = (x + y + 17 * cx + 31 * cy) % 256;
    return mask;
  }
} });
for (let level = 0; level < 7; level++) {
  const x = 1345, y = 1789, scale = 2 ** level;
  assert.equal(chunks.sample(x, y, level), (Math.floor((x - 1024) / scale) + Math.floor((y - 1024) / scale) + 48) % 256);
}
assert.equal(chunks.sample(1345, 1789), chunks.sample(1345, 1789, 0));
// Площадь мира не влияет на число кандидатов одного окна; дальний зум ограничен LOD.
const world = { ...forest, polygon: [0, 0, 32768, 0, 32768, 32768, 0, 32768] };
const start = performance.now();
const distant = F.generate(world, { x0: 0, y0: 0, x1: 32768, y1: 32768 }, () => true, 128);
assert(distant.length < 1000);
console.log(JSON.stringify({ ok: true, trees: first.length, waterChecked: trees.length, distant: distant.length,
  distantMs: Math.round(performance.now() - start), checks: 'seed, density, borders, water, serialization, validation, LOD' }));
