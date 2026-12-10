/** Проверка тематического сообщения и подтверждения без системных окон. */
(async () => {
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  document.getElementById('start-screen').hidden = true;
  const dialog = document.getElementById('message-dialog');

  window.alert('Проверочное сообщение');
  await wait(50);
  const alertStyled = !dialog.hidden &&
    document.getElementById('message-text').textContent === 'Проверочное сообщение' &&
    document.getElementById('message-cancel').hidden;
  document.getElementById('message-ok').click();
  await wait(30);

  const pending = window.__stilusConfirm('Удалить тестовый объект?');
  await wait(50);
  const confirmStyled = !dialog.hidden &&
    !document.getElementById('message-cancel').hidden &&
    document.getElementById('message-ok').classList.contains('btn-danger');
  document.getElementById('message-cancel').click();
  const canceled = (await pending) === false;

  const result = { alertStyled, confirmStyled, canceled };
  result.ok = alertStyled && confirmStyled && canceled && dialog.hidden;
  window.__stilusEval = result;
  // Оставляем итоговое опасное подтверждение открытым для отладочного снимка.
  window.__stilusConfirm('Удалить копию несохранённой работы? Вернуть её будет нельзя.');
  return result;
})()
