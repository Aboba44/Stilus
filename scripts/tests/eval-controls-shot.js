/**
 * Снимок списка клавиш с кнопками «+» и «↺» (шаг 2).
 *
 *   $env:STILUS_SHOT="shots/hotkeys-add.png"
 *   $env:STILUS_EVAL_FILE="scripts/tests/eval-controls-shot.js"
 *   $env:STILUS_USER_DATA="shots/controlstest/userdata"
 *   node scripts/launch.js
 */
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  document.getElementById('start-screen').hidden = true;
  document.querySelector('[data-action="open-settings"]').click();
  await wait(200);
  const body = document.querySelector('.settings-body');
  const row = document.querySelector('[data-hk-row="tool-river"]');
  if (body && row) body.scrollTop = Math.max(0, row.offsetTop - 90);
  await wait(150);
  return {
    ok: !!row,
    add: !!document.querySelector('[data-hk-add]'),
    reset: !!document.querySelector('[data-hk-reset]')
  };
})()
