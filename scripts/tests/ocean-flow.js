'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { encodePng } = require('../lib/png');
global.window = { AF: {} };
global.document = { createElement: () => ({ getContext: () => null }) };
for (const name of ['appearance', 'mapdoc', 'worldgen', 'tectonics', 'climate', 'ocean-flow', 'ocean-atlas', 'chunkdoc']) {
  require('../../src/js/' + name + '.js');
}
const { Climate, OceanFlow: F, WorldGen, WorldTypes, MapDoc, ChunkDoc, PRESETS } = window.AF;
const gw = 200, gh = 120, cell = 4;
const land = new Uint8Array(gw * gh);
const grid = { gw, gh, cell, land, equator: 0.5, band: 1 };
const i = (x, y) => y * gw + x;
function block(x, y, width, height, v) {
  for (let row = y; row < y + height; row++) land.fill(v, i(x, row), i(x + width, row));
}
function balance(field) {
  let residual = 0;
  for (let j = 0; j < field.kind.length; j++) {
    if (!(field.links[j] & F.EAST)) assert.equal(field.east[j], 0);
    if (!(field.links[j] & F.SOUTH)) assert.equal(field.south[j], 0);
    const net = field.east[j] + field.south[j] - (j % field.gw ? field.east[j - 1] : 0)
      - (j >= field.gw ? field.south[j - field.gw] : 0);
    residual = Math.max(residual, Math.abs(net));
  }
  assert(residual < 1e-4, 'Нарушен баланс расхода: ' + residual);
  return residual;
}
function frame(doc, x, y, width, height) {
  const img = { width, height, data: new Uint8ClampedArray(width * height * 4) };
  doc.renderInto(img, width, height, x, y, 1);
  return img;
}
function saveImage(name, img) {
  const dir = process.argv[2];
  if (!dir) return;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name + '.png'), encodePng(img.data, img.width, img.height));
}

function checkPartialChunk() {
  const w = 65, h = 49, chunk = 32;
  const data = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) data[y * w + w - 1] = 255;
  data.fill(255, (h - 1) * w);
  const cl = { ...grid, gw: Math.ceil(w / cell), gh: Math.ceil(h / cell) };
  const expected = F.build(cl, { w, h, data, scale: 1 });
  const provider = { readChunk(cx, cy) {
    const bytes = new Uint8Array(chunk * chunk);
    for (let y = 0; y < chunk && cy * chunk + y < h; y++) {
      const start = (cy * chunk + y) * w + cx * chunk;
      bytes.set(data.subarray(start, start + Math.min(chunk, w - cx * chunk)), y * chunk);
    }
    return bytes;
  } };
  const doc = new ChunkDoc({ w, h, chunk, levels: 1, provider });
  doc.setClimate(cl);
  const actual = F.forMap(doc);
  for (let y = 0; y < cl.gh; y++) assert.equal(actual.kind[(y + 1) * cl.gw - 1], 0);
  assert(actual.kind.subarray((cl.gh - 1) * cl.gw).every(v => v === 0));
  assert.deepEqual(actual, expected);
}

