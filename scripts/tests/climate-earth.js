'use strict';

// Сравнение с Землёй. Подготовка файла и ограничения описаны в docs/CLIMATE-REFERENCE.md.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createInterface } = require('node:readline');
global.window = { AF: {} };
require('../../src/js/climate');
require('../../src/js/ocean-flow');
const { Climate } = window.AF;

// JMA ClimatView, колонка Normal, 15.12.2026. null означает пропуск.
// Номер, станция, широта, долгота, метры, T янв/июл, осадки янв/июл/год.
const stations = [
  ['03980', 'Малин-Хед', 55.37, -7.33, 20, 6.1, 14.4, 118.4, 85.8, 1139.5],
  ['71902', 'Нейн', 56.55, -61.68, 6, -17.1, 10.4, null, null, null],
  ['01317', 'Берген', 60.37, 5.33, 12, 2.6, 15.5, 253, 159.4, 2488.8],
  ['84628', 'Лима', -12.02, -77.12, 12, 22.8, 17.3, 0.1, 0.1, 2.1],
  ['85442', 'Антофагаста', -23.45, -70.43, 113, 20.2, 13.6, 0, 0.5, 4],
  ['83229', 'Салвадор', -13.02, -38.52, 52, 26.9, 23.7, 79.9, 192.9, 1843.7],
  ['85799', 'Пуэрто-Монт', -41.43, -73.08, 84, 14.5, 6.3, 68.1, 178.6, 1533],
  ['87765', 'Барилоче', -41.15, -71.17, 845, 15.3, 2.1, 24.5, 127.8, 822.1],
  ['55591', 'Лхаса', 29.67, 91.13, 3650, -0.1, 16.6, 0.9, 140.6, 463.8],
  ['44454', 'Катманду', 27.70, 85.37, 1337, 10.8, 24.3, null, null, null],
  ['43057', 'Мумбаи, Колаба', 18.90, 72.82, 9, 24.9, 27.7, 0.6, 790.5, 2250.7],
  ['82331', 'Манаус', -3.13, -60.02, 72, 26.8, 27.5, 306.6, 72.8, 2381.2],
  ['60680', 'Таманрассет', 22.80, 5.43, 1362, 12.8, 30.1, 1.1, 7.5, 56.2],
  ['16716', 'Афины', 37.73, 23.73, 28, 10.1, 28.9, 52.2, 9.4, 375.9],
  ['47590', 'Сендай', 38.25, 140.88, 38, 2, 22.9, 42.3, 178.4, 1276.9],
  ['47827', 'Кагосима', 31.55, 130.53, 3, 8.7, 28.1, 78.3, 365.1, 2434.7]
];

const gw = 1080, gh = 540;
async function readRelief(file, version) {
  const land = new Uint8Array(gw * gh), elev = new Float32Array(gw * gh);
  const depth = version >= 5 && !process.argv.includes('--no-depth') ? new Uint16Array(gw * gh) : null;
  let row = 0;
  const input = fs.createReadStream(file, 'utf8');
  for await (const line of createInterface({ input, crlfDelay: Infinity })) {
    row++;
    if (row === 1) { assert.equal(line, 'latitude,longitude,altitude'); continue; }
    if (row === 2) { assert.equal(line, 'degrees_north,degrees_east,m'); continue; }
    // ERDDAP выдаёт строки с юга на север. Проверяем сетку и порядок,
    // чтобы пропуск строки не смещал остаток материка.
    const x = (row - 3) % gw, y = gh - 1 - Math.floor((row - 3) / gw);
    const parts = line.split(',');
    const [lat, lon, meters] = parts.map(Number);
    if (parts.length !== 3 || !parts[2].trim() || !Number.isInteger(meters) ||
        !(Math.abs(lat - (90 - (y + 0.5) / 3)) < 1e-6 && Math.abs(lon - ((x + 0.5) / 3 - 180)) < 1e-6)) {
      throw Error('Неверные данные ETOPO1 в строке ' + row);
    }
    const i = y * gw + x;
    if (meters <= 0) {
      if (depth) depth[i] = Math.max(1, -meters);
      continue;
    }
    land[i] = 1;
    const cap = version >= 5 ? Climate.HIGH_ALT : Climate.MAX_ALT;
    elev[i] = Climate.ALT_BASE + (1 - Climate.ALT_BASE) * Math.cbrt(Math.min(meters, cap) / Climate.MAX_ALT);
  }
  assert.equal(row, gw * gh + 2, 'Ожидалась полная сетка ETOPO1 1080×540');
  return { land, elev, depth };
}

