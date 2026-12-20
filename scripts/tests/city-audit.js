'use strict';

// Проверка на сотне разных участков. Пример быстрого запуска — node scripts/tests/city-audit.js 10
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
global.window = { AF:{} };
for (const lib of ['details','walls','riverbank','network','quarters','data','preview']) require('../../src/js/city-' + lib);
const { CityPreview:cp, CityQuarters:cq, CityData } = window.AF;
const total = Number(process.argv[2] || 100);
const start = Number(process.argv[3] || 0);
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const median = values => values.sort((a,b)=>a-b)[Math.floor(values.length/2)];
const stats = {}, widths = {}, plots = {}, errors = {}, examples = [];
let badSeeds = 0, lotCount = 0, bridges = 0, towns = 0;
const styles = ['trade','fortified','craft','port','auto'];

function make(seed) {
  const size = seed % 25 === 0 ? 256 : seed % 4 === 1 ? 128 : seed % 5 === 2 ? 32 : 64;
  const form = CityData.layouts[seed % CityData.layouts.length];
  const character = styles[(seed * 7 + Math.floor(seed / 10)) % styles.length];
  const N=320, mid=160, mask = new Uint8Array(N*N).fill(255);
  const hydro={rivers:[]};
  if (seed%3===1) {
    const x = mid + 5 + seed%5, dx = (seed%5 - 2) * 36;
    hydro.rivers.push({pts:[[x-dx,0],[x+dx,N]],w:[2+seed%3,2+seed%3]});
  }
  if (seed%3===2) for(let x=0;x<N;x++) {
    const bank = Math.round(mid + 8 + 5*Math.sin(x/11+seed));
    for(let y=bank;y<N;y++)mask[y*N+x]=0;
  }
  if (seed%4===3 || form==='terraced') {
    const data = Uint8Array.from({length:80*80},(_,k)=>Math.round(100+28*Math.sin(k%80/6)+24*Math.cos(Math.floor(k/80)/4)));
    hydro.elevCoarse={cell:4,gw:80,gh:80,data};
  }
  const site = cp.sampleSite({w:N,h:N,mask,hydro},{x:mid+.1,y:mid+.7},size);
  const build = () => cp.buildDistricts(site,form,seed,seed*35%360-180,character);
  return { size, form, character, site, build };
}

function bounds(r) {
  const xs=[r[0],r[2],r[4],r[6]], ys=[r[1],r[3],r[5],r[7]];
  return {left:Math.min(...xs),right:Math.max(...xs),top:Math.min(...ys),bottom:Math.max(...ys)};
}
// Независимая проверка проекций на все нормали обеих фигур.
function overlap(a,b) {
  for(const poly of [a,b]) for(let i=0;i<8;i+=2) {
    const j=(i+2)%8, dx=poly[j+1]-poly[i+1],dy=poly[i]-poly[j];
    const span = r => {
      const v = [0,2,4,6].map(t=>r[t]*dx+r[t+1]*dy);
      return [Math.min(...v),Math.max(...v)];
    };
    const [a0,a1]=span(a), [b0,b1]=span(b);
    if (a0>=b1-1e-6 || b0>=a1-1e-6) return false;
  }
  return true;
}
function network(cells,n,bridge) {
  const road = Uint8Array.from(cells,v=>Number(v>=2));
  if (bridge) {
    const b=bounds(bridge.ring);
    for(let y=Math.floor(b.top/2); y<=Math.ceil(b.bottom/2); y++)
      for(let x=Math.floor(b.left/2); x<=Math.ceil(b.right/2); x++)road[x+y*n]=1;
  }
  const seen=new Uint8Array(road.length), q=[(road.length-1)/2];
  seen[q[0]]=1;
  for(let head=0;head<q.length;head++){
    const k=q[head];
    for(const j of [k+1,k-1,k+n,k-n])if(!seen[j] && road[j]){seen[j]=1;q.push(j);}
  }
  return seen;
}
function reaches(r,n,seen,cells,record) {
  const [x,y,bx,by]=r, dx=bx-x, dy=by-y, width=Math.hypot(dx,dy);
  for(let d=0;d<=5;d+=.125) {
    const i=Math.round((x+bx)/4-d*dy/width),j=Math.round((y+by)/4+d*dx/width);
    if(seen[j*n+i]) {
      const u=dx/width,v=dy/width;
      const point = (t,s) => [(x+bx)/2+u*t-v*s,(y+by)/2+v*t+u*s];
      record([...point(-.3,0),...point(-.3,d*2),...point(.3,d*2),...point(.3,0)]);
      return true;
    }
    if(!cells[j*n+i])return false;
  }
  return false;
}

