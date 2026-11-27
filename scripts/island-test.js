'use strict';

/**
 * Headless-проверка островов: размер, дробность, вытянутость, зазоры,
 * детерминированность и устойчивость доли суши.
 *
 * Запуск: node scripts/island-test.js [w] [h]
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { analyzeLand } = require('./lib/metrics');

const root = path.resolve(__dirname, '..');
global.window = {};
global.document = {
  createElement: () => ({
    width: 0,
    height: 0,
    getContext: () => ({
      createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
      putImageData: () => {}
    })
  })
};
for (const f of ['appearance.js', 'mapdoc.js', 'worldgen.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(root, 'src', 'js', f), 'utf8'), { filename: f });
}
const { WorldGen, WorldTypes } = global.window.AF;

const W = Number(process.argv[2] || 1000);
const H = Number(process.argv[3] || 700);
const SEEDS = [20261126, 777001];

const checksum = (mask) => {
  let h = 0;
  for (let i = 0; i < mask.length; i += 397) h = (h * 31 + mask[i]) | 0;
  return h;
};

const generate = async (type, seed, extra) => {
  const preset = WorldTypes[type];
  const world = await WorldGen.generate(Object.assign({
    w: W,
    h: H,
    seed,
    worldType: type,
    landShare: preset.land / 100,
    clusters: preset.clusters,
    continents: preset.continents,
    plates: 10,
    islands: 0.55,
    coast: 0.65,
    rivers: 0
  }, extra || {}), () => {});
  const metrics = analyzeLand(world.mask, W, H, { mainCount: world.stats.mainCount });
  return { world, metrics };
};

// Порог «крупнейший остров» — доля суши, а не доля карты: так остров
// сравнивается с Гренландией, а не с размером листа.
const LIMITS = {
  clusters: { maxIsland: 0.02, minIslandShare: 0.01 },
  archipelago: { maxIsland: 0.03, minIslandShare: 0.015 },
  twoContinents: { maxIsland: 0.02, minIslandShare: 0.01 },
  supercontinent: { maxIsland: 0.02, minIslandShare: 0.005 },
  pangaea: { maxIsland: 0.02, minIslandShare: 0.003 },
  threeEqual: { maxIsland: 0.02, minIslandShare: 0.008 },
  shattered: { maxIsland: 0.02, minIslandShare: 0.005 },
  ocean: { maxIsland: 0.05, minIslandShare: 0.05 }
};

(async () => {
  const fails = [];
  const rows = [];
  const types = ['clusters', 'archipelago', 'twoContinents', 'supercontinent', 'pangaea', 'threeEqual', 'shattered', 'ocean'];

  for (const type of types) {
    const preset = WorldTypes[type];
    for (const seed of SEEDS) {
      const { world, metrics } = await generate(type, seed);
      const lim = LIMITS[type];
      const row = {
        type,
        seed,
        land: +world.stats.land.toFixed(3),
        islandSites: world.stats.islandSites,
        islandScale: world.stats.islandScale,
        components: metrics.components,
        islandCount: metrics.islandCount,
        islandShare: metrics.islandShare,
        islandMax: metrics.islandMaxShare,
        islandMedian: metrics.islandMedianShare,
        islandMaxMap: metrics.islandMaxMapShare,
        elong: metrics.islandMeanElong
      };
      rows.push(row);
      if (Math.abs(world.stats.land - preset.land / 100) > 0.02) {
        fails.push(`${type}/${seed}: доля суши ${row.land} ушла от ${preset.land / 100}`);
      }
      if (metrics.islandMaxShare > lim.maxIsland) {
        fails.push(`${type}/${seed}: остров ${metrics.islandMaxShare} суши больше потолка ${lim.maxIsland}`);
      }
      if (metrics.islandShare < lim.minIslandShare) {
        fails.push(`${type}/${seed}: островов слишком мало (${metrics.islandShare} суши)`);
      }
      if (metrics.islandMedianShare > 0.01) {
        fails.push(`${type}/${seed}: медианный остров ${metrics.islandMedianShare} суши — слишком крупный`);
      }
      if (metrics.islandMaxMapShare > 0.03) {
        fails.push(`${type}/${seed}: остров занимает ${metrics.islandMaxMapShare} карты`);
      }
      if (metrics.islandCount < 8) {
        fails.push(`${type}/${seed}: всего ${metrics.islandCount} островов`);
      }
    }
  }

  // Детерминированность: тот же seed — та же маска.
  {
    const a = await generate('clusters', 424242);
    const b = await generate('clusters', 424242);
    if (checksum(a.world.mask) !== checksum(b.world.mask)) {
      fails.push('тот же seed дал другую маску');
    }
  }

  // Вытянутость должна монотонно расти, а доля суши — не разъезжаться.
  {
    const elong = [];
    let landMin = 1;
    let landMax = 0;
    for (const value of [0, 0.5, 1]) {
      const { world, metrics } = await generate('clusters', 515151, { islandElongation: value });
      elong.push(metrics.islandMeanElong);
      landMin = Math.min(landMin, world.stats.land);
      landMax = Math.max(landMax, world.stats.land);
    }
    if (!(elong[0] <= elong[1] + 0.05 && elong[1] <= elong[2] + 0.05)) {
      fails.push(`вытянутость не растёт монотонно: ${elong.join(' → ')}`);
    }
    if (landMax - landMin > 0.02) {
      fails.push(`ползунок вытянутости уводит долю суши: ${landMin.toFixed(3)}…${landMax.toFixed(3)}`);
    }
  }

  // Дробность: при максимуме острова не крупнее, а доля суши не разъезжается.
  {
    const lo = await generate('clusters', 616161, { islandFragment: 0 });
    const hi = await generate('clusters', 616161, { islandFragment: 1 });
    if (hi.metrics.islandMaxShare > lo.metrics.islandMaxShare + 0.01) {
      fails.push(`дробность не уменьшила крупнейший остров: ${lo.metrics.islandMaxShare} → ${hi.metrics.islandMaxShare}`);
    }
    if (Math.abs(hi.world.stats.land - lo.world.stats.land) > 0.02) {
      fails.push(`дробность уводит долю суши: ${lo.world.stats.land.toFixed(3)} → ${hi.world.stats.land.toFixed(3)}`);
    }
  }

  console.log(JSON.stringify({ ok: fails.length === 0, fails, rows }, null, 2));
  process.exit(fails.length ? 1 : 0);
})();
