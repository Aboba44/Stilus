'use strict';

/**
 * Гидросеть мира: реки-полилинии и озёра-полигоны в мировых координатах.
 *
 * Вода — это фичи, а не байты: у реки есть путь, ширина и устье, у озера —
 * уровень, площадь и сток. Поэтому река не рвётся на границах частей карты,
 * её можно провести рукой, а карта открывается без пересчёта мира.
 *
 * География здесь настоящая:
 *   • рельеф задаёт крупный шум и хребты, поэтому водоразделы — не идеальный
 *     купол, а сеть долин;
 *   • вода течёт только вниз, по самому крутому уклону (D8 по заполненному
 *     рельефу), поэтому реки огибают хребты и не идут в гору;
 *   • впадины превращаются в озёра; озеро с переливом получает сток, замкнутое
 *     остаётся бессточным (солёным) — но не «обрывается» молча;
 *   • ширина растёт от истока к устью по площади водосбора;
 *   • река заканчивается только в море, в озере или в бессточной впадине.
 *
 * Если климат включён (`opts.climate`), водосбор взвешивается осадками: одна
 * клетка пустыни даёт в разы меньше воды, чем клетка тропического леса, поэтому
 * в пустыне ручьёв почти нет, а в тропиках сеть гуще. Вес нормирован так, что
 * средний по суше равен 1, — иначе поехали бы порог и ширина рек. Без климата
 * всё считается по-прежнему, побитово.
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
  /**
   * Шаг сетки гидросети. Бюджет задан площадью листа (~1 млн клеток), а не
   * короткой стороной: иначе 48 Мп получал 889×667 — грубее, чем 36 Мп
   * (1050×700). Теперь сетка растёт монотонно с площадью, а 48 Мп — 1143×857.
   */
  function pickCell(w, h) {
    return clamp(Math.round(Math.sqrt((w * h) / 1e6)), 2, 24);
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
   *
   * `uplift` — поле тектонических поднятий (`tectonics.js`) на той же сетке.
   * Оно прибавляется к уже нормированным высотам ДО заполнения впадин и
   * врезания русел, поэтому реки сразу видят хребты и обходят их. При
   * `uplift == null` формула и числа остаются прежними побитово.
   */
  function buildElevation(land, gw, gh, cell, seed, uplift) {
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
        const macro = fbm(wx / (cell * 260), wy / (cell * 260), seed + 31, 4);
        const ridge = ridged(wx / (cell * 100), wy / (cell * 100), seed + 77);
        const meso = (fbm(wx / (cell * 7), wy / (cell * 7), seed + 53, 3) - 0.5) * 0.075 * dome;
        const meso2 = (fbm(wx / (cell * 27), wy / (cell * 27), seed + 91, 2) - 0.5) * 0.06 * dome;
        const base = 0.04 + 0.38 * dome;
        const relief = 0.18 * (macro - 0.5) + 0.10 * (ridge - 0.5);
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
    // Тектоника — после нормировки и только на суше. Ноль в поле не меняет
    // результат: e + 0 === e, поэтому tectonics=0 остаётся побитово старым.
    if (uplift) {
      for (let i = 0; i < e.length; i++) {
        if (land[i] && uplift[i] > 0) e[i] += uplift[i];
      }
    }
    return { elev: e, dist };
  }

  /**
   * Поле тектонических поднятий для сетки гидросети. null, если тектоника
   * выключена или модуль не загрузился: тогда рельеф считается по-старому.
   */
  function tectonicsField(opts, w, h, seed, cell, mask) {
    if (!opts.tectonics || !AF.Tectonics || !AF.Tectonics.build) return null;
    try {
      return AF.Tectonics.build({
        plates: opts.plates,
        hotspots: opts.hotspots,
        mask,
        w,
        h,
        seed,
        cell
      });
    } catch (err) {
      console.warn('Тектоника не посчиталась, рельеф без поднятий:', err);
      return null;
    }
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

  const DX8 = [-1, 0, 1, -1, 1, -1, 0, 1];
  const DY8 = [-1, -1, -1, 0, 0, 1, 1, 1];
  const DIST8 = [SQRT2, 1, SQRT2, 1, 1, SQRT2, 1, SQRT2];

  /**
   * Куда течёт клетка: вниз по самому крутому уклону, а если склон кончился —
   * в соседнюю воду. Возвращает клетку-приёмник (recv >= 0) или сток:
   * sink = 1 — океан, sink = 2+ — озеро (метка воды), sink = 0 — впадина.
   */
  function steepest(elev, filled, land, label, gw, gh, i) {
    const x = i % gw;
    const y = (i / gw) | 0;
    let best = -1;
    let bestSlope = 0;
    let sink = 0;
    let sinkDist = 0;
    for (let k = 0; k < 8; k++) {
      const xx = x + DX8[k];
      const yy = y + DY8[k];
      if (xx < 0 || yy < 0 || xx >= gw || yy >= gh) {
        // Край листа — тоже море: река, дошедшая до него, не обрывается в суше.
        if (!sink) {
          sink = 1;
          sinkDist = DIST8[k];
        }
        continue;
      }
      const j = yy * gw + xx;
      if (land[j]) {
        const slope = (filled[i] - filled[j]) / DIST8[k];
        if (slope > bestSlope + 1e-12) {
          bestSlope = slope;
          best = j;
        }
      } else {
        const wl = label[j] || 1;
        // Океан важнее озера, кардинальный сосед — диагонального: иначе
        // река у берега выбирает случайную воду и устье «прыгает».
        if (!sink || (wl === 1 && sink !== 1) || (wl === sink && DIST8[k] < sinkDist)) {
          sink = wl;
          sinkDist = DIST8[k];
        }
      }
    }
    if (best >= 0) return { recv: best, sink: 0, slope: bestSlope };
    return { recv: -1, sink, slope: 0 };
  }

  /**
   * Замкнутая вода меньше нескольких клеток — это не озеро, а лагуна или щель,
   * которую грубая сетка оторвала от моря (в пиксельной маске она связана с
   * океаном через канал шириной меньше клетки). Такая клетка не должна быть
   * узлом стока и попадать в счётчик озёр: заливаем её сушей в РЕШЁТКЕ, маску
   * не трогая. Иначе на 6400 появляются десятки «озёр» площадью 36 px².
   */
  function fillTinyGridWater(land, gw, gh, minCells) {
    const n = gw * gh;
    const sea = new Uint8Array(n);
    const stack = new Int32Array(n);
    let sp = 0;
    const push = (i) => {
      if (!land[i] && !sea[i]) {
        sea[i] = 1;
        stack[sp++] = i;
      }
    };
    for (let x = 0; x < gw; x++) {
      push(x);
      push((gh - 1) * gw + x);
    }
    for (let y = 0; y < gh; y++) {
      push(y * gw);
      push(y * gw + gw - 1);
    }
    while (sp > 0) {
      const i = stack[--sp];
      const x = i % gw;
      const y = (i / gw) | 0;
      if (x > 0) push(i - 1);
      if (x < gw - 1) push(i + 1);
      if (y > 0) push(i - gw);
      if (y < gh - 1) push(i + gw);
    }
    let filled = 0;
    const cells = [];
    for (let i0 = 0; i0 < n; i0++) {
      if (land[i0] || sea[i0]) continue;
      cells.length = 0;
      sp = 0;
      stack[sp++] = i0;
      sea[i0] = 1;
      while (sp > 0) {
        const i = stack[--sp];
        cells.push(i);
        const x = i % gw;
        const y = (i / gw) | 0;
        if (x > 0 && !land[i - 1] && !sea[i - 1]) { sea[i - 1] = 1; stack[sp++] = i - 1; }
        if (x < gw - 1 && !land[i + 1] && !sea[i + 1]) { sea[i + 1] = 1; stack[sp++] = i + 1; }
        if (y > 0 && !land[i - gw] && !sea[i - gw]) { sea[i - gw] = 1; stack[sp++] = i - gw; }
        if (y < gh - 1 && !land[i + gw] && !sea[i + gw]) { sea[i + gw] = 1; stack[sp++] = i + gw; }
      }
      if (cells.length >= minCells) continue;
      for (const c of cells) {
        land[c] = 1;
        filled++;
      }
    }
    return filled;
  }

  /**
   * Крошечный пруд в ямке, куда пришла река. Без климата такая ямка не проходит
   * порог озера, но и оставлять русло обрывающимся в суше нельзя: рисуем воду.
   */
  function carvePond(mask, w, h, x, y, r) {
    const x0 = Math.max(0, Math.floor(x - r));
    const x1 = Math.min(w - 1, Math.ceil(x + r));
    const y0 = Math.max(0, Math.floor(y - r));
    const y1 = Math.min(h - 1, Math.ceil(y + r));
    for (let py = y0; py <= y1; py++) {
      for (let px = x0; px <= x1; px++) {
        if (Math.hypot(px - x, py - y) <= r) mask[py * w + px] = 0;
      }
    }
  }

  /**
   * Водоёмы решётки: 0 — суша, 1 — океан (вода, связанная с краем листа),
   * 2+ — озёра (вода, не связанная с краем). Озеро остаётся отсутствием суши,
   * но для стока это узел: у него есть приток, поверхность и точка перелива.
   */
  function waterBodies(land, gw, gh, cell) {
    const n = gw * gh;
    const label = new Int32Array(n);
    const stack = new Int32Array(n);
    let sp = 0;
    const push = (i) => {
      if (!land[i] && !label[i]) {
        label[i] = 1;
        stack[sp++] = i;
      }
    };
    for (let x = 0; x < gw; x++) {
      push(x);
      push((gh - 1) * gw + x);
    }
    for (let y = 0; y < gh; y++) {
      push(y * gw);
      push(y * gw + gw - 1);
    }
    while (sp > 0) {
      const i = stack[--sp];
      const x = i % gw;
      const y = (i / gw) | 0;
      if (x > 0) push(i - 1);
      if (x < gw - 1) push(i + 1);
      if (y > 0) push(i - gw);
      if (y < gh - 1) push(i + gw);
    }

    const lakes = [];
    for (let i0 = 0; i0 < n; i0++) {
      if (land[i0] || label[i0]) continue;
      const id = lakes.length + 2;
      const cells = [];
      sp = 0;
      stack[sp++] = i0;
      label[i0] = id;
      while (sp > 0) {
        const i = stack[--sp];
        cells.push(i);
        const x = i % gw;
        const y = (i / gw) | 0;
        if (x > 0 && !land[i - 1] && !label[i - 1]) { label[i - 1] = id; stack[sp++] = i - 1; }
        if (x < gw - 1 && !land[i + 1] && !label[i + 1]) { label[i + 1] = id; stack[sp++] = i + 1; }
        if (y > 0 && !land[i - gw] && !label[i - gw]) { label[i - gw] = id; stack[sp++] = i - gw; }
        if (y < gh - 1 && !land[i + gw] && !label[i + gw]) { label[i + gw] = id; stack[sp++] = i + gw; }
      }
      lakes.push({ id, cells, areaPx: cells.length * cell * cell, inflow: 0, total: 0, outlet: -1 });
    }
    return { label, lakes };
  }

  /**
   * Точка перелива каждого озера: самая низкая сухая клетка на его берегу,
   * с которой вода уходит прочь от озера. Если такой нет — озеро бессточное
   * (в решётке это значит, что берег замкнут, а не «река оборвалась»).
   *
   * В сухом климате часть озёр оставляем бессточными намеренно: это плюс
   * реальной гидрографии (Каспий, Чад, Эйр), а не ошибка. Озеро с притоком,
   * но без стока, копит соль — рендер уже умеет солёную воду.
   */
  function lakeOutlets(lakes, elev, filled, land, label, gw, gh, opts) {
    const precip = opts && opts.precip ? opts.precip : null;
    const seed = opts && opts.seed ? opts.seed : 1;
    const minCells = opts && opts.minCells ? opts.minCells : 30;
    for (const lake of lakes) {
      if (precip && lake.cells.length >= minCells) {
        let sum = 0;
        for (const c of lake.cells) sum += precip[c] || 0;
        const mean = sum / lake.cells.length;
        // 350 мм — граница сухих степей и полупустынь. Не все сухие озёра
        // закрыты: детерминированная монета, иначе карта станет одинаковой.
        if (mean < 350 && hash2(lake.id, 17, seed + 91) < 0.45) {
          lake.endorheic = true;
          lake.outlet = -1;
          continue;
        }
      }
      let best = -1;
      let bestKey = Infinity;
      for (const c of lake.cells) {
        const x = c % gw;
        const y = (c / gw) | 0;
        for (let k = 0; k < 8; k++) {
          const xx = x + DX8[k];
          const yy = y + DY8[k];
          if (xx < 0 || yy < 0 || xx >= gw || yy >= gh) continue;
          const j = yy * gw + xx;
          if (!land[j]) continue;
          const step = steepest(elev, filled, land, label, gw, gh, j);
          // Кандидат не годится, если его единственный сток — обратно в озеро:
          // тогда это не перелив, а внутренний склон.
          if (step.sink === lake.id) continue;
          const key = filled[j];
          if (key < bestKey - 1e-9 || (Math.abs(key - bestKey) <= 1e-9 && (best < 0 || j < best))) {
            bestKey = key;
            best = j;
          }
        }
      }
      lake.outlet = best;
    }
  }

  /**
   * Направления D8 и накопление водосбора. Считаем два прохода: первый —
   * притоки в озёра, второй — уже с полным водосбором озера, вылитым в точку
   * перелива. Так река ниже озера не теряет воду, которую собрала выше.
   */
  function flowNetwork(elev, filled, land, label, lakes, gw, gh, cell, weight, transit) {
    const n = gw * gh;
    const recv = new Int32Array(n).fill(-1);
    const sink = new Int32Array(n);
    const touchesSea = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      if (!land[i]) continue;
      const step = steepest(elev, filled, land, label, gw, gh, i);
      recv[i] = step.recv;
      sink[i] = step.sink;
      if (step.sink === 1) touchesSea[i] = 1;
    }

    const area = new Float32Array(n);
    for (let i = 0; i < n; i++) if (land[i]) area[i] = cell * cell;

    const indeg = new Int32Array(n);
    const queue = new Int32Array(n);
    const lakeIn = new Float64Array(lakes.length + 2);

    function accumulate(injectLakes) {
      // Вес клетки: без климата — просто площадь, с климатом — площадь,
      // умноженная на относительные осадки. Среднее веса по суше равно 1,
      // поэтому порог «это уже река» и ширина сохраняют прежний смысл.
      for (let i = 0; i < n; i++) {
        if (land[i]) area[i] = weight ? cell * cell * weight[i] : cell * cell;
      }
      if (injectLakes) {
        for (const lake of lakes) if (lake.outlet >= 0) area[lake.outlet] += lake.total;
      }
      indeg.fill(0);
      for (let i = 0; i < n; i++) {
        const r = recv[i];
        if (land[i] && r >= 0) indeg[r]++;
      }
      let qh = 0;
      let qt = 0;
      for (let i = 0; i < n; i++) if (land[i] && indeg[i] === 0) queue[qt++] = i;
      while (qh < qt) {
        const i = queue[qh++];
        const r = recv[i];
        if (r < 0) {
          if (!injectLakes && sink[i] > 1) lakeIn[sink[i]] += area[i];
          continue;
        }
        area[r] += transit ? area[i] * transit[i] : area[i];
        if (--indeg[r] === 0) queue[qt++] = r;
      }
    }

    accumulate(false);
    for (const lake of lakes) {
      lake.inflow = lakeIn[lake.id] || 0;
      // Дождь на самом зеркале озера тоже питает сток: площадь воды — часть
      // водосбора, иначе ниже большого озера река была бы тоньше, чем выше.
      // С климатом он взвешен осадками над водой — в пустыне озеро собирает
      // меньше, чем в тропиках.
      let rainW = 1;
      if (weight) {
        let sum = 0;
        for (const c of lake.cells) sum += weight[c];
        rainW = lake.cells.length ? sum / lake.cells.length : 1;
      }
      lake.total = lake.inflow + lake.areaPx * rainW;
    }
    // Цепочки озёр: озеро может переливаться в другое озеро. Складываем
    // водосбор по течению, иначе ниже второго озера вода теряется.
    {
      const byId = new Map();
      for (const lake of lakes) byId.set(lake.id, lake);
      const target = new Int32Array(lakes.length + 2);
      for (const lake of lakes) {
        if (lake.outlet < 0) continue;
        let c = lake.outlet;
        let guard = 0;
        while (c >= 0 && guard++ <= n) {
          const r = recv[c];
          if (r < 0) {
            target[lake.id] = sink[c] > 1 ? sink[c] : 0;
            break;
          }
          c = r;
        }
      }
      const indegL = new Int32Array(lakes.length + 2);
      for (const lake of lakes) if (target[lake.id] > 1) indegL[target[lake.id]]++;
      const ql = [];
      for (const lake of lakes) if (indegL[lake.id] === 0) ql.push(lake);
      for (let qi = 0; qi < ql.length; qi++) {
        const lake = ql[qi];
        const t = target[lake.id];
        if (t <= 1) continue;
        const dst = byId.get(t);
        if (!dst) continue;
        dst.total += lake.total;
        if (--indegL[t] === 0) ql.push(dst);
      }
    }
    accumulate(true);

    // Плоские плато и редкие циклы D8: остаток раздаём вниз, как раньше,
    // иначе часть водосбора молча теряется.
    for (let i = 0; i < n; i++) {
      if (!land[i] || indeg[i] === 0) continue;
      const r = recv[i];
      if (r >= 0) area[r] += transit ? area[i] * transit[i] : area[i];
    }
    return { recv, sink, area, touchesSea, lakeIn };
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

  function smoothOpen(pts, iterations) {    let cur = pts;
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

  /**
   * Индексы опорных точек ломаной (Дуглас—Пекер): те вершины, что держат форму.
   * Это ручки редактора, а не данные: сама река остаётся плотной ломаной,
   * поэтому рендер, проверка физики и `.wmap` не меняются.
   */
  function simplifyIdx(pts, tol) {
    if (pts.length < 3) return pts.map((_, i) => i);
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
    for (let i = 0; i < pts.length; i++) if (keep[i]) out.push(i);
    return out;
  }

  function simplify(pts, tol) {
    return simplifyIdx(pts, tol).map((i) => pts[i]);
  }

  /**
   * Изгиб участка полилинии: вес 1 в `index` и 0 на `from`/`to`, плавно между
   * ними (smoothstep — у краёв нулевой наклон, поэтому на стыке нет излома).
   * Ручка тянет не одну вершину (иначе шип), а целую дугу; за краями участка
   * `from`/`to` полилиния остаётся на месте. Меняет `pts` на месте.
   */
  function bendInto(pts, from, to, index, dx, dy) {
    if (!pts.length || !(dx || dy)) return;
    from = Math.max(0, from | 0);
    to = Math.min(pts.length - 1, to | 0);
    index = Math.max(from, Math.min(to, index | 0));
    for (let i = from; i <= to; i++) {
      const t = i === index ? 1 : i < index
        ? (index > from ? (i - from) / (index - from) : 0)
        : (to > index ? (to - i) / (to - index) : 0);
      const w = t * t * (3 - 2 * t);
      if (w <= 0) continue;
      pts[i][0] += dx * w;
      pts[i][1] += dy * w;
    }
  }

  /**
   * Лёгкая извилистость: смещение по нормали от шума по МИРОВЫМ координатам,
   * а не по длине русла. Тогда соседние реки в одной долине изгибаются вместе
   * и не перекрещиваются — иначе получается «коса» из параллельных ниток.
   */
  function meander(pts, amp, wavelength, seed, ok) {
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
      const x1 = pts[i][0] + nx * shift;
      const y1 = pts[i][1] + ny * shift;
      // Смещение не должно уводить русло в воду или в гору: иначе «извилистость»
      // создаёт обрыв на берегу и реку, текущую вверх. Сдвиг не критичен —
      // лучше прямая линия, чем физическая ошибка.
      if (ok && !ok(pts[i][0], pts[i][1], x1, y1)) continue;
      out[i][0] = x1;
      out[i][1] = y1;
    }
    return out;
  }

  // ------------------------------------------------------------ болота

  /** Площадь замкнутого полигона (формула шнурков), в px². */
  function polygonArea(pts) {
    let a = 0;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const q = pts[(i + 1) % pts.length];
      a += p[0] * q[1] - q[0] * p[1];
    }
    return Math.abs(a) * 0.5;
  }

  /** Упрощение замкнутого контура: старт стабилизирован, чтобы результат не
   *  зависел от того, с какой точки начался обход. */
  function simplifyClosed(pts, tol) {
    const n = pts.length;
    if (n < 4) return pts;
    let s = 0;
    for (let i = 1; i < n; i++) {
      if (pts[i][0] < pts[s][0] - 1e-9 ||
        (Math.abs(pts[i][0] - pts[s][0]) <= 1e-9 && pts[i][1] < pts[s][1])) s = i;
    }
    const arr = [];
    for (let i = 0; i < n; i++) arr.push(pts[(s + i) % n]);
    // Дуглас–Пекер на замкнутом кольце нельзя гонять с совпадающими концами:
    // хорда «старт — старт» нулевая, и алгоритм не делит контур вовсе.
    // Режем кольцо в самой дальней от старта точке и упрощаем две половины.
    let far = 1;
    let farD = -1;
    for (let i = 1; i < n; i++) {
      const d = Math.hypot(arr[i][0] - arr[0][0], arr[i][1] - arr[0][1]);
      if (d > farD) {
        farD = d;
        far = i;
      }
    }
    const p1 = simplify(arr.slice(0, far + 1), tol);
    const p2 = simplify(arr.slice(far).concat([arr[0]]), tol);
    const out = p1.slice(0, -1).concat(p2.slice(0, -1));
    return out.length >= 3 ? out : pts;
  }

  /**
   * Контур связной компоненты по клеткам решётки: обход границы «клетка —
   * не клетка». Внешний контур берём самый большой, дырки (озеро внутри
   * болота) не вырезаем: рендер и так кладёт болото только на сушу.
   */
  function componentContour(cells, gw, gh, compId, cid, cell, seed) {
    const cw = gw + 1;
    const next = new Map();
    const addEdge = (ax, ay, bx, by) => {
      const k = ay * cw + ax;
      let list = next.get(k);
      if (!list) {
        list = [];
        next.set(k, list);
      }
      list.push(by * cw + bx);
    };
    for (const i of cells) {
      const x = i % gw;
      const y = (i / gw) | 0;
      const up = y > 0 && compId[i - gw] === cid;
      const down = y < gh - 1 && compId[i + gw] === cid;
      const left = x > 0 && compId[i - 1] === cid;
      const right = x < gw - 1 && compId[i + 1] === cid;
      if (!up) addEdge(x, y, x + 1, y);
      if (!right) addEdge(x + 1, y, x + 1, y + 1);
      if (!down) addEdge(x + 1, y + 1, x, y + 1);
      if (!left) addEdge(x, y + 1, x, y);
    }
    let best = null;
    let bestArea = 0;
    for (const [start, list] of next) {
      while (list.length) {
        const loop = [];
        let cur = start;
        let guard = 0;
        for (;;) {
          const outs = next.get(cur);
          if (!outs || !outs.length) break;
          loop.push(cur);
          cur = outs.pop();
          if (cur === start) break;
          if (++guard > cells.length * 8 + 16) break;
        }
        if (loop.length < 6) continue;
        let area2 = 0;
        for (let i = 0; i < loop.length; i++) {
          const a = loop[i];
          const b = loop[(i + 1) % loop.length];
          area2 += (a % cw) * ((b / cw) | 0) - ((a / cw) | 0) * (b % cw);
        }
        const area = Math.abs(area2) * 0.5;
        if (area > bestArea) {
          bestArea = area;
          best = loop;
        }
      }
    }
    if (!best) return null;
    let poly = best.map((k) => [(k % cw) * cell, ((k / cw) | 0) * cell]);
    // Порядок как у озёр: сначала сгладить лестницу сетки, затем извить
    // мировым шумом и только потом упростить.
    poly = smoothClosed(poly, 3);
    const amp = clamp(Math.sqrt(cells.length) * cell * 0.06, cell * 0.35, cell * 1.2);
    poly = wobbleClosed(poly, amp, seed + 1201);
    poly = simplifyClosed(poly, Math.max(1.2, cell * 0.7));
    return poly.length >= 3 ? poly : null;
  }

  /**
   * Точки контура обязаны лежать на суше: сглаживание и извилистость могут
   * вынести вершину в воду. Тянем её к центроиду (внутрь болота) и, если там
   * вода, ищем сушу по кругу. Точку, которую спасти не удалось, выбрасываем.
   */
  function pullToLand(pts, mask, w, h, cell) {
    let cx = 0;
    let cy = 0;
    for (const p of pts) {
      cx += p[0];
      cy += p[1];
    }
    cx /= pts.length;
    cy /= pts.length;
    const out = [];
    const maxR = Math.max(3, Math.ceil(cell * 1.6));
    for (const p of pts) {
      // Проверяем ровно ту координату, которая уйдёт в файл (0.1 px), иначе
      // округление в тесте/рендере может перешагнуть на соседний пиксель воды.
      const rx = Math.round(p[0] * 10) / 10;
      const ry = Math.round(p[1] * 10) / 10;
      const px = clamp(Math.round(rx), 0, w - 1);
      const py = clamp(Math.round(ry), 0, h - 1);
      if (mask[py * w + px] >= 128) {
        // Уже на суше — координату не трогаем: иначе сглаженный контур
        // превращается в лестницу из целых пикселей.
        out.push([rx, ry]);
        continue;
      }
      let moved = null;
      // 1) внутрь, к центроиду — самый вероятный путь на сушу
      const dx = cx - rx;
      const dy = cy - ry;
      const len = Math.hypot(dx, dy) || 1;
      for (let t = 1; t <= maxR * 2 && !moved; t++) {
        const xx = Math.round(rx + (dx / len) * t * 0.5);
        const yy = Math.round(ry + (dy / len) * t * 0.5);
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        if (mask[yy * w + xx] >= 128) moved = [xx, yy];
      }
      // 2) по кругу — если центроид снаружи (вогнутый берег)
      for (let r = 1; r <= maxR && !moved; r++) {
        for (let k = 0; k < 16; k++) {
          const ang = (k / 16) * Math.PI * 2;
          const xx = Math.round(rx + Math.cos(ang) * r);
          const yy = Math.round(ry + Math.sin(ang) * r);
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          if (mask[yy * w + xx] >= 128) {
            moved = [xx, yy];
            break;
          }
        }
      }
      if (moved) out.push(moved);
    }
    return out.length >= Math.max(3, Math.ceil(pts.length * 0.7)) ? out : null;
  }

  /**
   * Болота: заболоченная суша, не вода. Влажность — заглушка вместо климата:
   * низкий уклон + низкая относительная высота + близость к воде/реке +
   * расход. Порог берётся по доле самых влажных клеток, поэтому болота есть
   * на любом мире с плоскими низинами, а не зависят от абсолютной шкалы.
   * Детерминировано: обход по индексам, сортировка с индексом как вторым
   * ключом, никакого Math.random.
   */
  function buildMarshes(mask, w, h, land, elev, filled, area, qual, distWater, gw, gh, cell, seed, landArea, rain) {
    const n = gw * gh;
    const marshes = [];
    if (n < 16) return marshes;

    // --- расстояние до реки по суше (клетки)
    const riverDist = new Int32Array(n).fill(-1);
    const queue = new Int32Array(n);
    let qh = 0;
    let qt = 0;
    for (let i = 0; i < n; i++) {
      if (land[i] && qual[i]) {
        riverDist[i] = 0;
        queue[qt++] = i;
      }
    }
    while (qh < qt) {
      const i = queue[qh++];
      const x = i % gw;
      const y = (i / gw) | 0;
      for (let k = 0; k < 8; k++) {
        const xx = x + DX8[k];
        const yy = y + DY8[k];
        if (xx < 0 || yy < 0 || xx >= gw || yy >= gh) continue;
        const j = yy * gw + xx;
        if (!land[j] || riverDist[j] >= 0) continue;
        riverDist[j] = riverDist[i] + 1;
        queue[qt++] = j;
      }
    }

    // --- диапазон высот суши
    let eMin = Infinity;
    let eMax = -Infinity;
    for (let i = 0; i < n; i++) {
      if (!land[i]) continue;
      if (elev[i] < eMin) eMin = elev[i];
      if (elev[i] > eMax) eMax = elev[i];
    }
    if (!Number.isFinite(eMin) || eMax - eMin < 1e-6) return marshes;
    const range = eMax - eMin;

    const MAX_NEAR = Math.max(4, Math.round(40 / cell));       // ~40 px до воды
    const MAX_RIVER_NEAR = Math.max(3, Math.round(32 / cell)); // ~32 px до реки
    const MAX_RELIEF = 0.055; // перепад в 3×3; выше — уже склон
    const BUCKETS = 512;
    const wet = new Float32Array(n);
    const reliefArr = new Float32Array(n);
    const hist = new Int32Array(BUCKETS);
    let landCount = 0;
    let candCount = 0;
    for (let y = 0; y < gh; y++) {
      for (let x = 0; x < gw; x++) {
        const i = y * gw + x;
        if (!land[i]) continue;
        landCount++;
        const dw = distWater[i];
        const rd = riverDist[i];
        if (dw > MAX_NEAR && (rd < 0 || rd > MAX_RIVER_NEAR)) continue;
        // локальный перепад: болото не ставим на крутом склоне
        let mn = filled[i];
        let mx = filled[i];
        for (let k = 0; k < 8; k++) {
          const xx = x + DX8[k];
          const yy = y + DY8[k];
          if (xx < 0 || yy < 0 || xx >= gw || yy >= gh) continue;
          const j = yy * gw + xx;
          if (!land[j]) continue;
          if (filled[j] < mn) mn = filled[j];
          if (filled[j] > mx) mx = filled[j];
        }
        const relief = mx - mn;
        if (relief > MAX_RELIEF) continue;
        reliefArr[i] = relief;
        const flat = clamp(1 - relief / MAX_RELIEF, 0, 1);
        const low = clamp(1 - ((elev[i] - eMin) / range) * 1.35, 0, 1);
        const near = Math.exp(-(dw * cell) / 45);
        const rnear = rd >= 0 ? Math.exp(-(rd * cell) / 35) : 0;
        const q = area[i] / Math.max(1, landArea);
        const flow = clamp(Math.sqrt(q / 0.02), 0, 1);
        // С климатом часть веса отдаём осадкам: тропики и наветренные
        // побережья сырые, внутренности материков и пустыни — сухие. Без
        // климата формула прежняя, побитово.
        let value;
        if (rain) {
          const rainW = clamp(rain[i] * 0.5, 0, 1);
          value = 0.27 * flat + 0.20 * low + 0.17 * near + 0.08 * rnear + 0.12 * flow + 0.16 * rainW;
        } else {
          value = 0.32 * flat + 0.24 * low + 0.20 * near + 0.10 * rnear + 0.14 * flow;
        }
        wet[i] = value;
        hist[clamp((value * BUCKETS) | 0, 0, BUCKETS - 1)]++;
        candCount++;
      }
    }
    if (candCount < 20) return marshes;

    // --- порог: целимся в долю СУШИ, а не кандидатов. Иначе узкая полоса у
    // воды (самые влажные клетки) забирает весь бюджет, и болото выходит
    // ниткой вдоль берега вместо пятна в низине. Гистограмма вместо
    // сортировки: O(n) и без массива индексов на сотни тысяч клеток.
    const wantWet = Math.max(4, Math.floor(landCount * 0.075));
    let acc = 0;
    let bucket = BUCKETS - 1;
    for (; bucket >= 0; bucket--) {
      acc += hist[bucket];
      if (acc >= wantWet) break;
    }
    let threshold = Math.max(0, bucket) / BUCKETS;
    if (threshold < 0.38) threshold = 0.38;

    let isWet = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      if (land[i] && wet[i] >= threshold) isWet[i] = 1;
    }
    // Морфологическое большинство 3×3: одиночные дырки и мысы на пороге
    // превращаются в дырявую бахрому, которую потом не сгладить. Считаем
    // только сушу, поэтому вода остаётся водой.
    const wetMask = new Uint8Array(n);
    for (let y = 0; y < gh; y++) {
      for (let x = 0; x < gw; x++) {
        const i = y * gw + x;
        if (!land[i]) continue;
        let cnt = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const yy = y + dy;
          if (yy < 0 || yy >= gh) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx;
            if (xx < 0 || xx >= gw) continue;
            const j = yy * gw + xx;
            if (land[j] && isWet[j]) cnt++;
          }
        }
        if (cnt >= 5) wetMask[i] = 1;
      }
    }
    isWet = wetMask;

    // --- связные компоненты (4-соседство), порядок обхода — по индексу
    const compId = new Int32Array(n).fill(-1);
    const stack = new Int32Array(n);
    const minArea = Math.max(1200, landArea * 0.0010);
    const comps = [];
    let cid = 0;
    for (let i0 = 0; i0 < n; i0++) {
      if (!isWet[i0] || compId[i0] >= 0) continue;
      cid++;
      const cells = [];
      let sp = 0;
      stack[sp++] = i0;
      compId[i0] = cid;
      let sumWet = 0;
      let sumRelief = 0;
      while (sp > 0) {
        const i = stack[--sp];
        cells.push(i);
        sumWet += wet[i];
        sumRelief += reliefArr[i];
        const x = i % gw;
        const y = (i / gw) | 0;
        if (x > 0 && isWet[i - 1] && compId[i - 1] < 0) { compId[i - 1] = cid; stack[sp++] = i - 1; }
        if (x < gw - 1 && isWet[i + 1] && compId[i + 1] < 0) { compId[i + 1] = cid; stack[sp++] = i + 1; }
        if (y > 0 && isWet[i - gw] && compId[i - gw] < 0) { compId[i - gw] = cid; stack[sp++] = i - gw; }
        if (y < gh - 1 && isWet[i + gw] && compId[i + gw] < 0) { compId[i + gw] = cid; stack[sp++] = i + gw; }
      }
      const areaPx = cells.length * cell * cell;
      if (areaPx < minArea) continue;
      const avgRelief = sumRelief / cells.length;
      if (avgRelief > MAX_RELIEF * 0.8) continue;
      comps.push({ cells, areaPx, avgWet: sumWet / cells.length });
    }

    // Крупные — первыми: при упоре в потолок числа мелкие отсеиваются
    // предсказуемо, а не случайно.
    comps.sort((a, b) => b.areaPx - a.areaPx || a.cells[0] - b.cells[0]);
    const limit = Math.min(60, comps.length);
    for (let ci = 0; ci < limit; ci++) {
      const comp = comps[ci];
      let poly = componentContour(comp.cells, gw, gh, compId, ci >= 0 ? compId[comp.cells[0]] : 0, cell, seed);
      if (!poly) continue;
      poly = pullToLand(poly, mask, w, h, cell);
      if (!poly) continue;
      // округление и удаление дублей
      const pts = [];
      for (const p of poly) {
        const q = [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10];
        if (!pts.length || Math.hypot(q[0] - pts[pts.length - 1][0], q[1] - pts[pts.length - 1][1]) > 0.25) {
          pts.push(q);
        }
      }
      if (pts.length >= 3 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) <= 0.25) {
        pts.pop();
      }
      if (pts.length < 3) continue;
      const t = clamp((comp.avgWet - threshold) / Math.max(0.05, 0.9 - threshold), 0, 1);
      marshes.push({
        id: marshes.length + 1,
        pts,
        density: +clamp(0.28 + 0.62 * t, 0.25, 0.9).toFixed(2),
        source: 'gen',
        name: null
      });
    }
    return marshes;
  }

  // ------------------------------------------------------------ сборка

  /**
   * @param {{mask:Uint8Array,w:number,h:number,seed:number,rivers?:number,cell?:number,debug?:boolean}} opts
   * @returns {object} hydro
   */
  /**
   * Рукава дельты у устья большой реки. Ветка идёт от точки чуть выше устья
   * вбок и обрывается, как только попала в воду: конец рукава — всегда море,
   * поэтому проверка «ни одна река не кончается в суше» остаётся в силе.
   * Ширина падает к концу, как у настоящего рукава.
   */
  /**
   * Рукава дельты у устья большой реки. Ветка идёт от точки чуть выше устья
   * вбок и обрывается, как только попала в воду: конец рукава — всегда море,
   * поэтому проверка «ни одна река не кончается в суше» остаётся в силе.
   * Ширина падает к концу, как у настоящего рукава.
   *
   * Воду проверяем по ПИКСЕЛЬНОЙ маске, а не по грубой клетке: клетка бывает
   * помечена водой по большинству, а её край — суша, и рукав кончался бы на
   * берегу.
   */
  function addDeltaArms(rivers, waterAt, cell, shortSide) {
    const minW = Math.max(2, shortSide * 0.0015);
    const extra = [];
    for (const r of rivers) {
      if (!r || !r.mouth || r.mouth.type !== 'sea') continue;
      const pts = r.pts;
      if (!pts || pts.length < 6) continue;
      const wTail = Array.isArray(r.w) ? r.w.slice(-4) : [r.w || 1];
      const wLast = Math.max(...wTail);
      if (!(wLast >= minW)) continue;
      // Развилка — заметно выше устья: рукава должны идти по суше, иначе
      // они тонут в цвете моря и дельты не видно.
      const back = Math.max(3, Math.round(pts.length * 0.18));
      const k = Math.max(1, pts.length - back);
      const a = pts[k];
      const b = pts[pts.length - 1];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len = Math.sqrt(dx * dx + dy * dy);
      if (!(len > cell * 6)) continue;
      const ux = dx / len;
      const uy = dy / len;
      const armLen = Math.min(len * 0.9, Math.max(cell * 14, shortSide * 0.035));
      for (const side of [-1, 1]) {
        const ca = Math.cos(side * 0.42);
        const sa = Math.sin(side * 0.42);
        const vx = ux * ca - uy * sa;
        const vy = ux * sa + uy * ca;
        const armPts = [[a[0], a[1]]];
        let hit = false;
        const steps = 10;
        for (let st = 1; st <= steps; st++) {
          const px = a[0] + (vx * armLen * st) / steps;
          const py = a[1] + (vy * armLen * st) / steps;
          if (!waterAt(px, py)) {
            armPts.push([+px.toFixed(2), +py.toFixed(2)]);
            continue;
          }
          armPts.push([+px.toFixed(2), +py.toFixed(2)]);
          hit = true;
          break;
        }
        if (!hit || armPts.length < 3) continue;
        const w = armPts.map((p, i) => +Math.max(0.8, wLast * 0.55 * (1 - i / (armPts.length + 1))).toFixed(2));
        const wmLast = Array.isArray(r.wM) && r.wM.length ? r.wM[r.wM.length - 1] : 0;
        const wm = armPts.map((p, i) => +Math.max(2, wmLast * 0.55 * (1 - i / (armPts.length + 1))).toFixed(2));
        extra.push({
          pts: armPts,
          w,
          wM: wm,
          order: r.order || 1,
          mouth: { type: 'sea', id: null },
          source: 'gen',
          delta: true
        });
      }
    }
    for (const e of extra) {
      e.id = rivers.length;
      rivers.push(e);
    }
  }

  // ------------------------------------------------------- узлы и правила

  /**
   * Ближайшая точка на ломаной реки. Возвращает расстояние, точку, номер
   * сегмента и долю по нему; null, если ближе maxD не нашлось.
   */
  function nearestOnRiver(river, x, y, maxD) {
    const pts = river && river.pts;
    if (!pts || pts.length < 2) return null;
    let best = null;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const l2 = dx * dx + dy * dy;
      let t = l2 > 0 ? ((x - a[0]) * dx + (y - a[1]) * dy) / l2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const qx = a[0] + dx * t;
      const qy = a[1] + dy * t;
      const d = Math.hypot(qx - x, qy - y);
      if (!best || d < best.d) best = { d, x: qx, y: qy, i, t };
    }
    if (maxD != null && best.d > maxD) return null;
    return best;
  }

  /**
   * Точка на реке по доле длины (0 — исток, 1 — устье). Узел хранит именно
   * долю, а не номер сегмента: тогда он переживает вставку и удаление точек.
   */
  function arcPointAt(river, f) {
    const pts = river && river.pts;
    if (!pts || pts.length < 2) return null;
    let total = 0;
    for (let i = 1; i < pts.length; i++) {
      total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    }
    if (!(total > 0)) return { x: pts[0][0], y: pts[0][1], i: 1, t: 0 };
    let target = Math.max(0, Math.min(1, f)) * total;
    let acc = 0;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const seg = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (acc + seg >= target) {
        const t = seg > 0 ? (target - acc) / seg : 0;
        return { x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, i, t };
      }
      acc += seg;
    }
    const n = pts.length - 1;
    return { x: pts[n][0], y: pts[n][1], i: n, t: 1 };
  }

  /** Доля длины реки, ближайшая к точке (для узла). */
  function arcFractionAt(river, x, y) {
    const pts = river && river.pts;
    if (!pts || pts.length < 2) return null;
    const hit = nearestOnRiver(river, x, y, null);
    if (!hit) return null;
    let total = 0;
    let acc = 0;
    for (let i = 1; i < pts.length; i++) {
      const seg = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      total += seg;
      if (i < hit.i) acc += seg;
      else if (i === hit.i) acc += seg * hit.t;
    }
    return total > 0 ? acc / total : 0;
  }

  /**
   * Узлы слияний: у притока и ствола одна общая точка с id. Без этого связь
   * живёт только в координатах: сдвинул ствол — устье оторвалось. Узел даёт
   * системе точку, за которую держатся все, кто в неё впадает.
   */
  function buildNodes(rivers, cell) {
    const nodes = [];
    const byKey = new Map();
    const g = Math.max(1, cell * 2.5);
    const key = (gx, gy) => gx + ',' + gy;
    // Сетка сегментов: поиск ствола под устьем не должен быть O(рек²).
    const grid = new Map();
    for (const o of rivers) {
      if (!o.pts || o.pts.length < 2) continue;
      for (let i = 1; i < o.pts.length; i++) {
        const a = o.pts[i - 1];
        const b = o.pts[i];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const steps = Math.max(1, Math.ceil(len / g));
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          const gx = Math.floor((a[0] + (b[0] - a[0]) * t) / g);
          const gy = Math.floor((a[1] + (b[1] - a[1]) * t) / g);
          const k = key(gx, gy);
          let list = grid.get(k);
          if (!list) grid.set(k, (list = []));
          list.push({ f: o, a, b });
        }
      }
    }
    const radius = g * 2;
    for (const r of rivers) {
      if (!r.mouth || r.mouth.type !== 'junction' || !r.pts || r.pts.length < 2) continue;
      const p = r.pts[r.pts.length - 1];
      let best = null;
      const gx = Math.floor(p[0] / g);
      const gy = Math.floor(p[1] / g);
      for (let yy = gy - 1; yy <= gy + 1; yy++) {
        for (let xx = gx - 1; xx <= gx + 1; xx++) {
          const list = grid.get(key(xx, yy));
          if (!list) continue;
          for (const s of list) {
            if (s.f === r) continue;
            const a = s.a;
            const b = s.b;
            const dx = b[0] - a[0];
            const dy = b[1] - a[1];
            const l2 = dx * dx + dy * dy;
            let t = l2 > 0 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2 : 0;
            t = t < 0 ? 0 : t > 1 ? 1 : t;
            const qx = a[0] + dx * t;
            const qy = a[1] + dy * t;
            const d = Math.hypot(qx - p[0], qy - p[1]);
            if (d <= radius && (!best || d < best.d)) best = { d, x: qx, y: qy, parent: s.f };
          }
        }
      }
      if (!best) {
        r.mouth.parent = null;
        r.mouth.node = null;
        continue;
      }
      // Устья, сошедшиеся ближе половины пикселя, — один узел: иначе у одного
      // слияния появляется несколько почти совпадающих узлов.
      const kx = Math.round(best.x * 2) / 2;
      const ky = Math.round(best.y * 2) / 2;
      const nk = kx.toFixed(2) + ',' + ky.toFixed(2);
      let node = byKey.get(nk);
      if (!node) {
        node = { id: nodes.length + 1, x: +kx.toFixed(2), y: +ky.toFixed(2) };
        nodes.push(node);
        byKey.set(nk, node);
      }
      r.mouth.parent = best.parent.id;
      r.mouth.node = node.id;
      const at = arcFractionAt(best.parent, best.x, best.y);
      r.mouth.at = at == null ? null : +at.toFixed(4);
      r.pts[r.pts.length - 1] = [node.x, node.y];
      if (!r.jn) r.jn = [];
      if (r.jn.indexOf(node.id) < 0) r.jn.push(node.id);
    }
    return nodes;
  }

  /**
   * Убирает соседние точки ближе 0.05 px (и их ширины). Возвращает true, если
   * что-то убрано. Это чисто механическая чистка: форма русла не меняется.
   */
  function dedupeRiver(r) {
    const pts = r && r.pts;
    if (!pts || pts.length < 2) return false;
    let touched = false;
    for (let i = pts.length - 1; i >= 1; i--) {
      if (Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]) < 0.05) {
        pts.splice(i, 1);
        if (Array.isArray(r.w) && r.w.length > i) r.w.splice(i, 1);
        if (Array.isArray(r.wM) && r.wM.length > i) r.wM.splice(i, 1);
        touched = true;
      }
    }
    return touched;
  }

  /** Границы реки: нужны для локального ремонта и проверок. */
  function riverBounds(r) {
    if (!r.pts || !r.pts.length) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of r.pts) {
      if (p[0] < x0) x0 = p[0];
      if (p[1] < y0) y0 = p[1];
      if (p[0] > x1) x1 = p[0];
      if (p[1] > y1) y1 = p[1];
    }
    return { x0, y0, x1, y1 };
  }

  function rectsOverlap(a, b, pad) {
    const p = pad || 0;
    return a.x0 <= b.x1 + p && a.x1 >= b.x0 - p && a.y0 <= b.y1 + p && a.y1 >= b.y0 - p;
  }

  function unionBounds(a, b) {
    if (!a) return b;
    if (!b) return a;
    return {
      x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0),
      x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1)
    };
  }

  /**
   * Нарушения, которые система не должна пропускать. Только чтение; ничего не
   * меняет. Возвращает { ok, total, counts, samples }.
   */
  function validate(hydro, opts) {
    opts = opts || {};
    const rivers = (hydro && hydro.rivers) || [];
    const list = (hydro && hydro.nodes) || [];
    const byId = new Map();
    for (const n of list) byId.set(n.id, n);
    const parents = new Map();
    for (const r of rivers) parents.set(r.id, r);
    const counts = {
      short: 0, widths: 0, dupe: 0, widthDown: 0,
      noNode: 0, noParent: 0, nodeMiss: 0, nodeOff: 0
    };
    const samples = [];
    const note = (kind, r, extra) => {
      counts[kind] = (counts[kind] || 0) + 1;
      if (samples.length < 5) samples.push({ kind, id: r && r.id, ...(extra || {}) });
    };
    for (const r of rivers) {
      const pts = r.pts || [];
      if (pts.length < 2) { note('short', r); continue; }
      // Ширина бывает числом, парой [исток, устье] (ручные и старые реки) или
      // массивом по точкам (генерация). Всё три формы законны.
      const wArr = Array.isArray(r.w) ? r.w : null;
      const perPoint = !!wArr && wArr.length === pts.length;
      if (wArr && !perPoint && wArr.length > 2) note('widths', r);
      for (let i = 1; i < pts.length; i++) {
        if (Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]) < 0.05) {
          note('dupe', r, { i });
          break;
        }
      }
      // Рукав дельты — не река, а ветвь: он делит расход, поэтому ширина к
      // морю падает. Требование «не убывает» к нему не относится.
      if (perPoint && !r.delta) {
        for (let i = 1; i < r.w.length; i++) {
          if (r.w[i] < r.w[i - 1] - 1e-6) { note('widthDown', r, { i }); break; }
        }
      }
      if (!r.mouth || r.mouth.type !== 'junction') continue;
      if (!r.mouth.node) { note('noNode', r); continue; }
      const node = byId.get(r.mouth.node);
      const parent = parents.get(r.mouth.parent);
      if (!node) { note('nodeMiss', r, { node: r.mouth.node }); continue; }
      if (!parent || parent === r) { note('noParent', r); continue; }
      const p = pts[pts.length - 1];
      if (Math.hypot(p[0] - node.x, p[1] - node.y) > 0.02) note('nodeOff', r, { node: node.id });
      const hit = nearestOnRiver(parent, p[0], p[1], opts.nodeSnap == null ? 1.5 : opts.nodeSnap);
      if (!hit) note('nodeOff', r, { node: node.id, why: 'parent' });
    }
    let total = 0;
    for (const k of Object.keys(counts)) total += counts[k];
    return { ok: total === 0, total, counts, samples };
  }

  /**
   * Починка «механических» поломок: дубли, убывающая ширина, оторванные устья.
   * Не двигает то, что человек нарисовал осознанно (подъёмы и пересечения
   * остаются флагами проверки физики). Возвращает прямоугольник изменений.
   */
  function repair(hydro, opts) {
    opts = opts || {};
    const rivers = (hydro && hydro.rivers) || [];
    const rect = opts.rect || null;
    const pad = opts.pad == null ? 2 : opts.pad;
    if (!Array.isArray(hydro.nodes)) hydro.nodes = [];
    const byId = new Map();
    for (const r of rivers) if (r.id != null) byId.set(r.id, r);
    const nodes = new Map();
    for (const n of hydro.nodes) nodes.set(n.id, n);
    let changed = null;
    const touch = (r) => {
      const b = riverBounds(r);
      if (b) changed = unionBounds(changed, b);
    };
    const inArea = (r) => {
      if (!rect) return true;
      const b = riverBounds(r);
      return !!b && rectsOverlap(b, rect, pad);
    };
    // 1. Дубли точек и убывающая ширина.
    for (const r of rivers) {
      if (!inArea(r)) continue;
      const pts = r.pts || [];
      if (pts.length < 2) continue;
      let touched = dedupeRiver(r);
      if (Array.isArray(r.w) && !r.delta) {
        for (let i = 1; i < r.w.length; i++) {
          if (r.w[i] < r.w[i - 1]) { r.w[i] = r.w[i - 1]; touched = true; }
        }
      }
      if (touched) touch(r);
    }
    // 2. Устья-слияния: узел обязан лежать на стволе.
    const eps = Math.max(1, (hydro.cell || 4) * 1.5);
    for (const r of rivers) {
      if (!r.mouth || r.mouth.type !== 'junction' || !r.pts || r.pts.length < 2) continue;
      if (!inArea(r)) continue;
      const p = r.pts[r.pts.length - 1];
      let parent = byId.get(r.mouth.parent);
      // Ствол — источник правды: узел стоит на нём в своей доле длины, поэтому
      // сдвинули ствол — устье поехало вместе с ним, а не «нашло ближайшую».
      let hit = parent && parent !== r
        ? (r.mouth.at != null && isFinite(r.mouth.at)
          ? arcPointAt(parent, r.mouth.at)
          : nearestOnRiver(parent, p[0], p[1], null))
        : null;
      if (!hit) {
        // Ствол удалили или увели: ищем нового по всему миру, но только рядом.
        let best = null;
        for (const o of rivers) {
          if (o === r || !o.pts || o.pts.length < 2) continue;
          const b = riverBounds(o);
          if (!b || !rectsOverlap(b, { x0: p[0], y0: p[1], x1: p[0], y1: p[1] }, eps)) continue;
          const h = nearestOnRiver(o, p[0], p[1], eps);
          if (h && (!best || h.d < best.d)) best = { ...h, river: o };
        }
        if (best) { hit = best; parent = best.river; }
      }
      if (!hit) {
        // Ствол исчез и нового рядом нет: приток больше не приток, а русло,
        // кончающееся в земле. Врать «слияние без узла» нельзя.
        r.mouth = { type: 'basin', id: null };
        if (r.jn) r.jn.length = 0;
        touch(r);
        continue;
      }
      const kx = Math.round(hit.x * 2) / 2;
      const ky = Math.round(hit.y * 2) / 2;
      const nk = kx.toFixed(2) + ',' + ky.toFixed(2);
      let node = null;
      for (const n of nodes.values()) {
        if (n.x.toFixed(2) + ',' + n.y.toFixed(2) === nk) { node = n; break; }
      }
      if (!node) {
        node = { id: hydro.nodes.length + 1, x: +kx.toFixed(2), y: +ky.toFixed(2) };
        hydro.nodes.push(node);
        nodes.set(node.id, node);
      }
      const moved = Math.abs(p[0] - node.x) > 0.01 || Math.abs(p[1] - node.y) > 0.01;
      r.pts[r.pts.length - 1] = [node.x, node.y];
      r.mouth.parent = parent.id;
      r.mouth.node = node.id;
      const at = arcFractionAt(parent, hit.x, hit.y);
      r.mouth.at = at == null ? null : +at.toFixed(4);
      if (!r.jn) r.jn = [];
      if (r.jn.indexOf(node.id) < 0) r.jn.push(node.id);
      if (moved) touch(r);
    }
    return { rect: changed, nodes: hydro.nodes.length };
  }

  /**
   * Пересобрать связи для старой карты (в файле их не было): узлы и родители
   * выводятся из геометрии. Геометрия не меняется, кроме прижатия устьев.
   */
  function relink(hydro) {
    if (!hydro || !Array.isArray(hydro.rivers)) return null;
    hydro.nodes = [];
    for (const r of hydro.rivers) {
      if (r.mouth && r.mouth.type === 'junction') {
        r.mouth.parent = null;
        r.mouth.node = null;
      }
      r.jn = [];
    }
    hydro.nodes = buildNodes(hydro.rivers, hydro.cell || 4);
    return repair(hydro, {});
  }

  function build(opts) {
    const t0 = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
    const w = opts.w | 0;
    const h = opts.h | 0;
    const mask = opts.mask;
    const seed = (opts.seed | 0) || 1;
    const density = clamp(opts.rivers == null ? 0.45 : opts.rivers, 0, 1);
    const cell = opts.cell || pickCell(w, h);
    // Физический размер мира. Без него «масштаб» — только доли листа: ширина
    // реки в километрах, уклон и бассейн не имеют смысла. По умолчанию Земля.
    const widthKm = clamp(Number(opts.widthKm) || 40000, 1000, 200000);
    const kmPerPx = widthKm / Math.max(1, w);
    const gw = Math.ceil(w / cell);
    const gh = Math.ceil(h / cell);
    const n = gw * gh;
    const hydro = {
      version: 3,
      cell,
      gw,
      gh,
      widthKm,
      kmPerPx,
      rivers: [],
      nodes: [],
      falls: [],
      marshes: [],
      stats: { rivers: 0, lakesCarved: 0, length: 0, lengthPerMp: 0, widthMax: 0, widthMaxM: 0, buildMs: 0 }
    };
    if (density <= 0.02 || n < 16) return hydro;

    let land = sampleLand(mask, w, h, gw, gh, cell);
    let landCells = 0;
    for (let i = 0; i < n; i++) landCells += land[i];
    if (landCells < 8) return hydro;

    const landArea0 = landCells * cell * cell;
    // Тектоника: то же поле поднятий, что потом читают горы. Считается один
    // раз на сборку; при tectonics=0 поля нет и рельеф прежний побитово.
    const tectonics = tectonicsField(opts, w, h, seed, cell, mask);
    const uplift = tectonics ? tectonics.uplift : null;
    const baseTerrain = buildElevation(land, gw, gh, cell, seed, uplift);
    let elev = baseTerrain.elev;
    // Расстояние до воды в клетках: уже посчитано для рельефа, пригодится
    // болотам (низина у воды) и не требует второго прохода.
    let distWater = baseTerrain.dist;
    // Два прохода «врезания русел»: где воды больше, там земля ниже. Это то,
    // что делает сеть деревообразной — без врезания на гладком склоне D8 даёт
    // пучок параллельных ручьёв, которые текут рядом до самого моря.
    let filled = priorityFlood(elev, land, gw, gh);
    const noWater = new Int32Array(n);
    for (let pass = 0; pass < 2; pass++) {
      const inc = flowNetwork(elev, filled, land, noWater, [], gw, gh, cell);
      for (let i = 0; i < n; i++) {
        if (!land[i] || inc.area[i] <= 0) continue;
        const q = inc.area[i] / landArea0;
        elev[i] -= 0.05 * Math.sqrt(q);
      }
      filled = priorityFlood(elev, land, gw, gh);
    }

    // Впадины — будущие озёра. Озеро остаётся отсутствием суши: полигон
    // вырезается в копии маски. Но для стока это узел — вода входит в него и
    // выходит из точки перелива, иначе река ниже озера теряет весь водосбор.
    // Климат влияет на озёра: в пустыне остаются только крупные водоёмы, в
    // сырых краях — и мелкие. Полный климат считается позже (он сам зависит от
    // вырезанных озёр), поэтому для порога берём грубую оценку осадков на
    // сетке вдвое реже.
    let lakeEst = null;
    if (opts.climate && AF.Climate && AF.Climate.estimate) {
      try {
        lakeEst = AF.Climate.estimate({
          cell,
          gw,
          gh,
          land,
          elev,
          seed,
          params: opts.climate === true ? null : opts.climate
        });
      } catch (err) {
        console.warn('Оценка осадков для озёр не посчиталась:', err);
        lakeEst = null;
      }
    }

    let workMask = mask;
    const shapes = [];
    hydro._lakeShapes = shapes;
    if (opts.carveLakes) {
      const lakeMinShare = opts.lakeMinShare != null ? opts.lakeMinShare : 0.0005;
      const minLake = Math.max(5, Math.round(landCells * lakeMinShare));
      const depressions = findDepressions(elev, filled, land, gw, gh, minLake);
      const meanP = lakeEst && lakeEst.mean > 1 ? lakeEst.mean : 0;
      for (const d of depressions.list) {
        // Осадки над впадиной: чем суше, тем крупнее должен быть водоём.
        let localP = meanP;
        if (lakeEst) {
          let sum = 0;
          for (const c of d.cells) {
            const gx = c % gw;
            const gy = (c / gw) | 0;
            const cx = Math.min(lakeEst.gw - 1, (gx / lakeEst.step) | 0);
            const cy = Math.min(lakeEst.gh - 1, (gy / lakeEst.step) | 0);
            sum += lakeEst.precip[cy * lakeEst.gw + cx];
          }
          if (d.cells.length) localP = sum / d.cells.length;
        }
        const wetFactor = lakeEst ? clamp(localP / meanP, 0.25, 3) : 1;
        if (d.area < minLake / wetFactor) continue;
        const poly = lakePolygon(elev, gw, gh, cell, d.cells, d.level, seed);
        if (poly.length >= 3) {
          // Бессточное озеро в сухом климате — солёное: рисуется иначе.
          poly.salt = !!lakeEst && localP < 450;
          poly.cells = d.cells;
          shapes.push(poly);
        }
      }
      if (shapes.length) workMask = carveMask(mask, w, h, shapes);
      // Крошечные лужи (в том числе осколки полигонов и ямки от шероховатости
      // берега) не озёра: на карте это тёмные дырки. Заполняем их сушей; океан
      // не трогаем. Пересчёт существующей карты сюда не заходит — там вода
      // может быть нарисована рукой.
      const minPx = Math.max(400, cell * cell * 40);
      const cleaned = cleanTinyWater(workMask, w, h, minPx, Math.max(12, Math.round(cell * 4)));
      if (cleaned !== workMask) workMask = cleaned;
      // Полигоны, которые уборка залила сушей, больше не озёра: если оставить
      // их в списке, повторное вырезание вернуло бы лужи обратно.
      const kept = shapes.filter((poly) => {
        for (const p of poly) {
          const x = clamp(Math.round(p[0]), 0, w - 1);
          const y = clamp(Math.round(p[1]), 0, h - 1);
          if (workMask[y * w + x] < 128) return true;
        }
        return false;
      });
      if (kept.length !== shapes.length) {
        shapes.length = 0;
        for (const poly of kept) shapes.push(poly);
      }
      // Уборка могла залить отдельные пиксели внутри оставшегося полигона
      // (не только лужи целиком). Полигон — источник правды об озере,
      // поэтому вырезаем его ещё раз: так маска — неподвижная точка
      // carveMask, и повторное вырезание ничего не добавляет.
      if (shapes.length) workMask = carveMask(workMask, w, h, shapes);
    }
    if (workMask !== mask) {
      land = sampleLand(workMask, w, h, gw, gh, cell);
      landCells = 0;
      for (let i = 0; i < n; i++) landCells += land[i];
      const carvedTerrain = buildElevation(land, gw, gh, cell, seed, uplift);
      elev = carvedTerrain.elev;
      distWater = carvedTerrain.dist;
      filled = priorityFlood(elev, land, gw, gh);
    }
    hydro.stats.lakesCarved = shapes.length;
    // Солёные озёра: их клетки нужны и файлу, и рендеру (мягкая подсветка
    // вместо синей воды). Обычно это бессточные водоёмы сухих краёв.
    const saltCells = [];
    for (const poly of shapes) {
      if (!poly.salt) continue;
      for (const c of poly.cells) {
        // Берём только те клетки впадины, что после вырезания стали водой:
        // край полигона может остаться сушей, и подсвечивать там нечего.
        const gx = c % gw;
        const gy = (c / gw) | 0;
        const px = clamp(Math.round(gx * cell + cell * 0.5), 0, w - 1);
        const py = clamp(Math.round(gy * cell + cell * 0.5), 0, h - 1);
        if (workMask[py * w + px] < 128) saltCells.push(c);
      }
    }
    hydro.salt = saltCells;

    // Климат: та же сетка и тот же рельеф, что у стока (с тектоническим
    // поднятием), поэтому дождевая тень ложится туда же, где стоят горы.
    // При `climate = 0/undefined` не считается вовсе — старые карты побитово
    // прежние. Ошибка не должна валить воду: без климата карта остаётся рабочей.
    if (opts.climate && AF.Climate) {
      try {
        // Рельеф для климата квантуется в 1 байт и хранится в карте. Климат
        // считается от ОДНИХ И ТЕХ ЖЕ данных и при генерации, и при открытии
        // файла, поэтому биомы после сохранения не сдвигаются. Погрешность
        // 1/255 выше сетки — на температуру и дождь влияет на сотые доли.
        let emax = 0;
        for (let i = 0; i < n; i++) if (land[i] && elev[i] > emax) emax = elev[i];
        if (!(emax > 0)) emax = 1;
        const quant = new Uint8Array(n);
        const elevQ = new Float32Array(n);
        for (let i = 0; i < n; i++) {
          if (!land[i]) continue;
          const v = elev[i] / emax;
          const q = v <= 0 ? 1 : Math.min(255, Math.round(v * 255));
          quant[i] = q;
          elevQ[i] = (q / 255) * emax;
        }
        hydro.elevCoarse = { max: emax, cell, gw, gh, data: quant };
        hydro.climate = AF.Climate.build({
          cell,
          gw,
          gh,
          land,
          elev: elevQ,
          seed,
          params: opts.climate === true ? null : opts.climate
        });
      } catch (err) {
        console.warn('Климат не посчитался:', err);
        hydro.climate = null;
      }
    }

    // --- вес стока: осадки.
    // Без климата веса нет, и реки побитово прежние. С климатом вес —
    // осадки, нормированные так, что среднее по суше равно 1: числа
    // водосбора остаются в «площадях», порог и ширина не меняют смысла.
    // Пустыня получает минимум (родники и оазисы — не ноль), тропики —
    // максимум, чтобы сеть там была гуще, а реки полноводнее.
    let flowWeight = null;
    if (hydro.climate) {
      const precip = hydro.climate.precip;
      let sum = 0;
      let cnt = 0;
      for (let i = 0; i < n; i++) {
        if (!land[i]) continue;
        sum += precip[i];
        cnt++;
      }
      const mean = cnt > 0 ? sum / cnt : 0;
      const alt = hydro.climate.alt || null;
      if (mean > 1) {
        // Степень 1.5: контраст важнее линейности. Линейный вес двигал только
        // самые мелкие ручьи, а нужен он затем, чтобы в пустыне ручьёв не было
        // вовсе, а в тропиках сеть была густой и полноводной. После степени
        // веса нормируются на среднее 1: иначе «единица» водосбора уехала бы
        // вместе с порогом и шириной, и вся сеть стала бы тоньше.
        // Верхнего потолка почти нет (8): срезать тропики нельзя — вместе с
        // ними срезается и общая вода мира.
        flowWeight = new Float32Array(n);
        let wSum = 0;
        let wCnt = 0;
        for (let i = 0; i < n; i++) {
          if (!land[i]) continue;
          const v = clamp(Math.pow(precip[i] / mean, 1.5), 0.08, 8);
          // Таяние ледников: высокогорье даёт воду независимо от дождя —
          // отсюда реки в пустынях с хребтом (Нил, Амударья). Высота в метрах,
          // поэтому добавка не зависит от размера листа.
          const ice = alt ? clamp((alt[i] - 1800) / 1600, 0, 1) * 0.9 : 0;
          flowWeight[i] = v + ice;
          wSum += v + ice;
          wCnt++;
        }
        const wMean = wCnt > 0 && wSum > 0 ? wSum / wCnt : 1;
        for (let i = 0; i < n; i++) {
          if (!land[i]) continue;
          flowWeight[i] /= wMean;
        }
        // Над водой вес не определён: озеро берёт среднее по своим клеткам,
        // а проливы и море в накоплении не участвуют.
        for (let i = 0; i < n; i++) if (!land[i]) flowWeight[i] = 1;
      }
    }

    // --- пересыхание русла.
    // В сухом климате русло теряет воду на испарение и фильтрацию, поэтому
    // река слабеет вниз по течению и может кончиться в степи, не дойдя до
    // моря (вади, бессточные котловины). Без климата потерь нет и реки
    // побитово прежние: проверка «не кончается в суше» остаётся в силе.
    let flowTransit = null;
    if (hydro.climate) {
      const precip = hydro.climate.precip;
      flowTransit = new Float32Array(n).fill(1);
      for (let i = 0; i < n; i++) {
        if (!land[i]) continue;
        const dry = 1 - clamp(precip[i] / 700, 0, 1);
        flowTransit[i] = 1 - 0.022 * dry;
      }
    }

    // Лагуны, которые грубая сетка оторвала от моря: это не озёра. Заливаем их
    // сушей в решётке (маска не меняется), иначе они становятся узлами стока.
    const tinyFilled = fillTinyGridWater(land, gw, gh, 4);
    if (tinyFilled) landCells += tinyFilled;

    const water = waterBodies(land, gw, gh, cell);
    lakeOutlets(water.lakes, elev, filled, land, water.label, gw, gh, {
      precip: hydro.climate ? hydro.climate.precip : null,
      seed,
      minCells: Math.max(20, Math.round(landCells * 0.00002))
    });
    const flow = flowNetwork(elev, filled, land, water.label, water.lakes, gw, gh, cell, flowWeight, flowTransit);
    const recv = flow.recv;
    const sink = flow.sink;
    const area = flow.area;
    const landArea = landCells * cell * cell;
    hydro._lakes = water.lakes;
    hydro._water = water.label;

    // --- порог «это уже река»: абсолютная площадь водосбора, а не доля суши.
    // Доля суши делала сеть одинаковой на любом листе: на 48 Мп минимальный
    // ручей был тем же континентальным бассейном, что и на 1600. Теперь порог
    // задан в клетках сетки: чем мельче клетка, тем более мелкие ручьи видны.
    // density двигает порог в 1.5…0.6 раза, но не меняет его природу.
    const minBasinPx = Math.max(280, cell * cell * 22);
    const areaThreshold = Math.max(cell * cell * 8, minBasinPx * (1.5 - 0.9 * density));
    // Порядок для LOD не должен зависеть от порога «это уже река»: иначе
    // снизили порог — и все ручьи разом стали «главными» на общем плане.
    // Опорная площадь — фиксированная доля суши (0.15 %), как старый порог
    // при density 0.45. Порядок 1..6: 0.15 %, 0.3 %, 0.6 %, 1.2 %, 2.4 %, 4.8 %.
    const orderRef = Math.max(cell * cell * 6, landArea * 0.0015);

    // Ширина: закон ~корень из площади водосбора (Хэк), но нижняя граница —
    // экранная, а не доля листа. Иначе на 6400 каждый ручей был бы 4 px, а на
    // 48 Мп — 6 px: сеть превращалась бы в толстые нитки. Верхняя граница
    // остаётся долей листа: главная река мира не должна занимать полкарты.
    const shortSide = Math.min(w, h);
    const widthFloor = 1.5;
    const widthOf = (a) => {
      const q = clamp(a / Math.max(1, landArea), 0, 1);
      const base = shortSide * (0.0006 + 0.020 * Math.sqrt(q));
      return clamp(base, widthFloor, shortSide * 0.01);
    };

    const qual = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      if (land[i] && area[i] >= areaThreshold) qual[i] = 1;
    }

    const up = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      if (!qual[i]) continue;
      const r = recv[i];
      if (r >= 0 && qual[r]) up[r]++;
    }
    const lakeOutlet = new Uint8Array(n);
    for (const lake of water.lakes) {
      if (lake.outlet >= 0) lakeOutlet[lake.outlet] = 1;
    }

    // Озеро — это узел, а не обрыв: река заканчивается на его берегу, а из
    // точки перелива начинается новая река с полным водосбором озера.
    const isJunction = (i) => qual[i] && (up[i] >= 2 || lakeOutlet[i] === 1);
    const isSource = (i) => qual[i] && up[i] === 0;
    const pointOf = (i) => [(i % gw) * cell + cell * 0.5, ((i / gw) | 0) * cell + cell * 0.5];

    function waterNeighborOf(i, want) {
      const x = i % gw;
      const y = (i / gw) | 0;
      let best = -1;
      let bestD = 0;
      for (let k2 = 0; k2 < 8; k2++) {
        const xx = x + DX8[k2];
        const yy = y + DY8[k2];
        if (xx < 0 || yy < 0 || xx >= gw || yy >= gh) continue;
        const j = yy * gw + xx;
        if (land[j] || (want && water.label[j] !== want)) continue;
        if (best < 0 || DIST8[k2] < bestD) {
          best = j;
          bestD = DIST8[k2];
        }
      }
      return best;
    }

    function midPointToWater(i, want) {
      const j = waterNeighborOf(i, want);
      if (j < 0) return pointOf(i);
      const pa = pointOf(i);
      const pb = pointOf(j);
      return [(pa[0] + pb[0]) * 0.5, (pa[1] + pb[1]) * 0.5];
    }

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
          const s = sink[cur];
          if (s > 1) {
            pts.push(midPointToWater(cur, s));
            mouth = { type: 'lake', id: s };
          } else if (s === 1) {
            pts.push(midPointToWater(cur, 1));
            mouth = { type: 'sea', id: null };
          } else {
            mouth = { type: 'basin', id: null };
          }
          break;
        }
        // Русло пересохло: вода кончилась раньше моря. Без климата этого не
        // бывает (водосбор только растёт), поэтому старые карты не меняются.
        if (!force && !qual[r]) {
          mouth = { type: 'basin', id: null };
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
        start: i,
        end: res.cells[res.cells.length - 1],
        pts: res.pts,
        cells: res.cells,
        mouth: res.mouth,
        a0,
        a1,
        // Вода, которую участок приносит к слиянию: площадь в клетке ПЕРЕД
        // узлом. `a1` — площадь уже в самом узле, она у всех притоков одна и
        // та же, поэтому по ней нельзя решить, кто главный.
        aIn: area[res.cells[Math.max(0, res.cells.length - 2)]] || a0,
        startKind: lakeOutlet[i] ? 'lake' : isSource(i) ? 'source' : 'junction'
      });
    }

    // --- склейка участков в речные системы.
    // Река — это не «участок до слияния», а весь путь от истока до устья:
    // на слиянии главным продолжением считается самый полноводный приток,
    // остальные становятся отдельными притоками, заканчивающимися в узле.
    const byStart = new Map();
    for (const r of reaches) byStart.set(r.start, r);
    const byEnd = new Map();
    for (const r of reaches) {
      // Участок «узел → сразу вода» начинается и кончается в одной клетке: он
      // не приток, а продолжение русла вниз, и в конкурсе за главного ему
      // делать нечего — иначе он побеждал сам себя, и река рвалась в узле.
      if (r.start === r.end) continue;
      if (!byEnd.has(r.end)) byEnd.set(r.end, []);
      byEnd.get(r.end).push(r);
    }
    const mainAtEnd = new Map();
    for (const [end, list] of byEnd) {
      if (lakeOutlet[end]) {
        mainAtEnd.set(end, null); // из озера начинает главная река, а не приток
        continue;
      }
      let best = list[0];
      for (const r of list) {
        // Главный — тот, кто приносит к узлу больше воды. Сравнивать площадь
        // в самом узле нельзя: она у всех притоков одна (это уже общая вода),
        // и тогда главного выбирал порядок обхода сетки — русло рвалось на
        // части, а на карте большая река кончалась в меньшей.
        if (r.aIn > best.aIn + 1e-6 || (Math.abs(r.aIn - best.aIn) <= 1e-6 && r.id < best.id)) best = r;
      }
      mainAtEnd.set(end, best);
    }
    for (const r of reaches) {
      r.next = r.mouth.type === 'junction' ? byStart.get(r.end) || null : null;
      r.continues = !!r.next && !lakeOutlet[r.end] && mainAtEnd.get(r.end) === r;
    }

    // Точки сетки для проверки извилистости: вода и подъём.
    const landAtPoint = (x, y) => {
      const gx = clamp(Math.floor(x / cell), 0, gw - 1);
      const gy = clamp(Math.floor(y / cell), 0, gh - 1);
      return land[gy * gw + gx] === 1;
    };
    const elevAtPoint = (x, y) => {
      const gx = clamp(x / cell - 0.5, 0, gw - 1.001);
      const gy = clamp(y / cell - 0.5, 0, gh - 1.001);
      return sampleElev(elev, gw, gh, gx, gy);
    };
    // Русло живёт на поверхности стока (filled), а не на сыром рельефе: у
    // подпруженного озера сырая высота дна может быть ниже уровня перелива,
    // и проверка «в гору» по дну давала бы ложные подъёмы.
    const waterLevelAt = (x, y) => {
      const gx = clamp(x / cell - 0.5, 0, gw - 1.001);
      const gy = clamp(y / cell - 0.5, 0, gh - 1.001);
      return sampleElev(filled, gw, gh, gx, gy);
    };
    const areaAtPoint = (p, fallback) => {
      const gx = clamp(Math.floor(p[0] / cell), 0, gw - 1);
      const gy = clamp(Math.floor(p[1] / cell), 0, gh - 1);
      const idx = gy * gw + gx;
      return land[idx] ? area[idx] || fallback : fallback;
    };

    const rivers = [];
    const used = new Set();

    function makeFeature(startReach) {
      const chain = [];
      let cur = startReach;
      while (cur && !used.has(cur)) {
        used.add(cur);
        chain.push(cur);
        if (!cur.continues) break;
        cur = cur.next;
      }
      if (!chain.length) return;

      // Сырые точки всей системы, затем одно упрощение и одно сглаживание:
      // иначе на каждом слиянии остаётся излом от отдельной обработки.
      const joints = [];
      for (let k = 0; k < chain.length - 1; k++) {
        const part = chain[k];
        joints.push([part.pts[part.pts.length - 1][0], part.pts[part.pts.length - 1][1]]);
      }
      const tail = chain[chain.length - 1];
      if (tail.mouth && tail.mouth.type === 'junction') {
        joints.push([tail.pts[tail.pts.length - 1][0], tail.pts[tail.pts.length - 1][1]]);
      }
      const raw = [];
      for (const part of chain) {
        const from = raw.length ? 1 : 0;
        for (let i = from; i < part.pts.length; i++) raw.push([part.pts[i][0], part.pts[i][1]]);
      }
      if (raw.length < 2) return;

      let pts = simplify(raw, Math.max(0.6, cell * 0.6));
      pts = smoothOpen(pts, 3);
      // Меандр — от ширины русла, а не от клетки. Иначе на 6400 главная река
      // шириной 15 px получала амплитуду 9 px (< ширины) и выглядела прямым
      // каналом, а на 1600 тот же коэффициент давал нормальный вид. Длина
      // волны ~11 ширин, амплитуда ~1.3 ширины — как у настоящих меандров.
      const wMeander = widthOf(tail.a1 || area[tail.start] || 0);
      let rawLen = 0;
      for (let i = 1; i < pts.length; i++) rawLen += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      // Амплитуда не больше десятой части длины русла: иначе короткий ручей
      // складывается петлёй и пересекает соседа.
      const mamp = Math.min(clamp(wMeander * 1.2, cell * 1.1, cell * 1.5), Math.max(1.2, rawLen * 0.05));
      const mlen = clamp(wMeander * 11, cell * 10, cell * 30);
      pts = meander(pts, mamp, mlen, seed, (x0, y0, x1, y1) =>
        landAtPoint(x1, y1) && waterLevelAt(x1, y1) <= waterLevelAt(x0, y0) + 1e-4);
      // Сглаживание может поднять отдельную точку выше предыдущей (изгиб
      // через гребень). Такую точку выбрасываем: река не имеет права идти
      // в гору, даже на один пиксель.
      if (pts.length > 2) {
        const clean = [pts[0]];
        for (let i = 1; i < pts.length; i++) {
          const p = pts[i];
          if (i < pts.length - 1 && landAtPoint(p[0], p[1])) {
            const prev = clean[clean.length - 1];
            if (waterLevelAt(p[0], p[1]) > waterLevelAt(prev[0], prev[1]) + 1e-4) continue;
          }
          clean.push(p);
        }
        pts = clean;
      }
      // Узлы слияния обязаны остаться на месте: приток заканчивается ровно в
      // них. Упрощение и сглаживание могут убрать точку — возвращаем её.
      for (const j of joints) {
        let bi = -1;
        let bd = Infinity;
        for (let i = 0; i < pts.length; i++) {
          const d = Math.hypot(pts[i][0] - j[0], pts[i][1] - j[1]);
          if (d < bd) {
            bd = d;
            bi = i;
          }
        }
        // Индекс 0 не трогаем: у короткой реки узел на другом конце иначе
        // «притягивает» исток к устью и река схлопывается в точку.
        if (bi > 0 && bi < pts.length - 1 && bd <= cell * 3) pts[bi] = [j[0], j[1]];
      }
      // Узел вернули, но сглаженная точка перед ним может оказаться ниже узла
      // (изгиб прошёл по низкой клетке). Убираем такие точки: подъём к
      // слиянию — это река в гору, пусть и на два пикселя.
      if (pts.length > 2 && joints.length) {
        const key = (p) => `${Math.round(p[0] * 2)},${Math.round(p[1] * 2)}`;
        const jset = new Set(joints.map(key));
        const clean = [pts[0]];
        for (let i = 1; i < pts.length; i++) {
          const p = pts[i];
          if (!landAtPoint(p[0], p[1])) {
            clean.push(p);
            continue;
          }
          if (jset.has(key(p))) {
            while (
              clean.length > 1 &&
              waterLevelAt(clean[clean.length - 1][0], clean[clean.length - 1][1]) <
                waterLevelAt(p[0], p[1]) - 1e-4
            ) clean.pop();
            clean.push(p);
            continue;
          }
          const prev = clean[clean.length - 1];
          if (i < pts.length - 1 && waterLevelAt(p[0], p[1]) > waterLevelAt(prev[0], prev[1]) + 1e-4) continue;
          clean.push(p);
        }
        pts = clean;
      }
      // Точки ближе 0.05 px — один и тот же пиксель: сглаживание и меандр
      // иногда сажают две вершины друг на друга. Держим такую же чистоту, какую
      // потом требует система (`Hydro.validate`).
      if (pts.length > 2) {
        const uniq = [pts[0]];
        for (let i = 1; i < pts.length; i++) {
          const q = uniq[uniq.length - 1];
          if (Math.hypot(pts[i][0] - q[0], pts[i][1] - q[1]) < 0.05) continue;
          uniq.push(pts[i]);
        }
        if (uniq.length >= 2) pts = uniq;
      }

      const last = chain[chain.length - 1];
      const ws = [];
      const wm = [];
      let lastArea = area[chain[0].start] || cell * cell;
      for (let i = 0; i < pts.length; i++) {
        const a = areaAtPoint(pts[i], lastArea);
        lastArea = a;
        let wv = widthOf(a);
        if (i && wv < ws[i - 1]) wv = ws[i - 1];
        ws.push(+wv.toFixed(2));
        // Физическая ширина русла: w ≈ 3·√A (A в км², w в метрах). Для Амазонки
        // (7 млн км²) это ~8 км, для 100 тыс. км² — ~1 км. Хранится отдельно от
        // картографической `w`: на общем виде рисуется символ, при приближении —
        // истинная ширина (см. mapdoc.js).
        const km2 = Math.max(0, a) * kmPerPx * kmPerPx;
        let wphys = clamp(3 * Math.sqrt(km2), 2, 20000);
        if (i && wphys < wm[i - 1]) wphys = wm[i - 1];
        wm.push(+wphys.toFixed(2));
      }
      // Ширина росла ступенькой: на слиянии площадь скачет сразу на всю воду
      // притока, и русло выглядело набором «хвостов», каждый меньше
      // предыдущего. Несколько проходов симметричного сглаживания растягивают
      // уступ на несколько ширин — река расширяется постепенно. Профиль при
      // этом остаётся неубывающим, а ширина у устья не меняется (на краях
      // окно прижато к самой точке).
      if (ws.length > 2) {
        for (let pass = 0; pass < 4; pass++) {
          const nws = ws.slice();
          const nwm = wm.slice();
          for (let i = 0; i < ws.length; i++) {
            const a = Math.max(0, i - 1);
            const b = Math.min(ws.length - 1, i + 1);
            nws[i] = (ws[a] + 2 * ws[i] + ws[b]) / 4;
            nwm[i] = (wm[a] + 2 * wm[i] + wm[b]) / 4;
          }
          for (let i = 0; i < ws.length; i++) {
            ws[i] = +nws[i].toFixed(2);
            wm[i] = +nwm[i].toFixed(2);
            if (i && ws[i] < ws[i - 1]) ws[i] = ws[i - 1];
            if (i && wm[i] < wm[i - 1]) wm[i] = wm[i - 1];
          }
        }
      }
      // Приток заканчивается в узле слияния, где площадь уже общая: если взять
      // её, приток у устья становится шириной главной реки. Ширину последней
      // точки берём с участка до слияния.
      if (last.mouth && last.mouth.type === 'junction' && ws.length >= 2) {
        // Узел слияния уже содержит общую воду; не даём притоку раздуться до
        // ширины ствола, но и не сужаем его: ширина на узле = предыдущая.
        ws[ws.length - 1] = ws[ws.length - 2];
        wm[wm.length - 1] = wm[wm.length - 2];
      }
      // Эстуарий: у моря русло расширяется воронкой. Последние ~8 ширин
      // плавно доходят до 1.6 ширины — это читается как устье, а не обрыв
      // нитки в воду. Мелкие ручьи не трогаем: у них и так 1–2 px.
      if (last.mouth && last.mouth.type === 'sea' && ws.length >= 4 && ws[ws.length - 1] >= 2.2) {
        const span = Math.min(ws.length - 1, Math.max(3, Math.round((8 * ws[ws.length - 1]) / cell)));
        for (let k = 0; k < span; k++) {
          const i = ws.length - 1 - k;
          const f = 1 + 0.6 * (1 - k / span);
          ws[i] = +Math.min(ws[i] * f, shortSide * 0.01).toFixed(2);
          wm[i] = +Math.min(wm[i] * f, 20000).toFixed(2);
        }
      }
      const maxW = Math.max(0, ...ws);
      const order = clamp(1 + Math.floor(Math.log2(Math.max(1, last.a1 / orderRef))), 1, 6);
      let length = 0;
      for (let i = 1; i < pts.length; i++) length += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      const fromLake = chain[0].startKind === 'lake';
      if (length < cell * 0.25 && !fromLake) return;
      // Без климата река не имеет права кончиться в суше: плоская ямка ниже
      // порога озера — это не озеро, но и обрывать русло нельзя. Вырезаем в
      // маске крошечный пруд: река заканчивается в воде, а не в поле.
      if (!hydro.climate && last.mouth && last.mouth.type === 'basin') {
        if (workMask === mask) workMask = new Uint8Array(mask);
        const p = pts[pts.length - 1];
        carvePond(workMask, w, h, p[0], p[1], Math.max(1.2, cell * 0.9));
        last.mouth = { type: 'lake', id: null };
      }
      rivers.push({
        id: rivers.length,
        pts: pts.map((p) => [+clamp(p[0], 0, w - 1).toFixed(2), +clamp(p[1], 0, h - 1).toFixed(2)]),
        w: ws,
        wM: wm,
        order,
        kind: maxW <= Math.max(1.6, shortSide * 0.0006) ? 'stream' : 'river',
        mouth: last.mouth || { type: 'sea', id: null },
        source: 'gen',
        name: null
      });
      // Какие участки вошли в эту реку: нужен проверке «главная река — один
      // объект» и отладке; в файл не пишется.
      for (const part of chain) part.feature = rivers.length - 1;
    }

    // Каждый исток и каждая точка перелива озера начинают свою реку.
    // Участки, начинающиеся на обычном слиянии, уже входят в главную реку.
    for (const r of reaches) {
      if (r.startKind === 'junction' && !lakeOutlet[r.start]) continue;
      if (used.has(r)) continue;
      makeFeature(r);
    }
    // Страховка: если из-за цикла D8 участок остался без истока, он всё равно
    // должен попасть на карту, а не пропасть молча.
    for (const r of reaches) {
      if (!used.has(r)) makeFeature(r);
    }

    // Дельта: у большой реки, впадающей в море, в сыром климате появляются
    // короткие рукава у устья. Ветки добавляются только там, где конец
    // действительно попадает в воду, поэтому «река не кончается в суше»
    // остаётся верным и после дельты. Считаем до сварки слияний: рукав — тоже
    // река, и приток не должен висеть в воздухе рядом с ним.
    if (hydro.climate) {
      try {
        // Воду для дельты проверяем по пиксельной маске: грубая клетка бывает
        // помечена водой по большинству, а её край — суша.
        const deltaWaterAt = (px, py) => {
          const pxp = clamp(Math.round(px), 0, w - 1);
          const pyp = clamp(Math.round(py), 0, h - 1);
          return workMask[pyp * w + pxp] < 128;
        };
        addDeltaArms(rivers, deltaWaterAt, cell, shortSide);
      } catch (err) {
        console.warn('Дельта не построилась:', err);
      }
    }

    // Сварка слияний: приток обязан закончиться ровно на другой реке.
    // На крупной сетке сглаживание уводит узел на несколько пикселей, и без
    // этого на карте появляется «река, повисшая в воздухе». Индекс по клеткам
    // размера радиуса: иначе при 2–3 тыс. рек это O(рек²) и 6400 строится 10 с.
    for (let pass = 0; pass < 2; pass++) {
      const g = Math.max(1, cell * 2.5);
      const grid = new Map();
      const key = (gx, gy) => gx + ',' + gy;
      for (const o of rivers) {
        if (!o.pts || o.pts.length < 2) continue;
        for (let i = 1; i < o.pts.length; i++) {
          const a = o.pts[i - 1];
          const b = o.pts[i];
          const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
          const steps = Math.max(1, Math.ceil(len / g));
          for (let s = 0; s <= steps; s++) {
            const t = s / steps;
            const gx = Math.floor((a[0] + (b[0] - a[0]) * t) / g);
            const gy = Math.floor((a[1] + (b[1] - a[1]) * t) / g);
            const k = key(gx, gy);
            let list = grid.get(k);
            if (!list) grid.set(k, (list = []));
            list.push({ f: o.id, a, b });
          }
        }
      }
      for (const r of rivers) {
        if (!r.pts.length || !r.mouth || r.mouth.type !== 'junction') continue;
        const p = r.pts[r.pts.length - 1];
        let best = null;
        let best2 = (g * 2) * (g * 2);
        const gx = Math.floor(p[0] / g);
        const gy = Math.floor(p[1] / g);
        for (let yy = gy - 3; yy <= gy + 3; yy++) {
          for (let xx = gx - 3; xx <= gx + 3; xx++) {
            const list = grid.get(key(xx, yy));
            if (!list) continue;
            for (const s of list) {
              if (s.f === r.id) continue;
              const a = s.a;
              const b = s.b;
              const dx = b[0] - a[0];
              const dy = b[1] - a[1];
              const l2 = dx * dx + dy * dy;
              let t = l2 > 0 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2 : 0;
              t = clamp(t, 0, 1);
              const qx = a[0] + dx * t;
              const qy = a[1] + dy * t;
              const d2 = (qx - p[0]) * (qx - p[0]) + (qy - p[1]) * (qy - p[1]);
              if (d2 < best2) {
                best2 = d2;
                best = [qx, qy];
              }
            }
          }
        }
        if (best) r.pts[r.pts.length - 1] = [+best[0].toFixed(2), +best[1].toFixed(2)];
      }
    }

    // Узлы: общая точка притока и ствола. Строятся после сварки — иначе узел
    // встал бы на старое место устья.
    for (const r of rivers) dedupeRiver(r);
    for (let i = 0; i < rivers.length; i++) if (rivers[i].id == null) rivers[i].id = i;
    hydro.nodes = buildNodes(rivers, cell);

    let length = 0;
    for (const r of rivers) {
      for (let i = 1; i < r.pts.length; i++) length += Math.hypot(r.pts[i][0] - r.pts[i - 1][0], r.pts[i][1] - r.pts[i - 1][1]);
    }
    hydro.rivers = rivers;
    // Болота — заболоченная суша. Считаются по тому же рельефу и стоку, что
    // реки, но в маску не пишут: это отдельный слой поверх суши и под реками.
    const tMarsh = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
    hydro.marshes = buildMarshes(workMask, w, h, land, elev, filled, area, qual, distWater, gw, gh, cell, seed, landArea, flowWeight);
    const marshMs = (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now()) - tMarsh;
    let marshArea = 0;
    for (const m of hydro.marshes) marshArea += polygonArea(m.pts);
    hydro.stats = {
      rivers: hydro.rivers.length,
      lakesCarved: hydro.stats.lakesCarved || 0,
      endorheic: (water.lakes || []).filter((l) => l.endorheic).length,
      marshes: hydro.marshes.length,
      marshArea: Math.round(marshArea),
      marshMs: Math.round(marshMs),
      length: Math.round(length),
      lengthPerMp: +(length / ((w * h) / 1e6)).toFixed(0),
      widthMax: +(Math.max(0, ...hydro.rivers.map((r) => Math.max(0, ...(r.w || [])))) || 0).toFixed(2),
      widthMaxM: +(Math.max(0, ...hydro.rivers.map((r) => Math.max(0, ...(r.wM || [])))) || 0).toFixed(0),
      buildMs: Math.round((typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now()) - t0)
    };
    // Озеро — это отсутствие суши: приложение заменит маску этой копией, и
    // дальше всё (рендер, кисти, сохранение) работает с одной правдой о воде.
    if (workMask !== mask) hydro.carvedMask = workMask;
    hydro._elev = elev; // для проверок; в файл не идёт
    hydro._grid = { gw, gh, cell };
    hydro._landArea = landArea;
    hydro._threshold = areaThreshold;
    hydro._elevAt = elevAtPoint;
    hydro._filledAt = waterLevelAt;
    if (opts.debug) {
      hydro._dbg = { area, recv, sink, filled, land, areaThreshold, qual, touchesSea: flow.touchesSea };
      // Участки и то, в какую реку они вошли: проверка «главная река — один
      // объект» смотрит, продолжает ли русло тот же объект, что и приток.
      hydro._dbg.reaches = reaches.map((r) => ({
        id: r.id,
        start: r.start,
        end: r.end,
        a0: r.a0,
        a1: r.a1,
        aIn: r.aIn,
        continues: !!r.continues,
        mouth: r.mouth ? r.mouth.type : null,
        startKind: r.startKind,
        feature: r.feature == null ? -1 : r.feature
      }));
    }
    // Поле и пояса тектоники — для гор и проверок; в файл не идут.
    hydro.tectonics = tectonics;
    return hydro;
  }

  /**
   * Рельеф для редактора: те же высоты и поверхность стока, но без рек.
   * Нужен, чтобы ручная река могла сама дойти до воды, а проверка физики —
   * сравнить уклон. Кэшируется вызывающим и сбрасывается при правке берега.
   */
  function terrain(opts) {
    const w = opts.w | 0;
    const h = opts.h | 0;
    const mask = opts.mask;
    const seed = (opts.seed | 0) || 1;
    const cell = opts.cell || pickCell(w, h);
    const gw = Math.ceil(w / cell);
    const gh = Math.ceil(h / cell);
    const n = gw * gh;
    const land = sampleLand(mask, w, h, gw, gh, cell);
    let landCells = 0;
    for (let i = 0; i < n; i++) landCells += land[i];
    const tectonics = tectonicsField(opts, w, h, seed, cell, mask);
    const uplift = tectonics ? tectonics.uplift : null;
    let elev = buildElevation(land, gw, gh, cell, seed, uplift).elev;
    let filled = priorityFlood(elev, land, gw, gh);
    const noWater = new Int32Array(n);
    const landArea0 = Math.max(1, landCells * cell * cell);
    for (let pass = 0; pass < 2; pass++) {
      const inc = flowNetwork(elev, filled, land, noWater, [], gw, gh, cell);
      for (let i = 0; i < n; i++) {
        if (!land[i] || inc.area[i] <= 0) continue;
        elev[i] -= 0.05 * Math.sqrt(inc.area[i] / landArea0);
      }
      filled = priorityFlood(elev, land, gw, gh);
    }
    const water = waterBodies(land, gw, gh, cell);
    const at = (x, y) => {
      const gx = clamp(Math.floor(x / cell), 0, gw - 1);
      const gy = clamp(Math.floor(y / cell), 0, gh - 1);
      return gy * gw + gx;
    };
    const levelAt = (x, y) => {
      const gx = clamp(x / cell - 0.5, 0, gw - 1.001);
      const gy = clamp(y / cell - 0.5, 0, gh - 1.001);
      return sampleElev(filled, gw, gh, gx, gy);
    };
    return {
      w, h, cell, gw, gh, land, elev, filled,
      water: water.label, lakes: water.lakes,
      landAt: (x, y) => land[at(x, y)] === 1,
      waterAt: (x, y) => water.label[at(x, y)],
      levelAt,
      // Тот же тектонический рельеф, что у Hydro.build: горы строятся по нему,
      // а не по своему полю шума.
      tectonics
    };
  }


  /**
   * Убрать из воды крошечные замкнутые лужи: после вырезания озёр и от
   * шероховатости берега остаются компоненты в несколько пикселей, которые
   * на карте читаются не как водоём, а как дырка. Океан (вода у края листа)
   * не трогаем. Возвращает исходную маску, если ничего не изменилось.
   */
  function cleanTinyWater(mask, w, h, minPx, minDim) {
    const n = w * h;
    const seen = new Uint8Array(n);
    const stack = new Int32Array(n);
    const cells = [];
    let sp = 0;
    const push = (i) => {
      if (mask[i] < 128 && !seen[i]) {
        seen[i] = 1;
        stack[sp++] = i;
      }
    };
    for (let x = 0; x < w; x++) {
      push(x);
      push((h - 1) * w + x);
    }
    for (let y = 0; y < h; y++) {
      push(y * w);
      push(y * w + w - 1);
    }
    while (sp > 0) {
      const i = stack[--sp];
      const x = i % w;
      const y = (i / w) | 0;
      if (x > 0) push(i - 1);
      if (x < w - 1) push(i + 1);
      if (y > 0) push(i - w);
      if (y < h - 1) push(i + w);
    }

    let out = mask;
    for (let i0 = 0; i0 < n; i0++) {
      if (mask[i0] >= 128 || seen[i0]) continue;
      cells.length = 0;
      sp = 0;
      stack[sp++] = i0;
      seen[i0] = 1;
      while (sp > 0) {
        const i = stack[--sp];
        cells.push(i);
        const x = i % w;
        const y = (i / w) | 0;
        if (x > 0 && mask[i - 1] < 128 && !seen[i - 1]) { seen[i - 1] = 1; stack[sp++] = i - 1; }
        if (x < w - 1 && mask[i + 1] < 128 && !seen[i + 1]) { seen[i + 1] = 1; stack[sp++] = i + 1; }
        if (y > 0 && mask[i - w] < 128 && !seen[i - w]) { seen[i - w] = 1; stack[sp++] = i - w; }
        if (y < h - 1 && mask[i + w] < 128 && !seen[i + w]) { seen[i + w] = 1; stack[sp++] = i + w; }
      }
      if (cells.length >= minPx) {
        // Длинная водная «нитка» в один-два пикселя — это не озеро, а щель
        // в береге. Даже при достаточной площади она читается как трещина.
        let minX = w;
        let maxX = 0;
        let minY = h;
        let maxY = 0;
        for (const c of cells) {
          const x = c % w;
          const y = (c / w) | 0;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
        if (Math.min(maxX - minX + 1, maxY - minY + 1) >= minDim) continue;
      }
      if (out === mask) out = new Uint8Array(mask);
      for (const c of cells) out[c] = 255;
    }
    return out;
  }


  /** Залить полигоны озёр в копию маски (0 — вода). Источник не меняется. */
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

  /**
   * Климат из сохранённой грубой высоты (1 байт на клетку). Нужен при открытии
   * карты: поля климата в файл не пишутся, но и не зависят от версии
   * генератора рельефа — считается от той же сетки, что была при генерации.
   *
   * @returns {{climate:object, elevCoarse:object}|null}
   */
  function buildClimate(opts) {
    if (!AF.Climate) return null;
    const w = opts.w | 0;
    const h = opts.h | 0;
    const cell = opts.cell || pickCell(w, h);
    const gw = Math.ceil(w / cell);
    const gh = Math.ceil(h / cell);
    const n = gw * gh;
    const land = sampleLand(opts.mask, w, h, gw, gh, cell);
    const max = opts.max > 0 ? opts.max : 1;
    const src = opts.elev;
    const elev = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      if (land[i] && src[i] > 0) elev[i] = (src[i] / 255) * max;
    }
    const climate = AF.Climate.build({
      cell,
      gw,
      gh,
      land,
      elev,
      seed: opts.seed | 0,
      params: opts.params || null
    });
    return {
      climate,
      elevCoarse: { max, cell, gw, gh, data: Uint8Array.from(src) }
    };
  }

  // ------------------------------------------------------------ суша и вода

  // Затопленные русла убираются из данных, а не только прячутся на рендере:
  // целиком ушедшая под воду река иначе снова проявится, когда поверх неё
  // нарисуют сушу. Частично затопленную не режем — обрезка оставляла на
  // суше тупые обрубки; её нижнюю часть и так закрывает вода при отрисовке.
  // Это касается и ручных рек: пересчёт их не удаляет, но полностью
  // затопленное русло существовать не может.

  /**
   * Сколько точек реки останется на суше. Сейчас правило простое: река
   * удаляется только целиком, если все её точки ушли под воду. Частично
   * затопленное русло не режем: обрезка оставляла на суше тупые обрубки,
   * а вода и так закрывает нижнюю часть при отрисовке.
   */
  function keepOnLand(r, wet, after) {
    if (!r || !Array.isArray(r.pts) || r.pts.length < 2) return -1;
    for (const p of r.pts) {
      if (!wet(p)) return r.pts.length;
    }
    return 0;
  }

  /** Есть ли в гидросети река, которую правка берега затопила целиком. */
  function hasSubmerged(hydro, waterBefore, waterAfter) {
    if (!hydro || !Array.isArray(hydro.rivers)) return false;
    const before = typeof waterBefore === 'function' ? waterBefore : null;
    const after = typeof waterAfter === 'function' ? waterAfter : null;
    if (!before && !after) return false;
    const wet = (p) => (before && before(p[0], p[1])) || (after && after(p[0], p[1]));
    for (const r of hydro.rivers) {
      if (!r || !Array.isArray(r.pts)) continue;
      if (keepOnLand(r, wet, after) < r.pts.length) return true;
    }
    return false;
  }

  /**
   * Обрезать/удалить сгенерированные реки, оказавшиеся в воде.
   * @param {object} hydro
   * @param {(x:number,y:number)=>boolean} waterBefore вода ДО правки берега
   * @param {(x:number,y:number)=>boolean} waterAfter вода ПОСЛЕ правки
   * @returns {boolean} изменилась ли гидросеть
   */
  function pruneSubmerged(hydro, waterBefore, waterAfter) {
    if (!hydro || !Array.isArray(hydro.rivers)) return false;
    const before = typeof waterBefore === 'function' ? waterBefore : null;
    const after = typeof waterAfter === 'function' ? waterAfter : null;
    if (!before && !after) return false;
    const wet = (p) => (before && before(p[0], p[1])) || (after && after(p[0], p[1]));
    const kept = [];
    let changed = false;
    for (const r of hydro.rivers) {
      if (!r || !Array.isArray(r.pts) || r.pts.length < 2) {
        kept.push(r);
        continue;
      }
      const pts = r.pts;
      const keep = keepOnLand(r, wet, after);
      if (keep >= pts.length) {
        kept.push(r);
        continue;
      }
      changed = true;
      if (keep < 2) continue; // русла не осталось
      r.pts = pts.slice(0, keep);
      if (Array.isArray(r.w) && r.w.length === pts.length) r.w = r.w.slice(0, keep);
      if (Array.isArray(r.wM) && r.wM.length === pts.length) r.wM = r.wM.slice(0, keep);
      r.mouth = { type: 'sea', id: null };
      kept.push(r);
    }
    if (changed) hydro.rivers = kept;
    return changed;
  }

  // ------------------------------------------------------------ файл

  function toJSON(hydro) {
    if (!hydro) return null;
    return {
      version: 3,
      cell: hydro.cell,
      gw: hydro.gw,
      gh: hydro.gh,
      // Масштаб мира: без него старые карты читаются как символы, новые знают
      // километры и могут показать истинную ширину при приближении.
      widthKm: hydro.widthKm || null,
      kmPerPx: hydro.kmPerPx || null,
      rivers: hydro.rivers,
      // Узлы слияний: общая точка притока и ствола.
      nodes: hydro.nodes || [],
      falls: hydro.falls || [],
      marshes: hydro.marshes || [],
      // Солёные озёра — клетки сетки: по ним рендер делает мягкую подсветку.
      // Клетки, а не полигоны: их немного, и на стыке тайлов нет шва.
      salt: hydro.salt || [],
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
      widthKm: Number(data.widthKm) > 0 ? Number(data.widthKm) : null,
      kmPerPx: Number(data.kmPerPx) > 0 ? Number(data.kmPerPx) : null,
      rivers: data.rivers,
      nodes: Array.isArray(data.nodes) ? data.nodes : [],
      falls: Array.isArray(data.falls) ? data.falls : [],
      marshes: Array.isArray(data.marshes) ? data.marshes : [],
      salt: Array.isArray(data.salt) ? data.salt : [],
      stats: data.stats || null
    };
  }

  AF.Hydro = {
    build,
    buildClimate,
    terrain,
    toJSON,
    fromJSON,
    pruneSubmerged,
    hasSubmerged,
    pickCell,
    carveMask,
    smoothClosed,
    simplifyClosed,
    simplifyIdx,
    bendInto,
    validate,
    repair,
    relink
  };
})();
