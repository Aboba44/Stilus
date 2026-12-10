'use strict';
const assert = require('assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { PngStream } = require('../../src/lib/png-stream');

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stilus-png-stream-'));
  try {
    const target = path.join(dir, 'out.png');
    fs.writeFileSync(target, 'старая версия');
    const png = new PngStream(target, 3, 3);
    const pixels = Uint8Array.from({ length: 36 }, (_, i) => (i * 17) & 255);
    await png.write(pixels.subarray(0, 24), 2);
    assert.equal(fs.readFileSync(target, 'utf8'), 'старая версия');
    await png.write(pixels.subarray(24), 1);
    await png.finish();
    const data = fs.readFileSync(target);
    assert.deepEqual([...data.subarray(0, 8)], [137,80,78,71,13,10,26,10]);
    const idat = [];
    let offset = 8;
    while (offset < data.length) {
      const length = data.readUInt32BE(offset), type = data.toString('ascii', offset + 4, offset + 8);
      if (type === 'IDAT') idat.push(data.subarray(offset + 8, offset + 8 + length));
      offset += 12 + length;
    }
    const raw = zlib.inflateSync(Buffer.concat(idat));
    for (let y = 0; y < 3; y++) {
      assert.equal(raw[y * 13], 0);
      assert.deepEqual(raw.subarray(y * 13 + 1, y * 13 + 13), Buffer.from(pixels.subarray(y * 12, y * 12 + 12)));
    }
    const failed = new PngStream(target, 3, 3);
    await assert.rejects(failed.write(pixels, 4), /полоса/);
    failed.abort();
    assert.deepEqual(fs.readFileSync(target), data);
    console.log(JSON.stringify({ ok: true }));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
})().catch(err => { console.error(err); process.exitCode = 1; });
