'use strict';

/**
 * Выделение области и перенос суши: геометрия, мягкий край, вырезание,
 * вставка, повторный проход драга, обрезка по краю листа.
 *
 * Запуск: node scripts/tests/region.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..', '..');

global.window = {};
for (const file of ['region.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(root, 'src', 'js', file), 'utf8'), { filename: file });
}

const { Region } = global.window.AF;

const out = { fails: [] };
const fail = (msg) => out.fails.push(msg);
const ok = (cond, msg) => {
  if (!cond) fail(msg);
};

const W = 220;
const H = 140;

/** Круг суши с мягким краем: покрытие 255 в центре, 0 за радиусом. */
function disc(w, h, cx, cy, r) {
  const mask = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const d = Math.hypot(x - cx, y - cy);
      const v = Math.max(0, Math.min(1, (r - d) / 2));
      mask[y * w + x] = Math.round(v * 255);
    }
  }
  return mask;
}

function landTotal(mask) {
  let s = 0;
  for (let i = 0; i < mask.length; i++) s += mask[i];
  return s / 255;
}

const square = [[40, 30], [140, 30], [140, 110], [40, 110]];

// 1. Прямоугольник полигона.
{
  const r = Region.bboxOf(square, W, H);
  ok(r && r.x0 === 40 && r.y0 === 30 && r.x1 === 141 && r.y1 === 111, 'bbox охватывает полигон: ' + JSON.stringify(r));
  const big = Region.bboxOf([[-50, -50], [W + 80, H + 80]], W, H);
  ok(big && big.x0 === 0 && big.y0 === 0 && big.x1 === W && big.y1 === H, 'bbox обрезан по листу');
  ok(Region.bboxOf([[5, 5], [6, 6]], W, H) !== null, 'крошечный полигон даёт прямоугольник');
}

// 2. Попадание точки.
{
  ok(Region.pointInPoly(square, 90, 70), 'точка внутри');
  ok(!Region.pointInPoly(square, 10, 70), 'точка снаружи');
  ok(!Region.pointInPoly(square, 190, 70), 'точка справа снаружи');
}

// 3. Покрытие: середина полная, снаружи ноль, край мягкий.
{
  const rect = Region.bboxOf(square, W, H);
  const cov = Region.coverage(square, rect);
  const rw = rect.x1 - rect.x0;
  ok(cov[70 * rw + 50] === 255, 'внутри покрытие 255, а не ' + cov[70 * rw + 50]);
  ok(cov[0] === 255, 'угловой пиксель на целой границе покрыт полностью, а не ' + cov[0]);
  // Наклонный край обязан давать дробное покрытие: иначе на срезе лестница.
  const tilt = [[50.3, 40.7], [130.4, 60.2], [110.1, 120.6], [30.9, 90.4]];
  const trect = Region.bboxOf(tilt, W, H);
  const tcov = Region.coverage(tilt, trect);
  let partial = 0;
  for (let i = 0; i < tcov.length; i++) if (tcov[i] > 0 && tcov[i] < 255) partial++;
  ok(partial > 20, 'наклонный край даёт мягкие пиксели, их ' + partial);
}

// 4. Вырезание: суша уходит в кусок и исчезает на месте, сумма сохраняется.
{
  const mask = disc(W, H, 90, 70, 40);
  const before = landTotal(mask);
  const sel = Region.cut(mask, W, H, square);
  ok(sel && sel.piece, 'кусок получен');
  const piece = Region.landArea(sel);
  const after = landTotal(mask);
  ok(Math.abs(before - after - piece) < 1.5, `сумма сохранилась: было ${before.toFixed(1)}, осталось ${after.toFixed(1)}, кусок ${piece.toFixed(1)}`);
  ok(piece > 0, 'кусок не пустой');
  ok(mask[(70 * W) + 90] === 0, 'в центре вырезанного места суши нет');
  ok(mask[(10 * W) + 20] === 0 && mask[(70 * W) + 200] === 0, 'за пределами выделения ничего не тронуто');
}

// 5. Вставка со сдвигом: источник пуст, цель полна, сумма та же.
{
  const mask = disc(W, H, 60, 70, 30);
  const before = landTotal(mask);
  const sel = Region.cut(mask, W, H, square);
  const dest = Region.paste(mask, W, H, sel, 60, 0);
  ok(dest && dest.x0 === 100 && dest.y0 === 30, 'прямоугольник вставки: ' + JSON.stringify(dest));
  ok(mask[(70 * W) + 120] > 200, 'на новом месте суша есть');
  ok(mask[(70 * W) + 60] === 0, 'на старом месте суши нет');
  ok(Math.abs(landTotal(mask) - before) < 1.5, 'перенос не потерял и не добавил сушу');
}

// 6. Вставка поверх чужой суши её не съедает (максимум, а не замена).
{
  const mask = disc(W, H, 60, 70, 30);
  // вторая земля там, куда кладём
  for (let y = 20; y < 120; y++) {
    for (let x = 110; x < 210; x++) mask[y * W + x] = 255;
  }
  const sel = Region.cut(mask, W, H, square);
  Region.paste(mask, W, H, sel, 60, 0);
  ok(mask[(70 * W) + 200] === 255, 'чужая суша на месте');
  ok(mask[(70 * W) + 120] === 255, 'в наложении суша полная');
}

// 7. Повторный проход драга не вычитает пиксель дважды.
{
  const base = disc(W, H, 90, 70, 40);
  const mask = base.slice();
  const sel = Region.pieceOf(mask, W, H, square);
  Region.clearSource(mask, base, W, sel);
  const once = landTotal(mask);
  Region.clearSource(mask, base, W, sel);
  Region.clearSource(mask, base, W, sel);
  ok(Math.abs(landTotal(mask) - once) < 0.01, 'источник стабилен при повторном проходе');
  ok(Math.abs(once + Region.landArea(sel) - landTotal(base)) < 1.5, 'источник = база минус кусок');
}

// 8. Стереть уже вырезанное — не уходит в минус и не портит соседей.
{
  const mask = disc(W, H, 90, 70, 40);
  const sel = Region.cut(mask, W, H, square);
  const snapshot = mask.slice();
  Region.eraseBySel(mask, W, sel);
  let diff = 0;
  for (let i = 0; i < mask.length; i++) if (mask[i] !== snapshot[i]) diff++;
  ok(diff === 0, 'повторное вырезание ничего не меняет, отличий ' + diff);
}

// 9. Обрезка по краю листа.
{
  const mask = disc(W, H, 190, 70, 40);
  const near = [[150, 20], [230, 20], [230, 130], [150, 130]];
  const sel = Region.cut(mask, W, H, near);
  const dest = Region.paste(mask, W, H, sel, 60, 0);
  ok(dest && dest.x1 === W, 'вставка обрезана по правому краю: ' + JSON.stringify(dest));
  const dest2 = Region.paste(mask, W, H, sel, -400, 0);
  ok(dest2 === null, 'вставка целиком за листом ничего не рисует');
  ok(Region.shiftRect({ x0: 0, y0: 0, x1: 100, y1: 100 }, -200, 0, W, H) === null, 'сдвиг за лист даёт null');
}

// 10. Площадь.
{
  const rect = Region.bboxOf(square, W, H);
  const cov = Region.coverage(square, rect);
  const a = Region.area({ cov });
  ok(Math.abs(a - 100 * 80) < 100, 'площадь квадрата 100×80 = ' + a.toFixed(1));
}

const failed = out.fails.length;
console.log(JSON.stringify({ ok: !failed, fails: out.fails }, null, 2));
process.exit(failed ? 1 : 0);
