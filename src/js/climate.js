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
  //
  // Числа — не «красивая лестница», а измеренные пороги: на трёх мирах
  // 1600×1000 (см. `scripts/tests/biomes.js`) сухая и холодная половина суши
  // давала 60 % четырёх почти одинаковых оттенков. Пять классов 12…16 делят
  // именно её: пустыня/полупустыня/степь/лесостепь/лес, а не добавляют ещё
  // один оттенок рядом.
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
    ALPINE: 11,
    SEMI_DESERT: 12,   // полупустыня: 120–250 мм в умеренном поясе
    WOODLAND: 13,      // лесостепь / редколесье: 500–800 мм
    TEMPERATE_RAIN: 14, // умеренный дождевой лес: ≥ 1600 мм
    MONTANE: 15,       // горный пояс: выше 1200 м, но не тундра и не ледник
    DRY_FOREST: 16     // тропический листопадный лес: 900–1400 мм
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
    'Высокогорье',
    'Полупустыня',
    'Лесостепь',
    'Умеренный дождевой лес',
    'Горный пояс',
    'Тропический листопадный лес'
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

  // --- модель v2 (новые карты). Старые карты без `params.climate.v` считаются
  // по v1 побитово, иначе при открытии у них поехали бы биомы.
  //
  // Что меняется:
  //   • возврат влаги с суши (recycling) — главное: без него внутренность
  //     материка упирается в ~300 мм независимо от широты;
  //   • двумерный перенос: два прохода (сверху вниз и снизу вверх), поэтому
  //     восточно-западные хребты дают тень, а полушария не расходятся;
  //   • сильнее ITCZ и слабее штормовой пояс;
  //   • seed-шум поясов — карты перестают быть линейкой;
  //   • тепло греет и океан; влажность — это влага источника, а не множитель
  //     готовых осадков.
  const V2 = {
    conv: 0.026,
    convWidth: 14,
    stormMax: 0.35,
    stormWidth: 14,
    recycleBase: 0.05,
    recycleTropic: 0.72,
    recycleTropicWidth: 18,
    recycleMid: 0.28,
    recycleMidLat: 48,
    recycleMidWidth: 12,
    evap: 0.003,
    maxM: 1.6,
    noiseLat: 7,     // ±° к широте пояса
    noiseAmp: 0.18,  // ± доля осадков
    noiseScale: 26   // клеток на крупное пятно
  };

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

  /** Детерминированный шум 2D: значения в узлах + билинейная интерполяция. */
  function hash2(x, y, seed) {
    let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 69069);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function valueNoise(x, y, seed) {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);
    const a = hash2(xi, yi, seed);
    const b = hash2(xi + 1, yi, seed);
    const c = hash2(xi, yi + 1, seed);
    const d = hash2(xi + 1, yi + 1, seed);
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  }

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
  function subsidenceAt(a, max, width) {
    const d = (a - SUB_LAT) / (width || SUB_WIDTH);
    return 1 - (max == null ? SUB_MAX : max) * Math.exp(-d * d);
  }

  /** Пояс западных ветров: чуть больше осадков, чем даёт один перенос. */
  function storminessAt(a, max, width) {
    const d = (a - STORM_LAT) / (width || STORM_WIDTH);
    return 1 + (max == null ? STORM_MAX : max) * Math.exp(-d * d);
  }

  /** Широтная температура воды: океан мягче суши, высоты у него нет. */
  function seaTempAt(lat, heat) {
    const a = Math.min(Math.abs(lat), 90) / 90;
    return 27 - 40 * Math.pow(a, 1.1) + (heat || 0);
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
  function advectSst(land, gw, gh, equator, band, cur, heat) {
    const n = gw * gh;
    const water = [];
    for (let i = 0; i < n; i++) if (!land[i]) water.push(i);
    const count = water.length;
    let sst = new Float32Array(n);
    let next = new Float32Array(n);
    const target = new Float32Array(gh);
    for (let gy = 0; gy < gh; gy++) {
      const t = seaTempAt(latitudeAt(gy, gh, equator, band), heat);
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
   *
   * Порядок проверок — не произвольный: он задаёт, кто кого перебивает.
   *   1. ледник и высокогорье — это высота/холод, они главнее любого пояса;
   *   2. горный пояс — высота выше 1200 м, но только там, где не тундра:
   *      иначе горы съели бы тайгу и холодные степи;
   *   3. дальше — широтный пояс по (T, P).
   *
   * Границы подобраны по распределению суши (доли — в `scripts/tests/biomes.js`):
   * сухой пояс шириной 27° иначе отдавал половину континента четырём похожим
   * оттенкам. Полупустыня и лесостепь — не «ещё цвета», а разрывы в порогах:
   * раньше 120–250 мм и 500–800 мм попадали в соседний класс целиком.
   */
  function classify(temp, precip, altM) {
    if (temp < -10) return BIOME.GLACIER;
    if (altM > 2800) return BIOME.ALPINE;
    if (temp < 0) return BIOME.TUNDRA;
    if (altM > 1200 && temp >= 8) return BIOME.MONTANE;
    if (temp < 8) {
      if (precip >= 400) return BIOME.TAIGA;
      if (precip >= 200) return BIOME.COLD_STEPPE;
      return BIOME.COLD_DESERT;
    }
    if (temp < 20) {
      if (precip >= 1600) return BIOME.TEMPERATE_RAIN;
      if (precip >= 800) return BIOME.FOREST;
      if (precip >= 500) return BIOME.WOODLAND;
      if (precip >= 250) return BIOME.STEPPE;
      if (precip >= 120) return BIOME.SEMI_DESERT;
      return BIOME.COLD_DESERT;
    }
    if (precip >= 1400) return BIOME.RAINFOREST;
    if (precip >= 900) return BIOME.DRY_FOREST;
    if (precip >= 600) return BIOME.SAVANNA;
    if (precip >= 350) return BIOME.TROPICAL_DRY;
    return BIOME.DESERT;
  }

  /**
   * Возврат влаги с суши: доля дождя, которая испаряется обратно. Это не
   * «поправка на красоту», а замена постоянного EVAP: в тропиках лес возвращает
   * большую часть дождя, в субтропиках — почти ничего, поэтому экватор
   * остаётся влажным, а пустынный пояс сухим.
   */
  function recycleAt(lat) {
    const a = Math.min(Math.abs(lat), 90);
    const trop = Math.exp(-(a * a) / (V2.recycleTropicWidth * V2.recycleTropicWidth));
    const d = (a - V2.recycleMidLat) / V2.recycleMidWidth;
    const mid = Math.exp(-d * d);
    return clamp(V2.recycleBase + V2.recycleTropic * trop + V2.recycleMid * mid, 0, 0.94);
  }

  /**
   * Прибрежная поправка температуры для v2. Отдельным проходом, потому что
   * влага потом считается двумя свипами, а температура должна быть одна.
   */
  function coastTempsV2(land, sst, temp, gw, gh, equator, band, heat) {
    for (let gy = 0; gy < gh; gy++) {
      const lat = latitudeAt(gy, gh, equator, band);
      const a = Math.abs(lat);
      const dir = zonalWind(a) >= 0 ? 1 : -1;
      const seaTarget = seaTempAt(lat, heat);
      let lastAnom = 0;
      let inland = 0;
      for (let k = 0; k < gw; k++) {
        const gx = dir > 0 ? k : gw - 1 - k;
        const i = gy * gw + gx;
        if (!land[i]) {
          lastAnom = sst ? sst[i] - seaTarget : 0;
          inland = 0;
          continue;
        }
        inland++;
        if (lastAnom !== 0) {
          const decay = Math.exp(-inland / COAST_DECAY_CELLS);
          temp[i] += lastAnom * COAST_K * decay;
        }
      }
    }
  }

  /**
   * Влага v2: два строковых свипа (сверху вниз и снизу вверх). Каждый свип
   * несёт влагу по зональному ветру и подмешивает её из уже пройденной строки;
   * вдобавок орография считается и по меридиональному ветру, поэтому хребет
   * поперёк ветра тоже даёт дождь и тень. Результаты двух свипов усредняются:
   * так снимается односторонний снос, из-за которого север и юг расходились.
   */
  function buildMoistureV2(opts) {
    const { land, elev, sst, gw, gh, seed, equator, band, heat, wet } = opts;
    const n = gw * gh;
    const pA = new Float32Array(n);
    const mA = new Float32Array(n);
    const pB = new Float32Array(n);
    const mB = new Float32Array(n);
    const seaTargetByRow = new Float32Array(gh);

    for (let gy = 0; gy < gh; gy++) {
      seaTargetByRow[gy] = seaTempAt(latitudeAt(gy, gh, equator, band), heat);
    }

    function sweep(dirY, outP, outM) {
      const yStart = dirY > 0 ? 0 : gh - 1;
      const yEnd = dirY > 0 ? gh : -1;
      for (let gy = yStart; gy !== yEnd; gy += dirY) {
        const lat = latitudeAt(gy, gh, equator, band);
        const a = Math.abs(lat);
        const sign = lat >= 0 ? 1 : -1;
        const dir = zonalWind(a) >= 0 ? 1 : -1;
        const v = meridionalWind(a, sign);
        const seaTarget = seaTargetByRow[gy];
        const xStart = dir > 0 ? 0 : gw - 1;
        const xEnd = dir > 0 ? gw : -1;
        let m = 1;
        let prevE = -1;
        let lastAnom = 0;
        let inland = 0;
        for (let gx = xStart; gx !== xEnd; gx += dir) {
          const i = gy * gw + gx;
          // Перенос из уже пройденной строки (северной при dirY=+1, южной
          // при dirY=-1). На краю листа влага входит с моря.
          const yUp = gy - dirY;
          const cross = yUp >= 0 && yUp < gh ? outM[i - dirY * gw] : m;
          // Меридиональный ветер задаёт, насколько сильно строка берёт влагу
          // у соседней: без этого хребет поперёк ветра почти не даёт тени.
          const crossMix = CROSS_MIX + 0.45 * Math.abs(v);
          m = m * (1 - crossMix) + cross * crossMix;
          const e = elev[i];
          if (!land[i]) {
            const capSea = capacityAt(sst ? sst[i] : seaTarget);
            m = clamp(capSea * wet, 0.12, V2.maxM);
            outM[i] = m;
            outP[i] = Math.min(PRECIP_MAX, OCEAN_COND * capSea * PRECIP_SCALE);
            lastAnom = sst ? sst[i] - seaTarget : 0;
            inland = 0;
            prevE = -1;
            continue;
          }
          inland++;
          const decay = Math.exp(-inland / COAST_DECAY_CELLS);
          let damp = 1;
          if (lastAnom < 0) damp = 1 - 0.8 * clamp(-lastAnom / 8, 0, 1) * decay;
          else if (lastAnom > 0) damp = 1 + 0.25 * clamp(lastAnom / 8, 0, 1) * decay;
          // Шум поясов: не двигает средние, но ломает горизонтальную линейку.
          const n1 = valueNoise(gx / V2.noiseScale, gy / V2.noiseScale, seed);
          const n2 = valueNoise(gx / 11, gy / 11, seed + 17);
          const latJ = clamp(lat + (n1 - 0.5) * 2 * V2.noiseLat, -90, 90);
          const aJ = Math.abs(latJ);
          const belt = subsidenceAt(aJ, SUB_MAX, SUB_WIDTH)
            * storminessAt(aJ, V2.stormMax, V2.stormWidth)
            * (1 + (n2 - 0.5) * 2 * V2.noiseAmp);
          const conv = V2.conv * Math.exp(-(latJ * latJ) / (V2.convWidth * V2.convWidth));
          // Подъём по зональному ветру (как в v1) и по меридиональному.
          const riseX = prevE > 0 && e > prevE ? e - prevE : 0;
          let riseY = 0;
          if (dirY > 0 && v > 0 && gy > 0) {
            const up = elev[i - gw];
            if (up > 0 && e > up) riseY = e - up;
          } else if (dirY < 0 && v < 0 && gy + 1 < gh) {
            const up = elev[i + gw];
            if (up > 0 && e > up) riseY = e - up;
          }
          const rise = riseX + riseY * Math.abs(v);
          const cond = Math.min(0.6, (BASE_COND + conv + Math.min(ORO_MAX, rise * ORO_K)) * belt) * damp;
          const rain = m * cond;
          const recycle = recycleAt(latJ);
          m = Math.min(V2.maxM, Math.max(0, m - rain) * LAND_LEAK + V2.evap * wet + rain * recycle);
          outM[i] = m;
          outP[i] = Math.min(PRECIP_MAX, rain * PRECIP_SCALE);
          prevE = e;
        }
      }
    }

    sweep(1, pA, mA);
    sweep(-1, pB, mB);
    const precip = new Float32Array(n);
    const moist = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      precip[i] = (pA[i] + pB[i]) * 0.5;
      moist[i] = (mA[i] + mB[i]) * 0.5;
    }
    return { precip, moist };
  }

  /**
   * Считает климат.
   *
   * @param {{cell:number, gw:number, gh:number, land:Uint8Array,
   *          elev:ArrayLike<number>, seed?:number,
   *          params?:{equator?:number,heat?:number,wet?:number,v?:number}}} opts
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
    // Нет `v` — старая карта, считаем v1 побитово. Новые карты пишут v: 2.
    const version = Number(p.v) === 2 ? 2 : 1;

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
      sst = advectSst(land, gw, gh, equator, band, currents, version === 2 ? heat : 0);
    }

    // --- влага.
    // v2: возврат влаги + два свипа + шум поясов. v1: прежний строчный проход
    // без recycling — старые карты должны открываться побитово как раньше.
    if (version === 2) {
      coastTempsV2(land, sst, temp, gw, gh, equator, band, heat);
      const mm = buildMoistureV2({
        land,
        elev,
        sst,
        gw,
        gh,
        seed,
        equator,
        band,
        heat,
        wet
      });
      precip.set(mm.precip);
      moist.set(mm.moist);
    } else {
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
      version,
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

  /**
   * Высоты из байтов грубой высоты — без температуры, осадков и течений.
   * Нужны кисти высоты: правка должна быть видна сразу, а полный климат
   * считается по кнопке. Формула та же, что в `build`: квант → сглаживание
   * два прохода → вогнутая шкала.
   */
  const altWork = { n: 0, elev: null, tmp: null, out: null };

  function altitudesFrom(opts) {
    const gw = opts.gw | 0;
    const gh = opts.gh | 0;
    const n = gw * gh;
    if (!n) return new Float32Array(0);
    if (altWork.n !== n) {
      altWork.n = n;
      altWork.elev = new Float32Array(n);
      altWork.tmp = new Float32Array(n);
      altWork.out = new Float32Array(n);
    }
    const elev = altWork.elev;
    const land = opts.land;
    const max = opts.max > 0 ? opts.max : 1;
    const src = opts.elev;
    for (let i = 0; i < n; i++) {
      elev[i] = land && land[i] && src[i] > 0 ? (src[i] / 255) * max : 0;
    }
    const work = { tmp: altWork.tmp, out: altWork.out };
    let smooth = elev;
    for (let pass = 0; pass < 2; pass++) smooth = smoothLand(smooth, land, gw, gh, work);
    const alt = opts.out && opts.out.length === n ? opts.out : new Float32Array(n);
    for (let i = 0; i < n; i++) alt[i] = altitudeOf(smooth[i]);
    return alt;
  }

  /**
   * То же, что `altitudesFrom`, но только для прямоугольника клеток.
   * Нужно кисти высоты: мазок меняет десятки клеток, а не полмиллиона.
   *
   * `opts.rect` — включительно, в координатах сетки. Сглаживание — два
   * прохода по 3 клетки (2 клетки в каждую сторону), поэтому для честного
   * результата внутри rect читаем высоты с запасом 2 клетки; ещё одна
   * клетка запаса гасит погрешность края патча. Формулы и порядок
   * слагаемых — те же, что в `smoothLand`, поэтому значения побитово
   * совпадают с полным пересчётом.
   */
  function altitudesFromRect(opts) {
    const gw = opts.gw | 0;
    const gh = opts.gh | 0;
    const n = gw * gh;
    const land = opts.land;
    const max = opts.max > 0 ? opts.max : 1;
    const src = opts.elev;
    const out = opts.out;
    const r = opts.rect || {};
    const x0 = clamp(r.x0 | 0, 0, gw - 1);
    const y0 = clamp(r.y0 | 0, 0, gh - 1);
    const x1 = clamp(r.x1 | 0, 0, gw - 1);
    const y1 = clamp(r.y1 | 0, 0, gh - 1);
    if (!n || !out || !src || x1 < x0 || y1 < y0) return 0;

    // Два полных прохода сглаживания, поэтому результат в rect зависит от
    // высот в rect ±2. Патч берём на клетку шире: на его краю сглаживание
    // упирается в границу, и эта погрешность не должна дойти до rect.
    const wx0 = Math.max(0, x0 - 3);
    const wy0 = Math.max(0, y0 - 3);
    const wx1 = Math.min(gw - 1, x1 + 3);
    const wy1 = Math.min(gh - 1, y1 + 3);
    const ww = wx1 - wx0 + 1;
    const wh = wy1 - wy0 + 1;

    let a = new Float32Array(ww * wh);
    let b = new Float32Array(ww * wh);
    const tmp = new Float32Array(ww * wh);
    for (let gy = wy0; gy <= wy1; gy++) {
      const grow = gy * gw;
      const lrow = (gy - wy0) * ww;
      for (let gx = wx0; gx <= wx1; gx++) {
        const i = grow + gx;
        a[lrow + (gx - wx0)] = land && land[i] ? Math.fround((src[i] / 255) * max) : 0;
      }
    }

    // Каждый проход — как `smoothLand`: сначала по X, потом по Y.
    for (let pass = 0; pass < 2; pass++) {
      for (let ly = 0; ly < wh; ly++) {
        const lrow = ly * ww;
        for (let lx = 0; lx < ww; lx++) {
          const i = lrow + lx;
          if (!land || !land[(wy0 + ly) * gw + (wx0 + lx)]) continue;
          let sum = a[i] * 2;
          let w = 2;
          if (lx > 0 && land[(wy0 + ly) * gw + (wx0 + lx - 1)]) { sum += a[i - 1]; w++; }
          if (lx + 1 < ww && land[(wy0 + ly) * gw + (wx0 + lx + 1)]) { sum += a[i + 1]; w++; }
          tmp[i] = sum / w;
        }
      }
      for (let ly = 0; ly < wh; ly++) {
        const lrow = ly * ww;
        for (let lx = 0; lx < ww; lx++) {
          const i = lrow + lx;
          if (!land || !land[(wy0 + ly) * gw + (wx0 + lx)]) continue;
          let sum = tmp[i] * 2;
          let w = 2;
          if (ly > 0 && land[(wy0 + ly - 1) * gw + (wx0 + lx)]) { sum += tmp[i - ww]; w++; }
          if (ly + 1 < wh && land[(wy0 + ly + 1) * gw + (wx0 + lx)]) { sum += tmp[i + ww]; w++; }
          b[i] = sum / w;
        }
      }
      const t = a;
      a = b;
      b = t;
    }

    for (let gy = y0; gy <= y1; gy++) {
      const grow = gy * gw;
      const lrow = (gy - wy0) * ww;
      for (let gx = x0; gx <= x1; gx++) {
        const i = grow + gx;
        if (!land || !land[i]) {
          out[i] = 0;
          continue;
        }
        out[i] = altitudeOf(a[lrow + (gx - wx0)]);
      }
    }
    return (x1 - x0 + 1) * (y1 - y0 + 1);
  }

  AF.Climate = {
    build,
    estimate,
    altitudesFrom,
    altitudesFromRect,
    classify,
    latitudeAt,
    latitudeAtY,
    zonalWind,
    seaTempAt,
    temperatureAt,
    altitudeOf,
    ALT_BASE,
    BIOME,
    BIOME_LABELS,
    MAX_ALT
  };
})();