function nearestLand(land, lat, lon) {
  let index = -1, km = Infinity;
  const cos = Math.cos(lat * Math.PI / 180);
  for (let y = 0; y < gh; y++) {
    const dy = 90 - (y + 0.5) / 3 - lat;
    if (Math.abs(dy) > 1) continue;
    for (let x = 0; x < gw; x++) {
      const i = y * gw + x;
      if (!land[i]) continue;
      const d = 111 * Math.hypot(dy, ((x + 0.5) / 3 - 180 - lon) * cos);
      if (d < km) { km = d; index = i; }
    }
  }
  assert(km <= 100, 'В радиусе 100 км нет суши у станции ' + lat + ', ' + lon);
  return { i: index, km: Math.round(km) };
}

// По одному полю OPeNDAP DAP2. В OISST время в днях, в UDel в часах.
// Проверяем имя набора, размеры, январь и порядок обеих осей.
function readMonthlyGrid(file, name) {
  const ocean = name === 'sst', h = ocean ? 180 : 360, w = 2 * h;
  const dataset = ocean ? 'sst.ltm.1991-2020.nc' : name + '.mon.v501.ltm.1981-2010.nc';
  const raw = fs.readFileSync(file), mark = Buffer.from('Data:\n');
  let pos = raw.indexOf(mark);
  assert(pos > 0 && pos < 4096 && raw.subarray(0, pos).toString().includes(dataset + ';'),
    'Нужен ответ NOAA PSL ' + dataset + '.dods?' + name);
  pos += mark.length;
  function array(size, bytes = 4) {
    assert.equal(raw.readUInt32BE(pos), size);
    assert.equal(raw.readUInt32BE(pos + 4), size);
    pos += 8;
    const values = bytes === 4 ? new Float32Array(size) : new Float64Array(size);
    for (let i = 0; i < size; i++, pos += bytes) {
      values[i] = bytes === 4 ? raw.readFloatBE(pos) : raw.readDoubleBE(pos);
    }
    return values;
  }
  const data = array(12 * h * w);
  const months = array(12, 8), lat = array(h), lon = array(w);
  assert.equal(pos, raw.length);
  const days = [0,31,59,90,120,151,181,212,243,273,304,334];
  assert(months.every((m, i) => m === (ocean ? -657073 + days[i] : -16646328 + days[i] * 24)));
  const step = 180 / h;
  assert(lat.every((v, i) => v === 90 - step * (i + 0.5)) && lon.every((v, i) => v === step * (i + 0.5)));
  return data;
}

// Расстояние от центра ячейки 1° до ближайшей точки океана ETOPO1
// по сфере. Озёра не считаются океаном. Долгота переходит через 180°.
function nearOcean(ocean, x, y, km) {
  const step = Math.PI / gh, radius = km / 6371, threshold = Math.cos(radius);
  const lon = x * 3 + 1, row = y * 3 + 1, lat = Math.PI / 2 - (row + 0.5) * step;
  const rows = Math.floor(radius / step);
  for (let j = Math.max(0, row - rows); j <= Math.min(gh - 1, row + rows); j++) {
    const other = Math.PI / 2 - (j + 0.5) * step;
    const limit = (threshold - Math.sin(lat) * Math.sin(other)) / (Math.cos(lat) * Math.cos(other));
    const cols = Math.floor(Math.acos(Math.max(-1, Math.min(1, limit))) / step);
    for (let dx = -cols; dx <= cols; dx++) {
      if (ocean.kind[j * gw + (lon + dx + gw) % gw] === window.AF.OceanFlow.OCEAN) return true;
    }
  }
  return false;
}

