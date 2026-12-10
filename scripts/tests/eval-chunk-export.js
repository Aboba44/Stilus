/* Открыть подготовленный тестовый проект, экспортировать, сравнить участок со стыком. */
(async () => {
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const st = window.__stilus;
  window.__stilusAction('project-open');
  for (let i = 0; i < 300 && !st.chunkProject; i++) await wait(100);
  if (!st.chunkProject) throw new Error('Проект не открыт');
  window.__stilusAction('export');
  await wait(300);
  for (let i = 0; i < 1800 && document.getElementById('busy').classList.contains('show'); i++) await wait(100);
  if (document.getElementById('busy').classList.contains('show')) throw new Error('Экспорт не завершился');
  const root = st.chunkProject.path.replace(/project\.stilus[\\/]?$/i, '');
  const url = 'file:///' + root.replace(/\\/g, '/') + 'export.png?test=' + Date.now();
  const image = new Image();
  await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = () => reject(new Error('PNG не открыт')); image.src = url; });
  if (image.width !== st.doc.w || image.height !== st.doc.h) throw new Error('Размер PNG неверен');
  const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 128;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(image, 768, 448, 512, 128, 0, 0, 512, 128);
  const actual = ctx.getImageData(0, 0, 512, 128).data;
  let diff = 0;
  for (let rx = 0; rx < 512; rx += 256) {
    const img = ctx.createImageData(256, 256);
    st.doc.renderInto(img, 256, 256, 768 + rx, 384, 1, 1);
    for (let yy = 0; yy < 128; yy++) for (let xx = 0; xx < 256; xx++) {
      const a = (yy * 512 + rx + xx) * 4, b = ((yy + 64) * 256 + xx) * 4;
      for (let c = 0; c < 4; c++) if (actual[a + c] !== img.data[b + c]) { diff++; break; }
    }
  }
  if (diff) throw new Error('Различия пикселей: ' + diff);
  return { ok: true, width: image.width, height: image.height, diff };
})()
