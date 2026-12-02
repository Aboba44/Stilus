'use strict';

/**
 * Спайк: можно ли генерировать мир 32768² по чанкам.
 *
 * Идея (AGENTS.md §12): «грубый глобальный слой + деталь чанка из него».
 * Здесь проверяется минимальный вариант:
 *
 *   1. Грубый слой 2048² считается один раз существующим генератором
 *      (`WorldGen.generate`) и гидросетью (`Hydro.build`) — это ~4 Мп, а не
 *      1 Гп целевого мира. Озёра вырезаются в маске, реки остаются глобальным
 *      векторным слоем. В файл ложатся маска, знаковое поле расстояний (SDF),
 *      высота и реки.
 *
 *   2. Чанк 1024² — чистая функция от seed, coarse-SDF и номера чанка:
 *      SDF читается билинейно и переводится в мировые пиксели (×16), к нему
 *      прибавляется фрактальный шум в мировых координатах. Полной маски
 *      32768² не существует нигде; каждый чанк живёт в своём изоляте
 *      (`worker_threads`) и отдаёт буфер 1 МБ.
 *
 *   3. Проверки: шов по x и по y, регион 4096² из 16 независимых чанков против
 *      одного прохода, детерминизм, контрольный сдвиг (иначе тест слепой),
 *      реки через шов, замеры времени и RSS.
 *
 * Запуск:
 *   node scripts/tests/chunk-spike.js            # переиспользовать coarse-файл
 *   node scripts/tests/chunk-spike.js --rebuild  # пересобрать coarse-слой
 *   node --expose-gc scripts/tests/chunk-spike.js
 *
 * Артефакты — в %TEMP%\stilus-chunk-spike и `shots/chunk-spike-mask.png`.
 * В приложение и формат проекта этот скрипт ничего не добавляет.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const zlib = require('zlib');
const crypto = require('crypto');
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');

const ROOT = path.resolve(__dirname, '..', '..');
const WORLD = 32768;
const COARSE = 2048; // 16 мировых пикселей на клетку coarse-слоя
const SCALE = WORLD / COARSE;
const CHUNK = 1024;
const SEED = 20261202;
const SPIKE_VERSION = 2;
const CACHE_DIR = path.join(os.tmpdir(), 'stilus-chunk-spike');
const COARSE_FILE = path.join(CACHE_DIR, `coarse-${COARSE}-${SEED}.bin`);
const PREVIEW_FILE = path.join(ROOT, 'shots', 'chunk-spike-mask.png');
let sharedSdf = null;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const mb = (bytes) => +(bytes / (1024 * 1024)).toFixed(1);
const ms = (v) => +v.toFixed(1);
const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

if (isMainThread) {
  main().catch((err) => {
    console.error(err && err.stack ? err.stack : err);
    process.exitCode = 1;
  });
} else {
  runWorker();
}

// ------------------------------------------------------------------ общее

/** Загрузить модули AF так же, как это делают остальные headless-проверки. */
function loadModules(files) {
  global.window = global.window || {};
  global.document = global.document || {
    createElement: () => ({ width: 0, height: 0, getContext: () => null })
  };
  for (const file of files) {
    const src = fs.readFileSync(path.join(ROOT, 'src', 'js', file), 'utf8');
    vm.runInThisContext(src, { filename: file });
  }
  return global.window.AF;
}

/**
 * Знаковое поле расстояний до берега в клетках coarse-слоя.
 * Плюс — суша, минус — вода. Считается преобразованием Фельзеншвальба:
 * два прохода (столбцы, строки) на каждую сторону.
 */
function signedDistance(mask, w, h) {
  const n = w * h;
  const waterTarget = new Uint8Array(n);
  const landTarget = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (mask[i] >= 128) landTarget[i] = 1; // суша: ищем расстояние до воды
    else waterTarget[i] = 1; // вода: ищем расстояние до суши
  }
  const dWater = edt2d(waterTarget, w, h);
  const dLand = edt2d(landTarget, w, h);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = mask[i] >= 128 ? dWater[i] : -dLand[i];
  return out;
}

function edt1d(f, n, out, v, z) {
  let k = 0;
  v[0] = 0;
  z[0] = -Infinity;
  z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    const fq = f[q] + q * q;
    let s = (fq - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) {
      k--;
      s = (fq - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const dq = q - v[k];
    out[q] = dq * dq + f[v[k]];
  }
}

function edt2d(target, w, h) {
  const INF = 1e20;
  const n = w * h;
  const f = new Float64Array(n);
  for (let i = 0; i < n; i++) f[i] = target[i] ? 0 : INF;
  const maxN = Math.max(w, h);
  const v = new Int32Array(maxN);
  const z = new Float64Array(maxN + 1);
  const col = new Float64Array(maxN);
  const out = new Float64Array(maxN);
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) col[y] = f[y * w + x];
    edt1d(col, h, out, v, z);
    for (let y = 0; y < h; y++) f[y * w + x] = out[y];
  }
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) col[x] = f[row + x];
    edt1d(col, w, out, v, z);
    for (let x = 0; x < w; x++) f[row + x] = out[x];
  }
  const res = new Float32Array(n);
  res.set(f);
  return res;
}

// ------------------------------------------------------------ генерация чанка

/**
 * Деталь берега: фрактальный шум в МИРОВЫХ координатах. Максимальная
 * амплитуда ~50 px; длины волн 700/260/64/13 px, чтобы на 1:1 был и крупный
 * залив, и мелкая изрезанность. От номера чанка ничего не зависит.
 */
function coastNoise(wx, wy, seed) {
  const nz = global.window.AF.noise.noise2;
  return (
    (nz(wx / 700, wy / 700, seed + 9100) - 0.5) * 2 * 20 +
    (nz(wx / 260, wy / 260, seed + 9101) - 0.5) * 2 * 18 +
    (nz(wx / 64, wy / 64, seed + 9102) - 0.5) * 2 * 9 +
    (nz(wx / 13, wy / 13, seed + 9103) - 0.5) * 2 * 8
  );
}

/** Суша в детальном чанке в одной точке мира (без построения маски). */
function detailedLandAt(wx, wy, sdf) {
  const fx = wx / SCALE - 0.5;
  const fy = wy / SCALE - 0.5;
  const d = sampleSdf(sdf, COARSE, COARSE, fx, fy) * SCALE;
  return d + coastNoise(wx, wy, SEED) > 0;
}

/**
 * Сдвинуть устья sea/lake к ближайшей детальной воде. Притоки (junction) и
 * сухие русла (basin) не трогаем: они и должны кончаться на суше.
 */
