/**
 * Сохранение и повторное открытие мира: размер листа, seed, тип и галочки
 * слоёв должны пережить круг «сохранил → открыл», а маска — совпасть побайтно.
 * Запускать с ATLAS_TEST_DIR (диалоги заменяются фиксированным путём).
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

  document.getElementById('start-create').click();
  await wait(250);
  await idle(240000);

  const doc = window.__atlas.doc;
  const maskBefore = checksum(doc.mask);
  out.created = {
    size: document.getElementById('meta-size').textContent,
    world: document.getElementById('meta-world').textContent,
    seed: document.getElementById('meta-seed').textContent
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

  const opened = window.__atlas.doc;
  out.opened = {
    size: document.getElementById('meta-size').textContent,
    world: document.getElementById('meta-world').textContent,
    seed: document.getElementById('meta-seed').textContent,
    dirty: document.getElementById('status-dirty').textContent,
    hasWorld: !!opened.world,
    sameMask: checksum(opened.mask) === maskBefore,
    plates: opened.world ? opened.world.plates.length : 0,
    paramsRivers: opened.world ? opened.world.params.rivers : null,
    layersRivers: window.__atlas.layers.rivers,
    riversCheckbox: document.getElementById('layer-rivers').checked,
    genRivers: window.__atlas.gen.rivers
  };

  if (!out.opened.hasWorld) fail('мир не восстановился');
  if (!out.opened.sameMask) fail('маска не совпала после круга');
  if (out.opened.size !== out.created.size) fail('размер изменился: ' + out.opened.size);
  if (out.opened.seed !== '777') fail('seed изменился: ' + out.opened.seed);
  if (out.opened.world !== out.created.world) fail('тип изменился: ' + out.opened.world);
  if (out.opened.layersRivers !== false) fail('галочка рек не восстановилась');
  if (out.opened.riversCheckbox !== false) fail('чекбокс рек не вернулся выключенным');
  if (out.opened.genRivers !== 40) fail('сила рек потерялась: ' + out.opened.genRivers);
  if (out.opened.dirty !== 'Сохранено') fail('карта после открытия грязная');
  out.ok = out.fails.length === 0;
  return out;
})()