// Контроль на данных, которые не участвовали в подборе параметров.
// Сравниваем на общей сетке 1°, пропуски и воду в средние не включаем.
function compareLand(cl, air, precip, control) {
  const latitudeBands = [20, 40, 60, 70, 90].map(limit =>
    ({ limit, weight: 0, cells: 0, normal: 0, model: 0 }));
  const rad = Math.PI / 180, skip = Math.cos(300 / 6371);
  const bands = ['до 200 км', '200–1000 км', 'далее 1000 км'].map(band =>
    ({ band, weight: 0, cells: 0, temp: 0, rain: 0, biome: 0, annualMAE: 0, controlMAE: 0 }));
  let cells = 0, excluded = 0, total = 0, tErr = 0, pErr = 0, annualErr = 0;
  let temperatureBias = 0, rainBias = 0, observed = 0, model = 0;
  for (let y = 0; y < 180; y++) {
    const lat = (89.5 - y) * rad, w = Math.cos(lat);
    for (let x = 0; x < 360; x++) {
      const mask = [], refs = [];
      for (let dy = 0; dy < 3; dy++) for (let dx = 0; dx < 3; dx++) {
        const i = (3 * y + dy) * gw + x * 3 + dx;
        if (cl.land[i]) mask.push(i);
      }
      if (mask.length < 5) continue;
      for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
        const i = (2 * y + dy) * 720 + (2 * x + dx + 360) % 720;
        let m = 0;
        for (; m < 12; m++) {
          const k = i + m * 360 * 720;
          if (!(air[k] >= -90 && air[k] <= 50 && precip[k] >= 0 && precip[k] <= 1200)) break;
        }
        if (m === 12) refs.push(i);
      }
      if (refs.length < 3) continue;
      // Отсекаем окрестности всех 16 контрольных станций по дуге сферы.
      if (stations.some(([, , a, b]) => Math.sin(lat) * Math.sin(a * rad) +
          w * Math.cos(a * rad) * Math.cos((x - 179.5 - b) * rad) >= skip)) {
        excluded++;
        continue;
      }
      cells++;
      total += w;
      const zone = control && bands[nearOcean(cl.ocean, x, y, 200) ? 0 : nearOcean(cl.ocean, x, y, 1000) ? 1 : 2];
      let annual = 0, normal = 0;
      for (let m = 0; m < 12; m++) {
        let refT = 0, refP = 0, t = 0, p = 0;
        for (const i of refs) {
          const k = i + m * 360 * 720;
          refT += air[k] / refs.length;
          refP += 10 * precip[k] / refs.length; // UDel хранит месячные суммы в сантиметрах.
        }
        for (const i of mask) {
          const value = Climate.seasonalValue(cl, i, 'temp', m);
          t += value / mask.length;
          p += Climate.seasonalValue(cl, i, 'precip', m) / mask.length;
          if (zone) zone.temp += w * Math.abs(value - Climate.seasonalValue(control, i, 'temp', m)) / (12 * mask.length);
        }
        assert(Number.isFinite(t) && p >= 0 && Number.isFinite(p));
        tErr += w * Math.abs(t - refT) / 12;
        pErr += w * Math.abs(p - refP) / 12;
        temperatureBias += w * (t - refT) / 12;
        annual += p - refP;
        normal += refP;
        observed += w * refP;
        model += w * p;
      }
      annualErr += w * Math.abs(annual);
      const belt = latitudeBands.find(b => Math.abs(89.5 - y) < b.limit);
      belt.weight += w;
      belt.cells++;
      belt.normal += w * normal;
      belt.model += w * (normal + annual);
      rainBias += w * annual;
      if (zone) {
        zone.weight += w;
        zone.cells++;
        let rain = 0;
        for (const i of mask) {
          zone.biome += w * (cl.biome[i] !== control.biome[i]) / mask.length;
          zone.rain += w * Math.abs(cl.precip[i] - control.precip[i]) / mask.length;
          rain += control.precip[i] / mask.length;
        }
        zone.annualMAE += w * Math.abs(annual);
        zone.controlMAE += w * Math.abs(rain - normal);
      }
    }
  }
  assert(cells > 10000 && excluded > 0, 'Недостаточное покрытие суши');
  const avg = v => +(v / total).toFixed(2);
  console.log('UDel 1981–2010', { cells, excluded, monthlyTemperatureMAE: avg(tErr),
    monthlyRainMAE: avg(pErr), annualRainMAE: avg(annualErr), temperatureBias: avg(temperatureBias),
    annualRainBias: avg(rainBias), observedAnnualRain: avg(observed), modelAnnualRain: avg(model) });
  if (process.argv.includes('--latitudes')) console.table(latitudeBands.map((b, i) => ({
    'Широты': (latitudeBands[i - 1]?.limit ?? 0) + '–' + b.limit + '°',
    'Ячеек': b.cells, 'UDel, мм/год': +(b.normal / b.weight).toFixed(1),
    'Модель, мм/год': +(b.model / b.weight).toFixed(1)
  })));
  if (control) console.table(bands.map(b => {
    assert(b.weight > 0);
    const mean = v => +(v / b.weight).toFixed(3);
    return { 'До океана': b.band, 'Ячеек': b.cells, '|ΔT| °C': mean(b.temp), '|ΔP| мм/год': mean(b.rain),
      'Смена биома, %': mean(b.biome * 100), 'MAE осадков': mean(b.annualMAE), 'Без переноса': mean(b.controlMAE) };
  }));
}

