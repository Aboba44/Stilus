'use strict';

/**
 * Шаг 1 спины: прототип шва чанков.
 *
 * Вопрос, на который отвечает скрипт: если рендерить карту не целиком, а
 * кусками — чанк владеет своими пикселями и читает соседей в радиусе R —
 * совпадёт ли картинка на стыке с монолитным рендером побитово?
 *
 * Монолит: один MapDoc на всю карту, поле расстояний по всей карте.
 * Чанки: два MapDoc'а, у каждого в маске только свой кусок плюс кольцо
 * шириной R от соседа. Всё остальное (seed, оформление, текстуры) одинаково.
 * Стык рендерится дважды и собирается: пиксели по одну сторону шва — из
 * первого чанка, по другую — из второго.
 *
 * Проверяется на двух направлениях шва, трёх зумах, трёх стилях (рваный край,
 * зерно, виньетка, текстуры) и на мазке кистью поперёк границы. Плюс два
 * контроля чувствительности: заведомо маленькое кольцо обязано разойтись, а
 * полоса вдоль шва обязана быть непустой (суша, вода, мазок).
 *
 * Готово, когда diff = 0 во всех честных случаях.
 *
 * node scripts/tests/seam-chunks.js
 * node scripts/tests/seam-chunks.js --realistic
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..', '..');

global.window = {};
global.document = {
  createElement: () => ({ width: 0, height: 0, getContext: () => null })
};
for (const file of ['appearance.js', 'mapdoc.js', 'worldgen.js', 'tectonics.js',
  'climate-transport.js', 'climate.js', 'ocean-flow.js', 'hydro.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(root, 'src', 'js', file), 'utf8'), { filename: file });
}

const { MapDoc, PRESETS, WorldGen, Hydro, Climate, Tectonics } = global.window.AF;
const preset = process.argv.includes('--realistic') ? 'realistic' : 'simple';

const W = 1600;
const H = 1000;
const SEAM_X = 800;
const SEAM_Y = 500;
const SEED = 20261127;
const HALO = 256; // кольцо чтения у честных случаев
const STRIP = 300; // ширина полосы вдоль шва, в мировых пикселях
const STEPS = [1, 0.5, 2];

/** Синтетическая текстура-плитка, чтобы проверить и текстурную ветку. */
function makeTexture(size) {
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) << 2;
      const v = 200 + 55 * Math.sin((x / size) * Math.PI * 2) * Math.cos((y / size) * Math.PI * 4);
      data[i] = v;
      data[i + 1] = v * 0.92;
      data[i + 2] = v * 0.8;
      data[i + 3] = 255;
    }
  }
  return { w: size, h: size, data };
}

const TEXTURE = makeTexture(32);

const STYLES = [
  { name: 'обычный', style: { ragged: 0, grain: 0, vignette: 0, textureStrength: 0 } },
  { name: 'атмосфера', style: { ragged: 0.6, grain: 45, vignette: 35, textureStrength: 0 } },
  {
    name: 'текстуры',
    style: { ragged: 0.35, grain: 20, vignette: 15, textureStrength: 0.7, textureScale: 64, textureBlend: 'multiply' },
    textures: true
  }
];

/** Копия документа, которая знает только свой прямоугольник плюс кольцо. */
function makeChunk(source, box, halo, style, useTextures) {
  const doc = new MapDoc(W, H, PRESETS[0]);
  doc.seed = source.seed;
  doc.mask = new Uint8Array(W * H);
  const x0 = Math.max(0, box.x0 - halo);
  const x1 = Math.min(W, box.x1 + halo);
  const y0 = Math.max(0, box.y0 - halo);
  const y1 = Math.min(H, box.y1 + halo);
  for (let y = y0; y < y1; y++) {
    const from = y * W + x0;
    doc.mask.set(source.mask.subarray(from, y * W + x1), from);
  }
  // мир и оформление — общие для карты, а не для чанка
  doc.world = source.world;
  if (source.hydro) doc.setHydro(source.hydro);
  if (source.climate) doc.setClimate(source.climate);
  doc.setStyle(style);
  if (useTextures) doc.setTextures({ land: TEXTURE, water: TEXTURE });

  // Чанк строит поле расстояний только для своего прямоугольника плюс
  // собственное кольцо запаса — как это будет делать WorldDoc на диске.
  // Остальное поле остаётся нулями: рендер туда не заходит.
  doc.sdfW = Math.ceil(W / doc.SDF_STRIDE);
  doc.sdfH = Math.ceil(H / doc.SDF_STRIDE);
  doc.sdfHalf = new Float32Array(doc.sdfW * doc.sdfH);
  doc.updateSdf(box.x0, box.y0, box.x1, box.y1);
  return doc;
}

