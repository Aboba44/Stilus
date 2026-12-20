'use strict';

// Реальный провайдер чанков и обычный лист должны давать идентичную
// геометрию. Окно читается один раз, в полном разрешении даже на обзоре.
const assert=require('node:assert/strict');
const chunks=require('../../src/lib/chunk-files');
global.window={AF:{}};
global.document={createElement:()=>({width:0,height:0,getContext:()=>null})};
for (const file of ['appearance','mapdoc','chunkdoc','city-details','city-walls','city-riverbank',
  'city-network','city-quarters','city-data','city-preview']) require('../../src/js/'+file+'.js');

const {ChunkDoc, MapDoc, PRESETS, CityPreview:cp}=window.AF;
const w=256, h=192, chunk=64;
const ordinary=new MapDoc(w,h,PRESETS[0]);
for (let y=0;y<h;y++) for (let x=0;x<w;x++) {
  const coast=169+Math.round(7*Math.sin(y/13));
  ordinary.mask[y*w+x]=x<coast || (x>191 && y>35 && y<130)?255:0;
}
const original=ordinary.mask.slice();
const accesses=[];
const streamed=new ChunkDoc({w,h,chunk,levels:5,provider:{
  readChunk(x,y,l) {
    accesses.push([x,y,l]);
    return chunks.chunkLevels(original,w,h,x,y,chunk,5)[l];
  }
}});
const river={pts:[[118,0],[138,h]],w:[3,3]};
ordinary.hydro=streamed.hydro={rivers:[river]};
assert.deepEqual(streamed.cities,[]);
const windows=[];
const read=streamed.readMaskRect.bind(streamed);
streamed.readMaskRect=rect=>{windows.push(rect);return read(rect);};
streamed.sample=()=>{throw Error('Поклеточное чтение диска');};

function compare(center, size=64, build=true) {
  const ordinarySite=cp.sampleSite(ordinary,center,size);
  windows.length=0;
  const streamedSite=cp.sampleSite(streamed,center,size);
  assert.equal(windows.length,1);
  const {x0,x1,y0,y1}=windows[0];
  assert.ok(x0>=0 && y0>=0 && x1<=w && y1<=h && x1-x0<=size+1 && y1-y0<=size+1);
  assert.deepEqual(streamedSite,ordinarySite,'Участок у '+JSON.stringify(center));
  if (!build) return;
  const make=site=>cp.buildDistricts(site,'old-town',17,0,'trade');
  const basic=make(ordinarySite), local=make(streamedSite);
  assert.deepEqual(local,basic,'Город у '+JSON.stringify(center));
  return local;
}
const center={x:128.38,y:64.75};
const first=compare(center);
assert.equal(accesses.length,4);
assert.ok(accesses.every(([, , level])=>level===0));
assert.equal(new Set(accesses.map(([x,y])=>x+','+y)).size,4);
compare({x:3.7,y:2.1},32);
compare({x:165.1,y:89.5});
compare({x:254.9,y:190.5},128,false);
compare({x:183.5,y:107.5},32,false);

// Ещё не сохранённая правка пересекает обе линии сетки. Исходные
// данные провайдера намеренно не меняем. Проверяем также возврат назад.
const change={x0:117,y0:61,x1:139,y1:73};
const changed=new Uint8Array((change.x1-change.x0)*(change.y1-change.y0));
const before=read(change);
function set(data) {
  assert.ok(streamed.restoreRect(change,data));
  for (let j=change.y0;j<change.y1;j++) {
    const stride=change.x1-change.x0, off=(j-change.y0)*stride;
    ordinary.mask.set(data.subarray(off,off+stride),j*w+change.x0);
  }
  compare(center,64,false);
}
set(changed);
assert.notDeepEqual(cp.sampleSite(streamed,center,64).land,cp.sampleSite({w,h,mask:original,hydro:ordinary.hydro},center,64).land);
set(before);
assert.deepEqual(compare(center).plan,first.plan);

const reads=[];
const huge=new ChunkDoc({w:32768,h:32768,chunk:1024,provider:{readChunk(x,y,l){
  reads.push([x,y,l]);
  return new Uint8Array(1024*1024).fill(255);
}}});
const capital=cp.sampleSite(huge,{x:16384.5,y:16384.5},256);
assert.equal(capital.n,801);
assert.ok(capital.land.every(Boolean));
assert.deepEqual(reads.sort(),[[15,15,0],[15,16,0],[16,15,0],[16,16,0]]);
assert.equal(huge.mask,undefined);
const city={id:'test',x:center.x,y:center.y,size:64,seed:17,form:'old-town',plan:first.plan};
assert.deepEqual(cp.readCities([city]),[city]);
const legacy=structuredClone(city);
delete legacy.plan.town;
assert.deepEqual(cp.readCities([legacy]),[legacy]);
assert.deepEqual(cp.readCities(undefined),[]);
assert.throws(()=>cp.readCities([city,city]));
for (const patch of [{v:2},{style:'?'},{wards:[{kind:'homes',rings:[[0,0,1,1,405,405]]}]}]) {
  const invalid=structuredClone(city);
  Object.assign(invalid.plan.town,patch);
  assert.throws(()=>cp.readCities([invalid]),/Повреждены/);
}
console.log('Город в четырёх чанках совпадает с обычной картой. Проверены края, несохранённые правки, отмена и лист 32768².');