// Сравниваем площадь океана, а не количество точек у полюса.
// Внутри 1° берём те же 3×3 ячейки в географических координатах.
function compareOcean(cl, sst) {
  const patches = [
    ['Северо-восток Атлантики', 50, 60, -25, -10],
    ['Лабрадорское море', 50, 60, -58, -45],
    ['Флорида и Гольфстрим', 25, 35, -80, -70],
    ['Канарское течение', 25, 35, -23, -13],
    ['Побережье Перу и Чили', -25, -10, -83, -70],
    ['Бразильское течение', -25, -10, -42, -32],
    ['Бенгельское течение', -32, -20, 8, 16],
    ['Течение Агульяс', -32, -20, 32, 40],
    ['Куросио', 30, 40, 138, 150],
    ['Калифорнийское течение', 30, 40, -130, -117]
  ].map(([name, south, north, west, east]) => ({ name, south, north, west, east, w: 0, obs: 0, sim: 0 }));
  let total = 0, mae = 0, bias = 0, cells = 0, observed = 0, model = 0;
  let cross = 0, ssObs = 0, ssModel = 0, error = 0;
  for (let y = 0; y < 180; y++) {
    const lat = 89.5 - y, w = Math.cos(lat * Math.PI / 180);
    let yearObs = 0, yearSim = 0;
    const row = [];
    for (let x = 0; x < 360; x++) {
      const at = y * 360 + (x + 180) % 360, lon = x - 179.5;
      const water = [];
      for (let dy = 0; dy < 3; dy++) for (let dx = 0; dx < 3; dx++) {
        const i = (3 * y + dy) * gw + x * 3 + dx;
        if (cl.ocean.kind[i] === window.AF.OceanFlow.OCEAN) water.push(i);
      }
      if (water.length < 5) continue;
      let obs = 0, sim = 0, abs = 0, valid = true;
      for (let m = 0; m < 12; m++) {
        const ref = sst[m * 180 * 360 + at];
        if (!(ref >= -5 && ref <= 40)) { valid = false; break; }
        let sum = 0;
        for (const i of water) sum += Climate.surfaceTemperature(cl, i, m);
        const value = sum / water.length;
        assert(Number.isFinite(value) && value >= -1.80001);
        obs += ref / 12; sim += value / 12;
        abs += Math.abs(value - ref) / 12;
      }
      if (!valid) continue;
      cells++; total += w; mae += w * abs; bias += w * (sim - obs);
      observed += w * obs; model += w * sim;
      yearObs += obs; yearSim += sim;
      row.push([obs, sim]);
      for (const p of patches) {
        if (lat < p.south || lat > p.north || lon < p.west || lon > p.east) continue;
        p.w += w; p.obs += w * obs; p.sim += w * sim;
      }
    }
    // Вычитаем широтную среднюю у каждой модели отдельно, чтобы
    // близость тропиков и холод полюсов не завышали оценку течений.
    for (const [obs, sim] of row) {
      const a = obs - yearObs / row.length, b = sim - yearSim / row.length;
      cross += w*a*b; ssObs += w*a*a; ssModel += w*b*b; error += w*Math.abs(a-b);
    }
  }
  assert(cells > 30000 && ssObs > 0 && ssModel > 0);
  const num = v => +v.toFixed(3);
  console.log('Океан', { cells, observedC: num(observed / total), modelC: num(model / total),
    monthlyMAE: num(mae / total), bias: num(bias / total), anomalyMAE: num(error / total),
    anomalyCorrelation: num(cross / Math.sqrt(ssObs * ssModel)) });
  console.table(patches.map(p => {
    assert(p.w > 0);
    return { 'Область': p.name, 'NOAA °C': num(p.obs / p.w), 'Stilus °C': num(p.sim / p.w) };
  }));
}

