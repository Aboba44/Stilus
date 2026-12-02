/**
 * Узкое окно: шапка не должна быть шире окна, иначе правый край с панелью и
 * кнопками окна уезжает за экран (ноутбук 1366 с масштабом 125–150 %).
 *
 * Ширину меняем у body, окно остаётся минимальным: так проверяются сразу все
 * ступени медиазапросов. Запускать при STILUS_WIN_SIZE=900x700.
 *
 *   $env:STILUS_WIN_SIZE="900x700"
 *   $env:STILUS_EVAL_FILE="scripts/tests/eval-narrow.js"
 *   $env:STILUS_USER_DATA="shots/narrowtest/userdata"
 *   node scripts/launch.js
 */
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { fails: [], rows: [] };
  const eq = (a, b, what) => {
    if (a !== b) out.fails.push(`${what}: ожидалось ${b}, получено ${a}`);
  };
  await wait(150);
  out.dpr = window.devicePixelRatio;
  for (const width of [1120, 1100, 1050, 1000, 950, 900]) {
    document.body.style.width = width + 'px';
    await wait(60);
    const bar = document.querySelector('.topbar');
    const win = document.querySelector('.win-controls');
    const row = {
      width,
      barClient: bar.clientWidth,
      barScroll: bar.scrollWidth,
      overflow: bar.scrollWidth - bar.clientWidth,
      winRight: Math.round(win.getBoundingClientRect().right)
    };
    out.rows.push(row);
    eq(row.overflow <= 0, true, `шапка шире окна на ${width} px (${row.overflow})`);
    eq(row.winRight <= width + 1, true, `кнопки окна за границей на ${width} px`);
  }
  document.body.style.width = '';
  out.ok = out.fails.length === 0;
  return out;
})()
