/**
 * Снимок узкого окна (900 px) с открытым меню инструментов: шапка ужата до
 * иконок, панель и кнопки окна видны целиком.
 *
 *   $env:STILUS_WIN_SIZE="900x700"
 *   $env:STILUS_SHOT="shots/narrow-900.png"
 *   $env:STILUS_EVAL_FILE="scripts/tests/eval-narrow-shot.js"
 *   $env:STILUS_USER_DATA="shots/narrowtest/userdata4"
 *   node scripts/launch.js
 */
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  document.getElementById('start-screen').hidden = true;
  await wait(120);
  document.getElementById('tools-toggle').click();
  await wait(500);
  const bar = document.querySelector('.topbar');
  const side = document.querySelector('.side');
  return {
    innerWidth: window.innerWidth,
    dpr: window.devicePixelRatio,
    topbarOverflow: bar.scrollWidth - bar.clientWidth,
    sideRight: Math.round(side.getBoundingClientRect().right),
    winButtonsRight: Math.round(document.querySelector('.win-controls').getBoundingClientRect().right)
  };
})()
