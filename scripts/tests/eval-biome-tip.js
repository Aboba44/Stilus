(async () => {
  const state = window.__stilus;
  const busy = () => document.getElementById('busy').classList.contains('show');
  async function until(test, message) {
    for (let i=0;i<1800;i++) {
      if (test()) return;
      await new Promise(resolve=>setTimeout(resolve,50));
    }
    throw Error(message);
  }
  const w = 1200, h = 800, seed = 4242;
  const world = await window.AF.WorldGen.generate({ w, h, seed, rivers: 0 });
  world.params.climate = { v: 2, equator: 0.5, heat: 0, wet: 1 };
  const file = { app: 'stilus', version: 2, w, h, seed, hydro: null, palette: state.palette,
    mask: await window.api.deflate(world.mask), world: { seed, params: world.params,
      terrainCoarse: { cell: 8, max: 1, elev: await window.api.deflate(new Uint8Array(w * h / 64).fill(40)) } } };
  const saved = await window.api.saveMap({ json: JSON.stringify(file) });
  if (!saved.ok) throw Error('Не удалось сохранить тестовую карту');
  const previous = state.doc;
  window.__stilusAction('open');
  await until(()=>state.doc!==previous && state.doc?.climate && !busy(),'Открытие контрольной карты');
  window.__stilusAction('edit-climate');
  const doc = state.doc, view = state.view;
  const canvas = document.getElementById('view');
  const rect = canvas.getBoundingClientRect();
  const fail = message => { throw Error(message); };
  const tip = document.getElementById('biome-tip');
  const field = id => document.getElementById(id);
  const change = node => node.dispatchEvent(new Event('change',{ bubbles:true }));
  if (doc.climate.seasons || field('season-enable').hidden) fail('Старая карта без сезонности');
  const oldVersion = doc.climate.version, oldRain = doc.climate.precip.slice();
  if (field('climate-upgrade').hidden) fail('Недоступно обновление старой карты');
  field('climate-upgrade').click();
  if (doc.climate.version !== window.AF.Climate.VERSION || doc.climate.seasons || !field('climate-upgrade').hidden)
    fail('Обновление годовой модели старой карты');
  window.__stilusAction('undo');
  if (doc.climate.version !== oldVersion || !oldRain.every((v,i)=>v===doc.climate.precip[i]))
    fail('Отмена обновления не вернула климат старой карты');
  field('season-enable').click();
  if (doc.climate.seasons?.tilt !== 23.5) fail('Включение сезонности');
  window.__stilusAction('undo');
  if (doc.climate.seasons || doc.world.params.climate.seasonVersion) fail('Отмена включения сезонности');
  await new Promise(resolve=>setTimeout(resolve,30));
  window.__stilusAction('redo');
  if (!doc.climate.seasons) fail('Повтор включения сезонности');
  field('season-tilt').value = '12'; change(field('season-tilt'));
  if (doc.climate.seasons.tilt !== 12) fail('Изменение наклона');
  window.__stilusAction('undo');
  if (doc.climate.seasons.tilt !== 23.5) fail('Отмена наклона');
  await new Promise(resolve=>setTimeout(resolve,30));
  const unchanged = doc.climate;
  const camera = [view.cx,view.cy,view.zoom].join();
  field('climate-toggle').click();
  document.querySelector('[data-climate-section="air"]').click();
  field('season-layer').value='precip'; change(field('season-layer'));
  const wx0 = Math.floor(doc.w*0.4)+3, wy0 = Math.floor(doc.h*0.3)+3;
  const sp = view.worldToScreen(wx0,wy0);
  const pick = {button:0,pointerId:1,clientX:rect.left+sp.x,clientY:rect.top+sp.y};
  const event = new PointerEvent('pointerdown',pick);
  const canvasRect = canvas.getBoundingClientRect();
  canvas.dispatchEvent(event);
  const pos=view.screenToWorld(event.clientX-canvasRect.left,event.clientY-canvasRect.top);
  const index=Math.floor(pos.y/unchanged.cell)*unchanged.gw+Math.floor(pos.x/unchanged.cell);
  for (const m of [0,6,11]) {
    field('season-month').value=String(m); change(field('season-month'));
    const t=window.AF.Climate.seasonalValue(unchanged,index,'temp',m).toFixed(1);
    const p=window.AF.Climate.seasonalValue(unchanged,index,'precip',m).toFixed(1);
    const row=field('season-table').rows[m];
    if (!row || row.cells[1].textContent!==t || row.cells[2].textContent!==p || !tip.textContent.includes(p+' мм/мес'))
      fail('График и точка карты, месяц '+m+': '+JSON.stringify({t,p,row:row?.textContent,tip:tip.textContent}));
  }
  if (doc.climate!==unchanged || camera!==[view.cx,view.cy,view.zoom].join() || doc.biomePaint.size) fail('Просмотр изменил карту');
  field('season-layer').value=''; change(field('season-layer'));
  const seen = new Set();
  for (let i = 0; i < doc.climate.biome.length && seen.size < 2; i++) {
    if (!doc.climate.land[i]) continue;
    const cl = doc.climate;
    const wx = (i % cl.gw + 0.5) * cl.cell;
    const wy = (Math.floor(i / cl.gw) + 0.5) * cl.cell;
    if (wx >= doc.w || wy >= doc.h || doc.mask[Math.floor(wy) * doc.w + Math.floor(wx)] < 128) continue;
    const name = cl.biomeLabels[doc.atlasBiomeAt(wx, wy)];
    if (seen.has(name)) continue;
    const p = view.worldToScreen(wx, wy);
    if (p.x < 2 || p.y < 2 || p.x >= rect.width - 2 || p.y >= rect.height - 2) continue;
    canvas.dispatchEvent(new PointerEvent('pointermove', { clientX: rect.left + p.x, clientY: rect.top + p.y }));
    if (tip.hidden || tip.textContent !== name) fail('Неверная подсказка биома: ' + name);
    canvas.dispatchEvent(new WheelEvent('wheel', { clientX: rect.left + p.x, clientY: rect.top + p.y, deltaY: -100, cancelable: true }));
    if (tip.hidden || tip.textContent !== name) fail('Биом под курсором изменился при зуме');
    seen.add(name);
  }
  if (seen.size < 2) fail('Не проверены два разных биома');
  canvas.dispatchEvent(new PointerEvent('pointerleave'));
  if (!tip.hidden) fail('Подсказка осталась за пределами холста');
  window.__stilusAction('edit-biomes');
  await new Promise(resolve => setTimeout(resolve, 50));
  const cl = doc.climate;
  let target;
  for (let i = 0; i < cl.land.length && !target; i++) {
    const x = (i % cl.gw + 0.5)*cl.cell, y = (Math.floor(i/cl.gw)+0.5)*cl.cell;
    const p = view.worldToScreen(x,y);
    if (cl.land[i] && doc.mask[y*doc.w+x] >= 128 && p.x > 30 && p.x < rect.width-30 &&
        p.y > 30 && p.y < rect.height-30) target = {x,y,p};
  }
  if (!target) fail('Нет участка для кисти');
  const {x,y,p} = target;
  const click = () => {
    for (const type of ['pointerdown','pointerup']) canvas.dispatchEvent(new PointerEvent(type,
      { pointerId: 1, button: 0, clientX: rect.left+p.x, clientY: rect.top+p.y }));
  };
  const before = doc.atlasBiomeAt(x,y), id = (before+1)%cl.biomeLabels.length;
  const biomeButton = document.querySelector('#biome-builtins [data-biome-id="' + id + '"]');
  if (!biomeButton || !biomeButton.querySelector('.biome-swatch')) fail('Нет биома с цветом в списке');
  biomeButton.click();
  if (biomeButton.getAttribute('aria-pressed') !== 'true') fail('Выбранный биом не отмечен');
  click();
  if (doc.atlasBiomeAt(x,y) !== id) fail('Кисть не назначила биом');
  const mode = document.getElementById('biome-mode');
  mode.value = 'pick';
  document.getElementById('biome-choice').value = String(before);
  click();
  if (+document.getElementById('biome-choice').value !== id || mode.value !== 'paint') fail('Пипетка');
  mode.value = 'restore';
  click();
  if (doc.atlasBiomeAt(x,y) !== before) fail('Возврат по климату');
  window.__stilusAction('undo');
  await new Promise(resolve => setTimeout(resolve, 30));
  if (doc.atlasBiomeAt(x,y) !== id) fail('Отмена возврата');
  window.__stilusAction('redo');
  await new Promise(resolve => setTimeout(resolve, 30));
  if (doc.atlasBiomeAt(x,y) !== before) fail('Повтор возврата');
  mode.value = 'paint';
  field('biome-create').click();
  field('biome-name').value = 'Серебряная тайга';
  field('biome-color').value = '#7144bb';
  field('biome-description').value = 'Хвойный лес на серебристой почве.';
  field('biome-temp-min').value = '0';
  field('biome-coldTemp-max').value = '15';
  field('biome-warmRain-min').value = '90';
  field('biome-minSoil-min').value = '15';
  field('biome-library-save').checked = true;
  field('biome-apply').click();
  const custom = Number(field('biome-choice').value);
  const customButton = document.querySelector('#biome-custom [data-biome-id="' + custom + '"]');
  if (!customButton || !customButton.textContent.includes('Серебряная тайга')) fail('Авторский биом отсутствует в отдельной группе');
  if (customButton.querySelector('.biome-swatch').style.backgroundColor !== 'rgb(113, 68, 187)') fail('Цвет авторского биома в списке');
  click();
  if (doc.atlasBiomeAt(x,y) !== custom || !tip.textContent.startsWith('Серебряная тайга') ||
      !/Условия подходят|нужно от/.test(tip.textContent)) fail('Имя и условия авторского биома на карте');
  const sample = () => {
    const img = new ImageData(1,1);
    doc.renderInto(img,1,1,x,y,1,1);
    return img.data.join(',');
  };
  const oldColor = sample();
  field('biome-properties').click();
  field('biome-color').value = '#dfa336';
  field('biome-apply').click();
  if (sample() === oldColor) fail('Цвет нарисованного участка не изменился');
  if (document.querySelector('#biome-custom [data-biome-id="' + custom + '"] .biome-swatch').style.backgroundColor !== 'rgb(223, 163, 54)') fail('Цвет в списке не обновился');
  window.__stilusAction('save');
  await until(()=>!state.dirty && !busy(),'Сохранение биома');
  window.__stilusAction('open');
  await until(()=>state.doc!==doc && !busy(),'Загрузка биома');
  if (state.doc===doc || state.doc.atlasBiomeAt(x,y)!==custom) fail('Повторное открытие ручного биома');
  const savedBiome = state.doc.customBiomes.get(custom);
  if (savedBiome?.description !== 'Хвойный лес на серебристой почве.' || savedBiome.color !== '#dfa336') fail('Свойства после открытия');
  if (savedBiome.conditions.warmRain.min !== 90 || savedBiome.conditions.minSoil.min !== 15 ||
      state.doc.climate?.seasons?.version !== window.AF.Climate.SEASON_VERSION) fail('Сезонные условия после открытия');
  window.__stilusAction('edit-biomes');
  mode.value = 'pick';
  const screen = state.view.worldToScreen(x,y);
  canvas.dispatchEvent(new PointerEvent('pointerdown', {button:0,clientX:rect.left+screen.x,clientY:rect.top+screen.y}));
  if (Number(field('biome-choice').value)!==custom || mode.value!=='paint') fail('Пипетка после открытия');
  field('biome-lock').click();
  if (field('biome-lock').getAttribute('aria-pressed') !== 'false') fail('Замок не открылся');
  const beforeLockSave = state.doc;
  window.__stilusAction('save');
  await until(()=>!state.dirty && !busy(),'Сохранение замка');
  window.__stilusAction('open');
  await until(()=>state.doc!==beforeLockSave && !busy(),'Загрузка состояния замка');
  if (state.doc === beforeLockSave || state.doc.biomePaintLocked !== false) fail('Открытый замок не сохранился');
  window.__stilusAction('new');
  const select = field('start-biome-options').querySelector('select');
  if (!select || select.value) fail('Библиотека при создании мира');
  select.value = 'patches';
  document.querySelector('#start-sizes [data-step="xs"]').click();
  field('layer-climate').checked = true;
  field('layer-climate').dispatchEvent(new Event('change',{bubbles:true}));
  field('seed-input').value = '4242';
  field('seed-input').dispatchEvent(new Event('change',{bubbles:true}));
  field('start-create').click();
  for (let i=0;i<1800 && (!state.doc.generatedBiomes || state.generating);i++)
    await new Promise(resolve=>setTimeout(resolve,50));
  let fresh = state.doc;
  const [generatedId, definition] = [...fresh.customBiomes][0];
  if (definition.color !== '#7144bb' || definition.conditions.temp.min !== 0) fail('Независимая копия из библиотеки');
  const patches = fresh.generatedBiomes.slice(), climate = fresh.climate;
  definition.generate = 'all';
  fresh.buildClimateColors();
  let full = 0, patch = 0;
  for (let i=0;i<patches.length;i++) {
    const suitable = climate.land[i] && climate.temp[i]>=0 &&
      window.AF.Climate.seasonalValue(climate,i,'coldTemp')<=15 && window.AF.Climate.seasonalValue(climate,i,'warmRain')>=90 &&
      window.AF.Climate.seasonalValue(climate,i,'minSoil')>=15;
    if (!!suitable !== (fresh.generatedBiomes[i]===generatedId) || (!suitable && patches[i])) fail('Диапазон генерации');
    if (suitable) full++;
    if (patches[i]) patch++;
  }
  definition.generate = 'patches'; fresh.buildClimateColors();
  if (!patch || full<=patch || !patches.every((v,i)=>v===fresh.generatedBiomes[i])) fail('Повторяемость пятен');
  window.__stilusAction('new');
  field('start-biome-options').querySelector('select').value = 'patches';
  field('seed-input').value = '4242'; change(field('seed-input'));
  field('start-create').click();
  await until(()=>state.doc!==fresh && state.doc.generatedBiomes && !state.generating && !busy(),'Второй мир с тем же seed');
  fresh = state.doc;
  if (!patches.every((v,i)=>v===fresh.generatedBiomes[i])) fail('Расположение сезонного биома в двух новых мирах');
  window.__stilusAction('save');
  for (let i=0;i<600 && field('busy').classList.contains('show');i++) await new Promise(resolve=>setTimeout(resolve,50));
  localStorage.removeItem('stilus.biome.' + definition.libraryId);
  window.__stilusAction('open');
  await until(()=>state.doc!==fresh && !busy(),'Загрузка нового мира');
  if (state.doc===fresh || !state.doc.generatedBiomes ||
      !patches.every((v,i)=>v===state.doc.generatedBiomes[i])) fail('Открытие размещённых биомов без библиотеки: ' +
        JSON.stringify({ replaced:state.doc!==fresh, size:state.doc.w, grid:state.doc.generatedBiomes?.length, expected:patches.length }));
  for (const key of ['temp','precip','coldTemp','warmRain']) {
    for (let i=0;i<climate.land.length;i+=199) {
      const expected=window.AF.Climate.seasonalValue(climate,i,key,6);
      if (expected!==window.AF.Climate.seasonalValue(state.doc.climate,i,key,6)) fail('Сезонность изменилась после открытия: '+key+' '+i);
    }
  }
  field('climate-toggle').click();
  document.querySelector('[data-climate-section="air"]').click();
  field('season-layer').value = 'precip'; change(field('season-layer'));
  field('season-month').value = '6'; change(field('season-month'));
  const spot = patches.findIndex(v=>v===generatedId);
  const center=state.view.worldToScreen((spot%climate.gw+0.5)*climate.cell,(Math.floor(spot/climate.gw)+0.5)*climate.cell);
  const box=canvas.getBoundingClientRect();
  canvas.dispatchEvent(new PointerEvent('pointerdown',{button:0,pointerId:1,clientX:box.left+center.x,clientY:box.top+center.y}));
  field('season-chart').scrollIntoView({block:'nearest'});
  return { biomes: [...seen], custom: savedBiome.name, lockSaved: true, patches: patch, all: full };
})();
