'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Gen = require('../../src/lib/chunk-worldgen');
const Files = require('../../src/lib/chunk-files');

function noise2(x, y, seed) {
  const ix = Math.floor(x), iy = Math.floor(y), tx = x - ix, ty = y - iy;
  const smooth = t => t * t * (3 - 2 * t);
  const value = (a, b) => {
    let n = Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(seed, 1442695041);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  };
  const a = value(ix, iy) * (1 - smooth(tx)) + value(ix + 1, iy) * smooth(tx);
  const b = value(ix, iy + 1) * (1 - smooth(tx)) + value(ix + 1, iy + 1) * smooth(tx);
  return a * (1 - smooth(ty)) + b * smooth(ty);
}

const coarseW = 32, coarseH = 32, scale = 16, chunk = 128;
const coarse = new Uint8Array(coarseW * coarseH);
for (let y = 0; y < coarseH; y++) for (let x = 0; x < coarseW; x++) {
  const dx = x - 15.5, dy = y - 15.5;
  if (dx * dx + dy * dy < 115) coarse[y * coarseW + x] = 255;
}
const sdf = Gen.blurSdf(Gen.signedDistance(coarse, coarseW, coarseH), coarseW, coarseH);
const make = (cx, cy) => Gen.makeMask({ sdf, sdfW: coarseW, sdfH: coarseH, scale, seed: 42, noise2, x0: cx * chunk, y0: cy * chunk, w: chunk, h: chunk }).mask;
const left = make(1, 1), right = make(2, 1), whole = Gen.makeMask({ sdf, sdfW: coarseW, sdfH: coarseH, scale, seed: 42, noise2, x0: chunk, y0: chunk, w: chunk * 2, h: chunk }).mask;
for (let y = 0; y < chunk; y++) {
  assert.deepStrictEqual(left.subarray(y * chunk, y * chunk + chunk), whole.subarray(y * chunk * 2, y * chunk * 2 + chunk));
  assert.deepStrictEqual(right.subarray(y * chunk, y * chunk + chunk), whole.subarray(y * chunk * 2 + chunk, y * chunk * 2 + chunk * 2));
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stilus-chunk-worldgen-'));
try {
  const water = new Uint8Array(chunk * chunk);
  const land = new Uint8Array(chunk * chunk); land.fill(255);
  Files.writeChunkData(dir, chunk, 0, 0, land, 4);
  assert(Files.readChunk(dir, 0, 0, 0, chunk));
  assert.strictEqual(Files.writeChunkData(dir, chunk, 0, 0, water, 4), 0);
  for (let level = 0; level < 4; level++) assert.strictEqual(Files.readChunk(dir, 0, 0, level, chunk), null);
  assert(Gen.isAllWater(water));
  assert(!Gen.isAllWater(land));
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}

console.log(JSON.stringify({ ok: true, seamPixels: chunk * 2, sparseWater: true }));
