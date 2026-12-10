/**
 * Сохранение и восстановление в живом приложении. Скрипт двухфазный:
 *
 *   Фаза 1 (окна восстановления нет): создать карту, нарисовать мазок,
 *   сохранить дважды. Второе сохранение обязано оставить `.bak` с первой
 *   версией — проверяется уже снаружи, по файлам.
 *
 *   Фаза 2 (окно восстановления есть): убедиться, что оно показано с именем
 *   карты и временем, нажать «Восстановить» и проверить, что карта открылась
 *   и помечена как несохранённая.
 *
 * Запуск (два раза, между ними — подложить копию в папку восстановления):
 *   STILUS_USER_DATA=… STILUS_TEST_DIR=… STILUS_SHOT=… \
 *   STILUS_EVAL_FILE=scripts/tests/eval-save-recovery.js node scripts/launch.js
 */
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const busy = document.getElementById('busy');
  const idle = async (limit = 120000) => {
    const t0 = Date.now();
    while (busy.classList.contains('show') && Date.now() - t0 < limit) await wait(100);
  };
  const st = window.__stilus;
  const dirtyText = () => document.getElementById('status-dirty').textContent;

  const dialog = document.getElementById('recovery-dialog');

  // ---------------------------------------------------------------- фаза 2
  if (!dialog.hidden) {
    const shown = {
      name: document.getElementById('recovery-name').textContent,
      time: document.getElementById('recovery-time').textContent,
      focused: document.activeElement && document.activeElement.dataset
        ? document.activeElement.dataset.recoveryChoice || null
        : null
    };
    dialog.querySelector('[data-recovery-choice="open"]').click();
    await wait(300);
    await idle();
    await wait(400);
    return {
      phase: 2,
      shown,
      loaded: !!(st && st.doc),
      w: st && st.doc ? st.doc.w : 0,
      h: st && st.doc ? st.doc.h : 0,
      dirty: dirtyText(),
      docName: document.getElementById('doc-name').textContent
    };
  }

  // ---------------------------------------------------------------- фаза 1
  document.querySelector('#start-sizes .size-option[data-step="xs"]').click();
  document.getElementById('start-create').click();
  await wait(300);
  await idle();
  await wait(400);

  const canvas = document.getElementById('view');
  const rect = canvas.getBoundingClientRect();
  const send = (type, x, y) => canvas.dispatchEvent(new PointerEvent(type, {
    clientX: rect.left + x,
    clientY: rect.top + y,
    bubbles: true,
    pointerId: 7,
    isPrimary: true,
    pointerType: 'mouse',
    button: 0,
    buttons: 1
  }));
  send('pointerdown', rect.width * 0.4, rect.height * 0.5);
  for (let i = 0; i < 12; i++) {
    send('pointermove', rect.width * 0.4 + i * 8, rect.height * 0.5 + Math.sin(i / 2) * 20);
    await wait(16);
  }
  send('pointerup', rect.width * 0.4 + 96, rect.height * 0.5);

  const dirtyAfterPaint = dirtyText();
  document.querySelector('[data-action="save"]').click();
  await wait(1200);
  await idle();
  const afterFirst = { dirty: dirtyText(), path: await window.api.currentPath() };

  // второй раз — чтобы появилась копия предыдущей версии
  document.querySelector('[data-action="save"]').click();
  await wait(1200);
  await idle();

  return {
    phase: 1,
    dirtyAfterPaint,
    afterFirst,
    dirtyAfterSecond: dirtyText(),
    path: await window.api.currentPath()
  };
})()