const img = (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) });

function diffImages(a, b) {
  let pixels = 0;
  let maxDelta = 0;
  let first = null;
  for (let i = 0; i < a.data.length; i += 4) {
    let d = 0;
    for (let c = 0; c < 4; c++) {
      const v = Math.abs(a.data[i + c] - b.data[i + c]);
      if (v > d) d = v;
    }
    if (d > 0) {
      pixels++;
      if (d > maxDelta) maxDelta = d;
      if (!first) first = [(i >> 2) % a.width, ((i >> 2) / a.width) | 0];
    }
  }
  return { pixels, maxDelta, first };
}

/** Рендер полосы вдоль шва: (axis, seam) задаёт положение, size — размер. */
function stripRect(axis, seam, size, stride) {
  const out = Math.round(size / stride);
  const span = out * stride;
  if (axis === 'x') {
    return { out, wx0: seam - span / 2, wy0: Math.round((H - span) / 2), outW: out, outH: out };
  }
  return { out, wx0: Math.round((W - span) / 2), wy0: seam - span / 2, outW: out, outH: out };
}

/** Собрать полосу из двух чанков по принадлежности пикселя. */
function stitch(a, b, rect, axis, seam, stride) {
  const out = img(rect.outW, rect.outH);
  for (let oy = 0; oy < rect.outH; oy++) {
    for (let ox = 0; ox < rect.outW; ox++) {
      const x = rect.wx0 + ox * stride;
      const y = rect.wy0 + oy * stride;
      const takeA = axis === 'x' ? x < seam : y < seam;
      const src = takeA ? a : b;
      const i = (oy * rect.outW + ox) << 2;
      out.data[i] = src.data[i];
      out.data[i + 1] = src.data[i + 1];
      out.data[i + 2] = src.data[i + 2];
      out.data[i + 3] = src.data[i + 3];
    }
  }
  return out;
}

