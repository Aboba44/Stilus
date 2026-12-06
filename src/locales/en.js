'use strict';

/**
 * Английский словарь интерфейса.
 *
 * Ключ — русский текст, который виден в разметке (`data-i18n`) или в коде
 * (`t('...')`). Русский ничего не переводит: он показывает сам ключ, поэтому
 * файла `ru.js` нет и опечатка в ключе не даёт пустую кнопку — только
 * непереведённую строку.
 *
 * Формы множественного числа: ключ склеен из русских форм через `|`
 * (`'болото|болота|болот'`), а значение — объект `{ one, other }`, который
 * выбирается по правилам английского через `Intl.PluralRules`. Если в фразе
 * есть число, `{n}` стоит в каждой русской форме.
 *
 * Файл читают двое: renderer подключает его как `<script>` (AF.LOCALES.en),
 * main — через `require()` (module.exports).
 *
 * Покрытие проверяется `node scripts/i18n-check.js`: ключей в разметке и коде
 * должно быть не больше, чем записей здесь.
 */
(function (root, dict) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = dict;
    return;
  }
  const AF = root.AF = root.AF || {};
  AF.LOCALES = AF.LOCALES || {};
  AF.LOCALES.en = dict;
})(typeof globalThis !== 'undefined' ? globalThis : this, {
  // ---------------------------------------------------------------- меню
  'Файл': 'File',
  'Новая карта…': 'New map…',
  'Открыть…': 'Open…',
  'Сохранить': 'Save',
  'Сохранить как…': 'Save as…',
  'Экспорт PNG…': 'Export PNG…',
  'Открыть проект-чанки (бета)…': 'Open chunk project (beta)…',
  'Сохранить как проект-чанки (бета)…': 'Save as chunk project (beta)…',
  'Открыть проект-чанки': 'Open chunk project',
  'Сохранить как проект-чанки': 'Save as chunk project',
  'проект-чанки (бета)': 'chunk project (beta)',
  'Проект-чанки (бета): карта лежит в папке частями; кисть суши/воды, сохранение — Ctrl+S.': 'Chunk project (beta): the map is stored in a folder in parts; land/water brush, Ctrl+S to save.',
  'Проект-чанки (бета): ЛКМ — кисть · Пробел — сдвиг · колесо — зум · Ctrl+S — сохранить': 'Chunk project (beta): left button paints · Space pans · wheel zooms · Ctrl+S saves',
  'Сохраняем чанки…': 'Saving chunks…',
  'Не удалось сохранить чанки:': 'Could not save chunks:',
  'В проекте-чанках экспорт пока недоступен: бета — правка и сохранение.': 'Chunk projects cannot be exported yet: the beta is editing and saving.',
  'Оформление проекта пока не сохраняется: бета правит только маску.': 'Project appearance is not saved yet: the beta edits only the mask.',
  'только просмотр': 'read-only',
  'Модуль чанков не загружен.': 'The chunk module is not loaded.',
  'Проект-чанки: сохранение пока недоступно — бета только смотрит. Откройте обычную карту.': 'Chunk project: saving is not available yet — the beta is view-only. Open a regular map.',
  'Проект-чанки создаётся из обычной карты: откройте .wmap и повторите.': 'A chunk project is created from a regular map: open a .wmap and try again.',
  'Нарезаем проект на чанки…': 'Splitting the project into chunks…',
  'Не удалось сохранить проект:': 'Could not save the project:',
  'Текущая карта не сохранена — её изменения будут потеряны. Открыть проект?': 'The current map is not saved — its changes will be lost. Open the project?',
  'Не удалось открыть проект:': 'Could not open the project:',
  'В проекте-чанках экспорт пока недоступен: бета — только просмотр.': 'Chunk projects cannot be exported yet: the beta is view-only.',
  'В проекте-чанках климат пока не правится: бета — только просмотр.': 'The climate cannot be edited in a chunk project yet: the beta is view-only.',
  'В проекте-чанках реки пока не пересчитываются: бета — только просмотр.': 'Rivers cannot be rebuilt in a chunk project yet: the beta is view-only.',
  'В проекте-чанках редактор плит недоступен: бета — только просмотр.': 'The plate editor is not available in a chunk project: the beta is view-only.',
  'Папка ассетов': 'Assets folder',
  'Выход': 'Quit',
  'Правка': 'Edit',
  'Отменить': 'Undo',
  'Повторить': 'Redo',
  'Вид': 'View',
  'Приблизить': 'Zoom in',
  'Отдалить': 'Zoom out',
  'Вписать карту': 'Fit to map',
  'Сетка': 'Grid',
  'Оформление…': 'Appearance…',
  'Инструменты разработчика': 'Developer tools',

  // ------------------------------------------------------------ верхняя панель
  'Новая карта': 'New map',
  'Новая': 'New',
  'Новая карта (Ctrl+N)': 'New map (Ctrl+N)',
  'Открыть': 'Open',
  'Открыть (Ctrl+O)': 'Open (Ctrl+O)',
  'Сохранить (Ctrl+S)': 'Save (Ctrl+S)',
  'Сохранить как… (Ctrl+Shift+S)': 'Save as… (Ctrl+Shift+S)',
  'Экспорт PNG': 'Export PNG',
  'Экспорт PNG (Ctrl+E)': 'Export PNG (Ctrl+E)',
  'Оформление карты и интерфейса (Ctrl+,)': 'Map and interface appearance (Ctrl+,)',
  'Оформление': 'Appearance',
  'Настройки программы: горячие клавиши': 'Application settings: hotkeys',
  'Настройки': 'Settings',
  'Отменить (Ctrl+Z)': 'Undo (Ctrl+Z)',
  'Повторить (Ctrl+Y)': 'Redo (Ctrl+Y)',
  'Сетка (Ctrl+G)': 'Grid (Ctrl+G)',
  'Показывать литосферные плиты (P)': 'Show tectonic plates (P)',
  'Плиты': 'Plates',
  'Редактор плит': 'Plate editor',
  'Климат: экватор, тепло, влажность': 'Climate: equator, warmth, humidity',
  'Показывать горы': 'Show mountains',
  'Горы': 'Mountains',
  'Свернуть': 'Collapse',
  'Закрыть': 'Close',
  'Строим карту…': 'Building the map…',

  // ---------------------------------------------------------------- инструменты
  'Инструменты': 'Tools',
  'Кисть суши (B)': 'Land brush (B)',
  'Суша': 'Land',
  'Кисть воды (E)': 'Water brush (E)',
  'Вода': 'Water',
  'Провести реку (R)': 'Draw a river (R)',
  'Река': 'River',
  'Вырезать озеро кистью (L)': 'Cut a lake with the brush (L)',
  'Озеро': 'Lake',
  'Обвести болото (M)': 'Outline a marsh (M)',
  'Болото': 'Marsh',
  'Границы стран (C)': 'Country borders (C)',
  'Страны': 'Countries',
  'Штамп символа (S)': 'Stamp a symbol (S)',
  'Символ': 'Symbol',
  'Правка символов и надписей (V)': 'Edit symbols and labels (V)',
  'Поставить надпись (T)': 'Place a label (T)',
  'Надпись': 'Label',
  'Перемещение (H / пробел)': 'Pan (H / space)',
  'Сдвиг': 'Pan',

  // ------------------------------------------------------------------- плиты
  'Тяните ядро и конец стрелки. Суша пересоберётся по кнопке; до неё видно только границы и черновой предпросмотр.':
    'Drag the core and the arrow tip. Land is rebuilt by the button; until then you only see boundaries and a rough preview.',
  '+ Плита': '+ Plate',
  'Добавить океаническую плиту': 'Add an oceanic plate',
  'Удалить': 'Delete',
  'Удалить выбранную плиту': 'Delete the selected plate',
  'Континентальная плита': 'Continental plate',
  'Скорость': 'Speed',
  'Направление': 'Direction',
  'Предпросмотр суши по черновику плит': 'Land preview from the plate draft',
  'Предпросмотр суши': 'Land preview',
  'Отмена': 'Cancel',
  'Пересобрать мир': 'Rebuild the world',
  'Выберите плиту. Пересборка меняет берег, реки и острова; символы и надписи остаются на месте.':
    'Select a plate. Rebuilding changes the coast, rivers and islands; symbols and labels stay in place.',

  // -------------------------------------------------------------------- кисть
  'Кисть': 'Brush',
  'Размер': 'Size',
  'Сила': 'Strength',
  'Мягкость': 'Softness',
  'Кисть озера': 'Lake brush',
  'Шероховатость': 'Roughness',
  'Детализация': 'Detail',
  'Шероховатость изрезает берег, детализация добавляет мелкие заливы и мысы. Кисть «Суша» вернёт землю на место.':
    'Roughness carves the shore, detail adds small bays and capes. The Land brush puts the ground back.',

  // -------------------------------------------------------------------- реки
  'Ширина реки': 'River width',
  'Доводить реку до воды': 'Run the river all the way to water',
  'Проверять физику': 'Check the physics',
  'Ничего не выбрано': 'Nothing selected',
  'Название': 'Name',
  'Безымянная': 'Unnamed',
  'Разделить в узле': 'Split at the node',
  'Удалить узел': 'Delete node',
  'Завершить реку': 'Finish river',
  'Ластик рек': 'River eraser',
  'Стереть участки рек': 'Erase river sections',
  'Диаметр': 'Diameter',
  'Проведите по реке, чтобы вырезать участок. Оставшиеся части русла сохранятся.':
    'Drag across a river to cut out a section. The remaining parts stay on the map.',
  'Развернуть': 'Reverse',
  'Удалить выбранное': 'Delete selection',
  '↻ Пересчитать реки': '↻ Recalculate rivers',
  'Пересчитать реки и озёра по текущему берегу': 'Recalculate rivers and lakes for the current coast',
  'Клики задают русло. Enter завершает реку, Backspace убирает точку, Esc отменяет черновик. В режиме «Правка» двойной клик вставляет узел, Alt+клик удаляет.':
    'Click to plot the channel. Enter finishes the river, Backspace removes a point, Esc cancels. In Edit mode, double-click inserts a node and Alt+click deletes one.',

  // ------------------------------------------------------------------ болота
  'Плотность': 'Density',
  'Клики или протяжка задают контур; замыкание — у первой точки, двойной клик или Enter; Backspace убирает точку. У выбранного болота двойной клик по кромке вставляет узел, Alt+клик удаляет, V тянет целиком или за узел.':
    'Clicks or a drag set the outline; close it at the first point, by double-click or Enter; Backspace removes a point. For a selected marsh, double-click on the edge inserts a node, Alt+click deletes one, V drags the whole shape or a node.',
  'Удалить болото': 'Delete the marsh',

  // ------------------------------------------------------------------ климат
  'Климат': 'Climate',
  'Экватор': 'Equator',
  'Ширина пояса': 'Band width',
  'Тепло': 'Warmth',
  'Влажность': 'Humidity',
  'Сила цвета': 'Colour strength',
  'Пересобрать климат и реки': 'Rebuild climate and rivers',
  'Готово': 'Done',
  'Ползунки экватора, ширины пояса, тепла и влажности пересобирают климат сами (около 0.1–0.4 с); реки меняются по кнопке — они зависят от осадков, нарисованные рукой реки остаются. «Сила цвета» меняет только вид. Линию экватора можно тянуть мышью прямо на карте, пока панель открыта; пунктир гасится в «Видимости».':
    'The equator, band width, warmth and humidity sliders rebuild the climate on their own (about 0.1–0.4 s); rivers change by the button — they follow precipitation, hand-drawn rivers stay. Colour strength only changes the look. The equator line can be dragged right on the map while the panel is open; the dotted line is hidden in Visibility.',

  // ------------------------------------------------------------------ страны
  'Цвет границы': 'Border colour',
  'Толщина': 'Width',
  'Сглаживание': 'Smoothing',
  'Пунктир (спорная граница)': 'Dashed (disputed border)',
  'Обхватывать берег: страна ложится только на сушу': 'Snap to coast: the country only covers land',
  'Прилипать к границам соседей: зазор закрывается, граница становится общей': 'Snap to neighbours’ borders: the gap closes and the border becomes shared',
  'Обхватить берег заново': 'Re-snap to coast',
  'Сшить границы': 'Join borders',
  'Выше (старше)': 'Up (older)',
  'Ниже (моложе)': 'Down (younger)',
  'Показать страну на карте': 'Show the country on the map',
  'Показать место на карте': 'Show the spot on the map',
  'Выше — старше: при сшивании границ ранняя страна сохраняет территорию, поздняя подстраивается': 'Higher means older: when joining borders, the earlier country keeps its land and the later one adjusts',
  'Проверить границы': 'Check borders',
  'Пересечений и самопересечений нет': 'No crossings or self-intersections',
  'Найдено проблем: {n}': 'Problems found: {n}',
  'Пересечение границ: «{a}» и «{b}» · {n}': 'Border crossing: “{a}” and “{b}” · {n}',
  'Самопересечение: «{a}» · {n}': 'Self-intersection: “{a}” · {n}',
  'Вырожденный контур: «{a}»': 'Degenerate outline: “{a}”',
  'Стран пока нет': 'No countries yet',
  'Удалить страну': 'Delete the country',
  'Зажмите и ведите по кромке — контур тянется за рукой; отпустите у начала, и страна замкнётся. Клики тоже работают: точка за точкой, замыкание у первой. Толщина — толщина границы (без выбранной страны — для новой), шероховатость добавляет дрожание «от руки», сглаживание убирает лишние изгибы. Галочка «Обхватывать берег» сажает страну на сушу: залез в море — граница пойдёт по берегу, а архипелаг станет несколькими частями; «Обхватить берег заново» переснимает контур выбранной страны после правки берега. В «Правке» (V) страна берётся за кромку: тяните целиком или за узел, двойной клик по кромке вставляет узел, Alt+клик удаляет.':
    'Press and drag along the edge — the outline follows your hand; release at the start point and the country closes. Clicks work too: point by point, closing at the first one. Width sets the border width (for a new country if none is selected), roughness adds hand-drawn jitter, smoothing removes extra bends. The Snap to coast box lands the country on dry land: wander into the sea and the border follows the coast, an archipelago becomes several parts; Re-snap to coast re-traces the selected country after the coast was edited. In Edit (V) a country is grabbed by its edge: drag the whole shape or a node, double-click the edge inserts a node, Alt+click deletes one.',

  // ------------------------------------------------------------------ надписи
  'Надписи': 'Labels',
  'Текст надписи: названия стран, морей, городов': 'Label text: names of countries, seas, cities',
  'Шрифт': 'Font',
  '＋ Добавить шрифт': '＋ Add font',
  'Добавить свой шрифт: TTF, OTF, WOFF или WOFF2': 'Add your own font: TTF, OTF, WOFF or WOFF2',
  'Открыть папку со своими шрифтами': 'Open the folder with your fonts',
  'Поворот': 'Rotation',
  'Изгиб середины': 'Mid bend',
  'Кости: тянуть середину и края прямо на карте': 'Bones: drag the middle and the edges right on the map',
  'Выпрямить надпись': 'Straighten the label',
  'Цвет': 'Colour',
  'Ободок': 'Outline',
  'Светлый ободок вокруг букв': 'Light outline around the letters',
  'Жирный': 'Bold',
  'Курсив': 'Italic',
  'Слой': 'Layer',
  'Удалить надпись': 'Delete the label',
  'Надпись не выбрана. Поставьте её инструментом «Надпись» (T).':
    'No label selected. Place one with the Label tool (T).',

  // -------------------------------------------------------------------- слои
  'Слои': 'Layers',
  '+ Слой': '+ Layer',
  'Новый слой выше активного': 'New layer above the active one',
  'Поднять слой выше': 'Move the layer up',
  'Опустить слой ниже': 'Move the layer down',
  'Имя': 'Name',
  'Переименовать слой': 'Rename the layer',
  'Удалить слой': 'Delete the layer',
  'Прозрачность слоя': 'Layer opacity',
  'Выделенное → активный слой': 'Selection → active layer',
  'Слои задают стопку, видимость и замок для символов и надписей. Карта, вода и реки лежат под всеми слоями.':
    'Layers set the stack, visibility and lock for symbols and labels. The map, water and rivers lie beneath all layers.',

  // ------------------------------------------------------------------ символы
  'Символы': 'Symbols',
  'Ассеты': 'Assets',
  'Открыть папку с символами': 'Open the symbols folder',
  'папка символов': 'symbols folder',
  'Поиск символа…': 'Search symbols…',
  'Открыть большую библиотеку символов (Y)': 'Open the big symbol library (Y)',
  'Библиотека символов': 'Symbol library',
  'Размер символа': 'Symbol size',
  'Разброс поворота и размера при штампе': 'Randomize rotation and size when stamping',
  'Сменить папку': 'Change folder',
  'Выбрать другую папку с символами': 'Choose another symbols folder',
  'Перечитать папку': 'Rescan the folder',
  'Символ загружается…': 'Loading symbol…',
  'Добавить PNG в папку символов': 'Add a PNG to the symbols folder',
  '＋ Добавить': '＋ Add',
  'Сортировка': 'Sorting',
  'По имени': 'By name',
  'По дате': 'By date',
  'По размеру': 'By size',
  'Недавние': 'Recent',
  'В карте': 'In the map',
  'Скрытые': 'Hidden',
  'Не найдены': 'Missing',
  'Показать в библиотеке': 'Show in the library',
  'Скрыть из библиотеки': 'Hide from the library',
  'Нормализовать размер': 'Normalize size',
  'Свой размер…': 'Custom size…',
  'Смещение набора по Y…': 'Pack Y offset…',
  'Размер набора…': 'Pack size…',
  'Смещение набора по Y в пикселях спрайта (минус — вверх).':
    'Pack Y offset in sprite pixels (negative moves up).',
  'Множитель размера набора (0.05–8).': 'Pack size multiplier (0.05–8).',
  'Переименовать…': 'Rename…',
  'Удалить в корзину…': 'Move to trash…',
  'Открыть в проводнике': 'Show in folder',
  'Множитель размера (0.05–8). 1 — как в ползунке «Размер символа».':
    'Size multiplier (0.05–8). 1 means the «Symbol size» slider.',
  'Новое имя символа': 'New symbol name',
  'Не удалось переименовать символ': 'Could not rename the symbol',
  'Не удалось удалить символ': 'Could not delete the symbol',
  'Удалить «{name}» в корзину? В этой карте он стоит {n} раз(а) и станет пропавшим.':
    'Move «{name}» to trash? It is placed {n} time(s) in this map and will become missing.',
  'Удалить «{name}» в корзину?': 'Move «{name}» to trash?',
  'Добавлено символов: {n}': 'Symbols added: {n}',
  'Не удалось добавить {n} файл(ов): {error}': 'Could not add {n} file(s): {error}',
  'Не удалось добавить символы:': 'Could not add symbols:',
  'PNG сохранён без {n} символов': 'PNG saved without {n} symbols',
  'Настройки ассетов': 'Asset settings',
  'Размер плитки': 'Tile size',
  'Мелкий': 'Small',
  'Средний': 'Medium',
  'Крупный': 'Large',
  'Показывать скрытые': 'Show hidden',
  'Следить за папкой': 'Watch the folder',
  'Предел кэша, МБ': 'Cache limit, MB',
  'Кэш миниатюр: —': 'Thumbnail cache: —',
  'Очистить': 'Clear',
  'Проверить библиотеку': 'Check the library',
  'Кэш миниатюр: {mb} МБ из {limit}': 'Thumbnail cache: {mb} MB of {limit}',
  'Кэш миниатюр очищен: {mb} МБ': 'Thumbnail cache cleared: {mb} MB',
  'проверено: {n}': 'checked: {n}',
  'битых: {n}': 'broken: {n}',
  'пустых: {n}': 'empty: {n}',
  'имён-дублей: {n}': 'duplicate names: {n}',
  'Библиотека: {text}': 'Library: {text}',
  'Не удалось проверить библиотеку': 'Could not check the library',
  'Добавить символы в библиотеку': 'Add symbols to the library',
  'Недопустимое имя': 'Invalid name',
  'Файл с таким именем уже есть': 'A file with this name already exists',
  'Размер плитки, сортировка, слежение за папкой и кэш миниатюр. Сама папка, избранное и скрытые символы — данные, сброс их не трогает.':
    'Tile size, sorting, folder watching and thumbnail cache. The folder itself, favorites and hidden symbols are data and are not reset.',
  'Не найдены символы: {n}\n{list}{more}\n\nКарта сохранена без них; проверьте папку символов.':
    'Missing symbols: {n}\n{list}{more}\n\nThe map is kept without them; check the symbols folder.',
  'Не найдены символы: {n} — проверьте папку символов':
    'Missing symbols: {n} — check the symbols folder',
  'Не найдены символы: {n}': 'Missing symbols: {n}',
  'Указать папку': 'Choose folder',

  // ------------------------------------------------------------------ статус
  'Карта': 'Map',
  'Мир': 'World',
  'вручную': 'manual',
  'Символов': 'Symbols',
  'Надписей': 'Labels',
  'Реки': 'Rivers',
  'История': 'History',
  'Мир создаётся в меню «Новая»: здесь только его параметры, менять их в редакторе нельзя.':
    'The world is created from «New»: here you only see its parameters, they cannot be changed in the editor.',
  'Кисть суши': 'Land brush',
  'ЛКМ — суша · ПКМ — вода · Пробел — сдвиг': 'LMB — land · RMB — water · Space — pan',

  // --------------------------------------------------------------- видимость
  'Видимость слоёв': 'Layer visibility',
  'Видимость': 'Visibility',
  'Вид карты': 'Map view',
  'Вид карты: что показывать': 'Map view: what to show',
  'Физическая': 'Physical',
  'Политическая': 'Political',
  'Биомы': 'Biomes',
  'Высоты': 'Elevation',
  'Высоты (рельеф)': 'Elevation (relief)',
  'Горизонтали': 'Contours',
  'Отмывка рельефа': 'Relief shading',
  'Высота': 'Elevation',
  'Кисть высоты': 'Elevation brush',
  'Кисть высоты (G)': 'Elevation brush (G)',
  'Поднять': 'Raise',
  'Опустить': 'Lower',
  'Только суша (дно моря не трогать)': 'Land only (leave the sea floor)',
  'Пересчитать климат': 'Recalculate climate',
  'есть правки': 'edited',
  'нет высот': 'no heights',
  'Мазок меняет высоту сразу. Климат, реки и горы зависят от неё — кнопка считает климат заново; реки и горы пересоберутся отдельно.': 'The stroke changes elevation immediately. Climate, rivers and mountains depend on it — the button rebuilds the climate; rivers and mountains are rebuilt separately.',
  'ЛКМ — поднять, Alt — опустить · [ ] — размер · климат пересчитывается кнопкой справа': 'LMB raises, Alt lowers · [ ] size · climate is recalculated by the button on the right',
  'Гидрография': 'Hydrology',
  'Только суша': 'Land only',
  '＋ Сохранить текущий вид…': '＋ Save current view…',
  'Мои пресеты…': 'My presets…',
  'Мои пресеты': 'My presets',
  'Пресет {n}': 'Preset {n}',
  'Пресет': 'Preset',
  'Название пресета': 'Preset name',
  'Имя пресета': 'Preset name',
  'Сохранить текущий вид': 'Save current view',
  'Удалить пресет': 'Delete preset',
  'Заменить вид текущим': 'Replace with the current view',
  'Заменить': 'Replace',
  'Заменить вид пресета «{name}» текущим?': 'Replace the view of preset “{name}” with the current one?',
  'Пресет «{name}» обновлён текущим видом.': 'Preset “{name}” updated with the current view.',
  'Пресет сохранён.': 'Preset saved.',
  'Пресет переименован.': 'Preset renamed.',
  'Пресет удалён.': 'Preset deleted.',
  'Пресет с таким именем уже есть.': 'A preset with this name already exists.',
  'Введите имя пресета.': 'Enter a preset name.',
  'Имя пресета не может быть пустым.': 'Preset name cannot be empty.',
  'Можно не больше {n} пресетов.': 'No more than {n} presets.',
  'Пока нет своих пресетов: настройте вид и сохраните его.':
    'No custom presets yet: set up the view and save it.',
  'Пресет запоминает, что видно на карте: слои, значки гор и скрытые категории символов. Имя в списке правится, ↻ заменяет вид текущим, ✕ удаляет; в файл карты пресет не пишется.':
    'A preset remembers what is visible on the map: layers, mountain icons and hidden symbol categories. Edit the name right in the list, ↻ replaces the view with the current one, ✕ deletes; the preset is never written to the map file.',
  'Вписать карту (0)': 'Fit to map (0)',
  'Сохранено': 'Saved',

  // -------------------------------------------------------------- библиотека
  'Клик по плитке выбирает символ и закрывает окно · ★ — в избранное · Esc — закрыть':
    'Clicking a tile picks the symbol and closes the window · ★ — add to favourites · Esc — close',
  'Поиск по имени и папке…': 'Search by name and folder…',
  'Выбрано: —': 'Selected: —',
  'Закрыть (Esc)': 'Close (Esc)',
  'Группы символов': 'Symbol groups',

  // --------------------------------------------------------------- оформление
  'ателье Stilus': 'Stilus atelier',
  'Карта и интерфейс настраиваются отдельно: стиль карты хранится в файле карты, оформление программы — в приложении.':
    'Map and interface are configured separately: the map style is stored in the map file, the application appearance in the app.',
  'Текстуры, цвета, атмосфера': 'Textures, colours, atmosphere',
  'Интерфейс': 'Interface',
  'Цвета и текстура меню': 'Menu colours and texture',
  'Библиотека': 'Library',
  'Мои текстуры': 'My textures',
  'Сброс': 'Reset',
  'Сбросить карту': 'Reset the map',
  'Сбросить интерфейс': 'Reset the interface',
  'Текстуры карты и текстура меню — разные вещи. Первые едут вместе с картой, вторая — с настройками программы.':
    'Map textures and the menu texture are different things. The first travel with the map, the second with the application settings.',
  'Изменения применяются сразу': 'Changes apply immediately',
  'Карта: в файле карты · Интерфейс: в приложении': 'Map: in the map file · Interface: in the app',

  // ---------------------------------------------------------------- настройки
  'Управление действует во всей программе. Нажмите на клавишу, чтобы назначить другую; Esc — отмена, Backspace — снять.':
    'Controls apply across the whole application. Click a key to assign another; Esc cancels, Backspace clears.',
  'программа': 'application',
  'Управление': 'Controls',
  'Язык интерфейса': 'Interface language',
  'Как в системе': 'Match system',
  'Русский': 'Russian',
  'Клавиши хранятся в настройках приложения, а не в файле карты.':
    'Keys are stored in the application settings, not in the map file.',
  'Сбросить всё': 'Reset all',
  'Изменения сохраняются сразу': 'Changes are saved immediately',
  'Видимые слои': 'Visible layers',
  'Показать всё': 'Show all',

  // ----------------------------------------- сброс и перенос настроек
  'Сброс и перенос настроек': 'Reset and transfer',
  'Экспорт…': 'Export…',
  'Импорт…': 'Import…',
  'Сбросить всё…': 'Reset all…',
  'Сбросить клавиши': 'Reset keys',
  'Сбросить': 'Reset',
  'Сброс возвращает умолчания программы. Карты, шрифты, текстуры и библиотека символов остаются на месте.':
    'Reset returns the application defaults. Maps, fonts, textures and the symbol library stay untouched.',
  'Вместе с разделом удалится: {what}.': 'The section also removes: {what}.',
  'свои пресеты вида': 'custom view presets',
  'Горячие клавиши': 'Hotkeys',
  'Команды и их сочетания. Сброс вернёт клавиши, с которыми программа выходит из коробки.':
    'Commands and their combinations. Reset restores the keys the application ships with.',
  'Текущий режим просмотра и свои пресеты вида.': 'The current view mode and your own view presets.',
  'Последний лист, тип мира, слои и seed. Сброс — стартовый экран как в первый раз.':
    'The last sheet, world type, layers and seed. Reset makes the start screen like the first run.',
  '«Как в системе», русский или английский. Сброс — снова «как в системе».':
    'Match system, Russian or English. Reset returns to matching the system.',
  'Цвета панелей и текстура меню. Сброс возвращает тему «Ночь».':
    'Panel colours and menu texture. Reset restores the Night theme.',
  'Оформление новой карты': 'New map appearance',
  'Палитра, стиль и текстуры, с которыми откроется следующий пустой лист. Открытую карту сброс не трогает.':
    'The palette, style and textures the next blank sheet opens with. Reset does not touch the open map.',
  'Раздел «{title}» вернулся к умолчаниям.': 'The {title} section is back to defaults.',
  'Не удалось сбросить: {error}': 'Could not reset: {error}',
  'Вернуть к умолчаниям все настройки программы? Карты, шрифты, текстуры и библиотека символов не пострадают.':
    'Return all application settings to defaults? Maps, fonts, textures and the symbol library are not affected.',
  'Все настройки вернулись к умолчаниям. Резервная копия — в папке backups.':
    'All settings are back to defaults. A backup is in the backups folder.',
  'Экспорт не удался: {error}': 'Export failed: {error}',
  'Настройки сохранены: {path}': 'Settings saved: {path}',
  'Заменить настройки программы файлом? Текущие сначала сохранятся в резервную копию.':
    'Replace the application settings with a file? The current ones are backed up first.',
  'Импорт не удался: {error}': 'Import failed: {error}',
  'Настройки импортированы.': 'Settings imported.',
  'Экспорт настроек': 'Export settings',
  'Импорт настроек': 'Import settings',
  'Настройки Stilus': 'Stilus settings',

  // ------------------------------------------ мышь и клавиши: шаг 2
  'Мышь и жесты': 'Mouse and gestures',
  'Колесо, скорость зума, размер кисти и панорама правой кнопкой.':
    'The wheel, zoom speed, brush size and right-button panning.',
  'Инвертировать зум колесом': 'Invert wheel zoom',
  'Ctrl + колесо меняет размер кисти': 'Ctrl + wheel changes the brush size',
  'Панорама правой кнопкой мыши': 'Pan with the right mouse button',
  'Скорость зума': 'Zoom speed',
  'Шаг кисти от колеса': 'Wheel brush step',
  '100% — как раньше': '100% — as before',
  'Заменить все клавиши команды': 'Replace all keys of the command',
  'Добавить ещё одну клавишу': 'Add another key',
  'Вернуть клавиши по умолчанию': 'Restore the default keys',
  'Снять все клавиши команды': 'Clear all keys of the command',
  'Добавьте клавишу для «{label}»: прежние останутся. Esc — отмена, Backspace — снять все.':
    'Add a key for {label}: the existing ones stay. Esc cancels, Backspace clears all.',
  '«{label}»: эта комбинация уже назначена': '{label}: this combination is already assigned',
  '«{label}»: клавиши по умолчанию': '{label}: default keys restored',
  'Кисти, перо границы, ширина реки, плотность болота, штамп и умолчания подписей.':
    'Brushes, border pen, river width, marsh density, stamp and label defaults.',
  'Интерфейс': 'Interface',
  'Набор инструментов': 'Tool set',
  'Простой': 'Simple',
  'Полный': 'Full',
  'Масштаб': 'Scale',
  'Простой режим прячет высоту, плиты, климат и горы; карта и история не меняются.':
    'Simple mode hides elevation, plates, climate and mountains; the map and history are unchanged.',
  'Простой или полный набор инструментов и масштаб оболочки.':
    'Simple or full tool set and the shell scale.',

  // ------------------------------------------------------------ старт и выход
  'Лист, мир и слои. Мир создаётся здесь и только здесь — в редакторе его потом не пересоздать.':
    'Sheet, world and layers. The world is created here and only here — it cannot be recreated in the editor later.',
  'Лист': 'Sheet',
  'Пропорции': 'Aspect ratio',
  'Ширина': 'Width',
  'Высота': 'Height',
  'Поменять стороны: альбом ↔ портрет': 'Swap sides: landscape ↔ portrait',
  'Держать пропорцию при вводе': 'Keep the ratio while typing',
  'Готовые размеры': 'Preset sizes',
  'Пустой лист — без генерации': 'Empty sheet — no generation',
  'Что в карте': 'What goes in the map',
  'Случайный seed': 'Random seed',
  'Расширенные параметры': 'Advanced parameters',
  'Форма мира': 'World shape',
  'Затухание материков': 'Continent decay',
  'Крупность главного материка': 'Main continent size',
  'Прирост островов': 'Island gain',
  'Доля островов': 'Island share',
  'Размер островов': 'Island size',
  'Свои типы мира': 'Custom world types',
  'Имя своего типа': 'Custom type name',
  'Сохранить тип': 'Save type',
  'Пока нет своих типов: настройте ползунки и сохраните.':
    'No custom types yet: adjust the sliders and save one.',
  'Применить свой тип мира': 'Apply the custom world type',
  'Удалить свой тип': 'Delete the custom type',
  'Введите имя своего типа мира.': 'Enter a name for the custom world type.',
  'Тип с таким именем уже есть.': 'A type with this name already exists.',
  'Свой тип «{name}». Ползунки можно поправить и сохранить заново.':
    'Custom type “{name}”. You can adjust the sliders and save it again.',
  'Свой тип — это имя и текущие ползунки формы. Он хранится в настройках программы, а в карте остаются сами числа: карту можно открыть и без своих типов.':
    'A custom type is a name plus the current shape sliders. It lives in the application settings; the map stores the numbers themselves, so it opens without your custom types.',
  'Именованные наборы ползунков формы мира.': 'Named sets of world shape sliders.',
  'сохранённые типы мира': 'saved world types',
  'Скопления': 'Clusters',
  'Материков в скоплении': 'Continents per cluster',
  'Литосферные плиты': 'Tectonic plates',
  'Острова': 'Islands',
  'Дробность островов': 'Island granularity',
  'Вытянутость островов': 'Island elongation',
  'Изрезанность': 'Cragginess',
  'Дробность — много мелких островов вместо нескольких крупных; вытянутость — округлые пятна или длинные дуги вдоль границ плит.':
    'Granularity — many small islands instead of a few large ones; elongation — round blobs or long arcs along plate boundaries.',
  'Материки вырастают на континентальных плитах: сближение даёт хребты и дуги островов, расхождение — рифты и проливы.':
    'Continents grow on continental plates: convergence makes ridges and island arcs, divergence makes rifts and straits.',
  '← К карте': '← Back to map',
  'Открыть карту': 'Open map',
  'Создать мир': 'Create world',
  'Несохранённые изменения': 'Unsaved changes',
  'Сохранить карту перед выходом?': 'Save the map before quitting?',
  'В карте есть правки, которых ещё нет в файле. Если закрыть сейчас, они пропадут.':
    'The map has edits that are not in the file yet. Closing now will lose them.',
  'есть правки': 'unsaved edits',
  'Не сохранять': 'Don\'t save',

  // ------------------------------------------------- статус и счётчики
  'Не сохранено': 'Unsaved',
  'Обработка…': 'Working…',
  'сгенерирован': 'generated',
  'устарело': 'outdated',
  'пусто': 'empty',

  // ------------------------------------------------------------------- плиты
  'Обновить предпросмотр': 'Update preview',
  'Предпросмотр не удался:': 'Preview failed:',
  'Плита {n}': 'Plate {n}',
  'Плита {n}: {kind}.': 'Plate {n}: {kind}.',
  'контин.': 'cont.',
  'океан.': 'ocean.',
  'континентальная': 'continental',
  'океаническая': 'oceanic',
  'Тяните ядро или конец стрелки. «Пересобрать мир» применит правку и пересчитает реки; отменить это нельзя.':
    'Drag the core or the arrow tip. «Rebuild the world» applies the change and recalculates rivers; it cannot be undone.',
  'Выберите плиту в списке или на карте.': 'Select a plate in the list or on the map.',
  'У этой карты нет плит: мир не сгенерирован. Создайте его в меню «Новая».':
    'This map has no plates: the world was not generated. Create one from «New».',
  'Больше 32 плит генератор не поддерживает.': 'The generator supports at most 32 plates.',
  'Меньше трёх плит нельзя: ячейки Вороного и границы перестанут работать.':
    'Fewer than three plates is not allowed: Voronoi cells and boundaries would stop working.',
  'Пересобрать мир по {n} плитам?': 'Rebuild the world from {n} plates?',
  'Берег, острова и реки изменятся. Символы и надписи останутся на своих местах.':
    'The coast, islands and rivers will change. Symbols and labels stay where they are.',
  'Ручная вода сохранится, но может оказаться не на месте.':
    'Hand-drawn water is kept, but it may end up in the wrong place.',
  'Отменить пересборку нельзя.': 'The rebuild cannot be undone.',
  'Пересобираем мир… 0%': 'Rebuilding the world… 0%',
  'Реки и озёра…': 'Rivers and lakes…',
  'Сначала закройте редактор плит: «Отмена» или «Пересобрать мир».':
    'Close the plate editor first: Cancel or Rebuild the world.',
  'Пересборка не удалась:': 'The rebuild failed:',

  // ------------------------------------------------------- шрифты и слои
  '{font} · нет в системе': '{font} · missing on this system',
  'Удалить шрифт из своих': 'Delete this font from your fonts',
  'Добавляем шрифт…': 'Adding the font…',
  'Не удалось добавить шрифт:': 'Could not add the font:',
  'Шрифт не добавлен:': 'The font was not added:',
  'Не всё добавлено:': 'Not everything was added:',
  'Шрифт используют {labels}. Они останутся в карте, но будут рисоваться запасным PT Serif.':
    'The font is used by {labels}. They stay in the map but will be drawn with the fallback PT Serif.',
  'Файл будет удалён из личной папки шрифтов.': 'The file will be deleted from your fonts folder.',
  'Удалить шрифт «{name}»? {note}': 'Delete the font «{name}»? {note}',
  'Не удалось удалить шрифт:': 'Could not delete the font:',
  'неизвестная ошибка': 'unknown error',
  'замок': 'locked',
  'скрыт': 'hidden',
  'Надпись живёт в слое: видимость, замок и прозрачность слоя действуют и на неё.':
    'A label lives in a layer: the layer visibility, lock and opacity apply to it too.',
  'Сделать слоем для новых объектов': 'Make it the layer for new objects',
  'Показать слой': 'Show the layer',
  'Скрыть слой': 'Hide the layer',
  'Двойной клик — переименовать': 'Double-click to rename',
  'Снять замок': 'Unlock',
  'Запереть слой от правки': 'Lock the layer against edits',
  'Последний слой удалить нельзя: в нём живут все символы и надписи.':
    'The last layer cannot be deleted: all symbols and labels live in it.',
  'В слое «{name}» {objects} — они перейдут в «{fallback}».':
    'Layer «{name}» holds {objects} — they will move to «{fallback}».',
  'Слой «{name}» пуст.': 'Layer «{name}» is empty.',
  'Удалить слой «{name}»? {note}': 'Delete layer «{name}»? {note}',
  'Слой «{name}» скрыт или заперт — выберите другой слой.':
    'Layer «{name}» is hidden or locked — choose another layer.',
  'Сначала выберите символы или надпись инструментом «Правка» (V).':
    'First select symbols or a label with the Edit tool (V).',

  // -------------------------------------------------- стартовый экран и лист
  'Пропорции {label}': 'Aspect ratio {label}',
  'Мп': 'Mpx',
  '{name} — {mp} Мп': '{name} — {mp} Mpx',
  'Введите ширину и высоту в пикселях.': 'Enter width and height in pixels.',
  '≈ {sec} с': '≈ {sec} s',
  'подрезано до предела {mp} Мп / {side} px': 'clipped to the limit of {mp} Mpx / {side} px',
  'предел {mp} Мп, сторона {side} px': 'the limit is {mp} Mpx, side {side} px',
  'Создать лист': 'Create sheet',
  'Набросок': 'Sketch',
  'Малая': 'Small',
  'Стандарт': 'Standard',
  'Большая': 'Large',
  'Огромная': 'Huge',
  'Гигантская': 'Gigantic',
  'Колоссальная': 'Colossal',
  '4:3 · быстрая': '4:3 · quick',
  '3:2 · баланс': '3:2 · balanced',
  '4:3 · для печати': '4:3 · for print',
  '3:2 · детальный мир': '3:2 · detailed world',
  '3:2 · 24 Мп': '3:2 · 24 Mpx',
  'Реки и озёра': 'Rivers and lakes',
  'русла по уклону, озёра в низинах': 'channels by slope, lakes in lowlands',
  'дуги, цепочки и одиночные': 'arcs, chains and single islands',
  'Изрезанный берег': 'Craggy coast',
  'мысы и бухты; без неё линия ровная': 'capes and bays; without it the line is smooth',
  'широтные пояса, пустыни и дождевая тень': 'latitude bands, deserts and rain shadow',
  'Слой {n}': 'Layer {n}',

  // ------------------------------------------------- подсказки инструментов
  'Кисть воды': 'Water brush',
  'Перемещение': 'Pan',
  'Восстановить': 'Restore',
  'Развернуть': 'Maximize',
  'надпись': 'label',
  'река': 'river',
  'болото': 'marsh',
  'озеро': 'lake',
  'Страна {id}': 'Country {id}',
  'кости — изгиб': 'bones bend it',
  '«Кости» — изгиб': '«Bones» bend it',
  'Плиты: тяните ядро · конец стрелки — скорость · «Пересобрать мир» применит':
    'Plates: drag the core · the arrow tip sets speed · «Rebuild the world» applies it',
  'Плиты: {n} · оранжевая — континентальная · синяя — океаническая · красная — горячая точка':
    'Plates: {n} · orange — continental · blue — oceanic · red — hotspot',
  '{name} · ЛКМ — поставить · тянуть — рассыпать · [ ] — размер':
    '{name} · LMB — place · drag — scatter · [ ] — size',
  'Выберите символ в панели справа': 'Pick a symbol in the panel on the right',
  'Текст справа · V — тянуть · R — поворот · Del — удалить':
    'Text on the right · V — drag · R — rotate · Del — delete',
  'ЛКМ — поставить надпись · текст справа': 'LMB — place a label · text on the right',
  '«{name}» · тяните · уголки — масштаб · кружок — поворот · {bones} · Del удалить':
    '«{name}» · drag · corners scale · the circle rotates · {bones} · Del deletes',
  '{name} · тяните целиком или за ручку · [ ] ширина · Del удалить · Esc снять':
    '{name} · drag the whole river or a handle · [ ] width · Del deletes · Esc deselects',
  '{name} · тяните целиком или за узел · [ ] ширина · Del удалить · Esc снять':
    '{name} · drag the whole river or a node · [ ] width · Del deletes · Esc deselects',
  '{name} · тяните целиком или за узел · плотность справа · Del удалить · Esc снять':
    '{name} · drag the whole marsh or a node · density on the right · Del deletes · Esc deselects',
  '{name} · тяните целиком · Del удалить · Esc снять':
    '{name} · drag the whole shape · Del deletes · Esc deselects',
  '{name} · тяните целиком или за узел · цвет и толщина справа · Del удалить · Esc снять':
    '{name} · drag the whole country or a node · colour and width on the right · Del deletes · Esc deselects',
  'Кликните по символу, воде или обведите рамкой': 'Click a symbol, water, or drag a selection box',
  '{name} · тяните · [ ] размер · R поворот · Del удалить':
    '{name} · drag · [ ] size · R rotates · Del deletes',
  '{symbols} · тяните · [ ] размер · R поворот · Del удалить':
    '{symbols} · drag · [ ] size · R rotates · Del deletes',
  'ЛКМ — суша · E — вода · Пробел — сдвиг · Колесо — зум':
    'LMB — land · E — water · Space — pan · wheel — zoom',
  'ЛКМ — вода убирает сушу · B — суша · Пробел — сдвиг':
    'LMB — water removes land · B — land · Space — pan',
  'Клики — точки · Enter — готово · протяжка — провести сразу · [ ] — ширина':
    'Click — add a point · Enter — finish · drag — draw in one stroke · [ ] — width',
  'ЛКМ — стереть участок русла · [ ] — диаметр · Esc — отменить мазок':
    'LMB — erase a river section · [ ] — diameter · Esc — cancel the stroke',
  'ЛКМ — вырезать воду (озеро) · [ ] — размер · B — суша':
    'LMB — cut water (lake) · [ ] — size · B — land',
  'Клики/протяжка — контур · замкнуть: у первой точки, двойной клик или Enter · Backspace — убрать точку · V — выбрать, двойной клик по кромке — узел':
    'Clicks or a drag draw the outline · close at the first point, by double-click or Enter · Backspace removes a point · V selects, double-click on the edge adds a node',
  'Зажмите и ведите по кромке — страна замкнётся у начала · клики тоже работают · берег обхватывается сам · толщина/шероховатость/сглаживание справа · V у кромки — выбрать и тянуть':
    'Press and drag along the edge — the country closes at the start · clicks work too · the coast is snapped automatically · width, roughness and smoothing on the right · V on the edge selects and drags',
  'ЛКМ — сдвиг · Колесо — зум · 0 — вписать карту':
    'LMB — pan · wheel — zoom · 0 — fit the map',

  // ------------------------------------------------------------- файлы и PNG
  'Скрыть инструменты': 'Hide tools',
  'Сохраняем…': 'Saving…',
  'Открываем карту…': 'Opening the map…',
  'Восстанавливаем рельеф…': 'Restoring the terrain…',
  'Не удалось открыть карту:': 'Could not open the map:',
  'Текущая карта не сохранена — её изменения будут потеряны. Открыть другую?':
    'The current map is not saved — its changes will be lost. Open another one?',
  'Текущая карта не сохранена — её изменения будут потеряны. Создать новую?':
    'The current map is not saved — its changes will be lost. Create a new one?',
  'Готовим PNG ({mp} Мп)…': 'Preparing the PNG ({mp} Mpx)…',
  'Не удалось собрать PNG — попробуйте другой размер листа.':
    'Could not build the PNG — try another sheet size.',
  'PNG сохранён': 'PNG saved',

  // ------------------------------------------------------ генерация и заметки
  'Готовим чистый лист…': 'Preparing a blank sheet…',
  'Создаём карту…': 'Creating the map…',
  'Генерируем мир… 0%': 'Generating the world… 0%',
  'Генерация не удалась:': 'Generation failed:',
  'Реки и озёра… 92%': 'Rivers and lakes… 92%',
  'Горы…': 'Mountains…',
  'У этой карты гор нет': 'This map has no mountains',
  'У этой карты нет сохранённой высоты рельефа — климат не из чего пересобрать.':
    'This map has no stored terrain height — there is nothing to rebuild the climate from.',
  'У этой карты климата нет': 'This map has no climate',
  'сетка': 'grid',
  'У этой карты климата нет: он появляется у новых миров (галочка «Климат» на стартовом экране).':
    'This map has no climate: new worlds get one («Climate» on the start screen).',
  'У этой карты слой «Реки и озёра» выключен — пересчитывать нечего.':
    'This map has the «Rivers and lakes» layer turned off — there is nothing to recalculate.',
  'Считаем реки…': 'Computing rivers…',
  'Не удалось пересчитать реки:': 'Could not recalculate the rivers:',

  // --------------------------------------------------- панели болота и воды
  'ручное': 'hand-drawn',
  'нет': 'none',
  'Выбрано болото — правьте в блоке «Болото»': 'A marsh is selected — edit it in the «Marsh» block',
  'в озеро': 'into a lake',
  'приток': 'a tributary',
  'в море': 'to the sea',
  'обрыв': 'a blind end',
  '<b>Болото</b> · {points} · {percent} %': '<b>Marsh</b> · {points} · {percent} %',
  '<b>Река</b> · {points} · {width} px{mouth}': '<b>River</b> · {points} · {width} px{mouth}',

  // --------------------------------------------------------- панель стран и рек
  'ручная': 'hand-drawn',
  'сгенерированная': 'generated',
  '{name} · {points} · {source}': '{name} · {points} · {source}',
  'подъёмов: {n}': 'uphill: {n}',
  'пересечений: {n}': 'crossings: {n}',
  'обрыв в суше': 'a blind end inland',
  'физика в порядке': 'the physics is fine',
  'Проверка: {text}': 'Check: {text}',
  'Проверка: выбери реку': 'Check: pick a river',
  'Берег изменился — реки помечены как устаревшие. «Пересчитать реки» обновит только сгенерированное, ручное останется.':
    'The coast changed — rivers are marked stale. «Recalculate rivers» refreshes only the generated ones, hand-drawn rivers stay.',
  'Основной': 'Main',
  'Все слои заперты или скрыты — снимите замок хотя бы с одного слоя.':
    'All layers are locked or hidden — unlock at least one layer.',

  // ------------------------------------------------- библиотека символов
  'Без группы': 'Ungrouped',
  'Избранные символы': 'Favourite symbols',
  'Все': 'All',
  '{shown} из {total}': '{shown} of {total}',
  'показаны все {n}': 'showing all {n}',
  'показано {shown} из {total}': 'showing {shown} of {total}',
  'Все символы': 'All symbols',
  '★ Избранное': '★ Favourites',
  'Папки набора': 'Set folders',
  'Подпапки': 'Subfolders',
  'Выбрано:': 'Selected:',
  'Положите PNG в папку символов (ссылка выше) или укажите свою кнопкой «Сменить папку» — горы, деревья, города.':
    'Put PNG files into the symbols folder (link above) or point to your own with «Change folder» — mountains, trees, towns.',
  'В избранном пусто — отметьте звёздочкой символы в окне «Все символы».':
    'Favourites are empty — star some symbols in the «All symbols» window.',
  'В избранном пока пусто: наведите на символ и нажмите ★.':
    'Favourites are empty so far: hover a symbol and press ★.',
  'Ничего не найдено — измените запрос или группу.':
    'Nothing found — change the query or the group.',
  'Папка символов пуста — добавьте PNG и обновите папку.':
    'The symbols folder is empty — add PNG files and rescan the folder.',
  'В избранное': 'Add to favourites',
  'Убрать из избранного': 'Remove from favourites',
  'Сейчас выбран': 'Currently selected',

  // ------------------------------------------------------------ текстуры
  'Это не картинка': 'That is not an image',
  'Не удалось прочитать изображение': 'Could not read the image',
  'Текстура': 'Texture',
  'воды': 'water',
  'суши': 'land',
  'Текстура {kind} · {name}': '{kind} texture · {name}',
  'Не удалось применить текстуру:': 'Could not apply the texture:',
  'Удалить «{name}» из библиотеки? Текущая карта сохранит свою копию текстуры.':
    'Remove «{name}» from the library? The current map keeps its own copy of the texture.',
  '«{name}» удалена из библиотеки': '«{name}» was removed from the library',
  'Не удалось удалить текстуру:': 'Could not delete the texture:',
  'Всё, что вы загрузили, остаётся здесь после перезапуска. Отсюда текстуру можно направить в сушу, воду или меню — это по-прежнему разные настройки.':
    'Everything you upload stays here after a restart. From here a texture can go to land, water or the menu — these are still separate settings.',
  'загружаем…': 'loading…',
  'Добавить…': 'Add…',
  'Папка текстур': 'Textures folder',
  'Пока пусто. Загрузите PNG или JPG — текстура появится здесь и будет доступна в следующий раз.':
    'Empty so far. Upload a PNG or JPG — the texture appears here and will be available next time.',
  'Читаем папку текстур…': 'Reading the textures folder…',

  // ------------------------------------------------------- цели текстур
  'В сушу': 'To land',
  'В воду': 'To water',
  'В меню': 'To the menu',
  'Не удалось загрузить текстуру:': 'Could not load the texture:',
  'Готовим текстуру…': 'Preparing the texture…',
  'Текстура суши': 'Land texture',
  'Текстура воды': 'Water texture',
  '{kind} · {name} · 512×512': '{kind} · {name} · 512×512',
  'Изменения применяются сразу': 'Changes apply immediately',
  'Текстура суши убрана': 'The land texture was removed',
  'Текстура воды убрана': 'The water texture was removed',
  'Готовим текстуру интерфейса…': 'Preparing the interface texture…',
  'Текстура интерфейса · {name}': 'Interface texture · {name}',
  'Текстура интерфейса убрана': 'The interface texture was removed',
  'Оформление карты сброшено': 'The map appearance was reset',
  'Оформление интерфейса сброшено': 'The interface appearance was reset',
  // Ключ — русские формы через `|`, значение — английские по Intl.PluralRules.
  // Если в фразе есть число, `{n}` повторяется в каждой русской форме.
  // --------------------------------------------------------- оформление
  'Загрузить…': 'Upload…',
  'Убрать': 'Remove',
  'Стиль карты': 'Map style',
  'Готовая палитра — быстрый старт. Дальше любой цвет можно поправить вручную.':
    'A ready palette is a quick start. After that any colour can be adjusted by hand.',
  '{n} px отмель': '{n} px shallows',
  'Палитра «{name}»': 'Palette «{name}»',
  'Превью': 'Preview',
  'Так лист выглядит с текущими цветами, текстурами и атмосферой.':
    'This is how the sheet looks with the current colours, textures and atmosphere.',
  'Цвета карты': 'Map colours',
  'Почти всё, из чего складывается лист: суша, вода, берег, реки, тени и рамка.':
    'Almost everything the sheet is made of: land, water, coast, rivers, shadows and the frame.',
  'Ширина отмели': 'Shallows width',
  'Озёрность': 'Lake density',
  'Ширина мира': 'World width',
  'Ширина мира задаёт километры: от неё зависят истинная ширина рек и бассейны в км². 40 000 км — Земля; у старых карт поле читается как 40 000.':
    'World width sets the scale in kilometres: true river widths and basins in km² depend on it. 40,000 km is Earth; old maps read it as 40,000.',
  'Климат применяется при создании мира; потом его можно менять в панели «Климат». Озёрность — сколько мелких впадин считать озёрами; ширина отмели — полоса мелководья у берега.':
    'Climate is applied when the world is created; later it can be changed in the Climate panel. Lake density is how many small hollows count as lakes; shallows width is the shallow band along the shore.',
  'Сколько пикселей от берега уходит на светлую отмель.':
    'How many pixels from the shore go to the light shallows.',
  'Текстуры карты': 'Map textures',
  'Свои бесшовные PNG или JPG. Каждая текстура приводится к 512 × 512 и хранится внутри .wmap — карту можно передать вместе с ней. Загруженное остаётся в «Библиотеке».':
    'Your own seamless PNG or JPG. Every texture is resized to 512 × 512 and stored inside the .wmap — the map can be shared with it. Uploads stay in the Library.',
  'Масштаб текстуры': 'Texture scale',
  'Один повтор текстуры на столько мировых пикселей.': 'One texture repeat per this many world pixels.',
  'Сила текстуры': 'Texture strength',
  'Способ наложения': 'Blend mode',
  'Умножение — цвет карты просвечивает': 'Multiply — the map colour shows through',
  'Смешивание — текстура вместо цвета': 'Mix — the texture replaces the colour',
  'Мягкий свет — контраст и фактура': 'Soft light — contrast and grain',
  'Атмосфера': 'Atmosphere',
  'Рваный край делает лист куском старой карты. Зерно и виньетка добавляют глубину — всё это попадает и в экспорт PNG.':
    'A torn edge makes the sheet a piece of an old map. Grain and vignette add depth — all of it goes into the PNG export too.',
  'Рваный край': 'Torn edge',
  'Зерно бумаги': 'Paper grain',
  'Виньетка': 'Vignette',
  'выкл': 'off',
  'Край листа выгрызается шумом; форма детерминирована seed карты.':
    'The sheet edge is chewed by noise; the shape is determined by the map seed.',
  'Тема интерфейса': 'Interface theme',
  'Готовые сочетания для оболочки. Они не трогают карту и её текстуры.':
    'Ready combinations for the shell. They do not touch the map or its textures.',
  'Тема «{name}»': 'Theme «{name}»',
  'Цвета интерфейса': 'Interface colours',
  'Фон, панели, поля, линии, текст и акцент. Меняется вся оболочка, включая это окно.':
    'Background, panels, fields, lines, text and accent. The whole shell changes, including this window.',
  'Текстура интерфейса': 'Interface texture',
  'Фон панелей и меню. Это отдельная текстура: она не связана с текстурой суши или воды и хранится в настройках приложения. Загруженное остаётся в «Библиотеке».':
    'Background of panels and the menu. This is a separate texture: it is not connected to the land or water texture and is stored in the application settings. Uploads stay in the Library.',
  'Фон меню': 'Menu background',
  'Плотность текстуры': 'Texture density',
  'Своя': 'Custom',
  'Ошибка превью — смотрите консоль': 'Preview failed — see the console',
  'рваный край': 'torn edge',
  'ровный лист': 'smooth sheet',
  'текстур: {n}': 'textures: {n}',
  'без текстур': 'no textures',

  // --------------------------------------------------- горячие клавиши
  'Нажмите…': 'Press…',
  'Нажмите, чтобы назначить клавишу': 'Click to assign a key',
  'Снять клавишу': 'Clear the key',
  'Нажмите новую клавишу для «{label}». Esc — отмена, Backspace — снять.':
    'Press a new key for «{label}». Esc cancels, Backspace clears.',
  'Назначение отменено': 'Assignment cancelled',
  '«{label}»: клавиша снята': '«{label}»: key cleared',
  'Эту клавишу назначить нельзя: Esc, Enter, Tab, Space и Backspace заняты программой.':
    'That key cannot be assigned: Esc, Enter, Tab, Space and Backspace belong to the application.',
  'Не удалось назначить клавишу': 'Could not assign the key',
  '{combo} теперь у «{label}»; у «{freed}» эта клавиша снята.':
    '{combo} now belongs to «{label}»; it was cleared from «{freed}».',
  'Все клавиши снова по умолчанию': 'All keys are back to their defaults',

  // --------------------------------------------------------- видимость
  'Болота': 'Marshes',
  'Границы стран': 'Country borders',
  'Климат (биомы)': 'Climate (biomes)',
  'Течения': 'Currents',
  'Лёд': 'Ice',
  'Горы (значки)': 'Mountains (icons)',
  'Считаем…': 'Computing…',

  // ------------------------------------------------------ типы мира
  'Растительность': 'Vegetation',
  'Море': 'Sea',
  'Отмель': 'Shallows',
  'Прибой': 'Surf',
  'Берег': 'Coast',
  'Тени': 'Shadows',
  'Рамка листа': 'Sheet frame',
  'Ещё цвета': 'More colours',
  'Суша: низины': 'Land: lowlands',
  'Суша: возвышенности': 'Land: uplands',
  'Суша: сухие места': 'Land: dry areas',
  'Море: глубина': 'Sea: depth',
  'Море: тень у берега': 'Sea: coastal shadow',
  'Море: тёплое': 'Sea: warm',
  'Море: холодное': 'Sea: cold',
  'Лёд': 'Ice',
  'Русло: пересохшее': 'Riverbed: dry',
  'Река: мутная': 'River: silty',
  'Река: тёмная': 'River: deep',
  'Солёное озеро': 'Salt lake',
  'Течение: тёплое': 'Current: warm',
  'Течение: холодное': 'Current: cold',
  'Линия экватора': 'Equator line',
  'Биомы и шкала высот': 'Biomes and elevation ramp',
  'Биомы': 'Biomes',
  'Шкала высот': 'Elevation ramp',
  'Биом: Ледник': 'Biome: Glacier',
  'Биом: Тундра': 'Biome: Tundra',
  'Биом: Тайга': 'Biome: Taiga',
  'Биом: Холодная степь': 'Biome: Cold steppe',
  'Биом: Умеренный лес': 'Biome: Temperate forest',
  'Биом: Степь': 'Biome: Steppe',
  'Биом: Холодная пустыня': 'Biome: Cold desert',
  'Биом: Саванна': 'Biome: Savanna',
  'Биом: Сухой тропический лес': 'Biome: Tropical dry forest',
  'Биом: Пустыня': 'Biome: Desert',
  'Биом: Тропический лес': 'Biome: Rainforest',
  'Биом: Высокогорье': 'Biome: Alpine',
  'Биом: Полупустыня': 'Biome: Semi-desert',
  'Биом: Лесостепь': 'Biome: Woodland',
  'Биом: Умеренный дождевой лес': 'Biome: Temperate rainforest',
  'Биом: Горный пояс': 'Biome: Montane',
  'Биом: Тропический листопадный лес': 'Biome: Tropical dry forest edge',
  'Высота: Низина': 'Elevation: Lowland',
  'Высота: Равнина': 'Elevation: Plain',
  'Высота: Холмы': 'Elevation: Hills',
  'Высота: Предгорья': 'Elevation: Foothills',
  'Высота: Горы': 'Elevation: Mountains',
  'Высота: Высокогорье': 'Elevation: High mountains',
  'Фон приложения': 'Application background',
  'Панели': 'Panels',
  'Поля и кнопки': 'Fields and buttons',
  'Карточки и окна': 'Cards and windows',
  'Линии': 'Lines',
  'Текст': 'Text',
  'Вторичный текст': 'Secondary text',
  'Тихий текст': 'Muted text',
  'Акцент': 'Accent',
  'Континентальные скопления': 'Continental clusters',
  'Три неравные группы материков: в каждой главный материк и спутники.':
    'Three unequal groups of continents: each has a main continent and satellites.',
  'Архипелаг': 'Archipelago',
  'Много мелких массивов и островов, крупных материков нет.':
    'Many small landmasses and islands, no large continents.',
  'Два континента': 'Two continents',
  'Два сопоставимых массива суши и океан между ними.':
    'Two comparable landmasses with an ocean between them.',
  'Сверхконтинент': 'Supercontinent',
  'Одно скопление с крупным ядром: почти вся суша — один массив.':
    'One cluster with a large core: almost all land is a single mass.',
  'Пангея': 'Pangaea',
  'Единый сплошной материк с заливами, внутренними морями и редкими островами.':
    'A single solid continent with bays, inland seas and rare islands.',
  'Три равных': 'Three equals',
  'Три одинаковых по весу материка — без главного и без мелкоты.':
    'Three continents of equal weight — no main one, no small fry.',
  'Раздробленный': 'Fragmented',
  'Много средних материков: ни один не больше остальных.':
    'Many medium continents: none larger than the rest.',
  'Мир-океан': 'Ocean world',
  'Почти всё — вода: редкие острова, атоллы и мелкие архипелаги.':
    'Almost everything is water: rare islands, atolls and small archipelagos.',

  // --------------------------------------------------------- шрифты
  'PT Serif · антиква': 'PT Serif · old-style',
  'PT Sans · гротеск': 'PT Sans · grotesque',
  'Old Standard · классика': 'Old Standard · classic',
  'Playfair Display · титульная': 'Playfair Display · display',
  'Cormorant · изящная': 'Cormorant · elegant',
  'Alegreya · книжная': 'Alegreya · book',
  'Yeseva One · плакатная': 'Yeseva One · poster',
  'Forum · античная': 'Forum · antique',
  'Caveat · рукописная': 'Caveat · handwriting',
  'Marck Script · перо': 'Marck Script · pen',
  'Podkova · брусковая': 'Podkova · slab',
  'Свой шрифт': 'Custom font',

  // ------------------------------------------------------------- темы
  'Ночь': 'Night',
  'Пергамент': 'Parchment',
  'Изумруд': 'Emerald',
  'Тушь': 'Ink',
  'Пепел': 'Ash',

  // ------------------------------------------- команды горячих клавиш
  'Программа': 'Application',
  'Дублировать выбранное': 'Duplicate selection',
  'Открыть карту': 'Open map',
  'Правка символов и надписей': 'Edit symbols and labels',
  'Библиотека символов': 'Symbol library',
  'Уменьшить кисть или размер': 'Decrease brush or size',
  'Увеличить кисть или размер': 'Increase brush or size',
  ' / пробел': ' / space',

  // --------------------------------------------------- диалоги main-процесса
  'Не удалось открыть карту': 'Could not open the map',
  'Карта Stilus': 'Stilus map',
  'Сохранить карту': 'Save the map',
  'Экспорт карты в PNG': 'Export the map to PNG',
  'Папка с символами карты': 'Map symbols folder',
  'Текстура для карты или интерфейса': 'Texture for the map or the interface',
  'Изображения': 'Images',
  'Файл вне папки ассетов': 'File outside the assets folder',
  'Файл больше 20 МБ — выберите текстуру поменьше':
    'The file is larger than 20 MB — pick a smaller texture',
  'Нет текстуры': 'No texture',
  'Неподдерживаемый формат': 'Unsupported format',
  'Не удалось прочитать текстуру': 'Could not read the texture',
  'Текстура пустая или больше 4 МБ': 'The texture is empty or larger than 4 MB',
  'Добавить шрифты': 'Add fonts',
  'Шрифты': 'Fonts',
  'не шрифт': 'not a font',
  'слишком большой или не файл': 'too large or not a file',

  // ------------------------------------------------- формы множественного числа
  'болото|болота|болот': { one: 'marsh', other: 'marshes' },
  'страна|страны|стран': { one: 'country', other: 'countries' },
  'текстура|текстуры|текстур': { one: 'texture', other: 'textures' },
  'символ|символа|символов': { one: 'symbol', other: 'symbols' },
  '{n} река|{n} реки|{n} рек': { one: '{n} river', other: '{n} rivers' },
  '{n} шаг|{n} шага|{n} шагов': { one: '{n} step', other: '{n} steps' },
  '{n} точка|{n} точки|{n} точек': { one: '{n} point', other: '{n} points' },
  '{n} объект|{n} объекта|{n} объектов': { one: '{n} object', other: '{n} objects' },
  '{n} надпись|{n} надписи|{n} надписей': { one: '{n} label', other: '{n} labels' },
  '{n} озеро|{n} озера|{n} озёр': { one: '{n} lake', other: '{n} lakes' },
  '{n} болото|{n} болота|{n} болот': { one: '{n} marsh', other: '{n} marshes' },
  '{n} страна|{n} страны|{n} стран': { one: '{n} country', other: '{n} countries' },
  '{n} текстура|{n} текстуры|{n} текстур': { one: '{n} texture', other: '{n} textures' },
  '{n} символ|{n} символа|{n} символов': { one: '{n} symbol', other: '{n} symbols' },

  // ------------------------------------------------- лассо и перенос материка
  'Лассо': 'Lasso',
  'Лассо: выделить и перенести (Q)': 'Lasso: select and move (Q)',
  'Материк': 'Landmass',
  'Обведите материк по кромке — суша внутри выделится': 'Trace the landmass along its edge — the land inside will be selected',
  'Залить водой (Del)': 'Fill with water (Del)',
  'Снять выделение (Esc)': 'Clear selection (Esc)',
  'Лассо берёт ровно обведённое: через сушу проходит прямой срез и остаётся ровный берег. Тяните выделение мышью — материк переедет, а на старом месте останется вода. Климат после переноса пересчитывается сам, реки — по кнопке в панели «Климат».': 'The lasso takes exactly what you traced: a cut across land leaves a straight shore. Drag the selection — the landmass moves and water is left behind. Climate is recalculated after the move; rivers are rebuilt with the button in the Climate panel.',
  'Выделено {p}% листа': '{p}% of the sheet selected',
  'Выделено {p}% листа · тяните мышью — материк переедет · Del — залить водой · Esc — снять': '{p}% of the sheet selected · drag to move the landmass · Del to fill with water · Esc to clear',
  'Ведите по кромке · отпустите — контур замкнётся · Esc — отмена': 'Trace along the edge · release to close the outline · Esc to cancel',
  'Обведите материк лассо: зажмите ЛКМ и ведите по кромке, отпустите — замкнётся': 'Trace the landmass with the lasso: hold the left button and follow the edge, release to close'
});
