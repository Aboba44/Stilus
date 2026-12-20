/** Регрессия аудита интерфейса: история климата, подсказки, панели и размеры. */
(async () => {
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const $ = id => document.getElementById(id), st = window.__stilus;
  const out = { fails: [], checks: [] };
  const ok = (value, message) => { if (!value) out.fails.push(message); };
  const until = async (predicate, label) => {
    for (let i = 0; i < 1200; i++) {
      if (predicate()) return;
      await wait(50);
    }
    throw Error('Не дождались: ' + label);
  };
  const event = (node, type) => node.dispatchEvent(new Event(type, { bubbles: true }));
  const climateReady = () => until(() => !$('busy').classList.contains('show'), 'пересчёт климата');
  const action = async name => { window.__stilusAction(name); await wait(70); };
  const tool = name => (name === 'height' ? document.querySelector('[data-action="set-height-raise"]')
    : document.querySelector(`[data-tool="${name}"]`)).click();
  const same = (a, b) => a.length === b.length && a.every((value, i) => value === b[i]);

  document.querySelector('#start-sizes [data-step="xs"]').click();
  for (const id of ['layer-climate', 'layer-rivers']) {
    $(id).checked = true; event($(id), 'change');
  }
  $('seed-input').value = '4242'; event($('seed-input'), 'change');
  $('start-create').click();
  await until(() => st.hasMap && !st.generating && $('start-screen').hidden && st.doc?.climate,
    'создание карты с климатом');
  const doc = st.doc, panel = document.querySelector('.panel');
  const snapshot = () => ({
    params: JSON.stringify(doc.world.params.climate),
    temp: doc.climate.temp.slice(), biome: doc.climate.biome.slice(), precip: doc.climate.precip.slice(),
    strength: doc.climate.strength, equator: doc.climate.equator,
    paint: JSON.stringify([...doc.biomePaint])
  });
  const matches = snap => JSON.stringify(doc.world.params.climate) === snap.params &&
    same(doc.climate.temp, snap.temp) && same(doc.climate.biome, snap.biome) && same(doc.climate.precip, snap.precip) &&
    doc.climate.strength === snap.strength && doc.climate.equator === snap.equator &&
    JSON.stringify([...doc.biomePaint]) === snap.paint;
  const change = (id, value) => { $(id).value = String(value); event($(id), 'input'); };

  const section = name => {
    $('climate-toggle').click();
    const menu = $('climate-drawer');
    ok(!menu.inert && $('land-flyout').inert && $('water-flyout').inert && $('tools-drawer').inert, 'Открыто только меню климата');
    const button = menu.querySelector('[data-climate-section="' + name + '"]');
    const rect = button.getBoundingClientRect();
    ok(rect.left >= 0 && rect.right <= innerWidth && button.scrollWidth <= button.clientWidth + 1, 'Размещение кнопки ' + name);
    button.click();
    ok(menu.inert && button.getAttribute('aria-pressed') === 'true', 'Выбран раздел ' + name);
  };
  $('water-tool').click();
  section('world');
  if (!doc.climate.seasons) $('season-enable').click();
  const available = () => [...$('season-layer').options].filter(o => !o.disabled).map(o => o.value).join(',');
  section('air');
  ok(available() === ',temp,precip,wind', 'Карты атмосферы');
  $('season-month').value = '6'; event($('season-month'), 'change');
  $('season-layer').value = 'wind'; event($('season-layer'), 'change');
  ok(window.AF.SeasonView.inspection?.wind, 'Стрелки ветра');
  section('currents');
  ok(available() === ',sst' && !$('ocean-legend').hidden && $('season-month').value === '6', 'Атлас течений в июле');
  section('inland');
  ok(available() === ',soil,pet,snow' && $('season-month').value === '6', 'Карты воды на суше в июле');
  section('biomes');
  ok($('status-tool').textContent === 'Биомы', 'В статусе не выбраны биомы');
  ok($('status-hint').textContent.includes('рисовать биом'), 'Подсказка биомов осталась от суши');
  $('biome-restore').click();
  ok($('status-hint').textContent.includes('вернуть биом по климату'), 'Подсказка возврата биомов');
  $('biome-restore').click();
  panel.scrollTop = panel.scrollHeight;
  ok(panel.scrollTop > 0, 'Тестовая панель биомов не прокручивается');
  await action('edit-climate');
  ok(panel.scrollTop === 0, 'Климат унаследовал прокрутку биомов');
  ok($('status-tool').textContent === 'Параметры мира' && $('draw-method-toggle').disabled,
    'Статус и способы рисования не переключились на климат');
  ok($('status-hint').textContent.startsWith('Климат:'), 'Подсказка климата осталась от суши');
  $('climate-close').click();
  ok($('status-hint').textContent.includes('ЛКМ — суша'), 'После закрытия не вернулась подсказка суши');
  out.checks.push('контекстные подсказки и прокрутка разделов');

  await action('edit-climate');
  const generated = snapshot(), count = st.undo.length;
  const originalSeed = doc.climate.seed;
  change('climate-heat', 1); event($('climate-heat'), 'change');
  await climateReady();
  change('climate-heat', 0); event($('climate-heat'), 'change');
  await climateReady();
  ok(originalSeed === doc.world.seed && originalSeed === doc.climate.seed, 'При пересчёте сменился seed климата');
  ok(same(generated.precip, doc.climate.precip) && same(generated.biome, doc.climate.biome) &&
    same(generated.temp, doc.climate.temp), 'Ползунок туда и обратно изменил осадки, температуру или биомы');
  out.checks.push('возврат ползунка точно воспроизводит климат генератора');
  const countAfterRoundtrip = st.undo.length;
  const before = snapshot();
  for (const value of [2, 4, 6]) change('climate-heat', value);
  event($('climate-heat'), 'change');
  await climateReady();
  const after = snapshot();
  ok(st.undo.length === countAfterRoundtrip + 1 && countAfterRoundtrip === count + 2, 'Один жест температуры создал не один шаг истории');
  ok(doc.world.params.climate.heat === 6 && !same(doc.climate.temp, before.temp), 'Температура не пересчиталась');
  await action('undo');
  ok(matches(before) && $('climate-heat').value === '0', 'Отмена температуры не вернула поля и ползунок');
  await action('redo');
  ok(matches(after) && $('climate-heat').value === '6', 'Повтор температуры не вернул поля и ползунок');
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', code: 'KeyZ', ctrlKey: true, bubbles: true }));
  await wait(70); ok(matches(before), 'Ctrl+Z не отменил климат');
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'y', code: 'KeyY', ctrlKey: true, bubbles: true }));
  await wait(70); ok(matches(after), 'Ctrl+Y не повторил климат');
  out.checks.push('отмена и повтор температуры с точным возвратом полей');

  const colorBefore = snapshot(), fields = doc.climate.temp, colorCount = st.undo.length;
  for (const value of [25, 20, 10]) change('climate-strength', value);
  event($('climate-strength'), 'change');
  const colorAfter = snapshot();
  ok(st.undo.length === colorCount + 1, 'Один жест силы цвета создал не один шаг истории');
  ok(doc.climate.temp === fields && doc.climate.strength === 0.1, 'Сила цвета изменила физические поля');
  await action('undo'); ok(matches(colorBefore), 'Отмена силы цвета');
  await action('redo'); ok(matches(colorAfter), 'Повтор силы цвета');
  out.checks.push('сила цвета: один шаг истории без пересчёта температуры');

  for (const [id, value] of [['climate-equator', 35], ['climate-band', 150], ['climate-wet', 120]]) {
    const old = snapshot(), n = st.undo.length;
    change(id, value); event($(id), 'change');
    await climateReady();
    const next = snapshot();
    ok(st.undo.length === n + 1, 'Нет шага истории: ' + id);
    await action('undo'); ok(matches(old), 'Нет точной отмены: ' + id);
    await action('redo'); ok(matches(next), 'Нет точного повтора: ' + id);
  }
  out.checks.push('история экватора, ширины пояса и влажности');

  const canvas = $('view'), rect = canvas.getBoundingClientRect();
  const send = (type, x, y) => {
    const p = st.view.worldToScreen(x, y);
    canvas.dispatchEvent(new PointerEvent(type, { clientX: rect.left + p.x,
      clientY: rect.top + p.y, pointerId: 61, pointerType: 'mouse',
      button: 0, buttons: type === 'pointerup' ? 0 : 1, bubbles: true }));
  };
  const dragBefore = snapshot(), y = doc.equatorAt() * doc.h;
  send('pointerdown', doc.w / 2, y);
  send('pointermove', doc.w / 2, y + 60);
  send('pointerup', doc.w / 2, y + 60);
  await climateReady();
  const dragAfter = snapshot();
  ok(dragAfter.equator !== dragBefore.equator, 'Экватор не переместился');
  await action('undo'); ok(matches(dragBefore), 'Отмена перетаскивания экватора');
  await action('redo'); ok(matches(dragAfter), 'Повтор перетаскивания экватора');
  out.checks.push('история перетаскивания экватора на карте');

  // Ручной биом — отдельная фикстура: смена климата не меняет его определение.
  doc.customBiomes.set(65536, { name: 'Проверочный биом', color: '#ba7435', description: 'Тест' });
  doc.biomePaint.set(0, 65536);
  const locked = snapshot();
  change('climate-heat', 5); event($('climate-heat'), 'change');
  await climateReady();
  ok(doc.biomePaint.get(0) === 65536, 'Закрытый замок не защитил биом');
  await action('undo'); ok(matches(locked), 'Отмена с закрытым замком');
  $('biome-lock').click();
  const unlocked = snapshot(), unlockedCount = st.undo.length;
  change('climate-heat', 4); event($('climate-heat'), 'change');
  await climateReady();
  const cleared = snapshot();
  ok(doc.biomePaint.size === 0 && st.undo.length === unlockedCount + 1, 'Сброс биомов отделён от шага климата');
  await action('undo'); ok(matches(unlocked), 'Одна отмена не вернула климат вместе с ручным биомом');
  await action('redo'); ok(matches(cleared), 'Повтор климата не повторил сброс биомов');
  ok(doc.customBiomes.get(65536)?.name === 'Проверочный биом', 'Удалилось определение авторского биома');
  out.checks.push('ручные биомы: закрытый замок и атомарная отмена сброса');

  const river = doc.hydro.rivers[0];
  if (river) { river.source = 'hand'; river.name = 'Проверочная ручная река'; }
  const hydroBefore = JSON.stringify(window.AF.Hydro.toJSON(doc.hydro)), coarseBefore = doc.hydro.elevCoarse.data.slice();
  const climateBeforeRebuild = snapshot(), rebuildCount = st.undo.length;
  $('climate-apply').click();
  await until(() => st.undo.length === rebuildCount + 1 && !$('busy').classList.contains('show'), 'пересборка климата и рек');
  const hydroAfter = JSON.stringify(window.AF.Hydro.toJSON(doc.hydro)), coarseAfter = doc.hydro.elevCoarse.data.slice();
  const climateAfterRebuild = snapshot();
  ok(same(coarseBefore, coarseAfter) && doc.hydro.climate === doc.climate &&
    same(climateBeforeRebuild.precip, doc.climate.precip), 'Пересборка рек подменила климат или его рельеф');
  ok(!river || doc.hydro.rivers.some(r => r.name === river.name && r.source === 'hand'), 'Пересборка потеряла ручную реку');
  await action('undo');
  ok(matches(climateBeforeRebuild) && JSON.stringify(window.AF.Hydro.toJSON(doc.hydro)) === hydroBefore &&
    same(doc.hydro.elevCoarse.data, coarseBefore), 'Отмена пересборки не вернула климат, реки и высоты');
  await action('redo');
  ok(matches(climateAfterRebuild) && JSON.stringify(window.AF.Hydro.toJSON(doc.hydro)) === hydroAfter &&
    same(doc.hydro.elevCoarse.data, coarseAfter), 'Повтор пересборки не вернул климат, реки и высоты');
  out.checks.push('атомарная история пересборки климата и рек');

  for (const [name, id, label] of [['land', 'brush-size', 'size-val'], ['lake', 'lake-size', 'lake-size-val'],
    ['height', 'height-size', 'height-size-val']]) {
    tool(name); change(id, 100);
    ok($(label).textContent === '100 px', 'Неединообразные единицы кисти: ' + name);
    ok(getComputedStyle($(label).parentElement).display === 'flex', 'Неединообразная строка размера: ' + name);
  }
  await action('edit-biomes'); change('biome-diameter', 100);
  ok($('biome-size').textContent === '100 px' &&
    getComputedStyle($('biome-size').parentElement).display === 'flex', 'Оформление размера кисти биомов');
  const label = $('biome-size').closest('label');
  ok(label.classList.contains('field') && label.firstElementChild.contains($('biome-size')),
    'Размер биомов не использует общую структуру поля');
  panel.scrollTop = panel.scrollHeight;
  const scroll = panel.scrollTop;
  $('biome-restore').click();
  ok(panel.scrollTop === scroll, 'Смена режима внутри биомов сбросила прокрутку');
  tool('country'); ok(panel.scrollTop === 0, 'Смена инструмента не сбросила прокрутку');
  ok($('utility-tool').querySelector('[data-i18n]').textContent === 'Навигация', 'Вложенные Инструменты не переименованы');
  ok(document.querySelector('[data-tool="lasso"] span').textContent === 'Выделение', 'Выделение по-прежнему называется Лассо');
  tool('lasso'); ok($('status-tool').textContent === 'Выделение области', 'Название выделения в статусе');
  ok(document.querySelector('[data-draw-method="lasso"]').getAttribute('aria-label') === 'Лассо', 'Переименован способ рисования');
  out.checks.push('общие размеры кистей, названия и прокрутка при смене инструмента');

  await action('edit-biomes');
  panel.scrollTop = panel.scrollHeight;
  out.ok = out.fails.length === 0;
  return out;
})()
