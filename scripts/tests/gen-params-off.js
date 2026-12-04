'use strict';

/** islands=0 и coast=0: выключается ли слой на самом деле. */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..', '..');
global.window = {};
global.document = { createElement: () => ({ width: 0, height: 0, getContext: () => null }) };
for (const file of ['appearance.js', 'mapdoc.js', 'worldgen.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(root, 'src', 'js', file), 'utf8'), { filename: file });
}
const { WorldGen } = global.window.AF;

const W = 800, H = 560;

const base = (over) => Object.assign({
  w: W, h: H, seed: 20261205, landShare: 0.22, worldType: 'clusters',
  clusters: 3, continents: 5, plates: 12, islands: 0.55,
  islandFragment: 0.55, islandElongation: 0.5, coast: 0.65, rivers: 0,
  profile: { massDecay: 0.75, mainSize: 1, islandGain: 1, islandShare: 0.12, islandSize: 1.45 }
}, over);

(async () => {
  for (const over of [
    { islands: 0, coast: 0.65 },
    { islands: 0, coast: 0 },
    { islands: 0.55, coast: 0 },
    { islands: 0.55, coast: 0.65 },
    { islands: 0.55, coast: 1 },
    { islands: 1, coast: 0.65 },
    { islands: 0.55, coast: 0.65, profile: { massDecay: 0.75, mainSize: 1, islandGain: 0, islandShare: 0.12, islandSize: 1.45 } }
  ]) {
    const world = await WorldGen.generate(base(over), () => {});
    const s = world.stats;
    console.log(`islands=${over.islands} coast=${over.coast} islandGain=${over.profile ? over.profile.islandGain : 1}`
      + ` -> islandSites=${s.islandSites} islandCapsules=${s.islandCapsules} capsules=${s.capsules}`
      + ` islandBudget=${s.islandBudget} islandScale=${s.islandScale} land=${s.land.toFixed(3)}`);
  }
})();
