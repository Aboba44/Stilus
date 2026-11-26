'use strict';

/**
 * Генератор мира Atlas Forge.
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
      land: 25, clusters: 3, continents: 5,
      massDecay: 0.75, mainSize: 1, islandGain: 1
    },
    archipelago: {
      label: 'Архипелаг',
      hint: 'Много мелких массивов и островов, крупных материков нет.',
      land: 18, clusters: 5, continents: 6,
      massDecay: 0.9, mainSize: 0.7, islandGain: 1.55
    },
    twoContinents: {
      label: 'Два континента',
      hint: 'Два сопоставимых массива суши и океан между ними.',
      land: 30, clusters: 2, continents: 4,
      massDecay: 0.95, mainSize: 1.15, islandGain: 0.9
    },
    supercontinent: {
      label: 'Сверхконтинент',
      hint: 'Одно скопление с крупным ядром: почти вся суша — один массив.',
      land: 42, clusters: 1, continents: 6,
      massDecay: 1, mainSize: 1.45, islandGain: 0.6
    },
    pangaea: {
      label: 'Пангея',
      hint: 'Единый сплошной материк с заливами, внутренними морями и редкими островами.',
      land: 44, clusters: 1, continents: 3,
      massDecay: 1, mainSize: 1.8, islandGain: 0.35
    },
    threeEqual: {
      label: 'Три равных',
      hint: 'Три одинаковых по весу материка — без главного и без мелкоты.',
      land: 28, clusters: 3, continents: 3,
      massDecay: 1, mainSize: 1.1, islandGain: 0.85
    },
    shattered: {
      label: 'Раздробленный',
      hint: 'Много средних материков: ни один не больше остальных.',
      land: 32, clusters: 5, continents: 7,
      massDecay: 1, mainSize: 1, islandGain: 0.8
    },
    ocean: {
      label: 'Мир-океан',
      hint: 'Почти всё — вода: редкие острова, атоллы и мелкие архипелаги.',
      land: 9, clusters: 5, continents: 6,
      massDecay: 1, mainSize: 0.5, islandGain: 2.2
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
   */
  function addCoastRoughness(field, fieldR, cw, ch, stride, seed, strength, span) {
    for (let gy = 0; gy < ch; gy++) {
      const py = gy * stride;
      const row = gy * cw;
      for (let gx = 0; gx < cw; gx++) {
        const i = row + gx;
        const v = field[i];
        if (v < -4096) continue; // дальний океан, поле там -1e9
        const rLocal = fieldR[i] > 0 ? fieldR[i] * 0.25 : 1;
        const band = Math.max(4, rLocal * 1.05);
        if (v <= -band || v >= band) continue;
        // характер берега: на одной карте должны быть и сглаженные
        // осадочные дуги, и рваные скалистые участки
        const px = gx * stride;
        const character = 0.4 + 1.15 * noise2Fn(px / (span * 0.5), py / (span * 0.5), seed + 401);
        field[i] = v + coastOffset(px, py, rLocal, seed, strength * character);
      }
    }
  }

  /**
   * @param {{w:number,h:number,seed:number,landShare?:number,continents?:number,
   *          plates?:number,islands?:number,coast?:number,rivers?:number}} opts
   * @param {(stage:string, ratio:number)=>void} [onProgress]
   */
  async function generate(opts, onProgress) {
    const w = opts.w;
    const h = opts.h;
    const seed = (opts.seed | 0) || 1;
    const landShare = clamp(opts.landShare == null ? 0.3 : opts.landShare, 0.08, 0.7);
    const plateCount = clamp(Math.round(opts.plates == null ? 8 : opts.plates), 3, 24);
    const islandAmount = clamp(opts.islands == null ? 0.5 : opts.islands, 0, 1);
    const coastComplexity = clamp(opts.coast == null ? 0.6 : opts.coast, 0, 1);
    const riverDensity = clamp(opts.rivers == null ? 0.6 : opts.rivers, 0, 1);
    const typeKey = WORLD_TYPES[opts.worldType] ? opts.worldType : 'clusters';
    const wt = WORLD_TYPES[typeKey];

    const N = w * h;
    const { noise2, fbm2 } = window.AF.noise;
    noise2Fn = noise2;
    const rng = mulberry32(seed ^ 0x5f356495);
    const minDim = Math.min(w, h);
    const report = (stage, ratio) => {
      if (onProgress) onProgress(stage, clamp(ratio, 0, 1));
    };

    // --- скопления и материки
    const clusterCount = clamp(Math.round(opts.clusters == null ? 3 : opts.clusters), 1, 5);
    const perCluster = clamp(Math.round(opts.continents == null ? 5 : opts.continents), 1, 8);

    // ---------------------------------------------------------- 1. плиты
    report('Литосферные плиты', 0);
    const plates = [];
    {
      // Ядра плит расставляем «лучшим кандидатом»: из нескольких случайных
      // точек берём самую далёкую от уже стоящих. Сетка давала правильные
      // четырёхугольники; синий шум даёт живые многоугольники.
      const marginX = w * 0.05;
      const marginY = h * 0.05;
      for (let i = 0; i < plateCount; i++) {
        let cx = 0;
        let cy = 0;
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
            continental: p.continental === true || p.c === 1
          };
        }
      }
    }

    // Континентальные плиты: главная — ближе к центру листа, остальные —
    // как можно дальше друг от друга (farthest-point). Материки растут
    // именно на них, поэтому редактор плит будет двигать и материки.
    if (!plates.some((p) => p.continental)) {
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
        .slice(0, 5);
      for (const o of cont) {
        clusters.push({
          x: clamp(o.p.cx, w * 0.18, w * 0.82),
          y: clamp(o.p.cy, h * 0.2, h * 0.8),
          r: 0,
          mass: 1
        });
      }
      if (!clusters.length) {
        plates[0].continental = true;
        clusters.push({ x: plates[0].cx, y: plates[0].cy, r: 0, mass: 1 });
      }
    }

    // Скопления неравные: одно главное, остальные заметно легче — как на
    // Земле, где Афро-Евразия весит больше прочих вместе взятых.
    {
      const order = clusters
        .map((c, i) => ({ i, d: Math.hypot(c.x - w * 0.5, c.y - h * 0.5) }))
        .sort((a, b) => a.d - b.d);
      for (let k = 0; k < order.length; k++) {
        const c = clusters[order[k].i];
        c.mass = Math.pow(wt.massDecay, k) * (0.9 + rng() * 0.2);
        const baseR = minDim * (0.06 + 0.03 * Math.sqrt(perCluster));
        c.r = baseR * (0.65 + 0.45 * Math.sqrt(c.mass));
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
      const source = Array.isArray(opts.hotspotData) && opts.hotspotData.length ? opts.hotspotData : null;
      if (source) {
        for (let i = 0; i < source.length; i++) {
          const point = source[i];
          const next = {
            x: clamp(Number(point.x) || 0, 0, w),
            y: clamp(Number(point.y) || 0, 0, h),
            strength: clamp(Number(point.strength) || 1, 0.2, 2)
          };
          if (i < hotspots.length) hotspots[i] = next;
          else hotspots.push(next);
        }
      }
    }

    // ядра материков внутри скоплений
    const nuclei = [];
    {
      const R0est = minDim * 0.17 * clamp(Math.sqrt(3 / Math.max(1, clusters.length * perCluster)), 0.32, 1);
      for (const cl of clusters) {
        const clusterScale = Math.sqrt(cl.mass);
        for (let k = 0; k < perCluster; k++) {
          // 0 — главный материк скопления, 1 — второй, дальше мелкие
          let size = k === 0 ? wt.mainSize : k === 1 ? 0.65 : k === 2 ? 0.5 : 0.4 + rng() * 0.08;
          size *= clusterScale;
          // главный — у центра скопления, мелкие — по краю
          const spread = k === 0 ? 0.15 : 0.3 + 0.5 * Math.sqrt(rng());
          for (let attempt = 0; attempt < 80; attempt++) {
            const a = rng() * Math.PI * 2;
            const d = cl.r * spread * (0.7 + 0.6 * rng());
            const nx = clamp(cl.x + Math.cos(a) * d, w * 0.06, w * 0.94);
            const ny = clamp(cl.y + Math.sin(a) * d, h * 0.08, h * 0.92);
            let ok = true;
            for (const n of nuclei) {
              if (Math.hypot(nx - n.x, ny - n.y) < R0est * (n.size + size) * 0.35 + 6) {
                ok = false;
                break;
              }
            }
            if (!ok) continue;
            const hostPlate = plates.reduce((best, p) =>
              Math.hypot(p.cx - nx, p.cy - ny) < Math.hypot(best.cx - nx, best.cy - ny) ? p : best
            , plates[0]);
            nuclei.push({ x: nx, y: ny, ang: hostPlate.ang, size });
            break;
          }
        }
      }
    }
    if (!nuclei.length) nuclei.push({ x: w * 0.5, y: h * 0.5, ang: rng() * Math.PI * 2, size: 1 });

    // Нормируем размеры ядер: иерархия должна перераспределять площадь между
    // материками, а не менять общую долю суши. Без этого бисекция упирается
    // в потолок масштаба, а вместе с ним растут и вычитаемые заливы.
    {
      let sumSq = 0;
      for (const n of nuclei) sumSq += n.size * n.size;
      const norm = Math.sqrt(nuclei.length / Math.max(1e-6, sumSq));
      for (const n of nuclei) n.size *= norm;
    }

    // ------------------------------------------------- 2. скелет суши
    report('Скелет материков', 0.08);
    const caps = [];
    const bays = [];

    const addCapsule = (x1, y1, x2, y2, r1, r2) => {
      caps.push({
        x1,
        y1,
        x2,
        y2,
        r1,
        r2: r2 == null ? r1 : r2
      });
    };
    const addBay = (x1, y1, x2, y2, r) => bays.push({ x1, y1, x2, y2, r });

    // Остров — не обязательно одинокий кружок: у крупного острова бывают
    // спутники-иглы, а форма вытянута вдоль пояса. Размер задаёт вызывающий.
    const addIslandAt = (px, py, r, dir, satellites) => {
      const ang = dir + (rng() - 0.5) * 0.9;
      const len = r * (0.2 + rng() * 1.7);
      addCapsule(px, py, px + Math.cos(ang) * len, py + Math.sin(ang) * len, r, r * (0.3 + rng() * 0.5));
      for (let s = 0; s < (satellites || 0); s++) {
        const a = rng() * Math.PI * 2;
        const d = r * (1.6 + rng() * 1.4);
        const rr = r * (0.16 + rng() * 0.26);
        const ex = px + Math.cos(a) * d;
        const ey = py + Math.sin(a) * d;
        addCapsule(ex, ey, ex + Math.cos(a) * rr * 1.5, ey + Math.sin(a) * rr * 1.5, rr, rr * 0.5);
      }
    };

    // размер материка подстраивается под их количество, иначе 15 материков
    // выйдут одного размера с тремя и всё сольётся
    const R0 = minDim * 0.17 * clamp(Math.sqrt(3 / Math.max(1, nuclei.length)), 0.32, 1);

    // 2.1. плиты сами создают крупные формы: рифты-проливы, островные дуги
    // и цепочки. Пару считаем соседями, только если их середина ближе к ним,
    // а не к третьей плите — иначе дуги появляются через полкарты.
    const islandGain = islandAmount * wt.islandGain;
    for (let i = 0; i < plates.length; i++) {
      for (let j = i + 1; j < plates.length; j++) {
        const A = plates[i];
        const B = plates[j];
        const dx = B.cx - A.cx;
        const dy = B.cy - A.cy;
        const dist = Math.hypot(dx, dy);
        if (dist > minDim * 0.55) continue;
        const mx = (A.cx + B.cx) / 2;
        const my = (A.cy + B.cy) / 2;
        let nearest = plates[0];
        for (const p of plates) {
          if (Math.hypot(p.cx - mx, p.cy - my) < Math.hypot(nearest.cx - mx, nearest.cy - my)) nearest = p;
        }
        if (nearest !== A && nearest !== B) continue;
        const nx = dx / (dist || 1);
        const ny = dy / (dist || 1);
        const conv = -((A.vx - B.vx) * nx + (A.vy - B.vy) * ny); // >0 сближаются
        // граница плит идёт перпендикулярно линии центров
        const bx = -ny;
        const by = nx;
        const halfLen = Math.min(dist * 0.55, minDim * 0.24);

        if (conv < -0.12 && A.continental && B.continental) {
          // расхождение континентальных плит: рифт превращается в пролив
          const r = minDim * 0.016;
          addBay(mx - bx * halfLen, my - by * halfLen, mx + bx * halfLen, my + by * halfLen, r);
        } else if (islandGain >= 0.02 && conv > 0.18 && A.continental !== B.continental) {
          // субдукция: дуга островов на океанической стороне. Пояс выгнут
          // к океану, а не натянут по линейке; размеры — тяжёлый хвост:
          // много мелких и один-два крупных.
          const oc = A.continental ? B : A;
          const dxo = oc.cx - mx;
          const dyo = oc.cy - my;
          const olen = Math.hypot(dxo, dyo) || 1;
          const dirX = dxo / olen;
          const dirY = dyo / olen;
          const offset = minDim * (0.03 + 0.02 * Math.min(1, conv));
          const arcX = mx + dirX * offset;
          const arcY = my + dirY * offset;
          const count = 6 + ((rng() * 3) | 0);
          const mainK = (rng() * count) | 0;
          const chainAng = Math.atan2(by, bx);
          for (let k = 0; k < count; k++) {
            const t = k / (count - 1) - 0.5;
            const along = bx * halfLen * 1.35 * t;
            const bow = (1 - 4 * t * t) * minDim * (0.014 + rng() * 0.016);
            const px = arcX + along + dirX * bow + (rng() - 0.5) * minDim * 0.015;
            const py = arcY + by * halfLen * 1.35 * t + dirY * bow + (rng() - 0.5) * minDim * 0.015;
            let r = minDim * (0.005 + Math.pow(rng(), 2.3) * 0.042) * (1 - Math.abs(t) * 0.55) * islandGain;
            if (k === mainK) r = Math.max(r, minDim * 0.03 * islandGain);
            if (r < 0.7) continue;
            const sats = r > minDim * 0.018 && rng() < 0.35 ? 1 : 0;
            addIslandAt(px, py, r, chainAng, sats);
          }
        } else if (islandGain >= 0.02 && conv > 0.18 && !A.continental && !B.continental) {
          // сближение двух океанических плит: цепочка вдоль шва, тоже
          // изогнутая и с разными размерами
          const count = 5 + ((rng() * 4) | 0);
          const mainK = (rng() * count) | 0;
          const side = rng() < 0.5 ? 1 : -1;
          const chainAng = Math.atan2(by, bx);
          for (let k = 0; k < count; k++) {
            const t = k / (count - 1) - 0.5;
            const bow = (1 - 4 * t * t) * minDim * (0.008 + rng() * 0.012) * side;
            const px = mx + bx * halfLen * 1.3 * t + nx * bow + (rng() - 0.5) * minDim * 0.02;
            const py = my + by * halfLen * 1.3 * t + ny * bow + (rng() - 0.5) * minDim * 0.02;
            let r = minDim * (0.004 + Math.pow(rng(), 2.2) * 0.028) * (1 - Math.abs(t) * 0.4) * islandGain;
            if (k === mainK) r = Math.max(r, minDim * 0.022 * islandGain);
            if (r < 0.7) continue;
            addIslandAt(px, py, r, chainAng, r > minDim * 0.014 && rng() < 0.25 ? 1 : 0);
          }
        } else if (islandGain >= 0.02 && conv < -0.12 && !A.continental && !B.continental) {
          // расхождение океанических плит: срединный хребет, редкие островки
          const count = 3 + ((rng() * 3) | 0);
          const chainAng = Math.atan2(by, bx);
          for (let k = 0; k < count; k++) {
            const t = rng() - 0.5;
            const px = mx + bx * halfLen * 1.2 * t + (rng() - 0.5) * minDim * 0.02;
            const py = my + by * halfLen * 1.2 * t + (rng() - 0.5) * minDim * 0.02;
            const r = minDim * (0.003 + Math.pow(rng(), 2.4) * 0.012) * islandGain;
            if (r < 0.7) continue;
            addIslandAt(px, py, r, chainAng, 0);
          }
        }
      }
    }

    // 2.2. материки: длинный ствол вдоль движения плиты, редкие руки, косы.
    // Размер ядра масштабирует и толщину, и длину: главный материк скопления
    // вырастает в континент, мелкие ядра остаются островами.
    for (const nucleus of nuclei) {
      const s = nucleus.size || 1;
      let x = nucleus.x + (rng() - 0.5) * minDim * 0.03;
      let y = nucleus.y + (rng() - 0.5) * minDim * 0.03;
      let ang = nucleus.ang + (rng() - 0.5) * 0.6;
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
          const aLen = R0 * (0.6 + rng() * 0.5) * s;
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
        ang += (rng() - 0.5) * 1.0;
      }
    }

    // 2.3. острова: немного случайных + цепочки от горячих точек
    {
      const lone = Math.round(islandAmount * 8);
      const capsulesNearMain = (px, py, margin) => {
        for (const c of caps) {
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
          if (capsulesNearMain(px, py, minDim * 0.06)) continue;
          const r = minDim * (0.003 + Math.pow(rng(), 2.8) * 0.05) * islandGain;
          if (r < 0.7) break;
          addIslandAt(px, py, r, rng() * Math.PI * 2, r > minDim * 0.012 && rng() < 0.5 ? 1 : 0);
          break;
        }
      }

      // Горячая точка: цепочка островов тянется по движению плиты, слегка
      // изгибаясь, и мельчает — чем дальше от точки, тем старше остров.
      for (const hs of hotspots) {
        let host = plates[0];
        for (const p of plates) {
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
        let px = hs.x;
        let py = hs.y;
        const count = 4 + ((rng() * 4) | 0);
        const step = minDim * (0.04 + rng() * 0.03) * hs.strength;
        const baseR = minDim * (0.018 + Math.pow(rng(), 2) * 0.02) * hs.strength * islandGain;
        for (let k = 0; k < count; k++) {
          ang += (rng() - 0.5) * 0.28;
          px += Math.cos(ang) * step * (0.7 + rng() * 0.6);
          py += Math.sin(ang) * step * (0.7 + rng() * 0.6);
          if (px < 0 || py < 0 || px >= w || py >= h) continue;
          let r = baseR * Math.max(0.12, 1 - 0.13 * k) * (0.35 + Math.pow(rng(), 1.8) * 1.1);
          if (k === 0) r = Math.max(r, baseR * 1.15);
          if (r < 0.8) continue;
          addIslandAt(px, py, r, ang, r > minDim * 0.012 && rng() < 0.5 ? 1 : 0);
        }
      }
    }

    report('Скелет материков', 0.25);
    await tick();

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

    const rasterize = (field, fieldR, cw, ch, stride, scale, withBays) => {
      for (let ci = 0; ci < caps.length; ci++) {
        const c = caps[ci];
        const r1 = Math.max(0.6, c.r1 * scale);
        const r2 = Math.max(0.6, c.r2 * scale);
        const rmax = Math.max(r1, r2);
        // запас под смещение берега: не больше максимума, на который
        // шероховатость может сдвинуть кромку (0.85r), плюс поля.
        const marginPx = Math.max(24, rmax * 0.95 + 12);
        const x0 = Math.max(0, Math.floor((Math.min(c.x1, c.x2) - rmax - marginPx) / stride));
        const x1 = Math.min(cw - 1, Math.ceil((Math.max(c.x1, c.x2) + rmax + marginPx) / stride));
        const y0 = Math.max(0, Math.floor((Math.min(c.y1, c.y2) - rmax - marginPx) / stride));
        const y1 = Math.min(ch - 1, Math.ceil((Math.max(c.y1, c.y2) + rmax + marginPx) / stride));
        const dx = c.x2 - c.x1;
        const dy = c.y2 - c.y1;
        const l2 = dx * dx + dy * dy;

        for (let gy = y0; gy <= y1; gy++) {
          const py = gy * stride;
          const row = gy * cw;
          for (let gx = x0; gx <= x1; gx++) {
            const px = gx * stride;
            let t = l2 > 0 ? ((px - c.x1) * dx + (py - c.y1) * dy) / l2 : 0;
            t = t < 0 ? 0 : t > 1 ? 1 : t;
            const qx = c.x1 + dx * t;
            const qy = c.y1 + dy * t;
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
          const x0 = Math.max(0, Math.floor((Math.min(b.x1, b.x2) - r) / stride));
          const x1 = Math.min(cw - 1, Math.ceil((Math.max(b.x1, b.x2) + r) / stride));
          const y0 = Math.max(0, Math.floor((Math.min(b.y1, b.y2) - r) / stride));
          const y1 = Math.min(ch - 1, Math.ceil((Math.max(b.y1, b.y2) + r) / stride));
          const dx = b.x2 - b.x1;
          const dy = b.y2 - b.y1;
          const l2 = dx * dx + dy * dy;

          for (let gy = y0; gy <= y1; gy++) {
            const py = gy * stride;
            const row = gy * cw;
            for (let gx = x0; gx <= x1; gx++) {
              const idx = row + gx;
              if (field[idx] < -r) continue;
              const px = gx * stride;
              let t = l2 > 0 ? ((px - b.x1) * dx + (py - b.y1) * dy) / l2 : 0;
              t = t < 0 ? 0 : t > 1 ? 1 : t;
              const ddx = px - (b.x1 + dx * t);
              const ddy = py - (b.y1 + dy * t);
              const v = r - Math.sqrt(ddx * ddx + ddy * ddy);
              if (v > 0) field[idx] -= v * 1.6;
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
      rasterize(areaField, areaR, acw, ach, areaStride, mid, true);
      addCoastRoughness(areaField, areaR, acw, ach, areaStride, seed, roughness, minDim);
      let land = 0;
      for (let i = 0; i < areaField.length; i++) if (areaField[i] > 0) land++;
      const share = land / areaField.length;
      if (share > landShare) hi = mid;
      else lo = mid;
      scaleK = mid;
    }
    await tick();

    // ------------------------------------------------- 4. маска, высоты, реки
    report('Береговые линии', 0.4);
    const field = newField(w, h);
    // радиусы капсул храним в Uint16 (шаг 1/4 px): экономит память на больших картах
    const fieldR = new Uint16Array(N);
    rasterize(field, fieldR, w, h, 1, scaleK, true);
    addCoastRoughness(field, fieldR, w, h, 1, seed, roughness, minDim);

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
        await tick();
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

    // убираем мелкие острова-«крошки»: они читаются как шум, а не как география
    {
      const comp = new Int32Array(N).fill(-1);
      const stack = new Int32Array(N);
      const sizes = [];
      for (let i = 0; i < N; i++) {
        if (mask[i] <= 127 || comp[i] >= 0) continue;
        const id = sizes.length;
        let size = 0;
        let sp = 0;
        stack[sp++] = i;
        comp[i] = id;
        while (sp > 0) {
          const c = stack[--sp];
          size++;
          const x = c % w;
          const y = (c / w) | 0;
          if (x > 0 && mask[c - 1] > 127 && comp[c - 1] < 0) {
            comp[c - 1] = id;
            stack[sp++] = c - 1;
          }
          if (x < w - 1 && mask[c + 1] > 127 && comp[c + 1] < 0) {
            comp[c + 1] = id;
            stack[sp++] = c + 1;
          }
          if (y > 0 && mask[c - w] > 127 && comp[c - w] < 0) {
            comp[c - w] = id;
            stack[sp++] = c - w;
          }
          if (y < h - 1 && mask[c + w] > 127 && comp[c + w] < 0) {
            comp[c + w] = id;
            stack[sp++] = c + w;
          }
        }
        sizes.push(size);
      }
      const minPixels = Math.max(8, Math.round(N / 90000));
      for (let i = 0; i < N; i++) {
        const id = comp[i];
        if (id < 0) continue;
        if (sizes[id] < minPixels) {
          mask[i] = 0;
          height[i] = -1;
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
      const dir = new Int32Array(N).fill(-1);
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
          dir[i] = bestDir;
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
        const target = dir[i];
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
                if (visited[j] || height[j] <= 0 || dir[j] !== c) continue;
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
        worldType: typeKey,
        clusters: clusterCount,
        continents: perCluster,
        plates: plateCount,
        islands: islandAmount,
        coast: coastComplexity,
        rivers: riverDensity
      },
      mask,
      height,
      shade,
      river,
      tint: null,
      plates: plates.map((p) => ({
        x: p.cx,
        y: p.cy,
        vx: p.vx,
        vy: p.vy,
        a: p.ang,
        c: p.continental ? 1 : 0
      })),
      hotspots: hotspots.map((h) => ({
        x: h.x,
        y: h.y,
        strength: h.strength
      })),
      stats: {
        land: landPixels / N,
        rivers: countRivers(river),
        plates: plates.length,
        continental: plates.filter((p) => p.continental).length,
        hotspots: hotspots.length,
        capsules: caps.length,
        nuclei: nuclei.length,
        scale: +scaleK.toFixed(3)
      }
    };
  }

  function countRivers(river) {
    let c = 0;
    for (let i = 0; i < river.length; i++) if (river[i] > 0) c++;
    return c;
  }

  window.AF = window.AF || {};
  window.AF.WorldGen = { generate };
  window.AF.WorldTypes = WORLD_TYPES;
})();
