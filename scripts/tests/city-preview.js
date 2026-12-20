'use strict';

const assert = require('node:assert/strict');
global.window = { AF: {} };
require('../../src/js/city-details.js');
require('../../src/js/city-walls.js');
require('../../src/js/city-riverbank.js');
require('../../src/js/city-network.js');
require('../../src/js/city-quarters.js');
require('../../src/js/city-data.js');
require('../../src/js/city-preview.js');
const { sampleSite, generate } = window.AF.CityPreview;
const w = 160, h = 160;
const center = { x: 80, y: 80 };
const doc = { w, h, mask: new Uint8Array(w * h).fill(255) };
const site = () => sampleSite(doc, center, 64);
const plan = (form, seed = 7) => generate(site(), form, seed);
const market = plan('market'), road = plan('road');
const centerIndex = site().centerIndex;
const area = cells => cells.reduce((sum, v) => sum + Number(v > 0), 0);
assert.deepEqual(plan('market'), market);
assert.notDeepEqual(plan('market', 3), market);
assert.ok(area(market) > area(road) * 1.3);
assert.equal(market[centerIndex], 3);
assert.equal(road[centerIndex], 3);
const grid = plan('grid'), radial = plan('radial');
const gridSize = Math.sqrt(grid.length);
for (const form of ['market', 'road', 'grid', 'radial', 'old-town', 'coastal', 'terraced', 'multi-centre']) {
  const first = plan(form, 1);
  assert.deepEqual(plan(form, 1), first, 'Повтор seed изменил план ' + form);
  const areas = [area(first), ...[2, 3, 4, 5, 6].map(seed => area(plan(form, seed)))];
  assert.ok(Math.max(...areas) > 1.12 * Math.min(...areas), 'Seed меняет слишком мало в очертаниях ' + form);
}
assert.deepEqual(plan('grid'), grid);
assert.deepEqual(plan('radial'), radial);
assert.notDeepEqual(grid, market);
assert.notDeepEqual(radial, market);
// На прямом берегу окно не должно срезать порт даже при ручном повороте.
const harbour = site();
for (let k = 0; k < harbour.land.length; k++) {
  harbour.land[k] = Number(k % gridSize < gridSize * .65 + 6 * Math.sin(Math.floor(k / gridSize) / 18));
}
for (const angle of [0, 45, 90, 175]) {
  const cells = generate(harbour, 'coastal', 4, angle);
  assert.ok(cells.every((v, k) => !v || (harbour.land[k] &&
    Math.hypot(k % gridSize - 100, Math.floor(k / gridSize) - 100) <= 95)));
}
for (const radius of [23, 44]) {
  for (let deg = 0; deg < 360; deg++) {
    const a = deg * Math.PI / 180;
    const k = centerIndex + Math.round(radius * Math.cos(a)) + gridSize * Math.round(radius * Math.sin(a));
    assert.equal(radial[k], 2, 'Кольцевая улица на равнине должна замыкаться');
  }
}

// Вертикальное русло отрезает другую часть суши, даже если та в радиусе роста.
doc.hydro = { rivers: [{ pts: [[90, 0], [90, 159]], w: [3, 3] }] };
const cut = plan('market');
const n = Math.sqrt(cut.length);
for (let j = 0; j < n; j++) {
  for (let i = 0; i < n; i++) {
    if (48 + i * 64 / (n - 1) >= 89) assert.equal(cut[j * n + i], 0);
  }
}
assert.ok(area(cut) > 0 && area(cut) < area(market));
for (const form of ['grid', 'radial', 'old-town', 'coastal', 'terraced', 'multi-centre']) {
  const split = plan(form);
  assert.ok(split.every((v, k) => !v || 48 + k % n * 64 / (n - 1) < 89), 'Застройка пересекла русло');
}
assert.equal(area(generate(sampleSite(doc, { x: 90, y: 80 }, 64), 'road', 7)), 0);

// Дно долины вытянуто с севера на юг. Главная улица следует дну.
doc.hydro.rivers = [];
const gw = 40, cell = 4;
doc.hydro.elevCoarse = { cell, gw, gh: gw, data: Uint8Array.from({ length: gw * gw },
  (_, k) => Math.min(255, Math.abs((k % gw + 0.5) * cell - center.x) * 4)) };
