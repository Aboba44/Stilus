/**
 * Выдвижное меню инструментов должно быть приклеено к правой панели:
 * правый край ящика заходит на 1 px в панель (без щели), верх совпадает
 * с низом кнопки-язычка, правые углы не скруглены.
 *
 *   $env:STILUS_SHOT="shots/tools-drawer.png"
 *   $env:STILUS_EVAL_FILE="scripts/tests/eval-tools-drawer.js"
 *   $env:STILUS_USER_DATA="shots/drawertest/userdata"
 *   node scripts/launch.js
 */
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { fails: [] };
  const fail = (m) => out.fails.push(m);
  const eq = (a, b, what) => {
    if (a !== b) fail(`${what}: ожидалось ${JSON.stringify(b)}, получено ${JSON.stringify(a)}`);
  };
  const rect = (node) => {
    if (!node) return null;
    const r = node.getBoundingClientRect();
    return {
      left: Math.round(r.left), right: Math.round(r.right),
      top: Math.round(r.top), bottom: Math.round(r.bottom),
      width: Math.round(r.width)
    };
  };

  document.getElementById('start-screen').hidden = true;
  await wait(80);
  document.getElementById('tools-toggle').click();
  await wait(500);

  const side = document.querySelector('.side');
  const drawer = document.getElementById('tools-drawer');
  const toggle = document.getElementById('tools-toggle');
  out.innerWidth = window.innerWidth;
  out.side = rect(side);
  out.drawer = rect(drawer);
  out.toggle = rect(toggle);

  if (!side || !drawer || !toggle) {
    fail('нет панели, ящика или язычка');
  } else {
    const gap = out.drawer.right - out.side.left;
    out.gap = gap;
    // ноль — вплотную, минус — щель; один пиксель — намеренный нахлёст
    if (gap < 0) fail('между ящиком и панелью щель: ' + gap + ' px');
    if (gap > 2) fail('ящик слишком глубоко заходит в панель: ' + gap + ' px');
    eq(out.drawer.top, out.toggle.bottom, 'верх ящика на уровне низа язычка');

    const style = getComputedStyle(drawer);
    out.radius = style.borderTopRightRadius;
    eq(style.borderTopRightRadius, '0px', 'правый верхний угол не скруглён');
    eq(style.borderBottomRightRadius, '0px', 'правый нижний угол не скруглён');
  }

  out.ok = out.fails.length === 0;
  return out;
})()
