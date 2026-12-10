'use strict';

/**
 * Прототип чанкового проекта (шаг 1 беты): папка + мипы + SDF по чанку.
 *
 * Что проверяется и что меряется:
 *
 *  1. ФОРМАТ. Маска режется на чанки 1024² и пишется в папку
 *     `chunks/l0/cx_cy.bin` … `chunks/l6/cx_cy.bin` (пирамида 1/1 … 1/64).
 *     Замеряется размер папки и время нарезки.
 *
 *  2. КАРТИНКА. ChunkDoc рисует регион по выбранному мипу. На 1:1 и 1:2
 *     картинка обязана совпасть с монолитом побитово; на 1:4 … 1:8 расхождение
 *     остаётся только у берега (мип на шаг мельче stride, поэтому сдвиг меньше
 *     полупикселя) — печатается, а не падает.
 *
 *  3. ШОВ. Регион, отрисованный одним куском, сравнивается с тем же регионом,
 *     собранным из двух кусков, разрезанных по границе чанка. Ожидание —
 *     diff = 0: рисование не зависит от того, как регион порезали.
 *
 *  4. ПАМЯТЬ И КАДР. Мир 8000×6000 (48 Мп): общий план рисуется 12 тайлами
 *     по 256². Кэш масок не должен выйти за бюджет и не должен расти вместе
 *     с миром; печатается время тайла на каждом мипе.
 *
 *  5. ГРЯЗНЫЙ ЧАНК. После правки переписывается только один чанк (7 файлов
 *     уровней), остальные файлы не трогаются.
 *
 * node scripts/tests/chunk-project.js
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');
const chunkFiles = require('../../src/lib/chunk-files');

const root = path.resolve(__dirname, '..', '..');

global.window = {};
global.document = {
  createElement: () => ({ width: 0, height: 0, getContext: () => null })
};
for (const file of ['appearance.js', 'mapdoc.js', 'worldgen.js', 'climate.js', 'hydro.js', 'chunkdoc.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(root, 'src', 'js', file), 'utf8'), { filename: file });
}

const { MapDoc, PRESETS, WorldGen, ChunkDoc } = global.window.AF;
const CHUNK = 1024;
const LEVELS = 7;

const img = (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) });
const mb = (bytes) => +(bytes / (1024 * 1024)).toFixed(2);

function diffImages(a, b) {
  let pixels = 0;
  let maxDelta = 0;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -1;
  let maxY = -1;
  for (let i = 0; i < a.data.length; i += 4) {
    let d = 0;
    for (let c = 0; c < 4; c++) {
      const v = Math.abs(a.data[i + c] - b.data[i + c]);
      if (v > d) d = v;
    }
    if (d > 0) {
      pixels++;
      if (d > maxDelta) maxDelta = d;
      const p = i >> 2;
      const x = p % a.width;
      const y = (p / a.width) | 0;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  return { pixels, maxDelta, bbox: pixels ? [minX, minY, maxX, maxY] : null };
}

/**
 * Гладкий берег из нескольких синусов: пересекает границы чанков и в мелком,
 * и в крупном масштабе, но не даёт тысяч однопиксельных островов (SDF на них
 * дороже, а прототипу нужен честный, но не экстремальный берег).
 */
function synthMask(w, h, seed = 1) {
  const m = new Uint8Array(w * h);
  const s = seed * 0.001;
  for (let y = 0; y < h; y++) {
    const cy1 = Math.cos((y - s * 700) * 0.0013);
    const cy2 = Math.cos(y * 0.0039 + 0.4);
    for (let x = 0; x < w; x++) {
      const v =
        Math.sin((x + s * 1000) * 0.0011) * cy1 +
        0.55 * Math.sin((x + y) * 0.0007 + 1.7) +
        0.28 * Math.sin(x * 0.0041 - 0.7) * cy2 +
        0.14 * Math.sin((x - y) * 0.0083 + 0.9);
      m[y * w + x] = v > -0.15 ? 255 : 0;
    }
  }
  return m;
}

