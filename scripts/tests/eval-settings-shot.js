(async () => {
  // Снимок панели «Настройки»: видно строку языка над списком клавиш.
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const btn = document.querySelector('[data-action="open-settings"]');
  if (btn) btn.click();
  await wait(600);
  const chips = document.querySelectorAll('#lang-chips [data-lang]').length;
  const active = document.querySelector('#lang-chips .chip.active');
  return {
    opened: !document.getElementById('settings-modal').hidden,
    chips,
    activeMode: active ? active.dataset.lang : null,
    langLabel: document.querySelector('.settings-lang .settings-note').textContent,
    rows: document.querySelectorAll('#settings-list .settings-row').length
  };
})()