function snapMouths(rivers, sdf) {
  let moved = 0;
  let movedSea = 0;
  let movedLake = 0;
  let unresolved = 0;
  let unresolvedSea = 0;
  let unresolvedLake = 0;
  let maxShift = 0;
  const TAU = Math.PI * 2;
  for (const river of rivers) {
    const type = river.mouth && river.mouth.type;
    if (type !== 'sea' && type !== 'lake') continue;
    const p = river.pts[river.pts.length - 1];
    if (!p || !detailedLandAt(p[0], p[1], sdf)) continue;
    let best = null;
    let bestD = Infinity;
    // Сначала продолжаем русло по последнему направлению: так устье уходит
    // в воду естественно, а не прыгает вбок. Конус ±40° — на случай, если
    // берег сдвинулся сильнее, чем поворот русла.
    const prev = river.pts[river.pts.length - 2] || [p[0] - 1, p[1]];
    let dx = p[0] - prev[0];
    let dy = p[1] - prev[1];
    if (!(Math.abs(dx) + Math.abs(dy) > 0.01)) {
      dx = 1;
      dy = 0;
    }
    const base = Math.atan2(dy, dx);
    for (const da of [0, -0.35, 0.35, -0.7, 0.7]) {
      const ux = Math.cos(base + da);
      const uy = Math.sin(base + da);
      for (let dist = 2; dist <= 192; dist += 2) {
        const qx = p[0] + ux * dist;
        const qy = p[1] + uy * dist;
        if (qx < 0 || qy < 0 || qx >= WORLD || qy >= WORLD) break;
        if (!detailedLandAt(qx, qy, sdf)) {
          if (dist < bestD) {
            best = [qx, qy];
            bestD = dist;
          }
          break;
        }
      }
    }
    // Запасной вариант — ближайшая вода по кругу.
    if (!best) {
      for (let rad = 2; rad <= 192 && !best; rad += 2) {
        for (let a = 0; a < 32; a++) {
          const ang = (a / 32) * TAU;
          const q = [p[0] + Math.cos(ang) * rad, p[1] + Math.sin(ang) * rad];
          if (q[0] < 0 || q[1] < 0 || q[0] >= WORLD || q[1] >= WORLD) continue;
          if (!detailedLandAt(q[0], q[1], sdf)) {
            best = q;
            bestD = rad;
            break;
          }
        }
      }
    }
    if (best) {
      p[0] = best[0];
      p[1] = best[1];
      moved++;
      if (type === 'sea') movedSea++;
      else movedLake++;
      if (bestD > maxShift) maxShift = bestD;
    } else {
      unresolved++;
      if (type === 'sea') unresolvedSea++;
      else unresolvedLake++;
    }
  }
  return { moved, movedSea, movedLake, unresolved, unresolvedSea, unresolvedLake, maxShift };
}

function sampleSdf(sdf, sw, sh, fx, fy) {
  let x0;
  let x1;
  let tx;
  if (fx <= 0) {
    x0 = 0;
    x1 = 0;
    tx = 0;
  } else if (fx >= sw - 1) {
    x0 = sw - 1;
    x1 = sw - 1;
    tx = 0;
  } else {
    x0 = Math.floor(fx);
    x1 = x0 + 1;
    tx = fx - x0;
  }
  let y0;
  let y1;
  let ty;
  if (fy <= 0) {
    y0 = 0;
    y1 = 0;
    ty = 0;
  } else if (fy >= sh - 1) {
    y0 = sh - 1;
    y1 = sh - 1;
    ty = 0;
  } else {
    y0 = Math.floor(fy);
    y1 = y0 + 1;
    ty = fy - y0;
  }
  const a = sdf[y0 * sw + x0];
  const b = sdf[y0 * sw + x1];
  const c = sdf[y1 * sw + x0];
  const d = sdf[y1 * sw + x1];
  const top = a + (b - a) * tx;
  const bot = c + (d - c) * tx;
  return top + (bot - top) * ty;
}

/**
 * Сгенерировать прямоугольник мира из coarse-SDF (без уборки).
 * @param {{sdf:Float32Array,sdfW:number,sdfH:number,scale:number,seed:number,
 *          x0:number,y0:number,w:number,h:number,shift?:number}} o
 */
function makeMaskRaw(o) {
  const { sdf, sdfW, sdfH, scale, seed } = o;
  const w = o.w;
  const h = o.h;
  const shift = o.shift || 0;
  const out = new Uint8Array(w * h);
  // Веса по x не зависят от строки — считаем один раз на прямоугольник.
  const sx0 = new Int32Array(w);
  const sx1 = new Int32Array(w);
  const stx = new Float32Array(w);
  for (let x = 0; x < w; x++) {
    const fx = (o.x0 + x + 0.5 + shift) / scale - 0.5;
    if (fx <= 0) {
      sx0[x] = 0;
      sx1[x] = 0;
      stx[x] = 0;
    } else if (fx >= sdfW - 1) {
      sx0[x] = sdfW - 1;
      sx1[x] = sdfW - 1;
      stx[x] = 0;
    } else {
      sx0[x] = Math.floor(fx);
      sx1[x] = sx0[x] + 1;
      stx[x] = fx - sx0[x];
    }
  }
  let land = 0;
  const nz = global.window.AF.noise.noise2;
  for (let y = 0; y < h; y++) {
    const wy = o.y0 + y + 0.5;
    const fy = wy / scale - 0.5;
    let y0;
    let y1;
    let ty;
    if (fy <= 0) {
      y0 = 0;
      y1 = 0;
      ty = 0;
    } else if (fy >= sdfH - 1) {
      y0 = sdfH - 1;
      y1 = sdfH - 1;
      ty = 0;
    } else {
      y0 = Math.floor(fy);
      y1 = y0 + 1;
      ty = fy - y0;
    }
    const rowA = y0 * sdfW;
    const rowB = y1 * sdfW;
    const rowOut = y * w;
    for (let x = 0; x < w; x++) {
      const x0 = sx0[x];
      const x1 = sx1[x];
      const tx = stx[x];
      const a = sdf[rowA + x0];
      const b = sdf[rowA + x1];
      const c = sdf[rowB + x0];
      const d = sdf[rowB + x1];
      const top = a + (b - a) * tx;
      const bot = c + (d - c) * tx;
      const dist = (top + (bot - top) * ty) * scale;
      const wx = o.x0 + x + 0.5 + shift;
      const detail =
        (nz(wx / 700, wy / 700, seed + 9100) - 0.5) * 2 * 20 +
        (nz(wx / 260, wy / 260, seed + 9101) - 0.5) * 2 * 18 +
        (nz(wx / 64, wy / 64, seed + 9102) - 0.5) * 2 * 9 +
        (nz(wx / 13, wy / 13, seed + 9103) - 0.5) * 2 * 8;
      const v = dist + detail;
      if (v > 0) {
        out[rowOut + x] = 255;
        land++;
      }
    }
  }
  return { mask: out, land: land / (w * h) };
}

