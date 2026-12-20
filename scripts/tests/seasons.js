'use strict';

// Контрольный материк с двумя берегами и меридиональным хребтом. Отдельный
// прогон 1200×800 климатических ячеек соответствует карте 6000×4000.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
global.window = { AF: {} };
require('../../src/js/climate.js');
require('../../src/js/ocean-flow.js');
require('../../src/js/hydro.js');
const C = window.AF.Climate;
const fingerprint = a => crypto.createHash('sha256').update(Buffer.from(a.buffer, a.byteOffset, a.byteLength)).digest('hex').slice(0,16);
const bytes = obj => Object.values(obj).reduce((n,v) => n + (ArrayBuffer.isView(v) ? v.byteLength : 0), 0);

function run(gw, gh, seasonVersion) {
  const n = gw*gh, land = new Uint8Array(n), elev = new Float32Array(n);
  for (let i=0;i<n;i++) {
    const x=(i%gw+0.5)/gw;
    if (x>0.15 && x<0.9) { land[i]=1; elev[i]=0.06+0.79*Math.exp(-(((x-0.61)/0.025)**2)); }
  }
  // Контрольные хеши относятся к годовой v4. Новые версии проверяем отдельно.
  const args = {gw,gh,cell:5,seed:909,land,elev,params:{v:seasonVersion === 1 ? 2 : 4}};
  const annual = C.build(args);
  const cl = C.build({...args, params:{...args.params,seasonVersion,tilt:23.5}});
  assert.equal(annual.seasons,null);
  for (const k of ['temp','precip','alt']) assert.deepEqual(cl[k],annual[k]);
  if (seasonVersion === 1) assert.deepEqual(cl.biome, annual.biome);
  if (seasonVersion === 1 && gw === 192) {
    // Контрольные поля версии, с которой записывались прежние .wmap.
    assert.equal(fingerprint(cl.precip),'c6a49ec9b4e78030');
    assert.equal(fingerprint(cl.biome),'80668181a93ec346');
  }
  if (seasonVersion === 2 && gw === 192) {
    assert.equal(fingerprint(cl.biome),'fc5c0db31948f992');
    assert.equal(fingerprint(cl.precip),'4e46dde04bbac2ff');
    assert.equal(fingerprint(cl.temp),'d6ee5ef3a77f161e');
  }
  if (seasonVersion === 3 && gw === 192) {
    assert.equal(fingerprint(cl.biome),'30a9bc8b4d980189');
    assert(Number.isNaN(C.seasonalValue(cl, Math.floor(n/2), 'soil', 6)));
  }
  if (seasonVersion === 4 && gw === 192) {
    assert.equal(fingerprint(cl.biome),'6b4ad1dbfb742323');
    assert.equal(cl.seasons.snow,undefined);
  }
  if (seasonVersion === 5 && gw === 192) {
    assert.equal(fingerprint(cl.biome),'2bada50c3674538b');
    assert.equal(fingerprint(cl.precip),'4e46dde04bbac2ff');
    assert.equal(fingerprint(cl.temp),'d6ee5ef3a77f161e');
  }
  const range = i => C.seasonalValue(cl,i,'warmTemp') - C.seasonalValue(cl,i,'coldTemp');
  const idx = (x,y) => Math.floor(y*gh)*gw + Math.floor(x*gw);
  const coast = idx(.151,.24), inland = idx(.45,.24), south=idx(.45,.76);
  assert(range(coast) < range(inland)*.6);
  const series = (i,k) => Array.from({length:12},(_,m)=>C.seasonalValue(cl,i,k,m));
  const maxMonth = i => {const t=series(i,'temp');return t.indexOf(Math.max(...t));};
  assert.equal(Math.abs(maxMonth(inland)-maxMonth(south)),6);
  assert(maxMonth(coast)>maxMonth(inland));
  const sum = a => a.reduce((s,v)=>s+v,0);
  const near = (a,b,tolerance=0.002) => assert(Math.abs(a-b)<tolerance, a+' ≠ '+b);
  let summerWet=0, winterWet=0;
  for (let i=0;i<n;i+=Math.max(1,Math.floor(n/5000))) {
    const t=series(i,'temp'), p=series(i,'precip');
    near(sum(t)/12,cl.temp[i]);
    near(sum(p),cl.precip[i]);
    assert(Math.min(...p)>=0);
    near(Math.max(...t),C.seasonalValue(cl,i,'warmTemp'));
    near(Math.min(...t),C.seasonalValue(cl,i,'coldTemp'));
    const warm=C.seasonalValue(cl,i,'warmRain'), cold=C.seasonalValue(cl,i,'coldRain');
    near(warm+cold,cl.precip[i]);
    const windows=t.map((_,m)=>sum(Array.from({length:6},(_,j)=>t[(m+j)%12])));
    const best=Math.max(...windows);
    assert(windows.some((v,m)=>Math.abs(v-best)<1e-5 &&
      Math.abs(warm-sum(Array.from({length:6},(_,j)=>p[(m+j)%12])))<0.002));
    if (land[i] && warm>cold*1.2) summerWet++;
    if (land[i] && cold>warm*1.2) winterWet++;
  }
  assert(summerWet && winterWet);
  const windward=idx(.59,.24), lee=idx(.64,.24);
  assert(cl.precip[windward]>cl.precip[lee]);
  const noTilt={...cl,seasons:C.buildSeasons(cl,0)};
  assert.equal(new Set(Array.from({length:12},(_,m)=>C.seasonalValue(noTilt,inland,'temp',m))).size,1);
  assert.equal(new Set(Array.from({length:12},(_,m)=>C.seasonalValue(noTilt,inland,'precip',m))).size,1);
  const repeat=C.buildSeasons(cl,23.5);
  assert.deepEqual(repeat,cl.seasons);
  console.log(JSON.stringify({grid:[gw,gh],annualMs:annual.stats.buildMs,seasonalMs:cl.stats.buildMs,
    annualArrayBytes:bytes(annual)+bytes(annual.currents||{})+bytes(annual.ocean||{}),
    seasonBytes:bytes(cl.seasons)+bytes(cl.seasons.wind||{})+bytes(cl.seasons.soil||{})+bytes(cl.seasons.snow||{}),
    temp:fingerprint(cl.temp),precip:fingerprint(cl.precip),biome:fingerprint(cl.biome),
    coastalRange:range(coast),inlandRange:range(inland),windwardRain:cl.precip[windward],leeRain:cl.precip[lee]}));
}
function lakeInfluence() {
  const gw=200, gh=120, y=30, x=122, n=gw*gh;
  const land=new Uint8Array(n).fill(1);
  for (let row=0;row<gh;row++) land.fill(0,row*gw,row*gw+12);
  const cl={gw,gh,land,temp:new Float32Array(n),alt:new Float32Array(n),equator:0.5,band:1};
  const range=(col,version)=>{
    cl.seasons=C.buildSeasons(cl,23.5,version);
    const i=y*gw+col;
    return C.seasonalValue(cl,i,'warmTemp')-C.seasonalValue(cl,i,'coldTemp');
  };
  const coast=range(12,2), inland=range(x,2);
  land[y*gw+x-1]=0;
  const pond=range(x,2);
  assert(pond >= inland*0.94 && pond > coast*2);
  assert.equal(range(x,1),coast);
  for(let row=y-4;row<=y+4;row++) land.fill(0,row*gw+x-9,row*gw+x);
  const lake=range(x,2);
  assert(lake < pond && lake > coast);
  console.log('Годовой перепад температуры (°C)', {coast,inland,pond,lake});
}

