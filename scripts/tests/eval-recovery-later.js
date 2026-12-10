/* Первый запуск: отложить A через диалог и записать автокопию B. */
(async () => {
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const dialog = document.getElementById('recovery-dialog');
  if (dialog.hidden) throw new Error('Диалог восстановления не показан');
  const name = document.getElementById('recovery-name').textContent;
  if (name !== 'Карта A') throw new Error('Ожидалась карта A: ' + name);
  if (!(await window.api.recoveryInfo()).exists) throw new Error('Копия не найдена');
  dialog.querySelector('[data-recovery-choice="later"]').click();
  await wait(300);
  if (!dialog.hidden) throw new Error('Не удалось отложить копию');
  const current = await window.api.openMap();
  await window.api.adopt(current.path.replace(/map\.wmap$/i, 'b.wmap'));
  const info = await window.api.recoveryInfo();
  if (info.meta.name !== 'Карта A') throw new Error('Отложенная карта потеряна');
  const result = await window.api.autosave({ json: current.json, name: 'Карта B' });
  if (!result.ok) throw new Error(result.error);
  return { deferred: info.meta.name, autosaved: 'Карта B' };
})()
