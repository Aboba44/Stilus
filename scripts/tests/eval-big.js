(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const frame = () => Promise.race([
    new Promise((r) => requestAnimationFrame(r)),
    new Promise((r) => setTimeout(r, 60))
  ]);
  const busyEl = document.getElementById('busy');
  const idle = async (limit = 300000) => {
    const t0 = Date.now();
    while (busyEl.classList.contains('show') && Date.now() - t0 < limit) await wait(100);
    return Date.now() - t0;
  };

  const out = { memBefore: await window.api.memory() };

  // выбираем самый большой размер и создаём мир
  const options = document.querySelectorAll('#start-sizes .size-option');
  out.sizeOptions = options.length;
  options[options.length - 1].click();
  const t0 = performance.now();
  document.getElementById('start-create').click();
  await wait(200);
  await idle(300000);
  out.generateMs = Math.round(performance.now() - t0);
  out.metaSize = document.getElementById('meta-size').textContent;
  await frame();
  out.tilesAfterFirstDraw = window.__view ? window.__view.renderedTiles : null;

  // рисование кистью: 20 движений
  const canvas = document.getElementById('view');
  const rect = canvas.getBoundingClientRect();
  const send = (type, x, y, extra) => canvas.dispatchEvent(new PointerEvent(type, Object.assign({
    clientX: rect.left + x, clientY: rect.top + y, bubbles: true, pointerId: 5,
    isPrimary: true, pointerType: 'mouse', button: 0, buttons: 1
  }, extra || {})));

  send('pointerdown', rect.width * 0.4, rect.height * 0.4);
  const paintStart = performance.now();
  for (let i = 0; i < 20; i++) {
    send('pointermove', rect.width * 0.4 + i * 12, rect.height * 0.4 + Math.sin(i / 3) * 25);
    await frame();
  }
  send('pointerup', rect.width * 0.4 + 240, rect.height * 0.4);
  out.paintMsPerMove = +((performance.now() - paintStart) / 20).toFixed(1);

  // зум и панорама
  const zoomStart = performance.now();
  for (let i = 0; i < 10; i++) {
    canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: -120, clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2, bubbles: true, cancelable: true }));
    await frame();
  }
  out.zoomMsPerFrame = +((performance.now() - zoomStart) / 10).toFixed(1);

  const panStart = performance.now();
  send('pointerdown', rect.width / 2, rect.height / 2, { button: 1, buttons: 4 });
  for (let i = 0; i < 15; i++) {
    send('pointermove', rect.width / 2 + i * 10, rect.height / 2 + i * 4, { button: 1, buttons: 4 });
    await frame();
  }
  send('pointerup', rect.width / 2 + 150, rect.height / 2 + 60, { button: 1, buttons: 4 });
  out.panMsPerFrame = +((performance.now() - panStart) / 15).toFixed(1);

  if (performance.memory) {
    out.memAfterMB = Math.round(performance.memory.usedJSHeapSize / 1048576);
    out.memLimitMB = Math.round(performance.memory.jsHeapSizeLimit / 1048576);
  }
  out.memAfter = await window.api.memory();
  out.zoom = document.getElementById('zoom-label').textContent;
  return out;
})()
