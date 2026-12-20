'use strict';

// Новые версии проверяются рядом с контрольными полями v1–4 в seasons.js.
const assert = require('node:assert/strict');
global.window = { AF: {} };
for (const name of ['mapdoc', 'climate', 'ocean-flow']) require('../../src/js/' + name);
const { Climate: C } = window.AF;
const gw = 200, gh = 121, n = gw * gh;
const at = (x, y) => y * gw + x;
const close = (a, b, tolerance = 1e-5) => assert(Math.abs(a - b) <= tolerance, a + ' ≠ ' + b);
const land = Uint8Array.from({ length: n }, (_, i) => Number(i % gw >= 40 && i % gw < 160));
function build(params = {}, ridge = false) {
  const elev = Float32Array.from(land, (v, i) => v * (ridge
    ? 0.08 + 1.18 * Math.exp(-(((i % gw - 72) / 3) ** 2)) : 0.08));
  return C.build({ gw, gh, cell: 2, land, elev, seed: 771,
    params: { v: C.VERSION, seasonVersion: C.SEASON_VERSION, tilt: 23.5, ...params } });
}

assert.equal(C.altitudeOf(1.5, 4), 3200);
assert.equal(C.altitudeOf(1.5, C.VERSION), C.HIGH_ALT);
assert.equal(C.altitudeOf(1, C.VERSION), C.MAX_ALT);
const basic = build();
assert.equal(basic.settings.preset, 'simple');
assert.equal(basic.settings.quality, 'standard');

// Одинаковая пустыня с двумя озёрами и рекой. Вода меняет локальный
// биом на низком берегу, без обратной записи в климат и расход реки.
{
  const coast = land.slice(), B = C.BIOME;
  const lake = at(93, 55), salt = at(130, 55);
  coast[lake] = coast[salt] = 0;
  const cl = C.build({ gw, gh, cell: 2, land: coast, elev: new Float32Array(n),
    params: { v: C.VERSION, seasonVersion: C.SEASON_VERSION } });
  cl.biome.fill(B.DESERT);
  cl.alt[lake + 1] = 180;
  const doc = new window.AF.MapDoc(2 * gw, 2 * gh, window.AF.PRESETS[0]);
  doc.setClimate(cl);
  const river = { pts: [[121, 65], [121, 159]], order: 3, mouth: { type: 'sea' },
    monthlyFlow: Array(12).fill(100 / 12) };
  const hydro = { cell: 2, gw, gh, salt: [salt], rivers: [river] };
  doc.setHydro(hydro);
  const read = (x, y) => doc.atlasBiomeAt(2 * x + 1, 2 * y + 1);
  assert.equal(read(92,55), B.WOODLAND, 'Низкий берег пресного озера');
  assert.equal(read(94,55), B.DESERT, 'Высокий берег');
  assert.equal(read(129,55), B.DESERT, 'Солёное озеро');
  assert.equal(read(40,55), B.DESERT, 'Морской берег');
  assert.equal(read(61,55), B.WOODLAND, 'Низкая пойма');
  assert.equal(read(65,55), B.DESERT, 'Вдали от русла');
  assert.equal(cl.biome[at(61,55)], B.DESERT);
  doc.biomePaint.set(Math.floor(111 / 4) * Math.ceil(doc.w / 4) + Math.floor(123 / 4), B.TAIGA);
  assert.equal(read(61,55), B.TAIGA);
  doc.biomePaint.clear();
  doc.generatedBiomes = new Uint32Array(n);
  doc.generatedBiomes[at(61,55)] = 101;
  assert.equal(read(61,55), 101);
  doc.generatedBiomes = null;
  for (const water of [{ mouth: { type: 'basin' } }, { monthlyFlow: [100, ...Array(11).fill(0)] }]) {
    doc.setHydro({ ...hydro, rivers: [{ ...river, ...water }] });
    assert.equal(read(61,55), B.DESERT);
  }
  doc.setHydro(hydro);
  doc.setClimate({ ...cl, version: 4 });
  assert.equal(read(61,55), B.DESERT, 'Сохраняем вид прежних версий');
}
// Контрольные точки от экватора до льда, включая оба склона.
function annualBudget(cl, indices = [at(1, 1), at(39, 20), at(40, 47), at(69, 27), at(72, 27),
  at(76, 27), at(102, 60), at(40, 87), at(125, 111)]) {
  const { land } = cl;
  const runoff = C.localRunoff(cl);
  for (const i of indices) {
    let heat = 0, water = 0, flow = 0;
    for (let m = 0; m < 12; m++) {
      heat += C.seasonalValue(cl, i, land[i] ? 'temp' : 'sst', m);
      const rain = C.seasonalValue(cl, i, 'precip', m);
      assert(rain >= 0);
      water += rain;
      if (!land[i]) {
        assert(C.upwellingAt(cl, i, m) >= 0);
        continue;
      }
      const soil = C.seasonalValue(cl, i, 'soil', m);
      assert(soil >= 0 && soil <= 100);
      assert(C.seasonalValue(cl, i, 'snow', m) >= 0);
      flow += runoff[i * 12 + m] / 10;
    }
    close(heat / 12, land[i] ? cl.temp[i] : cl.sst[i]);
    close(water, cl.precip[i]);
    assert(flow <= water + 0.61); // Округление 12 месяцев до 0,1 мм.
  }
}