/**
 * Убрать однопиксельные крошки фильтром большинства 3×3: одиночный пиксель,
 * блок 2×2 и полоса в 1 px исчезают; острова 3×3 и больше остаются. Фильтр
 * локальный, поэтому шва не создаёт по построению; кольцо 1 px нужно только
 * чтобы у границы чанка были настоящие соседи. Суммы раздельные (3 по x,
 * затем 3 по y), иначе на 1 Мп фильтр стоит заметно дороже.
 */
function majority3(mask, w, h) {
  const hsum = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    if (w === 1) {
      hsum[row] = mask[row] >> 7;
      continue;
    }
    hsum[row] = (mask[row] >> 7) + (mask[row] >> 7) + (mask[row + 1] >> 7);
    for (let x = 1; x < w - 1; x++) {
      hsum[row + x] = (mask[row + x - 1] >> 7) + (mask[row + x] >> 7) + (mask[row + x + 1] >> 7);
    }
    hsum[row + w - 1] = (mask[row + w - 2] >> 7) + (mask[row + w - 1] >> 7) + (mask[row + w - 1] >> 7);
  }
  const out = new Uint8Array(w * h);
  if (h === 1) {
    for (let x = 0; x < w; x++) out[x] = hsum[x] * 3 >= 5 ? 255 : 0;
    return out;
  }
  for (let x = 0; x < w; x++) {
    out[x] = (hsum[x] + hsum[x] + hsum[w + x]) >= 5 ? 255 : 0;
    out[(h - 1) * w + x] = (hsum[(h - 2) * w + x] + hsum[(h - 1) * w + x] + hsum[(h - 1) * w + x]) >= 5 ? 255 : 0;
  }
  for (let y = 1; y < h - 1; y++) {
    const a = (y - 1) * w;
    const b = y * w;
    const c = (y + 1) * w;
    for (let x = 0; x < w; x++) out[b + x] = (hsum[a + x] + hsum[b + x] + hsum[c + x]) >= 5 ? 255 : 0;
  }
  return out;
}

/** Прямоугольник мира с уборкой крошек (по умолчанию) или без неё. */
function makeMask(o) {
  if (o.clean === false) return makeMaskRaw(o);
  const pad = 1;
  const w = o.w;
  const h = o.h;
  const raw = makeMaskRaw({ ...o, x0: o.x0 - pad, y0: o.y0 - pad, w: w + pad * 2, h: h + pad * 2 });
  const cleaned = majority3(raw.mask, w + pad * 2, h + pad * 2);
  const out = new Uint8Array(w * h);
  let land = 0;
  for (let y = 0; y < h; y++) {
    const src = (y + pad) * (w + pad * 2) + pad;
    out.set(cleaned.subarray(src, src + w), y * w);
  }
  for (let i = 0; i < out.length; i++) if (out[i] >= 128) land++;
  return { mask: out, land: land / (w * h) };
}

// ------------------------------------------------------------------ coarse

/**
 * Сгладить SDF coarse-слоя. Без этого берег — лесенка из клеток 16 px:
 * билинейная выборка расстояний не восстанавливает субпиксельную границу,
 * а честно повторяет ступеньки бинарной маски. Два прохода 3×3 дают радиус
 * ~2 клетки (32 px), дальше деталь добавляет шум.
 */
function blurSdf(src, w, h, passes = 2) {
  const n = w * h;
  let a = new Float32Array(src);
  let b = new Float32Array(n);
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < h; y++) {
      const y0 = y > 0 ? y - 1 : 0;
      const y1 = y + 1 < h ? y + 1 : h - 1;
      const r0 = y0 * w;
      const r1 = y * w;
      const r2 = y1 * w;
      for (let x = 0; x < w; x++) {
        const x0 = x > 0 ? x - 1 : 0;
        const x1 = x + 1 < w ? x + 1 : w - 1;
        b[r1 + x] =
          (a[r0 + x0] + a[r0 + x] + a[r0 + x1] +
            a[r1 + x0] + a[r1 + x] + a[r1 + x1] +
            a[r2 + x0] + a[r2 + x] + a[r2 + x1]) / 9;
      }
    }
    const t = a;
    a = b;
    b = t;
  }
  return a;
}