async function main() {
  if (!process.argv[2]) throw Error('Укажите путь к CSV NOAA. См. docs/CLIMATE-REFERENCE.md');
  const params = { v: process.argv.includes('--legacy') ? 4 : process.argv.includes('--v5') ? 5 : Climate.VERSION,
    seasonVersion: Climate.SEASON_VERSION, tilt: 23.5,
    quality: process.argv.includes('--economy') ? 'economy' : process.argv.includes('--high') ? 'high' : 'standard',
    preset: process.argv.includes('--realistic') ? 'realistic' : 'simple' };
  const grid = await readRelief(process.argv[2], params.v);
  const flow = window.AF.OceanFlow, transport = flow.transportHeat;
  const still = process.argv.includes('--no-transport');
  const impact = process.argv.includes('--impact');
  if (impact && (still || !process.argv.includes('--land'))) throw Error('Для --impact укажите --land без --no-transport');
  // В контрольной паре остаются смешение соседей, испарение, радиация,
  // апвеллинг и ветры. Выключаем только направленный перенос тепла.
  const build = withoutTransport => {
    if (withoutTransport) flow.transportHeat = (field, target) => transport(field, target, 0);
    try {
      return Climate.build({ ...grid, gw, gh, cell: 2, seed: 771, params });
    } finally {
      flow.transportHeat = transport;
    }
  };
  const cl = build(still);
  console.log('Сетка', gw, gh, params, 'мс', cl.stats.buildMs,
    'с глубинами', !!cl.ocean.depth, 'перенос', !still);
  console.log('Пары значений идут в порядке JMA / Stilus');
  let errorT = 0, errorRain = 0, countRain = 0;
  const rows = stations.map(([id, name, lat, lon, h, jan, jul, pJan, pJul, pYear]) => {
    const { i, km } = nearestLand(cl.land, lat, lon);
    errorT += Math.abs(jan - Climate.seasonalValue(cl, i, 'temp', 0)) +
      Math.abs(jul - Climate.seasonalValue(cl, i, 'temp', 6));
    if (pYear != null) { errorRain += Math.abs(pYear - cl.precip[i]); countRain++; }
    const pair = (normal, value) => {
      assert(Number.isFinite(value), 'Нет результата для ' + name);
      return (normal ?? '—') + ' / ' + value.toFixed(1);
    };
    return { id, name, km, 'м': pair(h, cl.alt[i]),
      '°C янв': pair(jan, Climate.seasonalValue(cl, i, 'temp', 0)),
      '°C июл': pair(jul, Climate.seasonalValue(cl, i, 'temp', 6)),
      'мм янв': pair(pJan, Climate.seasonalValue(cl, i, 'precip', 0)),
      'мм июл': pair(pJul, Climate.seasonalValue(cl, i, 'precip', 6)),
      'мм год': pair(pYear, cl.precip[i]), 'биом': cl.biomeLabels[cl.biome[i]] };
  });
  console.table(rows);
  console.log('JMA MAE', { temperatureC: +(errorT / (2 * stations.length)).toFixed(2),
    rainMm: +(errorRain / countRain).toFixed(1), stations: stations.length, rainStations: countRain });
  const ocean = process.argv.indexOf('--ocean');
  if (ocean > 0) compareOcean(cl, readMonthlyGrid(process.argv[ocean + 1], 'sst'));
  const land = process.argv.indexOf('--land');
  if (land > 0) compareLand(cl, readMonthlyGrid(process.argv[land + 1], 'air'),
    readMonthlyGrid(process.argv[land + 2], 'precip'), impact ? build(true) : null);
}
main().catch(err => { console.error(err.message); process.exitCode = 1; });
