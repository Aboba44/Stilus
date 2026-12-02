/**
 * Оформление карты: производные цвета под раскрытием «Ещё цвета».
 *
 * Проверяет, что скрытые поля палитры (`landLo`, `seaDeep`, `salt`, …) есть в
 * окне, показывают настоящий цвет из `doc.colors`, меняют палитру и рендер, а
 * «Сбросить карту» возвращает исходные оттенки и убирает ключи из палитры.
 *
 *   $env:STILUS_SHOT="shots/eval-palette-extra.png"
 *   $env:STILUS_EVAL_FILE="scripts/tests/eval-palette-extra.js"
 *   $env:STILUS_USER_DATA="shots/palettetest/userdata"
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
  const hex = (rgb) => '#' + rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

  document.getElementById('start-screen').hidden = true;
  const openBtn = document.querySelector('[data-action="open-customize"]');
  if (!openBtn) {
    fail('нет кнопки «Оформление»');
    out.ok = false;
    return out;
  }
  openBtn.click();
  await wait(300);

  const more = document.querySelector('#cust-map-colors .cust-more');
  out.hasMore = !!more;
  if (!more) {
    out.ok = false;
    return out;
  }
  more.open = true;
  await wait(100);

  const field = (key) => document.querySelector(`[data-map-color="${key}"]`);
  out.fields = ['landLo', 'landHi', 'landDry', 'seaDeep', 'seaShadow', 'seaWarm', 'seaCold',
    'ice', 'riverDry', 'riverMud', 'riverDeep', 'salt', 'currentWarm', 'currentCold',
    'equatorLine'].filter((key) => !!field(key));
  eq(out.fields.length, 15, 'все производные цвета на месте');

  // 1. пустое поле показывает настоящий производный оттенок, а не чёрный
  const before = hex(state.doc.colors.landLo);
  out.before = before;
  eq(field('landLo').value, before, 'landLo до правки');
  if (before === '#000000') fail('landLo показывает чёрный вместо оттенка');
  eq(field('salt').value, hex(state.doc.colors.salt), 'salt до правки');

  // 2. правка уходит в палитру и в рендер
  field('landLo').value = '#112233';
  field('landLo').dispatchEvent(new Event('input', { bubbles: true }));
  await wait(250);
  eq(state.palette.landLo, '#112233', 'ключ в палитре');
  eq(hex(state.doc.colors.landLo), '#112233', 'цвет в документе');
  out.preview = document.getElementById('cust-preview-note')?.textContent || '';

  // 3. сброс оформления карты убирает ключи и возвращает оттенки
  document.querySelector('[data-cust-reset="map"]').click();
  await wait(300);
  eq(state.palette.landLo, undefined, 'после сброса ключа нет');
  eq(hex(state.doc.colors.landLo), out.before, 'после сброса оттенок прежний');
  eq(field('landLo').value, out.before, 'после сброса поле прежнее');

  out.ok = out.fails.length === 0;
  return out;
})()