// Узкие карты, замкнутое озеро и вода без единой общей грани.
function extremes() {
  const cases = [[1, 1, () => 1], [1, 1, () => 0], [1, 15, i => i % 3 === 1],
    [18, 1, i => i % 3 === 0], [2, 33, i => i % 4 === 1], [17, 15, () => 0],
    [17, 15, () => 1], [17, 15, i => i !== 127], [17, 15, i => i % 2]];
  for (const [gw, gh, mask] of cases) {
    const land = Uint8Array.from({ length: gw * gh }, (_, i) => mask(i));
    const elev = Float32Array.from(land, (v, i) => v * (i % 7) / 4);
    for (const preset of ['simple', 'realistic']) for (const tilt of [0, 90]) {
      const opts = { gw, gh, cell: 2, land, elev, seed: 19, params: {
        v: C.VERSION, preset, tilt, equator: tilt ? 0.1 : 0.9, band: tilt ? 0.4 : 2.5,
        wet: tilt ? 1.8 : 0.4, heat: tilt ? 10 : -10, seasonVersion: C.SEASON_VERSION
      } };
      const cl = C.build(opts);
      for (const field of [cl.temp, cl.precip, cl.alt, cl.sst, cl.ocean?.east, cl.ocean?.south]) {
        if (field) assert(field.every(Number.isFinite), 'Нечисловое поле ' + [gw, gh, preset, tilt]);
      }
      annualBudget(cl, land.keys());
      if (cl.ocean) {
        const source = Float32Array.from(land, (v, i) => v ? 0 : i % 7);
        const heat = window.AF.OceanFlow.transportHeat(cl.ocean, source, 300, 1);
        assert(heat.every((v, i) => land[i] ? v === 0 : v >= 0 && v <= 6));
        const sum = values => values.reduce((a, v) => a + v, 0);
        close(sum(heat), sum(source), 0.0001);
      }
      const annual = C.build({ ...opts, annualOnly: true });
      const again = C.build(C.rebuildInputs(annual));
      assert.equal(again.seasons, null);
      for (const key of ['temp', 'precip', 'biome', 'sst']) assert.deepEqual(again[key], annual[key]);
    }
  }
}
extremes();

function storage() {
  const gw = 9, gh = 5, n = gw * gh, flat = 2 * gw + 1, peak = flat + 3, hollow = flat + 6;
  const alt = new Float32Array(n).fill(400);
  alt[peak + 1] = 0;
  for (const d of [-gw, -1, 1, gw]) alt[hollow + d] = 800;
  // Одинаковая высота самого участка, температура и месячные осадки.
  const cl = { gw, gh, alt, land: new Uint8Array(n).fill(1), equator: 0.5, band: 1,
    temp: new Float32Array(n).fill(24), precip: new Float32Array(n).fill(1450),
    air: { inland: new Uint8Array(n), rainSwing: new Int8Array(n).fill(74) },
    settings: { preset: 'realistic', widthKm: 180 } };
  const s = C.buildSeasons(cl, 23.5, 5);
  const { capacity, dryMonths } = s.soil;
  assert.equal(capacity[flat], 150);
  assert(capacity[peak] < capacity[flat] && capacity[hollow] > capacity[flat]);
  assert(dryMonths[peak] > dryMonths[hollow]);
  const flow = C.localRunoff({ ...cl, seasons: s });
  const sum = i => flow.subarray(i * 12, (i + 1) * 12).reduce((a, b) => a + b) / 10;
  assert(sum(peak) > sum(hollow));
  console.log('Склон, равнина и впадина', [peak, flat, hollow].map(i =>
    [capacity[i], dryMonths[i], sum(i)]));
}
storage();

