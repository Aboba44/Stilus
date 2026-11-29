(async () => {
  // Снимок «Оформление → Интерфейс»: темы и подписи полей на английском.
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const btn = document.querySelector('[data-action="open-customize"]');
  if (btn) btn.click();
  await wait(400);
  const tab = document.querySelector('#cust-nav [data-cust-tab="ui"]');
  if (tab) tab.click();
  await wait(400);
  return { open: !document.getElementById('customize-modal').hidden, tab: 'ui' };
})()
