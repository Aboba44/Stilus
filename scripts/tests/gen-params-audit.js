'use strict';

/**
 * Аудит ползунков стартового экрана.
 *
 * Меняет ОДИН параметр за прогон, несколько seed-ов, и печатает метрики
 * силуэта. По ним видно, влияет ли ползунок на карту и в какую сторону.
 *
 *   node scripts/tests/gen-params-audit.js [--quick]
 *
 * Метрики:
 *   major    — сколько массивов суши занимают >= 3 % всей суши (это «материки»);
 *   largest  — доля суши в крупнейшем массиве (1.0 = всё слиплось);
 *   comps    — всего отдельных массивов (материки + острова + крошки);
 *   perLand  — береговых пикселей на пиксель суши (изрезанность берега);
 *   elong    — средняя вытянутость заметных островов.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { analyzeLand } = require('../lib/metrics');

const root = path.resolve(__dirname, '..', '..');
global.window = {};
global.document = { createElement: () => ({ width: 0, height: 0, getContext: () => null }) };
for (const file of ['appearance.js', 'mapdoc.js', 'worldgen.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(root, 'src', 'js', file), 'utf8'), { filename: file });
}
const { WorldGen, WorldTypes } = global.window.AF;

const QUICK = process.argv.includes('--quick');
const W = 800;
const H = 560;
const SEEDS = QUICK ? [20261205] : [20261205, 777, 424242, 91, 3141592];
const PRESET = WorldTypes.clusters;

function base(seed, over) {
  return Object.assign({
    w: W,
    h: H,
    seed,
    landShare: PRESET.land / 100,
    worldType: 'clusters',
    clusters: PRESET.clusters,
    continents: PRESET.continents,
    plates: 12,
    islands: 0.55,
    islandFragment: 0.55,
    islandElongation: 0.5,
    coast: 0.65,
    rivers: 0,
    profile: {
      massDecay: PRESET.massDecay,
      mainSize: PRESET.mainSize,
      islandGain: PRESET.islandGain,
      islandShare: PRESET.islandShare,
      islandSize: PRESET.islandSize
    }
  }, over);
}

const median = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];

async function measure(over) {
  const acc = { major: [], largest: [], comps: [], perLand: [], elong: [], sites: [] };
  for (const seed of SEEDS) {
    const world = await WorldGen.generate(base(seed, over), () => {});
    const m = analyzeLand(world.mask, W, H, { mainCount: 0 });
    const landPx = Math.round(m.landShare * W * H);
    acc.major.push(m.mainCount);
    acc.largest.push(m.largestShare);
    acc.comps.push(m.components);
    acc.perLand.push(+(m.coastPixels / Math.max(1, landPx)).toFixed(3));
    acc.elong.push(m.islandMeanElong);
    acc.sites.push(world.stats.islandSites);
  }
  const out = {};
  for (const k of Object.keys(acc)) out[k] = median(acc[k]);
  out.spread = acc.major.join('/');
  return out;
}

const fmt = (label, r) =>
  `  ${label.padEnd(18)} major=${String(r.major).padStart(2)} [${r.spread.padEnd(11)}] `
  + `largest=${r.largest.toFixed(2)} comps=${String(r.comps).padStart(3)} `
  + `coast/land=${r.perLand.toFixed(3)} elong=${r.elong.toFixed(2)} sites=${r.sites}`;

(async () => {
  console.log(`лист ${W}x${H}, seeds=${SEEDS.length}, медиана. major = массивов >=3% суши\n`);

  console.log('clusters — «Скопления»');
  for (const v of [1, 2, 3, 4, 5]) console.log(fmt(`clusters=${v}`, await measure({ clusters: v })));

  console.log('\ncontinents — «Материков в скоплении» (clusters=3)');
  for (const v of [2, 3, 4, 5, 6, 7, 8]) console.log(fmt(`continents=${v}`, await measure({ continents: v })));

  console.log('\nplates — «Литосферные плиты»');
  for (const v of [3, 6, 12, 20, 32]) console.log(fmt(`plates=${v}`, await measure({ plates: v })));

  console.log('\nland — «Суша», %');
  for (const v of [8, 15, 22, 35, 50, 60]) console.log(fmt(`land=${v}`, await measure({ landShare: v / 100 })));

  console.log('\nislands — «Острова», %');
  for (const v of [0, 20, 55, 80, 100]) console.log(fmt(`islands=${v}`, await measure({ islands: v / 100 })));

  console.log('\nislandFragment — «Дробность островов», %');
  for (const v of [0, 30, 55, 80, 100]) console.log(fmt(`fragment=${v}`, await measure({ islandFragment: v / 100 })));

  console.log('\nislandElongation — «Вытянутость островов», %');
  for (const v of [0, 30, 50, 80, 100]) console.log(fmt(`elongation=${v}`, await measure({ islandElongation: v / 100 })));

  console.log('\ncoast — «Изрезанность», %');
  for (const v of [0, 30, 65, 100]) console.log(fmt(`coast=${v}`, await measure({ coast: v / 100 })));

  console.log('\nmassDecay — «Затухание материков», %');
  for (const v of [30, 50, 75, 100, 120]) {
    console.log(fmt(`massDecay=${v}`, await measure({ profile: Object.assign({}, base(1, {}).profile, { massDecay: v / 100 }) })));
  }

  console.log('\nmainSize — «Крупность главного материка», %');
  for (const v of [30, 60, 100, 150, 200, 300]) {
    console.log(fmt(`mainSize=${v}`, await measure({ profile: Object.assign({}, base(1, {}).profile, { mainSize: v / 100 }) })));
  }

  console.log('\nislandGain — «Прирост островов», %');
  for (const v of [0, 50, 100, 200, 300]) {
    console.log(fmt(`islandGain=${v}`, await measure({ profile: Object.assign({}, base(1, {}).profile, { islandGain: v / 100 }) })));
  }

  console.log('\nislandShare — «Доля островов», %');
  for (const v of [2, 6, 12, 30, 70]) {
    console.log(fmt(`islandShare=${v}`, await measure({ profile: Object.assign({}, base(1, {}).profile, { islandShare: v / 100 }) })));
  }

  console.log('\nislandSize — «Размер островов», %');
  for (const v of [50, 100, 145, 200, 300]) {
    console.log(fmt(`islandSize=${v}`, await measure({ profile: Object.assign({}, base(1, {}).profile, { islandSize: v / 100 }) })));
  }
})();
