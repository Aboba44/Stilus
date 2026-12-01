/**
 * Режим «Высоты»: пункт в списке «Карта», подмена цвета суши, легенда.
 * Запуск:
 *
 *   $env:STILUS_SHOT="shots/eval-heights.png"
 *   $env:STILUS_EVAL_FILE="scripts/tests/eval-heights.js"
 *   npm start
 */
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const busyEl = document.getElementById('busy');
  const idle = async (limit = 240000) => {
    const t0 = Date.now();
    while (busyEl.classList.contains('show') && Date.now() - t0 < limit) await wait(100);
    return Date.now() - t0;
  };

  const out = { fails: [] };
  const fail = (m) => out.fails.push(m);

  // --- новая маленькая карта с климатом
  [...document.querySelectorAll('#start-aspects .chip')]
    .find((b) => b.textContent.trim() === '3:2').click();
  document.querySelector('#start-sizes .size-option[data-step="xs"]').click();
  for (const id of ['layer-rivers', 'layer-climate']) {
    const box = document.getElementById(id);
    if (box && !box.checked) {
      box.checked = true;
      box.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }
  const seedEl = document.getElementById('seed-input');
  seedEl.value = '777';
  seedEl.dispatchEvent(new Event('change', { bubbles: true }));
  document.getElementById('start-create').click();
  await wait(250);
  await idle(240000);

  const state = window.__stilus;
  const doc = state.doc;
  if (!doc || !doc.climate) {
    out.fails.push('карта с климатом не создалась');
    return out;
  }

  const legend = document.getElementById('height-legend');
  const ticks = document.getElementById('height-legend-ticks');
  const bar = document.getElementById('height-legend-bar');
  const modeSel = document.getElementById('map-mode');
  const setMode = async (id) => {
    modeSel.value = id;
    modeSel.dispatchEvent(new Event('change', { bubbles: true }));
    await wait(120);
  };

  // --- 1. режим «Высоты» включается из списка
  out.hasMode = [...modeSel.options].some((o) => o.value === 'heights');
  if (!out.hasMode) fail('в списке «Карта» нет режима «Высоты»');
  await setMode('heights');
  out.modeSet = state.viewMode === 'heights';
  out.visOn = state.visibility.heights === true && doc.visibility.heights === true;
  if (!out.visOn) fail('режим не дошёл до документа');
  // в режиме «Высоты» горизонтали включены по умолчанию
  out.contoursOn = state.visibility.contours === true && doc.visibility.contours === true;
  if (!out.contoursOn) fail('в режиме «Высоты» не включились горизонтали');

  // --- 2. легенда: видна, 4 подписи в метрах
  out.legendVisible = !legend.hidden;
  out.ticks = ticks ? ticks.children.length : 0;
  out.firstTick = ticks && ticks.children[0] ? ticks.children[0].textContent : '';
  out.lastTick = ticks && ticks.children.length
    ? ticks.children[ticks.children.length - 1].textContent : '';
  out.hasGradient = !!bar && /linear-gradient/.test(bar.style.background || '');
  if (!out.legendVisible) fail('легенда высот не показалась');
  if (out.ticks !== 4) fail(`делений в легенде ${out.ticks}, ждём 4`);
  if (out.firstTick !== '0 м') fail(`первая подпись «${out.firstTick}», ждём «0 м»`);
  if (out.lastTick !== '3.2 км') fail(`последняя подпись «${out.lastTick}», ждём «3.2 км»`);
  if (!out.hasGradient) fail('у легенды нет градиента');

  // --- 3. цвет суши действительно по высоте, а не по биому
  const gridHeights = doc._climColors ? Uint8Array.from(doc._climColors) : null;
  out.hasGrid = !!gridHeights;

  // --- 4. галочка в «Видимости» гасит режим и легенду
  const visToggle = document.getElementById('visibility-toggle');
  visToggle.click();
  await wait(60);
  const row = document.querySelector('#visibility-list [data-vis-kind="base"][data-vis-key="heights"]');
  out.hasRow = !!row;
  if (!row) fail('в «Видимости» нет строки «Высоты (рельеф)»');
  out.hasContourRow = !!document.querySelector('#visibility-list [data-vis-kind="base"][data-vis-key="contours"]');
  if (!out.hasContourRow) fail('в «Видимости» нет строки «Горизонтали»');
  out.hasReliefRow = !!document.querySelector('#visibility-list [data-vis-kind="base"][data-vis-key="relief"]');
  if (!out.hasReliefRow) fail('в «Видимости» нет строки «Отмывка рельефа»');
  else {
    row.click();
    await wait(120);
    out.rowOff = state.visibility.heights === false && doc.visibility.heights === false;
    out.legendHidden = legend.hidden;
    if (!out.rowOff) fail('галочка не выключила режим высот');
    if (!out.legendHidden) fail('легенда осталась при выключенном режиме');
    row.click();
    await wait(120);
    out.rowBack = state.visibility.heights === true && !legend.hidden;
    if (!out.rowBack) fail('режим высот не вернулся');
  }
  visToggle.click();

  // --- 5. биомный цвет отличается от высотного
  await setMode('biomes');
  const gridBiomes = doc._climColors ? Uint8Array.from(doc._climColors) : null;
  let diff = 0;
  if (gridHeights && gridBiomes && gridHeights.length === gridBiomes.length) {
    for (let k = 0; k < gridHeights.length; k += 3) {
      if (Math.abs(gridHeights[k] - gridBiomes[k]) > 8) diff++;
    }
  }
  out.diffCells = diff;
  if (diff < 100) fail(`«Высоты» и «Биомы» почти одинаковы: ${diff} клеток`);
  await setMode('heights');
  out.backToHeights = state.visibility.heights === true && !legend.hidden;

  out.ok = out.fails.length === 0;
  return out;
})();
