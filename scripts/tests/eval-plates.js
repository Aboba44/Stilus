/**
 * Редактор плит: черновик, добавление, тип, скорость, отмена и пересборка.
 * Проверяет, что до «Пересобрать мир» документ не меняется, а после —
 * меняются плиты, маска и параметры мира.
 */
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const busy = document.getElementById('busy');
  const idle = async (limit = 240000) => {
    const t0 = Date.now();
    while (busy.classList.contains('show') && Date.now() - t0 < limit) await wait(100);
    return Date.now() - t0;
  };
  const checksum = (mask) => {
    let h = 0;
    for (let i = 0; i < mask.length; i += 997) h = (h * 31 + mask[i]) | 0;
    return h;
  };
  const out = { fails: [] };
  const fail = (m) => out.fails.push(m);

  // 3:2, «Стандарт», «Скопления», без рек — пересборка быстрее.
  [...document.querySelectorAll('#start-aspects .chip')].find((b) => b.textContent.trim() === '3:2').click();
  document.querySelector('#start-sizes .size-option[data-step="m"]').click();
  document.querySelector('#world-types .type-option[data-type="clusters"]').click();
  const seedEl = document.getElementById('seed-input');
  seedEl.value = '888';
  seedEl.dispatchEvent(new Event('change', { bubbles: true }));
  const rivers = document.getElementById('layer-rivers');
  rivers.checked = false;
  rivers.dispatchEvent(new Event('change', { bubbles: true }));

  document.getElementById('start-create').click();
  await wait(300);
  await idle(240000);
  await wait(300);

  const state = window.__stilus;
  const doc = state.doc;
  const before = {
    plates: doc.world.plates.length,
    first: { x: doc.world.plates[0].x, y: doc.world.plates[0].y },
    mask: checksum(doc.mask)
  };
  out.before = before;

  // ---- открыть редактор
  document.querySelector('[data-action="edit-plates"]').click();
  await wait(200);
  out.opened = {
    edit: state.plateEdit,
    panel: !document.getElementById('plate-block').hidden,
    rows: document.querySelectorAll('#plate-list .plate-row').length,
    draft: state.plateDraft ? state.plateDraft.length : 0
  };
  if (!out.opened.edit) fail('редактор не открылся');
  if (!out.opened.panel) fail('панель плит скрыта');
  if (out.opened.rows !== before.plates) fail('в списке не все плиты: ' + out.opened.rows);
  if (doc.world.plates.length !== before.plates) fail('черновик сразу изменил документ');

  // ---- предпросмотр суши в низком разрешении
  document.getElementById('plate-preview').click();
  const previewStart = Date.now();
  while (state.platePreviewBusy && Date.now() - previewStart < 30000) await wait(100);
  const previewCanvas = document.getElementById('plate-preview-canvas');
  const previewData = previewCanvas.getContext('2d').getImageData(0, 0, previewCanvas.width, previewCanvas.height).data;
  let previewPixels = 0;
  for (let i = 3; i < previewData.length; i += 4) if (previewData[i] > 0) previewPixels++;
  out.preview = { shown: state.platePreviewShown, pixels: previewPixels };
  if (!out.preview.shown) fail('предпросмотр не отметился как готовый');
  if (out.preview.pixels < 1000) fail('предпросмотр пустой: ' + out.preview.pixels);

  // ---- выбор и перетаскивание ядра
  const p0 = state.plateDraft[0];
  const view = state.view;
  const canvas = document.getElementById('view');
  const rect = canvas.getBoundingClientRect();
  const send = (type, sx, sy, buttons) => canvas.dispatchEvent(new PointerEvent(type, {
    clientX: rect.left + sx,
    clientY: rect.top + sy,
    button: 0,
    buttons,
    pointerId: 9,
    pointerType: 'mouse',
    bubbles: true
  }));
  const start = view.worldToScreen(p0.x, p0.y);
  send('pointerdown', start.x, start.y, 1);
  send('pointermove', start.x + 40, start.y + 20, 1);
  send('pointerup', start.x + 40, start.y + 20, 0);
  await wait(100);
  out.dragged = Math.round(p0.x - before.first.x);
  if (Math.abs(out.dragged) < 5) fail('перетаскивание ядра не сдвинуло плиту');
  if (doc.world.plates[0].x !== before.first.x) fail('черновик сразу изменил сохранённую плиту');

  // ---- добавить плиту и сделать её континентальной
  document.querySelector('[data-plate-act="add"]').click();
  await wait(100);
  out.afterAdd = state.plateDraft.length;
  const added = state.plateDraft[state.plateDraft.length - 1];
  const cont = document.getElementById('plate-continental');
  cont.checked = true;
  cont.dispatchEvent(new Event('change', { bubbles: true }));
  out.addedType = added.c;
  if (out.afterAdd !== before.plates + 1) fail('плита не добавилась');
  if (added.c !== 1) fail('тип добавленной плиты не переключился');

  const speed = document.getElementById('plate-speed');
  speed.value = '1.5';
  speed.dispatchEvent(new Event('input', { bubbles: true }));
  const angle = document.getElementById('plate-angle');
  angle.value = '45';
  angle.dispatchEvent(new Event('input', { bubbles: true }));
  out.speed = +Math.hypot(added.vx, added.vy).toFixed(2);
  if (Math.abs(out.speed - 1.5) > 0.06) fail('скорость не доехала: ' + out.speed);

  // ---- применить
  window.confirm = () => true;
  document.getElementById('plate-apply').click();
  await wait(400);
  await idle(240000);
  await wait(500);

  out.applied = {
    plates: doc.world.plates.length,
    paramPlates: doc.world.params.plates,
    tectonics: doc.world.params.tectonics,
    maskChanged: checksum(doc.mask) !== before.mask,
    edit: state.plateEdit,
    panelHidden: document.getElementById('plate-block').hidden,
    dirty: document.getElementById('status-dirty').textContent,
    firstMoved: Math.abs(doc.world.plates[0].x - before.first.x) > 1
  };
  if (out.applied.edit) fail('редактор не закрылся после применения');
  if (out.applied.plates !== before.plates + 1) fail('после применения не та плита: ' + out.applied.plates);
  if (out.applied.paramPlates !== out.applied.plates) fail('параметр plates не обновился');
  if (out.applied.tectonics !== 1) fail('пересборка потеряла tectonics=1: ' + out.applied.tectonics);
  if (!out.applied.maskChanged) fail('маска не изменилась после пересборки');
  if (!out.applied.firstMoved) fail('сдвиг плиты не применился');
  if (out.applied.dirty !== 'Не сохранено') fail('карта не помечена грязной');
  if (!out.applied.panelHidden) fail('панель плит осталась открытой');

  // ---- отмена не должна менять документ
  const afterApply = doc.world.plates.length;
  document.querySelector('[data-action="edit-plates"]').click();
  await wait(150);
  document.querySelector('[data-plate-act="add"]').click();
  await wait(80);
  document.getElementById('plate-cancel').click();
  await wait(120);
  out.cancelled = {
    plates: doc.world.plates.length,
    edit: state.plateEdit,
    panelHidden: document.getElementById('plate-block').hidden
  };
  if (out.cancelled.plates !== afterApply) fail('отмена изменила документ');
  if (out.cancelled.edit) fail('редактор не закрылся по отмене');
  if (!out.cancelled.panelHidden) fail('панель плит осталась после отмены');

  out.ok = out.fails.length === 0;
  return out;
})()
