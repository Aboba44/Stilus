'use strict';

/**
 * Тектонический рельеф для рек и гор.
 *
 * Плиты уже есть в `doc.world` (`{x,y,vx,vy,a,c}`) и в `worldgen.js: PlateGeom`.
 * Здесь по тем же ячейкам Вороного и тем же изрезанным границам считается
 * поле поднятия `uplift` на грубой сетке гидросети (`Hydro.pickCell`) и
 * список поясов — полилиний с силой. И реки, и горы выводятся из этого одного
 * поля: `hydro.js: buildElevation` прибавляет uplift к высотам до заполнения
 * впадин, а `mountains.js` ставит цепи вдоль поясов.
 *
 * Типы границ:
 *   • коллизия двух континентальных — хребет, в v4 также плато и предгорный прогиб;
 *   • субдукция (океаническая + континентальная) — узкая дуга на нависающей
 *     плите; без полярности субдукции нависающей считаем континентальную;
 *   • океан-океан — узкая невысокая цепь;
 *   • расхождение континентальных плит — в модели v3 долина на суше.
 *
 * Стоимость: идём по сегментам границ и штампуем локальные bbox, а не
 * перебираем все клетки на каждый сегмент. Всё детерминировано: seed и данные
 * плит, никакого Math.random.
 *
 * Запуск: window.AF.Tectonics.build({ plates, hotspots, mask, w, h, seed, cell })
 *   → { version, cell, gw, gh, uplift, riftDepth, forelandDepth, belts, stats }
 */
