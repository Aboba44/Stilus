'use strict';

/**
 * Обхват берега: превратить грубо нарисованную область страны в контуры,
 * которые лежат только на суше, а по воде идут по берегу.
 *
 * Берега как вектора в проекте нет — берег живёт в пиксельной маске. Поэтому
 * операция растровая, но разовая: результат снова вектор и дальше живёт как
 * обычный контур страны (шов на стыке тайлов не появляется).
 *
 * Порядок:
 *   1. быстрый выход, если на контуре нет воды — ручная линия не портится;
 *   2. заливка области в сетку с шагом `step` (на больших листах грубее);
 *   3. пересечение с сушей: клетка остаётся, если внутри области и суша;
 *   4. обводка границы пятна marching squares — сразу несколько петель,
 *      поэтому архипелаг становится страной из нескольких частей;
 *   5. сглаживание и упрощение.
 *
 * Озеро — это вода в маске, то есть дырка в суше. Пересечение даёт вокруг него
 * отдельную петлю, и она тоже возвращается частью: граница обходит озеро.
 * Для будущей заливки территории петлю-дырку придётся отличать от части.
 */
(function () {
  const AF = (window.AF = window.AF || {});

  function pointInContours(x, y, contours) {
    let inside = false;
    for (const pts of contours) {
      const n = pts.length;
      for (let i = 0, j = n - 1; i < n; j = i++) {
        const xi = pts[i][0];
        const yi = pts[i][1];
        const xj = pts[j][0];
        const yj = pts[j][1];
        if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi || 1e-9) + xi) inside = !inside;
      }
    }
    return inside;
  }

  /** Есть ли под контуром вода. Сэмплируем рёбра, а не только вершины. */
  function touchesWater(contours, mask, w, h, sample) {
    for (const pts of contours) {
      const n = pts.length;
      for (let i = 0; i < n; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % n];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const steps = Math.max(1, Math.ceil(len / sample));
        for (let s = 0; s <= steps; s++) {
          const t = steps ? s / steps : 0;
          const x = Math.round(a[0] + (b[0] - a[0]) * t);
          const y = Math.round(a[1] + (b[1] - a[1]) * t);
          if (x < 0 || y < 0 || x >= w || y >= h) continue;
          if (mask[y * w + x] < 128) return true;
        }
      }
    }
    return false;
  }

  /** Есть ли вода под областью: важно не только ребро, но и нутро (озеро). */
  function regionHasWater(contours, mask, w, h, step) {
    const sample = Math.max(4, step * 4);
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const pts of contours) {
      for (const p of pts) {
        if (p[0] < minX) minX = p[0];
        if (p[1] < minY) minY = p[1];
        if (p[0] > maxX) maxX = p[0];
        if (p[1] > maxY) maxY = p[1];
      }
    }
    if (!Number.isFinite(minX)) return false;
    const x0 = Math.max(0, minX);
    const y0 = Math.max(0, minY);
    const gw = Math.ceil((maxX - x0) / sample);
    const gh = Math.ceil((maxY - y0) / sample);
    for (let gy = 0; gy < gh; gy++) {
      const wy = y0 + (gy + 0.5) * sample;
      const xs = [];
      for (const pts of contours) {
        const n = pts.length;
        for (let i = 0, j = n - 1; i < n; j = i++) {
          const yi = pts[i][1];
          const yj = pts[j][1];
          if ((yi > wy) === (yj > wy)) continue;
          const xi = pts[i][0];
          const xj = pts[j][0];
          xs.push(xi + ((wy - yi) * (xj - xi)) / (yj - yi || 1e-9));
        }
      }
      if (xs.length < 2) continue;
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const left = xs[k];
        const right = xs[k + 1];
        if (!(right > left)) continue;
        const i0 = Math.max(0, Math.ceil((left - x0) / sample - 0.5));
        const i1 = Math.min(gw - 1, Math.floor((right - x0) / sample - 0.5));
        for (let gx = i0; gx <= i1; gx++) {
          const wx = Math.round(x0 + (gx + 0.5) * sample);
          const my = Math.round(wy);
          if (wx < 0 || my < 0 || wx >= w || my >= h) continue;
          if (mask[my * w + wx] < 128) return true;
        }
      }
    }
    return false;
  }

  function shoelace(pts) {
    let sum = 0;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      sum += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1];
    }
    return sum / 2;
  }

  function smoothLoop(pts, passes) {
    let cur = pts;
    for (let p = 0; p < passes; p++) {
      if (cur.length < 5) return cur;
      const out = new Array(cur.length);
      for (let i = 0; i < cur.length; i++) {
        const a = cur[(i - 1 + cur.length) % cur.length];
        const b = cur[i];
        const c = cur[(i + 1) % cur.length];
        out[i] = [a[0] * 0.25 + b[0] * 0.5 + c[0] * 0.25, a[1] * 0.25 + b[1] * 0.5 + c[1] * 0.25];
      }
      cur = out;
    }
    return cur;
  }

  /** Убрать подряд идущие повторы: marching squares даёт их на прямых. */
  function dedupe(pts) {
    const out = [];
    for (const p of pts) {
      const last = out[out.length - 1];
      if (last && Math.abs(last[0] - p[0]) < 0.01 && Math.abs(last[1] - p[1]) < 0.01) continue;
      out.push(p);
    }
    return out;
  }

  /**
   * Обвести область по берегу.
   * @param {Array<Array<[number,number]>>} contours части нарисованной области
   * @param {Uint8Array} mask маска суши (>=128 — суша)
   * @returns {{parts: Array, step: number, cells: number} | null}
   *   null — на контуре нет воды, менять нечего.
   *   `parts: []` — вода есть, но суши под областью нет.
   */
  function snap(contours, mask, w, h, opts = {}) {
    if (!Array.isArray(contours) || !contours.length || !mask) return null;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const pts of contours) {
      for (const p of pts) {
        if (p[0] < minX) minX = p[0];
        if (p[1] < minY) minY = p[1];
        if (p[0] > maxX) maxX = p[0];
        if (p[1] > maxY) maxY = p[1];
      }
    }
    if (!Number.isFinite(minX)) return null;
    const x0 = Math.max(0, Math.floor(minX) - 2);
    const y0 = Math.max(0, Math.floor(minY) - 2);
    const x1 = Math.min(w, Math.ceil(maxX) + 2);
    const y1 = Math.min(h, Math.ceil(maxY) + 2);
    if (x1 - x0 < 2 || y1 - y0 < 2) return null;

    // На большом листе шаг 2: точность ~2 px мира при 48 Мп — это 0.03 %
    // ширины, зато клеток вчетверо меньше.
    const step = opts.step || (w * h > 4e6 ? 2 : 1);
    const edgeWater = touchesWater(contours, mask, w, h, Math.max(2, step * 2));
    if (!edgeWater && !regionHasWater(contours, mask, w, h, step)) return null;

    const gw = Math.ceil((x1 - x0) / step);
    const gh = Math.ceil((y1 - y0) / step);
    if (gw < 2 || gh < 2) return null;
    const grid = new Uint8Array(gw * gh);

    // Заливка области по строкам, сразу с пересечением с сушей.
    for (let gy = 0; gy < gh; gy++) {
      const wy = y0 + (gy + 0.5) * step;
      const xs = [];
      for (const pts of contours) {
        const n = pts.length;
        for (let i = 0, j = n - 1; i < n; j = i++) {
          const yi = pts[i][1];
          const yj = pts[j][1];
          if ((yi > wy) === (yj > wy)) continue;
          const xi = pts[i][0];
          const xj = pts[j][0];
          xs.push(xi + ((wy - yi) * (xj - xi)) / (yj - yi || 1e-9));
        }
      }
      if (xs.length < 2) continue;
      xs.sort((a, b) => a - b);
      const row = gy * gw;
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const left = xs[k];
        const right = xs[k + 1];
        if (!(right > left)) continue;
        let i0 = Math.ceil((left - x0) / step - 0.5);
        let i1 = Math.floor((right - x0) / step - 0.5);
        if (i0 < 0) i0 = 0;
        if (i1 >= gw) i1 = gw - 1;
        for (let gx = i0; gx <= i1; gx++) {
          const wx = Math.round(x0 + (gx + 0.5) * step);
          const my = Math.round(wy);
          if (wx < 0 || my < 0 || wx >= w || my >= h) continue;
          if (mask[my * w + wx] >= 128) grid[row + gx] = 1;
        }
      }
    }

    // Marching squares: отрезки на серединах рёбер клеток, затем склейка в петли.
    const keyW = 2 * gw + 1;
    const keyOf = (X, Y) => Y * keyW + X;
    const segs = [];
    for (let j = 0; j + 1 < gh; j++) {
      for (let i = 0; i + 1 < gw; i++) {
        const row = j * gw + i;
        const a = grid[row];
        const b = grid[row + 1];
        const c = grid[row + gw + 1];
        const d = grid[row + gw];
        if (a === b && b === c && c === d) continue;
        const T = [2 * i + 1, 2 * j];
        const R = [2 * i + 2, 2 * j + 1];
        const B = [2 * i + 1, 2 * j + 2];
        const L = [2 * i, 2 * j + 1];
        const cross = [];
        if (a !== b) cross.push(T);
        if (b !== c) cross.push(R);
        if (c !== d) cross.push(B);
        if (d !== a) cross.push(L);
        if (cross.length === 2) segs.push([cross[0], cross[1]]);
        else if (cross.length === 4) {
          // шахматка: разводим две диагонали по тому, где суша
          if (a === 1) {
            segs.push([T, L], [R, B]);
          } else {
            segs.push([T, R], [B, L]);
          }
        }
      }
    }

    const adj = new Map();
    segs.forEach((s, idx) => {
      const k0 = keyOf(s[0][0], s[0][1]);
      const k1 = keyOf(s[1][0], s[1][1]);
      if (!adj.has(k0)) adj.set(k0, []);
      if (!adj.has(k1)) adj.set(k1, []);
      adj.get(k0).push(idx);
      adj.get(k1).push(idx);
    });

    const used = new Uint8Array(segs.length);
    const loops = [];
    for (let s = 0; s < segs.length; s++) {
      if (used[s]) continue;
      used[s] = 1;
      const startKey = keyOf(segs[s][0][0], segs[s][0][1]);
      let curKey = keyOf(segs[s][1][0], segs[s][1][1]);
      const loop = [segs[s][0], segs[s][1]];
      let guard = segs.length + 8;
      while (curKey !== startKey && guard-- > 0) {
        const cand = adj.get(curKey);
        let next = -1;
        if (cand) {
          for (const idx of cand) {
            if (!used[idx]) {
              next = idx;
              break;
            }
          }
        }
        if (next < 0) break;
        used[next] = 1;
        const sg = segs[next];
        const aKey = keyOf(sg[0][0], sg[0][1]);
        const bKey = keyOf(sg[1][0], sg[1][1]);
        const other = aKey === curKey ? sg[1] : sg[0];
        loop.push(other);
        curKey = aKey === curKey ? bKey : aKey;
      }
      if (curKey === startKey) loops.push(loop);
    }

    const minArea = Math.max(2, step * step);
    const parts = [];
    for (const loop of loops) {
      // Двойные координаты решётки -> мировые пиксели (середины клеток).
      const pts = [];
      for (const [X, Y] of loop) {
        pts.push([x0 + (X / 2 + 0.5) * step, y0 + (Y / 2 + 0.5) * step]);
      }
      const clean = dedupe(pts);
      if (clean.length < 4) continue;
      if (Math.abs(shoelace(clean)) < minArea) continue;
      const smooth = smoothLoop(clean, 2);
      const C = AF.Countries;
      const simple = C ? C.simplifyClosed(smooth, Math.max(1, step * 0.8)) : smooth;
      if (simple.length < 3) continue;
      if (Math.abs(shoelace(simple)) < minArea) continue;
      parts.push(simple.map((p) => [+p[0].toFixed(1), +p[1].toFixed(1)]));
    }

    return { parts, step, cells: gw * gh };
  }

  AF.CoastSnap = { snap };
})();