// Годовые средние совпадают. Различается только зима, вегетационный
// период, запас снега или число засушливых месяцев.
const B = C.BIOME;
const zone = (conditions = {}, rain = 1150, mean = 9, alt = 0) =>
  C.seasonalBiome(mean, rain, alt, { cold: 1, warm: 17, growing: 5, snowMonths: 1, dryMonths: 0, ...conditions });
assert.equal(zone(), B.FOREST);
assert.equal(zone({ cold: -12, warm: 30 }), B.TAIGA);
assert.equal(zone({ cold: -4, growing: 5 }), B.FOREST);
assert.equal(zone({ cold: -4, growing: 3 }), B.TAIGA);
assert.equal(zone({ growing: 0, snowMonths: 12 }), B.GLACIER);
assert.equal(zone({ dryMonths: 4 }), B.WOODLAND);
assert.equal(zone({ dryMonths: 7 }), B.STEPPE);
assert.equal(zone({ dryMonths: 10 }, 65, 19, 1600), B.DESERT);
assert.equal(zone({}, 1300, 19, 1600), B.MONTANE, 'Старый горный пояс v5');
// Одна высота, разные условия на склонах в v6. Влажность в сотых долях осадков / ПЭТ.
assert.equal(zone({ humidity: 110 }, 1300, 19, 1600), B.FOREST);
assert.equal(zone({ humidity: 15, dryMonths: 9 }, 130, 19, 1600), B.DESERT);
assert.equal(zone({ humidity: 78, cold: -14 }, 330, 2, 1600), B.TAIGA);
assert.equal(zone({ humidity: 90, growing: 1 }, 550, 1, 2300), B.ALPINE);
assert.equal(zone({ humidity: 90 }, 550, 9, 2300), B.FOREST);
assert.equal(zone({ humidity: 49 }, 550, 9, 2300), B.STEPPE);
assert.equal(zone({ humidity: 90, dryMonths: 4 }, 550, 9, 2300), B.WOODLAND);

