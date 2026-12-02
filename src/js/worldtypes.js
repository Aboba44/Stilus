'use strict';

/**
 * Stilus — свои типы мира.
 *
 * Встроенные типы (`WORLD_TYPES`) задают профиль генератора. Здесь — те же
 * числа, но с именем и в настройках программы: человек сохраняет текущие
 * ползунки как «Свои острова» и выбирает их на стартовом экране.
 *
 * Значения хранятся в тех же единицах, что ползунки (проценты), поэтому
 * состояние меню и файл настроек совпадают без пересчётов. В профиль
 * генератора их переводит `app.js` (`genParams`).
 *
 * Модуль без DOM.
 */
(() => {
  const AF = (window.AF = window.AF || {});

  const MAX = 20;
  const NAME_MAX = 40;

  /** Пределы ползунков стартового экрана. */
  const RANGES = {
    land: [8, 60],
    clusters: [1, 5],
    continents: [2, 8],
    massDecay: [30, 120],
    mainSize: [30, 300],
    islandGain: [0, 300],
    islandShare: [2, 70],
    islandSize: [50, 300],
    islandFragment: [0, 100],
    islandElongation: [0, 100]
  };

  const FIELDS = Object.keys(RANGES);

  function clamp(v, a, b) {
    return v < a ? a : v > b ? b : v;
  }

  function cleanName(value) {
    return String(value == null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
  }

  function cleanValues(input) {
    const s = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
    const out = {};
    for (const key of FIELDS) {
      const [min, max] = RANGES[key];
      const n = Number(s[key]);
      out[key] = Number.isFinite(n) ? Math.round(clamp(n, min, max)) : min;
    }
    return out;
  }

  function idTaken(id, used) {
    if (!id || used.has(id) || id === 'custom') return true;
    return false;
  }

  /** Свои типы из настроек: битые, дубли и лишние отбрасываются. */
  function cleanList(list) {
    const out = [];
    if (!Array.isArray(list)) return out;
    const used = new Set();
    for (const raw of list) {
      if (out.length >= MAX) break;
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
      const id = typeof raw.id === 'string' ? raw.id.trim().slice(0, 64) : '';
      const name = cleanName(raw.name);
      if (!name || idTaken(id, used)) continue;
      used.add(id);
      out.push({ id, name, values: cleanValues(raw.values) });
    }
    return out;
  }

  /** Снимок текущих ползунков как свой тип. `id` придумывает вызывающий. */
  function snapshot(gen, name, id) {
    return {
      id: String(id == null ? '' : id).slice(0, 64),
      name: cleanName(name),
      values: cleanValues(gen)
    };
  }

  AF.WorldTypePresets = {
    MAX,
    NAME_MAX,
    RANGES,
    FIELDS,
    cleanName,
    cleanList,
    snapshot
  };
})();
