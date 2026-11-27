(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const frame = () => Promise.race([
    new Promise((r) => requestAnimationFrame(r)),
    new Promise((r) => setTimeout(r, 60))
  ]);
  const st = window.__stilus;
  const out = {};
  const canvas = document.getElementById('view');

  document.getElementById('start-empty').checked = true;
  document.getElementById('start-empty').dispatchEvent(new Event('change', { bubbles: true }));
  document.getElementById('start-create').click();
  await wait(2500);

  const tapWorld = async (wx, wy, pointerId = 11) => {
    const rect = canvas.getBoundingClientRect();
    const p = st.view.worldToScreen(wx, wy);
    const common = {
      clientX: rect.left + p.x, clientY: rect.top + p.y, bubbles: true,
      pointerId, isPrimary: true, pointerType: 'mouse'
    };
    canvas.dispatchEvent(new PointerEvent('pointerdown', { ...common, button: 0, buttons: 1 }));
    canvas.dispatchEvent(new PointerEvent('pointerup', { ...common, button: 0, buttons: 0 }));
    await wait(120);
  };
  const key = async (opts) => {
    window.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, ...opts }));
    await wait(120);
  };

  // 1. Инструмент «Надпись»: клик по пустому месту создаёт надпись
  document.querySelector('.tool[data-tool="text"]').click();
  await tapWorld(st.doc.w * 0.4, st.doc.h * 0.35);
  out.created = st.labels.length;
  const label = st.labels[0];
  out.selectedOnCreate = st.labelSel === (label && label.id);
  out.toolName = document.getElementById('status-tool').textContent;
  out.panelEnabled = !document.getElementById('label-text').disabled;
  out.undoAfterCreate = st.undo.length;

  // 2. Текст: input меняет надпись сразу, change пишет шаг истории
  const text = document.getElementById('label-text');
  text.value = 'Столица';
  text.dispatchEvent(new Event('input', { bubbles: true }));
  out.liveText = st.labels[0].text;
  text.dispatchEvent(new Event('change', { bubbles: true }));
  await wait(150);
  out.historyAfterText = st.undo.length;

  // 3. Шрифт, размер, цвет, ободок, жирный
  const font = document.getElementById('label-font');
  font.value = 'sans';
  font.dispatchEvent(new Event('change', { bubbles: true }));
  const size = document.getElementById('label-size');
  size.value = '96';
  size.dispatchEvent(new Event('input', { bubbles: true }));
  size.dispatchEvent(new Event('change', { bubbles: true }));
  const color = document.getElementById('label-color');
  color.value = '#7a1f1f';
  color.dispatchEvent(new Event('input', { bubbles: true }));
  color.dispatchEvent(new Event('change', { bubbles: true }));
  const bold = document.getElementById('label-bold');
  bold.checked = true;
  bold.dispatchEvent(new Event('change', { bubbles: true }));
  await wait(150);
  const l0 = st.labels[0];
  out.style = { font: l0.font, size: l0.size, color: l0.color, bold: !!l0.bold };
  out.defaultsFollow = st.labelDefaults.font === 'sans' && st.labelDefaults.size === 96;

  // 4. Правка: перетаскивание, поворот, дубль, удаление, отмена
  document.querySelector('.tool[data-tool="select"]').click();
  await tapWorld(l0.x, l0.y);
  out.selectByClick = st.labelSel === l0.id;
  const rect = canvas.getBoundingClientRect();
  const p = st.view.worldToScreen(l0.x, l0.y);
  const common = {
    clientX: rect.left + p.x, clientY: rect.top + p.y,
    bubbles: true, pointerId: 12, isPrimary: true, pointerType: 'mouse'
  };
  const x0 = l0.x;
  canvas.dispatchEvent(new PointerEvent('pointerdown', { ...common, button: 0, buttons: 1 }));
  for (let i = 1; i <= 4; i++) {
    canvas.dispatchEvent(new PointerEvent('pointermove', {
      ...common, clientX: common.clientX + i * 7, clientY: common.clientY + i * 3, button: 0, buttons: 1
    }));
    await frame();
  }
  canvas.dispatchEvent(new PointerEvent('pointerup', {
    ...common, clientX: common.clientX + 28, clientY: common.clientY + 12, button: 0, buttons: 0
  }));
  await wait(150);
  out.moved = Math.round(st.labels[0].x - x0) !== 0;

  await key({ key: 'r' });
  out.rotated = Math.abs(st.labels[0].rot) > 0.01;
  const countBeforeDup = st.labels.length;
  await key({ key: 'd', ctrlKey: true });
  out.duplicated = st.labels.length === countBeforeDup + 1;
  await key({ key: 'Delete' });
  out.deleted = st.labels.length === countBeforeDup;
  await key({ key: 'z', ctrlKey: true });
  await wait(250);
  out.undoRestored = st.labels.length === countBeforeDup + 1;
  // после отмены возвращаемся к одной надписи для сохранения
  await key({ key: 'z', ctrlKey: true });
  await wait(250);
  out.backToOne = st.labels.length === 1;

  // 5. Слои: новый слой, переименование, перенос выделенного
  document.querySelector('[data-layer-act="add"]').click();
  await wait(120);
  out.layersAfterAdd = st.mapLayers.length;
  out.activeLayerName = st.mapLayers[1] && st.mapLayers[1].name;

  document.querySelector('[data-layer-act="rename"]').click();
  await wait(120);
  const renameInput = document.querySelector('.layer-rename');
  out.renameInline = !!renameInput;
  renameInput.value = 'Подписи';
  renameInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  await wait(150);
  out.renamed = st.mapLayers[1].name;

  await tapWorld(st.labels[0].x, st.labels[0].y);
  document.querySelector('[data-layer-act="move-selection"]').click();
  await wait(120);
  out.labelMovedToLayer = st.labels[0].layer === st.mapLayers[1].id;

  // 6. Видимость, замок, прозрачность, порядок
  const row = () => document.querySelector('.layer-row.active');
  const icons = () => row().querySelectorAll('.layer-icon');
  icons()[0].click();
  out.hidden = st.mapLayers[1].visible === false;
  icons()[0].click();
  out.shownAgain = st.mapLayers[1].visible !== false;

  icons()[1].click();
  out.locked = st.mapLayers[1].locked === true;
  await tapWorld(st.labels[0].x, st.labels[0].y);
  out.lockedNotSelectable = st.labelSel === null;
  icons()[1].click();
  out.unlocked = st.mapLayers[1].locked === false;
  await tapWorld(st.labels[0].x, st.labels[0].y);
  out.selectableAgain = st.labelSel === st.labels[0].id;

  const opacity = document.getElementById('layer-opacity');
  opacity.value = '50';
  opacity.dispatchEvent(new Event('input', { bubbles: true }));
  out.opacity = st.mapLayers[1].opacity;

  const topId = st.mapLayers[1].id;
  document.querySelector('[data-layer-act="down"]').click();
  await wait(120);
  out.reordered = st.mapLayers[0].id === topId;
  document.querySelector('[data-layer-act="up"]').click();
  await wait(120);
  out.reorderBack = st.mapLayers[1].id === topId;

  // 7. Сохранение и открытие: слои, надписи и прозрачность переживают файл
  document.querySelector('[data-action="save"]').click();
  await wait(2500);
  document.querySelector('[data-action="open"]').click();
  await wait(4500);
  out.afterOpen = {
    labels: st.labels.length,
    text: st.labels[0] && st.labels[0].text,
    layers: st.mapLayers.length,
    layerName: st.mapLayers[1] && st.mapLayers[1].name,
    opacity: st.mapLayers[1] && st.mapLayers[1].opacity,
    labelLayerKept: st.labels[0] && st.labels[0].layer === st.mapLayers[1].id
  };

  // 8. После открытия надпись снова выбирается кликом, панель заполняется
  document.querySelector('.tool[data-tool="select"]').click();
  await tapWorld(st.labels[0].x, st.labels[0].y);
  out.reselectedAfterOpen = st.labelSel === st.labels[0].id;
  out.panelTextAfterOpen = document.getElementById('label-text').value;

  // 9. Надпись действительно растеризуется (не только лежит в данных),
  //    и экспорт PNG отрабатывает вместе со слоями
  const probe = document.createElement('canvas');
  probe.width = 240;
  probe.height = 120;
  const pctx = probe.getContext('2d');
  window.AF.drawLabel(pctx, { ...st.labels[0], x: 120, y: 60 }, 1);
  const pixels = pctx.getImageData(0, 0, probe.width, probe.height).data;
  let inked = 0;
  for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 8) inked++;
  out.rasterizedPixels = inked;

  document.querySelector('[data-action="export"]').click();
  await wait(3000);
  out.exportStatus = document.getElementById('status-dirty').textContent;

  // 10. Удаление слоя переносит объекты, отмена возвращает и слой, и объект
  document.querySelector('[data-layer-act="add"]').click();
  await wait(120);
  const extraLayer = st.mapLayers[st.mapLayers.length - 1].id;
  document.querySelector('[data-layer-act="move-selection"]').click();
  await wait(120);
  out.movedToExtra = st.labels[0].layer === extraLayer;

  const realConfirm = window.confirm;
  window.confirm = () => true;
  document.querySelector('[data-layer-act="delete"]').click();
  await wait(200);
  window.confirm = realConfirm;
  out.layerDeleted = st.mapLayers.length === 2;
  out.labelMovedOnDelete = st.labels[0].layer === st.mapLayers[1].id;

  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
  await wait(300);
  out.undoLayerDelete = st.mapLayers.length === 3 && st.labels[0].layer === extraLayer;

  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
  await wait(300);
  out.undoMoveBack = st.labels[0].layer === st.mapLayers[1].id;

  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
  await wait(300);
  out.backToTwoLayers = st.mapLayers.length === 2;

  document.getElementById('layers-block').scrollIntoView({ block: 'start' });
  await wait(300);

  return out;
})()
