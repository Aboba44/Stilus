/* Электронная проверка профилей. Нужны изолированные STILUS_USER_DATA и STILUS_TEST_DIR. */
(async () => {
  const st = window.__stilus, act = window.__stilusAction, { Climate: C, SeasonView: view } = window.AF;
  const $ = id => document.getElementById(id), q = selector => document.querySelector(selector);
  const gen = name => q('[data-gen="' + name + '"]');
  const section = name => q('[data-climate-section="' + name + '"]').click();
  const ready = () => !$('busy').classList.contains('show') && !st.generating;
  function check(ok, info) { if (!ok) throw Error(info); }
  async function until(test, info) {
    for (let k = 0; k < 1000; k++) {
      if (ready() && test()) return;
      await new Promise(resolve => setTimeout(resolve, 60));
    }
    throw Error(info);
  }
  function edit(input, value) {
    input.value = String(value);
    for (const type of ['input','change']) input.dispatchEvent(new Event(type, { bubbles: true }));
  }
  function same(a, b, what) {
    check(a?.length && a.length === b?.length && a.every((v, i) => b[i] === v), what);
  }
  function controls(a, b) {
    for (const input of [a, b]) {
      const label = input.closest('label');
      check(!input.disabled && label?.offsetWidth > 0 && label.scrollWidth <= label.clientWidth + 1,
        'Поле вышло за край панели ' + input.outerHTML);
      input.focus();
      check(document.activeElement === input, 'Нет клавиатурного фокуса ' + input.outerHTML);
    }
  }
  function inspect(i) {
    const { gw, cell } = st.doc.climate;
    if (!view.inspection) $('climate-inspect').click();
    const p = st.view.worldToScreen((i % gw + 0.5) * cell, (Math.floor(i / gw) + 0.5) * cell);
    const bounds = $('view').getBoundingClientRect();
    for (const type of ['pointerdown','pointerup']) $('view').dispatchEvent(new PointerEvent(type, {
      pointerId: 84, pointerType: 'mouse', bubbles: true, button: 0,
      buttons: type === 'pointerdown' ? 1 : 0, clientX: bounds.left + p.x, clientY: bounds.top + p.y
    }));
    return $('climate-inspection').textContent;
  }
  $('start-advanced').open = true;
  q('[data-start-advanced-tab="climate"]').click();
  const preset = gen('climatePreset'), quality = gen('climateQuality');
  controls(preset, quality);
  check(preset.offsetWidth > 0 && quality.offsetWidth > 0, 'Не видны настройки на старте');
  check(preset.value === 'simple' && quality.value === 'standard', 'Начальные значения');
  $('layer-climate').click();
  check(preset.disabled && quality.disabled, 'Слой отключён');
  $('layer-climate').click();
  edit(preset, 'realistic'); edit(quality, 'high');
  $('start-world-reset').click();
  check(preset.value === 'simple' && quality.value === 'standard', 'Сброс настроек');
  q('#start-sizes .size-option[data-step="xs"]').click();
  edit($('seed-input'), 771);
  edit(preset, 'realistic'); edit(quality, 'economy');
  check(st.gen.climatePreset === 'realistic' && st.gen.climateQuality === 'economy', 'Выбор до создания мира');
  const before = st.doc;
  $('start-create').click();
  await until(() => st.doc !== before && st.doc?.climate, 'Создание карты');
  const doc = st.doc, original = doc.climate, cp = doc.world.params.climate;
  check(cp.preset === 'realistic' && cp.quality === 'economy' && original.seasons.soil.capacity,
    'Правдоподобная генерация ' + JSON.stringify(cp));
  check(original.ocean.depth?.some(v => v > 1000), 'Нет глубины океана из тектоники');
  const i = original.land.findIndex((v, i) => v && original.seasons.soil.capacity[i] < 147);
  const j = original.ocean.upwelling.findIndex(v => v > 30);
  check(i > 0 && j > 0, 'Контрольные точки суши и моря');
  const x = (i % original.gw + 0.5) * original.cell, y = (Math.floor(i / original.gw) + 0.5) * original.cell;
  doc.biomePaint.set(Math.floor(y / doc.biomePaintCell) * Math.ceil(doc.w / doc.biomePaintCell) +
    Math.floor(x / doc.biomePaintCell), C.BIOME.TAIGA);
  section('world');
  controls($('climate-preset'), $('climate-quality'));
  check(!$('climate-settings').hidden && $('climate-preset').value === 'realistic' &&
    $('climate-quality').value === 'economy', 'Параметры мира');
  const count = st.undo.length;
  edit($('climate-preset'), 'simple');
  check(!ready(), 'Нет сообщения о пересчёте');
  act('undo');
  check(st.undo.length === count, 'Отмена во время пересчёта');
  await until(() => st.undo.length === count + 1 && doc.climate.settings.preset === 'simple', 'Упрощённый режим');
  check(!doc.climate.ocean.swing && !doc.climate.seasons.soil.capacity && doc.hydroStale, 'Отключение дополнительных расчётов');
  check(doc.paintedBiomeAt(x, y) === C.BIOME.TAIGA, 'Защищённая кисть');
  act('undo');
  await until(() => cp.preset === 'realistic', 'Отмена пресета');
  same(doc.climate.precip, original.precip, 'Осадки после отмены');
  check(!doc.hydroStale && $('climate-preset').value === cp.preset, 'Восстановление стока и выбора');
  act('redo');
  await until(() => cp.preset === 'simple', 'Повтор пресета');
  act('undo');
  await until(() => cp.preset === 'realistic', 'Возврат в правдоподобный режим');
  edit($('climate-quality'), 'standard');
  await until(() => cp.quality === 'standard', 'Качество');
  check(doc.climate.ocean.swing && doc.climate.settings.quality === cp.quality, 'Качество не изменило пресет');
  const history = st.undo.length;
  $('climate-apply').click();
  await until(() => st.undo.length > history && !doc.hydroStale, 'Сток');
  const saved = doc.climate;
  check(saved.ocean.depth && saved.ocean.swing && doc.hydro?.rivers?.length, 'Реки и глубины');
  const undoCount = st.undo.length;
  edit($('season-tilt'), 0);
  await until(() => st.undo.length === undoCount + 1, 'Нулевой наклон');
  check(doc.hydroStale && !doc.climate.ocean.swing, 'При нулевом наклоне остались сезонные течения');
  check(st.undo.some(e => e.type === 'climate' && e.before.inputs && !e.before.climate),
    'История удерживает все расчётные поля');
  const packed = st.undo.filter(e => e.type === 'climate').flatMap(e => [e.before.inputs, e.after.inputs]).filter(Boolean);
  check(packed.length >= 2 && packed.some(s => s.params.quality !== packed[0].params.quality),
    'Не упакованы шаги с разным качеством');
  for (const key of ['altMeters', 'land', 'oceanLinks', 'depth']) {
    check(packed[0][key] && packed.every(s => s[key] === packed[0][key]), 'История дублирует поле ' + key);
  }
  for (let n = undoCount; n >= count; n--) {
    act('undo');
    await until(() => st.undo.length === n, 'Несколько отмен подряд');
  }
  for (const key of ['alt','temp','precip','biome','sst']) same(doc.climate[key], original[key], 'История ' + key);
  same(doc.climate.ocean.depth, original.ocean.depth, 'Дно после отмены');
  same(doc.climate.seasons.soil.capacity, original.seasons.soil.capacity, 'Почва после отмены');
  check(!doc.hydroStale && cp.quality === 'economy', 'Отмена не вернула годовой сток');
  for (let n = count + 1; n <= undoCount; n++) {
    act('redo');
    await until(() => st.undo.length === n, 'Повтор изменений');
  }
  check(doc.hydro.climate === doc.climate && !doc.hydroStale && cp.quality === 'standard', 'Повтор пересчёта');
  act('save');
  await until(() => !st.dirty, 'Сохранение');
  act('open');
  await until(() => st.doc !== doc && st.doc?.climate, 'Открытие');
  const cl = st.doc.climate;
  check(cl.settings.preset === 'realistic' && cl.settings.quality === 'standard' &&
    st.gen.climatePreset === 'realistic' && st.gen.climateQuality === 'standard', 'Профиль после открытия');
  check(st.doc.paintedBiomeAt(x, y) === C.BIOME.TAIGA, 'Кисть после открытия');
  for (const key of ['temp','precip','biome','sst','alt']) same(cl[key], saved[key], key);
  for (const key of ['depth','south','east','thermal']) same(cl.ocean[key], saved.ocean[key], key);
  same(cl.seasons.soil.moisture, saved.seasons.soil.moisture, 'Запасы воды');
  section('currents'); edit($('season-month'), 6);
  const sea = inspect(j);
  check(sea.includes('Течение · Июль') && sea.includes(C.seasonalValue(cl,j,'sst',6).toFixed(1)+' °C'), sea);
  if (C.upwellingAt(cl, j, 6) >= 0.05) check(sea.includes('Подъём холодной воды') &&
    sea.includes('−'+C.upwellingAt(cl, j, 6).toFixed(1)+' °C'), sea);
  section('air');
  const air = inspect(i), c = C.biomeConditions(cl, i);
  check(air.includes('Ветер · Июль') && air.includes('Вклад моря · Июль') &&
    air.includes(Math.abs(C.coastalEffect(cl, i, 6).delta).toFixed(1)+' °C') &&
    air.includes('Биом кистью') && air.includes('Ёмкость почвы '+c.capacity) &&
    air.includes('Месяцев для роста '+c.growing) && air.includes('с засухой '+c.dryMonths), air);
  section('inland');
  check($('season-month').value === '6' && !view.inspection, 'Смена раздела');
  const banks = C.bankMoisture(cl, st.doc.hydro);
  const bank = banks.findIndex((value, k) => {
    if (value < 70) return false;
    const x = (k % cl.gw + 0.5) * cl.cell, y = (Math.floor(k / cl.gw) + 0.5) * cl.cell;
    return st.doc.mask[Math.floor(y) * st.doc.w + Math.floor(x)] >= 128 &&
      st.doc.atlasBiomeAt(x, y) !== st.doc.atlasBiomeAt(x, y, false);
  });
  check(bank >= 0, 'Нет поймы для проверки');
  const bankText = inspect(bank);
  check(bankText.includes('У воды · ') && bankText.includes('По климату · '), bankText);
  inspect(i);
  check(!st.dirty, 'Просмотр изменил карту');
  const rivers = st.doc.hydro.rivers.length;
  act('project-save');
  await until(() => st.chunkProject && st.doc.climate?.ocean, 'Создание проекта-чанков');
  const chunk = st.doc.climate;
  for (const key of ['alt','temp','precip','biome','sst']) same(chunk[key], cl[key], 'По частям ' + key);
  for (const key of ['depth','south','east','thermal','upwelling']) same(chunk.ocean[key], cl.ocean[key], 'Океан по частям ' + key);
  same(chunk.seasons.soil.capacity, cl.seasons.soil.capacity, 'Дренаж по частям');
  for (let month = 0; month < 12; month++) {
    check(C.seasonalValue(chunk, j, 'sst', month) === C.seasonalValue(cl, j, 'sst', month), 'Море ' + month);
    check(C.seasonalValue(chunk, i, 'soil', month) === C.seasonalValue(cl, i, 'soil', month), 'Почва ' + month);
  }
  act('open');
  await until(() => !st.chunkProject && st.doc.climate?.settings, 'Возврат к обычной карте');
  section('world');
  return { preset: cl.settings.preset, quality: cl.settings.quality, cells: cl.land.length,
    rivers, sea, air, bankText, opened: true, undo: true, redo: true, chunks: true };
})();
