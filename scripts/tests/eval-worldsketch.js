/** Превью, открытие без записи .wmap, ручное сохранение мира и возврат к исходнику. */
(async () => {
  const state = window.__stilus;
  const byId = (id) => document.getElementById(id);
  const until = async (condition, message) => {
    for (let i = 0; i < 500; i++) {
      if (condition()) return;
      await new Promise((resolve) => setTimeout(resolve, 40));
    }
    throw new Error(message + ' · ' + byId('world-sketch-status').textContent);
  };
  const ok = (value, message) => { if (!value) throw new Error(message); };
  const idle = () => !byId('busy').classList.contains('show');
  const create = byId('world-sketch-create');
  const dialog = byId('world-sketch');
  const digest = (data) => Array.from(data).reduce((acc, value) => Math.imul(acc ^ value, 16777619), 2166136261);

  document.querySelector('#start-sizes [data-step="xs"]').click();
  byId('start-empty').checked = true;
  byId('start-empty').dispatchEvent(new Event('change', { bubbles: true }));
  byId('start-create').click();
  await until(() => state.hasMap && idle(), 'Не открылся чистый лист');
  const source = state.doc;
  source.seed = 37621;
  const { w, h } = source;
  for (let y = 0; y < h; y++) {
    const dy = (y / h - 0.5) / 0.43;
    for (let x = 0; x < w; x++) {
      const dx = (x / w - (x < w / 2 ? 0.25 : 0.75)) / 0.246;
      if (dx * dx + dy * dy < 1) source.mask[y * w + x] = 255;
    }
  }
  const original = digest(source.mask);
  ok(!(await window.api.currentPath()), 'Новый набросок неожиданно связан с файлом');

  document.querySelector('.tool[data-tool="text"]').click();
  const canvas = byId('view');
  const rect = canvas.getBoundingClientRect();
  const point = state.view.worldToScreen(w * 0.26, h * 0.4);
  const event = { clientX: rect.left + point.x, clientY: rect.top + point.y, bubbles: true,
    pointerId: 11, isPrimary: true, pointerType: 'mouse', button: 0 };
  canvas.dispatchEvent(new PointerEvent('pointerdown', { ...event, buttons: 1 }));
  canvas.dispatchEvent(new PointerEvent('pointerup', { ...event, buttons: 0 }));
  await until(() => state.labels.length === 1 && state.dirty, 'Не добавилась ручная надпись');
  const label = state.labels[0].text;

  window.__stilusAction('world-sketch');
  await until(() => dialog.open && !create.disabled, 'Не построился предпросмотр');
  const keep = byId('world-sketch-keep');
  keep.value = '100';
  keep.dispatchEvent(new Event('input', { bubbles: true }));
  ok(create.disabled, 'Во время перетаскивания применяется только готовый берег');
  keep.dispatchEvent(new Event('change', { bubbles: true }));
  await until(() => !create.disabled, 'Не обновился предпросмотр');
  ok(digest(state.worldSketch.preview) === original, '100% должно сохранить берег');
  byId('world-sketch-cancel').click();
  await until(() => !dialog.open && !state.worldSketch.preview, 'Не закрылось окно');
  ok(digest(source.mask) === original && state.dirty, 'Отмена изменила исходник');

  window.__stilusAction('world-sketch');
  keep.value = '0';
  keep.dispatchEvent(new Event('input', { bubbles: true }));
  keep.dispatchEvent(new Event('change', { bubbles: true }));
  await until(() => !create.disabled, 'Не пересчитался изменённый берег');
  const changed = state.worldSketch.preview.reduce((sum, value, i) => sum + (value !== source.mask[i]), 0);
  ok(changed / (w * h) > 0.05, 'Силуэт при 0% изменился слишком мало');
  create.click();
  await until(() => state.doc !== source && idle(), 'Не открылся отдельный мир');
  ok(!(await window.api.currentPath()) && state.dirty, 'Создание мира неожиданно записало файл');
  ok(state.doc.world?.params?.sketch, 'Не сохранена метка генерации');
  ok(state.labels.length === 0, 'Ручная надпись попала в новый мир');
  ok(state.doc.hydro?.rivers.length > 0 && state.doc.climate && state.doc.hydro.elevCoarse, 'Не открылись слои мира');
  ok((await window.api.recoveryInfo()).exists, 'Не найдена восстановимая копия исходника');

  const shore = digest(state.doc.mask);
  const heightBefore = digest(state.doc.hydro.elevCoarse.data);
  const handRiver = state.doc.hydro.rivers[0];
  handRiver.source = 'hand';
  handRiver.name = 'Ручная река';
  const buildPlates = byId('sketch-plates');
  ok(!buildPlates.hidden, 'Нет кнопки построения плит');
  buildPlates.click();
  ok(state.plateEdit && !state.doc.world.plates && state.plateDraft.length >= 3, 'Плиты не появились в черновике');
  ok(state.doc.plateDraftHotspots.length > 0 && state.showPlates, 'Черновик не показан на карте');
  byId('plate-cancel').click();
  ok(!state.plateEdit && !state.doc.world.plates && !state.showPlates, 'Отмена применила плиты');
  buildPlates.click();
  const confirm = window.confirm;
  window.confirm = () => true;
  try {
    byId('plate-apply').click();
    await until(() => !state.plateEdit && idle(), 'Плиты не применились');
    ok(state.doc.world.params.tectonics === 1 && state.doc.world.plates.length >= 3, 'Тектоника не включилась');
    ok(digest(state.doc.mask) === shore, 'Применение плит изменило берег');
    ok(digest(state.doc.hydro.elevCoarse.data) !== heightBefore, 'Плиты не изменили высоты');
    ok(state.doc.climate && state.doc.hydro.rivers.length > 0, 'Климат и реки не пересчитались');
    ok(state.doc.hydro.rivers.some((r) => r.source === 'hand' && r.name === 'Ручная река'), 'Ручная река потерялась');
    ok(buildPlates.hidden, 'После применения всё ещё предлагается построить плиты');

    window.__stilusAction('edit-plates');
    const speed = byId('plate-speed');
    speed.value = '1.75';
    speed.dispatchEvent(new Event('input', { bubbles: true }));
    byId('plate-apply').click();
    await until(() => !state.plateEdit && idle(), 'Правка плит не применилась');
    ok(Math.abs(Math.hypot(state.doc.world.plates[0].vx, state.doc.world.plates[0].vy) - 1.75) < 0.01,
      'Плита не редактируется после построения');
    ok(digest(state.doc.mask) === shore, 'Правка плит изменила берег');
  } finally {
    window.confirm = confirm;
  }
  const result = { changedPercent: +(100 * changed / (w * h)).toFixed(1), rivers: state.doc.hydro.rivers.length,
    lakes: state.doc.lakeCount, mountains: state.doc.mountains.triangles.length, plates: state.doc.world.plates.length };
  window.__stilusAction('save');
  await until(() => !state.dirty && idle(), 'Мир не сохранился по команде');
  const path = await window.api.currentPath();
  ok(path && path.endsWith('world-from-sketch.wmap'), 'Мир не получил отдельный путь');
  const saved = await window.api.openMapPath(path);
  const world = saved.ok && JSON.parse(saved.json).world;
  ok(world?.terrainCoarse && world.plates.length === result.plates && world.hotspots.length > 0,
    'Отдельная карта не сохранила высоты, плиты и горячие точки');

  byId('world-sketch-return').click();
  await until(() => state.labels.length === 1 && idle(), 'Не открылся исходный набросок');
  ok(state.labels[0].text === label && digest(state.doc.mask) === original, 'Файл исходника изменился');
  ok(state.dirty && !(await window.api.currentPath()), 'Набросок должен вернуться несохранённым и без пути');
  window.__stilusAction('world-sketch');
  await until(() => dialog.open && !create.disabled, 'Не открылось превью сохранённого наброска');
  return { ok: true, ...result };
})()
