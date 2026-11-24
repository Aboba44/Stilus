(async () => {
  const canvas = document.getElementById('view');
  const rect = canvas.getBoundingClientRect();
  const send = (type, x, y, extra) => canvas.dispatchEvent(new PointerEvent(type, Object.assign({
    clientX: rect.left + x,
    clientY: rect.top + y,
    bubbles: true,
    pointerId: 7,
    isPrimary: true,
    pointerType: 'mouse',
    button: 0,
    buttons: 1
  }, extra || {})));

  const frame = () => new Promise((r) => requestAnimationFrame(r));

  // 1. кисть суши: полуостров от центра вправо
  const pts = [];
  for (let i = 0; i <= 30; i++) {
    pts.push([rect.width * 0.45 + i * 7, rect.height * 0.5 + Math.sin(i / 3.2) * 34]);
  }
  const t0 = performance.now();
  send('pointerdown', pts[0][0], pts[0][1]);
  for (const p of pts.slice(1)) {
    send('pointermove', p[0], p[1]);
    await frame();
  }
  send('pointerup', pts[pts.length - 1][0], pts[pts.length - 1][1]);
  const strokeMs = performance.now() - t0;

  // 2. кисть воды: прорезаем залив в этом полуострове
  const t1 = performance.now();
  send('pointerdown', rect.width * 0.55, rect.height * 0.42, { button: 2, buttons: 2 });
  for (let i = 0; i <= 20; i++) {
    send('pointermove', rect.width * 0.55 + i * 9, rect.height * 0.42 + i * 3, { button: 2, buttons: 2 });
    await frame();
  }
  send('pointerup', rect.width * 0.55 + 180, rect.height * 0.42 + 60, { button: 2, buttons: 2 });
  const erodeMs = performance.now() - t1;

  // 3. проверка undo: снимок до/после
  const histBefore = document.getElementById('meta-history').textContent;
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
  await frame();
  await frame();
  const histAfter = document.getElementById('meta-history').textContent;

  return {
    strokeMs: Math.round(strokeMs),
    perMoveMs: +(strokeMs / pts.length).toFixed(1),
    erodeMs: Math.round(erodeMs),
    historyBefore: histBefore,
    historyAfter: histAfter,
    dirty: document.getElementById('status-dirty').textContent
  };
})()
