/**
 * Снимок своих пресетов: создаёт небольшой мир, сохраняет три вида и
 * оставляет окно «Мои пресеты» открытым.
 *
 *   $env:STILUS_SHOT="shots/presets.png"
 *   $env:STILUS_EVAL_FILE="scripts/tests/eval-preset-shot.js"
 *   $env:STILUS_USER_DATA="shots/uidata-presets"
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

  const state = window.__stilus;
  const sel = document.getElementById('map-mode');
  const dialog = document.getElementById('preset-dialog');
  const nameEl = document.getElementById('preset-name');
  const createBtn = document.getElementById('preset-create');
  const choose = async (id) => {
    sel.value = id;
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    await wait(80);
  };
  const saveAs = async (name) => {
    sel.value = '__save';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    await wait(80);
    nameEl.value = name;
    createBtn.click();
    await wait(80);
  };

  await choose('political');
  await saveAs('Политическая без гор');
  await choose('biomes');
  await saveAs('Только природа');
  await choose('hydro');
  await saveAs('Реки и болота');
  // окно остаётся открытым, у последнего пресета — подтверждение замены вида
  sel.value = '__manage';
  sel.dispatchEvent(new Event('change', { bubbles: true }));
  await wait(120);
  const last = state.viewPresets[state.viewPresets.length - 1];
  document.querySelector(`[data-preset-upd="${last.id}"]`).click();
  await wait(300);
  return {
    presets: state.viewPresets.map((p) => p.name),
    mode: state.viewMode,
    dialogOpen: !dialog.hidden && state.presetOpen,
    confirmOpen: !document.getElementById('preset-confirm').hidden
  };
})()
