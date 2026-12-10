'use strict';
// Проверка большого PNG без полного изображения в памяти; принимает и незаконченный файл.
const fs = require('fs');
const zlib = require('zlib');
const crypto = require('crypto');
const file = process.argv[2];
const points = [[0,0],[1023,63],[1024,63],[1023,64],[1024,64],
  [16383,16383],[16384,16383],[16383,16384],[16384,16384],[32767,32767]];
(async () => {
  const fd = fs.openSync(file, 'r');
  const size = fs.fstatSync(fd).size;
  const header = Buffer.alloc(33);
  fs.readSync(fd, header, 0, 33, 0);
  if (header.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') throw new Error('Не PNG');
  const width = header.readUInt32BE(16), height = header.readUInt32BE(20);
  const stride = width * 4 + 1;
  const samples = points.map(([x,y]) => ({x,y,rgba:[], start:y * stride + 1 + x * 4}));
  const regions = [{ x: 896, y: 896 }, { x: 16256, y: 16256 }].map(r => ({ ...r, hash: crypto.createHash('sha256'), bytes: 0 }));
  let rawBytes = 0, finished = false;
  const inflate = zlib.createInflate();
  inflate.on('data', buf => {
    for (const s of samples) {
      const from = Math.max(s.start, rawBytes), to = Math.min(s.start + 4, rawBytes + buf.length);
      for (let i = from; i < to; i++) s.rgba.push(buf[i - rawBytes]);
    }
    for (const r of regions) {
      const first = Math.max(r.y, Math.floor(rawBytes / stride));
      const last = Math.min(r.y + 255, Math.floor((rawBytes + buf.length - 1) / stride));
      for (let y = first; y <= last; y++) {
        const start = y * stride + 1 + r.x * 4;
        const from = Math.max(start, rawBytes), to = Math.min(start + 1024, rawBytes + buf.length);
        if (to > from) { r.hash.update(buf.subarray(from - rawBytes, to - rawBytes)); r.bytes += to - from; }
      }
    }
    rawBytes += buf.length;
  });
  inflate.on('error', () => {});
  const b = Buffer.alloc(65536), h = Buffer.alloc(8);
  let offset = 8;
  while (offset + 12 <= size) {
    fs.readSync(fd, h, 0, 8, offset);
    const len = h.readUInt32BE(0), type = h.toString('ascii', 4, 8);
    if (offset + 12 + len > size) break;
    if (type === 'IDAT') {
      let done = 0;
      while (done < len) {
        const count = Math.min(b.length, len - done);
        fs.readSync(fd, b, 0, count, offset + 8 + done);
        await new Promise((resolve, reject) => inflate.write(b.subarray(0, count), err => err ? reject(err) : resolve()));
        done += count;
      }
    }
    if (type === 'IEND') { finished = true; break; }
    offset += len + 12;
  }
  if (finished) await new Promise((resolve, reject) => { inflate.once('end', resolve); inflate.once('error', reject); inflate.end(); });
  else inflate.destroy();
  fs.closeSync(fd);
  console.log(JSON.stringify({ width, height, finished, rows: Math.floor(rawBytes / stride), compressedBytes:size,
    samples:samples.filter(s => s.rgba.length === 4).map(({x,y,rgba}) => ({x,y,rgba})),
    regions:regions.filter(r => r.bytes === 256 * 256 * 4).map(r => ({x:r.x,y:r.y,sha256:r.hash.digest('hex')})) }));
})().catch(err => { console.error(err); process.exitCode = 1; });
