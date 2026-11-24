(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const busyEl = document.getElementById('busy');
  const idle = async (limit = 60000) => {
    const t0 = Date.now();
    while (busyEl.classList.contains('show') && Date.now() - t0 < limit) await wait(100);
    return Date.now() - t0;
  };

  const out = {};
  out.metaBefore = document.getElementById('meta-world').textContent;
  out.startGenerationMs = await idle(60000);

  // новая генерация другим сидом
  const t0 = performance.now();
  document.querySelector('[data-action="generate-world"]').click();
  await wait(300);
  out.busyShown = busyEl.classList.contains('show');
  await idle(60000);
  out.generateMs = Math.round(performance.now() - t0);
  out.metaAfter = document.getElementById('meta-world').textContent;
  out.history = document.getElementById('meta-history').textContent;
  out.dirty = document.getElementById('status-dirty').textContent;

  // отмена генерации (должна восстановить прежний мир)
  const t1 = performance.now();
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
  await wait(300);
  await idle(60000);
  out.undoMs = Math.round(performance.now() - t1);
  out.historyAfterUndo = document.getElementById('meta-history').textContent;
  out.metaAfterUndo = document.getElementById('meta-world').textContent;

  // сохранение и повторное открытие
  document.querySelector('[data-action="save"]').click();
  await wait(2500);
  out.afterSave = document.getElementById('status-dirty').textContent;
  document.querySelector('[data-action="open"]').click();
  await idle(60000);
  await wait(1500);
  await idle(60000);
  out.afterOpenWorld = document.getElementById('meta-world').textContent;
  out.afterOpenSize = document.getElementById('meta-size').textContent;

  return out;
})()
