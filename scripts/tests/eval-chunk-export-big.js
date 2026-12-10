/* Тестовый проект готовится отдельно в STILUS_TEST_DIR/project.stilus. */
(async () => {
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const st = window.__stilus;
  const beforeOpen = await window.api.memory();
  window.__stilusAction('project-open');
  for (let i = 0; i < 600 && !st.chunkProject; i++) await wait(100);
  if (!st.chunkProject || st.doc.w !== 32768 || st.doc.h !== 32768) throw new Error('Большой проект не открылся');
  while (document.getElementById('busy').classList.contains('show')) await wait(100);
  const afterOpen = await window.api.memory();
  const points = [[0,0],[1023,63],[1024,63],[1023,64],[1024,64],
    [16383,16383],[16384,16383],[16383,16384],[16384,16384],[32767,32767]];
  const samples = [];
  for (const [x,y] of points) {
    const sx = Math.floor(x / 256) * 256, sy = Math.floor(y / 256) * 256;
    const canvas = document.createElement('canvas'); canvas.width = 256; canvas.height = 256;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(256, 256);
    st.doc.renderInto(img, 256, 256, sx, sy, 1, 1);
    ctx.putImageData(img, 0, 0);
    samples.push({x,y,rgba:[...ctx.getImageData(x - sx, y - sy, 1, 1).data]});
  }
  console.log('BIG_EXPORT_REFERENCE ' + JSON.stringify(samples));
  let peakMB = 0, peak = null;
  const measure = async () => { try { const m = await window.api.memory(); if (m.workingSetMB > peakMB) { peakMB = m.workingSetMB; peak = m; } } catch (_) {} };
  await measure();
  const monitor = setInterval(measure, 5000);
  const report = setInterval(async () => {
    const m = await window.api.memory();
    console.log('BIG_EXPORT_MEMORY ' + JSON.stringify({ seconds: Math.round((performance.now() - t0) / 1000),
      workingSetMB: m.workingSetMB, privateMB: m.privateMB, byType: m.byType }));
  }, 60000);
  const t0 = performance.now();
  window.__stilusAction('export');
  await wait(300);
  const busy = document.getElementById('busy');
  while (busy.classList.contains('show')) await wait(1000);
  clearInterval(monitor);
  clearInterval(report);
  await measure();
  const status = document.getElementById('status-dirty').textContent;
  if (!status.includes('PNG')) throw new Error('Экспорт не подтвердил сохранение: ' + status);
  return {ok:true,seconds:Math.round((performance.now()-t0)/1000),beforeOpen,afterOpen,peak,samples,status};
})()
