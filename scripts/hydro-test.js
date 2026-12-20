'use strict';

/**
 * Headless-проверка гидросети: реки, озёра, география, шов отрисовки.
 *
 * Строит мир (без растровых рек), считает векторную гидросеть, рендерит PNG и
 * печатает метрики. Падает с ненулевым кодом, если нарушены пороги — как
 * gen-test для силуэтов.
 *
 * Запуск: node scripts/hydro-test.js [out.png] [w] [h] [seed]
 * Переменные: WORLD_TYPE, RIVERS.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { encodePng } = require('./lib/png');

const root = path.resolve(__dirname, '..');

global.window = {};
let full = null;
let sheetW = 0;
let sheetH = 0;

global.document = {
  createElement: () => {
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => ({
        createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
        putImageData: (img, dx, dy) => {
          if (!full) {
            sheetW = canvas.width;
            sheetH = canvas.height;
            full = new Uint8ClampedArray(sheetW * sheetH * 4);
          }
          for (let y = 0; y < img.height; y++) {
            const src = img.data.subarray(y * img.width * 4, (y + 1) * img.width * 4);
            full.set(src, ((dy + y) * sheetW + dx) * 4);
          }
        }
      })
    };
    return canvas;
  }
};

for (const file of ['appearance.js', 'mapdoc.js', 'worldgen.js', 'hydro.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(root, 'src', 'js', file), 'utf8'), { filename: file });
}

const { MapDoc, PRESETS, WorldGen, WorldTypes, Hydro } = global.window.AF;

const out = process.argv[2] || path.join(root, 'shots', 'hydro.png');
const W = Number(process.argv[3] || 1600);
const H = Number(process.argv[4] || 1000);
const seed = Number(process.argv[5] || 20261127);
// Для этого seed у Пангеи есть впадины с питающими реками.
const type = process.env.WORLD_TYPE || 'pangaea';
const density = process.env.RIVERS != null ? Number(process.env.RIVERS) : 0.45;

const failures = [];
const fail = (msg) => failures.push(msg);

/** Уровень воды по точке; у подпруженных озёр сырой рельеф ниже перелива. */
function cellElev(hydro, x, y) {
  if (hydro._filledAt) return hydro._filledAt(x, y);
  const e = hydro._elev;
  if (!e) return 0;
  const g = hydro._grid;
  const gx = Math.min(g.gw - 1, Math.max(0, Math.round(x / g.cell - 0.5)));
  const gy = Math.min(g.gh - 1, Math.max(0, Math.round(y / g.cell - 0.5)));
  return e[gy * g.gw + gx];
}

function widthSpan(w) {
  if (typeof w === 'number') return w;
  if (!Array.isArray(w) || !w.length) return 0;
  return Math.max(...w);
}

function analyze(hydro, inputMask) {
  const mouths = { sea: 0, lake: 0, junction: 0, basin: 0 };
  let length = 0;
  let segs = 0;
  let uphill = 0;
  let maxRise = 0;
  let widthBreaks = 0;
  let outside = 0;
  for (const r of hydro.rivers) {
    mouths[r.mouth.type] = (mouths[r.mouth.type] || 0) + 1;
    if (!(r.w[1] >= r.w[0])) widthBreaks++;
    if (Array.isArray(r.w)) {
      for (let k = 1; k < r.w.length; k++) if (r.w[k] < r.w[k - 1] - 1e-6) widthBreaks++;
    }
    for (let i = 1; i < r.pts.length; i++) {
      const a = r.pts[i - 1];
      const b = r.pts[i];
      length += Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (a[0] < 0 || a[1] < 0 || a[0] > W || a[1] > H) outside++;
      const ea = cellElev(hydro, a[0], a[1]);
      const eb = cellElev(hydro, b[0], b[1]);
      if (ea < 0 || eb < 0) continue;
      segs++;
      const rise = eb - ea;
      if (rise > 0.02) {
        uphill++;
        if (rise > maxRise) maxRise = rise;
      }
    }
  }
  // Озёра больше не объекты: считаем, сколько суши вырезано в маске.
  let carvedWater = 0;
  if (hydro.carvedMask && inputMask) {
    for (let i = 0; i < inputMask.length; i++) {
      if (inputMask[i] >= 128 && hydro.carvedMask[i] < 128) carvedWater++;
    }
  }
  return {
    rivers: hydro.rivers.length,
    lengthPx: Math.round(length),
    lengthPerMp: +(length / ((W * H) / 1e6)).toFixed(0),
    mouths,
    widthBreaks,
    outside,
    uphillSegs: uphill,
    segs,
    uphillShare: +(uphill / Math.max(1, segs)).toFixed(4),
    maxRise: +maxRise.toFixed(3),
    lakesCarved: hydro.stats.lakesCarved || 0,
    existingLakes: (hydro._lakes || []).length,
    marshes: (hydro.marshes || []).length,
    marshArea: hydro.stats.marshArea || 0,
    marshMs: hydro.stats.marshMs || 0,
    carvedWater,
    maxW: Math.max(0, ...hydro.rivers.map((r) => widthSpan(r.w))),
    buildMs: hydro.stats.buildMs
  };
}

