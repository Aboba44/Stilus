'use strict';

/**
 * Тектоника: один слой поднятий для рек и гор.
 *
 * Плиты уже есть в `doc.world` (`{x,y,vx,vy,a,c}`) и в `worldgen.js: PlateGeom`.
 * Здесь по тем же ячейкам Вороного и тем же изрезанным границам считается
 * поле поднятия `uplift` на грубой сетке гидросети (`Hydro.pickCell`) и
 * список поясов — полилиний с силой. И реки, и горы выводятся из этого одного
 * поля: `hydro.js: buildElevation` прибавляет uplift к высотам до заполнения
 * впадин, а `mountains.js` ставит цепи вдоль поясов.
 *
 * Типы границ:
 *   • коллизия двух континентальных — широкий высокий хребет;
 *   • субдукция (океаническая + континентальная) — узкая дуга на нависающей
 *     плите; без полярности субдукции нависающей считаем континентальную;
 *   • океан-океан — узкая невысокая цепь;
 *   • расхождение и скольжение — поднятия нет.
 *
 * Стоимость: идём по сегментам границ и штампуем локальные bbox, а не
 * перебираем все клетки на каждый сегмент. Всё детерминировано: seed и данные
 * плит, никакого Math.random.
 *
 * Запуск: window.AF.Tectonics.build({ plates, hotspots, mask, w, h, seed, cell })
 *   → { version, cell, gw, gh, uplift, belts, stats }
 */
