'use strict';

/**
 * Headless-проверка кисти озера: шероховатость и детализация должны менять
 * берег, а не быть мёртвыми ползунками.
 *
 * Красим один и тот же мазок по суше с rough=0 и rough=1: у изрезанного берега
 * при той же площади заметно длиннее кромка (больше воды граничит с сушей).
 * Детализация меняет сам рисунок: мазки с detail=1 и detail=6 не совпадают.
 *
 * Запуск: node scripts/tests/lake-brush.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..', '..');

global.window = {};
global.document = { createElement: () => ({ width: 0, height: 0, getContext: () => null }) };
for (const file of ['appearance.js', 'mapdoc.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(root, 'src', 'js', file), 'utf8'), { filename: file });
}
const { MapDoc, PRESETS } = global.window.AF;

const W = 400;
const H = 300;

function paint(opts) {
  const doc = new MapDoc(W, H, PRESETS[0]);
  doc.seed = 12345;
  doc.mask.fill(255);
  doc.paintSegment(140, 150, 260, 150, {
    radius: 60, strength: 1, softness: 0.2, mode: 'water',
    rough: 0, detail: 1, ...opts
  });
  return doc.mask;
}

/** Вода, её кромка (вода рядом с сушей) и «изрезанность» кромки. */
function edge(mask) {
  let water = 0;
  let border = 0;
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      if (mask[i] >= 128) continue;
      water++;
      if (mask[i - 1] >= 128 || mask[i + 1] >= 128 || mask[i - W] >= 128 || mask[i + W] >= 128) border++;
    }
  }
  return { water, border, ratio: +(border / Math.sqrt(Math.max(1, water))).toFixed(3) };
}

function diff(a, b) {
  let d = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) d++;
  return d;
}

(function () {
  const fails = [];
  const smooth = paint({ rough: 0, detail: 1 });
  const rough = paint({ rough: 1, detail: 6 });
  const e0 = edge(smooth);
  const e1 = edge(rough);
  if (e0.water < 500) fails.push(`мазок не вырезал воду: ${e0.water} px`);
  if (e0.border < 50) fails.push(`нет кромки у гладкого мазка: ${e0.border}`);
  if (!(e1.water > 200)) fails.push(`шершавый мазок не вырезал воду: ${e1.water} px`);
  if (!(e1.ratio > e0.ratio * 1.15)) {
    fails.push(`шероховатость не изрезала берег: кромка ${e0.ratio} → ${e1.ratio}`);
  }

  // Детализация — другой рисунок при той же шероховатости.
  const detail1 = paint({ rough: 1, detail: 1 });
  const detail6 = paint({ rough: 1, detail: 6 });
  const d = diff(detail1, detail6);
  if (d < 200) fails.push(`детализация не меняет рисунок: ${d} px`);

  // Детерминизм: тот же вызов — та же маска.
  const again = paint({ rough: 1, detail: 6 });
  const same = diff(again, rough);
  if (same !== 0) fails.push(`кисть недетерминирована: ${same} px`);

  console.log(JSON.stringify({
    ok: fails.length === 0,
    smooth: e0,
    rough: e1,
    detailDiff: d,
    fails
  }, null, 2));
  if (fails.length) process.exit(1);
})();
