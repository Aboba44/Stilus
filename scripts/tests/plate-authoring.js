'use strict';

const assert = require('node:assert/strict');
require('./rift-valleys');
const { WorldGen, PlateGeom: geom, Tectonics } = window.AF;

async function run(seed) {
  const w = 800, h = 480;
  const plateData = [100, 300, 500, 700].map((x, i) =>
    ({ id: 'p' + i, x, y: 240, vx: i % 2 ? 1 : -1, vy: 0, c: 0 }));
  const opts = { w, h, seed, plates: 4, plateData, rivers: 0, islands: 1 };
  const plain = await WorldGen.generate(opts);
  assert(plain.hotspots.length > 1);
  const empty = await WorldGen.generate({ ...opts, hotspotData: [] });
  assert.deepEqual(empty.hotspots, []);
  assert.deepEqual(empty.params.crust, plain.params.crust);
  const key = geom.boundaryKey(plateData, 1, 2);
  const boundaryOverrides = { [key]: 0.85 };
  const handShapes = [{ x: 400, y: 240, r: 140, continental: true },
    { x: 438, y: 240, r: 34, continental: false }];
  const hotspotData = [{ x: 60, y: 180, strength: 1.65, source: 'hotspot/test' }];
  const params = { ...opts, crust: { handShapes, boundaryOverrides }, hotspotData };
  const edited = await WorldGen.generate(params);
  const { crust } = edited.params;
  assert.deepEqual(crust, WorldGen.planCrust(params));
  assert.deepEqual(WorldGen.planTectonics(params).hotspots, edited.hotspots);
  assert.deepEqual(crust.handShapes, handShapes);
  assert.deepEqual(crust.boundaryOverrides, boundaryOverrides);
  assert.equal(geom.continentalCrust(crust, 380, 240), true);
  assert.equal(geom.continentalCrust(crust, 438, 240), false);
  assert.equal(edited.hotspots.length, 1);
  assert.equal(edited.hotspots[0].strength, 1.65);
  assert(edited.hotspots[0].centers.length);
  const line = (overrides, plates = plateData, version = 2) => {
    const cells = geom.cells(plates, w, h, seed, version, overrides);
    return geom.sharedEdge(cells[1], cells[2]).pts;
  };
  const base = line(), moved = line(boundaryOverrides);
  assert.deepEqual(line({ [key]: 0 }), base);
  assert.deepEqual(line(boundaryOverrides, plateData, 1), line(undefined, plateData, 1));
  assert.deepEqual(moved[0], base[0]);
  assert.deepEqual(moved.at(-1), base.at(-1));
  assert(moved.some(([x], i) => x > base[i][0] + 1));
  const [x, y] = moved.find(([x]) => x > 401);
  const near = WorldGen.planTectonics({ ...params, hotspotData: [{ x: (400 + x) / 2, y, strength: 1 }] });
  assert.equal(near.hotspots[0].host, 1, 'Точка между прямой и изогнутой границей принадлежит левой плите');
  assert.deepEqual(line(boundaryOverrides, plateData.map((p, i) => ({ ...p, id: i }))), base);
  const layer = Tectonics.geology(edited.plates, w, h, seed, edited.hotspots, false, 6, [], {}, crust);
  assert(layer.volcanoes.some(v => v.source === 'hotspot/test'));
  const zones = layer.zones.filter(z => z.a === 1 && z.b === 2);
  assert(zones.some(z => z.crustA && !z.crustB));
  assert(zones.every(z => moved.some(([x, y]) => x === z.from[0] && y === z.from[1])));
  const again = await WorldGen.generate(JSON.parse(JSON.stringify({ ...opts, ...edited.params,
    plateData: edited.plates, hotspotData: edited.hotspots })));
  assert.deepEqual(again.params.crust, crust);
  assert.deepEqual(again.hotspots, edited.hotspots);
  assert(edited.mask.every((v, i) => again.mask[i] === v));
  console.log('seed', seed, '— проверены граница, участки коры, горячие точки и восстановление мира');
}

(async () => {
  for (const seed of [457, 772, 911]) await run(seed);
})().catch(err => { console.error(err); process.exitCode = 1; });
