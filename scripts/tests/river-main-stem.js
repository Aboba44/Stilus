'use strict';

/**
 * Главная река — один объект от истока до устья.
 *
 * На слиянии главным продолжением должен быть тот участок, который приносит
 * к узлу больше воды. Раньше сравнивалась площадь в самом узле — она у всех
 * притоков одна и та же (это уже общая вода), поэтому главного выбирал порядок
 * обхода сетки: русло рвалось на два объекта, и на карте большая река
 * «кончалась», уступая меньшей.
 *
 * Проверка: у каждого узла главный приток — тот, у кого больше `aIn`; он и
 * участок ниже узла входят в одну реку (`feature`).
 *
 * Запуск: node scripts/tests/river-main-stem.js [W] [H] [seed]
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
for (const file of ['appearance.js', 'mapdoc.js', 'worldgen.js', 'hydro.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(root, 'src', 'js', file), 'utf8'), { filename: file });
}
const { WorldGen, WorldTypes, Hydro } = global.window.AF;

const W = Number(process.argv[2] || 1600);
const H = Number(process.argv[3] || 1000);
const seed = Number(process.argv[4] || 20261127);
const type = process.env.WORLD_TYPE || 'clusters';
const failures = [];

(async () => {
  const P = WorldTypes[type] || WorldTypes.clusters;
  const world = await WorldGen.generate({
    w: W, h: H, seed, worldType: type,
    landShare: P.land / 100, clusters: P.clusters, continents: P.continents,
    plates: 10, islands: 0.55, coast: 0.65, rivers: 0
  }, () => {});
  const hydro = Hydro.build({
    mask: world.mask, w: W, h: H, seed, rivers: 0.45, carveLakes: true, debug: true
  });
  const reaches = (hydro._dbg && hydro._dbg.reaches) || [];
  if (!reaches.length) failures.push('участки не попали в отладку');

  const byStart = new Map();
  for (const r of reaches) byStart.set(r.start, r);
  const byEnd = new Map();
  for (const r of reaches) {
    if (r.mouth !== 'junction') continue;
    if (r.start === r.end) continue;
    if (!byEnd.has(r.end)) byEnd.set(r.end, []);
    byEnd.get(r.end).push(r);
  }

  let junctions = 0;
  let notBiggest = 0;
  let splitObject = 0;
  let droppedShort = 0;
  const samples = [];
  for (const [end, list] of byEnd) {
    const down = byStart.get(end);
    if (!down) continue;
    junctions++;
    // Главный — по принесённой воде, при равенстве — меньший id.
    let best = list[0];
    for (const r of list) {
      if (r.aIn > best.aIn + 1e-6 || (Math.abs(r.aIn - best.aIn) <= 1e-6 && r.id < best.id)) best = r;
    }
    const main = list.find((r) => r.continues);
    if (!main) {
      // Из озера начинается новая река: это не разрыв, а точка перелива.
      if (down.startKind !== 'lake') {
        failures.push(`узел ${end}: ни один приток не продолжается`);
        if (samples.length < 5) {
          samples.push({
            end,
            down: { id: down.id, sk: down.startKind, mouth: down.mouth },
            all: reaches.filter((x) => x.end === end).map((x) => ({
              id: x.id, aIn: x.aIn, cont: x.continues, mouth: x.mouth, sk: x.startKind
            }))
          });
        }
      }
      continue;
    }
    if (main.id !== best.id) {
      notBiggest++;
      if (samples.length < 5) samples.push({ end, main: main.id, best: best.id });
    }
    // Короткий участок мог не стать рекой (отброшен по длине): проверять нечего.
    if (main.feature < 0 || down.feature < 0) {
      droppedShort++;
      continue;
    }
    if (main.feature !== down.feature) {
      splitObject++;
      if (samples.length < 5) {
        samples.push({ end, main: main.feature, down: down.feature, aIn: main.aIn });
      }
    }
  }
  if (notBiggest) failures.push(`главным выбран не самый полноводный приток: ${notBiggest} узлов`);
  if (splitObject) failures.push(`русло рвётся на два объекта: ${splitObject} узлов`);

  console.log(JSON.stringify({
    size: `${W}×${H}`,
    type,
    rivers: hydro.rivers.length,
    reaches: reaches.length,
    junctions,
    notBiggest,
    splitObject,
    droppedShort,
    samples,
    fails: failures.slice(0, 8)
  }, null, 1));
  if (failures.length) process.exit(1);
})();
