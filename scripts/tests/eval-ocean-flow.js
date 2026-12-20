/* Сквозная проверка в Electron. STILUS_TEST_DIR и STILUS_USER_DATA должны быть изолированы. */
(async () => {
  const st = window.__stilus, action = window.__stilusAction;
  const { Climate, OceanFlow } = window.AF;
  const $ = id => document.getElementById(id);
  function check(value, message) {
    if (!value) throw Error(message);
  }
  async function until(condition, message) {
    for (let n = 0; n < 400; n++) {
      if (condition()) return;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw Error(message);
  }
  async function open() {
    const old = st.doc;
    action('open');
    await until(() => st.doc !== old && st.doc?.climate && !$('busy').classList.contains('show'), 'Открытие .wmap');
  }
  function pointer(type, x, y) {
    const canvas = $('view'), rect = canvas.getBoundingClientRect(), p = st.view.worldToScreen(x, y);
    canvas.dispatchEvent(new PointerEvent(type, {
      bubbles: true, pointerId: 81, pointerType: 'mouse', button: 0, buttons: type === 'pointerup' ? 0 : 1,
      clientX: rect.left + p.x, clientY: rect.top + p.y
    }));
  }
  function equalField(a, b) {
    return ['kind', 'links', 'east', 'south'].every(key =>
      a[key].length === b[key].length && a[key].every((v, i) => v === b[key][i]));
  }
  const w = 800, h = 480, cell = 4, gw = w / cell, gh = h / cell, seed = 909;
  const mask = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) mask.fill(255, y * w + 360, y * w + 372);
  const climate = { v: 3, seasonVersion: 2, equator: 0.5, band: 1, tilt: 23.5 };
  const painted = 55*gw+91;
  const sample = { app: 'stilus', version: 2, w, h, seed, palette: st.palette, hydro: null,
    mask: await window.api.deflate(mask), biomePaint: [[painted,3]], biomePaintLocked: true, world: { seed, params: { climate },
      terrainCoarse: { cell, max: 1, w: gw, h: gh, elev: await window.api.deflate(new Uint8Array(gw * gh)) } } };
  const saved = await window.api.saveMap({ json: JSON.stringify(sample) });
  check(saved.ok, 'Создание контрольной карты');
  await open();
  const doc = st.doc, field = () => OceanFlow.forMap(st.doc);
  check(doc.climate.version === 3 && !doc.climate.ocean, 'Старая карта открылась в своей модели');
  check(doc.climate.seasons.version === 2 && !doc.climate.seasons.wind, 'При открытии сохранены прежние сезоны');
  const v3Rain = doc.climate.precip.slice();
  action('edit-climate'); $('climate-upgrade').click();
  check(doc.climate.version === Climate.VERSION && doc.climate.ocean, 'Явное обновление модели');
  action('undo');
  await until(() => doc.climate.version === 3 && st.redo.length > 0, 'Отмена обновления');
  check(doc.climate.precip.every((v,i) => v === v3Rain[i]), 'Отмена восстановила прежний климат');
  check(doc.climate.seasons.version === 2, 'Отмена восстановила прежние сезоны');
  action('redo');
  await until(() => doc.climate.version === Climate.VERSION && st.redo.length === 0, 'Возврат к новой модели');
  check(doc.climate.gw === gw && doc.climate.gh === gh, 'Размер климатической сетки');
  const closed = field();
  check(doc.climate.seasons.version === Climate.SEASON_VERSION && doc.climate.seasons.wind && doc.climate.seasons.soil,
    'Обновление включает сезонный ветер и влагу почвы');
  const savedSst = doc.climate.sst.slice();
  check(equalField(doc.climate.ocean, closed), 'Годовой климат использует те же пути воды');
  function section(f) {
    return Array.from({ length: gh }, (_, y) => f.east[y * gw + 91]);
  }
  check(section(closed).every(v => v === 0), 'Поток через сплошной перешеек');
  $('visibility-toggle').click();
  const layer = key => document.querySelector('[data-vis-kind="base"][data-vis-key="' + key + '"]');
  if (st.visibility.currents) layer('currents').click();
  function pixels(target = doc) {
    const img = { data: new Uint8ClampedArray(w * h * 4) };
    target.renderInto(img, w, h, 0, 0, 1);
    return img.data;
  }
  const base = pixels();
  layer('oceanFlow').click();
  check(st.visibility.oceanFlow && doc.visibility.oceanFlow, 'Включение циркуляции');
  check(!$('ocean-legend').hidden && $('ocean-unknown').hidden, 'Легенда рассчитанного океана');
  function select(id, value) {
    $(id).value = String(value); $(id).dispatchEvent(new Event('change', { bubbles: true }));
  }
  const inspectionHistory=st.undo.length, inspectionDirty=st.dirty;
  $('atlas-inspect').click();
  check($('climate-inspect').getAttribute('aria-pressed')==='true', 'Инспектор из легенды');
  select('season-month',0);
  pointer('pointerdown',90,90); pointer('pointerup',90,90);
  const sv=window.AF.SeasonView, card=()=>$('climate-inspection').textContent;
  const selectedCell=()=>Math.floor(sv.point.y/cell)*gw+Math.floor(sv.point.x/cell);
  const path=sv.inspection.path;
  check(path?.length>2 && path.every(([x,y])=>doc.mask[Math.floor(y)*w+Math.floor(x)]===0), 'Подсвеченная ветвь проходит по воде');
  const seaInfo=window.AF.OceanAtlas.inspect(doc,sv.point.x,sv.point.y);
  check(card().includes(seaInfo.speed.toFixed(2)) && card().includes('Годовое течение'), 'Относительная сила выбранной ветви');
  for (const m of [0,6]) {
    select('season-month',m);
    const temp=Climate.seasonalValue(doc.climate,selectedCell(),'sst',m);
    check(card().includes(temp.toFixed(1)+' °C') && sv.inspection.path===path, 'Температура месяца и годовой путь');
  }
  action('zoom-in');
  check(sv.inspection.path===path, 'Выбор сохранён при приближении');
  action('zoom-fit');
  pointer('pointerdown',366,212); pointer('pointerup',366,212);
  const landCell=selectedCell(), wind=Climate.windAt(doc.climate,landCell,6);
  const direction=['В','ЮВ','Ю','ЮЗ','З','СЗ','С','СВ'][(Math.round(Math.atan2(wind.y,wind.x)*4/Math.PI)+8)%8];
  const effect=Climate.coastalEffect(doc.climate,landCell);
  check(!sv.inspection.path && card().includes('Ветер · Июль → '+direction) &&
    card().includes(Climate.seasonalValue(doc.climate,landCell,'precip',6).toFixed(1)+' мм/мес') &&
    card().includes(Math.abs(effect.delta).toFixed(1)+' °C'), 'Ветер, морская поправка и осадки на суше');
  window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
  check(!sv.inspection && !sv.point && $('climate-inspection').hidden, 'Esc снимает выделение');
  check(st.undo.length===inspectionHistory && st.dirty===inspectionDirty, 'Просмотр не меняет историю');
  const overlay = pixels();
  let drawn = 0;
  for (let p = 0; p < mask.length; p++) {
    const j = 4 * p;
    if (base[j] === overlay[j] && base[j+1] === overlay[j+1] && base[j+2] === overlay[j+2]) continue;
    check(mask[p] === 0, 'Стрелка попала на сушу');
    drawn++;
  }
  check(drawn > 0, 'На воде не появились стрелки');
  async function verifyExport(expected) {
    action('export');
    if (st.chunkProject) await until(() => $('busy').classList.contains('show') ||
      $('status-dirty').textContent === 'PNG сохранён', 'Начало потокового экспорта');
    await until(() => !$('busy').classList.contains('show'), 'Окончание экспорта PNG');
    const image = new Image();
    const url = new URL('export.png','file:///'+saved.path.replaceAll('\\','/'));
    url.searchParams.set('version',String(performance.now()));
    await new Promise((resolve,reject) => {
      image.onload=resolve; image.onerror=() => reject(Error('Чтение экспортированной карты'));
      image.src=url.href;
    });
    check(image.width===w && image.height===h, 'Размер экспортированного атласа');
    const canvas=document.createElement('canvas'); canvas.width=w; canvas.height=h;
    const ctx=canvas.getContext('2d'); ctx.drawImage(image,0,0);
    const bytes=ctx.getImageData(0,0,w,h).data;
    for (let y=40; y<h-40; y++) for (let x=40; x<w-40; x++) {
      const p=(y*w+x)*4;
      for (let c=0;c<4;c++) check(bytes[p+c]===expected[p+c],'PNG отличается от слоя карты');
    }
  }
  await verifyExport(overlay);
  layer('oceanFlow').click();
  check(!$('ocean-legend').hidden && st.view.previewOcean && !doc.visibility.oceanFlow, 'Предпросмотр атласа в разделе течений');
  await verifyExport(base);
  $('climate-close').click();
  check($('ocean-legend').hidden && !st.view.previewOcean, 'Скрытие легенды после выхода из течений');
  layer('oceanFlow').click();
  const overview = st.view.atlasPixel;
  for (let k=0;k<12 && st.view.atlasPixel!==0.25;k++) action('zoom-in');
  check(st.view.atlasPixel===0.25 && field()===closed, 'При приближении поле океана сохраняется');
  action('zoom-fit');
  check(st.view.atlasPixel===overview, 'Возврат к обзору');
  $('visibility-toggle').click();
  document.querySelector('[data-tool="water"]').click();
  document.querySelector('[data-draw-method="rectangle"]').click();
  const history = st.undo.length;
  pointer('pointerdown', 340, 88);
  pointer('pointermove', 392, 128);
  pointer('pointerup', 392, 128);
  await until(() => doc.mask[106*w+366] === 0 && st.undo.length === history + 1, 'Прорисовка пролива');
  const opened = field(), exchange = section(opened);
  await until(() => !$('ocean-unknown').hidden, 'Легенда температуры в новом проливе до пересчёта');
  const min = Math.min(...exchange), max = Math.max(...exchange), net = exchange.reduce((a,b) => a+b, 0);
  check(min < -0.1 && max > 0.1 && Math.abs(net) < 1e-5, 'Двусторонний обмен через открытый пролив');
  action('undo');
  await until(() => st.redo.length === 1, 'Завершение отмены');
  check(doc.mask.every((v,i) => v === mask[i]) && equalField(field(), closed), 'Отмена должна восстановить берег и поле');
  action('redo');
  await until(() => st.undo.length === history + 1, 'Завершение повтора');
  check(doc.mask[106*w+366] === 0 && equalField(field(), opened), 'Повтор должен восстановить обмен');
  action('save');
  await until(() => !st.dirty && !$('busy').classList.contains('show'), 'Сохранение пролива');
  await open();
  check(st.doc.mask[106*w+366] === 0 && equalField(field(), opened), 'Восстановление поля из .wmap');
  const current = st.doc;
  check(equalField(current.climate.ocean, closed) && savedSst.every((v,i) => v === current.climate.sst[i]),
    'До пересчёта сохраняется последний рассчитанный климат');
  action('edit-climate');
  const beforeRebuild = st.undo.length;
  $('climate-apply').click();
  await until(() => st.undo.length > beforeRebuild && !$('busy').classList.contains('show'), 'Пересчёт климата и стока');
  check(equalField(current.climate.ocean, opened), 'Пересчёт по открывшемуся проливу');
  check(current.biomePaint.get(painted) === 3, 'Замок сохранил ручной биом при пересчёте');
  const maxChange = current.climate.sst.reduce((v,t,i) =>
    closed.kind[i] && opened.kind[i] ? Math.max(v, Math.abs(t - savedSst[i])) : v, 0);
  check(maxChange > 0.1, 'Температура воды отреагировала на новый поток');
  const newSst = current.climate.sst.slice();
  action('undo');
  await until(() => current.climate.sst.every((v,i) => v === savedSst[i]) && st.redo.length, 'Отмена пересчёта');
  action('redo');
  await until(() => current.climate.sst.every((v,i) => v === newSst[i]) && !st.redo.length, 'Повтор пересчёта');
  $('climate-toggle').click();
  document.querySelector('[data-climate-section="currents"]').click();
  select('season-layer','sst');
  select('season-month',0);
  const x = 90, y = 90, i = Math.floor(y/cell)*gw + Math.floor(x/cell);
  pointer('pointerdown',x,y); pointer('pointerup',x,y);
  const january = Climate.seasonalValue(current.climate,i,'sst',0);
  check($('season-table').rows[0]?.cells[1].textContent === january.toFixed(1), 'Январская температура в таблице');
  const tip = window.AF.SeasonView.tip(x,y);
  check(tip.includes(january.toFixed(1)), 'Январская температура в точке');
  const waterOverlay = window.AF.SeasonView.overlay.getContext('2d');
  check(waterOverlay.getImageData(91,65,1,1).data[3] === 0 &&
    waterOverlay.getImageData(Math.floor(x/cell),Math.floor(y/cell),1,1).data[3] !== 0, 'Сезонная карта только на воде');
  select('season-month',6);
  const july = Climate.seasonalValue(current.climate,i,'sst',6);
  check(july > january && current.climate.sst.every((v,i) => v === newSst[i]), 'Смена месяца сохраняет годовое поле');
  action('save');
  await until(() => !st.dirty && !$('busy').classList.contains('show'), 'Сохранение нового климата');
  await open();
  check(st.doc.climate.sst.every((v,i) => v === newSst[i]) &&
    Climate.seasonalValue(st.doc.climate,i,'sst',6) === july, 'Открытие нового годового и сезонного поля');
  action('project-save');
  await until(() => st.chunkProject && st.doc.climate?.ocean && !$('busy').classList.contains('show'), 'Открытие проекта-чанков');
  check(st.doc.climate.sst.every((v,i) => v === newSst[i]) && equalField(st.doc.climate.ocean, opened) &&
    Climate.seasonalValue(st.doc.climate,i,'sst',6) === july, 'Совпадение океана в .wmap и проекте-чанках');
  $('visibility-toggle').click();
  if (!st.visibility.oceanFlow) layer('oceanFlow').click();
  check(!$('ocean-legend').hidden, 'Легенда в проекте-чанках');
  $('visibility-toggle').click();
  await verifyExport(pixels(st.doc));
  return { drawn, min, max, net, undo: true, redo: true, reopened: true, chunks: true,
    pngWithAtlas:true, pngWithoutAtlas:true, chunkPng:true, maxChange, january, july };
})()
