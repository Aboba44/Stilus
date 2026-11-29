'use strict';

/**
 * Обхват берега: область страны пересекается с сушей, граница идёт по берегу.
 *
 * Синтетические маски, чтобы проверять геометрию, а не генератор: остров,
 * архипелаг, озеро-дырка, область целиком на суше, область целиком в море.
 * Проверяются площадь и отклонение контура от настоящего берега, число частей,
 * детерминизм и работа с шагом сетки 2.
 *
 * Запуск: node scripts/tests/coastsnap.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..', '..');
global.window = {};
for (const file of ['countries.js', 'coastsnap.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(root, 'src', 'js', file), 'utf8'), { filename: file });
}

const { Countries, CoastSnap } = global.window.AF;
const out = { fails: [] };
const fail = (msg) => out.fails.push(msg);
const ok = (cond, msg) => {
  if (!cond) fail(msg);
};

const shoelace = (pts) => {
  let s = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    s += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1];
  }
  return Math.abs(s / 2);
};

/** Маска суши: прямоугольник плюс/минус круги. */
function makeMask(w, h, land, holes = []) {
  const mask = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let inside = false;
      for (const r of land) {
        if (x >= r[0] && x <= r[2] && y >= r[1] && y <= r[3]) inside = true;
      }
      for (const c of land) {
        if (c.length === 3 && Math.hypot(x - c[0], y - c[1]) <= c[2]) inside = true;
      }
      if (!inside) continue;
      for (const c of holes) {
        if (Math.hypot(x - c[0], y - c[1]) <= c[2]) inside = false;
      }
      if (inside) mask[y * w + x] = 255;
    }
  }
  return mask;
}

const square = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

// ------------------------------------------------------------------ остров

const W = 400;
const H = 300;
const island = makeMask(W, H, [[200, 150, 100]]);
const big = [square(40, 40, 360, 260)];

const t0 = Date.now();
const res = CoastSnap.snap(big, island, W, H);
const snapMs = Date.now() - t0;
out.island = {
  parts: res ? res.parts.length : null,
  step: res ? res.step : null,
  cells: res ? res.cells : null,
  ms: snapMs,
  area: res && res.parts[0] ? Math.round(shoelace(res.parts[0])) : null,
  points: res && res.parts[0] ? res.parts[0].length : 0
};
ok(res && res.parts.length === 1, 'остров не дал одну часть: ' + (res ? res.parts.length : 'null'));
const expectedArea = Math.PI * 100 * 100;
if (res && res.parts[0]) {
  const area = shoelace(res.parts[0]);
  out.island.areaError = +((Math.abs(area - expectedArea) / expectedArea) * 100).toFixed(2);
  ok(out.island.areaError < 8, `площадь острова разошлась на ${out.island.areaError} %`);
  let maxDev = 0;
  for (const p of res.parts[0]) {
    maxDev = Math.max(maxDev, Math.abs(Math.hypot(p[0] - 200, p[1] - 150) - 100));
  }
  out.island.maxDev = +maxDev.toFixed(2);
  ok(maxDev < 2.5, 'контур отошёл от берега больше чем на 2.5 px: ' + maxDev);
}

// --------------------------------------------------------------- архипелаг

const two = makeMask(W, H, [[110, 150, 60], [300, 150, 40]]);
const resTwo = CoastSnap.snap([square(20, 40, 380, 260)], two, W, H);
out.archipelago = {
  parts: resTwo ? resTwo.parts.length : null,
  areas: resTwo ? resTwo.parts.map((p) => Math.round(shoelace(p))) : []
};
ok(resTwo && resTwo.parts.length === 2, 'архипелаг не дал две части: ' + (resTwo ? resTwo.parts.length : 'null'));
if (resTwo && resTwo.parts.length === 2) {
  const areas = resTwo.parts.map((p) => shoelace(p)).sort((a, b) => a - b);
  const expected = [Math.PI * 40 * 40, Math.PI * 60 * 60];
  ok(Math.abs(areas[0] - expected[0]) / expected[0] < 0.1, 'площадь малого острова разошлась');
  ok(Math.abs(areas[1] - expected[1]) / expected[1] < 0.1, 'площадь большого острова разошлась');
}

