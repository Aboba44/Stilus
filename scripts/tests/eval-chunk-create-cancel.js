(async () => {
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const st = window.__stilus;
  window.__stilusAction('project-create-large');
  document.getElementById('chunk-world-size').value = '8192';
  document.getElementById('chunk-world-size').dispatchEvent(new Event('input', { bubbles: true }));
  document.getElementById('chunk-preview-build').click();
  for (let i = 0; i < 600 && document.getElementById('chunk-wizard-create').disabled; i++) await wait(100);
  document.getElementById('chunk-wizard-create').click();
  const progress = document.getElementById('chunk-progress');
  if (progress.hidden) throw new Error('Экран выполнения не открылся');
  for (let i = 0; i < 600 && Number(document.getElementById('chunk-progress-done').textContent.split('/')[0].trim()) < 4; i++) await wait(100);
  const before = document.getElementById('chunk-progress-done').textContent;
  if (Number(before.split('/')[0].trim()) < 1) throw new Error('Генерация чанков не началась');
  document.getElementById('chunk-progress-cancel').click();
  for (let i = 0; i < 300 && st.generating; i++) await wait(100);
  if (st.generating || !progress.hidden) throw new Error('Отмена не завершилась');
  if (st.chunkProject) throw new Error('После отмены открылся проект');
  return { ok: true, canceledAt: before, project: st.chunkProject };
})()
