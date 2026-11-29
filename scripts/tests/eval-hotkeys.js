(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const H = window.AF.Hotkeys;
  const state = window.__stilus;
  const out = {};

  // стартовый экран перехватывает одиночные клавиши (так и задумано);
  // для проверки инструментов прячем его, как будто карта уже создана
  document.getElementById('start-screen').hidden = true;

  const press = (key, code, opts = {}) => {
    window.dispatchEvent(new KeyboardEvent('keydown', {
      key,
      code,
      bubbles: true,
      cancelable: true,
      ...opts
    }));
  };

  // 1. таблица команд и кнопка рядом с «Оформление»
  out.actions = H.ACTIONS.length;
  out.groups = [...new Set(H.ACTIONS.map((a) => a.group))];
  const openBtn = document.querySelector('[data-action="open-settings"]');
  out.settingsButton = !!openBtn;
  out.nextToCustomize = openBtn && openBtn.previousElementSibling &&
    openBtn.previousElementSibling.dataset.action === 'open-customize';

  // сочетание с Ctrl идёт через ту же таблицу (Ctrl+G — сетка)
  const gridBefore = state.grid;
  press('g', 'KeyG', { ctrlKey: true });
  await wait(40);
  out.ctrlGrid = state.grid !== gridBefore;

  // 2. окно открывается и показывает все команды
  openBtn.click();
  await wait(80);
  out.opened = !document.getElementById('settings-modal').hidden;
  out.rows = document.querySelectorAll('#settings-list .hk-row').length;
  out.groupHeaders = document.querySelectorAll('#settings-list .hk-group').length;
  out.saveDefault = document.querySelector('[data-hk="save"]').textContent.trim();
  out.saveTitle = document.querySelector('[data-action="save"]').title;

  // 3. запись новой клавиши: R у реки меняется на X
  document.querySelector('[data-hk="tool-river"]').click();
  out.capturingText = document.querySelector('[data-hk="tool-river"]').textContent.trim();
  press('x', 'KeyX');
  await wait(80);
  out.riverKeys = H.keysOf('tool-river');
  out.riverDisplay = document.querySelector('[data-hk="tool-river"]').textContent.trim();
  out.riverTitle = document.querySelector('[data-tool="river"]').title;
  out.capturedStayOpen = !document.getElementById('settings-modal').hidden;

  // 4. сохранение: в файле только отличие от умолчаний
  out.savedAfterRebind = await window.api.getHotkeys();

  // 5. закрыли окно — старая клавиша молчит, новая работает
  document.querySelector('#settings-modal [data-action="close-settings"]').click();
  await wait(50);
  out.closed = document.getElementById('settings-modal').hidden;
  press('b', 'KeyB');
  await wait(30);
  out.toolAfterB = state.tool;
  press('r', 'KeyR');
  await wait(30);
  out.toolAfterOldR = state.tool;
  press('x', 'KeyX');
  await wait(30);
  out.toolAfterX = state.tool;

  // 6. Esc во время записи отменяет, окно остаётся
  openBtn.click();
  await wait(50);
  document.querySelector('[data-hk="save"]').click();
  press('Escape', 'Escape');
  await wait(50);
  out.cancelKeepsOpen = !document.getElementById('settings-modal').hidden;
  out.cancelText = document.getElementById('settings-status').textContent;

  // 7. конфликт: B у «Сохранить» отбирает клавишу у «Кисть суши»
  document.querySelector('[data-hk="save"]').click();
  press('b', 'KeyB');
  await wait(80);
  out.conflictSave = H.keysOf('save');
  out.conflictLand = H.keysOf('tool-land');
  out.conflictText = document.getElementById('settings-status').textContent;
  out.landDisplay = document.querySelector('[data-hk="tool-land"]').textContent.trim();

  // 8. сброс всего возвращает умолчания и чистит файл настроек
  document.getElementById('settings-reset').click();
  await wait(80);
  out.resetSave = H.keysOf('save');
  out.resetRiver = H.keysOf('tool-river');
  out.resetSaved = await window.api.getHotkeys();
  out.resetDisplay = document.querySelector('[data-hk="tool-river"]').textContent.trim();
  out.resetTitle = document.querySelector('[data-tool="river"]').title;

  document.querySelector('#settings-modal [data-action="close-settings"]').click();
  await wait(30);
  out.hiddenAfterClose = document.getElementById('settings-modal').hidden;

  return out;
})()