async function buildCoarse() {
  const AF = loadModules(['appearance.js', 'mapdoc.js', 'worldgen.js', 'tectonics.js', 'hydro.js']);
  const t0 = performance.now();
  let world = await AF.WorldGen.generate({
    w: COARSE,
    h: COARSE,
    seed: SEED,
    worldType: 'clusters',
    landShare: 0.3,
    plates: 12,
    islands: 0.5,
    coast: 0.6,
    rivers: 0.6
  });
  const worldMs = performance.now() - t0;
  const worldPeak = process.resourceUsage().maxRSS;
  const mask0 = world.mask;
  const plates = world.plates;
  const hotspots = world.hotspots;
  // Высота — 1 байт на клетку: для климата в спайке не нужна, но пусть
  // грубый слой будет полным (маска + высота), как в §12.
  let hMin = Infinity;
  let hMax = -Infinity;
  for (let i = 0; i < mask0.length; i++) {
    const v = world.height[i];
    if (v > 0) {
      if (v < hMin) hMin = v;
      if (v > hMax) hMax = v;
    }
  }
  const height = new Uint8Array(COARSE * COARSE);
  for (let i = 0; i < mask0.length; i++) {
    const v = world.height[i];
    if (v > 0 && hMax > hMin) height[i] = clamp(Math.round(((v - hMin) / (hMax - hMin)) * 255), 0, 255);
  }
  const landCoarse = (() => {
    let c = 0;
    for (let i = 0; i < mask0.length; i++) if (mask0[i] >= 128) c++;
    return c / mask0.length;
  })();
  const worldBytes = COARSE * COARSE;
  world = null;
  if (global.gc) global.gc();

  const t1 = performance.now();
  let hydro = AF.Hydro.build({
    mask: mask0,
    w: COARSE,
    h: COARSE,
    seed: SEED,
    rivers: 0.6,
    widthKm: 40000,
    carveLakes: true,
    tectonics: 1,
    plates,
    hotspots
  });
  const hydroMs = performance.now() - t1;
  const hydroPeak = process.resourceUsage().maxRSS;
  const mask = hydro.carvedMask || mask0;
  const lakes = hydro.stats ? hydro.stats.lakesCarved || 0 : 0;
  const hydroRivers = hydro.rivers || [];
  hydro = null;
  if (global.gc) global.gc();

  const t2 = performance.now();
  const sdf = blurSdf(signedDistance(mask, COARSE, COARSE), COARSE, COARSE, 1);
  const sdfMs = performance.now() - t2;
  const sdfPeak = process.resourceUsage().maxRSS;

  // Реки — глобальный вектор в мировых координатах. Ширину не тащим: в спайке
  // важна геометрия, а не косметика; для превью хватит порядка.
  const rivers = (hydroRivers || []).map((r) => ({
    pts: (r.pts || []).map((p) => [p[0] * SCALE, p[1] * SCALE]),
    order: r.order || 1,
    mouth: r.mouth ? { type: r.mouth.type } : null,
    delta: !!r.delta
  })).filter((r) => r.pts.length >= 2);
  // Устье считалось по coarse-маске, а берег в чанке сдвинут шумом на ±50 px.
  // Без правки половина устьев оказывается на суше; это не шов, но видимый
  // обрыв реки. Локальный сдвиг устья к ближайшей детальной воде — дешёвая
  // проверка, что такая правка вообще возможна.
  const snap = snapMouths(rivers, sdf);
  const riverCount = rivers.length;
  const riversJson = Buffer.from(JSON.stringify(rivers));

  const meta = {
    magic: 'stilus-chunk-spike',
    version: SPIKE_VERSION,
    world: WORLD,
    coarse: COARSE,
    scale: SCALE,
    seed: SEED,
    landCoarse,
    lakes,
    riverCount,
    mouthSnap: snap,
    heightMin: hMin,
    heightMax: hMax,
    riversBytes: riversJson.length,
    maskBytes: worldBytes,
    sdfBytes: worldBytes * 4,
    heightBytes: worldBytes,
    coarsePeakKb: Math.round(sdfPeak)
  };
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  const header = Buffer.from(JSON.stringify(meta));
  const head = Buffer.alloc(4);
  head.writeUInt32LE(header.length, 0);
  const pad = (4 - ((4 + header.length) % 4)) % 4;
  const file = Buffer.concat([
    head,
    header,
    Buffer.alloc(pad),
    Buffer.from(mask.buffer, mask.byteOffset, mask.byteLength),
    Buffer.from(sdf.buffer, sdf.byteOffset, sdf.byteLength),
    Buffer.from(height.buffer, height.byteOffset, height.byteLength),
    riversJson
  ]);
  fs.writeFileSync(COARSE_FILE, file);
  return {
    meta,
    mask,
    sdf,
    height,
    rivers,
    riversJson,
    fileBytes: file.length,
    worldMs,
    hydroMs,
    sdfMs,
    worldPeak,
    hydroPeak,
    sdfPeak
  };
}

function readCoarse() {
  const buf = fs.readFileSync(COARSE_FILE);
  const len = buf.readUInt32LE(0);
  const meta = JSON.parse(buf.toString('utf8', 4, 4 + len));
  if (meta.magic !== 'stilus-chunk-spike' || meta.version !== SPIKE_VERSION) {
    throw new Error('coarse-файл другого формата — запусти с --rebuild');
  }
  const n = meta.coarse * meta.coarse;
  const pad = (4 - ((4 + len) % 4)) % 4;
  let off = 4 + len + pad;
  const mask = new Uint8Array(n);
  mask.set(buf.subarray(off, off + n));
  off += n;
  const base = buf.byteOffset + off;
  let sdf;
  if (base % 4 === 0) {
    sdf = new Float32Array(buf.buffer, base, n);
  } else {
    sdf = new Float32Array(n);
    for (let i = 0; i < n; i++) sdf[i] = buf.readFloatLE(off + i * 4);
  }
  off += n * 4;
  const height = new Uint8Array(n);
  height.set(buf.subarray(off, off + n));
  const rivers = JSON.parse(buf.toString('utf8', off + n));
  return { meta, mask, sdf, height, rivers, fileBytes: buf.length };
}

// ---------------------------------------------------------------- worker

function runWorker() {
  const AF = loadModules(['appearance.js', 'mapdoc.js']);
  if (workerData.batch) {
    runBatchWorker();
    return;
  }
  const sdf = new Float32Array(workerData.sdf);
  const t0 = performance.now();
  const res = makeMask({
    sdf,
    sdfW: workerData.coarse,
    sdfH: workerData.coarse,
    scale: workerData.scale,
    seed: workerData.seed,
    x0: workerData.x0,
    y0: workerData.y0,
    w: workerData.w,
    h: workerData.h,
    shift: workerData.shift || 0,
    clean: workerData.clean !== false
  });
  const genMs = performance.now() - t0;
  parentPort.postMessage(
    {
      mask: res.mask,
      land: res.land,
      genMs,
      hash: sha(res.mask),
      maxRss: process.resourceUsage().maxRSS
    },
    [res.mask.buffer]
  );
}

function runBatchWorker() {
  const sdf = new Float32Array(workerData.sdf);
  const t0 = performance.now();
  const hash = crypto.createHash('sha256');
  let land = 0;
  for (const c of workerData.batch) {
    const res = makeMask({
      sdf,
      sdfW: workerData.coarse,
      sdfH: workerData.coarse,
      scale: workerData.scale,
      seed: workerData.seed,
      x0: c.x0,
      y0: c.y0,
      w: CHUNK,
      h: CHUNK,
      clean: true
    });
    hash.update(res.mask);
    land += res.land;
  }
  parentPort.postMessage({
    count: workerData.batch.length,
    ms: performance.now() - t0,
    land,
    hash: hash.digest('hex'),
    maxRss: process.resourceUsage().maxRSS
  });
}

function ensureSharedSdf(sdf) {
  if (!sharedSdf) {
    sharedSdf = new SharedArrayBuffer(sdf.byteLength);
    new Float32Array(sharedSdf).set(sdf);
  }
  return sharedSdf;
}

function chunkInWorker(sdf, o) {
  return new Promise((resolve, reject) => {
    const sab = ensureSharedSdf(sdf);
    const t0 = performance.now();
    const worker = new Worker(__filename, {
      workerData: {
        sdf: sab,
        coarse: COARSE,
        scale: SCALE,
        seed: SEED,
        x0: o.x0,
        y0: o.y0,
        w: o.w,
        h: o.h,
        shift: o.shift || 0,
        clean: o.clean !== false
      }
    });
    let settled = false;
    const done = (fn, arg) => {
      if (settled) return;
      settled = true;
      worker.terminate();
      fn(arg);
    };
    worker.once('message', (m) => done(resolve, { ...m, wallMs: performance.now() - t0 }));
    worker.once('error', (e) => done(reject, e));
    worker.once('exit', (code) => {
      if (code !== 0) done(reject, new Error(`worker exit ${code}`));
    });
  });
}

