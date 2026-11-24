(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const busyEl = document.getElementById('busy');
  const idle = async (limit = 120000) => {
    const t0 = Date.now();
    while (busyEl.classList.contains('show') && Date.now() - t0 < limit) await wait(100);
    return Date.now() - t0;
  };

  const out = {};
  const startEl = document.getElementById('start-screen');
  out.startVisible = !startEl.hidden;
  out.startInputs = document.querySelectorAll('#start-screen [data-gen]').length;
  out.startSummary = document.getElementById('start-gen-summary').textContent;

  // Параметры мира теперь задаются только в панели генератора
  const setGen = (key, value) => {
    const input = document.querySelector(`.panel [data-gen="${key}"]`);
    input.value = String(value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };
  setGen('land', 32);
  setGen('plates', 12);
  setGen('continents', 3);
  out.collapsedSummary = document.getElementById('gen-summary').textContent;
  out.startSummarySynced = document.getElementById('start-gen-summary').textContent.includes('32%');

  const t0 = performance.now();
  document.getElementById('start-create').click();
  await wait(150);
  out.startHiddenAfterClick = startEl.hidden;
  await idle(150000);
  out.generateMs = Math.round(performance.now() - t0);

  out.size = document.getElementById('meta-size').textContent;
  out.world = document.getElementById('meta-world').textContent;
  out.history = document.getElementById('meta-history').textContent;
  out.dirty = document.getElementById('status-dirty').textContent;
  out.startHiddenFinal = startEl.hidden;

  return out;
})()
