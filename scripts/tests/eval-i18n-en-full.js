(async () => {
  // Полная проверка английского: проходим по всем панелям и инструментам
  // и собираем всё, что осталось по-русски.
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const CYR = /[\u0400-\u04FF]/;
  const out = { screens: {}, left: [] };

  const collect = (where) => {
    const seen = new Set();
    const list = [];
    for (const node of document.querySelectorAll('body *')) {
      if (node.matches('script, style')) continue;
      const strings = [...node.childNodes].filter(n => n.nodeType === 3).map(n => n.nodeValue);
      strings.push(node.title, node.placeholder, node.getAttribute('aria-label'), node.alt);
      for (const value of strings) {
        const text = (value || '').trim();
        if (/^[A-Z]:\\/i.test(text) || !text || !CYR.test(text)) continue;
        if (seen.has(text)) continue;
        seen.add(text);
        list.push(text);
      }
    }
    out.screens[where] = list.length;
    for (const item of list) if (out.left.indexOf(item) < 0) out.left.push(item);
  };

  if (window.AF.I18n.getLang() !== 'en') throw Error('Нужен тестовый профиль en');
  collect('start');
  document.querySelector('#start-sizes [data-step="xs"]').click();
  document.getElementById('start-create').click();
  for (let i = 0; i < 300 && !window.__stilus.doc?.climate; i++) await wait(100);
  if (!window.__stilus.doc?.climate) throw Error('Нет карты с климатом');
  await wait(500);
  out.overflow = [];
  for (const btn of document.querySelectorAll('[data-tectonics-section], [data-climate-section]')) {
    btn.click();
    await wait(180);
    if (btn.id === 'biome-tool') {
      document.getElementById('biome-create').click();
      document.querySelector('#biome-form details').open = true;
    }
    collect(btn.dataset.tectonicsSection || btn.dataset.climateSection);
    for (const el of document.querySelectorAll('.tool, #biome-form button, #biome-form label')) {
      if (el.clientWidth && el.scrollWidth > el.clientWidth + 2) out.overflow.push(el.textContent.trim());
    }
    if (btn.id === 'biome-tool') document.getElementById('biome-cancel').click();
  }

  // правая панель по инструментам
  for (const tool of ['pan', 'lasso', 'ruler', 'forest', 'city', 'river-erase', 'land', 'water', 'river', 'lake', 'marsh', 'country', 'stamp', 'text', 'select']) {
    const btn = document.querySelector(`.tool[data-tool="${tool}"], .fly-tool[data-tool="${tool}"]`);
    if (!btn) continue;
    btn.click();
    await wait(120);
    collect('tool:' + tool);
  }

  // панели поверх карты
  const click = async (action) => {
    const btn = document.querySelector(`[data-action="${action}"]`);
    if (!btn) return false;
    btn.click();
    await wait(250);
    return true;
  };

  if (await click('open-customize')) {
    collect('customize:map');
    const tabs = document.querySelectorAll('#cust-nav [data-cust-tab]');
    for (const tab of tabs) {
      tab.click();
      await wait(150);
      collect('customize:' + tab.dataset.custTab);
    }
    await click('close-customize');
  }

  if (await click('open-settings')) {
    collect('settings');
    await click('close-settings');
  }

  if (await click('open-browser')) {
    collect('browser');
    await click('close-browser');
  }

  if (await click('toggle-visibility')) {
    collect('visibility');
    await click('toggle-visibility');
  }

  out.total = out.left.length;
  out.overflow = [...new Set(out.overflow)];
  out.ok = !out.total && !out.overflow.length;
  return out;
})()
