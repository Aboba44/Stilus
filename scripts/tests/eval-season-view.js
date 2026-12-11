/* Проверка просмотра в Electron: обычная карта без климата, затем карта
 * 6000×4000 с сезонностью. Запуск с отдельными STILUS_TEST_DIR и STILUS_USER_DATA. */
(async () => {
  const state = window.__stilus, act = window.__stilusAction;
  const $ = id => document.getElementById(id);
  const section = name => {
    $('climate-toggle').click();
    document.querySelector('[data-climate-section="' + name + '"]').click();
  };
  const check = (v, msg) => { if (!v) throw Error(msg); };
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
  async function open(data) {
    const old = state.doc;
    check((await window.api.saveMap({ json: JSON.stringify(data) })).ok, 'Сохранение контрольной карты');
    act('open');
    for (let i = 0; i < 2400 && (state.doc === old || $('busy').classList.contains('show')); i++) await wait(50);
    check(state.doc !== old && state.doc.w === data.w, 'Открытие контрольной карты');
  }
  const seed = 909, palette = state.palette;
  await open({ app:'stilus', version:2, w:256, h:256, seed, palette, hydro:null,
    mask:await window.api.deflate(new Uint8Array(256*256)), world:null });
  check(!state.doc.climate && $('climate-tool').disabled && !window.AF.SeasonView.overlay, 'Мир без климата');

  const legacyMask=new Uint8Array(256*256);
  for (let y=0;y<256;y++) legacyMask.fill(255,y*256+80,y*256+220);
  await open({app:'stilus',version:2,w:256,h:256,seed,palette,hydro:null,mask:await window.api.deflate(legacyMask),
    world:{seed,params:{climate:{v:4,seasonVersion:3,tilt:23.5}},
      terrainCoarse:{cell:4,max:1,w:64,h:64,elev:await window.api.deflate(new Uint8Array(64*64))}}});
  act('edit-climate');
  const oldBiomes=state.doc.climate.biome.slice(), soilOption=$('season-layer').querySelector('[value="soil"]');
  check(state.doc.climate.seasons.version===3 && soilOption.disabled && !$('climate-upgrade').hidden,'Открытие прежних сезонов');
  $('climate-upgrade').click();
  section('inland');
  check(!soilOption.disabled && state.doc.climate.seasons.soil,'Явное обновление почвы');
  act('undo');
  for (let n=0;n<80 && state.doc.climate.seasons.version!==3;n++) await wait(50);
  check(soilOption.disabled && oldBiomes.every((v,i)=>v===state.doc.climate.biome[i]),'Восстановление прежних биомов');
  act('save');
  for (let n=0;n<200 && (state.dirty || $('busy').classList.contains('show'));n++) await wait(50);
  check(!state.dirty,'Сохранение карты после отмены обновления');

  const rw=800,rh=480,riverMask=new Uint8Array(rw*rh);
  for (let y=20;y<rh-20;y++) riverMask.fill(255,y*rw+40,(y+1)*rw-40);
  const climateParams={v:4,seasonVersion:5,tilt:23.5};
  const hydro=window.AF.Hydro.build({w:rw,h:rh,mask:riverMask,seed,rivers:1,cell:3,climate:climateParams});
  const river=hydro.rivers.find(r=>r.monthlyFlow?.length===12 && r.pts.length>6 && Math.max(...r.monthlyFlow)>9);
  check(river,'Сгенерированная река с сезонным ходом');
  const ec=hydro.elevCoarse;
  await open({app:'stilus',version:2,w:rw,h:rh,seed,palette,mask:await window.api.deflate(riverMask),
    world:{seed,params:{climate:climateParams},terrainCoarse:{cell:ec.cell,max:ec.max,w:ec.gw,h:ec.gh,elev:await window.api.deflate(ec.data)}},
    hydro:window.AF.Hydro.toJSON(hydro)});
  section('inland'); $('climate-inspect').click();
  const riverPoint=river.pts[Math.floor(river.pts.length/2)];
  const rp=state.view.worldToScreen(...riverPoint), bounds=$('view').getBoundingClientRect();
  $('view').dispatchEvent(new PointerEvent('pointerdown',{button:0,clientX:bounds.left+rp.x,clientY:bounds.top+rp.y}));
  const peak=river.monthlyFlow.indexOf(Math.max(...river.monthlyFlow));
  check(!$('river-months').hidden,'График стока сохранённой реки '+JSON.stringify({
    point:riverPoint, chosen:window.AF.SeasonView.point, card:$('climate-inspection').textContent,
    visible:state.visibility.rivers, stale:state.doc.hydroStale, snow:!!state.doc.climate?.seasons?.snow,
    profile:state.doc.hydro?.rivers?.find(r=>r.id===river.id)?.monthlyFlow
  }));
  $('river-months').children[peak].click();
  check(+$('season-month').value===peak && $('climate-inspection').textContent.includes(river.monthlyFlow[peak].toFixed(1)+'%'),
    'Выбор половодья в годовом ходе реки');
  section('world');
  $('season-tilt').value='30'; $('season-tilt').dispatchEvent(new Event('change',{bubbles:true}));
  section('inland'); $('climate-inspect').click();
  $('view').dispatchEvent(new PointerEvent('pointerdown',{button:0,clientX:bounds.left+rp.x,clientY:bounds.top+rp.y}));
  check(state.doc.hydroStale && $('river-months').hidden && $('climate-inspection').textContent.includes('пересоберите'),
    'Изменение наклона помечает старый сток');
  act('undo');
  for (let n=0;n<80 && state.doc.hydroStale;n++) await wait(50);
  check(!$('river-months').hidden && state.doc.climate.seasons.tilt===23.5,'Отмена вернула ход реки');
  act('save');
  for (let n=0;n<200 && (state.dirty || $('busy').classList.contains('show'));n++) await wait(50);

  const w=6000, h=4000, cell=5, gw=w/cell, gh=h/cell;
  const mask=new Uint8Array(w*h), heights=new Uint8Array(gw*gh);
  for (let y=0; y<h; y++) {
    const coast = 1100 + Math.round(300*Math.sin(y/350));
    mask.fill(255, y*w+coast, y*w+4900);
  }
  for (let i=0; i<heights.length; i++) {
    const dx=(i%gw - 640)/48;
    heights[i]=40+Math.round(175*Math.exp(-dx*dx));
  }
  const key=Math.floor(1350/4)*Math.ceil(w/4)+Math.floor(2560/4);
  await open({app:'stilus',version:2,w,h,seed,palette,hydro:null,mask:await window.api.deflate(mask),
    biomePaint:[[key,3]], biomePaintLocked:true,
    world:{seed,params:{climate:{v:window.AF.Climate.VERSION,seasonVersion:window.AF.Climate.SEASON_VERSION,tilt:23.5}},
      terrainCoarse:{cell,max:1,w:gw,h:gh,elev:await window.api.deflate(heights)}}});
  const doc=state.doc, cl=doc.climate;
  section('air');
  check(cl?.seasons && cl.gw===gw && cl.gh===gh,'Большая климатическая сетка');
  const camera=[state.view.zoom,state.view.cx,state.view.cy].join();
  const history=state.undo.length, dirty=state.dirty;
  function select(id,val) {
    $(id).value=String(val);
    $(id).dispatchEvent(new Event('change',{bubbles:true}));
  }
  select('season-layer','temp');
  const screen=state.view.worldToScreen(2562,1352);
  const canvas=$('view'), rect=canvas.getBoundingClientRect();
  const click=new PointerEvent('pointerdown',{pointerId:1,button:0,clientX:rect.left+screen.x,clientY:rect.top+screen.y});
  canvas.dispatchEvent(click);
  const pos=state.view.screenToWorld(click.clientX-rect.left,click.clientY-rect.top);
  const x=Math.floor(pos.x/cell), y=Math.floor(pos.y/cell), i=y*gw+x;
  const times=[], frames=[];
  for (const field of ['temp','precip']) {
    select('season-layer',field);
    let january;
    for (const m of [-1,0,1,2,3,4,5,6,7,8,9,10,11]) {
      const start=performance.now();
      select('season-month',m);
      times.push(performance.now()-start);
      await frame(); await frame();
      frames.push(performance.now()-start);
      const overlay=window.AF.SeasonView.overlay;
      check(overlay.width===gw && overlay.height===gh,'Размер диагностического растра');
      const pixel=overlay.getContext('2d').getImageData(x,y,1,1).data;
      if (m===0) january=pixel.join(',');
      if (m===6 && field==='temp') check(pixel.join(',')!==january,'В январе и июле ожидается разная температура на карте');
      const value=window.AF.Climate.seasonalValue(cl,i,field,m);
      check($('biome-tip').textContent.includes(value.toFixed(1)), 'Подсказка выбранного периода');
      if (m>=0) check($('season-table').rows[m].cells[field==='temp'?1:2].textContent===value.toFixed(1),'Таблица выбранной точки');
    }
  }
  section('inland');
  for (const field of ['soil','pet']) {
    select('season-layer',field);
    for (const m of [-1,0,6]) {
      select('season-month',m);
      const tip=window.AF.SeasonView.tip(pos.x,pos.y);
      const expected=window.AF.Climate.seasonalValue(cl,i,field,m).toFixed(1);
      check(tip.includes(expected) && $('season-point').textContent.includes(expected), 'Норма почвы в точке');
      if (m>=0) check($('season-table').rows[m].cells[field==='soil'?1:2].textContent===expected,'Таблица почвы');
      check(window.AF.SeasonView.overlay.getContext('2d').getImageData(0,0,1,1).data[3]===0,'Почва на воде');
    }
  }
  select('season-layer','snow');
  for (const m of [0,3,6,-1]) {
    select('season-month',m);
    const expected=window.AF.Climate.seasonalValue(cl,i,'snow',m).toFixed(1);
    check($('season-point').textContent.includes(expected+' мм') && window.AF.SeasonView.tip(pos.x,pos.y).includes(expected+' мм'),
      'Месячный и годовой запас снега');
    if (m>=0) check($('season-table').rows[m].cells[2].textContent===window.AF.Climate.seasonalValue(cl,i,'melt',m).toFixed(1),'Таяние в таблице');
    check(window.AF.SeasonView.overlay.getContext('2d').getImageData(0,0,1,1).data[3]===0,'На воде нет наземного снега');
  }
  select('season-month',6);
  $('climate-inspect').click();
  canvas.dispatchEvent(new PointerEvent('pointerdown',click));
  check($('climate-inspection').textContent.includes('Влажность почвы') &&
    $('climate-inspection').textContent.includes(window.AF.Climate.seasonalValue(cl,i,'pet',6).toFixed(1)+' мм/мес'),
    'Испаряемость в инспекторе');
  check(doc.climate===cl && doc.biomePaint.size===1 && doc.biomePaint.get(key)===3 &&
    state.undo.length===history && state.dirty===dirty && [state.view.zoom,state.view.cx,state.view.cy].join()===camera,
    'Просмотр изменил документ или камеру');
  section('air');
  select('season-layer','temp'); select('season-month',6);
  window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
  check(!window.AF.SeasonView.overlay && $('season-chart').hidden, 'Esc закрывает сезонный просмотр');
  select('season-layer','temp');
  act('edit-biomes');
  check(!window.AF.SeasonView.overlay && $('climate-block').hidden, 'Переход из климата к биомам');
  act('edit-climate');
  check(!window.AF.SeasonView.overlay && !$('climate-block').hidden, 'Повторный вход в климат');
  section('air');
  select('season-layer','temp'); select('season-month',6);
  canvas.dispatchEvent(new PointerEvent('pointerdown',click));
  $('season-chart').scrollIntoView({block:'nearest'});
  times.sort((a,b)=>a-b); frames.sort((a,b)=>a-b);
  return { noClimate:true, legacyUpgradeUndo:true, soilLayers:true, soilInspector:true, snowLayer:true,
    riverPeakMonth:peak+1, riverPeakShare:river.monthlyFlow[peak],
    grid:[gw,gh], months:times.length, switchMedianMs:Math.round(times[times.length>>1]),
    switchMaxMs:Math.round(times.at(-1)), twoFramesMedianMs:Math.round(frames[frames.length>>1]),
    rasterBytes:gw*gh*4 };
})();
