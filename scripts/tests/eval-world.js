(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const busyEl = document.getElementById('busy');
  const idle = async (limit = 120000) => {
    const t0 = Date.now();
    while (busyEl.classList.contains('show') && Date.now() - t0 < limit) await wait(100);
    return Date.now() - t0;
  };
  const checksum = (mask) => {
    let h = 0;
    for (let i = 0; i < mask.length; i += 997) h = (h * 31 + mask[i]) | 0;
    return h;
  };
  const st = window.__atlas;
  const out = {};

  // карта создаётся со стартового экрана, дальше проверяем историю на её фоне
  document.querySelectorAll('#start-sizes .size-option')[0].click();
  document.getElementById('start-create').click();
  await wait(200);
  await idle(120000);
  out.metaBefore = document.getElementById('meta-world').textContent;
  const maskBefore = checksum(st.doc.mask);

  // новая генерация другим сидом
  const t0 = performance.now();
  document.querySelector('[data-action="generate-world"]').click();
  await wait(300);
  out.busyShown = busyEl.classList.contains('show');
  await idle(120000);
  out.generateMs = Math.round(performance.now() - t0);
  out.metaAfter = document.getElementById('meta-world').textContent;
  out.history = document.getElementById('meta-history').textContent;
  out.dirty = document.getElementById('status-dirty').textContent;
  const maskAfter = checksum(st.doc.mask);
  out.maskChanged = maskBefore !== maskAfter;

  // отмена генерации возвращает прежний мир
  const t1 = performance.now();
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
  await wait(300);
  await idle(120000);
  out.undoMs = Math.round(performance.now() - t1);
  out.historyAfterUndo = document.getElementById('meta-history').textContent;
  out.maskRestored = checksum(st.doc.mask) === maskBefore;

  // сохранение и повторное открытие
  document.querySelector('[data-action="save"]').click();
  await wait(2500);
  out.afterSave = document.getElementById('status-dirty').textContent;
  document.querySelector('[data-action="open"]').click();
  await idle(120000);
  await wait(1500);
  await idle(120000);
  out.afterOpenWorld = document.getElementById('meta-world').textContent;
  out.afterOpenSize = document.getElementById('meta-size').textContent;
  out.maskAfterOpen = checksum(st.doc.mask) === maskBefore;

  return out;
})()
