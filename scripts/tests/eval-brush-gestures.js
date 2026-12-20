// Запуск через scripts/launch.js с STILUS_EVAL_FILE и отдельным STILUS_USER_DATA.
(async () => {
  const $ = s => document.querySelector(s);
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const check = (ok, message) => { if (!ok) throw Error(message); };
  for (let i = 0; i < 600 && !$('#start-sizes [data-step="xs"]'); i++) await wait(100);
  $('#start-sizes [data-step="xs"]').click();
  if (!$('#start-empty').checked) $('#start-empty').click();
  $('#start-create').click();
  const st = window.__stilus;
  for (let i = 0; i < 600 && (!st.hasMap || !$('#start-screen').hidden); i++) await wait(100);
  const canvas = $('#view'), menu = $('#brush-menu');
  const tool = id => $('[data-tool="' + id + '"]').click();
  const key = (type, code = 'KeyE', key = 'у', repeat = false) =>
    document.body.dispatchEvent(new KeyboardEvent(type, { code, key, repeat, bubbles: true }));
  const pointer = (type, x = 430, y = 320, button = 2, altKey = true) =>
    canvas.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 71, button,
      buttons: type === 'pointerdown' ? (button === 2 ? 2 : 1) : 0,
      pointerType: 'mouse', clientX: x, clientY: y, altKey }));
  const open = () => {
    pointer('pointerdown', 430, 320, 2, false);
    pointer('pointerup', 430, 320, 2, false);
    check(menu.open, 'Не открылось меню ' + st.tool);
    const r = menu.getBoundingClientRect();
    check(r.top >= 0 && r.bottom <= innerHeight && menu.scrollWidth <= menu.clientWidth + 1, 'Размер меню ' + st.tool);
  };
  const close = () => menu.querySelector('h3 button').click();
  const choose = label => {
    const button = [...menu.querySelectorAll('.btn')].find(b => b.textContent === label);
    check(button && !button.disabled, label);
    button.click();
  };
  const drag = (dx, dy, cancel = false) => {
    pointer('pointerdown');
    check(!menu.open, 'Alt открыл меню');
    pointer('pointermove', 430 + dx, 320 + dy);
    check(!$('#brush-feedback').hidden, 'Не видно значения');
    if (cancel) key('keydown', 'Escape', 'Escape');
    pointer('pointerup', 430 + dx, 320 + dy);
    check($('#brush-feedback').hidden, 'Значение осталось на экране');
  };
  tool('land');
  const start = st.undo.length, size = st.brush.size, soft = st.brush.soft;
  drag(32, 3);
  check(st.brush.size > size && st.brush.soft === soft, 'Размер');
  const next = st.brush.size;
  drag(3, 40);
  check(st.brush.soft < soft && st.brush.size === next, 'Мягкость');
  drag(-24, 2, true);
  check(st.brush.size === next, 'Отмена');
  open(); choose('Вода'); check(st.tool === 'water', 'Вода');
  open(); choose('Суша');
  key('keydown'); key('keydown', 'KeyE', 'у', true);
  check(st.tool === 'water', 'Временная вода');
  await wait(250); key('keyup');
  check(st.tool === 'land', 'Возврат на сушу');
  key('keydown'); key('keyup');
  check(st.tool === 'water', 'Короткое нажатие');
  tool('land');
  key('keydown'); window.dispatchEvent(new Event('blur'));
  check(st.tool === 'land', 'Потеря фокуса');
  const hotkeys = window.AF.Hotkeys;
  const saved = hotkeys.serialize();
  hotkeys.assign('tool-water', 'J');
  key('keydown'); key('keyup');
  check(st.tool === 'land', 'Старая клавиша не должна включать воду');
  key('keydown', 'KeyJ', 'j');
  check(st.tool === 'water', 'Новая клавиша воды');
  await wait(250); key('keyup', 'KeyJ', 'j');
  check(st.tool === 'land', 'Отпускание новой клавиши');
  hotkeys.apply(saved);
  const pan = [...document.querySelectorAll('#controls-settings label')]
    .find(label => label.textContent.includes('Панорама правой')).querySelector('input');
  pan.click();
  drag(15, 0, true);
  check(!st.panning && st.brush.size === next, 'Alt + ПКМ конфликтует со сдвигом');
  pan.click();
  tool('river'); open();
  const width = menu.querySelector('input[type=range]');
  width.value = '9'; width.dispatchEvent(new Event('input')); width.dispatchEvent(new Event('change'));
  check(st.waterWidth === 9 && $('#water-width').value === '9', 'Ширина');
  for (const box of menu.querySelectorAll('input[type=checkbox]')) box.click();
  check(st.waterSnap === $('#water-snap').checked && st.waterPhysics === $('#water-physics').checked, 'Параметры реки');
  choose('Ластик рек');
  check(st.tool === 'river-erase', 'Ластик');
  const diameter = st.riverEraseBrush.size;
  drag(40, 0);
  check(st.riverEraseBrush.size > diameter, 'Диаметр ластика');
  open(); choose('Рисовать реку');
  canvas.dispatchEvent(new WheelEvent('wheel', { ctrlKey: true, deltaY: -100 }));
  check(st.waterWidth > 9 && st.brush.size === next, 'Колесо реки');
  pointer('pointerdown', 430, 320, 0, false); pointer('pointerup', 430, 320, 0, false);
  open();
  check(st.waterDraw && !menu.querySelector('.brush-menu-actions'), 'Защита черновика');
  choose('Отменить черновик реки');
  check(!st.waterDraw, 'Отмена реки');
  tool('lake'); open(); choose('Закрасить сушей');
  check(st.tool === 'land', 'Озеро');
  tool('marsh'); open(); choose('Править болото');
  check(st.tool === 'select', 'Правка болота');
  tool('forest'); open(); close();
  $('[data-action="set-height-raise"]').click(); open(); choose('Опустить рельеф');
  check(!st.heightBrush.raise, 'Рельеф');
  check(st.undo.length === start, 'Меню изменило карту');
  tool('land');
  pointer('pointerdown', 430, 320, 0, false); pointer('pointerup', 430, 320, 0, false);
  key('keydown');
  pointer('pointerdown', 430, 320, 0, false); key('keyup');
  check(st.tool === 'water' && st.drawing, 'Клавиша прервала мазок');
  pointer('pointerup', 430, 320, 0, false);
  check(st.tool === 'land' && !st.drawing && st.undo.length === start + 2, 'Завершение мазка');
  tool('river'); open();
  return 'OK';
})()
