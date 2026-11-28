'use strict';

/**
 * Гидросеть мира: реки-полилинии и озёра-полигоны в мировых координатах.
 *
 * Вода — это фичи, а не байты: у реки есть путь, ширина и устье, у озера —
 * уровень, площадь и сток. Поэтому река не рвётся на границах частей карты,
 * её можно провести рукой, а карта открывается без пересчёта мира.
 *
 * География здесь настоящая, насколько это возможно без климата:
 *   • рельеф задаёт крупный шум и хребты, поэтому водоразделы — не идеальный
 *     купол, а сеть долин;
 *   • вода течёт только вниз, по самому крутому уклону (D8 по заполненному
 *     рельефу), поэтому реки огибают хребты и не идут в гору;
 *   • впадины превращаются в озёра; озеро с переливом получает сток, замкнутое
 *     остаётся бессточным (солёным) — но не «обрывается» молча;
 *   • ширина растёт от истока к устью по площади водосбора;
 *   • река заканчивается только в море, в озере или в бессточной впадине.
 *
 * Всё — детерминированная функция от (маска, seed, параметры): ни Math.random,
 * ни зависимости от порядка обхода.
 *
 * Запуск: window.AF.Hydro.build({ mask, w, h, seed, rivers }) → hydro
 */
(function () {
  const AF = (window.AF = window.AF || {});
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const SQRT2 = Math.SQRT2;

  // ------------------------------------------------------------ шум
  // Свой маленький value-noise: гидросеть не должна зависеть от того, какие
  // ещё модули загрузились раньше.

  function hash2(ix, iy, seed) {
    let h = Math.imul(ix | 0, 0x27d4eb2d) ^ Math.imul(iy | 0, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }

  function vnoise(x, y, seed) {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const a = hash2(x0, y0, seed);
    const b = hash2(x0 + 1, y0, seed);
    const c = hash2(x0, y0 + 1, seed);
    const d = hash2(x0 + 1, y0 + 1, seed);
    return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
  }

  function fbm(x, y, seed, oct) {
    let sum = 0;
    let amp = 0.5;
    let f = 1;
    let norm = 0;
    for (let o = 0; o < oct; o++) {
      sum += vnoise(x * f, y * f, seed + o * 131) * amp;
      norm += amp;
      amp *= 0.5;
      f *= 2;
    }
    return sum / norm;
  }

  function ridged(x, y, seed) {
    return 1 - Math.abs(vnoise(x, y, seed) * 2 - 1);
  }

  // ------------------------------------------------------------ куча

  function Heap(cap) {
    this.key = new Float64Array(cap);
    this.val = new Int32Array(cap);
    this.n = 0;
  }
  Heap.prototype.push = function (key, val) {
    let i = this.n++;
    this.key[i] = key;
    this.val[i] = val;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.key[p] <= this.key[i]) break;
      const k = this.key[p];
      const v = this.val[p];
      this.key[p] = this.key[i];
      this.val[p] = this.val[i];
      this.key[i] = k;
      this.val[i] = v;
      i = p;
    }
  };
  Heap.prototype.pop = function () {
    const out = this.val[0];
    const n = --this.n;
    if (n > 0) {
      this.key[0] = this.key[n];
      this.val[0] = this.val[n];
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < n && this.key[l] < this.key[m]) m = l;
        if (r < n && this.key[r] < this.key[m]) m = r;
        if (m === i) break;
        const k = this.key[m];
        const v = this.val[m];
        this.key[m] = this.key[i];
        this.val[m] = this.val[i];
        this.key[i] = k;
        this.val[i] = v;
        i = m;
      }
    }
    return out;
  };

  // ------------------------------------------------------------ решётка

  /** Шаг расчётной сетки: мельче на маленьких листах, крупнее на огромных. */
  function pickCell(w, h) {
    return clamp(Math.round(Math.min(w, h) / 700), 2, 24);
  }

  function sampleLand(mask, w, h, gw, gh, cell) {
    const land = new Uint8Array(gw * gh);
    for (let gy = 0; gy < gh; gy++) {
      const wy = clamp(Math.floor(gy * cell + cell * 0.5), 0, h - 1);
      for (let gx = 0; gx < gw; gx++) {
        const wx = clamp(Math.floor(gx * cell + cell * 0.5), 0, w - 1);
        land[gy * gw + gx] = mask[wy * w + wx] >= 128 ? 1 : 0;
      }
    }
    return land;
  }

  /** Расстояние до моря в клетках: два прохода (шахматное приближение). */
  function distanceToSea(land, gw, gh) {
    const INF = 1e9;
    const d = new Float32Array(gw * gh);
    for (let i = 0; i < d.length; i++) d[i] = land[i] ? INF : 0;
    for (let y = 0; y < gh; y++) {
      for (let x = 0; x < gw; x++) {
        const i = y * gw + x;
        if (!land[i]) continue;
        let v = d[i];
        if (x > 0) v = Math.min(v, d[i - 1] + 1);
        if (y > 0) v = Math.min(v, d[i - gw] + 1, d[i - gw + 1] + SQRT2);
        if (y > 0 && x > 0) v = Math.min(v, d[i - gw - 1] + SQRT2);
        d[i] = v;
      }
    }
    for (let y = gh - 1; y >= 0; y--) {
      for (let x = gw - 1; x >= 0; x--) {
        const i = y * gw + x;
        if (!land[i]) continue;
        let v = d[i];
        if (x < gw - 1) v = Math.min(v, d[i + 1] + 1);
        if (y < gh - 1) v = Math.min(v, d[i + gw] + 1, d[i + gw - 1] + SQRT2);
        if (y < gh - 1 && x < gw - 1) v = Math.min(v, d[i + gw + 1] + SQRT2);
        d[i] = v;
      }
    }
    return d;
  }

  function boxBlur(src, gw, gh, radius) {
    if (radius < 1) return src;
    const tmp = new Float32Array(src.length);
    const out = new Float32Array(src.length);
    const denom = radius * 2 + 1;
    for (let y = 0; y < gh; y++) {
      const row = y * gw;
      let acc = 0;
      for (let x = -radius; x <= radius; x++) acc += src[row + clamp(x, 0, gw - 1)];
      for (let x = 0; x < gw; x++) {
        tmp[row + x] = acc / denom;
        acc += src[row + clamp(x + radius + 1, 0, gw - 1)] - src[row + clamp(x - radius, 0, gw - 1)];
      }
    }
    for (let x = 0; x < gw; x++) {
      let acc = 0;
      for (let y = -radius; y <= radius; y++) acc += tmp[clamp(y, 0, gh - 1) * gw + x];
      for (let y = 0; y < gh; y++) {
        out[y * gw + x] = acc / denom;
        acc += tmp[clamp(y + radius + 1, 0, gh - 1) * gw + x] - tmp[clamp(y - radius, 0, gh - 1) * gw + x];
      }
    }
    return out;
  }

  /**
   * Высоты: крупный шум задаёт водоразделы и долины, сглаженное расстояние до
   * моря — общий уклон к океану. Одного купола мало: тогда каждая бухта
   * собирает свою реку и длинных рек не остаётся. Одного шума тоже мало: без
   * уклона к морю вода не находит берег.
   */
  function buildElevation(land, gw, gh, cell, seed) {
    const dist = distanceToSea(land, gw, gh);
    const radius = Math.max(3, Math.round(Math.min(gw, gh) / 8));
    const smooth = boxBlur(dist, gw, gh, radius);
    let dmax = 1;
    for (let i = 0; i < land.length; i++) if (smooth[i] < 1e8 && smooth[i] > dmax) dmax = smooth[i];

    const e = new Float64Array(gw * gh);
    let emax = 1e-6;
    for (let y = 0; y < gh; y++) {
      const wy = y * cell + cell * 0.5;
      for (let x = 0; x < gw; x++) {
        const i = y * gw + x;
        if (!land[i]) {
          e[i] = -1;
          continue;
        }
        const wx = x * cell + cell * 0.5;
        const dome = clamp(smooth[i] / dmax, 0, 1);
        const macro = fbm(wx / (cell * 160), wy / (cell * 160), seed + 31, 4);
        const ridge = ridged(wx / (cell * 60), wy / (cell * 60), seed + 77);
        const meso = (fbm(wx / (cell * 7), wy / (cell * 7), seed + 53, 3) - 0.5) * 0.075 * dome;
        const meso2 = (fbm(wx / (cell * 27), wy / (cell * 27), seed + 91, 2) - 0.5) * 0.06 * dome;
        const base = 0.05 + 0.30 * dome;
        const relief = 0.34 * (macro - 0.5) + 0.16 * (ridge - 0.5);
        // мелкая рябь на клетку: без неё на гладком склоне D8 даёт пучок
        // параллельных ручьёв, которые так и текут рядом до самого моря
        const fine = (vnoise(wx / (cell * 2.2), wy / (cell * 2.2), seed + 13) - 0.5) * 0.014;
        let v = base + relief + meso + meso2 + fine;
        if (v < 0) v = 0;
        e[i] = v;
        if (v > emax) emax = v;
      }
    }
    for (let i = 0; i < e.length; i++) if (e[i] > 0) e[i] /= emax;
    return { elev: e, dist };
  }

  // -------------------------------------------------- заполнение впадин

  /**
   * Priority-flood (Wang & Liu): вода не может стоять выше уровня перелива.
   * Получаем `filled` — рельеф, по которому вода гарантированно стекает, и по
   * разнице filled−elev находим настоящие впадины (будущие озёра).
   */
  function priorityFlood(elev, land, gw, gh) {
    const n = gw * gh;
    const EPS = 1e-6;
    const filled = new Float64Array(n).fill(NaN);
    const done = new Uint8Array(n);
    const heap = new Heap(n + 8);

    for (let y = 0; y < gh; y++) {
      for (let x = 0; x < gw; x++) {
        const i = y * gw + x;
        if (!land[i]) continue;
        let edge = x === 0 || y === 0 || x === gw - 1 || y === gh - 1;
        if (!edge) {
          edge =
            !land[i - 1] || !land[i + 1] || !land[i - gw] || !land[i + gw] ||
            !land[i - gw - 1] || !land[i - gw + 1] || !land[i + gw - 1] || !land[i + gw + 1];
        }
        if (edge) {
          filled[i] = elev[i];
          done[i] = 1;
          heap.push(filled[i], i);
        }
      }
    }

    while (heap.n > 0) {
      const i = heap.pop();
      const fi = filled[i];
      const x = i % gw;
      const y = (i / gw) | 0;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= gh) continue;
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const xx = x + dx;
          if (xx < 0 || xx >= gw) continue;
          const j = yy * gw + xx;
          if (!land[j] || done[j]) continue;
          done[j] = 1;
          filled[j] = Math.max(elev[j], fi + EPS);
          heap.push(filled[j], j);
        }
      }
    }
    for (let i = 0; i < n; i++) if (land[i] && !Number.isFinite(filled[i])) filled[i] = elev[i];
    return filled;
  }

  // ------------------------------------------------------------ сток

  /** Направления D8 по самому крутому уклону и накопление водосбора. */
  function flowNetwork(elev, filled, land, gw, gh, cell) {
    const n = gw * gh;
    const recv = new Int32Array(n).fill(-1);
    const touchesSea = new Uint8Array(n);
    const DX = [-1, 0, 1, -1, 1, -1, 0, 1];
    const DY = [-1, -1, -1, 0, 0, 1, 1, 1];
    const DIST = [SQRT2, 1, SQRT2, 1, 1, SQRT2, 1, SQRT2];

    for (let y = 0; y < gh; y++) {
      for (let x = 0; x < gw; x++) {
        const i = y * gw + x;
        if (!land[i]) continue;
        let bestSlope = 0;
        let best = -1;
        for (let k = 0; k < 8; k++) {
          const xx = x + DX[k];
          const yy = y + DY[k];
          if (xx < 0 || yy < 0 || xx >= gw || yy >= gh) {
            touchesSea[i] = 1;
            continue;
          }
          const j = yy * gw + xx;
          if (!land[j]) {
            touchesSea[i] = 1;
            continue;
          }
          const slope = (filled[i] - filled[j]) / DIST[k];
          if (slope > bestSlope + 1e-12) {
            bestSlope = slope;
            best = j;
          }
        }
        recv[i] = best;
      }
    }

    // Накопление — в топологическом порядке. Сортировка по высоте с «почти
    // равными» значениями ломает монотонность площади: приток оказывается
    // ниже устья. Идём от истоков: у клетки без впадающих соседей площадь уже
    // посчитана.
    const indeg = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      const r = recv[i];
      if (r >= 0) indeg[r]++;
    }
    const queue = new Int32Array(n);
    let qh = 0;
    let qt = 0;
    for (let i = 0; i < n; i++) if (land[i] && indeg[i] === 0) queue[qt++] = i;
    const area = new Float32Array(n);
    for (let i = 0; i < n; i++) if (land[i]) area[i] = cell * cell;
    let processed = 0;
    while (qh < qt) {
      const i = queue[qh++];
      processed++;
      const r = recv[i];
      if (r < 0) continue;
      area[r] += area[i];
      if (--indeg[r] === 0) queue[qt++] = r;
    }
    if (processed < n) {
      for (let i = 0; i < n; i++) {
        if (!land[i] || indeg[i] === 0) continue;
        const r = recv[i];
        if (r >= 0) area[r] += area[i];
      }
    }
    return { recv, area, touchesSea };
  }

  // ------------------------------------------------------------ озёра

  function findDepressions(elev, filled, land, gw, gh, minCells) {
    const n = gw * gh;
    const DEPTH = 0.002;
    const lake = new Int32Array(n).fill(-1);
    const list = [];
    const stack = new Int32Array(n);
    for (let i0 = 0; i0 < n; i0++) {
      if (!land[i0] || lake[i0] >= 0) continue;
      if (filled[i0] - elev[i0] <= DEPTH) continue;
      const id = list.length;
      const cells = [];
      let sp = 0;
      stack[sp++] = i0;
      lake[i0] = id;
      let level = filled[i0];
      let outlet = i0;
      while (sp > 0) {
        const c = stack[--sp];
        cells.push(c);
        if (filled[c] > level) level = filled[c];
        if (filled[c] < filled[outlet]) outlet = c;
        const cx = c % gw;
        const cy = (c / gw) | 0;
        for (let dy = -1; dy <= 1; dy++) {
          const yy = cy + dy;
          if (yy < 0 || yy >= gh) continue;
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const xx = cx + dx;
            if (xx < 0 || xx >= gw) continue;
            const j = yy * gw + xx;
            if (!land[j] || lake[j] >= 0) continue;
            if (filled[j] - elev[j] <= DEPTH) continue;
            lake[j] = id;
            stack[sp++] = j;
          }
        }
      }
      list.push({ cells, level, outlet, area: cells.length });
    }

    const keep = list.filter((l) => l.area >= minCells);
    lake.fill(-1);
    keep.forEach((l, id) => {
      l.id = id;
      for (const c of l.cells) lake[c] = id;
    });
    return { lake, list: keep };
  }

  // ------------------------------------------------ полигон по изолинии

  function sampleElev(elev, gw, gh, gx, gy) {
    const x0 = Math.floor(gx);
    const y0 = Math.floor(gy);
    const fx = gx - x0;
    const fy = gy - y0;
    const x1 = Math.min(gw - 1, x0 + 1);
    const y1 = Math.min(gh - 1, y0 + 1);
    const a = elev[y0 * gw + x0];
    const b = elev[y0 * gw + x1];
    const c = elev[y1 * gw + x0];
    const d = elev[y1 * gw + x1];
    return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
  }

  /**
   * Marching squares по полю f = level − elev на подсетке (шаг cell/4).
   * Возвращает замкнутый контур вокруг центра впадины в мировых координатах.
   */
  function lakePolygon(elev, gw, gh, cell, lakeCells, level, seed) {
    let x0 = gw;
    let y0 = gh;
    let x1 = 0;
    let y1 = 0;
    let cx = 0;
    let cy = 0;
    for (const c of lakeCells) {
      const x = c % gw;
      const y = (c / gw) | 0;
      if (x < x0) x0 = x;
      if (y < y0) y0 = y;
      if (x > x1) x1 = x;
      if (y > y1) y1 = y;
      cx += x;
      cy += y;
    }
    cx /= lakeCells.length;
    cy /= lakeCells.length;
    x0 = Math.max(0, x0 - 2);
    y0 = Math.max(0, y0 - 2);
    x1 = Math.min(gw - 1, x1 + 2);
    y1 = Math.min(gh - 1, y1 + 2);

    const SUB = 4;
    const nx = (x1 - x0) * SUB + 1;
    const ny = (y1 - y0) * SUB + 1;
    const f = new Float32Array(nx * ny);
    const step = cell / SUB;
    for (let sy = 0; sy < ny; sy++) {
      const gy = y0 + sy / SUB;
      for (let sx = 0; sx < nx; sx++) {
        const gx = x0 + sx / SUB;
        const gy2 = y0 + sy / SUB;
        const shore = 0.006 * (vnoise(gx * 0.9, gy2 * 0.9, 771) - 0.5);
        f[sy * nx + sx] = level - shore - sampleElev(elev, gw, gh,
          Math.min(gw - 1.001, Math.max(0, gx)), Math.min(gh - 1.001, Math.max(0, gy)));
      }
    }

    const nEdges = nx * ny * 2;
    const edgeId = (x, y, vert) => (y * nx + x) * 2 + (vert ? 1 : 0);
    const px = new Float32Array(nEdges);
    const py = new Float32Array(nEdges);
    const ax = (x) => x0 * cell + x * step;
    const ay = (y) => y0 * cell + y * step;

    const setEdge = (id, x1w, y1w, x2w, y2w, va, vb) => {
      const t = va / (va - vb || 1e-9);
      px[id] = x1w + (x2w - x1w) * t;
      py[id] = y1w + (y2w - y1w) * t;
    };

    // Рёбра, которые пересекает контур, и пары «ребро-ребро» внутри клеток.
    const segA = [];
    const segB = [];
    for (let y = 0; y < ny - 1; y++) {
      for (let x = 0; x < nx - 1; x++) {
        const i = y * nx + x;
        const va = f[i];
        const vb = f[i + 1];
        const vc = f[i + nx + 1];
        const vd = f[i + nx];
        let mask = 0;
        if (va > 0) mask |= 1;
        if (vb > 0) mask |= 2;
        if (vc > 0) mask |= 4;
        if (vd > 0) mask |= 8;
        if (mask === 0 || mask === 15) continue;
        const top = edgeId(x, y, false);
        const bottom = edgeId(x, y + 1, false);
        const left = edgeId(x, y, true);
        const right = edgeId(x + 1, y, true);
        if ((mask & 1) !== (mask & 2)) setEdge(top, ax(x), ay(y), ax(x + 1), ay(y), va, vb);
        if ((mask & 2) !== (mask & 4)) setEdge(right, ax(x + 1), ay(y), ax(x + 1), ay(y + 1), vb, vc);
        if ((mask & 8) !== (mask & 4)) setEdge(bottom, ax(x), ay(y + 1), ax(x + 1), ay(y + 1), vd, vc);
        if ((mask & 1) !== (mask & 8)) setEdge(left, ax(x), ay(y), ax(x), ay(y + 1), va, vd);

        const seg = (a, b) => {
          segA.push(a);
          segB.push(b);
        };
        switch (mask) {
          case 1: case 14: seg(left, top); break;
          case 2: case 13: seg(top, right); break;
          case 3: case 12: seg(left, right); break;
          case 4: case 11: seg(right, bottom); break;
          case 5: seg(left, bottom); seg(top, right); break;
          case 6: case 9: seg(top, bottom); break;
          case 7: case 8: seg(left, bottom); break;
          case 10: seg(left, top); seg(right, bottom); break;
        }
      }
    }

    // Каждое ребро принадлежит ровно двум отрезкам — по одному с каждой стороны.
    const inc0 = new Int32Array(nEdges).fill(-1);
    const inc1 = new Int32Array(nEdges).fill(-1);
    for (let s = 0; s < segA.length; s++) {
      for (const e of [segA[s], segB[s]]) {
        if (inc0[e] < 0) inc0[e] = s;
        else inc1[e] = s;
      }
    }

    const used = new Uint8Array(segA.length);
    let best = null;
    let bestArea = 0;
    const boxX = cx * cell;
    const boxY = cy * cell;

    for (let s0 = 0; s0 < segA.length; s0++) {
      if (used[s0]) continue;
      const loop = [];
      let s = s0;
      let entry = segA[s];
      let exit = segB[s];
      let guard = 0;
      while (s >= 0 && !used[s] && guard++ < segA.length + 4) {
        used[s] = 1;
        loop.push([px[entry], py[entry]]);
        const other = inc0[exit] === s ? inc1[exit] : inc0[exit];
        if (other < 0 || used[other]) break;
        s = other;
        entry = exit;
        exit = segA[s] === exit ? segB[s] : segA[s];
      }
      if (loop.length < 6) continue;
      // точка центра впадины должна быть внутри контура
      let inside = false;
      for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
        const xi = loop[i][0];
        const yi = loop[i][1];
        const xj = loop[j][0];
        const yj = loop[j][1];
        if ((yi > boxY) !== (yj > boxY) && boxX < ((xj - xi) * (boxY - yi)) / (yj - yi || 1e-9) + xi) {
          inside = !inside;
        }
      }
      if (!inside) continue;
      let minx = Infinity;
      let maxx = -Infinity;
      let miny = Infinity;
      let maxy = -Infinity;
      for (const p of loop) {
        if (p[0] < minx) minx = p[0];
        if (p[0] > maxx) maxx = p[0];
        if (p[1] < miny) miny = p[1];
        if (p[1] > maxy) maxy = p[1];
      }
      const area = (maxx - minx) * (maxy - miny);
      if (area > bestArea) {
        bestArea = area;
        best = loop;
      }
    }

    if (!best) {
      // Контур не сошёлся (маленькая впадина) — рисуем органичный овал: круг
      // с шумом радиуса, а не квадрат. Форма всё равно читается как водоём.
      const r = Math.max(cell, Math.sqrt(lakeCells.length) * cell * 0.5);
      const count = 48;
      best = [];
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2;
        const u = Math.cos(ang);
        const v = Math.sin(ang);
        const k = 0.72 + (fbm(u * 2.1 + 3, v * 2.1 + 7, seed + 991, 3) - 0.5);
        best.push([boxX + u * r * k, boxY + v * r * k]);
      }
    }
    // Порядок важен: сначала сгладить плотный контур (убрать лестницу сетки и
    // сохранить много точек), потом извить его и только затем упрощать. Если
    // упрощать до извилистости, Дуглас–Пекер схлопывает прямую кромку до двух
    // точек, и извивать уже нечего — прямая остаётся прямой.
    best = smoothClosed(best, 2);
    // Извилистость растёт с размером озера: бухта ~18 % его радиуса, поэтому
    // прямую кромку длинного озера изгибает, а пруд почти не трогает. Нижняя
    // граница — полклетки, чтобы и мелкие озёра не были идеальными кругами.
    const R = Math.sqrt((lakeCells.length * cell * cell) / Math.PI);
    const amp = Math.max(R * 0.18, cell * 0.6);
    best = wobbleClosed(best, amp, seed);
    return simplify(best, Math.max(0.3, cell * 0.08));
  }

  // ------------------------------------------------------------ геометрия

  function smoothOpen(pts, iterations) {
    let cur = pts;
    for (let it = 0; it < iterations; it++) {
      if (cur.length < 3) return cur;
      const out = [cur[0]];
      for (let i = 0; i < cur.length - 1; i++) {
        const a = cur[i];
        const b = cur[i + 1];
        out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]);
        out.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
      }
      out.push(cur[cur.length - 1]);
      cur = out;
    }
    return cur;
  }

  function smoothClosed(pts, iterations) {
    let cur = pts;
    for (let it = 0; it < iterations; it++) {
      const n = cur.length;
      const out = [];
      for (let i = 0; i < n; i++) {
        const a = cur[i];
        const b = cur[(i + 1) % n];
        out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]);
        out.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
      }
      cur = out;
    }
    return cur;
  }

  /**
   * Фрактальная извилистость берега: точки контура сдвигаются гладким векторным
   * полем (смещение зависит только от координат точки, а не от направления
   * кромки), поэтому контур не может самопересечься. Это ломает прямые хорды,
   * которые даёт marching squares: прямую линию из многих точек векторное поле
   * изгибает в берег с бухтами. Длина волны много больше амплитуды — иначе
   * поле «складывается» и появляются петли.
   */
  function wobbleClosed(pts, amp, seed) {
    const n = pts.length;
    if (n < 3 || amp <= 0.25) return pts;
    const wl = Math.max(8, amp * 7);
    const out = new Array(n);
    for (let i = 0; i < n; i++) {
      const x = pts[i][0];
      const y = pts[i][1];
      const kx = (fbm(x / wl, y / wl, seed + 331, 3) - 0.5) * 2;
      const ky = (fbm(x / wl + 41.3, y / wl - 17.7, seed + 557, 3) - 0.5) * 2;
      out[i] = [x + kx * amp, y + ky * amp];
    }
    return out;
  }

  /** Упрощение Дугласа–Пекера: убирает лестницу D8, не меняя форму. */
  function simplify(pts, tol) {
    if (pts.length < 3) return pts;
    const keep = new Uint8Array(pts.length);
    keep[0] = 1;
    keep[pts.length - 1] = 1;
    const stack = [[0, pts.length - 1]];
    while (stack.length) {
      const [a, b] = stack.pop();
      if (b - a < 2) continue;
      const ax = pts[a][0];
      const ay = pts[a][1];
      const bx = pts[b][0];
      const by = pts[b][1];
      const dx = bx - ax;
      const dy = by - ay;
      const len = Math.hypot(dx, dy) || 1;
      let worst = -1;
      let wi = -1;
      for (let i = a + 1; i < b; i++) {
        const d = Math.abs((pts[i][0] - ax) * dy - (pts[i][1] - ay) * dx) / len;
        if (d > worst) {
          worst = d;
          wi = i;
        }
      }
      if (worst > tol) {
        keep[wi] = 1;
        stack.push([a, wi], [wi, b]);
      }
    }
    const out = [];
    for (let i = 0; i < pts.length; i++) if (keep[i]) out.push(pts[i]);
    return out;
  }

  /**
   * Лёгкая извилистость: смещение по нормали от шума по МИРОВЫМ координатам,
   * а не по длине русла. Тогда соседние реки в одной долине изгибаются вместе
   * и не перекрещиваются — иначе получается «коса» из параллельных ниток.
   */
  function meander(pts, amp, wavelength, seed) {
    if (pts.length < 3) return pts;
    const out = pts.map((p) => [p[0], p[1]]);
    for (let i = 1; i < pts.length - 1; i++) {
      const a = pts[i - 1];
      const b = pts[i + 1];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      const t = i / (pts.length - 1);
      const taper = Math.sin(Math.PI * t);
      const shift = (vnoise(pts[i][0] / wavelength, pts[i][1] / wavelength, seed + 5) - 0.5) * 2 * amp * taper;
      out[i][0] += nx * shift;
      out[i][1] += ny * shift;
    }
    return out;
  }

  // ------------------------------------------------------------ сборка

  /**
   * @param {{mask:Uint8Array,w:number,h:number,seed:number,rivers?:number,cell?:number,debug?:boolean}} opts
   * @returns {object} hydro
   */
  function build(opts) {
    const t0 = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
    const w = opts.w | 0;
    const h = opts.h | 0;
    const mask = opts.mask;
    const seed = (opts.seed | 0) || 1;
    const density = clamp(opts.rivers == null ? 0.45 : opts.rivers, 0, 1);
    const cell = opts.cell || pickCell(w, h);
    const gw = Math.ceil(w / cell);
    const gh = Math.ceil(h / cell);
    const n = gw * gh;
    const hydro = {
      version: 2,
      cell,
      gw,
      gh,
      rivers: [],
      falls: [],
      marshes: [],
      stats: { rivers: 0, lakesCarved: 0, length: 0, lengthPerMp: 0, widthMax: 0, buildMs: 0 }
    };
    if (density <= 0.02 || n < 16) return hydro;

    const land = sampleLand(mask, w, h, gw, gh, cell);
    let landCells = 0;
    for (let i = 0; i < n; i++) landCells += land[i];
    if (landCells < 8) return hydro;

    const { elev } = buildElevation(land, gw, gh, cell, seed);
    // Два прохода «врезания русел»: где воды больше, там земля ниже. Это то,
    // что делает сеть деревообразной — без врезания на гладком склоне D8 даёт
    // пучок параллельных ручьёв, которые текут рядом до самого моря.
    const landArea = landCells * cell * cell;
    let filled = priorityFlood(elev, land, gw, gh);
    for (let pass = 0; pass < 2; pass++) {
      const inc = flowNetwork(elev, filled, land, gw, gh, cell);
      for (let i = 0; i < n; i++) {
        if (!land[i] || inc.area[i] <= 0) continue;
        const q = inc.area[i] / landArea;
        elev[i] -= 0.05 * Math.sqrt(q);
      }
      filled = priorityFlood(elev, land, gw, gh);
    }
    const { recv, area, touchesSea } = (() => {
      // Впадины — это будущие озёра. Их клетки становятся водой прямо в решётке:
      // тогда реки сами заканчиваются на берегу озера, а не текут сквозь него.
      // Полигоны нужны, чтобы вырезать озеро в маске суши (см. carveLakes) —
      // маска и есть единственный источник истины о воде.
      const minLake = Math.max(5, Math.round(landCells * 0.0001));
      const depressions = findDepressions(elev, filled, land, gw, gh, minLake);
      const shapes = [];
      for (const d of depressions.list) {
        for (const c of d.cells) land[c] = 0;
        if (opts.carveLakes) {
          const poly = lakePolygon(elev, gw, gh, cell, d.cells, d.level, seed);
          if (poly.length >= 3) shapes.push(poly);
        }
      }
      hydro._lakeShapes = shapes;
      hydro.stats.lakesCarved = shapes.length;
      return flowNetwork(elev, filled, land, gw, gh, cell);
    })();

    // --- порог «это уже река»: доля площади суши в водосборе
    const k = 0.0026 - 0.0020 * density;
    const areaThreshold = Math.max(cell * cell * 6, landCells * cell * cell * k);

    // Ширина — доля короткой стороны листа: на большом мире река толще в
    // пикселях ровно во столько раз, во сколько сам мир больше.
    const W = Math.min(w, h);
    // Ширина ~ корень из площади водосбора (закон Хэкa): растёт плавно, без
    // «сосисок» на слияниях. Потолок привязан к размеру листа, иначе на
    // большом мире главная река превращается в широкую полосу.
    const widthOf = (a) => {
      const q = a / (w * h);
      const base = W * (0.00018 + 0.012 * Math.sqrt(Math.max(0, q)));
      return clamp(base, Math.max(0.5, W * 0.00018), W * 0.0018);
    };

    const qual = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      if (!land[i]) continue;
      if (area[i] >= areaThreshold) qual[i] = 1;
    }

    const up = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      if (!qual[i]) continue;
      const r = recv[i];
      if (r >= 0 && qual[r]) up[r]++;
    }

    const isJunction = (i) => qual[i] && up[i] >= 2;
    const isSource = (i) => qual[i] && up[i] === 0;
    const pointOf = (i) => [(i % gw) * cell + cell * 0.5, ((i / gw) | 0) * cell + cell * 0.5];
    const midPoint = (a, b) => {
      const pa = pointOf(a);
      const pb = pointOf(b);
      return [(pa[0] + pb[0]) * 0.5, (pa[1] + pb[1]) * 0.5];
    };

    const reaches = [];

    function trace(start, force) {
      const pts = [pointOf(start)];
      const cells = [start];
      let cur = start;
      let mouth = null;
      let guard = 0;
      for (;;) {
        const r = recv[cur];
        if (r < 0) {
          mouth = touchesSea[cur] ? { type: 'sea', id: null } : { type: 'basin', id: null };
          break;
        }
        if (!land[r]) {
          pts.push(midPoint(cur, r));
          mouth = { type: 'sea', id: null };
          break;
        }
        // обычный шаг вниз по течению: точка и клетка добавляются всегда
        pts.push(pointOf(r));
        cells.push(r);
        if (!force && isJunction(r)) {
          mouth = { type: 'junction', id: null };
          break;
        }
        cur = r;
        if (++guard > n) break;
      }
      return { pts, cells, mouth };
    }

    for (let i = 0; i < n; i++) {
      if (!isSource(i) && !isJunction(i)) continue;
      const res = trace(i, false);
      if (res.pts.length < 2) continue;
      const a0 = area[i];
      const a1 = area[res.cells[res.cells.length - 1]] || a0;
      reaches.push({
        id: reaches.length,
        pts: res.pts,
        cells: res.cells,
        w0: widthOf(a0),
        w1: widthOf(a1),
        mouth: res.mouth,
        a0,
        a1
      });
    }

    // --- реки: упрощение, сглаживание, извилистость
    const rivers = [];
    for (const r of reaches) {
      let pts = simplify(r.pts, Math.max(0.6, cell * 0.6));
      pts = smoothOpen(pts, 3);
      pts = meander(pts, cell * 1.2, cell * 10, seed);
      const w0 = +clamp(r.w0, 0.6, w).toFixed(2);
      const w1 = +clamp(r.w1, 0.6, w).toFixed(2);
      const order = clamp(1 + Math.floor(Math.log2(Math.max(1, r.a1 / areaThreshold))), 1, 6);
      let length = 0;
      for (let i = 1; i < pts.length; i++) length += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      if (length < cell * 0.25) continue;
      rivers.push({
        id: rivers.length,
        pts: pts.map((p) => [+clamp(p[0], 0, w - 1).toFixed(2), +clamp(p[1], 0, h - 1).toFixed(2)]),
        w: [w0, w1],
        order,
        kind: 'river',
        mouth: r.mouth || { type: 'sea', id: null },
        source: 'gen',
        name: null,
        _len: length,
        _start: r.pts[0]
      });
    }

    let length = 0;
    for (const r of rivers) length += r._len;
    hydro.rivers = rivers.map((r) => {
      const copy = { ...r };
      delete copy._len;
      delete copy._start;
      return copy;
    });
    hydro.stats = {
      rivers: hydro.rivers.length,
      lakesCarved: hydro.stats.lakesCarved || 0,
      length: Math.round(length),
      lengthPerMp: +(length / ((w * h) / 1e6)).toFixed(0),
      widthMax: +(Math.max(0, ...hydro.rivers.map((r) => r.w[1])) || 0).toFixed(2),
      buildMs: Math.round((typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now()) - t0)
    };
    // Озеро — это отсутствие суши: вырезаем его в копии маски. Приложение
    // заменит маску этой копией, и дальше всё (рендер, кисти, сохранение)
    // работает с одной правдой о воде.
    if (opts.carveLakes && hydro._lakeShapes.length) {
      hydro.carvedMask = carveMask(mask, w, h, hydro._lakeShapes);
    }
    hydro._elev = elev; // для проверок; в файл не идёт
    hydro._grid = { gw, gh, cell };
    if (opts.debug) hydro._dbg = { area, recv, filled, land, areaThreshold, qual, touchesSea };
    return hydro;
  }

  /**
   * Залить полигоны озёр в копию маски (0 — вода). Скан-линия, even-odd:
   * самопересекающийся контур заливается корректно, а маска-источник не меняется.
   */
  function carveMask(mask, w, h, shapes) {
    const out = new Uint8Array(mask);
    const xs = [];
    for (let s = 0; s < shapes.length; s++) {
      const pts = shapes[s];
      if (!pts || pts.length < 3) continue;
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        if (p[0] < minX) minX = p[0];
        if (p[0] > maxX) maxX = p[0];
        if (p[1] < minY) minY = p[1];
        if (p[1] > maxY) maxY = p[1];
      }
      const y0 = Math.max(0, Math.floor(minY) - 1);
      const y1 = Math.min(h, Math.ceil(maxY) + 1);
      for (let y = y0; y < y1; y++) {
        const sy = y + 0.5;
        xs.length = 0;
        for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
          const yi = pts[i][1];
          const yj = pts[j][1];
          if ((yi > sy) === (yj > sy)) continue;
          xs.push(pts[i][0] + ((sy - yi) * (pts[j][0] - pts[i][0])) / (yj - yi));
        }
        if (xs.length < 2) continue;
        xs.sort((a, b) => a - b);
        const row = y * w;
        for (let k = 0; k + 1 < xs.length; k += 2) {
          let xa = Math.ceil(xs[k] - 0.5);
          let xb = Math.floor(xs[k + 1] - 0.5);
          if (xb < 0 || xa >= w) continue;
          if (xa < 0) xa = 0;
          if (xb >= w) xb = w - 1;
          for (let x = xa; x <= xb; x++) out[row + x] = 0;
        }
      }
    }
    return out;
  }

  // ------------------------------------------------------------ файл

  function toJSON(hydro) {
    if (!hydro) return null;
    return {
      version: 2,
      cell: hydro.cell,
      gw: hydro.gw,
      gh: hydro.gh,
      rivers: hydro.rivers,
      falls: hydro.falls || [],
      marshes: hydro.marshes || [],
      stats: hydro.stats || null
    };
  }

  /**
   * Озёра больше не объекты — они вырезаны в маске и сохраняются вместе с ней.
   * Старые `.wmap` (v1–v2) приносят `lakes`; приложение разово заливает их в
   * маску при открытии, здесь это поле просто игнорируется.
   */
  function fromJSON(data) {
    if (!data || !Array.isArray(data.rivers)) return null;
    return {
      version: data.version || 1,
      cell: data.cell || 8,
      gw: data.gw || 0,
      gh: data.gh || 0,
      rivers: data.rivers,
      falls: Array.isArray(data.falls) ? data.falls : [],
      marshes: Array.isArray(data.marshes) ? data.marshes : [],
      stats: data.stats || null
    };
  }

  AF.Hydro = { build, toJSON, fromJSON, pickCell, carveMask };
})();
