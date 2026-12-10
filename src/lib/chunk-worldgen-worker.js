'use strict';

const fs = require('fs');
const { parentPort, workerData } = require('worker_threads');
const Gen = require('./chunk-worldgen');
const Files = require('./chunk-files');

function hash2(ix, iy, seed) {
  let n = Math.imul(ix | 0, 374761393) + Math.imul(iy | 0, 668265263) + Math.imul(seed | 0, 1442695041);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  n ^= n >>> 16;
  return (n >>> 0) / 4294967296;
}

function noise2(x, y, seed) {
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const fx0 = x - x0, fy0 = y - y0;
  const fx = fx0 * fx0 * (3 - 2 * fx0), fy = fy0 * fy0 * (3 - 2 * fy0);
  const top = hash2(x0, y0, seed) * (1 - fx) + hash2(x0 + 1, y0, seed) * fx;
  const bottom = hash2(x0, y0 + 1, seed) * (1 - fx) + hash2(x0 + 1, y0 + 1, seed) * fx;
  return top * (1 - fy) + bottom * fy;
}

function run() {
  const { dir, index, coarseW, coarseH, worldW, worldH, seed } = workerData;
  const coarse = new Uint8Array(workerData.coarseMask);
  const chunk = Files.CHUNK, levels = Files.LEVELS;
  fs.mkdirSync(dir, { recursive: true });
  Files.ensureChunkDirs(dir, levels);
  const sdf = Gen.blurSdf(Gen.signedDistance(coarse, coarseW, coarseH), coarseW, coarseH);
  const scale = worldW / coarseW;
  if (Math.abs(worldH / coarseH - scale) > 1e-9) throw new Error('Масштаб грубой маски по осям не совпадает');
  const cols = Math.ceil(worldW / chunk), rows = Math.ceil(worldH / chunk);
  const rowStart = Number.isInteger(workerData.rowStart) ? workerData.rowStart : 0;
  const rowStep = Number.isInteger(workerData.rowStep) ? workerData.rowStep : 1;
  const assignedRows = Math.max(0, Math.ceil((rows - rowStart) / rowStep));
  const total = cols * assignedRows;
  let stored = 0, bytes = 0, done = 0;
  for (let cy = rowStart; cy < rows; cy += rowStep) {
    for (let cx = 0; cx < cols; cx++) {
      const result = Gen.makeMask({ sdf, sdfW: coarseW, sdfH: coarseH, scale, seed, noise2,
        x0: cx * chunk, y0: cy * chunk, w: chunk, h: chunk });
      if (result.landPixels > 0) {
        bytes += Files.writeChunkData(dir, chunk, cx, cy, result.mask, levels);
        stored++;
      }
      done++;
      if (done === total || done % 4 === 0) parentPort.postMessage({ type: 'progress', done, total, stored });
    }
  }
  if (workerData.writeIndex !== false) fs.writeFileSync(require('path').join(dir, 'index.json'), JSON.stringify(index), 'utf8');
  parentPort.postMessage({ type: 'done', chunks: total, stored, bytes });
}

try { run(); } catch (err) { parentPort.postMessage({ type: 'error', error: String((err && err.stack) || err) }); }
