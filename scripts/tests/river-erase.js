'use strict';

const assert = require('node:assert/strict');

global.window = {};
require('../../src/js/hydro.js');
require('../../src/js/appearance.js');
require('../../src/js/mapdoc.js');
const { Hydro, MapDoc, PRESETS } = window.AF;
const river = (id, pts, extra) => ({ id, pts, w: 4, order: 2, source: 'gen', mouth: { type: 'sea' }, ...extra });
const tributary = (id, x, node) => river(id, [[x - 25, 40], [x, 0]], {
  mouth: { type: 'junction', parent: 1, at: x / 100, node },
  jn: [node]
});

const hydro = {
  rivers: [
    river(1, [[0, 0], [100, 0]], { w: [2, 12], wM: [500, 1500], headLake: 8 }),
    tributary(2, 20, 1),
    tributary(3, 80, 2),
    tributary(4, 50, 3),
    river(5, [[200, 0], [210, 0]])
  ],
  nodes: [{ id: 1, x: 20, y: 0 }, { id: 2, x: 80, y: 0 }, { id: 3, x: 50, y: 0 }]
};
assert.equal(Hydro.validate(hydro).ok, true);
const before = structuredClone(hydro);
assert.equal(Hydro.eraseRivers(hydro, [[50, -50]], 5), null);

const cut = Hydro.eraseRivers(hydro, [[50, 0]], 10);
const up = cut.rivers.find((r) => r.id === 6);
const down = cut.rivers.find((r) => r.id === 1);
assert.deepEqual(up.pts, [[0, 0], [40, 0]]);
assert.deepEqual(down.pts, [[60, 0], [100, 0]]);
assert.deepEqual(up.w, [2, 6]);
assert.deepEqual(down.wM, [1100, 1500]);
assert.equal(up.headLake, 8);
assert.equal(up.mouth.cut, true);
assert.equal(down.headLake, undefined);
assert.equal(down.headCut, true);
assert.equal(down.mouth.type, 'sea');
assert.equal(down.source, 'hand');
assert.equal(up.source, 'hand');
assert.deepEqual(cut.rivers.find((r) => r.id === 2).mouth, { type: 'junction', parent: 6, at: 0.5, node: 1 });
assert.deepEqual(cut.rivers.find((r) => r.id === 3).mouth, { type: 'junction', parent: 1, at: 0.5, node: 2 });
assert.equal(cut.rivers.find((r) => r.id === 4).mouth.cut, true);
assert.equal(cut.rivers.find((r) => r.id === 5), hydro.rivers[4]);
assert.equal(Hydro.validate({ ...hydro, rivers: cut.rivers }).ok, true);
assert.deepEqual(hydro, before);

const parallel = { rivers: [0, 50, 100].map((y, i) => river(i, [[0, y], [100, y]])) };
const stroke = Hydro.eraseRivers(parallel, [[50, -30], [50, 130]], 5);
assert.equal(stroke.rivers.length, 6);
for (const r of stroke.rivers) {
  assert.ok(r.pts.every(([x]) => x <= 45 || x >= 55), JSON.stringify(r.pts));
}
const all = Hydro.eraseRivers({ rivers: [hydro.rivers[4]] }, [[205, 0]], 8);
assert.deepEqual(all.rivers, []);

const withNodeNearCut = { rivers: [river(1, [[0, 0], [39.99, 0], [60.01, 0], [100, 0]])] };
const near = Hydro.eraseRivers(withNodeNearCut, [[50, 0]], 10);
assert.deepEqual(near.rivers.map((r) => r.pts), [up.pts, down.pts]);
assert.equal(Hydro.validate(near).ok, true);

// Узкий срез широкого русла должен быть виден, даже если у края много точек.
const size = 192;
const doc = new MapDoc(size, size, PRESETS[0]);
doc.applyWorld({ seed: 7, params: {}, mask: new Uint8Array(size * size).fill(255) });
doc.rebuildSdfAll();
function render(rivers) {
  doc.setHydro({ rivers });
  const img = { width: size, height: size, data: new Uint8ClampedArray(size * size * 4) };
  doc.renderInto(img, size, size, 0, 0, 1, 1);
  return (x, y) => img.data.subarray((y * size + x) * 4, (y * size + x) * 4 + 3);
}
for (const routeFinal of [false, true]) {
  const wide = river(1, Array.from({ length: 61 }, (_, i) => [36 + i * 2, 96]), { w: 48, routeFinal });
  const base = render([]);
  const erased = render(Hydro.eraseRivers({ rivers: [wide] }, [[96, 96]], 5).rivers);
  assert.deepEqual(erased(96, 96), base(96, 96), 'Широкие края перекрыли вырезанный промежуток');
  assert.notDeepEqual(erased(70, 96), base(70, 96), 'Верхняя часть русла пропала');
  assert.notDeepEqual(erased(122, 96), base(122, 96), 'Нижняя часть русла пропала');
}

console.log('Ластик рек: разрез, непрерывный мазок, ширины, устья, притоки и отрисовка — OK');
