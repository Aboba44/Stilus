'use strict';

// Инварианты проверяем строго. Отдельно измеряем вклад переноса тепла
// и тектоники на одинаковом берегу, без генерации новой карты для пары.
const assert = require('node:assert/strict');
const { performance } = require('node:perf_hooks');
global.window = { AF: {} };
for (const name of ['mapdoc', 'worldgen', 'tectonics', 'climate', 'ocean-flow', 'hydro']) {
  require('../../src/js/' + name + '.js');
}
const { Climate, OceanFlow, Hydro, WorldGen, WorldTypes, Tectonics } = window.AF;
const params = { v: Climate.VERSION, seasonVersion: Climate.SEASON_VERSION, tilt: 23.5,
  preset: process.argv.includes('--realistic') ? 'realistic' : 'simple',
  quality: process.argv.includes('--economy') ? 'economy' : process.argv.includes('--high') ? 'high' : 'standard' };
const round = n => Number(n.toFixed(3));

function differences(a, b) {
  assert.deepEqual(a.land, b.land, 'В контрольной паре изменился берег');
  let n = 0, dt = 0, dp = 0, biome = 0, swing = 0, dry = 0;
  for (let i = 0; i < a.land.length; i++) {
    if (!a.land[i]) continue;
    n++;
    dt += Math.abs(a.temp[i] - b.temp[i]);
    dp += Math.abs(a.precip[i] - b.precip[i]);
    biome += a.biome[i] !== b.biome[i];
    swing += a.seasons.rainSwing[i] !== b.seasons.rainSwing[i];
    dry += a.seasons.soil.dryMonths[i] !== b.seasons.soil.dryMonths[i];
  }
  assert(n > 0 && Number.isFinite(dt + dp), 'Нет корректного сравнения суши');
  return { cells: n, meanAbsC: round(dt / n), meanAbsMm: round(dp / n),
    biomePct: round(100 * biome / n), dryMonthsChanged: dry, rainSwingChanged: swing };
}

function plains() {
  const gw = 600, gh = 360, n = gw * gh;
  const land = new Uint8Array(n);
  for (let y = 0; y < gh; y++) land.fill(1, y * gw + 210, y * gw + 390);
  const run = height => {
    const elev = Float32Array.from(land, (l, i) =>
      l ? 0.05 + height * Math.exp(-(((i % gw - 235) / 6) ** 2)) : 0);
    return Climate.build({ gw, gh, cell: 2, land, elev, seed: 771, params });
  };
  const a = run(0), b = run(0.15);
  const sameHeight = a.alt.every((v, i) => v === b.alt[i]);
  const result = differences(a, b);
  assert(sameHeight && a.alt.every(h => h === 0), 'Неверная контрольная равнина');
  assert.deepEqual(a.precip, b.precip, 'Разные осадки при одной высоте в метрах');
  assert.deepEqual(a.biome, b.biome, 'Разные биомы при одной высоте в метрах');
  console.log('Равнина', { sameHeight, ...result });
  // Настоящий хребет должен создавать дождевую тень.
  const ridge = run(0.82), row = Math.floor(gh * (0.5 - 48 / 180)) * gw;
  assert(ridge.alt[row + 235] > ridge.alt[row + 220]);
  assert(ridge.precip[row + 220] > ridge.precip[row + 250], 'Исчезла дождевая тень');
}

function straits() {
  const gw = 500, gh = 250, y = 54;
  // При сезонном ветре и подъёме воды край листа и настоящий берег
  // физически различны. Воспроизводим равные условия над сушей
  // с наветренной стороны (не менее 3500 км для каждого бассейна).
  const margin = 60, half = margin / 2;
  let isolated;
  const norm = Climate.seaTempAt(Climate.latitudeAt(y, gh, 0.5, 1), 0, params.v);
  for (const opening of [0, 1, 24]) {
    const land = new Uint8Array(gw * gh);
    for (let j = 0; j < gh; j++) {
      land.fill(1, j * gw, j * gw + margin);
      land.fill(1, (j + 1) * gw - margin, (j + 1) * gw);
    }
    for (let j = 0; j < gh - opening; j++) land.fill(1, j * gw + 250 - half, j * gw + 250 + half);
    const cl = Climate.build({ gw, gh, cell: 2, land, elev: new Float32Array(land.length), seed: 771, params });
    let exchange = 0;
    for (let j = 0; j < gh; j++) exchange += Math.abs(cl.ocean.east[j * gw + 249]);
    const peak = x => Math.max(...cl.sst.subarray(y * gw + x, y * gw + x + 24)) - norm;
    const west = peak(margin), east = peak(250 + half);
    assert(Number.isFinite(west + east + exchange));
    if (!opening) {
      isolated = west;
      assert.equal(exchange, 0, 'Вода прошла сквозь сушу');
      assert(Math.abs(west - east) < 1e-4, 'Одинаковые изолированные океаны расходятся ' + (west - east));
    }
    if (opening === 1) {
      assert.equal(exchange, 0, 'Одиночная грань в замкнутой системе не может иметь сквозного расхода');
      assert(Math.abs(west - isolated) < 0.01 && Math.abs(east - isolated) < 0.01,
        'Удалённый проход изменил температуру всего океана');
    }
    if (opening === 24) assert(exchange > 0, 'Нет обмена в широком проливе');
    console.log('Пролив', { opening, exchange: round(exchange), westC: round(west), eastC: round(east) });
  }
}