const valley = plan('road');
let dx = 0, dy = 0;
for (let k = 0; k < valley.length; k++) {
  if (valley[k] !== 2) continue;
  dx += Math.abs(k % n - (n - 1) / 2);
  dy += Math.abs(Math.floor(k / n) - (n - 1) / 2);
}
assert.ok(dy > dx * 2);
assert.notDeepEqual(valley, road);
delete doc.hydro;
for (let y = 0; y < h; y++) doc.mask.fill(0, y * w + 86, (y + 1) * w);
const coast = plan('market');
assert.ok(area(coast) < area(market));
const land = site().land;
assert.ok(coast.every((v, k) => !v || land[k]));
assert.equal(area(generate(sampleSite(doc, { x: -3, y: 0 }, 64), 'market', 0)), 0);
// Сверяем векторный контур с каждой клеткой плана, включая отверстия и
// диагональные касания. Строка пересекает кольца по правилу чётности.
function checkRings(cells, rings, inside) {
  for (let row = 0; row < n; row++) {
    const y = 2 * row, crossings = [];
    for (const ring of rings) {
      assert.ok(ring.length >= 6);
      for (let i = 0, last = ring.length - 2; i < ring.length; last = i, i += 2) {
        const [x1, y1] = [ring[last], ring[last + 1]], [x2, y2] = [ring[i], ring[i + 1]];
        if ((y1 > y) !== (y2 > y)) crossings.push(x1 + (y - y1) * (x2 - x1) / (y2 - y1));
      }
    }
    crossings.sort((a, b) => a - b);
    let count = 0;
    for (let x = 0; x < n; x++) {
      while (count < crossings.length && crossings[count] < x * 2) count++;
      assert.equal(Boolean(count % 2), inside(cells[row * n + x]));
    }
  }
}
const islands = new Uint8Array(n * n);
for (let y = 20; y < 40; y++) islands.fill(1, y * n + 20, y * n + 40);
for (let y = 25; y < 35; y++) islands.fill(0, y * n + 25, y * n + 35);
islands[40 * n + 40] = 1;
for (const cells of [cut, coast, valley, islands]) {
  const geometry = window.AF.CityPreview.geometry(cells);
  checkRings(cells, geometry.footprint, v => v > 0);
  checkRings(cells, geometry.blocks, v => v === 1);
  checkRings(cells, geometry.square, v => v === 3);
}
const { houseLots, housesAt } = window.AF.CityPreview;
for (const cells of [market, road, cut, coast, valley]) {
  const lots = houseLots(cells, 7);
  const sparse = housesAt(lots, 30), dense = housesAt(lots, 100);
  assert.deepEqual(housesAt(lots, 0), []);
  assert.deepEqual(houseLots(cells, 7), lots);
  assert.ok(sparse.length > 0 && sparse.length < dense.length);
  assert.ok(sparse.every(ring => dense.includes(ring)));
  const placed = [];
  for (const lot of lots) {
    assert.deepEqual(lot.corners.slice(4), [lot.yard[2], lot.yard[3], lot.yard[0], lot.yard[1]], 'Двор отделён от задней стены');
    const ring = [...lot.corners.slice(0, 4), ...lot.yard.slice(4)];
    const [ax, ay, bx, by, cx, cy, dx, dy] = ring.map(v => v / 2);
    const width = Math.hypot(bx - ax, by - ay), depth = Math.hypot(dx - ax, dy - ay);
    // Проверяем всю площадь и все рёбра, в том числе у изгиба берега.
    for (let i = 0; i <= Math.ceil(width * 4); i++) {
      for (let j = 0; j <= Math.ceil(depth * 4); j++) {
        const u = i / Math.ceil(width * 4), v = j / Math.ceil(depth * 4);
        const x = Math.round((1 - v) * (ax + u * (bx - ax)) + v * (dx + u * (cx - dx)));
        const y = Math.round((1 - v) * (ay + u * (by - ay)) + v * (dy + u * (cy - dy)));
        const k = y * n + x;
        assert.equal(cells[k], 1);
      }
    }
    // Межа уже пикселя: сравниваем проекции домов на нормали обеих фигур.
    const outside = (a, b) => a.some((_, i) => {
      if (i % 2) return false;
      const j = (i + 2) % a.length;
      const nx = a[j + 1] - a[i + 1], ny = a[i] - a[j];
      const project = r => r.filter((_, k) => !(k % 2)).map((x, k) => x * nx + r[2 * k + 1] * ny);
      const p = project(a), q = project(b);
      return Math.max(...p) <= Math.min(...q) || Math.max(...q) <= Math.min(...p);
    });
    assert.ok(placed.every(other => outside(ring, other) || outside(other, ring)), 'Два дома пересеклись');
    placed.push(ring);
    // Из середины фасада по нормали должен быть выход к улице или площади.
    let facesRoad = false;
    for (let d = 1; d <= 5; d += 0.25) {
      const x = Math.round((ax + bx) / 2 - d * (by - ay) / width);
      const y = Math.round((ay + by) / 2 + d * (bx - ax) / width);
      if (cells[y * n + x] >= 2) facesRoad = true;
    }
    assert.ok(facesRoad, 'Фасад не выходит к улице');
  }
}
const ribbon = new Uint8Array(n * n);
for (let y = 20; y < 150; y++) {
  ribbon[y * n + 40] = 2;
  ribbon.fill(1, y * n + 41, y * n + 44);
}
assert.deepEqual(houseLots(ribbon, 7), [], 'Узкий квартал у воды должен остаться свободным');
// Прямоугольный квартал с четырьмя улицами и двором посередине.
const block = new Uint8Array(n * n);
for (let y = 49; y < 100; y++) block.fill(2, y * n + 49, y * n + 112);
for (let y = 50; y < 99; y++) block.fill(1, y * n + 50, y * n + 111);
const rows = housesAt(houseLots(block, 42), 100);
let frontage = 0;
for (const ring of rows) {
  const [ax, ay, bx, by] = ring;
  frontage += Math.hypot(ax - bx, ay - by) / 2;
  assert.ok(ring.every((v, i) => i % 2 ? Math.abs(v / 2 - 74) > 12 ||
    Math.abs(ring[i - 1] / 2 - 80) > 17 : true), 'Глубина ряда заняла двор');
}
assert.ok(frontage > 0.62 * 2 * (61 + 49), 'Вдоль улиц остались разрозненные дома');
console.log('Город: план, фасады, плотность и размещение домов внутри кварталов — OK');

