/**
 * Свои типы мира: сохранить текущие ползунки, применить, удалить, сбросить.
 *
 *   $env:STILUS_SHOT="shots/world-types.png"
 *   $env:STILUS_EVAL_FILE="scripts/tests/eval-worldtypes.js"
 *   $env:STILUS_USER_DATA="shots/worldtypestest/userdata"
 *   node scripts/launch.js
 */
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const state = window.__stilus;
  const out = { fails: [] };
  const fail = (m) => out.fails.push(m);
  const eq = (a, b, what) => {
    if (a !== b) fail(`${what}: ожидалось ${JSON.stringify(b)}, получено ${JSON.stringify(a)}`);
  };
  const setRange = (key, value) => {
    const input = document.querySelector(`[data-gen="${key}"]`);
    if (!input) {
      fail('нет ползунка ' + key);
      return;
    }
    input.value = String(value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };

  // 1. экран старта и расширенные параметры
  const advanced = document.getElementById('start-advanced');
  advanced.open = true;
  await wait(150);
  out.profileSliders = ['massDecay', 'mainSize', 'islandGain', 'islandShare', 'islandSize']
    .filter((key) => !!document.querySelector(`[data-gen="${key}"]`)).length;
  eq(out.profileSliders, 5, 'пять ползунков формы мира');
  const clusters = document.querySelector('[data-gen="clusters"]');
  const continents = document.querySelector('[data-gen="continents"]');
  for (const chip of document.querySelectorAll('#world-types [data-type]')) {
    chip.click();
    eq(clusters.disabled, chip.dataset.type !== 'clusters', 'доступность скоплений у ' + chip.dataset.type);
    eq(continents.disabled, false, 'доступность материков у ' + chip.dataset.type);
  }
  document.querySelector('#world-types [data-type="clusters"]').click();
  setRange('continents', 1);
  eq(Number(clusters.max), 1, 'граница скоплений по числу материков');
  eq(state.gen.clusters, 1, 'число скоплений ограничено');
  eq(document.getElementById('world-type-note').textContent, 'Изменённый референс', 'ручная правка отмечена');
  document.querySelector('#world-types [data-type="clusters"]').click();

  // 2. сохраняем свой тип
  setRange('massDecay', 111);
  setRange('mainSize', 180);
  await wait(80);
  const nameInput = document.getElementById('world-type-name');
  nameInput.value = 'Свои острова';
  document.getElementById('world-type-save').click();
  await wait(250);
  out.typeId = state.gen.type;
  if (!/^user-/.test(state.gen.type)) fail('тип не стал своим: ' + state.gen.type);
  const saved = await window.api.getWorldTypes();
  out.saved = saved;
  eq(saved && saved.length, 1, 'тип записан в настройки');
  eq(saved && saved[0].values.massDecay, 111, 'затухание сохранено');
  eq(saved && saved[0].values.mainSize, 180, 'крупность сохранена');
  const chip = document.querySelector(`[data-user-type="${state.gen.type}"]`);
  out.chipText = chip ? chip.textContent : null;
  eq(out.chipText, 'Свои острова', 'чип своего типа');
  out.note = document.getElementById('world-type-note').textContent;
  if (!/Свои острова/.test(out.note)) fail('подсказка не называет тип: ' + out.note);

  // 3. переключение на встроенный тип и обратно
  document.querySelector('#world-types [data-type="archipelago"]').click();
  await wait(120);
  eq(state.gen.type, 'archipelago', 'выбран архипелаг');
  eq(state.gen.massDecay, 90, 'у архипелага своё затухание');
  eq(state.gen.islandShare, 70, 'у архипелага суша отведена островам');
  document.querySelector(`[data-user-type="${out.typeId}"]`).click();
  await wait(120);
  eq(state.gen.type, out.typeId, 'свой тип снова выбран');
  eq(state.gen.massDecay, 111, 'значения своего типа вернулись');
  eq(state.gen.mainSize, 180, 'крупность вернулась');

  // 4. удаление
  document.querySelector(`[data-user-type-del="${out.typeId}"]`).click();
  await wait(200);
  eq((await window.api.getWorldTypes()).length, 0, 'тип удалён из настроек');
  eq(state.gen.type, 'clusters', 'после удаления — скопления');
  eq(document.querySelectorAll('#start-user-types .user-type-row').length, 0, 'список пуст');

  // 5. сброс раздела из настроек
  nameInput.value = 'Второй тип';
  document.getElementById('world-type-save').click();
  await wait(200);
  eq((await window.api.getWorldTypes()).length, 1, 'второй тип сохранён');
  document.getElementById('start-screen').hidden = true;
  document.querySelector('[data-action="open-settings"]').click();
  await wait(150);
  const reset = document.querySelector('#prefs-list [data-pref-reset="worldtypes"]');
  out.hasReset = !!reset;
  if (reset) {
    reset.click();
    await wait(250);
  }
  eq(await window.api.getWorldTypes(), null, 'сброс удалил ключ');
  eq(state.worldTypes.length, 0, 'сброс очистил список');
  eq(state.gen.type, 'clusters', 'сброс вернул встроенный тип');

  out.ok = out.fails.length === 0;
  return out;
})()
