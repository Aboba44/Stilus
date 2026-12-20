/*
 * Климат: широтные пояса, ветры, влага, осадки и биомы на грубой сетке
 * гидросети (`Hydro.pickCell`: 2–24 px).
 *
 * Общие поля для рек, болот, биомов, просмотра и экспорта. На карте
 * 1600×1000 сетка содержит 0,4 млн клеток, на 6000×4000 — 0,96 млн.
 * Шаг и начало координат общие для мира и не зависят от окна просмотра.
 *
 * Годовая v5 использует climate-transport.js и ocean-flow.js. Модели
 * v1–4 воспроизводят сохранённые карты до явного обновления.
 */
(function () {
  'use strict';

  const AF = (window.AF = window.AF || {});
  if (!AF.ClimateTransport && typeof require === 'function') require('./climate-transport');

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
  const MAX_ALT = 3200;     // м при elev = 1 и верхняя граница прежних карт
  const HIGH_ALT = 9000;    // v5 сохраняет поднятия выше нормированной поверхности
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

  // --- модель v2. Старые карты без `params.climate.v` считаются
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
        // Пять одинаковых клеток уже обеспечивают большинство в окне 3×3.
        if (x && y && x + 1 < gw && y + 1 < gh && land[i-1] && land[i+1] && land[i-gw] && land[i+gw] &&
            biome[i-1] === biome[i] && biome[i+1] === biome[i] && biome[i-gw] === biome[i] && biome[i+gw] === biome[i]) {
          dst[i] = biome[i];
          continue;
        }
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
  function altitudeOf(elev, version = 1) {
    if (!(elev > 0)) return 0;
    if (version >= 5 && elev > 1) {
      const t = (elev - ALT_BASE) / (1 - ALT_BASE);
      return Math.min(HIGH_ALT, MAX_ALT * t * t * t);
    }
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
  function seaTempAt(lat, heat, version = 1) {
    const a = Math.min(Math.abs(lat), 90) / 90;
    if (version >= 5) {
      // Температура равновесия до обмена между соседями. У тропиков
      // градиент мал, сильнее всего он у фронта умеренных широт.
      // Три плавных перехода проверены по поясам OISST 1991–2020.
      const degrees = a * 90;
      return 28.4 - 3.8 * smoothstep((degrees - 8) / 24) -
        16.5 * smoothstep((degrees - 25) / 26) - 13 * smoothstep((degrees - 48) / 34) + (heat || 0);
    }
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
  function temperatureAt(lat, altM, heat, version = 1) {
    return latitudeTemp(lat, heat, version) - (LAPSE * altM) / 1000;
  }

  /**
   * Широтная часть температуры. a^1.5 = a·√a — то же число, но без Math.pow
   * (он в разы дороже корня и вызывается на каждую строку).
   */
  function latitudeTemp(lat, heat, version = 1) {
    const a = Math.min(Math.abs(lat), 90) / 90;
    if (version >= 5) return 27.5 - 56 * Math.pow(a, 2.1) + heat;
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
  function classify(temp, precip, altM, dryMonths = 0, version = 1) {
    if (temp < -10) return BIOME.GLACIER;
    if (version >= 6) {
      // Годовые карты без месячных данных. Граница леса здесь
      // приближённая, высота сама по себе не исключает лес.
      if (temp < 0 && altM > 1800) return BIOME.ALPINE;
    } else if (altM > 2800) return BIOME.ALPINE;
    if (temp < 0) return BIOME.TUNDRA;
    if (version < 6 && altM > 1200 && temp >= 8) return BIOME.MONTANE;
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
    if (precip >= 1400 && dryMonths < 3) return BIOME.RAINFOREST;
    if (precip >= 900 && dryMonths < 5) return BIOME.DRY_FOREST;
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
  function coastTempsV2(land, sst, temp, gw, gh, equator, band, heat, ocean) {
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
          lastAnom = sst ? sst[i] - (ocean ? Math.max(seaTarget, freezingPoint(ocean.kind[i])) : seaTarget) : 0;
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
    const { land, elev, sst, ocean, gw, gh, seed, equator, band, heat, wet, version } = opts;
    const subsidence = version >= 3 ? 0.87 : SUB_MAX;
    const beltWidth = version >= 3 ? 15 : SUB_WIDTH;
    const coastalReach = version >= 3 ? 2 * COAST_DECAY_CELLS : COAST_DECAY_CELLS;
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
        // Во влажных тропиках растительность возвращает воду в воздух и
        // в глубине суши. Вне этого пояса сохраняется фоновое испарение.
        const landEvap = V2.evap * wet * (version >= 3 ? 1 + 1.5 * Math.exp(-((lat / 15) ** 2)) : 1);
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
            lastAnom = sst ? sst[i] - (ocean ? Math.max(seaTarget, freezingPoint(ocean.kind[i])) : seaTarget) : 0;
            inland = 0;
            prevE = -1;
            continue;
          }
          inland++;
          const decay = Math.exp(-inland / coastalReach);
          // Над холодным течением приземный воздух устойчив, над тёплым
          // легче поднимается. Учитываем аномалию фактической воды по ветру.
          let damp = 1;
          if (version >= 3) {
            damp += (lastAnom < 0 ? 0.95 : 0.65) * clamp(lastAnom / 3, -1, 1) * decay;
          } else if (lastAnom < 0) damp -= 0.8 * clamp(-lastAnom / 8, 0, 1) * decay;
          else if (lastAnom > 0) damp += 0.25 * clamp(lastAnom / 8, 0, 1) * decay;
          // Шум поясов: не двигает средние, но ломает горизонтальную линейку.
          const n1 = valueNoise(gx / V2.noiseScale, gy / V2.noiseScale, seed);
          const n2 = valueNoise(gx / 11, gy / 11, seed + 17);
          const latJ = clamp(lat + (n1 - 0.5) * 2 * V2.noiseLat, -90, 90);
          const aJ = Math.abs(latJ);
          const belt = subsidenceAt(aJ, subsidence, beltWidth)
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
          m = Math.min(V2.maxM, Math.max(0, m - rain) * LAND_LEAK + landEvap + rain * recycle);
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

  // Сезонная модель v1. Постоянные таблицы привязаны к календарю, июль = 6.
  const JULY = Float64Array.from({ length: 12 }, (_, m) => Math.cos((m - 6) * Math.PI / 6));
  const EQUINOX = Float64Array.from({ length: 12 }, (_, m) => -Math.cos((m - 6) * Math.PI / 3));
  const COAST_CLASSES = 32;

  // Без карты солёности для малых озёр берём пресную воду, для морей — морскую.
  function freezingPoint(kind) { return kind === AF.OceanFlow.LAKE ? 0 : -1.8; }

  // Ответ перемешанного слоя на годовую гармонику нагрева: амплитуда
  // уменьшается в sqrt(1+(ωτ)²) раз, запаздывание равно atan(ωτ).
  // τ в месяцах — параметры модели мелкого озера, внутреннего моря и океана.
  function surfaceSeasons(cl, tilt) {
    // Двенадцать месячных поправок и их максимальный модуль.
    const rows = new Float32Array(cl.gh * 4 * 13);
    const omega = Math.PI / 6, forcing = Math.sin(tilt * Math.PI / 180);
    const { OCEAN, INLAND_SEA, LAKE } = AF.OceanFlow;
    for (let y = 0; y < cl.gh; y++) {
      const lat = latitudeAt(y, cl.gh, cl.equator, cl.band) * Math.PI / 180;
      for (const kind of [OCEAN, INLAND_SEA, LAKE]) {
        const tau = kind === OCEAN ? 2.5 : kind === INLAND_SEA ? 1.5 : 0.65;
        const amplitude = 25 * forcing * Math.sin(lat) / Math.hypot(1, omega * tau);
        const lag = Math.atan(omega * tau);
        const row = (y * 4 + kind) * 13;
        for (let m = 0; m < 12; m++) {
          rows[row + m] = amplitude * Math.cos((m - 6) * omega - lag);
          rows[row + 12] = Math.max(rows[row + 12], Math.abs(rows[row + m]));
        }
      }
    }
    return rows;
  }

  // Тепловая инерция водоёма растёт с его линейным размером. Стартовая
  // дистанция ослабляет малые озёра в том же экспоненциальном законе,
  // которым морское влияние убывает по мере удаления от берега.
  function waterDistances(land, gw, reach) {
    const distance = new Uint8Array(land.length).fill(255);
    const queue = new Int32Array(land.length);
    for (let start = 0; start < land.length; start++) {
      if (land[start] || distance[start] !== 255) continue;
      let count = 0;
      function visit(i) {
        if (!land[i] && distance[i] === 255) {
          distance[i] = 0;
          queue[count++] = i;
        }
      }
      visit(start);
      for (let k = 0; k < count; k++) {
        const i = queue[k], x = i % gw;
        if (x > 0) visit(i - 1);
        if (x + 1 < gw) visit(i + 1);
        if (i >= gw) visit(i - gw);
        if (i + gw < land.length) visit(i + gw);
      }
      const weight = Math.min(1, Math.sqrt(count) / (4 * reach));
      const penalty = Math.min(254, Math.round(-reach * Math.log(weight)));
      for (let k = 0; k < count; k++) distance[queue[k]] = penalty;
    }
    return distance;
  }

  // Контраст сезонного нагрева суши и воды по обе стороны точки.
  // Интегральная маска даёт среднюю долю суши в любом окне за четыре чтения.
  function buildSeasonWind(cl, tilt) {
    const { gw, gh, land, equator, band } = cl, stride = gw + 1;
    const integral = new Uint32Array(stride * (gh + 1));
    for (let y = 0; y < gh; y++) {
      let sum = 0;
      for (let x = 0; x < gw; x++) {
        sum += land[y*gw+x] ? 1 : 0;
        integral[(y+1)*stride+x+1] = integral[y*stride+x+1] + sum;
      }
    }
    const contrastX = new Int8Array(land.length), contrastY = new Int8Array(land.length);
    const east = new Float32Array(gh), south = new Float32Array(gh), amplitude = new Float32Array(gh);
    const radius = Math.max(2, Math.round(Math.min(gw,gh)*0.055));
    function mean(x0,y0,x1,y1) {
      return (integral[y1*stride+x1]-integral[y0*stride+x1]-integral[y1*stride+x0]+integral[y0*stride+x0]) /
        ((x1-x0)*(y1-y0));
    }
    for (let y = 0; y < gh; y++) {
      const lat = latitudeAt(y,gh,equator,band);
      east[y] = zonalWind(Math.abs(lat));
      south[y] = meridionalWind(Math.abs(lat),Math.sign(lat));
      amplitude[y] = 5.5 * Math.sin(tilt*Math.PI/180) * Math.sin(lat*Math.PI/180);
      const top = Math.max(0,y-radius), bottom = Math.min(gh,y+radius+1);
      for (let x = 0; x < gw; x++) {
        const left = Math.max(0,x-radius), right = Math.min(gw,x+radius+1), i = y*gw+x;
        contrastX[i] = Math.round(127*(mean(x,top,right,bottom)-mean(left,top,x+1,bottom)));
        contrastY[i] = Math.round(127*(mean(left,y,right,bottom)-mean(left,top,right,y+1)));
      }
    }
    return { contrastX, contrastY, east, south, amplitude };
  }

  function windAt(cl, i, month = -1) {
    const y = Math.floor(i/cl.gw), wind = cl.seasons?.wind || cl.wind;
    if (wind?.u) {
      const s = month < 0 ? 0 : JULY[month];
      return { x: (wind.u[i] + wind.du[i] * s) / wind.scale, y: (wind.v[i] + wind.dv[i] * s) / wind.scale };
    }
    if (wind) {
      const f = month < 0 ? 0 : wind.amplitude[y]*JULY[month]/127;
      return { x:wind.east[y]+wind.contrastX[i]*f, y:wind.south[y]+wind.contrastY[i]*f };
    }
    const lat = latitudeAt(y,cl.gh,cl.equator,cl.band);
    return { x:zonalWind(Math.abs(lat)), y:meridionalWind(Math.abs(lat),Math.sign(lat)) };
  }

  // В v5 годовой источник — преобладающий из двух переносов. Поправка
  // смешанная. В прежних версиях берём последнюю воду по зональному ветру.
  function coastalEffect(cl, i, month = -1) {
    if (cl.air) {
      const change = month >= 0 && cl.air.thermal ? JULY[month] * cl.air.thermal[i] / 100 : 0;
      return { source: cl.air.source[i], delta: cl.air.delta[i] + change };
    }
    const y=Math.floor(i/cl.gw), x=i%cl.gw, lat=latitudeAt(y,cl.gh,cl.equator,cl.band);
    const step=zonalWind(Math.abs(lat))>=0 ? -1 : 1;
    for (let col=x+step; col>=0 && col<cl.gw; col+=step) {
      const source=y*cl.gw+col;
      if (cl.land[source]) continue;
      let normal=seaTempAt(lat,cl.version>=2 ? cl.heat : 0);
      if (cl.ocean) normal=Math.max(normal,freezingPoint(cl.ocean.kind[source]));
      const anomaly=cl.sst ? cl.sst[source]-normal : 0;
      return { source, delta:anomaly*COAST_K*Math.exp(-Math.abs(col-x)/COAST_DECAY_CELLS) };
    }
    return {source:-1,delta:0};
  }

  function upwellingAt(cl, i, month = -1) {
    const ocean = cl.ocean;
    if (!ocean?.upwelling || !ocean.kind[i]) return NaN;
    const swing = month >= 0 && ocean.upwellingSwing ? ocean.upwellingSwing[i] * JULY[month] : 0;
    return Math.max(0, (ocean.upwelling[i] + swing) / 20);
  }

  // Два крайних сезонных переноса. Влага приходит из двух наветренных
  // клеток пропорционально компонентам ветра. Подъём воздуха отдаёт часть
  // запаса на склон, так что за следующим гребнем запас уже меньше.
  function seasonalRain(cl, wind, tilt, inland, rainSwing) {
    const { gw, gh, land, alt } = cl, n = land.length;
    const fractionX = new Float32Array(n), upstream = new Int8Array(n);
    const loss = new Float32Array(n), vapour = new Float32Array(n);
    const january = new Float32Array(n), belt = new Float32Array(gh);
    for (const sign of [-1,1]) {
      for (let y = 0; y < gh; y++) {
        const lat = latitudeAt(y,gh,cl.equator,cl.band);
        const a = Math.abs(lat-sign*tilt*0.5);
        belt[y] = 0.18+2.2*Math.exp(-((a/14)**2))+0.95*Math.exp(-(((a-49)/13)**2));
        const swing = sign*wind.amplitude[y]/127;
        for (let x = 0; x < gw; x++) {
          const i=y*gw+x, u=wind.east[y]+wind.contrastX[i]*swing, v=wind.south[y]+wind.contrastY[i]*swing;
          const dx=u>=0 ? -1 : 1, dy=v>=0 ? -1 : 1;
          const horizontal=Math.abs(u)/(Math.abs(u)+Math.abs(v)||1);
          const hx=x+dx>=0 && x+dx<gw, hy=y+dy>=0 && y+dy<gh;
          upstream[i]=(hx ? dx<0 ? 1 : 2 : 0) | (hy ? dy<0 ? 4 : 8 : 0);
          fractionX[i]=horizontal;
          const before=horizontal*(hx ? alt[i+dx] : 0)+(1-horizontal)*(hy ? alt[i+dy*gw] : 0);
          loss[i]=clamp(0.065+(alt[i]-before)/1600,0.025,0.72);
          vapour[i]=land[i] ? 0.35 : 1;
        }
      }
      // Четыре направления обхода позволяют воздуху обойти выступ берега.
      for (let pass=0;pass<4;pass++) {
        for (let row=0;row<gh;row++) {
          const y=pass&2 ? gh-1-row : row;
          for (let col=0;col<gw;col++) {
            const x=pass&1 ? gw-1-col : col, i=y*gw+x, flags=upstream[i];
            const vx=flags&1 ? vapour[i-1] : flags&2 ? vapour[i+1] : 0.72;
            const vy=flags&4 ? vapour[i-gw] : flags&8 ? vapour[i+gw] : 0.72;
            const air=vy+fractionX[i]*(vx-vy);
            if (land[i]) vapour[i]=air*(1-loss[i])+0.012;
            else vapour[i]=air+(1-air)*(1-inland[i]/(COAST_CLASSES-1));
            if (pass===3) {
              const rain=belt[y]*loss[i]*(0.08+air);
              if (sign<0) january[i]=rain;
              else rainSwing[i]=Math.round(100*clamp((rain-january[i])/(rain+january[i]),-0.74,0.74));
            }
          }
        }
      }
    }
  }

  function buildSeasons(cl, tilt, version = cl.seasons?.version ?? AF.Climate.SEASON_VERSION, runoffField) {
    const { gw, gh, land, alt, equator, band } = cl;
    const n = gw * gh;
    // Расстояние до воды в клетках, два прохода Манхэттена. После
    // квантования этот же байт задаёт амплитуду и запаздывание температуры.
    const reach = Math.max(2, Math.min(gw, gh) * 0.045);
    const inland = cl.air?.inland ?? (version >= 2 ? waterDistances(land, gw, reach) : Uint8Array.from(land, v => v ? 255 : 0));
    if (!cl.air) {
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
      const i = y * gw + x;
      if (x) inland[i] = Math.min(inland[i], inland[i - 1] + 1);
      if (y) inland[i] = Math.min(inland[i], inland[i - gw] + 1);
    }
    for (let y = gh - 1; y >= 0; y--) for (let x = gw - 1; x >= 0; x--) {
      const i = y * gw + x;
      if (x + 1 < gw) inland[i] = Math.min(inland[i], inland[i + 1] + 1);
      if (y + 1 < gh) inland[i] = Math.min(inland[i], inland[i + gw] + 1);
    }
    const classes = Uint8Array.from({ length: 256 }, (_, d) =>
      Math.round((COAST_CLASSES - 1) * (1 - Math.exp(-d / reach))));
    for (let i = 0; i < n; i++) inland[i] = classes[inland[i]];
    }

    const rows = gh * COAST_CLASSES;
    const temperature = new Float32Array(rows * 12);
    const peak = new Float32Array(rows);
    const warmRainWeight = new Float32Array(rows);
    const twiceYearly = new Float32Array(gh);
    const rainSwing = cl.air?.rainSwing ?? new Int8Array(n);
    const firstSolstice = new Float32Array(gw);
    const forcing = Math.sin(tilt * Math.PI / 180);
    for (let y = 0; y < gh; y++) {
      const lat = latitudeAt(y, gh, equator, band);
      const latitude = Math.sin(lat * Math.PI / 180);
      twiceYearly[y] = 0.24 * Math.min(1, forcing / 0.4) * Math.exp(-((lat / 14) ** 2));
      for (let c = 0; c < COAST_CLASSES; c++) {
        const row = y * COAST_CLASSES + c, continental = c / (COAST_CLASSES - 1);
        const amplitude = latitude * forcing * (cl.air ? 11 + 41 * continental : 12 + 58 * continental);
        const lag = 0.95 * (1 - continental);
        for (let m = 0; m < 12; m++) {
          const offset = amplitude * Math.cos((m - 6 - lag) * Math.PI / 6);
          temperature[row * 12 + m] = offset;
          peak[row] = Math.max(peak[row], offset);
        }
        // При максимуме ровно на месяце у двух полугодий равная граничная
        // температура. Выбираем шесть последовательных месяцев с максимумом суммы.
        let best = -Infinity;
        for (let start = 0; start < 12; start++) {
          let warmth = 0, weight = 0;
          for (let j = 0; j < 6; j++) {
            const m = (start + j) % 12;
            warmth += temperature[row * 12 + m];
            weight += JULY[m] / 12;
          }
          if (warmth > best) { best = warmth; warmRainWeight[row] = weight; }
        }
      }

      // Два переноса от источников влаги при крайних положениях поясов.
      // Отношение, а не абсолютные осадки, распределяет годовой итог по месяцам.
      if (version >= 3) continue;
      for (const sign of [-1, 1]) {
        const shifted = lat - sign * tilt * 0.5;
        const a = Math.abs(shifted), dir = zonalWind(a) >= 0 ? 1 : -1;
        const belt = 0.18 + 2.2 * Math.exp(-((a / 14) ** 2)) +
          0.95 * Math.exp(-(((a - 49) / 13) ** 2));
        let vapour = 1, previous = 0;
        for (let k = 0; k < gw; k++) {
          const x = dir > 0 ? k : gw - 1 - k, i = y * gw + x;
          const rise = clamp((alt[i] - previous) / 650, -0.75, 1.5);
          if (!land[i]) vapour += (1 - vapour) * (1 - inland[i] / (COAST_CLASSES - 1));
          const rain = belt * (0.32 + 0.68 * vapour) * (1 + 0.5 * rise);
          if (sign < 0) firstSolstice[x] = rain;
          else rainSwing[i] = Math.round(100 * clamp((rain - firstSolstice[x]) /
            (rain + firstSolstice[x]), -0.74, 0.74));
          vapour = Math.max(0.08, vapour * (1 - (1 + Math.max(0, rise)) / Math.max(5, reach)));
          previous = alt[i];
        }
      }
    }
    const surface = cl.surface ?? (cl.ocean ? surfaceSeasons(cl, tilt) : null);
    const wind = cl.settings ? cl.wind : version >= 3 ? buildSeasonWind(cl,tilt) : null;
    if (!cl.air && wind && tilt > 0) seasonalRain(cl,wind,tilt,inland,rainSwing);
    const seasons = { version, tilt, inland, temperature, peak, warmRainWeight, rainSwing, twiceYearly, surface, wind };
    if (cl.air?.thermal) seasons.thermal = cl.air.thermal;
    if (version >= 4) buildSoil(cl, seasons, runoffField);
    return seasons;
  }

  // Доступная растениям вода в корнеобитаемом слое равнины, мм.
  const SOIL_CAPACITY = 150;

  // Месячный коэффициент формулы Удена: внеземная радиация при выбранном
  // наклоне оси, теплота испарения 2,45 МДж/кг, 12 равных месяцев.
  function evaporationFactors(cl, tilt) {
    const radians = Math.PI / 180;
    const factors = new Float32Array(cl.gh * 12);
    for (let y = 0; y < cl.gh; y++) {
      const lat = latitudeAt(y, cl.gh, cl.equator, cl.band) * radians;
      for (let m = 0; m < 12; m++) {
        const declination = Math.asin(Math.sin(tilt * radians) * JULY[m]);
        const noon = Math.sin(lat) * Math.sin(declination);
        const swing = Math.cos(lat) * Math.cos(declination);
        const sunset = Math.acos(clamp(-noon / Math.max(1e-12, swing), -1, 1));
        const radiation = (1440 / Math.PI) * 0.082 * (sunset * noon + swing * Math.sin(sunset));
        factors[y * 12 + m] = Math.max(0, radiation) * (365 / 12) / 245;
      }
    }
    return factors;
  }

  // Равновесный повторяющийся год. За месяц запас меняется на дождь минус
  // спрос, с ограничениями 0 и ёмкость. Годовое преобразование имеет вид
  // clamp(начало + сумма, низ, верх). При избытке фиксированная точка —
  // итог прохода от полной ёмкости, при дефиците — от пустой.
  function soilCycle(rain, demand, stores, capacity = SOIL_CAPACITY) {
    let net = 0;
    for (let m = 0; m < 12; m++) net += rain[m] - demand[m];
    let store = net > 0 ? capacity : 0;
    for (let m = 0; m < 12; m++) store = clamp(store + rain[m] - demand[m], 0, capacity);
    let dryMonths = 0;
    for (let m = 0; m < 12; m++) {
      const available = store + rain[m];
      if (demand[m] >= 20 && available < 0.65 * demand[m]) dryMonths++;
      store = clamp(available - demand[m], 0, capacity);
      stores[m] = store;
    }
    return dryMonths;
  }

  // Миллиметры водного эквивалента. Избыток сверх сезонного снега переходит
  // в многолетний лёд. Формула градусо-дней даёт 3 мм на градус за сутки.
  const SNOW_LIMIT = 1200;
  const meltCapacity = temp => Math.max(0, temp) * (365 / 12 * 3);
  const snowfall = (precip, temp) => precip * clamp((2 - temp) / 4, 0, 1);

  function snowCycle(precip, temperatures, liquid, cover, melt) {
    let net = 0, low = 0, high = SNOW_LIMIT;
    for (let m = 0; m < 12; m++) {
      const solid = snowfall(precip[m], temperatures[m]);
      const capacity = meltCapacity(temperatures[m]);
      liquid[m] = precip[m] - solid;
      cover[m] = solid;
      melt[m] = capacity;
      const change = solid - capacity;
      net += change;
      low = clamp(low + change, 0, SNOW_LIMIT);
      high = clamp(high + change, 0, SNOW_LIMIT);
    }
    let pack = net > 0 ? high : low;
    const december = pack;
    for (let m = 0; m < 12; m++) {
      pack += cover[m];
      melt[m] = Math.min(pack, melt[m]);
      liquid[m] += melt[m];
      pack = Math.min(SNOW_LIMIT, pack - melt[m]);
      cover[m] = pack;
    }
    return december;
  }

  // На равнине 8% жидкой воды сразу уходит с поверхности. Избыток из полного
  // корнеобитаемого слоя питает медленный сток с месячным остатком 65%.
  function drainageCycle(liquid, infiltration, demand, stores, runoff, capacity = SOIL_CAPACITY) {
    const retained = 0.65;
    let aquifer = 0;
    for (let m = 0; m < 12; m++) {
      const before = stores[(m + 11) % 12];
      runoff[m] = Math.max(0, before + infiltration[m] - demand[m] - capacity);
      aquifer = retained * (aquifer + runoff[m]);
    }
    aquifer /= 1 - retained ** 12;
    for (let m = 0; m < 12; m++) {
      aquifer += runoff[m];
      runoff[m] = (1 - retained) * aquifer + liquid[m] - infiltration[m];
      aquifer *= retained;
    }
  }

  // Оценка ёмкости в мм. Склоны быстрее отводят воду, вогнутое дно
  // дольше удерживает влагу. rect — включительные координаты общей
  // сетки. Читаем соседей за границей участка, записываем только участок.
  function soilStorage(cl, rect) {
    const { gw, gh, land, alt, settings } = cl;
    const x0 = Math.max(0, rect?.x0 ?? 0), y0 = Math.max(0, rect?.y0 ?? 0);
    const x1 = Math.min(gw - 1, rect?.x1 ?? gw - 1), y1 = Math.min(gh - 1, rect?.y1 ?? gh - 1);
    if (x1 < x0 || y1 < y0) return new Uint8Array(0);
    const width = x1 - x0 + 1;
    const capacity = new Uint8Array(width * (y1 - y0 + 1));
    const km = settings.widthKm / gw;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = y * gw + x;
      if (!land[i]) continue;
      const a = alt[i];
      const w = x && land[i-1] ? alt[i-1] : a, e = x+1 < gw && land[i+1] ? alt[i+1] : a;
      const n = y && land[i-gw] ? alt[i-gw] : a, s = y+1 < gh && land[i+gw] ? alt[i+gw] : a;
      const slope = Math.max(0, a - Math.min(w, e, n, s)) / km;
      const hollow = Math.max(0, (w + e + n + s) * 0.25 - a) / km;
      capacity[(y - y0) * width + x - x0] =
        Math.round(SOIL_CAPACITY + 80 * hollow / (hollow + 3) - 100 * slope / (slope + 6));
    }
    return capacity;
  }

  function buildSoil(cl, seasons, runoffField) {
    const initialize = !seasons.soil;
    const soil = seasons.soil ??= { factors: evaporationFactors(cl,seasons.tilt),
      moisture: new Uint8Array(cl.land.length * 12), dryMonths: new Uint8Array(cl.land.length) };
    const { factors, moisture, dryMonths } = soil;
    if (initialize && (cl.settings?.preset === 'realistic' || cl.version >= 6)) {
      if (cl.settings?.preset === 'realistic') soil.capacity = soilStorage(cl);
      if (cl.version >= 6) soil.humidity = new Uint8Array(cl.land.length);
      soil.growing = new Uint8Array(cl.land.length);
      soil.snowMonths = new Uint8Array(cl.land.length);
    }
    const rain = new Float64Array(12), demand = new Float64Array(12), stores = new Float64Array(12);
    if (initialize && seasons.version >= 5) seasons.snow = { december: new Float32Array(cl.land.length) };
    const snow = seasons.snow;
    const temps = new Float64Array(12), liquid = new Float64Array(12), pack = new Float64Array(12);
    const melt = new Float64Array(12), runoff = new Float64Array(12);
    for (let i = 0; i < cl.land.length; i++) {
      if (!cl.land[i]) continue;
      const y = Math.floor(i / cl.gw), row = (y * COAST_CLASSES + seasons.inland[i]) * 12;
      const capacity = soil.capacity ? soil.capacity[i] : SOIL_CAPACITY;
      const capture = soil.capacity ? clamp(0.92 + (capacity - SOIL_CAPACITY) * 0.002, 0.7, 0.98) : 0.92;
      const annual = cl.temp[i], meanRain = cl.precip[i] / 12;
      const swing = seasons.rainSwing[i] / 100, twice = seasons.twiceYearly[y];
      const thermal = seasons.thermal?.[i] ?? 0;
      // Верхняя оценка размаха позволяет пропустить снежный цикл
      // там, где даже самый холодный месяц теплее границы снегопада.
      const maySnow = snow && annual - seasons.peak[row / 12] - Math.abs(thermal) / 100 < 2;
      for (let m = 0; m < 12; m++) {
        const temp = annual + seasons.temperature[row + m] + thermal * JULY[m] / 100;
        temps[m] = temp;
        demand[m] = Math.max(0, temp + 5) * factors[y * 12 + m];
        const water = meanRain * rainFraction(swing, twice, m);
        if (snow && !maySnow) {
          liquid[m] = water;
          rain[m] = capture * water;
        } else rain[m] = water;
      }
      if (maySnow) {
        const december = snowCycle(rain, temps, liquid, pack, melt);
        if (initialize) snow.december[i] = december;
        for (let m = 0; m < 12; m++) rain[m] = capture * liquid[m];
      }
      const dry = soilCycle(rain, demand, stores, capacity);
      if (runoffField && snow) {
        drainageCycle(liquid,rain,demand,stores,runoff,capacity);
        for (let m = 0; m < 12; m++) runoffField[i * 12 + m] = Math.round(10 * runoff[m]);
      }
      if (initialize) {
        dryMonths[i] = dry;
        for (let m = 0; m < 12; m++) moisture[i * 12 + m] = Math.round(100 * stores[m] / capacity);
        if (soil.growing) {
          let growing = 0, snowy = 0, pet = 0;
          for (let m = 0; m < 12; m++) {
            pet += demand[m];
            if (maySnow && pack[m] >= 20) snowy++;
            else if (temps[m] >= 10) growing++;
          }
          soil.growing[i] = growing;
          soil.snowMonths[i] = snowy;
          // Осадки / потенциальное испарение в сотых долях. Холодная
          // тайга и жаркая степь расходуют один и тот же дождь по-разному.
          if (soil.humidity) soil.humidity[i] = Math.min(255, Math.round(100 * cl.precip[i] / Math.max(1, pet)));
        }
      }
    }
  }

  function localRunoff(cl) {
    const runoff = new Uint16Array(cl.land.length * 12);
    buildSoil(cl,cl.seasons,runoff);
    return runoff;
  }

  function rainFraction(swing, twice, month) {
    return 1 + swing * JULY[month] + twice * EQUINOX[month];
  }

  function monthlyRain(annual, seasons, i, y, month) {
    return annual / 12 * rainFraction(seasons.rainSwing[i] / 100, seasons.twiceYearly[y], month);
  }

  // Зональная сезонность и дополнительный перенос тепла с моря имеют
  // нулевое среднее. Снег, почва и «Что здесь?» читают один месячный ряд.
  function monthlyTemperature(annual, seasons, i, start, month) {
    const base = annual + seasons.temperature[start + month];
    return seasons.thermal ? base + seasons.thermal[i] * JULY[month] / 100 : base;
  }

  function surfaceTemperature(cl, i, month, normal = false) {
    const kind = cl.ocean?.kind[i];
    if (!kind) return NaN;
    const y = Math.floor(i / cl.gw), freeze = freezingPoint(kind);
    const mean = normal ? Math.max(freeze, seaTempAt(latitudeAt(y, cl.gh, cl.equator, cl.band), cl.heat, cl.version)) : cl.sst[i];
    if (month < 0) return mean;
    const row = (y * 4 + kind) * 13, cycle = cl.seasons?.surface;
    if (!cycle) return NaN;
    // Вблизи замерзания сжимаем обе половины цикла одинаково:
    // жидкая вода не переохлаждается, а среднее совпадает с годовым.
    const swing = normal ? 0 : (cl.ocean.thermal?.[i] || 0) / 100;
    const amplitude = cycle[row + 12] + Math.abs(swing);
    const scale = amplitude ? Math.min(1, (mean - freeze) / amplitude) : 1;
    return Math.max(freeze, mean + (cycle[row + month] + swing * JULY[month]) * scale);
  }

  function seasonalValue(cl, i, key, month = -1) {
    if (key === 'sst') return surfaceTemperature(cl, i, month);
    if (month < 0 && (key === 'temp' || key === 'precip')) return cl[key][i];
    const s = cl.seasons;
    if (!s) return NaN;
    const y = Math.floor(i / cl.gw), row = y * COAST_CLASSES + s.inland[i];
    if (key === 'snow' || key === 'melt') {
      if (!s.snow || !cl.land[i]) return NaN;
      let pack = s.snow.december[i], sum = 0;
      const end = month < 0 ? 11 : month;
      for (let m = 0; m <= end; m++) {
        const temp = monthlyTemperature(cl.temp[i], s, i, row * 12, m);
        pack += snowfall(monthlyRain(cl.precip[i],s,i,y,m),temp);
        const melted = Math.min(pack,meltCapacity(temp));
        pack = Math.min(SNOW_LIMIT, pack - melted);
        const value = key === 'snow' ? pack : melted;
        if (month === m) return value;
        sum += value;
      }
      return key === 'snow' ? sum / 12 : sum;
    }
    if (key === 'soil' || key === 'minSoil' || key === 'pet') {
      if (!s.soil || !cl.land[i]) return NaN;
      if (key === 'minSoil') {
        let minimum = 100;
        for (let m = 0; m < 12; m++) minimum = Math.min(minimum, s.soil.moisture[i * 12 + m]);
        return minimum;
      }
      if (month >= 0) return key === 'soil' ? s.soil.moisture[i * 12 + month] :
        Math.max(0, monthlyTemperature(cl.temp[i], s, i, row * 12, month) + 5) * s.soil.factors[y * 12 + month];
      let sum = 0;
      if (key === 'soil') {
        for (let m = 0; m < 12; m++) sum += s.soil.moisture[i * 12 + m];
      } else {
        for (let m = 0; m < 12; m++) {
          sum += Math.max(0, monthlyTemperature(cl.temp[i], s, i, row * 12, m) + 5) * s.soil.factors[y * 12 + m];
        }
      }
      return key === 'soil' ? sum / 12 : sum;
    }
    if (key === 'temp') return monthlyTemperature(cl.temp[i], s, i, row * 12, month);
    const swing = s.rainSwing[i] / 100;
    if (key === 'precip') return monthlyRain(cl.precip[i], s, i, y, month);
    let peak = s.peak[row], weight = s.warmRainWeight[row];
    if (s.thermal?.[i]) {
      // Противоположные месяцы имеют противоположные отклонения.
      // Берём из каждой пары более тёплый месяц.
      peak = weight = 0;
      for (let m = 0; m < 6; m++) {
        const dt = monthlyTemperature(0, s, i, row * 12, m);
        peak = Math.max(peak, Math.abs(dt));
        weight += (dt >= 0 ? JULY[m] : JULY[m + 6]) / 12;
      }
    }
    if (key === 'coldTemp') return cl.temp[i] - peak;
    if (key === 'warmTemp') return cl.temp[i] + peak;
    const share = 0.5 + swing * weight;
    return cl.precip[i] * (key === 'warmRain' ? share : 1 - share);
  }

  // Порог 10 °C и число тёплых месяцев служат приближением границы
  // леса. Запас от 20 мм воды в снеге задерживает начало роста.
  // Условия рассчитываются до классификации и доступны инспектору.
  function biomeConditions(cl, i) {
    const soil = cl.seasons?.soil;
    if (!soil?.growing || !cl.land[i]) return null;
    return {
      cold: seasonalValue(cl, i, 'coldTemp'), warm: seasonalValue(cl, i, 'warmTemp'),
      growing: soil.growing[i], snowMonths: soil.snowMonths[i],
      dryMonths: soil.dryMonths[i], capacity: soil.capacity?.[i] ?? SOIL_CAPACITY,
      humidity: soil.humidity?.[i]
    };
  }

  function seasonalBiome(mean, rain, alt, conditions) {
    const { cold, warm, growing, dryMonths: dry, snowMonths } = conditions;
    if (warm < 0 || snowMonths === 12) return BIOME.GLACIER;
    if (warm < 10 || growing === 0) return alt > 1800 ? BIOME.ALPINE : BIOME.TUNDRA;
    if (conditions.humidity != null) {
      // v6. Выше границы леса важна продолжительность тёплого сезона.
      // Ниже неё и склон, и плато проходят обычную проверку растительности.
      if (alt > 1800 && (growing < 2 || snowMonths >= 10)) return BIOME.ALPINE;
      const moisture = conditions.humidity / 100;
      const boreal = cold < -10 || (cold < 0 && growing <= 3);
      const chilly = mean < 8 || boreal;
      if (moisture < 0.2) return mean >= 16 ? BIOME.DESERT : BIOME.COLD_DESERT;
      if (moisture < 0.4 && dry >= 5) return chilly ? BIOME.COLD_STEPPE : BIOME.SEMI_DESERT;
      if (cold >= 18 || (mean >= 21 && cold >= 15)) {
        if (rain >= 1400 && dry < 3) return BIOME.RAINFOREST;
        if (rain >= 900 && dry < 5) return BIOME.DRY_FOREST;
        return moisture >= 0.48 ? BIOME.SAVANNA : BIOME.TROPICAL_DRY;
      }
      if (boreal) {
        if (rain >= 250 && moisture >= 0.67 && dry < 4) return BIOME.TAIGA;
        return rain >= 150 ? BIOME.COLD_STEPPE : BIOME.COLD_DESERT;
      }
      if (rain >= 1600 && dry < 2) return BIOME.TEMPERATE_RAIN;
      if (rain >= 450 && moisture >= 0.78 && dry < 4) return BIOME.FOREST;
      if (rain >= 330 && moisture >= 0.58 && dry < 5) return BIOME.WOODLAND;
      return chilly ? BIOME.COLD_STEPPE : BIOME.STEPPE;
    }
    // Одна и та же высота в пустыне и во влажной горной стране даёт
    // разные сообщества. Сначала проверяем доступность воды.
    const tropical = cold >= 18 || (mean >= 21 && cold >= 15);
    const arid = Math.max(130, 14 * mean + 7 * dry);
    if (rain < arid) return mean >= 16 ? BIOME.DESERT : BIOME.COLD_DESERT;
    if (rain < arid * 1.6 && dry >= 5) return mean < 8 ? BIOME.COLD_STEPPE : BIOME.SEMI_DESERT;
    if (alt > 2800 && (growing < 4 || snowMonths > 6)) return BIOME.ALPINE;
    if (alt > 1200 && warm >= 12 && rain >= 450 && dry < 6) return BIOME.MONTANE;
    if (tropical) {
      if (rain >= 1400 && dry < 3) return BIOME.RAINFOREST;
      if (rain >= 900 && dry < 5) return BIOME.DRY_FOREST;
      return rain >= 600 ? BIOME.SAVANNA : BIOME.TROPICAL_DRY;
    }
    if (cold < -10 || (cold < 0 && growing <= 3)) {
      if (rain >= 400 && dry < 4) return BIOME.TAIGA;
      return rain >= 200 ? BIOME.COLD_STEPPE : BIOME.COLD_DESERT;
    }
    if (rain >= 1600 && dry < 2) return BIOME.TEMPERATE_RAIN;
    if (rain >= 800 && dry < 3) return BIOME.FOREST;
    if (rain >= 500 && dry < 5) return BIOME.WOODLAND;
    return mean < 8 ? BIOME.COLD_STEPPE : BIOME.STEPPE;
  }

  function biomeField(cl) {
    const { land, temp, precip, alt, gw, gh } = cl;
    const biome = new Uint8Array(land.length);
    const shares = new Array(BIOME_LABELS.length).fill(0);
    let landCells = 0;
    for (let i = 0; i < land.length; i++) {
      if (!land[i]) continue;
      landCells++;
      if (cl.seasons?.soil?.growing) {
        biome[i] = seasonalBiome(temp[i], precip[i], alt[i], biomeConditions(cl, i));
        continue;
      }
      let dryMonths = 0;
      // Только в тёплых низинах с достаточным годовым дождём длительность
      // сухого сезона может сменить лес на листопадный лес или саванну.
      if (cl.seasons?.soil) {
        dryMonths = cl.seasons.soil.dryMonths[i];
      } else if (cl.seasons?.version >= 2 && temp[i] >= 20 && alt[i] <= 1200 && precip[i] >= 900) {
        for (let month = 0; month < 12; month++) {
          if (seasonalValue(cl, i, 'precip', month) < 60) dryMonths++;
        }
      }
      biome[i] = classify(temp[i], precip[i], alt[i], dryMonths, cl.version);
      if (cl.seasons?.soil && dryMonths >= 3) {
        if (biome[i] === BIOME.FOREST) biome[i] = BIOME.WOODLAND;
        else if (biome[i] === BIOME.WOODLAND) biome[i] = BIOME.STEPPE;
      }
    }
    // В правдоподобной модели узкий пояс у холодного берега или на
    // гребне должен сохраняться, даже если соседи в другом поясе.
    if (!cl.seasons?.soil?.growing) {
      const buffer = majorityBiome(biome, land, gw, gh);
      if (cl.settings) biome.set(buffer);
      else majorityBiome(buffer, land, gw, gh, biome);
    }
    for (let i = 0; i < land.length; i++) if (land[i]) shares[biome[i]]++;
    if (landCells) for (let b = 0; b < shares.length; b++) shares[b] /= landCells;
    return { biome, shares, landCells };
  }

  // Локальная подпитка корней после построения русел. Индекс 0–255
  // на общей сетке мира. В годовые осадки и обратно в сток он не входит.
  function bankMoisture(cl, hydro) {
    const { gw, gh, cell, ocean, land, alt } = cl;
    const wet = new Uint8Array(land.length);
    const capacity = cl.seasons?.soil?.capacity;
    function spread(x, y, level, radius, supply) {
      for (let row = Math.max(0, Math.ceil(y - radius)); row <= Math.min(gh - 1, y + radius); row++) {
        for (let col = Math.max(0, Math.ceil(x - radius)); col <= Math.min(gw - 1, x + radius); col++) {
          const i = row * gw + col;
          if (!land[i]) continue;
          const d2 = (row - y) ** 2 + (col - x) ** 2;
          if (d2 >= radius * radius) continue;
          // Низкая пойма удерживает воду, высокая терраса остаётся сухой.
          const low = clamp(1 - (alt[i] - level) / 100, 0, 1);
          const retention = capacity ? clamp(capacity[i] / 150, 0.45, 1.15) : 1;
          const value = supply * low * retention * (1 - d2 / (radius * radius));
          wet[i] = Math.max(wet[i], Math.round(255 * Math.min(1, value)));
        }
      }
    }

    // Водные клетки имеют нулевую высоту даже у горного озера.
    // Оцениваем уровень по самому низкому берегу каждого водоёма.
    if (ocean?.basin && hydro.gw === gw && hydro.gh === gh) {
      const { kind, basin, basinCount } = ocean;
      const levels = new Float32Array(basinCount + 1).fill(Infinity);
      for (const i of hydro.salt || []) levels[basin[i]] = -Infinity;
      const shores = [];
      for (let i = 0; i < kind.length; i++) {
        if (!kind[i] || kind[i] === AF.OceanFlow.OCEAN || levels[basin[i]] === -Infinity) continue;
        const x = i % gw;
        let low = Infinity;
        if (x && land[i - 1]) low = alt[i - 1];
        if (x + 1 < gw && land[i + 1]) low = Math.min(low, alt[i + 1]);
        if (i >= gw && land[i - gw]) low = Math.min(low, alt[i - gw]);
        if (i + gw < land.length && land[i + gw]) low = Math.min(low, alt[i + gw]);
        if (low === Infinity) continue;
        levels[basin[i]] = Math.min(levels[basin[i]], low);
        shores.push(i);
      }
      for (const i of shores) spread(i % gw, Math.floor(i / gw), levels[basin[i]], 2.25, 0.94);
    }

    for (const river of hydro.rivers || []) {
      if (!river.pts?.length || river.mouth?.type === 'basin') continue;
      // Доли годового стока в процентах. Короткий паводок сам по себе
      // не даёт постоянной зелёной полосы через всю пустыню.
      const months = river.monthlyFlow?.length === 12 ? river.monthlyFlow.filter(q => q >= 1).length : 12;
      if (months < 6) continue;
      const size = clamp(((river.order || 1) - 1) / 3, 0, 1);
      const supply = (0.8 + size * 0.2) * months / 12;
      for (let k = 1; k < river.pts.length; k++) {
        const [x, y] = river.pts[k - 1], [u, v] = river.pts[k];
        const steps = Math.max(1, Math.ceil(Math.hypot(u - x, v - y) / cell));
        for (let j = k === 1 ? 0 : 1; j <= steps; j++) {
          const gx = (x + (u - x) * j / steps) / cell, gy = (y + (v - y) * j / steps) / cell;
          if (gx < 0 || gy < 0 || gx >= gw || gy >= gh) continue;
          const i = Math.floor(gy) * gw + Math.floor(gx);
          if (land[i]) spread(gx - 0.5, gy - 0.5, alt[i], 1.55 + size, supply);
        }
      }
    }
    return wet;
  }

  // Достаточные входы v5. В том числе берег именно на момент расчёта,
  // который мог уже измениться в редакторе, и исходное дно океана.
  function rebuildInputs(cl, previous) {
    const { gw, gh, land, cell, alt, seed, equator, band, heat, wet, settings } = cl;
    const inputs = { gw, gh, land, cell, altMeters: alt, seed, oceanLinks: cl.ocean?.links, depth: cl.ocean?.depth,
      params: { ...settings, equator, band, heat, wet, v: cl.version, strength: cl.strength,
        tilt: cl.tilt, seasonVersion: cl.seasons?.version } };
    // Между двумя настройками климата берег и рельеф обычно неизменны.
    // Сверяем каждый массив целиком. Совпадения seed для этого недостаточно.
    if (previous?.gw === gw && previous.gh === gh && previous.cell === cell) {
      for (const key of ['land', 'altMeters', 'oceanLinks', 'depth']) {
        const a = inputs[key], b = previous[key];
        if (!a || !b || a === b || a.constructor !== b.constructor || a.length !== b.length) continue;
        let i = 0;
        while (i < a.length && a[i] === b[i]) i++;
        if (i === a.length) inputs[key] = b;
      }
    }
    return inputs;
  }

  // Отдельный объект нужен для точной отмены в редакторе.
  function withSeasonTilt(cl, tilt, version) {
    if (cl.settings) {
      // Смена наклона сдвигает также зоны дождей, ветры и обмен с морем.
      const inputs = rebuildInputs(cl);
      inputs.params.tilt = tilt;
      inputs.params.seasonVersion = version ?? inputs.params.seasonVersion ?? AF.Climate.SEASON_VERSION;
      const next = build(inputs);
      if (cl.elevCoarse) next.elevCoarse = cl.elevCoarse;
      return next;
    }
    const next = { ...cl, seasons: buildSeasons(cl, tilt, version) };
    if (next.seasons.version >= 2) {
      const { biome, shares } = biomeField(next);
      next.biome = biome;
      next.stats = { ...cl.stats, shares };
    }
    return next;
  }

  /** Годовой климат и, при явном выборе версии, сезонный цикл. */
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
    const version = [2, 3, 4, 5, 6].includes(Number(p.v)) ? Number(p.v) : 1;

    const n = gw * gh;
    // На входе уже общая сетка рельефа и стока, включая неполные края.
    const baseCond = BASE_COND;
    const oceanCond = OCEAN_COND;
    const convRate = CONV;
    const precipScale = PRECIP_SCALE;
    const evap = EVAP;
    const leakPerCell = LAND_LEAK;
    const temp = new Float32Array(n);
    const precip = new Float32Array(n);
    const moist = new Float32Array(n);
    const alt = new Float32Array(n);

    // --- температура и высота
    // Два прохода сглаживания (радиус ~2 клетки): биомы крупнее, чем шум
    // рельефа, иначе на малом листе (клетка 2 px) карта идёт «в крапинку».
    const work = opts.altMeters && version >= 5 ? {} : { tmp: new Float32Array(n), out: new Float32Array(n) };
    let smoothElev = elev;
    if (!opts.altMeters) for (let pass = 0; pass < 2; pass++) smoothElev = smoothLand(smoothElev, land, gw, gh, work);
    for (let gy = 0; gy < gh; gy++) {
      const lat = latitudeAt(gy, gh, equator, band);
      // Широтная часть температуры одна на строку: Math.pow в клетке — это
      // лишние миллионы вызовов на 24 Мп.
      const base = latitudeTemp(lat, heat, version);
      for (let gx = 0; gx < gw; gx++) {
        const i = gy * gw + gx;
        const a = opts.altMeters ? opts.altMeters[i] : altitudeOf(smoothElev[i], version);
        alt[i] = a;
        // Наклон и повторная сборка читают Float32 из alt. Используем
        // ту же точность и при первом расчёте, в том числе на хребтах.
        temp[i] = base - (LAPSE * (version >= 5 ? alt[i] : a)) / 1000;
      }
    }

    const settings = version >= 5 ? AF.ClimateTransport.settings({ ...p, widthKm: opts.widthKm ?? p.widthKm }) : null;
    const tilt = clamp(num(p.tilt, 23.5), 0, 90);
    // Одна таблица площадей для градиентов ветра, подъёма холодной воды,
    // прогрева океана и испарения. После расчёта таблица больше не нужна.
    const pressure = settings?.preset === 'realistic' ? AF.ClimateTransport.pressureGrid(land, gw, gh, 1) : null;
    const wind = settings ? AF.ClimateTransport.wind({ gw, gh, land, alt, equator, band, settings }, tilt, pressure) : null;

    // --- течения и температура воды
    // Без океана течений нет (мир-материк): тогда всё как раньше.
    let oceanCells = 0;
    for (let i = 0; i < n; i++) if (!land[i]) oceanCells++;
    let currents = null;
    let ocean = null;
    let sst = null;
    let iceSurface = null;
    if (version >= 4 && oceanCells) {
      ocean = AF.OceanFlow.build({ gw, gh, cell, land, equator, band, settings, wind,
        world: opts.world, w: opts.w, h: opts.h, depth: opts.depth }, opts.raster, opts.oceanLinks);
      const target = new Float32Array(n);
      for (let y = 0; y < gh; y++) {
        target.fill(seaTempAt(latitudeAt(y, gh, equator, band), heat, version), y * gw, (y+1) * gw);
      }
      // Длина переноса за время теплообмена пропорциональна высоте сетки.
      iceSurface = settings ? AF.ClimateTransport.oceanHeat(
        { gw, gh, land, equator, band, wind, settings, tilt }, ocean, target,
        gh * (settings.preset === 'realistic' ? 0.045 : 0.04), pressure, work)
        : AF.OceanFlow.transportHeat(ocean, target, gh * 0.065);
      // Поле нагрева уже отработало. Переиспользуем его для температуры
      // жидкой воды. Несрезанное значение отдельно нужно при рисовании льда.
      sst = target;
      for (let i = 0; i < n; i++) sst[i] = Math.max(iceSurface[i], freezingPoint(ocean.kind[i]));
    } else if (oceanCells > n * 0.01) {
      currents = buildCurrents(land, gw, gh, equator, band);
      sst = advectSst(land, gw, gh, equator, band, currents, version >= 2 ? heat : 0);
    }

    // --- влага.
    // v2: возврат влаги + два свипа + шум поясов. v1: прежний строчный проход
    // без recycling — старые карты должны открываться побитово как раньше.
    let air = null, surface = null;
    if (settings) {
      const fields = { gw, gh, land, alt, wind, temp, precip, moist, equator, band, heat, wet,
        settings, sst, ocean, seed, version };
      if (ocean) surface = surfaceSeasons(fields, tilt);
      air = AF.ClimateTransport.atmosphere(fields, tilt, surface, pressure, work);
    } else if (version >= 2) {
      coastTempsV2(land, sst, temp, gw, gh, equator, band, heat, ocean);
      const mm = buildMoistureV2({
        version,
        land,
        elev,
        sst,
        ocean,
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
    // До v5 осадки сглаживались отдельно. В v5 рельеф сглажен до обоих
    // переносов. Усреднение их суммы после расчёта занесло бы дождь
    // через горный барьер и нарушило бы пропорции опорных месяцев.
    if (!settings) {
      let smoothPrecip = precip;
      for (let pass = 0; pass < 2; pass++) smoothPrecip = smoothLand(smoothPrecip, land, gw, gh, work);
      for (let i = 0; i < n; i++) if (land[i]) precip[i] = smoothPrecip[i];
    }

    if (opts.precipOnly && settings) {
      let sum = 0, count = 0;
      for (let i = 0; i < n; i++) if (land[i]) { sum += precip[i]; count++; }
      return { precip, precipMean: sum / Math.max(1, count) };
    }
    const seasonal = [1,2,3,4,5].includes(p.seasonVersion);
    const seasons = seasonal && !opts.annualOnly
      ? buildSeasons({ gw, gh, land, alt, temp, precip, equator, band, ocean, wind, settings, air, surface, version },
        tilt, p.seasonVersion, opts.runoffField) : null;
    const { biome, shares, landCells } = biomeField({ gw, gh, land, temp, precip, alt, seasons, settings, version });
    let precipSum = 0;
    for (let i = 0; i < n; i++) if (land[i]) precipSum += precip[i];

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
      version, seasons, seed, settings, wind, air, tilt,
      strength: Number.isFinite(p.strength) ? clamp(p.strength, 0, 1) : undefined,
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
      iceSurface,
      ocean,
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
    const raster = Number(opts.params?.v) >= 4 ? opts.raster : null;
    const cell = opts.cell * step;
    for (let gy = 0; gy < gh; gy++) {
      const sy = Math.min(opts.gh - 1, gy * step);
      for (let gx = 0; gx < gw; gx++) {
        const sx = Math.min(opts.gw - 1, gx * step);
        const i = gy * gw + gx;
        const j = sy * opts.gw + sx;
        if (raster) {
          const x = Math.min(raster.w - 1, Math.floor((gx + 0.5) * cell));
          const y = Math.min(raster.h - 1, Math.floor((gy + 0.5) * cell));
          land[i] = raster.data[y * raster.w + x] >= 128 ? 1 : 0;
        } else land[i] = opts.land[j] ? 1 : 0;
        elev[i] = opts.elev[j];
      }
    }
    const cl = build({
      cell, raster, annualOnly: true, precipOnly: true, widthKm: opts.widthKm,
      world: opts.world, w: opts.w, h: opts.h,
      gw,
      gh,
      land,
      elev,
      seed: opts.seed,
      params: opts.params
    });
    return { precip: cl.precip, gw, gh, step, mean: cl.precipMean };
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
    for (let i = 0; i < n; i++) alt[i] = altitudeOf(smooth[i], opts.version);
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
        out[i] = altitudeOf(a[lrow + (gx - wx0)], opts.version);
      }
    }
    return (x1 - x0 + 1) * (y1 - y0 + 1);
  }

  AF.Climate = {
    VERSION: 6,
    SEASON_VERSION: 5,
    snowCycle,
    drainageCycle,
    localRunoff,
    bankMoisture,
    soilStorage,
    SOIL_CAPACITY,
    soilCycle,
    windAt,
    coastalEffect,
    upwellingAt,
    seasonPhase: month => month < 0 ? 0 : JULY[month],
    buildSeasons,
    rebuildInputs,
    withSeasonTilt,
    seasonalValue,
    surfaceTemperature,
    build,
    estimate,
    altitudesFrom,
    altitudesFromRect,
    classify,
    seasonalBiome,
    biomeConditions,
    latitudeAt,
    latitudeAtY,
    zonalWind,
    meridionalWind,
    seaTempAt,
    temperatureAt,
    altitudeOf,
    ALT_BASE,
    HIGH_ALT,
    BIOME,
    BIOME_LABELS,
    MAX_ALT
  };
})();