// Масштаб измеряем в мировых координатах. Сверяем всю занятую область
// младшего города, включая каждую улицу, дом, двор и зал у площади.
const cp = window.AF.CityPreview;
const plain = { w: 200, h: 200, mask: new Uint8Array(40000).fill(255) };
const origin = { x: 100, y: 100 };
const median = values => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];
for (const form of ['market', 'road', 'grid', 'radial', 'old-town', 'coastal', 'terraced', 'multi-centre']) {
  let previous;
  for (const size of [32, 64, 128]) {
    const district = cp.buildDistricts(sampleSite(plain, origin, size), form, 42);
    const { cells, lots, plan, n } = district;
    assert.equal(size / plan.extent, 0.16);
    assert.equal(plan.hall.length, 1, 'На равнине у площади нужен зал');
    const frontage = median(lots.map(({ corners: p }) => 0.16 * Math.hypot(p[2] - p[0], p[3] - p[1])));
    assert.ok(frontage > 0.8 && frontage < 2.3, 'Фасады растянулись с городом');
    const houses = housesAt(lots, 70);
    if (size === 64 && (form === 'market' || form === 'road')) {
      // На этой равнине прежние максимумы были 177 домов у площади и 92 у тракта.
      const oldMaximum = form === 'market' ? 177 : 92;
      assert.ok(housesAt(lots, 100).length >= oldMaximum * 1.25, 'Максимальная застройка снова стала редкой');
      for (const density of [80, 90, 100]) {
        const visible = new Set(housesAt(lots, density));
        assert.ok(housesAt(lots, density - 10).every(ring => visible.has(ring)), 'Ползунок вытеснил прежние дома');
      }
    }
    if (previous) {
      const gap = (n - previous.n) / 2;
      const shift = ring => ring.map(v => v + gap * 2);
      assert.deepEqual(plan.hall, previous.plan.hall.map(shift));
      assert.ok(houses.length > previous.houses.length);
      const byHouse = new Set(lots.map(lot => JSON.stringify(lot)));
      for (const lot of previous.lots) {
        assert.ok(byHouse.has(JSON.stringify({ rank: lot.rank, corners: shift(lot.corners), yard: shift(lot.yard) })));
      }
      for (let k = 0; k < previous.cells.length; k++) {
        if (!previous.cells[k]) continue;
        const x = k % previous.n, y = Math.floor(k / previous.n);
        assert.equal(cells[(y + gap) * n + x + gap], previous.cells[k]);
      }
      assert.ok(plan.blocks.length > previous.plan.blocks.length, 'Расширение не создало новых кварталов');
    }
    previous = { ...district, houses };
  }
}

