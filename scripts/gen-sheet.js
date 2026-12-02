'use strict';

/**
 * Лист генераций: сетка «тип мира × seed» одной картинкой + таблица метрик.
 *
 * Зачем: один мир на один seed ничего не говорит — «уродливо» это или просто
 * такой seed, видно только на сетке. Здесь 12–16 миров собираются в один PNG,
 * а рядом печатаются числа: доля суши против цели, число массивов, берег,
 * дыры, прямые стены, реки и озёра. Клетки с нарушением обводятся красным.
 *
 * Это не проверка с приговором, а экран просмотра: пороги взяты из уже
 * существующих headless-проверок (`coast-artifacts`, метрики силуэта), но
 * решение «похоже на карту» остаётся за человеком. Жёсткий режим — `--strict`.
 *
 * Запуск:
 *   npm run gen-sheet
 *   node scripts/gen-sheet.js --types=clusters,pangaea --seeds=1,7
 *   node scripts/gen-sheet.js --climate --size=600x375
 *   node scripts/gen-sheet.js --json            только JSON, без таблицы
 *
 * Флаги:
 *   --out=путь        куда писать PNG (по умолчанию shots/gen-sheet.png)
 *   --size=WxH        размер одной клетки (по умолчанию 800x500: на меньшем берег
 *                     грубее, чем в приложении, и флаги врут)
 *   --types=a,b       типы мира (по умолчанию clusters,archipelago,supercontinent,pangaea; all — все)
 *   --seeds=1,7,42    seed-ы (по умолчанию 1,7,42)
 *   --climate         считать климат, биомы и горы (дороже в ~2 раза)
 *   --json            напечатать только JSON
 *   --strict          выйти с кодом 1, если есть флаги
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { encodePng } = require('./lib/png');
const { analyzeLand } = require('./lib/metrics');

const root = path.resolve(__dirname, '..');

// --------------------------------------------------------------- аргументы

const argv = process.argv.slice(2);
const flag = (name) => argv.find((a) => a === '--' + name) != null;
const value = (name, def) => {
  const hit = argv.find((a) => a.startsWith('--' + name + '='));
  return hit ? hit.slice(name.length + 3) : def;
};

const outPath = path.resolve(root, value('out', path.join('shots', 'gen-sheet.png')));
const sizeArg = value('size', '800x500').split('x').map(Number);
const CELL_W = Math.max(120, Math.round(sizeArg[0] || 800));
const CELL_H = Math.max(80, Math.round(sizeArg[1] || 500));
const withClimate = flag('climate');
const asJson = flag('json');
const strict = flag('strict');

// ---------------------------------------------------------------- загрузка

global.window = {};
global.document = {
  createElement: () => ({
    width: 0,
    height: 0,
    getContext: () => ({ createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }), putImageData: () => {} })
  })
};
for (const file of ['appearance.js', 'mapdoc.js', 'worldgen.js', 'tectonics.js', 'climate.js', 'hydro.js', 'mountains.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(root, 'src', 'js', file), 'utf8'), { filename: file });
}
const AF = global.window.AF;
const { MapDoc, PRESETS, WorldGen, WorldTypes, Hydro, Mountains } = AF;

// ------------------------------------------------------------------ выборка

const allTypes = Object.keys(WorldTypes);
const typeArg = value('types', 'clusters,archipelago,supercontinent,pangaea');
const types = typeArg === 'all' ? allTypes.slice() : typeArg.split(',').map((s) => s.trim()).filter(Boolean);
for (const t of types) {
  if (!WorldTypes[t]) {
    console.error('Неизвестный тип мира: ' + t + '\nесть: ' + allTypes.join(', '));
    process.exit(2);
  }
}
const seeds = value('seeds', '1,7,42').split(',').map(Number).filter((n) => Number.isFinite(n) && n !== 0);

if (!types.length || !seeds.length) {
  console.error('Пусто: проверь --types и --seeds');
  process.exit(2);
}

// Генератор не рассчитан на клетку в сотню пикселей: острова там мельче капсулы,
// берег ровнее, и пороги честных проверок начинают врать. Предупреждаем, а не
// запрещаем: маленькая клетка годится, чтобы окинуть взглядом силуэт.
if (CELL_W < 800) {
  console.warn('клетка ' + CELL_W + ' px: на таком размере берег грубее, чем в приложении, ' +
    'и флаги бывают ложными — для приговора запусти с --size=800x500 или больше');
}
if (withClimate && CELL_W < 800) {
  console.warn('климат на клетке меньше 800 px врёт: шаг течений крупнее листа, лёд идёт полосами');
}
// ------------------------------------------------------- метрики берега
// Пороги те же, что в scripts/tests/coast-artifacts.js, но выражены долей
// клетки: тест гоняет 3000×2000 и сравнивает с 200 px, здесь клетка меньше.

const STRAIGHT_SHARE = 0.1; // стена длиннее 10 % высоты клетки — флаг
const LAND_TOLERANCE = 0.03; // доля суши отклонилась от цели больше чем на 3 п.п.

/** Замкнутые водоёмы, чей прямоугольник почти целиком заполнен водой. */
function squareHoles(mask, w, h) {
  const N = w * h;
  const seen = new Uint8Array(N);
  const stack = [];
  const out = [];
  const minSide = Math.max(8, Math.round(Math.min(w, h) * 0.02));
  const minArea = Math.max(40, Math.round(N * 0.0006));
  for (let i0 = 0; i0 < N; i0++) {
    if (mask[i0] > 127 || seen[i0]) continue;
    let x0 = w;
    let y0 = h;
    let x1 = -1;
    let y1 = -1;
    let n = 0;
    let touch = false;
    stack.length = 0;
    stack.push(i0);
    seen[i0] = 1;
    while (stack.length) {
      const c = stack.pop();
      n++;
      const x = c % w;
      const y = (c / w) | 0;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) touch = true;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (x > 0 && !seen[c - 1] && mask[c - 1] <= 127) { seen[c - 1] = 1; stack.push(c - 1); }
      if (x < w - 1 && !seen[c + 1] && mask[c + 1] <= 127) { seen[c + 1] = 1; stack.push(c + 1); }
      if (y > 0 && !seen[c - w] && mask[c - w] <= 127) { seen[c - w] = 1; stack.push(c - w); }
      if (y < h - 1 && !seen[c + w] && mask[c + w] <= 127) { seen[c + w] = 1; stack.push(c + w); }
    }
    if (touch) continue;
    const bw = x1 - x0 + 1;
    const bh = y1 - y0 + 1;
    const fill = n / (bw * bh);
    if (n >= minArea && Math.min(bw, bh) >= minSide && fill > 0.8) {
      out.push({ n, bw, bh, fill: +fill.toFixed(2), x0, y0 });
    }
  }
  return out;
}

