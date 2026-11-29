'use strict';

/**
 * Страны: данные, геометрия, рендер и шов.
 *
 * Проверяет, что страна — это замкнутый контур в мировых координатах:
 * нормализация понимает старую форму `pts`, попадание работает по частям,
 * упрощение не ломает замкнутость, пунктир режется по мировой длине,
 * рендер не зависит от того, нарезан ли регион на куски (шов = 0),
 * скрытие слоя убирает границы, а данные переживают JSON.
 *
 * Запуск: node scripts/tests/countries.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..', '..');

global.window = {};
for (const file of ['appearance.js', 'mapdoc.js', 'countries.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(root, 'src', 'js', file), 'utf8'), { filename: file });
}

const { MapDoc, PRESETS, Countries } = global.window.AF;

const out = { fails: [] };
const fail = (msg) => out.fails.push(msg);
const ok = (cond, msg) => {
  if (!cond) fail(msg);
};

// ------------------------------------------------------------ нормализация

// Старая форма: одна часть в `pts`, без id и цвета.
const legacy = Countries.normalize([{ pts: [[0, 0], [10, 0], [10, 10], [0, 10]] }]);
out.legacy = { count: legacy.length, parts: legacy[0] ? legacy[0].parts.length : 0, id: legacy[0] ? legacy[0].id : null };
ok(legacy.length === 1, 'старая форма pts не прочиталась');
ok(legacy[0] && legacy[0].parts.length === 1, 'pts не стал одной частью');
ok(legacy[0] && legacy[0].id === 1, 'стране без id не выдан id');
ok(legacy[0] && /^#[0-9a-f]{6}$/.test(legacy[0].color), 'цвет по умолчанию не hex');

// Мусор отбрасывается, значения зажимаются, несколько частей сохраняются.
const messy = Countries.normalize([
  null,
  { id: 7, name: '  Ардения  ', color: 'красный', width: 99, dash: true,
    parts: [[[0, 0], [10, 0], [10, 10]], [[20, 20], [30, 20], [30, 30], [20, 30]]] },
  { id: 8, parts: [[[0, 0], [1, 1]]] },
  { id: 9, parts: [] }
]);
out.messy = {
  count: messy.length,
  name: messy[0] && messy[0].name,
  color: messy[0] && messy[0].color,
  width: messy[0] && messy[0].width,
  dash: messy[0] && messy[0].dash,
  parts: messy[0] ? messy[0].parts.length : 0
};
ok(messy.length === 1, `должна остаться одна страна из четырёх записей, осталось ${messy.length}`);
ok(messy[0].name === 'Ардения', 'имя не обрезано/не сохранено');
ok(messy[0].color === Countries.DEFAULT_COLOR, 'неверный цвет не заменён на умолчание');
ok(messy[0].width === 12, 'толщина не зажата в 1–12: ' + messy[0].width);
ok(messy[0].dash === 1, 'пунктир не прочитан');
ok(messy[0].parts.length === 2, 'многочастная страна потеряла часть');

// ---------------------------------------------------------------- геометрия

const country = messy[0];
const b = Countries.bounds(country);
out.bounds = b;
ok(b && b.x0 === 0 && b.y0 === 0 && b.x1 === 30 && b.y1 === 30, 'границы страны посчитаны неверно');

out.pointIn = {
  first: Countries.pointIn(country, 5, 5),
  second: Countries.pointIn(country, 25, 25),
  hole: Countries.pointIn(country, 15, 15),
  outside: Countries.pointIn(country, -5, 5)
};
ok(out.pointIn.first && out.pointIn.second, 'точка внутри части не найдена');
ok(!out.pointIn.hole && !out.pointIn.outside, 'точка вне контура считается внутри');

// Квадрат для расстояний: у треугольника ближайшая кромка — диагональ,
// и ожидание «5 px» было бы неверным.
const squareCountry = Countries.normalize([
  { parts: [[[0, 0], [100, 0], [100, 100], [0, 100]]] }
])[0];
const dEdge = Countries.distanceToBorderSq(squareCountry, 0, 50);
const dInside = Countries.distanceToBorderSq(squareCountry, 50, 50);
out.distance = { inside: +Math.sqrt(dInside).toFixed(3), edge: +Math.sqrt(dEdge).toFixed(3) };
ok(Math.abs(Math.sqrt(dEdge)) < 1e-6, 'на кромке расстояние не ноль');
ok(Math.abs(Math.sqrt(dInside) - 50) < 1e-6, 'расстояние внутри не 50: ' + Math.sqrt(dInside));

// ------------------------------------------------------------- упрощение

const circle = [];
for (let i = 0; i < 720; i++) {
  const a = (i / 720) * Math.PI * 2;
  circle.push([100 + Math.cos(a) * 80, 100 + Math.sin(a) * 80]);
}
const simple = Countries.simplifyClosed(circle, 0.5);
let maxDev = 0;
for (const p of simple) {
  const r = Math.hypot(p[0] - 100, p[1] - 100);
  maxDev = Math.max(maxDev, Math.abs(r - 80));
}
out.simplify = { before: circle.length, after: simple.length, maxDev: +maxDev.toFixed(3) };
ok(simple.length < circle.length / 2, 'упрощение почти ничего не убрало');
ok(simple.length >= 3, 'упрощение сломало контур');
ok(maxDev < 1.5, 'упрощение увело контур больше чем на 1.5 px: ' + maxDev);
// Хорда между оставшимися точками не должна уходить внутрь круга заметно.
let maxSag = 0;
for (let i = 0; i < simple.length; i++) {
  const a = simple[i];
  const b = simple[(i + 1) % simple.length];
  const mid = Math.hypot((a[0] + b[0]) / 2 - 100, (a[1] + b[1]) / 2 - 100);
  maxSag = Math.max(maxSag, 80 - mid);
}
out.simplify.maxSag = +maxSag.toFixed(3);
ok(maxSag < 1.2, 'упрощённый контур просел внутрь больше чем на 1.2 px: ' + maxSag);

// --------------------------------------------------------------- пунктир

const square = [[0, 0], [100, 0], [100, 100], [0, 100]];
const runs = Countries.dashRuns(square, 9, 7);
let drawn = 0;
for (const run of runs) {
  for (let i = 1; i < run.length; i++) drawn += Math.hypot(run[i][0] - run[i - 1][0], run[i][1] - run[i - 1][1]);
}
out.dash = { runs: runs.length, drawn: +drawn.toFixed(1), expected: +(400 * (9 / 16)).toFixed(1) };
ok(runs.length > 8, 'пунктир не разрезал контур');
ok(Math.abs(drawn - 400 * (9 / 16)) < 6, `длина штрихов ${drawn.toFixed(1)} ≠ ${(400 * 9 / 16).toFixed(1)}`);

// --------------------------------------------------------------- дрожание

// Круг: после дрожания радиус остаётся в пределах амплитуды, а шум одинаков
// при одном seed и разный при другом.
const wobbly = Countries.wobbleClosed(circle, 4, 40, 12345);
let maxRadius = -Infinity;
let minRadius = Infinity;
for (const p of wobbly) {
  const r = Math.hypot(p[0] - 100, p[1] - 100);
  maxRadius = Math.max(maxRadius, r);
  minRadius = Math.min(minRadius, r);
}
const again = Countries.wobbleClosed(circle, 4, 40, 12345);
const another = Countries.wobbleClosed(circle, 4, 40, 54321);
let drift = 0;
for (let i = 0; i < wobbly.length; i++) {
  drift = Math.max(drift, Math.hypot(wobbly[i][0] - again[i][0], wobbly[i][1] - again[i][1]));
}
let seedDiff = 0;
for (let i = 0; i < wobbly.length; i++) {
  seedDiff = Math.max(seedDiff, Math.hypot(wobbly[i][0] - another[i][0], wobbly[i][1] - another[i][1]));
}
const flat = Countries.wobbleClosed(square, 0, 40, 1);
out.wobble = {
  points: wobbly.length,
  minRadius: +minRadius.toFixed(2),
  maxRadius: +maxRadius.toFixed(2),
  deterministic: +drift.toFixed(4),
  seedDiff: +seedDiff.toFixed(2),
  zeroAmpUnchanged: flat === square
};
ok(wobbly.length === circle.length, 'дрожание потеряло точки');
ok(minRadius > 80 - 4.1 && maxRadius < 80 + 4.1, `дрожание вышло за амплитуду: ${minRadius}..${maxRadius}`);
ok(drift < 1e-9, 'дрожание не детерминировано');
ok(seedDiff > 1, 'другой seed не меняет дрожание');
ok(flat === square, 'при нулевой амплитуде контур изменился');

// ----------------------------------------------------------------- рендер

const W = 1600;
const H = 1000;
const doc = new MapDoc(W, H, PRESETS[0]);
doc.mask.fill(255);
doc.rebuildSdfAll();

// Граница вертикальной линией x = 800 через весь лист плюс рамка-остров.
const borderCountry = {
  id: 1, name: 'Через шов', color: '#8a4b2a', width: 2, dash: 0, source: 'hand',
  parts: [
    [[700, 200], [800, 200], [800, 800], [700, 800]],
    [[1000, 300], [1100, 300], [1100, 400], [1000, 400]]
  ]
};
doc.setCountries([borderCountry]);

const renderRegion = (w, h, x0, y0, stride) => {
  const img = { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
  doc.renderInto(img, w, h, x0, y0, stride);
  return img;
};

const outW = 300;
const outH = 300;
const stride = 2;
const wx0 = 650;
const wy0 = 350;
const full = renderRegion(outW, outH, wx0, wy0, stride);
const half = Math.floor(outW / 2);
const left = renderRegion(half, outH, wx0, wy0, stride);
const right = renderRegion(outW - half, outH, wx0 + half * stride, wy0, stride);

let seamDiff = 0;
for (let y = 0; y < outH; y++) {
  for (let x = 0; x < half; x++) {
    for (let k = 0; k < 4; k++) {
      if (left.data[(y * half + x) * 4 + k] !== full.data[(y * outW + x) * 4 + k]) seamDiff++;
    }
  }
  for (let x = 0; x < outW - half; x++) {
    for (let k = 0; k < 4; k++) {
      if (right.data[(y * (outW - half) + x) * 4 + k] !== full.data[(y * outW + half + x) * 4 + k]) seamDiff++;
    }
  }
}
const borderPixels = () => {
  const layer = doc._cLayer;
  let count = 0;
  if (!layer) return 0;
  for (let i = 3; i < layer.length; i += 4) if (layer[i] > 0) count++;
  return count;
};
doc.renderInto({ width: outW, height: outH, data: new Uint8ClampedArray(outW * outH * 4) }, outW, outH, wx0, wy0, stride);
const solidPixels = borderPixels();

doc.countries[0].dash = 1;
doc.renderInto({ width: outW, height: outH, data: new Uint8ClampedArray(outW * outH * 4) }, outW, outH, wx0, wy0, stride);
const dashedPixels = borderPixels();
doc.countries[0].dash = 0;

// Скрытие слоя — это вид, а не данные: картинка должна совпасть с картой,
// у которой стран нет вовсе.
const imgOf = () => {
  const img = { width: outW, height: outH, data: new Uint8ClampedArray(outW * outH * 4) };
  doc.renderInto(img, outW, outH, wx0, wy0, stride);
  return img;
};
doc.setCountries([]);
const withoutCountries = imgOf();
doc.setCountries([borderCountry]);
doc.setVisibility({ countries: false });
const hiddenImg = imgOf();
let hiddenDiff = 0;
for (let i = 0; i < withoutCountries.data.length; i++) {
  if (withoutCountries.data[i] !== hiddenImg.data[i]) hiddenDiff++;
}
doc.setVisibility({ countries: true });

out.render = { seamDiff, solidPixels, dashedPixels, hiddenDiff };
ok(seamDiff === 0, `шов на стыке кусков: ${seamDiff} байт`);
ok(solidPixels > 100, 'граница не нарисовалась');
ok(dashedPixels > 0 && dashedPixels < solidPixels * 0.85, `пунктир не реже сплошной: ${dashedPixels} / ${solidPixels}`);
ok(hiddenDiff === 0, 'скрытый слой стран всё равно нарисовался');

// --------------------------------------------------------------- файл

const json = JSON.parse(JSON.stringify(Countries.toJSON(doc.countries)));
const restored = Countries.fromJSON(json);
out.file = {
  version: json.version,
  count: restored.length,
  parts: restored[0] ? restored[0].parts.length : 0,
  points: restored[0] ? restored[0].parts[0].length : 0,
  color: restored[0] && restored[0].color,
  name: restored[0] && restored[0].name
};
ok(json.version === 1, 'нет версии в JSON');
ok(restored.length === 1, 'страна не пережила JSON');
ok(restored[0].parts.length === 2, 'части не пережили JSON');
ok(restored[0].parts[0].length === 4, 'точки не пережили JSON');
ok(restored[0].color === '#8a4b2a', 'цвет не пережил JSON');
ok(restored[0].name === 'Через шов', 'имя не пережило JSON');

// Старая карта: секции стран нет.
out.legacyFile = Countries.fromJSON(undefined).length;
ok(out.legacyFile === 0, 'карта без стран получила непустой список');

out.ok = out.fails.length === 0;
console.log(JSON.stringify(out, null, 2));
if (!out.ok) process.exitCode = 1;