// Восточная ветвь тракта огибает выпуклый берег. За изгибом должна
// сохраниться улица, в том числе там, где на равнине находился квартал.
const flatRoad = cp.buildDistricts(sampleSite(plain, origin, 128), 'road', 8);
for (let x = 0; x < plain.w; x++) {
  const bank = 119 - 22 * Math.exp(-((x - 132) ** 2) / 110);
  for (let y = Math.ceil(bank); y < plain.h; y++) plain.mask[y * plain.w + x] = 0;
}
const baySite = sampleSite(plain, origin, 128);
const withBay = cp.buildDistricts(baySite, 'road', 8);
assert.ok(withBay.cells.every((v, k) => !v || baySite.land[k]));
let detour = 0;
for (let x = 128; x <= 136; x++) for (let y = 93; y < 100; y++) {
  const i = 200 + Math.round((x - 100) / 0.32), j = 200 + Math.round((y - 100) / 0.32);
  const k = j * withBay.n + i;
  if (withBay.cells[k] === 2 && flatRoad.cells[k] === 1) detour++;
}
assert.ok(detour > 5, 'Тракт обрезался берегом вместо обхода по суше');
console.log('Восемь планировок на трёх размерах, сохранение центра, стабильный масштаб и обход залива — OK');

// Переправа и ансамбли проверяются на карте с известными берегами.
const riverMap = (width = 3, slope = 0) => ({
  w: 160, h: 160, mask: new Uint8Array(160 * 160).fill(255),
  hydro: { rivers: [{ pts: [[86 - 80 * slope, 0], [86 + 80 * slope, 160]], w: width }] }
});
const average = r => [(r[0] + r[2] + r[4] + r[6]) / 4, (r[1] + r[3] + r[5] + r[7]) / 4];
function reachable(n, start, canEnter) {
  const seen = new Set([start]), queue = [start];
  for (let head = 0; head < queue.length; head++) {
    const k = queue[head];
    for (const j of [k - n, k + n, k - 1, k + 1]) {
      if (j < 0 || j >= n * n || Math.abs(k % n - j % n) > 1 || seen.has(j) || !canEnter(j)) continue;
      seen.add(j); queue.push(j);
    }
  }
  return seen;
}
const kinds = new Set();
for (const [form, slope, kind] of [['market', 0, 'road'], ['coastal', .4, 'foot'], ['road', 1, 'road']]) {
  const terrain = sampleSite(riverMap(3, slope), center, 64);
  const b = cp.buildDistricts(terrain, form, 7);
  assert.deepEqual(b, cp.buildDistricts(terrain, form, 7));
  const { cells, plan, lots, n } = b;
  const city = { id: form, form, x: 80, y: 80, size: 64, seed: 7, plan };
  assert.equal(cp.readCities([JSON.parse(JSON.stringify(city))])[0].plan.bridge.kind, kind);
  const bridge = plan.bridge.ring, [bx, by] = average(bridge);
  assert.ok(cp.contains(city, { x: 48 + bx * .16, y: 48 + by * .16 }));
  const homeBank = reachable(n, terrain.centerIndex, k => terrain.land[k]);
  const roadNetwork = reachable(n, terrain.centerIndex, k => {
    if (cells[k] >= 2) return true;
    const x = 2 * (k % n), y = 2 * Math.floor(k / n);
    return terrain.water[k] === 2 && x >= Math.min(bridge[0], bridge[4]) && x <= Math.max(bridge[0], bridge[4]) &&
      y >= Math.min(bridge[1], bridge[5]) && y <= Math.max(bridge[1], bridge[5]);
  });
  assert.ok(cells.every((v, k) => !v || terrain.land[k]));
  const far = cp.housesAt(lots, 70).filter(r => {
    const [x, y] = average(r);
    return !homeBank.has(Math.round(x / 2) + n * Math.round(y / 2));
  });
  assert.ok(far.length >= 2);
  assert.ok(far.some(r => {
    const x = Math.round((r[0] + r[2]) / 4), y = Math.round((r[1] + r[3]) / 4);
    return [0, 1, -1, n, -n, 2, -2, 2 * n, -2 * n].some(d => roadNetwork.has(y * n + x + d));
  }), 'Улица не доходит от центра до фасада за рекой');
  const grid = { cells, step: 2 };
  for (const o of plan.objects) {
    kinds.add(o.kind);
    if (o.kind !== 'pier') assert.ok(cp.fitsBlock(o.ring, grid));
    else {
      const atEnd = i => Math.round((o.ring[i] + o.ring[i + 2]) / 4) +
        n * Math.round((o.ring[i + 1] + o.ring[i + 3]) / 4);
      assert.equal(cells[atEnd(0)], 2);
      assert.ok(terrain.water[atEnd(4)]);
    }
    assert.ok(!lots.some(l => JSON.stringify(l.corners.slice(0, 4).concat(l.yard.slice(4))) === JSON.stringify(o.ring)));
  }
  const small = cp.buildDistricts(sampleSite(riverMap(3, slope), center, 32), form, 7);
  if (small.plan.bridge) assert.deepEqual(bridge, small.plan.bridge.ring.map(v => v + 100));
  for (const o of small.plan.objects) assert.deepEqual(plan.objects.find(p => p.kind === o.kind).ring, o.ring.map(v => v + 100));
}
for (const base of ['pier', 'warehouse', 'stalls', 'well', 'garden', 'inn', 'stable', 'smithy']) assert.ok(kinds.has(base), base);
const wide = riverMap(9);
assert.ok(!cp.buildDistricts(sampleSite(wide, center, 64), 'market', 7).plan.bridge);
const steep = sampleSite(riverMap(), center, 64);
for (let k = 0; k < steep.height.length; k++) if (k % steep.n >= 123) steep.height[k] = 65;
assert.ok(!cp.buildDistricts(steep, 'market', 7).plan.bridge);
const inlet = riverMap();
for (let y = 0; y < inlet.h; y++) inlet.mask.fill(0, y * inlet.w + 84, y * inlet.w + 89);
assert.ok(!cp.buildDistricts(sampleSite(inlet, center, 64), 'market', 7).plan.bridge);
const island = riverMap();
island.mask.fill(0); island.mask[80 * 160 + 80] = 255;
const tiny = cp.buildDistricts(sampleSite(island, center, 32), 'road', 4);
assert.deepEqual(tiny.plan.objects, []);
assert.ok(!tiny.plan.bridge);
console.log('Восемь объектов, два типа моста, улица до домов за косой рекой, обрыв и широкая вода — OK');

