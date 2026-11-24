'use strict';

/**
 * Headless-проверка рендера карты: гоняет MapDoc в Node без окна и сохраняет PNG.
 * Используется для быстрой итерации по внешнему виду суши/моря.
 *
 * Запуск:  node scripts/render-test.js [out.png] [width] [height]
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const vm = require('vm');

const root = path.resolve(__dirname, '..');

// ------------------------------------------------------------- PNG-энкодер

const crcTable = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(rgba, w, h) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    for (let x = 0; x < w; x++) {
      const s = (y * w + x) * 4;
      const d = y * (w * 3 + 1) + 1 + x * 3;
      raw[d] = rgba[s];
      raw[d + 1] = rgba[s + 1];
      raw[d + 2] = rgba[s + 2];
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 6 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

// ------------------------------------------------------- фейковый canvas

function makeDoc(width, height) {
  let imageData = null;
  const ctx = {
    createImageData: (w, h) => {
      imageData = { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
      return imageData;
    },
    putImageData: () => {}
  };

  global.window = global.window || {};
  global.document = {
    createElement: () => ({
      width: 0,
      height: 0,
      getContext: () => ctx
    })
  };

  const code = fs.readFileSync(path.join(root, 'src', 'js', 'mapdoc.js'), 'utf8');
  vm.runInThisContext(code, { filename: 'mapdoc.js' });

  const MapDoc = global.window.AF.MapDoc;
  const PRESETS = global.window.AF.PRESETS;
  const doc = new MapDoc(width, height, PRESETS[0]);
  doc.seed = 12345;
  return { doc, imageData: () => imageData };
}

function profile(ctx, data, w, y) {
  // печатает цвет вдоль строки в районе берега
  const row = [];
  for (let x = 0; x < w; x += 1) {
    const i = (y * w + x) * 4;
    row.push([data[i], data[i + 1], data[i + 2]]);
  }
  return row;
}

const out = process.argv[2] || path.join(root, 'shots', 'headless.png');
const W = Number(process.argv[3] || 1200);
const H = Number(process.argv[4] || 800);

const t0 = Date.now();
const { doc, imageData } = makeDoc(W, H);
const tInit = Date.now() - t0;

const t1 = Date.now();
doc.generateLand({ coverage: 0.42 });
const tGen = Date.now() - t1;

const img = imageData();
fs.writeFileSync(out, encodePng(img.data, W, H));

// опциональный кроп с увеличением: node render-test.js out.png 1200 800 cx cy cw ch scale
const cropArgs = process.argv.slice(5).map(Number);
if (cropArgs.length >= 5) {
  const [cx, cy, cw, ch, scale] = cropArgs;
  const outW = Math.round(cw * scale);
  const outH = Math.round(ch * scale);
  const buf = new Uint8ClampedArray(outW * outH * 4);
  for (let y = 0; y < outH; y++) {
    const sy = Math.min(H - 1, cy + Math.floor(y / scale));
    for (let x = 0; x < outW; x++) {
      const sx = Math.min(W - 1, cx + Math.floor(x / scale));
      const s = (sy * W + sx) * 4;
      const dst = (y * outW + x) * 4;
      buf[dst] = img.data[s];
      buf[dst + 1] = img.data[s + 1];
      buf[dst + 2] = img.data[s + 2];
      buf[dst + 3] = 255;
    }
  }
  const cropPath = out.replace(/\.png$/, '-crop.png');
  fs.writeFileSync(cropPath, encodePng(buf, outW, outH));
  console.log('crop:', cropPath);
}

// немного статистики и профиль через берег
const row = profile(null, img.data, W, Math.floor(H / 2));
const transitions = [];
for (let x = 1; x < W; x++) {
  const a = row[x - 1];
  const b = row[x];
  const d = Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
  if (d > 24) transitions.push({ x, from: a, to: b, delta: d });
}

console.log(JSON.stringify({
  out,
  size: [W, H],
  initMs: tInit,
  genMs: tGen,
  landShare: Number(doc.countLand().toFixed(3)),
  transitionsOnMidRow: transitions.slice(0, 6).map((t) => ({ x: t.x, from: t.from.join(','), to: t.to.join(','), delta: t.delta }))
}, null, 2));
