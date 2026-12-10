/* Второй запуск: восстановить A, сохранить, проверить, что B осталась. */
(async () => {
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const dialog = document.getElementById('recovery-dialog');
  if (dialog.hidden || document.getElementById('recovery-name').textContent !== 'Карта A') {
    throw new Error('Не предложена отложенная карта A');
  }
  dialog.querySelector('[data-recovery-choice="open"]').click();
  await wait(2000);
  if (!window.__stilus.doc || !window.__stilus.dirty) throw new Error('Карта A не открылась');
  document.querySelector('[data-action="save"]').click();
  await wait(2500);
  if (window.__stilus.dirty) throw new Error('Карта A не сохранилась');
  const next = await window.api.recoveryInfo();
  if (!next.exists || next.meta.name !== 'Карта B') throw new Error('Копия B не сохранилась: ' + JSON.stringify(next));
  return { restored: 'Карта A', saved: true, remaining: next.meta.name };
})()