// Высоты и ёмкость почвы читают ореолы разной ширины. Включаем
// неполные крайние участки и берег внутри участка.
function checkRects(grid, cl) {
  const { gw, gh } = grid;
  for (const size of [31, 64]) {
    const rects = [];
    for (let y0 = 0; y0 < gh; y0 += size) for (let x0 = 0; x0 < gw; x0 += size) {
      rects.push({ x0, y0, x1: Math.min(gw, x0 + size) - 1, y1: Math.min(gh, y0 + size) - 1 });
    }
    for (const order of [rects, rects.slice().reverse()]) {
      const out = new Float32Array(gw * gh).fill(NaN);
      for (const rect of order) Climate.altitudesFromRect({ ...grid, rect, out });
      assert.deepEqual(out, cl.alt, 'Высота по участкам отличается от полного расчёта');
      if (!cl.seasons.soil.capacity) continue;
      const capacity = new Uint8Array(gw * gh).fill(255);
      const fields = { ...cl, alt: out };
      for (const rect of order) {
        const { x0, x1, y0, y1 } = rect, width = x1 - x0 + 1;
        const part = Climate.soilStorage(fields, rect);
        assert.equal(part.length, width * (y1 - y0 + 1));
        for (let y = y0; y <= y1; y++) {
          const from = (y - y0) * width;
          capacity.set(part.subarray(from, from + width), y * gw + x0);
        }
      }
      assert.deepEqual(capacity, cl.seasons.soil.capacity, 'Ёмкость почвы изменилась на стыке участков');
    }
  }
}

// Убираем только направленный перенос, сохраняя обмен соседних клеток.
function withoutAdvection(build) {
  const transport = OceanFlow.transportHeat;
  try {
    OceanFlow.transportHeat = (field, target) => transport(field, target, 0);
    return build();
  } finally {
    OceanFlow.transportHeat = transport;
  }
}

function checkLakes(hydro) {
  const a = hydro.climate;
  const runoff = Climate.localRunoff(a);
  const area = a.cell * a.cell;
  const mean = runoff.reduce((sum, v) => sum + v, 0) / Math.max(1, a.stats.landCells);
  for (const lake of hydro._lakes) {
    const { rain, evaporation, supply } = lake.balance;
    assert(Number.isFinite(supply + rain + evaporation + lake.total));
    assert(lake.release >= 0 && lake.release <= 1);
    const extra = lake.monthlyExcess?.reduce((sum, v) => sum + v, 0) ?? 0;
    const annual = lake.total * mean / area;
    const months = lake.inflow * mean / area * lake.release + extra;
    assert(Math.abs(annual - months) < 1e-6 * Math.max(1, annual), 'Различаются год и сумма месяцев на озере');
    if (lake.outlet >= 0) assert(supply > evaporation);
    if (lake.endorheic || lake.seasonal) assert.equal(lake.outlet, -1);
  }
}

// В мире для сравнения течений озёр может не быть вовсе. Здесь нужны
// настоящие вырезанные водоёмы, включая потерю части пришедшей воды.
async function lakeWorld(seed) {
  const w = 1080, h = 720, worldType = 'supercontinent', p = WorldTypes[worldType];
  const world = await WorldGen.generate({ w, h, seed, worldType, rivers: 0,
    landShare: p.land / 100, clusters: p.clusters, continents: p.continents,
    tectonics: 1, tectonicVersion: Tectonics.VERSION });
  const hydro = Hydro.build({ w, h, seed, world, mask: world.mask, rivers: 0.45, widthKm: 40000,
    carveLakes: true, cleanSourceLakes: true, lakeMinShare: 0.00005,
    tectonics: 1, tectonicVersion: Tectonics.VERSION, crust: world.params.crust,
    plates: world.plates, hotspots: world.hotspots, climate: params });
  const lakes = hydro._lakes, open = lakes.filter(l => l.outlet >= 0);
  assert(lakes.length, 'Нет озёр');
  checkLakes(hydro);
  console.log('Проверен баланс озёр', { seed, total: lakes.length, open: open.length });
  return lakes;
}

