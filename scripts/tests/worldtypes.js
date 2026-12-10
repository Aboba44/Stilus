'use strict';

/**
 * Свои типы мира (`src/js/worldtypes.js`).
 *
 * Проверяется разбор сохранённого: пределы ползунков, округление, имена,
 * лимит и отбрасывание битых записей. Что тип сохраняется, применяется и
 * сбрасывается в окне — `scripts/tests/eval-worldtypes.js`.
 *
 * Запуск: node scripts/tests/worldtypes.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..', '..');
global.window = {};
vm.runInThisContext(
  fs.readFileSync(path.join(root, 'src', 'js', 'worldtypes.js'), 'utf8'),
  { filename: 'worldtypes.js' }
);

const W = global.window.AF.WorldTypePresets;
const fails = [];
const fail = (m) => fails.push(m);
const eq = (a, b, what) => {
  if (a !== b) fail(`${what}: ожидалось ${JSON.stringify(b)}, получено ${JSON.stringify(a)}`);
};
const ok = (v, what) => {
  if (!v) fail(what);
};

if (!W) {
  console.error('AF.WorldTypePresets не загрузился');
  process.exit(1);
}

// умолчания и поля
eq(W.FIELDS.length, 10, 'десять полей формы');
ok(W.RANGES.massDecay[0] === 30 && W.RANGES.massDecay[1] === 120, 'пределы затухания');

// имя
eq(W.cleanName('  Свои   острова '), 'Свои острова', 'пробелы в имени');
eq(W.cleanName(null), '', 'пустое имя');
ok(W.cleanName('x'.repeat(100)).length === W.NAME_MAX, 'длина имени');

// снимок: пределы и округление
const snap = W.snapshot({ land: 22, clusters: 3, continents: 5, massDecay: 200, mainSize: 0.1, islandGain: 50.6, islandShare: 12.4, islandSize: 145, islandFragment: -5, islandElongation: 55 }, '  Мой тип ', 'user-1');
eq(snap.name, 'Мой тип', 'имя снимка');
eq(snap.id, 'user-1', 'id снимка');
eq(snap.values.massDecay, 120, 'затухание не выше 120');
eq(snap.values.mainSize, 30, 'крупность не ниже 30');
eq(snap.values.islandGain, 51, 'прирост округляется');
eq(snap.values.islandShare, 12, 'доля округляется');
eq(snap.values.islandFragment, 0, 'дробность не ниже 0');
eq(snap.values.islandElongation, 55, 'вытянутость');
eq(W.cleanList([snap])[0].values.continents, 5, 'новый снимок хранит общее число');
const islandPreset = W.snapshot(snap.values, 'Острова', 'user-islands', 'islands');
eq(W.cleanList([islandPreset])[0].silhouette, 'islands', 'свой тип сохраняет форму исходного референса');
const oldPreset = { id: 'user-old', name: 'Старый тип', values: { continents: 8, clusters: 5 } };
const migrated = W.cleanList([oldPreset]);
eq(migrated[0].values.continents, 40, 'старый снимок сохраняет общее число');
eq(W.cleanList(migrated)[0].values.continents, 40, 'повторная загрузка не меняет число');

// мусор в значениях — минимум поля, а не весь раздел
const junk = W.snapshot({ massDecay: 'нет' }, 'X', 'user-2');
eq(junk.values.massDecay, 30, 'битое число — минимум');
eq(junk.values.land, 8, 'отсутствующее поле — минимум');

// список: дубли, пустые имена, лишние
const list = W.cleanList([
  null,
  { name: 'Без id' },
  { id: 'user-1', name: '' },
  { id: 'user-1', name: 'Первый', values: { land: 30 } },
  { id: 'user-1', name: 'Дубль' },
  { id: 'custom', name: 'Служебный' },
  { id: 'user-2', name: 'Второй', values: { massDecay: 500 } }
]);
eq(list.length, 2, 'битые и дубли отброшены');
eq(list[0].name, 'Первый', 'первый тип');
eq(list[0].values.land, 30, 'его значения');
eq(list[1].values.massDecay, 120, 'значения второго ограничены');

// лимит
const many = [];
for (let i = 0; i < 30; i++) many.push({ id: 'u' + i, name: 'T' + i });
eq(W.cleanList(many).length, W.MAX, 'лимит своих типов');

if (fails.length) {
  console.error('ПРОВАЛЫ:');
  for (const f of fails) console.error('  ✗ ' + f);
  process.exit(1);
}
console.log('worldtypes: ок — пределы, имена, дубли, лимит');
