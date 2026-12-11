'use strict';

const assert = require('node:assert/strict');
global.window = { AF: {} };
global.document = { createElement: () => ({ getContext: () => null }) };
require('../../src/js/appearance.js');
require('../../src/js/mapdoc.js');
require('../../src/js/climate.js');
require('../../src/js/ocean-flow.js');
const { Climate: C, OceanFlow: F } = window.AF;
const gw = 120, gh = 80, cell = 4, n = gw * gh;
const grid = { gw, gh, cell, land: new Uint8Array(n), equator: 0.5, band: 1 };
const at = (x,y) => y * gw + x;
const sum = arr => arr.reduce((a,b) => a+b, 0);
const near = (a,b,tol) => assert(Math.abs(a-b) <= tol, a+' ≠ '+b);

// Тепловой импульс рядом с однопиксельной дамбой. Центры климатических
// клеток с обеих сторон остаются водой даже у закрытого прохода.
const w = gw*cell, h = gh*cell, data = new Uint8Array(w*h);
const wall = 60*cell, raster = { w, h, data, scale: 1 };
for (let y=0; y<h; y++) data[y*w+wall] = 255;
const pulse = new Float32Array(n);
for (let y=15; y<19; y++) pulse[at(59,y)] = 10;
const isolated = F.transportHeat(F.build(grid,raster),pulse,6);
assert(isolated.every((v,i) => i%gw < 60 || v === 0));
for (let y=15*cell; y<23*cell; y++) data[y*w+wall] = 0;
const field = F.build(grid,raster), mixed = F.transportHeat(field,pulse,6);
near(sum(isolated), sum(pulse), 0.00001);
near(sum(mixed), sum(pulse), 0.00001);
assert(mixed[at(60,16)] > mixed[at(62,16)] && mixed[at(62,16)] > 0.01);
assert(mixed.every(v => v >= 0 && v <= 10));
const uniform = F.transportHeat(field,new Float32Array(n).fill(14),6);
assert(uniform.every(v => Math.abs(v-14)<0.0001));

// Только источник морского воздуха меняется. Атмосфера, ветер, семя и
// рельеф проходят через обычный расчёт. У второго берега ветер отжимной.
const land = new Uint8Array(n).fill(1);
for (let y=0; y<gh; y++) land.fill(0,at(55,y),at(65,y));
const args = { ...grid, land, elev:new Float32Array(n), seed:909,
  params:{ v:4, seasonVersion:2, tilt:23.5 } };
const transport = F.transportHeat;
function prescribed(delta) {
  try {
    F.transportHeat = (f, source) => source.map((v,i) => f.kind[i] ? v+delta : v);
    return C.build(args);
  } finally { F.transportHeat = transport; }
}
const warm = prescribed(4), cold = prescribed(-4);
const y = 18, downwind = at(65,y), offshore = at(54,y);
assert(C.zonalWind(Math.abs(C.latitudeAt(y,gh,0.5,1))) > 0);
const warming = i => warm.temp[i] - cold.temp[i];
const rain = i => warm.precip[i] - cold.precip[i];
assert(warming(downwind) > 3 && rain(downwind) > 100);
assert(warming(at(90,y)) < warming(downwind) && rain(at(90,y)) < rain(downwind));
near(warming(offshore),0,0.0001);
assert(Math.abs(rain(offshore)) < rain(downwind)*0.1);
const doc = new window.AF.MapDoc(w,h,window.AF.PRESETS[0]);
doc.customBiomes.set(100, { name:'Влажный берег', color:'#527858', generate:'all',
  conditions:{ precip:{ min:(warm.precip[downwind]+cold.precip[downwind])/2 } } });
doc.setClimate(cold);
assert.equal(doc.generatedBiomes[downwind],0);
doc.setClimate(warm);
assert.equal(doc.generatedBiomes[downwind],100);

const cl = C.build(args);
const months = (c,i) => Array.from({length:12},(_,m) => C.seasonalValue(c,i,'sst',m));
const north = at(60,y), south = at(60,gh-1-y);
const northCycle = months(cl,north), southCycle = months(cl,south);
const peak = values => values.indexOf(Math.max(...values));
assert.equal(peak(northCycle),8);
assert.equal(peak(southCycle),2);
near(sum(northCycle)/12,cl.sst[north],0.00001);
for (let y = 0; y < gh; y++) {
  const i = at(60,y), series = months(cl,i);
  assert(series.every(t => t >= -1.8));
  near(sum(series)/12,cl.sst[i],0.00001);
}
assert(Number.isNaN(C.seasonalValue(cl,offshore,'sst',6)));
const untilted = C.withSeasonTilt(cl,0,2);
assert(months(untilted,north).every(v => v === cl.sst[north]));
assert.strictEqual(untilted.sst,cl.sst);
const basinLand = land.slice();
for (let row=y-2; row<=y+2; row++) basinLand.fill(0,at(20,row),at(25,row));
for (let row=y-4; row<=y+4; row++) basinLand.fill(0,at(75,row),at(84,row));
const basins = C.build({ ...args, land:basinLand });
const lake = at(22,y), sea = at(80,y);
assert.equal(basins.ocean.kind[lake],F.LAKE);
assert.equal(basins.ocean.kind[sea],F.INLAND_SEA);
const range = i => Math.max(...months(basins,i)) - Math.min(...months(basins,i));
assert(range(lake) > range(sea) && range(sea) > range(north));
console.log(JSON.stringify({ heatBefore:sum(pulse), heatAfter:sum(mixed),
  pulseAcrossStrait:mixed[at(60,16)], coastalWarming:warming(downwind),
  warmerCoastRain:rain(downwind), offshoreWarming:warming(offshore),
  peakMonthNorth:1+peak(northCycle), peakMonthSouth:1+peak(southCycle) }));
