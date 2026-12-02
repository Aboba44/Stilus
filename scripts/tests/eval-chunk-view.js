/**
 * Бета чанков: сохранить карту как проект, открыть его, проверить зум,
 * панораму, выключенные инструменты и чтение чанков.
 *
 * Запускать с тестовой папкой (в ней появится project.stilus):
 *   $env:STILUS_SHOT="shots/chunk-view.png"
 *   $env:STILUS_EVAL_FILE="scripts/tests/eval-chunk-view.js"
 *   $env:STILUS_TEST_DIR="shots/chunktest"
 *   node scripts/launch.js
 */
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const frame = () => Promise.race([
    new Promise((r) => requestAnimationFrame(r)),
    new Promise((r) => setTimeout(r, 60))
  ]);
  const busyEl = document.getElementById('busy');
  const idle = async (limit = 180000) => {
    const t0 = Date.now();
    while (busyEl.classList.contains('show') && Date.now() - t0 < limit) await wait(100);
  };
  const st = window.__stilus;
  const out = { fails: [] };
  const fail = (msg) => out.fails.push(msg);
  const ok = (cond, msg) => { if (!cond) fail(msg); };

  // ---------------------------------------------------------- 1. карта
  document.getElementById('seed-input').value = '20261202';
  document.querySelector('#start-aspects .chip[data-aspect="3:2"]').click();
  document.querySelector('#start-sizes .size-option[data-step="xs"]').click();
  document.getElementById('start-create').click();
  await wait(250);
  await idle();
  await wait(300);
  const w0 = st.doc.w;
  const h0 = st.doc.h;
  ok(!!st.doc.mask, 'обычная карта без маски');

  // ------------------------------------------- 2. сохранить как проект
  // Действие меню, а не кнопка: в бете проект живёт в «Файле».
  window.__stilusAction('project-save');
  const saveT0 = Date.now();
  while ((!st.chunkProject || st.doc.mask) && Date.now() - saveT0 < 120000) await wait(100);
  await idle();
  await wait(300);

  ok(!!st.chunkProject, 'проект не открылся после сохранения');
  ok(!st.doc.mask, 'в проекте осталась маска в памяти');
  ok(st.doc.w === w0 && st.doc.h === h0, `размер изменился: ${st.doc.w}×${st.doc.h}`);
  ok(document.body.classList.contains('chunk-view'), 'нет режима chunk-view');
  ok(st.tool === 'land', `инструмент в проекте: ${st.tool}`);

  // ------------------------------------------------------ 3. тайл из чанков
  const tile = (wx, wy) => {
    const img = { width: 256, height: 256, data: new Uint8ClampedArray(256 * 256 * 4) };
    st.doc.renderInto(img, 256, 256, wx, wy, 1, 1);
    let opaque = 0;
    let colored = 0;
    for (let i = 0; i < img.data.length; i += 4) {
      if (img.data[i + 3] > 0) opaque++;
      if (img.data[i] + img.data[i + 1] + img.data[i + 2] > 0) colored++;
    }
    return { opaque, colored };
  };
  const t1 = tile(64, 64);
  ok(t1.opaque === 65536, `тайл не залит: ${t1.opaque} непрозрачных`);
  ok(t1.colored > 1000, `тайл пустой: ${t1.colored} цветных`);

  // ---------------------------------------- 4. инструменты в проекте
  const landBtn = document.querySelector('[data-tool="land"]');
  const textBtn = document.querySelector('[data-tool="text"]');
  if (landBtn) landBtn.click();
  await frame();
  ok(st.tool === 'land', `кисть не включилась в проекте: ${st.tool}`);
  // Чужая кнопка не должна переключать режим, даже если по ней кликнуть.
  if (textBtn) textBtn.click();
  await frame();
  ok(st.tool === 'land', `заблокированный инструмент включился: ${st.tool}`);

  // ------------------------------------------------ 5. зум и панорама
  const canvas = document.getElementById('view');
  const rect = canvas.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const z0 = st.view.zoom;
  canvas.dispatchEvent(new WheelEvent('wheel', {
    deltaY: -240, clientX: cx, clientY: cy, bubbles: true, cancelable: true
  }));
  await wait(250);
  ok(st.view.zoom > z0, `колесо не приблизило: ${z0} → ${st.view.zoom}`);

  // Панорама — кнопкой «Перемещение»: по умолчанию в проекте кисть.
  const panBtn = document.querySelector('[data-tool="pan"]');
  if (panBtn) panBtn.click();
  await frame();
  ok(st.tool === 'pan', `перемещение не включилось: ${st.tool}`);
  const cam0 = { x: st.view.cx, y: st.view.cy };
  const pd = (type, x, y, buttons) => canvas.dispatchEvent(new PointerEvent(type, {
    clientX: x, clientY: y, bubbles: true, pointerId: 93, isPrimary: true,
    pointerType: 'mouse', button: 0, buttons
  }));
  pd('pointerdown', cx - 60, cy - 40, 1);
  pd('pointermove', cx + 40, cy + 20, 1);
  pd('pointerup', cx + 40, cy + 20, 0);
  await wait(300);
  ok(Math.abs(st.view.cx - cam0.x) > 1 || Math.abs(st.view.cy - cam0.y) > 1,
    'панорама не сдвинула камеру');

  // ----------------------------------------------- 6. мазок и сохранение
  // Ищем сушу недалеко от центра: воду поверх суши видно по sample().
  const centerW = st.view.screenToWorld(rect.width / 2, rect.height / 2);
  let target = null;
  for (let ring = 0; ring <= 700 && !target; ring += 25) {
    for (let a = 0; a < 12; a++) {
      const ang = (a / 12) * Math.PI * 2;
      const wx = centerW.x + Math.cos(ang) * ring;
      const wy = centerW.y + Math.sin(ang) * ring;
      if (wx < 20 || wy < 20 || wx > w0 - 20 || wy > h0 - 20) continue;
      if (st.doc.sample(wx, wy) >= 128) {
        target = { x: wx, y: wy };
        break;
      }
    }
  }
  ok(!!target, 'не нашёл сушу для мазка');
  const waterBtn = document.querySelector('[data-tool="water"]');
  if (waterBtn) waterBtn.click();
  await frame();
  ok(st.tool === 'water', `кисть воды не включилась: ${st.tool}`);

  const sampleBefore = target ? st.doc.sample(target.x, target.y) : 0;
  const p = st.view.worldToScreen(target.x, target.y);
  pd('pointerdown', p.x + rect.left, p.y + rect.top, 1);
  pd('pointermove', p.x + rect.left + 8, p.y + rect.top + 4, 1);
  pd('pointerup', p.x + rect.left + 8, p.y + rect.top + 4, 0);
  await wait(400);
  await idle();
  const sampleAfter = st.doc.sample(target.x, target.y);
  ok(st.dirty === true, 'мазок не пометил карту несохранённой');
  ok(sampleAfter < sampleBefore, `вода не изменила сушу: ${sampleBefore} → ${sampleAfter}`);
  ok(st.doc.dirtyCount > 0, `мазок не задел чанки: ${st.doc.dirtyCount}`);

  // undo/redo через те же действия, что и Ctrl+Z/Ctrl+Y.
  window.__stilusAction('undo');
  const undoT0 = Date.now();
  while (st.doc.sample(target.x, target.y) !== sampleBefore && Date.now() - undoT0 < 10000) await wait(100);
  await wait(300);
  out.afterUndo = {
    sample: st.doc.sample(target.x, target.y),
    undo: st.undo.length,
    redo: st.redo.length,
    dirty: st.doc.dirtyCount
  };
  ok(st.doc.sample(target.x, target.y) === sampleBefore, 'undo не вернул сушу');
  window.__stilusAction('redo');
  const redoT0 = Date.now();
  while (st.doc.sample(target.x, target.y) !== sampleAfter && Date.now() - redoT0 < 10000) await wait(100);
  out.afterRedo = {
    sample: st.doc.sample(target.x, target.y),
    undo: st.undo.length,
    redo: st.redo.length,
    dirty: st.doc.dirtyCount
  };
  ok(st.doc.sample(target.x, target.y) === sampleAfter, 'redo не вернул воду');

  window.__stilusAction('save');
  const saveChunkT0 = Date.now();
  while (st.dirty && Date.now() - saveChunkT0 < 120000) await wait(100);
  await idle();
  await wait(300);
  ok(st.dirty === false, 'сохранение не сняло флаг «не сохранено»');
  ok(st.doc.dirtyCount === 0, `после сохранения осталось грязных чанков: ${st.doc.dirtyCount}`);

  // ----------------------------------------------- 7. открыть заново
  window.__stilusAction('project-open');
  const openT0 = Date.now();
  while ((!st.chunkProject || st.doc.mask) && Date.now() - openT0 < 120000) await wait(100);
  await idle();
  await wait(300);
  ok(!!st.chunkProject, 'проект не открылся заново');
  ok(st.doc.w === w0 && st.doc.h === h0, 'размер после переоткрытия другой');
  ok(st.doc.dirtyCount === 0, 'после переоткрытия есть грязные чанки');
  ok(st.doc.sample(target.x, target.y) === sampleAfter, 'после переоткрытия пиксель другой');
  const t2 = tile(64, 64);
  ok(t2.colored > 1000, 'после переоткрытия тайл пустой');

  out.ok = out.fails.length === 0;
  return out;
})();
