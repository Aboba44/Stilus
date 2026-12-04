'use strict';

/** Почему скопления слипаются: центры скоплений, их радиус и след ядра. */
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

const W = 800, H = 560, minDim = Math.min(W, H);

(async () => {
  for (const [clusters, seed] of [[3, 20261205], [5, 3141592], [5, 20261205], [4, 20261205]]) {
    const world = await WorldGen.generate({
      w: W, h: H, seed, landShare: 0.22, worldType: 'clusters',
      clusters, continents: 5, plates: 12, islands: 0.55,
      islandFragment: 0.55, islandElongation: 0.5, coast: 0.65, rivers: 0,
      profile: { massDecay: 0.75, mainSize: 1, islandGain: 1, islandShare: 0.12, islandSize: 1.45 }
    }, () => {});

    const cont = world.plates.filter((p) => p.c).map((p) => ({ x: p.x, y: p.y }));
    const centers = cont
      .map((p) => ({ p, d: Math.hypot(p.x - W / 2, p.y - H / 2) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, 5)
      .map((o) => ({
        x: Math.min(Math.max(o.p.x, W * 0.18), W * 0.82),
        y: Math.min(Math.max(o.p.y, H * 0.2), H * 0.8),
        moved: Math.hypot(o.p.x - Math.min(Math.max(o.p.x, W * 0.18), W * 0.82),
          o.p.y - Math.min(Math.max(o.p.y, H * 0.2), H * 0.8))
      }));

    // геометрия ядер ровно как в generate()
    const perCluster = 5;
    const n = centers.length * perCluster;
    const sumSqCluster = 1 + 0.4225 + 0.25 + 0.16 + 0.16;
    const norm = Math.sqrt(perCluster / sumSqCluster);
    const R0 = minDim * 0.17 * Math.min(Math.max(Math.sqrt(3 / Math.max(1, n)), 0.32), 1);
    const mainR = R0 * 0.52 * norm;
    const mainLen = R0 * 1.8 * norm;
    const clusterR = minDim * (0.06 + 0.03 * Math.sqrt(perCluster)) * (0.65 + 0.45 * 1);

    console.log(`\nclusters=${clusters} seed=${seed}  nuclei=${n}`);
    console.log(`  R0=${R0.toFixed(1)}  главное ядро: радиус ${mainR.toFixed(1)}, ствол ${mainLen.toFixed(1)}, `
      + `след ~${(mainLen + 2 * mainR).toFixed(0)} px`);
    console.log(`  радиус скопления cl.r ~ ${clusterR.toFixed(0)} px  ->  `
      + `след/радиус = ${((mainLen + 2 * mainR) / 2 / clusterR).toFixed(2)}`);
    console.log('  центры скоплений (после clamp): ' + centers.map((c) => `${c.x | 0},${c.y | 0}`).join('  '));
    console.log('  сдвинуто clamp-ом: ' + centers.map((c) => c.moved.toFixed(0)).join(', '));
    for (let i = 0; i < centers.length; i++) {
      for (let j = i + 1; j < centers.length; j++) {
        const d = Math.hypot(centers[i].x - centers[j].x, centers[i].y - centers[j].y);
        if (d < (mainLen + 2 * mainR)) console.log(`  !! скопления ${i} и ${j} в ${d.toFixed(0)} px — следы перекрываются`);
      }
    }
  }
})();
