'use strict';

/**
 * Stilus — настройки мыши и жестов.
 *
 * Маленький модуль без DOM: значения по умолчанию, разбор файла и две формулы,
 * которыми пользуется `app.js` (колесо). Формулы здесь, а не в обработчике,
 * чтобы их можно было проверить headless и чтобы «скорость» и «инверсия» не
 * расползались по двум местам.
 *
 * Хранится в `settings.json` (секция `controls`) — как клавиши, это настройка
 * программы, а не карты. Сброс раздела удаляет ключ, и работают значения ниже.
 */
(() => {
  const AF = (window.AF = window.AF || {});

  const DEFAULTS = Object.freeze({
    invertZoom: false,
    zoomSpeed: 1,
    wheelBrush: true,
    brushSpeed: 1,
    rightPan: false
  });

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  function num(value, fallback, min, max) {
    // null, undefined и пустая строка — «поля нет», а не ноль
    if (value == null || value === '') return fallback;
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.round(clamp(n, min, max) * 100) / 100;
  }

  /** Всё, что пришло из файла, приводится к известной форме. */
  function normalize(input) {
    const s = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
    return {
      invertZoom: s.invertZoom === true,
      zoomSpeed: num(s.zoomSpeed, DEFAULTS.zoomSpeed, 0.25, 3),
      // Кисть по умолчанию включена: выключенной её делает только явный false.
      wheelBrush: s.wheelBrush !== false,
      brushSpeed: num(s.brushSpeed, DEFAULTS.brushSpeed, 0.25, 3),
      rightPan: s.rightPan === true
    };
  }

  /** Множитель зума от колеса. deltaY < 0 — колесо от себя. */
  function zoomFactor(deltaY, controls) {
    const c = normalize(controls);
    if (!Number.isFinite(Number(deltaY))) return 1;
    const direction = c.invertZoom ? 1 : -1;
    return Math.exp(direction * Number(deltaY) * 0.0016 * c.zoomSpeed);
  }

  /** Множитель размера кисти от колеса при зажатом Ctrl. */
  function brushFactor(deltaY, controls) {
    const c = normalize(controls);
    if (!Number.isFinite(Number(deltaY))) return 1;
    return Math.exp(-Number(deltaY) * 0.0015 * c.brushSpeed);
  }

  AF.Controls = {
    DEFAULTS,
    normalize,
    zoomFactor,
    brushFactor
  };
})();
