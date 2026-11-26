'use strict';

/**
 * Atlas Forge — оформление.
 *
 * Здесь живут две независимые вещи:
 *  1. Стиль карты — текстуры суши/воды, цветовые переопределения и атмосфера
 *     (рваный край, зерно, виньетка). Это хранится в файле карты.
 *  2. Тема интерфейса — цвета панелей и текстура меню. Это хранится в
 *     theme.json рядом с настройками приложения.
 *
 * Модуль намеренно не трогает DOM на этапе загрузки: его можно подключать
 * в headless-проверках. DOM нужен только applyUiTheme().
 */
(() => {
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  // ------------------------------------------------------------- стиль карты

  const MAP_STYLE_DEFAULT = {
    textureScale: 512,
    textureStrength: 0.65,
    textureBlend: 'multiply',
    ragged: 0,
    grain: 0,
    vignette: 0
  };

  const TEXTURE_BLENDS = ['multiply', 'mix', 'overlay'];

  function normalizeMapStyle(input) {
    const s = input && typeof input === 'object' ? input : {};
    const num = (v, fallback, a, b) => {
      const n = Number(v);
      return Number.isFinite(n) ? clamp(n, a, b) : fallback;
    };
    return {
      textureScale: Math.round(num(s.textureScale, MAP_STYLE_DEFAULT.textureScale, 64, 2048)),
      textureStrength: num(s.textureStrength, MAP_STYLE_DEFAULT.textureStrength, 0, 1),
      textureBlend: TEXTURE_BLENDS.includes(s.textureBlend) ? s.textureBlend : MAP_STYLE_DEFAULT.textureBlend,
      ragged: Math.round(num(s.ragged, 0, 0, 100)),
      grain: Math.round(num(s.grain, 0, 0, 100)),
      vignette: Math.round(num(s.vignette, 0, 0, 100))
    };
  }

  // ------------------------------------------------------------------ цвета

  function hexToRgb(hex) {
    const v = String(hex || '').replace('#', '').trim();
    const full = v.length === 3 ? v.split('').map((c) => c + c).join('') : v;
    const num = parseInt(full, 16);
    if (!Number.isFinite(num) || full.length !== 6) return [0, 0, 0];
    return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
  }

  function rgbToHex(rgb) {
    return '#' + rgb.map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
  }

  function mixRgb(a, b, t) {
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  }

  function mixHex(a, b, t) {
    return rgbToHex(mixRgb(hexToRgb(a), hexToRgb(b), clamp(t, 0, 1)));
  }

  function hexToRgba(hex, alpha) {
    const c = hexToRgb(hex);
    return `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${clamp(alpha, 0, 1)})`;
  }

  function luminance(hex) {
    const c = hexToRgb(hex).map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }

  const isDark = (hex) => luminance(hex) < 0.45;

  // --------------------------------------------------------------- рваный край

  function hash1(i, seed) {
    let n = Math.imul(i | 0, 374761393) + Math.imul(seed | 0, 668265263);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    n ^= n >>> 16;
    return (n >>> 0) / 4294967296;
  }

  function noise1(x, seed) {
    const i = Math.floor(x);
    const f = x - i;
    const u = f * f * (3 - 2 * f);
    return hash1(i, seed) * (1 - u) + hash1(i + 1, seed) * u;
  }

  /** Максимальный «укус» рваного края в мировых пикселях. */
  function tearAmount(ragged, w, h) {
    const r = clamp(Number(ragged) || 0, 0, 100) / 100;
    if (!r) return 0;
    return r * Math.min(150, Math.min(w, h) * 0.055);
  }

  /** Насколько край врезается внутрь в точке t (0..1 вдоль стороны). */
  function tearInset(t, amount, seed) {
    if (!amount) return 0;
    const n = noise1(t * 6.2, seed) * 0.5 +
      noise1(t * 17.3, seed + 91) * 0.32 +
      noise1(t * 43.7, seed + 173) * 0.18;
    const end = Math.min(1, Math.min(t, 1 - t) * 10);
    return amount * (0.15 + 0.85 * n) * (0.7 + 0.3 * end);
  }

  /** Пиксель вырезан рваным краем? Та же функция, что рисует контур. */
  function isTornOut(x, y, w, h, amount, seed) {
    if (!amount) return false;
    const max = amount * 1.08;
    if (x >= max && x <= w - 1 - max && y >= max && y <= h - 1 - max) return false;
    const tx = clamp((x + 0.5) / Math.max(1, w - 1), 0, 1);
    const ty = clamp((y + 0.5) / Math.max(1, h - 1), 0, 1);
    if (y < tearInset(tx, amount, seed + 11)) return true;
    if (y > h - 1 - tearInset(tx, amount, seed + 37)) return true;
    if (x < tearInset(ty, amount, seed + 53)) return true;
    if (x > w - 1 - tearInset(ty, amount, seed + 23)) return true;
    return false;
  }

  /**
   * Добавить контур листа в текущий путь. expand сдвигает контур наружу:
   * рендер вырезает пиксели ровно по краю, а клип берём на пару пикселей шире,
   * чтобы не срезать только что нарисованную кромку.
   */
  function traceTear(ctx, w, h, amount, seed, expand = 0) {
    if (!amount) {
      ctx.rect(0, 0, w, h);
      return;
    }
    const N = 168;
    const top = (x) => Math.max(0, tearInset(x / Math.max(1, w - 1), amount, seed + 11) - expand);
    const right = (y) => Math.max(0, tearInset(y / Math.max(1, h - 1), amount, seed + 23) - expand);
    const bottom = (x) => Math.max(0, tearInset(x / Math.max(1, w - 1), amount, seed + 37) - expand);
    const left = (y) => Math.max(0, tearInset(y / Math.max(1, h - 1), amount, seed + 53) - expand);

    let first = true;
    const point = (x, y) => {
      if (first) {
        ctx.moveTo(x, y);
        first = false;
      } else {
        ctx.lineTo(x, y);
      }
    };

    for (let i = 0; i <= N; i++) {
      const x = ((w - 1) * i) / N;
      point(x, top(x));
    }
    for (let i = 1; i <= N; i++) {
      const y = ((h - 1) * i) / N;
      point(w - 1 - right(y), y);
    }
    for (let i = 1; i <= N; i++) {
      const x = (w - 1) * (1 - i / N);
      point(x, h - 1 - bottom(x));
    }
    for (let i = 1; i < N; i++) {
      const y = (h - 1) * (1 - i / N);
      point(left(y), y);
    }
    ctx.closePath();
  }

  /** Оставить на canvas только область рваного листа (для экспорта PNG). */
  function applyTearMask(canvas, amount, seed) {
    if (!amount) return canvas;
    const ctx = canvas.getContext('2d');
    ctx.save();
    ctx.globalCompositeOperation = 'destination-in';
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    traceTear(ctx, canvas.width, canvas.height, amount, seed, 0);
    ctx.fill();
    ctx.restore();
    return canvas;
  }

  // --------------------------------------------------------- тема интерфейса

  const UI_PRESETS = [
    {
      id: 'night',
      name: 'Ночь',
      bg: '#0f1217',
      panel: '#171b22',
      panel2: '#1d222b',
      card: '#151920',
      line: '#2a303b',
      text: '#d8dde6',
      textDim: '#8d96a5',
      textFaint: '#646d7c',
      accent: '#d9a441'
    },
    {
      id: 'parchment',
      name: 'Пергамент',
      bg: '#e9e1cf',
      panel: '#f4edde',
      panel2: '#e7dcc4',
      card: '#fbf5e8',
      line: '#cdbfa4',
      text: '#2f2a22',
      textDim: '#6b6252',
      textFaint: '#8e8371',
      accent: '#a8642a'
    },
    {
      id: 'emerald',
      name: 'Изумруд',
      bg: '#0c1513',
      panel: '#12201c',
      panel2: '#182923',
      card: '#0f1a17',
      line: '#264038',
      text: '#d7e6dd',
      textDim: '#8ba99c',
      textFaint: '#5f7d70',
      accent: '#5fbf9f'
    },
    {
      id: 'ink',
      name: 'Тушь',
      bg: '#0d0f12',
      panel: '#15181d',
      panel2: '#1b1f26',
      card: '#12151a',
      line: '#2a2f38',
      text: '#e4e7ec',
      textDim: '#9aa2ae',
      textFaint: '#6b7280',
      accent: '#c9a227'
    }
  ];

  const DEFAULT_UI_THEME = Object.assign({}, UI_PRESETS[0], {
    texture: null,
    textureOpacity: 0.55
  });

  const UI_KEYS = ['bg', 'panel', 'panel2', 'card', 'line', 'text', 'textDim', 'textFaint', 'accent'];
  const HEX_RE = /^#[0-9a-f]{6}$/i;

  function normalizeUiTheme(input) {
    const hasInput = input && typeof input === 'object';
    const src = hasInput ? input : {};
    const theme = Object.assign({}, DEFAULT_UI_THEME);
    for (const key of UI_KEYS) {
      if (typeof src[key] === 'string' && HEX_RE.test(src[key])) theme[key] = src[key].toLowerCase();
    }
    theme.id = typeof src.id === 'string' && src.id ? src.id : (hasInput ? 'custom' : DEFAULT_UI_THEME.id);
    theme.name = typeof src.name === 'string' && src.name ? src.name : (hasInput ? 'Своя' : DEFAULT_UI_THEME.name);
    theme.texture = typeof src.texture === 'string' &&
      src.texture.startsWith('data:image/') &&
      src.texture.length < 4_000_000 ? src.texture : null;
    const opacity = Number(src.textureOpacity);
    theme.textureOpacity = Number.isFinite(opacity) ? clamp(opacity, 0, 1) : DEFAULT_UI_THEME.textureOpacity;
    return theme;
  }

  function themeCss(theme) {
    const t = normalizeUiTheme(theme);
    const dark = isDark(t.bg);
    const accentInk = luminance(t.accent) > 0.32 ? '#1b1408' : '#ffffff';
    const texture = t.texture ? `url("${t.texture}")` : 'none';
    const veilAlpha = 1 - t.textureOpacity * 0.4;
    const veil = t.texture
      ? `linear-gradient(${hexToRgba(t.panel, veilAlpha)}, ${hexToRgba(t.panel, veilAlpha)})`
      : 'none';
    const veilCard = t.texture
      ? `linear-gradient(${hexToRgba(t.card, veilAlpha)}, ${hexToRgba(t.card, veilAlpha)})`
      : 'none';
    const stage1 = mixHex(t.bg, t.panel, 0.55);
    const stage2 = mixHex(t.bg, '#000000', dark ? 0.45 : 0.12);
    return {
      theme: t,
      dark,
      css: {
        '--bg': t.bg,
        '--panel': t.panel,
        '--panel-2': t.panel2,
        '--card': t.card,
        '--line': t.line,
        '--line-soft': mixHex(t.line, t.bg, 0.45),
        '--line-strong': mixHex(t.line, t.text, 0.18),
        '--text': t.text,
        '--text-dim': t.textDim,
        '--text-faint': t.textFaint,
        '--accent': t.accent,
        '--accent-soft': mixHex(t.accent, t.bg, dark ? 0.82 : 0.86),
        '--accent-hover': mixHex(t.accent, dark ? '#ffffff' : '#000000', 0.12),
        '--accent-ink': accentInk,
        '--accent-line': mixHex(t.accent, t.bg, 0.55),
        '--accent-dim': mixHex(t.accent, t.bg, 0.3),
        '--brand': mixHex(t.text, t.accent, 0.3),
        '--hover': mixHex(t.panel2, t.text, dark ? 0.07 : 0.06),
        '--input': mixHex(t.panel2, t.bg, 0.55),
        '--overlay': hexToRgba(t.bg, dark ? 0.82 : 0.72),
        '--overlay-soft': hexToRgba(t.bg, dark ? 0.55 : 0.4),
        '--topbar-1': mixHex(t.panel, dark ? '#ffffff' : '#000000', dark ? 0.04 : 0.02),
        '--topbar-2': mixHex(t.panel, '#000000', dark ? 0.18 : 0.08),
        '--statusbar': mixHex(t.bg, '#000000', dark ? 0.14 : 0.04),
        '--stage': stage2,
        '--stage-1': stage1,
        '--stage-2': stage2,
        '--start-1': mixHex(t.bg, t.panel, 0.8),
        '--start-2': mixHex(t.bg, '#000000', dark ? 0.55 : 0.12),
        '--grid': hexToRgba(t.text, dark ? 0.075 : 0.09),
        '--grid-major': hexToRgba(t.text, dark ? 0.13 : 0.15),
        '--shadow': `0 12px 40px rgba(0, 0, 0, ${dark ? 0.45 : 0.18})`,
        '--ui-texture': texture,
        '--ui-veil': veil,
        '--ui-veil-card': veilCard
      }
    };
  }

  /**
   * Применить тему к документу. Возвращает нормализованную тему, чтобы
   * вызывающий код мог сохранить её и передать цвета сцене.
   */
  function applyUiTheme(theme) {
    const result = themeCss(theme);
    if (typeof document !== 'undefined' && document.documentElement) {
      const root = document.documentElement;
      for (const [key, value] of Object.entries(result.css)) root.style.setProperty(key, value);
      root.style.colorScheme = result.dark ? 'dark' : 'light';
    }
    return result.theme;
  }

  window.AF = window.AF || {};
  window.AF.Appearance = {
    MAP_STYLE_DEFAULT,
    TEXTURE_BLENDS,
    DEFAULT_UI_THEME,
    UI_PRESETS,
    normalizeMapStyle,
    normalizeUiTheme,
    themeCss,
    applyUiTheme,
    hexToRgb,
    rgbToHex,
    mixHex,
    hexToRgba,
    luminance,
    isDark,
    tearAmount,
    tearInset,
    isTornOut,
    traceTear,
    applyTearMask
  };
})();
