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
  const send = (type, x, y, button) => canvas.dispatchEvent(new PointerEvent(type, {
    clientX: rect.left + x,
    clientY: rect.top + y,
    bubbles: true,
    pointerId: 11,
    isPrimary: true,
    pointerType: 'mouse',
    button,
    buttons: button === 0 ? 1 : button === 2 ? 2 : 0
  }));
  const tool = (name) => {
    document.querySelector(`[data-tool="${name}"]`).click();
    return document.getElementById('status-hint').textContent;
  };
  const landCount = () => {
    const mask = st.doc.mask;
    let n = 0;
    for (let i = 0; i < mask.length; i++) if (mask[i] > 127) n++;
    return n;
  };
  const stroke = async (button, x0, y0, x1, y1) => {
    send('pointerdown', x0, y0, button);
    for (let i = 1; i <= 10; i++) {
      send('pointermove', x0 + ((x1 - x0) * i) / 10, y0 + ((y1 - y0) * i) / 10, button);
      await frame();
    }
    send('pointerup', x1, y1, button);
    await wait(250);
  };

  const cx = rect.width * 0.5;
  const cy = rect.height * 0.5;

  // 1. Инструмент «Суша»: ЛКМ добавляет сушу, ПКМ не создаёт океан
  out.hintLand = tool('land');
  const beforeRmb = landCount();
  await stroke(2, cx - 120, cy - 80, cx + 120, cy - 80);
  out.rmbInLandModeChangedMask = landCount() !== beforeRmb;

  const beforeLmb = landCount();
  await stroke(0, cx - 120, cy + 60, cx + 120, cy + 60);
  out.lmbInLandModeAddsLand = landCount() > beforeLmb;

  // 2. Инструмент «Вода»: ЛКМ убирает сушу, ПКМ ничего не делает
  out.hintWater = tool('water');
  const beforeWaterRmb = landCount();
  await stroke(2, cx - 120, cy + 60, cx + 120, cy + 60);
  out.rmbInWaterModeChangedMask = landCount() !== beforeWaterRmb;

  const beforeWaterLmb = landCount();
  await stroke(0, cx - 120, cy + 60, cx + 120, cy + 60);
  out.lmbInWaterModeRemovesLand = landCount() < beforeWaterLmb;

  // 3. Инструменты: Суша, Вода, Река, Озеро, Символ, Правка, Надпись, Сдвиг
  out.tools = Array.from(document.querySelectorAll('[data-tool]')).map((b) => b.dataset.tool);

  return out;
})()
