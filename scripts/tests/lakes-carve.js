'use strict';

/**
 * Headless-проверка вырезания озёр: озеро — это отсутствие суши.
 *
 * Генератор находит впадины, заливает их полигоны в копию маски (0 — вода) и
 * возвращает `carvedMask`; приложение подменяет маску этой копией. Проверяем,
 * что вода появилась, что маска-источник не тронута, что вырезание
 * идемпотентно (повторное не добавляет воды) и что граница не рваная.
 *
 * Запуск: node scripts/tests/lakes-carve.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..', '..');

global.window = {};
global.document = { createElement: () => ({ width: 0, height: 0, getContext: () => null }) };
for (const file of ['appearance.js', 'mapdoc.js', 'worldgen.js', 'hydro.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(root, 'src', 'js', file), 'utf8'), { filename: file });
}
const { WorldGen, Hydro } = global.window.AF;

const W = 2400;
const H = 1600;
const SEED = 20261127;

(async () => {
  const world = await WorldGen.generate({
    w: W, h: H, seed: SEED, worldType: 'pangaea', landShare: 0.45,
    clusters: 1, continents: 5, plates: 10, islands: 0.35, coast: 0.65, rivers: 0
  }, () => {});

  const input = Uint8Array.from(world.mask); // снимок: генератор не должен его менять
  const withoutLakes = Hydro.build({
    mask: world.mask, w: W, h: H, seed: SEED, rivers: 0.45,
    carveLakes: false, debug: true
  });
  // Низкий порог нужен именно проверке: мир с настройками по умолчанию имеет
  // право не получить новых впадин, а здесь необходим хотя бы один контур.
  const hydro = Hydro.build({
    mask: world.mask, w: W, h: H, seed: SEED, rivers: 0.45,
    carveLakes: true, lakeMinShare: 0.00005, debug: true
  });
  const fails = [];

  const carved = hydro.carvedMask;
  if (!carved) fails.push('carvedMask не построен');
  const shapes = hydro._lakeShapes || [];
  if (!shapes.length) fails.push('впадины не найдены — вырезать нечего');

  let unchanged = true;
  for (let i = 0; i < input.length; i++) if (world.mask[i] !== input[i]) { unchanged = false; break; }
  if (!unchanged) fails.push('маска-источник изменена (должна копироваться)');

  let added = 0;
  if (carved) {
    for (let i = 0; i < input.length; i++) if (input[i] >= 128 && carved[i] < 128) added++;
    if (added < 1000) fails.push(`вырезано подозрительно мало воды: ${added} px`);

    // повторное вырезание тех же полигонов не должно добавлять воду
    const again = Hydro.carveMask(carved, W, H, shapes);
    let extra = 0;
    for (let i = 0; i < carved.length; i++) if (carved[i] >= 128 && again[i] < 128) extra++;
    if (extra > 0) fails.push(`повторное вырезание добавило ${extra} px — вырезание не идемпотентно`);

    // вырезанная граница не должна быть идеально прямой стеной
    const per = shapes.reduce((s, p) => s + p.length, 0);
    if (per < 50) fails.push(`контуры подозрительно короткие: ${per} точек`);

    // Озеро меняет суша/вода, но не должно тайком создавать второй рельеф.
    // На клетках, оставшихся сушей, высота обязана совпасть побитово со сборкой
    // без вырезания озёр. Иначе озеро и реки рассчитаны из разных источников.
    let terrainChanged = 0;
    let maxTerrainDelta = 0;
    const land = hydro._dbg && hydro._dbg.land;
    if (!land) {
      fails.push('нет debug-сетки суши для проверки единого рельефа');
    } else {
      for (let i = 0; i < land.length; i++) {
        if (!land[i]) continue;
        const d = Math.abs(hydro._elev[i] - withoutLakes._elev[i]);
        if (d > 1e-12) terrainChanged++;
        if (d > maxTerrainDelta) maxTerrainDelta = d;
      }
      if (terrainChanged) fails.push(`после вырезания озёр изменена высота ${terrainChanged} сухих клеток (max ${maxTerrainDelta})`);
    }
  }

  // Озёрность на старте: порог впадины. Меньше порог — больше мелких озёр.
  const few = Hydro.build({
    mask: world.mask, w: W, h: H, seed: SEED, rivers: 0.45, carveLakes: true,
    lakeMinShare: 0.005
  });
  const many = Hydro.build({
    mask: world.mask, w: W, h: H, seed: SEED, rivers: 0.45, carveLakes: true,
    lakeMinShare: 0.00001
  });
  if (!(few.stats.lakesCarved <= hydro.stats.lakesCarved)) {
    fails.push(`высокий порог дал больше озёр: ${few.stats.lakesCarved} > ${hydro.stats.lakesCarved}`);
  }
  if (!(many.stats.lakesCarved >= hydro.stats.lakesCarved)) {
    fails.push(`низкий порог дал меньше озёр: ${many.stats.lakesCarved} < ${hydro.stats.lakesCarved}`);
  }

  console.log(JSON.stringify({
    ok: fails.length === 0,
    seed: SEED,
    lakesCarved: hydro.stats.lakesCarved,
    lakesFew: few.stats.lakesCarved,
    lakesMany: many.stats.lakesCarved,
    carvedWater: added,
    shapes: shapes.length,
    fails
  }, null, 2));
  if (fails.length) process.exit(1);
})();