const waterfront = sampleSite(riverMap(), center, 64);
const baseGrid = cp.buildDistricts(waterfront, 'grid', 7);
for (const [character, expected] of Object.entries({
  trade: ['stalls', 'exchange', 'townHall'], craft: ['pottery', 'dyer'],
  port: ['warehouse', 'boatShed', 'fishMarket'], fortified: ['watchtower', 'barracks']
})) {
  const city = cp.buildDistricts(waterfront, 'grid', 7, 0, character);
  assert.equal(city.plan.character, character);
  assert.deepEqual(city.cells, baseGrid.cells, 'Смена характера сдвинула улицы');
  assert.deepEqual(city.plan, cp.buildDistricts(waterfront, 'grid', 7, 0, character).plan);
  for (const kind of expected) assert.ok(city.plan.objects.some(o => o.kind === kind), kind);
  for (const o of city.plan.objects.filter(o => o.kind !== 'pier')) assert.ok(cp.fitsBlock(o.ring, { cells: city.cells, step: 2 }));
}
const secondDistrict = cp.buildDistricts(sampleSite(riverMap(), center, 128), 'grid', 7, 0, 'craft');
const chapel = secondDistrict.plan.objects.find(o => o.kind === 'chapel');
const works = secondDistrict.plan.objects.find(o => o.kind === 'pottery');
assert.ok(chapel && works && Math.hypot(...average(chapel.ring).map((p, i) => p - average(works.ring)[i])) > 100);
const inlandPort = cp.buildDistricts(sampleSite({ ...riverMap(), hydro: null }, center, 64), 'grid', 7, 0, 'port');
assert.ok(inlandPort.plan.objects.every(o => !['boatShed', 'fishMarket', 'warehouse', 'pier'].includes(o.kind)));
console.log('Характер города, сохранение сетки и два центра большого города — OK');

