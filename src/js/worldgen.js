'use strict';

/**
 * Генератор мира Stilus.
 *
 * Суша строится не «порогом по размытому шуму», а скелетом:
 *  1) литосферные плиты (Вороной) с движением и типом;
 *  2) ядра материков ставятся на континентальные плиты; в каждом скоплении
 *     одно главное ядро, средние и мелкие — иерархия, а не одинаковые блины;
 *     ствол растёт вдоль движения плиты; на дивергентных границах появляются
 *     проливы-рифты, на конвергентных — островные дуги;
 *  3) материк = граф сужающихся капсул (ствол, руки, косы), заливы вычитаются;
 *  4) доля суши задаётся масштабом ширины капсул (бисекция), а не порогом —
 *     поэтому проливы и разделение материков не разваливаются;
 *  5) берег получает самоподобное смещение по нормали: длина волны привязана
 *     к местному радиусу, поэтому у большого материка крупные мысы, у острова —
 *     мелкая изрезанность. Шероховатость учитывается и в бисекции доли суши.
 *
 * Дальше: высоты, освещённость, сток по уклону (D8), реки и озёра.
 * Всё детерминировано по seed.
 */
(() => {
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const smooth = (t) => t * t * (3 - 2 * t);

  /**
   * Типы мира по форме. Это не отдельные генераторы, а профили одного:
   * они задают, насколько неравны скопления, насколько крупное главное ядро
   * и сколько островов добавляют плиты. Рекомендуемые land/clusters/continents
   * применяет интерфейс, чтобы тип сразу выглядел как задумано.
   */
  const WORLD_TYPES = {
    clusters: {
      label: 'Континентальные скопления',
      hint: 'Три неравные группы материков: в каждой главный материк и спутники.',
      land: 22, clusters: 3, continents: 5,
      massDecay: 0.75, mainSize: 1, islandGain: 1,
      islandShare: 0.12, islandSize: 1.45, islandFragment: 0.55, islandElongation: 0.5
    },
    archipelago: {
      label: 'Архипелаг',
      hint: 'Много мелких массивов и островов, крупных материков нет.',
      land: 18, clusters: 3, continents: 3, silhouette: 'islands', referenceIslandShare: 0.7,
      massDecay: 0.9, mainSize: 0.7, islandGain: 1.55,
      islandShare: 0.32, islandSize: 1.5, islandFragment: 0.75, islandElongation: 0.7
    },
    twoContinents: {
      label: 'Два континента',
      hint: 'Два сопоставимых массива суши и океан между ними.',
      land: 30, clusters: 2, continents: 2, silhouette: 'equal',
      massDecay: 0.95, mainSize: 1.15, islandGain: 0.9,
      islandShare: 0.08, islandSize: 1.3, islandFragment: 0.45, islandElongation: 0.45
    },
    supercontinent: {
      label: 'Сверхконтинент',
      hint: 'Одно скопление с крупным ядром: почти вся суша — один массив.',
      land: 42, clusters: 1, continents: 6,
      massDecay: 1, mainSize: 1.45, islandGain: 0.6,
      islandShare: 0.06, islandSize: 1.15, islandFragment: 0.4, islandElongation: 0.4
    },
    pangaea: {
      label: 'Пангея',
      hint: 'Единый сплошной материк с заливами, внутренними морями и редкими островами.',
      land: 44, clusters: 1, continents: 3,
      massDecay: 1, mainSize: 1.8, islandGain: 0.35,
      islandShare: 0.04, islandSize: 1.05, islandFragment: 0.3, islandElongation: 0.35
    },
    threeEqual: {
      label: 'Три равных',
      hint: 'Три одинаковых по весу материка — без главного и без мелкоты.',
      land: 28, clusters: 3, continents: 3, silhouette: 'equal',
      massDecay: 1, mainSize: 1.1, islandGain: 0.85,
      islandShare: 0.08, islandSize: 1.25, islandFragment: 0.5, islandElongation: 0.5
    },
    shattered: {
      label: 'Раздробленный',
      hint: 'Много средних материков: ни один не больше остальных.',
      land: 28, clusters: 5, continents: 8, silhouette: 'fragmented',
      massDecay: 1, mainSize: 1, islandGain: 0.8,
      islandShare: 0.14, islandSize: 1.25, islandFragment: 0.75, islandElongation: 0.55
    },
    ocean: {
      label: 'Мир-океан',
      hint: 'Почти всё — вода: редкие острова, атоллы и мелкие архипелаги.',
      land: 9, clusters: 2, continents: 2, silhouette: 'islands', referenceIslandShare: 0.7,
      massDecay: 1, mainSize: 0.5, islandGain: 2.2,
      islandShare: 0.42, islandSize: 1, islandFragment: 0.65, islandElongation: 0.6
    }
  };

  function mulberry32(seed) {
    let a = seed | 0;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const tick = () => new Promise((r) => setTimeout(r, 0));

  /** Заполняется в generate(): помощники берега живут вне его области видимости. */
  let noise2Fn = null;

  /** Раздельное размытие Float32-поля (скользящая сумма). */
  function boxBlurF32(src, dst, tmp, w, h, r) {
    if (r < 1) {
      dst.set(src);
      return;
    }
    for (let y = 0; y < h; y++) {
      const row = y * w;
      let sum = 0;
      for (let x = -r; x <= r; x++) sum += src[row + clamp(x, 0, w - 1)];
      for (let x = 0; x < w; x++) {
        tmp[row + x] = sum / (2 * r + 1);
        sum += src[row + clamp(x + r + 1, 0, w - 1)] - src[row + clamp(x - r, 0, w - 1)];
      }
    }
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let y = -r; y <= r; y++) sum += tmp[clamp(y, 0, h - 1) * w + x];
      for (let y = 0; y < h; y++) {
        dst[y * w + x] = sum / (2 * r + 1);
        sum += tmp[clamp(y + r + 1, 0, h - 1) * w + x] - tmp[clamp(y - r, 0, h - 1) * w + x];
      }
    }
  }

  /**
   * Смещение берега вдоль нормали поля расстояний, в пикселях.
   *
   * Берег самоподобен: крупные мысы и заливы дробятся на бухты, те — на
   * мелкую изрезанность. Поэтому длина волны каждой следующей октавы
   * привязана к локальному радиусу материка, а амплитуда убывает по
   * степенному закону. Первые октавы «гребневые» — они дают острые мысы,
   * а не плавную волну; последние — обычный шум, чтобы линия не была
   * полированной.
   *
   * @param {number} x,y мировые координаты, px
   * @param {number} rLocal радиус капсулы в этом месте, px
   */
  function coastOffset(x, y, rLocal, seed, strength) {
    const r = Math.max(2.4, rLocal);
    // Первая октава — размером с сам материк: именно она даёт мысы и
    // большие заливы. Дальше волна дробится вдвое, амплитуда падает
    // медленнее длины волны — так берег остаётся шероховатым на всех
    // масштабах, а не только на крупном.
    let lambda = r * 1.15;
    let amp = Math.max(1, r * 0.45 * strength);
    let sum = 0;
    for (let k = 0; k < 6 && lambda > 4.5; k++) {
      const n = noise2Fn(x / lambda, y / lambda, seed + 61 + k * 13);
      const d = n - 0.5;
      // ridged: острый гребень там, где шум переходит через середину
      const ridge = 0.25 - Math.abs(n - 0.5);
      sum += (k < 2 ? d * 0.45 + ridge * 1.55 : d) * amp;
      lambda *= 0.5;
      amp *= 0.66;
    }
    // Постоянная мелкая октава: у большого материка rLocal огромный, и
    // масштабные волны уходят в сотни пикселей. Без неё берег на карте
    // 6000 px выглядит полированным, а на 1200 px — наоборот, шумным.
    const fine = clamp(r / 30, 0.25, 1);
    sum += (noise2Fn(x / 7.5, y / 7.5, seed + 151) - 0.5) * 5.5 * fine;
    sum += (noise2Fn(x / 14, y / 14, seed + 157) - 0.5) * 8 * fine;
    // бухты глубже мысов: у настоящего берега вода врезается охотнее,
    // чем суша выдвигается
    if (sum < 0) sum *= 1.45;
    // больше почти целого радиуса сдвигать нельзя: берег начнёт резать сам себя.
    // Потолок не растёт вместе с «характером», иначе рваные участки
    // разваливают мелкие острова на куски.
    const maxShift = r * 0.85 * Math.min(1, strength);
    return clamp(sum, -maxShift, maxShift);
  }

  /**
   * Добавить береговую шероховатость в поле расстояний (на месте).
   * Считаем только в полосе у берега: в глубине материка знак не изменится.
   *
   * Смещение берега — гладкая функция координат: самые короткие волны около
   * 7.5 px. Поэтому шум считается по сетке вдвое реже поля и интерполируется —
   * вчетверо меньше вызовов шума при том же рисунке. На 24 Мп стадия берега
   * была 63–70 % всей генерации.
   *
   * @param {number} stride сколько мировых пикселей на клетку поля (1 — полное
   *   разрешение, areaStride — грубая сетка оценки доли суши)
   */
  function addCoastRoughness(field, fieldR, cw, ch, stride, seed, strength, span) {
    // шаг сетки смещения в клетках поля: ~2 мировых пикселя, но не мельче клетки
    const OS = Math.max(1, Math.round(2 / stride));
    const ow = Math.ceil((cw - 1) / OS) + 2;
    const oh = Math.ceil((ch - 1) / OS) + 2;
    const off = new Float32Array(ow * oh);
    for (let oy = 0; oy < oh; oy++) {
      const cy = Math.min(ch - 1, oy * OS);
      const py = cy * stride;
      const row = cy * cw;
      for (let ox = 0; ox < ow; ox++) {
        const cx = Math.min(cw - 1, ox * OS);
        const px = cx * stride;
        const i = row + cx;
        const v = field[i];
        if (v < -4096) continue; // дальний океан, поле там -1e9
        const rLocal = fieldR[i] > 0 ? fieldR[i] * 0.25 : 1;
        // Радиус капсулы после бисекции может быть в сотни пикселей: длина
        // волны шероховатости становится больше самого мыса, и мыс выходит
        // прямой линейкой с острым концом. Ограничиваем масштаб берега долей
        // короткой стороны листа (и 600 px на огромных мирах).
        const rUse = Math.min(rLocal, Math.min(span * 0.12, 600));
        const band = Math.max(4, rUse * 1.05);
        if (v <= -band || v >= band) continue;
        // характер берега: на одной карте должны быть и сглаженные
        // осадочные дуги, и рваные скалистые участки
        const character = 0.4 + 1.15 * noise2Fn(px / (span * 0.5), py / (span * 0.5), seed + 401);
        off[oy * ow + ox] = coastOffset(px, py, rUse, seed, strength * character);
      }
    }
    // интерполяция смещения обратно в поле
    for (let gy = 0; gy < ch; gy++) {
      const fy = gy / OS;
      const iy = Math.min(oh - 2, fy | 0);
      const ty = fy - iy;
      const rowOff = iy * ow;
      const rowOff2 = rowOff + ow;
      const row = gy * cw;
      for (let gx = 0; gx < cw; gx++) {
        const i = row + gx;
        if (field[i] < -4096) continue;
        const fx = gx / OS;
        const ix = Math.min(ow - 2, fx | 0);
        const tx = fx - ix;
        const a = off[rowOff + ix];
        const b = off[rowOff + ix + 1];
        const c = off[rowOff2 + ix];
        const d = off[rowOff2 + ix + 1];
        // вне полосы все четыре опоры нулевые — считать нечего
        if (a === 0 && b === 0 && c === 0 && d === 0) continue;
        const top = a + (b - a) * tx;
        const bot = c + (d - c) * tx;
        field[i] += top + (bot - top) * ty;
      }
    }
  }

  /**
   * Геометрия литосферных плит: ячейки Вороного, общие рёбра и сближение.
   *
   * Один и тот же код рисует границы и решает, где ставить рифт, шов
   * коллизии или дугу. Раньше генератор считал соседство по расстоянию между
   * ядрами («середина ближе к этим двум, чем к третьей»), а рисовал полные
   * ячейки: эффект мог стоять не на границе, а пара через полкарты считалась
   * соседней. Теперь соседство — пересечение ячеек, то есть ровно то, что
   * видно на оверлее.
   */
  // ------------------------------------------------------------ шум границ
  // Одна и та же детерминированная ломаная на пару плит: обе ячейки берут
  // ровно её, поэтому заливка оверлея, stroke, рифты, швы, дуги и пояса
  // тектоники стоят на одной линии. Никакого Math.random — только seed.

  const plateHash = (i, seed) => {
    let h = Math.imul((i | 0) ^ (seed | 0), 0x27d4eb2d);
    h ^= h >>> 15;
    h = Math.imul(h, 0x85ebca6b);
    h ^= h >>> 13;
    return (h >>> 0) / 4294967296;
  };
  const plateSmooth = (t) => t * t * (3 - 2 * t);
  const plateNoise = (t, seed, salt) => {
    const i = Math.floor(t);
    const f = t - i;
    const u = plateSmooth(f);
    return plateHash(i, seed + salt) * (1 - u) + plateHash(i + 1, seed + salt) * u;
  };
  const plateEdgeSalt = (a, b, seed) => {
    const q = Math.round(a[0] * 7 + a[1] * 13 + b[0] * 3 + b[1] * 5);
    return (Math.imul(q, 2654435761) ^ (seed | 0)) >>> 0;
  };

  /**
   * Ломаная по уже искривлённой опорной линии: к крупному изгибу (domain warp)
   * добавляется мелкая фрактальная изрезанность по нормали.
   */
  function plateWiggle(a, b, ampCap, seed, n, profile, boundaryVersion, offset) {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const L = Math.hypot(dx, dy);
    const nx = -dy / (L || 1);
    const ny = dx / (L || 1);
    const amp = Math.max(0, Math.min(L * 0.11, ampCap));
    const pts = [[a[0], a[1]]];
    const salt = plateEdgeSalt(a, b, seed);
    const bow = (plateHash(salt & 0xffff, seed + 5) * 2 - 1) * 0.5;
    for (let i = 1; i < n; i++) {
      const t = i / n;
      const env = Math.pow(Math.sin(Math.PI * t), 0.7);
      const localAmp = profile ? Math.min(amp, profile[i]) : amp;
      let w = 0;
      let ampO = 1;
      let freq = 1.7;
      for (let o = 0; o < 5; o++) {
        w += (plateNoise(t * freq + (salt % 1024) * 0.001, seed, o * 37) * 2 - 1) * ampO;
        ampO *= 0.6;
        freq *= 2.15;
      }
      // Дополнительная волна разбивает пологие дуги. Смещение остаётся
      // в пределах местного просвета, на стыках затухает вместе с шумом.
      let bend = w * 0.62 + bow;
      if (boundaryVersion >= 2) {
        const wave = Math.sin(6 * Math.PI * t + (salt % 1024) * Math.PI / 512);
        bend = clamp(bend + 0.22 * wave + offset, -1, 1);
      }
      const off = bend * localAmp * env * 0.95;
      pts.push([a[0] + dx * t + nx * off, a[1] + dy * t + ny * off]);
    }
    pts.push([b[0], b[1]]);
    return pts;
  }

  // Кэш: оверлей зовёт cells() каждый кадр, тектоника — на каждую сборку.
  // Ключ — только геометрия ядер (позиции), w/h и seed; скорости на форму
  // не влияют. Четыре записи хватает на карту и черновик редактора.
  const plateGeomCache = [];

  const PlateGeom = {
    boundaryKey(plates, i, j) {
      return JSON.stringify([plates[i].id ?? i, plates[j].id ?? j].sort());
    },
    plateKey(plate, index) {
      if (typeof plate.id !== 'string') return plate.id ?? index;
      let key = 0;
      for (let k = 0; k < plate.id.length; k++) key = (Math.imul(key, 31) + plate.id.charCodeAt(k)) | 0;
      return key;
    },
    /** Ячейки Вороного, обрезанные по листу, с общими фрактальными рёбрами. */
    cells(plates, w, h, seed, boundaryVersion = 2, overrides) {
      seed = (seed | 0) || 1;
      const sig = boundaryVersion + ',' + w + ',' + h + ',' + seed + ':' + plates.map((p) => {
        const px = p.x == null ? p.cx : p.x;
        const py = p.y == null ? p.cy : p.y;
        return px.toFixed(2) + ',' + py.toFixed(2);
      }).join(';') + (overrides ? JSON.stringify([plates.map((p, i) => p.id ?? i), overrides]) : '');
      for (let i = 0; i < plateGeomCache.length; i++) {
        if (plateGeomCache[i].sig === sig) return plateGeomCache[i].cells;
      }

      const clip = (poly, A, B, C) => {
        const out = [];
        for (let i = 0; i < poly.length; i++) {
          const cur = poly[i];
          const prev = poly[(i + poly.length - 1) % poly.length];
          const fc = A * cur[0] + B * cur[1] - C;
          const fp = A * prev[0] + B * prev[1] - C;
          if (fc <= 0) {
            if (fp > 0) {
              const t = fp / (fp - fc);
              out.push([prev[0] + (cur[0] - prev[0]) * t, prev[1] + (cur[1] - prev[1]) * t]);
            }
            out.push(cur);
          } else if (fp <= 0) {
            const t = fp / (fp - fc);
            out.push([prev[0] + (cur[0] - prev[0]) * t, prev[1] + (cur[1] - prev[1]) * t]);
          }
        }
        return out;
      };

      // 1. Прямые ячейки Вороного.
      const straight = [];
      for (const p of plates) {
        const px = p.x == null ? p.cx : p.x;
        const py = p.y == null ? p.cy : p.y;
        let poly = [[0, 0], [w, 0], [w, h], [0, h]];
        for (const q of plates) {
          if (q === p) continue;
          const qx = q.x == null ? q.cx : q.x;
          const qy = q.y == null ? q.cy : q.y;
          const A = 2 * (qx - px);
          const B = 2 * (qy - py);
          const C = qx * qx + qy * qy - px * px - py * py;
          poly = clip(poly, A, B, C);
          if (!poly.length) break;
        }
        straight.push(poly);
      }

      // 2. Топология: снимок вершин, рёбра, одна ломаная на пару ячеек.
      const Q = 20; // шаг 0.05 px — вершины соседних ячеек совпадают
      const snap = (p) => [Math.round(p[0] * Q) / Q, Math.round(p[1] * Q) / Q];
      const vkey = (p) => p[0].toFixed(2) + ',' + p[1].toFixed(2);
      const verts = new Map();
      const cellKeys = [];
      for (let ci = 0; ci < straight.length; ci++) {
        const keys = [];
        for (const p of straight[ci]) {
          const s = snap(p);
          const k = vkey(s);
          if (!keys.length || keys[keys.length - 1] !== k) keys.push(k);
          if (!verts.has(k)) {
            verts.set(k, {
              p: s,
              border: s[0] <= 0.51 || s[0] >= w - 0.51 || s[1] <= 0.51 || s[1] >= h - 0.51
            });
          }
        }
        if (keys.length > 2 && keys[0] === keys[keys.length - 1]) keys.pop();
        cellKeys.push(keys);
      }
      const edges = new Map();
      for (let ci = 0; ci < cellKeys.length; ci++) {
        const keys = cellKeys[ci];
        for (let i = 0; i < keys.length; i++) {
          const ka = keys[i];
          const kb = keys[(i + 1) % keys.length];
          if (ka === kb) continue;
          const ek = ka < kb ? ka + '|' + kb : kb + '|' + ka;
          let e = edges.get(ek);
          if (!e) {
            e = { ka: ka < kb ? ka : kb, kb: ka < kb ? kb : ka, cells: [] };
            edges.set(ek, e);
          }
          e.cells.push(ci);
        }
      }

      // Вершины остаются на месте: случайный сдвиг на узкой ячейке заводит
      // грань за соседнюю и даёт наложение. Углы тройных стыков ломает не
      // сдвиг вершины, а изогнутые рёбра, подходящие к ней.
      const vpos = new Map();
      for (const [k, v] of verts) vpos.set(k, v.p);

      for (const e of edges.values()) {
        const A = vpos.get(e.ka);
        const B = vpos.get(e.kb);
        e.chord = Math.hypot(B[0] - A[0], B[1] - A[1]);
      }
      const minDim = Math.min(w, h);
      const segDist = (px, py, ax, ay, bx, by) => {
        const dx = bx - ax;
        const dy = by - ay;
        const l2 = dx * dx + dy * dy || 1;
        let t = ((px - ax) * dx + (py - ay) * dy) / l2;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        return Math.hypot(ax + dx * t - px, ay + dy * t - py);
      };
      // Просвет в точке до чужих граней одной ячейки.
      const localClearCell = (e, ci, px, py) => {
        let clear = Infinity;
        const keys = cellKeys[ci];
        for (let i = 0; i < keys.length; i++) {
          const ka = keys[i];
          const kb = keys[(i + 1) % keys.length];
          if (ka === e.ka || ka === e.kb || kb === e.ka || kb === e.kb) continue;
          const Q = vpos.get(ka);
          const R = vpos.get(kb);
          const d = segDist(px, py, Q[0], Q[1], R[0], R[1]);
          if (d < clear) clear = d;
        }
        // Вершины тоже: у треугольной ячейки все рёбра сходятся в концах e,
        // и без этого просвет был бы бесконечным.
        for (const k of keys) {
          if (k === e.ka || k === e.kb) continue;
          const Q = vpos.get(k);
          const d = Math.hypot(Q[0] - px, Q[1] - py);
          if (d < clear) clear = d;
        }
        return clear;
      };
      const localClear = (e, px, py) => {
        const c0 = e.cells[0];
        const c1 = e.cells[1];
        return Math.min(localClearCell(e, c0, px, py), localClearCell(e, c1, px, py));
      };
      for (const e of edges.values()) {
        const A = vpos.get(e.ka);
        const B = vpos.get(e.kb);
        if (e.cells.length === 2) {
          const n = clamp(Math.round(e.chord / 8), 6, 96);
          const capLim = minDim * 0.06;
          const stride = Math.max(1, Math.ceil(n / 20));
          const profile = new Array(n + 1);
          for (let i = 0; i <= n; i += stride) {
            const t = i / n;
            const px = A[0] + (B[0] - A[0]) * t;
            const py = A[1] + (B[1] - A[1]) * t;
            profile[i] = Math.min(capLim, Math.max(0, localClear(e, px, py)) * 0.42);
          }
          profile[n] = Math.min(capLim, Math.max(0, localClear(e, B[0], B[1])) * 0.42);
          for (let i = 0; i <= n; i++) {
            if (i % stride === 0) continue;
            const a = Math.floor(i / stride) * stride;
            const b = Math.min(n, a + stride);
            const f = (i - a) / Math.max(1, b - a);
            profile[i] = profile[a] + (profile[b] - profile[a]) * f;
          }
          // Направление поправки не зависит от обхода полигона и порядка плит.
          let offset = 0;
          if (overrides && e.cells.length === 2) {
            const [i, j] = e.cells;
            const key = this.boundaryKey(plates, i, j);
            const value = overrides[key];
            if (Number.isFinite(value)) {
              const p = plates[JSON.parse(key)[1] === (plates[j].id ?? j) ? j : i];
              const side = (B[0] - A[0]) * ((p.y ?? p.cy) - A[1]) - (B[1] - A[1]) * ((p.x ?? p.cx) - A[0]);
              offset = Math.sign(side) * clamp(value, -1, 1);
            }
          }
          e.pts = plateWiggle(A, B, capLim, seed, n, profile, boundaryVersion, offset);
          let len = 0;
          for (let i = 1; i < e.pts.length; i++) {
            len += Math.hypot(e.pts[i][0] - e.pts[i - 1][0], e.pts[i][1] - e.pts[i - 1][1]);
          }
          e.len = len;
        } else {
          e.pts = [A, B];
          e.len = e.chord;
        }
        e.x1 = A[0];
        e.y1 = A[1];
        e.x2 = B[0];
        e.y2 = B[1];
        e.mx = (A[0] + B[0]) / 2;
        e.my = (A[1] + B[1]) / 2;
        e.ux = (B[0] - A[0]) / (e.chord || 1);
        e.uy = (B[1] - A[1]) / (e.chord || 1);
      }

      // 3. Сборка ячеек: каждая сторона — та же ломаная, что у соседа,
      // только в обратном порядке. Поэтому дыр и наложений нет по построению.
      const cells = [];
      for (let ci = 0; ci < cellKeys.length; ci++) {
        const keys = cellKeys[ci];
        const out = [];
        for (let i = 0; i < keys.length; i++) {
          const ka = keys[i];
          const kb = keys[(i + 1) % keys.length];
          if (ka === kb) continue;
          const ek = ka < kb ? ka + '|' + kb : kb + '|' + ka;
          const e = edges.get(ek);
          if (!e || e.cells.length !== 2) {
            out.push(vpos.get(ka));
            continue;
          }
          const A = vpos.get(ka);
          const forward = e.pts[0][0] === A[0] && e.pts[0][1] === A[1];
          if (forward) {
            for (let k = 0; k < e.pts.length - 1; k++) out.push(e.pts[k]);
          } else {
            for (let k = e.pts.length - 1; k > 0; k--) out.push(e.pts[k]);
          }
        }
        out._id = ci;
        out._adj = new Map();
        cells.push(out);
      }
      for (const e of edges.values()) {
        if (e.cells.length !== 2) continue;
        const edge = {
          x1: e.x1, y1: e.y1, x2: e.x2, y2: e.y2,
          len: e.len, mx: e.mx, my: e.my, ux: e.ux, uy: e.uy, pts: e.pts
        };
        cells[e.cells[0]]._adj.set(e.cells[1], edge);
        cells[e.cells[1]]._adj.set(e.cells[0], edge);
      }
      plateGeomCache.unshift({ sig, cells });
      if (plateGeomCache.length > 4) plateGeomCache.pop();
      return cells;
    },

    /**
     * Общее ребро двух ячеек: {len, mx, my, ux, uy, x1, y1, x2, y2} или null.
     * Ребро ищется как пара вершин одной ячейки, лежащих на границе другой;
     * для выпуклых ячеек Вороного этого достаточно и дешевле пересечения
     * многоугольников.
     */
    sharedEdge(pa, pb) {
      if (!pa || !pb || pa.length < 3 || pb.length < 3) return null;
      // Быстрый путь: cells() уже построил карту смежности. Иначе перебор
      // точек на изогнутых ячейках стоил бы десятки миллисекунд.
      if (pa._adj && pb._id != null && pa._id != null && pb._adj) {
        return pa._adj.get(pb._id) || null;
      }
      const pts = [];
      for (const pt of pa) {
        for (let i = 0; i < pb.length; i++) {
          const ax = pb[i][0];
          const ay = pb[i][1];
          const bx = pb[(i + 1) % pb.length][0];
          const by = pb[(i + 1) % pb.length][1];
          const dx = bx - ax;
          const dy = by - ay;
          const l = Math.hypot(dx, dy);
          if (l < 1e-9) continue;
          if (Math.abs((pt[0] - ax) * dy - (pt[1] - ay) * dx) / l > 0.5) continue;
          // точка на отрезке, а не на его продолжении
          if ((pt[0] - ax) * dx + (pt[1] - ay) * dy < -1) continue;
          if ((pt[0] - bx) * dx + (pt[1] - by) * dy > 1) continue;
          pts.push(pt);
        }
      }
      if (pts.length < 2) return null;
      let best = 0;
      let bi = 0;
      let bj = 1;
      for (let i = 0; i < pts.length; i++) {
        for (let j = i + 1; j < pts.length; j++) {
          const d = Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]);
          if (d > best) {
            best = d;
            bi = i;
            bj = j;
          }
        }
      }
      if (best < 1) return null;
      const x1 = pts[bi][0];
      const y1 = pts[bi][1];
      const x2 = pts[bj][0];
      const y2 = pts[bj][1];
      return {
        x1,
        y1,
        x2,
        y2,
        len: best,
        mx: (x1 + x2) / 2,
        my: (y1 + y2) / 2,
        ux: (x2 - x1) / best,
        uy: (y2 - y1) / best
      };
    },

    /** Проекция относительной скорости на линию центров: >0 — сближаются. */
    convergence(a, b) {
      const ax = a.cx == null ? a.x : a.cx;
      const ay = a.cy == null ? a.y : a.cy;
      const bx = b.cx == null ? b.x : b.cx;
      const by = b.cy == null ? b.y : b.cy;
      const dx = bx - ax;
      const dy = by - ay;
      const d = Math.hypot(dx, dy) || 1;
      return (a.vx - b.vx) * (dx / d) + (a.vy - b.vy) * (dy / d);
    },

    /**
     * Сближение в точке границы: нормаль берётся к локальной касательной,
     * а не к линии центров. Поэтому на изрезанной границе разные сегменты
     * могут сходиться, расходиться или скользить по-разному.
     */
    convergenceAt(a, b, px, py, ux, uy) {
      return this.segment(a, b, 0, 1, px, py, ux, uy, 0).normal;
    },

    continentalCrust(crust, x, y) {
      // Верхний ручной участок имеет приоритет, включая океаническое окно.
      for (let i = (crust.handShapes?.length || 0) - 1; i >= 0; i--) {
        const c = crust.handShapes[i];
        if ((x - c.x) ** 2 + (y - c.y) ** 2 <= c.r ** 2) return c.continental;
      }
      return crust.shapes.some(c => {
        const dx = c.x2 - c.x1, dy = c.y2 - c.y1;
        const t = clamp(((x - c.x1) * dx + (y - c.y1) * dy) / (dx * dx + dy * dy || 1), 0, 1);
        const r = c.r1 + (c.r2 - c.r1) * t;
        return (x - c.x1 - dx * t) ** 2 + (y - c.y1 - dy * t) ** 2 <= r * r;
      });
    },
    // Для всей пары выбираем одну полярность. Возраст океанической коры
    // приближаем временем пути от ближайшего центра спрединга на той же плите.
    oceanPolarity(plates, cells, crust, seed) {
      const ridges = plates.map(() => []);
      const contacts = [];
      for (let i = 0; i < plates.length; i++) {
        for (let j = i + 1; j < plates.length; j++) {
          const edge = this.sharedEdge(cells[i], cells[j]);
          if (!edge) continue;
          const a = plates[i], b = plates[j];
          let length = 0, sumX = 0, sumY = 0;
          for (let k = 1; k < edge.pts.length; k++) {
            const [ax, ay] = edge.pts[k - 1], [bx, by] = edge.pts[k];
            const len = Math.hypot(bx - ax, by - ay);
            if (len < 1e-6) continue;
            const x = (ax + bx) / 2, y = (ay + by) / 2;
            const local = this.segment(a, b, i, j, x, y, (bx - ax) / len, (by - ay) / len, seed, 6, crust);
            if (local.crustA || local.crustB) continue;
            if (local.deformation < -0.05) {
              const ridge = { x, y, speed: -local.deformation / 2, i, j };
              ridges[i].push(ridge);
              ridges[j].push(ridge);
            } else if (local.deformation > 0.05) {
              length += len;
              sumX += len * x;
              sumY += len * y;
            }
          }
          if (length) contacts.push({ i, j, x: sumX / length, y: sumY / length });
        }
      }
      const upper = {};
      for (const { i, j, x, y } of contacts) {
        const age = k => {
          let time = Infinity;
          for (const r of ridges[k]) {
            if (r.i === i && r.j === j) continue;
            time = Math.min(time, Math.hypot(x - r.x, y - r.y) / r.speed);
          }
          return time;
        };
        const left = age(i), right = age(j);
        // При нехватке данных используем стабильный приоритет по ID.
        if (Number.isFinite(left) && Number.isFinite(right) && left !== right) {
          upper[i + '/' + j] = left < right ? i : j;
        }
      }
      return upper;
    },
    // Компоненты относительной скорости в единицах редактора плит.
    segment(a, b, i, j, px, py, ux, uy, seed, version = 2, crust) {
      const legacy = version === 1;
      const dx = (b.cx ?? b.x) - (a.cx ?? a.x);
      const dy = (b.cy ?? b.y) - (a.cy ?? a.y);
      const side = (version >= 6 ? -uy * dx + ux * dy :
        -uy * ((b.cx ?? b.x) - px) + ux * ((b.cy ?? b.y) - py)) < 0 ? -1 : 1;
      const nx = -uy * side, ny = ux * side;
      const normal = ((a.vx - b.vx) * nx + (a.vy - b.vy) * ny) * (legacy ? -1 : 1);
      const shear = (a.vx - b.vx) * ux + (a.vy - b.vy) * uy;
      const slip = Math.abs(shear);
      const active = Math.max(Math.abs(normal), slip) > 0.05;
      // На трансформном разломе местные изгибы сжимают и растягивают кору,
      // но не запускают субдукцию. Учитываем и общий ход шва, и местный.
      const across = (a.vx - b.vx) * dx + (a.vy - b.vy) * dy;
      const along = (a.vx - b.vx) * dy - (a.vy - b.vy) * dx;
      const sliding = version >= 6
        ? Math.abs(along) > 2 * Math.abs(across) || slip > 2 * Math.abs(normal)
        : slip > Math.abs(normal);
      const motion = !active ? 'quiet' : sliding ? 'slide' : normal > 0 ? 'converge' : 'diverge';
      const deformation = version >= 6 && (sliding || !active) ? 0 : normal;
      const local = version >= 5 && crust;
      const crustA = local ? this.continentalCrust(crust, px - nx * crust.inset, py - ny * crust.inset) : a.continental;
      const crustB = local ? this.continentalCrust(crust, px + nx * crust.inset, py + ny * crust.inset) : b.continental;
      const mixed = crustA !== crustB;
      let upper = null;
      if (deformation > 0.05 && (mixed || !legacy && !crustA && !crustB) && (!legacy || motion !== 'slide')) {
        if (mixed) upper = crustA ? i : j;
        else if (version >= 6) {
          const key = Math.min(i, j) + '/' + Math.max(i, j);
          const rankA = plateHash(this.plateKey(a, i), seed);
          const rankB = plateHash(this.plateKey(b, j), seed);
          upper = crust?.oceanUpper?.[key] ?? (rankA < rankB ? i : j);
        } else upper = (seed ^ (this.plateKey(a, i) * 31) ^ this.plateKey(b, j)) & 1 ? i : j;
      }
      const speed = Math.hypot(normal, shear);
      const activity = legacy ? (!active ? 'low' : motion === 'slide' || normal > 0.05 ? 'high' : 'medium')
        : speed < 0.25 ? 'low' : speed >= 1 && (normal > 0.05 || slip > 0.5) ? 'high' : 'medium';
      return { nx, ny, normal, deformation, shear, motion, activity, upper, crustA, crustB };
    },

    scaleLayout(plates, hotspots, sx, sy) {
      const point = p => ({ ...p, x: p.x * sx, y: p.y * sy });
      return { plates: (plates || []).map(point), hotspots: (hotspots || []).map(h => {
        const spot = point(h);
        if (Array.isArray(h.centers)) spot.centers = h.centers.map(c => {
          const center = point(c);
          if (c.shapes) center.shapes = c.shapes.map(s => ({ x1: s.x1 * sx, y1: s.y1 * sy,
            x2: s.x2 * sx, y2: s.y2 * sy, r1: s.r1 * Math.min(sx, sy), r2: s.r2 * Math.min(sx, sy) }));
          return center;
        });
        return spot;
      }) };
    },

    /**
     * Изрезанная граница между двумя ячейками. Концы закреплены на вершинах
     * Вороного, поэтому тройные стыки не расходятся; смещение — детерминированный
     * шум по нормали. Один и тот же вызов используют генератор и оверлей,
     * иначе островные дуги стояли бы не на той границе, которую видит человек.
     */
    boundary(edge, seed, maxAmp) {
      if (!edge) return null;
      // Если ребро пришло из cells(), ломаная уже посчитана и лежит в edge.pts.
      // Именно её рисует заливка и обводка, по ней идут рифты, дуги и горы.
      if (edge.pts && edge.pts.length >= 2) {
        return { points: edge.pts, len: edge.len, mx: edge.mx, my: edge.my, ux: edge.ux, uy: edge.uy };
      }
      if (edge.len < 18) return null;
      const n = Math.max(3, Math.min(24, Math.round(edge.len / 28)));
      const amp = Math.max(0.6, Math.min(edge.len * 0.028, maxAmp == null ? edge.len * 0.06 : maxAmp));
      const nx = -edge.uy;
      const ny = edge.ux;
      const phase = (edge.x1 * 0.013 + edge.y1 * 0.017 + (seed | 0) * 0.00037) % 1;
      const hash = (i) => {
        let h = Math.imul((i + 1) ^ (seed | 0), 0x27d4eb2d);
        h ^= h >>> 15;
        h = Math.imul(h, 0x85ebca6b);
        h ^= h >>> 13;
        return (h >>> 0) / 4294967296;
      };
      const noise = (t) => {
        const i = Math.floor(t);
        const f = t - i;
        const u = f * f * (3 - 2 * f);
        return hash(i) * (1 - u) + hash(i + 1) * u;
      };
      const points = [];
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const env = Math.sin(Math.PI * t);
        const w = (noise(t * 3.1 + phase * 7) - 0.5) * 0.65 +
          (noise(t * 8.7 + phase * 13 + 11) - 0.5) * 0.35;
        const off = w * 2 * amp * env;
        points.push([
          edge.x1 + (edge.x2 - edge.x1) * t + nx * off,
          edge.y1 + (edge.y2 - edge.y1) * t + ny * off
        ]);
      }
      return { points, len: edge.len, mx: edge.mx, my: edge.my, ux: edge.ux, uy: edge.uy };
    }
  };

  /**
   * @param {{w:number,h:number,seed:number,landShare?:number,continents?:number,
   *          plates?:number,islands?:number,coast?:number,rivers?:number}} opts
   * @param {(stage:string, ratio:number)=>void} [onProgress]
   */
  function* generateSteps(opts, onProgress) {
    const w = opts.w;
    const h = opts.h;
    const seed = (opts.seed | 0) || 1;
    const landShare = clamp(opts.landShare == null ? 0.3 : opts.landShare, 0.08, 0.7);
    const plateCount = clamp(Math.round(opts.plates == null ? 12 : opts.plates), 3, 32);
    const islandAmount = clamp(opts.islands == null ? 0.5 : opts.islands, 0, 1);
    // Две независимые оси формы: дробность (сколько мелких вместо одного
    // крупного) и вытянутость (круглый блин против длинной дуги).
    const islandFragment = clamp(opts.islandFragment == null ? 0.6 : opts.islandFragment, 0, 1);
    const islandElongation = clamp(opts.islandElongation == null ? 0.55 : opts.islandElongation, 0, 1);
    const coastComplexity = clamp(opts.coast == null ? 0.6 : opts.coast, 0, 1);
    const riverDensity = clamp(opts.rivers == null ? 0.6 : opts.rivers, 0, 1);
    const typeKey = WORLD_TYPES[opts.worldType] ? opts.worldType : 'clusters';
    // Свой профиль (см. `AF.WorldTypePresets`) перекрывает поля типа по одному.
    // Без профиля объект пустой, и мир строится точно как раньше — это важно
    // для старых карт и проверок, которые сравнивают маски побитово.
    const profile = opts.profile && typeof opts.profile === 'object' && !Array.isArray(opts.profile)
      ? opts.profile : {};
    const pickProfile = (key, min, max, fallback) => {
      const v = Number(profile[key]);
      return Number.isFinite(v) ? clamp(v, min, max) : fallback;
    };
    const wt = Object.assign({}, WORLD_TYPES[typeKey], {
      massDecay: pickProfile('massDecay', 0.3, 1.2, WORLD_TYPES[typeKey].massDecay),
      mainSize: pickProfile('mainSize', 0.3, 3, WORLD_TYPES[typeKey].mainSize),
      islandGain: pickProfile('islandGain', 0, 3, WORLD_TYPES[typeKey].islandGain),
      islandShare: pickProfile('islandShare', 0, 0.7, WORLD_TYPES[typeKey].islandShare),
      islandSize: pickProfile('islandSize', 0.5, 3, WORLD_TYPES[typeKey].islandSize)
    });

    const N = w * h;
    const version = [1, 2, 3, 4, 5].includes(opts.tectonicVersion) ? opts.tectonicVersion : 6;
    const localCrust = version >= 5;
    const legacy = version === 1;
    const { noise2, fbm2 } = window.AF.noise;
    noise2Fn = noise2;
    const rng = mulberry32(seed ^ 0x5f356495);
    const minDim = Math.min(w, h);
    const report = (stage, ratio) => {
      if (onProgress) onProgress(stage, clamp(ratio, 0, 1));
    };

    // --- скопления и материки
    const usesTotal = opts.continentsMode === 'total';
    const customType = typeof opts.worldType === 'string' && opts.worldType.startsWith('user-');
    const customSilhouette = customType && opts.silhouette &&
      Object.values(WORLD_TYPES).some((type) => type.silhouette === opts.silhouette);
    const silhouette = usesTotal && (opts.silhouette === wt.silhouette || customSilhouette) ? opts.silhouette : undefined;
    const equal = silhouette === 'equal';
    const islandWorld = silhouette === 'islands';
    const requestedClusters = clamp(Math.round(opts.clusters ?? (usesTotal ? wt.clusters : 3)), 1, 5);
    // Старые карты без отметки сохраняют исходную схему, в том числе
    // при пересборке с изменившимся числом континентальных плит.
    const continentCount = clamp(Math.round(opts.continents ?? (usesTotal ? wt.continents : 5)), 1, usesTotal ? 40 : 8);
    // Скоплений не может быть больше, чем материков: в каждом
    // скоплении должен остаться хотя бы один материк.
    const clusterCount = usesTotal ? Math.min(requestedClusters, continentCount) : requestedClusters;

    // Размеры ядер — заранее, до раскладки. Главное ядро не
    // нормируется: иначе «Крупность главного материка» сокращается — подняли
    // mainSize, вырос Σsize², нормировка сжала всё обратно, и ползунок
    // не виден. Спутники нормируются на Σsize² = perCluster−1, поэтому
    // суммарная площадь зависит только от R0. План делаем по самому
    // большому скоплению; остальные берут его начало.
    function planSizes(count) {
      const sizes = [];
      let satSq = 0;
      for (let k = 0; k < count; k++) {
        const size = k === 0 ? wt.mainSize : equal ? 1 : k === 1 ? 0.65 : k === 2 ? 0.5 : 0.4 + rng() * 0.08;
        sizes.push(size);
        if (k > 0) satSq += size * size;
      }
      const satNorm = Math.sqrt(Math.max(1, count - 1) / Math.max(1e-6, satSq));
      for (let k = 1; k < count; k++) sizes[k] *= satNorm;
      return sizes;
    }
    let sizePlan = planSizes(usesTotal ? Math.ceil(continentCount / clusterCount) : continentCount);

    // ---------------------------------------------------------- 1. плиты
    report('Литосферные плиты', 0);
    const plates = [];
    {
      // Несколько крупных ядер — farthest-point, как раньше; остальные —
      // случайно с минимальным зазором. Так на листе появляются большие
      // плиты и россыпь мелких, а не сетка равных клеток. Для 3–5 плит
      // иерархия не нужна: все ядра по-прежнему разносим farthest-point.
      const marginX = w * 0.05;
      const marginY = h * 0.05;
      const largeCount = plateCount < 6
        ? plateCount
        : clamp(Math.round(plateCount * 0.2), 2, 6);
      const minGap = Math.min(w, h) * 0.055;
      for (let i = 0; i < plateCount; i++) {
        let cx = 0;
        let cy = 0;
        if (i < largeCount) {
          let best = -1;
          const tries = i === 0 ? 1 : 20;
          for (let t = 0; t < tries; t++) {
            const x = marginX + rng() * (w - marginX * 2);
            const y = marginY + rng() * (h - marginY * 2);
            let d = Infinity;
            for (const p of plates) {
              d = Math.min(d, Math.hypot(p.cx - x, p.cy - y));
            }
            if (d > best) {
              best = d;
              cx = x;
              cy = y;
            }
          }
        } else {
          for (let t = 0; t < 200; t++) {
            cx = marginX + rng() * (w - marginX * 2);
            cy = marginY + rng() * (h - marginY * 2);
            let ok = true;
            for (const p of plates) {
              if (Math.hypot(p.cx - cx, p.cy - cy) < minGap) {
                ok = false;
                break;
              }
            }
            if (ok) break;
          }
        }
        const ang = rng() * Math.PI * 2;
        const speed = 0.35 + rng() * 0.85;
        plates.push({
          cx,
          cy,
          vx: Math.cos(ang) * speed,
          vy: Math.sin(ang) * speed,
          ang,
          continental: false
        });
      }
      // Плиты из файла/редактора перекрывают сгенерированные, но случайные
      // вызовы выше всё равно сделаны: иначе сдвинется вся остальная карта
      // и сохранённый мир не восстановится.
      const source = Array.isArray(opts.plateData) && opts.plateData.length ? opts.plateData : null;
      if (source) {
        for (let i = 0; i < plates.length && i < source.length; i++) {
          const p = source[i];
          const vx = Number(p.vx) || 0;
          const vy = Number(p.vy) || 0;
          plates[i] = {
            cx: clamp(Number(p.x) || 0, 0, w),
            cy: clamp(Number(p.y) || 0, 0, h),
            vx,
            vy,
            ang: Number.isFinite(Number(p.a)) ? Number(p.a) : Math.atan2(vy, vx),
            id: p.id ?? i,
            continental: p.continental === true || p.c === 1
          };
        }
      }
    }

    // Континентальные плиты: главная — ближе к центру листа, остальные —
    // как можно дальше друг от друга (farthest-point). Материки растут
    // именно на них, поэтому редактор плит будет двигать и материки.
    if ((legacy || !opts.plateData?.length) && !plates.some((p) => p.continental)) {
      const order = plates
        .map((p, i) => ({ i, d: Math.hypot(p.cx - w * 0.5, p.cy - h * 0.5) }))
        .sort((a, b) => a.d - b.d);
      const chosen = [order[0].i];
      const limit = Math.min(clusterCount, plates.length);
      while (chosen.length < limit) {
        let best = -1;
        let bestD = -1;
        for (let i = 0; i < plates.length; i++) {
          if (chosen.includes(i)) continue;
          let d = Infinity;
          for (const c of chosen) {
            d = Math.min(d, Math.hypot(plates[i].cx - plates[c].cx, plates[i].cy - plates[c].cy));
          }
          if (d > bestD) {
            bestD = d;
            best = i;
          }
        }
        if (best < 0) break;
        chosen.push(best);
      }
      for (const i of chosen) plates[i].continental = true;
    }

    // Скопления материков ставим на континентальные плиты.
    const clusters = [];
    {
      const cont = plates
        .map((p) => ({ p, d: Math.hypot(p.cx - w * 0.5, p.cy - h * 0.5) }))
        .filter((o) => o.p.continental)
        .sort((a, b) => a.d - b.d)
        .slice(0, usesTotal ? clusterCount : 5);
      for (const o of cont) {
        // Пропорциональное сжатие в рабочую рамку вместо clamp: clamp сводил
        // два разных центра на одну кромку, и скопления сливались в одно —
        // ползунок «Скопления» на 4–5 давал то же, что на 1.
        clusters.push({
          x: w * 0.16 + w * 0.68 * (o.p.cx / w),
          y: h * 0.18 + h * 0.64 * (o.p.cy / h),
          ang: o.p.ang,
          r: 0,
          mass: 1
        });
      }
      if (!clusters.length && legacy) {
        plates[0].continental = true;
        clusters.push({ x: plates[0].cx, y: plates[0].cy, ang: plates[0].ang, r: 0, mass: 1 });
      }
    }
    // В черновике плит континентальных плит может быть меньше, чем скоплений.
    const basePerCluster = usesTotal ? Math.floor(continentCount / Math.max(1, clusters.length)) : continentCount;
    const remainder = usesTotal && clusters.length ? continentCount % clusters.length : 0;
    const largestCluster = basePerCluster + (remainder > 0 ? 1 : 0);
    if (sizePlan.length !== largestCluster) sizePlan = planSizes(largestCluster);

    // Скопления неравные: одно главное, остальные заметно легче — как на
    // Земле, где Афро-Евразия весит больше прочих вместе взятых.
    {
      const order = clusters
        .map((c, i) => ({ i, d: Math.hypot(c.x - w * 0.5, c.y - h * 0.5) }))
        .sort((a, b) => a.d - b.d);
      for (let k = 0; k < order.length; k++) {
        const c = clusters[order[k].i];
        c.mass = Math.pow(wt.massDecay, k) * (0.9 + rng() * 0.2);
        // Каждое скопление получает один материк; остаток раздаём
        // по одному, начиная с главного. Сумма всегда равна ползунку.
        c.continents = basePerCluster + (k < remainder ? 1 : 0);
      }
    }

    // ------------------------------------------------- 1.5. размер скелета
    // R0 — радиус ядра «размером 1». Он выводится из бюджета суши, а не из
    // доли листа: бисекция ниже умеет только раздувать радиусы капсул, а
    // раздутые радиусы склеивают материки (при land=22 % их раздувало в 2.4
    // раза, и любое скопление становилось одним массивом). Если скелет сразу
    // спроектирован в масштабе отрисовки, scaleK выходит около единицы.
    //
    // Площадь одного ядра ≈ SKELETON·R0²·size²: ствол 1.8·R0 и радиус
    // 0.52·R0 дают 2.72, но заливы, рифты и береговая шероховатость снимают
    // больше, чем добавляют руки, — по замеру выходит около 1.7.
    const SKELETON_AREA = 2.25;
    let sizeSq = 0;
    for (const size of sizePlan) sizeSq += size * size;
    let massSum = 0;
    let weightedSizeSq = 0;
    for (const c of clusters) {
      massSum += c.mass;
      let clusterSizeSq = 0;
      for (let k = 0; k < c.continents; k++) clusterSizeSq += sizePlan[k] * sizePlan[k];
      weightedSizeSq += c.mass * clusterSizeSq;
    }
    const footprint = remainder ? Math.max(1e-6, weightedSizeSq) : sizeSq * Math.max(1e-6, massSum);
    const islandShare = islandWorld
      ? wt.islandShare * Math.min(1, islandAmount / 0.32)
      : clamp(wt.islandShare, 0, 0.6);
    const mainlandShare = islandWorld ? 1 - islandShare : 1;
    const R0 = Math.sqrt((landShare * N * mainlandShare) / (SKELETON_AREA * footprint));
    const nucleusRadius = (size) => R0 * 0.52 * size;
    const nucleusTrunk = (size) => R0 * 1.8 * size;

    // Скопления должны влезть на лист: иначе раздвижка упирается в рамку и
    // соседи всё равно слипаются. Потолок мягкий — ядра расходятся по листу
    // сами, кольцо задаёт только форму скопления.
    const fitR = Math.sqrt((w * h * 1.6) / (Math.PI * Math.max(1, clusters.length)));

    // Радиус скопления — от следа ядер, а не от доли листа: скопление должно
    // быть шире главного ствола, иначе соседнее скопление садится на него.
    {
      const ring = nucleusTrunk(sizePlan[0]) + nucleusRadius(sizePlan[Math.min(1, sizePlan.length - 1)]) + 8;
      for (const c of clusters) c.r = Math.min(ring, fitR);
    }

    // Раздвижка скоплений: два центра ближе суммы радиусов дают один материк.
    // Правим позиции, а не размеры — размер задан бюджетом суши.
    if (clusters.length > 1) {
      for (let pass = 0; pass < 40; pass++) {
        let moved = false;
        for (let i = 0; i < clusters.length; i++) {
          for (let j = i + 1; j < clusters.length; j++) {
            const a = clusters[i];
            const b = clusters[j];
            let dx = b.x - a.x;
            let dy = b.y - a.y;
            let d = Math.hypot(dx, dy);
            const need = a.r + b.r;
            if (d >= need) continue;
            if (d < 0.001) {
              dx = 1;
              dy = 0;
              d = 1;
            }
            const push = (need - d) / 2 + 0.5;
            a.x -= (dx / d) * push;
            a.y -= (dy / d) * push;
            b.x += (dx / d) * push;
            b.y += (dy / d) * push;
            moved = true;
          }
        }
        for (const c of clusters) {
          c.x = clamp(c.x, w * 0.1, w * 0.9);
          c.y = clamp(c.y, h * 0.12, h * 0.88);
        }
        if (!moved) break;
      }
    }

    // Горячие точки: от них тянутся цепочки островов по движению плиты.
    const hotspots = [];
    {
      const count = 1 + Math.round(islandAmount * 2);
      for (let i = 0; i < count; i++) {
        hotspots.push({
          x: w * (0.12 + rng() * 0.76),
          y: h * (0.12 + rng() * 0.76),
          strength: 0.6 + rng() * 0.5
        });
      }
      const source = Array.isArray(opts.hotspotData) ? opts.hotspotData : null;
      if (source) {
        // Сохраняем расход случайных чисел даже при удалении всех точек.
        if (version >= 6) hotspots.length = 0;
        for (let i = 0; i < source.length; i++) {
          const point = source[i];
          const next = {
            x: clamp(Number(point.x) || 0, 0, w),
            y: clamp(Number(point.y) || 0, 0, h),
            strength: clamp(Number(point.strength) || 1, 0.2, 2)
          };
          if (point.source) next.source = point.source;
          if (i < hotspots.length) hotspots[i] = next;
          else hotspots.push(next);
        }
      }
    }

    // ядра материков внутри скоплений
    const nuclei = [];
    {
      for (const cl of clusters) {
        const perCluster = cl.continents;
        const clusterScale = Math.sqrt(cl.mass);
        const ux = Math.cos(cl.ang);
        const uy = Math.sin(cl.ang);
        // Перпендикуляр к стволу: спутники стоят по обе стороны от главного.
        const px = -uy;
        const py = ux;
        // Главное ядро — в центре скопления.
        nuclei.push({ x: cl.x, y: cl.y, ang: cl.ang, size: sizePlan[0] * clusterScale });
        // Спутники — двумя рядами вдоль ствола, а не по кольцу. Стволы ядер
        // внутри скопления параллельны, поэтому на кольце сосед оказывается
        // ближе суммы радиусов и материки слипаются: при 5 ядрах кольцо
        // давало один массив, сколько бы материков ни просили ползунком.
        // Ряды разводят их поперёк ствола — там и меряется зазор.
        const satelliteSize = sizePlan[Math.min(1, sizePlan.length - 1)];
        const gap = (nucleusRadius(sizePlan[0] * clusterScale) + nucleusRadius(satelliteSize * clusterScale)) * 1.6 + 6;
        // Шаг вдоль ствола больше длины ствола спутника: два ядра в одной
        // колонке стоят друг за другом, и зазор у них — продольный.
        const step = nucleusTrunk(satelliteSize * clusterScale) * 1.25;
        const rowsPerSide = Math.ceil((perCluster - 1) / 2);
        for (let k = 1; k < perCluster; k++) {
          const size = sizePlan[k] * clusterScale;
          const side = k % 2 ? 1 : -1;
          const row = Math.ceil(k / 2);
          const along = (row - (rowsPerSide + 1) / 2) * step;
          // Спутники идут двумя колонками по обе стороны главного ствола:
          // колонки разведены поперёк, ядра внутри колонки — вдоль.
          const off0 = gap;
          let best = null;
          let bestGap = -Infinity;
          for (let attempt = 0; attempt < 48; attempt++) {
            // первый заход — своё место в ряду, дальше сдвиг вдоль ствола,
            // если место занято соседним скоплением
            const jitter = attempt ? (rng() - 0.5) * step * 2.2 : 0;
            const off = off0 * (attempt > 12 ? 1.3 : 1);
            const nx = clamp(cl.x + ux * (along + jitter) + px * side * off, w * 0.05, w * 0.95);
            const ny = clamp(cl.y + uy * (along + jitter) + py * side * off, h * 0.07, h * 0.93);
            let slack = Infinity;
            for (const n of nuclei) {
              // стволы параллельны, поэтому слипание решают радиусы, а не
              // длина ствола
              const need = (nucleusRadius(n.size) + nucleusRadius(size)) * 1.4 + 4;
              slack = Math.min(slack, Math.hypot(nx - n.x, ny - n.y) - need);
            }
            if (slack > bestGap) {
              bestGap = slack;
              best = { x: nx, y: ny };
            }
            if (slack >= 0) break;
          }
          const hostPlate = plates.reduce((bestP, p) =>
            Math.hypot(p.cx - best.x, p.cy - best.y) < Math.hypot(bestP.cx - best.x, bestP.cy - best.y) ? p : bestP
          , plates[0]);
          nuclei.push({ x: best.x, y: best.y, ang: hostPlate.ang, size });
        }
      }
    }
    if (!nuclei.length && legacy) nuclei.push({ x: w * 0.5, y: h * 0.5, ang: rng() * Math.PI * 2, size: 1 });
    const separateEquals = equal && nuclei.length === clusters.length && nuclei.length > 1;
    if (separateEquals) {
      // Оси материков идут поперёк длинной стороны листа: между стволами
      // остаются моря, даже когда бисекция увеличивает радиус и длину.
      const acrossX = w >= h;
      const axis = acrossX ? 'x' : 'y';
      const cross = acrossX ? 'y' : 'x';
      const span = acrossX ? w : h;
      const depth = acrossX ? h : w;
      const ordered = nuclei.slice().sort((a, b) => a[axis] - b[axis]);
      for (let i = 0; i < ordered.length; i++) {
        const n = ordered[i];
        const anchor = (i + 0.5) * span / ordered.length;
        const forward = (acrossX ? Math.sin(n.ang) : Math.cos(n.ang)) >= 0;
        n[axis] = anchor * 0.9 + n[axis] * 0.1;
        n[cross] = depth * (forward ? 0.19 : 0.81) * 0.85 + n[cross] * 0.15;
        n.ang = (acrossX ? Math.PI / 2 : 0) + (forward ? 0 : Math.PI);
      }
    }

    // ------------------------------------------------- 2. скелет суши
    report('Скелет материков', 0.08);
    const caps = [];
    const bays = [];

    const addCapsule = (x1, y1, x2, y2, r1, r2, island) => {
      caps.push({
        x1,
        y1,
        x2,
        y2,
        r1,
        r2: r2 == null ? r1 : r2,
        island: island === true
      });
    };
    const addBay = (x1, y1, x2, y2, r) => bays.push({ x1, y1, x2, y2, r });

    // Острова не сливаются в сплошную ленту: перед добавлением проверяем
    // расстояние до уже стоящих островов. Сетка — чтобы проверка была O(1),
    // а не O(n²): островов на большой карте могут быть сотни.
    const islandSites = [];
    const islandGrid = new Map();
    const islandGridSize = Math.max(24, minDim * 0.09);
    const islandKey = (x, y) => `${Math.floor(x / islandGridSize)},${Math.floor(y / islandGridSize)}`;
    const islandOverlaps = (px, py, r, gap) => {
      const gx = Math.floor(px / islandGridSize);
      const gy = Math.floor(py / islandGridSize);
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const list = islandGrid.get(`${gx + ox},${gy + oy}`);
          if (!list) continue;
          for (const site of list) {
            // вытянутый остров занимает больше места, чем круг того же радиуса
            const need = (site.r + r) * (1 + gap + (islandWorld ? 1.2 : 2.2) * islandElongation);
            if (Math.hypot(px - site.x, py - site.y) < need) return true;
          }
        }
      }
      return false;
    };
    const rememberIsland = (px, py, r) => {
      const site = { x: px, y: py, r };
      islandSites.push(site);
      const key = islandKey(px, py);
      let list = islandGrid.get(key);
      if (!list) {
        list = [];
        islandGrid.set(key, list);
      }
      list.push(site);
    };

    // Остров — не обязательно одинокий кружок: у крупного острова бывают
    // спутники-иглы, а форма вытянута вдоль пояса. Вытянутость и дробность
    // приходят из настроек, а не из случайного числа на каждый остров.
    const addIslandAt = (px, py, r, dir, satellites) => {
      const jitter = 0.1 + 0.35 * (1 - islandElongation);
      const ang = dir + (rng() - 0.5) * jitter;
      const stretch = 0.2 + 3.4 * islandElongation;
      const len = r * stretch * (0.55 + 0.55 * rng());
      const endR = Math.max(1, r * (0.8 - 0.58 * islandElongation) * (0.82 + 0.32 * rng()));
      addCapsule(px, py, px + Math.cos(ang) * len, py + Math.sin(ang) * len, r, endR, true);
      for (let s = 0; s < (satellites || 0); s++) {
        const a = rng() * Math.PI * 2;
        const rr = Math.max(0.8, r * (0.1 + 0.12 * (1 - islandFragment)) * (0.7 + 0.6 * rng()));
        const d = (r + rr) * (1.7 + 0.8 * rng());
        const ex = px + Math.cos(a) * d;
        const ey = py + Math.sin(a) * d;
        addCapsule(ex, ey, ex + Math.cos(a) * rr * (0.8 + 0.8 * rng()), ey + Math.sin(a) * rr * (0.8 + 0.8 * rng()), rr, rr * 0.55, true);
      }
    };

    /** Поставить остров, если он не налезает на уже стоящие. */
    const tryIsland = (px, py, r, dir, satellites, gap) => {
      if (r < 0.7) return false;
      if (px < 0 || py < 0 || px >= w || py >= h) return false;
      // В островном пресете место на материковой окраине уже входит
      // в бюджет материка. Острова в этом бюджете должны оставаться отдельными.
      if (localCrust && islandWorld && PlateGeom.continentalCrust(crust, px, py)) return false;
      if (islandOverlaps(px, py, r, gap)) return false;
      rememberIsland(px, py, r);
      addIslandAt(px, py, r, dir, satellites);
      return true;
    };

    // R0 посчитан выше из бюджета суши: скелет проектируется сразу в том
    // масштабе, в котором его отрисуют.

    function buildMainlands() {
      // 2.2. материки: длинный ствол вдоль движения плиты, редкие руки, косы.
      // Размер ядра масштабирует и толщину, и длину: главный материк скопления
      // вырастает в континент, мелкие ядра остаются островами.
      for (const nucleus of nuclei) {
        const s = nucleus.size || 1;
        let x = nucleus.x + (rng() - 0.5) * minDim * 0.03;
        let y = nucleus.y + (rng() - 0.5) * minDim * 0.03;
        let ang = nucleus.ang + (rng() - 0.5) * (separateEquals ? 0.24 : 0.6);
        let r = R0 * (0.46 + rng() * 0.12) * s;
        const trunkLen = R0 * (1.5 + rng() * 0.6) * s;
        const trunkNodes = 3;

        for (let k = 0; k < trunkNodes; k++) {
          const len = trunkLen / trunkNodes;
          let nx = x + Math.cos(ang) * len;
          let ny = y + Math.sin(ang) * len;
          // не даём материку уползти за рамку листа
          if (nx < w * 0.08 || nx > w * 0.92 || ny < h * 0.1 || ny > h * 0.9) {
            ang += Math.PI * (0.55 + rng() * 0.3);
            nx = clamp(x + Math.cos(ang) * len * 0.7, w * 0.08, w * 0.92);
            ny = clamp(y + Math.sin(ang) * len * 0.7, h * 0.1, h * 0.9);
          }
          nx = clamp(nx, w * 0.05, w * 0.95);
          ny = clamp(ny, h * 0.07, h * 0.93);
          const r2 = r * (0.82 + rng() * 0.12);
          addCapsule(x, y, nx, ny, r, r2);

          // руки только от первых узлов и заметно короче ствола
          if (k < 2 && rng() < 0.7) {
            const aAng = ang + (rng() < 0.5 ? 1 : -1) * (0.65 + rng() * 0.75);
            // Рука — не длиннее самого материка: при 0.6–1.1·R0 она доставала
            // до соседнего ядра и сшивала два материка в один. Короткая рука
            // читается как полуостров, а не как перемычка.
            const aLen = R0 * (0.35 + rng() * 0.3) * s;
            const ax = nx + Math.cos(aAng) * aLen;
            const ay = ny + Math.sin(aAng) * aLen;
            addCapsule(nx, ny, ax, ay, r2 * (0.62 + rng() * 0.12), r2 * 0.24);

            // коса: короткий изогнутый полуостров, а не игла. Три сегмента с
            // поворотом дают крючок, а радиус не падает до пары пикселей —
            // именно из такого хвоста раньше получались «шипы».
            if (rng() < 0.5) {
              let cAng = aAng + (rng() - 0.5) * 0.5;
              let cR = Math.max(2.5, r2 * 0.26);
              const tipR = Math.max(2, cR * 0.55);
              const cLen = (aLen * (0.45 + rng() * 0.3)) / 3;
              let px = ax;
              let py = ay;
              for (let s = 0; s < 3; s++) {
                cAng += (rng() - 0.5) * 0.42;
                const qx = px + Math.cos(cAng) * cLen;
                const qy = py + Math.sin(cAng) * cLen;
                const nr = Math.max(tipR, cR * 0.82);
                addCapsule(px, py, qx, qy, cR, nr);
                px = qx;
                py = qy;
                cR = nr;
              }
            }
          }

          // заливы: широкий рот, врезается в тело
          if (k > 0 && rng() < 0.55) {
            const bAng = ang + (rng() - 0.5) * 2.6;
            const bx = nx + Math.cos(bAng) * r2 * 0.8;
            const by = ny + Math.sin(bAng) * r2 * 0.8;
            addBay(bx, by, bx + Math.cos(bAng) * r2 * 1.9, by + Math.sin(bAng) * r2 * 1.9, r2 * (0.55 + rng() * 0.3));
          }

          x = nx;
          y = ny;
          r = r2;
          ang += (rng() - 0.5) * (separateEquals ? 0.5 : 1.0);
        }
      }
    }

    // Первичный скелет и его подводная окраина существуют до швов, дуг и островов.
    let crust;
    if (localCrust) {
      buildMainlands();
      const shelf = minDim * 0.035;
      crust = { boundaryVersion: 2, inset: minDim * 0.045, shapes: caps.map(({ x1, y1, x2, y2, r1, r2 }) =>
        ({ x1, y1, x2, y2, r1: r1 + shelf, r2: r2 + shelf })) };
      if (version >= 6) {
        if (opts.crust?.handShapes?.length) crust.handShapes = opts.crust.handShapes.map(c => ({ ...c }));
        if (opts.crust?.boundaryOverrides) crust.boundaryOverrides = { ...opts.crust.boundaryOverrides };
        const cells = PlateGeom.cells(plates, w, h, seed, crust.boundaryVersion, crust.boundaryOverrides);
        crust.oceanUpper = PlateGeom.oceanPolarity(plates, cells, crust, seed);
      }
      yield crust;
    }

    const bounds = { rifts: 0, collisions: 0, arcs: 0, ridges: 0 };

    // 2.1. плиты сами создают крупные формы: рифты-проливы, швы коллизий,
    // островные дуги и цепочки. Соседство — по настоящим ячейкам Вороного:
    // эффект стоит ровно на той границе, которую видно на оверлее, а пара
    // через полкарты соседней не считается. Поэтому рифт и шов теперь
    // срабатывают и при трёх континентальных плитах, где раньше они молчали.
    const cells = PlateGeom.cells(plates, w, h, seed, crust?.boundaryVersion ?? 1, crust?.boundaryOverrides);
    const keepSeparate = equal || silhouette === 'fragmented' || islandWorld;
    const arcSites = opts.debug ? [] : null;
    function onUpperPlate(upper, x, y) {
      const polygon = cells[upper];
      let inside = false;
      for (let k = 0, prev = polygon.length - 1; k < polygon.length; prev = k++) {
        const [ax, ay] = polygon[prev], [bx, by] = polygon[k];
        if ((ay > y) !== (by > y) && x < ax + (bx - ax) * (y - ay) / (by - ay)) inside = !inside;
      }
      return inside;
    }
    function tryArcIsland(upper, x, y, radius, angle, satellites) {
      if (version >= 6 && !onUpperPlate(upper, x, y)) return false;
      if (!tryIsland(x, y, radius, angle, satellites, islandGap)) return false;
      arcSites?.push({ upper, x, y });
      return true;
    }
    // islandAmount задаёт ЧИСЛО островов, а не их радиус. Радиус задают
    // islandSize профиля и islandScale бюджета, иначе ползунок «Острова»
    // раздувал бы острова, а не добавлял новые.
    const islandDensity = clamp(islandAmount * wt.islandGain, 0, 2.4);
    // Дробность — это «много мелких вместо нескольких крупных»: она добавляет
    // кандидатов, уменьшает радиус и увеличивает зазор. Иначе ползунок
    // управлял бы только зазором и при максимуме островов становилось бы меньше.
    const islandCountScale = 0.7 + 0.65 * islandFragment;
    const islandGap = 0.18 + 0.35 * islandFragment;
    const islandSkip = 0.2 - 0.08 * islandFragment;
    const islandSize = (wt.islandSize || 1) * (1.12 - 0.28 * islandFragment);
    const nucleusNear = (x, y) => {
      let best = nuclei[0];
      let bd = Infinity;
      for (const n of nuclei) {
        const d = Math.hypot(n.x - x, n.y - y);
        if (d < bd) {
          bd = d;
          best = n;
        }
      }
      return best;
    };
    const boundaryAt = (poly, t) => {
      const pts = poly.points;
      const n = pts.length - 1;
      const f = clamp(t, 0, 1) * n;
      const i = Math.min(n - 1, Math.floor(f));
      const u = f - i;
      const ax = pts[i][0];
      const ay = pts[i][1];
      const bx = pts[i + 1][0];
      const by = pts[i + 1][1];
      const dx = bx - ax;
      const dy = by - ay;
      const len = Math.hypot(dx, dy) || 1;
      return { x: ax + dx * u, y: ay + dy * u, mx: ax + dx / 2, my: ay + dy / 2, ux: dx / len, uy: dy / len };
    };
    for (let i = 0; i < plates.length; i++) {
      for (let j = i + 1; j < plates.length; j++) {
        const A = plates[i];
        const B = plates[j];
        const edge = PlateGeom.sharedEdge(cells[i], cells[j]);
        if (!edge) continue;
        const conv = PlateGeom.convergence(A, B) * (legacy ? -1 : 1);
        const segment = p => PlateGeom.segment(A, B, i, j, localCrust ? p.mx : p.x, localCrust ? p.my : p.y,
          p.ux, p.uy, seed, version, crust);

        // линия центров: от A к B, единичная
        const dxc = B.cx - A.cx;
        const dyc = B.cy - A.cy;
        const dcl = Math.hypot(dxc, dyc) || 1;
        const nx = dxc / dcl;
        const ny = dyc / dcl;
        // вдоль общего ребра: ровно по видимой границе
        const boundary = PlateGeom.boundary(edge, seed, minDim * 0.03) ||
          { points: [[edge.x1, edge.y1], [edge.x2, edge.y2]] };
        const runs = [];
        if (localCrust) {
          for (let k = 1; k < boundary.points.length; k++) {
            const a = boundary.points[k - 1], b = boundary.points[k];
            const p = boundaryAt(boundary, (k - 0.5) / (boundary.points.length - 1));
            const { crustA, crustB } = segment(p);
            let run = runs[runs.length - 1];
            if (!run || run.crustA !== crustA || run.crustB !== crustB) {
              run = { points: [a], len: 0, crustA, crustB };
              runs.push(run);
            }
            run.points.push(b);
            run.len += Math.hypot(b[0] - a[0], b[1] - a[1]);
          }
        } else {
          runs.push({ points: boundary.points, len: edge.len, crustA: A.continental, crustB: B.continental });
        }
        for (const curve of runs) {
          const { crustA, crustB } = curve;
          const halfLen = Math.min(curve.len * 0.5, minDim * 0.24);
          let minNormal = conv, maxNormal = conv;
          if (!legacy) {
            minNormal = Infinity;
            maxNormal = -Infinity;
            for (let k = 1; k < curve.points.length; k++) {
              const v = segment(boundaryAt(curve, (k - 0.5) / (curve.points.length - 1))).deformation;
              minNormal = Math.min(minNormal, v);
              maxNormal = Math.max(maxNormal, v);
            }
          }
          if (!keepSeparate && minNormal < -0.12 && crustA && crustB) {
            // расхождение континентальных плит: рифт превращается в пролив.
            // Ведём его по изрезанной границе, а не по одной прямой капсуле.
            const r = minDim * 0.016;
            const halfT = clamp((halfLen * 0.92) / curve.len, 0.04, 0.48);
            const steps = Math.max(1, curve.points.length - 1);
            let riftSegs = 0;
            for (let s = 0; s < steps; s++) {
              const t0 = 0.5 - halfT + (2 * halfT * s) / steps;
              const t1 = 0.5 - halfT + (2 * halfT * (s + 1)) / steps;
              const mid = boundaryAt(curve, (t0 + t1) / 2);
              const convLocal = segment(mid).deformation;
              // На изрезанной границе часть сегментов может уже не расходиться:
              // режем только те, где локальное движение действительно растягивает.
              if (convLocal > -0.05) continue;
              const p0 = boundaryAt(curve, t0);
              const p1 = boundaryAt(curve, t1);
              addBay(p0.x, p0.y, p1.x, p1.y, r);
              riftSegs++;
            }
            if (riftSegs) bounds.rifts++;
          }
          if (localCrust && !keepSeparate && crustA && crustB && maxNormal > 0.18) {
            let joined = false;
            for (let k = 1; k < curve.points.length; k++) {
              const p = boundaryAt(curve, (k - 0.5) / (curve.points.length - 1));
              const local = segment(p);
              if (local.normal <= 0.18 || local.motion !== 'converge') continue;
              const a = curve.points[k - 1], b = curve.points[k];
              addCapsule(a[0], a[1], b[0], b[1], minDim * 0.012);
              joined = true;
            }
            if (joined) bounds.collisions++;
          } else if (!localCrust && !keepSeparate && conv > 0.18 && crustA && crustB) {
            // коллизия двух континентальных плит: море между ними закрывается,
            // и материки сшиваются узким швом. Это не острова, поэтому галочка
            // «Острова» его не выключает — это суша, поднятая столкновением.
            const na = nucleusNear(A.cx, A.cy);
            const nb = nucleusNear(B.cx, B.cy);
            const reach = na && nb ? Math.hypot(nb.x - na.x, nb.y - na.y) : Infinity;
            if (na && nb && na !== nb && reach < minDim * 0.55) {
              const r = minDim * (0.01 + 0.008 * Math.min(1, conv));
              const seamAng = Math.atan2(nb.y - na.y, nb.x - na.x) + Math.PI / 2;
              const px = Math.cos(seamAng);
              const py = Math.sin(seamAng);
              const nodes = 4;
              let sx = na.x;
              let sy = na.y;
              for (let k = 1; k <= nodes; k++) {
                const t = k / nodes;
                // шов не по линейке: он виляет, но кончается точно на ядре
                const wig = k === nodes ? 0 : (rng() - 0.5) * r * 2.2;
                const qx = na.x + (nb.x - na.x) * t + px * wig;
                const qy = na.y + (nb.y - na.y) * t + py * wig;
                const rr = r * (0.55 + 0.45 * Math.sin(Math.PI * t));
                addCapsule(sx, sy, qx, qy, rr, rr);
                sx = qx;
                sy = qy;
              }
              bounds.collisions++;
            }
          }
          if (islandDensity >= 0.02 && maxNormal > 0.18 && crustA !== crustB) {
            // Дуга островов на нависающей плите. Пояс идёт
            // по изрезанной границе и выгнут к океану; размеры — тяжёлый хвост.
            const arcPlate = legacy ? (crustA ? B : A) : (crustA ? A : B);
            const count = clamp(Math.round((5 + 7 * islandDensity) * islandCountScale), 4, 18);
            const mainK = (rng() * count) | 0;
            const span = clamp((1.35 * halfLen) / curve.len, 0.15, 0.9);
            const startT = 0.5 - span / 2;
            let arcPlaced = 0;
            for (let k = 0; k < count; k++) {
              const f = count > 1 ? k / (count - 1) : 0.5;
              const p = boundaryAt(curve, startT + span * f);
              const local = segment(p);
              const convLocal = local.normal;
              // Дуга ставится только там, где сегмент действительно сходится:
              // на изрезанной границе соседний сегмент может уже расходиться.
              if (convLocal < 0.08 || (localCrust && local.upper === null)) continue;
              const strength = clamp(convLocal / 0.5, 0.5, 1.2);
              const dxo = arcPlate.cx - p.x;
              const dyo = arcPlate.cy - p.y;
              const olen = Math.hypot(dxo, dyo) || 1;
              const side = local.upper === i ? -1 : 1;
              const dirX = legacy ? dxo / olen : local.nx * side;
              const dirY = legacy ? dyo / olen : local.ny * side;
              const bow = Math.sin(Math.PI * f) * minDim * (0.014 + rng() * 0.016);
              const offset = minDim * (0.03 + 0.02 * Math.min(1, convLocal));
              const px = p.x + dirX * (offset + bow) + (rng() - 0.5) * minDim * 0.015;
              const py = p.y + dirY * (offset + bow) + (rng() - 0.5) * minDim * 0.015;
              let r = minDim * (0.005 + Math.pow(rng(), 2.0 + 2.2 * islandFragment) * 0.032)
                * (1 - Math.abs(f - 0.5) * 0.7) * islandSize * (0.75 + 0.25 * strength);
              if (k === mainK) r = Math.max(r, minDim * 0.016 * islandSize);
              if (r < 0.7) continue;
              if (rng() < islandSkip) continue;
              const sats = r > minDim * 0.009 && rng() < 0.12 + 0.18 * (1 - islandFragment) ? 1 : 0;
              if (tryArcIsland(local.upper, px, py, r, Math.atan2(p.uy, p.ux), sats)) arcPlaced++;
            }
            if (arcPlaced) bounds.arcs++;
          }
          if (islandDensity >= 0.02 && maxNormal > 0.18 && !crustA && !crustB) {
            // сближение двух океанических плит: цепочка вдоль шва, тоже
            // по изрезанной границе и с разными размерами
            const count = clamp(Math.round((4 + 6 * islandDensity) * islandCountScale), 3, 16);
            const mainK = (rng() * count) | 0;
            const side = rng() < 0.5 ? 1 : -1;
            const span = clamp((1.3 * halfLen) / curve.len, 0.15, 0.9);
            const startT = 0.5 - span / 2;
            let arcPlaced = 0;
            for (let k = 0; k < count; k++) {
              const f = count > 1 ? k / (count - 1) : 0.5;
              const p = boundaryAt(curve, startT + span * f);
              const local = segment(p);
              const convLocal = local.normal;
              if (convLocal < 0.08 || (localCrust && local.upper === null)) continue;
              const bow = Math.sin(Math.PI * f) * minDim * (0.008 + rng() * 0.012) * side;
              const offset = legacy ? bow : (local.upper === i ? -1 : 1) * (Math.abs(bow) + minDim * 0.012);
              const px = p.x + (legacy ? nx : local.nx) * offset + (rng() - 0.5) * minDim * 0.02;
              const py = p.y + (legacy ? ny : local.ny) * offset + (rng() - 0.5) * minDim * 0.02;
              let r = minDim * (0.004 + Math.pow(rng(), 1.9 + 2.0 * islandFragment) * 0.022)
                * (1 - Math.abs(f - 0.5) * 0.6) * islandSize * (0.8 + 0.2 * clamp(convLocal / 0.5, 0.5, 1.2));
              if (k === mainK) r = Math.max(r, minDim * 0.013 * islandSize);
              if (r < 0.7) continue;
              if (rng() < islandSkip * 0.8) continue;
              const sats = r > minDim * 0.009 && rng() < 0.2 ? 1 : 0;
              if (tryArcIsland(local.upper, px, py, r, Math.atan2(p.uy, p.ux), sats)) arcPlaced++;
            }
            if (arcPlaced) bounds.arcs++;
          }
          if (islandDensity >= 0.02 && minNormal < -0.12 && !crustA && !crustB) {
            // расхождение океанических плит: срединный хребет, редкие островки
            const count = clamp(Math.round((2 + 4 * islandDensity) * islandCountScale), 2, 10);
            const span = clamp((1.2 * halfLen) / curve.len, 0.15, 0.9);
            let ridgePlaced = 0;
            for (let k = 0; k < count; k++) {
              const f = 0.5 + (rng() - 0.5) * span;
              const p = boundaryAt(curve, f);
              const convLocal = segment(p).deformation;
              if (convLocal > -0.04) continue;
              const px = p.x + (rng() - 0.5) * minDim * 0.02;
              const py = p.y + (rng() - 0.5) * minDim * 0.02;
              const r = minDim * (0.003 + Math.pow(rng(), 2.0 + 1.5 * islandFragment) * 0.012) * islandSize;
              if (r < 0.7) continue;
              if (rng() < islandSkip) continue;
              if (tryIsland(px, py, r, Math.atan2(p.uy, p.ux), 0, islandGap)) ridgePlaced++;
            }
            if (ridgePlaced) bounds.ridges++;
          }
        }
      }
    }

    if (!localCrust) buildMainlands();

    // 2.3. острова: немного случайных + цепочки от горячих точек
    for (const hs of hotspots) hs.centers = [];
    if (!islandWorld || islandAmount > 0) {
      const lone = clamp(Math.round((4 + 6 * islandDensity) * islandCountScale), 3, 16);
      const capsulesNearMain = (px, py, margin) => {
        for (const c of caps) {
          if (c.island) continue;
          const dx = c.x2 - c.x1;
          const dy = c.y2 - c.y1;
          const l2 = dx * dx + dy * dy || 1;
          const t = clamp(((px - c.x1) * dx + (py - c.y1) * dy) / l2, 0, 1);
          const d = Math.hypot(px - (c.x1 + dx * t), py - (c.y1 + dy * t));
          if (d < Math.max(c.r1, c.r2) + margin) return true;
        }
        return false;
      };

      for (let k = 0; k < lone; k++) {
        for (let attempt = 0; attempt < 40; attempt++) {
          const px = w * (0.04 + rng() * 0.92);
          const py = h * (0.05 + rng() * 0.9);
          if (capsulesNearMain(px, py, minDim * 0.025)) continue;
          const r = minDim * (0.003 + Math.pow(rng(), 2.2 + 1.5 * islandFragment) * 0.026) * islandSize;
          if (r < 0.7) break;
          const sat = r > minDim * 0.008 && rng() < 0.1 + 0.2 * (1 - islandFragment) ? 1 : 0;
          if (tryIsland(px, py, r, rng() * Math.PI * 2, sat, islandGap * 0.8)) break;
        }
      }

      // Горячая точка: цепочка островов тянется по движению плиты, слегка
      // изгибаясь, и мельчает — чем дальше от точки, тем старше остров.
      for (const hs of hotspots) {
        // При ручном изгибе ближайшее ядро может оказаться за границей.
        // Для прежних раскладок сохраняем выбор по расстоянию.
        const owner = version >= 6 && (hs.source || crust.boundaryOverrides)
          ? cells.findIndex((_, i) => onUpperPlate(i, hs.x, hs.y)) : -1;
        let host = plates[owner] || plates[0];
        if (owner < 0) for (const p of plates) {
          if (Math.hypot(p.cx - hs.x, p.cy - hs.y) < Math.hypot(host.cx - hs.x, host.cy - hs.y)) host = p;
        }
        let vx = host.vx;
        let vy = host.vy;
        const speed = Math.hypot(vx, vy);
        if (speed < 0.05) {
          const a = rng() * Math.PI * 2;
          vx = Math.cos(a);
          vy = Math.sin(a);
        } else {
          vx /= speed;
          vy /= speed;
        }
        let ang = Math.atan2(vy, vx);
        hs.host = plates.indexOf(host);
        hs.heading = ang;
        let px = hs.x;
        let py = hs.y;
        const count = clamp(Math.round((3 + 5 * islandDensity) * islandCountScale), 3, 14);
        const step = minDim * (0.035 + rng() * 0.025) * hs.strength;
        const baseR = minDim * (0.007 + Math.pow(rng(), 2) * 0.016) * hs.strength * islandSize;
        for (let k = 0; k < count; k++) {
          ang += (rng() - 0.5) * 0.28;
          px += Math.cos(ang) * step * (0.7 + rng() * 0.6);
          py += Math.sin(ang) * step * (0.7 + rng() * 0.6);
          if (px < 0 || py < 0 || px >= w || py >= h) continue;
          const center = { x: px, y: py };
          hs.centers.push(center);
          let r = baseR * Math.max(0.12, 1 - 0.13 * k) * (0.35 + Math.pow(rng(), 1.6 + 1.2 * islandFragment) * 1.1);
          if (k === 0) r = Math.max(r, baseR * 1.2);
          if (r < 0.8) continue;
          if (rng() < islandSkip) continue;
          const sat = r > minDim * 0.008 && rng() < 0.1 + 0.2 * (1 - islandFragment) ? 1 : 0;
          const first = caps.length;
          if (tryIsland(center.x, center.y, r, ang, sat, islandGap)) {
            center.shapes = caps.slice(first);
          }
        }
      }
    }

    // Бюджет островов. Раньше острова входили в общую бисекцию ширины и
    // раздувались вместе с материками. Теперь площадь островов ограничена
    // долей суши, а материки добирают остаток: ползунок «Острова» добавляет
    // острова, а не увеличивает каждый из них.
    const islandBudget = landShare * N * islandShare;
    const islandArea = () => {
      let sum = 0;
      for (const c of caps) {
        if (!c.island) continue;
        const len = Math.hypot(c.x2 - c.x1, c.y2 - c.y1);
        sum += Math.PI * c.r1 * c.r2 + (c.r1 + c.r2) * len;
      }
      return sum;
    };
    let islandNominalArea = islandArea();
    // Если дуги и цепи дали меньше бюджета, досыпаем острова в открытом
    // океане, подальше от ядер материков. Так бюджет — цель, а не только
    // потолок, и острова не раздуваются вместе с долей суши.
    if (islandBudget > 0) {
      let added = 0;
      const maxAttempts = islandWorld ? 2500 : 900;
      const maxAdded = islandWorld ? 240 : 60;
      for (let t = 0; t < maxAttempts && islandNominalArea < islandBudget * 0.9 && added < maxAdded; t++) {
        const px = w * 0.04 + rng() * w * 0.92;
        const py = h * 0.05 + rng() * h * 0.9;
        let ok = true;
        for (const n of nuclei) {
          if (Math.hypot(n.x - px, n.y - py) < R0 * (islandWorld ? 1 : 1.35)) {
            ok = false;
            break;
          }
        }
        if (!ok) continue;
        const u = rng();
        const r = islandWorld
          ? minDim * (0.009 + u * 0.017) * islandSize
          : minDim * (0.005 + Math.pow(u, 2.0) * 0.018) * islandSize;
        if (r < 0.8) continue;
        if (!tryIsland(px, py, r, rng() * Math.PI * 2, 0, islandGap)) continue;
        added++;
        islandNominalArea = islandArea();
      }
    }
    const islandScale = islandNominalArea > 1
      ? clamp(Math.sqrt(islandBudget / islandNominalArea), 0.2, 1)
      : 1;
    for (const hs of hotspots) {
      for (const center of hs.centers) {
        if (!center.shapes) continue;
        center.shapes = center.shapes.map(c => ({
          x1: c.x1, y1: c.y1, x2: c.x1 + (c.x2 - c.x1) * islandScale,
          y2: c.y1 + (c.y2 - c.y1) * islandScale,
          r1: Math.max(0.6, c.r1 * islandScale), r2: Math.max(0.6, c.r2 * islandScale)
        }));
      }
    }

    report('Скелет материков', 0.25);
    yield hotspots;

    // ------------------------------------------------- 3. поле суши
    // Значение поля — расстояние внутри суши в пикселях (0 на берегу).
    // fieldR хранит радиус «выигравшей» капсулы: по нему масштабируется
    // шероховатость, чтобы маленькие острова не разваливались.
    // ------------------------------------------------------- 2.5. шероховатость
    // Дальше поле суши остаётся полем расстояний до капсул; берег получает
    // смещение по нормали уже после растеризации (addCoastRoughness). Так
    // выпуклая капсула превращается в мысы, бухты и мелкие заливы.

    const newField = (cw, ch) => {
      const f = new Float32Array(cw * ch);
      f.fill(-1e9);
      return f;
    };

    const rasterize = (field, fieldR, cw, ch, stride, scale, withBays, isleScale) => {
      let maxR = 0;
      for (let ci = 0; ci < caps.length; ci++) {
        const c = caps[ci];
        const s = c.island ? isleScale : scale;
        const r1 = Math.max(0.6, c.r1 * s);
        const r2 = Math.max(0.6, c.r2 * s);
        // Капсула масштабируется целиком — и радиус, и длина ствола, вокруг
        // своего начала. Иначе бисекция доли суши меняет только толщину:
        // при масштабе 0.7 материк становится длинной тонкой змеёй, стволы
        // соседей перехлёстываются, и «материков в скоплении» не видно.
        const ax = c.x1;
        const ay = c.y1;
        const bx = c.x1 + (c.x2 - c.x1) * s;
        const by = c.y1 + (c.y2 - c.y1) * s;
        const rmax = Math.max(r1, r2);
        if (rmax > maxR) maxR = rmax;
        // Запас обязан накрывать всю полосу шероховатости. Раньше он был
        // 0.95r + 12, а полоса — 1.05r: рамка обрезала собственное поле
        // капсулы ещё внутри полосы, и на её краю шероховатость давала
        // отвесную стену (прямые «каналы» и квадратные бухты).
        const marginPx = Math.max(26, rmax * 1.12 + 16);
        const x0 = Math.max(0, Math.floor((Math.min(ax, bx) - rmax - marginPx) / stride));
        const x1 = Math.min(cw - 1, Math.ceil((Math.max(ax, bx) + rmax + marginPx) / stride));
        const y0 = Math.max(0, Math.floor((Math.min(ay, by) - rmax - marginPx) / stride));
        const y1 = Math.min(ch - 1, Math.ceil((Math.max(ay, by) + rmax + marginPx) / stride));
        const dx = bx - ax;
        const dy = by - ay;
        const l2 = dx * dx + dy * dy;

        for (let gy = y0; gy <= y1; gy++) {
          const py = gy * stride;
          const row = gy * cw;
          for (let gx = x0; gx <= x1; gx++) {
            const px = gx * stride;
            let t = l2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
            t = t < 0 ? 0 : t > 1 ? 1 : t;
            const qx = ax + dx * t;
            const qy = ay + dy * t;
            const ddx = px - qx;
            const ddy = py - qy;
            const rr = r1 + (r2 - r1) * t;
            const v = rr - Math.sqrt(ddx * ddx + ddy * ddy);
            const idx = row + gx;
            if (v > field[idx]) {
              field[idx] = v;
              if (fieldR) fieldR[idx] = Math.min(65535, (rr * 4) | 0);
            }
          }
        }
      }

      if (withBays) {
        for (let bi = 0; bi < bays.length; bi++) {
          const b = bays[bi];
          const r = Math.max(0.6, b.r * scale);
          const ax = b.x1;
          const ay = b.y1;
          const bx = b.x1 + (b.x2 - b.x1) * scale;
          const by = b.y1 + (b.y2 - b.y1) * scale;
          const x0 = Math.max(0, Math.floor((Math.min(ax, bx) - r) / stride));
          const x1 = Math.min(cw - 1, Math.ceil((Math.max(ax, bx) + r) / stride));
          const y0 = Math.max(0, Math.floor((Math.min(ay, by) - r) / stride));
          const y1 = Math.min(ch - 1, Math.ceil((Math.max(ay, by) + r) / stride));
          const dx = bx - ax;
          const dy = by - ay;
          const l2 = dx * dx + dy * dy;

          for (let gy = y0; gy <= y1; gy++) {
            const py = gy * stride;
            const row = gy * cw;
            for (let gx = x0; gx <= x1; gx++) {
              const idx = row + gx;
              if (field[idx] < -r) continue;
              const px = gx * stride;
              let t = l2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
              t = t < 0 ? 0 : t > 1 ? 1 : t;
              const ddx = px - (ax + dx * t);
              const ddy = py - (ay + dy * t);
              const v = r - Math.sqrt(ddx * ddx + ddy * ddy);
              if (v > 0) field[idx] -= v * 1.6;
            }
          }
        }
      }

      // Непрерывность поля у берега. Островная капсула обрисовывается своей
      // рамкой, а за рамкой её (пусть и отрицательное) значение теряется.
      // Тогда «победитель» — а с ним локальный радиус и полоса шероховатости —
      // прыгает на краю рамки, и шероховатость превращает прыжок в отвесную
      // стену: прямые каналы, квадратные бухты и «озёра». Досчитываем острова
      // в расширенной рамке, но только в полосе у берега (где поле ещё
      // отрицательное): глубокая вода и суша не меняются, поэтому проход
      // дешёвый.
      {
        // Полоса не уже 500 px: на малых листах артефакт того же размера.
        // Сверху ограничена, иначе на огромном мире проход по каждой островной
        // капсуле становится квадратичным по площади листа.
        const extra = Math.min(maxR, Math.min(2000, Math.max(500, Math.min(cw, ch) * stride * 0.14))) * 1.15 + 16;
        for (let ci = 0; ci < caps.length; ci++) {
          const c = caps[ci];
          if (!c.island) continue;
          const r1 = Math.max(0.6, c.r1 * isleScale);
          const r2 = Math.max(0.6, c.r2 * isleScale);
          const ax = c.x1;
          const ay = c.y1;
          const bx = c.x1 + (c.x2 - c.x1) * isleScale;
          const by = c.y1 + (c.y2 - c.y1) * isleScale;
          const rmax = Math.max(r1, r2);
          const x0 = Math.max(0, Math.floor((Math.min(ax, bx) - rmax - extra) / stride));
          const x1 = Math.min(cw - 1, Math.ceil((Math.max(ax, bx) + rmax + extra) / stride));
          const y0 = Math.max(0, Math.floor((Math.min(ay, by) - rmax - extra) / stride));
          const y1 = Math.min(ch - 1, Math.ceil((Math.max(ay, by) + rmax + extra) / stride));
          const dx = bx - ax;
          const dy = by - ay;
          const l2 = dx * dx + dy * dy;

          for (let gy = y0; gy <= y1; gy++) {
            const py = gy * stride;
            const row = gy * cw;
            for (let gx = x0; gx <= x1; gx++) {
              const idx = row + gx;
              if (field[idx] >= 0 || field[idx] < -extra) continue;
              const px = gx * stride;
              let t = l2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
              t = t < 0 ? 0 : t > 1 ? 1 : t;
              const rr = r1 + (r2 - r1) * t;
              const lim = rr - field[idx];
              if (lim <= 0) continue;
              const ddx = px - (ax + dx * t);
              const ddy = py - (ay + dy * t);
              const d2 = ddx * ddx + ddy * ddy;
              if (d2 >= lim * lim) continue;
              const nv = rr - Math.sqrt(d2);
              // Проход только уточняет отрицательное поле. Если он поднимет
              // пиксель выше нуля, на краю обработанной рамки появится тонкое
              // кольцо «суши» вокруг воды — новый квадратный артефакт.
              if (nv >= 0) continue;
              field[idx] = nv;
              if (fieldR) fieldR[idx] = Math.min(65535, (rr * 4) | 0);
            }
          }
        }
      }
    };

    // бисекция масштаба ширины: доля суши задаётся площадью, а не порогом.
    // Шероховатость берега считаем и здесь: она отъедает и добавляет площадь,
    // и без неё итоговая доля суши уезжает от ползунка.
    report('Баланс суши', 0.3);
    const roughness = 0.5 + 0.9 * coastComplexity;
    const areaStride = Math.max(3, Math.round(minDim / 100));
    const acw = Math.ceil(w / areaStride);
    const ach = Math.ceil(h / areaStride);
    const areaField = newField(acw, ach);
    const areaR = new Uint16Array(acw * ach);
    let lo = 0.3;
    let hi = 6.0;
    let scaleK = 1;
    for (let iter = 0; iter < 11; iter++) {
      const mid = (lo + hi) / 2;
      areaField.fill(-1e9);
      areaR.fill(0);
      rasterize(areaField, areaR, acw, ach, areaStride, mid, true, islandScale);
      addCoastRoughness(areaField, areaR, acw, ach, areaStride, seed, roughness, minDim);
      let land = 0;
      for (let i = 0; i < areaField.length; i++) if (areaField[i] > 0) land++;
      const share = land / areaField.length;
      if (share > landShare) hi = mid;
      else lo = mid;
      scaleK = mid;
    }
    yield;

    // ------------------------------------------------- 4. маска, высоты, реки
    report('Береговые линии', 0.4);
    const field = newField(w, h);
    // радиусы капсул храним в Uint16 (шаг 1/4 px): экономит память на больших картах
    let fieldR = new Uint16Array(N);
    rasterize(field, fieldR, w, h, 1, scaleK, true, islandScale);
    addCoastRoughness(field, fieldR, w, h, 1, seed, roughness, minDim);
    // радиусы нужны были только для шероховатости; на 24 Мп это 48 МБ,
    // которые иначе висят до конца генерации
    fieldR = null;

    const mask = new Uint8Array(N);
    let maxField = 1;
    for (let i = 0; i < N; i++) if (field[i] > maxField) maxField = field[i];

    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        const i = row + x;
        let v = field[i];

        // края листа — океан
        const ex = Math.min(x, w - 1 - x) / (w * 0.02);
        const ey = Math.min(y, h - 1 - y) / (h * 0.02);
        const edge = smooth(Math.min(1, Math.min(ex, ey)));
        v -= (1 - edge) * minDim * 0.05;

        if (v > 0) {
          mask[i] = 255;
          // переиспользуем буфер поля под высоты: второй массив на 24 Мп — это +96 МБ
          field[i] = clamp(v / maxField, 0.004, 1);
        } else {
          field[i] = -1;
        }
      }
      if ((y & 127) === 0) {
        report('Береговые линии', 0.4 + (y / h) * 0.25);
        yield;
      }
    }

    // дальше высоты живут в том же буфере, что и поле
    const height = field;

    // чистка маски: убираем одиночные пиксели и дырки-«иголки», которые
    // оставляет пиксельная шероховатость
    {
      const src = mask.slice();
      for (let y = 1; y < h - 1; y++) {
        const row = y * w;
        for (let x = 1; x < w - 1; x++) {
          const i = row + x;
          const land = src[i] > 127;
          let landN = 0;
          for (let dy = -1; dy <= 1; dy++) {
            const yy = row + dy * w;
            for (let dx = -1; dx <= 1; dx++) {
              if (dx === 0 && dy === 0) continue;
              if (src[yy + x + dx] > 127) landN++;
            }
          }
          if (land && landN <= 1) mask[i] = 0;
          else if (!land && landN >= 7) mask[i] = 255;
        }
      }
      for (let i = 0; i < N; i++) {
        if (mask[i] > 127 && height[i] <= 0) height[i] = 0.01;
        else if (mask[i] <= 127) height[i] = -1;
      }
    }

    // убираем мелкие острова-«крошки»: они читаются как шум, а не как география.
    // Обходятся без массива меток и массива-стека на всю карту (это были два
    // Int32 по 4 байта на пиксель): метка посещения — байт, стек растёт по мере
    // надобности, а пиксели маленькой компоненты складываются в буфер размером
    // с порог. Для большой компоненты список не нужен — её всё равно не трогаем.
    {
      const minPixels = Math.max(8, Math.round(N / 90000));
      const visited = new Uint8Array(N);
      const cells = new Int32Array(minPixels + 1);
      let stack = new Int32Array(4096);
      let sp = 0;
      for (let i = 0; i < N; i++) {
        if (mask[i] <= 127 || visited[i]) continue;
        let count = 0;
        let small = true;
        sp = 0;
        stack[sp++] = i;
        visited[i] = 1;
        while (sp > 0) {
          const c = stack[--sp];
          if (small) {
            if (count < minPixels) cells[count] = c;
            count++;
            // ровно порог — уже не «крошка»: условие должно совпадать с прежним
            // «size < minPixels», иначе острова ровно в порог исчезают
            if (count >= minPixels) small = false;
          }
          const x = c % w;
          const y = (c / w) | 0;
          if (x > 0 && mask[c - 1] > 127 && !visited[c - 1]) {
            visited[c - 1] = 1;
            if (sp === stack.length) {
              const grown = new Int32Array(stack.length * 2);
              grown.set(stack);
              stack = grown;
            }
            stack[sp++] = c - 1;
          }
          if (x < w - 1 && mask[c + 1] > 127 && !visited[c + 1]) {
            visited[c + 1] = 1;
            if (sp === stack.length) {
              const grown = new Int32Array(stack.length * 2);
              grown.set(stack);
              stack = grown;
            }
            stack[sp++] = c + 1;
          }
          if (y > 0 && mask[c - w] > 127 && !visited[c - w]) {
            visited[c - w] = 1;
            if (sp === stack.length) {
              const grown = new Int32Array(stack.length * 2);
              grown.set(stack);
              stack = grown;
            }
            stack[sp++] = c - w;
          }
          if (y < h - 1 && mask[c + w] > 127 && !visited[c + w]) {
            visited[c + w] = 1;
            if (sp === stack.length) {
              const grown = new Int32Array(stack.length * 2);
              grown.set(stack);
              stack = grown;
            }
            stack[sp++] = c + w;
          }
        }
        if (small) {
          for (let k = 0; k < count; k++) {
            mask[cells[k]] = 0;
            height[cells[k]] = -1;
          }
        }
      }
    }

    // Рельеф для стока: купол от берега к центру материка + слабый крупный шум,
    // чтобы реки не расходились идеальными лучами
    report('Рельеф', 0.68);
    for (let i = 0; i < N; i++) {
      if (height[i] <= 0) continue;
      const x = i % w;
      const y = (i / w) | 0;
      const macro = fbm2(x * 0.0045, y * 0.0045, seed + 83);
      height[i] = clamp(height[i] * 0.88 + macro * 0.12, 0.004, 1);
    }

    // Подсветку рельефа не считаем: суша рисуется ровным цветом палитры — так же,
    // как мазок кистью, иначе на стыке виден шов. Массив держим ровным для
    // совместимости формата и будущего рельефа.
    const shade = new Uint8Array(N).fill(128);

    // ------------------------------------------------- 5. реки и озёра
    report('Реки', 0.8);
    const river = new Uint8Array(N);
    if (riverDensity > 0.02) {
      const flux = new Float32Array(N);
      // Направление стока храним смещением к соседу, а не абсолютным индексом:
      // смещение влезает в Int16, и на 24 Мп это экономит 48 МБ. 0 — сток не
      // найден (смещение к соседу нулём быть не может).
      const DirArr = w <= 32000 ? Int16Array : Int32Array;
      const dir = new DirArr(N);
      const rain = 0.55 + 0.9 * riverDensity;
      const hFlow = new Float32Array(N);

      for (let i = 0; i < N; i++) {
        if (height[i] <= 0) {
          hFlow[i] = -1;
          continue;
        }
        const x = i % w;
        const y = (i / w) | 0;
        hFlow[i] = height[i] + 0.014 * (noise2(x * 0.055, y * 0.055, seed + 97) - 0.5);
      }

      for (let y = 0; y < h; y++) {
        const row = y * w;
        for (let x = 0; x < w; x++) {
          const i = row + x;
          if (height[i] <= 0) continue;
          flux[i] = rain * (0.7 + 0.6 * noise2(x * 0.01, y * 0.01, seed + 71));
          let bestDir = -1;
          let bestH = hFlow[i];
          for (let dy = -1; dy <= 1; dy++) {
            const yy = y + dy;
            if (yy < 0 || yy >= h) continue;
            for (let dx = -1; dx <= 1; dx++) {
              if (dx === 0 && dy === 0) continue;
              const xx = x + dx;
              if (xx < 0 || xx >= w) continue;
              const j = yy * w + xx;
              const hh = height[j] <= 0 ? -0.001 : hFlow[j];
              if (hh < bestH) {
                bestH = hh;
                bestDir = j;
              }
            }
          }
          dir[i] = bestDir < 0 ? 0 : bestDir - i;
        }
      }

      const BUCKETS = 512;
      const bucketOf = (i) => clamp((hFlow[i] * BUCKETS) | 0, 0, BUCKETS - 1);
      const counts = new Int32Array(BUCKETS);
      for (let i = 0; i < N; i++) if (height[i] > 0) counts[bucketOf(i)]++;
      const starts = new Int32Array(BUCKETS);
      for (let b = 1; b < BUCKETS; b++) starts[b] = starts[b - 1] + counts[b - 1];
      const order = new Int32Array(starts[BUCKETS - 1] + counts[BUCKETS - 1]);
      const cursor = starts.slice();
      for (let i = 0; i < N; i++) {
        if (height[i] <= 0) continue;
        order[cursor[bucketOf(i)]++] = i;
      }

      const visited = new Uint8Array(N);
      const lakeThreshold = N * 0.004 * (0.4 + riverDensity);
      for (let k = order.length - 1; k >= 0; k--) {
        const i = order[k];
        const off = dir[i];
        const target = off === 0 ? -1 : i + off;
        if (target >= 0 && visited[i] === 0) {
          flux[target] += flux[i];
        } else if (target < 0 && flux[i] > lakeThreshold && visited[i] === 0) {
          const level = height[i] + 0.05;
          const stack = [i];
          const cells = [];
          visited[i] = 1;
          while (stack.length && cells.length < 3000) {
            const c = stack.pop();
            cells.push(c);
            const cx = c % w;
            const cy = (c / w) | 0;
            for (let dy = -1; dy <= 1; dy++) {
              const yy = cy + dy;
              if (yy < 0 || yy >= h) continue;
              for (let dx = -1; dx <= 1; dx++) {
                const xx = cx + dx;
                if (xx < 0 || xx >= w || (dx === 0 && dy === 0)) continue;
                const j = yy * w + xx;
                if (visited[j] || height[j] <= 0 || dir[j] === 0 || j + dir[j] !== c) continue;
                if (height[j] > level) continue;
                visited[j] = 1;
                stack.push(j);
              }
            }
          }
          for (const c of cells) {
            mask[c] = 0;
            height[c] = -1;
            flux[c] = 0;
          }
        }
      }

      const riverThr = Math.max(60, N * 0.0005);
      const tmpRiver = new Uint8Array(N);
      for (let i = 0; i < N; i++) {
        if (height[i] <= 0) continue;
        const f = flux[i];
        if (f <= riverThr) continue;
        const t = clamp(Math.log2(f / riverThr) / 4.2, 0, 1);
        tmpRiver[i] = Math.round(170 + t * 85);
      }
      for (let y = 0; y < h; y++) {
        const row = y * w;
        for (let x = 0; x < w; x++) {
          const i = row + x;
          const v = tmpRiver[i];
          if (v < 170) continue;
          for (let dy = -1; dy <= 1; dy++) {
            const yy = y + dy;
            if (yy < 0 || yy >= h) continue;
            for (let dx = -1; dx <= 1; dx++) {
              const xx = x + dx;
              if (xx < 0 || xx >= w || (dx === 0 && dy === 0)) continue;
              const j = yy * w + xx;
              if (height[j] <= 0) continue;
              if (tmpRiver[j] < v - 45) tmpRiver[j] = v - 45;
            }
          }
        }
      }
      river.set(tmpRiver);
    }

    report('Готово', 1);

    let landPixels = 0;
    for (let i = 0; i < N; i++) if (mask[i] > 127) landPixels++;

    return {
      w,
      h,
      seed,
      params: {
        landShare,
        worldType: usesTotal && customType ? opts.worldType : typeKey,
        clusters: clusterCount,
        continents: continentCount,
        ...(usesTotal ? {
          continentsMode: 'total',
          ...(silhouette ? { silhouette } : {}),
          profile: {
            massDecay: wt.massDecay,
            mainSize: wt.mainSize,
            islandGain: wt.islandGain,
            islandShare: wt.islandShare,
            islandSize: wt.islandSize
          }
        } : {}),
        plates: plateCount,
        islands: islandAmount,
        islandFragment,
        islandElongation,
        tectonics: 1,
        tectonicVersion: version,
        ...(version >= 6 ? { bathymetryVersion: 1 } : {}),
        ...(crust ? { crust } : {}),
        coast: coastComplexity,
        rivers: riverDensity
      },
      mask,
      height,
      shade,
      river,
      tint: null,
      plates: plates.map((p, i) => ({
        id: p.id ?? i,
        x: p.cx,
        y: p.cy,
        vx: p.vx,
        vy: p.vy,
        a: p.ang,
        c: p.continental ? 1 : 0
      })),
      hotspots,
      stats: {
        land: landPixels / N,
        rivers: countRivers(river),
        plates: plates.length,
        continental: plates.filter((p) => p.continental).length,
        hotspots: hotspots.length,
        capsules: caps.length,
        islandCapsules: caps.reduce((n, c) => n + (c.island ? 1 : 0), 0),
        islandSites: islandSites.length,
        ...(arcSites ? { arcSites } : {}),
        islandScale: +islandScale.toFixed(3),
        islandBudget: +islandBudget.toFixed(0),
        islandAreaShare: landPixels ? +((islandNominalArea * islandScale * islandScale) / landPixels).toFixed(3) : 0,
        // Материков ровно столько, сколько ядер: ползунок задаёт
        // общее число на весь мир, а не число в каждом скоплении.
        mainCount: nuclei.length,
        nuclei: nuclei.length,
        continentsByCluster: clusters.map((c) => c.continents),
        bounds,
        scale: +scaleK.toFixed(3)
      }
    };
  }

  function countRivers(river) {
    let c = 0;
    for (let i = 0; i < river.length; i++) if (river[i] > 0) c++;
    return c;
  }

  async function generate(opts, onProgress) {
    const steps = generateSteps(opts, onProgress);
    let step = steps.next();
    while (!step.done) {
      await tick();
      step = steps.next();
    }
    return step.value;
  }
  // Редактору нужна только первая, векторная стадия в масштабе полного листа.
  function planCrust(opts) {
    return generateSteps({ ...opts, tectonicVersion: 6 }).next().value;
  }
  window.AF = window.AF || {};
  // Вторая остановка — готовые островные цепочки до выделения растров мира.
  function planTectonics(opts) {
    const steps = generateSteps({ ...opts, tectonicVersion: 6 });
    const crust = steps.next().value;
    return { crust, hotspots: steps.next().value };
  }
  window.AF.WorldGen = { generate, planCrust, planTectonics };
  window.AF.WorldTypes = WORLD_TYPES;
  window.AF.PlateGeom = PlateGeom;
})();