/** Шов: полоса, отрисованная двумя частями, должна совпасть с целой. */
function seamDiff(doc) {
  const stride = 1;
  const x0 = Math.floor(doc.w * 0.3);
  const y0 = Math.floor(doc.h * 0.3);
  const w = 360;
  const h = 240;
  const whole = { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
  doc.renderInto(whole, w, h, x0, y0, stride);
  const leftW = 137;
  const left = { width: leftW, height: h, data: new Uint8ClampedArray(leftW * h * 4) };
  const right = { width: w - leftW, height: h, data: new Uint8ClampedArray((w - leftW) * h * 4) };
  doc.renderInto(left, leftW, h, x0, y0, stride);
  doc.renderInto(right, w - leftW, h, x0 + leftW, y0, stride);
  let diff = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = (y * w + x) * 4;
      const src = x < leftW ? left.data : right.data;
      const sp = x < leftW ? (y * leftW + x) * 4 : (y * (w - leftW) + (x - leftW)) * 4;
      if (whole.data[p] !== src[sp] || whole.data[p + 1] !== src[sp + 1] || whole.data[p + 2] !== src[sp + 2]) diff++;
    }
  }
  return diff;
}

(async () => {
  const P = WorldTypes[type] || WorldTypes.clusters;
  const t0 = Date.now();
  const world = await WorldGen.generate(
    {
      w: W, h: H, seed, worldType: type,
      landShare: P.land / 100, clusters: P.clusters, continents: P.continents,
      plates: 10, islands: 0.55, coast: 0.65, rivers: 0
    },
    () => {}
  );
  const genMs = Date.now() - t0;

  const t1 = Date.now();
  const hydro = Hydro.build({ mask: world.mask, w: W, h: H, seed, rivers: density, carveLakes: true });
  const buildMs = Date.now() - t1;

  const m = analyze(hydro, world.mask);
  const lands = world.stats.land;

  if (m.rivers < 20) fail(`слишком мало рек: ${m.rivers}`);
  if (m.marshes < 1) fail('болота не сгенерировались');
  if (m.mouths.basin > m.rivers * 0.02) fail(`реки обрываются в суше: ${m.mouths.basin}`);
  if (m.widthBreaks > 0) fail(`ширина убывает вниз по течению: ${m.widthBreaks} рек`);
  if (m.outside > 0) fail(`точки за пределами листа: ${m.outside}`);
  if (m.uphillShare > 0.02) fail(`реки в гору: ${(m.uphillShare * 100).toFixed(1)} % сегментов`);
  // Впадин выше порога может не быть: тогда озёра в маске уже есть от
  // генератора, и вырезать нечего. Отдельно вырезание проверяет lakes-carve.
  if (m.lakesCarved < 1 && m.existingLakes < 1) fail('озёра не вырезались: нет впадин');
  if (m.carvedWater <= 0 && m.existingLakes < 1) fail('маска не изменилась: озёра не стали водой');

  // ---- рендер и шов
  const doc = new MapDoc(W, H, PRESETS[0]);
  doc.seed = seed;
  doc.applyWorld({ seed, params: world.params, plates: world.plates, hotspots: world.hotspots, river: null, mask: hydro.carvedMask || world.mask });
  doc.setHydro(hydro);
  doc.rebuildSdfAll();

  const seam = seamDiff(doc);
  if (seam !== 0) fail(`шов отрисовки воды: ${seam} пикселей`);

  const t2 = Date.now();
  doc.renderAllToCanvas();
  const renderMs = Date.now() - t2;

  if (!full) throw new Error('карта не отрисовалась');
  fs.writeFileSync(out, encodePng(full, sheetW, sheetH));

  const report = {
    type,
    size: `${W}×${H}`,
    seed,
    density,
    cell: hydro.cell,
    grid: `${hydro.gw}×${hydro.gh}`,
    genMs,
    buildMs,
    renderMs,
    seamDiff: seam,
    landShare: +lands.toFixed(3),
    ...m,
    png: path.relative(root, out)
  };
  console.log(JSON.stringify(report, null, 1));

  if (failures.length) {
    console.error('\nНЕ ПРОШЛО:');
    for (const f of failures) console.error(' • ' + f);
    process.exit(1);
  }
  console.log('\nОК');
})();
