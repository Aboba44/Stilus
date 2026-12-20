'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

global.window = {};
for (const file of ['appearance.js', 'mapdoc.js', 'worldgen.js', 'worldsketch.js', 'tectonics.js',
  'climate-transport.js', 'climate.js', 'ocean-flow.js', 'hydro.js', 'mountains.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(__dirname, '../../src/js', file), 'utf8'), { filename: file });
}
const { WorldSketch } = window.AF;

const w = 420;
const h = 240;
const mask = new Uint8Array(w * h);
const edges = [50, 208, 213, 370];
for (let y = 0; y < h; y++) {
  mask.fill(255, y * w + edges[0], y * w + edges[1]);
  mask.fill(255, y * w + edges[2], y * w + edges[3]);
}

function visit(mask, x, y, land) {
  const seen = new Uint8Array(mask.length);
  const queue = [y * w + x];
  seen[queue[0]] = 1;
  const push = (i) => {
    if (!seen[i] && (mask[i] >= 128) === land) {
      seen[i] = 1;
      queue.push(i);
    }
  };
  for (let k = 0; k < queue.length; k++) {
    const i = queue[k];
    const x = i % w;
    if (x > 0) push(i - 1);
    if (x + 1 < w) push(i + 1);
    if (i >= w) push(i - w);
    if (i + w < mask.length) push(i + w);
  }
  return { seen, area: queue.length };
}

const snapshot = new Uint8Array(mask);
const opts = { mask, w, h, seed: 37621, strength: 1 };
const refined = WorldSketch.refine(opts);
const gentle = WorldSketch.refine({ ...opts, strength: 0.15 });
assert.deepEqual(mask, snapshot, 'исходный набросок сохраняется');
assert.deepEqual(refined, WorldSketch.refine(opts), 'результат повторяется по seed');
assert.notDeepEqual(refined, WorldSketch.refine({ ...opts, seed: 512 }), 'другой seed меняет берег');
assert.deepEqual(mask, WorldSketch.refine({ ...opts, strength: 0 }), 'нулевая сила сохраняет маску');
assert.deepEqual(new Uint8Array(w * h), WorldSketch.refine({ ...opts, mask: new Uint8Array(w * h) }), 'пустой холст');

let changed = 0;
let reclaimed = 0;
let eroded = 0;
const ceiling = WorldSketch.maxShift(w, h, 1);
for (let i = 0; i < refined.length; i++) {
  const x = i % w;
  if (x >= edges[1] && x < edges[2]) assert.equal(refined[i], 0, 'ширина пролива сохраняется');
  if (refined[i] === mask[i]) continue;
  changed++;
  if (refined[i] >= 128) reclaimed++;
  else eroded++;
  assert.ok(edges.some((edge) => Math.abs(x + 0.5 - edge) <= ceiling), 'пиксель изменился вне полосы');
}
assert.ok(reclaimed > 50 && eroded > 50, 'берег получил и бухты, и мысы');
const gentleChanges = gentle.reduce((n, px, i) => n + (px !== mask[i]), 0);
assert.ok(gentleChanges > 0 && changed > gentleChanges * 4, 'разница между лёгкой правкой и переработкой заметна');
assert.ok(changed > mask.length * 0.065, 'на сильной настройке меняется общая форма');
const left = visit(refined, 100, 0, true);
const right = visit(refined, 300, 0, true);
assert.equal(left.seen[300], 0, 'материки не слились');
assert.equal(left.area + right.area, refined.reduce((sum, px) => sum + (px >= 128), 0), 'суша не распалась');
assert.equal(visit(refined, 210, 0, false).seen[(h - 1) * w + 210], 1, 'сквозной пролив сохранился');
console.log(`worldsketch: изменено ${changed} px, полоса до ${ceiling} px, оба материка и пролив на месте`);

// Ручная лужа меньше порога очистки генератора озёр.
const wet = new Uint8Array(refined);
for (let y = 118; y <= 122; y++) wet.fill(0, y * w + 123, y * w + 128);
const params = { sketch: true, climate: { v: 2 }, rivers: 0.6, widthKm: 40000, tectonics: 0 };
const built = WorldSketch.build({ ...opts, mask: wet, params, lakeMinShare: 0.00005 });
assert.ok(built.hydro.elevCoarse?.data.some((value) => value > 0), 'создан рельеф');
assert.ok(built.hydro.climate, 'рассчитан климат');
assert.ok(built.hydro.rivers.length > 0, 'рассчитаны реки');
assert.equal(built.mountains.triangles.length, 0, 'набросок без плит не получает горы');
assert.ok(built.world.mask[120 * w + 125] < 128, 'маленькое ручное озеро сохранилось');
assert.equal(visit(built.world.mask, 210, 0, false).seen[(h - 1) * w + 210], 1, 'расчёт воды не закрыл пролив');
console.log(`worldsketch: ${built.hydro.rivers.length} рек, ${built.hydro.stats.lakesCarved} новых озёр, климат и горы`);

const sketch = { w, h, seed: opts.seed, mask: built.world.mask };
const suggestion = WorldSketch.suggestTectonics(sketch);
assert.deepEqual(WorldSketch.suggestTectonics(sketch), suggestion, 'плиты повторяются при том же seed');
assert.equal(suggestion.plates.length, 12);
assert.ok(suggestion.plates.some((p) => p.c) && suggestion.plates.some((p) => !p.c));
assert.ok(suggestion.plates.every((p) => p.c === +(sketch.mask[p.y * w + p.x] >= 128)), 'тип плиты соответствует месту ядра');
assert.ok(suggestion.hotspots.length > 0);
const withPlates = WorldSketch.build({ ...sketch, params: { ...params, tectonics: 1 }, ...suggestion });
assert.deepEqual(withPlates.world.mask, sketch.mask, 'плиты не меняют берег или озёра');
assert.notDeepEqual(withPlates.hydro.elevCoarse.data, built.hydro.elevCoarse.data, 'плиты влияют на высоту');
assert.ok(withPlates.mountains.chains > 0, 'есть горные цепи по границам плит');
assert.ok(withPlates.hydro.rivers.length > 0 && withPlates.hydro.climate, 'пересчитаны сток и климат');
const climate = { v: window.AF.Climate.VERSION, seasonVersion: 5, preset: 'realistic', quality: 'standard' };
const withoutPlates = WorldSketch.build({ ...sketch, params: { ...params, climate } });
assert.ok(!withoutPlates.hydro.climate.ocean.depth, 'у наброска без плит нет тектонических глубин');
assert.ok(withoutPlates.hydro.climate.alt.every(a => a < 610), 'без плит остаются равнины и холмы');
assert.equal(withoutPlates.mountains.triangles.length, 0);
const realistic = WorldSketch.build({ ...sketch, params: { ...params, tectonics: 1, climate }, ...suggestion });
assert.deepEqual(realistic.world.mask, sketch.mask);
assert.ok(realistic.hydro.climate.ocean.depth.some(d => d > 0), 'плиты управляют глубиной и в наброске');
assert.ok(realistic.hydro.climate.seasons.soil.capacity.some(mm => mm > 0 && mm !== 150), 'появился местный дренаж');
console.log(`worldsketch: ${withPlates.world.plates.length} плит, ${withPlates.mountains.chains} горных цепей, маска совпала побитово`);