function batchInWorker(sdf, batch) {
  return new Promise((resolve, reject) => {
    const sab = ensureSharedSdf(sdf);
    const t0 = performance.now();
    const worker = new Worker(__filename, {
      workerData: {
        sdf: sab,
        coarse: COARSE,
        scale: SCALE,
        seed: SEED,
        batch
      }
    });
    let settled = false;
    const done = (fn, arg) => {
      if (settled) return;
      settled = true;
      worker.terminate();
      fn(arg);
    };
    worker.once('message', (m) => done(resolve, { ...m, wallMs: performance.now() - t0 }));
    worker.once('error', (e) => done(reject, e));
    worker.once('exit', (code) => {
      if (code !== 0) done(reject, new Error(`worker exit ${code}`));
    });
  });
}

/**
 * Полный мир 32768²: 1024 чанка, два воркера, маски не хранятся — только
 * sha256 и доля суши. Это фактический прогон, а не экстраполяция.
 */
async function fullWorld(sdf) {
  const total = (WORLD / CHUNK) * (WORLD / CHUNK);
  const batches = [[], []];
  let i = 0;
  for (let cy = 0; cy < WORLD / CHUNK; cy++) {
    for (let cx = 0; cx < WORLD / CHUNK; cx++) {
      batches[i++ % 2].push({ x0: cx * CHUNK, y0: cy * CHUNK });
    }
  }
  const t0 = performance.now();
  const res = await Promise.all(batches.map((b) => batchInWorker(sdf, b)));
  const wall = performance.now() - t0;
  const hash = sha(Buffer.from(res.map((r) => r.hash).join('')));
  const land = res.reduce((s, r) => s + r.land, 0) / total;
  const cpu = res.reduce((s, r) => s + r.ms, 0);
  const peak = process.resourceUsage().maxRSS;
  console.log('');
  console.log(
    `ПОЛНЫЙ МИР: ${total} чанков, стена ${(wall / 1000).toFixed(1)} с, ${ms(cpu / total)} мс/чанк (CPU), суша ${(land * 100).toFixed(1)} %, sha256 ${hash.slice(0, 16)}…, пик RSS ${mb(peak * 1024)} МБ`
  );
  return {
    name: 'полный мир 32768² (1024 чанка)',
    ok: total === 1024 && res.every((r, idx) => r.count === batches[idx].length),
    diff: null,
    genMs: cpu,
    wallMs: wall,
    chunkMs: cpu / total,
    land,
    hash: hash.slice(0, 16),
    count: total
  };
}

async function regionFromChunks(sdf, x0, y0, w, h, opts = {}) {
  const out = new Uint8Array(w * h);
  const stats = [];
  for (let cy = 0; cy < h / CHUNK; cy++) {
    for (let cx = 0; cx < w / CHUNK; cx++) {
      const px = x0 + cx * CHUNK;
      const py = y0 + cy * CHUNK;
      const r = await chunkInWorker(sdf, {
        x0: px,
        y0: py,
        w: CHUNK,
        h: CHUNK,
        shift: opts.shift && opts.shift(cx, cy) ? opts.shift(cx, cy) : 0,
        clean: opts.clean !== false
      });
      // Копировать построчно: set() пишет подряд, а регион шире одного чанка.
      for (let y = 0; y < CHUNK; y++) {
        out.set(
          r.mask.subarray(y * CHUNK, (y + 1) * CHUNK),
          (cy * CHUNK + y) * w + cx * CHUNK
        );
      }
      stats.push({ px, py, ...r });
    }
  }
  return { mask: out, stats };
}

// ------------------------------------------------------------------ проверки

function diffMasks(a, b, w) {
  let pixels = 0;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -1;
  let maxY = -1;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) {
      pixels++;
      const x = i % w;
      const y = (i / w) | 0;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  return { pixels, bbox: pixels ? [minX, minY, maxX, maxY] : null };
}

function landShare(mask) {
  let c = 0;
  for (let i = 0; i < mask.length; i++) if (mask[i] >= 128) c++;
  return c / mask.length;
}

/**
 * Растеризация глобальных рек в прямоугольник мира. Простая, но
 * детерминированная: каждый пиксель считается от мировых координат, поэтому
 * разрезание прямоугольника на чанки не может дать другую картинку.
 */
function rasterRivers(rivers, x0, y0, w, h) {
  const out = new Uint8Array(w * h);
  const stamp = (px, py, r) => {
    const cx = Math.round(px);
    const cy = Math.round(py);
    const rr = r * r;
    for (let y = cy - r; y <= cy + r; y++) {
      if (y < y0 || y >= y0 + h) continue;
      const dy = y - py;
      for (let x = cx - r; x <= cx + r; x++) {
        if (x < x0 || x >= x0 + w) continue;
        const dx = x - px;
        if (dx * dx + dy * dy <= rr) out[(y - y0) * w + (x - x0)] = 255;
      }
    }
  };
  for (const river of rivers) {
    const pts = river.pts;
    const width = clamp(1 + (river.order || 1), 1, 5);
    for (let i = 1; i < pts.length; i++) {
      const ax = pts[i - 1][0];
      const ay = pts[i - 1][1];
      const bx = pts[i][0];
      const by = pts[i][1];
      const len = Math.hypot(bx - ax, by - ay);
      const steps = Math.max(1, Math.ceil(len));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        stamp(ax + (bx - ax) * t, ay + (by - ay) * t, width);
      }
    }
  }
  return out;
}

function riversCross(rivers, x0, y0, w, h) {
  let crossingX = 0;
  let crossingY = 0;
  for (const river of rivers) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of river.pts) {
      if (p[0] < minX) minX = p[0];
      if (p[0] > maxX) maxX = p[0];
      if (p[1] < minY) minY = p[1];
      if (p[1] > maxY) maxY = p[1];
    }
    if (maxX < x0 || minX > x0 + w || maxY < y0 || minY > y0 + h) continue;
    if (minX < x0 + w / 2 && maxX > x0 + w / 2) crossingX++;
    if (minY < y0 + h / 2 && maxY > y0 + h / 2) crossingY++;
  }
  return { crossingX, crossingY };
}

