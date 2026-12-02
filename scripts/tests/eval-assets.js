/**
 * Библиотека ассетов в окне: список без пикселей, виртуализация, миниатюры,
 * загрузка полной картинки по выбору.
 *
 * Запуск (своя папка настроек и желательно синтетическая библиотека):
 *   node scripts/make-asset-library.js 1000 --out shots/assetlib
 *   $env:STILUS_SHOT="shots/assetlib/eval.png"
 *   $env:STILUS_EVAL_FILE="scripts/tests/eval-assets.js"
 *   $env:STILUS_USER_DATA="shots/assetlib/userdata"
 *   $env:STILUS_TEST_DIR="shots/assetlib/files"
 *   node scripts/launch.js
 */
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const st = window.__stilus;
  const out = { fails: [] };
  const fail = (m) => out.fails.push(m);
  const check = (cond, m) => { if (!cond) fail(m); };

  for (let i = 0; i < 400 && !st.assetsLoaded; i++) await wait(50);
  check(st.assetsLoaded, 'библиотека не загрузилась');
  out.count = st.assets.length;
  check(out.count > 0, 'библиотека пуста');
  out.withImg = st.assets.filter((a) => a.img).length;
  check(out.withImg === 0, `на старте уже декодировано ${out.withImg} полных картинок`);

  const panel = document.getElementById('asset-grid');
  out.panelTiles = panel.querySelectorAll('.asset-tile').length;
  check(out.panelTiles <= 80, `панель создала ${out.panelTiles} плиток`);
  out.panelSpacers = panel.querySelectorAll('.asset-spacer').length;

  await wait(1500);
  out.thumbs = panel.querySelectorAll('img[src^="blob:"]').length;
  out.mem = await window.api.memory();

  const t0 = performance.now();
  document.querySelector('[data-action="open-browser"]').click();
  for (let i = 0; i < 80 && !document.querySelector('#browser-grid .sprite-cell'); i++) await wait(50);
  out.openBrowserMs = Math.round(performance.now() - t0);
  out.browserTiles = document.querySelectorAll('#browser-grid .sprite-tile').length;
  out.browserNodes = document.querySelectorAll('#browser-grid *').length;
  check(out.browserTiles > 0, 'окно не показало ни одного символа');
  check(out.browserNodes < 700, `окно создало ${out.browserNodes} узлов`);
  check(out.openBrowserMs < 1000, `окно открывалось ${out.openBrowserMs} мс`);

  const grid = document.getElementById('browser-grid');
  grid.scrollTop = 1e9;
  await wait(600);
  out.bottomTiles = document.querySelectorAll('#browser-grid .sprite-tile').length;
  check(out.bottomTiles > 0, 'внизу списка окно пустое');

  const first = document.querySelector('#browser-grid .sprite-tile');
  if (first) {
    first.click();
    await wait(200);
    for (let i = 0; i < 120 && !(st.selectedAsset && st.selectedAsset.img); i++) await wait(50);
    out.selected = st.selectedAsset ? st.selectedAsset.rel : null;
    out.selectedImg = !!(st.selectedAsset && st.selectedAsset.img);
    out.selectedSize = st.selectedAsset ? `${st.selectedAsset.w}x${st.selectedAsset.h}` : null;
    check(out.selectedImg, 'полная картинка не загрузилась после выбора');
  } else {
    fail('нет плитки для выбора');
  }

  return out;
})()
