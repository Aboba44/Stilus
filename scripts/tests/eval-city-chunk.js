/** STILUS_TEST_DIR и STILUS_USER_DATA должны указывать на изолированные папки. */
(async () => {
  const st = window.__stilus, cp = window.AF.CityPreview, action = window.__stilusAction;
  const el = id => document.getElementById(id), idle = () => !el('busy').classList.contains('show');
  const assert = (ok, msg) => { if (!ok) throw Error(msg); };
  const tool = name => document.querySelector('[data-tool="' + name + '"]').click();
  const key = key => document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles:true, key, code:key }));
  const until = async (test, msg) => {
    const start = Date.now();
    while (!test() && Date.now() - start < 90000) {
      if (el('message-dialog').open) throw Error(msg + ' / ' + el('message-text').textContent);
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    assert(test(), msg);
  };
  const clickWorld = (x, y) => {
    const map = el('view'), box = map.getBoundingClientRect(), p = st.view.worldToScreen(x, y);
    for (const type of ['pointerdown', 'pointerup']) map.dispatchEvent(new PointerEvent(type, {
      bubbles:true, pointerId:1, pointerType:'mouse', button:0, clientX:box.left+p.x, clientY:box.top+p.y
    }));
  };
  const change = (id, v) => {
    el(id).value = String(v);
    el(id).dispatchEvent(new Event('change', { bubbles:true }));
  };
  document.querySelector('#start-aspects [data-aspect="1:1"]').click();
  document.querySelector('#start-sizes [data-step="xs"]').click();
  if (!el('start-empty').checked) el('start-empty').click();
  el('start-create').click();
  await until(() => st.hasMap && !st.generating && el('start-screen').hidden && idle(), 'Создание листа');
  const map = st.doc, c = 1024;
  assert(map.w > c+70 && map.h > c+70, 'Лист слишком мал для стыка четырёх чанков');
  map.mask.fill(255);
  map.rebuildSdfAll();
  map.setHydro({rivers:[{id:1, source:'hand', order:1, routeFinal:true,
    pts:[[c-34,c-100],[c+46,c+100]],w:[3,3]}], nodes:[], marshes:[], lakes:[]});
  if (!st.toolsOpen) el('tools-toggle').click();
  tool('city');
  change('city-form','old-town');
  change('city-seed',17);
  clickWorld(500,500);
  await until(() => st.citySite && !el('city-place').disabled, 'Первый город');
  el('city-place').click();
  const original = JSON.stringify(map.cities);
  assert(map.cities.length === 1 && st.dirty, 'Постановка на обычной карте');
  action('project-save');
  await until(() => st.chunkProject && st.doc !== map && idle(), 'Переход в чанки');
  const doc = st.doc;
  assert(!doc.mask && JSON.stringify(doc.cities) === original, 'Город потерялся при нарезке');
  assert(doc.dirtyCount === 0, 'Постановка испортила маску');
  tool('city');
  assert(st.tool === 'city' && !el('city-block').hidden, 'Город в чанках недоступен');
  change('city-size',128);
  change('city-form','market');
  change('city-seed',7);
  change('city-character','fortified');
  change('city-wall-material','stone');
  clickWorld(c,c);
  key('Escape');
  assert(!st.citySite && el('city-place').disabled && !st.dirty, 'Отмена расчёта');
  clickWorld(c,c);
  await until(() => st.citySite && !el('city-place').disabled, 'Предпросмотр в чанках');
  const draft=st.citySite;
  assert(Math.abs(draft.x-c)<1 && Math.abs(draft.y-c)<1 && draft.plan.bridge, 'План на стыке без переправы');
  const terrainA=cp.sampleSite(map,draft,draft.size), terrainB=cp.sampleSite(doc,draft,draft.size);
  for(const field of ['land','water','height']) assert(terrainA[field].every((v,k)=>v===terrainB[field][k]),field);
  const ref=cp.buildDistricts(terrainA,draft.form,draft.seed,draft.rotation,'fortified');
  ref.plan.walls.material='stone';
  ref.plan.houses=cp.housesAt(ref.lots,draft.density);
  ref.plan.yards=cp.housesAt(ref.lots,draft.density,'yard');
  assert(JSON.stringify(draft.plan)===JSON.stringify(ref.plan), 'План из воркера не совпал с обычной картой');
  el('city-place').click();
  const saved=JSON.stringify(doc.cities);
  assert(doc.cities.length===2 && doc.dirtyCount===0 && st.dirty, 'Постановка на границе');
  action('undo');
  await until(()=>doc.cities.length===1, 'Отмена постановки');
  action('redo');
  await until(()=>doc.cities.length===2, 'Повтор постановки');
  assert(saved===JSON.stringify(doc.cities), 'Повтор изменил план');
  const disk=async()=>JSON.parse((await window.api.openProject()).json).cities;
  assert(JSON.stringify(await disk())===original, 'До сохранения изменился файл');
  action('save');
  await until(()=>idle() && !st.dirty, 'Запись городов');
  assert(JSON.stringify(await disk())===saved, 'План не записан в index.json');
  const bad=await window.api.updateProjectMeta({ cities:[doc.cities[0],doc.cities[0]] });
  assert(!bad.ok && JSON.stringify(await disk())===saved, 'Повреждённый план попал в файл');
  action('project-open');
  await until(()=>st.doc!==doc && st.chunkProject && idle(), 'Повторное открытие');
  assert(JSON.stringify(st.doc.cities)===saved, 'Потеря геометрии после открытия');
  tool('select');
  clickWorld(c,c);
  assert(st.citySel===doc.cities[1].id && !el('city-selection-block').hidden, 'Выбор города');
  el('city-edit-open').click();
  assert(el('city-editor').open, 'Редактор на стыке');
  el('city-edit-cancel').click();
  assert(!st.dirty && JSON.stringify(st.doc.cities)===saved, 'Отмена редактора изменила карту');
  key('Delete');
  assert(st.doc.cities.length===1, 'Удаление города');
  action('undo');
  await until(()=>JSON.stringify(st.doc.cities)===saved, 'Отмена удаления');
  tool('land');
  assert(el('city-block').hidden && el('city-selection-block').hidden, 'Уход из раздела');
  action('export');
  await until(()=>idle() && el('status-dirty').textContent.includes('PNG'), 'Экспорт');
  const image=new Image(), root=st.chunkProject.path.replace(/project\.stilus[\\/]?$/i,'');
  image.src='file:///'+root.replaceAll('\\','/')+'export.png?'+Date.now();
  await image.decode();
  const canvas=document.createElement('canvas'), side=160, half=side/2, offset=c-half;
  canvas.width=canvas.height=side;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(image,-offset,-offset);
  const actual=ctx.getImageData(0,0,side,side).data;
  const base=ctx.createImageData(side,side);
  st.doc.renderInto(base,side,side,offset,offset,1,1);
  ctx.putImageData(base,0,0);
  const city=st.doc.cities[1];
  cp.drawPlan(ctx,city.plan,city.x-offset,city.y-offset,city.size);
  const expected=ctx.getImageData(0,0,side,side).data;
  let diff=0, max=0, changed=0;
  for(let i=0;i<actual.length;i++) {
    if(actual[i]!==expected[i]) {diff++; max=Math.max(max,Math.abs(actual[i]-expected[i]));}
    if(actual[i]!==base.data[i])changed++;
  }
  assert(changed>1000,'Город отсутствует в PNG');
  assert(!diff,'Расхождение на стыке с цельным рендером. Каналов '+diff+', максимум '+max);
  st.view.cx=c; st.view.cy=c; st.view.zoom=8;
  tool('select'); clickWorld(c,c);
  return {ok:true, streamed:!st.doc.mask, houses:city.plan.houses.length, diff, changed};
})()