async function world(worldType, seed) {
  const w = 768, h = 480, p = WorldTypes[worldType];
  const generated = await WorldGen.generate({ w, h, seed, worldType, rivers: 0,
    landShare: p.land / 100, clusters: p.clusters, continents: p.continents,
    tectonics: 1, tectonicVersion: Tectonics.VERSION });
  const opts = { w, h, seed, mask: generated.mask, rivers: 0.45, widthKm: 40000, carveLakes: false,
    tectonics: 1, tectonicVersion: Tectonics.VERSION, crust: generated.params.crust,
    plates: generated.plates, hotspots: generated.hotspots, climate: params };
  const hydro = Hydro.build({ ...opts, world: generated });
  const a = hydro.climate, e = hydro.elevCoarse;
  assert(a && e && hydro.tectonics, 'Не удалось построить климат или тектонику');
  assert(!a.biome.includes(Climate.BIOME.MONTANE), 'Автоматический горный пояс');
  if (seed === 771 && worldType === 'twoContinents') {
    const { FOREST, TAIGA } = Climate.BIOME;
    assert(a.stats.shares[FOREST] > 0.02 && a.stats.shares[TAIGA] > 0.02, 'Пропал умеренный лес или тайга');
    assert(a.alt.some((height, i) => height > 1200 && hydro.tectonics.uplift[i] > 0), 'Нет поднятий');
    assert(a.biome.some((id, i) => a.alt[i] > 1200 && (id === FOREST || id === TAIGA)), 'Нет горного леса');
  }
  if (hydro._lakes.length) checkLakes(hydro);
  const rebuild = () => Hydro.buildClimate({ w, h, seed, mask: opts.mask, world: generated, widthKm: opts.widthKm,
    params, cell: e.cell, max: e.max, elev: e.data }).climate;
  const repeat = rebuild();
  if (params.preset === 'realistic') {
    assert(a.ocean.depth?.some(v => v > 1000), 'Потеряна глубина океана');
    assert.deepEqual(repeat.ocean.depth, a.ocean.depth, 'Изменилось дно океана');
    assert.deepEqual(repeat.seasons.soil, a.seasons.soil, 'Изменился водный баланс почвы');
    const noDepth = Hydro.buildClimate({ w, h, seed, mask: opts.mask, widthKm: opts.widthKm,
      params, cell: e.cell, max: e.max, elev: e.data }).climate;
    assert.deepEqual(a.alt, noDepth.alt);
    assert(a.ocean.east.some((v, i) => Math.abs(v - noDepth.ocean.east[i]) > 0.01));
    assert(a.temp.some((v, i) => a.land[i] && Math.abs(v - noDepth.temp[i]) > 0.01));
  }
  for (const key of ['temp', 'precip', 'alt', 'biome', 'sst']) {
    assert.deepEqual(repeat[key], a[key], 'Расхождение при повторном расчёте ' + key);
  }
  checkRects({ gw: e.gw, gh: e.gh, land: a.land, max: e.max, elev: e.data, version: a.version }, a);
  const currents = differences(a, withoutAdvection(rebuild));
  const noTectonics = Hydro.build({ ...opts, world: generated, tectonics: 0 }).climate;
  assert(noTectonics.alt.every(h => h < 610), 'На равнине без тектоники выросли горы');
  assert(!noTectonics.ocean.depth, 'При отключённых плитах осталось тектоническое дно');
  const tectonics = differences(a, noTectonics);
  assert(currents.meanAbsC > 0, 'Потерян перенос тепла на сушу');
  assert(currents.rainSwingChanged && currents.dryMonthsChanged && currents.biomePct,
    'Течения не дошли до сезонных осадков, почвы или биомов');
  assert(tectonics.biomePct > 0, 'Тектоника перестала влиять на биомы');
  assert(tectonics.meanAbsMm > 0, 'Тектоника перестала влиять на осадки');
  console.log(JSON.stringify({ worldType, seed, climateMs: a.stats.buildMs, currents, tectonics }));
}

async function main() {
  const start = performance.now();
  console.log('Версии', params, 'тектоника', Tectonics.VERSION);
  plains();
  straits();
  // В правдоподобном расчёте на 909 испарение превышает приток во всех четырёх озёрах.
  const lakes = [...await lakeWorld(909), ...await lakeWorld(17)];
  const open = lakes.filter(l => l.outlet >= 0);
  assert(open.length && open.length < lakes.length, 'Нужны и замкнутые, и проточные озёра');
  assert(open.some(l => l.release > 0 && l.release < 1), 'Нет перелива с потерями');
  const all = process.argv.includes('--worlds');
  for (const type of all ? ['twoContinents', 'archipelago', 'supercontinent'] : ['twoContinents']) {
    for (const seed of all ? [771, 457, 4242] : [771]) await world(type, seed);
  }
  console.log('Проверки завершены', { totalMs: Math.round(performance.now() - start),
    processPeakMiB: round(process.resourceUsage().maxRSS / 1024) });
}
main().catch(err => { console.error(err); process.exitCode = 1; });
