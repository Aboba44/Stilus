(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const busyEl = document.getElementById('busy');
  const idle = async (limit = 90000) => {
    const t0 = Date.now();
    while (busyEl.classList.contains('show') && Date.now() - t0 < limit) await wait(100);
    return Date.now() - t0;
  };
  const activeTool = () => {
    const a = document.querySelector('.tool.active');
    return a ? a.dataset.tool : null;
  };

  await idle(90000);

  // инструмент не должен сбрасываться кнопкой «Мир»
  document.querySelector('.tool[data-tool="water"]').click();
  const before = activeTool();

  const t0 = performance.now();
  document.querySelector('.tool-gen').click();
  await wait(200);
  const during = activeTool();
  await idle(90000);
  const ms = Math.round(performance.now() - t0);

  // клик по «Мир» не должен ломать рисование
  return {
    before,
    during,
    after: activeTool(),
    generateMs: ms,
    status: document.getElementById('status-tool').textContent,
    meta: document.getElementById('meta-world').textContent
  };
})()