for (const quality of ['economy', 'standard', 'high']) {
  const params = { preset: 'realistic', quality };
  const flat = build(params), ridge = build(params, true);
  const simple = build({ preset: 'simple', quality }, true);
  const first = C.rebuildInputs(flat);
  const second = C.rebuildInputs(ridge, first);
  assert.equal(second.land, first.land);
  assert.equal(second.oceanLinks, first.oceanLinks);
  assert.notEqual(second.altMeters, first.altMeters);
  assert.deepEqual(C.build(second).temp, ridge.temp);
  const next = C.rebuildInputs(simple, second);
  assert.equal(next.altMeters, second.altMeters);
  assert.equal(next.params.preset, 'simple');
  assert.equal(C.build(next).settings.preset, 'simple');
  for (const cl of [simple, ridge]) {
    assert(cl.seasons.soil.humidity instanceof Uint8Array);
    assert(!cl.biome.includes(B.MONTANE), 'Высота заменила растительность горным поясом');
    const fromHistory = C.build(C.rebuildInputs(cl));
    for (const key of ['alt', 'sst', 'temp', 'precip', 'wind', 'biome', 'ocean', 'seasons']) {
      assert.deepEqual(fromHistory[key], cl[key], 'Снимок истории не восстановил ' + key);
    }
  }
  assert.equal(simple.seasons.soil.capacity, undefined);
  assert.equal(simple.ocean.swing, undefined);
  annualBudget(simple);
  annualBudget(ridge);
  const ocean = flat.ocean;
  assert(ocean.upwelling[at(39, 47)] > 0 && ocean.upwelling[at(39, 73)] > 0);
  assert.equal(ocean.upwelling[at(1, 47)], 0);
  assert(ocean.thermal.some(v => v !== 0));
  assert(flat.seasons.thermal.some(v => v !== 0), 'Сезонное тепло не достигло суши');
  for (const i of [at(40, 47), at(40, 73), at(72, 27), at(69, 27)]) {
    const temps = Array.from({ length: 12 }, (_, m) => C.seasonalValue(ridge, i, 'temp', m));
    const c = C.biomeConditions(ridge, i);
    close(c.cold, Math.min(...temps));
    close(c.warm, Math.max(...temps));
    close(C.seasonalValue(ridge, i, 'coldRain') + C.seasonalValue(ridge, i, 'warmRain'), ridge.precip[i]);
    close((C.coastalEffect(ridge, i, 0).delta + C.coastalEffect(ridge, i, 6).delta) / 2,
      C.coastalEffect(ridge, i).delta);
    assert.equal(ridge.biome[i], C.seasonalBiome(ridge.temp[i], ridge.precip[i], ridge.alt[i], c));
  }
  for (const field of [ocean, ocean.swing]) {
    for (let i = 0; i < n; i++) {
      const west = i % gw ? field.east[i - 1] : 0, north = i >= gw ? field.south[i - gw] : 0;
      close(field.east[i] + field.south[i], west + north);
      if (!(ocean.links[i] & 1)) assert.equal(field.east[i], 0);
      if (!(ocean.links[i] & 2)) assert.equal(field.south[i], 0);
    }
  }
  const impulse = new Float32Array(n);
  impulse[at(22, 47)] = 10;
  // Повторное использование временных полей между месяцами не должно
  // менять ни новый результат, ни уже отданное январское поле.
  const work = {};
  const january = window.AF.OceanFlow.transportHeat(ocean, impulse, 6, -1, work);
  const januaryCopy = january.slice();
  for (const phase of [-1, 0, 1]) {
    const heat = window.AF.OceanFlow.transportHeat(ocean, impulse, 6, phase);
    assert.deepEqual(window.AF.OceanFlow.transportHeat(ocean, impulse, 6, phase, work), heat);
    close(heat.reduce((sum, v) => sum + v, 0), 10);
    assert(heat.every((v, i) => i % gw < 40 || v === 0));
    // Даже при переносе через сотни клеток за шаг локальная невязка
    // не должна нагревать воду сильнее самого горячего источника.
    const large = window.AF.OceanFlow.transportHeat(ocean, impulse, 900, phase);
    assert.deepEqual(window.AF.OceanFlow.transportHeat(ocean, impulse, 900, phase, work), large);
    close(large.reduce((sum, v) => sum + v, 0), 10);
    assert(large.every((v, i) => v >= 0 && v <= 10 && (i % gw < 40 || v === 0)));
  }
  assert.deepEqual(january, januaryCopy);
  const north = at(40, 47), south = at(40, 73), slope = at(69, 27);
  assert(ridge.alt[at(72, 27)] > 4000);
  assert(C.windAt(flat, north, 0).x < 0 && C.windAt(flat, north, 6).x > 0);
  assert(C.windAt(flat, south, 0).x > 0 && C.windAt(flat, south, 6).x < 0);
  assert(C.windAt(ridge, slope).x < C.windAt(flat, slope).x);
  close(C.windAt(ridge, slope).y, C.windAt(flat, slope).y);
  for (const i of [north, south, slope]) {
    const sum = { x: 0, y: 0 };
    for (let m = 0; m < 12; m++) {
      const v = C.windAt(ridge, i, m);
      sum.x += v.x;
      sum.y += v.y;
    }
    close(sum.x / 12, C.windAt(ridge, i).x);
    close(sum.y / 12, C.windAt(ridge, i).y);
  }
  const neutral = C.withSeasonTilt(flat, 0, C.SEASON_VERSION);
  assert.deepEqual(C.windAt(neutral, north, 0), C.windAt(neutral, north, 6));
  assert(!neutral.ocean.swing && !neutral.ocean.thermal);
  assert(neutral.seasons.rainSwing.every(v => v === 0));
  const direct = build({ ...params, tilt: 0 });
  for (const key of ['temp', 'biome', 'precip', 'sst', 'seasons']) {
    assert.deepEqual(neutral[key], direct[key], 'Повторная сборка при нулевом наклоне ' + key);
  }
  const restored = C.withSeasonTilt(neutral, 23.5);
  for (const key of ['temp', 'biome', 'precip', 'sst', 'seasons']) {
    assert.deepEqual(restored[key], flat[key], 'Возврат наклона ' + key);
  }
  console.log(quality, 'ветер в январе и июле', C.windAt(flat, north, 0), C.windAt(flat, north, 6));
}
