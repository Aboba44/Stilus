'use strict';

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

const W = 1000;
const H = 700;
const SEED = 20261205;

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
    let minX = w, maxX = -1, minY = h, maxY = -1;
    while (sp > 0) {
      const c = stack[--sp];
      const x = c % w;
      const y = (c / w) | 0;
      size++;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (x > 0 && mask[c - 1] > 127 && !seen[c - 1]) { seen[c - 1] = 1; stack[sp++] = c - 1; }
      if (x < w - 1 && mask[c + 1] > 127 && !seen[c + 1]) { seen[c + 1] = 1; stack[sp++] = c + 1; }
      if (y > 0 && mask[c - w] > 127 && !seen[c - w]) { seen[c - w] = 1; stack[sp++] = c - w; }
      if (y < h - 1 && mask[c + w] > 127 && !seen[c + w]) { seen[c + w] = 1; stack[sp++] = c + w; }
    }
    out.push({ size, bbox: [minX, minY, maxX - minX + 1, maxY - minY + 1] });
  }
  out.sort((a, b) => b.size - a.size);
  return out;
}

(async () => {
  for (const clusters of [1, 2, 3]) {
    const t = WorldTypes.clusters;
    const world = await WorldGen.generate({
      w: W, h: H, seed: SEED, landShare: 0.22, worldType: 'clusters',
      clusters, continents: 5, plates: 12, islands: 0.55,
      islandFragment: 0.55, islandElongation: 0.5, coast: 0.65, rivers: 0,
      profile: { massDecay: 0.75, mainSize: 1, islandGain: 1, islandShare: 0.12, islandSize: 1.45 }
    }, () => {});
    const c = comps(world.mask, W, H);
    const N = W * H;
    const land = c.reduce((s, o) => s + o.size, 0);
    console.log(`\n--- clusters=${clusters} nuclei=${world.stats.nuclei} contPlates=${world.stats.continental} `
      + `capsules=${world.stats.capsules} scaleK=${world.stats.scale} components=${c.length}`);
    console.log('  top components: size px / %map / %land / bbox');
    for (const o of c.slice(0, 12)) {
      console.log(`   ${String(o.size).padStart(7)}  ${(o.size / N * 100).toFixed(2).padStart(6)}%  ${(o.size / land * 100).toFixed(1).padStart(5)}%  ${o.bbox.join(',')}`);
    }
    const plateList = world.plates.map((p) => `${p.x | 0},${p.y | 0}${p.c ? '*' : ''}`).join(' ');
    console.log('  plates(x,y,*=continental): ' + plateList);
    fs.writeFileSync(path.join(root, 'shots', `audit-clusters-${clusters}.pgm`), Buffer.concat([
      Buffer.from(`P5\n${W} ${H}\n255\n`, 'ascii'),
      Buffer.from(world.mask)
    ]));
  }
})();