/** Длина самого длинного вертикального участка кромки берега. */
function longestVerticalCoast(mask, w, h) {
  let best = 0;
  for (let x = 1; x < w - 1; x++) {
    let run = 0;
    for (let y = 0; y < h; y++) {
      const a = mask[y * w + x] > 127;
      const b = mask[y * w + x - 1] > 127;
      if (a !== b) {
        run++;
        if (run > best) best = run;
      } else {
        run = 0;
      }
    }
  }
  return best;
}

// ------------------------------------------------------------ одна клетка

/** Параметры генерации так, как их собирает приложение (`genParams`). */
function genParams(type, seed) {
  const T = WorldTypes[type];
  return {
    w: CELL_W,
    h: CELL_H,
    seed,
    worldType: type,
    landShare: T.land / 100,
    clusters: T.clusters,
    continents: T.continents,
    plates: 12,
    islands: 0.55,
    islandFragment: T.islandFragment,
    islandElongation: T.islandElongation,
    coast: 0.65,
    rivers: 0.4,
    widthKm: 40000,
    profile: {
      massDecay: T.massDecay,
      mainSize: T.mainSize,
      islandGain: T.islandGain,
      islandShare: T.islandShare,
      islandSize: T.islandSize
    }
  };
}

async function makeCell(type, seed) {
  const T = WorldTypes[type];
  const t0 = Date.now();
  const world = await WorldGen.generate(genParams(type, seed), () => {});

  const hydro = Hydro.build({
    mask: world.mask,
    w: CELL_W,
    h: CELL_H,
    seed,
    rivers: 0.4,
    carveLakes: true,
    tectonics: 1,
    plates: world.plates,
    hotspots: world.hotspots,
    widthKm: 40000,
    ...(withClimate ? { climate: { equator: 0.5, heat: 0, wet: 1, v: 2 } } : {})
  });

  const doc = new MapDoc(CELL_W, CELL_H, PRESETS[0]);
  doc.seed = seed;
  doc.applyWorld(world);
  doc.setMask(hydro.carvedMask || world.mask);
  doc.setHydro(hydro);

  if (withClimate) {
    if (Mountains && typeof Mountains.build === 'function') {
      doc.setMountains(Mountains.build({
        w: CELL_W,
        h: CELL_H,
        seed,
        mask: hydro.carvedMask || world.mask,
        tectonics: 1,
        plates: world.plates,
        hotspots: world.hotspots,
        terrain: hydro.terrain || null,
        tectonicData: hydro.tectonic || null,
        rivers: hydro.rivers || null
      }));
    }
    doc.setClimate(hydro.climate);
  }

  const img = { width: CELL_W, height: CELL_H, data: new Uint8ClampedArray(CELL_W * CELL_H * 4) };
  doc.renderInto(img, CELL_W, CELL_H, 0, 0, 1);

  const mask = doc.mask;
  const sil = analyzeLand(mask, CELL_W, CELL_H, { mainCount: T.clusters });
  const holes = squareHoles(mask, CELL_W, CELL_H);
  const straight = longestVerticalCoast(mask, CELL_W, CELL_H);
  const straightShare = straight / CELL_H;
  const target = T.land / 100;

  const fails = [];
  if (Math.abs(sil.landShare - target) > LAND_TOLERANCE) {
    fails.push('суша ' + sil.landShare.toFixed(3) + ' при цели ' + target.toFixed(2));
  }
  if (holes.length) fails.push('квадратная вода ×' + holes.length);
  if (straightShare > STRAIGHT_SHARE) fails.push('стена ' + Math.round(straightShare * 100) + '% высоты');
  if (hydro.stats.rivers === 0) fails.push('нет рек');

  return {
    type,
    seed,
    land: sil.landShare,
    target,
    components: sil.components,
    largestShare: sil.largestShare,
    coastDim: sil.coastDim,
    hullRatio: sil.hullRatio,
    holes: holes.length,
    straight,
    straightShare: +straightShare.toFixed(3),
    rivers: hydro.stats.rivers,
    lakes: hydro.stats.lakesCarved,
    ms: Date.now() - t0,
    fails,
    img
  };
}

