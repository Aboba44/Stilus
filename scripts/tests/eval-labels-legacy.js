/**
 * Совместимость со старым форматом карты: открыть .wmap без секций layers и
 * labels и проверить, что появился слой «Основной», а надпись создаётся в нём.
 *
 * Это не черновик и не копия eval-labels.js — отдельная регрессия на старые
 * карты, поэтому файл не удалять.
 */
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const st = window.__stilus;
  const out = {};
  const canvas = document.getElementById('view');

  // карта старого формата: без layers и labels
  document.querySelector('[data-action="open"]').click();
  await wait(2200);

  out.opened = !!st.hasMap;
  out.layers = st.mapLayers.map((l) => ({ name: l.name, visible: l.visible, locked: l.locked }));
  out.labels = st.labels.length;

  document.querySelector('.tool[data-tool="text"]').click();
  const rect = canvas.getBoundingClientRect();
  const p = st.view.worldToScreen(st.doc.w / 2, st.doc.h / 2);
  const common = {
    clientX: rect.left + p.x, clientY: rect.top + p.y, bubbles: true,
    pointerId: 21, isPrimary: true, pointerType: 'mouse'
  };
  canvas.dispatchEvent(new PointerEvent('pointerdown', { ...common, button: 0, buttons: 1 }));
  canvas.dispatchEvent(new PointerEvent('pointerup', { ...common, button: 0, buttons: 0 }));
  await wait(200);

  out.createdOnDefaultLayer = st.labels.length === 1 && st.labels[0].layer === st.mapLayers[0].id;
  out.panelEnabled = !document.getElementById('label-text').disabled;
  out.undo = st.undo.length;
  return out;
})()
