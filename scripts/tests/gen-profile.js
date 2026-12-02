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

  if (fails.length) {
    console.error('ПРОВАЛЫ:');
    for (const f of fails) console.error('  ✗ ' + f);
    process.exit(1);
  }
  console.log('gen-profile: ок — умолчания побитово, свой профиль меняет мир, мусор ограничен');
})();