function tropicalBiomes() {
  const gw=120,gh=100,n=gw*gh,land=new Uint8Array(n).fill(1);
  // В сезонной v2 при фиксированном годе меняется только распределение
  // осадков. В новой годовой модели наклон запускает весь перенос заново.
  const cl=C.build({gw,gh,land,elev:new Float32Array(n),cell:2,params:{v:4}});
  cl.precip.fill(1450); cl.temp.fill(26);
  const even=C.withSeasonTilt(cl,0,2), seasonal=C.withSeasonTilt(cl,70,2);
  const types=C.BIOME, y=43, i=y*gw+60;
  assert.equal(even.biome[i],types.RAINFOREST);
  let dry=0;
  for(let m=0;m<12;m++) if(C.seasonalValue(seasonal,i,'precip',m)<60) dry++;
  assert(dry >= 3);
  assert.equal(seasonal.biome[i],dry>=5 ? types.SAVANNA : types.DRY_FOREST);
  assert.strictEqual(seasonal.precip,even.precip);
  assert.deepEqual(C.withSeasonTilt(seasonal,0,2).biome,even.biome);
  assert.equal(C.classify(26,1100,0,5),types.SAVANNA);
  assert.equal(C.classify(26,1450,1400,6),types.MONTANE);
}
function seasonalWinds() {
  const gw=144, gh=96, land=new Uint8Array(gw*gh), elev=new Float32Array(gw*gh);
  for (let y=6;y<gh-6;y++) for (let x=25;x<120;x++) {
    land[y*gw+x]=1;
    elev[y*gw+x]=0.1+0.72*Math.max(0,1-Math.abs(x-(53+0.20*(y-24)))/5);
  }
  const args={gw,gh,cell:2,seed:707,land,elev,params:{v:4,seasonVersion:3,tilt:23.5}};
  const cl=C.build(args), flat=C.build({...args,elev:elev.map((v,i)=>land[i] ? 0.1 : 0)});
  const north=24*gw+25, south=(gh-1-24)*gw+25, windward=24*gw+52, lee=24*gw+56;
  assert(C.windAt(cl,north,0).x<0 && C.windAt(cl,north,6).x>0);
  assert(C.windAt(cl,south,6).x<0 && C.windAt(cl,south,0).x>0);
  for (const i of [north,south,windward]) for (const component of ['x','y']) {
    const mean=Array.from({length:12},(_,m)=>C.windAt(cl,i,m)[component]/12).reduce((a,b)=>a+b,0);
    assert(Math.abs(mean-C.windAt(cl,i)[component])<1e-5);
  }
  const zero=C.withSeasonTilt(cl,0);
  assert.deepEqual(C.windAt(zero,north,0),C.windAt(zero,north,6));
  const july=i=>C.seasonalValue(cl,i,'precip',6);
  assert(july(windward)>3*july(lee));
  assert.deepEqual(C.windAt(cl,windward,6),C.windAt(flat,windward,6));
  // Переносим хребет к берегу, где ветер разворачивается. Относительная доля
  // июльского дождя отделяет сезонный эффект от уже существующей годовой тени.
  const coastalElev=elev.map((v,i)=>land[i] ? 0.1+0.72*Math.max(0,
    1-Math.abs(i%gw-(27+0.2*(Math.floor(i/gw)-24)))/2) : 0);
  const coastalRidge=C.build({...args,elev:coastalElev});
  const julyShare=(climate,i)=>C.seasonalValue(climate,i,'precip',6)/climate.precip[i];
  assert(julyShare(coastalRidge,north+1)>julyShare(flat,north+1)+0.01);
  assert(julyShare(coastalRidge,north+4)<julyShare(flat,north+4)-0.004);
  const effect=C.coastalEffect(cl,north), lat=C.latitudeAt(24,gh,cl.equator,cl.band);
  assert.equal(effect.source,north-1);
  assert(Math.abs(effect.delta)>0.1);
  assert(Math.abs(cl.temp[north]-C.temperatureAt(lat,cl.alt[north],cl.heat)-effect.delta)<1e-4);
  console.log('Контрольный берег и хребет', {januaryWind:C.windAt(cl,north,0).x,
    julyWind:C.windAt(cl,north,6).x, windwardJuly:july(windward), leeJuly:july(lee), marineDelta:effect.delta});
}
function soilWater() {
  const rain = [130,110,110,95,60,30,5,0,0,15,120,180];
  const pet = [5,10,25,55,90,110,130,110,75,35,15,5];
  const stores = new Float64Array(12);
  const dry = C.soilCycle(rain,pet,stores);
  let actualSum = 0, surplusSum = 0;
  for (let m=0; m<12; m++) {
    const start = stores[(m+11)%12], available = start + rain[m];
    const actual = Math.min(available,pet[m]);
    const surplus = Math.max(0,available-actual-C.SOIL_CAPACITY);
    assert.equal(stores[m], available-actual-surplus);
    actualSum += actual; surplusSum += surplus;
  }
  assert.equal(actualSum+surplusSum, rain.reduce((a,b)=>a+b));
  const levelDemand=Array(12).fill(60);
  const evenRain=Array(12).fill(60);
  const winterRain=evenRain.map((_,m)=>m<6 ? 120 : 0);
  const comparison=new Float64Array(12);
  assert.equal(C.soilCycle(evenRain,levelDemand,comparison),0);
  assert(C.soilCycle(winterRain,levelDemand,comparison)>=3);
  assert(dry>=3 && stores[2] === C.SOIL_CAPACITY && stores[7]===0);
  const shifted = a => a.slice(6).concat(a.slice(0,6));
  const southern = new Float64Array(12);
  assert.equal(C.soilCycle(shifted(rain),shifted(pet),southern),dry);
  assert.deepEqual([...southern],shifted([...stores]));
  for (const annualRain of [0,120,240,245]) {
    const uniform = Array(12).fill(annualRain/12), demand = Array(12).fill(20);
    C.soilCycle(uniform,demand,stores);
    assert(stores.every(v=>v===(annualRain>240 ? C.SOIL_CAPACITY : 0)));
  }
  C.soilCycle(Array(12).fill(0),Array(12).fill(0),stores);
  assert(stores.every(v=>v===0));
  const gw=40,gh=40,n=gw*gh,land=new Uint8Array(n).fill(1);
  land[0]=0;
  const base=C.build({gw,gh,land,elev:new Float32Array(n),cell:2,params:{v:4}});
  const i=11*gw+20;
  function plain(temp) {
    return C.withSeasonTilt({...base,temp:base.temp.map(()=>temp),precip:base.precip.map(()=>600)},0,4);
  }
  const cool=plain(8.5), coolPet=C.seasonalValue(cool,i,'pet'), hot=plain(19.5);
  assert.equal(cool.biome[i],C.BIOME.WOODLAND);
  assert.equal(hot.biome[i],C.BIOME.STEPPE);
  assert(C.seasonalValue(cool,i,'soil')>C.seasonalValue(hot,i,'soil'));
  assert(C.seasonalValue(hot,i,'pet')>coolPet);
  assert(Number.isNaN(C.seasonalValue(hot,0,'soil')));
  const summer=C.withSeasonTilt(hot,23.5,4);
  assert(C.seasonalValue(summer,i,'pet',6)>C.seasonalValue(summer,i,'pet',0));
  assert(C.seasonalValue(summer,(gh-12)*gw+20,'pet',0)>C.seasonalValue(summer,(gh-12)*gw+20,'pet',6));
  console.log('Две равнины с осадками 600 мм/год', {coolPet,hotPet:C.seasonalValue(hot,i,'pet'),
    coolSoil:C.seasonalValue(cool,i,'soil'),hotSoil:C.seasonalValue(hot,i,'soil')});
}
function snowAndRivers() {
  const precip=[50,50,50,20,10,0,0,0,0,10,30,50];
  const temp=[-8,-6,-3,1,5,9,12,10,7,4,-2,-7];
  const series=()=>new Float64Array(12);
  const liquid=series(), pack=series(), melt=series();
  const dec=C.snowCycle(precip,temp,liquid,pack,melt);
  assert.equal(dec,pack[11]);
  assert(pack[2]>pack[0] && melt[4]>0 && pack[5]===0);
  for (let m=0;m<12;m++) assert(Math.abs(pack[(m+11)%12]+precip[m]-liquid[m]-pack[m])<1e-8);
  const demand=temp.map(t=>Math.max(0,2*t));
  const infiltration=liquid.map(p=>0.92*p), stores=series(), runoff=series();
  C.soilCycle(infiltration,demand,stores);
  C.drainageCycle(liquid,infiltration,demand,stores,runoff);
  const sum=a=>a.reduce((s,v)=>s+v,0);
  const actual=demand.map((d,m)=>Math.min(d,stores[(m+11)%12]+infiltration[m]));
  assert(Math.abs(sum(precip)-sum(actual)-sum(runoff))<1e-8);
  assert(runoff[5]>0 && liquid[5]===0);
  const shift=a=>Array.from({length:12},(_,m)=>a[(m+6)%12]);
  const south=series();
  C.snowCycle(shift(precip),shift(temp),series(),south,series());
  assert.deepEqual([...south],shift(pack));
  C.snowCycle(precip,temp.map(()=>12),liquid,pack,melt);
  assert.equal(sum(melt)+sum(pack),0);
  C.snowCycle(precip,temp.map(()=>-12),liquid,pack,melt);
  assert.equal(sum(liquid),0);
  assert(pack.every(v=>v===1200));
  // Два верховья с разными максимумами сходятся через проточное озеро
  // в сухом низовье. По закрытии озера остаётся только местный приток.
  const source=new Uint16Array(4*12);
  source[4]=900; source[12+8]=300;
  const flow={recv:Int32Array.of(-1,2,3,-1),sink:Int32Array.of(2,0,0,1)};
  const route=outlet=>window.AF.Hydro.riverSeasonality(source,flow,[{id:2,outlet}],new Uint8Array(4).fill(1),null,[0,1,3]);
  const open=route(2), closed=route(-1);
  assert.equal(open[0][4],100); assert.equal(open[1][8],100);
  assert.equal(open[2][4],75); assert.equal(open[2][8],25);
  assert.equal(closed[2][4],0); assert.equal(closed[2][8],100);
  const downstream = (release, monthlyExcess) => window.AF.Hydro.riverSeasonality(
    source, flow, [{ id: 2, outlet: 2, release, monthlyExcess }], new Uint8Array(4).fill(1), null, [3])[0];
  const arid = downstream(1/3);
  assert.equal(arid[4], 50); assert.equal(arid[8], 50);
  const extra = new Float64Array(12);
  extra[0] = 300;
  const rainy = downstream(1, extra);
  assert.equal(rainy[4], 60); assert.equal(rainy[0], 20); assert.equal(rainy[8], 20);
  console.log('Контрольный водосбор', {peakRunoff:Math.max(...runoff),
    dryMonthFlow:runoff[5],mayShare:open[2][4]});
}
snowAndRivers();
soilWater();
seasonalWinds();
lakeInfluence();
tropicalBiomes();
run(192,128,1);
run(192,128,2);
run(192,128,3);
run(192,128,4);
run(192,128,5);
run(1200,800,5);