// Старое ядро, выход с площади через ворота и мост, неприкосновенность дворов.
const fortMap = riverMap(3, .4);
let firstFort;
for (const size of [32, 64, 128]) {
  const terrain = sampleSite(fortMap, center, size);
  const { n, cells, plan, lots } = cp.buildDistricts(terrain, 'market', 7, 0, 'fortified');
  const walls = plan.walls, bridge = plan.bridge.ring;
  assert.ok(walls?.runs.length && walls.gates.length && bridge);
  if (firstFort) {
    const offset = n - firstFort.n;
    assert.deepEqual(walls.gates.slice(0, firstFort.walls.gates.length), firstFort.walls.gates.map(line =>
      line.map(v => Math.round((v + offset) * 1000) / 1000)));
    for (const run of walls.runs) for (let i = 0; i < run.length; i += 2) {
      const x = run[i] - offset, y = run[i + 1] - offset;
      assert.ok(firstFort.walls.runs.some(old => {
        for (let j = 2; j < old.length; j += 2) {
          const ax = old[j - 2], ay = old[j - 1], dx = old[j] - ax, dy = old[j + 1] - ay;
          const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
          if (Math.hypot(x - ax - t * dx, y - ay - t * dy) < .003) return true;
        }
        return false;
      }), 'Старая стена сдвинулась при росте');
    }
  } else firstFort = { n, walls };
  const normalized = { id: 'fort', x: 80, y: 80, size, form: 'market', seed: 7, plan };
  assert.deepEqual(cp.readCities(JSON.parse(JSON.stringify([normalized]))), [normalized]);
  const stone = { ...normalized, plan: { ...plan, walls: { ...walls, material: 'stone' } } };
  assert.deepEqual(cp.readCities(JSON.parse(JSON.stringify([stone]))), [stone]);
  assert.equal(window.AF.CityWalls.valid({ ...walls, material: 'unknown' }, plan.extent), false);
  const free = new Uint8Array(n * n).fill(1);
  window.AF.CityWalls.reserve(free, walls, 2);
  const field = { cells: free, step: 2 };
  for (const lot of lots) assert.ok(cp.fitsBlock(lot.corners.slice(0, 4).concat(lot.yard.slice(4)), field));
  for (const o of plan.objects) if (o.kind !== 'pier') assert.ok(cp.fitsBlock(o.ring, field));
  const edit = cp.editGrid(plan, terrain);
  assert.ok(edit.cells.every((v, k) => v !== 1 || free[k]), 'Редактор предлагает застроить частокол');
  for (const run of walls.runs) for (let i = 2; i < run.length; i += 2) {
    const dx = run[i] - run[i - 2], dy = run[i + 1] - run[i - 1], steps = Math.ceil(Math.hypot(dx, dy));
    for (let j = 0; j <= steps; j++) {
      const k = Math.round((run[i - 2] + dx * j / steps) / 2) + n * Math.round((run[i - 1] + dy * j / steps) / 2);
      assert.ok(terrain.land[k], 'Частокол попал в воду');
    }
  }
  const inDeck = k => {
    const x = (k % n) * 2, y = Math.floor(k / n) * 2;
    return terrain.water[k] === 2 && x >= Math.min(bridge[0], bridge[4]) && x <= Math.max(bridge[0], bridge[4]) &&
      y >= Math.min(bridge[1], bridge[5]) && y <= Math.max(bridge[1], bridge[5]);
  };
  const path = reachable(n, terrain.centerIndex, k => free[k] && (cells[k] >= 2 || inDeck(k)));
  const far = Math.round((bridge[4] + bridge[6]) / 4) + n * Math.round((bridge[5] + bridge[7]) / 4);
  assert.ok(path.has(far), 'Частокол закрыл дорогу через мост');
  const entry = [(bridge[0] + bridge[2]) / 2, (bridge[1] + bridge[3]) / 2];
  assert.ok(walls.gates.some(g => {
    const x = (g[0] + g[2]) / 2, y = (g[1] + g[3]) / 2, k = Math.round(x / 2) + n * Math.round(y / 2);
    return Math.hypot(x - entry[0], y - entry[1]) < 14 && path.has(k);
  }), 'У подхода к мосту нет проходимых ворот');
}
assert.notDeepEqual(cp.buildDistricts(sampleSite(fortMap, center, 32), 'market', 2, 0, 'fortified').plan.walls, firstFort.walls);
assert.ok(!cp.buildDistricts(sampleSite(fortMap, center, 32), 'market', 7, 0, 'trade').plan.walls);
console.log('Частокол и ворота у моста, резерв для дворов, рост старого ядра и сохранение — OK');