function check(seed) {
  const {size,form,character,site,build}=make(seed);
  let failed = false;
  function fail(msg, data) {
    failed=true;
    errors[msg]=(errors[msg]||0)+1;
    if (errors[msg] <= 4) examples.push({seed,form,size,character,msg,data});
  }
  const t0=performance.now();
  const {plan,cells,n,lots}=build();
  const ms=Math.round(performance.now()-t0);
  const s=stats[size] ||= {ms:[],count:0,houses:0,bytes:0,maxHouses:0};
  s.ms.push(ms); s.count++;
  const sig=digest([plan,lots]);
  const again=build();
  assert.equal(sig,digest([again.plan,again.lots]),'Повторный план, seed '+seed);
  assert.deepEqual(again.cells,cells,'Повторные улицы, seed '+seed);
  const all=cp.housesAt(lots,100);
  plan.houses=all;
  plan.yards=cp.housesAt(lots,100,'yard');
  const record={id:'audit',seed,form,x:160,y:160,size,density:100,plan};
  assert.equal(digest(cp.readCities(JSON.parse(JSON.stringify([record])))),digest([record]));
  const seen=network(cells,n,plan.bridge);
  const which=cq.index(plan.town);
  const entries=[];
  const plot=(r,id,path=false) => entries.push({r,id,path,...bounds(r)});
  const access=(r,id) => reaches(r,n,seen,cells,p=>plot(p,id,true));
  for(const [i,lot] of lots.entries()){
    const ring=lot.corners.slice(0,4).concat(lot.yard.slice(4));
    if(!cp.fitsBlock(ring,{cells,step:2}))fail('участок вне квартала',ring);
    if(!access(ring,i))fail('дом без подхода к площади',ring);
    const q=which((ring[0]+ring[2]+ring[4]+ring[6])/4,(ring[1]+ring[3]+ring[5]+ring[7])/4);
    if(!q) fail('дом без района',ring);
    (widths[q] ||= []).push(Math.hypot(ring[2]-ring[0],ring[3]-ring[1]));
    (plots[q] ||= []).push(Math.hypot(ring[6]-ring[0],ring[7]-ring[1]));
    plot(ring,i);
  }
  for (const o of plan.objects) {
    if(o.kind!=='pier' && !access(o.ring,o.kind))fail('объект без подхода к площади',[o.kind,o.ring]);
    plot(o.ring,o.kind);
  }
  for(const r of plan.hall)plot(r,'hall');
  if(plan.bridge){plot(plan.bridge.ring,'bridge');bridges++;}
  for (let k=0;k<cells.length;k++)if(cells[k] && !site.land[k])fail('застройка на воде',k);
  entries.sort((a,b)=>a.left-b.left);
  for (let i=0;i<entries.length;i++) {
    const a=entries[i];
    for (let j=i+1;j<entries.length && entries[j].left<a.right;j++) {
      const b=entries[j];
      if(b.top>=a.bottom || b.bottom<=a.top || (a.path && b.path))continue;
      if(overlap(a.r,b.r))fail(a.path||b.path?'перекрытый вход':'наложение участков',[a.id,b.id,a.r,b.r]);
    }
  }
  s.houses+=all.length;
  s.maxHouses=Math.max(s.maxHouses,all.length);
  s.bytes+=JSON.stringify(plan).length;
  lotCount+=all.length;
  towns++;
  if (failed) badSeeds++;
}
for(let seed=start;seed<start+total;seed++){
  check(seed);
  if ((seed-start+1)%10===0) console.log('Проверено',towns,'ошибки',errors);
}
const summary={towns,lotCount,bridges,badSeeds,errors,examples,stats:{},wards:{}};
for(const [size,s] of Object.entries(stats)) summary.stats[size]={
  count:s.count, medianMs:median(s.ms), maxMs:Math.max(...s.ms),
  meanHouses:Math.round(s.houses/s.count), maxHouses:s.maxHouses, meanKB:Math.round(s.bytes/s.count/1024)
};
for(const [kind,row] of Object.entries(widths))summary.wards[kind]={
  lots:row.length, facade:+median(row).toFixed(2), depth:+median(plots[kind]).toFixed(2)
};
const dir=path.resolve('shots/city-atlas');
fs.mkdirSync(dir,{recursive:true});
fs.writeFileSync(path.join(dir,'audit-'+start+'-'+total+'.json'),JSON.stringify(summary,null,2));
console.log(JSON.stringify(summary,null,2));
assert.equal(badSeeds,0,'Есть проблемные участки');
if (total>=100) {
  assert.equal(Object.keys(summary.wards).length,Object.keys(cq.profiles).length);
  assert.ok(summary.wards.manor.facade>1.6*summary.wards.poor.facade);
  assert.ok(summary.wards.manor.depth>1.4*summary.wards.poor.depth);
}
