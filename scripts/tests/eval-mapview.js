/**
 * Вид карты: список режимов и свои пресеты.
 *
 * Проверяет, что встроенный пресет ставит ожидаемые галочки, ручная правка
 * переводит список в «Свою», свой пресет создаётся из текущего вида, выбирается
 * из другого режима, переименовывается и удаляется, а список уезжает в
 * settings.json (запись отложена на 250 мс). Чужие пресеты не трогает:
 * создаёт свои с уникальным именем и убирает их в конце.
 *
 *   $env:STILUS_SHOT="shots/map-view.png"
 *   $env:STILUS_EVAL_FILE="scripts/tests/eval-mapview.js"
 *   npm start
 */
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const state = window.__stilus;
  const out = {};
  // панель не должна зависеть от стартового экрана
  document.getElementById('start-screen').hidden = true;

  const sel = document.getElementById('map-mode');
  const panel = document.getElementById('visibility-panel');
  const visToggle = document.getElementById('visibility-toggle');
  const dialog = document.getElementById('preset-dialog');
  const nameEl = document.getElementById('preset-name');
  const createBtn = document.getElementById('preset-create');
  const listEl = document.getElementById('preset-list');
  const row = (key) => document.querySelector(
    `#visibility-list [data-vis-kind="base"][data-vis-key="${key}"]`
  );

  out.hasSelect = !!sel;
  out.inStatusbar = !!(sel && sel.closest('.statusbar'));
  out.hasDialog = !!dialog;

  const choose = async (id) => {
    sel.value = id;
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    await wait(60);
  };
  const closeDialog = async () => {
    const btn = dialog.querySelector('[data-action="close-presets"]');
    if (btn) btn.click();
    await wait(40);
  };
  const openDialog = async (action) => {
    sel.value = action;
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    await wait(60);
  };

  // сколько пресетов было до теста — свои не должны пропасть
  const initialCount = state.viewPresets.length;
  const stamp = String(Date.now()).slice(-6);
  const nameA = 'Тест ' + stamp;
  const nameB = 'Тест ' + stamp + ' б';
  const nameC = 'Тест ' + stamp + ' в';

  // 1. прошлые прогоны могли сохранить другой вид — начинаем с «Физической»
  await choose('physical');
  out.defaultMode = state.viewMode;
  out.defaultOn = ['land', 'water', 'rivers', 'marshes', 'countries', 'climate', 'ice', 'symbols', 'labels']
    .every((k) => state.visibility[k] === true);
  out.politicsLabel = (() => {
    const o = [...sel.options].find((x) => x.value === 'political');
    return o ? o.textContent : '';
  })();

  // 2. политическая: биомы выключены, границы включены, документ синхронен
  await choose('political');
  out.political = state.viewMode === 'political' &&
    state.visibility.climate === false &&
    state.visibility.countries === true &&
    state.doc.visibility.climate === false;

  // 3. биомы: ни стран, ни символов, ни подписей
  await choose('biomes');
  out.biomes = state.viewMode === 'biomes' &&
    state.visibility.countries === false &&
    state.visibility.symbols === false &&
    state.visibility.labels === false &&
    state.visibility.climate === true;

  // 4. только суша: вода и реки прозрачны
  await choose('land');
  out.land = state.viewMode === 'land' &&
    state.visibility.land === true &&
    state.visibility.water === false &&
    state.visibility.rivers === false;

  // 5. ручная правка галочки → «Своя» появляется в списке и выбрана
  visToggle.click();
  await wait(40);
  out.panelOpen = !panel.hidden;
  row('water').click();
  await wait(60);
  out.custom = state.viewMode === 'custom';
  out.customOption = [...sel.options].some((o) => o.value === 'custom');
  out.customSelected = sel.value === 'custom';

  // 6. пресет возвращает всё и убирает «Свою» из списка
  await choose('physical');
  out.backToPreset = state.viewMode === 'physical' &&
    state.visibility.water === true &&
    ![...sel.options].some((o) => o.value === 'custom');

  // 7. пункт сохранения открывает окно; клавиши под ним не работают; Esc закрывает
  await openDialog('__save');
  out.dialogOpen = !dialog.hidden && state.presetOpen;
  out.saveOption = [...sel.options].some((o) => o.value === '__save');
  out.defaultPresetName = nameEl.value;
  const toolBefore = state.tool;
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', code: 'KeyB', bubbles: true, cancelable: true }));
  await wait(30);
  out.noToolInDialog = state.tool === toolBefore;
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
  await wait(40);
  out.dialogClosedByEsc = dialog.hidden && !state.presetOpen;

  // 8. свой пресет: «Биомы» → сохранить текущий вид
  await choose('biomes');
  await openDialog('__save');
  nameEl.value = nameA;
  createBtn.click();
  await wait(80);
  const mine = state.viewPresets.find((p) => p.name === nameA);
  out.created = !!mine && state.viewMode === mine.id;
  out.createdOption = !!mine && [...sel.options].some((o) => o.value === mine.id && o.textContent === nameA);
  out.createdHint = document.getElementById('preset-hint').textContent;
  await closeDialog();

  // 9. выбрать свой пресет из другого режима — флаги «Биомов» вернулись
  await choose('physical');
  await choose(mine.id);
  out.appliedUser = state.viewMode === mine.id &&
    state.visibility.symbols === false &&
    state.visibility.countries === false &&
    state.visibility.climate === true;

  // 10. обновление вида существующего пресета — через подтверждение
  await choose('political');
  await openDialog('__manage');
  listEl.querySelector(`[data-preset-upd="${mine.id}"]`).click();
  await wait(60);
  const confirm = document.getElementById('preset-confirm');
  const confirmOk = document.getElementById('preset-confirm-ok');
  out.confirmShown = !confirm.hidden && state.presetConfirmId === mine.id;
  out.confirmText = document.getElementById('preset-confirm-text').textContent;
  out.notYetUpdated = mine.visibility.climate === true; // в пресете ещё «Биомы»
  // Esc отменяет подтверждение, а не закрывает окно
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
  await wait(40);
  out.confirmEsc = confirm.hidden && !state.presetConfirmId && state.presetOpen;
  // ещё раз и подтверждаем
  listEl.querySelector(`[data-preset-upd="${mine.id}"]`).click();
  await wait(50);
  confirmOk.click();
  await wait(80);
  out.updated = mine.visibility.climate === false &&
    mine.visibility.symbols === true &&
    state.viewMode === mine.id;
  out.updatedHint = document.getElementById('preset-hint').textContent;
  out.updatedOption = [...sel.options].some((o) => o.value === mine.id && o.textContent === nameA);
  out.confirmHidden = confirm.hidden && !state.presetConfirmId;
  await closeDialog();

  // 11. переименование из окна «Мои пресеты…»
  await openDialog('__manage');
  out.manageOption = [...sel.options].some((o) => o.value === '__manage');
  const nameInput = listEl.querySelector(`[data-preset-id="${mine.id}"]`);
  nameInput.value = nameB;
  nameInput.dispatchEvent(new Event('change', { bubbles: true }));
  await wait(60);
  out.renamed = mine.name === nameB;
  out.renamedOption = [...sel.options].some((o) => o.value === mine.id && o.textContent === nameB);

  // 12. удаление: пункта нет, режим не остаётся удалённым
  listEl.querySelector(`[data-preset-del="${mine.id}"]`).click();
  await wait(80);
  out.deleted = !state.viewPresets.some((p) => p.id === mine.id);
  out.deletedOptionGone = ![...sel.options].some((o) => o.value === mine.id);
  out.deletedModeMoved = state.viewMode !== mine.id;
  await closeDialog();

  // 13. свой список сохраняется в настройках программы
  await openDialog('__save');
  nameEl.value = nameC;
  createBtn.click();
  await wait(600);
  const saved = await window.api.getMapView();
  out.savedPreset = !!saved && Array.isArray(saved.presets) &&
    saved.presets.some((p) => p.name === nameC) &&
    saved.presets.length === initialCount + 1;

  // убрать за собой: свой пресет, полный вид, закрыть окно
  const mineC = state.viewPresets.find((p) => p.name === nameC);
  if (mineC) listEl.querySelector(`[data-preset-del="${mineC.id}"]`).click();
  await wait(80);
  await closeDialog();
  await choose('physical');
  await wait(400);
  out.cleaned = state.viewPresets.length === initialCount;
  return out;
})()
