/** Проверка компактных кнопок шапки и меню проектных действий. */
(async () => {
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  document.getElementById('start-screen').hidden = true;
  document.getElementById('project-menu-toggle').click();
  await wait(250);

  const popup = document.getElementById('project-menu-popup');
  const panel = document.querySelector('.panel-project');
  const actionNames = Array.from(popup.querySelectorAll('[data-action]'))
    .map((button) => button.dataset.action);
  const result = {
    customizeIconOnly: !document.querySelector('[data-action="open-customize"] span'),
    settingsIconOnly: !document.querySelector('[data-action="open-settings"] span'),
    menuOpen: !popup.hidden,
    menuActions: actionNames,
    panelHasProjectActions: !!panel?.querySelector('[data-action]')
  };

  const required = ['world-sketch', 'project-open', 'project-save', 'project-create-large'];
  result.ok = result.customizeIconOnly && result.settingsIconOnly && result.menuOpen &&
    !result.panelHasProjectActions && required.every((action) => actionNames.includes(action));
  window.__stilusEval = result;
  return result;
})()
