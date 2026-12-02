'use strict';

/**
 * Stilus — реестр настроек и возврат к умолчаниям.
 *
 * Зачем отдельный модуль. Настройки программы лежат в трёх файлах —
 * `settings.json`, `theme.json`, `appearance.json` — и пишутся разными
 * IPC-каналами. «Сбросить» умели только клавиши, тема интерфейса и
 * оформление открытой карты, причём тремя кнопками в двух разных окнах.
 * Здесь один список разделов: по нему окно «Настройки» рисует строки и
 * кнопки, а `main.js` удаляет ключ или файл.
 *
 * Умолчаний модуль намеренно не хранит. Значение по умолчанию — это
 * **отсутствие ключа**, и знает его тот модуль, который настройку читает
 * (`hotkeys.js`, `viewmodes.js`, `appearance.js`, `app.js`). Поэтому сброс
 * честно возвращает «как в программе сейчас», а не «как было в момент
 * сохранения»: умолчания можно улучшать между версиями, и старый файл
 * настроек не тянет их назад.
 *
 * Модуль не трогает DOM: его можно проверять в headless-сценарии.
 */
(() => {
  const AF = (window.AF = window.AF || {});

  /** Версия формата экспорта. Импорт понимает только её. */
  const VERSION = 1;

  /**
   * Разделы. Порядок — порядок строк в окне настроек.
   *
   * `storage`:
   *   settings   — ключ `key` в `settings.json`;
   *   theme      — файл `theme.json` целиком;
   *   appearance — файл `appearance.json` целиком.
   * `reload` — какую поверхность `app.js` перечитать после сброса:
   *   hotkeys / mapview / newmap / lang / theme / appearance.
   * `warn` — пользовательские данные, которые сброс тоже удалит.
   */
  const SECTIONS = [
    {
      id: 'hotkeys',
      key: 'hotkeys',
      storage: 'settings',
      reload: 'hotkeys',
      title: 'Горячие клавиши',
      note: 'Команды и их сочетания. Сброс вернёт клавиши, с которыми программа выходит из коробки.'
    },
    {
      id: 'mapview',
      key: 'mapView',
      storage: 'settings',
      reload: 'mapview',
      title: 'Вид карты',
      note: 'Текущий режим просмотра и свои пресеты вида.',
      warn: 'свои пресеты вида'
    },
    {
      id: 'newmap',
      key: 'newMap',
      storage: 'settings',
      reload: 'newmap',
      title: 'Новая карта',
      note: 'Последний лист, тип мира, слои и seed. Сброс — стартовый экран как в первый раз.'
    },
    {
      id: 'worldtypes',
      key: 'worldTypes',
      storage: 'settings',
      reload: 'worldtypes',
      title: 'Свои типы мира',
      note: 'Именованные наборы ползунков формы мира.',
      warn: 'сохранённые типы мира'
    },
    {
      id: 'lang',
      key: 'lang',
      storage: 'settings',
      reload: 'lang',
      title: 'Язык интерфейса',
      note: '«Как в системе», русский или английский. Сброс — снова «как в системе».'
    },
    {
      id: 'controls',
      key: 'controls',
      storage: 'settings',
      reload: 'controls',
      title: 'Мышь и жесты',
      note: 'Колесо, скорость зума, размер кисти и панорама правой кнопкой.'
    },
    {
      id: 'ui',
      key: 'ui',
      storage: 'settings',
      reload: 'ui',
      title: 'Интерфейс',
      note: 'Простой или полный набор инструментов и масштаб оболочки.'
    },
    {
      id: 'tools',
      key: 'tools',
      storage: 'settings',
      reload: 'tools',
      title: 'Инструменты',
      note: 'Кисти, перо границы, ширина реки, плотность болота, штамп и умолчания подписей.'
    },
    {
      id: 'assets',
      key: 'assets',
      storage: 'settings',
      reload: 'assets',
      title: 'Ассеты',
      note: 'Размер плитки, сортировка, слежение за папкой и кэш миниатюр. Сама папка, избранное и скрытые символы — данные, сброс их не трогает.'
    },
    {
      id: 'theme',
      key: null,
      storage: 'theme',
      reload: 'theme',
      title: 'Тема интерфейса',
      note: 'Цвета панелей и текстура меню. Сброс возвращает тему «Ночь».'
    },
    {
      id: 'appearance',
      key: null,
      storage: 'appearance',
      reload: 'appearance',
      title: 'Оформление новой карты',
      note: 'Палитра, стиль и текстуры, с которыми откроется следующий пустой лист. Открытую карту сброс не трогает.'
    }
  ];

  const BY_ID = new Map(SECTIONS.map((section) => [section.id, section]));

  /** Копия списка: вызывающий не должен править реестр. */
  function list() {
    return SECTIONS.map((section) => Object.assign({}, section));
  }

  function section(id) {
    const found = BY_ID.get(String(id == null ? '' : id));
    return found ? Object.assign({}, found) : null;
  }

  function bridge() {
    return typeof window !== 'undefined' ? window.api || null : null;
  }

  function failure(error) {
    return { ok: false, error: error || 'io' };
  }

  function messageOf(err) {
    return err && err.message ? err.message : 'io';
  }

  /**
   * Сбросить один раздел. Возвращает `{ ok, id, cleared }` — что именно
   * удалено, чтобы окно могло написать это человеку.
   */
  async function reset(id) {
    const found = BY_ID.get(String(id == null ? '' : id));
    if (!found) return failure('section');
    const api = bridge();
    if (!api || typeof api.prefsReset !== 'function') return failure('bridge');
    try {
      const res = await api.prefsReset(found.id);
      if (!res || !res.ok) return failure(res && res.error);
      return { ok: true, id: found.id, cleared: Array.isArray(res.cleared) ? res.cleared : [] };
    } catch (err) {
      return failure(messageOf(err));
    }
  }

  /** Сбросить все разделы реестра. Карты, шрифты, текстуры и ассеты не трогаются. */
  async function resetAll() {
    const api = bridge();
    if (!api || typeof api.prefsResetAll !== 'function') return failure('bridge');
    try {
      const res = await api.prefsResetAll();
      if (!res || !res.ok) return failure(res && res.error);
      return { ok: true, cleared: Array.isArray(res.cleared) ? res.cleared : [] };
    } catch (err) {
      return failure(messageOf(err));
    }
  }

  /** Сохранить все настройки в один JSON (диалог — в main.js). */
  async function exportFile() {
    const api = bridge();
    if (!api || typeof api.prefsExport !== 'function') return failure('bridge');
    try {
      const res = await api.prefsExport();
      if (!res || !res.ok) return res && res.canceled ? { ok: false, canceled: true } : failure(res && res.error);
      return { ok: true, path: res.path || '', sections: Array.isArray(res.sections) ? res.sections : [] };
    } catch (err) {
      return failure(messageOf(err));
    }
  }

  /** Прочитать JSON и применить настройки (диалог — в main.js). */
  async function importFile() {
    const api = bridge();
    if (!api || typeof api.prefsImport !== 'function') return failure('bridge');
    try {
      const res = await api.prefsImport();
      if (!res || !res.ok) return res && res.canceled ? { ok: false, canceled: true } : failure(res && res.error);
      return { ok: true, path: res.path || '', sections: Array.isArray(res.sections) ? res.sections : [] };
    } catch (err) {
      return failure(messageOf(err));
    }
  }

  AF.Prefs = {
    VERSION,
    list,
    section,
    reset,
    resetAll,
    exportFile,
    importFile
  };
})();
