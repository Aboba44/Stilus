'use strict';

/**
 * Headless-проверка формы озёр: прямых «линеек» в береговой линии быть не должно.
 *
 * Раньше контур озера строился marching squares по уровню перелива, и на плоском
 * плато (где высота ровна уровню) контур шёл по прямой — десятки пикселей без
 * единого поворота. Теперь контур дополнительно извивается фрактальным шумом по
 * мировым координатам (`hydro.js: wobbleClosed`), поэтому длинных прямых хорд
 * не остаётся.
 *
 * Запуск: node scripts/tests/lakes-shape.js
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
const MIN_AREA = 2000;
const MAX_RUN = 45;       // самый длинный участок с поворотом < 2° (px)
const MAX_SHARE = 0.15;   // доля периметра в таких участках >= 30 px

function turnAngle(ax, ay, bx, by, cx, cy) {
  const v1x = bx - ax, v1y = by - ay;
  const v2x = cx - bx, v2y = cy - by;
  const l1 = Math.hypot(v1x, v1y), l2 = Math.hypot(v2x, v2y);
  if (l1 < 1e-9 || l2 < 1e-9) return 0;
  return Math.atan2(v1x * v2y - v1y * v2x, v1x * v2x + v1y * v2y);
}

function straightness(pts) {
  const n = pts.length;
  if (n < 3) return { longest: 0, share: 0 };
  let per = 0;
  for (let i = 0; i < n; i++) per += Math.hypot(pts[i][0] - pts[(i + 1) % n][0], pts[i][1] - pts[(i + 1) % n][1]);
  let longest = 0;
  let longSum = 0;
  let run = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[(i - 1 + n) % n];
    const b = pts[i];
    const c = pts[(i + 1) % n];
    const seg = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const ang = Math.abs(turnAngle(a[0], a[1], b[0], b[1], c[0], c[1]));
    if (ang < (2 * Math.PI) / 180) {
      run += seg;
      if (run > longest) longest = run;
    } else {
      if (run >= 30) longSum += run;
      run = 0;
    }
  }
  if (run >= 30) longSum += run;
  return { longest: +longest.toFixed(1), share: +(longSum / per).toFixed(3), per: Math.round(per) };
}

(async () => {
  const world = await WorldGen.generate({
    w: W, h: H, seed: SEED, worldType: 'pangaea', landShare: 0.45,
    clusters: 1, continents: 5, plates: 10, islands: 0.35, coast: 0.65, rivers: 0
  }, () => {});
  const hydro = Hydro.build({ mask: world.mask, w: W, h: H, seed: SEED, rivers: 0.45, carveLakes: true });
  // Контуры вырезанных озёр: в маску они уже залиты, но форму проверяем по полигонам.
  const shapes = hydro._lakeShapes || [];

  const rows = [];
  let maxLongest = 0;
  let maxShare = 0;
  for (const pts of shapes) {
    if (!pts || pts.length < 3) continue;
    let area = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      area += a[0] * b[1] - b[0] * a[1];
    }
    area = Math.abs(area) * 0.5;
    if (area < MIN_AREA) continue;
    const s = straightness(pts);
    rows.push({ area: Math.round(area), ...s });
    if (s.longest > maxLongest) maxLongest = s.longest;
    if (s.share > maxShare) maxShare = s.share;
  }
  rows.sort((a, b) => b.longest - a.longest);

  const fails = [];
  if (maxLongest > MAX_RUN) fails.push(`прямая кромка ${maxLongest} px (порог ${MAX_RUN})`);
  if (maxShare > MAX_SHARE) fails.push(`доля прямых участков ${maxShare} (порог ${MAX_SHARE})`);

  console.log(JSON.stringify({
    ok: fails.length === 0,
    seed: SEED,
    lakes: rows.length,
    maxLongest,
    maxShare,
    fails,
    top: rows.slice(0, 6)
  }, null, 2));
  if (fails.length) process.exit(1);
})();
