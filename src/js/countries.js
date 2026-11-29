'use strict';

/**
 * Страны — векторный слой: замкнутые контуры в мировых координатах.
 *
 * Границы не хранятся отдельно от стран: граница — это кромка страны.
 * Поэтому у страны может быть несколько частей (материк и острова), а
 * соседние страны, нарисованные по одной и той же линии, дают на карте
 * одну общую границу: рендер складывает слои по максимуму альфы, а не
 * поверх, поэтому совпадающие линии не чернеют и не двоятся.
 *
 * Данные:
 *   { id, name, parts: [ [[x,y], …], … ], color, width, dash,
 *     capital: [x,y]|null, source: 'hand'|'gen' }
 *
 * Геометрия — мировые пиксели, как у рек и гор. Отсюда следствие: тайл и
 * монолит для одного и того же пикселя берут одни и те же точки, поэтому
 * на стыке чанков шва нет по построению, а не по совпадению.
 *
 * Файл `.wmap`: секция `countries`. Старые карты приходят без неё и получают
 * пустой список — ничего не досчитывается при открытии.
 */
(function () {
  const AF = (window.AF = window.AF || {});
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  const DEFAULT_COLOR = '#8a4b2a';
  const DEFAULT_WIDTH = 2;
  const HEX = /^#[0-9a-f]{6}$/i;

  function num(v, fallback) {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }

  /** Привести контур к массиву точек с конечными координатами. */
  function cleanPart(part) {
    if (!Array.isArray(part)) return null;
    const pts = [];
    for (const p of part) {
      if (!p || p.length < 2) continue;
      const x = Number(p[0]);
      const y = Number(p[1]);
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      pts.push([+x.toFixed(1), +y.toFixed(1)]);
    }
    // три точки — минимум, чтобы контур что-то ограничивал
    return pts.length >= 3 ? pts : null;
  }

  /**
   * Нормализовать список стран из файла или из памяти. Всё, что не похоже на
   * страну, отбрасывается молча: битый файл не должен ломать открытие карты.
   * Понимает и старую форму `pts` (одна часть), чтобы переезд формата был
   * односторонним и без миграции.
   */
  function normalize(list) {
    const out = [];
    if (!Array.isArray(list)) return out;
    let nextId = 1;
    for (const raw of list) {
      if (!raw || typeof raw !== 'object') continue;
      const src = Array.isArray(raw.parts) ? raw.parts : (Array.isArray(raw.pts) ? [raw.pts] : []);
      const parts = [];
      for (const part of src) {
        const clean = cleanPart(part);
        if (clean) parts.push(clean);
      }
      if (!parts.length) continue;
      let id = Math.round(num(raw.id, 0));
      if (!(id > 0)) id = nextId;
      nextId = Math.max(nextId, id + 1);
      const capital = Array.isArray(raw.capital) && raw.capital.length >= 2 &&
        Number.isFinite(Number(raw.capital[0])) && Number.isFinite(Number(raw.capital[1]))
        ? [+Number(raw.capital[0]).toFixed(1), +Number(raw.capital[1]).toFixed(1)]
        : null;
      out.push({
        id,
        name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 120) : null,
        parts,
        color: typeof raw.color === 'string' && HEX.test(raw.color) ? raw.color.toLowerCase() : DEFAULT_COLOR,
        width: +clamp(num(raw.width, DEFAULT_WIDTH), 1, 12).toFixed(2),
        dash: raw.dash === 1 || raw.dash === true ? 1 : 0,
        // 1 — граница снята с берега (обхват), 0 — нарисована вручную
        coast: raw.coast === 1 || raw.coast === true ? 1 : 0,
        capital,
        source: raw.source === 'gen' ? 'gen' : 'hand'
      });
    }
    return out;
  }

  function nextId(list) {
    let max = 0;
    for (const c of list || []) if (c && c.id > max) max = c.id;
    return max + 1;
  }

  function partsOf(country) {
    return country && Array.isArray(country.parts) ? country.parts : [];
  }

  function bounds(country) {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const part of partsOf(country)) {
      for (const p of part) {
        if (p[0] < x0) x0 = p[0];
        if (p[1] < y0) y0 = p[1];
        if (p[0] > x1) x1 = p[0];
        if (p[1] > y1) y1 = p[1];
      }
    }
    return x0 === Infinity ? null : { x0, y0, x1, y1 };
  }

  function partContains(pts, x, y) {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const xi = pts[i][0];
      const yi = pts[i][1];
      const xj = pts[j][0];
      const yj = pts[j][1];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi || 1e-9) + xi) inside = !inside;
    }
    return inside;
  }

  /** Точка внутри любой части страны. */
  function pointIn(country, x, y) {
    for (const part of partsOf(country)) if (partContains(part, x, y)) return true;
    return false;
  }

  function segDistSq(px, py, ax, ay, bx, by) {
    const vx = bx - ax;
    const vy = by - ay;
    const wx = px - ax;
    const wy = py - ay;
    const l2 = vx * vx + vy * vy;
    let t = l2 > 0 ? (wx * vx + wy * vy) / l2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const dx = wx - vx * t;
    const dy = wy - vy * t;
    return dx * dx + dy * dy;
  }

  /** Квадрат расстояния до ближайшей кромки (для попадания мышью). */
  function distanceToBorderSq(country, x, y) {
    let best = Infinity;
    for (const part of partsOf(country)) {
      const n = part.length;
      for (let i = 0; i < n; i++) {
        const a = part[i];
        const b = part[(i + 1) % n];
        const d = segDistSq(x, y, a[0], a[1], b[0], b[1]);
        if (d < best) best = d;
      }
    }
    return best;
  }

  // ------------------------------------------------------------- упрощение

  /**
   * Дуглас–Пекер для замкнутого контура. На дальнем плане тысячи точек
   * периметра не нужны: порог задаётся в мировых пикселях (stride), поэтому
   * форма на экране не меняется заметно, а работы меньше на порядок.
   *
   * У замкнутого контура нельзя брать первую и последнюю точку как якоря —
   * они совпадают, отрезок вырождается в ноль, и упрощение не убирает ничего.
   * Поэтому берём два якоря: первую точку и самую далёкую от неё, и упрощаем
   * две дуги между ними.
   */
  function simplifyClosed(pts, tol) {
    const n = pts.length;
    if (n < 8 || !(tol > 0)) return pts;
    let far = 0;
    let best = -1;
    for (let i = 1; i < n; i++) {
      const dx = pts[i][0] - pts[0][0];
      const dy = pts[i][1] - pts[0][1];
      const d = dx * dx + dy * dy;
      if (d > best) {
        best = d;
        far = i;
      }
    }
    if (far < 2) return pts;
    const keep = new Uint8Array(n);
    keep[0] = 1;
    keep[far] = 1;
    const dp = (idx) => {
      const m = idx.length;
      if (m < 3) return;
      const stack = [[0, m - 1]];
      while (stack.length) {
        const [a, b] = stack.pop();
        const pa = pts[idx[a]];
        const pb = pts[idx[b]];
        const dx = pb[0] - pa[0];
        const dy = pb[1] - pa[1];
        const len = Math.hypot(dx, dy) || 1;
        let at = -1;
        let dist = tol;
        for (let k = a + 1; k < b; k++) {
          const p = pts[idx[k]];
          const d = Math.abs((p[0] - pa[0]) * dy - (p[1] - pa[1]) * dx) / len;
          if (d > dist) {
            dist = d;
            at = k;
          }
        }
        if (at > 0) {
          keep[idx[at]] = 1;
          stack.push([a, at], [at, b]);
        }
      }
    };
    const first = [];
    for (let i = 0; i <= far; i++) first.push(i);
    dp(first);
    const second = [];
    for (let i = far; i < n; i++) second.push(i);
    second.push(0);
    dp(second);
    const out = [];
    for (let i = 0; i < n; i++) if (keep[i]) out.push(pts[i]);
    return out.length >= 3 ? out : pts;
  }

  // --------------------------------------------------------------- штрих

  /**
   * Дрожание контура «от руки». Амплитуда и длина волны — в мировых px,
   * поэтому на большом листе дрожание такое же заметное, как на малом.
   *
   * Смещение идёт по нормали к линии, а шум берётся на окружности
   * (`cos t`, `sin t`), а не на отрезке: тогда в точке замыкания контура нет
   * разрыва — шум периодичен по построению, а не по совпадению.
   */
  function hash2(ix, iy, seed) {
    let h = Math.imul(ix | 0, 0x27d4eb2d) ^ Math.imul(iy | 0, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }

  function smoothNoise(x, y, seed) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const a = hash2(ix, iy, seed);
    const b = hash2(ix + 1, iy, seed);
    const c = hash2(ix, iy + 1, seed);
    const d = hash2(ix + 1, iy + 1, seed);
    return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
  }

  function wobbleClosed(pts, amp, wavelength, seed) {
    const n = pts.length;
    if (n < 3 || !(amp > 0)) return pts;
    let perim = 0;
    for (let i = 1; i < n; i++) perim += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    perim += Math.hypot(pts[0][0] - pts[n - 1][0], pts[0][1] - pts[n - 1][1]);
    if (!(perim > 0)) return pts;
    const k = perim / Math.max(1, wavelength);
    const out = [];
    let s = 0;
    for (let i = 0; i < n; i++) {
      const p = pts[i];
      const prev = pts[(i - 1 + n) % n];
      const next = pts[(i + 1) % n];
      let tx = next[0] - prev[0];
      let ty = next[1] - prev[1];
      const tl = Math.hypot(tx, ty) || 1;
      tx /= tl;
      ty /= tl;
      const t = (s / perim) * Math.PI * 2;
      const v = smoothNoise(Math.cos(t) * k + 11.3, Math.sin(t) * k - 7.7, seed) - 0.5;
      const d = v * 2 * amp;
      // нормаль к касательной: (-ty, tx)
      out.push([+(p[0] - ty * d).toFixed(1), +(p[1] + tx * d).toFixed(1)]);
      const q = pts[(i + 1) % n];
      s += Math.hypot(q[0] - p[0], q[1] - p[1]);
    }
    return out;
  }

  /**
   * Разрезать замкнутый контур на отрезки пунктира. Длина в мировых
   * пикселях, поэтому рисунок не зависит от зума и не «плывёт» на стыке
   * тайлов. Возвращает открытые ломаные — рендер рисует каждую отдельно.
   */
  function dashRuns(pts, on, off) {
    if (!(on > 0) || !(off > 0)) return [pts];
    const period = on + off;
    const runs = [];
    const n = pts.length;
    let run = null;
    let phase = 0;
    for (let i = 0; i < n; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len = Math.hypot(dx, dy);
      if (len < 1e-9) continue;
      let pos = 0;
      while (pos < len - 1e-9) {
        // граница текущей фазы: конец штриха или конец промежутка
        const limit = phase < on ? on : period;
        const step = Math.min(limit - phase, len - pos);
        if (phase < on) {
          const x0 = a[0] + (dx * pos) / len;
          const y0 = a[1] + (dy * pos) / len;
          const x1 = a[0] + (dx * (pos + step)) / len;
          const y1 = a[1] + (dy * (pos + step)) / len;
          if (!run) run = [[x0, y0], [x1, y1]];
          else run.push([x1, y1]);
        } else if (run) {
          runs.push(run);
          run = null;
        }
        pos += step;
        phase += step;
        if (phase >= period - 1e-9) phase = 0;
        else if (phase >= on - 1e-9) phase = on;
      }
    }
    if (run && run.length >= 2) runs.push(run);
    return runs.length ? runs : [pts];
  }

  // ------------------------------------------------------------------ файл

  function toJSON(list) {
    return {
      version: 1,
      countries: (list || []).map((c) => ({
        id: c.id,
        name: c.name || null,
        parts: c.parts || [],
        color: c.color,
        width: c.width,
        dash: c.dash ? 1 : 0,
        coast: c.coast ? 1 : 0,
        capital: c.capital || null,
        source: c.source === 'gen' ? 'gen' : 'hand'
      }))
    };
  }

  function fromJSON(data) {
    if (!data) return [];
    if (Array.isArray(data)) return normalize(data);
    return normalize(Array.isArray(data.countries) ? data.countries : []);
  }

  AF.Countries = {
    DEFAULT_COLOR,
    DEFAULT_WIDTH,
    normalize,
    nextId,
    bounds,
    pointIn,
    distanceToBorderSq,
    simplifyClosed,
    wobbleClosed,
    dashRuns,
    toJSON,
    fromJSON
  };
})();
