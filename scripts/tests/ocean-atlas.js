'use strict';

const assert = require('node:assert/strict');
global.window = { AF: {} };
global.document = { createElement: () => ({ getContext: () => null }) };
for (const name of ['appearance','mapdoc','climate','ocean-flow','ocean-atlas']) require('../../src/js/'+name+'.js');
const { Climate:C, OceanFlow:F, OceanAtlas:A, MapDoc, PRESETS } = window.AF;
const gw=144, gh=100, cell=4, w=gw*cell, h=gh*cell;
const doc=new MapDoc(w,h,PRESETS[0]);
doc.mask.fill(0);
const cl=C.build({gw,gh,cell,land:new Uint8Array(gw*gh),elev:new Float32Array(gw*gh),params:{v:4}});
doc.setClimate(cl); doc.setVisibility({oceanFlow:true,ice:false});
const field=cl.ocean;
field.south.fill(0);
for (let y=0;y<gh;y++) for (let x=0;x<gw;x++) {
  const i=y*gw+x;
  field.east[i]=x===gw-1 ? 0 : y<30 ? 0.05 : y<60 ? 0.12 : 2;
  const normal=C.surfaceTemperature(cl,i,-1,true);
  cl.sst[i]=normal+(x<48 ? -3 : x<96 ? 0 : 3);
}
function atlas(scale, x=0, y=0, width=w, height=h, stride=1) {
  const buf=new Uint8ClampedArray(width*height*4);
  return A.draw(doc,buf,width,height,x,y,stride,scale).layer;
}
function count(data,y0,y1) {
  let n=0;
  for (let y=y0;y<y1;y++) for (let x=0;x<w;x++) if (data[(y*w+x)*4+3]) n++;
  return n;
}
const main=atlas(1), regional=atlas(0.5), local=atlas(0.25);
assert.equal(count(main,0,59*cell),0);
assert(count(main,61*cell,h)>1000);
assert.equal(count(regional,0,29*cell),0);
assert(count(regional,31*cell,59*cell)>100);
assert(count(local,cell,29*cell)>100);
assert.deepEqual(atlas(1),main,'При отдалении возвращаются те же основные ветви');

// У сильной прямой ветви сердцевина имеет все три цвета. Наконечники
// направлены на восток: у пера пиксель дальше от оси расположен левее.
const inks=A.colors(doc.colors);
for (const [label,x0,x1] of [['cold',0,48*cell],['neutral',48*cell,96*cell],['warm',96*cell,w]]) {
  let n=0;
  for (let y=62*cell;y<h;y++) for (let x=x0;x<x1;x++) {
    const p=(y*w+x)*4;
    if (main[p+3]>230 && inks[label].every((v,c)=>Math.abs(main[p+c]-v)<3)) n++;
  }
  assert(n>50,label);
}
function headDirection(buf) {
  const middleY=70*cell+2;
  // Сравниваем только одну головку, чтобы отсечение последней стрелки
  // у края листа не смещало центры разных рядов.
  for (let x=15;x<w-20;x++) {
    const alpha=(dx,dy)=>buf[((middleY+dy)*w+x+dx)*4+3];
    if (alpha(0,4)>90 && alpha(0,3)>30 && alpha(3,3)>40 && !alpha(3,4)) return 1;
  }
  return 0;
}
assert(headDirection(main),'Перо должно сужаться к острию по потоку');
for (const stride of [1,2,4]) {
  const view=atlas(stride,0,0,w/stride,h/stride,stride);
  const x=13,y=17,tw=89,th=65,part=atlas(stride,x*stride,y*stride,tw,th,stride);
  for (let row=0;row<th;row++) {
    const start=((y+row)*(w/stride)+x)*4;
    assert.deepEqual(part.subarray(row*tw*4,(row+1)*tw*4),view.subarray(start,start+tw*4));
  }
}
// Сплошная плита льда закрывает весь рисунок при активном слое.
cl.iceSurface.fill(-25); doc.setClimate(cl); doc.rebuildSdfAll();
function frame(atlas,ice,water=true) {
  doc.setVisibility({oceanFlow:atlas,currents:false,ice,water});
  const img={ data:new Uint8ClampedArray(w*h*4) };
  doc.renderInto(img,w,h,0,0,1);
  return img.data;
}
assert.deepEqual(frame(true,true),frame(false,true));
assert.notDeepEqual(frame(true,false),frame(false,false));
assert.deepEqual(frame(true,false,false),frame(false,false,false));
console.log(JSON.stringify({main:count(main,0,h),addedRegional:count(regional,31*cell,59*cell),
  addedLocal:count(local,cell,29*cell),seams:[1,2,4],ice:true}));
