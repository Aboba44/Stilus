'use strict';

/**
 * Модель библиотеки ассетов: обход, пути, размеры по заголовку, ключи кэша,
 * метаданные набора. Без Electron и DOM.
 *
 *   node scripts/tests/assets.js
 */

const assert = require('assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const A = require('../../src/lib/asset-files');

const root = path.resolve(__dirname, '..', '..');
const sampleDir = path.join(root, 'assets-samples');
const samplePng = path.join(sampleDir, 'mountains', 'peak-01.png');

function jpegBuffer(w, h) {
  return Buffer.from([
    0xff, 0xd8,
    0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
    0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x64, 0x00, 0xc8,
    0x03, 0x01, 0x11, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01
  ]);
}

function webpVp8l(w, h) {
  const bits = (w - 1) | ((h - 1) << 14);
  const buf = Buffer.alloc(30);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(22, 4);
  buf.write('WEBP', 8, 'ascii');
  buf.write('VP8L', 12, 'ascii');
  buf.writeUInt32LE(10, 16);
  buf[20] = 0x2f;
  buf.writeUInt32LE(bits >>> 0, 21);
  return buf;
}

function webpVp8x(w, h) {
  const buf = Buffer.alloc(30);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(22, 4);
  buf.write('WEBP', 8, 'ascii');
  buf.write('VP8X', 12, 'ascii');
  buf.writeUInt32LE(10, 16);
  buf[20] = 0;
  buf[21] = buf[22] = buf[23] = 0;
  buf[24] = (w - 1) & 0xff;
  buf[25] = ((w - 1) >> 8) & 0xff;
  buf[26] = ((w - 1) >> 16) & 0xff;
  buf[27] = (h - 1) & 0xff;
  buf[28] = ((h - 1) >> 8) & 0xff;
  buf[29] = ((h - 1) >> 16) & 0xff;
  return buf;
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'stilus-assets-'));
const checks = [];
const check = (name, fn) => {
  fn();
  checks.push(name);
};

try {
  // 1. Относительные пути.
  check('cleanRel принимает нормальные пути', () => {
    assert.equal(A.cleanRel('trees/oak.png'), 'trees/oak.png');
    assert.equal(A.cleanRel('trees\\oak.png'), 'trees/oak.png');
    assert.equal(A.cleanRel('root.png'), 'root.png');
  });
  check('cleanRel режет побег из папки', () => {
    for (const bad of ['', null, undefined, '../x.png', '/x.png', 'C:/x.png', 'a/../x.png', 'a//b.png', 'a/./b.png']) {
      assert.equal(A.cleanRel(bad), null, String(bad));
    }
  });

  const base = path.join(tmp, 'lib');
  fs.mkdirSync(path.join(base, 'trees'), { recursive: true });
  fs.mkdirSync(path.join(base, 'mountains', 'deep'), { recursive: true });
  fs.mkdirSync(path.join(base, '.hidden'), { recursive: true });
  fs.copyFileSync(samplePng, path.join(base, 'trees', 'oak.png'));
  fs.copyFileSync(samplePng, path.join(base, 'mountains', 'deep', 'peak.png'));
  fs.copyFileSync(samplePng, path.join(base, 'root.png'));
  fs.copyFileSync(samplePng, path.join(base, '.hidden', 'nope.png'));
  fs.writeFileSync(path.join(base, 'trees', '.wonderdraft_symbols'), JSON.stringify({
    name: 'Oak set', radius: 120, offset_x: 0, offset_y: -46, draw_mode: 'custom_colors'
  }), 'utf8');

  check('resolveRel не выходит за корень', () => {
    assert.equal(A.resolveRel(base, 'trees/oak.png'), path.join(base, 'trees', 'oak.png'));
    assert.equal(A.resolveRel(base, '../oak.png'), null);
    assert.equal(A.resolveRel(base, 'C:/Windows/win.ini'), null);
  });

  // 2. Скан без пикселей.
  (async () => {
    const lib = await A.scanLibrary(base);
    assert.equal(lib.dir, base);
    assert.equal(lib.items.length, 3);
    const rels = lib.items.map((i) => i.rel).sort();
    assert.deepEqual(rels, ['mountains/deep/peak.png', 'root.png', 'trees/oak.png']);
    const oak = lib.items.find((i) => i.rel === 'trees/oak.png');
    assert.equal(oak.name, 'oak');
    assert.equal(oak.group, 'trees');
    assert.equal(oak.ext, 'png');
    assert.ok(oak.file && path.isAbsolute(oak.file));
    // .wonderdraft_symbols лежит в trees, и там есть картинки — набор читается
    assert.deepEqual(Object.keys(lib.packs), ['trees']);
    assert.equal(lib.packs.trees.name, 'Oak set');
    assert.equal(lib.packs.trees.offsetY, -46);
    checks.push('scanLibrary: имена, группы, метаданные набора');

    // 3. Размеры по заголовку.
    const png = await A.imageSize(path.join(base, 'trees', 'oak.png'));
    assert.ok(png && png.w > 0 && png.h > 0);
    assert.deepEqual(A.imageSizeBuffer(jpegBuffer(200, 100)), { w: 200, h: 100 });
    assert.deepEqual(A.imageSizeBuffer(webpVp8l(200, 100)), { w: 200, h: 100 });
    assert.deepEqual(A.imageSizeBuffer(webpVp8x(320, 240)), { w: 320, h: 240 });
    assert.deepEqual(A.imageSizeBuffer(Buffer.from('<svg width="120" height="80"></svg>')), { w: 120, h: 80 });
    assert.deepEqual(A.imageSizeBuffer(Buffer.from('<svg viewBox="0 0 64 48"></svg>')), { w: 64, h: 48 });
    assert.equal(A.imageSizeBuffer(Buffer.from('not an image at all, really')), null);
    checks.push('imageSize: PNG / JPEG / WebP / SVG');

    // 4. Ключи и идентификаторы.
    const k1 = A.thumbKey('trees/oak.png', 1000, 10);
    assert.equal(k1, A.thumbKey('trees/oak.png', 1000, 10));
    assert.notEqual(k1, A.thumbKey('trees/oak.png', 1001, 10));
    assert.notEqual(k1, A.thumbKey('trees/oak.png', 1000, 11));
    assert.match(k1, /^[a-f0-9]{40}$/);
    const id1 = A.libraryId(base);
    assert.equal(id1, A.libraryId(base + path.sep));
    assert.match(id1, /^[a-f0-9]{12}$/);
    checks.push('thumbKey / libraryId');

    // 5. fileInfo и pack.
    const info = await A.fileInfo(path.join(base, 'trees', 'oak.png'));
    assert.equal(info.ok, true);
    assert.ok(info.size > 0 && info.mtime > 0 && info.w > 0 && info.h > 0);
    assert.equal((await A.fileInfo(path.join(base, 'missing.png'))).ok, false);
    assert.equal(A.normalizePack({ name: ' x ', radius: 1e9, offset_y: -1e9 }).radius, 10000);
    assert.equal(A.normalizePack({}), null);
    checks.push('fileInfo / normalizePack');

    console.log(JSON.stringify({ ok: true, checks }, null, 2));
  })().catch((err) => {
    console.error('FAIL', err);
    process.exitCode = 1;
  });
} finally {
  // удаляем после асинхронной части — отложенно, чтобы не мешать чтению
  process.on('exit', () => {
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* пусто */ }
  });
}
