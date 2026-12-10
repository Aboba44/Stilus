'use strict';

/**
 * Профиль типа мира в генераторе (`worldgen.generate`).
 *
 * Три вещи, на которых держится гибкость:
 *  - профиль, равный умолчаниям типа, даёт побитово ту же маску (старые карты
 *    и текущие проверки не сдвигаются);
 *  - другой профиль меняет силуэт;
 *  - генерация детерминирована по seed и профилю.
 *
 * Запуск: node scripts/tests/gen-profile.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..', '..');
global.window = {};
for (const file of ['appearance.js', 'mapdoc.js', 'worldgen.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(root, 'src', 'js', file), 'utf8'), { filename: file });
}

const { WorldGen, WorldTypes } = global.window.AF;
const fails = [];
const fail = (m) => fails.push(m);
const ok = (v, what) => {
  if (!v) fail(what);
};
const sameMask = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)) === 0;

const base = {
  w: 480, h: 320, seed: 20261202, landShare: 0.3, worldType: 'clusters',
  clusters: 3, continents: 5, plates: 8, islands: 0.5, coast: 0.6,
  rivers: 0, lakes: 50, islandFragment: 0.6, islandElongation: 0.55
};

const clusters = WorldTypes.clusters;
const defaultProfile = {
  massDecay: clusters.massDecay,
  mainSize: clusters.mainSize,
  islandGain: clusters.islandGain,
  islandShare: clusters.islandShare,
  islandSize: clusters.islandSize
};

(async () => {
  const plain = await WorldGen.generate(base, () => {});
  const explicit = await WorldGen.generate(Object.assign({}, base, { profile: defaultProfile }), () => {});
  ok(sameMask(plain.mask, explicit.mask), 'профиль по умолчанию не меняет маску');

  const again = await WorldGen.generate(Object.assign({}, base, { profile: defaultProfile }), () => {});
  ok(sameMask(explicit.mask, again.mask), 'профиль детерминирован');

  const custom = await WorldGen.generate(Object.assign({}, base, {
    profile: { massDecay: 1.1, mainSize: 2.2, islandGain: 2.4, islandShare: 0.4, islandSize: 2.2 }
  }), () => {});
  ok(!sameMask(plain.mask, custom.mask), 'другой профиль меняет маску');

  // мусор в профиле не должен ломать генерацию: значения ограничиваются
  const junk = await WorldGen.generate(Object.assign({}, base, {
    profile: { massDecay: 99, mainSize: -5, islandGain: 'нет', islandShare: 5, islandSize: null }
  }), () => {});
  ok(junk && junk.mask && junk.mask.length === base.w * base.h, 'мусор в профиле не ломает мир');

  ok(plain.stats.nuclei === 15 && !plain.params.continentsMode, 'старый формат даёт пять ядер на скопление');
  const modern = { ...base, continentsMode: 'total' };
  for (const seed of [7, 777, 4242]) {
    const world = await WorldGen.generate({ ...modern, seed, continents: 7 });
    const distribution = world.stats.continentsByCluster.slice().sort().join(',');
    ok(world.stats.nuclei === 7 && distribution === '2,2,3', 'семь ядер в трёх скоплениях, seed=' + seed);
    ok(world.params.continents === 7 && world.params.continentsMode === 'total', 'новый формат записывается в карту');
  }
  const single = await WorldGen.generate({ ...modern, clusters: 5, continents: 1 });
  ok(single.params.clusters === 1 && single.stats.nuclei === 1, 'пять скоплений ограничиваются одним материком');
  const fewPlates = await WorldGen.generate({ ...modern, clusters: 5, continents: 7, plates: 3 });
  ok(fewPlates.stats.nuclei === 7, 'три плиты не уменьшают общее число материков');
  for (const id of ['pangaea', 'supercontinent']) {
    const preset = WorldTypes[id];
    const opts = { ...base, landShare: preset.land / 100, worldType: id, clusters: 1, continents: preset.continents };
    const before = await WorldGen.generate(opts);
    const after = await WorldGen.generate({ ...opts, continentsMode: 'total' });
    ok(sameMask(before.mask, after.mask), 'силуэт сохраняется у ' + id);
  }
  const archipelago = WorldTypes.archipelago;
  const islandOpts = {
    ...modern, landShare: archipelago.land / 100, clusters: archipelago.clusters,
    continents: archipelago.continents, silhouette: archipelago.silhouette,
    profile: { ...archipelago, islandShare: archipelago.referenceIslandShare }
  };
  const builtIn = await WorldGen.generate({ ...islandOpts, worldType: 'archipelago' });
  const savedType = await WorldGen.generate({ ...islandOpts, worldType: 'user-islands' });
  ok(savedType.params.silhouette === 'islands' && sameMask(builtIn.mask, savedType.mask),
    'свой тип сохраняет силуэт архипелага');
  const withoutIslands = await WorldGen.generate({ ...islandOpts, worldType: 'archipelago', islands: 0 });
  ok(withoutIslands.stats.islandCapsules === 0, 'островной референс учитывает отключение островов');

  if (fails.length) {
    console.error('ПРОВАЛЫ:');
    for (const f of fails) console.error('  ✗ ' + f);
    process.exit(1);
  }
  console.log('gen-profile: ок — обратная совместимость, число материков, профиль и сохранение силуэта');
})();
