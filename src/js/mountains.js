'use strict';

(function () {
  'use strict';

  /**
   * Горы — векторный слой из цепочек треугольников в мировых координатах.
   *
   * Где они берутся. Не из отдельного шума и не из «всего, что выше порога».
   * `tectonics.js` считает пояса поднятий вдоль границ плит (коллизии,
   * субдукция, океан-океан). Этот же пояс прибавляется к высотам гидросети,
   * поэтому реки обходят хребет, а горы стоят на его линии. Горы не
   * пересчитывают геологию заново: пояс уже содержит полилинию, тип и силу.
   *
   * Треугольники ставятся вдоль линии пояса с постоянным шагом, только там,
   * где решётка гидросети видит сушу (clip по маске) и есть запас от моря и
   * края листа. Размер и ранг — от силы поднятия. Цепь рвётся на воде: у
   * островов и через проливы горы остаются отдельными цепями, а не летят по
   * морю.
   *
   * Второй источник — **рельефные горы**: высокие гряды базового рельефа вне
   * поясов (верхние 15 % суши по высоте). Без них пятно выше 900 м оставалось
   * без единого значка: пояс — не единственное место, где на карте горы.
   * У таких знаков `src:'relief'` и `chain:-1`, размер — от высоты, густота
   * падает с высотой.
   *
   * Рендер рисует только контур (три ребра), без заливки — так знак читается
   * как линия гор, а не как тёмное пятно. Геометрия в мировых px, поэтому
   * тайл и монолит дают один и тот же пиксель на стыке.
   *
   * Данные: `{ version, cell, triangles: [{x,y,w,h,rot,chain,rank,src}] }`.
   */
  const AF = (window.AF = window.AF || {});
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  // ------------------------------------------------------------------ шум

  function hash2(ix, iy, seed) {
    let h = Math.imul(ix | 0, 0x27d4eb2d) ^ Math.imul(iy | 0, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }

  // ------------------------------------------------------------ расстояние

  /** Расстояние от клетки суши до воды в клетках (8-соседство). */
  function distanceToSea(land, gw, gh) {
    const n = gw * gh;
    const dist = new Float32Array(n);
    const queue = new Int32Array(n);
    let qh = 0;
    let qt = 0;
    for (let i = 0; i < n; i++) {
      if (land[i]) dist[i] = 1e9;
      else {
        dist[i] = 0;
        queue[qt++] = i;
      }
    }
    while (qh < qt) {
      const i = queue[qh++];
      const x = i % gw;
      const y = (i / gw) | 0;
      const nd = dist[i] + 1;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= gh) continue;
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const xx = x + dx;
          if (xx < 0 || xx >= gw) continue;
          const j = yy * gw + xx;
          if (land[j] && dist[j] > nd) {
            dist[j] = nd;
            queue[qt++] = j;
          }
        }
      }
    }
    return dist;
  }

  // ---------------------------------------------------------------- геометрия

  function simplify(pts, tol) {
    if (pts.length < 3) return pts;
    const keep = new Uint8Array(pts.length);
    keep[0] = keep[pts.length - 1] = 1;
    const stack = [[0, pts.length - 1]];
    while (stack.length) {
      const [a, b] = stack.pop();
      let best = -1;
      let bestD = tol;
      const ax = pts[a][0];
      const ay = pts[a][1];
      const bx = pts[b][0];
      const by = pts[b][1];
      const dx = bx - ax;
      const dy = by - ay;
      const len = Math.hypot(dx, dy) || 1;
      for (let i = a + 1; i < b; i++) {
        const d = Math.abs((pts[i][0] - ax) * dy - (pts[i][1] - ay) * dx) / len;
        if (d > bestD) {
          bestD = d;
          best = i;
        }
      }
      if (best > 0) {
        keep[best] = 1;
        stack.push([a, best], [best, b]);
      }
    }
    const out = [];
    for (let i = 0; i < pts.length; i++) if (keep[i]) out.push(pts[i]);
    return out;
  }

  /** Мягкое сглаживание: убирает лесенку из клеток, не срезая изгибы. */
  function smooth(pts, passes) {
    let cur = pts;
    for (let p = 0; p < passes; p++) {
      if (cur.length < 3) return cur;
      const out = [cur[0]];
      for (let i = 1; i + 1 < cur.length; i++) {
        out.push([
          cur[i - 1][0] * 0.25 + cur[i][0] * 0.5 + cur[i + 1][0] * 0.25,
          cur[i - 1][1] * 0.25 + cur[i][1] * 0.5 + cur[i + 1][1] * 0.25
        ]);
      }
      out.push(cur[cur.length - 1]);
      cur = out;
    }
    return cur;
  }

  function polylineLength(pts) {
    let total = 0;
    for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    return total;
  }

  /**
   * Построить горы по тектоническим поясам.
   * @param {{w:number,h:number,seed:number,mask?:Uint8Array,terrain?:object,
   *          tectonics?:number,plates?:Array,hotspots?:Array}} opts
   *   terrain — результат `Hydro.terrain` (в нём уже лежит то же поле
   *   тектоники, что у рек); если не задан, считается по маске.
   */
  function build(opts) {
    const t0 = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
    const w = opts.w | 0;
    const h = opts.h | 0;
    const seed = (opts.seed | 0) || 1;
    const tectonicOn = opts.tectonics === 1 || opts.tectonics === true;
    const out = { version: 1, cell: 1, chains: 0, triangles: [], stats: null };
    if (!tectonicOn && !opts.reliefOnly) return out; // старые карты остаются без гор
    const terrain = opts.terrain || (AF.Hydro && AF.Hydro.terrain
      ? AF.Hydro.terrain({
          mask: opts.mask,
          w,
          h,
          seed,
          cell: opts.cell,
          tectonics: 1,
          tectonicVersion: opts.tectonicVersion,
          crust: opts.crust,
          plates: opts.plates,
          hotspots: opts.hotspots
        })
      : null);
    if (!terrain) return out;

    const cell = terrain.cell;
    const gw = terrain.gw;
    const gh = terrain.gh;
    const land = terrain.land;
    out.cell = cell;

    // Поле тектоники: у Hydro.terrain оно уже посчитано; иначе — своё, по тем
    // же плитам и seed (результат детерминирован и совпадает с реками).
    let tectonic = opts.tectonicData || terrain.tectonics;
    if (!tectonic && tectonicOn && AF.Tectonics && AF.Tectonics.build) {
      tectonic = AF.Tectonics.build({
        tectonicVersion: opts.tectonicVersion,
        crust: opts.crust,
        plates: opts.plates,
        hotspots: opts.hotspots,
        mask: opts.mask,
        w,
        h,
        seed,
        cell
      });
    }
    const belts = tectonic && Array.isArray(tectonic.belts) ? tectonic.belts : [];
    if (!belts.length && !opts.reliefOnly) {
      out.stats = { chains: 0, triangles: 0, length: 0, belts: 0, buildMs: Math.round(now() - t0) };
      return out;
    }
    const uplift = tectonic?.uplift || null;

    const shortSide = Math.min(w, h);
    // Размер знака привязан к короткой стороне: на 1600 это ~21 px, на 24 Мп
    // — ~63 px, поэтому на общем плане цепь читается так же.
    const triW = clamp(shortSide * 0.022, 12, 150);
    const triH = triW * 1.38;
    const spacing = triW * 1.12;
    const minLen = triW * 0.6;
    const seaGap = Math.max(2, Math.round(shortSide * 0.010 / cell));
    const edgeGap = Math.max(2, Math.round(shortSide * 0.010 / cell));
    const dist = distanceToSea(land, gw, gh);
    const margin = triW * 0.5;

    // Русла: горный знак не ставим на реку. Там долина или перевал, а не
    // хребет; иначе треугольники ложатся прямо на воду. Индекс по клеткам
    // triW: запрос — 3×3 соседних, поэтому это O(точек рек), не O(гор×рек).
    const riverHash = new Map();
    const riverGap = triW * 0.55;
    const rkey = (gx, gy) => gx + ',' + gy;
    for (const r of opts.rivers || []) {
      for (const p of r.pts || []) {
        if (!p) continue;
        const gx = Math.floor(p[0] / triW);
        const gy = Math.floor(p[1] / triW);
        const key = rkey(gx, gy);
        let list = riverHash.get(key);
        if (!list) riverHash.set(key, (list = []));
        list.push(p);
      }
    }
    const nearRiver = (x, y) => {
      if (!riverHash.size) return false;
      const gx = Math.floor(x / triW);
      const gy = Math.floor(y / triW);
      for (let yy = gy - 1; yy <= gy + 1; yy++) {
        for (let xx = gx - 1; xx <= gx + 1; xx++) {
          const list = riverHash.get(rkey(xx, yy));
          if (!list) continue;
          for (const p of list) {
            if (Math.hypot(p[0] - x, p[1] - y) <= riverGap) return true;
          }
        }
      }
      return false;
    };

    let maxAmp = 1e-6;
    for (const b of belts) if (b.amp > maxAmp) maxAmp = b.amp;
    const maxUplift = Math.max(1e-6, tectonic?.stats?.upliftMax || maxAmp);

    const chains = [];
    const triangles = [];
    for (const belt of belts) {
      const rawPts = Array.isArray(belt.pts) ? belt.pts : [];
      if (rawPts.length < 2) continue;
      let pts = simplify(rawPts, Math.max(1, cell));
      pts = smooth(pts, 2);
      if (pts.length < 2) continue;
      const total = polylineLength(pts);
      if (total < minLen) continue;

      // Идём вдоль пояса с постоянным шагом. На воде цепь заканчивается:
      // горы не летят через пролив и не встают на море.
      let chain = null;
      let acc = 0;
      let prev = pts[0];
      for (let s = 1; s < pts.length; s++) {
        const cur = pts[s];
        const dx = cur[0] - prev[0];
        const dy = cur[1] - prev[1];
        const segLen = Math.hypot(dx, dy);
        if (segLen < 1e-6) continue;
        const ux = dx / segLen;
        const uy = dy / segLen;
        while (acc + spacing <= segLen) {
          acc += spacing;
          const f = acc / segLen;
          const x = prev[0] + dx * f;
          const y = prev[1] + dy * f;
          const gx = clamp(Math.floor(x / cell), 0, gw - 1);
          const gy = clamp(Math.floor(y / cell), 0, gh - 1);
          const gi = gy * gw + gx;
          const ok = land[gi] && dist[gi] >= seaGap &&
            x > margin && y > margin && x < w - margin && y < h - margin &&
            gx >= edgeGap && gy >= edgeGap && gx < gw - edgeGap && gy < gh - edgeGap &&
            !nearRiver(x, y);
          if (!ok) {
            if (chain) {
              chains.push(chain);
              chain = null;
            }
            continue;
          }
          if (!chain) chain = { id: chains.length, pts: 0, length: 0, strength: 0, last: null };
          // Сила: пояс задаёт ранг, локальное поднятие — разброс размера.
          const local = uplift ? clamp(uplift[gi] / maxUplift, 0, 1) : belt.strength;
          const strength = clamp(0.55 * belt.strength + 0.45 * local, 0.05, 1);
          const jitter = hash2(chain.id * 31 + Math.round(x), Math.round(y), seed + 611) - 0.5;
          const grow = 0.78 + 0.42 * strength;
          triangles.push({
            x: +x.toFixed(1),
            y: +y.toFixed(1),
            w: +(triW * grow).toFixed(2),
            h: +(triH * grow).toFixed(2),
            rot: +(jitter * 0.12).toFixed(3),
            chain: chain.id,
            rank: 0,
            src: 'belt'
          });
          if (chain.last) chain.length += Math.hypot(x - chain.last[0], y - chain.last[1]);
          chain.last = [x, y];
          chain.pts++;
          chain.strength = Math.max(chain.strength, strength);
        }
        acc -= segLen;
        prev = cur;
        if (chain && chain.pts < 1) chain = null;
      }
      if (chain) chains.push(chain);
    }

    // --- рельефные горы: высокие места вне поясов
    // Пояса поднятия — не единственный источник гор: базовый рельеф тоже даёт
    // хребты, и на карте они выглядят горами, но оставались без значка (пятно
    // выше 900 м без единого треугольника). Берём верхние 15 % суши по высоте
    // и ставим знак на сетке с шагом в полтора размера, не ближе `spacing` к
    // поясным — там уже стоят их знаки.
    let reliefCount = 0;
    if (terrain && terrain.elev) {
      const elev = terrain.elev;
      const BINS = 256;
      const hist = new Uint32Array(BINS);
      let landN = 0;
      for (let i = 0; i < elev.length; i++) {
        if (!land[i]) continue;
        landN++;
        hist[Math.round(clamp(elev[i], 0, 1) * (BINS - 1))]++;
      }
      let thr = 0.7;
      if (landN) {
        let acc = 0;
        for (let k = 0; k < BINS; k++) {
          acc += hist[k];
          if (acc >= landN * 0.85) { thr = k / (BINS - 1); break; }
        }
      }
      const stepCells = Math.max(2, Math.round((spacing * 1.6) / cell));
      const stepPx = stepCells * cell;
      const minGap = spacing * 0.95;
      const takenX = [];
      const takenY = [];
      for (const t of triangles) { takenX.push(t.x); takenY.push(t.y); }
      for (let gy = 1; gy < gh - 1; gy += stepCells) {
        for (let gx = 1; gx < gw - 1; gx += stepCells) {
          const i = gy * gw + gx;
          if (!land[i] || dist[i] < seaGap || elev[i] < thr) continue;
          const t = clamp((elev[i] - thr) / Math.max(0.05, 1 - thr), 0, 1);
          // Не ровная сетка: выше — гуще. На плато знаки реже, на гребнях —
          // почти в каждом узле, иначе получается решётка, а не горы.
          const keep = hash2(gx * 3 + 1, gy * 5 + 7, seed + 533);
          if (keep > 0.35 + 0.65 * t) continue;
          const jx = (hash2(gx, gy, seed + 733) - 0.5) * stepPx * 0.9;
          const jy = (hash2(gx, gy, seed + 977) - 0.5) * stepPx * 0.9;
          const x = +(gx * cell + cell * 0.5 + jx).toFixed(1);
          const y = +(gy * cell + cell * 0.5 + jy).toFixed(1);
          if (x < margin || y < margin || x > w - margin || y > h - margin) continue;
          const placed = Math.floor(y / cell) * gw + Math.floor(x / cell);
          if (!land[placed] || dist[placed] < seaGap) continue;
          if (nearRiver(x, y)) continue;
          let clash = false;
          for (let k = 0; k < takenX.length; k++) {
            if (Math.abs(takenX[k] - x) < minGap && Math.abs(takenY[k] - y) < minGap) {
              clash = true;
              break;
            }
          }
          if (clash) continue;
          const grow = 0.6 + 0.5 * t;
          const jitter = hash2(gx * 7 + 3, gy * 13 + 5, seed + 811) - 0.5;
          triangles.push({
            x: +x.toFixed(1),
            y: +y.toFixed(1),
            w: +(triW * grow).toFixed(2),
            h: +(triH * grow).toFixed(2),
            rot: +(jitter * 0.12).toFixed(3),
            chain: -1,
            rank: +(0.2 + 0.6 * t).toFixed(3),
            src: 'relief'
          });
          takenX.push(x);
          takenY.push(y);
          reliefCount++;

          // Группа-пик: у крупного знака 1–2 поменьше у основания, сбоку.
          // Одиночный треугольник читается как значок на карте, группа — как
          // горный узел; спутники стоят почти на той же линии основания.
          const peers = 1 + Math.round(hash2(gx, gy, seed + 1201));
          const side0 = hash2(gx, gy, seed + 1223) < 0.5 ? -1 : 1;
          for (let p = 1; p <= peers; p++) {
            const side = p === 1 ? side0 : -side0;
            const r1 = hash2(gx + p * 7, gy + p * 11, seed + 1409);
            const sx = x + side * triW * grow * (0.7 + 0.22 * r1);
            const sy = y + (hash2(gx + p * 3, gy + p * 5, seed + 1447) - 0.5) * triH * grow * 0.16;
            if (sx < margin || sy < margin || sx > w - margin || sy > h - margin) continue;
            if (nearRiver(sx, sy)) continue;
            const sgx = clamp(Math.floor(sx / cell), 0, gw - 1);
            const sgy = clamp(Math.floor(sy / cell), 0, gh - 1);
            const si = sgy * gw + sgx;
            // Спутник остаётся в горах: та же высотная ступень и не вода.
            if (!land[si] || dist[si] < seaGap || elev[si] < thr) continue;
            let clash2 = false;
            for (let k = 0; k < takenX.length; k++) {
              if (Math.abs(takenX[k] - sx) < triW * 0.5 && Math.abs(takenY[k] - sy) < triH * 0.35) {
                clash2 = true;
                break;
              }
            }
            if (clash2) continue;
            const small = 0.55 + 0.2 * hash2(sgx, sgy, seed + 1511);
            triangles.push({
              x: +sx.toFixed(1),
              y: +sy.toFixed(1),
              w: +(triW * grow * small).toFixed(2),
              h: +(triH * grow * small).toFixed(2),
              rot: +((jitter + (hash2(sgx, sgy, seed + 1601) - 0.5) * 0.4) * 0.12).toFixed(3),
              chain: -1,
              rank: +((0.2 + 0.6 * t) * 0.75).toFixed(3),
              src: 'relief'
            });
            takenX.push(sx);
            takenY.push(sy);
            reliefCount++;
          }
        }
      }
    }

    // Важность цепи для LOD: длина + сила. На общем плане остаются крупные.
    let maxImportance = 1e-6;
    for (const c of chains) {
      c.importance = (c.length + triW) * (0.55 + 0.45 * c.strength);
      if (c.importance > maxImportance) maxImportance = c.importance;
    }
    const rankOf = new Map();
    for (const c of chains) rankOf.set(c.id, +(c.importance / maxImportance).toFixed(3));
    for (const tri of triangles) tri.rank = rankOf.get(tri.chain) || 0;

    out.chains = chains.length;
    out.triangles = triangles;
    out.stats = {
      chains: chains.length,
      triangles: triangles.length,
      relief: reliefCount,
      length: +chains.reduce((s, c) => s + c.length, 0).toFixed(0),
      belts: belts.length,
      buildMs: Math.round(now() - t0)
    };
    return out;
  }

  function now() {
    return typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
  }

  // ---------------------------------------------------------------- файл

  function toJSON(mountains) {
    if (!mountains) return null;
    const s = mountains.stats || null;
    return {
      version: 1,
      cell: mountains.cell,
      triangles: mountains.triangles || [],
      // В файл — только то, что описывает данные, без замеров сборки.
      stats: s ? { chains: s.chains, triangles: s.triangles, length: s.length } : null
    };
  }

  function fromJSON(data) {
    if (!data || !Array.isArray(data.triangles)) return null;
    const s = data.stats || null;
    return {
      version: data.version || 1,
      cell: data.cell || 1,
      triangles: data.triangles,
      chains: s && s.chains ? s.chains : 0,
      stats: s
    };
  }

  // Склоны вытянуты вдоль соседних вершин одного пояса. В перекрытии
  // остаётся более высокая поверхность, образующая седловину между пиками.
  function shadePeak(peak, prev, next, layer, width, height, x0, y0, stride) {
    const a = prev || peak, b = next || peak;
    const angle = prev || next ? Math.atan2(b.y - a.y, b.x - a.x) : peak.rot || 0;
    const ux = Math.cos(angle), uy = Math.sin(angle);
    const length = Math.max(peak.w * 0.9, Math.min(peak.w * 1.8,
      Math.max(Math.hypot(a.x - peak.x, a.y - peak.y), Math.hypot(b.x - peak.x, b.y - peak.y)) * 1.05));
    const breadth = peak.h * 0.50;
    const extent = Math.max(length, breadth) * 1.35;
    const left = Math.max(0, Math.ceil((peak.x - extent - x0) / stride));
    const right = Math.min(width, Math.floor((peak.x + extent - x0) / stride) + 1);
    const top = Math.max(0, Math.ceil((peak.y - extent - y0) / stride));
    const bottom = Math.min(height, Math.floor((peak.y + extent - y0) / stride) + 1);
    if (left >= right || top >= bottom) return null;
    const phase = peak.x * 0.13 + peak.y * 0.29;
    for (let y = top; y < bottom; y++) {
      for (let x = left; x < right; x++) {
        const dx = x0 + x * stride - peak.x, dy = y0 + y * stride - peak.y;
        const along = (dx * ux + dy * uy) / length;
        const across = (dy * ux - dx * uy) / breadth;
        const crest = 0.16 * Math.sin(5 * along + phase) * (1 - Math.min(1, Math.abs(along)));
        const side = across - crest;
        const flank = Math.abs(side);
        const fold = along * 9 + 4 * flank + phase + (side > 0 ? 2.4 : 0);
        const spur = Math.cos(fold);
        const relief = 1 - Math.abs(along) ** 1.35 - flank / (0.91 + 0.19 * spur);
        if (relief <= 0) continue;
        const i = (y * width + x) * 4;
        const opacity = Math.round(244 * Math.sqrt(relief));
        if (opacity <= layer[i + 3]) continue;
        // Нормаль склона в мировых координатах, свет с северо-запада.
        const crossSlope = side / Math.sqrt(side * side + 0.008);
        const alongSlope = along * breadth / length;
        const light = -(alongSlope * (ux + uy) + crossSlope * (ux - uy)) * 0.68;
        const crestLight = 24 * Math.max(0, 1 - 10 * Math.abs(side)) * relief;
        const face = Math.atan(3 * Math.sin(fold)) * Math.min(1, 5 * flank);
        const tone = 110 + 51 * light + 7 * spur + 18 * face + 29 * relief + crestLight;
        layer[i] = tone + 16;
        layer[i + 1] = tone + 6;
        layer[i + 2] = tone - 9;
        layer[i + 3] = opacity;
      }
    }
    return [left, top, right, bottom];
  }

  AF.Mountains = { build, toJSON, fromJSON, shadePeak };
})();
