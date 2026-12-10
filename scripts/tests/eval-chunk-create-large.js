(async () => {
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const coarseW = 64, coarseH = 64, w = 2048, h = 2048;
  const mask = new Uint8Array(coarseW * coarseH);
  for (let y = 0; y < coarseH; y++) for (let x = 0; x < coarseW; x++) {
    if ((x - 31.5) ** 2 + (y - 31.5) ** 2 < 250) mask[y * coarseW + x] = 255;
  }
  const progress = [];
  window.api.onProjectCreateProgress(p => progress.push(p.done));
  const made = await window.api.createLargeProject({
    w, h, coarseW, coarseH, seed: 771, coarseMask: mask,
    index: { palette: window.__stilus.palette, world: { seed: 771, params: {} }, hydro: null, labels: [], mapLayers: [] }
  });
  if (!made.ok) throw new Error(made.error || 'Проект не создан');
  const direct = [];
  for (let cy = 0; cy < 2; cy++) for (let cx = 0; cx < 2; cx++) direct.push(!!window.api.readChunk(cx, cy, 0));
  if (direct.some(v => !v)) throw new Error('Main не читает один из созданных чанков: ' + direct.join(','));
  window.__stilusAction('project-open');
  for (let i = 0; i < 300 && !window.__stilus.chunkProject; i++) await wait(100);
  while (document.getElementById('busy').classList.contains('show')) await wait(100);
  const doc = window.__stilus.doc;
  if (!doc || doc.w !== w || doc.h !== h || doc.mask) throw new Error('Открылся не чанковый документ');
  const level = doc.levelMask(0);
  const samples = [[900,900],[1150,900],[900,1150],[1150,1150]].map(([x,y]) => level.data[y * level.w + x]);
  if (samples.some(v => v < 128)) throw new Error('После открытия пропал квадрант: ' + samples.join(','));
  return { ok: true, w: doc.w, h: doc.h, chunks: made.chunks, stored: made.stored, progress: progress.length, samples };
})()
