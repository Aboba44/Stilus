'use strict';

/**
 * Stilus — режим интерфейса и его масштаб.
 *
 * Два независимых значения:
 *  - `mode`: `full` — все инструменты, `simple` — только рисование и подписи
 *    (высота, плиты, климат и горы спрятаны). Это видимость инструментов, а не
 *    формат данных: карта, слои и история не меняются, режим можно вернуть.
 *  - `scale`: масштаб всей оболочки в процентах (80…150). Меняется зум страницы
 *    Electron, поэтому и текст, и панели, и холст растут вместе.
 *
 * Модуль без DOM: разбор и пределы. Применение — в `app.js` и `main.js`.
 */
(() => {
  const AF = (window.AF = window.AF || {});

  const DEFAULTS = Object.freeze({ mode: 'full', scale: 100 });
  const SCALE_MIN = 80;
  const SCALE_MAX = 150;
  const SCALE_STEP = 5;

  const MODES = ['simple', 'full'];

  function normalize(input) {
    const s = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
    const mode = MODES.includes(s.mode) ? s.mode : DEFAULTS.mode;
    const raw = Number(s.scale);
    const scale = Number.isFinite(raw)
      ? Math.min(SCALE_MAX, Math.max(SCALE_MIN, Math.round(raw / SCALE_STEP) * SCALE_STEP))
      : DEFAULTS.scale;
    return { mode, scale };
  }

  AF.UiMode = {
    DEFAULTS,
    MODES,
    SCALE_MIN,
    SCALE_MAX,
    SCALE_STEP,
    normalize
  };
})();
