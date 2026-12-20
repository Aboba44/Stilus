'use strict';

// Пускать через Electron. Снимки создаёт тот же Canvas, что используется в карте.
const { app, BrowserWindow } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const target = path.resolve(process.argv[2] || 'shots/city-gallery');
fs.mkdirSync(target, { recursive: true });
app.setPath('userData', path.join(target, 'profile'));
app.disableHardwareAcceleration();

async function render({ form, seed, size, density, character, river, coast, width, height, zoom, focus, district, timing }) {
  const cp = window.AF.CityPreview, x = 256, y = 256;
  const doc = { w: 512, h: 512, mask: new Uint8Array(512 * 512).fill(255) };
  if (river) doc.hydro = { rivers: [{ pts: [[x - 58, y - 160], [x + 70, y + 160]], w: [3, 3] }] };
  if (coast) {
    for (let i = 0; i < doc.h; i++) {
      const bank = Math.round(y + 7 + 4 * Math.sin((i - x) / 16));
      for (let j = bank; j < doc.h; j++) doc.mask[j * doc.w + i] = 0;
    }
  }
  const start = performance.now();
  const site = cp.sampleSite(doc, { x, y }, size);
  const { plan, lots } = cp.buildDistricts(site, form, seed, 0, character);
  if (plan.walls) plan.walls.material = 'stone';
  plan.houses = cp.housesAt(lots, density);
  plan.yards = cp.housesAt(lots, density, 'yard');
  const elapsed = () => Math.round(performance.now() - start);
  const generation = elapsed();
  const canvas = document.createElement('canvas'), bg = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext('2d', {willReadFrequently:true});
  if (timing) {
    const result={generation,houses:plan.houses.length};
    const frames=timing;
    for(const [label,scale] of [['far',.72],['map',6.7],['street',12],['editor',48]]) {
      const draw=async(i,ready,raw=false)=>{
        g.setTransform(1,0,0,1,0,0);
        g.clearRect(0,0,width,height);
        g.translate(width/2+Math.sin(i)*40,height/2+Math.cos(i)*30);
        g.scale(scale,scale);
        if (cp.drawView && !raw) cp.drawView(g,plan,0,0,size,0,null,ready);
        else cp.drawPlan(g,plan,0,0,size);
        g.getImageData(width/2,height/2,1,1);
      };
      const start=performance.now();
      await draw(0,()=>{});
      const cold=Math.round(performance.now()-start);
      if (cp.whenReady) await cp.whenReady();
      const stable=Math.round(performance.now()-start);
      const samples=[];
      for(let i=1;i<=frames;i++) {
        const t=performance.now();
        await draw(i,()=>{});
        samples.push(performance.now()-t);
      }
      samples.sort((a,b)=>a-b);
      const direct=[];
      for(let i=1;i<=frames;i++) {
        const t=performance.now();
        await draw(i,null,true);
        direct.push(performance.now()-t);
      }
      direct.sort((a,b)=>a-b);
      result[label]={cold,stable,median:+samples[Math.floor(frames/2)].toFixed(2),
        max:+samples.at(-1).toFixed(2),raw:+direct[Math.floor(frames/2)].toFixed(2)};
    }
    return result;
  }
  cp.drawTerrain(bg, site, plan);
  const scale = zoom || width / size;
  if (district) {
    const which=window.AF.CityQuarters.index(plan.town);
    const group=[];
    for (const r of plan.houses) {
      const u=(r[0]+r[2]+r[4]+r[6])/4,v=(r[1]+r[3]+r[5]+r[7])/4;
      if (which(u,v)===district) group.push([(u/plan.extent-.5)*size,(v/plan.extent-.5)*size]);
    }
    let max=0;
    for (const a of group) {
      const score=group.filter(b=>Math.abs(a[0]-b[0])*scale<width*.39 && Math.abs(a[1]-b[1])*scale<height*.39).length;
      if (score>max) { max=score;focus=a; }
    }
    if (!focus || max<4) throw Error('Нет плотной группы домов. '+district);
  }
  g.translate(width / 2, height / 2);
  g.scale(scale, scale);
  if (focus) g.translate(-focus[0], -focus[1]);
  const step = size / (site.n - 1);
  g.fillStyle = '#d6d2bb';
  g.fillRect(-512, -512, 1024, 1024);
  g.drawImage(bg, -(size + step) / 2, -(size + step) / 2, size + step, size + step);
  cp.drawPlan(g, plan, 0, 0, size);
  const png = canvas.toDataURL().split(',')[1];
  return { png, houses:plan.houses.length, wards:plan.town.wards.length, objects:plan.objects.length,
    generation, ms:elapsed(), bytes:JSON.stringify(plan).length };
}

