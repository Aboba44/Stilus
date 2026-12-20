// Проверка в Electron с отдельным STILUS_USER_DATA и STILUS_SHOT.
(async () => {
  const $ = id => document.getElementById(id);
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const rect = node => node.getBoundingClientRect();
  const fails = [];
  const check = (ok, message) => { if (!ok) fails.push(innerWidth + ': ' + message); };
  const canvas = $('view');
  const stage = $('stage');
  const measure = (menu, toggle) => {
    const r = rect(menu), c = rect(stage);
    const gaps = [r.left - c.left, r.top - c.top, c.right - r.right, c.bottom - r.bottom];
    check(r.width > 0 && r.height > 0 && Math.min(...gaps) >= 7.9,
      menu.id + ' отступы ' + gaps.map(x => x.toFixed(1)));
    if (toggle) {
      const expected = Math.max(c.left + 8, Math.min(rect(toggle).left, c.right - 8 - r.width));
      check(Math.abs(expected - r.left) < 0.1, menu.id + ' привязка');
    }
    check(menu.scrollWidth <= menu.clientWidth + 1, menu.id + ' не хватает ширины');
  };
  const zoom = async value => { await window.api.setZoom(value); await wait(350); };
  const size = '#start-sizes [data-step="xs"]';
  for (let i = 0; i < 600 && !document.querySelector(size); i++) await wait(100);
  document.querySelector(size).click();
  if (!$('start-empty').checked) $('start-empty').click();
  $('start-create').click();
  for (let i = 0; i < 600 && (!window.__stilus.hasMap || !$('start-screen').hidden); i++) await wait(100);
  document.querySelector('[data-tool="land"]').click();
  const tectonics = $('tectonics-toggle'), drawer = $('tectonics-drawer');
  tectonics.click();
  for (const scale of [1, 1.25, 1.5, 0.8, 1]) {
    await zoom(scale);
    check(!drawer.inert, 'меню закрылось при масштабировании');
    measure(drawer, tectonics);
  }
  stage.style.width = '415px';
  await wait(350);
  measure(drawer, tectonics);
  check(drawer.firstElementChild.offsetTop !== drawer.lastElementChild.offsetTop, 'нет переноса');
  stage.style.removeProperty('width');
  await wait(350);
  check(drawer.firstElementChild.offsetTop === drawer.lastElementChild.offsetTop, 'лишний перенос');
  tectonics.click();
  for (const [toggle, popup] of [['tools-toggle','tools-drawer'], ['land-tool','land-flyout'],
    ['water-tool','water-flyout'], ['draw-method-toggle','draw-method-popup'],
    ['project-menu-toggle','project-menu-popup'], ['file-menu-toggle','file-menu-popup']]) {
    $(toggle).click();
    await wait(350);
    measure($(popup), $(toggle));
    $(toggle).click();
  }
  document.querySelector('[data-tool="lake"]').click();
  const brush = $('brush-menu');
  for (const edge of ['left', 'right']) for (const side of ['top', 'bottom']) {
    const c = rect(canvas);
    canvas.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 2,
      clientX: c[edge] + (edge === 'left' ? 1 : -1), clientY: c[side] + (side === 'top' ? 1 : -1) }));
    measure(brush);
    if (edge === 'right' && side === 'bottom') {
      await zoom(1.5);
      check(brush.open, 'меню кисти закрылось при масштабировании');
      measure(brush);
      await zoom(1);
      measure(brush);
    }
    brush.querySelector('h3 button').click();
  }
  tectonics.click();
  await wait(350);
  return { fails, rightGap: rect(stage).right - rect(drawer).right };
})()
