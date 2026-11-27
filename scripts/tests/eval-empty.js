/**
 * Пустой лист: галочка «без генерации» создаёт карту без мира — быстро,
 * без рек, без плит, с честной подписью в блоке «Карта».
 */
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { fails: [] };
  const fail = (m) => out.fails.push(m);

  [...document.querySelectorAll('#start-aspects .chip')].find((b) => b.textContent.trim() === '16:9').click();
  document.querySelector('#start-sizes .size-option[data-step="xs"]').click();

  const empty = document.getElementById('start-empty');
  empty.checked = true;
  empty.dispatchEvent(new Event('change', { bubbles: true }));
  out.createLabel = document.getElementById('start-create').textContent;

  const t0 = performance.now();
  document.getElementById('start-create').click();
  await wait(1200);
  out.createMs = Math.round(performance.now() - t0);
  out.busy = document.getElementById('busy').classList.contains('show');

  const doc = window.__stilus.doc;
  out.doc = {
    w: doc.w,
    h: doc.h,
    world: doc.world,
    landPixels: doc.mask.reduce((a, b) => a + (b > 127 ? 1 : 0), 0)
  };
  out.meta = {
    size: document.getElementById('meta-size').textContent,
    world: document.getElementById('meta-world').textContent,
    seed: document.getElementById('meta-seed').textContent,
    dirty: document.getElementById('status-dirty').textContent
  };
  out.platesAlert = null;

  if (out.doc.world) fail('мир сгенерировался, хотя выбрали пустой лист');
  if (out.doc.landPixels !== 0) fail('на пустом листе есть суша: ' + out.doc.landPixels);
  if (out.createMs > 1500) fail('пустой лист создавался слишком долго: ' + out.createMs);
  if (out.meta.world !== 'вручную') fail('подпись мира: ' + out.meta.world);
  if (out.meta.seed !== '—') fail('seed у пустого листа: ' + out.meta.seed);
  if (out.meta.dirty !== 'Сохранено') fail('пустой лист помечен несохранённым');
  if (!out.createLabel.includes('лист')) fail('кнопка не переименовалась');
  out.ok = out.fails.length === 0;
  return out;
})()
