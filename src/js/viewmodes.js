'use strict';

/**
 * Вид карты — пресеты видимости слоёв.
 *
 * Это вид, а не данные: режим ничего не меняет в карте, не пишется в `.wmap`
 * и не попадает в историю отмены. Один пресет — набор флагов
 * `MapDoc.visibility`, флаг значков гор и скрытые категории символов;
 * поэтому режимы складываются из того, что уже умеет рендер, без отдельной
 * ветки рисования.
 *
 * Встроенные режимы перечислены здесь; свои пресеты приходят из
 * `settings.json` готовыми объектами `{ id, name, visibility, mountains,
 * hiddenGroups }` — модуль их только проверяет и узнаёт. Хранение и диалог —
 * в `app.js`.
 *
 * `custom` — не пресет, а состояние: пользователь правил галочки вручную.
 * Его узнаёт `match`: если набор совпал с пресетом, показываем пресет,
 * иначе «Своя». Течения и экватор — подсказки редактора мира, а не
 * содержание карты: включить их не значит «сойти» с пресета.
 *
 * Модуль чистый: ни DOM, ни состояния приложения — только описание режимов.
 *
 * Имя `AF.ViewModes` — не `AF.MapView`: `AF.MapView` занят классом холста
 * (`view.js`), и второй такой экспорт молча затирает первый.
 */