async function run() {
  checkPartialChunk();
  const rect = F.build(grid);
  balance(rect);
  assert(rect.east[i(90,26)] > 0 && rect.east[i(90,54)] < 0);
  assert(rect.east[i(90,94)] > 0 && rect.east[i(90,69)] < 0);
  assert(rect.south[i(2,40)] < 0 && rect.south[i(191,40)] > 0);
  assert(rect.south[i(2,80)] > 0 && rect.south[i(191,80)] < 0);
  assert(Math.abs(rect.south[i(2,40)]) > 2 * rect.south[i(191,40)]);

  block(90,0,3,gh,1);
  const closed = F.build(grid);
  for (let y = 0; y < gh; y++) assert.equal(closed.east[i(89,y)], 0);
  block(90,22,3,10,0);
  const open = F.build(grid);
  const exchange = Array.from({length:10}, (_, j) => open.east[i(91,22+j)]);
  assert(Math.min(...exchange) < -0.1 && Math.max(...exchange) > 0.1);
  assert(Math.abs(exchange.reduce((a,b)=>a+b,0)) < 1e-5);
  balance(open);
  land.fill(0);
  block(110,21,12,10,1);
  const island = F.build(grid);
  assert(island.east[i(115,17)] > 0 && island.east[i(115,33)] > 0, 'Нет двух ветвей у острова');
  balance(island);
  block(113,24,5,5,0);
  const islandLake = F.build(grid);
  for (let y = 24; y < 29; y++) for (let x = 113; x < 118; x++) {
    assert.equal(islandLake.kind[i(x,y)], F.LAKE);
    assert.equal(islandLake.east[i(x,y)], 0);
    assert.equal(islandLake.south[i(x,y)], 0);
  }
  assert(islandLake.east[i(115,17)] > 0 && islandLake.east[i(115,33)] > 0);
  balance(islandLake);
  land.fill(1);
  block(0,0,18,gh,0); block(18,60,5,5,0); block(23,65,5,5,0); block(80,30,25,30,0);
  const lakes = F.build(grid);
  assert.equal(lakes.kind[i(18,60)], F.OCEAN);
  assert.equal(lakes.kind[i(23,65)], F.LAKE);
  assert.equal(lakes.kind[i(90,45)], F.INLAND_SEA);
  assert.equal(lakes.east[i(25,67)], 0);
  assert(Math.abs(lakes.east[i(90,45)]) > 0.001);
  balance(lakes);

  const w = gw * cell, h = gh * cell, mask = new Uint8Array(w*h);
  // Перешеек толщиной 1 px между двумя водными центрами клеток.
  land.fill(0);
  const barrier = 91 * cell;
  for (let y = 0; y < h; y++) mask[y*w+barrier] = 255;
  const raster = { data:mask, w, h, scale:1 };
  const fineClosed = F.build(grid,raster);
  for (let y = 0; y < gh; y++) assert.equal(fineClosed.links[i(90,y)] & F.EAST, 0);
  for (let y = 22*cell; y < 32*cell; y++) mask[y*w+barrier] = 0;
  const fineOpen = F.build(grid,raster);
  assert(fineOpen.links[i(90,25)] & F.EAST);
  balance(fineOpen);
  assert.deepEqual(F.build(grid,raster).east, fineOpen.east);

  const worldType = 'archipelago', p = WorldTypes[worldType], seed = 771;
  const world = await WorldGen.generate({w,h,seed,worldType,landShare:p.land/100,clusters:p.clusters,continents:p.continents,rivers:0});
  for (let y=0;y<gh;y++) for (let x=0;x<gw;x++) land[i(x,y)] = Number(world.mask[(y*cell+2)*w+x*cell+2] >= 128);
  const cl = Climate.build({...grid,seed,elev:new Float32Array(land.length),params:{v:4,equator:0.5,band:1},
    raster:{w,h,data:world.mask,scale:1}});
  const doc = new MapDoc(w,h,PRESETS[0]); doc.mask = world.mask; doc.seed = seed;
  doc.setClimate(cl); doc.rebuildSdfAll();
  const field = F.forMap(doc);
  assert.strictEqual(F.forMap(doc), field);
  const residual = balance(field);
  assert(field.east.some(v => v > 0.5) && field.east.some(v => v < -0.5));
  const before = frame(doc,0,0,w,h);
  doc.setVisibility({oceanFlow:true});
  const after = frame(doc,0,0,w,h);
  let changed = 0;
  for(let j=0;j<w*h;j++) if(before.data[j*4] !== after.data[j*4]) {
    assert(doc.mask[j] < 128); changed++;
  }
  assert(changed > 500);
  saveImage('archipelago', after);
  saveImage('archipelago-base', before);

  const chunk = 64;
  const provider = { readChunk(cx,cy) {
    const bytes=new Uint8Array(chunk*chunk);
    for(let y=0;y<chunk && cy*chunk+y<h;y++) {
      const start=(cy*chunk+y)*w+cx*chunk;
      bytes.set(world.mask.subarray(start,start+Math.min(chunk,w-cx*chunk)),y*chunk);
    }
    return bytes;
  }};
  const chunked = new ChunkDoc({w,h,chunk,levels:1,provider,palette:doc.palette,seed});
  chunked.setClimate(cl);
  assert.deepEqual(F.forMap(chunked).east,field.east);
  chunked.setVisibility({...doc.visibility});
  const part=frame(chunked,129,93,139,80);
  for(let y=0;y<part.height;y++) {
    const start=((93+y)*w+129)*4;
    assert.deepEqual(part.data.subarray(y*139*4,(y+1)*139*4),after.data.subarray(start,start+139*4));
  }
  // Тёплая/холодная диагностика при нестандартном поясе: температура
  // лежит между местной нормой и ошибочной нормой с band=1.
  doc.mask.fill(0); doc.rebuildSdfAll(); land.fill(0);
  const wide = Climate.build({...grid,seed,elev:new Float32Array(land.length),params:{v:3,equator:0.5,band:1.8}});
  doc.setClimate(wide); doc.setVisibility({currents:false,oceanFlow:true,ice:false});
  saveImage('rectangular-ocean',frame(doc,0,0,w,h));
  const gy=18, a=Climate.seaTempAt(Climate.latitudeAt(gy,gh,0.5,1.8)), b=Climate.seaTempAt(Climate.latitudeAt(gy,gh,0.5,1));
  assert(a > b);
  wide.sst.fill((a+b)/2); wide.currents.cx.fill(1); wide.currents.cy.fill(0);
  doc.setVisibility({oceanFlow:false});
  const basePixel=frame(doc,72,72,1,1).data;
  doc.colors.currentCold=[0,0,255]; doc.colors.currentWarm=[255,0,0];
  doc.setVisibility({currents:true});
  const arrow=frame(doc,72,72,1,1).data;
  assert(arrow[2]>basePixel[2] && arrow[0]<basePixel[0], 'У стрелки неверный знак тепловой аномалии');
  console.log(JSON.stringify({seed,changed,residual,strait:exchange,west:rect.south[i(2,40)],east:rect.south[i(191,40)]}));
}
run().catch(e=>{ console.error(e); process.exitCode=1; });