// -------------------------------------------------------------- картинка

const cols = seeds.length;
const rows = types.length;
const margin = 6;
const gap = 6;
const sheetW = margin * 2 + cols * CELL_W + (cols - 1) * gap;
const sheetH = margin * 2 + rows * CELL_H + (rows - 1) * gap;
const sheet = new Uint8ClampedArray(sheetW * sheetH * 4);
for (let i = 0; i < sheetW * sheetH; i++) {
  sheet[i * 4] = 24;
  sheet[i * 4 + 1] = 26;
  sheet[i * 4 + 2] = 30;
  sheet[i * 4 + 3] = 255;
}

function putPx(x, y, r, g, b, a) {
  if (x < 0 || y < 0 || x >= sheetW || y >= sheetH) return;
  const i = (y * sheetW + x) * 4;
  const k = a == null ? 1 : a;
  sheet[i] = Math.round(sheet[i] * (1 - k) + r * k);
  sheet[i + 1] = Math.round(sheet[i + 1] * (1 - k) + g * k);
  sheet[i + 2] = Math.round(sheet[i + 2] * (1 - k) + b * k);
  sheet[i + 3] = 255;
}

function fillRect(x, y, w, h, r, g, b, a) {
  for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) putPx(xx, yy, r, g, b, a);
}

function strokeRect(x, y, w, h, thick, r, g, b) {
  fillRect(x, y, w, thick, r, g, b, 1);
  fillRect(x, y + h - thick, w, thick, r, g, b, 1);
  fillRect(x, y, thick, h, r, g, b, 1);
  fillRect(x + w - thick, y, thick, h, r, g, b, 1);
}

// Цифры 3×5: подпись номера клетки, чтобы картинка читалась и без консоли.
const DIGITS = {
  '0': ['111', '101', '101', '101', '111'],
  '1': ['010', '110', '010', '010', '111'],
  '2': ['111', '001', '111', '100', '111'],
  '3': ['111', '001', '111', '001', '111'],
  '4': ['101', '101', '111', '001', '001'],
  '5': ['111', '100', '111', '001', '111'],
  '6': ['111', '100', '111', '101', '111'],
  '7': ['111', '001', '010', '010', '010'],
  '8': ['111', '101', '111', '101', '111'],
  '9': ['111', '101', '111', '001', '111']
};

