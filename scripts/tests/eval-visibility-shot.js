/**
 * Снимок панели «Видимость» с галочками «Течения» и «Лёд»: создаёт мир с
 * климатом и оставляет панель открытой.
 *
 *   $env:STILUS_SHOT="shots/visibility-panel.png"
 *   $env:STILUS_EVAL_FILE="scripts/tests/eval-visibility-shot.js"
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
  [...document.querySelectorAll('#start-aspects .chip')]
    .find((b) => b.textContent.trim() === '3:2').click();
  document.querySelector('#start-sizes .size-option[data-step="s"]').click();
  // прошлые прогоны могли выключить реки и климат в настройках новой карты
  for (const id of ['layer-rivers', 'layer-climate']) {
    const box = document.getElementById(id);
    if (box && !box.checked) {
      box.checked = true;
      box.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }
  const seedEl = document.getElementById('seed-input');
  seedEl.value = '20261129';
  seedEl.dispatchEvent(new Event('change', { bubbles: true }));
  document.getElementById('start-create').click();
  await wait(250);
  await idle(240000);
  document.getElementById('visibility-toggle').click();
  await wait(300);
  const keys = [...document.querySelectorAll('#visibility-list [data-vis-kind="base"]')]
    .map((r) => r.dataset.visKey);
  return { opened: !document.getElementById('visibility-panel').hidden, keys };
})()
