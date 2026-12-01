(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const state = window.__stilus;
  const out = {};
  // панель не должна зависеть от стартового экрана
  document.getElementById('start-screen').hidden = true;
  // тест ждёт полный вид: прошлый прогон мог запомнить в настройках «Свою»
  // и скрытые категории символов (вид карты теперь переживает перезапуск)
  const modeSel = document.getElementById('map-mode');
  if (modeSel) {
    modeSel.value = 'physical';
    modeSel.dispatchEvent(new Event('change', { bubbles: true }));
  }
  state.hiddenGroups.length = 0;
  state.view.invalidateSprites();
  await wait(60);

  const panel = document.getElementById('visibility-panel');
  const toggle = document.getElementById('visibility-toggle');
  const row = (kind, key = '') => document.querySelector(
    `#visibility-list [data-vis-kind="${kind}"][data-vis-key="${key}"]`
  );

  // 1. кнопка в статусбаре и панель
  out.hasButton = !!toggle;
  toggle.click();
  await wait(30);
  out.opened = !panel.hidden && toggle.classList.contains('active');
  out.baseRows = ['land', 'water', 'rivers', 'marshes'].every((k) => !!row('base', k));
  out.specialRows = ['mountains', 'symbols', 'labels'].every((k) => !!row(k));
  out.rows = document.querySelectorAll('#visibility-list .vis-row').length;

  // 2. суша/вода/реки/болота переключаются и синхронны с документом
  row('base', 'water').click();
  await wait(30);
  out.waterOff = state.visibility.water === false && state.doc.visibility.water === false;
  out.waterRowOff = row('base', 'water').classList.contains('off');
  row('base', 'land').click();
  row('base', 'rivers').click();
  row('base', 'marshes').click();
  await wait(30);
  out.allBaseOff = !state.visibility.land && !state.visibility.water &&
    !state.visibility.rivers && !state.visibility.marshes;
  out.docBaseOff = !state.doc.visibility.land && !state.doc.visibility.rivers;

  // 3. категории символов по папкам ассетов
  const layer = state.mapLayers[0].id;
  const sprite = () => {
    const c = document.createElement('canvas');
    c.width = 4; c.height = 4;
    return c;
  };
  state.stamps.push(
    { id: 9001, name: 'tree', rel: 'trees/tree.png', img: sprite(), x: 100, y: 100, scale: 1, rot: 0, layer },
    { id: 9002, name: 'house', rel: 'towns/house.png', img: sprite(), x: 150, y: 100, scale: 1, rot: 0, layer }
  );
  state.view.invalidateSprites();
  row('symbols').click(); // перерисовать панель со свежими категориями — выключаем и включаем
  row('symbols').click();
  await wait(40);
  out.groups = document.querySelectorAll('#visibility-list [data-vis-kind="group"]').length;
  row('group', 'trees').click();
  await wait(30);
  out.treeHidden = state.hiddenGroups.includes('trees');
  out.treeRowOff = row('group', 'trees').classList.contains('off');
  out.townVisible = !state.hiddenGroups.includes('towns');

  // 4. «Символы» целиком прячет и категории
  row('symbols').click();
  await wait(30);
  out.symbolsOff = state.visibility.symbols === false;
  out.groupsGone = document.querySelectorAll('#visibility-list [data-vis-kind="group"]').length === 0;
  row('symbols').click();
  await wait(30);
  out.groupsBack = document.querySelectorAll('#visibility-list [data-vis-kind="group"]').length === 2;

  // 5. «Показать всё»
  document.getElementById('visibility-all').click();
  await wait(30);
  out.showAll = Object.values(state.visibility).every(Boolean) && state.hiddenGroups.length === 0;
  out.showAllRowsOn = document.querySelectorAll('#visibility-list .vis-row.off:not(:disabled)').length === 0;

  // 6. панель не модальная: Esc закрывает, буквы работают при открытой панели
  if (panel.hidden) toggle.click();
  await wait(20);
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', code: 'KeyE', bubbles: true, cancelable: true }));
  await wait(20);
  out.toolWhileOpen = state.tool;
  out.panelStillOpen = !panel.hidden;
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
  await wait(20);
  out.escClosed = panel.hidden && !state.visibilityOpen;

  // 7. прозрачность базовых слоёв в рендере: вода/суша реально исчезают
  const doc = new window.AF.MapDoc(48, 48, window.AF.PRESETS[0]);
  const canvas = document.createElement('canvas');
  canvas.width = 48; canvas.height = 48;
  const img = canvas.getContext('2d').createImageData(48, 48);
  const alpha = () => {
    img.data.fill(0);
    doc.renderInto(img, 48, 48, 0, 0, 1);
    return img.data[3];
  };
  doc.mask.fill(0); // всё вода
  doc.rebuildSdfAll();
  out.waterAlphaOn = alpha();
  doc.setVisibility({ water: false });
  out.waterAlphaOff = alpha();
  doc.mask.fill(255); // всё суша
  doc.rebuildSdfAll();
  doc.setVisibility({ water: true, land: false });
  out.landAlphaOff = alpha();
  doc.setVisibility({ land: true });
  out.landAlphaOn = alpha();

  return out;
})()
