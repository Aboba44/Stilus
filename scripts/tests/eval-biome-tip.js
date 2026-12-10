(async () => {
  const state = window.__stilus;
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
  for (let i = 0; i < 1200 && (state.doc === previous || !state.doc?.climate); i++)
    await new Promise(resolve => setTimeout(resolve, 50));
  window.__stilusAction('edit-climate');
  const doc = state.doc, view = state.view;
  const canvas = document.getElementById('view');
  const rect = canvas.getBoundingClientRect();
  const fail = message => { throw Error(message); };
  const tip = document.getElementById('biome-tip');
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
  const field = id => document.getElementById(id);
  field('biome-create').click();
  field('biome-name').value = 'Серебряная тайга';
  field('biome-color').value = '#7144bb';
  field('biome-description').value = 'Хвойный лес на серебристой почве.';
  field('biome-apply').click();
  const custom = Number(field('biome-choice').value);
  const customButton = document.querySelector('#biome-custom [data-biome-id="' + custom + '"]');
  if (!customButton || !customButton.textContent.includes('Серебряная тайга')) fail('Авторский биом отсутствует в отдельной группе');
  if (customButton.querySelector('.biome-swatch').style.backgroundColor !== 'rgb(113, 68, 187)') fail('Цвет авторского биома в списке');
  click();
  if (doc.atlasBiomeAt(x,y) !== custom || tip.textContent !== 'Серебряная тайга') fail('Имя авторского биома на карте');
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
  for (let i=0;i<300 && state.dirty;i++) await new Promise(resolve=>setTimeout(resolve,50));
  window.__stilusAction('open');
  for (let i=0;i<600 && state.doc===doc;i++) await new Promise(resolve=>setTimeout(resolve,50));
  if (state.doc===doc || state.doc.atlasBiomeAt(x,y)!==custom) fail('Повторное открытие ручного биома');
  const savedBiome = state.doc.customBiomes.get(custom);
  if (savedBiome?.description !== 'Хвойный лес на серебристой почве.' || savedBiome.color !== '#dfa336') fail('Свойства после открытия');
  window.__stilusAction('edit-biomes');
  mode.value = 'pick';
  const screen = state.view.worldToScreen(x,y);
  canvas.dispatchEvent(new PointerEvent('pointerdown', {button:0,clientX:rect.left+screen.x,clientY:rect.top+screen.y}));
  if (Number(field('biome-choice').value)!==custom || mode.value!=='paint') fail('Пипетка после открытия');
  field('biome-lock').click();
  if (field('biome-lock').getAttribute('aria-pressed') !== 'false') fail('Замок не открылся');
  const beforeLockSave = state.doc;
  window.__stilusAction('save');
  for (let i=0;i<300 && state.dirty;i++) await new Promise(resolve=>setTimeout(resolve,50));
  window.__stilusAction('open');
  for (let i=0;i<600 && state.doc===beforeLockSave;i++) await new Promise(resolve=>setTimeout(resolve,50));
  if (state.doc === beforeLockSave || state.doc.biomePaintLocked !== false) fail('Открытый замок не сохранился');
  return { biomes: [...seen], custom: savedBiome.name, lockSaved: true };
})();
