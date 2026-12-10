(async () => {
  const wizard = document.getElementById('chunk-wizard');
  window.__stilusAction('project-create-large');
  if (wizard.hidden) throw new Error('Мастер не открылся');
  const size = document.getElementById('chunk-world-size');
  const type = document.getElementById('chunk-world-type');
  const land = document.getElementById('chunk-world-land');
  const islands = document.getElementById('chunk-world-islands');
  const summary = document.getElementById('chunk-wizard-summary');
  const clusters = wizard.querySelector('[data-chunk-param="clusters"]');
  const continents = wizard.querySelector('[data-chunk-param="continents"]');
  for (const option of type.options) {
    type.value = option.value;
    type.dispatchEvent(new Event('change', { bubbles: true }));
    if (clusters.disabled !== (option.value !== 'clusters') || continents.disabled) {
      throw new Error('Неверный доступ к настройкам у ' + option.value);
    }
  }
  size.value = '8192'; size.dispatchEvent(new Event('input', { bubbles: true }));
  const aspect = document.getElementById('chunk-world-aspect');
  aspect.value = '2'; aspect.dispatchEvent(new Event('input', { bubbles: true }));
  type.value = 'ocean'; type.dispatchEvent(new Event('change', { bubbles: true }));
  if (Number(land.value) !== 9 || Number(islands.value) !== 42) throw new Error('Пресет мира не применился');
  const compactSummary = summary.textContent.replace(/[^0-9×]/g, '');
  if (!summary.textContent.includes('32') || !compactSummary.includes('8192×4096')) throw new Error('Оценка не пересчитала формат 2:1: ' + summary.textContent);
  document.getElementById('chunk-world-seed-roll').click();
  const seed = Number(document.getElementById('chunk-world-seed').value);
  if (!(seed > 0)) throw new Error('Seed не обновился');
  const advanced = document.querySelector('[data-chunk-param="mainSize"]');
  advanced.value = '170'; advanced.dispatchEvent(new Event('input', { bubbles: true }));
  if (!document.getElementById('chunk-type-state').textContent.includes('изменённый')) throw new Error('Ручная настройка не помечена');
  document.getElementById('chunk-preview-build').click();
  for (let i = 0; i < 600 && document.getElementById('chunk-wizard-create').disabled; i++) await new Promise(r => setTimeout(r, 100));
  if (document.getElementById('chunk-wizard-create').disabled) throw new Error('Превью не построилось');
  if (window.__stilus.chunkPreview.world.params.silhouette !== 'islands') throw new Error('Профиль островного мира не дошёл до генератора');
  return { ok: true, size: Number(size.value), aspect: Number(aspect.value), type: type.value, land: Number(land.value), islands: Number(islands.value), seed, preview: true, summary: summary.textContent.replace(/\s+/g, ' ').trim() };
})()
