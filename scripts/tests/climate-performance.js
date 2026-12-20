'use strict';

// Не участвует в быстрой проверке. Запускать без параллельных сборок.
// Один общий берег и рельеф, отдельный процесс Node на каждое сочетание.
// --alternate: замер времени в общем процессе со сменой порядка в каждом круге.
// Загрузку карты, построение тектонического рельефа и прокладку русел
// не включаем во время климатического расчёта.
const assert = require('node:assert/strict');
const { fork } = require('node:child_process');
const { createHash } = require('node:crypto');
const { performance } = require('node:perf_hooks');
global.window = { AF: {} };
for (const name of ['mapdoc', 'worldgen', 'tectonics', 'climate', 'ocean-flow', 'hydro']) {
  require('../../src/js/' + name + '.js');
}
const { WorldTypes, WorldGen, Hydro, Climate, Tectonics } = window.AF;

function fieldBytes(root) {
  const fields = new Set(), buffers = new Set();
  function visit(item) {
    if (!item || typeof item !== 'object' || fields.has(item)) return;
    fields.add(item);
    if (ArrayBuffer.isView(item)) buffers.add(item.buffer);
    else for (const child of Object.values(item)) visit(child);
  }
  visit(root);
  return Array.from(buffers).reduce((sum, b) => sum + b.byteLength, 0);
}

async function fixture() {
  const small = process.argv.includes('--small');
  const w = small ? 1200 : 6000, h = small ? 800 : 4000, seed = 909;
  const worldType = 'supercontinent', type = WorldTypes[worldType];
  const { params, mask, plates, hotspots } = await WorldGen.generate({
    w, h, seed, worldType, rivers: 0, landShare: type.land / 100,
    clusters: type.clusters, continents: type.continents, tectonics: 1, tectonicVersion: Tectonics.VERSION
  });
  const world = { params, seed, plates, hotspots };
  const { climate: cl, elevCoarse: grid } = Hydro.build({ w, h, seed, mask, world, plates, hotspots,
    tectonics: 1, tectonicVersion: params.tectonicVersion, crust: params.crust, carveLakes: false,
    rivers: 0.25, climate: { v: Climate.VERSION } });
  assert(cl?.ocean && grid, 'Не удалось подготовить общий рельеф и берег');
  const { land, cell, gw, gh } = cl;
  const elev = Float32Array.from(grid.data, q => (q / 255) * grid.max);
  return { w, h, seed, cell, gw, gh, world, widthKm: 40000, land, elev, oceanLinks: cl.ocean.links };
}

const median = list => {
  const sorted = list.slice().sort((a, b) => a - b);
  return Math.round((sorted[(list.length - 1) >> 1] + sorted[list.length >> 1]) * 0.5);
};
const mib = bytes => +(bytes / (1024 * 1024)).toFixed(1);

function measure({ grid, runs, plans }) {
  const results = plans.map(({ preset, quality }) => ({
    params: { v: preset === 'legacy' ? 4 : Climate.VERSION, seasonVersion: Climate.SEASON_VERSION,
      tilt: 23.5, preset, quality },
    times: [], cpu: []
  }));
  const runoffField = new Uint16Array(grid.land.length * 12);
  for (let run = 0; run <= runs; run++) for (let k = 0; k < results.length; k++) {
    const result = results[(k + run) % results.length];
    const { params, times, cpu } = result;
    global.gc();
    const start = performance.now(), used = process.cpuUsage();
    const cl = Climate.build({ ...grid, params, runoffField });
    const ms = performance.now() - start, delta = process.cpuUsage(used);
    if (run) {
      times.push(Math.round(ms));
      cpu.push((delta.user + delta.system) / 1000);
    }
    if (params.preset === 'realistic') assert(cl.ocean.depth?.some(v => v > 1000));
    const digest = createHash('sha256').update(cl.temp).update(cl.precip).update(cl.biome)
      .update(cl.sst).update(runoffField).digest('hex');
    if (!run) { result.hash = digest; result.fieldsMiB = mib(fieldBytes(cl)); }
    else assert.equal(digest, result.hash, 'Повторная сборка изменила результат');
  }
  // Общий пик RSS нельзя приписать отдельному набору параметров.
  const peakMiB = plans.length === 1 ? mib(process.resourceUsage().maxRSS * 1024) : undefined;
  return results.map(({ params, times, cpu, fieldsMiB }) => ({ preset: params.preset, quality: params.quality,
    times, medianMs: median(times), cpuMs: median(cpu), fieldsMiB, peakMiB }));
}

function isolated(settings) {
  return new Promise((resolve, reject) => {
    const child = fork(__filename, ['--worker'], { execArgv: ['--expose-gc'], serialization: 'advanced' });
    let result;
    child.once('message', value => { result = value; });
    child.once('error', reject);
    child.once('exit', code => {
      if (code === 0 && result) resolve(result);
      else reject(new Error('Незавершённое измерение, код ' + code));
    });
    child.send(settings);
  });
}

async function main() {
  const runs = Number(process.argv.find(arg => arg.startsWith('--runs='))?.slice(7) ?? 3);
  assert(Number.isSafeInteger(runs) && runs >= 1, 'Укажите число повторов через --runs=N');
  const grid = await fixture();
  console.log(JSON.stringify({ node: process.version, size: [grid.w, grid.h], grid: [grid.gw, grid.gh],
    seed: grid.seed, tectonics: grid.world.params.tectonicVersion, runs }));
  const alternate = process.argv.includes('--alternate'), plans = [];
  if (alternate || process.argv.includes('--legacy')) plans.push({ preset: 'legacy', quality: 'v4' });
  for (const preset of ['simple', 'realistic']) {
    for (const quality of ['economy', 'standard', 'high']) {
      if (!alternate || quality === 'standard' || (preset === 'simple' && quality === 'economy')) {
        plans.push({ preset, quality });
      }
    }
  }
  for (const group of alternate ? [plans] : plans.map(plan => [plan])) {
    const values = await isolated({ grid, runs, plans: group });
    for (const value of values) console.log(JSON.stringify(value));
  }
}

if (process.argv.includes('--worker')) {
  process.once('message', options => process.send(measure(options), () => process.disconnect()));
} else main().catch(err => { console.error(err); process.exitCode = 1; });
