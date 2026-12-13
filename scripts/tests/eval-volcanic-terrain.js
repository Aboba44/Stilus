/* Запуск через STILUS_EVAL_FILE с отдельными STILUS_TEST_DIR и STILUS_USER_DATA. */
(async () => {
  const st = window.__stilus, act = window.__stilusAction;
  const $ = id => document.getElementById(id);
  const assert = (v, msg) => { if (!v) throw Error(msg); };
  async function until(test, msg) {
    for (let i = 0; i < 1200; i++) {
      if (test()) return;
      await new Promise(r => setTimeout(r, 50));
    }
    throw Error(msg);
  }
  const w = 1200, h = 800, seed = 772;
  const world = await window.AF.WorldGen.generate({ w, h, seed, worldType: 'archipelago', rivers: 0 });
  const file = { app: 'stilus', version: 2, w, h, seed, palette: st.palette, hydro: null,
    mask: await window.api.deflate(world.mask), world: { seed, params: world.params, plates: world.plates, hotspots: world.hotspots } };
  assert((await window.api.saveMap({ json: JSON.stringify(file) })).ok, 'Контрольная карта');
  async function open() {
    const old = st.doc;
    act('open');
    await until(() => st.doc !== old && !$('busy').classList.contains('show'), 'Открытие карты');
  }
  await open();
  act('edit-plates');
  const geology = st.geoLayer.data;
  const land = (x, y) => world.mask[Math.floor(y) * w + Math.floor(x)] > 127;
  const v = geology.volcanoes.find(p => p.x > 100 && p.x < w - 100 && p.y > 100 && p.y < h - 100 &&
    [0, 5, 10, 15, 20, 25].every(d => land(p.x, p.y + d) && land(p.x + d, p.y)));
  assert(v, 'Наземный вулкан');
  const water = geology.oldCenters.find(p => !land(p.x, p.y));
  const size = 128, x0 = Math.floor(v.x - 48), y0 = Math.floor(v.y - 48);
  function render(x = x0, y = y0, width = size, height = size) {
    const img = new ImageData(width, height);
    st.doc.renderInto(img, width, height, x, y, 1, 1);
    return img.data;
  }
  const diff = (a, b) => a.reduce((n, value, i) => n + Number(value !== b[i]), 0);
  const ridge = [22, 31, 40].map((d, i) => ({ x: v.x + d, y: v.y + i * 4, w: 9, h: 13, chain: 0, rank: 1 }));
  file.mountains = { version: 1, cell: 1, triangles: ridge };
  st.doc.setMountains(window.AF.Mountains.fromJSON(file.mountains));
  const outlines = render();
  act('toggle-visibility');
  document.querySelector('[data-vis-key="reliefMountains"]').click();
  act('close-visibility');
  const cones = render();
  assert(st.doc.visibility.reliefMountains && diff(outlines, cones) > 30, 'Переключение рельефных гор');
  st.doc.setVisibility({ volcanoes: false });
  assert(diff(cones, render()) > 50, 'На обычной карте нет конуса');
  st.doc.setVisibility({ volcanoes: true });
  const underwaterPatch = () => render(Math.floor(water.x) - 3, Math.floor(water.y) - 3, 7, 7);
  const ocean = underwaterPatch();
  st.doc.setVisibility({ submarineVolcanoes: true });
  assert(diff(ocean, underwaterPatch()) > 0, 'Подводный центр');
  st.doc.setVisibility({ submarineVolcanoes: false });
  const section = name => {
    $('tectonics-toggle').click();
    document.querySelector('[data-tectonics-section="' + name + '"]').click();
  };
  async function startEditing(name) {
    section(name);
    if (!st.plateEdit) {
      $('tectonics-edit').click();
      if (!$('message-dialog').hidden) $('message-ok').click();
      await until(() => st.plateEdit, 'Редактирование ' + name);
    }
  }
  await startEditing('volcano');
  const screen = st.view.worldToScreen(v.x, v.y), rect = $('view').getBoundingClientRect();
  $('view').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0,
    clientX: rect.left + screen.x, clientY: rect.top + screen.y }));
  $('view').dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0 }));
  $('geo-card').querySelector('button').click();
  $('geo-date').value = '312';
  $('geo-ash').value = '2';
  $('geo-lava').value = '';
  $('geo-add').click();
  $('plate-apply').click();
  const ash = render();
  assert(diff(cones, ash) > 50, 'Пепельное поле');
  await startEditing('events');
  document.querySelector('#geo-events button').click();
  $('geo-lava').value = '4';
  $('geo-add').click();
  $('plate-apply').click();
  const both = render();
  assert(diff(ash, both) > 20, 'Лавовый поток');
  const halves = [render(x0, y0, 64, size), render(x0 + 64, y0, 64, size)];
  for (let i = 0; i < both.length; i++) {
    const px = Math.floor(i / 4) % size, row = Math.floor(i / (size * 4));
    assert(both[i] === halves[px >> 6][(row * 64 + px % 64) * 4 + i % 4], 'Шов рельефа или отложений');
  }
  act('undo');
  await until(() => st.redo.length === 1, 'История правки');
  assert(!diff(ash, render()), 'Отмена правки следа');
  act('undo');
  await until(() => st.redo.length === 2, 'История события');
  assert(!diff(cones, render()), 'Отмена события');
  act('redo'); await until(() => st.doc.geologicEvents.length === 1, 'Повтор');
  await until(() => st.undo.length > 0, 'История повтора');
  act('redo'); await until(() => st.doc.geologicEvents[0].effects.lava === 4, 'Повтор правки');
  assert(!diff(both, render()), 'Повтор следов');
  const pickVolcano = () => {
    const p = st.view.worldToScreen(v.x, v.y);
    $('view').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0,
      clientX: rect.left + p.x, clientY: rect.top + p.y }));
  };
  await startEditing('volcano');
  pickVolcano();
  $('view').dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0 }));
  const cardButton = text => [...$('geo-card').querySelectorAll('button')].find(b => b.textContent === text);
  cardButton('Выбрать спрайт').click();
  await until(() => document.querySelector('#browser-grid [data-rel]'), 'Пустая библиотека спрайтов');
  const tile = document.querySelector('#browser-grid [data-rel^="mountains/"]') || document.querySelector('#browser-grid [data-rel]');
  const rel = tile.dataset.rel;
  tile.click();
  await until(() => st.doc.plateEdits.volcanoAssets[v.source] === rel, 'Выбор спрайта');
  $('plate-apply').click();
  const sprite = render();
  assert(diff(both, sprite) > 50 && st.doc.geologicEvents[0].source === v.source, 'Замена рисунка вулкана');
  await startEditing('volcano');
  pickVolcano();
  $('view').dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0 }));
  cardButton('Вернуть стандартный вид').click();
  $('plate-apply').click();
  assert(!diff(both, render()), 'Возврат конуса');
  act('undo'); await until(() => st.doc.volcanoAssets[v.source] === rel && st.redo.length === 1, 'Отмена возврата');
  act('redo'); await until(() => !st.doc.volcanoAssets[v.source] && !st.redo.length, 'Повтор возврата');
  act('undo'); await until(() => st.doc.volcanoAssets[v.source] === rel, 'Восстановление спрайта');
  act('save'); await until(() => !st.dirty && !$('busy').classList.contains('show'), 'Сохранение');
  await open();
  assert(!diff(sprite, render()) && st.doc.volcanoAssets[v.source] === rel && st.doc.geologicEvents[0].effects.ash === 2,
    'Спрайт и следы после открытия');
  act('export'); await until(() => $('status-dirty').textContent.includes('PNG'), 'Экспорт PNG');
  const path = await window.api.currentPath();
  const url = 'file:///' + path.replace(/\\/g, '/').replace(/[^/]+$/, 'export.png');
  const image = new Image(); image.src = url; await image.decode();
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(image, x0, y0, size, size, 0, 0, size, size);
  const pngDiff = diff(sprite, ctx.getImageData(0, 0, size, size).data);
  assert(!pngDiff, 'PNG отличается от рендера: ' + pngDiff);
  file.volcanoAssets = { [v.source]: 'missing/volcano.png' };
  file.geologicEvents = st.doc.geologicEvents;
  assert((await window.api.saveMap({ json: JSON.stringify(file) })).ok, 'Карта с отсутствующим спрайтом');
  await open();
  assert(!diff(both, render()), 'Стандартный конус при отсутствии файла спрайта');
  st.view.cx = v.x + 8; st.view.cy = v.y + 8; st.view.zoom = 4;
  $('view').dispatchEvent(new PointerEvent('pointerleave'));
  act('edit-plates'); $('tectonics-overview-close').click();
  return { ok: true, seed, rel, x: v.x, y: v.y, ashChannels: diff(cones, ash), lavaChannels: diff(ash, both), pngDiff };
})();
