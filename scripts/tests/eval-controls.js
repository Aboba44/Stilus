/**
 * Управление шага 2: мышь, несколько клавиш на команду, сброс одной команды,
 * починенные «Высота» и «Страны».
 *
 * Проверяет окно «Настройки» и живые жесты: «+» добавляет комбинацию, не снимая
 * прежние; ↺ возвращает клавиши команды; Shift+G и C действительно переключают
 * инструменты; инверсия зума из настроек применяется к колесу; правая кнопка
 * панорамирует, когда включена; сброс раздела «Мышь и жесты» возвращает
 * умолчания.
 *
 *   $env:STILUS_SHOT="shots/eval-controls.png"
 *   $env:STILUS_EVAL_FILE="scripts/tests/eval-controls.js"
 *   $env:STILUS_USER_DATA="shots/controlstest/userdata"
 *   node scripts/launch.js
 */
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const state = window.__stilus;
  const H = window.AF.Hotkeys;
  const out = { fails: [] };
  const fail = (m) => out.fails.push(m);
  const eq = (a, b, what) => {
    if (a !== b) fail(`${what}: ожидалось ${JSON.stringify(b)}, получено ${JSON.stringify(a)}`);
  };
  const press = (key, code, opts = {}) => {
    window.dispatchEvent(new KeyboardEvent('keydown', {
      key, code, bubbles: true, cancelable: true, ...opts
    }));
  };

  document.getElementById('start-screen').hidden = true;
  const openBtn = document.querySelector('[data-action="open-settings"]');
  openBtn.click();
  await wait(150);

  // 1. блок мыши и кнопки строк клавиш
  out.controlRows = document.querySelectorAll('#controls-settings .controls-row').length;
  eq(out.controlRows, 5, 'строк в блоке «Мышь и жесты»');
  // строки перерисовываются после каждой записи — берём их заново
  const riverRow = () => document.querySelector('[data-hk-row="tool-river"]');
  out.hasAdd = !!(riverRow() && riverRow().querySelector('[data-hk-add]'));
  out.hasResetButton = !!(riverRow() && riverRow().querySelector('[data-hk-reset]'));
  if (!out.hasAdd || !out.hasResetButton) fail('у строки клавиш нет кнопок + и ↺');

  // 2. «+» добавляет клавишу, прежняя остаётся
  riverRow().querySelector('[data-hk-add]').click();
  await wait(60);
  press('x', 'KeyX');
  await wait(100);
  out.riverKeys = H.keysOf('tool-river');
  eq(out.riverKeys.length, 2, 'после «+» у реки две клавиши');
  if (!out.riverKeys.includes('R') || !out.riverKeys.includes('X')) {
    fail('добавление клавиши потеряло прежнюю: ' + out.riverKeys.join(','));
  }
  out.riverDisplay = riverRow().querySelector('[data-hk]').textContent.trim();
  if (!/R/.test(out.riverDisplay) || !/X/.test(out.riverDisplay)) {
    fail('в строке не видно обеих клавиш: ' + out.riverDisplay);
  }

  // 3. ↺ возвращает клавиши команды, файл очищается от отличия
  riverRow().querySelector('[data-hk-reset]').click();
  await wait(100);
  out.riverReset = H.keysOf('tool-river');
  eq(out.riverReset.join('+'), 'R', 'сброс одной команды');
  const saved = await window.api.getHotkeys();
  out.savedHotkeys = saved;
  if (saved && saved['tool-river']) fail('сброшенная команда осталась в файле');

  document.querySelector('#settings-modal [data-action="close-settings"]').click();
  await wait(60);

  // 4. Shift+G — высота, C — страны (раньше команды были мёртвыми)
  press('g', 'KeyG', { shiftKey: true });
  await wait(50);
  out.heightTool = state.tool;
  eq(out.heightTool, 'height', 'Shift+G выбирает высоту');
  press('c', 'KeyC');
  await wait(50);
  out.countryTool = state.tool;
  eq(out.countryTool, 'country', 'C выбирает страны');
  // простая G по-прежнему сетка
  const gridBefore = state.grid;
  press('g', 'KeyG');
  await wait(40);
  out.gridStillG = state.grid !== gridBefore;

  // 5. инверсия зума из настроек применяется к колесу
  openBtn.click();
  await wait(80);
  const rows = Array.from(document.querySelectorAll('#controls-settings .controls-row'));
  const invert = rows[0].querySelector('input[type="checkbox"]');
  invert.click();
  await wait(100);
  out.controlsSaved = await window.api.getControls();
  if (!out.controlsSaved || out.controlsSaved.invertZoom !== true) fail('инверсия не записалась в настройки');
  const canvas = document.getElementById('view');
  out.zoomBefore = state.view.zoom;
  canvas.dispatchEvent(new WheelEvent('wheel', {
    deltaY: -120, bubbles: true, cancelable: true
  }));
  await wait(60);
  out.zoomAfter = state.view.zoom;
  if (!(out.zoomAfter < out.zoomBefore)) fail('инвертированное колесо должно отдалять');

  // 6. правая кнопка панорамирует, когда включена
  const rightPan = rows[2].querySelector('input[type="checkbox"]');
  rightPan.click();
  await wait(80);
  const down = new PointerEvent('pointerdown', {
    button: 2, pointerId: 7, clientX: 300, clientY: 300, bubbles: true, cancelable: true
  });
  canvas.dispatchEvent(down);
  await wait(40);
  out.rightPanning = state.panning;
  if (!out.rightPanning) fail('правая кнопка не начала панораму');
  canvas.dispatchEvent(new PointerEvent('pointerup', {
    button: 2, pointerId: 7, clientX: 300, clientY: 300, bubbles: true, cancelable: true
  }));
  await wait(40);
  if (state.panning) fail('панорама не закончилась на pointerup');

  // 7. сброс раздела «Мышь и жесты» возвращает умолчания
  document.querySelector('#prefs-list [data-pref-reset="controls"]').click();
  await wait(200);
  eq(await window.api.getControls(), null, 'сброс мыши: ключ удалён');
  eq(state.controls.invertZoom, false, 'сброс мыши: инверсия');
  eq(state.controls.rightPan, false, 'сброс мыши: правая кнопка');
  const invertAfter = document.querySelector('#controls-settings .controls-row input[type="checkbox"]').checked;
  if (invertAfter) fail('галочка инверсии осталась после сброса');

  out.ok = out.fails.length === 0;
  return out;
})()
