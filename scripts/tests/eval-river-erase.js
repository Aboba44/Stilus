/** Рисование кликами и ластик рек в Electron. Запуск с STILUS_TEST_DIR. */
(async () => {
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const byId = (id) => document.getElementById(id);
  const idle = async () => {
    const end = Date.now() + 30000;
    while (byId('busy').classList.contains('show') && Date.now() < end) await wait(50);
  };
  const st = window.__stilus;
  const fails = [];
  const check = (condition, message) => { if (!condition) fails.push(message); };

  for (let i = 0; i < 600 && !document.querySelector('#start-sizes [data-step="xs"]'); i++) await wait(100);
  document.querySelector('#start-sizes [data-step="xs"]').click();
  byId('start-create').click();
  for (let i = 0; i < 1800 && (!st.hasMap || st.generating || !byId('start-screen').hidden); i++) await wait(100);
  await idle();
  const doc = st.doc;
  const canvas = byId('view');
  const rect = canvas.getBoundingClientRect();
  const cx = Math.round(doc.w / 2), cy = Math.round(doc.h / 2);
  const send = (type, x, y) => {
    const p = st.view.worldToScreen(x, y);
    canvas.dispatchEvent(new PointerEvent(type, {
      bubbles: true, clientX: rect.left + p.x, clientY: rect.top + p.y,
      pointerId: 31, isPrimary: true, pointerType: 'mouse', button: 0,
      buttons: type === 'pointerup' || type === 'pointercancel' ? 0 : 1
    }));
  };
  const click = (x, y) => {
    send('pointerdown', x, y);
    send('pointerup', x, y);
  };
  const key = (name) => document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: name }));
  const tool = (name) => document.querySelector(`[data-tool="${name}"]`).click();
  const act = (name) => document.querySelector(`[data-action="${name}"]`).click();
  const hands = () => st.doc.hydro?.rivers.filter((r) => r.source === 'hand') || [];

  // Оба снимка должны относиться к готовым тайлам, включая кадр после requestFlush.
  const riverPixels = async () => {
    for (let i = 0; i < 300 && (st.rafId || st.pumpScheduled); i++)
      await new Promise(r => requestAnimationFrame(r));
    check(!st.rafId && !st.pumpScheduled, 'Отрисовка не завершилась');
    const p = st.view.worldToScreen(cx - 60, cy);
    const dpr = st.view.dpr;
    const width = Math.ceil(120 * st.view.zoom * dpr);
    return st.view.ctx.getImageData(Math.floor(p.x * dpr), Math.floor(p.y * dpr) - 2, width, 5).data;
  };

  // Сплошная суша исключает влияние берега на тест отрисовки. Масштаб — от генератора.
  doc.mask.fill(255);
  doc.rebuildSdfAll();
  doc.hydro.rivers = [];
  doc.hydro.nodes = [];
  doc.visibility.rivers = true;
  st.view.resetTiles();
  tool('pan');
  const landPixels = await riverPixels();
  tool('river');
  byId('water-snap').checked = false;
  byId('water-snap').dispatchEvent(new Event('change', { bubbles: true }));
  click(cx - 90, cy);
  click(cx - 40, cy + 20);
  key('Backspace');
  click(cx + 90, cy);
  check(hands().length === 0, 'Черновик преждевременно попал в гидросеть');
  check(!byId('water-finish').disabled && !byId('water-finish').hidden, 'Кнопка завершения недоступна');
  const menu = byId('brush-menu');
  const context = (name) => {
    canvas.dispatchEvent(new PointerEvent('pointerdown', {
      button: 2, buttons: 2, clientX: 400, clientY: 300, bubbles: true
    }));
    const button = [...menu.querySelectorAll('.btn')].find(b => b.textContent === name);
    if (!menu.open || !button || button.disabled) throw Error('Не удалось выбрать ' + name);
    button.click();
  };
  context('Завершить реку');
  check(hands().length === 1 && hands()[0].pts.length === 2, 'Два клика и Backspace должны дать две точки');
  tool('pan');
  check((await riverPixels()).some((v, i) => Math.abs(v - landPixels[i]) >= 12),
    'Готовая ручная река не видна на холсте после смены инструмента');
  const before = JSON.stringify(doc.hydro.rivers);

  byId('water-tool').click();
  check(byId('water-tool').getAttribute('aria-expanded') === 'true', 'Вылет «Вода» не открылся');
  tool('river');
  context('Ластик рек');
  check(!byId('river-erase-block').hidden, 'Размер кисти скрыт');
  const size = byId('river-erase-size');
  size.value = '28';
  size.dispatchEvent(new Event('input', { bubbles: true }));
  check(byId('river-erase-size-val').textContent === '28 px', 'Диаметр не обновился');

  const undo0 = st.undo.length;
  click(cx, cy - 90);
  send('pointerdown', cx, cy - 60);
  send('pointermove', cx, cy + 60);
  key('Escape');
  send('pointerup', cx, cy + 60);
  send('pointerdown', cx, cy);
  send('pointercancel', cx, cy);
  check(st.undo.length === undo0 && JSON.stringify(doc.hydro.rivers) === before, 'Промах или отмена изменили русло');
  const mask = doc.mask.slice();
  const height = doc.hydro.elevCoarse?.data?.slice();
  send('pointerdown', cx, cy - 65);
  send('pointerup', cx, cy + 65);
  const after = JSON.stringify(doc.hydro.rivers);
  check(st.undo.length === undo0 + 1, 'Один мазок должен дать один шаг отмены');
  check(hands().length === 2, 'Протяжка без событий движения не разрезала реку');
  const near = (actual, expected) => Math.abs(actual - expected) < 2;
  check(hands().some((r) => r.mouth.cut && near(r.pts.at(-1)[0], cx - 14)), 'Неверный верхний срез');
  check(hands().some((r) => r.headCut && near(r.pts[0][0], cx + 14)), 'Неверный нижний срез');
  check(mask.every((v, i) => doc.mask[i] === v), 'Кисть изменила маску суши');

  act('undo');
  await wait(200);
  check(JSON.stringify(st.doc.hydro.rivers) === before, 'Отмена не вернула целое русло');
  if (height) check(height.every((v, i) => st.doc.hydro.elevCoarse?.data[i] === v), 'Отмена потеряла поле высот');
  act('redo');
  await wait(200);
  check(JSON.stringify(st.doc.hydro.rivers) === after, 'Повтор не восстановил разрез');

  act('save');
  await wait(700);
  await idle();
  act('open');
  await wait(700);
  await idle();
  check(st.doc !== doc, 'Сохранённая карта не открылась');
  check(JSON.stringify(st.doc.hydro.rivers) === after, 'Срезы изменились после открытия');
  const segments = hands().length;
  tool('river');
  click(cx - 90, cy - 70);
  key('Escape');
  check(byId('water-finish').hidden && hands().length === segments, 'Esc не отменил черновик реки');
  click(cx - 90, cy - 70);
  click(cx + 90, cy - 70);
  key('Enter');
  check(hands().length === segments + 1, 'Enter не завершил реку');
  return { ok: fails.length === 0, segments, fails };
})()
