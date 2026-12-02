(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const frame = () => Promise.race([
    new Promise((r) => requestAnimationFrame(r)),
    new Promise((r) => setTimeout(r, 60))
  ]);
  const st = window.__stilus;
  const out = {};

  document.querySelectorAll('#start-sizes .size-option')[0].click();
  document.getElementById('start-create').click();
  await wait(6500);

  const canvas = document.getElementById('view');
  const rect = canvas.getBoundingClientRect();
  const at = (fx, fy) => ({ x: rect.width * fx, y: rect.height * fy });
  const down = (p, opts = {}) => canvas.dispatchEvent(new PointerEvent('pointerdown', {
    clientX: rect.left + p.x, clientY: rect.top + p.y, bubbles: true,
    pointerId: 5, isPrimary: true, pointerType: 'mouse', button: 0, buttons: 1, ...opts
  }));
  const up = (p, opts = {}) => canvas.dispatchEvent(new PointerEvent('pointerup', {
    clientX: rect.left + p.x, clientY: rect.top + p.y, bubbles: true,
    pointerId: 5, isPrimary: true, pointerType: 'mouse', button: 0, buttons: 0, ...opts
  }));
  const move = (p, opts = {}) => canvas.dispatchEvent(new PointerEvent('pointermove', {
    clientX: rect.left + p.x, clientY: rect.top + p.y, bubbles: true,
    pointerId: 5, isPrimary: true, pointerType: 'mouse', button: 0, buttons: 1, ...opts
  }));

  // мелкий штамп, чтобы символы не перекрывались
  const size = document.getElementById('stamp-size');
  size.value = '60';
  size.dispatchEvent(new Event('input', { bubbles: true }));
  document.querySelector('.asset-tile').click();
  // Ждём именно картинку, а не фиксированные 150 мс: библиотека ленивая.
  for (let i = 0; i < 100 && !(st.selectedAsset && st.selectedAsset.img); i++) await wait(50);

  const spots = [[0.35, 0.35], [0.45, 0.35], [0.55, 0.35], [0.65, 0.35]];
  for (const [fx, fy] of spots) {
    down(at(fx, fy));
    up(at(fx, fy));
    await wait(120);
  }
  out.placed = st.stamps.length;

  document.querySelector('.tool[data-tool="select"]').click();
  await wait(100);

  // рамка вокруг первых двух
  const start = at(0.30, 0.25);
  const end = at(0.50, 0.45);
  down(start);
  for (let i = 1; i <= 6; i++) {
    move({ x: start.x + ((end.x - start.x) * i) / 6, y: start.y + ((end.y - start.y) * i) / 6 });
    await frame();
  }
  up(end);
  await wait(150);
  out.selectedByMarquee = st.sel.length;
  out.marqueeHint = document.getElementById('status-hint').textContent;

  const picked = () => st.stamps.filter((s) => st.sel.includes(s.id));
  const before = picked().map((s) => ({ x: s.x, y: s.y, scale: s.scale, rot: s.rot }));

  // перетаскивание двигает оба
  const grab = at(0.35, 0.35);
  down(grab);
  for (let i = 1; i <= 5; i++) {
    move({ x: grab.x + i * 8, y: grab.y + i * 4 });
    await frame();
  }
  up({ x: grab.x + 40, y: grab.y + 20 });
  await wait(200);
  const afterMove = picked().map((s) => ({ x: s.x, y: s.y }));
  out.bothMoved = afterMove.length === 2 &&
    Math.abs((afterMove[0].x - before[0].x) - (afterMove[1].x - before[1].x)) < 1.5 &&
    Math.abs((afterMove[0].y - before[0].y) - (afterMove[1].y - before[1].y)) < 1.5;

  // размер группы
  window.dispatchEvent(new KeyboardEvent('keydown', { key: ']', bubbles: true }));
  await wait(80);
  window.dispatchEvent(new KeyboardEvent('keydown', { key: ']', bubbles: true }));
  await wait(120);
  const afterScale = picked().map((s) => s.scale);
  out.bothScaled = afterScale.every((v, i) => v > before[i].scale * 1.05);

  // поворот группы
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', bubbles: true }));
  await wait(150);
  const afterRot = picked().map((s) => s.rot);
  out.bothRotated = afterRot.every((v, i) => Math.abs(v - before[i].rot - 0.0873) < 0.001);

  // удаление группы и отмена
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
  await wait(200);
  out.leftAfterDelete = st.stamps.length;
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
  await wait(300);
  out.leftAfterUndo = st.stamps.length;

  // Shift-клик добавляет к выделению (координаты берём у самих спрайтов —
  // после сдвига и поворота они уже не там, где ставились)
  const tapStamp = async (s, shift) => {
    const p = st.view.worldToScreen(s.x, s.y);
    const common = {
      clientX: rect.left + p.x, clientY: rect.top + p.y, bubbles: true,
      pointerId: 5, isPrimary: true, pointerType: 'mouse', shiftKey: !!shift
    };
    canvas.dispatchEvent(new PointerEvent('pointerdown', { ...common, button: 0, buttons: 1 }));
    canvas.dispatchEvent(new PointerEvent('pointerup', { ...common, button: 0, buttons: 0 }));
    await wait(140);
  };
  await tapStamp(st.stamps[0]);
  await tapStamp(st.stamps[2], true);
  out.shiftAdds = st.sel.length;

  return out;
})()
