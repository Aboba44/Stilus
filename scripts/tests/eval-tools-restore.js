/**
 * Память инструментов, вторая половина: после перезапуска приложение должно
 * открыться с кистью 300, рекой 30, штампом 260 и пером 5.5; сброс раздела
 * «Инструменты» возвращает умолчания и удаляет ключ.
 *
 * Запускать вторым, с той же папкой настроек:
 *   $env:STILUS_SHOT="shots/tools-restore.png"
 *   $env:STILUS_EVAL_FILE="scripts/tests/eval-tools-restore.js"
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

  // 1. значения поднялись из настроек до первого действия
  eq(state.brush.size, 300, 'размер кисти после перезапуска');
  eq(state.waterWidth, 30, 'ширина реки после перезапуска');
  eq(state.stampSize, 260, 'размер штампа после перезапуска');
  eq(state.countryBrush.width, 5.5, 'толщина пера после перезапуска');
  eq(state.countryBrush.rough, 40, 'дрожание пера после перезапуска');
  out.sliderSize = document.getElementById('brush-size').value;
  eq(out.sliderSize, '300', 'ползунок кисти после загрузки');

  // 2. сброс раздела возвращает умолчания и удаляет ключ
  document.getElementById('start-screen').hidden = true;
  document.querySelector('[data-action="open-settings"]').click();
  await wait(150);
  const btn = document.querySelector('#prefs-list [data-pref-reset="tools"]');
  if (!btn) fail('нет кнопки сброса раздела «Инструменты»');
  else {
    btn.click();
    await wait(400);
  }
  eq(await window.api.getTools(), null, 'сброс инструментов: ключ удалён');
  eq(state.brush.size, 120, 'сброс инструментов: кисть');
  eq(state.waterWidth, 4, 'сброс инструментов: река');
  eq(state.countryBrush.width, 2, 'сброс инструментов: перо');
  out.sliderAfterReset = document.getElementById('brush-size').value;
  eq(out.sliderAfterReset, '120', 'ползунок после сброса');

  out.ok = out.fails.length === 0;
  return out;
})()
