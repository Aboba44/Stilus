/**
 * Снимок блока «Ещё цвета» в ателье.
 *
 *   $env:STILUS_SHOT="shots/palette-extra.png"
 *   $env:STILUS_EVAL_FILE="scripts/tests/eval-palette-shot.js"
 *   $env:STILUS_USER_DATA="shots/palettetest/userdata"
 *   node scripts/launch.js
 */
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  document.getElementById('start-screen').hidden = true;
  document.querySelector('[data-action="open-customize"]').click();
  await wait(300);
  const more = document.querySelector('#cust-map-colors .cust-more');
  if (more) more.open = true;
  await wait(120);
  const content = document.querySelector('.cust-content');
  const section = document.getElementById('cust-map-colors');
  if (content && section) content.scrollTop = section.offsetTop - 12;
  await wait(250);
  return { ok: !!more, open: !!(more && more.open) };
})()