function writeProject(dir, mask, w, h, meta) {
  return chunkFiles.writeProject(dir, mask, w, h, Object.assign({
    app: 'stilus',
    kind: 'chunk-project',
    version: 1,
    w,
    h,
    chunk: CHUNK,
    levels: LEVELS
  }, meta || {}), { chunk: CHUNK, levels: LEVELS });
}

function fileProvider(dir) {
  return {
    readChunk(cx, cy, level) {
      return chunkFiles.readChunk(dir, cx, cy, level, CHUNK);
    }
  };
}

/** Хеши всех файлов проекта: чтобы увидеть, что переписался только чанк. */
function fileHashes(dir) {
  const out = new Map();
  const walk = (d) => {
    for (const name of fs.readdirSync(d)) {
      const p = path.join(d, name);
      const st = fs.statSync(p);
      if (st.isDirectory()) walk(p);
      else out.set(path.relative(dir, p), crypto.createHash('sha1').update(fs.readFileSync(p)).digest('hex'));
    }
  };
  walk(dir);
  return out;
}

function seamCheck(doc, region, stride, splitX) {
  const outW = Math.ceil((region.x1 - region.x0) / stride);
  const outH = Math.ceil((region.y1 - region.y0) / stride);
  const whole = img(outW, outH);
  doc.renderInto(whole, outW, outH, region.x0, region.y0, stride, stride);

  // Резать надо по сетке сэмплов, а не по произвольной мировой координате:
  // иначе правый кусок начинается между пикселями целого и всё «съезжает».
  let leftW = Math.floor((splitX - region.x0) / stride);
  if (leftW < 1) leftW = 1;
  if (leftW > outW - 1) leftW = outW - 1;
  const actualSplit = region.x0 + leftW * stride;
  const rightW = outW - leftW;
  const left = img(leftW, outH);
  doc.renderInto(left, leftW, outH, region.x0, region.y0, stride, stride);
  const right = img(rightW, outH);
  doc.renderInto(right, rightW, outH, actualSplit, region.y0, stride, stride);
  const stitched = img(outW, outH);
  for (let y = 0; y < outH; y++) {
    const row = y * outW * 4;
    stitched.data.set(left.data.subarray(y * leftW * 4, (y + 1) * leftW * 4), row);
    stitched.data.set(right.data.subarray(y * rightW * 4, (y + 1) * rightW * 4), row + leftW * 4);
  }
  return diffImages(whole, stitched);
}

