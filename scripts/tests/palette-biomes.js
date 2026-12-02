'use strict';

/**
 * Биомы и шкала высот как цвета палитры (`src/js/mapdoc.js`).
 *
 * Проверяется, что `palette.biomeN` и `palette.heightN` заменяют зашитые
 * оттенки по одному, что без ключей карта рисуется прежними цветами и что
 * сброс палитры возвращает умолчания. Это данные `.wmap`, поэтому проверка
 * headless: окно и файл тут не нужны.
 *
 * Запуск: node scripts/tests/palette-biomes.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..', '..');
global.window = {};
vm.runInThisContext(
  fs.readFileSync(path.join(root, 'src', 'js', 'mapdoc.js'), 'utf8'),
  { filename: 'mapdoc.js' }
);

const AF = global.window.AF;
const MapDoc = AF.MapDoc;
const PRESETS = AF.PRESETS;
const fails = [];
const fail = (m) => fails.push(m);
const eq = (a, b, what) => {
  if (a !== b) fail(`${what}: ожидалось ${JSON.stringify(b)}, получено ${JSON.stringify(a)}`);
};
const ok = (v, what) => {
  if (!v) fail(what);
};
const near = (a, b, what) => {
  if (Math.abs(a - b) > 1) fail(`${what}: ${a} ≠ ${b}`);
};

if (!MapDoc || !PRESETS) {
  console.error('MapDoc или PRESETS не загрузились');
  process.exit(1);
}

const GW = 16;
const GH = 16;

/** Однородный климат: все клетки — суша, один биом, тепло. */
function climateOf(biome, alt) {
  const n = GW * GH;
  return {
    gw: GW,
    gh: GH,
    cell: 8,
    land: new Uint8Array(n).fill(1),
    biome: new Uint8Array(n).fill(biome),
    temp: new Float32Array(n).fill(25),
    precip: new Float32Array(n).fill(2000),
    alt: new Float32Array(n).fill(alt || 0),
    strength: 1
  };
}

function pixel(doc, i) {
  const c = doc._climColors;
  return [c[i * 3], c[i * 3 + 1], c[i * 3 + 2]];
}

const palette = Object.assign({}, PRESETS[0]);
const doc = new MapDoc(64, 64, palette);
doc.setClimate(climateOf(10, 0));
const base = pixel(doc, 0);
eq(JSON.stringify(base), JSON.stringify(MapDoc.BIOME_TINTS[10]), 'без ключей — оттенок из MapDoc');
eq(doc.palette.biome10, undefined, 'в палитре нет ключа');

// 1. переопределение одного биома
doc.setPalette(Object.assign({}, palette, { biome10: '#112233' }));
eq(JSON.stringify(doc.biomeTints()[10]), JSON.stringify([17, 34, 51]), 'biomeTints читает палитру');
eq(JSON.stringify(pixel(doc, 0)), JSON.stringify([17, 34, 51]), 'клетка биома 10 перекрашена');
// соседний биом не тронут
eq(JSON.stringify(doc.biomeTints()[9]), JSON.stringify(MapDoc.BIOME_TINTS[9]), 'соседний биом прежний');

// 2. сброс палитры возвращает умолчание
doc.setPalette(palette);
eq(JSON.stringify(pixel(doc, 0)), JSON.stringify(MapDoc.BIOME_TINTS[10]), 'сброс вернул оттенок');

// 3. шкала высот: переопределяем верхний якорь
doc.visibility = { heights: true };
doc.setClimate(climateOf(11, 3200));
const highBase = pixel(doc, 0);
eq(JSON.stringify(highBase), JSON.stringify(MapDoc.HEIGHT_RAMP[5]), 'верх шкалы по умолчанию');
doc.setPalette(Object.assign({}, palette, { height5: '#abcdef' }));
eq(JSON.stringify(doc.heightRampColors()[5]), JSON.stringify([171, 205, 239]), 'heightRampColors читает палитру');
eq(JSON.stringify(pixel(doc, 0)), JSON.stringify([171, 205, 239]), 'верх шкалы перекрашен');
eq(JSON.stringify(doc.heightRampColors()[0]), JSON.stringify(MapDoc.HEIGHT_RAMP[0]), 'низ шкалы прежний');

// 4. сброс высоты
doc.setPalette(palette);
eq(JSON.stringify(pixel(doc, 0)), JSON.stringify(MapDoc.HEIGHT_RAMP[5]), 'сброс вернул верх шкалы');

// 5. мусор в ключах игнорируется
doc.setPalette(Object.assign({}, palette, { biome3: 'нет', height2: '#12' }));
eq(JSON.stringify(doc.biomeTints()[3]), JSON.stringify(MapDoc.BIOME_TINTS[3]), 'битый цвет биома — умолчание');
eq(JSON.stringify(doc.heightRampColors()[2]), JSON.stringify(MapDoc.HEIGHT_RAMP[2]), 'битый цвет высоты — умолчание');

// 6. шкала из шести цветов и биомов ровно столько же
eq(doc.biomeTints().length, 17, 'биомов 17');
eq(doc.heightRampColors().length, 6, 'якорей высоты 6');
ok(MapDoc.HEIGHT_RAMP.length === 6, 'HEIGHT_RAMP экспортирован');

if (fails.length) {
  console.error('ПРОВАЛЫ:');
  for (const f of fails) console.error('  ✗ ' + f);
  process.exit(1);
}
console.log('palette-biomes: ок — биомы и шкала высот из палитры, сброс, мусор');
