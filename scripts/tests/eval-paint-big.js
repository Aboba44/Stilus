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

  // создаём карту «Мир» и приближаемся в море
  const options = document.querySelectorAll('#start-sizes .size-option');
  options[options.length - 1].click();
  document.getElementById('start-create').click();
  await wait(300);
  await idle(300000);
  await wait(500);

  const st = window.__stilus;
  const doc = st.doc;
  // точка в океане рядом с землёй
  let px = doc.w * 0.5;
  let py = doc.h * 0.5;
  outer:
  for (let y = Math.floor(doc.h * 0.25); y < doc.h * 0.75; y += 15) {
    for (let x = Math.floor(doc.w * 0.25); x < doc.w * 0.75; x += 15) {
      if (doc.mask[y * doc.w + x] <= 127) { px = x; py = y; break outer; }
    }
  }
  st.view.cx = px;
  st.view.cy = py;
  st.view.zoom = 1;
  st.view.resetTiles();
  st.view.draw(doc, { grid: false, stamps: [], ghost: null, brush: null });
  for (let i = 0; i < 60 && st.view.pump(doc, 20); i++) { await frame(); st.view.draw(doc, { grid: false, stamps: [], ghost: null, brush: null }); }
  await wait(400);

  const canvas = document.getElementById('view');
  const rect = canvas.getBoundingClientRect();
  const send = (type, x, y) => canvas.dispatchEvent(new PointerEvent(type, {
    clientX: rect.left + x, clientY: rect.top + y, bubbles: true, pointerId: 11,
    isPrimary: true, pointerType: 'mouse', button: 0, buttons: 1
  }));

  const cx = rect.width * 0.5;
  const cy = rect.height * 0.5;
  const t0 = performance.now();
  send('pointerdown', cx - 120, cy - 40);
  for (let i = 0; i < 24; i++) {
    send('pointermove', cx - 120 + i * 10, cy - 40 + Math.sin(i / 4) * 40);
    await frame();
  }
  send('pointerup', cx + 120, cy - 40);
  const paintMs = (performance.now() - t0) / 24;

  await wait(1200);
  st.view.draw(doc, { grid: false, stamps: [], ghost: null, brush: null });
  return { paintMsPerMove: +paintMs.toFixed(1), zoom: st.view.zoom, tiles: st.view.tiles.size };
})()