async function run() {
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true, backgroundThrottling: false } });
  const execute = code => win.webContents.executeJavaScript(code);
  const { pathToFileURL } = require('node:url');
  const doc=path.join(target,'render.html');
  fs.writeFileSync(doc,'<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'self\'"><base href="'+pathToFileURL(path.resolve('src')+path.sep).href+'"><title>Stilus</title>');
  win.webContents.on('console-message',(_event,level,message)=>{ if(level>=2)console.log(message); });
  await win.loadFile(doc);
  await execute('window.AF = {}');
  const scripts = fs.readFileSync(path.resolve('src/index.html'), 'utf8');
  for (const [_, file] of scripts.matchAll(/<script src="(js\/city-[\w-]+\.js)"/g)) {
    await execute(fs.readFileSync(path.resolve('src', file), 'utf8'));
    if (file === 'js/city-preview.js') break;
  }
  const old={form:'old-town',character:'fortified',seed:7};
  const coast={form:'coastal',character:'port',seed:18,coast:true};
  const river={form:'market',character:'fortified',seed:7,river:true};
  const cases = [
    ['streets',{...old,zoom:84,focus:[1,-3],width:1650,height:1320},
      'Рыночная площадь','Черепичные крыши, медный купол рыночного зала и палатки вокруг фонтана.'],
    ['old-town',{...old,width:1560,height:1560},
      'Старый город','Каменная стена окружает старое ядро. За воротами город продолжает расти.'],
    ['poor',{...old,size:128,district:'poor',zoom:54},
      'Трущобы','В тесных переулках стоят дома под соломой и дранкой. За домами остаются небольшие дворы.'],
    ['manor',{...old,size:128,district:'manor',zoom:54},
      'Аристократический квартал','Тот же город и тот же масштаб. Усадьбы занимают широкие участки с регулярными садами.'],
    ['crossing',{...river,width:1560,height:1560},
      'Два берега','От главной площади через мост улица ведёт к предместью на другом берегу.'],
    ['bridge',{...river,focus:[6.5,1.4],zoom:69},
      'У переправы','Рыбацкий причал и дорога через реку. Положение моста зависит от русла.'],
    ['market',{form:'market', character:'trade',seed:42,width:1728,height:1300},
      'Торговый город','Улицы сходятся к вытянутой площади. Рядом с ней размещаются торговые ряды.'],
    ['port',{...coast,width:1728,height:1100},
      'Прибрежный город','Набережная повторяет изгиб суши. Портовые дворы тянутся к пристани.'],
    ['wharf',{...coast,focus:[-2,5],zoom:76},
      'Рыбацкий причал','В портовом квартале соседствуют рыбный рынок, склады и мастерские.'],
    ['capital',{form:'multi-centre',character:'trade',seed:11,size:128,width:1800,height:1660},
      'Несколько центров','Новые улицы и кварталы вырастают за пределами первоначального поселения.'],
    ['metropolis',{...old,size:256,width:2360,height:2360},
      'Столица','Четвёртая ступень роста. Площадь и главные улицы старого города сохранились в центре.']
  ];
  if (process.argv.includes('bench')) {
    const list=[];
    for (const size of [64,128,256]) {
      const options={width:1112,height:720,size,density:85,form:'old-town',character:'fortified',seed:7,timing:5};
      const stats=await execute('(' + render.toString() + ')(' + JSON.stringify(options) + ')');
      list.push({size,...stats});
      console.log(size,JSON.stringify(stats));
      fs.writeFileSync(path.join(target,'timing.json'),JSON.stringify(list,null,2));
    }
  }
  const images=[];
  for (const [name,params,title,caption] of cases) {
    const options={width:1600,height:1080,size:64,density:85,...params};
    const {png, ...stats} = await execute('(' + render.toString() + ')(' + JSON.stringify(options) + ')');
    fs.writeFileSync(path.join(target, name + '.png'), Buffer.from(png, 'base64'));
    images.push({name,title,caption,...options,...stats});
    console.log(name,JSON.stringify(stats));
  }
  fs.writeFileSync(path.join(target,'gallery.json'),JSON.stringify(images,null,2));
  win.destroy();
}
app.whenReady().then(run).then(() => app.exit(0), err => { console.error(err); app.exit(1); });
