/** Проверка компактного меню «Файл» и новых файловых команд. */
(async () => {
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  document.getElementById('start-screen').hidden = true;
  document.getElementById('file-menu-toggle').click();
  await wait(250);

  const popup = document.getElementById('file-menu-popup');
  const actions = Array.from(popup.querySelectorAll('[data-action]')).map((button) => button.dataset.action);
  const recent = document.getElementById('file-recent-list');
  const result = {
    menuOpen: !popup.hidden,
    topLevelFileButtons: document.querySelectorAll('.topbar > [data-action="new"], .topbar > [data-action="open"], .topbar > [data-action="save"], .topbar > [data-action="save-as"], .topbar > [data-action="export"]').length,
    actions,
    recentReady: recent.children.length > 0,
    compactWidth: document.getElementById('file-menu').getBoundingClientRect().width
  };
  const required = ['new', 'open', 'save', 'save-as', 'import-map', 'export', 'reveal-project'];
  result.ok = result.menuOpen && result.topLevelFileButtons === 0 && result.recentReady &&
    result.compactWidth < 100 && required.every((action) => actions.includes(action));
  window.__stilusEval = result;
  return result;
})()
