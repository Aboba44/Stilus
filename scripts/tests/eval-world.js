/**
 * Сохранение и повторное открытие мира: размер листа, seed, тип и галочки
 * слоёв должны пережить круг «сохранил → открыл», а маска — совпасть побайтно.
 * Запускать с STILUS_TEST_DIR (диалоги заменяются фиксированным путём).
 */
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const busyEl = document.getElementById('busy');
  const idle = async (limit = 240000) => {
    const t0 = Date.now();
    while (busyEl.classList.contains('show') && Date.now() - t0 < limit) await wait(100);
    return Date.now() - t0;
  };
  const checksum = (mask) => {
    let h = 0;
    for (let i = 0; i < mask.length; i += 997) h = (h * 31 + mask[i]) | 0;
    return h;
  };

  const out = { fails: [] };
  const fail = (m) => out.fails.push(m);

  // 3:2, «Стандарт», seed 777, без рек
  [...document.querySelectorAll('#start-aspects .chip')].find((b) => b.textContent.trim() === '3:2').click();
  document.querySelector('#start-sizes .size-option[data-step="m"]').click();
  const seedEl = document.getElementById('seed-input');
  seedEl.value = '777';
  seedEl.dispatchEvent(new Event('change', { bubbles: true }));
  const rivers = document.getElementById('layer-rivers');
  rivers.checked = false;
  rivers.dispatchEvent(new Event('change', { bubbles: true }));

  // Недефолтные стартовые параметры: они должны пережить сохранение/открытие.
  const setGen = (key, value) => {
    const input = document.querySelector(`[data-gen="${key}"]`);
    input.value = String(value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };
  setGen('lakes', 80);
  setGen('shore', 70);
  setGen('climateEq', 35);
  setGen('climateHeat', 4);
  setGen('climateWet', 140);
  setGen('climateBand', 150);

  document.getElementById('start-create').click();
  await wait(250);
  await idle(240000);

  const doc = window.__stilus.doc;
  const maskBefore = checksum(doc.mask);
  out.created = {
    size: document.getElementById('meta-size').textContent,
    world: document.getElementById('meta-world').textContent,
    seed: document.getElementById('meta-seed').textContent,
    islandFragment: doc.world ? doc.world.params.islandFragment : null,
    islandElongation: doc.world ? doc.world.params.islandElongation : null,
    lakes: doc.world ? doc.world.params.lakes : null,
    climateEq: doc.world && doc.world.params.climate ? doc.world.params.climate.equator : null,
    climateHeat: doc.world && doc.world.params.climate ? doc.world.params.climate.heat : null,
    climateWet: doc.world && doc.world.params.climate ? doc.world.params.climate.wet : null,
    climateBand: doc.world && doc.world.params.climate ? doc.world.params.climate.band : null,
    climateFieldEq: doc.climate ? doc.climate.equator : null,
    climateFieldHeat: doc.climate ? doc.climate.heat : null,
    climateFieldWet: doc.climate ? doc.climate.wet : null,
    climateFieldBand: doc.climate ? doc.climate.band : null,
    shore: doc.palette ? doc.palette.shore : null
  };

  // сохранить
  document.querySelector('[data-action="save"]').click();
  await wait(2500);
  out.afterSave = document.getElementById('status-dirty').textContent;

  // открыть тот же файл
  document.querySelector('[data-action="open"]').click();
  await idle(240000);
  await wait(1200);
  await idle(240000);

  const opened = window.__stilus.doc;
  out.opened = {
    size: document.getElementById('meta-size').textContent,
    world: document.getElementById('meta-world').textContent,
    seed: document.getElementById('meta-seed').textContent,
    dirty: document.getElementById('status-dirty').textContent,
    hasWorld: !!opened.world,
    sameMask: checksum(opened.mask) === maskBefore,
    plates: opened.world ? opened.world.plates.length : 0,
    paramsRivers: opened.world ? opened.world.params.rivers : null,
    paramsIslandFragment: opened.world ? opened.world.params.islandFragment : null,
    paramsIslandElongation: opened.world ? opened.world.params.islandElongation : null,
    layersRivers: window.__stilus.layers.rivers,
    riversCheckbox: document.getElementById('layer-rivers').checked,
    genRivers: window.__stilus.gen.rivers,
    genIslandFragment: window.__stilus.gen.islandFragment,
    genIslandElongation: window.__stilus.gen.islandElongation,
    paramsLakes: opened.world ? opened.world.params.lakes : null,
    paramsClimateEq: opened.world && opened.world.params.climate ? opened.world.params.climate.equator : null,
    paramsClimateHeat: opened.world && opened.world.params.climate ? opened.world.params.climate.heat : null,
    paramsClimateWet: opened.world && opened.world.params.climate ? opened.world.params.climate.wet : null,
    paramsClimateBand: opened.world && opened.world.params.climate ? opened.world.params.climate.band : null,
    genLakes: window.__stilus.gen.lakes,
    genClimateEq: window.__stilus.gen.climateEq,
    genShore: window.__stilus.gen.shore,
    paletteShore: opened.palette ? opened.palette.shore : null
  };

  if (!out.opened.hasWorld) fail('мир не восстановился');
  if (!out.opened.sameMask) fail('маска не совпала после круга');
  if (out.opened.size !== out.created.size) fail('размер изменился: ' + out.opened.size);
  if (out.opened.seed !== '777') fail('seed изменился: ' + out.opened.seed);
  if (out.opened.world !== out.created.world) fail('тип изменился: ' + out.opened.world);
  if (out.opened.layersRivers !== false) fail('галочка рек не восстановилась');
  if (out.opened.riversCheckbox !== false) fail('чекбокс рек не вернулся выключенным');
  if (out.opened.genRivers !== 40) fail('сила рек потерялась: ' + out.opened.genRivers);
  if (Math.abs(out.opened.paramsIslandFragment - out.created.islandFragment) > 0.001) {
    fail('дробность не сохранилась: ' + out.opened.paramsIslandFragment);
  }
  if (Math.abs(out.opened.paramsIslandElongation - out.created.islandElongation) > 0.001) {
    fail('вытянутость не сохранилась: ' + out.opened.paramsIslandElongation);
  }
  if (Math.round(out.opened.genIslandFragment) !== Math.round(out.created.islandFragment * 100)) {
    fail('ползунок дробности не восстановился: ' + out.opened.genIslandFragment);
  }
  if (Math.round(out.opened.genIslandElongation) !== Math.round(out.created.islandElongation * 100)) {
    fail('ползунок вытянутости не восстановился: ' + out.opened.genIslandElongation);
  }
  if (Number(out.opened.paramsLakes) !== Number(out.created.lakes)) fail('озёрность не сохранилась');
  if (Math.abs(Number(out.opened.paramsClimateEq) - Number(out.created.climateEq)) > 1e-6) {
    fail('экватор климата не сохранился');
  }
  if (Number(out.opened.paramsClimateHeat) !== Number(out.created.climateHeat)) fail('тепло климата не сохранилось');
  if (Number(out.opened.paramsClimateWet) !== Number(out.created.climateWet)) fail('влажность климата не сохранилась');
  if (Number(out.opened.paramsClimateBand) !== Number(out.created.climateBand)) fail('ширина пояса не сохранилась');
  if (out.created.climateFieldEq == null) fail('климат не посчитан при создании');
  else {
    if (Math.abs(out.created.climateFieldEq - 0.35) > 1e-6) fail('стартовый экватор не дошёл до климата');
    if (Math.abs(out.created.climateFieldHeat - 4) > 1e-6) fail('стартовое тепло не дошло до климата');
    if (Math.abs(out.created.climateFieldWet - 1.4) > 1e-6) fail('стартовая влажность не дошла до климата');
    if (Math.abs(out.created.climateFieldBand - 1.5) > 1e-6) fail('стартовая ширина пояса не дошла до климата');
  }
  if (Number(out.opened.paletteShore) !== Number(out.created.shore)) fail('ширина отмели не сохранилась');
  if (Number(out.opened.genLakes) !== Math.round(Number(out.created.lakes))) fail('ползунок озёрности не восстановился: ' + out.opened.genLakes);
  if (Number(out.opened.genClimateEq) !== Math.round(Number(out.created.climateEq) * 100)) {
    fail('ползунок экватора не восстановился: ' + out.opened.genClimateEq);
  }
  if (Number(out.opened.genShore) !== Number(out.created.shore)) fail('ползунок отмели не восстановился');
  if (out.opened.dirty !== 'Сохранено') fail('карта после открытия грязная');
  out.ok = out.fails.length === 0;
  return out;
})()
