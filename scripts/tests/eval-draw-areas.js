/** Кисть и лассо для болот, стран, леса, биомов и высоты; сохранение .wmap. */
(async () => {
  const $=id=>document.getElementById(id), st=window.__stilus, A=window.AF;
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  const assert=(v,m)=>{if(!v) throw Error(m);};
  const until=async(fn,m)=>{for(let i=0;i<1200;i++){if(fn())return;await wait(50);}throw Error(m);};
  const tool=name=>name==='height' ? window.__stilusAction('set-height-raise') : document.querySelector(`[data-tool="${name}"]`).click();
  const method=name=>{const b=document.querySelector(`[data-draw-method="${name}"]`);assert(!b.disabled,'Недоступен способ: '+name);b.click();};
  const action=async name=>{window.__stilusAction(name);await wait(100);};
  const send=(type,x,y,altKey=false)=>{
    const r=$('view').getBoundingClientRect(), p=st.view.worldToScreen(x,y);
    $('view').dispatchEvent(new PointerEvent(type,{bubbles:true,pointerId:51,pointerType:'mouse',button:0,
      buttons:type==='pointerup'?0:1,clientX:r.left+p.x,clientY:r.top+p.y,altKey}));
  };
  const draw=async(pts,end='pointerup',alt=false)=>{
    send('pointerdown',...pts[0],alt);for(const p of pts.slice(1))send('pointermove',...p,alt);
    send(end,...pts.at(-1),alt);await wait(80);
  };
  const square=(x,y,size=150)=>[[x,y],[x+size,y],[x+size,y+size],[x,y+size]];
  const record=()=>JSON.stringify({countries:st.doc.countries||[],marshes:st.doc.hydro?.marshes||[],forests:st.doc.forests||[],
    biomes:[...st.doc.biomePaint],height:Array.from(st.doc.hydro.elevCoarse.data)});
  const checkHistory=async(before,after,label)=>{
    await action('undo');assert(record()===before,label+': отмена');
    await action('redo');assert(record()===after,label+': повтор');
  };
  document.querySelector('#start-sizes [data-step="xs"]').click();$('seed-input').value='909';
  $('start-create').click();
  await until(()=>st.hasMap&&!st.generating&&$('start-screen').hidden&&!$('busy').classList.contains('show'),'Создание карты');
  let doc=st.doc;doc.mask.fill(255);doc.rebuildSdfAll();st.view.resetTiles();
  const originalMask=doc.mask.slice();
  tool('marsh');method('brush');st.brush.size=80;
  assert(getComputedStyle($('brush-strength').closest('.field')).display==='none','Скрыты неприменимые параметры кисти');
  let before=record(), n=st.undo.length;
  await draw([[250,250],[500,250],[250,250]]);
  assert(st.undo.length===n+1,'Болото: одна запись');
  let marsh=doc.hydro.marshes.at(-1);
  assert(A.Region.pointInPoly(marsh.pts,350,250)&&!A.Region.pointInPoly(marsh.pts,350,320),'Болото: ширина кисти');
  await checkHistory(before,record(),'Кисть болота');
  method('lasso');before=record();await draw(square(600,200));
  assert(A.Region.pointInPoly(doc.hydro.marshes.at(-1).pts,675,275),'Болото: лассо заполнило середину');
  await checkHistory(before,record(),'Лассо болота');
  tool('country');method('brush');before=record();await draw([[250,500],[450,500]]);
  let country=doc.countries.at(-1);const countryId=country.id;
  assert(A.Countries.pointIn(country,350,500)&&!A.Countries.pointIn(country,350,600),'Страна: ширина кисти');
  await checkHistory(before,record(),'Кисть страны');
  // undo/redo снимает выбор: выберем ту же страну через список.
  tool('select');send('pointerdown',350,460);send('pointerup',350,460);tool('country');
  before=record();await draw([[440,500],[600,500]]);
  assert(doc.countries.length===1&&doc.countries[0].id===countryId&&A.Countries.pointIn(doc.countries[0],570,500),'Мазок расширяет выбранную страну');
  await checkHistory(before,record(),'Расширение страны');
  $('country-new').click();method('lasso');before=record();await draw(square(850,500));
  assert(doc.countries.length===2&&A.Countries.pointIn(doc.countries.at(-1),925,575),'Страна: новая область лассо');
  await checkHistory(before,record(),'Лассо страны');
  tool('forest');method('brush');
  await until(()=>st.assetsLoaded&&st.assets.some(a=>a.rel.startsWith('trees/')),'Демо-дерево');
  await until(()=>document.querySelector('#asset-grid [data-rel^="trees/"]'),'Плитка дерева');
  document.querySelector('#asset-grid [data-rel^="trees/"]').click();
  await until(()=>$('forest-species').children.length,'Выбор дерева');
  before=record();await draw([[250,800],[500,800]]);
  assert(!$('forest-apply').disabled&&record()===before,'Лес: предпросмотр кисти');
  $('forest-apply').click();assert(doc.forests.length===1,'Лес записан');
  assert(A.Forests.contains(doc.forests[0].polygon,350,800)&&!A.Forests.contains(doc.forests[0].polygon,350,900),'Лес: ширина кисти');
  await checkHistory(before,record(),'Кисть леса');
  $('forest-new').click();method('lasso');before=record();await draw(square(650,700));
  assert(!$('forest-apply').disabled,'Лес: предпросмотр лассо');$('forest-apply').click();
  assert(A.Forests.contains(doc.forests.at(-1).polygon,725,775),'Лес: заполнена середина');
  await checkHistory(before,record(),'Лассо леса');
  window.__stilusAction('edit-biomes');method('lasso');
  const biome=Number($('biome-choice').options[1].value);$('biome-choice').value=String(biome);$('biome-choice').onchange();
  before=record();await draw(square(300,300));
  assert(doc.biomePaint.size>0&&[...doc.biomePaint.values()].every(v=>v===biome),'Биом: лассо');
  await checkHistory(before,record(),'Лассо биома');
  before=record();$('biome-mode').value='restore';await draw(square(300,300));
  assert(!doc.biomePaint.size,'Биом: возврат по климату');await checkHistory(before,record(),'Возврат биома');
  method('brush');$('biome-mode').value='paint';before=record();await draw([[900,300],[1000,300]]);
  assert(doc.biomePaint.size>0,'Биом: кисть');await checkHistory(before,record(),'Кисть биома');
  tool('height');method('lasso');doc.hydro.elevCoarse.data.fill(90);doc.refreshHeights();
  assert(getComputedStyle($('height-size').closest('.field')).display==='none','В лассо высоты скрыт диаметр кисти');
  let ec=doc.hydro.elevCoarse;const index=(x,y)=>Math.floor(y/ec.cell)*ec.gw+Math.floor(x/ec.cell);
  before=record();await draw(square(250,250,200));
  assert(ec.data[index(350,350)]>90&&ec.data[index(550,350)]===90,'Высота: лассо меняет только внутренность');
  await checkHistory(before,record(),'Лассо высоты');ec=doc.hydro.elevCoarse;
  before=record();const old=ec.data[index(350,350)];await draw(square(250,250,200),'pointerup',true);
  assert(ec.data[index(350,350)]<old,'Высота: Alt опускает');await checkHistory(before,record(),'Опускание высоты');ec=doc.hydro.elevCoarse;
  method('brush');before=record();await draw([[600,350],[800,350]]);
  assert(ec.data[index(700,350)]>90,'Высота: кисть');await checkHistory(before,record(),'Кисть высоты');
  for(const name of ['marsh','country','forest','height']) {
    tool(name);if(name==='forest')$('forest-new').click();method('lasso');before=record();n=st.undo.length;
    await draw(square(1050,150),'pointercancel');
    assert(record()===before&&st.undo.length===n&&!st.areaDraw,name+': отмена указателя');
    send('pointerdown',1050,150);send('pointermove',1200,150);send('pointermove',1200,300);
    window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));send('pointerup',1050,300);
    assert(record()===before&&st.undo.length===n&&!st.areaDraw,name+': Esc');
    send('pointerdown',1050,150);send('pointermove',1200,150);send('pointermove',1200,300);
    method('brush');send('pointerup',1050,300);
    assert(record()===before&&st.undo.length===n&&!st.areaDraw,name+': смена способа');
  }
  assert(doc.mask.every((v,i)=>v===originalMask[i]),'Области не меняют сушу');
  const saved=record();await action('save');
  await until(()=>!st.dirty&&!$('busy').classList.contains('show'),'Сохранение');
  await action('open');await until(()=>st.doc!==doc&&!$('busy').classList.contains('show'),'Открытие');
  doc=st.doc;assert(record()===saved,'Данные областей и высот пережили открытие');
  tool('country');method('brush');
  return {ok:true,tools:['marsh','country','forest','biome','height'],saveRoundTrip:true};
})()