(function () {
  const AF = (window.AF = window.AF || {});

  /** Все ключи видимости — те же, что в `MapDoc.visibility`. */
  const KEYS = [
    'land', 'water', 'rivers', 'marshes', 'countries',
    'climate', 'currents', 'oceanFlow', 'ice', 'equator', 'heights', 'contours', 'relief', 'volcanoes', 'submarineVolcanoes', 'reliefMountains', 'symbols', 'labels'
  ];

  /** Ключи, по которым узнаётся режим. */
  const MATCH_KEYS = [
    'land', 'water', 'rivers', 'marshes', 'countries',
    'climate', 'ice', 'heights', 'contours', 'relief', 'reliefMountains', 'symbols', 'labels'
  ];

  /** Сколько своих пресетов хранить и какая длина имени допустима. */
  const MAX_USER = 20;
  const NAME_MAX = 40;
  const GROUP_MAX = 200;

  /** Значения по умолчанию — полный вид, как у новой карты. */
  const BASE = Object.freeze({
    land: true, water: true, rivers: true, marshes: true, countries: true,
    climate: true, currents: false, oceanFlow: false, ice: true, equator: false, heights: false,
    contours: false, relief: false, volcanoes: true, submarineVolcanoes: false, reliefMountains: false, symbols: true, labels: true
  });

  function flags(patch) {
    return Object.freeze(Object.assign({}, BASE, patch));
  }

  /** У встроенных режимов своих скрытых категорий нет — полный набор. */
  const NO_GROUPS = Object.freeze([]);

  /**
   * Порядок важен: `match` берёт первый совпавший режим. Встроенные режимы
   * различаются хотя бы одним «содержательным» ключом, поэтому двойных
   * совпадений среди них нет. Свои пресеты идут после встроенных: если набор
   * случайно совпал со встроенным, честнее показать встроенный.
   */
  const BUILTIN = Object.freeze([
    Object.freeze({
      id: 'physical',
      kind: 'builtin',
      mountains: true,
      hiddenGroups: NO_GROUPS,
      flags: flags({})
    }),
    Object.freeze({
      id: 'political',
      kind: 'builtin',
      mountains: false,
      hiddenGroups: NO_GROUPS,
      // биомы гасим: политическая карта — границы на нейтральной суше
      flags: flags({ climate: false })
    }),
    Object.freeze({
      id: 'biomes',
      kind: 'builtin',
      mountains: false,
      hiddenGroups: NO_GROUPS,
      // чистая карта природы: ни границ, ни символов, ни подписей
      flags: flags({ countries: false, symbols: false, labels: false })
    }),
    Object.freeze({
      id: 'heights',
      kind: 'builtin',
      mountains: true,
      hiddenGroups: NO_GROUPS,
      // рельеф: суша красится высотой, а не биомом. Климат остаётся включён —
      // из него берутся высоты, — но цвет биомов подменяется шкалой высот.
      // Горизонтали — через 250 м: без них шкала читается как градиент, а не
      // как рельеф.
      flags: flags({ heights: true, contours: true, relief: true, countries: false, symbols: false, labels: false })
    }),
    Object.freeze({
      id: 'hydro',
      kind: 'builtin',
      mountains: false,
      hiddenGroups: NO_GROUPS,
      flags: flags({ climate: false, countries: false, symbols: false, labels: false })
    }),
    Object.freeze({
      id: 'land',
      kind: 'builtin',
      mountains: false,
      hiddenGroups: NO_GROUPS,
      // вода прозрачна: виден силуэт суши
      flags: flags({
        water: false, rivers: false, marshes: false, countries: false,
        climate: false, currents: false, ice: false, equator: false,
        symbols: false, labels: false
      })
    })
  ]);

  /** Имя пресета: одна строка, без краёв и лишних пробелов. */
  function cleanName(value) {
    return String(value == null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
  }

  /** Скрытые категории символов: только строки, без повторов. */
  function cleanGroups(list) {
    const out = [];
    if (!Array.isArray(list)) return out;
    const seen = new Set();
    for (const raw of list) {
      if (typeof raw !== 'string') continue;
      const group = raw.slice(0, GROUP_MAX);
      if (!group || seen.has(group)) continue;
      seen.add(group);
      out.push(group);
      if (out.length >= 100) break;
    }
    return out;
  }

  /** Флаги из файла: недостающие — как у полного вида. */
  function cleanVisibility(vis) {
    const out = defaults();
    if (vis && typeof vis === 'object' && !Array.isArray(vis)) {
      for (const key of KEYS) {
        if (vis[key] !== undefined) out[key] = vis[key] !== false;
      }
    }
    return out;
  }

  function sameGroups(a, b) {
    if (a.length !== b.length) return false;
    const left = a.slice().sort();
    const right = b.slice().sort();
    for (let i = 0; i < left.length; i++) if (left[i] !== right[i]) return false;
    return true;
  }

  /** Занят ли id: встроенный режим, «Своя» или служебный пункт списка. */
  function idTaken(id, used) {
    if (used.has(id)) return true;
    if (id === 'custom' || id.indexOf('__') === 0) return true;
    for (const m of BUILTIN) if (m.id === id) return true;
    return false;
  }

  /** Свои пресеты из настроек: битые и лишние отбрасываются. */
  function cleanPresets(list) {
    const out = [];
    if (!Array.isArray(list)) return out;
    const used = new Set();
    for (const raw of list) {
      if (out.length >= MAX_USER) break;
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
      const id = typeof raw.id === 'string' ? raw.id.trim().slice(0, 64) : '';
      const name = cleanName(raw.name);
      if (!id || !name || idTaken(id, used)) continue;
      used.add(id);
      out.push({
        id,
        name,
        visibility: cleanVisibility(raw.visibility),
        hiddenGroups: cleanGroups(raw.hiddenGroups),
        mountains: raw.mountains !== false
      });
    }
    return out;
  }

  function userMode(preset) {
    return {
      id: preset.id,
      kind: 'user',
      name: preset.name,
      flags: preset.visibility,
      mountains: preset.mountains,
      hiddenGroups: preset.hiddenGroups
    };
  }

  /** Все режимы: встроенные, затем свои в порядке списка. */
  function modes(user) {
    const list = Array.isArray(user) ? user : [];
    return list.length ? BUILTIN.concat(list.map(userMode)) : BUILTIN;
  }

  function byId(id, user) {
    for (const m of modes(user)) if (m.id === id) return m;
    return null;
  }

  /** Копия флагов режима: состояние приложения меняется, описание — нет. */
  function flagsOf(id, user) {
    const m = byId(id, user);
    return m ? Object.assign({}, m.flags) : null;
  }

  /** Показывать ли значки гор (`null` — не трогать). */
  function mountainsOn(id, user) {
    const m = byId(id, user);
    return m ? m.mountains : null;
  }

  /** Скрытые категории режима; у встроенных их нет (`null` — не трогать). */
  function hiddenGroupsOf(id, user) {
    const m = byId(id, user);
    return m && m.hiddenGroups ? m.hiddenGroups.slice() : null;
  }

  /** Флаги полного вида — то же, что у режима «Физическая». */
  function defaults() {
    return Object.assign({}, BASE);
  }

  /**
   * Узнать режим по текущему виду: `view = { visibility, mountains,
   * hiddenGroups }` (mountains — `doc.mountains.visible` или `null`).
   * Значки гор участвуют, только если они у карты есть. Скрытые категории
   * входят в вид: у встроенных режимов их нет, поэтому любая скрытая
   * категория делает набор «Своей».
   */
  function match(view, hasMountains, user) {
    const vis = (view && view.visibility) || {};
    const groups = cleanGroups(view && view.hiddenGroups);
    const mtn = view ? view.mountains : null;
    for (const m of modes(user)) {
      let ok = true;
      for (const key of MATCH_KEYS) {
        if ((vis[key] !== false) !== m.flags[key]) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;
      if (hasMountains && mtn != null && ((mtn !== false) !== m.mountains)) continue;
      if (!sameGroups(groups, m.hiddenGroups)) continue;
      return m.id;
    }
    return 'custom';
  }

  /** Снимок текущего вида как свой пресет. `id` придумывает вызывающий. */
  function snapshot(view, name, id) {
    return {
      id: String(id == null ? '' : id),
      name: cleanName(name),
      visibility: cleanVisibility(view && view.visibility),
      hiddenGroups: cleanGroups(view && view.hiddenGroups),
      mountains: !(view && view.mountains === false)
    };
  }

  /**
   * Разобрать сохранённый вид из `settings.json`: `{ mode, visibility,
   * hiddenGroups, presets }`. Неизвестный режим не выбрасывает вид —
   * становится «Своей» с сохранёнными флагами; битое — полный вид.
   */
  function restore(saved) {
    const out = { mode: 'physical', visibility: defaults(), hiddenGroups: [], presets: [] };
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return out;
    const presets = cleanPresets(saved.presets);
    const groups = cleanGroups(saved.hiddenGroups);
    out.presets = presets;
    const named = byId(saved.mode, presets);
    if (named) {
      out.mode = named.id;
      out.visibility = Object.assign({}, named.flags);
      out.hiddenGroups = named.hiddenGroups ? named.hiddenGroups.slice() : groups;
    } else if (typeof saved.mode === 'string' && saved.mode) {
      out.mode = 'custom';
      out.visibility = cleanVisibility(saved.visibility);
      out.hiddenGroups = groups;
    }
    return out;
  }

  AF.ViewModes = {
    KEYS,
    MATCH_KEYS,
    MAX_USER,
    NAME_MAX,
    modes,
    byId,
    flagsOf,
    mountainsOn,
    hiddenGroupsOf,
    defaults,
    match,
    snapshot,
    restore,
    cleanName
  };
})();
