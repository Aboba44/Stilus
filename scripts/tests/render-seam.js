'use strict';

/**
 * Проверка шва «сгенерированная земля ↔ нарисованная кистью».
 *
 * Суша должна рисоваться одним кодом: ровный цвет палитры плюс едва заметное
 * зерно. Так выглядит сгенерированная земля, и так же обязан выглядеть мазок,
 * иначе на стыке виден шов: у мира гладкое пятно, у кисти — фактурное.
 *
 * Скрипт берёт два участка суши — сгенерированный и нарисованный — и требует,
 * чтобы средний цвет совпадал, а разброс (то есть «фактурность») был маленьким
 * у обоих. Если кто-то снова добавит одной ветке пятна и растительность, тест
 * упадёт.
 *
 * node scripts/tests/render-seam.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..', '..');

// mapdoc.js создаёт canvas только при экспорте — здесь достаточно заглушки
global.window = {};
global.document = { createElement: () => ({ width: 0, height: 0, getContext: () => null }) };

for (const file of ['appearance.js', 'mapdoc.js', 'worldgen.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(root, 'src', 'js', file), 'utf8'), { filename: file });
}

const { MapDoc, PRESETS, WorldGen } = global.window.AF;

const W = 900;
const H = 600;
const SEED = 20261127;
const PATCH = 64;

function patchStats(img, x0, y0, size) {
  const sum = [0, 0, 0];
  const sum2 = [0, 0, 0];
  let n = 0;
  for (let y = y0; y < y0 + size; y++) {
    for (let x = x0; x < x0 + size; x++) {
      const p = (y * img.width + x) * 4;
      for (let k = 0; k < 3; k++) {
        const v = img.data[p + k];
        sum[k] += v;
        sum2[k] += v * v;
      }
      n++;
    }
  }
  return [0, 1, 2].map((k) => {
    const mean = sum[k] / n;
    return { mean: +mean.toFixed(2), std: +Math.sqrt(Math.max(0, sum2[k] / n - mean * mean)).toFixed(2) };
  });
}

/**
 * Точка глубоко внутри суши: плотная маска и запас до берега со всех сторон —
 * иначе в патч попадёт береговая тень и разброс вырастет не из-за текстуры.
 */
function findDeepLand(doc, fromY, toY, minCoast, minMask, size) {
  const half = doc.SDF_STRIDE;
  const need = minMask == null ? 250 : minMask;
  const s = size || PATCH;
  const sdfAt = (x, y) => {
    const gx = Math.min(doc.sdfW - 1, Math.max(0, Math.floor(x / half)));
    const gy = Math.min(doc.sdfH - 1, Math.max(0, Math.floor(y / half)));
    return doc.sdfHalf[gy * doc.sdfW + gx];
  };
  for (let y = Math.max(s / 2, fromY); y < toY; y += 5) {
    for (let x = s / 2; x < doc.w - s / 2; x += 6) {
      const i = y * doc.w + x;
      if (doc.mask[i] < need) continue;
      if (sdfAt(x, y) < minCoast) continue;
      // весь квадрат патча должен быть плотной сушей
      let ok = true;
      for (let yy = y - s / 2; yy <= y + s / 2 && ok; yy += 4) {
        for (let xx = x - s / 2; xx <= x + s / 2; xx += 4) {
          if (doc.mask[yy * doc.w + xx] < need) {
            ok = false;
            break;
          }
        }
      }
      if (!ok) continue;
      // углы не должны задевать береговую тень (она тянется ~22 px)
      if (Math.min(
        sdfAt(x - s / 2, y - s / 2), sdfAt(x + s / 2, y - s / 2),
        sdfAt(x - s / 2, y + s / 2), sdfAt(x + s / 2, y + s / 2)
      ) < 26) continue;
      return { x: x - s / 2, y: y - s / 2, cx: x, cy: y, size: s };
    }
  }
  return null;
}

(async () => {
  const out = { patch: PATCH };
  const world = await WorldGen.generate(
    {
      w: W, h: H, seed: SEED, landShare: 0.45, worldType: 'pangaea',
      clusters: 3, continents: 5, plates: 10, islands: 0.5, coast: 0.6, rivers: 0.4
    },
    () => {}
  );
  // реки и озёра — тёмные пиксели; они не про цвет суши, поэтому гасим их,
  // иначе статистика сравнивает ещё и русла
  world.river.fill(0);

  const doc = new MapDoc(W, H, PRESETS[0]);
  doc.seed = SEED;
  doc.applyWorld(world);
  doc.rebuildSdfAll();

  const generated = findDeepLand(doc, 40, H / 2, 70);
  if (!generated) {
    console.log(JSON.stringify({ ok: false, error: 'не нашёл участок сгенерированной суши' }));
    process.exitCode = 1;
    return;
  }

  // Нижнюю полосу очищаем, чтобы сравнить мазок именно с исходной сушей.
  doc.mask.fill(0, (H - 200) * W);
  // три полосы внахлёст, чтобы середина набрала плотную маску
  const cy = H - 80;
  for (const dy of [-40, 0, 40]) {
    doc.paintSegment(100, cy + dy, W - 100, cy + dy, {
      radius: 90, strength: 1, softness: 0.05, mode: 'land'
    });
  }
  doc.rebuildSdfAll();

  // Маска мазка редко доходит до 255 — для рендера это не важно: всё, что
  // выше 128, уже суша, а от берега мы держимся на 40 px.
  const painted = findDeepLand(doc, cy - 60, cy + 60, 38, 150, 40);
  if (!painted) {
    console.log(JSON.stringify({ ok: false, error: 'не нашёл участок нарисованной суши' }));
    process.exitCode = 1;
    return;
  }

  const img = { width: W, height: H, data: new Uint8ClampedArray(W * H * 4) };
  doc.renderInto(img, W, H, 0, 0, 1);

  const a = patchStats(img, generated.x, generated.y, generated.size);
  const b = patchStats(img, painted.x, painted.y, painted.size);
  const meanDiff = a.map((v, k) => +Math.abs(v.mean - b[k].mean).toFixed(2));
  const stdRatio = a.map((v, k) => +(b[k].std / Math.max(0.01, v.std)).toFixed(2));
  const maxStd = +Math.max(...a.map((v) => v.std), ...b.map((v) => v.std)).toFixed(2);

  out.generated = { at: [generated.cx, generated.cy], size: generated.size, rgb: a };
  out.painted = { at: [painted.cx, painted.cy], size: painted.size, rgb: b };
  out.meanDiff = meanDiff;
  out.stdRatio = stdRatio;
  out.maxStd = maxStd;
  out.fails = [];
  if (Math.max(...meanDiff) > 3) out.fails.push('средний цвет суши отличается больше чем на 3');
  // ровная суша: только зерно, поэтому разброс в пределах пары единиц
  if (maxStd > 3.5) out.fails.push('суша не ровная: разброс ' + maxStd);
  if (stdRatio.some((r) => r < 0.5 || r > 2)) out.fails.push('один участок фактурнее другого вдвое');
  out.ok = out.fails.length === 0;
  if (!out.ok) process.exitCode = 1;
  console.log(JSON.stringify(out, null, 2));
})();
