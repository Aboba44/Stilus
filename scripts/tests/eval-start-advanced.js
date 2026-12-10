/** Проверка вкладок генератора, удаления готовых размеров и coarse-preview. */
(async () => {
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const until = async (test, timeout = 10000) => {
    const started = Date.now();
    while (!test()) {
      if (Date.now() - started > timeout) throw new Error('таймаут предпросмотра');
      await wait(50);
    }
  };
  const advanced = document.getElementById('start-advanced');
  advanced.open = true;
  const beforeSheet = { ...window.__stilus.sheet };
  const beforeSeed = window.__stilus.seed;
  window.__stilus.gen.land = 59;
  window.__stilus.layers.islands = false;
  document.getElementById('start-world-reset').click();
  document.querySelector('[data-start-advanced-tab="islands"]').click();
  await until(() => document.getElementById('sheet-world-preview').width > 0 && document.getElementById('sheet-preview-state').hidden);
  const visiblePanel = document.querySelector('[data-start-advanced-panel]:not([hidden])');
  const canvas = document.getElementById('sheet-world-preview');
  const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
  let land = 0; let water = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i] > 150) land++; else water++;
  }
  const result = {
    noLegacySizes: !document.getElementById('start-legacy-fold') && !document.getElementById('start-legacy'),
    tab: visiblePanel?.dataset.startAdvancedPanel,
    islandControls: visiblePanel?.querySelectorAll('[data-gen-row="islands"]').length || 0,
    wide: getComputedStyle(advanced).gridColumnEnd === '-1',
    reset: {
      land: window.__stilus.gen.land,
      islands: window.__stilus.layers.islands,
      sheetKept: window.__stilus.sheet.w === beforeSheet.w && window.__stilus.sheet.h === beforeSheet.h,
      seedKept: window.__stilus.seed === beforeSeed
    },
    preview: [canvas.width, canvas.height],
    pixels: { land, water }
  };
  result.ok = result.noLegacySizes && result.tab === 'islands' && result.islandControls === 6 && result.wide &&
    result.reset.land === 22 && result.reset.islands && result.reset.sheetKept && result.reset.seedKept &&
    result.preview[0] > 0 && land > 0 && water > 0;
  window.__stilusEval = result;
  return result;
})()
