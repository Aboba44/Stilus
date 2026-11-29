'use strict';

/**
 * Локализация интерфейса Stilus.
 *
 * Принятое решение (см. locales/en.js): ключ — русский текст, а не
 * придуманный идентификатор. Поэтому:
 *  - русского словаря нет, `t('Новая карта')` при `ru` возвращает то же самое;
 *  - непереведённая строка показывается по-русски, а не пустотой;
 *  - один и тот же русский текст в разных местах — один ключ.
 *
 * Язык бывает трёх видов: `auto` (по системе), `ru`, `en`. Режим хранится в
 * настройках приложения (`settings.lang`), а не в файле карты: язык — это
 * свойство программы, а не мира.
 *
 * Что НЕ переводится этим механизмом: имена слоёв и документов, которые
 * пишутся в `.wmap`. Это данные пользователя, а не подписи.
 */
(function (global) {
  'use strict';

  const AF = global.AF = global.AF || {};

  // 'auto' | 'ru' | 'en' — как выбрано; lang — что реально показываем.
  let mode = 'auto';
  let lang = 'ru';
  const listeners = [];

  function dictionaries() {
    return AF.LOCALES || (AF.LOCALES = {});
  }

  /** Код языка из строки: всё не русское считаем английским. */
  function resolve(value) {
    const raw = String(value || '').toLowerCase();
    if (raw === 'auto') return detect();
    return raw.indexOf('ru') === 0 ? 'ru' : 'en';
  }

  /** Язык системы: первый из navigator.languages. */
  function detect() {
    const list = (global.navigator && (global.navigator.languages || [global.navigator.language])) || [];
    const first = String((list && list[0]) || 'en').toLowerCase();
    return first.indexOf('ru') === 0 ? 'ru' : 'en';
  }

  /** Русский индекс формы: 1 → [0], 2–4 → [1], остальное → [2]. */
  function ruIndex(n) {
    const abs = Math.abs(Number(n) || 0);
    const tail100 = abs % 100;
    const tail10 = abs % 10;
    if (tail100 > 10 && tail100 < 20) return 2;
    if (tail10 > 1 && tail10 < 5) return 1;
    if (tail10 === 1) return 0;
    return 2;
  }

  function pluralCategory(code, n) {
    try {
      return new Intl.PluralRules(code).select(Number(n) || 0);
    } catch {
      return Number(n) === 1 ? 'one' : 'other';
    }
  }

  /** Подстановка {name} в строку; неизвестный параметр остаётся как есть. */
  function fill(text, params) {
    if (!params) return String(text);
    return String(text).replace(/\{(\w+)\}/g, (match, key) => (
      params[key] === undefined ? match : String(params[key])
    ));
  }

  /**
   * Русский текст ключа: для склеенных форм — форма по числу.
   * Если в фразе есть число, `{n}` стоит в каждой форме
   * (`'{n} озеро|{n} озера|{n} озёр'`) — подстановка одна, форма разная.
   */
  function ruText(key, params) {
    if (key.indexOf('|') < 0) return fill(key, params);
    const forms = key.split('|');
    const n = params && typeof params.n === 'number' ? params.n : 0;
    return fill(forms[Math.min(ruIndex(n), forms.length - 1)], params);
  }

  /**
   * Перевести строку.
   * `params.n` нужен только там, где ключ склеен из форм через `|`.
   */
  function t(msgid, params) {
    const key = msgid === undefined || msgid === null ? '' : String(msgid);
    const en = dictionaries().en;
    if (lang !== 'en' || !en) return ruText(key, params);
    const entry = en[key];
    if (entry === undefined) return ruText(key, params); // непереведённое — по-русски
    if (typeof entry === 'string') return fill(entry, params);
    const n = params && typeof params.n === 'number' ? params.n : 1;
    const category = pluralCategory('en', n);
    const form = entry[category] !== undefined ? entry[category]
      : (entry.other !== undefined ? entry.other : entry.one);
    return fill(form === undefined ? '' : form, params);
  }

  /**
   * Существительное по числу. Русские формы передаются как раньше
   * (`plural(n, 'болото', 'болота', 'болот')`), английские лежат в словаре
   * под ключом `'болото|болота|болот'`.
   */
  function plural(n, one, few, many) {
    if (one === undefined) return String(n);
    const forms = [one, few, many].filter((form) => form !== undefined);
    const index = Math.min(ruIndex(n), forms.length - 1);
    if (lang !== 'en') return forms[index];
    const en = dictionaries().en;
    const entry = en && en[forms.join('|')];
    if (entry && typeof entry === 'object') {
      const category = pluralCategory('en', n);
      return entry[category] !== undefined ? entry[category]
        : (entry.other !== undefined ? entry.other : forms[index]);
    }
    return forms[index];
  }

  /**
   * Применить перевод к разметке.
   * `data-i18n` — текстовый узел целиком (только для элементов без детей),
   * `data-i18n-title` / `data-i18n-ph` / `data-i18n-aria` — атрибуты.
   */
  function apply(root) {
    const scope = root || global.document;
    if (!scope || !scope.querySelectorAll) return;
    scope.querySelectorAll('[data-i18n]').forEach((node) => {
      const key = node.getAttribute('data-i18n');
      if (key) node.textContent = t(key);
    });
    // Элемент с детьми (`<span>Скорость <b>1.0</b></span>`): меняем только
    // первый текстовый узел, значение внутри <b> не трогаем.
    scope.querySelectorAll('[data-i18n-label]').forEach((node) => {
      const key = node.getAttribute('data-i18n-label');
      if (!key) return;
      for (const child of Array.from(node.childNodes)) {
        if (child.nodeType !== 3 || !String(child.nodeValue).trim()) continue;
        const tail = /\s*$/.exec(String(child.nodeValue))[0];
        child.nodeValue = t(key) + tail;
        break;
      }
    });
    const attrs = [
      ['data-i18n-title', 'title'],
      ['data-i18n-ph', 'placeholder'],
      ['data-i18n-aria', 'aria-label'],
      ['data-i18n-alt', 'alt']
    ];
    attrs.forEach(([attr, name]) => {
      scope.querySelectorAll('[' + attr + ']').forEach((node) => {
        const key = node.getAttribute(attr);
        if (key) node.setAttribute(name, t(key));
      });
    });
  }

  /**
   * Задать язык (`auto` | `ru` | `en`) и сразу применить к разметке.
   * Возвращает resolved-код, чтобы вызывающий не гадал.
   */
  function setLang(value) {
    mode = value === 'ru' || value === 'en' ? value : 'auto';
    lang = mode === 'auto' ? detect() : mode;
    apply();
    listeners.forEach((cb) => {
      try {
        cb(lang, mode);
      } catch {
        /* чужой обработчик не должен ронять смену языка */
      }
    });
    return lang;
  }

  AF.I18n = {
    t,
    plural,
    apply,
    detect,
    resolve,
    setLang,
    /** Совместимое имя: инициализация = установка языка + применение. */
    init: (options) => setLang(options && options.lang),
    getLang: () => lang,
    getMode: () => mode,
    onChange: (cb) => {
      if (typeof cb === 'function') listeners.push(cb);
    }
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
