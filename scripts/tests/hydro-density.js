'use strict';

// Стартовый лист «Скопления». На этом seed раньше получалось 1181 русло и ноль озёр.
const assert = require('node:assert/strict');
global.window = {};
for (const name of ['appearance', 'mapdoc', 'worldgen', 'worldtypes', 'tectonics', 'climate', 'hydro']) {
  require('../../src/js/' + name + '.js');
}
const { WorldGen, WorldTypePresets, Hydro } = window.AF;
const g = WorldTypePresets.GEN_DEFAULTS;
const w = 3000, h = 2000, seed = 7;

(async () => {
  const world = await WorldGen.generate({
    w, h, seed, worldType: g.type, landShare: g.land / 100,
    clusters: g.clusters, continents: g.continents, continentsMode: 'total',
    plates: g.plates, islands: g.islands / 100, coast: g.coast / 100, rivers: 0,
    islandFragment: g.islandFragment / 100, islandElongation: g.islandElongation / 100,
    profile: { massDecay: g.massDecay / 100, mainSize: g.mainSize / 100,
      islandGain: g.islandGain / 100, islandShare: g.islandShare / 100, islandSize: g.islandSize / 100 }
  });
  function water(rivers) {
    return Hydro.build({
      w, h, seed, mask: world.mask, rivers, widthKm: g.widthKm,
      carveLakes: true, cleanSourceLakes: true, lakeMinShare: Hydro.lakeMinShareFrom(g.lakes),
      tectonics: world.params.tectonics, plates: world.plates, hotspots: world.hotspots,
      climate: { v: 2, equator: g.climateEq / 100, heat: g.climateHeat, wet: g.climateWet / 100, band: g.climateBand / 100 }
    });
  }
  const normal = water(g.rivers / 100);
  const sparse = water(0.1);
  const dense = water(1);
  const count = normal.rivers.length;
  console.log({ sparse: sparse.rivers.length, normal: count, dense: dense.rivers.length, lakes: normal._lakes.length });
  assert.ok(count > 100 && count < 550, 'плотность по умолчанию на контрольном листе');
  assert.ok(sparse.rivers.length < 0.75 * count && dense.rivers.length > 1.5 * count,
    'ползунок заметно меняет густоту сети в обе стороны');
  assert.ok(normal.stats.lakesCarved > 0 && normal._lakes.length > 0, 'впадины дали озёра');
  for (const lake of normal._lakes) {
    assert.ok(normal.rivers.some(r => r.headLake === lake.id || (r.mouth.type === 'lake' && r.mouth.id === lake.id)),
      'озеро связано с рекой');
  }
  // На этом рельефе есть и побережье, и внутренние поймы. Проверяем готовые
  // контуры. В сетке воды метка 1 означает море, остальные водоёмы — озёра.
  function nearSea([x, y]) {
    const gx = Math.floor(x / normal.cell), gy = Math.floor(y / normal.cell);
    const radius = Math.ceil(40 / normal.cell);
    for (let j = Math.max(0, gy - radius); j <= Math.min(normal.gh - 1, gy + radius); j++) {
      for (let i = Math.max(0, gx - radius); i <= Math.min(normal.gw - 1, gx + radius); i++) {
        if (normal._water[j * normal.gw + i] === 1 && Math.hypot(i - gx, j - gy) * normal.cell <= 40) return true;
      }
    }
    return false;
  }
  const inland = normal.marshes.filter(m => !m.pts.some(nearSea)).length;
  assert.ok(inland > 0 && inland < normal.marshes.length, 'болота есть в глубине материка и на берегу');
})().catch(err => { console.error(err); process.exitCode = 1; });
