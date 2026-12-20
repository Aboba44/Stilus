'use strict';

/**
 * Умолчания генерации: один источник правды.
 *
 * Проверяем, что у каждой настройки есть и умолчание, и предел; что умолчание
 * лежит в пределе; что форма по умолчанию совпадает с типом `clusters` (он же
 * выбран на старте); что `widthKm` имеет умолчание 40 000 и предел.
 *
 * Запуск: node scripts/tests/gen-defaults.js
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..', '..');
global.window = {};
for (const file of ['worldgen.js', 'worldtypes.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(root, 'src', 'js', file), 'utf8'), { filename: file });
}
const { WorldTypes, WorldTypePresets } = global.window.AF;
const { GEN_DEFAULTS, GEN_RANGES, GEN_CHOICES } = WorldTypePresets;
const fails = [];

if (!GEN_DEFAULTS || !GEN_RANGES) fails.push('GEN_DEFAULTS/GEN_RANGES не экспортированы');
const defaults = GEN_DEFAULTS || {};
const ranges = GEN_RANGES || {};

for (const key of Object.keys(ranges)) {
  if (!(key in defaults)) fails.push(`нет умолчания для «${key}»`);
  const v = Number(defaults[key]);
  const [min, max] = ranges[key];
  if (!Number.isFinite(v) || v < min || v > max) {
    fails.push(`«${key}» = ${defaults[key]} вне предела ${min}…${max}`);
  }
}
for (const key of Object.keys(defaults)) {
  if (key !== 'type' && !(key in ranges) && !(key in GEN_CHOICES)) fails.push(`у «${key}» нет предела`);
}
for (const [key, choices] of Object.entries(GEN_CHOICES)) {
  if (!choices.includes(defaults[key])) fails.push('Неизвестное значение ' + key);
}
if (defaults.climatePreset !== 'simple' || defaults.climateQuality !== 'standard')
  fails.push('Для новых карт нужен упрощённый климат стандартного качества');

const T = WorldTypes.clusters;
const shape = {
  land: T.land,
  clusters: T.clusters,
  continents: T.continents,
  islandFragment: Math.round(T.islandFragment * 100),
  islandElongation: Math.round(T.islandElongation * 100),
  massDecay: Math.round(T.massDecay * 100),
  mainSize: Math.round(T.mainSize * 100),
  islandGain: Math.round(T.islandGain * 100),
  islandShare: Math.round(T.islandShare * 100),
  islandSize: Math.round(T.islandSize * 100)
};
for (const [key, v] of Object.entries(shape)) {
  if (defaults[key] !== v) fails.push(`форма «${key}»: умолчание ${defaults[key]}, у clusters ${v}`);
}

if (defaults.type !== 'clusters') fails.push(`тип по умолчанию «${defaults.type}», ожидался clusters`);
if (defaults.widthKm !== 40000) fails.push(`widthKm по умолчанию ${defaults.widthKm}, ожидалось 40000`);
if (!ranges.widthKm || ranges.widthKm[0] !== 1000 || ranges.widthKm[1] !== 1000000) {
  fails.push('widthKm: предел должен быть 1000…1000000');
}

const report = {
  keys: Object.keys(ranges).length + Object.keys(GEN_CHOICES).length,
  defaults: Object.keys(defaults).length - 1,
  widthKm: defaults.widthKm,
  type: defaults.type,
  fails
};
console.log(JSON.stringify(report, null, 1));
if (fails.length) {
  console.error('\nНЕ ПРОШЛО:');
  for (const f of fails) console.error(' • ' + f);
  process.exit(1);
}
console.log('\nОК');
