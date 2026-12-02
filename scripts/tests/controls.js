'use strict';

/**
 * Настройки мыши и жестов (`src/js/controls.js`).
 *
 * Проверяется разбор файла и формулы колеса: мусор и выход за пределы
 * заменяются умолчаниями, скорости ограничены 25–300 %, инверсия меняет знак
 * зума, а не скорость, кисть по умолчанию включена. Сами жесты (колесо, правая
 * кнопка) проверяет `scripts/tests/eval-controls.js` в окне.
 *
 * Запуск: node scripts/tests/controls.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..', '..');
global.window = {};
vm.runInThisContext(
  fs.readFileSync(path.join(root, 'src', 'js', 'controls.js'), 'utf8'),
  { filename: 'controls.js' }
);

const C = global.window.AF.Controls;
const fails = [];
const fail = (m) => fails.push(m);
const eq = (a, b, what) => {
  if (a !== b) fail(`${what}: ожидалось ${JSON.stringify(b)}, получено ${JSON.stringify(a)}`);
};
const ok = (v, what) => {
  if (!v) fail(what);
};
const near = (a, b, eps, what) => {
  if (!(Math.abs(a - b) <= eps)) fail(`${what}: ${a} ≠ ${b}`);
};

if (!C) {
  console.error('AF.Controls не загрузился');
  process.exit(1);
}

// --- умолчания
const d = C.DEFAULTS;
eq(d.invertZoom, false, 'по умолчанию зум не инвертирован');
eq(d.zoomSpeed, 1, 'скорость зума 1');
eq(d.wheelBrush, true, 'кисть по Ctrl+колесу включена');
eq(d.brushSpeed, 1, 'скорость кисти 1');
eq(d.rightPan, false, 'правая кнопка не панорамирует');
ok(Object.isFrozen(d), 'DEFAULTS заморожены');

// --- разбор мусора
let n = C.normalize(null);
eq(JSON.stringify(n), JSON.stringify(C.normalize({})), 'null и {} дают одно');
n = C.normalize('строка');
eq(n.zoomSpeed, 1, 'строка игнорируется');
n = C.normalize([1, 2]);
eq(n.invertZoom, false, 'массив игнорируется');

// --- пределы и типы
n = C.normalize({ zoomSpeed: 99, brushSpeed: -5 });
eq(n.zoomSpeed, 3, 'скорость зума не выше 300%');
eq(n.brushSpeed, 0.25, 'скорость кисти не ниже 25%');
n = C.normalize({ zoomSpeed: '2', brushSpeed: null });
eq(n.zoomSpeed, 2, 'число строкой принимается');
eq(n.brushSpeed, 1, 'null — умолчание');
n = C.normalize({ invertZoom: 1, rightPan: 'да', wheelBrush: 0 });
eq(n.invertZoom, false, 'инверсия только true');
eq(n.rightPan, false, 'правая кнопка только true');
eq(n.wheelBrush, true, 'кисть выключается только явным false');
eq(C.normalize({ wheelBrush: false }).wheelBrush, false, 'кисть по Ctrl+колесу выключается');
n = C.normalize({ zoomSpeed: 1.237 });
eq(n.zoomSpeed, 1.24, 'скорость округляется до сотых');

// --- формулы колеса
const base = C.normalize(null);
ok(C.zoomFactor(-100, base) > 1, 'колесо от себя приближает');
ok(C.zoomFactor(100, base) < 1, 'колесо к себе отдаляет');
eq(C.zoomFactor(0, base), 1, 'нулевое колесо не меняет зум');
eq(C.zoomFactor(NaN, base), 1, 'NaN не меняет зум');

const inverted = C.normalize({ invertZoom: true });
ok(C.zoomFactor(-100, inverted) < 1, 'инверсия меняет знак');
near(C.zoomFactor(-100, inverted), 1 / C.zoomFactor(-100, base), 1e-9,
  'инверсия — обратный множитель, а не другая скорость');

const fast = C.normalize({ zoomSpeed: 2 });
ok(Math.abs(Math.log(C.zoomFactor(-100, fast))) > Math.abs(Math.log(C.zoomFactor(-100, base))),
  'скорость 200% увеличивает шаг');

// кисть: колесо от себя (deltaY < 0) увеличивает размер
ok(C.brushFactor(-100, base) > 1, 'Ctrl+колесо от себя увеличивает кисть');
ok(C.brushFactor(100, base) < 1, 'Ctrl+колесо к себе уменьшает кисть');
eq(C.brushFactor(0, base), 1, 'нулевое колесо не меняет кисть');
const brushFast = C.normalize({ brushSpeed: 2 });
ok(Math.abs(Math.log(C.brushFactor(-100, brushFast))) > Math.abs(Math.log(C.brushFactor(-100, base))),
  'скорость кисти 200% увеличивает шаг');

if (fails.length) {
  console.error('ПРОВАЛЫ:');
  for (const f of fails) console.error('  ✗ ' + f);
  process.exit(1);
}
console.log('controls: ок — умолчания, пределы, инверсия, формулы колеса');
