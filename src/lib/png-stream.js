'use strict';

// Потоковый RGBA PNG: в памяти только поступившая полоса и буферы zlib.
const fs = require('fs');
const zlib = require('zlib');
const path = require('path');

const table = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  table[n] = c >>> 0;
}
function crc32(type, data) {
  let crc = 0xffffffff;
  for (const buf of [type, data]) for (const b of buf) crc = table[(crc ^ b) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

class PngStream {
  constructor(target, width, height) {
    if (!Number.isInteger(width) || width < 1 || width > 32768 || !Number.isInteger(height) || height < 1 || height > 2147483647) throw new Error('Неверный размер PNG');
    this.target = target;
    this.width = width;
    this.height = height;
    this.rows = 0;
    this.tmp = path.join(path.dirname(target), `.${path.basename(target)}.${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}.tmp`);
    this.fd = null;
    try {
      this.fd = fs.openSync(this.tmp, 'wx');
      fs.writeSync(this.fd, Buffer.from([137,80,78,71,13,10,26,10]));
      const ihdr = Buffer.alloc(13);
      ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
      ihdr[8] = 8; ihdr[9] = 6;
      this.chunk('IHDR', ihdr);
      this.deflate = zlib.createDeflate();
      this.error = null;
      this.deflate.on('error', err => { this.error = err; });
      this.deflate.on('data', data => {
        try { this.chunk('IDAT', data); } catch (err) { this.error = err; this.deflate.destroy(err); }
      });
    } catch (err) { this.abort(); throw err; }
  }
  chunk(name, data) {
    const type = Buffer.from(name, 'ascii');
    const head = Buffer.alloc(8), tail = Buffer.alloc(4);
    head.writeUInt32BE(data.length, 0); type.copy(head, 4);
    tail.writeUInt32BE(crc32(type, data), 0);
    for (const b of [head, data, tail]) {
      let offset = 0;
      while (offset < b.length) offset += fs.writeSync(this.fd, b, offset, b.length - offset);
    }
  }
  async write(data, rows) {
    if (this.error) throw this.error;
    if (!Number.isInteger(rows) || rows < 1 || rows > 64 || this.rows + rows > this.height || data.length !== this.width * rows * 4) throw new Error('Неверная полоса PNG');
    const stride = this.width * 4;
    const raw = Buffer.allocUnsafe((stride + 1) * rows);
    const input = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
    for (let y = 0; y < rows; y++) {
      raw[y * (stride + 1)] = 0;
      input.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
    }
    await new Promise((resolve, reject) => this.deflate.write(raw, err => err ? reject(err) : resolve()));
    if (this.error) throw this.error;
    this.rows += rows;
  }
  async finish() {
    if (this.rows !== this.height) throw new Error('PNG записан не полностью');
    await new Promise((resolve, reject) => {
      this.deflate.once('end', resolve);
      this.deflate.once('error', reject);
      this.deflate.end();
    });
    if (this.error) throw this.error;
    this.chunk('IEND', Buffer.alloc(0));
    fs.closeSync(this.fd); this.fd = null;
    fs.renameSync(this.tmp, this.target);
  }
  abort() {
    if (this.deflate) this.deflate.destroy();
    if (this.fd != null) { try { fs.closeSync(this.fd); } catch (_) {} this.fd = null; }
    try { fs.unlinkSync(this.tmp); } catch (_) {}
  }
}
module.exports = { PngStream };
