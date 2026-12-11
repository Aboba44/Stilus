'use strict';

/**
 * Горячие клавиши: одна таблица команд, разбор нажатия и привязки пользователя.
 *
 * Зачем отдельный модуль. Раньше клавиши были разбросаны по `bindHotkeys`:
 * «сохранить» — в одной ветке, инструменты — в другой, и поменять клавишу было
 * нельзя, не переписав обработчик. Теперь у каждой команды есть id, подпись,
 * группа и клавиши по умолчанию. `app.js` спрашивает у модуля «что нажато?» и
 * вызывает команду, а окно настроек правит только привязки.
 *
 * Привязки живут в `%APPDATA%\Stilus\settings.json` (секция `hotkeys`), а не в
 * файле карты: это настройка программы, как тема интерфейса. Пустой массив у
 * команды означает «клавиша не назначена» — это осознанное действие, поэтому
 * пустая привязка не заменяется значением по умолчанию при загрузке.
 *
 * Модуль не трогает DOM: его можно проверять без окна.
 */
(() => {
  const AF = (window.AF = window.AF || {});

  const MODS = ['Ctrl', 'Alt', 'Shift'];
  // «Служебные» клавиши: ими управляют модальные окна, ввод текста и контекст
  // (Esc/Enter в обводке болота, Space — панорама). Назначать их командой нельзя.
  const RESERVED = new Set(['Esc', 'Space', 'Enter', 'Tab', 'Backspace']);

  /**
   * Таблица команд. Порядок задаёт порядок групп и строк в окне настроек.
   * `selector` — кнопка, чья подсказка должна показывать назначенную клавишу.
   * `titleExtra` — что дописать в скобках после клавиши (у панорамы ещё пробел).
   */
  const ACTIONS = [
    // ---------------------------------------------------------------- файл
    { id: 'new', group: 'Файл', label: 'Новая карта', keys: ['Ctrl+N'], selector: '[data-action="new"]' },
    { id: 'open', group: 'Файл', label: 'Открыть карту', keys: ['Ctrl+O'], selector: '[data-action="open"]' },
    { id: 'save', group: 'Файл', label: 'Сохранить', keys: ['Ctrl+S'], selector: '[data-action="save"]' },
    { id: 'save-as', group: 'Файл', label: 'Сохранить как…', keys: ['Ctrl+Shift+S'], selector: '[data-action="save-as"]' },
    { id: 'export', group: 'Файл', label: 'Экспорт PNG', keys: ['Ctrl+E'], selector: '[data-action="export"]' },

    // --------------------------------------------------------------- правка
    { id: 'undo', group: 'Правка', label: 'Отменить', keys: ['Ctrl+Z'], selector: '[data-action="undo"]' },
    { id: 'redo', group: 'Правка', label: 'Повторить', keys: ['Ctrl+Y', 'Ctrl+Shift+Z'], selector: '[data-action="redo"]' },
    { id: 'duplicate', group: 'Правка', label: 'Дублировать выбранное', keys: ['Ctrl+D'] },

    // ----------------------------------------------------------------- вид
    { id: 'zoom-in', group: 'Вид', label: 'Приблизить', keys: ['Ctrl+=', 'Ctrl++'], selector: '[data-action="zoom-in"]' },
    { id: 'zoom-out', group: 'Вид', label: 'Отдалить', keys: ['Ctrl+-'], selector: '[data-action="zoom-out"]' },
    { id: 'fit', group: 'Вид', label: 'Вписать карту', keys: ['Ctrl+0', '0'], selector: '[data-action="zoom-fit"]' },
    { id: 'grid', group: 'Вид', label: 'Сетка', keys: ['Ctrl+G', 'G'], selector: '#grid-toggle' },
    { id: 'plates', group: 'Вид', label: 'Плиты', keys: ['P'], selector: '#plates-toggle' },
    { id: 'customize', group: 'Вид', label: 'Оформление', keys: ['Ctrl+,'], selector: '[data-action="open-customize"]' },
    { id: 'visibility', group: 'Вид', label: 'Видимость слоёв', keys: [], selector: '#visibility-toggle' },

    // ----------------------------------------------------------- инструменты
    { id: 'tool-land', group: 'Инструменты', label: 'Кисть суши', keys: ['B'], selector: '[data-tool="land"]' },
    { id: 'tool-water', group: 'Инструменты', label: 'Кисть воды', keys: ['E'], selector: '[data-tool="water"]' },
    { id: 'tool-river', group: 'Инструменты', label: 'Река', keys: ['R'], selector: '[data-tool="river"]' },
    { id: 'tool-lake', group: 'Инструменты', label: 'Озеро', keys: ['L'], selector: '[data-tool="lake"]' },
    { id: 'tool-height', group: 'Инструменты', label: 'Высота', keys: ['Shift+G'], selector: '[data-tool="height"]' },
    { id: 'tool-marsh', group: 'Инструменты', label: 'Болото', keys: ['M'], selector: '[data-tool="marsh"]' },
    { id: 'tool-country', group: 'Инструменты', label: 'Границы стран', keys: ['C'], selector: '[data-tool="country"]' },
    { id: 'tool-lasso', group: 'Инструменты', label: 'Выделение области', keys: ['Q'], selector: '[data-tool="lasso"]' },
    { id: 'tool-stamp', group: 'Инструменты', label: 'Символ', keys: ['S'], selector: '[data-tool="stamp"]' },
    { id: 'tool-text', group: 'Инструменты', label: 'Надпись', keys: ['T'], selector: '[data-tool="text"]' },
    { id: 'tool-select', group: 'Инструменты', label: 'Правка символов и надписей', keys: ['V'], selector: '[data-tool="select"]' },
    { id: 'tool-pan', group: 'Инструменты', label: 'Перемещение', keys: ['H'], selector: '[data-tool="pan"]', titleExtra: ' / пробел' },
    { id: 'browser', group: 'Инструменты', label: 'Библиотека символов', keys: ['Y'], selector: '[data-action="open-browser"]' },
    { id: 'brush-smaller', group: 'Инструменты', label: 'Уменьшить кисть или размер', keys: ['['] },
    { id: 'brush-larger', group: 'Инструменты', label: 'Увеличить кисть или размер', keys: [']'] },

    // ------------------------------------------------------------- программа
    { id: 'settings', group: 'Программа', label: 'Настройки', keys: [] }
  ];

  const BY_ID = new Map(ACTIONS.map((a) => [a.id, a]));

  let bindings = Object.create(null);
  let index = new Map();

  // ------------------------------------------------------------ разбор клавиш

  /** Имена клавиш, которые приходят в `e.key`, но нужны нам в своём виде. */
  const NAMED_KEYS = new Set([
    'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
    'Delete', 'Insert', 'Home', 'End', 'PageUp', 'PageDown'
  ]);

  /**
   * Физические клавиши пунктуации берём из `e.code`, а не из `e.key`: на
   * русской раскладке `[` иначе превращается в «х» и привязка перестаёт
   * срабатывать. Буквы и цифры тоже читаются по `e.code` — так горячие клавиши
   * не зависят от раскладки.
   */
  const CODE_KEYS = {
    BracketLeft: '[',
    BracketRight: ']',
    Comma: ',',
    Period: '.',
    Minus: '-',
    Equal: '=',
    Slash: '/',
    Backslash: '\\',
    Semicolon: ';',
    Quote: "'",
    Backquote: '`'
  };

  function canonicalKey(raw) {
    if (typeof raw !== 'string' || !raw) return null;
    if (raw === ' ') return 'Space';
    if (raw === 'Escape') return 'Esc';
    if (/^F([1-9]|1[0-9]|2[0-4])$/.test(raw)) return raw;
    if (raw.length === 1) return /[a-z]/.test(raw) ? raw.toUpperCase() : raw;
    if (NAMED_KEYS.has(raw)) return raw;
    if (raw === 'Esc' || raw === 'Space' || raw === 'Enter' || raw === 'Tab' || raw === 'Backspace') return raw;
    return null;
  }

  /** Имя клавиши из события; null — это модификатор или клавиша без имени. */
  function eventKey(e) {
    if (!e) return null;
    const code = e.code || '';
    if (code === 'Space' || e.key === ' ') return 'Space';
    if (e.key === 'Escape') return 'Esc';
    let m = /^Key([A-Z])$/.exec(code);
    if (m) return m[1];
    m = /^Digit([0-9])$/.exec(code);
    if (m) return m[1];
    if (NAMED_KEYS.has(e.key) || /^F\d{1,2}$/.test(e.key)) return e.key;
    if (code === 'Equal' && e.shiftKey) return '+';
    if (CODE_KEYS[code]) return CODE_KEYS[code];
    if (e.key && e.key.length === 1) {
      if (/[a-z]/.test(e.key)) return e.key.toUpperCase();
      // не-ASCII буквы (русская раскладка на клавишах, у которых нет Key-кода)
      if (/[а-яё]/i.test(e.key)) return null;
      return e.key;
    }
    return null;
  }

  /**
   * Строка привязки: «Ctrl+Shift+S», «[», «Ctrl++». Возвращает null, если
   * нажатие не годится в горячую клавишу.
   */
  function eventCombo(e) {
    const key = eventKey(e);
    if (!key) return null;
    const mods = [];
    if (e.ctrlKey || e.metaKey) mods.push('Ctrl');
    if (e.altKey) mods.push('Alt');
    // «+» на основной клавиатуре — это Shift+=, но пользователь имеет в виду
    // именно плюс: Shift в этом случае не отдельный модификатор.
    if (e.shiftKey && key !== '+') mods.push('Shift');
    return mods.concat(key).join('+');
  }

  /**
   * Разобрать сохранённую строку в канонический вид. Нужен и для файла
   * настроек (там может быть мусор), и для проверки ввода.
   */
  function parseCombo(raw) {
    if (typeof raw !== 'string') return null;
    let body = raw.trim();
    if (!body || body.length > 48) return null;
    // «Ctrl++»: последний плюс — это сама клавиша, а не разделитель
    let key = null;
    if (body.endsWith('+')) {
      key = '+';
      body = body.slice(0, -1);
    }
    const parts = body.split('+').filter((p) => p !== '');
    if (key === null) key = parts.pop();
    if (!key) return null;
    const mods = [];
    for (const part of parts) {
      const p = part.toLowerCase();
      const mod = p === 'ctrl' || p === 'control' || p === 'cmd' || p === 'meta'
        ? 'Ctrl'
        : p === 'alt' ? 'Alt' : p === 'shift' ? 'Shift' : null;
      if (!mod || mods.includes(mod)) return null;
      mods.push(mod);
    }
    const name = canonicalKey(key);
    if (!name || RESERVED.has(name)) return null;
    mods.sort((a, b) => MODS.indexOf(a) - MODS.indexOf(b));
    return mods.concat(name).join('+');
  }

  /** Можно ли назначить такую комбинацию (служебные клавиши — нет). */
  function isBindable(raw) {
    return parseCombo(raw) !== null;
  }

  // ---------------------------------------------------------------- привязки

  function rebuild() {
    index = new Map();
    for (const action of ACTIONS) {
      const kept = [];
      for (const raw of bindings[action.id] || []) {
        const combo = parseCombo(raw);
        // дубль или мусор отбрасываем: у одной комбинации одна команда
        if (!combo || index.has(combo)) continue;
        kept.push(combo);
        index.set(combo, action.id);
      }
      bindings[action.id] = kept;
    }
  }

  /** Применить сохранённую карту привязок; null — всё по умолчанию. */
  function apply(saved) {
    bindings = Object.create(null);
    for (const action of ACTIONS) {
      let keys = action.keys.slice();
      if (saved && Object.prototype.hasOwnProperty.call(saved, action.id)) {
        const raw = saved[action.id];
        if (Array.isArray(raw)) {
          const clean = [];
          for (const item of raw) {
            const combo = parseCombo(item);
            if (combo && !clean.includes(combo)) clean.push(combo);
          }
          keys = clean;
        }
      }
      bindings[action.id] = keys;
    }
    rebuild();
    return bindings;
  }

  function defaults() {
    const out = Object.create(null);
    for (const action of ACTIONS) out[action.id] = action.keys.slice();
    return out;
  }

  /** Только отличия от значений по умолчанию — файл настроек не пухнет. */
  function serialize() {
    const out = {};
    for (const action of ACTIONS) {
      const keys = bindings[action.id] || [];
      if (keys.join('\u0000') !== action.keys.join('\u0000')) out[action.id] = keys.slice();
    }
    return out;
  }

  function keysOf(id) {
    return (bindings[id] || []).slice();
  }

  function hasBinding(id) {
    return keysOf(id).length > 0;
  }

  function labelOf(id) {
    const action = BY_ID.get(id);
    return action ? action.label : id;
  }

  /** «Ctrl+S» или «Ctrl+Y / Ctrl+Shift+Z»; пусто — «—». */
  function display(id) {
    const keys = keysOf(id);
    return keys.length ? keys.join(' / ') : '—';
  }

  /**
   * Назначить команде комбинацию. Если комбинация занята другой командой,
   * у неё отбирается только эта комбинация (остальные её клавиши остаются).
   * Возвращает id команд, которые пришлось освободить.
   */
  function assign(id, raw) {
    if (!BY_ID.has(id)) return { ok: false, displaced: [] };
    const combo = parseCombo(raw);
    if (!combo) return { ok: false, displaced: [] };
    const displaced = [];
    for (const action of ACTIONS) {
      if (action.id === id) continue;
      const before = bindings[action.id] || [];
      const after = before.filter((c) => c !== combo);
      if (after.length !== before.length) {
        bindings[action.id] = after;
        displaced.push(action.id);
      }
    }
    bindings[id] = [combo];
    rebuild();
    return { ok: true, displaced };
  }

  /**
   * Добавить команде ещё одну комбинацию, не снимая прежние. Нужна для
   * команд, которым удобно две клавиши (как у «Повторить» по умолчанию).
   * Занятая комбинация отбирается у других команд, как и при `assign`.
   */
  function add(id, raw) {
    if (!BY_ID.has(id)) return { ok: false, displaced: [] };
    const combo = parseCombo(raw);
    if (!combo) return { ok: false, displaced: [] };
    if ((bindings[id] || []).includes(combo)) return { ok: true, duplicate: true, displaced: [] };
    const displaced = [];
    for (const action of ACTIONS) {
      if (action.id === id) continue;
      const before = bindings[action.id] || [];
      const after = before.filter((c) => c !== combo);
      if (after.length !== before.length) {
        bindings[action.id] = after;
        displaced.push(action.id);
      }
    }
    bindings[id] = (bindings[id] || []).concat(combo);
    rebuild();
    return { ok: true, duplicate: false, displaced };
  }

  /** Команда сейчас ровно с клавишами по умолчанию? Для кнопки ↺. */
  function isDefault(id) {
    const action = BY_ID.get(id);
    if (!action) return true;
    return (bindings[id] || []).join('\u0000') === action.keys.join('\u0000');
  }

  /** Снять все клавиши у команды. */
  function clear(id) {
    if (!BY_ID.has(id)) return;
    bindings[id] = [];
    rebuild();
  }

  function resetOne(id) {
    const action = BY_ID.get(id);
    if (!action) return;
    // снимаем эту комбинацию с других, чтобы не получить дубль
    for (const combo of action.keys) {
      for (const other of ACTIONS) {
        if (other.id === id) continue;
        bindings[other.id] = (bindings[other.id] || []).filter((c) => c !== combo);
      }
    }
    bindings[id] = action.keys.slice();
    rebuild();
  }

  function resetAll() {
    apply(null);
  }

  /**
   * Что нажато: `{ id, combo }` или null.
   * `modified: true` — только с Ctrl/Alt (файловые команды работают и в поле
   * ввода), `bare: true` — только без Ctrl/Alt (буквы инструментов не должны
   * срабатывать во время набора текста).
   */
  function resolve(e, opts = {}) {
    const combo = eventCombo(e);
    if (!combo) return null;
    const modified = combo.startsWith('Ctrl+') || combo.startsWith('Alt+');
    if (opts.modified && !modified) return null;
    if (opts.bare && modified) return null;
    const id = index.get(combo);
    return id ? { id, combo } : null;
  }

  AF.Hotkeys = {
    ACTIONS,
    apply,
    defaults,
    serialize,
    resolve,
    combo: eventCombo,
    parse: parseCombo,
    isBindable,
    keysOf,
    hasBinding,
    labelOf,
    display,
    assign,
    add,
    isDefault,
    clear,
    resetOne,
    resetAll
  };
})();
