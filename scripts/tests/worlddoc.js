'use strict';

/**
 * Шаг 2 спины: WorldDoc — документ, который не держит мир в памяти.
 *
 * Скрипт проверяет две вещи, и обе обязательны:
 *
 *  1. КАРТИНКА. WorldDoc рисует регион ровно так же, как MapDoc на той же
 *     маске: побитовое сравнение на стыках чанков, у края листа, на разных
 *     зумах и стилях, с мазком через границу чанка и с гидросетью.
 *
 *  2. ПАМЯТЬ. На мирах 4096² и 32768² рендерятся одни и те же по размеру
 *     тайлы. Кэш масок не должен превысить бюджет, а куча — вырасти на размер
 *     мира (у 32768² маска целиком это 1 ГБ — её быть не должно).
 *
 * node scripts/tests/worlddoc.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..', '..');

global.window = {};
global.document = {
  createElement: () => ({ width: 0, height: 0, getContext: () => null })
};
for (const file of ['appearance.js', 'mapdoc.js', 'worldgen.js', 'hydro.js', 'worlddoc.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(root, 'src', 'js', file), 'utf8'), { filename: file });
}

const { MapDoc, PRESETS, WorldGen, Hydro, WorldDoc } = global.window.AF;

const img = (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) });

function diffImages(a, b) {
  let pixels = 0;
  let maxDelta = 0;
  let first = null;
  for (let i = 0; i < a.data.length; i += 4) {
    let d = 0;
    for (let c = 0; c < 4; c++) {
      const v = Math.abs(a.data[i + c] - b.data[i + c]);
      if (v > d) d = v;
    }
    if (d > 0) {
      pixels++;
      if (d > maxDelta) maxDelta = d;
      if (!first) first = [(i >> 2) % a.width, ((i >> 2) / a.width) | 0];
    }
  }
  return { pixels, maxDelta, first };
}

function makeTexture(size) {
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) << 2;
      const v = 200 + 55 * Math.sin((x / size) * Math.PI * 2) * Math.cos((y / size) * Math.PI * 4);
      data[i] = v;
      data[i + 1] = v * 0.92;
      data[i + 2] = v * 0.8;
      data[i + 3] = 255;
    }
  }
  return { w: size, h: size, data };
}
const TEXTURE = makeTexture(32);

const STYLES = [
  { name: 'обычный', style: { ragged: 0, grain: 0, vignette: 0, textureStrength: 0 } },
  { name: 'атмосфера', style: { ragged: 0.6, grain: 45, vignette: 35, textureStrength: 0 } },
  {
    name: 'текстуры',
    style: { ragged: 0.35, grain: 20, vignette: 15, textureStrength: 0.7, textureScale: 64, textureBlend: 'multiply' },
    textures: true
  }
];

/** Провайдер поверх готовой маски: нарезает её на чанки по требованию. */
function maskProvider(mask, w, h, chunk) {
  return {
    reads: 0,
    readChunk(cx, cy) {
      this.reads++;
      const out = new Uint8Array(chunk * chunk);
      const sx0 = cx * chunk;
      const sy0 = cy * chunk;
      if (sx0 >= w || sy0 >= h) return out;
      const cw = Math.min(chunk, w - sx0);
      const chh = Math.min(chunk, h - sy0);
      for (let y = 0; y < chh; y++) {
        const from = (sy0 + y) * w + sx0;
        out.set(mask.subarray(from, from + cw), y * chunk);
      }
      return out;
    }
  };
}

/** Процедурный провайдер: рисует чанк на лету, память не зависит от мира. */
function proceduralProvider(chunk) {
  return {
    reads: 0,
    readChunk(cx, cy) {
      this.reads++;
      const m = new Uint8Array(chunk * chunk);
      const bx = cx * chunk;
      const by = cy * chunk;
      for (let y = 0; y < chunk; y++) {
        const wy = by + y;
        const row = y * chunk;
        for (let x = 0; x < chunk; x++) {
          const wx = bx + x;
          const v = Math.sin(wx * 0.0027) * Math.cos(wy * 0.0031) + 0.35 * Math.sin((wx + wy) * 0.0081);
          m[row + x] = v > 0.12 ? 255 : 0;
        }
      }
      return m;
    }
  };
}

function mb(bytes) {
  return +(bytes / (1024 * 1024)).toFixed(2);
}

