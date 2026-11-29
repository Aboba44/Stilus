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
      if (node.children.length) continue;
      const text = (node.textContent || '').trim();
      if (!text || !CYR.test(text)) continue;
      if (seen.has(text)) continue;
      seen.add(text);
      list.push(text.slice(0, 50));
    }
    out.screens[where] = list.length;
    for (const item of list) if (out.left.indexOf(item) < 0) out.left.push(item);
  };

  collect('start');

  // правая панель по инструментам
  for (const tool of ['land', 'water', 'river', 'lake', 'marsh', 'country', 'stamp', 'text', 'select']) {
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

  if (await click('open-visibility')) {
    collect('visibility');
    await click('close-visibility');
  }

  out.total = out.left.length;
  out.left = out.left.slice(0, 20);
  return out;
})()
