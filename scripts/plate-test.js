'use strict';

/**
 * Headless-проверка тектоники: соседство плит по настоящим ячейкам Вороного
 * и ветки границ (рифт, шов коллизии, дуга, срединный хребет).
 *
 * Проверяет:
 *  1. доля суши держится у заданной — формы добавляются, а не земля;
 *  2. все четыре ветки границ реально срабатывают на свипе seed'ов;
 *  3. генерация детерминирована: тот же seed — та же маска и те же плиты;
 *  4. сохранённый мир восстанавливается: plateData + hotspotData дают ту же
 *     маску (путь открытия старой карты);
 *  5. смежность симметрична: у пары одно и то же общее ребро с обеих сторон.
 *
 * Запуск: node scripts/plate-test.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..');
global.window = {};
global.document = {
  createElement: () => ({
    width: 0,
    height: 0,
    getContext: () => ({
      createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
      putImageData: () => {}
    })
  })
};
for (const f of ['appearance.js', 'mapdoc.js', 'worldgen.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(root, 'src', 'js', f), 'utf8'), { filename: f });
}
const { WorldGen, PlateGeom } = global.window.AF;

const W = 1200;
const H = 800;
const LAND = 0.28;

const checksum = (mask) => {
  let h = 0;
  for (let i = 0; i < mask.length; i += 997) h = (h * 31 + mask[i]) | 0;
  return h;
};

const gen = (opts) => WorldGen.generate(Object.assign({ w: W, h: H, landShare: LAND, continents: 4, islands: 0.55, coast: 0.65, rivers: 0 }, opts), () => {});

(async () => {
  const out = { fails: [], configs: [] };
  const fail = (m) => out.fails.push(m);
  const total = { rifts: 0, intraRifts: 0, collisions: 0, arcs: 0, ridges: 0, worlds: 0, worldsIntra: 0 };

  // 3 континентальные плиты — именно тот случай, где раньше рифт молчал
  const configs = [
    { name: 'скопления', clusters: 3, plates: 10, seeds: 14 },
    { name: 'архипелаг', clusters: 5, plates: 14, seeds: 10 }
  ];

  for (const cfg of configs) {
    const row = { name: cfg.name, clusters: cfg.clusters, plates: cfg.plates, worlds: 0, rifts: 0, intraRifts: 0, collisions: 0, arcs: 0, ridges: 0, landMin: 9, landMax: 0 };
    for (let s = 1; s <= cfg.seeds; s++) {
      const world = await gen({ seed: 90000 + s * 3571, clusters: cfg.clusters, plates: cfg.plates });
      row.worlds++;
      const b = world.stats.bounds;
      for (const k of ['rifts', 'intraRifts', 'collisions', 'arcs', 'ridges']) row[k] += b[k];
      row.landMin = Math.min(row.landMin, world.stats.land);
      row.landMax = Math.max(row.landMax, world.stats.land);
      total.worlds++;
      total.rifts += b.rifts;
      total.intraRifts += b.intraRifts;
      total.collisions += b.collisions;
      total.arcs += b.arcs;
      total.ridges += b.ridges;
      if (b.intraRifts) total.worldsIntra++;
    }
    row.landMin = +row.landMin.toFixed(3);
    row.landMax = +row.landMax.toFixed(3);
    out.configs.push(row);
    if (row.landMin < LAND - 0.04 || row.landMax > LAND + 0.04) {
      fail(`${cfg.name}: доля суши ушла от цели (${row.landMin}…${row.landMax})`);
    }
  }

  if (total.rifts === 0) fail('рифт не сработал ни разу за свип');
  if (total.intraRifts === 0) fail('континентальный рифт не сработал ни разу за свип');
  if (total.collisions === 0) fail('шов коллизии не сработал ни разу за свип');
  if (total.arcs === 0) fail('дуги не сработали ни разу за свип');
  if (total.ridges === 0) fail('срединный хребет не сработал ни разу за свип');

  // рифт должен быть редкостью, а не решетом: 10–60 % миров на свипе
  const intraShare = total.worldsIntra / total.worlds;
  if (intraShare < 0.1 || intraShare > 0.6) fail(`доля миров с континентальным рифтом вне нормы: ${intraShare.toFixed(2)}`);

  // детерминированность
  const a = await gen({ seed: 424242, clusters: 3, plates: 10 });
  const b = await gen({ seed: 424242, clusters: 3, plates: 10 });
  if (checksum(a.mask) !== checksum(b.mask)) fail('тот же seed дал другую маску');
  if (JSON.stringify(a.plates) !== JSON.stringify(b.plates)) fail('тот же seed дал другие плиты');

  // путь сохранённой карты: плиты и горячие точки из файла дают ту же маску
  const restored = await gen({
    seed: 424242,
    clusters: 3,
    plates: 10,
    plateData: a.plates,
    hotspotData: a.hotspots
  });
  if (checksum(restored.mask) !== checksum(a.mask)) fail('восстановление по plateData дало другую маску');

  // смежность должна быть симметричной
  const cells = PlateGeom.cells(a.plates, W, H);
  let pairs = 0;
  let asym = 0;
  for (let i = 0; i < a.plates.length; i++) {
    for (let j = i + 1; j < a.plates.length; j++) {
      const e1 = PlateGeom.sharedEdge(cells[i], cells[j]);
      const e2 = PlateGeom.sharedEdge(cells[j], cells[i]);
      if (!e1 && !e2) continue;
      if (!e1 || !e2) {
        asym++;
        continue;
      }
      pairs++;
      if (Math.abs(e1.len - e2.len) > 0.01) asym++;
    }
  }
  if (asym) fail(`смежность несимметрична: ${asym} пар`);
  if (!pairs) fail('ни одной смежной пары — ячейки не считаются');

  out.total = total;
  out.pairs = pairs;
  out.ok = out.fails.length === 0;
  console.log(JSON.stringify(out, null, 2));
  process.exit(out.ok ? 0 : 1);
})();
