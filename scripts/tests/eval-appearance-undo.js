/**
 * Сброс оформления карты попадает в историю: Ctrl+Z возвращает палитру,
 * Ctrl+Y — снова сбрасывает.
 *
 *   $env:STILUS_SHOT="shots/appearance-undo.png"
 *   $env:STILUS_EVAL_FILE="scripts/tests/eval-appearance-undo.js"
 *   $env:STILUS_USER_DATA="shots/appearanceundo/userdata"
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
  const hex = (rgb) => '#' + rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

  document.getElementById('start-screen').hidden = true;
  document.querySelector('[data-action="open-customize"]').click();
  await wait(300);

  const landInput = document.querySelector('[data-map-color="land"]');
  landInput.value = '#112233';
  landInput.dispatchEvent(new Event('input', { bubbles: true }));
  await wait(200);
  eq(state.palette.land, '#112233', 'палитра после правки');
  eq(hex(state.doc.colors.landMid), '#112233', 'документ после правки');
  const defaultLand = '#d9c9a2';

  document.querySelector('[data-cust-reset="map"]').click();
  await wait(250);
  eq(state.palette.land, defaultLand, 'после сброса палитра по умолчанию');

  // ателье модальное и глушит клавиши карты — закрываем перед отменой
  document.querySelector('#customize-modal [data-action="close-customize"]').click();
  await wait(120);

  press('z', 'KeyZ', { ctrlKey: true });
  await wait(200);
  eq(state.palette.land, '#112233', 'Ctrl+Z вернул палитру');
  eq(hex(state.doc.colors.landMid), '#112233', 'Ctrl+Z вернул документ');

  press('y', 'KeyY', { ctrlKey: true });
  await wait(200);
  eq(state.palette.land, defaultLand, 'Ctrl+Y снова сбросил');

  out.ok = out.fails.length === 0;
  return out;
})()
