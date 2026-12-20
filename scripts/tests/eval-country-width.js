/**
 * Инструмент «Страны» не должен распирать окно.
 *
 * Длинная подсказка стран в статусбаре раздувала min-content строки body:
 * `.workspace` с `min-width: auto` рос до 1578 px при окне 1366, правая панель
 * и меню инструментов уезжали за экран. Проверяем, что body остаётся по окну,
 * панель и ящик на месте, а подсказка обрезается многоточием.
 *
 *   $env:STILUS_SHOT="shots/country-panel-fixed.png"
 *   $env:STILUS_EVAL_FILE="scripts/tests/eval-country-width.js"
 *   $env:STILUS_USER_DATA="shots/countrywidth/userdata"
 *   node scripts/launch.js
 */
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { fails: [], rows: [] };
  const fail = (m) => out.fails.push(m);
  const eq = (a, b, what) => {
    if (a !== b) fail(`${what}: ожидалось ${JSON.stringify(b)}, получено ${JSON.stringify(a)}`);
  };
  const rect = (sel) => {
    const n = document.querySelector(sel);
    if (!n) return null;
    const r = n.getBoundingClientRect();
    return { left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width) };
  };
  const check = (width) => {
    const row = {
      width,
      inner: window.innerWidth,
      body: document.body.scrollWidth,
      workspace: Math.round(document.querySelector('.workspace').getBoundingClientRect().width),
      side: rect('.side'),
      drawer: rect('#tools-drawer'),
      hint: (() => {
        const h = document.querySelector('.status-hint');
        return h ? { client: h.clientWidth, scroll: h.scrollWidth } : null;
      })()
    };
    eq(row.body, row.inner, `${width}: body шире окна`);
    eq(row.workspace, row.inner, `${width}: workspace шире окна`);
    if (row.side) eq(row.side.right <= row.inner + 1, true, `${width}: панель за окном`);
    if (row.drawer) {
      const gap = row.side.left - row.drawer.right;
      eq(gap >= 8, true, `${width}: отступ от боковой панели ${gap} px`);
    }
    if (row.hint) eq(row.hint.scroll >= row.hint.client, true, `${width}: подсказка не обрезается`);
    out.rows.push(row);
  };

  document.getElementById('start-screen').hidden = true;
  await wait(120);
  document.querySelector('[data-tool="country"]').click();
  await wait(350);
  document.getElementById('tools-toggle').click();
  await wait(500);
  check(window.innerWidth);

  out.ok = out.fails.length === 0;
  return out;
})()
