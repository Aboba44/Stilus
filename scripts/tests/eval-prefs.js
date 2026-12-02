/**
 * Сброс и перенос настроек («Настройки» → разделы `AF.Prefs`).
 *
 * Проверяет то, что нельзя проверить без окна: у каждого раздела есть строка
 * и кнопка, сброс удаляет ключ/файл и сразу перечитывает состояние в памяти,
 * «Сбросить всё» проходит по всем разделам, экспорт пишет один JSON, импорт
 * раскладывает его обратно и перечитывает поверхности. Карты и библиотеку
 * символов сброс не трогает — это проверяется на уровне файлов в
 * `scripts/tests/prefs-io.js`.
 *
 * Запуск (обязательна своя папка настроек и тестовая папка для диалогов):
 *   $env:STILUS_SHOT="shots/eval-prefs.png"
 *   $env:STILUS_EVAL_FILE="scripts/tests/eval-prefs.js"
 *   $env:STILUS_USER_DATA="shots/prefstest/userdata"
 *   $env:STILUS_TEST_DIR="shots/prefstest/files"
 *   npm start
 *
 * Перед запуском положить `settings-import.json` в STILUS_TEST_DIR (см. ниже).
 */
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const state = window.__stilus;
  const H = window.AF.Hotkeys;
  const out = { fails: [] };
  const fail = (m) => out.fails.push(m);
  const eq = (a, b, what) => {
    if (a !== b) fail(`${what}: ожидалось ${JSON.stringify(b)}, получено ${JSON.stringify(a)}`);
  };

  // подтверждения в сценарии не должны открывать нативное окно
  window.confirm = () => true;

  document.getElementById('start-screen').hidden = true;
  const openBtn = document.querySelector('[data-action="open-settings"]');
  openBtn.click();
  await wait(120);

  const modal = document.getElementById('settings-modal');
  const list = document.getElementById('prefs-list');
  if (modal.hidden) fail('окно настроек не открылось');

  // 1. разделы и кнопки
  const rows = list ? Array.from(list.querySelectorAll('[data-pref-row]')) : [];
  eq(rows.length, 11, 'число строк разделов');
  out.ids = rows.map((row) => row.dataset.prefRow);
  for (const id of ['hotkeys', 'mapview', 'newmap', 'worldtypes', 'lang', 'controls', 'ui', 'tools', 'assets', 'theme', 'appearance']) {
    if (!out.ids.includes(id)) fail(`нет строки раздела ${id}`);
  }
  out.hasButtons = !!(document.getElementById('prefs-export') &&
    document.getElementById('prefs-import') &&
    document.getElementById('prefs-reset-all'));

  const clickReset = async (id) => {
    const btn = list.querySelector(`[data-pref-reset="${id}"]`);
    if (!btn) {
      fail(`нет кнопки сброса раздела ${id}`);
      return;
    }
    btn.click();
    await wait(250);
  };

  // 2. клавиши: файл был → сброс удаляет ключ, состояние возвращается к умолчаниям
  await window.api.setHotkeys({ save: ['Ctrl+Alt+S'] });
  await clickReset('hotkeys');
  eq((await window.api.getHotkeys()), null, 'сброс клавиш: ключ удалён');
  eq(H.keysOf('save').join('+'), 'Ctrl+S', 'сброс клавиш: состояние в памяти');
  if (!/умолчаниям/.test(document.getElementById('settings-status').textContent)) {
    fail('после сброса клавиш нет сообщения');
  }

  // 3. тема: файл удалён, в документе тема «Ночь»
  await window.api.setTheme({
    bg: '#123456', panel: '#123456', panel2: '#123456', card: '#123456',
    line: '#123456', text: '#123456', textDim: '#123456', textFaint: '#123456',
    accent: '#123456'
  });
  await clickReset('theme');
  eq(await window.api.getTheme(), null, 'сброс темы: файл удалён');
  const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  eq(bg, '#0f1217', 'сброс темы: цвет по умолчанию');

  // 4. новая карта: лист, тип и слои — снова стартовые
  await window.api.setNewMapOptions({
    sheet: { w: 1000, h: 800, aspect: '5:4', step: null, lock: false },
    gen: { land: 55, type: 'ocean', plates: 30 },
    layers: { rivers: false, islands: false, coast: false, climate: false },
    seed: 12345
  });
  await clickReset('newmap');
  eq(await window.api.getNewMapOptions(), null, 'сброс новой карты: ключ удалён');
  eq(state.gen.land, 22, 'сброс новой карты: суша 22%');
  eq(state.gen.type, 'clusters', 'сброс новой карты: тип по умолчанию');
  eq(state.sheet.w, 3000, 'сброс новой карты: ширина листа');
  eq(state.layers.rivers, true, 'сброс новой карты: реки включены');

  // 5. вид карты: свои пресеты и режим уезжают, режим — «Физическая»
  await window.api.setMapView({ mode: 'biomes', visibility: {}, hiddenGroups: [], presets: [] });
  await clickReset('mapview');
  eq(await window.api.getMapView(), null, 'сброс вида: ключ удалён');
  eq(state.viewMode, 'physical', 'сброс вида: режим по умолчанию');
  eq(state.viewPresets.length, 0, 'сброс вида: свои пресеты удалены');

  // 6. оформление новой карты: файл удалён, палитра и стиль — умолчания
  await window.api.setAppearance({
    palette: { land: '#ff0000' },
    style: { textureScale: 1024, textureStrength: 0.2, textureBlend: 'mix', ragged: 50, grain: 50, vignette: 50 },
    textures: { land: null, water: null }
  });
  await clickReset('appearance');
  eq(await window.api.getAppearance(), null, 'сброс оформления: файл удалён');
  eq(state.mapStyle.textureScale, 512, 'сброс оформления: масштаб текстуры');
  eq(state.mapStyle.ragged, 0, 'сброс оформления: рваный край');

  // 7. язык: файл не хранит значения → «как в системе»
  await window.api.setLang('en');
  await clickReset('lang');
  eq(await window.api.getLang(), 'auto', 'сброс языка: как в системе');

  // 7.5 мышь: ключ удалён, значения по умолчанию
  await window.api.setControls({ invertZoom: true, zoomSpeed: 2.5, wheelBrush: false, rightPan: true });
  await clickReset('controls');
  eq(await window.api.getControls(), null, 'сброс мыши: ключ удалён');
  eq(state.controls.zoomSpeed, 1, 'сброс мыши: скорость зума');
  eq(state.controls.invertZoom, false, 'сброс мыши: инверсия');
  eq(state.controls.wheelBrush, true, 'сброс мыши: кисть включена');

  // 7.5b интерфейс: режим и масштаб
  await window.api.setUi({ mode: 'simple', scale: 125 });
  await clickReset('ui');
  await wait(600);
  eq(await window.api.getUi(), null, 'сброс интерфейса: ключ удалён');
  eq(state.ui.mode, 'full', 'сброс интерфейса: полный режим');
  eq(state.ui.scale, 100, 'сброс интерфейса: 100%');

  // 7.6 инструменты: ключ удалён, кисти и перо — умолчания
  await window.api.setTools({ brush: { size: 333 }, country: { width: 9 }, water: { width: 30 } });
  await clickReset('tools');
  eq(await window.api.getTools(), null, 'сброс инструментов: ключ удалён');
  eq(state.brush.size, 120, 'сброс инструментов: кисть');
  eq(state.countryBrush.width, 2, 'сброс инструментов: перо');
  eq(state.waterWidth, 4, 'сброс инструментов: ширина реки');

  // 7.7 свои типы мира
  await window.api.setWorldTypes([{ id: 'user-x', name: 'Тест', values: { land: 30 } }]);
  await clickReset('worldtypes');
  eq(await window.api.getWorldTypes(), null, 'сброс типов мира: ключ удалён');
  eq(state.worldTypes.length, 0, 'сброс типов мира: список пуст');

  // 8. сбросить всё: ставим всё заново и жмём общую кнопку
  await window.api.setHotkeys({ save: ['Ctrl+Alt+S'] });
  await window.api.setMapView({ mode: 'biomes', visibility: {}, hiddenGroups: [], presets: [] });
  await window.api.setTheme({ bg: '#123456' });
  await window.api.setNewMapOptions({ gen: { land: 44, type: 'pangaea' } });
  // избранное — библиотека, а не настройка: общий сброс его не трогает
  await window.api.setFavorites(['mountains/peak-01.png']);
  document.getElementById('prefs-reset-all').click();
  await wait(600);
  eq(await window.api.getHotkeys(), null, 'сбросить всё: клавиши');
  eq(await window.api.getMapView(), null, 'сбросить всё: вид');
  eq(await window.api.getTheme(), null, 'сбросить всё: тема');
  eq(await window.api.getNewMapOptions(), null, 'сбросить всё: новая карта');
  eq(state.gen.land, 22, 'сбросить всё: состояние новой карты');
  const favs = await window.api.getFavorites();
  eq(favs.length, 1, 'сбросить всё: избранное на месте');
  const unknown = await window.api.prefsReset('nope');
  out.unknownReset = unknown;
  if (!unknown || unknown.ok !== false || unknown.error !== 'section') {
    fail('неизвестный раздел должен вернуть ошибку section');
  }

  // 9. экспорт: диалог заменён STILUS_TEST_DIR
  document.getElementById('prefs-export').click();
  await wait(400);
  out.exportStatus = document.getElementById('settings-status').textContent;
  if (!/settings-export\.json/.test(out.exportStatus)) fail('экспорт не записал файл: ' + out.exportStatus);

  // 10. импорт: файл подготовлен до запуска, значения должны примениться
  document.getElementById('prefs-import').click();
  await wait(700);
  const imported = await window.api.getHotkeys();
  out.importStatus = document.getElementById('settings-status').textContent;
  eq(imported && imported.save && imported.save.join('+'), 'Ctrl+Alt+I', 'импорт: клавиши');
  eq(state.viewMode, 'biomes', 'импорт: режим вида');
  eq(H.keysOf('save').join('+'), 'Ctrl+Alt+I', 'импорт: клавиши в памяти');
  eq(state.controls.invertZoom, true, 'импорт: мышь');
  eq(state.brush.size, 222, 'импорт: кисть');
  eq(state.waterWidth, 12, 'импорт: ширина реки');

  out.ok = out.fails.length === 0;
  return out;
})()
