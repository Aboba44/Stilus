/** Проверяем инструменты на пустом участке через обычное окно Electron. */
(async()=>{
  const st=window.__stilus,cp=window.AF.CityPreview,el=id=>document.getElementById(id);
  const press=id=>el('city-'+id).click(),action=name=>document.querySelector('[data-action="'+name+'"]').click();
  const tool=name=>document.querySelector('[data-tool="'+name+'"]').click();
  function assert(ok,msg){if(!ok)throw Error(msg);}
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  async function until(fn,msg){for(let k=0;k<900;k++){if(fn())return;await wait(50);}throw Error(msg);}
  const change=(id,value)=>{const field=el('city-'+id);field.value=value;field.dispatchEvent(new Event('change',{bubbles:true}));};
  document.querySelector('#start-sizes [data-step="xs"]').click();
  el('seed-input').value='7';el('seed-input').dispatchEvent(new Event('change'));el('start-create').click();
  await until(()=>st.hasMap&&!st.generating&&el('start-screen').hidden&&!el('busy').classList.contains('show'),'Создание карты');
  let center;
  for(let y=40;y<st.doc.h-40&&!center;y+=18)for(let x=40;x<st.doc.w-40;x+=18){
    if(cp.sampleSite(st.doc,{x,y},64).land.every(Boolean)){center={x,y};break;}
  }
  assert(center,'Для проверки нужна суша');
  function world(){
    const map=el('view'),rect=map.getBoundingClientRect(),p=st.view.worldToScreen(center.x,center.y);
    for(const type of ['pointerdown','pointerup'])map.dispatchEvent(new PointerEvent(type,{bubbles:true,button:0,pointerId:1,
      clientX:rect.left+p.x,clientY:rect.top+p.y}));
  }
  const canvas=el('city-edit-map'),dialog=el('city-editor');
  function point(type,x,y,extra={}){
    const p=new DOMPoint(x,y).matrixTransform(canvas.getContext('2d').getTransform()),r=canvas.getBoundingClientRect();
    canvas.dispatchEvent(new PointerEvent(type,{bubbles:true,button:0,pointerId:1,isPrimary:true,pointerType:'mouse',
      clientX:r.left+p.x/devicePixelRatio,clientY:r.top+p.y/devicePixelRatio,...extra}));
  }
  function click(x,y,extra){point('pointerdown',x,y,extra);point('pointerup',x,y,extra);}
  function drag(x,y,a,b,extra){point('pointerdown',x,y,extra);point('pointermove',a,b,extra);point('pointerup',a,b,extra);}
  const key=(k,ctrl=false)=>dialog.dispatchEvent(new KeyboardEvent('keydown',{key:k,ctrlKey:ctrl,bubbles:true,cancelable:true}));
  if(!st.toolsOpen)el('tools-toggle').click();tool('city');change('size','64');world();
  await until(()=>!el('city-blank').disabled,'Первый план');press('blank');
  assert(dialog.open&&el('city-edit-done').disabled,'Пустой редактор');
  change('work-tool','place');click(160,148);click(190,148);
  change('palette','well');click(218,165);
  change('work-tool','select');drag(140,134,200,159,{shiftKey:true});
  assert(el('city-edit-hint').textContent.includes('2'),'Групповой выбор');
  drag(160,148,164,143,{altKey:true});
  press('copy');change('angle','24');press('spin');change('factor','1.15');press('resize');
  key('z',true);assert(!el('city-redo').disabled,'Локальная отмена');key('y',true);
  assert(el('city-redo').disabled,'Локальный повтор');
  change('work-tool','network');change('line-tool','road');
  click(70,200);click(200,200);click(330,200);press('line-done');
  change('line-tool','road');click(200,200);click(202,240);click(237,295);press('line-done');
  el('city-road-curve').click();change('road-width','10');
  drag(200,200,208,204,{altKey:true});
  change('line-tool','plaza');click(186,186);click(218,186);click(218,216);click(186,216);press('line-done');
  drag(218,186,224,182,{altKey:true});
  change('work-tool','region');drag(62,120,338,300);change('fill-density','100');press('fill-preview');
  assert(!el('city-fill-apply').disabled,'Нет свободных участков вдоль начерченной улицы');
  press('fill-apply');
  assert(!st.doc.cities.length,'Черновик попал на карту');const history=st.undo.length;press('edit-done');
  assert(st.doc.cities.length===1&&st.undo.length===history+1,'Город одним шагом истории');
  const built=st.doc.cities[0],p=built.plan,locked=p.houses.filter((_,i)=>p.houseLocks[i]);
  assert(locked.length===4&&p.houses.length>4&&p.objects[0].kind==='well','Ручные и сгенерированные объекты');
  assert(p.network.roads.length===2&&p.network.roads[1].width===10&&p.network.roads[1].curved,'Параметры улицы');
  const curved=p.network.roads[1],route=window.AF.CityNetwork.route(p.network,curved);
  assert(curved.nodes.every(id=>route.some(q=>window.AF.CityNetwork.dist(q,p.network.nodes[id])<.01)),'Кривая обходит общий узел');
  const shared=p.network.roads[1].nodes[0];assert(p.network.roads[0].nodes.includes(shared)&&Math.abs(p.network.nodes[shared].x-208)<.1,'Общий перекрёсток '+JSON.stringify(p.network.nodes[shared]));
  assert(Math.abs(p.square[0][2]-224)<.1,'Вершина площади');cp.readCities([built]);
  document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'z',code:'KeyZ',ctrlKey:true,bubbles:true}));
  await until(()=>!st.doc.cities.length,'Отмена города на карте');
  document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'y',code:'KeyY',ctrlKey:true,bubbles:true}));
  await until(()=>st.doc.cities.length===1,'Повтор города на карте');
  tool('select');world();press('edit-open');
  const auto=p.houses.find((_,i)=>!p.houseLocks[i]),c=window.AF.CityDistrict.centre(auto);click(c.x,c.y);press('edit-remove');
  change('work-tool','region');change('area-shape','lasso');
  point('pointerdown',62,120);point('pointermove',338,120);point('pointermove',338,300);point('pointermove',62,300);point('pointerup',62,120);
  change('fill-kind','rebuild');change('fill-seed','12');change('fill-density','75');press('fill-preview');press('fill-apply');press('edit-done');
  const final=st.doc.cities[0].plan;
  assert(final.reservedLots.includes(auto) && locked.every(r=>final.houses.includes(r)),'Защита ручной работы');
  assert(!final.houses.some(r=>window.AF.CityDistrict.hit(r,c.x,c.y)),'Удалённый участок снова занят');
  assert(final.houses.some(r=>!p.houses.includes(r)),'Перестройка не размещает новые дома');
  const saved=JSON.stringify(st.doc.cities);action('save');await until(()=>!st.dirty,'Сохранение');
  const path=await window.api.currentPath();assert(JSON.stringify(JSON.parse((await window.api.openMapPath(path)).json).cities)===saved,'Содержимое файла');
  const doc=st.doc;action('open');await until(()=>st.doc!==doc,'Открытие');
  assert(JSON.stringify(st.doc.cities)===saved,'Геометрия и защита после открытия');
  action('export');await until(()=>el('status-dirty').textContent.includes('PNG'),'Экспорт PNG');
  const img=new Image();img.src=new URL('export.png','file:///'+path.replaceAll('\\','/')).href;await img.decode();
  const out=document.createElement('canvas');out.width=out.height=built.size;const brush=out.getContext('2d',{willReadFrequently:true});
  const left=Math.floor(built.x-built.size/2),top=Math.floor(built.y-built.size/2);
  brush.drawImage(img,-left,-top);const actual=brush.getImageData(0,0,out.width,out.height).data;
  brush.drawImage(st.doc.renderAllToCanvas(),-left,-top);const ground=brush.getImageData(0,0,out.width,out.height).data;
  cp.drawPlan(brush,final,built.x-left,built.y-top,built.size);const expected=brush.getImageData(0,0,out.width,out.height).data;
  let matches=0;for(let i=0;i<actual.length;i+=4)if(Math.abs(expected[i]-ground[i])>20&&Math.abs(actual[i]-expected[i])<3)matches++;
  assert(matches>10,'Редактированный город отсутствует в PNG');tool('select');world();press('edit-open');
  return {ok:true,roads:final.network.roads.length,plazas:final.square.length,manualHouses:locked.length,houses:final.houses.length,
    reserved:final.reservedLots.length,matchedPixels:matches};
})()
