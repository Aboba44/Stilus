'use strict';

/**
 * Headless-проверка артефактов берега: квадратных «озёр» и прямых стен.
 *
 * Причина артефактов — рамка растеризации капсулы: за ней её отрицательное
 * поле теряется, «победитель» и локальный радиус шероховатости прыгают на краю
 * рамки, и берег получает отвесную стену. Проверка строит миры на фиксированных
 * seed, где старая версия давала квадратную воду, и падает, если артефакт
 * вернулся.
 *
 * Запуск: node scripts/tests/coast-artifacts.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..', '..');

global.window = {};
global.document = { createElement: () => ({ width: 0, height: 0, getContext: () => null }) };
for (const file of ['appearance.js', 'mapdoc.js', 'worldgen.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(root, 'src', 'js', file), 'utf8'), { filename: file });
}
const { WorldGen } = global.window.AF;

const W = 3000;
const H = 2000;
const BASE = {
  w: W,
  h: H,
  worldType: 'pangaea',
  landShare: 0.44,
  clusters: 1,
  continents: 3,
  plates: 12,
  islands: 0.55,
  islandFragment: 0.3,
  islandElongation: 0.35,
  coast: 0.65,
  rivers: 0
};
// seed 1806135632 и 777001 давали по квадратному «озеру» в старой версии.
const SEEDS = [1806135632, 777001];

/** Замкнутые водоёмы, чей прямоугольник почти целиком заполнен водой. */
function squareHoles(mask) {
  const seen = new Uint8Array(W * H);
  const stack = [];
  const out = [];
  for (let i0 = 0; i0 < W * H; i0++) {
    if (mask[i0] > 127 || seen[i0]) continue;
    let x0 = W;
    let y0 = H;
    let x1 = -1;
    let y1 = -1;
    let n = 0;
    let touch = false;
    stack.length = 0;
    stack.push(i0);
    seen[i0] = 1;
    while (stack.length) {
      const c = stack.pop();
      n++;
      const x = c % W;
      const y = (c / W) | 0;
      if (x === 0 || y === 0 || x === W - 1 || y === H - 1) touch = true;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (x > 0 && !seen[c - 1] && mask[c - 1] <= 127) { seen[c - 1] = 1; stack.push(c - 1); }
      if (x < W - 1 && !seen[c + 1] && mask[c + 1] <= 127) { seen[c + 1] = 1; stack.push(c + 1); }
      if (y > 0 && !seen[c - W] && mask[c - W] <= 127) { seen[c - W] = 1; stack.push(c - W); }
      if (y < H - 1 && !seen[c + W] && mask[c + W] <= 127) { seen[c + W] = 1; stack.push(c + W); }
    }
    if (touch) continue;
    const bw = x1 - x0 + 1;
    const bh = y1 - y0 + 1;
    const fill = n / (bw * bh);
    if (n > 200 && Math.min(bw, bh) >= 20 && fill > 0.8) {
      out.push({ n, bw, bh, fill: +fill.toFixed(2), x0, y0 });
    }
  }
  return out;
}

/** Длина самого длинного вертикального участка кромки берега. */
function longestVerticalCoast(mask) {
  let best = 0;
  for (let x = 1; x < W - 1; x++) {
    let run = 0;
    for (let y = 0; y < H; y++) {
      const a = mask[y * W + x] > 127;
      const b = mask[y * W + x - 1] > 127;
      if (a !== b) {
        run++;
        if (run > best) best = run;
      } else {
        run = 0;
      }
    }
  }
  return best;
}

(async () => {
  const fails = [];
  const rows = [];
  for (const seed of SEEDS) {
    const world = await WorldGen.generate({ ...BASE, seed }, () => {});
    const holes = squareHoles(world.mask);
    const straight = longestVerticalCoast(world.mask);
    const land = world.stats.land;
    rows.push({ seed, land: +land.toFixed(3), squareHoles: holes.length, straight, holes });
    if (holes.length) fails.push(`seed ${seed}: квадратная вода ${JSON.stringify(holes)}`);
    if (straight >= 200) fails.push(`seed ${seed}: прямая стена берега ${straight} px`);
    if (land < 0.42 || land > 0.46) fails.push(`seed ${seed}: доля суши ${land.toFixed(3)} вне 0.42–0.46`);
  }
  console.log(JSON.stringify({ ok: fails.length === 0, fails, rows }, null, 2));
  if (fails.length) process.exit(1);
})();
