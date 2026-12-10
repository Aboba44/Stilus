/** Экран масштаба и временная линейка. */
(async () => {
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const advanced = document.getElementById('start-advanced');
  advanced.open = true;
  document.querySelector('[data-start-advanced-tab="water"]').click();
  const exact = document.getElementById('world-width-km');
  exact.value = '1000000';
  exact.dispatchEvent(new Event('change', { bubbles: true }));
  const widthOk = window.__stilus.gen.widthKm === 1000000 &&
    document.querySelector('[data-gen-val="widthKm"]').textContent.includes('1');

  const empty = document.getElementById('start-empty');
  empty.checked = true;
  empty.dispatchEvent(new Event('change', { bubbles: true }));
  document.getElementById('start-create').click();
  for (let i = 0; i < 100 && !document.getElementById('start-screen').hidden; i++) await wait(50);
  document.querySelector('[data-tool="ruler"]').click();
  const canvas = document.getElementById('view');
  const rect = canvas.getBoundingClientRect();
  const fire = (type, x, y) => canvas.dispatchEvent(new PointerEvent(type, {
    bubbles: true, pointerId: 1, pointerType: 'mouse', button: 0,
    clientX: rect.left + x, clientY: rect.top + y
  }));
  fire('pointerdown', rect.width * 0.35, rect.height * 0.45);
  fire('pointermove', rect.width * 0.65, rect.height * 0.55);
  const live = window.__stilus.ruler && !window.__stilus.ruler.done;
  fire('pointerdown', rect.width * 0.65, rect.height * 0.55);
  const done = window.__stilus.ruler && window.__stilus.ruler.done;
  const hint = document.getElementById('status-hint').textContent;
  const result = { width: window.__stilus.gen.widthKm, docWidth: window.__stilus.doc?.world?.params?.widthKm, widthOk, tool: window.__stilus.tool, live: !!live, done: !!done, hint };
  result.ok = widthOk && result.docWidth === 1000000 && result.tool === 'ruler' && live && done && /км|km/.test(hint);
  window.__stilusEval = result;
  return result;
})()
