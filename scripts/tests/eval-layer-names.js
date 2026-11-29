(async () => {
  // Имена слоёв: «по умолчанию» не пишутся в файл, а собираются на текущем
  // языке; своё имя переживает переключение языка и сохранение.
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = {};
  const st = window.__stilus;

  const shown = () => Array.from(document.querySelectorAll('#layer-list .layer-name')).map((n) => n.textContent);
  const stored = () => (st.mapLayers || []).map((l) => l.name);

  // карта: пустой лист минимального размера
  document.querySelector('#start-sizes .size-option[data-step="xs"]').click();
  await wait(150);
  const empty = document.getElementById('start-empty');
  if (!empty.checked) {
    empty.checked = true;
    empty.dispatchEvent(new Event('change', { bubbles: true }));
  }
  await wait(150);
  document.getElementById('start-create').click();
  await wait(2000);

  out.ruShown = shown();
  out.ruStored = stored();

  // новый слой: имя не должно записаться в данные
  const addBtn = document.querySelector('[data-layer-act="add"]');
  if (addBtn) addBtn.click();
  await wait(250);
  out.afterAddShown = shown();
  out.afterAddStored = stored();

  // переименование второй строки в своё имя
  const rows = document.querySelectorAll('#layer-list .layer-row');
  const targetName = rows[0] && rows[0].querySelector('.layer-name');
  if (targetName) {
    targetName.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await wait(150);
    const input = document.querySelector('#layer-list .layer-rename');
    if (input) {
      input.value = 'My own';
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await wait(250);
    }
  }
  out.afterRenameShown = shown();
  out.afterRenameStored = stored();

  // переключение языка: вычисленные имена меняются, своё — нет
  document.querySelector('[data-action="open-settings"]').click();
  await wait(250);
  document.querySelector('#lang-chips [data-lang="en"]').click();
  await wait(500);
  out.enShown = shown();
  out.enStored = stored();
  document.querySelector('#settings-modal .btn-accent[data-action="close-settings"]').click();
  await wait(200);

  // сохранение и открытие
  document.querySelector('[data-action="save"]').click();
  await wait(1500);
  document.querySelector('[data-action="open"]').click();
  await wait(2500);
  out.afterOpenShown = shown();
  out.afterOpenStored = stored();
  return out;
})()
