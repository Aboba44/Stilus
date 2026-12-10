/** Контекстная пипетка: выбор образца, возврат способа, отсутствие правок карты. */
(async () => {
  const $=id=>document.getElementById(id), st=window.__stilus, A=window.AF;
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  const assert=(v,m)=>{if(!v)throw Error(m);};
  const until=async(fn,m)=>{for(let i=0;i<1200;i++){if(fn())return;await wait(50);}throw Error(m);};
  const tool=name=>name==='biome' ? window.__stilusAction('edit-biomes') : name==='height' ?
    window.__stilusAction('set-height-raise') : document.querySelector(`[data-tool="${name}"]`).click();
  const method=name=>{
    const b=document.querySelector(`[data-draw-method="${name}"]`);
    assert(!b.disabled,'Недоступен '+name);b.click();
  };
  const send=(type,x,y,extra={})=>{
    const r=$('view').getBoundingClientRect(),p=st.view.worldToScreen(x,y);
    $('view').dispatchEvent(new PointerEvent(type,{bubbles:true,pointerId:86,pointerType:'mouse',button:0,
      buttons:type==='pointerup'?0:1,clientX:r.left+p.x,clientY:r.top+p.y,...extra}));
  };
  const click=async(x,y)=>{send('pointerdown',x,y);send('pointerup',x,y);await wait(60);};
  document.querySelector('#start-sizes [data-step="xs"]').click();$('seed-input').value='909';$('start-create').click();
  await until(()=>st.hasMap&&!st.generating&&$('start-screen').hidden&&!$('busy').classList.contains('show'),'Создание карты');
  const doc=st.doc;
  doc.mask.fill(255);
  for(let y=0;y<doc.h;y++)doc.mask.fill(0,y*doc.w,y*doc.w+200);
  doc.rebuildSdfAll();st.view.resetTiles();
  doc.setCountries([{id:1,parts:[[[250,450],[550,450],[550,650],[250,650]]],name:'Образец',color:'#123456',width:3}]);
  doc.hydro.rivers=[];
  doc.hydro.marshes=[{id:1,pts:[[650,450],[850,450],[850,650],[650,650]],density:.37,source:'hand'}];
  await until(()=>st.assetsLoaded&&st.assets.some(a=>a.rel.startsWith('trees/')),'Демо-дерево');
  const asset=st.assets.find(a=>a.rel.startsWith('trees/'));
  doc.forests=[A.Forests.read({id:'sample-forest',version:1,polygon:[950,450,1150,450,1150,650,950,650],
    species:[{rel:asset.rel,w:256,h:256}],layer:st.mapLayers[0].id,density:47,treeSize:56,seed:15})];
  const cell=doc.biomePaintCell,columns=Math.ceil(doc.w/cell),key=(x,y)=>Math.floor(y/cell)*columns+Math.floor(x/cell);
  doc.biomePaint.set(key(350,300),4);
  doc.customBiomes.set(65536,{name:'Проверка пипетки',color:'#123456',description:'Образец'});
  doc.biomePaint.set(key(450,300),65536);doc.buildClimateColors();
  const snapshot=()=>JSON.stringify({mask:[...doc.mask],countries:doc.countries,hydro:A.Hydro.toJSON(doc.hydro),
    forests:doc.forests,paint:[...doc.biomePaint],custom:[...doc.customBiomes]});
  const before=snapshot(),history=st.undo.length,redo=st.redo.length,dirty=st.dirty;
  const unchanged=label=>assert(snapshot()===before&&st.undo.length===history&&st.redo.length===redo&&st.dirty===dirty,label+': пипетка не меняет карту');
  const restored=name=>assert(!st.drawPicker&&st.drawMethod===name&&$('draw-method-toggle').dataset.method===name,'Возврат '+name);
  for(const name of ['brush','lasso','rectangle']) {
    tool('land');method(name);method('pick');
    assert(st.drawPicker&&$('draw-method-toggle').dataset.method==='pick','Значок пипетки');
    await click(100,300);assert(st.tool==='water','Суша → вода');restored(name);unchanged('Вода');
    method('pick');await click(350,300);assert(st.tool==='land','Вода → суша');restored(name);unchanged('Суша');
  }
  tool('lake');method('pick');await click(100,300);assert(st.tool==='water','Озеро → вода');restored('rectangle');
  tool('biome');$('biome-choice').value='0';$('biome-choice').onchange();method('pick');
  await click(350,300);assert(+$('biome-choice').value===4&&$('biome-mode').value==='paint','Встроенный биом');restored('rectangle');unchanged('Биом');
  method('pick');await click(450,300);assert(+$('biome-choice').value===65536,'Авторский биом');restored('rectangle');unchanged('Авторский биом');
  method('pick');await click(100,300);assert(st.drawPicker,'Пипетка биомов не берёт воду');unchanged('Нет образца');
  await click(-50,300);assert(st.drawPicker,'За краем карты нет образца');
  window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));restored('rectangle');
  // Старая пипетка в панели биомов остаётся рабочей.
  $('biome-mode').value='pick';await click(350,300);assert(+$('biome-choice').value===4&&$('biome-mode').value==='paint','Пипетка в панели');
  tool('country');method('brush');method('pick');await click(350,550);
  assert(st.countrySel===1&&!st.countryDrag&&!st.countryDraw,'Выбор страны без перемещения');restored('brush');unchanged('Страна');
  method('pick');await click(1200,300);assert(st.drawPicker&&st.countrySel===1,'Пустой участок не создаёт страну');
  method('lasso');restored('lasso');
  tool('marsh');method('pick');await click(750,550);
  assert(st.waterSel?.kind==='marsh'&&st.waterSel.id===1&&st.marshDensity===37,'Выбор болота и плотности');restored('lasso');unchanged('Болото');
  tool('forest');method('pick');await click(1050,550);
  assert(+$('forest-density').value===47&&+$('forest-size').value===56&&!$('forest-delete').disabled,'Выбор леса и параметров');restored('lasso');unchanged('Лес');
  tool('height');assert(document.querySelector('[data-draw-method="pick"]').disabled,'Для высоты пипетка недоступна');
  tool('land');method('pick');
  send('pointerdown',350,300,{button:1,buttons:4});send('pointerup',350,300,{button:1,buttons:0});
  assert(st.drawPicker&&!st.panning,'Средняя кнопка остаётся панорамированием');unchanged('Перемещение');
  await click(100,300);restored('lasso');
  // Движение после взятия образца не начинает рисование тем же нажатием.
  tool('land');method('pick');send('pointerdown',100,300);send('pointermove',350,300);send('pointerup',350,300);
  unchanged('Протяжка после выбора');
  document.querySelector('.draw-method').dispatchEvent(new PointerEvent('pointerenter'));
  assert($('draw-method-popup').querySelectorAll('button').length===4,'Четыре значка в меню');
  return {ok:true,supportedModes:7,customBiome:true,restoredMethods:3,noDocumentChanges:true};
})()
