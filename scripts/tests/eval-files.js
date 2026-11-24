(async () => {
  const frame = () => Promise.race([
    new Promise((r) => requestAnimationFrame(r)),
    new Promise((r) => setTimeout(r, 60))
  ]);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const canvas = document.getElementById('view');
  const rect = canvas.getBoundingClientRect();
  const send = (type, x, y, extra) => canvas.dispatchEvent(new PointerEvent(type, Object.assign({
    clientX: rect.left + x,
    clientY: rect.top + y,
    bubbles: true,
    pointerId: 9,
    isPrimary: true,
    pointerType: 'mouse',
    button: 0,
    buttons: 1
  }, extra || {})));

  // рисуем полуостров
  send('pointerdown', rect.width * 0.3, rect.height * 0.4);
  for (let i = 0; i < 25; i++) {
    send('pointermove', rect.width * 0.3 + i * 10, rect.height * 0.4 + Math.sin(i / 3) * 30);
    await frame();
  }
  send('pointerup', rect.width * 0.3 + 250, rect.height * 0.4);

  const dirtyAfterPaint = document.getElementById('status-dirty').textContent;

  document.querySelector('[data-action="save"]').click();
  await wait(1500);
  const dirtyAfterSave = document.getElementById('status-dirty').textContent;
  const docName = document.getElementById('doc-name').textContent;

  document.querySelector('[data-action="export"]').click();
  await wait(3000);
  const statusAfterExport = document.getElementById('status-dirty').textContent;

  document.querySelector('[data-action="open"]').click();
  await wait(4000);

  return {
    dirtyAfterPaint,
    dirtyAfterSave,
    docName,
    statusAfterExport,
    metaSize: document.getElementById('meta-size').textContent,
    metaHistory: document.getElementById('meta-history').textContent,
    docNameAfterOpen: document.getElementById('doc-name').textContent,
    dirtyAfterOpen: document.getElementById('status-dirty').textContent
  };
})()
