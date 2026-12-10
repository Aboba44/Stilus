'use strict';

/**
 * Сколько КРУПНЫХ массивов суши даёт генератор при разных clusters/continents.
 * Один seed — шум; здесь несколько seed-ов и медиана.
 * --presets проверяет силуэты встроенных референсов с общим числом материков.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..', '..');
global.window = {};
global.document = { createElement: () => ({ width: 0, height: 0, getContext: () => null }) };
for (const file of ['appearance.js', 'mapdoc.js', 'worldgen.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(root, 'src', 'js', file), 'utf8'), { filename: file });
}
const { WorldGen, WorldTypes } = global.window.AF;

const W = 800;
const H = 560;
const SEEDS = [20261205, 777, 424242, 91, 3141592];

function comps(mask, w, h) {
  const N = w * h;
  const seen = new Uint8Array(N);
  const out = [];
  const stack = new Int32Array(N);
  for (let i = 0; i < N; i++) {
    if (mask[i] <= 127 || seen[i]) continue;
    let sp = 0;
    stack[sp++] = i;
    seen[i] = 1;
    let size = 0;
    while (sp > 0) {
      const c = stack[--sp];
      const x = c % w;
      const y = (c / w) | 0;
      size++;
      if (x > 0 && mask[c - 1] > 127 && !seen[c - 1]) { seen[c - 1] = 1; stack[sp++] = c - 1; }
      if (x < w - 1 && mask[c + 1] > 127 && !seen[c + 1]) { seen[c + 1] = 1; stack[sp++] = c + 1; }
      if (y > 0 && mask[c - w] > 127 && !seen[c - w]) { seen[c - w] = 1; stack[sp++] = c - w; }
      if (y < h - 1 && mask[c + w] > 127 && !seen[c + w]) { seen[c + w] = 1; stack[sp++] = c + w; }
    }
    out.push(size);
  }
  out.sort((a, b) => b - a);
  return out;
}

const base = (seed, over) => Object.assign({
  w: W, h: H, seed, landShare: 0.22, worldType: 'clusters',
  clusters: 3, continents: 5, plates: 12, islands: 0.55,
  islandFragment: 0.55, islandElongation: 0.5, coast: 0.65, rivers: 0,
  profile: { massDecay: 0.75, mainSize: 1, islandGain: 1, islandShare: 0.12, islandSize: 1.45 }
}, over);

async function measure(over) {
  const majors = [];
  const tops = [];
  const outsideMain = [];
  for (const seed of SEEDS) {
    const world = await WorldGen.generate(base(seed, over), () => {});
    const c = comps(world.mask, W, H);
    const land = c.reduce((s, v) => s + v, 0);
    const major = c.filter((v) => v / land >= 0.03).length;
    majors.push(major);
    tops.push(+(c[0] / land).toFixed(2));
    outsideMain.push(1 - c.slice(0, world.stats.nuclei).reduce((sum, area) => sum + area, 0) / land);
  }
  const med = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
  return { majors, med: med(majors), tops, topMed: med(tops), outsideMain };
}

(async () => {
  console.log(`размер ${W}x${H}, seeds=${SEEDS.length}, «крупный массив» = >=3% суши\n`);

  if (process.argv.includes('--presets')) {
    for (const [worldType, preset] of Object.entries(WorldTypes)) {
      const r = await measure({
        worldType, continentsMode: 'total', landShare: preset.land / 100,
        clusters: preset.clusters, continents: preset.continents,
        silhouette: preset.silhouette,
        profile: { ...preset, islandShare: preset.referenceIslandShare ?? preset.islandShare },
        islandFragment: preset.islandFragment, islandElongation: preset.islandElongation
      });
      console.log(`${worldType}: крупных массивов [${r.majors.join(' ')}], доля крупнейшего [${r.tops.join(' ')}]`);
      const expected = { twoContinents: 2, threeEqual: 3 }[worldType];
      if (expected && (r.majors.some((n) => n !== expected) || r.tops.some((p) => p > 1 / expected + 0.13))) {
        throw new Error(worldType + ': крупные массивы срослись или сильно отличаются по размеру');
      }
      if (preset.silhouette === 'islands' && (r.tops.some((p) => p > 0.23) || r.outsideMain.some((p) => p < 0.5))) {
        throw new Error(worldType + ': суша сосредоточена в крупных массивах');
      }
      if (worldType === 'shattered' && (r.majors.some((n) => n < 4) || r.tops.some((p) => p > 0.45))) {
        throw new Error(worldType + ': слишком мало отдельных массивов или один доминирует');
      }
    }
    return;
  }

  console.log('continents (Материков в скоплении), clusters=3');
  for (const continents of [2, 3, 4, 5, 6, 7, 8]) {
    const r = await measure({ continents });
    console.log(`  continents=${continents}  крупных массивов: [${r.majors.join(' ')}] медиана=${r.med}  `
      + `доля крупнейшего: [${r.tops.join(' ')}] медиана=${r.topMed}`);
  }

  console.log('\nclusters (Скопления), continents=5');
  for (const clusters of [1, 2, 3, 4, 5]) {
    const r = await measure({ clusters });
    console.log(`  clusters=${clusters}  крупных массивов: [${r.majors.join(' ')}] медиана=${r.med}  `
      + `доля крупнейшего: [${r.tops.join(' ')}] медиана=${r.topMed}`);
  }

  console.log('\nmainSize (Крупность главного материка)');
  for (const v of [0.3, 0.6, 1, 1.5, 2, 3]) {
    const r = await measure({ profile: { massDecay: 0.75, mainSize: v, islandGain: 1, islandShare: 0.12, islandSize: 1.45 } });
    console.log(`  mainSize=${v}  крупнейший: [${r.tops.join(' ')}] медиана=${r.topMed}`);
  }
})().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
