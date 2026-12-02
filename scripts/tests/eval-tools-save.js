/**
 * Память инструментов, первая половина: меняем кисть, ширину реки и штамп
 * через панели и ждём отложенную запись в settings.json.
 *
 * Запуск вместе с `eval-tools-restore.js` (та же папка настроек):
 *   $env:STILUS_SHOT="shots/tools-save.png"
 *   $env:STILUS_EVAL_FILE="scripts/tests/eval-tools-save.js"
 *   $env:STILUS_USER_DATA="shots/toolstest/userdata"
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
  const set = (id, value, events) => {
    const input = document.getElementById(id);
    if (!input) {
      fail('нет поля ' + id);
      return;
    }
    input.value = String(value);
    for (const type of events || ['input', 'change']) {
      input.dispatchEvent(new Event(type, { bubbles: true }));
    }
  };

  document.getElementById('start-screen').hidden = true;

  // кисть суши: размер и сила
  set('brush-size', 300);
  set('brush-strength', 35);
  // ширина новой реки
  set('water-width', 30);
  // штамп
  set('stamp-size', 260);
  // перо границы
  set('country-width', 5.5);
  set('country-rough', 40);

  await wait(900);
  out.saved = await window.api.getTools();
  if (!out.saved) {
    fail('настройки инструментов не записались');
  } else {
    eq(out.saved.brush.size, 300, 'размер кисти в файле');
    eq(out.saved.brush.strength, 0.35, 'сила кисти в файле');
    eq(out.saved.water.width, 30, 'ширина реки в файле');
    eq(out.saved.stamp.size, 260, 'размер штампа в файле');
    eq(out.saved.country.width, 5.5, 'толщина пера в файле');
    eq(out.saved.country.rough, 40, 'дрожание пера в файле');
  }
  out.stateSize = state.brush.size;
  eq(out.stateSize, 300, 'размер в памяти');

  out.ok = out.fails.length === 0;
  return out;
})()
