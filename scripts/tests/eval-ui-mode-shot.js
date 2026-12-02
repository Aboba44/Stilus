/**
 * Снимок простого режима: в шапке нет плит, климата и гор, в меню — высоты.
 *
 *   $env:STILUS_SHOT="shots/ui-simple.png"
 *   $env:STILUS_EVAL_FILE="scripts/tests/eval-ui-mode-shot.js"
 *   $env:STILUS_USER_DATA="shots/uitest/userdata-shot"
 *   node scripts/launch.js
 */
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  document.getElementById('start-screen').hidden = true;
  document.querySelector('[data-action="open-settings"]').click();
  await wait(200);
  document.querySelector('[data-ui-mode="simple"]').click();
  await wait(250);
  document.querySelector('#settings-modal [data-action="close-settings"]').click();
  await wait(250);
  document.getElementById('tools-toggle').click();
  await wait(500);
  return {
    simple: document.body.classList.contains('simple-mode'),
    plates: !!document.getElementById('plates-toggle') &&
      getComputedStyle(document.getElementById('plates-toggle')).display !== 'none',
    landscape: getComputedStyle(document.getElementById('land-flyout')).display !== 'none'
  };
})()