(function () {
  const AF = (window.AF = window.AF || {});
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  const VERSION = 6;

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
      id: raw.id,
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
      version: opts.tectonicVersion ?? VERSION,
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
      slidingSegments: 0,
      quietSegments: 0,
      upliftMax: 0,
      upliftCells: 0,
      buildMs: 0
    };
    const out = { version: stats.version, cell, gw, gh, uplift, riftDepth: null, forelandDepth: null, belts, stats };

    const platesRaw = Array.isArray(opts.plates) ? opts.plates : [];
    const PG = AF.PlateGeom;
    if (!PG || platesRaw.length < 2) {
      stats.buildMs = Math.round(now() - t0);
      return out;
    }

    const plates = platesRaw.map(plateOf);
    const short = Math.min(w, h);
    const cells = PG.cells(plates, w, h, seed, opts.crust?.boundaryVersion ?? 1, opts.crust?.boundaryOverrides);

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
      const amp = run.sum / len;
      if (amp < 0.012) return;
      const strength = clamp(amp / 0.30, 0.05, 1);
      belts.push({
        id: belts.length,
        type: run.type,
        pts: run.pts.map((p) => [+p[0].toFixed(1), +p[1].toFixed(1)]),
        strength: +strength.toFixed(3),
        amp: +amp.toFixed(3),
        width: +PARAM[run.type].half.toFixed(1),
        length: +len.toFixed(0)
      });
    };
    const stampSegment = (a, b, offX, offY, half, ampA, ampB, field = uplift, plateau = false) => {
      const valley = field !== uplift;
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
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const length2 = dx * dx + dy * dy;
      for (let gy = gy0; gy <= gy1; gy++) {
        const wy = gy * cell + cell * 0.5 - offY;
        const row = gy * gw;
        for (let gx = gx0; gx <= gx1; gx++) {
          const wx = gx * cell + cell * 0.5 - offX;
          const t = length2 > 0 ? clamp(((wx - a[0]) * dx + (wy - a[1]) * dy) / length2, 0, 1) : 0;
          const rx = wx - (a[0] + dx * t), ry = wy - (a[1] + dy * t);
          // Для прежних миров сохраняем прежний порядок округления.
          const distance2 = out.version >= 5 ? rx * rx + ry * ry : Math.hypot(rx, ry) ** 2;
          if (distance2 >= half2) continue;
          const q = distance2 / half2;
          const profile = plateau ? (1 - q * q) ** 2 : valley ? (1 - q) ** 3 : Math.exp(-2.6 * q);
          const amp = ampA + (ampB - ampA) * t;
          if (amp <= 0) continue;
          const v = amp * profile;
          const i = row + gx;
          if (valley && opts.mask && opts.mask[Math.min(h - 1, Math.floor(gy * cell + cell / 2)) * w +
              Math.min(w - 1, Math.floor(gx * cell + cell / 2))] < 128) continue;
          if (v > field[i]) field[i] = v;
        }
      }
    };

    function stampRift(segments) {
      if (!segments.length) return;
      const length = segments.reduce((total, s) => total + s.len, 0);
      if (length < Math.max(4 * cell, short * 0.02)) return;
      const taper = Math.min(length / 2, Math.max(cell * 3, short * 0.05));
      const envelope = distance => Math.sin(Math.min(1, distance / taper, (length - distance) / taper) * Math.PI / 2);
      const field = out.riftDepth ||= new Float32Array(n);
      let walked = 0;
      for (const { a, b, len, strength } of segments) {
        const half = Math.max(3 * cell, short * (0.020 + 0.023 * strength));
        const depth = 0.32 * strength;
        // Разбиваем и прямое длинное ребро: оба его конца имеют нулевую глубину.
        const steps = Math.max(1, Math.ceil(len / Math.max(taper * 0.5, cell)));
        let from = a;
        for (let k = 1; k <= steps; k++) {
          const t = k / steps;
          const to = k === steps ? b : [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
          stampSegment(from, to, 0, 0, half, depth * envelope(walked + len * (k - 1) / steps),
            depth * envelope(walked + len * t), field);
          from = to;
        }
        walked += len;
      }
    }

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
        const step = opts.tectonicVersion === 1 ? Math.max(1, Math.ceil((dense.length - 1) / 20)) : 1;
        const pts = [];
        for (let k = 0; k < dense.length; k += step) pts.push(dense[k]);
        if (pts[pts.length - 1] !== dense[dense.length - 1]) pts.push(dense[dense.length - 1]);
        const segs = pts.length - 1;
        const A = plates[i];
        const B = plates[j];
        // Сторона плато едина для пары, в том числе на границе со сменой коры.
        let plateauX = 0, plateauY = 0;
        if (out.version >= 4) {
          const keyA = PG.plateKey(A, i), keyB = PG.plateKey(B, j);
          const first = hash2(keyA, keyA, seed) > hash2(keyB, keyB, seed);
          const span = Math.hypot(B.cx - A.cx, B.cy - A.cy) || 1;
          plateauX = (B.cx - A.cx) / span * (first ? -1 : 1);
          plateauY = (B.cy - A.cy) / span * (first ? -1 : 1);
        }
        // Нормаль от A к B: на неё опирается нависающая плита при субдукции.
        let side = 0;
        let nx = 0;
        let ny = 0;
        if (opts.tectonicVersion === 1 && A.continental !== B.continental) {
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
        const phase = (edge.x1 * 0.013 + edge.y1 * 0.017 + seed * 0.00037) % 1;
        // Изменение вдоль границы: длинная волна шума + сужение к концам.
        const envAt = (t) => Math.pow(Math.sin(Math.PI * clamp(t, 0, 1)), 0.45);
        const noiseAt = (t) => 0.55 + 0.9 * fbm(t * (edge.len / Math.max(1, short * 0.16)) + phase * 7, seed * 0.017 + 3.1, seed + 1409, 3);

        let run = null;
        let rift = [];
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
          const local = PG.segment(A, B, i, j, mx, my, ux, uy, seed, out.version, opts.crust);
          const type = local.crustA && local.crustB ? 'collision' : local.crustA !== local.crustB ? 'subduction' : 'oceanic';
          const P = PARAM[type];
          if (run && (type !== run.type || (out.version >= 5 && local.upper !== run.upper))) {
            flushRun(run);
            run = null;
          }
          const conv = local.deformation;
          // Сжатие и растяжение на изгибах сдвига дают узкие локальные
          // поднятия и впадины. На прямом чистом сдвиге перепад равен нулю.
          if (out.version >= 6 && local.motion === 'slide' && Math.abs(local.normal) > CONV_MIN) {
            const width = Math.max(2 * cell, short * 0.009);
            const amplitude = 0.065 * clamp((Math.abs(local.normal) - CONV_MIN) / 0.9, 0, 1);
            const field = local.normal > 0 ? uplift : (out.transformDepth ||= new Float32Array(n));
            stampSegment(a, b, 0, 0, width, amplitude * envAt(s / segs), amplitude * envAt((s + 1) / segs), field);
          }
          if (out.version >= 3 && type === 'collision' && local.motion === 'diverge') {
            rift.push({ a, b, len, strength: clamp((-conv - CONV_MIN) / 1.1, 0, 1) });
          } else if (rift.length) {
            stampRift(rift);
            rift = [];
          }
          const upperSide = local.upper === null ? 0 : local.upper === i ? -1 : 1;
          const offX = (opts.tectonicVersion === 1 ? nx * side : local.nx * upperSide) * P.half * 0.5;
          const offY = (opts.tectonicVersion === 1 ? ny * side : local.ny * upperSide) * P.half * 0.5;
          stats.boundarySegments++;
          if (local.motion === 'slide') stats.slidingSegments++;
          else if (local.motion === 'quiet') stats.quietSegments++;
          else if (local.motion === 'diverge') stats.divergentSegments++;
          else stats.convergentSegments++;
          if (conv <= CONV_MIN) {
            if (run) {
              if (opts.tectonicVersion !== 1) flushRun(run);
              run = null;
            }
            continue;
          }
          const ta = s / segs;
          const tb = (s + 1) / segs;
          const convK = clamp(conv / 0.9, 0.2, 1);
          const ampA = P.amp * convK * envAt(ta) * noiseAt(ta);
          const ampB = P.amp * convK * envAt(tb) * noiseAt(tb);
          // Пояс гор идёт по гребню полосы: при субдукции он смещён на
          // нависающую плиту, и горы должны стоять там же, где поднятие.
          if (!run) run = { type, upper: local.upper, pts: [[a[0] + offX, a[1] + offY]], sum: 0 };
          run.pts.push([b[0] + offX, b[1] + offY]);
          run.sum += ((ampA + ampB) * 0.5) * len;
          stampSegment(a, b, offX, offY, P.half, ampA, ampB);
          if (out.version >= 4 && type === 'collision' && local.motion === 'converge') {
            const width = P.half * (0.6 + 0.9 * convK) * (0.6 + 0.4 * envAt((ta + tb) / 2));
            stampSegment(a, b, plateauX * width * 1.35, plateauY * width * 1.35, width * 1.8,
              ampA * 0.65, ampB * 0.65, uplift, true);
            const depth = out.forelandDepth ||= new Float32Array(n);
            stampSegment(a, b, -plateauX * width * 1.45, -plateauY * width * 1.45, width,
              ampA * 0.55, ampB * 0.55, depth);
          }
        }
        stampRift(rift);
        flushRun(run);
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
      const layout = hotspotLayout(short, strength);
      const track = savedTrack(hs);
      const count = track ? track.length + 1 : layout.count;
      const radius = Math.max(3, short * (0.007 + 0.003 * strength));
      const amp0 = 0.055 + 0.05 * strength;
      const half = radius;
      for (let k = 0; k < count; k++) {
        const cx = track && k ? track[k - 1].x : hx + dx * layout.spacing * k;
        const cy = track && k ? track[k - 1].y : hy + dy * layout.spacing * k;
        const amp = amp0 * (1 - (0.7 * k) / count) * (track ? 1 : 1 - 0.18 * k);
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

  // Векторные слои обзора используют ту же геометрию, что и поднятие,
  // но не требуют растра высот размером с мир.
  function hotspotLayout(size, strength) {
    return { count: clamp(2 + Math.round(strength * 3), 2, 6), spacing: size * 0.018 };
  }

  function savedTrack(spot) {
    return Array.isArray(spot.centers)
      ? spot.centers.filter(p => p && Number.isFinite(p.x) && Number.isFinite(p.y)) : null;
  }

  function geology(raw, w, h, seed, hotspots = [], preview = false, version = 2, events = [], volcanoAssets = {}, crust, changes) {
    const plates = raw.map(plateOf);
    const geom = AF.PlateGeom;
    const cells = geom.cells(plates, w, h, seed, crust?.boundaryVersion ?? 1, crust?.boundaryOverrides);
    const size = Math.min(w, h);
    const width = size * 0.018;
    const zones = [];
    const volcanoes = [];
    const historical = [];
    const eruptions = events.filter(e => e.kind === 'eruption');
    const sources = new Set(eruptions.map(e => e.source));
    for (const source of Object.keys(volcanoAssets)) sources.add(source);
    const positionKey = (x, y) => Math.round(x * 10) + '/' + Math.round(y * 10);
    const positions = new Set(eruptions.filter(e => !e.source).map(e => positionKey(e.x, e.y)));
    const minArcDistance = size * 0.12;
    for (let i = 0; i < plates.length; i++) {
      for (let j = i + 1; j < plates.length; j++) {
        const edge = geom.sharedEdge(cells[i], cells[j]);
        const curve = edge && geom.boundary(edge, seed, size * 0.03);
        if (!curve) continue;
        const a = plates[i], b = plates[j];
        let serial = 0;
        const pairKey = version === 1 ? i * 97 + j : geom.plateKey(a, i) * 97 + geom.plateKey(b, j);
        const spacing = () => size * (0.027 + 0.044 * hash2(pairKey, serial++, seed));
        let next = spacing() / 2;
        for (let k = 1; k < curve.points.length; k++) {
          const from = curve.points[k - 1], to = curve.points[k];
          const dx = to[0] - from[0], dy = to[1] - from[1];
          const len = Math.hypot(dx, dy);
          if (!len) continue;
          const ux = dx / len, uy = dy / len;
          const mx = (from[0] + to[0]) / 2, my = (from[1] + to[1]) / 2;
          const { normal, shear, upper, activity, motion, nx, ny, crustA, crustB } = geom.segment(a, b, i, j, mx, my, ux, uy, seed, version, crust);
          zones.push({ from, to, a: i, b: j, crustA, crustB, motion, normal, nx, ny, shear, activity, high: activity === 'high',
            sinking: upper !== null ? (upper === i ? j : i) : null });
          while (next <= len) {
            if (upper !== null) {
              const host = plates[upper];
              const side = (-uy * (host.cx - mx) + ux * (host.cy - my)) >= 0 ? 1 : -1;
              const toward = upper === i ? -1 : 1;
              const x = from[0] + ux * next + (version === 1 ? -uy * side : nx * toward) * width;
              const y = from[1] + uy * next + (version === 1 ? ux * side : ny * toward) * width;
              if (x >= 0 && x < w && y >= 0 && y < h && pointInPoly(cells[upper], x, y)) {
                const pair = [raw[i].id ?? i, raw[j].id ?? j];
                const source = 'arc/' + pair.join('/') + '/' + serial;
                const center = { x, y, upper, source };
                if (!volcanoes.some(v => Math.hypot(v.x - x, v.y - y) < minArcDistance)) {
                  volcanoes.push(center);
                } else if (sources.has(source) || positions.has(positionKey(x, y))) {
                  // Записанное извержение сохраняет свой вулкан, не смещая соседние.
                  historical.push(center);
                }
              }
            }
            next += spacing();
          }
          next -= len;
        }
      }
    }
    for (const center of historical) volcanoes.push(center);
    const oldCenters = [];
    for (const [chain, spot] of hotspots.entries()) {
      if (!spot || !Number.isFinite(spot.x) || !Number.isFinite(spot.y) ||
          spot.x < 0 || spot.x >= w || spot.y < 0 || spot.y >= h || !plates.length) continue;
      const i = hostPlate(cells, plates, spot.x, spot.y);
      const host = plates[i];
      const source = spot.source || 'hotspot/' + spot.x + '/' + spot.y;
      volcanoes.push({ x: spot.x, y: spot.y, hotspot: true, chain, source });
      const track = savedTrack(spot);
      if (track) {
        const plate = plates[spot.host] || host;
        if (preview && Math.hypot(plate.vx, plate.vy) < 1e-4) continue;
        const angle = preview && Number.isFinite(spot.heading)
          ? Math.atan2(plate.vy, plate.vx) - spot.heading : 0;
        for (const [index, center] of track.entries()) {
          const dx = center.x - spot.x, dy = center.y - spot.y;
          const x = angle ? spot.x + dx * Math.cos(angle) - dy * Math.sin(angle) : center.x;
          const y = angle ? spot.y + dx * Math.sin(angle) + dy * Math.cos(angle) : center.y;
          if (x < 0 || x >= w || y < 0 || y >= h) continue;
          oldCenters.push({ x, y, chain, age: index + 1, source: source + '/' + (index + 1), shapes: angle ? null : center.shapes });
        }
        continue;
      }
      const speed = Math.hypot(host.vx, host.vy);
      if (speed < 1e-4) continue;
      const { count, spacing } = hotspotLayout(size, clamp(Number(spot.strength) || 1, 0.2, 2));
      for (let age = 1; age < count; age++) {
        const x = spot.x + host.vx / speed * spacing * age;
        const y = spot.y + host.vy / speed * spacing * age;
        if (x < 0 || x >= w || y < 0 || y >= h || !pointInPoly(cells[i], x, y)) break;
        oldCenters.push({ x, y, age, chain, source: source + '/' + age });
      }
    }
    if (changes) {
      for (let i = volcanoes.length - 1; i >= 0; i--) {
        const v = volcanoes[i], change = changes[v.source];
        if (change?.removed) volcanoes.splice(i, 1);
        else if (change) volcanoes[i] = { ...v, ...change, source: v.source };
      }
      for (const [source, v] of Object.entries(changes)) {
        if (source.startsWith('manual/') && !v.removed) volcanoes.push({ ...v, source, manual: true });
      }
    }
    return { zones, volcanoes, oldCenters, width };
  }

  function inspect(raw, w, h, seed, crust, data, pos) {
    const plates = raw.map(plateOf);
    const cells = AF.PlateGeom.cells(plates, w, h, seed, crust?.boundaryVersion ?? 1, crust?.boundaryOverrides);
    const index = hostPlate(cells, plates, pos.x, pos.y);
    const continental = crust?.shapes ? AF.PlateGeom.continentalCrust(crust, pos.x, pos.y) : plates[index].continental;
    let nearest = null, distance = Infinity;
    for (const z of data.zones) {
      const { d } = distToSeg(pos.x, pos.y, ...z.from, ...z.to);
      if (d < distance) { distance = d; nearest = z; }
    }
    return { index, continental, nearest, distance, activity: distance <= data.width ? nearest.activity : 'low' };
  }

  function pickGeology(layer, pos, radius, onLand = false) {
    let best = null, nearest = radius;
    if (layer.volcanoes) {
      for (const centers of [layer.data.volcanoes, layer.data.oldCenters]) {
        for (const p of centers) {
          const d = Math.hypot(p.x - pos.x, p.y - pos.y);
          if (d < nearest) { nearest = d; best = p; }
        }
      }
      if (!best && onLand) {
        for (const p of layer.data.oldCenters) {
          for (const s of Array.isArray(p.shapes) ? p.shapes : []) {
            if (!s) continue;
            const { d, t } = distToSeg(pos.x, pos.y, s.x1, s.y1, s.x2, s.y2);
            if (d <= s.r1 + t * (s.r2 - s.r1)) return p;
          }
        }
      }
    }
    if (best || !layer.zones) return best;
    for (const z of layer.data.zones) {
      const { d } = distToSeg(pos.x, pos.y, ...z.from, ...z.to);
      if (d < nearest) { nearest = d; best = z; }
    }
    return best;
  }

  // Поперечные профили в метрах. На стыках выбираем сильнейший вклад,
  // чтобы глубина не зависела от числа отрезков в ломаной.
  function oceanFloor(world, w, h, grid, distance) {
    const { gw, gh, cell, kind } = grid;
    const { plates, seed, params } = world;
    const { zones } = geology(plates, w, h, seed, [], false, params.tectonicVersion, [], {}, params.crust);
    const short = Math.min(w, h);
    const delta = new Int16Array(gw * gh);
    for (const z of zones) {
      const trench = z.sinking != null;
      if (!trench && (z.motion !== 'diverge' || z.crustA || z.crustB || z.normal >= -0.05)) continue;
      const strength = clamp(Math.abs(z.normal) / 1.2, 0, 1);
      const width = trench ? Math.max(2 * cell, short * 0.012) : Math.max(3 * cell, short * 0.045);
      const offset = trench ? (z.sinking === z.a ? -1 : 1) * width * 0.8 : 0;
      const ax = z.from[0] + offset * z.nx, ay = z.from[1] + offset * z.ny;
      const bx = z.to[0] + offset * z.nx, by = z.to[1] + offset * z.ny;
      const x0 = Math.max(0, Math.floor((Math.min(ax, bx) - width) / cell));
      const x1 = Math.min(gw - 1, Math.floor((Math.max(ax, bx) + width) / cell));
      const y0 = Math.max(0, Math.floor((Math.min(ay, by) - width) / cell));
      const y1 = Math.min(gh - 1, Math.floor((Math.max(ay, by) + width) / cell));
      const amplitude = trench ? 2200 + 3200 * strength : -1400 - 1500 * strength;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const i = y * gw + x;
        if (kind[i] !== AF.OceanFlow.OCEAN) continue;
        const q = distToSeg((x + 0.5) * cell, (y + 0.5) * cell, ax, ay, bx, by).d / width;
        if (q >= 1) continue;
        const value = Math.round(amplitude * (1 - q * q) ** 3);
        if (Math.abs(value) > Math.abs(delta[i])) delta[i] = value;
      }
    }
    const data = new Uint16Array(gw * gh);
    const scale = Math.max(4, short / cell * 0.055);
    for (let i = 0; i < data.length; i++) {
      if (kind[i] !== AF.OceanFlow.OCEAN) continue;
      const shelf = clamp((distance[i] - 0.5) / scale, 0, 1);
      const slope = shelf * shelf * (3 - 2 * shelf);
      const rough = fbm(i % gw / scale, Math.floor(i / gw) / scale, seed + 701, 3);
      const basin = 4500 + 900 * rough + delta[i];
      data[i] = Math.round(30 + 170 * shelf + slope * (basin - 200));
    }
    return { gw, gh, cell, data };
  }

  AF.Tectonics = { build, geology, inspect, pickGeology, oceanFloor, VERSION };
})();