(async () => {
  const world = await WorldGen.generate(
    { w: W, h: H, seed: SEED, landShare: 0.32, clusters: 3, continents: 5, plates: 10, islands: 0.55, coast: 0.65, rivers: 0 },
    () => {}
  );

  // База: один документ на всю карту. Два мазка пересекают обе будущие границы —
  // именно их и должно быть видно на стыке, если что-то поедет.
  const base = new MapDoc(W, H, PRESETS[0]);
  base.applyWorld(world);
  base.seed = SEED;
  const before = Uint8Array.from(base.mask);
  base.paintSegment(SEAM_X - 90, 520, SEAM_X + 90, 470, { radius: 90, strength: 1, softness: 0.6, mode: 'land' });
  base.paintSegment(700, SEAM_Y - 80, 760, SEAM_Y + 80, { radius: 70, strength: 1, softness: 0.6, mode: 'water' });
  let painted = 0;
  for (let i = 0; i < base.mask.length; i++) if (base.mask[i] !== before[i]) painted++;

  // Гидросеть — реки-полилинии, а озёра вырезаются в маске. И то, и другое
  // пересекает шов, и он обязан рендериться одинаково.
  const hydro = Hydro.build({
    mask: base.mask, w: W, h: H, seed: SEED, rivers: 0.45, carveLakes: true,
    world, widthKm: 40000, tectonics: 1, plates: world.plates, hotspots: world.hotspots,
    crust: world.params.crust, tectonicVersion: Tectonics.VERSION,
    climate: { equator: 0.5, heat: 0, wet: 1, v: Climate.VERSION, seasonVersion: Climate.SEASON_VERSION,
      preset, quality: 'standard', tilt: 23.5 }
  });
  if (hydro.carvedMask) base.mask = hydro.carvedMask;
  // У монолита и участков общее поле в мировых координатах.
  base.setClimate(hydro.climate);
  // Болото через шов: сгенерированные болота могут не попасть ровно на стык,
  // поэтому добавляем явный полигон поперёк обеих границ. Он лежит на
  // заболоченной суше, но рендер сам режет его по суше (d > 0).
  hydro.marshes = hydro.marshes || [];
  hydro.marshes.push({
    id: 9001,
    pts: [[720, 440], [880, 450], [900, 560], [770, 590], [700, 520]],
    density: 0.85,
    source: 'gen',
    name: null
  });
  hydro.marshes.push({
    id: 9002,
    pts: [[760, 450], [840, 470], [820, 540], [740, 520]],
    density: 0.55,
    source: 'gen',
    name: null
  });
  base.setHydro(hydro);

  const out = {
    preset, climateVersion: base.climate?.version,
    seamX: SEAM_X,
    seamY: SEAM_Y,
    halo: HALO,
    paintedPixels: painted,
    rivers: hydro.rivers.length,
    marshes: hydro.marshes.length,
    lakesCarved: hydro.stats.lakesCarved || 0,
    cases: [],
    fails: []
  };
  if (painted < 5000) out.fails.push(`мазок почти не изменил маску: ${painted} px`);
  if (!hydro.rivers.length) out.fails.push('гидросеть не построилась — шов рек не проверяется');
  if (!hydro.marshes.length) out.fails.push('болота не сгенерировались — шов болот не проверяется');
  if (base.climate?.settings?.preset !== preset || !base.climate?.ocean) out.fails.push('нет климатической сетки');
  if (preset === 'realistic' && !base.climate?.ocean?.depth) out.fails.push('нет данных о глубине');

  // Контроль: болото обязано реально менять картинку, иначе diff = 0 на шве
  // ничего не доказывает.
  {
    const rw = 220;
    const rh = 220;
    const rx = 690;
    const ry = 390;
    const a = img(rw, rh);
    base.renderInto(a, rw, rh, rx, ry, 1);
    const saved = hydro.marshes;
    hydro.marshes = [];
    base.setHydro(hydro);
    const b = img(rw, rh);
    base.renderInto(b, rw, rh, rx, ry, 1);
    hydro.marshes = saved;
    base.setHydro(hydro);
    const md = diffImages(a, b);
    out.marshPixels = md.pixels;
    if (md.pixels < 300) out.fails.push(`болото не рисуется: изменилось ${md.pixels} px`);
    const bare = img(rw, rh);
    base.setClimate(null);
    base.renderInto(bare, rw, rh, rx, ry, 1);
    base.setClimate(hydro.climate);
    out.climatePixels = diffImages(a, bare).pixels;
    if (!out.climatePixels) out.fails.push('отключение климата не изменило полосу стыка');
  }

  const axes = [
    { axis: 'x', seam: SEAM_X, left: { x0: 0, x1: SEAM_X, y0: 0, y1: H }, right: { x0: SEAM_X, x1: W, y0: 0, y1: H } },
    { axis: 'y', seam: SEAM_Y, left: { x0: 0, x1: W, y0: 0, y1: SEAM_Y }, right: { x0: 0, x1: W, y0: SEAM_Y, y1: H } }
  ];

  for (const ax of axes) {
    for (const variant of STYLES) {
      base.setStyle(variant.style);
      base.setTextures(variant.textures ? { land: TEXTURE, water: TEXTURE } : null);
      base.rebuildSdfAll();
      const a = makeChunk(base, ax.left, HALO, variant.style, variant.textures);
      const b = makeChunk(base, ax.right, HALO, variant.style, variant.textures);

      for (const stride of STEPS) {
        const rect = stripRect(ax.axis, ax.seam, STRIP, stride);
        const ref = img(rect.outW, rect.outH);
        base.renderInto(ref, rect.outW, rect.outH, rect.wx0, rect.wy0, stride);

        const ia = img(rect.outW, rect.outH);
        a.renderInto(ia, rect.outW, rect.outH, rect.wx0, rect.wy0, stride);
        const ib = img(rect.outW, rect.outH);
        b.renderInto(ib, rect.outW, rect.outH, rect.wx0, rect.wy0, stride);

        const stitched = stitch(ia, ib, rect, ax.axis, ax.seam, stride);
        const d = diffImages(ref, stitched);
        out.cases.push({ seam: ax.axis, style: variant.name, stride, diffPixels: d.pixels, maxDelta: d.maxDelta, first: d.first });
        if (d.pixels > 0) {
          out.fails.push(`шов ${ax.axis}, ${variant.name}, зум 1:${1 / stride} — ${d.pixels} px (дельта ${d.maxDelta})`);
        }

        // полоса не должна быть однородной: океан без суши и без мазка ничего не проверяет
        if (stride === 1 && variant.name === 'обычный') {
          const landShare = countLand(base.mask, rect);
          out.landShare = landShare;
          if (landShare < 0.05) out.fails.push(`шов ${ax.axis}: в полосе почти нет суши (${(landShare * 100).toFixed(1)}%)`);
          if (landShare > 0.95) out.fails.push(`шов ${ax.axis}: в полосе почти нет воды`);
        }
      }
    }
  }

  // Контроль чувствительности: кольцо 8 px обязано дать расхождение.
  base.setStyle(STYLES[0].style);
  base.setTextures(null);
  base.rebuildSdfAll();
  const rect = stripRect('x', SEAM_X, STRIP, 1);
  const ref = img(rect.outW, rect.outH);
  base.renderInto(ref, rect.outW, rect.outH, rect.wx0, rect.wy0, 1);
  const tightL = makeChunk(base, axes[0].left, 8, STYLES[0].style, false);
  const tightR = makeChunk(base, axes[0].right, 8, STYLES[0].style, false);
  const ta = img(rect.outW, rect.outH);
  tightL.renderInto(ta, rect.outW, rect.outH, rect.wx0, rect.wy0, 1);
  const tb = img(rect.outW, rect.outH);
  tightR.renderInto(tb, rect.outW, rect.outH, rect.wx0, rect.wy0, 1);
  const blind = diffImages(ref, stitch(ta, tb, rect, 'x', SEAM_X, 1));
  out.control = { halo: 8, diffPixels: blind.pixels, maxDelta: blind.maxDelta };
  if (blind.pixels === 0) out.fails.push('контроль с кольцом 8 px не разошёлся — тест слепой');

  // Где порог кольца? Нужно не «побольше», а конкретное число: от него зависит,
  // сколько соседей читать с диска на каждый чанк.
  out.haloSweep = [];
  for (const halo of [16, 24, 32, 48, 64, 96]) {
    const cl = makeChunk(base, axes[0].left, halo, STYLES[0].style, false);
    const cr = makeChunk(base, axes[0].right, halo, STYLES[0].style, false);
    const ia = img(rect.outW, rect.outH);
    cl.renderInto(ia, rect.outW, rect.outH, rect.wx0, rect.wy0, 1);
    const ib = img(rect.outW, rect.outH);
    cr.renderInto(ib, rect.outW, rect.outH, rect.wx0, rect.wy0, 1);
    const d = diffImages(ref, stitch(ia, ib, rect, 'x', SEAM_X, 1));
    out.haloSweep.push({ halo, diffPixels: d.pixels, maxDelta: d.maxDelta });
  }
  const firstClean = out.haloSweep.find((h) => h.diffPixels === 0);
  if (!firstClean) out.fails.push('ни одно кольцо из свипа не дало чистый шов');
  else if (firstClean.halo !== out.haloSweep[0].halo) out.firstCleanHalo = firstClean.halo;

  out.ok = out.fails.length === 0;
  console.log(JSON.stringify(out, null, 2));
  process.exit(out.ok ? 0 : 1);
})();

// У тёмного леса и воды бывает одинаковая яркость. Берём реальные
// пиксели маски в проверяемой полосе при шаге 1.
function countLand(mask, { wx0, wy0, outW, outH }) {
  let land = 0;
  for (let y = wy0; y < wy0 + outH; y++) {
    for (let x = wx0; x < wx0 + outW; x++) if (mask[y * W + x] >= 128) land++;
  }
  return land / (outW * outH);
}
