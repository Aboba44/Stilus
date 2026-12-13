'use strict';

const assert = require('node:assert/strict');
const { fixture } = require('./rift-valleys');
require('../../src/js/ocean-flow');
const { Hydro, Climate, Tectonics } = window.AF;

// Последняя клетка суши перед морем. Запоминаем результат для всего пути.
function seaOutlets({ recv, sink, land }) {
  const outlets = new Int32Array(recv.length).fill(-2);
  for (let i = 0; i < recv.length; i++) {
    if (!land[i] || outlets[i] !== -2) continue;
    const path = [];
    let j = i;
    while (recv[j] >= 0 && outlets[j] === -2) {
      path.push(j);
      assert(path.length <= recv.length, 'Цикл в графе стока');
      j = recv[j];
    }
    if (outlets[j] === -2) outlets[j] = sink[j] === 1 ? j : -1;
    for (const k of path) outlets[k] = outlets[j];
  }
  return outlets;
}

for (const seed of [457, 771, 4242]) {
  // Одинаковая береговая линия, без вырезания новых озёр при сравнении.
  const opts = { ...fixture(true), seed, debug: true, carveLakes: false, climate: { v: 4 } };
  const old = Hydro.build({ ...opts, tectonicVersion: 3 });
  const current = Hydro.build({ ...opts, tectonicVersion: 4 });
  const { gw, gh, cell, uplift, forelandDepth } = current.tectonics;
  assert.equal(old.tectonics.forelandDepth, null);
  assert.deepEqual(current._dbg.land, old._dbg.land);
  const repeat = Tectonics.build({ ...opts, tectonicVersion: 4 });
  assert.deepEqual(repeat.forelandDepth, forelandDepth);
  assert.deepEqual(repeat.uplift, uplift);

  let windward = 0, leeward = 0, samples = 0;
  let plateauSide = 0;
  for (let y = 80; y < 400; y += cell) {
    const row = Math.floor(y / cell) * gw;
    let crest = row, trough = row;
    for (let i = row; i < row + gw; i++) {
      if (old.tectonics.uplift[i] > old.tectonics.uplift[crest]) crest = i;
      if (forelandDepth[i] > forelandDepth[trough]) trough = i;
    }
    const side = Math.sign(crest - trough);
    if (!plateauSide) plateauSide = side;
    assert.equal(side, plateauSide, 'Плато сменило сторону вдоль границы');
    // На двух расстояниях от гребня поднялась поверхность целой полосы.
    for (const d of [6, 9]) {
      const i = crest + side * d;
      assert(current._elev[i] > old._elev[i] + 0.05, 'Поперечный профиль плато');
    }
    assert(current._elev[trough] < old._elev[trough] - 0.025, 'Дно предгорного прогиба');
    const dx = Math.sign(Climate.windAt(current.climate, crest).x);
    for (let d = 1; d <= 4; d++) {
      windward += current.climate.precip[crest - dx * d];
      leeward += current.climate.precip[crest + dx * d];
      samples++;
    }
  }
  assert(windward > leeward * 1.4, 'Контраст осадков на склонах хребта');
  const before = seaOutlets(old._dbg), after = seaOutlets(current._dbg);
  let changed = 0, draining = 0;
  for (let i = 0; i < gw * gh; i++) {
    const a = before[i], b = after[i];
    if (a < 0 || b < 0) continue;
    draining++;
    if (Math.hypot(a % gw - b % gw, Math.floor(a / gw) - Math.floor(b / gw)) * cell > 20) changed++;
  }
  assert(changed > draining * 0.02, 'Сток в прежние участки побережья');
  console.log(seed, 'осадки на склонах, мм/год:', Math.round(windward / samples), Math.round(leeward / samples),
    'изменился выход к морю:', changed, 'из', draining);
}

// Одна и та же пара сходящихся плит. Севернее обе стороны материковые,
// южнее на западной стороне появляется океаническая кора.
{
  const opts = fixture(true);
  const crust = { inset: 20, shapes: [
    { x1: 360, y1: 80, x2: 360, y2: 170, r1: 120, r2: 100 },
    { x1: 400, y1: 135, x2: 400, y2: 430, r1: 49, r2: 49 }
  ] };
  const model = Tectonics.build({ ...opts, crust, tectonicVersion: 5 });
  const overview = Tectonics.geology(opts.plates, opts.w, opts.h, opts.seed, [], false, 5, [], {}, crust);
  function section(y, field) {
    const start = Math.floor(y / model.cell) * model.gw;
    return Math.max(...field.subarray(start, start + model.gw));
  }
  assert(section(170, model.forelandDepth) > 0.1 && section(300, model.forelandDepth) === 0);
  assert(section(170, model.uplift) > section(300, model.uplift) * 1.5);
  const at = y => overview.zones.find(z => Math.min(z.from[1], z.to[1]) <= y && Math.max(z.from[1], z.to[1]) > y);
  assert(at(170).crustA && at(170).crustB && at(170).sinking === null);
  assert(!at(300).crustA && at(300).crustB && at(300).sinking === 0);
  assert(overview.volcanoes.some(v => v.y > 260 && v.y < 330 && v.upper === 1));
  assert.deepEqual(Tectonics.build({ ...opts, crust, tectonicVersion: 4 }).uplift,
    Tectonics.build({ ...opts, tectonicVersion: 4 }).uplift);
}
