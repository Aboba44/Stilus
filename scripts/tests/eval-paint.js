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

  const frame = () => Promise.race([
    new Promise((r) => requestAnimationFrame(r)),
    new Promise((r) => setTimeout(r, 60))
  ]);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  // карта создаётся со стартового экрана: горячие клавиши и история работают
  // только на открытой карте
  document.querySelectorAll('#start-sizes .size-option')[0].click();
  document.getElementById('start-create').click();
  await wait(7000);

  // 1. кисть суши: полуостров от центра вправо
  // меряем синхронную работу обработчика, а не ожидание кадра:
  // окно автотеста может быть перекрыто, и rAF тогда не тикает
  const pts = [];
  for (let i = 0; i <= 30; i++) {
    pts.push([rect.width * 0.45 + i * 7, rect.height * 0.5 + Math.sin(i / 3.2) * 34]);
  }
  let strokeCpu = 0;
  send('pointerdown', pts[0][0], pts[0][1]);
  for (const p of pts.slice(1)) {
    const t = performance.now();
    send('pointermove', p[0], p[1]);
    strokeCpu += performance.now() - t;
    await frame();
  }
  send('pointerup', pts[pts.length - 1][0], pts[pts.length - 1][1]);
  const strokeMs = strokeCpu;

  // 2. кисть воды: прорезаем залив — для этого нужен именно инструмент «Вода»
  document.querySelector('.tool[data-tool="water"]').click();
  let erodeCpu = 0;
  send('pointerdown', rect.width * 0.55, rect.height * 0.42);
  for (let i = 0; i <= 20; i++) {
    const t = performance.now();
    send('pointermove', rect.width * 0.55 + i * 9, rect.height * 0.42 + i * 3);
    erodeCpu += performance.now() - t;
    await frame();
  }
  send('pointerup', rect.width * 0.55 + 180, rect.height * 0.42 + 60);
  const erodeMs = erodeCpu;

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