// Один и тот же мост при увеличении окна: старые фасады остаются, все новые
// улицы на дальнем берегу доступны с площади, и площадь за рекой зависит от сида.
const bankLots = (b, home) => b.lots.filter(lot => {
  const [x, y] = average(lot.corners);
  return !home.has(Math.round(y / 2) * b.n + Math.round(x / 2));
});
function inspectBank(site, district) {
  const { n, plan, cells } = district, r = plan.bridge.ring;
  const home = reachable(n, site.centerIndex, k => site.land[k]);
  const streets = reachable(n, site.centerIndex, k => {
    if (cells[k] >= 2) return true;
    const x = 2 * (k % n), y = 2 * Math.floor(k / n);
    return site.water[k] === 2 && x >= Math.min(r[0], r[4]) && x <= Math.max(r[0], r[4]) &&
      y >= Math.min(r[1], r[5]) && y <= Math.max(r[1], r[5]);
  });
  let road = 0, square = 0;
  for (let k = 0; k < cells.length; k++) {
    if (!cells[k]) continue;
    assert.ok(site.land[k]);
    if (home.has(k) || cells[k] < 2) continue;
    assert.ok(streets.has(k), 'Улица за рекой отрезана от переправы');
    road++; square += Number(cells[k] === 3);
  }
  return { lots: bankLots(district, home), road, square };
}
for (const seed of [3, 7]) {
  let previous;
  const counts = [];
  for (const size of [32, 64, 128]) {
    const site = sampleSite(fortMap, center, size);
    const b = cp.buildDistricts(site, 'market', seed, 0, 'fortified');
    const bank = inspectBank(site, b);
    counts.push(cp.housesAt(bank.lots, 70).length);
    if (previous) {
      const offset = b.n - previous.n;
      assert.deepEqual(b.plan.bridge.ring, previous.bridge.map(v => v + offset));
      assert.ok(bank.road > previous.road && counts.at(-1) > counts.at(-2));
      const current = new Set(bank.lots.map(lot => JSON.stringify(lot)));
      for (const lot of previous.lots) assert.ok(current.has(JSON.stringify({ rank: lot.rank,
        corners: lot.corners.map(v => v + offset), yard: lot.yard.map(v => v + offset) })));
      assert.equal(bank.square > 0, seed === 7);
    } else assert.equal(bank.square, 0);
    previous = { ...bank, n: b.n, bridge: b.plan.bridge.ring };
  }
  console.log('Сид', seed, '— дома за рекой при 70% на размерах 32/64/128:', counts.join('/'));
}
// После первых дворов остаётся полоса низкой суши шириной пять клеток.
// Этого хватает для улицы, но не для площади с застройкой по краям.
const smallBank = cp.buildDistricts(sampleSite(fortMap, center, 32), 'market', 7, 0, 'fortified');
const narrow = sampleSite(fortMap, center, 64), offset = (narrow.n - smallBank.n) / 2;
const landingY = Math.round((smallBank.plan.bridge.ring[5] + smallBank.plan.bridge.ring[7]) / 4) + offset;
for (let k = 0; k < narrow.land.length; k++) {
  const x = k % narrow.n, y = Math.floor(k / narrow.n);
  if (48 + x * .32 < 54 + .4 * (48 + y * .32) || Math.abs(y - landingY) <= 2) continue;
  const i = x - offset, j = y - offset;
  if (i < 0 || j < 0 || i >= smallBank.n || j >= smallBank.n || !smallBank.cells[j * smallBank.n + i]) narrow.height[k] = 80;
}
const narrowTown = cp.buildDistricts(narrow, 'market', 7, 0, 'fortified');
const constrained = inspectBank(narrow, narrowTown);
assert.equal(constrained.square, 0);
assert.ok(narrowTown.cells.every((v, k) => !v || narrow.height[k] < 80));
assert.ok(constrained.road > inspectBank(sampleSite(fortMap, center, 32), smallBank).road, 'Улица не продолжилась вдоль узкой полосы');
const meander = riverMap();
meander.hydro.rivers[0].pts = [[88, 0], [92, 55], [87, 76], [89, 90], [103, 102], [98, 118], [106, 160]];
const bendSite = sampleSite(meander, center, 128);
const bendTown = cp.buildDistricts(bendSite, 'grid', 7, 0, 'fortified');
assert.ok(inspectBank(bendSite, bendTown).lots.length > 4);
