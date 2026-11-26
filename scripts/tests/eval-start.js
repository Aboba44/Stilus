/**
 * Создание мира из стартового экрана: пропорции 3:1, ступень «Стандарт»,
 * тип «Архипелаг», реки выключены, свой seed. Проверяет, что мир создан,
 * размер и seed доехали, слой рек действительно выключен, а инструмент
 * остался тем же (создание — не смена инструмента).
 */
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const busyEl = document.getElementById('busy');
  const idle = async (limit = 240000) => {
    const t0 = Date.now();
    while (busyEl.classList.contains('show') && Date.now() - t0 < limit) await wait(100);
    return Date.now() - t0;
  };

  const out = {};
  out.startVisible = !document.getElementById('start-screen').hidden;

  // 3:1 + «Стандарт» (6 Мп)
  [...document.querySelectorAll('#start-aspects .chip')].find((b) => b.textContent.trim() === '3:1').click();
  document.querySelector('#start-sizes .size-option[data-step="m"]').click();
  out.sheet = {
    w: Number(document.getElementById('sheet-w').value),
    h: Number(document.getElementById('sheet-h').value),
    note: document.getElementById('sheet-note').textContent
  };

  // тип и слои
  document.querySelector('#world-types .type-option[data-type="archipelago"]').click();
  out.typeNote = document.getElementById('world-type-note').textContent;
  const rivers = document.getElementById('layer-rivers');
  rivers.checked = false;
  rivers.dispatchEvent(new Event('change', { bubbles: true }));
  out.riversSliderDisabled = document.querySelector('[data-gen="rivers"]').disabled;
  out.landSlider = document.querySelector('[data-gen="land"]').value;

  // seed и «не менять инструмент»
  const seedEl = document.getElementById('seed-input');
  seedEl.value = '424242';
  seedEl.dispatchEvent(new Event('change', { bubbles: true }));
  document.querySelector('.tool[data-tool="water"]').click();
  out.toolBefore = document.querySelector('.tool.active').dataset.tool;

  const t0 = performance.now();
  document.getElementById('start-create').click();
  await wait(250);
  out.startHiddenAfterClick = document.getElementById('start-screen').hidden;
  await idle(240000);
  out.generateMs = Math.round(performance.now() - t0);

  const doc = window.__atlas.doc;
  let riverPixels = 0;
  if (doc && doc.world && doc.world.river) {
    for (let i = 0; i < doc.world.river.length; i++) if (doc.world.river[i] > 0) riverPixels++;
  }
  out.meta = {
    size: document.getElementById('meta-size').textContent,
    world: document.getElementById('meta-world').textContent,
    seed: document.getElementById('meta-seed').textContent,
    history: document.getElementById('meta-history').textContent,
    dirty: document.getElementById('status-dirty').textContent
  };
  out.doc = {
    w: doc.w,
    h: doc.h,
    hasWorld: !!doc.world,
    seed: doc.world ? doc.world.seed : null,
    type: doc.world ? doc.world.params.worldType : null,
    riverPixels,
    islandsParam: doc.world ? doc.world.params.islands : null,
    coastParam: doc.world ? doc.world.params.coast : null
  };
  out.toolAfter = document.querySelector('.tool.active').dataset.tool;
  out.tiles = window.__atlas.view ? window.__atlas.view.renderedTiles : null;
  out.fails = [];
  if (!out.startHiddenAfterClick) out.fails.push('стартовый экран не закрылся');
  if (!out.doc.hasWorld) out.fails.push('мир не сгенерирован');
  if (out.doc.seed !== 424242) out.fails.push('seed не тот: ' + out.doc.seed);
  if (out.doc.type !== 'archipelago') out.fails.push('тип не тот: ' + out.doc.type);
  if (out.doc.riverPixels > 0) out.fails.push('реки не выключились: ' + out.doc.riverPixels);
  if (out.doc.w !== out.sheet.w || out.doc.h !== out.sheet.h) out.fails.push('размер листа не тот');
  if (out.toolAfter !== 'water') out.fails.push('создание сменило инструмент на ' + out.toolAfter);
  if (!out.riversSliderDisabled) out.fails.push('ползунок рек не погас');
  if (out.doc.islandsParam === 0) out.fails.push('острова выключились сами');
  out.ok = out.fails.length === 0;
  return out;
})()