(function () {
  const AF = (window.AF = window.AF || {});
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  const VERSION = 1;

  // ------------------------------------------------------------ шум
  // Свой маленький value-noise: модуль не должен зависеть от того, загрузился
  // ли hydro.js раньше. Формула та же, что в hydro.js и worldgen.js.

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

  // ------------------------------------------------------------ геометрия

  function pointInPoly(poly, x, y) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i][0];
      const yi = poly[i][1];
      const xj = poly[j][0];
      const yj = poly[j][1];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi || 1e-9) + xi) inside = !inside;
    }
    return inside;
  }

  function plateOf(raw) {
    return {
      cx: Number(raw.x == null ? raw.cx : raw.x) || 0,
      cy: Number(raw.y == null ? raw.cy : raw.y) || 0,
      vx: Number(raw.vx) || 0,
      vy: Number(raw.vy) || 0,
      ang: Number(raw.a) || 0,
      continental: raw.c === 1 || raw.continental === true
    };
  }

  /** Какая плита под точкой: её ячейка, иначе ближайшее ядро. */
  function hostPlate(cells, plates, x, y) {
    for (let i = 0; i < cells.length; i++) {
      if (cells[i] && cells[i].length >= 3 && pointInPoly(cells[i], x, y)) return i;
    }
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < plates.length; i++) {
      const d = Math.hypot(plates[i].cx - x, plates[i].cy - y);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  }

  /** Квадрат расстояния от точки до отрезка и параметр проекции. */
  function distToSeg(px, py, ax, ay, bx, by) {
    const vx = bx - ax;
    const vy = by - ay;
    const l2 = vx * vx + vy * vy;
    const t = l2 > 0 ? clamp(((px - ax) * vx + (py - ay) * vy) / l2, 0, 1) : 0;
    const dx = px - (ax + vx * t);
    const dy = py - (ay + vy * t);
    return { d: Math.hypot(dx, dy), t };
  }

  /**
   * @param {{plates?:Array, hotspots?:Array, mask?:Uint8Array, w:number, h:number,
   *          seed:number, cell?:number}} opts
   */
  function build(opts) {
    const t0 = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
    const w = Math.max(1, opts.w | 0);
    const h = Math.max(1, opts.h | 0);
    const seed = (opts.seed | 0) || 1;
    const cell = opts.cell || (AF.Hydro && AF.Hydro.pickCell
      ? AF.Hydro.pickCell(w, h)
      : clamp(Math.round(Math.min(w, h) / 700), 2, 24));
    const gw = Math.ceil(w / cell);
    const gh = Math.ceil(h / cell);
    const n = gw * gh;
    const uplift = new Float32Array(n);
    const belts = [];
    const stats = {
      version: VERSION,
      cell,
      gw,
      gh,
      belts: 0,
      collision: 0,
      subduction: 0,
      oceanic: 0,
      boundarySegments: 0,
      convergentSegments: 0,
      divergentSegments: 0,
      upliftMax: 0,
      upliftCells: 0,
      buildMs: 0
    };
    const out = { version: VERSION, cell, gw, gh, uplift, belts, stats };

    const platesRaw = Array.isArray(opts.plates) ? opts.plates : [];
    const PG = AF.PlateGeom;
    if (!PG || platesRaw.length < 2) {
      stats.buildMs = Math.round(now() - t0);
      return out;
    }

    const plates = platesRaw.map(plateOf);
    const short = Math.min(w, h);
    const cells = PG.cells(plates, w, h, seed);

    // Амплитуда в единицах нормированной высоты (0..1 у Hydro) и полуширина
    // полосы в мировых px. Коллизия — самая широкая и высокая.
    const PARAM = {
      collision: { amp: 0.30, half: Math.max(6, short * 0.016) },
      subduction: { amp: 0.18, half: Math.max(4, short * 0.0085) },
      oceanic: { amp: 0.11, half: Math.max(3, short * 0.0065) }
    };
    const CONV_MIN = 0.05;

    const flushRun = (run) => {
      if (!run || run.pts.length < 2) return;
      let len = 0;
      for (let k = 1; k < run.pts.length; k++) {
        len += Math.hypot(run.pts[k][0] - run.pts[k - 1][0], run.pts[k][1] - run.pts[k - 1][1]);
      }
      // Совсем короткие обрывки не рисуем: это не пояс, а точка на стыке.
      if (len < Math.max(12, short * 0.012)) return;
      if (run.amp < 0.012) return;
      const strength = clamp(run.amp / 0.30, 0.05, 1);
      belts.push({
        id: belts.length,
        type: run.type,
        pts: run.pts.map((p) => [+p[0].toFixed(1), +p[1].toFixed(1)]),
        strength: +strength.toFixed(3),
        amp: +run.amp.toFixed(3),
        width: +PARAM[run.type].half.toFixed(1),
        length: +len.toFixed(0)
      });
    };
    const stampSegment = (a, b, offX, offY, half, ampA, ampB) => {
      const minX = Math.min(a[0], b[0]) - half + Math.min(0, offX);
      const maxX = Math.max(a[0], b[0]) + half + Math.max(0, offX);
      const minY = Math.min(a[1], b[1]) - half + Math.min(0, offY);
      const maxY = Math.max(a[1], b[1]) + half + Math.max(0, offY);
      let gx0 = Math.floor(minX / cell);
      let gx1 = Math.ceil(maxX / cell);
      let gy0 = Math.floor(minY / cell);
      let gy1 = Math.ceil(maxY / cell);
      if (gx1 < 0 || gy1 < 0 || gx0 >= gw || gy0 >= gh) return;
      if (gx0 < 0) gx0 = 0;
      if (gy0 < 0) gy0 = 0;
      if (gx1 >= gw) gx1 = gw - 1;
      if (gy1 >= gh) gy1 = gh - 1;
      const half2 = half * half;
      for (let gy = gy0; gy <= gy1; gy++) {
        const wy = gy * cell + cell * 0.5 - offY;
        const row = gy * gw;
        for (let gx = gx0; gx <= gx1; gx++) {
          const wx = gx * cell + cell * 0.5 - offX;
          const hit = distToSeg(wx, wy, a[0], a[1], b[0], b[1]);
          if (hit.d >= half) continue;
          // Гаусс поперёк полосы: у краёв плавно, без стенки.
          const q = (hit.d * hit.d) / half2;
          const profile = Math.exp(-2.6 * q);
          const amp = ampA + (ampB - ampA) * hit.t;
          if (amp <= 0) continue;
          const v = amp * profile;
          const i = row + gx;
          if (v > uplift[i]) uplift[i] = v;
        }
      }
    };

    // --- границы плит
    for (let i = 0; i < plates.length; i++) {
      for (let j = i + 1; j < plates.length; j++) {
        const edge = PG.sharedEdge(cells[i], cells[j]);
        if (!edge) continue;
        const curve = PG.boundary(edge, seed, short * 0.03);
        if (!curve || !curve.points || curve.points.length < 2) continue;
        // Та же линия, но с шагом ~20 отрезков: широкая полоса поднятия не
        // требует каждого пикселя изрезанности, а стоимость растёт с числом
        // сегментов. Концы сохраняем.
        const dense = curve.points;
        const step = Math.max(1, Math.ceil((dense.length - 1) / 20));
        const pts = [];
        for (let k = 0; k < dense.length; k += step) pts.push(dense[k]);
        if (pts[pts.length - 1] !== dense[dense.length - 1]) pts.push(dense[dense.length - 1]);
        const segs = pts.length - 1;
        const A = plates[i];
        const B = plates[j];
        const type = A.continental && B.continental
          ? 'collision'
          : A.continental !== B.continental
            ? 'subduction'
            : 'oceanic';
        const P = PARAM[type];
        // Нормаль от A к B: на неё опирается нависающая плита при субдукции.
        let side = 0;
        let nx = 0;
        let ny = 0;
        if (type === 'subduction') {
          const mid = pts[Math.floor(segs / 2)];
          nx = -edge.uy;
          ny = edge.ux;
          if (nx * (B.cx - mid[0]) + ny * (B.cy - mid[1]) < 0) {
            nx = -nx;
            ny = -ny;
          }
          // Нависающая — континентальная. Нормаль смотрит на B, поэтому
          // континентальная A смещает полосу в минус, континентальная B — в плюс.
          side = A.continental ? -1 : 1;
        }
        const offX = nx * P.half * 0.5 * side;
        const offY = ny * P.half * 0.5 * side;
        const phase = (edge.x1 * 0.013 + edge.y1 * 0.017 + seed * 0.00037) % 1;
        // Изменение вдоль границы: длинная волна шума + сужение к концам.
        const envAt = (t) => Math.pow(Math.sin(Math.PI * clamp(t, 0, 1)), 0.45);
        const noiseAt = (t) => 0.55 + 0.9 * fbm(t * (edge.len / Math.max(1, short * 0.16)) + phase * 7, seed * 0.017 + 3.1, seed + 1409, 3);

        let run = null;
        for (let s = 0; s < segs; s++) {
          const a = pts[s];
          const b = pts[s + 1];
          const dx = b[0] - a[0];
          const dy = b[1] - a[1];
          const len = Math.hypot(dx, dy);
          if (len < 1e-6) continue;
          const ux = dx / len;
          const uy = dy / len;
          const mx = (a[0] + b[0]) * 0.5;
          const my = (a[1] + b[1]) * 0.5;
          const conv = PG.convergenceAt(A, B, mx, my, ux, uy);
          stats.boundarySegments++;
          if (conv <= CONV_MIN) {
            stats.divergentSegments++;
            if (run) {
              flushRun(run);
              run = null;
            }
            continue;
          }
          stats.convergentSegments++;
          const ta = s / segs;
          const tb = (s + 1) / segs;
          const convK = clamp(conv / 0.9, 0.2, 1);
          const ampA = P.amp * convK * envAt(ta) * noiseAt(ta);
          const ampB = P.amp * convK * envAt(tb) * noiseAt(tb);
          // Пояс гор идёт по гребню полосы: при субдукции он смещён на
          // нависающую плиту, и горы должны стоять там же, где поднятие.
          if (!run) run = { type, pts: [[a[0] + offX, a[1] + offY]], amp: 0, sum: 0 };
          run.pts.push([b[0] + offX, b[1] + offY]);
          run.sum += ((ampA + ampB) * 0.5) * len;
          stampSegment(a, b, offX, offY, P.half, ampA, ampB);
        }
        if (run) {
          let runLen = 0;
          for (let k = 1; k < run.pts.length; k++) {
            runLen += Math.hypot(run.pts[k][0] - run.pts[k - 1][0], run.pts[k][1] - run.pts[k - 1][1]);
          }
          run.amp = runLen > 0 ? run.sum / runLen : 0;
          flushRun(run);
        }
      }
    }

    // --- горячие точки: короткие цепочки по движению плиты.
    // Это дёшево (несколько bbox), поэтому делаем; горы из них не строятся.
    const hotspots = Array.isArray(opts.hotspots) ? opts.hotspots : [];
    for (const hs of hotspots) {
      const hx = Number(hs.x) || 0;
      const hy = Number(hs.y) || 0;
      const strength = clamp(Number(hs.strength) || 1, 0.2, 2);
      const hi = hostPlate(cells, plates, hx, hy);
      const host = plates[hi] || { vx: 0, vy: 0, ang: 0 };
      let dx = host.vx;
      let dy = host.vy;
      let dl = Math.hypot(dx, dy);
      if (dl < 1e-4) {
        dx = Math.cos(host.ang || 0);
        dy = Math.sin(host.ang || 0);
        dl = 1;
      }
      dx /= dl;
      dy /= dl;
      const count = clamp(2 + Math.round(strength * 3), 2, 6);
      const spacing = short * 0.018;
      const radius = Math.max(3, short * (0.007 + 0.003 * strength));
      const amp0 = 0.055 + 0.05 * strength;
      const half = radius;
      for (let k = 0; k < count; k++) {
        const cx = hx + dx * spacing * k;
        const cy = hy + dy * spacing * k;
        const amp = amp0 * (1 - (0.7 * k) / count) * (1 - 0.18 * k);
        if (amp <= 0) continue;
        let gx0 = Math.floor((cx - half) / cell);
        let gx1 = Math.ceil((cx + half) / cell);
        let gy0 = Math.floor((cy - half) / cell);
        let gy1 = Math.ceil((cy + half) / cell);
        if (gx1 < 0 || gy1 < 0 || gx0 >= gw || gy0 >= gh) continue;
        if (gx0 < 0) gx0 = 0;
        if (gy0 < 0) gy0 = 0;
        if (gx1 >= gw) gx1 = gw - 1;
        if (gy1 >= gh) gy1 = gh - 1;
        for (let gy = gy0; gy <= gy1; gy++) {
          const wy = gy * cell + cell * 0.5;
          const row = gy * gw;
          for (let gx = gx0; gx <= gx1; gx++) {
            const wx = gx * cell + cell * 0.5;
            const d = Math.hypot(wx - cx, wy - cy);
            if (d >= radius) continue;
            const v = amp * Math.exp(-2.4 * (d * d) / (radius * radius));
            const i = row + gx;
            if (v > uplift[i]) uplift[i] = v;
          }
        }
      }
    }

    stats.belts = belts.length;
    for (let i = 0; i < n; i++) {
      const v = uplift[i];
      if (v > 0.0005) {
        stats.upliftCells++;
        if (v > stats.upliftMax) stats.upliftMax = v;
      }
    }
    stats.upliftMax = +stats.upliftMax.toFixed(3);
    stats.collision = belts.filter((b) => b.type === 'collision').length;
    stats.subduction = belts.filter((b) => b.type === 'subduction').length;
    stats.oceanic = belts.filter((b) => b.type === 'oceanic').length;
    stats.buildMs = Math.round(now() - t0);
    return out;
  }

  function now() {
    return typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
  }

  AF.Tectonics = { build, VERSION };
})();
