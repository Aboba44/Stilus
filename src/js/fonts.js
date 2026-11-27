'use strict';

/**
 * Шрифты надписей: встроенные (src/fonts, SIL OFL) и пользовательские
 * (%APPDATA%\Stilus\fonts). Один список на панель и на отрисовку.
 *
 * Пользовательские файлы регистрируются через FontFace: имя семейства
 * генерируется из имени файла, поэтому одинаковые семейства из разных
 * файлов не конфликтуют.
 */
(() => {
  const BUNDLED = [
    { id: 'serif', name: 'PT Serif · антиква', family: 'Stilus PT Serif', kind: 'serif' },
    { id: 'sans', name: 'PT Sans · гротеск', family: 'Stilus PT Sans', kind: 'sans' },
    { id: 'oldstandard', name: 'Old Standard · классика', family: 'Stilus Old Standard', kind: 'serif' },
    { id: 'playfair', name: 'Playfair Display · титульная', family: 'Stilus Playfair', kind: 'display' },
    { id: 'cormorant', name: 'Cormorant · изящная', family: 'Stilus Cormorant', kind: 'serif' },
    { id: 'alegreya', name: 'Alegreya · книжная', family: 'Stilus Alegreya', kind: 'serif' },
    { id: 'yeseva', name: 'Yeseva One · плакатная', family: 'Stilus Yeseva', kind: 'display' },
    { id: 'forum', name: 'Forum · античная', family: 'Stilus Forum', kind: 'display' },
    { id: 'caveat', name: 'Caveat · рукописная', family: 'Stilus Caveat', kind: 'script' },
    { id: 'marck', name: 'Marck Script · перо', family: 'Stilus Marck', kind: 'script' },
    { id: 'podkova', name: 'Podkova · брусковая', family: 'Stilus Podkova', kind: 'slab' }
  ];

  // старые карты хранили не id шрифта, а роль; роли остаются рабочими
  const LEGACY = { script: 'caveat', black: 'yeseva' };

  const FALLBACK = {
    serif: 'Georgia, "Times New Roman", serif',
    sans: '"Segoe UI", Arial, sans-serif',
    display: 'Georgia, "Times New Roman", serif',
    script: '"Segoe Script", "Comic Sans MS", cursive',
    slab: 'Georgia, "Times New Roman", serif',
    user: 'Georgia, "Times New Roman", serif'
  };

  const users = [];
  const faces = new Map();
  let initPromise = null;

  const hash = (text) => {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
  };

  function byId(id) {
    if (typeof id !== 'string') return null;
    const key = LEGACY[id] || id;
    return BUNDLED.find((f) => f.id === key) || users.find((f) => f.id === key) || null;
  }

  /** CSS-стек для canvas: семейство + запасной системный шрифт. */
  function family(id) {
    const font = byId(id);
    if (!font) return '"Stilus PT Serif", Georgia, "Times New Roman", serif';
    return `"${font.family}", ${FALLBACK[font.kind] || 'serif'}`;
  }

  function list() {
    return BUNDLED.concat(users);
  }

  /** Канонический id: старые роли вроде `script` превращаются в `caveat`. */
  function resolveId(id) {
    const font = byId(id);
    return font ? font.id : id;
  }

  function prettify(file) {
    return String(file || '')
      .replace(/\.[^.]+$/, '')
      .replace(/[_-]+/g, ' ')
      .trim() || 'Свой шрифт';
  }

  async function register(item) {
    if (!item || typeof item.file !== 'string') return null;
    if (!window.api || !window.api.readFont) return null;
    const data = await window.api.readFont(item.file);
    if (!data || !data.ok || typeof data.dataUrl !== 'string') return null;
    const name = 'StilusU' + hash(item.file);
    if (faces.has(name)) {
      try { document.fonts.delete(faces.get(name)); } catch { /* уже удалён */ }
      faces.delete(name);
    }
    const face = new FontFace(name, `url("${data.dataUrl}")`);
    await face.load();
    document.fonts.add(face);
    faces.set(name, face);
    return {
      id: 'user:' + item.file,
      name: prettify(item.name || item.file),
      family: name,
      kind: 'user',
      file: item.file,
      custom: true
    };
  }

  /** Перечитать папку пользовательских шрифтов и зарегистрировать их заново. */
  async function refresh() {
    if (!window.api || !window.api.listFonts) return list();
    let items = [];
    try {
      const res = await window.api.listFonts();
      items = (res && res.items) || [];
    } catch {
      items = [];
    }
    for (const face of faces.values()) {
      try { document.fonts.delete(face); } catch { /* уже нет */ }
    }
    faces.clear();
    users.length = 0;
    const loaded = [];
    for (const item of items) {
      try {
        const font = await register(item);
        if (font) loaded.push(font);
      } catch {
        /* битый или неподдерживаемый шрифт пропускаем */
      }
    }
    loaded.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
    users.push(...loaded);
    // размеры текста могли посчитаться запасным шрифтом до загрузки
    if (window.AF && window.AF.clearLabelMetrics) window.AF.clearLabelMetrics();
    return list();
  }

  /** Дождаться загрузки встроенных семейств: иначе первый кадр — фолбэк. */
  async function preloadBundled() {
    if (!document.fonts || !document.fonts.load) return;
    const jobs = [];
    for (const font of BUNDLED) {
      jobs.push(document.fonts.load(`16px "${font.family}"`).catch(() => null));
      jobs.push(document.fonts.load(`700 16px "${font.family}"`).catch(() => null));
    }
    await Promise.all(jobs);
  }

  function init() {
    if (!initPromise) {
      initPromise = (async () => {
        await preloadBundled();
        return refresh();
      })();
    }
    return initPromise;
  }

  function customCount() {
    return users.length;
  }

  window.AF = window.AF || {};
  window.AF.Fonts = { list, byId, family, resolveId, init, refresh, customCount, BUNDLED };
})();
