/**
 * Горы в приложении: появляются при генерации, кнопка «Горы» включает и
 * выключает слой, данные переживают сохранение и открытие. Старая карта без
 * поля `mountains` проверяется headless-тестом (`scripts/tests/mountains.js`).
 */
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const busyEl = document.getElementById('busy');
  const idle = async (limit = 120000) => {
    const t0 = Date.now();
    while (busyEl.classList.contains('show') && Date.now() - t0 < limit) await wait(100);
  };
  const st = window.__stilus;
  const out = { fails: [] };
  const fail = (msg) => out.fails.push(msg);

  document.querySelector('#start-sizes .size-option[data-step="xs"]').click();
  document.getElementById('start-create').click();
  await wait(250);
  await idle();
  await wait(400);

  const doc = st.doc;
  const m = doc && doc.mountains;
  out.generated = {
    triangles: m ? m.triangles.length : 0,
    chains: m ? m.chains : 0,
    buildMs: m && m.stats ? m.stats.buildMs : null,
    visible: m ? m.visible !== false : false
  };
  if (!m || !m.triangles.length) fail('при генерации горы не появились');
  if (m && m.chains < 1) fail('нет ни одной цепи');

  const btn = document.getElementById('mountains-toggle');
  out.button = {
    disabled: btn.disabled,
    pressed: btn.getAttribute('aria-pressed'),
    active: btn.classList.contains('active')
  };
  if (!btn) fail('кнопки «Горы» нет');
  else {
    if (btn.disabled) fail('кнопка «Горы» выключена, хотя горы есть');
    if (btn.getAttribute('aria-pressed') !== 'true') fail('кнопка не показывает, что горы включены');
  }

  // Видимость: выключить и включить обратно. Это состояние просмотра, не правка.
  btn.click();
  await wait(120);
  out.afterOff = doc.mountains.visible !== false;
  if (doc.mountains.visible !== false) fail('галочка не выключила горы');
  if (btn.getAttribute('aria-pressed') !== 'false') fail('кнопка не обновилась после выключения');
  btn.click();
  await wait(120);
  out.afterOn = doc.mountains.visible !== false;
  if (doc.mountains.visible === false) fail('галочка не включила горы обратно');

  // Сохранение и открытие: треугольники — данные, а не пересчёт.
  document.querySelector('[data-action="save"]').click();
  await wait(1500);
  out.dirtyAfterSave = document.getElementById('status-dirty').textContent;
  document.querySelector('[data-action="open"]').click();
  await wait(300);
  await idle();
  await wait(700);
  const opened = st.doc && st.doc.mountains;
  out.reopened = {
    triangles: opened ? opened.triangles.length : 0,
    chains: opened ? opened.chains : 0,
    buttonDisabled: document.getElementById('mountains-toggle').disabled
  };
  if (!out.reopened.triangles) fail('после открытия горы пропали');
  if (opened && out.reopened.triangles !== out.generated.triangles) {
    fail(`число треугольников не пережило файл: ${out.generated.triangles} → ${out.reopened.triangles}`);
  }
  if (out.reopened.buttonDisabled) fail('после открытия кнопка «Горы» выключена');

  out.ok = out.fails.length === 0;
  return out;
})();
