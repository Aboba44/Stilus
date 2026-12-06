'use strict';

// Один и тот же рельеф в двух режимах осадков: озёра и реки строит настоящий
// Hydro, климатическая заглушка задаёт известный вход для проверки баланса.
const assert = require('node:assert/strict');
global.window = {};
require('../../src/js/appearance.js');
require('../../src/js/mapdoc.js');
require('../../src/js/worldgen.js');
require('../../src/js/hydro.js');
const AF = window.AF;
const w = 2400, h = 1600, seed = 20261127;

function climateAt(lakeRain) {
  return {
    build({ land }) {
      const temp = new Float32Array(land.length).fill(20);
      const precip = Float32Array.from(land, (dry) => dry ? 20 : lakeRain);
      return { temp, precip, precipMean: 20 };
    }
  };
}

(async () => {
  const world = await AF.WorldGen.generate({ w, h, seed, worldType: 'pangaea', landShare: 0.45,
    clusters: 1, continents: 5, plates: 10, islands: 0.35, coast: 0.65, rivers: 0 }, () => {});
  const opts = { mask: world.mask, w, h, seed, rivers: 0.45, carveLakes: true, cleanSourceLakes: true,
    lakeMinShare: 0.00005, climate: true };
  AF.Climate = climateAt(720);
  const dry = AF.Hydro.build(opts);
  AF.Climate = climateAt(1600);
  const wet = AF.Hydro.build(opts);
  const closed = dry._lakes.filter((l) => l.endorheic);
  assert.ok(closed.length > 0, 'сухой бассейн должен дать хотя бы одно бессточное озеро');
  assert.deepEqual(new Set(dry.salt), new Set(closed.flatMap((l) => l.cells)));
  for (const l of closed) {
    assert.equal(l.outlet, -1);
    assert.equal(l.total, 0);
    assert.ok(l.inflow > 0 && l.balance.supply < l.balance.evaporation);
    const other = wet._lakes.find((x) => x.cells[0] === l.cells[0]);
    assert.ok(other && !other.endorheic && other.balance.supply > other.balance.evaporation);
  }
  assert.ok(wet._lakes.some((l) => l.outlet >= 0 && l.total > 0), 'влажный режим должен дать настоящий перелив');
  assert.equal(wet.salt.length, 0);
  console.log(`Бессточных озёр в сухом режиме: ${closed.length}. Во влажном режиме соль исчезает и возникает перелив.`);
})().catch((err) => { console.error(err); process.exitCode = 1; });
