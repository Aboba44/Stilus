/*
 * Климат: широтные пояса, ветры, влага, осадки и биомы на грубой сетке
 * гидросети (`Hydro.pickCell`: 2–24 px).
 *
 * Зачем отдельный файл, а не расчёт в рендере: климат — слой конвейера между
 * рельефом и гидросетью. Реки берут осадки весом стока (следующий шаг), болота —
 * влажность, рендер — биом. Всё это должно видеть одни и те же числа, а не
 * считать их по-своему.
 *
 * Главное свойство: сетка климата та же, что у рек, и её размер НЕ зависит от
 * размера листа (шаг растёт вместе с листом). 1600×1000 — 0.4 млн клеток,
 * 24 Мп — 0.67 млн, 48 Мп — столько же. Поэтому климат не ломает §2 «идёт на
 * любом железе» и не мешает чанкам: поля читаются по мировым координатам.
 *
 * Модель нарочно простая (v1): среднегодовая температура от широты и высоты,
 * три пояса ветров, перенос влаги строчным проходом по зональному ветру,
 * орографические осадки (отсюда дождевая тень), конвекция у экватора, биомы по
 * (T, P). Течений и сезонности здесь нет — это отдельные оси.
 */
(function () {
  'use strict';

  const AF = (window.AF = window.AF || {});

  // Биомы. Числа лежат в данных (и потом в `.wmap`), поэтому порядок и значения
  // фиксированы: новые биомы добавляются в конец, старые не переезжают.
  const BIOME = {
    GLACIER: 0,
    TUNDRA: 1,
    TAIGA: 2,
    COLD_STEPPE: 3,
    FOREST: 4,
    STEPPE: 5,
    COLD_DESERT: 6,
    SAVANNA: 7,
    TROPICAL_DRY: 8,
    DESERT: 9,
    RAINFOREST: 10,
    ALPINE: 11
  };

  const BIOME_LABELS = [
    'Ледник',
    'Тундра',
    'Тайга',
    'Холодная степь',
    'Умеренный лес',
    'Степь',
    'Холодная пустыня',
    'Саванна',
    'Сухой тропический лес',
    'Пустыня',
    'Тропический лес',
    'Высокогорье'
  ];

  // Постоянные модели. Все подобраны под земной зональный профиль (см.
  // docs/CLIMATE.md §8) и проверяются `scripts/tests/climate.js`: если число
  // поплыло, тест скажет, а не «на глаз».
  const TROPIC_C = 27;      // среднегодовая на экваторе
  const POLE_DROP = 52;     // насколько полюс холоднее экватора
  const LAPSE = 6.5;        // °C на 1 км высоты
  const MAX_ALT = 3200;     // м: высота, которую даёт elev = 1
  const ALT_BASE = 0.22;    // elev ниже этого — равнина (0 м)
  const ALT_POW = 3;        // рельеф вогнутый: равнины низкие, хребты редкие
  // Осадки считаются «на пиксель пути», а клетка — это `cell` пикселей. Иначе
  // на 1600×1000 (клетка 2 px) влага кончалась бы в 3 раза быстрее, чем на
  // 24 Мп (клетка 6 px), и один и тот же мир был бы суше на маленьком листе.
  const BASE_COND = 0.018;  // доля влаги, выпадающая за клетку над сушей
  const OCEAN_COND = 0.014; // то же над океаном (только для статистики)
  const CONV = 0.012;       // конвекция в внутритропической зоне
  const CONV_WIDTH = 9;        // °широты
  const SUB_MAX = 0.75;        // сухость нисходящего потока (пустынный пояс)
  const SUB_LAT = 27;          // °широты
  const SUB_WIDTH = 13;
  const STORM_MAX = 0.8;       // усиление осадков в поясе западных ветров
  const STORM_LAT = 48;
  const STORM_WIDTH = 12;
  const CAP_T0 = 27;           // °C, при которой воздух «полон»
  const CAP_K = 22;            // °C на e-кратное падение влагоёмкости
  const CAP_MIN = 0.08;
  const ORO_K = 34;            // орографические осадки на единицу подъёма
  const ORO_MAX = 0.45;
  const CROSS_MIX = 0.12;      // перенос влаги между соседними широтами
  const LAND_LEAK = 0.995;     // суша почти не испаряет
  const EVAP = 0.0032;         // возврат влаги с суши за клетку (реки, озёра, лес)
  const PRECIP_SCALE = 110000; // доля влаги на клетку → мм/год
  const PRECIP_MAX = 4200;

  // Течения. Ветер задаёт направление, поворот на 45° — дрейф Экмана,
  // вода несёт свою температуру (полулагранжево). Дальше море греет или
  // студит берег, и от этого зависят прибрежные пустыни.
  const EKMAN_DEG = 45;
  const CUR_STEP = 4;         // клеток за шаг переноса тепла
  const SST_ITERS = 8;        // шагов переноса
  const SST_RELAX = 0.09;     // возврат к широтной норме за шаг
  const COAST_K = 0.6;        // доля аномалии воды, доходящая до берега
  const COAST_DECAY_CELLS = 18; // на сколько клеток вглубь материка

  const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const smoothstep = (t) => {
    const x = clamp(t, 0, 1);
    return x * x * (3 - 2 * x);
  };

  function now() {
    return typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
  }

  /**
   * Фильтр большинства 3×3 по биомам: одиночная клетка «горного луга» среди
   * степи — это шум рельефа, а не природная зона. Один проход убирает крапины,
   * но не сдвигает границы поясов.
   */
  function majorityBiome(biome, land, gw, gh, out) {
    const dst = out && out.length >= biome.length ? out : new Uint8Array(biome.length);
    const counts = new Uint8Array(BIOME_LABELS.length);
    // Список затронутых биомов: обнулять весь массив на каждую клетку (fill)
    // дороже, чем вернуть в ноль те 9 значений, которые мы посчитали.
    const touched = new Uint8Array(9);
    for (let y = 0; y < gh; y++) {
      for (let x = 0; x < gw; x++) {
        const i = y * gw + x;
        if (!land[i]) continue;
        let nTouched = 0;
        let best = biome[i];
        let bestN = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const yy = y + dy;
          if (yy < 0 || yy >= gh) continue;
          const row = yy * gw;
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx;
            if (xx < 0 || xx >= gw) continue;
            const j = row + xx;
            if (!land[j]) continue;
            const b = biome[j];
            if (counts[b] === 0) touched[nTouched++] = b;
            counts[b]++;
          }
        }
        for (let t = 0; t < nTouched; t++) {
          const b = touched[t];
          if (counts[b] > bestN) { bestN = counts[b]; best = b; }
          counts[b] = 0;
        }
        dst[i] = best;
      }
    }
    return dst;
  }

  /**
   * Широта середины строки: +90° сверху, −90° снизу при equator = 0.5.
   * `band` — ширина пояса: 1 — полюс у края листа, 0.5 — пояса сжаты вдвое
   * (полюс на середине пути, дальше всё полярное), 2 — растянуты (полюсов на
   * листе нет вовсе). Широта обрезается по ±90°, поэтому «лишние» строки
   * просто полярные.
   */
  function latitudeAt(gy, gh, equator, band) {
    const b = clamp(num(band, 1), 0.4, 2.5);
    const lat = ((equator - (gy + 0.5) / gh) * 180) / b;
    return lat < -90 ? -90 : lat > 90 ? 90 : lat;
  }

  /**
   * Зональный ветер: +1 — на восток, −1 — на запад.
   * Пассаты (0–24°), западные (36–58°), полярные восточные (70–90°),
   * между поясами — плавный переход, чтобы не было ступеньки.
   */
  function zonalWind(a) {
    if (a < 24) return -1;
    if (a < 36) return -1 + 2 * smoothstep((a - 24) / 12);
    if (a < 58) return 1;
    if (a < 70) return 1 - 1.6 * smoothstep((a - 58) / 12);
    return -0.6;
  }

  /**
   * Высота в метрах по нормированной высоте рельефа (0 — равнина).
   * Степень 3 считается умножением: Math.pow в цикле на 0.7 млн клеток — это
   * десятки миллисекунд, а на 48 Мп уже сотни.
   */
  function altitudeOf(elev) {
    if (!(elev > 0)) return 0;
    const t = clamp((elev - ALT_BASE) / (1 - ALT_BASE), 0, 1);
    return MAX_ALT * t * t * t;
  }

  /**
   * Сглаживание поля по суше (3×3, два прохода, вода — не сосед).
   *
   * Рельеф гидросети шумит на масштабе клетки; если считать биом по каждой
   * клетке отдельно, карта получается «в крапинку» — одинокая клетка то
   * высокогорье, то снег. Сглаживание убирает крапины, но не двигает хребты.
   *
   * Буферы переиспользуются между вызовами (`work`): на 24 Мп каждая пара
   * массивов — это 5 МБ, и шесть вызовов подряд дают заметную работу GC.
   * Схема безопасна при цепочке `smoothLand(smoothLand(x))`: первый проход
   * пишет `tmp`, второй читает `tmp` и пишет `out`, а `src` во втором проходе
   * уже не читается.
   */
  function smoothLand(src, land, gw, gh, work) {
    const n = gw * gh;
    const tmp = work && work.tmp && work.tmp.length >= n ? work.tmp : new Float32Array(n);
    const out = work && work.out && work.out.length >= n ? work.out : new Float32Array(n);
    for (let y = 0; y < gh; y++) {
      const row = y * gw;
      for (let x = 0; x < gw; x++) {
        const i = row + x;
        if (!land[i]) continue;
        let sum = src[i] * 2;
        let w = 2;
        if (x > 0 && land[i - 1]) { sum += src[i - 1]; w++; }
        if (x + 1 < gw && land[i + 1]) { sum += src[i + 1]; w++; }
        tmp[i] = sum / w;
      }
    }
    for (let y = 0; y < gh; y++) {
      const row = y * gw;
      for (let x = 0; x < gw; x++) {
        const i = row + x;
        if (!land[i]) continue;
        let sum = tmp[i] * 2;
        let w = 2;
        if (y > 0 && land[i - gw]) { sum += tmp[i - gw]; w++; }
        if (y + 1 < gh && land[i + gw]) { sum += tmp[i + gw]; w++; }
        out[i] = sum / w;
      }
    }
    return out;
  }

  /**
   * Влагоёмкость воздуха от температуры. Холодный воздух почти не держит воду:
   * без этого дождь шёл бы и над полюсом, и над тропиками одинаково — самая
   * заметная ошибка наивной модели.
   */
  function capacityAt(t) {
    if (t >= CAP_T0) return 1;
    const c = Math.exp((t - CAP_T0) / CAP_K);
    return c < CAP_MIN ? CAP_MIN : c;
  }

  /** Нисходящий поток субтропиков: пустынный пояс на 25–30°, а не у моря. */
  function subsidenceAt(a) {
    const d = (a - SUB_LAT) / SUB_WIDTH;
    return 1 - SUB_MAX * Math.exp(-d * d);
  }

  /** Пояс западных ветров: чуть больше осадков, чем даёт один перенос. */
  function storminessAt(a) {
    const d = (a - STORM_LAT) / STORM_WIDTH;
    return 1 + STORM_MAX * Math.exp(-d * d);
  }

  /** Широтная температура воды: океан мягче суши, высоты у него нет. */
  function seaTempAt(lat) {
    const a = Math.min(Math.abs(lat), 90) / 90;
    return 27 - 40 * Math.pow(a, 1.1);
  }

  /**
   * Меридиональная часть ветра. В пассатах воздух идёт к экватору, в западных
   * ветрах — к полюсу, у полюса — обратно к экватору. Знак `sign` — полушарие:
   * в координатах листа `y` растёт вниз, поэтому «к экватору» в северном
   * полушарии это +y.
   */
  function meridionalWind(a, sign) {
    let v;
    if (a < 24) v = 0.3;
    else if (a < 36) v = 0.3 + (-0.2 - 0.3) * smoothstep((a - 24) / 12);
    else if (a < 58) v = -0.2;
    else if (a < 70) v = -0.2 + (0.2 + 0.2) * smoothstep((a - 58) / 12);
    else v = 0.2;
    return v * sign;
  }

  /** Вода ли точка (суша и край листа — не вода). */
  function waterAt(land, gw, gh, x, y) {
    if (x < 0 || y < 0 || x >= gw || y >= gh) return false;
    return !land[(y | 0) * gw + (x | 0)];
  }

  /**
   * Поле поверхностных течений: ветер, повёрнутый на 45° вправо в северном
   * полушарии и влево в южном (дрейф Экмана). Если по течению суша — поток
   * разворачивается вдоль берега: так получаются вдольбереговые ветви, без
   * которых у берегов нет ни тёплых, ни холодных течений.
   */
  function buildCurrents(land, gw, gh, equator, band) {
    const n = gw * gh;
    const cx = new Float32Array(n);
    const cy = new Float32Array(n);
    const rad = (Math.PI / 180) * EKMAN_DEG;
    for (let gy = 0; gy < gh; gy++) {
      const lat = latitudeAt(gy, gh, equator, band);
      const a = Math.abs(lat);
      const sign = lat >= 0 ? 1 : -1;
      const u = zonalWind(a);
      let v = meridionalWind(a, sign);
      // ветер сначала нормируем: важна сторона поворота, а не сила
      const len = Math.sqrt(u * u + v * v) || 1;
      const ux = u / len;
      const uy = v / len;
      const ang = rad * sign;
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);
      const dx = ux * cos - uy * sin;
      const dy = ux * sin + uy * cos;
      for (let gx = 0; gx < gw; gx++) {
        const i = gy * gw + gx;
        if (land[i]) continue;
        let px = dx;
        let py = dy;
        // шаг по течению: если там суша — ищем поворот вдоль берега
        if (!waterAt(land, gw, gh, gx + px * 2, gy + py * 2)) {
          const n22 = Math.SQRT1_2;
          // ±45°, потом ±90°: берём первое направление, где вода
          if (waterAt(land, gw, gh, gx + (px - py) * n22 * 2, gy + (px + py) * n22 * 2)) {
            const nx = (px - py) * n22;
            const ny = (px + py) * n22;
            px = nx;
            py = ny;
          } else if (waterAt(land, gw, gh, gx + (px + py) * n22 * 2, gy + (-px + py) * n22 * 2)) {
            const nx = (px + py) * n22;
            const ny = (-px + py) * n22;
            px = nx;
            py = ny;
          } else if (waterAt(land, gw, gh, gx - py * 2, gy + px * 2)) {
            const nx = -py;
            const ny = px;
            px = nx;
            py = ny;
          } else if (waterAt(land, gw, gh, gx + py * 2, gy - px * 2)) {
            const nx = py;
            const ny = -px;
            px = nx;
            py = ny;
          } else {
            px = -px;
            py = -py;
          }
        }
        // Граничные течения. У западной границы бассейна (суша к западу от
        // клетки — это восточный берег материка) вода идёт к полюсу: так
        // получается тёплый Гольфстрим. У восточной границы (суша к востоку) —
        // к экватору: холодное Перуанское/Бенгельское течение.
        if (!waterAt(land, gw, gh, gx - 14, gy) && waterAt(land, gw, gh, gx - 3, gy)) {
          py -= 0.95 * sign;
        } else if (!waterAt(land, gw, gh, gx + 14, gy) && waterAt(land, gw, gh, gx + 3, gy)) {
          py += 0.7 * sign;
        }
        // после сложения снова нормируем: важен ход, а не длина
        const plen = Math.sqrt(px * px + py * py) || 1;
        cx[i] = px / plen;
        cy[i] = py / plen;
      }
    }
    return { cx, cy };
  }

  /**
   * Температура воды: океан подтягивается к широтной норме и переносится
   * течением (полулагранжево: «откуда вода пришла, ту температуру и принесла»).
   * Тёплые и холодные течения получаются сами — вода несёт свою температуру
   * туда, куда течёт.
   *
   * Считаем только по клеткам воды, компактным списком, а сэмплируем по
   * ближайшей клетке: для переноса этого достаточно, а билинейная выборка на
   * каждой клетке каждого шага стоила в разы дороже.
   */
  function advectSst(land, gw, gh, equator, band, cur) {
    const n = gw * gh;
    const water = [];
    for (let i = 0; i < n; i++) if (!land[i]) water.push(i);
    const count = water.length;
    let sst = new Float32Array(n);
    let next = new Float32Array(n);
    const target = new Float32Array(gh);
    for (let gy = 0; gy < gh; gy++) {
      const t = seaTempAt(latitudeAt(gy, gh, equator, band));
      target[gy] = t;
      sst.fill(t, gy * gw, gy * gw + gw);
    }
    const wx = new Int32Array(count);
    const wy = new Int32Array(count);
    for (let k = 0; k < count; k++) {
      const i = water[k];
      wx[k] = i % gw;
      wy[k] = (i / gw) | 0;
    }
    for (let it = 0; it < SST_ITERS; it++) {
      for (let k = 0; k < count; k++) {
        const i = water[k];
        let sx = Math.round(wx[k] - cur.cx[i] * CUR_STEP);
        let sy = Math.round(wy[k] - cur.cy[i] * CUR_STEP);
        if (sx < 0) sx = 0;
        else if (sx >= gw) sx = gw - 1;
        if (sy < 0) sy = 0;
        else if (sy >= gh) sy = gh - 1;
        const j = sy * gw + sx;
        const up = land[j] ? sst[i] : sst[j];
        next[i] = up + (target[wy[k]] - up) * SST_RELAX;
      }
      const t = sst;
      sst = next;
      next = t;
    }
    return sst;
  }

  /** Температура: широта (степень 1.5 — тропики шире, полюса круче) и высота. */
  function temperatureAt(lat, altM, heat) {
    return latitudeTemp(lat, heat) - (LAPSE * altM) / 1000;
  }

  /**
   * Широтная часть температуры. a^1.5 = a·√a — то же число, но без Math.pow
   * (он в разы дороже корня и вызывается на каждую строку).
   */
  function latitudeTemp(lat, heat) {
    const a = Math.min(Math.abs(lat), 90) / 90;
    return TROPIC_C - POLE_DROP * a * Math.sqrt(a) + heat;
  }

  /**
   * Биом по среднегодовой температуре, осадкам и высоте.
   * Высокогорье проверяется первым: на 3 км даже в тропиках не лес.
   */
  function classify(temp, precip, altM) {
    if (altM > 2800 && temp < 6) return BIOME.ALPINE;
    if (temp < -10) return BIOME.GLACIER;
    if (temp < 0) return BIOME.TUNDRA;
    if (temp < 8) {
      if (precip >= 400) return BIOME.TAIGA;
      if (precip >= 200) return BIOME.COLD_STEPPE;
      return BIOME.COLD_DESERT;
    }
    if (temp < 20) {
      if (precip >= 800) return BIOME.FOREST;
      if (precip >= 250) return BIOME.STEPPE;
      return BIOME.COLD_DESERT;
    }
    if (precip >= 1400) return BIOME.RAINFOREST;
    if (precip >= 600) return BIOME.SAVANNA;
    if (precip >= 350) return BIOME.TROPICAL_DRY;
    return BIOME.DESERT;
  }

  /**
   * Считает климат.
   *
   * @param {{cell:number, gw:number, gh:number, land:Uint8Array,
   *          elev:ArrayLike<number>, seed?:number,
   *          params?:{equator?:number,heat?:number,wet?:number}}} opts
   * @returns {object} поля на сетке + статистика по поясам
   */
  function build(opts) {
    const t0 = now();
    const cell = Math.max(1, opts.cell | 0);
    const gw = Math.max(1, opts.gw | 0);
    const gh = Math.max(1, opts.gh | 0);
    const land = opts.land;
    const elev = opts.elev;
    const seed = (opts.seed | 0) || 1;
    const p = opts.params || {};
    const equator = clamp(num(p.equator, 0.5), 0.1, 0.9);
    const band = clamp(num(p.band, 1), 0.4, 2.5);
    const heat = clamp(num(p.heat, 0), -10, 10);
    const wet = clamp(num(p.wet, 1), 0.4, 1.8);

    const n = gw * gh;
    // Всё — «на клетку», а не «на пиксель»: сетка климата растёт вместе с
    // листом (шаг = короткая сторона / 700), поэтому одна и та же карта на
    // 1600 и на 24 Мп имеет одинаковое число клеток и одинаковый климат.
    const baseCond = BASE_COND;
    const oceanCond = OCEAN_COND;
    const convRate = CONV;
    const precipScale = PRECIP_SCALE;
    const evap = EVAP;
    const leakPerCell = LAND_LEAK;
    const temp = new Float32Array(n);
    const precip = new Float32Array(n);
    const moist = new Float32Array(n);
    const biome = new Uint8Array(n);
    const alt = new Float32Array(n);
    const filterBuf = new Uint8Array(n);

    // --- температура и высота
    // Два прохода сглаживания (радиус ~2 клетки): биомы крупнее, чем шум
    // рельефа, иначе на малом листе (клетка 2 px) карта идёт «в крапинку».
    const work = { tmp: new Float32Array(n), out: new Float32Array(n) };
    let smoothElev = elev;
    for (let pass = 0; pass < 2; pass++) smoothElev = smoothLand(smoothElev, land, gw, gh, work);
    for (let gy = 0; gy < gh; gy++) {
      const lat = latitudeAt(gy, gh, equator, band);
      // Широтная часть температуры одна на строку: Math.pow в клетке — это
      // лишние миллионы вызовов на 24 Мп.
      const base = latitudeTemp(lat, heat);
      for (let gx = 0; gx < gw; gx++) {
        const i = gy * gw + gx;
        const a = altitudeOf(smoothElev[i]);
        alt[i] = a;
        temp[i] = base - (LAPSE * a) / 1000;
      }
    }

    // --- течения и температура воды
    // Без океана течений нет (мир-материк): тогда всё как раньше.
    let oceanCells = 0;
    for (let i = 0; i < n; i++) if (!land[i]) oceanCells++;
    let currents = null;
    let sst = null;
    if (oceanCells > n * 0.01) {
      currents = buildCurrents(land, gw, gh, equator, band);
      sst = advectSst(land, gw, gh, equator, band, currents);
    }

    // --- влага: строчный проход по зональному ветру.
    // Океан — источник, суша теряет влагу на дождь. Воздух входит с края
    // листа влажным: лист — весь мир, за его краем «ещё океан».
    // Тут же считается прибрежная поправка температуры: воздух приходит с
    // воды, поэтому тёплая вода греет берег, холодная — студит; затухает
    // вглубь материка. Отсюда у западных берегов в тропиках пустыни.
    for (let gy = 0; gy < gh; gy++) {
      const lat = latitudeAt(gy, gh, equator, band);
      const a = Math.abs(lat);
      const dir = zonalWind(a) >= 0 ? 1 : -1;
      const conv = convRate * Math.exp(-(lat * lat) / (CONV_WIDTH * CONV_WIDTH));
      // Пояса зависят только от широты — считаем на строку, а не на клетку.
      const belt = subsidenceAt(a) * storminessAt(a);
      const seaTarget = seaTempAt(lat);
      let m = 1;
      let prevE = -1;
      let lastAnom = 0;
      let inland = 0;
      for (let k = 0; k < gw; k++) {
        const gx = dir > 0 ? k : gw - 1 - k;
        const i = gy * gw + gx;
        // перенос от соседней широты: пояса не должны быть линейкой
        const cross = gy > 0 ? moist[i - gw] : m;
        m = m * (1 - CROSS_MIX) + cross * CROSS_MIX;
        const e = elev[i];
        if (!land[i]) {
          // холодная вода отдаёт мало влаги — отсюда сухие западные берега
          const capSea = capacityAt(sst ? sst[i] : seaTarget);
          m = sst ? clamp(capSea, 0.12, 1) : 1;
          precip[i] = Math.min(PRECIP_MAX, oceanCond * capSea * belt * precipScale * wet);
          moist[i] = m;
          lastAnom = sst ? sst[i] - seaTarget : 0;
          inland = 0;
          prevE = -1;
          continue;
        }
        // берег: воздух пришёл с воды, её аномалия тянет за собой температуру
        inland++;
        const decay = Math.exp(-inland / COAST_DECAY_CELLS);
        if (lastAnom !== 0) temp[i] += lastAnom * COAST_K * decay;
        // устойчивость воздуха над холодной водой: над холодным течением
        // конвекции нет вовсе, поэтому дождь почти прекращается — так
        // получаются Атакама и Намиб, а не «просто чуть суше»
        let damp = 1;
        if (lastAnom < 0) damp = 1 - 0.8 * clamp(-lastAnom / 8, 0, 1) * decay;
        else if (lastAnom > 0) damp = 1 + 0.25 * clamp(lastAnom / 8, 0, 1) * decay;
        // Влагоёмкость учитывается ОДИН раз — у источника, над водой (m выше).
        // Второй множитель по температуре суши сушил бы холодные широты
        // дважды: воздух там и так сухой, а дождь считался бы ещё скупее.
        const rise = prevE > 0 && e > prevE ? e - prevE : 0;
        const cond = Math.min(0.6, (baseCond + conv + Math.min(ORO_MAX, rise * ORO_K)) * belt) * damp;
        const rain = m * cond;
        m = Math.min(1, Math.max(0, m - rain) * leakPerCell + evap);
        moist[i] = m;
        precip[i] = Math.min(PRECIP_MAX, rain * precipScale * wet);
        prevE = e;
      }
    }

    // --- биомы
    // Осадки сглаживаем так же, как высоту: биом, скачущий от клетки к клетке,
    // на карте читается как грязь, а не как природная зона.
    let smoothPrecip = precip;
    for (let pass = 0; pass < 2; pass++) smoothPrecip = smoothLand(smoothPrecip, land, gw, gh, work);
    for (let i = 0; i < n; i++) if (land[i]) precip[i] = smoothPrecip[i];

    const shares = new Array(BIOME_LABELS.length).fill(0);
    let landCells = 0;
    let precipSum = 0;
    for (let i = 0; i < n; i++) {
      if (!land[i]) continue;
      landCells++;
      precipSum += precip[i];
      biome[i] = classify(temp[i], precip[i], alt[i]);
    }
    // Два прохода фильтра большинства. Буферы свои: первый читает `biome`,
    // второй — результат первого, поэтому в `biome` остаётся итог.
    majorityBiome(biome, land, gw, gh, filterBuf);
    majorityBiome(filterBuf, land, gw, gh, biome);
    for (let i = 0; i < n; i++) {
      if (!land[i]) continue;
      shares[biome[i]]++;
    }
    if (landCells) for (let b = 0; b < shares.length; b++) shares[b] /= landCells;

    // --- статистика по поясам: тесты и документация читают одни числа.
    // Пояс считается один раз на строку, а не на клетку: на 24 Мп это 18×n
    // против n и ~0.1 с разницы.
    const zonal = [];
    for (let zb = 0; zb < 18; zb++) {
      const from = -90 + zb * 10;
      zonal.push({ from, to: from + 10, land: 0, precip: 0, temp: 0 });
    }
    for (let gy = 0; gy < gh; gy++) {
      let zb = Math.floor((latitudeAt(gy, gh, equator, band) + 90) / 10);
      if (zb < 0) zb = 0;
      else if (zb > 17) zb = 17;
      const z = zonal[zb];
      const row = gy * gw;
      for (let gx = 0; gx < gw; gx++) {
        const i = row + gx;
        if (!land[i]) continue;
        z.land++;
        z.precip += precip[i];
        z.temp += temp[i];
      }
    }
    for (const z of zonal) {
      if (z.land) {
        z.precip /= z.land;
        z.temp /= z.land;
      }
    }

    return {
      version: 1,
      cell,
      gw,
      gh,
      equator,
      // Ширина пояса: 1 — полюс у края листа, меньше — пояса сжаты.
      band,
      heat,
      wet,
      temp,
      precip,
      moist,
      biome,
      alt,
      land,
      sst,
      currents,
      precipMean: landCells ? precipSum / landCells : 0,
      biomeLabels: BIOME_LABELS,
      stats: {
        buildMs: Math.round(now() - t0),
        landCells,
        landShare: n ? landCells / n : 0,
        shares,
        zonal
      }
    };
  }

  /**
   * Грубая оценка осадков — для решений, которые принимаются ДО полного
   * климата (порог озёр в гидросети). Считается на сетке вдвое реже: точность
   * здесь не нужна, а цена — четверть.
   */
  function estimate(opts) {
    const step = 2;
    const gw = Math.max(2, Math.ceil(opts.gw / step));
    const gh = Math.max(2, Math.ceil(opts.gh / step));
    const land = new Uint8Array(gw * gh);
    const elev = new Float32Array(gw * gh);
    for (let gy = 0; gy < gh; gy++) {
      const sy = Math.min(opts.gh - 1, gy * step);
      for (let gx = 0; gx < gw; gx++) {
        const sx = Math.min(opts.gw - 1, gx * step);
        const i = gy * gw + gx;
        const j = sy * opts.gw + sx;
        land[i] = opts.land[j] ? 1 : 0;
        elev[i] = opts.elev[j];
      }
    }
    const cl = build({
      cell: opts.cell * step,
      gw,
      gh,
      land,
      elev,
      seed: opts.seed,
      params: opts.params
    });
    return { precip: cl.precip, gw, gh, step, mean: cl.stats.landCells ? cl.precipMean : 0 };
  }

  /** Широта точки мира (px) при данных параметрах климата. */
  function latitudeAtY(y, h, params) {
    const equator = clamp(num(params && params.equator, 0.5), 0.1, 0.9);
    const band = clamp(num(params && params.band, 1), 0.4, 2.5);
    const lat = ((equator - y / Math.max(1, h)) * 180) / band;
    return lat < -90 ? -90 : lat > 90 ? 90 : lat;
  }

  AF.Climate = {
    build,
    estimate,
    classify,
    latitudeAt,
    latitudeAtY,
    zonalWind,
    seaTempAt,
    temperatureAt,
    altitudeOf,
    BIOME,
    BIOME_LABELS
  };
})();
