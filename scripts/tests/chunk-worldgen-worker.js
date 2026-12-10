'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Worker } = require('worker_threads');
const Files = require('../../src/lib/chunk-files');

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stilus-world-worker-'));
  try {
    const coarseW = 64, coarseH = 64, worldW = 2048, worldH = 2048;
    const coarse = new Uint8Array(coarseW * coarseH);
    for (let y = 0; y < coarseH; y++) for (let x = 0; x < coarseW; x++) {
      if ((x - 31) ** 2 + (y - 31) ** 2 < 280) coarse[y * coarseW + x] = 255;
    }
    const messages = [];
    const result = await new Promise((resolve, reject) => {
      const worker = new Worker(path.join(__dirname, '../../src/lib/chunk-worldgen-worker.js'), { workerData: {
        dir, index: { format: 'chunk-project', w: worldW, h: worldH, seed: 91, chunk: 1024, levels: 7 },
        coarseW, coarseH, worldW, worldH, seed: 91, coarseMask: coarse.buffer
      }});
      worker.on('message', msg => { messages.push(msg); if (msg.type === 'done') resolve(msg); if (msg.type === 'error') reject(new Error(msg.error)); });
      worker.on('error', reject);
    });
    assert.strictEqual(result.chunks, 4);
    assert(messages.some(m => m.type === 'progress' && m.done === 4));
    assert.strictEqual(Files.readIndex(dir).format, 'chunk-project');
    let present = 0;
    for (let cy = 0; cy < 2; cy++) for (let cx = 0; cx < 2; cx++) if (Files.readChunk(dir, cx, cy, 0)) present++;
    assert.strictEqual(present, result.stored);
    console.log(JSON.stringify({ ok: true, chunks: result.chunks, stored: result.stored, bytes: result.bytes }));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

main().catch(err => { console.error(err); process.exitCode = 1; });
