(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const busyEl = document.getElementById('busy');
  const idle = async (limit = 120000) => {
    const t0 = Date.now();
    while (busyEl.classList.contains('show') && Date.now() - t0 < limit) await wait(100);
    return Date.now() - t0;
  };
  const activeTool = () => document.querySelector('.tool.active')?.dataset.tool || null;

  // сначала создаём карту со стартового экрана
  document.querySelectorAll('#start-sizes .size-option')[0].click();
  document.getElementById('start-create').click();
  await wait(200);
  await idle(120000);

  // Кнопка «Сгенерировать мир» — действие, а не инструмент:
  // она не должна сбрасывать выбранную кисть и подсказку в статусбаре.
  document.querySelector('.tool[data-tool="water"]').click();
  const before = activeTool();
  const hintBefore = document.getElementById('status-hint').textContent;

  const t0 = performance.now();
  document.querySelector('[data-action="generate-world"]').click();
  await wait(200);
  const during = activeTool();
  const busyShown = busyEl.classList.contains('show');
  await idle(120000);
  const ms = Math.round(performance.now() - t0);

  return {
    before,
    during,
    after: activeTool(),
    busyShown,
    generateMs: ms,
    status: document.getElementById('status-tool').textContent,
    hintUnchanged: document.getElementById('status-hint').textContent === hintBefore,
    meta: document.getElementById('meta-world').textContent
  };
})()
