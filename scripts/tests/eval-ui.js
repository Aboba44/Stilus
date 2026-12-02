(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const frame = () => Promise.race([
    new Promise((r) => requestAnimationFrame(r)),
    new Promise((r) => setTimeout(r, 60))
  ]);
  const busyEl = document.getElementById('busy');
  const idle = async (limit = 120000) => {
    const t0 = Date.now();
    while (busyEl.classList.contains('show') && Date.now() - t0 < limit) await wait(100);
    return Date.now() - t0;
  };
  const out = {};

  // 1. стартовый экран — единственное место создания мира: ползунки только
  //    здесь, в правой панели их нет, кнопки «Сгенерировать мир» тоже
  const startEl = document.getElementById('start-screen');
  out.startVisible = !startEl.hidden;
  out.sizeOptions = document.querySelectorAll('#start-sizes .size-option').length;
  out.aspectOptions = document.querySelectorAll('#start-aspects .chip').length;
  out.typeOptions = document.querySelectorAll('#world-types .type-option').length;
  out.startGenInputs = document.querySelectorAll('#start-screen [data-gen]').length;
  out.panelGenInputs = document.querySelectorAll('.panel [data-gen]').length;
  out.generateButtons = document.querySelectorAll('[data-action="generate-world"]').length;
  out.startSummary = document.getElementById('sheet-note').textContent.slice(0, 40);

  document.querySelectorAll('#start-sizes .size-option')[0].click();
  document.getElementById('start-create').click();
  await wait(150);
  out.startHiddenAfterClick = startEl.hidden;
  await idle(120000);
  out.metaSize = document.getElementById('meta-size').textContent;
  out.metaWorld = document.getElementById('meta-world').textContent;
  out.metaSeed = document.getElementById('meta-seed').textContent;
  out.dirty = document.getElementById('status-dirty').textContent;

  // 2. символы: выбор плитки включает инструмент «Символ»
  out.assetTiles = document.querySelectorAll('.asset-tile').length;
  const tiles = document.querySelectorAll('.asset-tile');
  if (tiles.length) tiles[0].click();
  // Библиотека ленивая: полноразмерная картинка приходит после выбора.
  for (let i = 0; i < 100 && !(window.__stilus.selectedAsset && window.__stilus.selectedAsset.img); i++) await wait(50);
  out.toolAfterPick = document.querySelector('.tool.active')?.dataset.tool;
  out.hintAfterPick = document.getElementById('status-hint').textContent;

  // 3. штампы на карту
  const canvas = document.getElementById('view');
  const rect = canvas.getBoundingClientRect();
  const tap = (x, y) => {
    const common = {
      clientX: rect.left + x,
      clientY: rect.top + y,
      bubbles: true,
      pointerId: 3,
      isPrimary: true,
      pointerType: 'mouse'
    };
    canvas.dispatchEvent(new PointerEvent('pointerdown', { ...common, button: 0, buttons: 1 }));
    canvas.dispatchEvent(new PointerEvent('pointerup', { ...common, button: 0, buttons: 0 }));
  };
  tap(rect.width * 0.45, rect.height * 0.42);
  await frame();
  tap(rect.width * 0.55, rect.height * 0.55);
  // клики могли прийти до загрузки картинки — символы ставятся, когда она придёт
  const st = window.__stilus;
  for (let i = 0; i < 100 && st.stamps.length < 2; i++) await wait(50);
  out.stampCount = document.getElementById('meta-stamps').textContent;
  out.historyAfterStamps = document.getElementById('meta-history').textContent;

  // 4. одно место для зума: только статусбар
  out.zoomLabel = document.getElementById('zoom-label').textContent;
  out.zoomReadouts = document.querySelectorAll('#zoom-label').length;
  out.topbarZoomControls = document.querySelectorAll('.topbar [data-action^="zoom-"]').length;
  out.statusbarZoomControls = document.querySelectorAll('.statusbar [data-action^="zoom-"]').length;
  out.statusTool = document.getElementById('status-tool').textContent;

  return out;
})()
