(async () => {
  // Переключение языка на живом интерфейсе: русский старт → английский →
  // все панели → новая карта. Ни одной русской строки остаться не должно.
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const CYR = /[\u0400-\u04FF]/;
  const PATH = /[A-Za-z]:\\/; // путь к папке — данные, а не подпись
  const out = { screens: {}, left: [] };

  const collect = (where, track = true) => {
    const seen = new Set();
    const list = [];
    for (const node of document.querySelectorAll('body *')) {
      if (node.children.length) continue;
      const text = (node.textContent || '').trim();
      if (!text || !CYR.test(text) || PATH.test(text)) continue;
      if (seen.has(text)) continue;
      seen.add(text);
      list.push(text.slice(0, 50));
    }
    out.screens[where] = list.length;
    if (track) for (const item of list) if (out.left.indexOf(item) < 0) out.left.push(item);
  };

  out.langAtBoot = window.AF.I18n.getLang();
  collect('boot-ru', false);

  // переключение через «Настройки»
  document.querySelector('[data-action="open-settings"]').click();
  await wait(250);
  document.querySelector('#lang-chips [data-lang="en"]').click();
  await wait(500);
  out.langAfter = window.AF.I18n.getLang();
  out.docName = document.getElementById('doc-name').textContent;
  out.layerNames = Array.from(document.querySelectorAll('#layer-list .layer-name')).map((n) => n.textContent);
  out.fontOption = document.querySelector('#label-font option').textContent;
  collect('after-switch');
  document.querySelector('#settings-modal .btn-accent[data-action="close-settings"]').click();
  await wait(250);

  // все инструменты и панели поверх карты
  for (const tool of ['land', 'water', 'river', 'lake', 'marsh', 'country', 'stamp', 'text', 'select']) {
    const btn = document.querySelector(`.tool[data-tool="${tool}"], .fly-tool[data-tool="${tool}"]`);
    if (btn) { btn.click(); await wait(120); collect('tool:' + tool); }
  }
  const click = async (action) => {
    const btn = document.querySelector(`[data-action="${action}"]`);
    if (!btn) return false;
    btn.click();
    await wait(250);
    return true;
  };
  if (await click('open-customize')) {
    for (const tab of document.querySelectorAll('#cust-nav [data-cust-tab]')) {
      tab.click();
      await wait(150);
      collect('customize:' + tab.dataset.custTab);
    }
    await click('close-customize');
  }
  if (await click('open-browser')) { collect('browser'); await click('close-browser'); }

  // новая карта: пустой лист, чтобы без генерации
  document.querySelector('[data-action="new"]').click();
  await wait(400);
  document.querySelector('#start-sizes .size-option[data-step="xs"]').click();
  await wait(150);
  const empty = document.getElementById('start-empty');
  if (empty && !empty.checked) {
    empty.checked = true;
    empty.dispatchEvent(new Event('change', { bubbles: true }));
  }
  await wait(150);
  document.getElementById('start-create').click();
  await wait(2500);
  out.docNameAfterNew = document.getElementById('doc-name').textContent;
  out.layersAfterNew = Array.from(document.querySelectorAll('#layer-list .layer-name')).map((n) => n.textContent);
  collect('new-map');

  out.total = out.left.length;
  out.left = out.left.slice(0, 15);

  // обратно на русский: подписи должны вернуться, а не остаться английскими
  document.querySelector('[data-action="open-settings"]').click();
  await wait(250);
  document.querySelector('#lang-chips [data-lang="ru"]').click();
  await wait(500);
  out.backTitle = document.querySelector('#settings-modal .disclosure-title').textContent;
  out.backTool = document.getElementById('status-tool').textContent;
  out.backLayer = Array.from(document.querySelectorAll('#layer-list .layer-name')).map((n) => n.textContent).join(' | ');
  out.backFont = document.querySelector('#label-font option').textContent;
  out.ok = out.langAtBoot === 'ru' && out.langAfter === 'en' && out.total === 0 &&
    window.AF.I18n.getLang() === 'ru' && out.backTitle === 'Настройки' &&
    document.getElementById('forest-help').textContent.includes('Выберите деревья') &&
    document.getElementById('height-state').textContent === 'нет высот';
  return out;
})()
