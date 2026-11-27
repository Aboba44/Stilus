'use strict';

/**
 * Headless-проверка генератора: строит мир, рендерит карту в PNG
 * и печатает статистику + метрики силуэта.
 *
 * node scripts/gen-test.js [out.png] [w] [h] [seed] [landShare] [continents] [plates] [islands] [coast] [rivers] [fragment] [elongation]
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { encodePng } = require('./lib/png');
const { analyzeLand } = require('./lib/metrics');

const root = path.resolve(__dirname, '..');

global.window = {};
let full = null;
let sheetW = 0;
let sheetH = 0;

global.document = {
  createElement: () => {
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => ({
        createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
        putImageData: (img, dx, dy) => {
          if (!full) {
            sheetW = canvas.width;
            sheetH = canvas.height;
            full = new Uint8ClampedArray(sheetW * sheetH * 4);
          }
          for (let y = 0; y < img.height; y++) {
            const src = img.data.subarray(y * img.width * 4, (y + 1) * img.width * 4);
            full.set(src, ((dy + y) * sheetW + dx) * 4);
          }
        }
      })
    };
    return canvas;
  }
};

for (const file of ['appearance.js', 'mapdoc.js', 'worldgen.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(root, 'src', 'js', file), 'utf8'), { filename: file });
}

const { MapDoc, PRESETS, WorldGen, WorldTypes } = global.window.AF;

// Тип мира задаёт рекомендованные параметры, как это делает интерфейс:
// явные аргументы командной строки их перекрывают.
const worldType = process.env.WORLD_TYPE || 'clusters';
const preset = WorldTypes[worldType] || WorldTypes.clusters;

const out = process.argv[2] || path.join(root, 'shots', 'gen.png');
const w = Number(process.argv[3] || 1200);
const h = Number(process.argv[4] || 800);
const seed = Number(process.argv[5] || 20261124);
const landShare = Number(process.argv[6] || preset.land / 100);
const continents = Number(process.argv[7] || preset.continents);
const plates = Number(process.argv[8] || 12);
const islands = Number(process.argv[9] || 0.55);
const coast = Number(process.argv[10] || 0.65);
const rivers = Number(process.argv[11] || 0.4);
const islandFragment = Number(process.argv[12] || 0.6);
const islandElongation = Number(process.argv[13] || 0.55);
const clusters = Number(process.env.CLUSTERS || preset.clusters);

(async () => {
  const t0 = Date.now();
  const world = await WorldGen.generate(
    { w, h, seed, landShare, worldType, clusters, continents, plates, islands, islandFragment, islandElongation, coast, rivers },
    () => {}
  );
  const tGen = Date.now() - t0;

  const doc = new MapDoc(w, h, PRESETS[0]);
  doc.seed = seed;
  if (process.env.NO_SHADE) world.shade.fill(128);
  if (process.env.NO_RIVER) world.river.fill(0);

  doc.applyWorld(world);

  const t1 = Date.now();
  doc.renderAllToCanvas();
  const tRender = Date.now() - t1;

  fs.writeFileSync(out, encodePng(full, sheetW, sheetH, false));

  console.log(JSON.stringify({
    out,
    size: [w, h],
    genMs: tGen,
    renderMs: tRender,
    landShare: +world.stats.land.toFixed(3),
    plates: world.stats.plates,
    continentalPlates: world.stats.continental,
    islandSites: world.stats.islandSites,
    islandCapsules: world.stats.islandCapsules,
    islandScale: world.stats.islandScale,
    islandBudget: world.stats.islandBudget,
    islandAreaShare: world.stats.islandAreaShare,
    capsules: world.stats.capsules,
    nuclei: world.stats.nuclei,
    scale: world.stats.scale,
    riverPixels: world.stats.rivers,
    silhouette: analyzeLand(world.mask, w, h, {
      mainCount: world.stats.mainCount != null ? world.stats.mainCount : preset.clusters
    })
  }, null, 2));
})();
