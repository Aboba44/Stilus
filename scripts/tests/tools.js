'use strict';

/**
 * Память инструментов (`src/js/tools.js`).
 *
 * Проверяется разбор сохранённого: пределы и шаги ползунков, «битое поле —
 * только это поле», цвета подписей (null значит «из палитры»), копия умолчаний.
 * Что снимок реально пишется, переживает перезапуск и сбрасывается — проверяют
 * `scripts/tests/eval-tools-save.js` и `eval-tools-restore.js` в окне.
 *
 * Запуск: node scripts/tests/tools.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..', '..');
global.window = {};
vm.runInThisContext(
  fs.readFileSync(path.join(root, 'src', 'js', 'tools.js'), 'utf8'),
  { filename: 'tools.js' }
);

const T = global.window.AF.Tools;
const fails = [];
const fail = (m) => fails.push(m);
const eq = (a, b, what) => {
  if (a !== b) fail(`${what}: ожидалось ${JSON.stringify(b)}, получено ${JSON.stringify(a)}`);
};
const ok = (v, what) => {
  if (!v) fail(what);
};

if (!T) {
  console.error('AF.Tools не загрузился');
  process.exit(1);
}

// --- умолчания и копия
const a = T.defaults();
const b = T.defaults();
eq(a.brush.size, 120, 'размер кисти по умолчанию');
eq(a.lake.detail, 4, 'детализация озера');
eq(a.height.landOnly, true, 'кисть высоты только по суше');
eq(a.country.smooth, 60, 'сглаживание пера');
eq(a.water.width, 4, 'ширина реки');
eq(a.marsh.density, 55, 'плотность болота');
eq(a.stamp.size, 120, 'размер штампа');
eq(a.label.size, 48, 'размер подписи');
eq(a.coastSnap, true, 'обхват берега включён');
a.brush.size = 500;
eq(b.brush.size, 120, 'defaults отдаёт копию');
eq(T.normalize(null).brush.size, 120, 'мусор — умолчания');

// --- кисти: пределы, шаг 2 px, детализация целая
let n = T.normalize({ brush: { size: 999, strength: 5, soft: -1, rough: 2, detail: 99 } });
eq(n.brush.size, 700, 'размер не выше 700');
eq(n.brush.strength, 1, 'сила не выше 1');
eq(n.brush.soft, 0, 'мягкость не ниже 0');
eq(n.brush.rough, 1, 'шероховатость не выше 1');
eq(n.brush.detail, 8, 'детализация не выше 8');
n = T.normalize({ brush: { size: 121, detail: 2.6 } });
eq(n.brush.size, 122, 'размер округляется до чётного');
eq(n.brush.detail, 3, 'детализация округляется');
n = T.normalize({ lake: { size: 'big', strength: null } });
eq(n.lake.size, 180, 'битый размер — умолчание поля');
eq(n.lake.strength, 0.8, 'null — умолчание поля');

// --- высота
n = T.normalize({ height: { size: 5, landOnly: false } });
eq(n.height.size, 10, 'размер кисти высоты не ниже 10');
eq(n.height.landOnly, false, '«только суша» выключается');
eq(T.normalize({ height: { landOnly: 'нет' } }).height.landOnly, true, 'только boolean');

// --- перо границы: шаг 0.5 px, проценты целые
n = T.normalize({ country: { width: 2.26, rough: 12.7, smooth: 150 } });
eq(n.country.width, 2.5, 'толщина пера округляется до 0.5');
eq(n.country.rough, 13, 'дрожание целое');
eq(n.country.smooth, 100, 'сглаживание не выше 100');
eq(T.normalize({ country: { width: 0 } }).country.width, 1, 'толщина не ниже 1');

// --- вода и болото
n = T.normalize({ water: { width: 99, snap: false, physics: true } });
eq(n.water.width, 48, 'ширина реки не выше 48');
eq(n.water.snap, false, 'прилипание выключается');
eq(n.water.physics, true, 'проверка физики включается');
eq(T.normalize({ marsh: { density: 0 } }).marsh.density, 5, 'плотность болота не ниже 5');
eq(T.normalize({ marsh: { density: 101 } }).marsh.density, 100, 'плотность не выше 100');

// --- штамп
n = T.normalize({ stamp: { size: 21, jitter: true } });
eq(n.stamp.size, 22, 'размер штампа чётный');
eq(n.stamp.jitter, true, 'дрожание штампа');
eq(T.normalize({ stamp: { size: 5 } }).stamp.size, 20, 'размер штампа не ниже 20');

// --- подписи
n = T.normalize({ label: { size: 1000, font: '  caveat  ', color: '#AABBCC', halo: false, haloColor: 'нет', bold: true } });
eq(n.label.size, 400, 'размер подписи не выше 400');
eq(n.label.font, 'caveat', 'шрифт без пробелов');
eq(n.label.color, '#aabbcc', 'цвет в нижнем регистре');
eq(n.label.halo, false, 'ободок выключается');
eq(n.label.haloColor, null, 'битый цвет ободка → из палитры');
eq(n.label.bold, true, 'жирный');
eq(T.normalize({ label: { color: null } }).label.color, null, 'null остаётся null');
eq(T.normalize({ label: { font: '' } }).label.font, 'serif', 'пустой шрифт → serif');

// --- одно битое поле не сбрасывает раздел
n = T.normalize({
  brush: { size: 300, strength: 0.3, soft: 0.4, rough: 0.2, detail: 6 },
  water: { width: 'нет' }
});
eq(n.brush.size, 300, 'хорошее поле осталось');
eq(n.water.width, 4, 'битое поле — умолчание');
eq(n.coastSnap, true, 'соседний раздел не тронут');

if (fails.length) {
  console.error('ПРОВАЛЫ:');
  for (const f of fails) console.error('  ✗ ' + f);
  process.exit(1);
}
console.log('tools: ок — умолчания, пределы, шаги, битые поля по одному');
