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
  const SILHOUETTES = new Set(['equal', 'islands', 'fragmented']);

  /** Пределы ползунков стартового экрана. */
  const RANGES = {
    land: [8, 60],
    clusters: [1, 5],
    continents: [1, 40],
    massDecay: [30, 120],
    mainSize: [30, 300],
    islandGain: [0, 300],
    islandShare: [2, 70],
    islandSize: [50, 300],
    islandFragment: [0, 100],
    islandElongation: [0, 100]
  };

  const FIELDS = Object.keys(RANGES);

  // ── Умолчания всей генерации мира ─────────────────────────────────────
  // Один источник правды: стартовый экран, сброс «Новой карты» и загрузка
  // сохранённых настроек берут числа отсюда. Форма по умолчанию — это тип
  // `clusters` (так на старте выбран именно он), поэтому острова и их форма
  // не расходятся с пресетом. Вода, климат и ширина мира — отдельные
  // умолчания, у типов мира их нет: тип описывает только силуэт.
  const WT = (AF.WorldTypes && AF.WorldTypes.clusters) || {};
  const pct = (v, fallback) => (Number.isFinite(Number(v)) ? Math.round(Number(v) * 100) : fallback);

  const GEN_RANGES = Object.assign({}, RANGES, {
    plates: [3, 32],
    islands: [0, 100],
    islandFragment: [0, 100],
    islandElongation: [0, 100],
    coast: [0, 100],
    rivers: [0, 100],
    lakes: [0, 100],
    shore: [0, 200],
    climateEq: [15, 85],
    climateHeat: [-10, 10],
    climateWet: [40, 180],
    climateBand: [40, 220],
    widthKm: [1000, 1000000]
  });

  const GEN_CHOICES = {
    climatePreset: ['simple', 'realistic'],
    climateQuality: ['economy', 'standard', 'high']
  };

  const GEN_DEFAULTS = {
    type: 'clusters',
    land: WT.land != null ? WT.land : 22,
    clusters: WT.clusters != null ? WT.clusters : 3,
    continents: WT.continents != null ? WT.continents : 5,
    plates: 12,
    islands: 55,
    islandFragment: pct(WT.islandFragment, 55),
    islandElongation: pct(WT.islandElongation, 50),
    coast: 65,
    rivers: 40,
    massDecay: pct(WT.massDecay, 75),
    mainSize: pct(WT.mainSize, 100),
    islandGain: pct(WT.islandGain, 100),
    islandShare: pct(WT.islandShare, 12),
    islandSize: pct(WT.islandSize, 145),
    lakes: 50,
    shore: 34,
    climatePreset: 'simple',
    climateQuality: 'standard',
    climateEq: 50,
    climateHeat: 0,
    climateWet: 100,
    climateBand: 100,
    widthKm: 40000
  };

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

  function totalContinents(params) {
    if (params.continents == null || !Number.isFinite(Number(params.continents))) return null;
    const count = Math.round(Number(params.continents));
    if (params.continentsMode === 'total') return clamp(count, ...RANGES.continents);
    const clusters = clamp(Math.round(Number(params.clusters) || 3), ...RANGES.clusters);
    return clamp(count, 1, 8) * clusters;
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
      const values = cleanValues(raw.values);
      values.continents = totalContinents({ ...raw.values, continentsMode: raw.continentsMode }) ?? values.continents;
      const silhouette = SILHOUETTES.has(raw.silhouette) ? raw.silhouette : undefined;
      out.push({ id, name, values, continentsMode: 'total', ...(silhouette ? { silhouette } : {}) });
    }
    return out;
  }

  /** Снимок текущих ползунков как свой тип. `id` придумывает вызывающий. */
  function snapshot(gen, name, id, silhouette) {
    return {
      id: String(id == null ? '' : id).slice(0, 64),
      name: cleanName(name),
      values: cleanValues(gen),
      continentsMode: 'total',
      ...(SILHOUETTES.has(silhouette) ? { silhouette } : {})
    };
  }

  AF.WorldTypePresets = {
    MAX,
    NAME_MAX,
    RANGES,
    FIELDS,
    GEN_RANGES,
    GEN_CHOICES,
    GEN_DEFAULTS,
    totalContinents,
    cleanName,
    cleanList,
    snapshot
  };
})();
