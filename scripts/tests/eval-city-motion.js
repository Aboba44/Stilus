/** Проверка генерации, быстрого просмотра и смены масштаба в самом окне Electron. */
(async()=>{
  const st=window.__stilus, cp=window.AF.CityPreview;
  const el=id=>document.getElementById(id);
  const assert=(ok,msg)=>{ if(!ok)throw Error(msg); };
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
  async function until(fn,msg){
    for(let i=0;i<1800;i++){if(fn())return;await wait(50);}
    throw Error(msg+' / '+el('city-help').textContent);
  }
  const change=(key,v,type='change')=>{
    el('city-'+key).value=v;
    el('city-'+key).dispatchEvent(new Event(type,{bubbles:true}));
  };
  const median=row=>+row.sort((a,b)=>a-b)[Math.floor(row.length/2)].toFixed(1);
  const time=(row,fn)=>{const t=performance.now();fn();row.push(performance.now()-t);};
  document.querySelector('#start-sizes [data-step="xs"]').click();
  if(!el('start-empty').checked)el('start-empty').click();
  el('start-create').click();
  await until(()=>st.hasMap && !st.generating && el('start-screen').hidden &&
    !el('busy').classList.contains('show'),'Лист');
  const doc=st.doc, x=doc.w/2, y=doc.h/2;
  doc.mask.fill(255);
  doc.rebuildSdfAll();
  if(!st.toolsOpen)el('tools-toggle').click();
  document.querySelector('[data-tool="city"]').click();
  change('size',256);change('seed',7);change('form','old-town');
  change('character','fortified');change('wall-material','stone');change('density',85,'input');
  const onMap=el('view'), box=onMap.getBoundingClientRect(), p=st.view.worldToScreen(x,y);
  const before=[st.dirty,st.undo.length,doc.cities.length].join();
  const t=performance.now();
  for (const type of ['pointerdown','pointerup']) onMap.dispatchEvent(new PointerEvent(type,{
    isPrimary:true,bubbles:true,pointerId:1,pointerType:'mouse',button:0,clientX:box.left+p.x,clientY:box.top+p.y
  }));
  const dispatch=Math.round(performance.now()-t);
  assert(el('city-place').disabled && !st.citySite,'Город строится синхронно');
  await until(()=>st.citySite && !el('city-place').disabled,'Столица');
  const total=Math.round(performance.now()-t);
  const plan=st.citySite.plan, houses=plan.houses.length;
  assert(houses>2000 && plan.extent===1600,'Ожидался большой город');
  const picture=el('city-preview').toDataURL();
  const slider=[];
  for (const d of [10,35,65,92,100,85]) {
    time(slider,()=>change('density',d,'input'));
    await frame();
  }
  assert(picture===el('city-preview').toDataURL(),'Миниатюра изменилась при возвращении плотности');
  assert(plan.houses.length===houses && plan.yards.length===houses,'Участки потеряны');
  assert(el('city-summary').title.includes('Трущобы')||el('city-summary').title.includes('Slums'),'Названия районов');
  const canvas=el('city-edit-map'), dialog=el('city-editor'), c=canvas.getContext('2d');
  const json=JSON.stringify(plan);
  el('city-inspect').click();
  assert(dialog.open && !el('city-work-tool').offsetWidth && el('city-edit-done').offsetWidth,'Окно просмотра');
  const rect=canvas.getBoundingClientRect(), cx=rect.left+rect.width/2, cy=rect.top+rect.height/2;
  const pointer=(type,dx=0,dy=0)=>canvas.dispatchEvent(new PointerEvent('pointer'+type,{
    bubbles:true,isPrimary:true,button:0,pointerId:7,pointerType:'mouse',clientX:cx+dx,clientY:cy+dy
  }));
  const zoom=[], pan=[];
  async function settle(){
    await cp.whenReady();await frame();await frame();
  }
  const startScale=c.getTransform().a;
  for(let i=0;i<12;i++) time(zoom,()=>canvas.dispatchEvent(
    new WheelEvent('wheel',{bubbles:true,deltaY:-120,clientX:cx,clientY:cy})));
  const scale=c.getTransform().a;
  assert(scale>startScale*10,'Недостаточное увеличение столицы');
  const t1=performance.now();
  await settle();
  const detail=Math.round(performance.now()-t1);
  const texture=c.getImageData(Math.round(canvas.width/2)-65,Math.round(canvas.height/2)-65,130,130);
  const colors=new Set(new Uint32Array(texture.data.buffer)).size;
  assert(colors>250,'На месте подробного плана осталась миниатюра');
  pointer('move');
  assert(canvas.title,'Нет подсказки района');
  pointer('down');
  const first=c.getTransform();
  for(let i=1;i<=18;i++){
    time(pan,()=>pointer('move',i*3,i*2));
  }
  pointer('up',54,36);
  assert(c.getTransform().e!==first.e,'Не работает панорамирование');
  canvas.dispatchEvent(new KeyboardEvent('keydown',{key:'Delete',bubbles:true}));
  el('city-edit-done').click();await frame();
  assert(!dialog.open && before===[st.dirty,st.undo.length,doc.cities.length].join() &&
    st.citySite.plan===plan && json===JSON.stringify(plan),'Просмотр изменил черновик или историю');
  el('city-place').click();
  assert(doc.cities.length===1 && doc.cities[0].plan===plan,'Потеря плана при размещении');
  document.querySelector('[data-tool="select"]').click();
  for (const type of ['pointerdown','pointerup']) onMap.dispatchEvent(new PointerEvent(type,{
    isPrimary:true,bubbles:true,pointerId:1,pointerType:'mouse',button:0,clientX:box.left+p.x,clientY:box.top+p.y
  }));
  el('city-edit-open').click();
  assert(dialog.open && el('city-work-tool').offsetWidth && el('city-edit-cancel').offsetWidth,
    'Правка не вернулась после просмотра');
  for(let i=0;i<12;i++) canvas.dispatchEvent(new WheelEvent('wheel',{
    bubbles:true,deltaY:-120,clientX:cx,clientY:canvas.getBoundingClientRect().top+canvas.clientHeight/2
  }));
  await settle();
  return {ok:true,houses,dispatch,total,slider:median(slider),zoom:median(zoom),pan:median(pan),detail,colors};
})()
