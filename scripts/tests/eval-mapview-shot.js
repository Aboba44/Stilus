/**
 * Снимок вида карты: создаёт небольшой мир и оставляет режим «Биомы», чтобы
 * было видно и список «Карта» в статусбаре, и сам пресет (без границ,
 * символов, подписей и значков гор).
 *
 *   $env:STILUS_SHOT="shots/map-view.png"
 *   $env:STILUS_EVAL_FILE="scripts/tests/eval-mapview-shot.js"
 *   npm start
 */
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const busy = document.getElementById('busy');
  const idle = async (limit = 240000) => {
    const t0 = Date.now();
    while (busy.classList.contains('show') && Date.now() - t0 < limit) await wait(100);
    return Date.now() - t0;
  };
  [...document.querySelectorAll('#start-aspects .chip')]
    .find((b) => b.textContent.trim() === '3:2').click();
  document.querySelector('#start-sizes .size-option[data-step="s"]').click();
  // прошлые прогоны могли выключить климат или реки в настройках новой карты
  for (const id of ['layer-rivers', 'layer-climate']) {
    const box = document.getElementById(id);
    if (box && !box.checked) {
      box.checked = true;
      box.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }
  const seedEl = document.getElementById('seed-input');
  seedEl.value = '20261201';
  seedEl.dispatchEvent(new Event('change', { bubbles: true }));
  document.getElementById('start-create').click();
  await wait(250);
  await idle(240000);

  const sel = document.getElementById('map-mode');
  sel.value = 'biomes';
  sel.dispatchEvent(new Event('change', { bubbles: true }));
  await wait(700);
  return {
    mode: window.__stilus.viewMode,
    hidden: {
      countries: window.__stilus.visibility.countries,
      symbols: window.__stilus.visibility.symbols,
      labels: window.__stilus.visibility.labels
    }
  };
})()
