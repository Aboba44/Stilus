'use strict';
const assert = require('assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const chunks = require('../../src/lib/chunk-files');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stilus-chunk-save-'));
const size = 16;
const fill = value => new Uint8Array(size * size).fill(value);
const batch = [{ cx: 0, cy: 0, data: fill(40) }, { cx: 1, cy: 0, data: fill(200) }];
const rename = fs.renameSync;
try {
  chunks.writeChunkData(dir, size, 0, 0, fill(10), 5);
  chunks.writeChunkData(dir, size, 1, 0, fill(20), 5);
  let replacements = 0;
  fs.renameSync = (src, dst) => {
    if (String(dst).includes(`${path.sep}chunks${path.sep}`) && ++replacements === 3) throw new Error('сбой записи');
    return rename(src, dst);
  };
  assert.throws(() => chunks.saveChunks(dir, size, batch), /сбой записи/);
  fs.renameSync = rename;
  assert.equal(chunks.readChunk(dir, 0, 0, 0, size)[0], 40);
  assert.equal(chunks.readChunk(dir, 0, 0, 2, size)[0], 10);
  assert.equal(chunks.readChunk(dir, 1, 0, 0, size)[0], 20);
  assert.equal(chunks.recoverSave(dir), true);
  for (const entry of batch) {
    for (let level = 0; level < 5; level++) {
      assert.equal(chunks.readChunk(dir, entry.cx, entry.cy, level, size)[0], entry.data[0]);
    }
  }
  assert.equal(chunks.recoverSave(dir), false);
  assert.throws(() => chunks.saveChunks(dir, size, [batch[0], batch[0]]), /Повторный/);
  // Сбой при подготовке: прежняя версия проекта остаётся нетронутой.
  fs.renameSync = (src, dst) => {
    if (String(dst).endsWith(`${path.sep}manifest.json`)) throw new Error('сбой подготовки');
    return rename(src, dst);
  };
  assert.throws(() => chunks.saveChunks(dir, size, [{ cx: 0, cy: 0, data: fill(90) }]), /сбой подготовки/);
  fs.renameSync = rename;
  assert.equal(chunks.readChunk(dir, 0, 0, 0, size)[0], 40);
  assert.equal(chunks.recoverSave(dir), false);
  console.log(JSON.stringify({ ok: true }));
} finally {
  fs.renameSync = rename;
  fs.rmSync(dir, { recursive: true, force: true });
}
