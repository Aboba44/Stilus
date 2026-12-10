/**
 * Инструменты раскрываются горизонтально под шапкой; вложенные списки — вниз.
 * Кнопка открытия находится в шапке сразу после «Проекта».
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
      width: Math.round(r.width), height: Math.round(r.height)
    };
  };

  document.querySelector('#start-sizes [data-step="xs"]').click();
  document.getElementById('start-create').click();
  for (let i = 0; i < 1200 && (!window.__stilus.hasMap || window.__stilus.generating || !document.getElementById('start-screen').hidden); i++) await wait(50);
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
    fail('нет панели, ящика или кнопки');
  } else {
    eq(toggle.previousElementSibling?.id, 'project-menu', 'кнопка сразу после Проекта');
    eq(toggle.parentElement?.id, 'topbar', 'кнопка в верхней панели');
    eq(out.drawer.top, rect(document.getElementById('topbar')).bottom, 'панель вплотную к шапке');
    eq(getComputedStyle(drawer).flexDirection, 'row', 'горизонтальное направление');
    const tools = [...drawer.children].map(rect);
    eq(new Set(tools.map(r => r.top)).size, 1, 'инструменты в один ряд');
    if (out.drawer.left < 0 || out.drawer.right > innerWidth) fail('панель вышла за окно');

  }

  const symbols = drawer.querySelector('[data-tool="stamp"]');
  const flyout = document.getElementById(symbols.getAttribute('aria-controls'));
  eq([...flyout.querySelectorAll('[data-tool]')].map(b=>b.dataset.tool).join(','), 'forest,city', 'инструменты символов');
  for (const child of flyout.querySelectorAll('[data-tool]')) {
    symbols.click();
    eq(symbols.getAttribute('aria-expanded'), 'true', 'раскрытие символов');
    child.click();
    eq(window.__stilus.tool, child.dataset.tool, 'выбор инструмента');
    eq(symbols.getAttribute('aria-expanded'), 'false', 'закрытие после выбора');
  }
  symbols.click();
  flyout.querySelector('[data-action="select-free-stamp"]').click();
  eq(window.__stilus.tool, 'stamp', 'выбор свободного символа');
  eq(symbols.getAttribute('aria-expanded'), 'false', 'закрытие после выбора символа');
  document.getElementById('browser-close').click();
  const utility = document.getElementById('utility-tool');
  const items = [...document.querySelectorAll('#utility-flyout [data-tool]')];
  eq(items.map(b => b.dataset.tool).join(','), 'pan,lasso,ruler', 'состав группы Инструменты');
  for (const item of items) {
    utility.click();
    eq(utility.getAttribute('aria-expanded'), 'true', 'открытие группы');
    item.click();
    eq(window.__stilus.tool, item.dataset.tool, 'выбор из группы');
    eq(utility.getAttribute('aria-expanded'), 'false', 'закрытие группы после выбора');
  }
  for (const button of [document.getElementById('land-tool'), document.getElementById('water-tool'), symbols, utility]) {
    const id = button.getAttribute('aria-controls');
    button.click();
    await wait(300);
    const menu = document.getElementById(button.getAttribute('aria-controls'));
    const r = rect(menu);
    if (r.top < rect(button).bottom || r.left < 0 || r.right > innerWidth) fail('неверное положение ' + id);
    if (!menu.contains(document.elementFromPoint(r.left + r.width / 2, r.top + 15))) fail('список перекрыт: ' + id);
    button.click();
  }
  toggle.click();
  await wait(400);
  eq(toggle.getAttribute('aria-expanded'), 'false', 'кнопка закрывает панель');
  eq(getComputedStyle(drawer).visibility, 'hidden', 'панель скрыта');
  toggle.click();
  await wait(400);
  const systems = document.getElementById('systems-toggle');
  const systemsDrawer = document.getElementById('systems-drawer');
  systems.click();
  await wait(400);
  eq(drawer.inert, true, 'панель карты закрыта');
  eq(systemsDrawer.inert, false, 'панель систем открыта');
  eq([...systemsDrawer.children].map(b => b.id).join(','), 'climate-tool,tectonics-tool', 'состав систем');
  document.getElementById('climate-tool').click();
  eq(window.__stilus.climatePanel, true, 'открытие климата');
  document.getElementById('climate-close').click();
  document.getElementById('tectonics-tool').click();
  eq(window.__stilus.tectonicsOverview, true, 'открытие обзора тектоники');
  document.getElementById('tectonics-overview-close').click();
  toggle.click();
  await wait(400);
  eq(systemsDrawer.inert, true, 'панель систем закрыта');
  eq(drawer.inert, false, 'возврат к карте');
  out.ok = out.fails.length === 0;
  return out;
})()