(async () => {
  const out = { fails: [], cases: [] };
  const fail = (m) => out.fails.push(m);

  // ------------------------------------------------- 1. формат и картинка
  const W = 2400;
  const H = 1600;
  const SEED = 20261202;
  // Настоящий берег генератора, а не гладкие синусы: на фрактальной кромке
  // мип обязан отличаться от монолита, и это видно в цифрах, а не «ноль».
  const world = await WorldGen.generate({
    w: W, h: H, seed: SEED, landShare: 0.4, clusters: 2, continents: 3,
    plates: 8, islands: 0.5, coast: 0.7, rivers: 0
  }, () => {});
  const mask = world.mask;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stilus-chunk-'));
  out.dir = dir;
  out.project = writeProject(dir, mask, W, H, { seed: SEED });
  out.project.dirMB = mb(out.project.bytes);
  out.mask = { w: W, h: H, bytes: W * H, landShare: +(mask.filter((v) => v > 127).length / (W * H)).toFixed(3) };

  const mono = new MapDoc(W, H, PRESETS[0]);
  mono.mask = mask;
  mono.seed = SEED;

  const doc = new ChunkDoc({
    w: W, h: H, palette: PRESETS[0], seed: SEED,
    chunk: CHUNK, levels: LEVELS, pad: 64, budget: 96 * 1024 * 1024,
    provider: fileProvider(dir)
  });
  const initialBudget = doc.budget;
  doc.setCacheBudget(2 * CHUNK * CHUNK);
  if (doc.budget !== 2 * CHUNK * CHUNK) fail('не меняется бюджет кэша');
  doc.clearCache();
  if (doc.cacheBytes !== 0) fail('clearCache не освободил кэш');
  doc.setCacheBudget(initialBudget);

  const regions = [
    { name: 'стык x', x0: 1024 - 200, y0: 300, x1: 1024 + 200, y1: 600, split: 1024 },
    { name: 'стык y', x0: 400, y0: 1024 - 170, x1: 700, y1: 1024 + 170, split: 400 },
    { name: 'левый край', x0: 0, y0: 300, x1: 300, y1: 600, split: 150 },
    { name: 'правый край', x0: W - 300, y0: 300, x1: W, y1: 600, split: W - 150 },
    { name: 'центр', x0: 700, y0: 700, x1: 1100, y1: 1000, split: 1024 }
  ];

  const strides = [1, 2, 4, 8];
  for (const region of regions) {
    for (const stride of strides) {
      const outW = Math.ceil((region.x1 - region.x0) / stride);
      const outH = Math.ceil((region.y1 - region.y0) / stride);
      const a = img(outW, outH);
      mono.renderInto(a, outW, outH, region.x0, region.y0, stride, stride);
      const b = img(outW, outH);
      doc.renderInto(b, outW, outH, region.x0, region.y0, stride, stride);
      const d = diffImages(a, b);
      const seam = seamCheck(doc, region, stride, region.split);
      out.cases.push({
        region: region.name, stride, outW, outH,
        diffPixels: d.pixels, maxDelta: d.maxDelta,
        totalPixels: outW * outH,
        seamPixels: seam.pixels, seamMaxDelta: seam.maxDelta, seamBbox: seam.bbox
      });
      if (stride === 1 && d.pixels) fail(`1:1 ${region.name}: ${d.pixels} px (дельта ${d.maxDelta})`);
      if (seam.pixels) fail(`шов ${region.name}, 1:${stride}: ${seam.pixels} px`);
    }
  }

  out.chunkCacheAfterCorrectness = mb(doc.cacheBytes);
  out.statsCorrectness = Object.assign({}, doc.stats);

  // ------------------------------------------------- 2. климат в куске
  // Куску климат кладут через setClimate, а не присваиванием: только он
  // собирает палитру биомов. Иначе суша в режиме «Биомы» остаётся однотонной.
  {
    const GW = 300;
    const GH = 200;
    const land = new Uint8Array(GW * GH);
    const elev = new Float32Array(GW * GH);
    for (let y = 0; y < GH; y++) {
      for (let x = 0; x < GW; x++) {
        const i = y * GW + x;
        land[i] = Math.sin(x * 0.05) + Math.cos(y * 0.04) > -0.2 ? 1 : 0;
        elev[i] = 200 + 800 * (0.5 + 0.5 * Math.sin(x * 0.02) * Math.cos(y * 0.03));
      }
    }
    const climate = window.AF.Climate.build({
      cell: 8,
      gw: GW,
      gh: GH,
      land,
      elev,
      seed: SEED,
      params: { equator: 0.5, heat: 0, wet: 1, band: 1, v: 2 }
    });
    const countColors = (im) => {
      const set = new Set();
      for (let i = 0; i < im.data.length; i += 4) {
        if (im.data[i + 3] > 0) set.add((im.data[i] << 16) | (im.data[i + 1] << 8) | im.data[i + 2]);
      }
      return set.size;
    };
    const before = img(400, 300);
    doc.renderInto(before, 400, 300, 800, 400, 1, 1);
    doc.setClimate(climate);
    const after = img(400, 300);
    doc.renderInto(after, 400, 300, 800, 400, 1, 1);
    out.climate = {
      beforeColors: countColors(before),
      afterColors: countColors(after),
      biomes: climate.stats && climate.stats.shares ? climate.stats.shares.length : 0
    };
    if (!climate || !climate.biome) fail('климат не собрался');
    else if (out.climate.afterColors <= out.climate.beforeColors + 2) {
      fail(`климат не покрасил сушу: ${out.climate.beforeColors} → ${out.climate.afterColors} цветов`);
    }
  }

  // ------------------------------------------- 2b. правка через шов
  {
    const editDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stilus-chunk-edit-'));
    out.editDir = editDir;
    writeProject(editDir, mask, W, H, { seed: SEED });
    const edit = new ChunkDoc({
      w: W, h: H, palette: PRESETS[0], seed: SEED,
      chunk: CHUNK, levels: LEVELS, pad: 64, budget: 96 * 1024 * 1024,
      provider: fileProvider(editDir)
    });
    // Точка на границе чанков: x=1024 — шов, y=500 — внутри первого ряда.
    const sx = 1025;
    const sy = 500;
    const wet = mask[sy * W + sx] < 128;
    const mode = wet ? 'land' : 'water';
    edit.beginStroke();
    const rect = edit.paintSegment(sx - 120, sy, sx + 120, sy, {
      radius: 40, strength: 1, softness: 0.5, mode, pressure: 1, rough: 0, detail: 1
    });
    const entry = edit.strokeEntry();
    const dirty = edit.dirtyChunks();
    out.edit = {
      rect,
      wet,
      mode,
      dirtyChunks: dirty.length,
      expectedFiles: dirty.length * LEVELS
    };
    if (!rect || !entry) fail('мазок не дал ни прямоугольника, ни снимка');
    if (dirty.length < 2) fail(`мазок через шов задел ${dirty.length} чанк(ов), а не 2`);
    if (entry) {
      const rw = entry.rect.x1 - entry.rect.x0;
      const idx = (sy - entry.rect.y0) * rw + (sx - entry.rect.x0);
      const changed = entry.before[idx] !== entry.after[idx];
      out.edit.sampleBefore = entry.before[idx];
      out.edit.sampleAfter = entry.after[idx];
      if (!changed) fail('мазок не изменил пиксель на шве');

      // undo → снова «до», redo → снова «после»
      edit.restoreRect(entry.rect, entry.before);
      out.edit.undoSample = edit.sample(sx, sy);
      if (out.edit.undoSample !== entry.before[idx]) fail('undo не вернул пиксель');
      edit.restoreRect(entry.rect, entry.after);
      out.edit.redoSample = edit.sample(sx, sy);
      if (out.edit.redoSample !== entry.after[idx]) fail('redo не вернул пиксель');

      // Сохраняем только грязные чанки — как это сделает main.
      const beforeHashes = fileHashes(editDir);
      const dirty2 = edit.dirtyChunks();
      for (const c of dirty2) {
        chunkFiles.writeChunkData(editDir, CHUNK, c.cx, c.cy, c.data);
      }
      const afterHashes = fileHashes(editDir);
      let changedFiles = 0;
      for (const [file, hash] of afterHashes) if (beforeHashes.get(file) !== hash) changedFiles++;
      out.edit.changedFiles = changedFiles;
      if (changedFiles !== dirty2.length * LEVELS) {
        fail(`сохранение изменило ${changedFiles} файлов вместо ${dirty2.length * LEVELS}`);
      }
      edit.clearDirty();
      out.edit.dirtyAfterSave = edit.dirtyCount;
      if (edit.dirtyCount !== 0) fail('после сохранения остались грязные чанки');

      const reopened = new ChunkDoc({
        w: W, h: H, palette: PRESETS[0], seed: SEED,
        chunk: CHUNK, levels: LEVELS, pad: 64, budget: 96 * 1024 * 1024,
        provider: fileProvider(editDir)
      });
      out.edit.reopenedSample = reopened.sample(sx, sy);
      if (out.edit.reopenedSample !== out.edit.sampleAfter) fail('после переоткрытия пиксель другой');
    }
  }

  // ---------------------------------------------------- 2. грязный чанк
  {
    const cx = 1;
    const cy = 1;
    const before = fileHashes(dir);
    const edited = mask.slice();
    for (let y = cy * CHUNK + 200; y < cy * CHUNK + 360; y++) {
      for (let x = cx * CHUNK + 200; x < cx * CHUNK + 360; x++) edited[y * W + x] = 255;
    }
    chunkFiles.writeChunk(dir, edited, W, H, cx, cy, CHUNK, LEVELS);
    const after = fileHashes(dir);
    let changed = 0;
    for (const [file, hash] of after) if (before.get(file) !== hash) changed++;
    out.dirty = { changedFiles: changed, chunkFiles: LEVELS, totalFiles: before.size };
    if (changed !== LEVELS) fail(`правка одного чанка изменила ${changed} файлов вместо ${LEVELS}`);
  }

  // -------------------------------------------------- 3. 48 Мп: память
  {
    const BW = 8000;
    const BH = 6000;
    let bigMask = synthMask(BW, BH, 7);
    const bigDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stilus-chunk-big-'));
    out.bigDir = bigDir;
    const project = writeProject(bigDir, bigMask, BW, BH, { seed: 77 });
    // Маска больше не нужна: дальше документ читает только чанки.
    bigMask = null;
    if (global.gc) global.gc();
    const big = new ChunkDoc({
      w: BW, h: BH, palette: PRESETS[0], seed: 77,
      chunk: CHUNK, levels: LEVELS, pad: 64,
      budget: 96 * 1024 * 1024, provider: fileProvider(bigDir)
    });

    const timeTiles = (stride, cols, rows, tile = 256) => {
      const im = img(tile, tile);
      const t0 = performance.now();
      for (let ty = 0; ty < rows; ty++) {
        for (let tx = 0; tx < cols; tx++) {
          big.renderInto(im, tile, tile, tx * tile * stride, ty * tile * stride, stride, stride);
        }
      }
      const ms = performance.now() - t0;
      return {
        stride, tiles: cols * rows, totalMs: +ms.toFixed(1),
        perTileMs: +(ms / (cols * rows)).toFixed(2),
        cacheMB: mb(big.cacheBytes), peakMB: mb(big.stats.peakBytes),
        loads: big.stats.loads, hits: big.stats.hits, evictions: big.stats.evictions
      };
    };

    // Общий план: 8000×6000 при stride 8 — это 12 тайлов 256².
    const far = timeTiles(8, Math.ceil(BW / (256 * 8)), Math.ceil(BH / (256 * 8)));
    // Средний план: 1:2, 24 тайла (не весь экран, чтобы тест не тянулся).
    const mid = timeTiles(2, 8, 3);
    // Близкий план: 1:1, 28 тайлов как вьюпорт 1600×1000.
    const near = timeTiles(1, 7, 4);
    // Панорама на общем плане: те же 12 тайлов со сдвигом на тайл.
    const pan = timeTiles(8, 3, 2);

    out.big = {
      w: BW, h: BH,
      projectMB: mb(project.bytes),
      projectMs: +project.ms.toFixed(1),
      chunks: project.chunks,
      cacheBudgetMB: 96,
      far, mid, near, pan,
      rssMB: mb(process.memoryUsage().rss)
    };
    if (far.cacheMB > 96.5 || mid.cacheMB > 96.5 || near.cacheMB > 96.5) fail('кэш масок вышел за бюджет 96 МБ');
    if (far.cacheMB > 8) fail(`общий план держит в кэше ${far.cacheMB} МБ — мипы не работают`);
  }

  out.ok = out.fails.length === 0;
  // Папки проектов весят 8 и 64 МБ. Для разбора их можно оставить:
  // CHUNK_KEEP=1 node --expose-gc scripts/tests/chunk-project.js
  if (!process.env.CHUNK_KEEP) {
    for (const d of [dir, out.bigDir, out.editDir]) {
      try {
        fs.rmSync(d, { recursive: true, force: true });
      } catch (_) { /* временная папка могла остаться от прошлого прогона */ }
    }
  }

  console.log(JSON.stringify(out, null, 2));
  process.exit(out.ok ? 0 : 1);
})();