function mouthOnLand(rivers, sdf) {
  let onLand = 0;
  let total = 0;
  let worst = 0;
  let junction = 0;
  let basin = 0;
  for (const river of rivers) {
    const p = river.pts[river.pts.length - 1];
    if (!p) continue;
    const type = (river.mouth && river.mouth.type) || 'none';
    if (type === 'junction') {
      junction++;
      continue;
    }
    if (type === 'basin') {
      basin++;
      continue;
    }
    total++;
    const fx = p[0] / SCALE - 0.5;
    const fy = p[1] / SCALE - 0.5;
    const d = sampleSdf(sdf, COARSE, COARSE, fx, fy) * SCALE;
    const detail = coastNoise(p[0], p[1], SEED);
    if (d + detail > 0) {
      onLand++;
      if (d + detail > worst) worst = d + detail;
    }
  }
  return { onLand, total, worst, junction, basin };
}

// -------------------------------------------------------------------- PNG

let crcTable = null;
function crc32(buf) {
  if (!crcTable) {
    crcTable = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c;
    }
  }
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function writePng(file, w, h, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0))]));
}

function previewPng(file, mask, maskW, rivers, mx0, my0, wx0, wy0, w, h, sdf) {
  const riverCov = rasterRivers(rivers, wx0, wy0, w, h);
  const rgba = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const p = i * 4;
      const land = mask[(my0 + y) * maskW + (mx0 + x)] >= 128;
      let r = land ? 217 : 96;
      let g = land ? 201 : 132;
      let b = land ? 162 : 146;
      if (!land) {
        // лёгкая глубина: ближе к берегу светлее
        const fx = (wx0 + x + 0.5) / SCALE - 0.5;
        const fy = (wy0 + y + 0.5) / SCALE - 0.5;
        const d = sampleSdf(sdf, COARSE, COARSE, fx, fy) * SCALE;
        const k = clamp(1 + d / 120, 0.75, 1);
        r *= k;
        g *= k;
        b *= k;
      }
      if (riverCov[i]) {
        r = 52;
        g = 78;
        b = 104;
      }
      rgba[p] = clamp(Math.round(r), 0, 255);
      rgba[p + 1] = clamp(Math.round(g), 0, 255);
      rgba[p + 2] = clamp(Math.round(b), 0, 255);
      rgba[p + 3] = 255;
    }
  }
  writePng(file, w, h, rgba);
}

// -------------------------------------------------------------------- main

function fmtRow(cells) {
  return cells.join(' | ');
}

/**
 * Найти окно 2×1 чанков, через которое проходит больше всего рек: иначе
 * проверка шва рек на пустом океане ничего не докажет.
 */