(async () => {
  const out = { fails: [], renderCases: [] };
  const fail = (m) => out.fails.push(m);

  // ---------------------------------------------------------- 1. картинка
  const W = 1200;
  const H = 800;
  const CHUNK = 256;
  const SEED = 20261127;

  const world = await WorldGen.generate(
    { w: W, h: H, seed: SEED, landShare: 0.32, clusters: 3, continents: 5, plates: 10, islands: 0.55, coast: 0.65, rivers: 0 },
    () => {}
  );

  const ref = new MapDoc(W, H, PRESETS[0]);
  ref.applyWorld(world);
  ref.seed = SEED;
  ref.paintSegment(240, 400, 300, 360, { radius: 70, strength: 1, softness: 0.6, mode: 'land' });
  ref.paintSegment(520, 300, 520, 520, { radius: 45, strength: 1, softness: 0.5, mode: 'water' });
  const hydro = Hydro.build({ mask: ref.mask, w: W, h: H, seed: SEED, rivers: 0.45 });
  ref.setHydro(hydro);

  const doc = new WorldDoc({
    w: W,
    h: H,
    palette: PRESETS[0],
    seed: SEED,
    chunk: CHUNK,
    pad: 64,
    provider: maskProvider(ref.mask, W, H, CHUNK)
  });
  doc.setHydro(hydro);

  // регионы: стык чанков по x, стык по y, у левого края, у правого, центр
  const regions = [
    { name: 'стык x', wx0: 256 - 150, wy0: 200 },
    { name: 'стык y', wx0: 400, wy0: 512 - 150 },
    { name: 'левый край', wx0: 0, wy0: 300 },
    { name: 'правый край', wx0: W - 300, wy0: 200 },
    { name: 'центр', wx0: 500, wy0: 300 }
  ];

  for (const variant of STYLES) {
    ref.setStyle(variant.style);
    ref.setTextures(variant.textures ? { land: TEXTURE, water: TEXTURE } : null);
    doc.setStyle(variant.style);
    doc.setTextures(variant.textures ? { land: TEXTURE, water: TEXTURE } : null);

    for (const region of regions) {
      for (const stride of [1, 0.5, 2]) {
        const cw = Math.round(300 / stride);
        const chh = Math.round(240 / stride);
        const a = img(cw, chh);
        ref.renderInto(a, cw, chh, region.wx0, region.wy0, stride);
        const b = img(cw, chh);
        doc.renderInto(b, cw, chh, region.wx0, region.wy0, stride);
        const d = diffImages(a, b);
        out.renderCases.push({ style: variant.name, region: region.name, stride, diffPixels: d.pixels, maxDelta: d.maxDelta });
        if (d.pixels) fail(`${variant.name}, ${region.name}, зум 1:${1 / stride} — ${d.pixels} px (дельта ${d.maxDelta})`);
      }
    }
  }

  out.chunk = CHUNK;
  out.chunksInWorld = doc.chunkCount;
  out.providerReads = doc.provider.reads;

  // ----------------------------------------------------------- 2. память
  const measure = async (logicalSize) => {
    const provider = proceduralProvider(512);
    const before = process.memoryUsage().heapUsed;
    const big = new WorldDoc({
      w: logicalSize,
      h: logicalSize,
      palette: PRESETS[0],
      seed: 777,
      chunk: 512,
      pad: 64,
      budget: 8 * 1024 * 1024,
      provider
    });
    big.setStyle({ ragged: 0.4, grain: 30, vignette: 20, textureStrength: 0.5, textureScale: 64 });
    big.setTextures({ land: TEXTURE, water: TEXTURE });
    const cw = 256;
    const chh = 256;
    const tile = img(cw, chh);
    let rng = 12345;
    const rand = () => {
      rng = (rng * 1103515245 + 12345) & 0x7fffffff;
      return rng / 0x7fffffff;
    };
    const spots = [];
    for (let i = 0; i < 8; i++) {
      spots.push([Math.floor(rand() * (big.w - cw)), Math.floor(rand() * (big.h - chh))]);
    }
    // Первый проход — промахи, второй по тем же местам — попадания в кэш.
    for (const [wx0, wy0] of spots) big.renderInto(tile, cw, chh, wx0, wy0, 1);
    const hitsAfterFirst = big.stats.hits;
    for (const [wx0, wy0] of spots) big.renderInto(tile, cw, chh, wx0, wy0, 1);
    const after = process.memoryUsage().heapUsed;
    return {
      size: logicalSize,
      chunks: big.chunkCount,
      worldMB: mb(big.worldBytes),
      cacheMB: mb(big.cacheBytes),
      peakMB: mb(big.stats.peakBytes),
      heapGrowthMB: mb(Math.max(0, after - before)),
      loads: big.stats.loads,
      hits: big.stats.hits,
      hitsAfterFirst,
      evictions: big.stats.evictions
    };
  };

  const small = await measure(4096);
  const large = await measure(32768);
  out.memory = { small, large };

  if (!(small.cacheMB <= 8.5 && large.cacheMB <= 8.5)) fail('кэш масок превысил бюджет');
  if (large.peakMB > 9) fail(`пик кэша ${large.peakMB} МБ при бюджете 8 МБ`);
  // маска мира 32768² — это 1024 МБ; куча не должна даже близко подойти
  if (large.heapGrowthMB > 64) fail(`куча выросла на ${large.heapGrowthMB} МБ — похоже, мир всё-таки в памяти`);
  if (small.heapGrowthMB > 64) fail(`куча выросла на ${small.heapGrowthMB} МБ на маленьком мире`);
  const ratio = large.worldMB / Math.max(0.01, large.cacheMB);
  if (ratio < 50) fail(`кэш подозрительно велик относительно мира: ${ratio.toFixed(1)}×`);

  // кэш обязан работать: хиты есть, провайдер читает меньше, чем пикселей
  if (large.hits === 0) fail('кэш ни разу не дал попадание');

  // детерминизм: один и тот же тайл дважды — одинаковые байты
  {
    const provider = proceduralProvider(512);
    const d = new WorldDoc({ w: 8192, h: 8192, palette: PRESETS[0], seed: 4242, chunk: 512, pad: 64, provider });
    const a = img(128, 128);
    d.renderInto(a, 128, 128, 3000, 5000, 1);
    const b = img(128, 128);
    d.renderInto(b, 128, 128, 3000, 5000, 1);
    const diff = diffImages(a, b);
    out.determinism = { diffPixels: diff.pixels };
    if (diff.pixels) fail('один и тот же тайл отрисован по-разному');
  }

  out.ok = out.fails.length === 0;
  console.log(JSON.stringify(out, null, 2));
  process.exit(out.ok ? 0 : 1);
})();
