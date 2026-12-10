(async () => {
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const st = window.__stilus;
  const progress = [];
  window.api.onProjectCreateProgress(p => progress.push({ done: p.done, total: p.total, stored: p.stored }));
  window.__stilusAction('project-create-large');
  const wizard = document.getElementById('chunk-wizard');
  if (wizard.hidden) throw new Error('Мастер чанков не открылся');
  document.getElementById('chunk-world-size').value = '32768';
  document.getElementById('chunk-world-size').dispatchEvent(new Event('input', { bubbles: true }));
  document.getElementById('chunk-preview-build').click();
  for (let i = 0; i < 3600 && document.getElementById('chunk-wizard-create').disabled; i++) await wait(500);
  document.getElementById('chunk-wizard-create').click();
  for (let i = 0; i < 3600 && !st.chunkProject; i++) await wait(500);
  if (!st.chunkProject) throw new Error('Большой проект не создался за 30 минут');
  while (document.getElementById('busy').classList.contains('show')) await wait(250);
  const doc = st.doc;
  if (!doc || doc.w !== 32768 || doc.h !== 32768 || doc.mask) throw new Error('Открылся не большой ChunkDoc');
  const last = progress[progress.length - 1];
  if (!last || last.done !== 1024 || last.total !== 1024) throw new Error('Нет полного прогресса 1024/1024');
  const mem = await window.api.memory();
  return { ok: true, w: doc.w, h: doc.h, chunks: doc.chunkCount, progressEvents: progress.length, stored: last.stored, memory: mem };
})()
