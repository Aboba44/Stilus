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

function makeDoc(width, height, presetIndex) {
  global.window = global.window || {};
  global.document = {
    createElement: () => ({
      width: 0,
      height: 0,
      getContext: () => ({ createImageData: () => null, putImageData: () => {} })
    })
  };

  // генератор живёт в worldgen.js, документ — в mapdoc.js; оформление — в appearance.js
  for (const file of ['appearance.js', 'mapdoc.js', 'worldgen.js', 'tectonics.js', 'climate.js', 'hydro.js', 'mountains.js']) {
    const code = fs.readFileSync(path.join(root, 'src', 'js', file), 'utf8');
    vm.runInThisContext(code, { filename: file });
  }

  const MapDoc = global.window.AF.MapDoc;
  const PRESETS = global.window.AF.PRESETS;
  const doc = new MapDoc(width, height, PRESETS[presetIndex] || PRESETS[0]);
  doc.seed = 12345;
  return doc;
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

// Флаги: --climate (климат и биомы), --type=clusters|supercontinent|… (тип мира),
// --strength=0…1 (сила цвета биомов), --heights (режим высот), --contours (горизонтали),
// --relief (отмывка рельефа).
// Позиционные аргументы — путь, ширина, высота, затем кроп.
const flags = process.argv.slice(2).filter((a) => a.startsWith('--'));
const positional = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const out = positional[0] || path.join(root, 'shots', 'headless.png');
// shots/ в git не лежит (это выгрузки), поэтому папку создаём сами:
// иначе первый запуск на чистом клоне падает с ENOENT.
fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
const W = Number(positional[1] || 1200);
const H = Number(positional[2] || 800);
const withClimate = flags.includes('--climate');
const typeFlag = flags.find((f) => f.startsWith('--type='));
const worldType = typeFlag ? typeFlag.slice('--type='.length) : null;
const presetFlag = flags.find((f) => f.startsWith('--preset='));
const presetIndex = presetFlag ? Number(presetFlag.slice('--preset='.length)) || 0 : 0;
// --strength=0…1: сила цвета биомов. Без флага — как в палитре (пергамент 0.55).
// Нужен, чтобы сравнить, насколько читаются оттенки, не трогая стиль.
const strengthFlag = flags.find((f) => f.startsWith('--strength='));
const strengthOverride = strengthFlag ? Number(strengthFlag.slice('--strength='.length)) : null;
// --heights: режим «Высоты» (суша красится высотой, а не биомом).
const withHeights = flags.includes('--heights');
const withContours = flags.includes('--contours');
const withRelief = flags.includes('--relief');

(async () => {
  const t0 = Date.now();
  const doc = makeDoc(W, H, presetIndex);
  const AF = global.window.AF;
  const tInit = Date.now() - t0;

  // мир строится тем же генератором, что и в программе: рендер-тест должен
  // показывать то, что человек увидит на экране, а не отдельную заглушку
  const t1 = Date.now();
  const P = worldType ? AF.WorldTypes[worldType] : null;
  const world = await AF.WorldGen.generate(
    {
      w: W,
      h: H,
      seed: doc.seed,
      landShare: P ? P.land / 100 : 0.42,
      ...(P ? { worldType, clusters: P.clusters, continents: P.continents } : {})
    },
    () => {}
  );
  doc.applyWorld(world);
  let climateMs = 0;
  if (withClimate) {
    const t = Date.now();
    const hydro = AF.Hydro.build({
      mask: world.mask,
      w: W,
      h: H,
      seed: doc.seed,
      rivers: 0.45,
      carveLakes: true,
      tectonics: 1,
      plates: world.plates,
      hotspots: world.hotspots,
      climate: { equator: 0.5, heat: 0, wet: 1, v: 2 }
    });
    if (hydro.carvedMask) doc.mask = hydro.carvedMask;
    doc.setHydro(hydro);
    // Горы — векторный слой, строится отдельно (как в приложении).
    if (AF.Mountains && AF.Mountains.build) {
      doc.setMountains(AF.Mountains.build({
        w: W,
        h: H,
        seed: doc.seed,
        mask: hydro.carvedMask || world.mask,
        tectonics: 1,
        plates: world.plates,
        hotspots: world.hotspots,
        terrain: hydro.terrain || null,
        tectonicData: hydro.tectonic || null,
        rivers: hydro.rivers || null
      }));
    }
    if (hydro.climate && Number.isFinite(strengthOverride)) {
      hydro.climate.strength = Math.max(0, Math.min(1, strengthOverride));
    }
    if (withHeights) doc.visibility.heights = true;
    if (withContours) doc.visibility.contours = true;
    if (withRelief) doc.visibility.relief = true;
    doc.setClimate(hydro.climate);
    doc.rebuildSdfAll();
    climateMs = Date.now() - t;
  }
  const tGen = Date.now() - t1;

  const t2 = Date.now();
  const img = { width: W, height: H, data: new Uint8ClampedArray(W * H * 4) };
  doc.renderInto(img, W, H, 0, 0, 1);
  const tRender = Date.now() - t2;

  fs.writeFileSync(out, encodePng(img.data, W, H));

  // опциональный кроп с увеличением: node render-test.js out.png 1200 800 cx cy cw ch scale
  const cropArgs = positional.slice(3).map(Number);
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

  let land = 0;
  for (let i = 0; i < doc.mask.length; i++) if (doc.mask[i] > 127) land++;

  console.log(JSON.stringify({
    out,
    size: [W, H],
    initMs: tInit,
    genMs: tGen,
    climateMs,
    renderMs: tRender,
    landShare: Number((land / doc.mask.length).toFixed(3)),
    transitionsOnMidRow: transitions.slice(0, 6).map((t) => ({ x: t.x, from: t.from.join(','), to: t.to.join(','), delta: t.delta }))
  }, null, 2));
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
