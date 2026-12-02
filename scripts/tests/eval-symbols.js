(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  // окно автотеста может быть перекрыто другим окном — не ждём кадр вечно
  const frame = () => Promise.race([
    new Promise((r) => requestAnimationFrame(r)),
    new Promise((r) => setTimeout(r, 60))
  ]);
  const st = window.__stilus;
  const out = {};
  const picked = () => st.stamps.filter((s) => st.sel.includes(s.id));
  const first = () => picked()[0];

  document.querySelectorAll('#start-sizes .size-option')[0].click();
  document.getElementById('start-create').click();
  await wait(6500);

  const canvas = document.getElementById('view');
  const rect = canvas.getBoundingClientRect();
  const tap = async (x, y) => {
    const common = {
      clientX: rect.left + x, clientY: rect.top + y, bubbles: true,
      pointerId: 5, isPrimary: true, pointerType: 'mouse'
    };
    canvas.dispatchEvent(new PointerEvent('pointerdown', { ...common, button: 0, buttons: 1 }));
    canvas.dispatchEvent(new PointerEvent('pointerup', { ...common, button: 0, buttons: 0 }));
    await wait(120);
  };
  const key = async (opts) => {
    window.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, ...opts }));
    await wait(120);
  };

  // 1. Группы набора: «Все» + верхние папки
  const chips = Array.from(document.querySelectorAll('.asset-group'));
  out.groupChips = chips.map((c) => c.textContent.trim());
  out.tilesAll = document.querySelectorAll('.asset-tile').length;

  chips[1].click();
  await wait(200);
  out.tilesInFirstGroup = document.querySelectorAll('.asset-tile').length;
  out.countLabelInGroup = document.getElementById('assets-count').textContent;

  // 2. Поиск: работает по всем группам и учитывает выбранную группу
  const search = document.getElementById('asset-search');
  search.value = 'palm';
  search.dispatchEvent(new Event('input', { bubbles: true }));
  await wait(200);
  out.tilesForPalmInMountains = document.querySelectorAll('.asset-tile').length;

  chips[0].click();
  await wait(200);
  const found = Array.from(document.querySelectorAll('.asset-tile'));
  out.tilesForPalm = found.length;
  out.palmTitlesMatch = found.length > 0 && found.every((t) => t.title.toLowerCase().includes('palm'));
  search.value = '';
  search.dispatchEvent(new Event('input', { bubbles: true }));
  chips[0].click();
  await wait(200);
  out.tilesReset = document.querySelectorAll('.asset-tile').length;

  // 3. Размер символа задаётся отдельно от кисти
  const size = document.getElementById('stamp-size');
  const jitterBox = document.getElementById('stamp-jitter');
  jitterBox.checked = false;
  jitterBox.dispatchEvent(new Event('change', { bubbles: true }));
  size.value = '300';
  size.dispatchEvent(new Event('input', { bubbles: true }));
  document.querySelector('.asset-tile').click();
  await wait(150);
  await tap(rect.width * 0.38, rect.height * 0.4);
  out.placedScale = +st.stamps[0].scale.toFixed(3);
  out.expectedScale = +(300 / 220).toFixed(3);

  // 4. Разброс: поворот и размер варьируются
  const jitter = document.getElementById('stamp-jitter');
  jitter.checked = true;
  jitter.dispatchEvent(new Event('change', { bubbles: true }));
  for (let i = 0; i < 6; i++) await tap(rect.width * (0.45 + i * 0.05), rect.height * 0.62);
  const jittered = st.stamps.slice(1);
  out.jitteredCount = jittered.length;
  out.rotations = jittered.map((s) => +s.rot.toFixed(3));
  out.distinctRotations = new Set(out.rotations).size;
  out.scales = jittered.map((s) => +s.scale.toFixed(2));
  out.distinctScales = new Set(out.scales).size;

  // 5. Протяжка рассыпает группу и пишет одну запись в историю
  document.querySelector('.tool[data-tool="stamp"]').click();
  const countBeforeScatter = st.stamps.length;
  const historyBeforeScatter = st.undo.length;
  const sx = rect.width * 0.62;
  const sy = rect.height * 0.28;
  const base = { clientX: rect.left + sx, clientY: rect.top + sy, bubbles: true, pointerId: 7, isPrimary: true, pointerType: 'mouse' };
  canvas.dispatchEvent(new PointerEvent('pointerdown', { ...base, button: 0, buttons: 1 }));
  for (let i = 1; i <= 12; i++) {
    canvas.dispatchEvent(new PointerEvent('pointermove', {
      ...base, clientX: base.clientX + i * 11, clientY: base.clientY + i * 2, button: 0, buttons: 1
    }));
    await frame();
  }
  canvas.dispatchEvent(new PointerEvent('pointerup', {
    ...base, clientX: base.clientX + 132, clientY: base.clientY + 24, button: 0, buttons: 0
  }));
  await wait(200);
  out.scatterStamps = st.stamps.length - countBeforeScatter;
  out.scatterHistoryEntries = st.undo.length - historyBeforeScatter;

  // 6. Правка: выбор, перетаскивание, поворот, масштаб, дубль, удаление, отмена
  document.querySelector('.tool[data-tool="select"]').click();
  await wait(100);
  await tap(rect.width * 0.38, rect.height * 0.4);
  out.selectionCount = st.sel.length;
  out.hintSelected = document.getElementById('status-hint').textContent;

  const s0 = first();
  const posBefore = { x: s0.x, y: s0.y };
  const common = {
    clientX: rect.left + rect.width * 0.38,
    clientY: rect.top + rect.height * 0.4,
    bubbles: true, pointerId: 6, isPrimary: true, pointerType: 'mouse'
  };
  canvas.dispatchEvent(new PointerEvent('pointerdown', { ...common, button: 0, buttons: 1 }));
  for (let i = 1; i <= 5; i++) {
    canvas.dispatchEvent(new PointerEvent('pointermove', {
      ...common, clientX: common.clientX + i * 8, clientY: common.clientY + i * 4, button: 0, buttons: 1
    }));
    await frame();
  }
  canvas.dispatchEvent(new PointerEvent('pointerup', {
    ...common, clientX: common.clientX + 40, clientY: common.clientY + 20, button: 0, buttons: 0
  }));
  await wait(150);
  out.moved = Math.round(s0.x - posBefore.x) !== 0 || Math.round(s0.y - posBefore.y) !== 0;

  await key({ key: 'r' });
  out.rotAfterR = +first().rot.toFixed(3);
  const scaleBefore = first().scale;
  await key({ key: ']' });
  await key({ key: ']' });
  out.scaleGrew = first().scale > scaleBefore;

  const countBeforeDup = st.stamps.length;
  await key({ key: 'd', ctrlKey: true });
  out.duplicated = st.stamps.length === countBeforeDup + 1;

  await key({ key: 'Delete' });
  out.deleted = st.stamps.length === countBeforeDup;
  await key({ key: 'z', ctrlKey: true });
  await wait(250);
  out.undoRestored = st.stamps.length === countBeforeDup + 1;

  // 6. Сохранение и открытие сохраняют поворот
  const rotated = st.stamps.filter((s) => s.rot).length;
  out.rotatedStamps = rotated;
  document.querySelector('[data-action="save"]').click();
  await wait(2500);
  document.querySelector('[data-action="open"]').click();
  await wait(5000);
  out.stampsAfterOpen = st.stamps.length;
  out.rotatedAfterOpen = st.stamps.filter((s) => Math.abs(s.rot) > 0.001).length;
  out.scalesAfterOpen = st.stamps.map((s) => +s.scale.toFixed(2)).slice(0, 3);

  return out;
})()
