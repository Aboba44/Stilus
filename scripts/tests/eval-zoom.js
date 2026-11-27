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
  const options = document.querySelectorAll('#start-sizes .size-option');
  options[options.length - 1].click();
  document.getElementById('start-create').click();
  await wait(200);
  await idle(300000);

  const st = window.__stilus;
  const doc = st.doc;
  // ���� ����� �� ����
  let px = doc.w / 2, py = doc.h / 2;
  outer: for (let y = Math.floor(doc.h * 0.2); y < doc.h * 0.8; y += 20) {
    for (let x = Math.floor(doc.w * 0.2); x < doc.w * 0.8; x += 20) {
      if (doc.mask[y * doc.w + x] > 127) { px = x; py = y; break outer; }
    }
  }
  st.view.cx = px; st.view.cy = py; st.view.zoom = 1;
  st.view.resetTiles();
  const t0 = performance.now();
  st.view.draw(doc, { grid: false, stamps: [], ghost: null, brush: null });
  const firstDraw = performance.now() - t0;
  // ������������ �������
  for (let i = 0; i < 40; i++) { if (!st.view.pump(doc, 20)) break; await frame(); st.view.draw(doc, { grid: false, stamps: [], ghost: null, brush: null }); }
  return { zoom: st.view.zoom, firstDrawMs: Math.round(firstDraw), tiles: st.view.tiles.size, scale: st.view.renderedTiles };
})()
