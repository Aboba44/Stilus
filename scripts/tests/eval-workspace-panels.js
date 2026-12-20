// Два запуска на одном тестовом профиле: проверяем запись ширины и восстановление.
(async () => {
  const $ = id => document.getElementById(id);
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const fail = [];
  const check = (ok, label) => { if (!ok) fail.push(label); };
  const rect = node => node.getBoundingClientRect();
  const size = '#start-sizes [data-step="xs"]';
  for (let i = 0; i < 600 && !document.querySelector(size); i++) await wait(100);
  const st = window.__stilus;
  document.querySelector(size).click();
  if (!$('start-empty').checked) $('start-empty').click();
  $('start-create').click();
  for (let i = 0; i < 600 && (!st.hasMap || !$('start-screen').hidden); i++) await wait(100);
  await wait(350);
  const info = $('map-block'), toggle = $('map-info-toggle'), handle = $('panel-resizer');
  const side = $('side'), stage = $('stage'), canvas = $('view');
  const initial = side.offsetWidth;
  const camera = () => [st.view.cx, st.view.cy, st.view.zoom].join(',');
  const startCamera = camera();
  const max = Math.floor(side.parentElement.clientWidth * .45);
  const send = (type, x) => handle.dispatchEvent(new PointerEvent(type, {
    bubbles: true, pointerId: 42, clientX: x, clientY: 225, button: 0
  }));
  const drag = async (width, cancel = false) => {
    send('pointerdown', rect(side).left);
    send('pointermove', rect(side).right - width);
    await wait(100);
    send(cancel ? 'pointercancel' : 'pointerup', rect(side).right - width);
    await wait(150);
    check(st.view.vw === stage.clientWidth && rect(canvas).width === stage.clientWidth, 'холст ' + width);
    check(camera() === startCamera, 'камера ' + width);
  };
  check(stage.contains(info) && !side.querySelector('.panel-meta') && info.inert, 'сведения скрыты');
  toggle.click();
  await wait(300);
  check(!info.inert && rect(info).left - rect(stage).left === 8 && rect(info).top - rect(stage).top === 8, 'открытие');
  check($('meta-size').textContent === st.doc.w + ' × ' + st.doc.h, 'размер карты');
  check(info.scrollWidth <= info.clientWidth, 'ширина сведений');
  toggle.click();
  await wait(300);
  check(info.inert && getComputedStyle(info).visibility === 'hidden', 'сворачивание');
  $('tectonics-toggle').click();
  await drag(900);
  check(side.offsetWidth === max, 'максимум ' + side.offsetWidth);
  check(!$('tectonics-drawer').inert, 'закрытие меню при перетаскивании');
  const gap = rect(side).left - rect($('tectonics-drawer')).right;
  check(gap >= 7.9, 'отступ меню ' + gap);
  $('tectonics-toggle').click();
  await drag(10);
  check(side.offsetWidth === 220, 'минимум');
  await drag(300, true);
  check(side.offsetWidth === 220, 'отмена');
  handle.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
  await wait(150);
  const standard = side.offsetWidth;
  check((await window.api.getUi()).panelWidth == null, 'сброс');
  handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
  await wait(150);
  check(side.offsetWidth === standard + 10, 'клавиатура');
  await drag(324);
  check((await window.api.getUi()).panelWidth === 324, 'сохранение');
  document.querySelector('[data-tool="land"]').click();
  const open = () => canvas.dispatchEvent(new PointerEvent('pointerdown', {
    button: 2, buttons: 2, clientX: rect(stage).right - 1, clientY: rect(stage).bottom - 1, bubbles: true
  }));
  const menu = $('brush-menu');
  open();
  const animations = () => menu.getAnimations().map(a => [a.transitionProperty, a.effect.getTiming().duration]);
  const opening = animations();
  await wait(220);
  check(menu.open && rect(menu).right <= rect(side).left - 8, 'меню кисти');
  menu.querySelector('h3 button').click();
  const closing = animations();
  check(!menu.open && getComputedStyle(menu).pointerEvents === 'none', 'клики при закрытии');
  await wait(200);
  check(getComputedStyle(menu).display === 'none', 'конец анимации');
  open();
  menu.querySelector('h3 button').click();
  open();
  check(menu.open, 'быстрое повторное открытие');
  menu.querySelector('h3 button').click();
  toggle.click();
  await wait(300);
  return { fail, initial, standard, final: side.offsetWidth, max, opening, closing };
})()
