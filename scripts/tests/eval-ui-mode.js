/**
 * Интерфейс: простой/полный режим и масштаб.
 *
 * Простой режим прячет плиты, климат, горы и высоту, не даёт открыть их
 * клавишей, но карту и историю не трогает. Масштаб 125 % уменьшает CSS-ширину
 * окна (страница Electron зумится), 100 % возвращает. Сброс раздела — снова
 * полный набор и 100 %.
 *
 *   $env:STILUS_SHOT="shots/ui-mode.png"
 *   $env:STILUS_EVAL_FILE="scripts/tests/eval-ui-mode.js"
 *   $env:STILUS_USER_DATA="shots/uitest/userdata"
 *   node scripts/launch.js
 */
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const state = window.__stilus;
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
  const visible = (sel) => {
    const node = document.querySelector(sel);
    if (!node) return false;
    return getComputedStyle(node).display !== 'none';
  };

  document.getElementById('start-screen').hidden = true;
  document.querySelector('[data-action="open-settings"]').click();
  await wait(200);

  const host = document.getElementById('ui-settings');
  out.hasBlock = !!host;
  out.rows = host ? host.querySelectorAll('.ui-row').length : 0;
  eq(out.rows, 2, 'две строки: набор и масштаб');
  out.widthBefore = window.innerWidth;

  // 1. простой режим
  document.querySelector('[data-ui-mode="simple"]').click();
  await wait(250);
  eq(state.ui.mode, 'simple', 'режим в памяти');
  eq((await window.api.getUi()).mode, 'simple', 'режим в настройках');
  eq(document.body.classList.contains('simple-mode'), true, 'класс simple-mode');
  out.platesHidden = !visible('#plates-toggle');
  out.climateHidden = !visible('#climate-toggle');
  out.mountainsHidden = !visible('#mountains-toggle');
  out.heightHidden = !visible('#land-flyout');
  if (!out.platesHidden || !out.climateHidden || !out.mountainsHidden || !out.heightHidden) {
    fail('в простом режиме не все кнопки спрятаны');
  }

  // клавиша высоты не должна работать
  press('g', 'KeyG', { shiftKey: true });
  await wait(80);
  eq(state.tool, 'land', 'Shift+G в простом режиме не выбирает высоту');
  const platesBefore = state.showPlates;
  press('p', 'KeyP');
  await wait(80);
  eq(state.showPlates, platesBefore, 'P в простом режиме не включает плиты');

  // 2. обратно полный
  document.querySelector('[data-ui-mode="full"]').click();
  await wait(250);
  eq(document.body.classList.contains('simple-mode'), false, 'класс снят');
  out.platesBack = visible('#plates-toggle');
  out.heightBack = visible('#land-flyout');
  if (!out.platesBack || !out.heightBack) fail('полный режим не вернул кнопки');

  // 3. масштаб: 125 % уменьшает CSS-ширину, 100 % возвращает
  document.querySelector('[data-ui-scale="125"]').click();
  await wait(700);
  out.scale125 = state.ui.scale;
  out.width125 = window.innerWidth;
  eq(out.scale125, 125, 'масштаб в памяти');
  eq((await window.api.getUi()).scale, 125, 'масштаб в настройках');
  if (!(out.width125 < out.widthBefore)) fail('зум 125 % не уменьшил CSS-ширину');

  document.querySelector('[data-ui-scale="100"]').click();
  await wait(700);
  out.width100 = window.innerWidth;
  eq(out.width100, out.widthBefore, '100 % вернул ширину');

  // 4. сброс раздела «Интерфейс»
  document.querySelector('[data-ui-mode="simple"]').click();
  await wait(200);
  const reset = document.querySelector('#prefs-list [data-pref-reset="ui"]');
  out.hasReset = !!reset;
  if (reset) {
    reset.click();
    await wait(300);
  }
  eq(await window.api.getUi(), null, 'сброс удалил ключ');
  eq(state.ui.mode, 'full', 'сброс вернул полный режим');
  eq(state.ui.scale, 100, 'сброс вернул 100 %');
  eq(document.body.classList.contains('simple-mode'), false, 'класс снят после сброса');

  out.ok = out.fails.length === 0;
  return out;
})()
