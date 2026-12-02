'use strict';

/**
 * Stilus — память инструментов.
 *
 * Кисти, перо границы, ширина реки, плотность болота, размер штампа и умолчания
 * подписей раньше жили только в сессии: после перезапуска всё возвращалось к
 * зашитым числам. Теперь это одна секция `tools` в `settings.json` — такая же
 * настройка программы, как клавиши и мышь.
 *
 * Модуль без DOM: хранит умолчания, разбирает и чистит файл. Применение к
 * состоянию и разметке — в `app.js`, потому что там живут сами инструменты.
 * Значения по умолчанию отсюда же берёт начальное состояние: один источник,
 * а не два списка, которые расходятся.
 */
(() => {
  const AF = (window.AF = window.AF || {});

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  function num(value, fallback, min, max) {
    if (value == null || value === '') return fallback;
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return clamp(n, min, max);
  }

  function int(value, fallback, min, max) {
    return Math.round(num(value, fallback, min, max));
  }

  function bool(value, fallback) {
    return typeof value === 'boolean' ? value : fallback;
  }

  function hexOrNull(value, fallback) {
    if (value == null || value === '') return fallback;
    const s = String(value).trim().toLowerCase();
    return /^#[0-9a-f]{6}$/.test(s) ? s : fallback;
  }

  const DEFAULTS = {
    brush: { size: 120, strength: 0.7, soft: 0.6, rough: 0.5, detail: 3 },
    lake: { size: 180, strength: 0.8, soft: 0.6, rough: 0.5, detail: 4 },
    height: { size: 160, strength: 0.4, soft: 0.6, landOnly: true },
    // Перо границы: ширина в мировых px, дрожание и сглаживание — проценты.
    country: { width: 2, rough: 0, smooth: 60 },
    water: { width: 4, snap: true, physics: false },
    marsh: { density: 55 },
    stamp: { size: 120, jitter: false },
    label: {
      size: 48, font: 'serif', color: null, halo: true, haloColor: null,
      bold: false, italic: false
    },
    coastSnap: true,
    countrySnap: true
  };

  function brushOf(input, fallback, maxSize) {
    const s = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
    return {
      size: Math.round(num(s.size, fallback.size, 10, maxSize) / 2) * 2,
      strength: num(s.strength, fallback.strength, 0, 1),
      soft: num(s.soft, fallback.soft, 0, 1),
      rough: num(s.rough, fallback.rough, 0, 1),
      detail: int(s.detail, fallback.detail, 1, 8)
    };
  }

  /**
   * Разобрать сохранённое. Битое и вышедшее за пределы заменяется умолчанием
   * поля, а не всего раздела: одна испорченная цифра не должна сбрасывать
   * остальные настройки инструментов.
   */
  function normalize(input) {
    const s = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
    const h = s.height && typeof s.height === 'object' ? s.height : {};
    const c = s.country && typeof s.country === 'object' ? s.country : {};
    const w = s.water && typeof s.water === 'object' ? s.water : {};
    const m = s.marsh && typeof s.marsh === 'object' ? s.marsh : {};
    const st = s.stamp && typeof s.stamp === 'object' ? s.stamp : {};
    const l = s.label && typeof s.label === 'object' ? s.label : {};
    return {
      brush: brushOf(s.brush, DEFAULTS.brush, 700),
      lake: brushOf(s.lake, DEFAULTS.lake, 700),
      height: {
        size: Math.round(num(h.size, DEFAULTS.height.size, 10, 600) / 2) * 2,
        strength: num(h.strength, DEFAULTS.height.strength, 0, 1),
        soft: num(h.soft, DEFAULTS.height.soft, 0, 1),
        landOnly: bool(h.landOnly, DEFAULTS.height.landOnly)
      },
      country: {
        // шаг 0.5 px: ползунок толщины границы
        width: Math.round(num(c.width, DEFAULTS.country.width, 1, 12) * 2) / 2,
        rough: int(c.rough, DEFAULTS.country.rough, 0, 100),
        smooth: int(c.smooth, DEFAULTS.country.smooth, 0, 100)
      },
      water: {
        width: int(w.width, DEFAULTS.water.width, 1, 48),
        snap: bool(w.snap, DEFAULTS.water.snap),
        physics: bool(w.physics, DEFAULTS.water.physics)
      },
      marsh: { density: int(m.density, DEFAULTS.marsh.density, 5, 100) },
      stamp: {
        size: Math.round(num(st.size, DEFAULTS.stamp.size, 20, 600) / 2) * 2,
        jitter: bool(st.jitter, DEFAULTS.stamp.jitter)
      },
      label: {
        size: int(l.size, DEFAULTS.label.size, 8, 400),
        font: typeof l.font === 'string' && l.font.trim()
          ? l.font.trim().slice(0, 64)
          : DEFAULTS.label.font,
        color: hexOrNull(l.color, DEFAULTS.label.color),
        halo: bool(l.halo, DEFAULTS.label.halo),
        haloColor: hexOrNull(l.haloColor, DEFAULTS.label.haloColor),
        bold: bool(l.bold, DEFAULTS.label.bold),
        italic: bool(l.italic, DEFAULTS.label.italic)
      },
      coastSnap: bool(s.coastSnap, DEFAULTS.coastSnap),
      countrySnap: bool(s.countrySnap, DEFAULTS.countrySnap)
    };
  }

  /** Копия умолчаний — вызывающий код не должен править общий объект. */
  function defaults() {
    return normalize(null);
  }

  AF.Tools = {
    DEFAULTS,
    normalize,
    defaults
  };
})();
