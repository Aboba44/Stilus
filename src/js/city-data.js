'use strict';

// Одна схема для .wmap, восстановления и index.json. Проверяем до записи,
// чтобы ошибка в черновике не сделала весь проект нечитаемым.
(() => {
  const browser = typeof window !== 'undefined';
  const details = browser ? window.AF.CityDetails : require('./city-details');
  const cityWalls = browser ? window.AF.CityWalls : require('./city-walls');
  const network = browser ? window.AF.CityNetwork : require('./city-network');
  const quarters = browser ? window.AF.CityQuarters : require('./city-quarters');
  const layouts = ['market', 'road', 'grid', 'radial', 'old-town', 'coastal', 'terraced', 'multi-centre'];

  function readCities(raw) {
    if (raw == null) return [];
    const ids = new Set();
    const valid = Array.isArray(raw) && raw.every(city => {
      if (!city || typeof city.id !== 'string' || !city.id || ids.has(city.id) ||
          !Number.isFinite(city.x) || !Number.isFinite(city.y) ||
          !Number.isFinite(city.size) || city.size <= 0 || !Number.isInteger(city.seed) ||
          !layouts.includes(city.form)) return false;
      ids.add(city.id);
      const plan = city.plan;
      if (!plan || !Number.isFinite(plan.extent) || plan.extent <= 0 || (!plan.footprint?.length &&
          !(plan.manual === true && (plan.houses?.length || plan.objects?.length)))) return false;
      if (plan.network !== undefined && !network.valid(plan.network, plan.extent)) return false;
      if (!quarters.valid(plan.town, plan.extent)) return false;
      if (plan.houseLocks !== undefined && (!Array.isArray(plan.houseLocks) ||
          plan.houseLocks.length !== plan.houses?.length || !plan.houseLocks.every(v => typeof v === 'boolean'))) return false;
      if (!details.valid(plan) || !cityWalls.valid(plan.walls, plan.extent)) return false;
      if (plan.houseAssets != null && (!Array.isArray(plan.houseAssets) ||
          plan.houseAssets.length !== plan.houses?.length ||
          !plan.houseAssets.every(rel => rel === null || (typeof rel === 'string' && rel.length > 0)))) return false;
      if (plan.hall != null && (!Array.isArray(plan.hall) || !plan.hall.every(r=>r?.length===8))) return false;
      if (city.density !== undefined && (!Number.isInteger(city.density) || city.density < 0 || city.density > 100)) return false;
      return [plan.footprint, plan.blocks, plan.square, plan.houses ?? [], plan.yards ?? [], plan.hall ?? [], plan.reservedLots ?? []].every(rings => Array.isArray(rings) &&
        rings.every(ring => Array.isArray(ring) && ring.length >= 6 && ring.length % 2 === 0 &&
          ring.every(v => Number.isFinite(v) && v >= 0 && v <= plan.extent)));
    });
    if (!valid) {
      const msg = 'Повреждены данные города.';
      throw new Error(browser && window.AF.I18n ? window.AF.I18n.t(msg) : msg);
    }
    return raw;
  }

  const data = { readCities, layouts };
  if (browser) window.AF.CityData = data;
  else module.exports = data;
})();