// ------------------------------------------------------- область целиком на суше

const onLand = CoastSnap.snap([square(180, 130, 220, 170)], island, W, H);
out.fastPath = { result: onLand };
ok(onLand === null, 'контур целиком на суше не вернул null (быстрый путь не сработал)');

// ------------------------------------------------------------ всё в море

const inSea = CoastSnap.snap([square(5, 5, 40, 40)], island, W, H);
out.allWater = { result: inSea, parts: inSea ? inSea.parts.length : null };
ok(inSea && inSea.parts.length === 0, 'область в море должна дать пустой список частей');

// ------------------------------------------------------------------ озеро

const lakeX = 200;
const lakeY = 150;
const lakeR = 40;
const withLake = makeMask(W, H, [[60, 50, 340, 250]], [[lakeX, lakeY, lakeR]]);
const resLake = CoastSnap.snap([square(60, 50, 340, 250)], withLake, W, H);
out.lake = {
  parts: resLake ? resLake.parts.length : null,
  areas: resLake ? resLake.parts.map((p) => Math.round(shoelace(p))).sort((a, b) => b - a) : []
};
ok(resLake && resLake.parts.length === 2, 'озеро-дырка не дала вторую петлю: ' + (resLake ? resLake.parts.length : 'null'));
if (resLake && resLake.parts.length === 2) {
  const areas = resLake.parts.map((p) => shoelace(p)).sort((a, b) => b - a);
  // Внешняя петля обходит весь прямоугольник: дырка — отдельная петля, а не
  // вычитание из площади (для границы это правильно: линия идёт и по озеру).
  const outerExpected = 280 * 200;
  ok(Math.abs(areas[0] - outerExpected) / outerExpected < 0.03, 'внешняя площадь с озером разошлась');
  ok(Math.abs(areas[1] - Math.PI * lakeR * lakeR) / (Math.PI * lakeR * lakeR) < 0.12, 'площадь петли вокруг озера разошлась');
  out.lake.holeArea = Math.round(areas[1]);
}

// ------------------------------------------------------------ шаг сетки 2

const resStep2 = CoastSnap.snap(big, island, W, H, { step: 2 });
out.step2 = {
  parts: resStep2 ? resStep2.parts.length : null,
  step: resStep2 ? resStep2.step : null,
  area: resStep2 && resStep2.parts[0] ? Math.round(shoelace(resStep2.parts[0])) : null
};
ok(resStep2 && resStep2.parts.length === 1, 'шаг 2 сломал число частей');
if (resStep2 && resStep2.parts[0]) {
  const err = Math.abs(shoelace(resStep2.parts[0]) - expectedArea) / expectedArea;
  out.step2.areaError = +(err * 100).toFixed(2);
  ok(err < 0.08, 'шаг 2 дал площадь с ошибкой ' + out.step2.areaError + ' %');
}

// ------------------------------------------------------------ детерминизм

const a1 = JSON.stringify(CoastSnap.snap(big, island, W, H));
const a2 = JSON.stringify(CoastSnap.snap(big, island, W, H));
out.deterministic = a1 === a2;
ok(out.deterministic, 'повторный обхват дал другой результат');

// ------------------------------------------------------------- цена на 2 Мп

const BW = 1600;
const BH = 1200;
const bigMask = makeMask(BW, BH, [[800, 600, 420]]);
const t1 = Date.now();
const bigRes = CoastSnap.snap([square(20, 20, 1580, 1180)], bigMask, BW, BH);
out.big = {
  ms: Date.now() - t1,
  parts: bigRes ? bigRes.parts.length : null,
  step: bigRes ? bigRes.step : null,
  cells: bigRes ? bigRes.cells : null,
  points: bigRes && bigRes.parts[0] ? bigRes.parts[0].length : 0
};
ok(bigRes && bigRes.parts.length === 1, 'большая карта: остров не обвёлся');
ok(out.big.ms < 4000, 'обхват 1600×1200 дольше 4 с: ' + out.big.ms);

out.ok = out.fails.length === 0;
console.log(JSON.stringify(out, null, 2));
if (!out.ok) process.exitCode = 1;
