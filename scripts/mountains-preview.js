'use strict';

/**
 * Предпросмотр гор: генерирует мир, считает гидросеть (озёра вырезаются в
 * маске), строит горы и рендерит PNG тем же MapDoc, что и приложение.
 *
 * Запуск: node scripts/mountains-preview.js [out.png] [w] [h] [seed] [type]
 * Без аргументов рисует три мира в shots/mountains-<тип>.png.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { encodePng } = require('./lib/png');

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

for (const file of ['appearance.js', 'mapdoc.js', 'worldgen.js', 'tectonics.js', 'hydro.js', 'mountains.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(root, 'src', 'js', file), 'utf8'), { filename: file });
}

const { MapDoc, PRESETS, WorldGen, WorldTypes, Hydro, Mountains } = global.window.AF;

async function buildWorld(w, h, seed, type) {
  const P = WorldTypes[type] || WorldTypes.clusters;
  const world = await WorldGen.generate({
    w, h, seed, worldType: type,
    landShare: P.land / 100, clusters: P.clusters, continents: P.continents, rivers: 0
  });
  const hydro = Hydro.build({
    mask: world.mask, w, h, seed, rivers: 0.45, carveLakes: true,
    tectonics: 1, plates: world.plates, hotspots: world.hotspots
  });
  const mask = hydro.carvedMask || world.mask;
  const terrain = Hydro.terrain({
    mask, w, h, seed, tectonics: 1, plates: world.plates, hotspots: world.hotspots
  });
  const mountains = Mountains.build({
    w, h, seed, terrain, tectonics: 1, plates: world.plates, hotspots: world.hotspots
  });
  const doc = new MapDoc(w, h, PRESETS[0]);
  doc.applyWorld(world);
  doc.mask = mask;
  doc.setHydro(hydro);
  doc.setMountains(mountains);
  doc.rebuildSdfAll();
  return { doc, mountains, hydro };
}

function renderFull(doc) {
  const canvas = doc.renderAllToCanvas();
  return full.slice();
}

function renderRect(doc, x, y, rw, rh, stride) {
  const canvas = document.createElement('canvas');
  canvas.width = rw;
  canvas.height = rh;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(rw, rh);
  doc.renderInto(img, rw, rh, x, y, stride);
  ctx.putImageData(img, 0, 0);
  return full.slice();
}

(async () => {
  const outDir = path.join(root, 'shots');
  const jobs = process.argv.length > 2
    ? [{
        out: process.argv[2],
        w: Number(process.argv[3] || 1600),
        h: Number(process.argv[4] || 1000),
        seed: Number(process.argv[5] || 20261127),
        type: process.argv[6] || 'clusters'
      }]
    : [
        { out: path.join(outDir, 'mountains-clusters.png'), w: 1600, h: 1000, seed: 20261127, type: 'clusters' },
        { out: path.join(outDir, 'mountains-archipelago.png'), w: 1600, h: 1000, seed: 771, type: 'archipelago' },
        { out: path.join(outDir, 'mountains-supercontinent.png'), w: 1600, h: 1000, seed: 4242, type: 'supercontinent' }
      ];

  for (const job of jobs) {
    const t0 = Date.now();
    const { doc, mountains } = await buildWorld(job.w, job.h, job.seed, job.type);
    const img = renderFull(doc);
    fs.writeFileSync(job.out, encodePng(img, job.w, job.h));
    const st = mountains.stats;
    console.log(
      `${path.basename(job.out)}: цепи ${st.chains}, треугольники ${st.triangles}, ` +
      `длина ${st.length} px, поясов ${st.belts}, горы ${st.buildMs} мс, всего ${Date.now() - t0} мс`
    );

    // Крупный план первой карты: как знак читается на 200 %.
    if (jobs.length > 1 && job.type === 'clusters') {
      full = null;
      const cw = 700;
      const ch = 440;
      const crop = renderRect(doc, 500, 300, cw, ch, 0.5);
      const cropOut = path.join(outDir, 'mountains-closeup.png');
      fs.writeFileSync(cropOut, encodePng(crop, cw, ch));
      console.log(`крупный план -> ${cropOut}`);
      full = null;
    }
  }
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
