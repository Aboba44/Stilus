/** Рамка/Shift-квадрат: восемь инструментов, история, отмена, границы и .wmap. */
(async () => {
  const $=id=>document.getElementById(id), st=window.__stilus, A=window.AF;
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  const assert=(v,m)=>{if(!v)throw Error(m);};
  const until=async(fn,m)=>{for(let i=0;i<1200;i++){if(fn())return;await wait(50);}throw Error(m);};
  const tool=name=>name==='height' ? window.__stilusAction('set-height-raise') :
    name==='biome' ? window.__stilusAction('edit-biomes') : document.querySelector(`[data-tool="${name}"]`).click();
  const method=name=>{const b=document.querySelector(`[data-draw-method="${name}"]`);assert(!b.disabled,'Способ недоступен');b.click();};
  const send=(type,x,y,shiftKey=false)=>{
    const r=$('view').getBoundingClientRect(),p=st.view.worldToScreen(x,y);
    $('view').dispatchEvent(new PointerEvent(type,{bubbles:true,pointerId:81,pointerType:'mouse',button:0,
      buttons:type==='pointerup'?0:1,clientX:r.left+p.x,clientY:r.top+p.y,shiftKey}));
  };
  const draw=async(a,b,shift=false,end='pointerup')=>{
    send('pointerdown',...a,shift);send('pointermove',...b,shift);send(end,...b,shift);await wait(80);
  };
  const action=async name=>{window.__stilusAction(name);await wait(100);};
  const snapshot=()=>JSON.stringify({mask:[...st.doc.mask],countries:st.doc.countries||[],
    marshes:st.doc.hydro.marshes||[],forests:st.doc.forests||[],biomes:[...st.doc.biomePaint],
    heights:[...st.doc.hydro.elevCoarse.data]});
  const history=async(before,after,label)=>{
    await action('undo');assert(snapshot()===before,label+': отмена');
    await action('redo');assert(snapshot()===after,label+': повтор');
  };
  document.querySelector('#start-sizes [data-step="xs"]').click();$('seed-input').value='909';$('start-create').click();
  await until(()=>st.hasMap&&!st.generating&&$('start-screen').hidden&&!$('busy').classList.contains('show'),'Создание');
  let doc=st.doc;doc.mask.fill(255);doc.rebuildSdfAll();st.view.resetTiles();
  const maskAt=(x,y)=>doc.mask[y*doc.w+x];
  tool('water');method('rectangle');
  assert(document.querySelector('[data-draw-method="rectangle"]').getAttribute('aria-pressed')==='true','Подсветка');
  let before=snapshot(),n=st.undo.length;
  send('pointerdown',250,250);send('pointermove',550,400);
  assert(st.areaDraw.pts.length===4&&maskAt(350,300)===255&&st.undo.length===n,'Рамка — предпросмотр без изменения данных');
  send('pointerup',550,400);await wait(80);
  assert(maskAt(350,300)===0&&maskAt(350,450)===255&&st.undo.length===n+1,'Вода: точный прямоугольник и одна отмена');
  await history(before,snapshot(),'Вода');
  tool('land');assert(st.drawMethod==='rectangle','Способ сохраняется');before=snapshot();
  await draw([250,250],[550,400]);assert(maskAt(350,300)===255,'Суша');await history(before,snapshot(),'Суша');
  tool('lake');before=snapshot();await draw([550,400],[250,250]);assert(maskAt(350,300)===0,'Озеро: обратное направление');
  await history(before,snapshot(),'Озеро');
  tool('land');
  send('pointerdown',700,500);send('pointermove',850,550);
  window.dispatchEvent(new KeyboardEvent('keydown',{key:'Shift',shiftKey:true,bubbles:true}));
  assert(Math.abs(st.areaDraw.pts[2][1]-650)<.01,'Shift перестраивает рамку без движения мыши: '+st.areaDraw.pts[2][1]);
  window.dispatchEvent(new KeyboardEvent('keyup',{key:'Shift',bubbles:true}));
  assert(Math.abs(st.areaDraw.pts[2][1]-550)<.01,'Отпускание Shift возвращает прямоугольник');send('pointercancel',850,550);
  for(const [a,b] of [[[700,500],[850,550]],[[850,500],[700,550]],[[700,650],[850,600]],[[850,650],[700,600]]]) {
    send('pointerdown',...a);send('pointermove',...b,true);
    const p=st.areaDraw.pts;assert(Math.abs(p[2][0]-p[0][0])===Math.abs(p[2][1]-p[0][1]),'Shift-квадрат во всех направлениях');
    send('pointercancel',...b,true);
  }
  tool('water');before=snapshot();await draw([700,500],[850,550],true);
  assert(maskAt(800,620)===0&&maskAt(860,620)===255,'Shift применяет квадрат, включая участок за обычной рамкой');
  await history(before,snapshot(),'Квадрат');
  before=snapshot();n=st.undo.length;
  await draw([900,100],[900,100]);await draw([900,100],[1000,100]);
  assert(snapshot()===before&&st.undo.length===n,'Клик и нулевая высота не меняют карту');
  await draw([900,100],[1100,200],false,'pointercancel');
  send('pointerdown',900,100);send('pointermove',1100,200);
  window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));send('pointerup',1100,200);
  assert(snapshot()===before&&st.undo.length===n&&!st.areaDraw,'Esc и pointercancel');
  send('pointerdown',900,100);send('pointermove',1100,200);method('brush');send('pointerup',1100,200);
  assert(snapshot()===before&&st.undo.length===n,'Смена способа отменяет рамку');method('rectangle');
  send('pointerdown',doc.w-50,doc.h-50);send('pointermove',doc.w+100,doc.h+100,true);
  assert(st.areaDraw.pts.every(([x,y])=>x>=0&&y>=0&&x<=doc.w&&y<=doc.h),'Квадрат у края листа');
  send('pointercancel',doc.w,doc.h,true);
  tool('marsh');before=snapshot();await draw([900,100],[1100,250]);
  assert(A.Region.pointInPoly(doc.hydro.marshes.at(-1).pts,1000,170),'Болото');await history(before,snapshot(),'Болото');
  tool('country');before=snapshot();await draw([900,350],[1100,500]);
  const country=doc.countries.at(-1);
  assert(country.parts[0].length===4&&A.Countries.pointIn(country,1000,420),'Страна: четыре прямых угла');
  await history(before,snapshot(),'Страна');
  tool('forest');
  await until(()=>st.assetsLoaded&&document.querySelector('#asset-grid [data-rel^="trees/"]'),'Дерево');
  document.querySelector('#asset-grid [data-rel^="trees/"]').click();await until(()=>$('forest-species').children.length,'Выбор дерева');
  before=snapshot();await draw([900,650],[1100,800]);assert(!$('forest-apply').disabled&&snapshot()===before,'Лес: предпросмотр');
  $('forest-apply').click();assert(A.Forests.contains(doc.forests.at(-1).polygon,1000,720),'Лес');await history(before,snapshot(),'Лес');
  tool('biome');$('biome-choice').value=$('biome-choice').options[1].value;$('biome-choice').onchange();
  before=snapshot();await draw([50,650],[200,800]);assert(doc.biomePaint.size>0,'Биом');await history(before,snapshot(),'Биом');
  tool('height');doc.hydro.elevCoarse.data.fill(90);doc.refreshHeights();before=snapshot();
  await draw([500,650],[650,800]);
  const ec=doc.hydro.elevCoarse,at=(x,y)=>ec.data[Math.floor(y/ec.cell)*ec.gw+Math.floor(x/ec.cell)];
  assert(at(570,720)>90&&at(700,720)===90,'Высота только внутри рамки');await history(before,snapshot(),'Высота');
  const saved=snapshot();await action('save');await until(()=>!st.dirty&&!$('busy').classList.contains('show'),'Сохранение');
  await action('open');await until(()=>st.doc!==doc&&!$('busy').classList.contains('show'),'Открытие');
  doc=st.doc;assert(snapshot()===saved,'Рамки пережили сохранение и открытие');
  const baseWidth=innerWidth;
  for(const width of [1120,1000,900]) {
    await window.api.setZoom(baseWidth/width);await wait(150);
    assert($('topbar').scrollWidth<=$('topbar').clientWidth&&document.querySelector('.win-controls').getBoundingClientRect().right<=innerWidth+1,'Шапка на '+width+' px');
  }
  await window.api.setZoom(1);await wait(100);tool('land');method('rectangle');
  return {ok:true,tools:8,squareDirections:4,saveRoundTrip:true};
})()
