'use strict';

/**
 * Биомы: правило классификации и различимость оттенков.
 *
 * Проверки дешёвые (без сборки мира):
 *   • порядок и полнота: BIOME, BIOME_LABELS и оттенки — одна длина;
 *   • пороги: у каждой границы класс берётся с той стороны, где ожидали;
 *   • ни один класс не мёртвый: обход (T, P, alt) даёт все 17;
 *   • оттенки различимы: минимальная дистанция по RGB между парами ≥ 18;
 *   • детерминизм: classify — чистая функция.
 *
 * Доли биомов на настоящих мирах проверяет `scripts/tests/climate.js`
 * (он и так строит три мира): здесь только правило, там — что оно даёт.
 *
 * Запуск: node scripts/tests/biomes.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..', '..');
global.window = {};
global.document = {
  createElement: () => ({
    width: 0,
    height: 0,
    getContext: () => ({
      createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
      putImageData: () => {}
    })
  })
};
for (const file of ['appearance.js', 'mapdoc.js', 'climate.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(root, 'src', 'js', file), 'utf8'), { filename: file });
}
const { Climate, MapDoc } = global.window.AF;
const B = Climate.BIOME;

const fails = [];
const fail = (m) => fails.push(m);

// ------------------------------------------------------------------ состав
const ids = Object.keys(B).map((k) => B[k]);
const tints = MapDoc.BIOME_TINTS;
const labels = Climate.BIOME_LABELS;
console.log(`— состав: ${ids.length} биомов, ${labels.length} названий, ${tints.length} оттенков`);
if (labels.length !== ids.length) fail(`названий ${labels.length}, классов ${ids.length}`);
if (tints.length !== ids.length) fail(`оттенков ${tints.length}, классов ${ids.length}`);
const maxId = Math.max(...ids);
if (maxId !== ids.length - 1) fail(`id идут не 0…${ids.length - 1}, максимум ${maxId}`);
for (const [i, rgb] of tints.entries()) {
  if (!Array.isArray(rgb) || rgb.length !== 3) { fail(`оттенок ${i}: не тройка RGB`); continue; }
  for (const v of rgb) if (!Number.isInteger(v) || v < 0 || v > 255) fail(`оттенок ${i}: ${v} вне 0…255`);
}

// ------------------------------------------------------------ различимость
function dist(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}
console.log('\n— различимость оттенков (минимальная пара)');
let worst = { d: Infinity, i: 0, j: 0 };
for (let i = 0; i < tints.length; i++) {
  for (let j = i + 1; j < tints.length; j++) {
    const d = dist(tints[i], tints[j]);
    if (d < worst.d) worst = { d, i, j };
  }
}
console.log(`  ближе всех: ${labels[worst.i]} ↔ ${labels[worst.j]} — ${worst.d.toFixed(1)} (порог 18)`);
if (worst.d < 18) fail(`${labels[worst.i]} и ${labels[worst.j]} неразличимы: ${worst.d.toFixed(1)} < 18`);

// На карте оттенок не виден как есть: он смешивается с цветом палитры
// (пергамент 0.55). Проверяем то, что человек реально видит: после смешения
// пара обязана расходиться хотя бы на 18 по RGB.
const PARCH_LAND = [217, 201, 162];
const STRENGTH = 0.55;
const mixed = tints.map((c) => c.map((v, k) => PARCH_LAND[k] + (v - PARCH_LAND[k]) * STRENGTH));
let worstMixed = { d: Infinity, i: 0, j: 0 };
for (let i = 0; i < mixed.length; i++) {
  for (let j = i + 1; j < mixed.length; j++) {
    const d = dist(mixed[i], mixed[j]);
    if (d < worstMixed.d) worstMixed = { d, i, j };
  }
}
console.log(`  на карте (пергамент ${STRENGTH}): ${labels[worstMixed.i]} ↔ ${labels[worstMixed.j]} — ${worstMixed.d.toFixed(1)} (порог 18)`);
if (worstMixed.d < 18) {
  fail(`после смешения с пергаментом неразличимы: ${labels[worstMixed.i]} и ${labels[worstMixed.j]} — ${worstMixed.d.toFixed(1)}`);
}

// ------------------------------------------------------------------ пороги
const CASES = [
  // [T °C, P мм, alt м, ожидаемый класс, что проверяем]
  [-20, 5000, 0, B.GLACIER, 'полярный холод'],
  [-5, 5000, 0, B.TUNDRA, 'тундра без ледника'],
  [5, 500, 0, B.TAIGA, 'тайга'],
  [5, 300, 0, B.COLD_STEPPE, 'холодная степь'],
  [5, 100, 0, B.COLD_DESERT, 'холодная пустыня'],
  [10, 100, 0, B.COLD_DESERT, 'сухо, но ещё не полупустыня'],
  [10, 130, 0, B.SEMI_DESERT, 'полупустыня'],
  [10, 300, 0, B.STEPPE, 'степь'],
  [10, 520, 0, B.WOODLAND, 'лесостепь'],
  [10, 900, 0, B.FOREST, 'умеренный лес'],
  [10, 1700, 0, B.TEMPERATE_RAIN, 'умеренный дождевой лес'],
  [10, 900, 1500, B.MONTANE, 'горный пояс'],
  [5, 900, 1500, B.TAIGA, 'горная тайга остаётся тайгой'],
  [10, 900, 2900, B.ALPINE, 'высокогорье выше 2800 м'],
  [25, 1500, 0, B.RAINFOREST, 'тропический лес'],
  [25, 1000, 0, B.DRY_FOREST, 'тропический листопадный лес'],
  [25, 700, 0, B.SAVANNA, 'саванна'],
  [25, 400, 0, B.TROPICAL_DRY, 'сухой тропический лес'],
  [25, 200, 0, B.DESERT, 'пустыня']
];
console.log('\n— пороги');
for (const [t, p, a, want, why] of CASES) {
  const got = Climate.classify(t, p, a);
  const ok = got === want;
  if (!ok) fail(`${why}: classify(${t}, ${p}, ${a}) = ${labels[got]}, ждали ${labels[want]}`);
  else console.log(`  ✓ ${why}: ${labels[got]}`);
}

// ------------------------------------------- ни один класс не мёртвый
console.log('\n— обход (T, P, alt): все ли классы достижимы');
const hit = new Set();
for (let t = -30; t <= 45; t += 1) {
  for (let p = 0; p <= 4200; p += 20) {
    for (let a = 0; a <= 3200; a += 100) hit.add(Climate.classify(t, p, a));
  }
}
console.log(`  достижимо ${hit.size} из ${ids.length}`);
if (hit.size !== ids.length) {
  const dead = ids.filter((b) => !hit.has(b)).map((b) => labels[b]);
  fail(`мёртвые классы: ${dead.join(', ')}`);
}

// ------------------------------------------- порядок «суше → влажнее»
const seq = [];
for (let p = 0; p <= 3000; p += 10) {
  const b = Climate.classify(15, p, 0);
  if (!seq.length || seq[seq.length - 1] !== b) seq.push(b);
}
console.log(`\n— при T = 15 °C и росте осадков: ${seq.map((b) => labels[b]).join(' → ')}`);
const want = [B.COLD_DESERT, B.SEMI_DESERT, B.STEPPE, B.WOODLAND, B.FOREST, B.TEMPERATE_RAIN];
if (seq.length !== want.length || seq.some((b, i) => b !== want[i])) {
  fail(`порядок классов не тот: ${seq.map((b) => labels[b]).join(' → ')}`);
}

// ------------------------------------------------------------ детерминизм
let drift = 0;
let seed = 12345;
const rnd = () => {
  seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
  return seed / 0x7fffffff;
};
for (let k = 0; k < 2000; k++) {
  const t = -30 + rnd() * 80;
  const p = rnd() * 4200;
  const a = rnd() * 3200;
  if (Climate.classify(t, p, a) !== Climate.classify(t, p, a)) drift++;
}
if (drift) fail(`classify недетерминирован: ${drift} расхождений`);

if (fails.length) {
  console.log(`\n✗ провалов: ${fails.length}`);
  for (const f of fails) console.log('  • ' + f);
  process.exit(1);
}
console.log('\n✓ биомы: все проверки прошли');
