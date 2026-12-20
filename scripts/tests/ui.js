'use strict';

/**
 * Режим интерфейса и масштаб (`src/js/ui.js`).
 *
 * Проверяется разбор файла: неизвестный режим — полный, масштаб округляется
 * до шага 5 и ограничен 80…150. Сами кнопки, скрытие инструментов и зум
 * проверяет `scripts/tests/eval-ui-mode.js` в окне.
 *
 * Запуск: node scripts/tests/ui.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..', '..');
global.window = {};
vm.runInThisContext(
  fs.readFileSync(path.join(root, 'src', 'js', 'ui.js'), 'utf8'),
  { filename: 'ui.js' }
);

const U = global.window.AF.UiMode;
const fails = [];
const fail = (m) => fails.push(m);
const eq = (a, b, what) => {
  if (a !== b) fail(`${what}: ожидалось ${JSON.stringify(b)}, получено ${JSON.stringify(a)}`);
};

if (!U) {
  console.error('AF.UiMode не загрузился');
  process.exit(1);
}

eq(U.DEFAULTS.mode, 'full', 'режим по умолчанию');
eq(U.DEFAULTS.scale, 100, 'масштаб по умолчанию');

eq(U.normalize(null).mode, 'full', 'null — полный');
eq(U.normalize({ mode: 'simple' }).mode, 'simple', 'простой режим');
eq(U.normalize({ mode: 'нет' }).mode, 'full', 'неизвестный режим — полный');
eq(U.normalize({ mode: 1 }).mode, 'full', 'число вместо режима — полный');

eq(U.normalize({ scale: 99 }).scale, 100, '99 округляется до 100');
eq(U.normalize({ scale: 103 }).scale, 105, '103 округляется до 105');
eq(U.normalize({ scale: 10 }).scale, 80, 'ниже 80 — 80');
eq(U.normalize({ scale: 500 }).scale, 150, 'выше 150 — 150');
eq(U.normalize({ scale: 'x' }).scale, 100, 'мусор — 100');
eq(U.normalize({ mode: 'simple', scale: 125 }).scale, 125, '125 остаётся');

eq(U.normalize({ panelWidth: 324 }).panelWidth, 324, 'выбранная ширина');
eq(U.normalize({ panelWidth: 180 }).panelWidth, undefined, 'слишком узкая панель');
eq(U.normalize({ panelWidth: Infinity }).panelWidth, undefined, 'неверная ширина');

if (fails.length) {
  console.error('ПРОВАЛЫ:');
  for (const f of fails) console.error('  ✗ ' + f);
  process.exit(1);
}
console.log('ui: ок — режимы, шаг 5, пределы 80…150');
