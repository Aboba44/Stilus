(async () => {
  const $ = s => document.querySelector(s);
  const check = (ok, what) => { if (!ok) throw Error(what); };
  $('#start-sizes [data-step="xs"]').click();
  if (!$('#start-empty').checked) $('#start-empty').click();
  $('#start-create').click();
  for (let i = 0; i < 300 && $('#draw-method-toggle').disabled; i++)
    await new Promise(r => setTimeout(r, 100));
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  const canvas = $('#view'), menu = $('#brush-menu');
  const history = $('#meta-history').textContent;
  const down = (target, button, x, y) => target.dispatchEvent(new PointerEvent('pointerdown',
    { bubbles: true, cancelable: true, button, clientX: x, clientY: y }));
  const open = (x, y) => {
    down(canvas, 2, x, y);
    check(menu.open, 'ПКМ ' + x + ' ' + $('#status-hint').textContent);
    const b = menu.getBoundingClientRect();
    check(b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight, 'Границы');
  };
  $('[data-tool="land"]').click();
  open(innerWidth - 3, innerHeight - 3);
  const fields = menu.querySelectorAll('input');
  check(fields.length === 3, 'Параметры');
  ['size','strength','soft'].forEach((name, i) => {
    fields[i].value = [144,52,31][i];
    fields[i].dispatchEvent(new Event('input'));
    check($('#brush-' + name).value === fields[i].value, name);
  });
  fields[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  check(!menu.open, 'Esc');
  $('[data-tool="water"]').click();
  open(2, 2);
  check(menu.querySelector('input').value === '144', 'Вода');
  const outside = document.elementFromPoint(500, 500);
  check(outside === menu, 'Фон меню перехватывает нажатие на карту');
  const buttons = menu.querySelectorAll('button');
  buttons[0].focus();
  buttons[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true }));
  check(document.activeElement === menu.querySelectorAll('input')[2], 'Фокус остаётся в меню');
  down(outside, 0, 500, 500);
  check(!menu.open, 'Снаружи');
  open(440, 300);
  down(menu, 2, 440, 300);
  check(!menu.open, 'Повторный ПКМ');
  for (const i of [1,2,0]) {
    open(440, 300);
    menu.querySelectorAll('.brush-menu-methods button')[i].click();
    check(!menu.open && document.querySelectorAll('[data-draw-method]')[i].getAttribute('aria-pressed') === 'true', 'Способ ' + i);
  }
  $('[data-tool="pan"]').click();
  down(canvas, 2, 440, 300);
  check(!menu.open, 'Сдвиг');
  canvas.dispatchEvent(new PointerEvent('pointerup', { button: 2, clientX: 440, clientY: 300 }));
  $('[data-tool="land"]').click();
  const pan = [...document.querySelectorAll('#controls-settings label')]
    .find(label => label.textContent.includes('Панорама правой')).querySelector('input');
  pan.click();
  down(canvas, 2, 440, 300);
  check(!menu.open && canvas.closest('.panning'), 'Сдвиг правой кнопкой');
  canvas.dispatchEvent(new PointerEvent('pointerup', { button: 2, clientX: 440, clientY: 300 }));
  pan.click();
  check($('#meta-history').textContent === history, 'История');
  $('#brush-size').value = '168';
  $('#brush-size').dispatchEvent(new Event('input'));
  open(440, 300);
  check(menu.querySelector('input').value === '168', 'Из панели в меню');
  return 'OK';
})()
