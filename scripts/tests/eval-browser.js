(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const st = window.__stilus;
  const out = {};

  document.querySelectorAll('#start-sizes .size-option')[0].click();
  document.getElementById('start-create').click();
  await wait(6500);

  // начинаем с чистого избранного, чтобы проверки не зависели от машины
  await window.api.setFavorites([]);
  st.favorites = [];
  document.querySelector('[data-action="open-browser"]').click();
  await wait(400);

  const browser = document.getElementById('symbols-browser');
  out.browserOpen = !browser.hidden;
  out.tiles = document.querySelectorAll('.sprite-tile').length;
  out.groupItems = Array.from(document.querySelectorAll('.browser-group span')).map((s) => s.textContent);
  out.favGroupCount = document.querySelector('.browser-group:nth-child(2) b').textContent;

  // поиск в большом окне
  const bsearch = document.getElementById('browser-search');
  bsearch.value = 'peak';
  bsearch.dispatchEvent(new Event('input', { bubbles: true }));
  await wait(250);
  out.tilesForPeak = document.querySelectorAll('.sprite-tile').length;
  out.panelSearchSynced = document.getElementById('asset-search').value;
  bsearch.value = '';
  bsearch.dispatchEvent(new Event('input', { bubbles: true }));
  await wait(250);

  // группа trees
  const nav = Array.from(document.querySelectorAll('.browser-group'));
  nav.find((b) => b.querySelector('span').textContent === 'trees').click();
  await wait(250);
  out.tilesInTrees = document.querySelectorAll('.sprite-tile').length;

  // звёздочка: первый символ в группе
  const firstCell = document.querySelector('.sprite-cell');
  const firstRel = firstCell.querySelector('.sprite-tile').dataset.rel;
  firstCell.querySelector('.sprite-star').click();
  await wait(250);
  out.favoriteAdded = st.favorites.includes(firstRel);
  out.starPressed = document.querySelector(`.sprite-star[data-rel="${firstRel}"]`).getAttribute('aria-pressed');
  out.panelFavChip = Array.from(document.querySelectorAll('.asset-group')).map((b) => b.textContent).find((t) => t.startsWith('★')) || null;
  out.storedFavorites = await window.api.getFavorites();

  // фильтр «Избранное»
  Array.from(document.querySelectorAll('.browser-group'))
    .find((b) => b.querySelector('span').textContent.includes('Избранное')).click();
  await wait(250);
  out.tilesInFavorites = document.querySelectorAll('.sprite-tile').length;
  out.favoriteTileRel = document.querySelector('.sprite-tile').dataset.rel;

  // выбор символа закрывает окно и включает инструмент «Символ»
  document.querySelector('.sprite-tile').click();
  await wait(300);
  out.closedAfterPick = browser.hidden;
  out.toolAfterPick = document.querySelector('.tool.active')?.dataset.tool;
  out.selectedRel = st.selectedAsset && st.selectedAsset.rel;

  // повторное открытие по клавише Y, снятие звезды
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'y', bubbles: true }));
  await wait(300);
  out.reopenedByKey = !browser.hidden;
  const favCell = document.querySelector('.sprite-cell');
  favCell.querySelector('.sprite-star').click();
  await wait(250);
  out.favoriteRemoved = !st.favorites.includes(firstRel);
  out.storedAfterRemove = await window.api.getFavorites();

  // Esc закрывает
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await wait(200);
  out.closedByEscape = browser.hidden;

  return out;
})()
