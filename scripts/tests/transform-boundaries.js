'use strict';

const assert = require('node:assert/strict');
const { fixture } = require('./rift-valleys');
const { WorldGen, PlateGeom, Tectonics, Hydro } = window.AF;

const left = { x: 170, y: 240, id: 'west', vx: 0, vy: 1, continental: false };
const right = { x: 550, y: 240, id: 'east', vx: 0, vy: -1, continental: true };
const section = (vx, version = 6) =>
  PlateGeom.segment({ ...left, vx }, right, 0, 1, 360, 240, 0, 1, 457, version);
assert.equal(section(0).motion, 'slide');
assert.equal(section(0.2).upper, null);
assert.equal(section(0.2, 5).upper, 1);
assert.equal(section(-0.2).deformation, 0);
assert.equal(section(1.5).upper, 1);
assert.equal(section(1.5).motion, 'converge');

async function check(seed) {
  const opts = { ...fixture(), plates: [left, right], seed, tectonicVersion: 6 };
  const relief = Tectonics.build(opts);
  const layer = Tectonics.geology(opts.plates, opts.w, opts.h, seed, [], false, 6);
  assert(layer.zones.length && layer.zones.every(z => z.motion === 'slide' && z.sinking === null));
  assert.equal(layer.volcanoes.length, 0);
  assert.equal(relief.belts.length, 0);
  assert.equal(relief.riftDepth, null);
  assert(relief.transformDepth.some(d => d > 0));
  assert(relief.uplift.some(d => d > 0));
  const terrain = Hydro.terrain(opts);
  const flat = Hydro.terrain({ ...opts, tectonics: 0 });
  assert(terrain.elev.some((v, i) => relief.transformDepth[i] && v < flat.elev[i]));
  const sliding = [100, 300, 500, 700].map((x, i) => ({ x, y: 240, vx: 0, vy: i % 2 ? 1 : -1, c: 0 }));
  const slidingWorld = await WorldGen.generate({ w: 800, h: 480, seed, plates: 4, plateData: sliding, rivers: 0, islands: 1 });
  assert.deepEqual(slidingWorld.stats.bounds, { rifts: 0, collisions: 0, arcs: 0, ridges: 0 });
  const old = await WorldGen.generate({ w: 800, h: 480, seed, plates: 4, plateData: sliding, rivers: 0, tectonicVersion: 5 });
  assert.equal(old.params.tectonicVersion, 5);
  assert.equal(old.params.crust.oceanUpper, undefined);
  const oldLayer = Tectonics.geology(old.plates, 800, 480, seed, [], false, 5, [], {}, old.params.crust);
  assert(oldLayer.zones.some(z => z.motion === 'slide' && z.sinking !== null));

  for (const upper of [1, 2]) {
    // Ускоряем спрединг слева, затем справа. Меняться должна только
    // полярность центрального контакта при том же сближении.
    const velocities = [upper === 1 ? -1 : 0, 1, -1, upper === 2 ? 1 : 0];
    const plateData = velocities.map((vx, i) => ({ x: 100 + i * 200, y: 240, vx, vy: 0, c: 0 }));
    const params = { w: 800, h: 480, seed, plates: 4, plateData, rivers: 0, islands: 1, debug: true };
    const world = await WorldGen.generate(params);
    const { crust, tectonicVersion } = world.params;
    assert.equal(tectonicVersion, 6);
    assert.equal(crust.oceanUpper['1/2'], upper);
    assert.deepEqual(crust, WorldGen.planCrust(params));
    const saved = JSON.parse(JSON.stringify(crust));
    const geo = Tectonics.geology(world.plates, 800, 480, seed, [], false, 6, [], {}, saved);
    const central = geo.zones.filter(z => z.a === 1 && z.b === 2 && z.motion === 'converge');
    assert(central.length && central.every(z => z.sinking === 3 - upper));
    const arcs = geo.volcanoes.filter(v => v.source.startsWith('arc/1/2/'));
    assert(arcs.length && arcs.every(v => v.upper === upper));
    const build = () => Tectonics.build({ ...params, plates: world.plates, tectonicVersion, crust: saved });
    const first = build();
    assert(first.belts.some(b => b.type === 'oceanic'));
    // Сравниваем координаты с изогнутой границей при той же ординате.
    const cells = PlateGeom.cells(world.plates, 800, 480, seed, crust.boundaryVersion);
    const line = PlateGeom.sharedEdge(cells[1], cells[2]).pts;
    function onUpperSide(x, y) {
      for (let k = 1; k < line.length; k++) {
        const [ax, ay] = line[k - 1], [bx, by] = line[k];
        if (y < Math.min(ay, by) || y > Math.max(ay, by)) continue;
        const boundaryX = ax + (bx - ax) * (y - ay) / (by - ay);
        return upper === 1 ? x < boundaryX : x > boundaryX;
      }
      return false;
    }
    assert(world.stats.arcSites.length && world.stats.arcSites.every(p => p.upper === upper && onUpperSide(p.x, p.y)));
    assert(arcs.every(p => onUpperSide(p.x, p.y)));
    const crest = first.belts.flatMap(b => b.pts).filter(([, y]) => y > 5 && y < 475);
    assert(crest.length && crest.every(([x, y]) => onUpperSide(x, y)));
    assert.deepEqual(build().uplift, first.uplift);
    assert.deepEqual((await WorldGen.generate(params)).mask, world.mask);
  }
  console.log(seed, 'сдвиг, впадины, смена полярности и повторяемость проверены');
}

(async () => {
  for (const seed of [457, 771, 4242]) await check(seed);
})();
