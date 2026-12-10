/* Интеграция: запускать с отдельными STILUS_USER_DATA и STILUS_TEST_DIR. */
(async () => {
  const $ = id => document.getElementById(id), st = window.__stilus, F = window.AF.Forests;
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const assert = (v, m) => { if (!v) throw Error(m); };
  const until = async (fn, message) => { for (let i = 0; i < 1200; i++) { if (fn()) return; await wait(50); } throw Error(message); };
  const action = name => window.__stilusAction(name);
  const tool = name => document.querySelector(`[data-tool="${name}"]`).click();
  const key = (key, code, ctrlKey = false) => document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key, code, ctrlKey }));
  document.querySelector('#start-sizes [data-step="xs"]').click();
  $('start-create').click();
  await until(() => st.hasMap && !st.generating && $('start-screen').hidden && !$('busy').classList.contains('show'), 'Карта не создана');
  // Изолированный участок: вода слева, речное русло в середине.
  let doc = st.doc;
  doc.mask.fill(255);
  for (let y = 0; y < doc.h; y++) doc.mask.fill(0, y * doc.w, y * doc.w + 160);
  doc.world = null; doc.hydro = { rivers: [{ id: 'river', pts: [[400, 0], [400, doc.h]], w: [18, 18] }], marshes: [] };
  F.invalidateWater(); doc.rebuildSdfAll(); st.view.resetTiles();
  st.view.cx = 420; st.view.cy = 360; st.view.zoom = 0.9;
  if (!st.toolsOpen) $('tools-toggle').click();
  tool('forest');
  assert(!$('forest-block').hidden, 'Не открыта панель леса');
  const rels = st.assets.filter(a => a.rel.startsWith('trees/')).map(a => a.rel).slice(0, 3);
  assert(rels.length, 'Нет деревьев в тестовой библиотеке');
  for (const rel of rels) {
    const tile = document.querySelector(`#asset-grid [data-rel="${CSS.escape(rel)}"]`);
    assert(tile, 'Нет плитки дерева ' + rel); tile.click();
    await until(() => $('forest-species').children.length >= rels.indexOf(rel) + 1, 'Дерево не выбрано');
  }
  const canvas = $('view');
  const pointer = (type, x, y) => {
    const r = canvas.getBoundingClientRect(), p = st.view.worldToScreen(x, y);
    canvas.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 9, pointerType: 'mouse', button: 0,
      buttons: type === 'pointerup' ? 0 : 1, clientX: r.left + p.x, clientY: r.top + p.y }));
  };
  pointer('pointerdown', 90, 160);
  for (const [x, y] of [[300, 145], [600, 160], [720, 360], [660, 570], [300, 590], [90, 480]]) pointer('pointermove', x, y);
  pointer('pointerup', 90, 160);
  assert(!$('forest-apply').disabled && !doc.forests?.length, 'Черновик не готов или уже записан');
  const undoBefore = st.undo.length;
  $('forest-apply').click();
  assert(doc.forests.length === 1 && st.undo.length === undoBefore + 1 && st.stamps.length === 0, 'Лес не создан одним объектом');
  const saved = JSON.stringify(doc.forests), forest = doc.forests[0];
  const rect = { x0: 0, y0: 0, x1: 800, y1: 700 };
  const suitable = F.suitableFor(doc), trees = F.generate(forest, rect, suitable);
  assert(trees.length > 100 && trees.every(t => t.x >= 160 && Math.abs(t.x - 400) > 9), 'Лес в воде');
  key('z', 'KeyZ', true); await until(() => !doc.forests.length, 'Отмена не убрала лес');
  key('y', 'KeyY', true); await until(() => JSON.stringify(doc.forests) === saved, 'Повтор не вернул лес');
  // Растеризация: общий участок и экспортные блоки обязаны совпасть побитово.
  const imageFor = rel => st.assetImages.peek(rel)?.img;
  await until(() => rels.every(imageFor), 'Не загружены PNG деревьев');
  function render(blocks) {
    const out = document.createElement('canvas'); out.width = 800; out.height = 700;
    const ctx = out.getContext('2d', { willReadFrequently: true });
    for (const b of blocks) {
      ctx.save(); ctx.beginPath(); ctx.rect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); ctx.clip();
      F.draw(ctx, forest, b, suitable, imageFor); ctx.restore();
    }
    return ctx.getImageData(0, 0, 800, 700).data;
  }
  const a = render([rect]), blocks = [];
  for (let y = 0; y < 700; y += 64) for (let x = 0; x < 800; x += 256)
    blocks.push({ x0: x, y0: y, x1: Math.min(800, x + 256), y1: Math.min(700, y + 64) });
  const b = render(blocks); let diff = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) diff++;
  assert(!diff, 'Шов леса в PNG: ' + diff);
  async function checkExport(basePath) {
    const url = 'file:///' + basePath.replace(/\\/g, '/').replace(/[^/]+$/, 'export.png') + '?forest=' + Date.now();
    const image = new Image();
    await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = () => reject(Error('Не прочитан PNG')); image.src = url; });
    const out = document.createElement('canvas'); out.width = 512; out.height = 192;
    const ctx = out.getContext('2d', { willReadFrequently: !st.doc.mask });
    ctx.drawImage(image, 128, 192, 512, 192, 0, 0, 512, 192);
    const actual = ctx.getImageData(0, 0, 512, 192).data;
    const data = ctx.createImageData(512, 192);
    st.doc.renderInto(data, 512, 192, 128, 192, 1, 1); ctx.putImageData(data, 0, 0);
    ctx.save(); ctx.translate(-128, -192);
    for (const f of st.doc.forests) F.draw(ctx, f, { x0: 128, y0: 192, x1: 640, y1: 384 }, F.suitableFor(st.doc), imageFor);
    ctx.restore(); const expected = ctx.getImageData(0, 0, 512, 192).data;
    let differences = 0;
    for (let i = 0; i < actual.length; i++) if (actual[i] !== expected[i]) differences++;
    assert(!differences, 'Экспорт отличается от рендера леса: ' + differences);
    return differences;
  }
  action('save'); await until(() => !st.dirty && !$('busy').classList.contains('show'), 'Лес не сохранён');
  action('open'); await until(() => st.doc !== doc && !$('busy').classList.contains('show'), 'Карта не открылась');
  doc = st.doc;
  assert(JSON.stringify(doc.forests) === saved, 'Лес изменился после открытия');
  action('export'); await until(() => $('status-dirty').textContent.includes('PNG'), 'Обычный PNG не сохранён');
  const ordinaryDiff = await checkExport(await window.api.currentPath());
  // Выбор и правка существующего леса; изменения только после кнопки применения.
  tool('forest'); pointer('pointerdown', 300, 300); pointer('pointerup', 300, 300);
  assert(!$('forest-delete').disabled, 'Лес не выбран');
  $('forest-density').value = '90'; $('forest-density').dispatchEvent(new Event('input'));
  assert(JSON.stringify(doc.forests) === saved, 'Параметры записались без применения');
  $('forest-apply').click(); assert(doc.forests[0].density === 90, 'Плотность не применена');
  key('z', 'KeyZ', true); await until(() => JSON.stringify(doc.forests) === saved, 'Отмена плотности не сработала');
  // Для второй фазы создаём чанковый проект из того же документа.
  tool('pan'); action('project-save');
  await until(() => !$('busy').classList.contains('show'), 'Проект не создан');
  // Предложение открыть проект обслуживается ниже через явную команду после Esc.
  key('Escape', 'Escape'); await wait(150);
  if (!st.chunkProject) action('project-open');
  await until(() => st.chunkProject && !$('busy').classList.contains('show'), 'Проект не открыт');
  assert(JSON.stringify(st.doc.forests) === saved, 'Конвертация потеряла лес');
  doc = st.doc; tool('forest');
  st.view.cx = 420; st.view.cy = 360; st.view.zoom = 0.9;
  pointer('pointerdown', 300, 300); pointer('pointerup', 300, 300);
  $('forest-density').value = '80'; $('forest-density').dispatchEvent(new Event('input')); $('forest-apply').click();
  assert(doc.forests[0].density === 80 && doc.dirtyChunks().length === 0, 'Лес испортил маску чанков');
  action('save'); await until(() => !st.dirty && !$('busy').classList.contains('show'), 'Лес чанков не сохранён');
  action('project-open'); await until(() => st.doc !== doc && !$('busy').classList.contains('show'), 'Чанки не открылись повторно');
  assert(st.doc.forests[0].density === 80, 'Лес чанков не сохранил параметры');
  action('export'); await until(() => $('status-dirty').textContent.includes('PNG'), 'Потоковый PNG не сохранён');
  const chunkDiff = await checkExport(st.chunkProject.path.replace(/[\\/]?$/, '/') + '../map.wmap');
  // На общем виде большого мира сохраняем только экран кандидатов и грубые маски.
  const large = new window.AF.ChunkDoc({ w: 32768, h: 32768, levels: 7,
    provider: { readChunk: (_x, _y, level) => new Uint8Array((1024 / 2 ** level) ** 2).fill(255) } });
  const whole = { x0: 0, y0: 0, x1: 32768, y1: 32768 };
  const bigForest = { ...st.doc.forests[0], polygon: [0, 0, 32768, 0, 32768, 32768, 0, 32768] };
  const distant = document.createElement('canvas'); distant.width = 512; distant.height = 512;
  const dc = distant.getContext('2d'); dc.scale(1 / 64, 1 / 64);
  const timings = [];
  for (let i = 0; i < 6; i++) {
    const start = performance.now(); F.draw(dc, bigForest, whole, F.suitableFor(large, 6), imageFor, 1 / 64);
    timings.push(Math.round((performance.now() - start) * 10) / 10);
  }
  assert(large.stats.peakBytes < 1024 * 1024 && F.cacheStats().bytes <= F.cacheStats().budget, 'Неограниченная память леса');
  tool('forest'); st.view.cx = 420; st.view.cy = 360; st.view.zoom = 1.3;
  // Обновление вида через событие без начала нового контура.
  pointer('pointermove', 300, 300);
  return { ok: true, species: rels.length, trees: trees.length, diff, ordinaryDiff, chunkDiff, undoRedo: true,
    wmap: true, chunkMeta: true, exports: true, largeViewMs: timings, coarseMaskBytes: large.stats.peakBytes, cache: F.cacheStats() };
})()
