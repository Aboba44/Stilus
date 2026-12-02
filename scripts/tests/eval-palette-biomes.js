/**
 * Оформление карты: «Биомы и шкала высот».
 *
 * Проверяет, что в окне есть 17 биомов и 6 якорей высоты, что пустые поля
 * показывают зашитые оттенки, правка ложится в палитру карты и в `MapDoc`, а
 * «Сбросить карту» возвращает умолчания.
 *
 *   $env:STILUS_SHOT="shots/palette-biomes.png"
 *   $env:STILUS_EVAL_FILE="scripts/tests/eval-palette-biomes.js"
 *   $env:STILUS_USER_DATA="shots/palettebiomes/userdata"
 *   node scripts/launch.js
 */
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const state = window.__stilus;
  const MapDoc = window.AF.MapDoc;
  const out = { fails: [] };
  const fail = (m) => out.fails.push(m);
  const eq = (a, b, what) => {
    if (a !== b) fail(`${what}: ожидалось ${JSON.stringify(b)}, получено ${JSON.stringify(a)}`);
  };
  const hex = (rgb) => '#' + rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

  document.getElementById('start-screen').hidden = true;
  document.querySelector('[data-action="open-customize"]').click();
  await wait(300);

  // второе раскрытие в блоке цветов — «Биомы и шкала высот»
  const details = Array.from(document.querySelectorAll('#cust-map-colors .cust-more'));
  out.details = details.length;
  eq(out.details, 2, 'два раскрытия в цветах карты');
  const climate = details[1];
  climate.open = true;
  await wait(120);

  const field = (key) => document.querySelector(`[data-map-color="${key}"]`);
  const biomeKeys = [];
  for (let i = 0; i < 17; i++) if (field('biome' + i)) biomeKeys.push(i);
  const heightKeys = [];
  for (let i = 0; i < 6; i++) if (field('height' + i)) heightKeys.push(i);
  eq(biomeKeys.length, 17, '17 полей биомов');
  eq(heightKeys.length, 6, '6 полей шкалы высот');

  // пустое поле показывает зашитый оттенок
  out.biome10Before = field('biome10').value;
  eq(out.biome10Before, hex(MapDoc.BIOME_TINTS[10]), 'биом 10 до правки');
  out.height5Before = field('height5').value;
  eq(out.height5Before, hex(MapDoc.HEIGHT_RAMP[5]), 'верх шкалы до правки');

  // правка биома уходит в палитру и в MapDoc
  field('biome10').value = '#112233';
  field('biome10').dispatchEvent(new Event('input', { bubbles: true }));
  await wait(200);
  eq(state.palette.biome10, '#112233', 'ключ биома в палитре');
  eq(hex(state.doc.biomeTints()[10]), '#112233', 'MapDoc читает биом из палитры');
  eq(hex(state.doc.biomeTints()[9]), hex(MapDoc.BIOME_TINTS[9]), 'соседний биом прежний');

  // правка высоты
  field('height5').value = '#abcdef';
  field('height5').dispatchEvent(new Event('input', { bubbles: true }));
  await wait(200);
  eq(state.palette.height5, '#abcdef', 'ключ высоты в палитре');
  eq(hex(state.doc.heightRampColors()[5]), '#abcdef', 'MapDoc читает высоту из палитры');

  // сброс карты убирает ключи и возвращает оттенки
  document.querySelector('[data-cust-reset="map"]').click();
  await wait(300);
  eq(state.palette.biome10, undefined, 'после сброса ключа биома нет');
  eq(state.palette.height5, undefined, 'после сброса ключа высоты нет');
  eq(field('biome10').value, out.biome10Before, 'поле биома прежнее');
  eq(field('height5').value, out.height5Before, 'поле высоты прежнее');

  // оставляем раскрытие открытым и прокручиваем к нему — для снимка
  climate.open = true;
  const content = document.querySelector('.cust-content');
  if (content && climate) {
    content.scrollTop += climate.getBoundingClientRect().top - content.getBoundingClientRect().top - 24;
  }
  await wait(250);

  out.ok = out.fails.length === 0;
  return out;
})()