function drawNumber(x, y, n, scale) {
  const text = String(n);
  const gw = 3 * scale;
  const gh = 5 * scale;
  const pad = 3;
  const w = text.length * gw + (text.length - 1) * scale + pad * 2;
  const h = gh + pad * 2;
  fillRect(x, y, w, h, 12, 14, 18, 0.72);
  let cx = x + pad;
  for (const ch of text) {
    const rowsOfGlyph = DIGITS[ch];
    if (rowsOfGlyph) {
      for (let gy = 0; gy < 5; gy++) {
        for (let gx = 0; gx < 3; gx++) {
          if (rowsOfGlyph[gy][gx] === '1') {
            fillRect(cx + gx * scale, y + pad + gy * scale, scale, scale, 245, 246, 250, 1);
          }
        }
      }
    }
    cx += gw + scale;
  }
}

function blit(img, dx, dy) {
  for (let y = 0; y < CELL_H; y++) {
    const src = y * CELL_W * 4;
    const dst = ((dy + y) * sheetW + dx) * 4;
    sheet.set(img.data.subarray(src, src + CELL_W * 4), dst);
  }
}

// ------------------------------------------------------------------ прогон

(async () => {
  const t0 = Date.now();
  const cells = [];
  let index = 0;
  for (const type of types) {
    for (const seed of seeds) {
      index++;
      const cell = await makeCell(type, seed);
      cell.index = index;
      cells.push(cell);
      const col = (index - 1) % cols;
      const row = Math.floor((index - 1) / cols);
      const x = margin + col * (CELL_W + gap);
      const y = margin + row * (CELL_H + gap);
      blit(cell.img, x, y);
      drawNumber(x + 5, y + 5, index, CELL_H >= 240 ? 3 : 2);
      if (cell.fails.length) strokeRect(x, y, CELL_W, CELL_H, 2, 214, 72, 58);
    }
  }

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, encodePng(sheet, sheetW, sheetH, false));

  const flagged = cells.filter((c) => c.fails.length);
  const report = {
    out: path.relative(root, outPath),
    sheet: [sheetW, sheetH],
    cell: [CELL_W, CELL_H],
    types,
    seeds,
    climate: withClimate,
    totalMs: Date.now() - t0,
    flagged: flagged.length,
    cells: cells.map((c) => ({
      index: c.index,
      type: c.type,
      seed: c.seed,
      land: c.land,
      target: +c.target.toFixed(3),
      components: c.components,
      largestShare: c.largestShare,
      coastDim: c.coastDim,
      hullRatio: c.hullRatio,
      holes: c.holes,
      straight: c.straight,
      rivers: c.rivers,
      lakes: c.lakes,
      ms: c.ms,
      fails: c.fails
    }))
  };

  if (asJson) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log('лист: ' + report.out + ' · ' + sheetW + '×' + sheetH + ' · клетка ' + CELL_W + '×' + CELL_H +
      ' · ' + cells.length + ' миров · ' + (report.totalMs / 1000).toFixed(1) + ' с' + (withClimate ? ' · с климатом' : ''));
    console.log('');
    console.log(
      '  #  ' + 'тип'.padEnd(15) + 'seed'.padStart(10) +
      '  суша   цель  комп крупн  берег  дыры  стена   рек  озёр    мс'
    );
    for (const c of cells) {
      console.log(
        '  ' + String(c.index).padStart(2) + '  ' + c.type.padEnd(15) + String(c.seed).padStart(10) +
        '  ' + c.land.toFixed(3).padStart(5) + '  ' + c.target.toFixed(2).padStart(5) +
        '  ' + String(c.components).padStart(4) + '  ' + c.largestShare.toFixed(2).padStart(5) +
        '  ' + c.coastDim.toFixed(2).padStart(5) + '  ' + String(c.holes).padStart(4) +
        '  ' + (Math.round(c.straightShare * 100) + '%').padStart(6) +
        '  ' + String(c.rivers).padStart(4) + '  ' + String(c.lakes).padStart(5) +
        '  ' + String(c.ms).padStart(5) + (c.fails.length ? '   ! ' + c.fails.join('; ') : '')
      );
    }
    console.log('');
    if (flagged.length) {
      console.log('флагов: ' + flagged.length + ' из ' + cells.length + ' — клетки обведены красным. ' +
        'Флаг — повод посмотреть, а не приговор: пороги взяты из проверок берега.');
    } else {
      console.log('флагов нет: все миры в пределах порогов берега и суши.');
    }
  }

  if (strict && flagged.length) process.exit(1);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