function findRiverWindow(rivers) {
  const counts = new Map();
  const ys = new Map();
  for (const river of rivers) {
    let minX = Infinity;
    let maxX = -Infinity;
    for (const p of river.pts) {
      if (p[0] < minX) minX = p[0];
      if (p[0] > maxX) maxX = p[0];
    }
    for (let k = Math.floor(minX / CHUNK); k <= Math.floor(maxX / CHUNK); k++) {
      if (k <= 0 || k * CHUNK >= WORLD) continue;
      // Берём y точки, ближайшей к границе: среднее по реке может уехать
      // в другой конец длинного русла, и окно окажется пустым.
      const bx = k * CHUNK;
      let bestY = 0;
      let bestD = Infinity;
      for (const p of river.pts) {
        const d = Math.abs(p[0] - bx);
        if (d < bestD) {
          bestD = d;
          bestY = p[1];
        }
      }
      counts.set(k, (counts.get(k) || 0) + 1);
      if (!ys.has(k)) ys.set(k, []);
      ys.get(k).push(bestY);
    }
  }
  let bestK = 1;
  let best = -1;
  for (const [k, c] of counts) {
    if (c > best) {
      best = c;
      bestK = k;
    }
  }
  const list = (ys.get(bestK) || []).slice().sort((a, b) => a - b);
  const midY = list.length ? list[(list.length / 2) | 0] : CHUNK;
  const y0 = clamp(Math.floor(midY / CHUNK) * CHUNK, 0, WORLD - CHUNK * 2);
  return { x0: (bestK - 1) * CHUNK, y0, crossings: Math.max(0, best) };
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const rebuild = args.has('--rebuild');
  const full = args.has('--full');
  fs.mkdirSync(CACHE_DIR, { recursive: true });

  const tStart = performance.now();
  let coarse;
  if (!rebuild && fs.existsSync(COARSE_FILE)) {
    try {
      coarse = readCoarse();
      coarse.reused = true;
    } catch (err) {
      console.warn(`coarse: ${err.message}; пересобираю`);
      coarse = await buildCoarse();
      coarse.reused = false;
    }
  } else {
    coarse = await buildCoarse();
    coarse.reused = false;
  }
  // Для генерации чанков нужен только AF.noise — грузить весь MapDoc не надо,
  // но он же даёт noise, поэтому грузим его.
  loadModules(['appearance.js', 'mapdoc.js']);

  const { meta, sdf, rivers } = coarse;
  console.log('=== Спайк: генерация 32768² по чанкам ===');
  console.log(`seed ${SEED}, coarse ${COARSE}² (${SCALE} px/клетка), чанк ${CHUNK}²`);
  if (coarse.reused) {
    console.log(`coarse: переиспользован ${COARSE_FILE} (${mb(coarse.fileBytes)} МБ)`);
    if (meta.coarsePeakKb) console.log(`coarse: пик при сборке ${mb(meta.coarsePeakKb * 1024)} МБ`);
  } else {
    console.log(
      `coarse: worldgen ${ms(coarse.worldMs)} мс, гидросеть ${ms(coarse.hydroMs)} мс, SDF ${ms(coarse.sdfMs)} мс`
    );
    console.log(
      `coarse: пик RSS ${mb(coarse.hydroPeak * 1024)} МБ, файл ${mb(coarse.fileBytes)} МБ, рек ${meta.riverCount}, озёр ${meta.lakes}`
    );
    console.log(
      `coarse: устья к воде — море ${meta.mouthSnap.movedSea}, озеро ${meta.mouthSnap.movedLake}; не найдено море ${meta.mouthSnap.unresolvedSea}, озеро ${meta.mouthSnap.unresolvedLake}; максимум ${meta.mouthSnap.maxShift} px`
    );
  }
  console.log(`coarse: суша ${(meta.landCoarse * 100).toFixed(1)} %, рек ${rivers.length}`);

  // Диагностика: доля суши чанка против coarse в том же окне.
  if (args.has('--diag')) {
    const cells = [[0, 0], [8, 8], [16, 16], [24, 24], [31, 31], [16, 0], [0, 16], [31, 16]];
    for (const [cx, cy] of cells) {
      const x0 = cx * CHUNK;
      const y0 = cy * CHUNK;
      const r = makeMask({ sdf, sdfW: COARSE, sdfH: COARSE, scale: SCALE, seed: SEED, x0, y0, w: CHUNK, h: CHUNK });
      let c = 0;
      let n = 0;
      const gx0 = Math.floor(x0 / SCALE);
      const gy0 = Math.floor(y0 / SCALE);
      const gx1 = Math.ceil((x0 + CHUNK) / SCALE);
      const gy1 = Math.ceil((y0 + CHUNK) / SCALE);
      for (let gy = gy0; gy < gy1; gy++) {
        for (let gx = gx0; gx < gx1; gx++) {
          n++;
          if (coarse.mask[gy * COARSE + gx] >= 128) c++;
        }
      }
      console.log(`чанк ${cx},${cy}: деталь ${(r.land * 100).toFixed(1)} %, coarse ${((c / n) * 100).toFixed(1)} %`);
    }
    return;
  }

  const results = [];
  const fail = [];
  const push = (r) => {
    results.push(r);
    if (!r.ok) fail.push(r.name);
  };
  const win = findRiverWindow(rivers);
  const winY2 = Math.min(win.y0, WORLD - CHUNK * 2);
  console.log(`окно шва: x ${win.x0}, y ${win.y0} (рек через границу ~${win.crossings})`);
  let seamRegion = null;

  // 0. Уборка крошек: сколько пикселей меняет фильтр большинства 3×3.
  // Это не проверка шва, а замер, что фильтр вообще что-то делает.
  {
    const raw = makeMask({
      sdf,
      sdfW: COARSE,
      sdfH: COARSE,
      scale: SCALE,
      seed: SEED,
      x0: win.x0,
      y0: win.y0,
      w: CHUNK * 2,
      h: CHUNK,
      clean: false
    });
    const clean = makeMask({
      sdf,
      sdfW: COARSE,
      sdfH: COARSE,
      scale: SCALE,
      seed: SEED,
      x0: win.x0,
      y0: win.y0,
      w: CHUNK * 2,
      h: CHUNK
    });
    let removedLand = 0;
    let filledWater = 0;
    for (let i = 0; i < raw.mask.length; i++) {
      const a = raw.mask[i] >= 128;
      const b = clean.mask[i] >= 128;
      if (a && !b) removedLand++;
      else if (!a && b) filledWater++;
    }
    push({
      name: 'уборка крошек 2048×1024',
      ok: removedLand + filledWater > 0,
      diff: removedLand + filledWater,
      removedLand,
      filledWater,
      landBefore: landShare(raw.mask),
      landAfter: landShare(clean.mask)
    });
  }

  // 1. Шов по x: два независимых чанка против одного прохода.
  {
    const region = await regionFromChunks(sdf, win.x0, win.y0, CHUNK * 2, CHUNK);
    seamRegion = region;
    const reference = makeMask({
      sdf,
      sdfW: COARSE,
      sdfH: COARSE,
      scale: SCALE,
      seed: SEED,
      x0: win.x0,
      y0: win.y0,
      w: CHUNK * 2,
      h: CHUNK
    });
    const diff = diffMasks(region.mask, reference.mask, CHUNK * 2);
    const gen = region.stats.reduce((s, x) => s + x.genMs, 0);
    const wall = region.stats.reduce((s, x) => s + x.wallMs, 0);
    push({
      name: 'шов x (2×1024²)',
      ok: diff.pixels === 0,
      diff: diff.pixels,
      bbox: diff.bbox,
      genMs: gen,
      wallMs: wall,
      chunkMs: gen / region.stats.length,
      land: landShare(region.mask)
    });
  }

  // 2. Шов по y.
  {
    const region = await regionFromChunks(sdf, win.x0, winY2, CHUNK, CHUNK * 2);
    const reference = makeMask({
      sdf,
      sdfW: COARSE,
      sdfH: COARSE,
      scale: SCALE,
      seed: SEED,
      x0: win.x0,
      y0: winY2,
      w: CHUNK,
      h: CHUNK * 2
    });
    const diff = diffMasks(region.mask, reference.mask, CHUNK);
    const gen = region.stats.reduce((s, x) => s + x.genMs, 0);
    push({
      name: 'шов y (2×1024²)',
      ok: diff.pixels === 0,
      diff: diff.pixels,
      bbox: diff.bbox,
      genMs: gen,
      wallMs: region.stats.reduce((s, x) => s + x.wallMs, 0),
      chunkMs: gen / region.stats.length,
      land: landShare(region.mask)
    });
  }

  // 3. Регион 4096² из 16 независимых чанков против одного прохода.
  {
    const rx = clamp(Math.floor((win.x0 - CHUNK) / CHUNK) * CHUNK, 0, WORLD - 4096);
    const ry = clamp(Math.floor((win.y0 - CHUNK) / CHUNK) * CHUNK, 0, WORLD - 4096);
    const t0 = performance.now();
    const region = await regionFromChunks(sdf, rx, ry, 4096, 4096);
    const regionWall = performance.now() - t0;
    const t1 = performance.now();
    const reference = makeMask({
      sdf,
      sdfW: COARSE,
      sdfH: COARSE,
      scale: SCALE,
      seed: SEED,
      x0: rx,
      y0: ry,
      w: 4096,
      h: 4096
    });
    const refMs = performance.now() - t1;
    const diff = diffMasks(region.mask, reference.mask, 4096);
    const gen = region.stats.reduce((s, x) => s + x.genMs, 0);
    push({
      name: 'регион 4096² (16 чанков)',
      ok: diff.pixels === 0,
      diff: diff.pixels,
      bbox: diff.bbox,
      genMs: gen,
      wallMs: regionWall,
      refMs,
      chunkMs: gen / region.stats.length,
      land: landShare(region.mask),
      refLand: landShare(reference.mask),
      maskMb: mb(region.mask.length)
    });
    // Превью — окно 2048×1024, на котором проверялся шов, реки поверх.
    if (seamRegion) {
      previewPng(PREVIEW_FILE, seamRegion.mask, 2048, rivers, 0, 0, win.x0, win.y0, 2048, 1024, sdf);
    }
  }

  // 4. Детерминизм: тот же чанк ещё раз в новом изоляте.
  {
    const a = await chunkInWorker(sdf, { x0: win.x0, y0: win.y0, w: CHUNK, h: CHUNK });
    const b = await chunkInWorker(sdf, { x0: win.x0, y0: win.y0, w: CHUNK, h: CHUNK });
    const same = a.hash === b.hash && Buffer.compare(Buffer.from(a.mask), Buffer.from(b.mask)) === 0;
    push({
      name: 'детерминизм (2 прогона)',
      ok: same,
      diff: same ? 0 : -1,
      hashA: a.hash.slice(0, 16),
      hashB: b.hash.slice(0, 16),
      genMs: a.genMs,
      wallMs: b.wallMs
    });
  }

  // 5. Контроль: сдвиг выборки coarse на 1 мировой пиксель должен дать diff > 0.
  {
    const normal = makeMask({
      sdf,
      sdfW: COARSE,
      sdfH: COARSE,
      scale: SCALE,
      seed: SEED,
      x0: win.x0,
      y0: win.y0,
      w: CHUNK,
      h: CHUNK
    });
    const shifted = makeMask({
      sdf,
      sdfW: COARSE,
      sdfH: COARSE,
      scale: SCALE,
      seed: SEED,
      x0: win.x0,
      y0: win.y0,
      w: CHUNK,
      h: CHUNK,
      shift: 1
    });
    const diff = diffMasks(normal.mask, shifted.mask, CHUNK);
    push({ name: 'контроль (сдвиг 1 px)', ok: diff.pixels > 0, diff: diff.pixels });
  }

  // 6. Реки через шов: глобальный вектор, растрированный одним куском и двумя.
  {
    const one = rasterRivers(rivers, win.x0, win.y0, CHUNK * 2, CHUNK);
    const left = rasterRivers(rivers, win.x0, win.y0, CHUNK, CHUNK);
    const right = rasterRivers(rivers, win.x0 + CHUNK, win.y0, CHUNK, CHUNK);
    const two = new Uint8Array(one.length);
    for (let y = 0; y < CHUNK; y++) {
      two.set(left.subarray(y * CHUNK, (y + 1) * CHUNK), y * CHUNK * 2);
      two.set(right.subarray(y * CHUNK, (y + 1) * CHUNK), y * CHUNK * 2 + CHUNK);
    }
    let diff = 0;
    for (let i = 0; i < one.length; i++) if (one[i] !== two[i]) diff++;
    const cross = riversCross(rivers, win.x0, win.y0, CHUNK * 2, CHUNK);
    const mouths = mouthOnLand(rivers, sdf);
    push({
      name: 'реки через шов',
      ok: diff === 0 && cross.crossingX > 0,
      diff,
      crossingX: cross.crossingX,
      crossingY: cross.crossingY,
      mouthsOnLand: mouths.onLand,
      mouthsTotal: mouths.total,
      mouthsJunction: mouths.junction,
      mouthsBasin: mouths.basin,
      mouthWorstPx: ms(mouths.worst)
    });
  }

  // 7. Полный мир (только с --full): 1024 независимых чанка, без хранения масок.
  if (full) push(await fullWorld(sdf));

  // Итоговая таблица.
  console.log('');
  console.log(fmtRow(['проверка', 'diff', 'время', 'RSS', 'примечание']));
  for (const r of results) {
    const time = r.genMs != null ? `${ms(r.genMs)} мс` : '—';
    const note = r.bbox ? `bbox ${r.bbox.join(',')}` : r.hashA ? `${r.hashA}…` : '';
    console.log(fmtRow([r.name, String(r.diff ?? '—'), time, '—', note]));
  }
  console.log('');
  let riverInfo = null;
  for (const r of results) {
    if (r.name === 'регион 4096² (16 чанков)') {
      console.log(
        `4096²: чанков ${16}, генерация ${ms(r.genMs)} мс (${ms(r.chunkMs)} мс/чанк), стена ${ms(r.wallMs)} мс, один проход ${ms(r.refMs)} мс, маска ${r.maskMb} МБ`
      );
      console.log(`4096²: суша ${(r.land * 100).toFixed(1)} % (чанки) против ${(r.refLand * 100).toFixed(1)} % (один проход)`);
      const total = (WORLD / CHUNK) * (WORLD / CHUNK);
      const oneCore = (total * r.chunkMs) / 1000;
      console.log(
        `экстраполяция: ${total} чанков × ${ms(r.chunkMs)} мс = ${oneCore.toFixed(0)} с на одном ядре (~${(oneCore / 60).toFixed(1)} мин), на двух ~${(oneCore / 120).toFixed(1)} мин; данные ${total} МБ маски (с мипами ~${((total * 4) / 3).toFixed(0)} МБ)`
      );
    }
    if (r.name === 'реки через шов') {
      riverInfo = r;
      console.log(
        `реки: пересекают шов x — ${r.crossingX}, y — ${r.crossingY}; устья в море/озеро на суше ${r.mouthsOnLand}/${r.mouthsTotal}, худшее ${r.mouthWorstPx} px; притоков ${r.mouthsJunction}, сухих ${r.mouthsBasin}`
      );
    }
    if (r.name === 'полный мир 32768² (1024 чанка)') {
      console.log(
        `полный мир: ${r.count} чанков, стена ${(r.wallMs / 1000).toFixed(1)} с, ${ms(r.chunkMs)} мс/чанк (CPU), суша ${(r.land * 100).toFixed(1)} %, sha256 ${r.hash}…`
      );
    }
  }
  if (riverInfo && riverInfo.mouthsOnLand > 0) {
    console.log(
      `ВНИМАНИЕ: ${riverInfo.mouthsOnLand} из ${riverInfo.mouthsTotal} устьев sea/lake остались на суше после сдвига ≤192 px — это не шов, а согласование coarse-рек с детальным берегом; следующий шаг, не провал шва.`
    );
  }
  const peak = process.resourceUsage().maxRSS;
  console.log('');
  console.log(`пик RSS процесса: ${mb(peak * 1024)} МБ, время спайка ${((performance.now() - tStart) / 1000).toFixed(1)} с`);
  console.log(`превью: ${PREVIEW_FILE}`);
  const ok = fail.length === 0;
  console.log('');
  console.log(`СПАЙК: ${ok ? 'GO' : 'NO-GO'} (${results.length - fail.length}/${results.length})`);
  if (!ok) console.log(`провалы: ${fail.join(', ')}`);
  console.log(
    'SPIKE_RESULT ' +
      JSON.stringify({
        ok,
        seed: SEED,
        world: WORLD,
        coarse: COARSE,
        chunk: CHUNK,
        coarseFileMb: mb(coarse.fileBytes),
        rivers: meta.riverCount,
        results,
        peakRssMb: mb(peak * 1024)
      })
  );
  if (!ok) process.exitCode = 1;
}
