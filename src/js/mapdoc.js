'use strict';

/**
 * Stilus — документ карты.
 *
 * Карта хранится как 8-битная маска «суша/вода» (0 = море, 255 = суша).
 * Чтобы берег был ровным при любой мягкости кисти, рендер строит знаковое поле
 * расстояний (signed distance field) до линии берега через точное преобразование
 * расстояний, а цвет суши/воды берёт уже из этого поля.
 */
(() => {
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const INV = 1 / 255;
  const INF = 1e9;

  // ---------------------------------------------------------- оттенки биомов

  /**
   * Цвета биомов в порядке `Climate.BIOME` (climate.js). Лежат на уровне
   * модуля, а не внутри `buildClimateColors`, чтобы `scripts/tests/biomes.js`
   * мог проверить различимость пар, не собирая карту.
   *
   * Порядок: ледник, тундра, тайга, холодная степь, умеренный лес, степь,
   * холодная пустыня, саванна, сухой тропик, пустыня, тропический лес,
   * высокогорье, полупустыня, лесостепь, умеренный дождевой лес, горный пояс,
   * тропический листопадный лес.
   *
   * Сухие биомы разведены по цвету специально: степь — оливковая, холодная
   * пустыня — серая, пустыня — песочная, полупустыня — коричневая. Иначе
   * половина суши превращается в одно бежевое пятно. Новые классы — свои
   * оттенки, а не «на полтона темнее соседа»: горный пояс серо-зелёный, его
   * видно и без треугольников.
   */
  const BIOME_TINTS = [
    [242, 246, 250], // ледник
    [160, 180, 182], // тундра
    [70, 110, 96],   // тайга
    [172, 178, 120], // холодная степь
    [96, 150, 72],   // умеренный лес
    [204, 198, 104], // степь
    [196, 186, 176], // холодная пустыня
    [224, 192, 72],  // саванна
    [148, 140, 60],  // сухой тропический лес
    [236, 204, 150], // пустыня
    [46, 96, 50],    // тропический лес
    [138, 126, 116], // высокогорье
    [188, 148, 104], // полупустыня
    [144, 186, 92],  // лесостепь
    [46, 140, 118],  // умеренный дождевой лес
    [98, 126, 124],  // горный пояс
    [120, 176, 68]   // тропический листопадный лес
  ];

  // ------------------------------------------------------- гипсометрическая шкала

  /**
   * Режим «Высоты»: суша красится высотой, а не биомом. Шкала непрерывная,
   * и это важно: рельеф вогнутый (половина суши ниже 25 м, p90 = 788 м), и
   * ступени в абсолютных метрах дали бы 75 % карты одним цветом. Поэтому
   * положение на шкале — это **доля суши ниже**, а не метры: полосы всегда
   * дают полный контраст, а легенда показывает, каким метрам это отвечает.
   *
   * Якоря — от низины к высокогорью; цвет между ними смешивается.
   */
  const HEIGHT_RAMP = [
    [116, 156, 94],  // низина
    [160, 182, 104], // равнина
    [204, 194, 122], // холмы
    [198, 166, 112], // предгорья
    [164, 134, 110], // горы
    [212, 208, 200]  // высокогорье
  ];

  /** Сколько подписей у легенды высот. */
  const HEIGHT_TICKS = 4;

  /**
   * Метры на делениях легенды (последнее — верх шкалы). Не равные шаги:
   * рельеф вогнутый (половина суши ниже 25 м), и на линейной шкале 75 % карты
   * оказалось бы в первом цвете. Поэтому положение на шкале — корень из
   * высоты, а подписи — «круглые» метры там, где это читается.
   */
  const HEIGHT_TICK_M = [0, 400, 1400];

  function heightRampColor(t, ramp) {
    const colors = ramp || HEIGHT_RAMP;
    const last = colors.length - 1;
    const x = clamp(t, 0, 1) * last;
    const i = Math.min(last - 1, Math.floor(x));
    const f = x - i;
    const a = colors[i];
    const b = colors[i + 1];
    return [
      a[0] + (b[0] - a[0]) * f,
      a[1] + (b[1] - a[1]) * f,
      a[2] + (b[2] - a[2]) * f
    ];
  }

  // ------------------------------------------------------------------ шум

  function hash2(ix, iy, seed) {
    let n = Math.imul(ix | 0, 374761393) + Math.imul(iy | 0, 668265263) + Math.imul(seed | 0, 1442695041);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    n ^= n >>> 16;
    return (n >>> 0) / 4294967296;
  }

  function smoothStep01(t) {
    return t * t * (3 - 2 * t);
  }

  function noise2(x, y, seed) {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = smoothStep01(x - x0);
    const fy = smoothStep01(y - y0);
    const a = hash2(x0, y0, seed);
    const b = hash2(x0 + 1, y0, seed);
    const c = hash2(x0, y0 + 1, seed);
    const d = hash2(x0 + 1, y0 + 1, seed);
    const top = a + (b - a) * fx;
    const bottom = c + (d - c) * fx;
    return top + (bottom - top) * fy;
  }

  function fbm2(x, y, seed) {
    return noise2(x, y, seed) * 0.62 + noise2(x * 2.07, y * 2.07, seed + 17) * 0.26 + noise2(x * 4.11, y * 4.11, seed + 43) * 0.12;
  }

  /**
   * Билинейная выборка бесшовной текстуры. Текстуры нормализуются к степени
   * двойки (512×512), поэтому вместо дорогого % можно брать битовую маску.
   */
  function sampleTexture(tex, x, y, mul, out) {
    const tw = tex.w;
    const th = tex.h;
    const maskX = tw - 1;
    const maskY = th - 1;
    const u = x * mul;
    const v = y * mul;
    const fx0 = Math.floor(u);
    const fy0 = Math.floor(v);
    const fx = u - fx0;
    const fy = v - fy0;
    const ix = fx0 & maskX;
    const iy = fy0 & maskY;
    const ix1 = (ix + 1) & maskX;
    const iy1 = (iy + 1) & maskY;
    const d = tex.data;
    const i00 = (iy * tw + ix) << 2;
    const i10 = (iy * tw + ix1) << 2;
    const i01 = (iy1 * tw + ix) << 2;
    const i11 = (iy1 * tw + ix1) << 2;
    for (let c = 0; c < 3; c++) {
      const a = d[i00 + c] + (d[i10 + c] - d[i00 + c]) * fx;
      const b = d[i01 + c] + (d[i11 + c] - d[i01 + c]) * fx;
      out[c] = a + (b - a) * fy;
    }
    const a = d[i00 + 3] + (d[i10 + 3] - d[i00 + 3]) * fx;
    const b = d[i01 + 3] + (d[i11 + 3] - d[i01 + 3]) * fx;
    out[3] = a + (b - a) * fy;
  }

  function blendChannel(base, tex, mode) {
    if (mode === 'mix') return tex;
    if (mode === 'overlay') {
      const b = base / 255;
      const t = tex / 255;
      return (b < 0.5 ? 2 * b * t : 1 - 2 * (1 - b) * (1 - t)) * 255;
    }
    return (base * tex) / 255;
  }

  // -------------------------------------------------------- преобразование
  // расстояний (Felzenszwalb & Huttenlocher).

  const dtV = new Int32Array(8192);
  const dtZ = new Float64Array(8193);

  function dt1d(f, n, out) {
    let k = 0;
    dtV[0] = 0;
    dtZ[0] = -Infinity;
    dtZ[1] = Infinity;
    for (let q = 1; q < n; q++) {
      const fq = f[q] + q * q;
      let s = (fq - (f[dtV[k]] + dtV[k] * dtV[k])) / (2 * q - 2 * dtV[k]);
      while (s <= dtZ[k]) {
        k--;
        s = (fq - (f[dtV[k]] + dtV[k] * dtV[k])) / (2 * q - 2 * dtV[k]);
      }
      k++;
      dtV[k] = q;
      dtZ[k] = s;
      dtZ[k + 1] = Infinity;
    }
    k = 0;
    for (let q = 0; q < n; q++) {
      while (dtZ[k + 1] < q) k++;
      const dq = q - dtV[k];
      out[q] = dq * dq + f[dtV[k]];
    }
  }

  // -------------------------------------------------------------- палитры

  const PRESETS = [
    { id: 'parchment', name: 'Пергамент', land: '#d9c9a2', sea: '#5f8492', coast: '#5a472f', veg: '#c3b184', frame: '#dcc8a0', shore: 34 },
    { id: 'emerald', name: 'Изумруд', land: '#b6cba3', sea: '#3f7f92', coast: '#3c4a37', veg: '#8fa87c', frame: '#c6d2b4', shore: 28 },
    { id: 'ash', name: 'Пепел', land: '#bab4a6', sea: '#4c5a68', coast: '#3a362f', veg: '#a49d8d', frame: '#c2beb2', shore: 44 },
    { id: 'ink', name: 'Тушь', land: '#e7e2d4', sea: '#2f3f4a', coast: '#1c2228', veg: '#d6d0c0', frame: '#d8d1c0', shore: 22 }
  ];

  function hexToRgb(hex) {
    const v = String(hex).replace('#', '');
    const full = v.length === 3 ? v.split('').map((c) => c + c).join('') : v;
    const num = parseInt(full, 16);
    return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
  }

  function mixRgb(a, b, t) {
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  }

  function shade(rgb, amount) {
    return amount >= 0 ? mixRgb(rgb, [255, 255, 255], amount) : mixRgb(rgb, [0, 0, 0], -amount);
  }

  /** Размытие сетки RGB на грубой сетке (два прохода, только суша не важна). */
  function blurRgb(data, gw, gh, passes) {
    if (!(passes > 0)) return;
    const n = gw * gh;
    const tmp = new Uint8Array(n * 3);
    for (let pass = 0; pass < passes; pass++) {
      for (let y = 0; y < gh; y++) {
        const row = y * gw;
        for (let x = 0; x < gw; x++) {
          const i = (row + x) * 3;
          const l = (row + (x > 0 ? x - 1 : x)) * 3;
          const r = (row + (x + 1 < gw ? x + 1 : x)) * 3;
          for (let c = 0; c < 3; c++) {
            tmp[i + c] = (data[l + c] + data[i + c] * 2 + data[r + c]) >> 2;
          }
        }
      }
      for (let y = 0; y < gh; y++) {
        const row = y * gw;
        const up = (y > 0 ? y - 1 : y) * gw;
        const dn = (y + 1 < gh ? y + 1 : y) * gw;
        for (let x = 0; x < gw; x++) {
          const i = (row + x) * 3;
          const u = (up + x) * 3;
          const d = (dn + x) * 3;
          for (let c = 0; c < 3; c++) {
            data[i + c] = (tmp[u + c] + tmp[i + c] * 2 + tmp[d + c]) >> 2;
          }
        }
      }
    }
  }

  /** Прямоугольник клеток, расширенный на pad и прижатый к сетке. */
  function expandGridRect(rect, pad, gw, gh) {
    return {
      x0: Math.max(0, rect.x0 - pad),
      y0: Math.max(0, rect.y0 - pad),
      x1: Math.min(gw - 1, rect.x1 + pad),
      y1: Math.min(gh - 1, rect.y1 + pad)
    };
  }

  // ------------------------------------------------------------------ MapDoc

  class MapDoc {
    constructor(width, height, palette) {
      this.biomePaint = new Map();
      this.biomePaintLocked = true;
      this.customBiomes = new Map();
      this.biomePaintCell = 4;
      this.cities = [];
      this.volcanoAssets = {};
      this.w = width;
      this.h = height;
      this.mask = new Uint8Array(width * height);
      this.palette = Object.assign({}, palette);

      // Полотно на всю карту НЕ создаём: оно съедает 4 байта на пиксель
      // (для 8192×5120 это 168 МБ). Рисуем регионами и тайлами.
      this.canvas = null;

      this.seed = (Math.random() * 100000) | 0;

      /** Слои сгенерированного мира: height/biome/shade/river + параметры. */
      this.world = null;

      /** Векторная гидросеть (реки и озёра) — см. hydro.js. */
      this.hydro = null;
      this._hLayer = null;
      this._hCov = null;
      // Болото — отдельный слой: оно лежит поверх суши, но под реками.
      this._mLayer = null;
      this._mCov = null;
      // Горы — векторный слой из треугольников (см. mountains.js). Лежит
      // поверх суши и болота, но под реками: вода остаётся читаемой.
      this.mountains = null;
      this._mtnLayer = null;
      // Страны — векторный слой замкнутых контуров (см. countries.js).
      // Границы отдельным объектом не живут: граница — это кромка страны,
      // поэтому общая граница двух стран рисуется по одним и тем же точкам.
      this.countries = null;
      this._cLayer = null;

      // Климат: поля на грубой сетке гидросети (температура, осадки, биом).
      // Цвета биомов собираются в такую же грубую сетку и сэмплируются
      // билинейно — поэтому на стыке тайлов нет ни шва, ни квадратов сетки.
      this.climate = null;
      this._climColors = null;
      this._heightRamp = null;
      this._reliefShade = null;

      // Оформление: текстуры и атмосфера. Цвета живут в palette.
      const A = window.AF && window.AF.Appearance;
      this.style = A ? A.normalizeMapStyle() : { textureScale: 512, textureStrength: 0.65, textureBlend: 'multiply', ragged: 0, grain: 0, vignette: 0 };
      this.textures = { land: null, water: null };

      // Видимость базовых слоёв — это вид, а не данные. Флаги живут только
      // в документе сессии и намеренно не попадают ни в `.wmap`, ни в историю.
      // Течения и экватор — диагностические слои: по умолчанию выключены,
      // иначе новая карта сразу покрыта стрелками и пунктиром.
      this.visibility = { land: true, water: true, rivers: true, marshes: true, countries: true, climate: true, currents: false, oceanFlow: false, ice: true, equator: false, heights: false, contours: false, relief: false };

      // буферы переиспользуются между кадрами
      this._buf = { ww: 0, wh: 0, land: null, dist: null, sd: null, scratch: null };

      // Поле расстояний до берега: считаем один раз, храним в половинном разрешении
      this.SDF_STRIDE = 2;
      this.sdfHalf = null;
      this.sdfW = 0;
      this.sdfH = 0;

      // Смещение куска в мировых координатах и размеры всей карты. У монолита
      // смещение нулевое, а размеры карты совпадают с маской. Кусок карты
      // (WorldDoc) держит только свой прямоугольник, но шум, рваный край и
      // виньетка обязаны считаться от мировых координат и размеров всей карты.
      this.originX = 0;
      this.originY = 0;
      this.mapW = width;
      this.mapH = height;
      // Во сколько мировых пикселей один пиксель маски. У монолита и куска
      // карты это 1; у мип-уровня чанка (1/2, 1/4…) — 2, 4… Нужен, чтобы
      // шум, рваный край и текстуры считались от мировых координат, а поле
      // расстояний оставалось в мировых пикселях.
      this.maskScale = 1;

      this.rebuildColors();
    }

    rebuildColors() {
      const p = this.palette;
      // Цвета шкалы высот могли поменяться вместе с палитрой — сбрасываем
      // кэш LUT, иначе карта останется в прежних оттенках до перезапуска.
      this._heightRamp = null;
      const land = hexToRgb(p.land);
      const sea = hexToRgb(p.sea);
      const coast = hexToRgb(p.coast);
      const veg = p.veg ? hexToRgb(p.veg) : shade(land, -0.12);
      // Пользователь может переопределить любой производный цвет. Если поле
      // не задано, работает прежняя формула от основного цвета.
      const pick = (key, fallback) => (typeof p[key] === 'string' ? hexToRgb(p[key]) : fallback);
      this.colors = {
        landLo: pick('landLo', shade(land, -0.22)),
        landMid: land,
        landHi: pick('landHi', shade(land, 0.13)),
        landDry: pick('landDry', shade(land, 0.06)),
        veg,
        seaDeep: pick('seaDeep', shade(sea, -0.1)),
        seaShallow: pick('seaShallow', shade(sea, 0.02)),
        seaFoam: pick('seaFoam', shade(sea, 0.26)),
        seaShadow: pick('seaShadow', shade(sea, -0.3)),
        // Реки по умолчанию того же цвета, что и море: вода есть вода.
        // Явно заданный в палитре цвет реки по-прежнему уважается.
        river: pick('river', sea),
        // Пересыхающее русло (вади): та же вода, но выцветшая к земле.
        riverDry: pick('riverDry', mixRgb(pick('river', sea), land, 0.45)),
        // Солёное озеро: молочный зеленовато-серый — заметно светлее воды,
        // иначе подсветка сливается с морем и её не видно.
        salt: pick('salt', mixRgb(mixRgb(sea, land, 0.4), [226, 226, 205], 0.55)),
        // Течения: тёплое — к красному, холодное — к синему.
        currentWarm: pick('currentWarm', [196, 92, 62]),
        currentCold: pick('currentCold', [62, 104, 148]),
        // Реки по климату: горная мутная (лёд/ил), болотная тёмная (таннин).
        riverMud: pick('riverMud', mixRgb(pick('river', sea), [226, 232, 232], 0.45)),
        riverDeep: pick('riverDeep', mixRgb(pick('river', sea), [30, 44, 48], 0.42)),
        // Линия экватора: тёплый оранжевый пунктир, виден и на воде, и на суше.
        equatorLine: pick('equatorLine', mixRgb([224, 138, 74], land, 0.2)),
        // Море по климату: тёплая вода — бирюза, холодная — свинец, лёд — белый.
        seaWarm: pick('seaWarm', mixRgb(sea, [58, 168, 158], 0.5)),
        seaCold: pick('seaCold', mixRgb(sea, [18, 34, 62], 0.5)),
        ice: pick('ice', mixRgb([214, 227, 238], land, 0.1)),
        coast,
        shadow: pick('shadow', shade(land, -0.45))
      };
      // Оттенки биомов — производные от палитры, поэтому пересобираются вместе
      // с цветами, а не хранятся отдельно.
      if (this.climate) this.buildClimateColors();
    }

    setPalette(palette) {
      this.palette = Object.assign({}, palette);
      this.rebuildColors();
    }

    /** Климат из гидросети: поля на грубой сетке (см. `climate.js`). */
    setClimate(climate) {
      if (climate !== this.climate) this._biomeAtlas = null;
      this.invalidateBanks();
      this.climate = climate || null;
      this._climColors = null;
      this._heightRamp = null;
      this._contourField = null;
      this._reliefShade = null;
      this._sstSmooth = null;
      this.buildClimateColors();
    }

    /**
     * Поле высот для горизонталей: сглаженная копия `climate.alt`.
     * Рельеф на сетке климата шумит на масштабе клетки (2 px), и горизонтали
     * по нему идут «пузырями». Три прохода 3×3 только по суше: у воды высота
     * ноль, и без маски берег подтягивал бы линии к морю.
     */
    contourField() {
      const cl = this.climate;
      if (!cl || !cl.alt || !cl.land) return null;
      if (this._contourField && this._contourField.cl === cl) return this._contourField.data;
      const gw = cl.gw;
      const gh = cl.gh;
      const land = cl.land;
      let a = Float32Array.from(cl.alt);
      let b = new Float32Array(a.length);
      for (let pass = 0; pass < 3; pass++) {
        for (let y = 0; y < gh; y++) {
          const y0 = y > 0 ? y - 1 : 0;
          const y1 = y + 1 < gh ? y + 1 : gh - 1;
          for (let x = 0; x < gw; x++) {
            const x0 = x > 0 ? x - 1 : 0;
            const x1 = x + 1 < gw ? x + 1 : gw - 1;
            let sum = 0;
            let n = 0;
            for (let dy = y0; dy <= y1; dy++) {
              for (let dx = x0; dx <= x1; dx++) {
                const j = dy * gw + dx;
                if (!land[j]) continue;
                sum += a[j];
                n++;
              }
            }
            const i = y * gw + x;
            b[i] = n ? sum / n : a[i];
          }
        }
        const t = a;
        a = b;
        b = t;
      }
      this._contourField = { cl, data: a };
      return a;
    }

    /**
     * Отмывка рельефа: освещённость склонов при свете с северо-запада.
     * Считается по сглаженному полю высот (`contourField`), 0…255 на клетку
     * климата, вода — нейтральные 128. Это картографическая отмывка, а не
     * физическая тень: она нужна, чтобы рельеф читался там, где цвет высоты
     * сам по себе плоский.
     */
    reliefShade() {
      const cl = this.climate;
      if (!cl || !cl.alt || !cl.land) return null;
      if (this._reliefShade && this._reliefShade.cl === cl) return this._reliefShade.data;
      const field = this.contourField();
      if (!field) return null;
      const gw = cl.gw;
      const gh = cl.gh;
      const land = cl.land;
      const cell = cl.cell || 1;
      const out = new Uint8Array(gw * gh);
      // Свет: направление на источник (x вправо, y вниз), сверху слева.
      const Lx = -0.55;
      const Ly = -0.55;
      const Lz = 0.63;
      for (let y = 0; y < gh; y++) {
        const y0 = y > 0 ? y - 1 : 0;
        const y1 = y + 1 < gh ? y + 1 : gh - 1;
        for (let x = 0; x < gw; x++) {
          const i = y * gw + x;
          if (!land[i]) {
            out[i] = 128;
            continue;
          }
          const x0 = x > 2 ? x - 2 : 0;
          const x1 = x + 2 < gw ? x + 2 : gw - 1;
          // Градиент в метрах на пиксель, с шагом 2 клетки: мелкие бугры
          // рельефа при шаге 1 давали «творожные» пятна вместо склонов.
          // Множитель 2.4 подобран так, чтобы обычный горный склон давал
          // заметный перепад, а равнина — почти нет.
          const gx = ((field[y * gw + x1] - field[y * gw + x0]) / Math.max(1, x1 - x0)) / cell * 2.4;
          const gy = ((field[y1 * gw + x] - field[y0 * gw + x]) / Math.max(1, y1 - y0)) / cell * 2.4;
          const len = Math.sqrt(gx * gx + gy * gy + 1);
          const dot = (-gx * Lx - gy * Ly + Lz) / len;
          out[i] = Math.round(clamp(dot, 0, 1) * 255);
        }
      }
      this._reliefShade = { cl, data: out };
      return out;
    }

    /**
     * Быстрый пересчёт ТОЛЬКО высот из правленых байтов: кисть высоты должна
     * показывать результат сразу, а температура, осадки и биомы остаются
     * старыми до кнопки «Пересчитать климат».
     *
     * `rect` — мировой прямоугольник мазка. Если он задан, пересчитываются
     * только задетые клетки с запасом на сглаживание и размытие; без него —
     * весь массив (отпускание кисти, кнопка, проверки). Оба пути дают
     * побитово одинаковый результат.
     */
    refreshHeights(rect) {
      this.invalidateBanks();
      const cl = this.climate;
      const ec = this.hydro && this.hydro.elevCoarse;
      const F = window.AF && window.AF.Climate;
      if (!cl || !ec || !ec.data || !F || !F.altitudesFrom) return false;

      if (rect && F.altitudesFromRect && cl.alt && cl.land) {
        const cell = ec.cell || 1;
        const gw = cl.gw;
        const gh = cl.gh;
        // Высоты меняются в клетках мазка; сглаживание разносит правку на
        // две клетки в каждую сторону.
        const altRect = {
          x0: clamp(Math.floor(rect.x0 / cell) - 2, 0, gw - 1),
          y0: clamp(Math.floor(rect.y0 / cell) - 2, 0, gh - 1),
          x1: clamp(Math.ceil(rect.x1 / cell) + 2, 0, gw - 1),
          y1: clamp(Math.ceil(rect.y1 / cell) + 2, 0, gh - 1)
        };
        if (altRect.x1 >= altRect.x0 && altRect.y1 >= altRect.y0) {
          F.altitudesFromRect({
            version: cl.version,
            land: cl.land,
            elev: ec.data,
            max: ec.max,
            gw,
            gh,
            out: cl.alt,
            rect: altRect
          });
          // Цвета: точка до размытия меняется в altRect, после четырёх
          // проходов — в altRect + 4. Если массива ещё нет, соберём целиком.
          if (!this.#buildClimateColorsRect(altRect)) this.buildClimateColors();
          // Горизонтали и отмывка — тоже только задетой областью, если кэш
          // уже посчитан. Иначе пусть считаются лениво при первом кадре.
          let contourRect = null;
          if (this._contourField && this._contourField.cl === cl) {
            contourRect = this.#patchContourField(altRect);
          } else {
            this._contourField = null;
          }
          if (contourRect && this._reliefShade && this._reliefShade.cl === cl) {
            this.#patchReliefShade(contourRect);
          } else {
            this._reliefShade = null;
          }
          return true;
        }
      }

      cl.alt = F.altitudesFrom({
        version: cl.version,
        land: cl.land,
        elev: ec.data,
        max: ec.max,
        gw: cl.gw,
        gh: cl.gh,
        out: cl.alt
      });
      // Производные от высоты кэши сбрасываем: иначе горизонтали и отмывка
      // останутся от старого рельефа.
      this._contourField = null;
      this._reliefShade = null;
      this._heightRamp = null;
      this.buildClimateColors();
      return true;
    }

    /**
     * Обновить кэш горизонталей в области, задетой кистью. Три прохода 3×3:
     * правка высот в `altRect` разносится на три клетки. Внутри области
     * значения те же, что при полном пересчёте; запас в четыре клетки нужен,
     * чтобы край патча не влиял на результат.
     */
    #patchContourField(altRect) {
      const cl = this.climate;
      const cache = this._contourField;
      if (!cl || !cache || cache.cl !== cl || !cache.data || !cl.alt || !cl.land) return null;
      const gw = cl.gw;
      const gh = cl.gh;
      const outR = expandGridRect(altRect, 3, gw, gh);
      // Три прохода 3×3: лишняя клетка запаса гасит погрешность края патча.
      const work = expandGridRect(outR, 4, gw, gh);
      const ww = work.x1 - work.x0 + 1;
      const wh = work.y1 - work.y0 + 1;
      if (ww <= 0 || wh <= 0) return null;
      const a = new Float32Array(ww * wh);
      const b = new Float32Array(ww * wh);
      const land = cl.land;
      for (let gy = work.y0; gy <= work.y1; gy++) {
        const grow = gy * gw;
        const lrow = (gy - work.y0) * ww;
        for (let gx = work.x0; gx <= work.x1; gx++) {
          a[lrow + (gx - work.x0)] = cl.alt[grow + gx];
        }
      }
      let src = a;
      let dst = b;
      for (let pass = 0; pass < 3; pass++) {
        for (let ly = 0; ly < wh; ly++) {
          const gy = work.y0 + ly;
          const gy0 = gy > 0 ? gy - 1 : 0;
          const gy1 = gy + 1 < gh ? gy + 1 : gh - 1;
          for (let lx = 0; lx < ww; lx++) {
            const gx = work.x0 + lx;
            const gx0 = gx > 0 ? gx - 1 : 0;
            const gx1 = gx + 1 < gw ? gx + 1 : gw - 1;
            let sum = 0;
            let n = 0;
            for (let yy = gy0; yy <= gy1; yy++) {
              const lly = yy - work.y0;
              if (lly < 0 || lly >= wh) continue;
              const row = yy * gw;
              for (let xx = gx0; xx <= gx1; xx++) {
                const llx = xx - work.x0;
                if (llx < 0 || llx >= ww) continue;
                const j = row + xx;
                if (!land[j]) continue;
                sum += src[lly * ww + llx];
                n++;
              }
            }
            const i = ly * ww + lx;
            dst[i] = n ? sum / n : src[i];
          }
        }
        const t = src;
        src = dst;
        dst = t;
      }
      for (let gy = outR.y0; gy <= outR.y1; gy++) {
        const grow = gy * gw;
        const lrow = (gy - work.y0) * ww;
        for (let gx = outR.x0; gx <= outR.x1; gx++) {
          cache.data[grow + gx] = src[lrow + (gx - work.x0)];
        }
      }
      return outR;
    }

    /**
     * Обновить отмывку рельефа в области, задетой кистью. Отмывка читает
     * горизонтали по X с шагом ±2 клетки, по Y — ±1 (так в `reliefShade`),
     * поэтому область берём с запасом 2 по обеим осям.
     */
    #patchReliefShade(contourRect) {
      const cl = this.climate;
      const cache = this._reliefShade;
      const field = this._contourField && this._contourField.data;
      if (!cl || !cache || cache.cl !== cl || !cache.data || !field || !cl.land) return false;
      const gw = cl.gw;
      const gh = cl.gh;
      const outR = expandGridRect(contourRect, 2, gw, gh);
      const land = cl.land;
      const cell = cl.cell || 1;
      const Lx = -0.55;
      const Ly = -0.55;
      const Lz = 0.63;
      for (let y = outR.y0; y <= outR.y1; y++) {
        const row = y * gw;
        const y0 = y > 0 ? y - 1 : 0;
        const y1 = y + 1 < gh ? y + 1 : gh - 1;
        for (let x = outR.x0; x <= outR.x1; x++) {
          const i = row + x;
          if (!land[i]) {
            cache.data[i] = 128;
            continue;
          }
          const x0 = x > 2 ? x - 2 : 0;
          const x1 = x + 2 < gw ? x + 2 : gw - 1;
          const gx = ((field[row + x1] - field[row + x0]) / Math.max(1, x1 - x0)) / cell * 2.4;
          const gy = ((field[y1 * gw + x] - field[y0 * gw + x]) / Math.max(1, y1 - y0)) / cell * 2.4;
          const len = Math.sqrt(gx * gx + gy * gy + 1);
          const dot = (-gx * Lx - gy * Ly + Lz) / len;
          cache.data[i] = Math.round(clamp(dot, 0, 1) * 255);
        }
      }
      return true;
    }

    /**
     * Кисть высоты: меняет байты `hydro.elevCoarse` — ту самую высоту, из
     * которой считается климат. Ничего не пересчитывает: климат, реки и горы
     * после правки устаревают, их обновляют отдельно.
     *
     * `amount` — прибавка в байтах (0…255 на всю шкалу высот), со знаком;
     * `softness` 0 — жёсткий край, 1 — плавный к центру; `landOnly` не даёт
     * поднимать дно моря.
     *
     * Возвращает прямоугольник в мировых px или null.
     */
    stampHeight(opts) {
      const h = this.hydro;
      const ec = h && h.elevCoarse;
      if (!ec || !ec.data || !ec.data.length) return null;
      const x = opts.x;
      const y = opts.y;
      const radius = Math.max(1, opts.radius || 1);
      const amount = opts.amount || 0;
      if (!amount) return null;
      const soft = clamp(opts.softness == null ? 0.6 : opts.softness, 0, 1);
      const landOnly = !!opts.landOnly;
      const cell = ec.cell || 1;
      const gw = ec.gw;
      const gh = ec.gh;
      const data = ec.data;
      const mask = this.mask;
      const mw = this.w;
      const polygon = opts.polygon;
      const box = polygon ? window.AF.Region.bboxOf(polygon, this.w, this.h) : null;
      if (polygon && !box) return null;
      const x0 = Math.max(0, Math.floor((box ? box.x0 : x-radius) / cell));
      const y0 = Math.max(0, Math.floor((box ? box.y0 : y-radius) / cell));
      const x1 = Math.min(gw - 1, Math.ceil((box ? box.x1 : x+radius) / cell));
      const y1 = Math.min(gh - 1, Math.ceil((box ? box.y1 : y+radius) / cell));
      let changed = false;
      for (let gy = y0; gy <= y1; gy++) {
        for (let gx = x0; gx <= x1; gx++) {
          const cx = (gx + 0.5) * cell;
          const cy = (gy + 0.5) * cell;
          const d = Math.hypot(cx - x, cy - y);
          if (polygon ? !window.AF.Region.pointInPoly(polygon, cx, cy) : d > radius) continue;
          // Маска — по центру клетки: поднимать море можно, если галочка снята.
          let isLand = true;
          if (mask) {
            const px = Math.min(mw - 1, Math.max(0, cx | 0));
            const py = Math.min(this.h - 1, Math.max(0, cy | 0));
            isLand = mask[py * mw + px] > 127;
          }
          if (landOnly && !isLand) continue;
          // Край: при softness = 0 — жёсткий, иначе плавное затухание.
          let w = polygon ? 1 : 1 - d / radius;
          if (!polygon && soft > 0.01) w = clamp(w / Math.max(0.02, soft), 0, 1);
          w = w * w * (3 - 2 * w);
          const i = gy * gw + gx;
          let v = data[i] + amount * w;
          const climate = window.AF && window.AF.Climate;
          if (opts.liftLowland && isLand && amount > 0 && w > 0 && climate) {
            const threshold = climate.ALT_BASE * 255 / (ec.max > 0 ? ec.max : 1);
            const lifted = threshold + amount;
            v = Math.max(v, data[i] + (lifted - data[i]) * w);
          }
          const nv = v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
          if (nv !== data[i]) {
            data[i] = nv;
            changed = true;
          }
        }
      }
      if (!changed) return null;
      if (box) return box;
      return {
        x0: Math.max(0, Math.floor(x - radius)),
        y0: Math.max(0, Math.floor(y - radius)),
        x1: Math.min(this.w, Math.ceil(x + radius)),
        y1: Math.min(this.h, Math.ceil(y + radius))
      };
    }

    hasBathymetry() {
      const params = this.world?.params;
      return params?.bathymetryVersion === 1 && params.tectonics === 1 && !params.sketch &&
        this.world.plates?.length >= 2 && !!window.AF.OceanFlow?.waterKinds && !!window.AF.Hydro?.bathymetry;
    }

    oceanDepths() {
      if (!this.hasBathymetry()) return null;
      if (this._bathymetry?.world !== this.world || this._bathymetry.mask !== this.mask) {
        const grid = window.AF.Hydro.bathymetry(this.mask, this.w, this.h, this.world);
        this._bathymetry = { world: this.world, mask: this.mask, grid };
      }
      return this._bathymetry.grid;
    }

    oceanDepthAt(x, y, grid = this.oceanDepths()) {
      if (!grid || x < 0 || y < 0 || x >= this.w || y >= this.h || this.mask[Math.floor(y) * this.w + Math.floor(x)] >= 128) return 0;
      const { gw, gh, cell, data } = grid;
      if (!data[Math.floor(y / cell) * gw + Math.floor(x / cell)]) return 0;
      const u = clamp(x / cell - 0.5, 0, gw - 1), v = clamp(y / cell - 0.5, 0, gh - 1);
      const col = Math.floor(u), row = Math.floor(v);
      const a = row * gw + col, b = col + 1 < gw ? a + 1 : a;
      const step = row + 1 < gh ? gw : 0;
      const top = data[a] + (data[b] - data[a]) * (u - col);
      const bottom = data[a + step] + (data[b + step] - data[a + step]) * (u - col);
      return Math.round(top + (bottom - top) * (v - row));
    }

    /**
     * Шкала высот для режима «Высоты»: LUT «номер корзины высоты → цвет» и
     * подписи легенды.
     *
     * Положение на шкале — корень из высоты, а не сама высота: рельеф вогнутый
     * (половина суши ниже 25 м, p90 = 788 м), и линейная шкала отдала бы 75 %
     * карты первому цвету. Корень растягивает низины, где и стоит почти всё,
     * и оставляет место хребтам; подписи легенды — настоящие метры.
     *
     * Считается один раз на климат: 256 корзин, проход по клеткам — единицы
     * миллисекунд, а в пиксельном цикле остаётся одна выборка из LUT.
     */
    heightRamp() {
      const cl = this.climate;
      if (!cl || !cl.alt || !cl.land) return null;
      if (this._heightRamp && this._heightRamp.cl === cl) return this._heightRamp.data;
      const F = window.AF && window.AF.Climate;
      const max = cl.version >= 5 ? F.HIGH_ALT : (F && F.MAX_ALT) || 3200;
      const BINS = 256;
      const ramp = this.heightRampColors();
      const binOf = (a) => {
        const k = Math.round(((a > 0 ? a : 0) / max) * (BINS - 1));
        return k < 0 ? 0 : k > BINS - 1 ? BINS - 1 : k;
      };
      // Цвет корзины: корень из высоты.
      const lut = new Uint8ClampedArray(BINS * 3);
      for (let k = 0; k < BINS; k++) {
        const c = heightRampColor(Math.sqrt(k / (BINS - 1)), ramp);
        lut[k * 3] = c[0];
        lut[k * 3 + 1] = c[1];
        lut[k * 3 + 2] = c[2];
      }
      // Подписи: круглые метры, цвет — тот же, что у корзины с этой высотой.
      const stops = HEIGHT_TICK_M.map((m) => {
        const f = Math.sqrt(clamp(m / max, 0, 1));
        return { f, m, rgb: heightRampColor(f, ramp) };
      });
      stops.push({ f: 1, m: max, rgb: heightRampColor(1, ramp) });
      const data = { lut, binOf, stops, max };
      this._heightRamp = { cl, data };
      return data;
    }

    /**
     * Шкала высот с учётом палитры карты: `palette.height0…height5` заменяют
     * якоря по одному. Без ключей — прежние цвета, поэтому старые карты
     * рисуются бит-в-бит как раньше.
     */
    heightRampColors() {
      const pal = this.palette || {};
      return HEIGHT_RAMP.map((def, i) => {
        const hex = pal['height' + i];
        if (typeof hex === 'string' && /^#[0-9a-f]{6}$/i.test(hex)) return hexToRgb(hex);
        return def;
      });
    }

    /**
     * Оттенки биомов с учётом палитры: `palette.biome0…biome16` заменяют
     * цвета `BIOME_TINTS` по одному.
     */
    biomeTints() {
      const pal = this.palette || {};
      return BIOME_TINTS.map((def, i) => {
        const hex = pal['biome' + i];
        if (typeof hex === 'string' && /^#[0-9a-f]{6}$/i.test(hex)) return hexToRgb(hex);
        return def;
      });
    }

    /**
     * Где проходит экватор: доля высоты листа (0…1) или null, если климата
     * нет. Берём живое значение из параметров карты — так линия едет под
     * курсором ещё до пересборки климата; если параметров нет, падаем на
     * посчитанные поля.
     */
    equatorAt() {
      const p = this.world && this.world.params && this.world.params.climate;
      if (p && Number.isFinite(Number(p.equator))) return clamp(Number(p.equator), 0.1, 0.9);
      const cl = this.climate;
      if (cl && Number.isFinite(cl.equator)) return clamp(cl.equator, 0.1, 0.9);
      return null;
    }

    /**
     * Сглаженная температура воды для вида. Поле SST переносится течением
     * шагами по 10 клеток и потому ступенчатое; на карте это дало бы квадраты
     * вдоль кромки льда. Размываем копию (не трогая данные климата), чтобы
     * физика осталась побитово прежней, а цвет и лёд были гладкими.
     */
    smoothedSst() {
      if (this._sstSmooth !== null) return this._sstSmooth;
      const cl = this.climate;
      if (!cl || !cl.sst || !cl.gw || !cl.gh) {
        this._sstSmooth = false;
        return null;
      }
      const gw = cl.gw;
      const gh = cl.gh;
      const n = gw * gh;
      let a = new Float32Array(cl.iceSurface || cl.sst);
      let b = new Float32Array(n);
      for (let pass = 0; pass < 2; pass++) {
        for (let y = 0; y < gh; y++) {
          const y0 = y > 0 ? y - 1 : 0;
          const y1 = y + 1 < gh ? y + 1 : gh - 1;
          for (let x = 0; x < gw; x++) {
            const x0 = x > 0 ? x - 1 : 0;
            const x1 = x + 1 < gw ? x + 1 : gw - 1;
            const s = a[y0 * gw + x0] + a[y0 * gw + x] + a[y0 * gw + x1] +
              a[y * gw + x0] + a[y * gw + x] + a[y * gw + x1] +
              a[y1 * gw + x0] + a[y1 * gw + x] + a[y1 * gw + x1];
            b[y * gw + x] = s / 9;
          }
        }
        const t = a;
        a = b;
        b = t;
      }
      this._sstSmooth = a;
      return a;
    }

    /**
     * Цвета биомов на сетке климата. В пиксельном цикле остаётся одна
     * билинейная выборка: пересчитывать «биом → оттенок» на каждый пиксель
     * дорого, а сетка климата и так мельче любого пятна на карте.
     *
     * Порядок оттенков обязан совпадать с `Climate.BIOME` (climate.js):
     * ледник, тундра, тайга, холодная степь, умеренный лес, степь, холодная
     * пустыня, саванна, сухой тропик, пустыня, тропический лес, высокогорье,
     * полупустыня, лесостепь, умеренный дождевой лес, горный пояс,
     * тропический листопадный лес.
     */
    /** Общие параметры цвета суши: стиль, режим высот, сила. */
    #climateColorContext(cl) {
      const c = this.colors;
      const byHeight = !!(this.visibility && this.visibility.heights === true);
      const ramp = byHeight ? this.heightRamp() : null;
      const byStyle = { parchment: 0.55, emerald: 0.68, ash: 0.42, ink: 0.24 };
      const pal = this.palette || {};
      let strength = cl.strength;
      if (!Number.isFinite(strength)) {
        strength = byStyle[pal.id] != null ? byStyle[pal.id] : 0.4;
      }
      strength = clamp(strength, 0, 1);
      const tints = this.biomeTints();
      return {
        land: c.landMid,
        tints,
        snow: tints[0],
        ramp,
        strength,
        // Режим высот — физическая карта, а не стилизация: у палитры свой
        // «мягкий» коэффициент, но с ним шкала высот читается как один цвет.
        heightStrength: Math.max(strength, 0.8)
      };
    }

    /** Цвет одной клетки климата до размытия; `o` — смещение в приёмнике. */
    #climateColorAt(out, o, i, cl, ctx) {
      const land = ctx.land;
      const tints = ctx.tints;
      let r = land[0];
      let g = land[1];
      let b = land[2];
      // Вода биома не имеет: заливка нейтральная, иначе вдоль всего берега
      // появилась бы белая кайма от «ледника» по умолчанию.
      if (cl.land && cl.land[i]) {
        if (ctx.ramp) {
          const k = ctx.ramp.binOf(cl.alt[i]) * 3;
          const tr = ctx.ramp.lut[k];
          const tg = ctx.ramp.lut[k + 1];
          const tb = ctx.ramp.lut[k + 2];
          out[o] = land[0] + (tr - land[0]) * ctx.heightStrength;
          out[o + 1] = land[1] + (tg - land[1]) * ctx.heightStrength;
          out[o + 2] = land[2] + (tb - land[2]) * ctx.heightStrength;
          return;
        }
        const t = tints[cl.biome[i]] || tints[0];
        // Мягкая кромка: у самого порога цвет берётся как среднее между
        // «этим» биомом и тем, что был бы при сдвиге температуры и осадков.
        // Так граница пояса — градиент, а не ступенька; дальше от порога
        // поправка нулевая, и цвет остаётся чистым.
        const F = window.AF && window.AF.Climate;
        let tr = t[0];
        let tg = t[1];
        let tb = t[2];
        if (F && F.classify && !(cl.version >= 6)) {
          const T = cl.temp[i];
          const P = cl.precip[i];
          const A = cl.alt ? cl.alt[i] : 0;
          const nT = tints[F.classify(T + 3, P, A)] || t;
          const nP = tints[F.classify(T, P * 1.3 + 25, A)] || t;
          tr = (t[0] * 2 + nT[0] + nP[0]) * 0.25;
          tg = (t[1] * 2 + nT[1] + nP[1]) * 0.25;
          tb = (t[2] * 2 + nT[2] + nP[2]) * 0.25;
        }
        r = land[0] + (tr - land[0]) * ctx.strength;
        g = land[1] + (tg - land[1]) * ctx.strength;
        b = land[2] + (tb - land[2]) * ctx.strength;
      }
      out[o] = r;
      out[o + 1] = g;
      out[o + 2] = b;
    }

    /** Снег поверх уже размытого цвета; `o` — смещение в приёмнике. */
    #climateSnowAt(out, o, i, cl, seed, snow) {
      if (!(cl.land && cl.land[i])) return;
      const gw = cl.gw;
      const gx = i % gw;
      const gy = (i / gw) | 0;
      const wx = gx * cl.cell;
      const wy = gy * cl.cell;
      // одна октава шума: вторая (50 px) почти не меняла границу, но
      // стоила ещё один вызов шума на клетку
      const snowT = -6 + (noise2(wx * 0.004, wy * 0.004, seed + 211) - 0.5) * 6;
      const icy = clamp((snowT - cl.temp[i]) / 0.35, 0, 1);
      if (icy <= 0) return;
      out[o] += (snow[0] - out[o]) * icy;
      out[o + 1] += (snow[1] - out[o + 1]) * icy;
      out[o + 2] += (snow[2] - out[o + 2]) * icy;
      // снег не должен быть залитой белой плитой: тот же шум, что двигает
      // границу, даёт неровность поверхности
      const lift = (snowT + 6) * 2 * icy;
      out[o] += lift;
      out[o + 1] += lift;
      out[o + 2] += lift;
    }

    // Поле весов на климатической сетке. При отрисовке выбираем один класс,
    // интерполируя его вес, поэтому между областями нет полосы смешанных цветов.
    #buildBiomeAtlas(cl) {
      const { gw, gh, land, biome } = cl;
      const count = BIOME_TINTS.length;
      const weights = new Uint8Array(gw * gh * count);
      const winners = new Uint8Array(gw * gh);
      const sums = new Float32Array(count);
      const kernel = [];
      for (let y = -4; y <= 4; y++) {
        for (let x = -4; x <= 4; x++) kernel.push(Math.exp(-(x * x + y * y) / 6));
      }
      for (let y = 0; y < gh; y++) {
        for (let x = 0; x < gw; x++) {
          const k = y * gw + x;
          sums.fill(0);
          for (let j = Math.max(-4, -y); j <= Math.min(4, gh - 1 - y); j++) {
            for (let i = Math.max(-4, -x); i <= Math.min(4, gw - 1 - x); i++) {
              const p = k + j * gw + i;
              if (land[p]) sums[biome[p]] += kernel[(j + 4) * 9 + i + 4];
            }
          }
          if (land[k] && x >= 3 && y >= 3 && x < gw - 3 && y < gh - 3) {
            for (const step of [1, gw, gw + 1, gw - 1]) {
              let d = -3;
              while (d <= 3 && land[k + d * step] && biome[k + d * step] === biome[k]) d++;
              if (d > 3) { sums[biome[k]] += 5; break; }
            }
          }
          let best = -1;
          winners[k] = 255;
          for (let id = 0; id < count; id++) {
            const weight = Math.round(sums[id] * 10);
            weights[k * count + id] = weight;
            if (weight > 0 && weight > best) { best = weight; winners[k] = id; }
          }
        }
      }
      return { weights, winners };
    }

    biomeMismatch(biome, i) {
      const ranges = biome.conditions;
      if (!ranges) return null;
      for (const key of ['temp', 'precip', 'alt', 'coldTemp', 'warmTemp', 'warmRain', 'coldRain', 'minSoil']) {
        const range = ranges[key];
        if (!range) continue;
        const value = this.climate[key] ? this.climate[key][i] : window.AF.Climate.seasonalValue(this.climate, i, key);
        if (!Number.isFinite(value)) return { key, unavailable: true };
        if (range.min != null && value < range.min) return { key, value, bound: range.min, low: true };
        if (range.max != null && value > range.max) return { key, value, bound: range.max, low: false };
      }
      return null;
    }

    invalidateBanks() {
      this._banks = null;
    }

    atlasBiomeAt(x, y, includeBanks = true) {
      const manual = this.paintedBiomeAt(x, y);
      if (manual !== undefined) return manual;
      const cl = this.climate;
      const atlas = this._biomeAtlas;
      if (!cl || !atlas) return -1;
      if (this.generatedBiomes) {
        const generated = this.generatedBiomes[Math.floor(y / cl.cell) * cl.gw + Math.floor(x / cl.cell)];
        if (generated) return generated;
      }
      const u = clamp(x / cl.cell - 0.5, 0, cl.gw - 1);
      const v = clamp(y / cl.cell - 0.5, 0, cl.gh - 1);
      const ix = Math.floor(u), iy = Math.floor(v);
      const a = iy * cl.gw + ix, b = a + Number(ix + 1 < cl.gw);
      const c = a + (iy + 1 < cl.gh ? cl.gw : 0), d = c + b - a;
      const { winners, weights } = atlas;
      const first = winners[a];
      const tx = u - ix, ty = v - iy, count = BIOME_TINTS.length;
      let winner = first === 255 ? -1 : first;
      if (first !== winners[b] || first !== winners[c] || first !== winners[d]) {
        let best = 0;
        winner = -1;
        for (let id = 0; id < count; id++) {
          const top = weights[a * count + id] * (1 - tx) + weights[b * count + id] * tx;
          const bottom = weights[c * count + id] * (1 - tx) + weights[d * count + id] * tx;
          const score = top * (1 - ty) + bottom * ty;
          if (score > best) { best = score; winner = id; }
        }
      }
      // Узкая пойма не должна исчезать при сглаживании региональных биомов.
      // Ручные и авторские биомы уже выбраны выше.
      if (includeBanks && cl.version >= 5 && this.hydro) {
        const { BIOME, bankMoisture } = window.AF.Climate;
        if (winner === BIOME.DESERT || winner === BIOME.SEMI_DESERT || winner === BIOME.COLD_DESERT) {
          const wet = this._banks ??= bankMoisture(cl, this.hydro);
          const amount = (wet[a] * (1 - tx) + wet[b] * tx) * (1 - ty) +
            (wet[c] * (1 - tx) + wet[d] * tx) * ty;
          if (amount >= 70) {
            if (winner === BIOME.COLD_DESERT) return BIOME.COLD_STEPPE;
            return amount >= 142 ? BIOME.WOODLAND : BIOME.STEPPE;
          }
        }
      }
      return winner;
    }

    paintedBiomeAt(x, y) {
      if (!this.biomePaint.size) return undefined;
      const cell = this.biomePaintCell;
      return this.biomePaint.get(Math.floor(y / cell) * Math.ceil(this.w / cell) + Math.floor(x / cell));
    }

    buildClimateColors() {
      const cl = this.climate;
      if (!cl || !cl.biome || !cl.temp) {
        this._climColors = null;
        return;
      }
      const n = cl.gw * cl.gh;
      const out = new Uint8Array(n * 3);
      const ctx = this.#climateColorContext(cl);
      const enabled = [...this.customBiomes].filter(([, biome]) => biome.generate);
      const rules = JSON.stringify(enabled.map(([id, b]) => [id, b.generate, b.conditions, b.libraryId]));
      if (!enabled.length) this.generatedBiomes = null;
      if (enabled.length && (this._generatedClimate !== cl || this._generatedRules !== rules || !this.generatedBiomes)) {
        this.generatedBiomes = new Uint32Array(n);
        for (const [id, biome] of enabled) {
          let seed = this.world?.seed ?? this.seed;
          for (const ch of biome.libraryId || String(id)) seed = Math.imul(seed ^ ch.charCodeAt(0), 16777619);
          for (let i = 0; i < n; i++) {
            if (!cl.land[i] || this.generatedBiomes[i]) continue;
            if (this.biomeMismatch(biome, i)) continue;
            if (biome.generate === 'all' || noise2((i % cl.gw) / 14, Math.floor(i / cl.gw) / 14, seed) > 0.58)
              this.generatedBiomes[i] = id;
          }
        }
      }
      this._generatedClimate = cl;
      this._generatedRules = rules;
      if (!this._biomeAtlas && cl.land) this._biomeAtlas = this.#buildBiomeAtlas(cl);
      this._atlasColors = ctx.tints.map(rgb => rgb.map((v, c) =>
        Math.floor(ctx.land[c] + (v - ctx.land[c]) * ctx.strength)));
      this._customAtlasColors = new Map();
      for (const [id, biome] of this.customBiomes) {
        this._customAtlasColors.set(id, hexToRgb(biome.color).map((v, c) =>
          Math.floor(ctx.land[c] + (v - ctx.land[c]) * ctx.strength)));
      }
      for (let i = 0; i < n; i++) this.#climateColorAt(out, i * 3, i, cl, ctx);
      // Ступенчатая функция «биом → цвет» на мелкой сетке даёт камуфляж:
      // у порога осадков соседние клетки попадают в разные классы. Размываем
      // сетку ЦВЕТОВ (а не классов): кромки становятся мягкими, а где именно
      // проходит граница пояса — не меняется.
      blurRgb(out, cl.gw, cl.gh, 4);

      // Снег — ПОСЛЕ размытия и отдельным проходом. Раньше он мешался в тот же
      // цвет с порогом −6 °C и шириной 10 °C: белое пятно расползалось на
      // сотню пикселей и накрывало реки и предгорья. Теперь у снега своя
      // граница: порог −6 °C, переход 1.2 °C, а сама граница гуляет шумом
      // (±3 °C на 250 px и ±1 °C на 50 px) — иначе на равнине она шла бы
      // линейкой по широте, как когда-то кромка морского льда.
      const seed = this.seed | 0;
      for (let i = 0; i < n; i++) this.#climateSnowAt(out, i * 3, i, cl, seed, ctx.snow);

      this._climColors = out;
      this._climCell = cl.cell;
      this._climGw = cl.gw;
      this._climGh = cl.gh;
    }

    /**
     * Цвета только для прямоугольника, задетого кистью высоты.
     *
     * Мазок меняет высоту в `altRect`; цвет до размытия меняется там же,
     * после четырёх проходов размытия — в `altRect + 4`. Чтобы посчитать
     * эти клетки честно, берём базу с запасом ещё 5 клеток: четыре на само
     * размытие и одна на то, чтобы край патча не повлиял на результат.
     * Снег зависит только от температуры и шума, поэтому его достаточно
     * наложить на итоговый прямоугольник.
     */
    #buildClimateColorsRect(altRect) {
      const cl = this.climate;
      const dst = this._climColors;
      if (!cl || !cl.biome || !cl.temp || !dst) return false;
      if (this._climGw !== cl.gw || this._climGh !== cl.gh) return false;
      const gw = cl.gw;
      const gh = cl.gh;
      const outR = expandGridRect(altRect, 4, gw, gh);
      // Четыре прохода размытия: чтобы край патча не влиял на outR, нужен
      // запас ещё на один проход (4 + 1).
      const work = expandGridRect(outR, 5, gw, gh);
      const ww = work.x1 - work.x0 + 1;
      const wh = work.y1 - work.y0 + 1;
      if (ww <= 0 || wh <= 0) return true;
      const base = new Uint8Array(ww * wh * 3);
      const ctx = this.#climateColorContext(cl);
      for (let gy = work.y0; gy <= work.y1; gy++) {
        const gi0 = gy * gw;
        for (let gx = work.x0; gx <= work.x1; gx++) {
          const li = ((gy - work.y0) * ww + (gx - work.x0)) * 3;
          this.#climateColorAt(base, li, gi0 + gx, cl, ctx);
        }
      }
      blurRgb(base, ww, wh, 4);
      const seed = this.seed | 0;
      for (let gy = outR.y0; gy <= outR.y1; gy++) {
        const gi0 = gy * gw;
        const lrow = (gy - work.y0) * ww;
        for (let gx = outR.x0; gx <= outR.x1; gx++) {
          const gi = gi0 + gx;
          const li = (lrow + (gx - work.x0)) * 3;
          this.#climateSnowAt(base, li, gi, cl, seed, ctx.snow);
          dst[gi * 3] = base[li];
          dst[gi * 3 + 1] = base[li + 1];
          dst[gi * 3 + 2] = base[li + 2];
        }
      }
      return true;
    }

    /** Атмосфера и параметры текстур. Не трогает SDF и мир. */
    setStyle(style) {
      const A = window.AF && window.AF.Appearance;
      this.style = A ? A.normalizeMapStyle(style) : Object.assign({}, style);
    }

    setTexture(kind, texture) {
      if (kind !== 'land' && kind !== 'water') return;
      if (!this.textures) this.textures = { land: null, water: null };
      const ok = texture && texture.data && texture.w && texture.h &&
        (texture.w & (texture.w - 1)) === 0 && (texture.h & (texture.h - 1)) === 0;
      this.textures[kind] = ok ? texture : null;
    }

    setTextures(textures) {
      this.textures = { land: null, water: null };
      if (!textures) return;
      this.setTexture('land', textures.land);
      this.setTexture('water', textures.water);
    }

    // --------------------------------------------------------------- рендер
    // Карта больше не держится одним полотном: рендерим произвольный регион
    // в заданном масштабе (stride). По этому API работают тайлы и экспорт.

    /**
     * Отрисовать регион мира в ImageData.
     * @param {ImageData} img приёмник (outW × outH)
     * @param {number} wx0 мировая координата левого верхнего угла
     * @param {number} wy0 мировая координата верха
     * @param {number} stride сколько мировых пикселей на один выходной
     */
    // Поле расстояний до берега считается ОДИН раз на карту и живёт в памяти
    // в половинном разрешении (4 байта на 4 пикселя карты). Тайлы и зум только
    // выбирают из него значения, поэтому кадр не зависит от размера карты.

    /** Построить/обновить поле расстояний в области (мировые координаты). */
    updateSdf(x0, y0, x1, y1) {
      if (!this.sdfHalf) {
        this.rebuildSdfAll();
        return;
      }
      const half = this.SDF_STRIDE;
      const msc = this.maskScale || 1;
      const marginCells = Math.ceil((Math.max(6, this.palette.shore || 40) + 18) / msc / half) + 2;
      const gx0 = clamp(Math.floor(x0 / half) - 1, 0, this.sdfW - 1);
      const gy0 = clamp(Math.floor(y0 / half) - 1, 0, this.sdfH - 1);
      const gx1 = clamp(Math.ceil(x1 / half) + 1, 0, this.sdfW - 1);
      const gy1 = clamp(Math.ceil(y1 / half) + 1, 0, this.sdfH - 1);
      this.#buildSdfRegion(gx0, gy0, gx1, gy1, marginCells);
    }

    rebuildSdfAll() {
      const half = this.SDF_STRIDE;
      this.sdfW = Math.ceil(this.w / half);
      this.sdfH = Math.ceil(this.h / half);
      this.sdfHalf = new Float32Array(this.sdfW * this.sdfH);
      const msc = this.maskScale || 1;
      const marginCells = Math.ceil((Math.max(6, this.palette.shore || 40) + 22) / msc / half) + 2;
      this.#buildSdfRegion(0, 0, this.sdfW - 1, this.sdfH - 1, marginCells);
      this.sdfKey = { shore: this.palette.shore };
    }

    /** Пересчитать поле в прямоугольнике half-сетки [gx0..gx1]×[gy0..gy1]. */
    #buildSdfRegion(gx0, gy0, gx1, gy1, marginCells) {
      const W = this.w;
      const H = this.h;
      const mask = this.mask;
      const half = this.SDF_STRIDE;
      const buf = this._buf;

      const wx0 = Math.max(0, gx0 - marginCells);
      const wy0 = Math.max(0, gy0 - marginCells);
      const wx1 = Math.min(this.sdfW - 1, gx1 + marginCells);
      const wy1 = Math.min(this.sdfH - 1, gy1 + marginCells);
      const gw = wx1 - wx0 + 1;
      const gh = wy1 - wy0 + 1;
      if (gw <= 0 || gh <= 0) return;

      const n = gw * gh;
      if (buf.ww < gw || buf.wh < gh) {
        const cap = Math.max(gw, buf.ww) * Math.max(gh, buf.wh);
        buf.land = new Uint8Array(cap);
        buf.dist = new Float64Array(cap);
        buf.sd = new Float32Array(cap);
        buf.ww = Math.max(gw, buf.ww);
        buf.wh = Math.max(gh, buf.wh);
      }
      const land = buf.land;
      const dist = buf.dist;
      const sd = buf.sd;

      // 1. маска в половинном разрешении
      for (let gy = 0; gy < gh; gy++) {
        const my = clamp((wy0 + gy) * half, 0, H - 1);
        const rowM = my * W;
        const row = gy * gw;
        for (let gx = 0; gx < gw; gx++) {
          const mx = clamp((wx0 + gx) * half, 0, W - 1);
          land[row + gx] = mask[rowM + mx] >= 128 ? 1 : 0;
        }
      }

      // 2. границы
      for (let gy = 0; gy < gh; gy++) {
        const row = gy * gw;
        const down = gy < gh - 1 ? gw : 0;
        for (let gx = 0; gx < gw; gx++) {
          const i = row + gx;
          const v = land[i];
          let border = 0;
          if (gx > 0 && land[i - 1] !== v) border = 1;
          else if (gx < gw - 1 && land[i + 1] !== v) border = 1;
          else if (gy > 0 && land[i - gw] !== v) border = 1;
          else if (down && land[i + down] !== v) border = 1;
          dist[i] = border ? 0 : INF;
        }
      }

      // 3. точное преобразование расстояний
      const maxDim = Math.max(gw, gh);
      const tmpIn = new Float64Array(maxDim);
      const tmpOut = new Float64Array(maxDim);
      for (let gy = 0; gy < gh; gy++) {
        const row = gy * gw;
        for (let gx = 0; gx < gw; gx++) tmpIn[gx] = dist[row + gx];
        dt1d(tmpIn, gw, tmpOut);
        for (let gx = 0; gx < gw; gx++) dist[row + gx] = tmpOut[gx];
      }
      for (let gx = 0; gx < gw; gx++) {
        for (let gy = 0; gy < gh; gy++) tmpIn[gy] = dist[gy * gw + gx];
        dt1d(tmpIn, gh, tmpOut);
        for (let gy = 0; gy < gh; gy++) dist[gy * gw + gx] = tmpOut[gy];
      }

      // 4. знак и перевод в мировые пиксели. У мип-уровня клетка маски
      // покрывает maskScale мировых пикселей, поэтому расстояние умножается.
      const msc = this.maskScale || 1;
      for (let i = 0; i < n; i++) {
        const d = (Math.sqrt(dist[i]) + 0.5) * half * msc;
        sd[i] = land[i] ? d : -d;
      }

      // 5. лёгкое сглаживание, чтобы не читалась сетка
      const scratch = buf.scratch && buf.scratch.length >= n ? buf.scratch : (buf.scratch = new Float32Array(n));
      for (let gy = 0; gy < gh; gy++) {
        const row = gy * gw;
        for (let gx = 0; gx < gw; gx++) {
          const i = row + gx;
          const l = gx > 0 ? sd[i - 1] : sd[i];
          const r = gx < gw - 1 ? sd[i + 1] : sd[i];
          scratch[i] = (l + sd[i] + r) * (1 / 3);
        }
      }
      for (let gy = 0; gy < gh; gy++) {
        const row = gy * gw;
        for (let gx = 0; gx < gw; gx++) {
          const i = row + gx;
          const u = gy > 0 ? scratch[i - gw] : scratch[i];
          const dn = gy < gh - 1 ? scratch[i + gw] : scratch[i];
          sd[i] = (u + scratch[i] + dn) * (1 / 3);
        }
      }

      // 6. записываем только запрошенную область (без margin-кольца)
      const sdf = this.sdfHalf;
      const sw = this.sdfW;
      for (let gy = gy0; gy <= gy1; gy++) {
        const srcRow = (gy - wy0) * gw + (gx0 - wx0);
        const dstRow = gy * sw;
        for (let gx = gx0; gx <= gx1; gx++) {
          sdf[dstRow + gx] = sd[srcRow + (gx - gx0)];
        }
      }
    }

    /** Билинейная выборка поля расстояний (мировые пиксели). */
    sampleSdf(wx, wy) {
      const s = this.sdfHalf;
      if (!s) return 0;
      const sw = this.sdfW;
      const sh = this.sdfH;
      const half = this.SDF_STRIDE;
      let hx = wx / half;
      let hy = wy / half;
      if (hx < 0) hx = 0;
      else if (hx > sw - 1.002) hx = sw - 1.002;
      if (hy < 0) hy = 0;
      else if (hy > sh - 1.002) hy = sh - 1.002;
      const x0 = hx | 0;
      const y0 = hy | 0;
      const fx = hx - x0;
      const fy = hy - y0;
      const i = y0 * sw + x0;
      const a = s[i];
      const b = s[i + 1];
      const c = s[i + sw];
      const d = s[i + sw + 1];
      return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
    }

    // ------------------------------------------------------------ вода

    setHydro(hydro) {
      this.hydro = hydro || null;
      this.invalidateBanks();
      // Маска солёных озёр — производная от гидросети, пересобирается лениво.
      this._saltMask = undefined;
    }

    /**
     * Маска солёных озёр на сетке гидросети (1 — солёная клетка). Считается
     * один раз на гидросеть: клеток в солёных озёрах немного.
     */
    saltMask() {
      if (this._saltMask !== undefined) return this._saltMask;
      const h = this.hydro;
      if (!h || !Array.isArray(h.salt) || !h.salt.length) {
        this._saltMask = null;
        return null;
      }
      const gw = h.gw | 0;
      const gh = h.gh | 0;
      const n = gw * gh;
      const m = new Uint8Array(n);
      for (const c of h.salt) if (c >= 0 && c < n) m[c] = 1;
      this._saltMask = m;
      return m;
    }

    clearHydro() {
      this.setHydro(null);
    }

    /**
     * Слой гор. `visible` — состояние просмотра, как у воды: в файл не пишется.
     * Треугольники лежат в мировых координатах, поэтому тайл и монолит дают
     * один и тот же пиксель на стыке.
     */
    setMountains(mountains) {
      this.mountains = mountains || null;
    }

    clearMountains() {
      this.mountains = null;
    }

    /**
     * Страны: список контуров в мировых координатах. `visible` здесь живёт
     * в общих флагах видимости (`visibility.countries`), а не в самих данных:
     * скрыть границы — это просмотр, а не правка карты.
     */
    setCountries(countries) {
      this.countries = Array.isArray(countries) ? countries : null;
    }

    clearCountries() {
      this.countries = null;
    }

    /**
     * Флаги видимости базовых слоёв. Меняются только на время просмотра:
     * сюда приходят «скрыть сушу/воду/реки/болота» из панели «Видимость».
     */
    setVisibility(flags) {
      if (!this.visibility) this.visibility = { land: true, water: true, rivers: true, marshes: true, countries: true };
      if (!flags) return;
      let relight = false;
      for (const key of ['land', 'water', 'rivers', 'marshes', 'countries', 'climate', 'currents', 'oceanFlow', 'ice', 'equator', 'heights', 'contours', 'relief', 'volcanoes', 'submarineVolcanoes', 'reliefMountains']) {
        if (flags[key] === undefined) continue;
        const value = flags[key] !== false;
        // «Высоты» меняют не прозрачность, а палитру суши: цвета надо
        // пересобрать, иначе переключение ничего не покажет.
        if (key === 'heights' && this.visibility.heights !== value) relight = true;
        this.visibility[key] = value;
      }
      if (relight && this.climate) this.buildClimateColors();
    }

    /**
     * Слой воды для текущего региона: реки. Озёра сюда не входят — озеро это
     * вода в маске (вырез в суше), её рисует то же поле расстояний, что и море.
     * Возвращает готовый RGBA-слой и прямоугольник, где он не пуст.
     */
    /**
     * Слой течений: редкие стрелки по воде, тёплые к красному, холодные к
     * синему. Данные — поля `climate.currents` и `climate.sst` на клетках
     * климата; рисуется в мировых координатах, поэтому шва на стыке тайлов нет.
     * Слой чисто видовой: в `.wmap` ничего не добавляется.
     */
    #buildCurrentLayer(outW, outH, wx0, wy0, stride, screenPx, oceanFlow) {
      const cl = this.climate;
      const field = cl?.ocean;
      const cur = cl && cl.currents;
      const sst = cl && cl.sst;
      const iceSurface = cl && (cl.iceSurface || sst);
      const F = window.AF && window.AF.Climate;
      const n = outW * outH;
      if (!this._curLayer || this._curLayer.length !== n * 4) this._curLayer = new Uint8ClampedArray(n * 4);
      const layer = this._curLayer;
      layer.fill(0);
      if (oceanFlow)
        return window.AF.OceanAtlas.draw(this, layer, outW, outH, wx0, wy0, stride, screenPx);
      if ((!field && (!cur || !sst)) || !F) return { layer, bb: null };
      const c = this.colors;
      const gw = cl.gw;
      const gh = cl.gh;
      const cell = cl.cell;
      // Шаг стрелок в экранных пикселях: при сильном отдалении реже, чтобы
      // море не превращалось в частокол.
      const stepOut = stride > 6 ? 96 : stride > 2 ? 84 : 72;
      const step = stepOut * stride;
      const pad = 16 * stride;
      const gx0 = Math.ceil((wx0 - pad) / step) * step;
      const gy0 = Math.ceil((wy0 - pad) / step) * step;
      const endX = wx0 + outW * stride + pad;
      const endY = wy0 + outH * stride + pad;
      let bb = null;
      const plot = (px, py, r0, g0, b0, a) => {
        if (px < 0 || py < 0 || px >= outW || py >= outH) return;
        const idx = (py * outW + px) << 2;
        const na = a * 255;
        if (na <= layer[idx + 3]) return;
        layer[idx] = r0;
        layer[idx + 1] = g0;
        layer[idx + 2] = b0;
        layer[idx + 3] = na;
        if (!bb) bb = { x0: px, y0: py, x1: px + 1, y1: py + 1 };
        else {
          if (px < bb.x0) bb.x0 = px;
          if (py < bb.y0) bb.y0 = py;
          if (px + 1 > bb.x1) bb.x1 = px + 1;
          if (py + 1 > bb.y1) bb.y1 = py + 1;
        }
      };
      const line = (x1, y1, x2, y2, r0, g0, b0, a) => {
        const dx = x2 - x1;
        const dy = y2 - y1;
        const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))));
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          plot(Math.round(x1 + dx * t), Math.round(y1 + dy * t), r0, g0, b0, a);
        }
      };
      for (let wy = gy0; wy <= endY; wy += step) {
        for (let wx = gx0; wx <= endX; wx += step) {
          const gx = Math.floor(wx / cell);
          const gy = Math.floor(wy / cell);
          if (gx < 0 || gy < 0 || gx >= gw || gy >= gh) continue;
          const i = gy * gw + gx;
          if (field ? !field.kind[i] || field.kind[i] === window.AF.OceanFlow.LAKE : cl.land[i]) continue;
          const dx = field ? (field.east[i] + (gx ? field.east[i - 1] : 0)) * 0.5 : cur.cx[i];
          const dy = field ? (field.south[i] + (gy ? field.south[i - gw] : 0)) * 0.5 : cur.cy[i];
          const mag = Math.hypot(dx, dy);
          if (mag < 0.15) continue;
          // под паковым льдом стрелки не рисуем: в атласе их там нет
          if (iceSurface[i] < -3.2) continue;
          const lat = F.latitudeAt(gy, gh, cl.equator, cl.band);
          // В v1 тепло не доходило до воды, поэтому для старых карт его тут нет.
          const seaHeat = cl.version >= 2 ? cl.heat : 0;
          const normal = cl.ocean ? F.surfaceTemperature(cl,i,-1,true) : F.seaTempAt(lat, seaHeat);
          const anom = sst ? sst[i] - normal : 0;
          const col = anom >= 0 ? c.currentWarm : c.currentCold;
          const alpha = 0.42;
          const px = Math.round((wx - wx0) / stride);
          const py = Math.round((wy - wy0) / stride);
          const len = Math.max(9, Math.min(22, Math.round(9 + mag * 10)));
          const ux = dx / mag;
          const uy = dy / mag;
          const ax = px - ux * len * 0.5;
          const ay = py - uy * len * 0.5;
          const bx = px + ux * len * 0.5;
          const by = py + uy * len * 0.5;
          line(ax, ay, bx, by, col[0], col[1], col[2], alpha);
          // Голова: два коротких пера назад-в стороны от кончика.
          const hl = Math.max(3, len * 0.32);
          line(bx, by, bx - ux * hl - uy * hl * 0.6, by - uy * hl + ux * hl * 0.6, col[0], col[1], col[2], alpha);
          line(bx, by, bx - ux * hl + uy * hl * 0.6, by - uy * hl - ux * hl * 0.6, col[0], col[1], col[2], alpha);
        }
      }
      return { layer, bb };
    }

    #buildHydroLayer(outW, outH, wx0, wy0, stride) {
      const hydro = this.hydro;
      const n = outW * outH;
      if (!this._hLayer || this._hLayer.length !== n * 4) this._hLayer = new Uint8ClampedArray(n * 4);
      const layer = this._hLayer;
      layer.fill(0);
      if (!this._hMouth || this._hMouth.length !== n) this._hMouth = new Uint8Array(n);
      const mouthCoverage = this._hMouth;
      mouthCoverage.fill(0);
      const c = this.colors;
      let bb = null;

      // Замёрзшая река в холодном климате рисуется льдом, а не водой:
      // цвет воды здесь перекрывает основную заливку, и без этого реки в
      // тундре оставались синими.
      const cl = this.climate;
      const tempF = cl && cl.temp ? cl.temp : null;
      const tCell = cl ? cl.cell : 1;
      const tGw = cl ? cl.gw : 0;
      const tGh = cl ? cl.gh : 0;
      // Замёрзшая река — не белая нитка на белом снегу: чистый цвет льда почти
      // совпадает со снегом, и линия пропадала. Подмешиваем воду — русло
      // остаётся тёмным и читается даже в снеговом поле.
      const iceRiverCol = c.ice && c.river
        ? [
          c.ice[0] * 0.6 + c.river[0] * 0.4,
          c.ice[1] * 0.6 + c.river[1] * 0.4,
          c.ice[2] * 0.6 + c.river[2] * 0.4
        ]
        : (c.ice || c.river);
      const iceOn2 = !this.visibility || this.visibility.ice !== false;
      const isFrozen = (river) => {
        if (!tempF || !iceOn2) return false;
        const p = river.pts[(river.pts.length / 2) | 0];
        if (!p) return false;
        const gx = Math.floor(p[0] / tCell);
        const gy = Math.floor(p[1] / tCell);
        if (gx < 0 || gy < 0 || gx >= tGw || gy >= tGh) return false;
        return tempF[gy * tGw + gx] < -6;
      };
      // Цвет воды в русле по климату: в горах река мутная (лёд и ил), в сырой
      // низине — тёмная от таннинов. Высота и биом берутся в середине русла.
      const clAlt = cl && cl.alt ? cl.alt : null;
      const clBiome = cl && cl.biome ? cl.biome : null;
      const riverTint = (river) => {
        if (!clAlt) return c.river;
        const p = river.pts[(river.pts.length / 2) | 0];
        if (!p) return c.river;
        const gx = Math.floor(p[0] / tCell);
        const gy = Math.floor(p[1] / tCell);
        if (gx < 0 || gy < 0 || gx >= tGw || gy >= tGh) return c.river;
        const k = gy * tGw + gx;
        const alt = clAlt[k] || 0;
        const bm = clBiome ? clBiome[k] : 0;
        if (alt > 1200) return c.riverMud;
        // 2 — тундра, 3 — тайга, 4 — умеренный лес, 10 — тропический лес
        if (bm === 2 || bm === 3 || bm === 4 || bm === 10) {
          const wet = cl && cl.precip ? cl.precip[k] : 0;
          if (wet > 700) return c.riverDeep;
        }
        return c.river;
      };
      // Масштаб отрисовки: на общем виде река — картографический символ, при
      // приближении (когда экранный пиксель мельче ~3 км) — истинная ширина из
      // `wM`. Иначе на 48 Мп река в 5 км занимала бы 20 px и на 1:1, и при
      // зуме в страну.
      const kmPerPx = Number(hydro.kmPerPx) || 0;
      const screenKm = kmPerPx > 0 ? kmPerPx * stride : Infinity;
      const physT = kmPerPx > 0 ? clamp((3 - screenKm) / 2, 0, 1) : 0;
      for (const river of hydro.rivers) {
        if (!river.pts || river.pts.length < 2) continue;
        // Показываем русла длиной от одного пикселя растра при текущем масштабе.
        let worldLen = 0;
        for (let i = 1; i < river.pts.length && worldLen < stride; i++) {
          worldLen += Math.hypot(river.pts[i][0] - river.pts[i - 1][0], river.pts[i][1] - river.pts[i - 1][1]);
        }
        if (worldLen < stride) continue;
        // Пересыхающее русло (кончается в степи, не дойдя до воды) рисуется
        // выцветшим: это по-прежнему вода, но её почти нет.
        const dry = river.mouth?.type === 'basin' && (!river.mouth.cut || river.mouth.dry);
        const col = dry ? c.riverDry : isFrozen(river) ? iceRiverCol : riverTint(river);
        let widths = river.w;
        if (
          physT > 0 &&
          Array.isArray(river.wM) &&
          Array.isArray(river.w) &&
          river.wM.length === river.pts.length &&
          river.w.length === river.pts.length
        ) {
          widths = new Array(river.pts.length);
          const k = 1 / (1000 * kmPerPx);
          for (let i = 0; i < widths.length; i++) {
            widths[i] = river.w[i] * (1 - physT) + river.wM[i] * k * physT;
          }
        }
        // Один проход Chaikin на общем плане, два — при глубоком зуме: чем
        // ближе камера, тем заметнее прямые отрезки D8.
        // Новая генерация уже хранит окончательно сглаженную и проверенную
        // геометрию. Повторный Chaikin в рендере менял топологию: две чистые
        // осевые линии могли пересечься только на картинке. Старые и ручные
        // реки продолжаем сглаживать для совместимости.
        const route = river.routeFinal
          ? { pts: river.pts, widths }
          : smoothRoute(river.pts, widths, stride < 0.5 ? 2 : 1);
        const routePts = route.pts;
        widths = route.widths;
        const cutCaps = river.headCut || river.mouth?.cut
          ? { start: river.headCut, end: river.mouth?.cut }
          : null;
        // Долинная тень: широкий мягкий след под руслом. Он привязывает реку
        // к рельефу — без него линия лежит на плоском цвете биома. Рисуется
        // первым, река перекрывает его сверху.
        if ((river.order || 1) >= 2 && routePts.length >= 3) {
          const vw = Array.isArray(widths)
            ? widths.map((w) => Math.max(2.5, w * 3.2))
            : [Math.max(2.5, (widths || 1) * 3.2)];
          const base = c.landLo || c.land || c.river;
          const vc = [Math.round(base[0] * 0.72), Math.round(base[1] * 0.68), Math.round(base[2] * 0.6)];
          // Возвращённый прямоугольник обязан попасть в `bb`: композит читает
          // слой только внутри него, и раньше тень обрезалась по границе
          // тонкого русла — на карте оставались прямоугольные обрубки.
          bb = hydroUnion2(bb, hydroStroke(routePts, vw, layer, outW, outH, wx0, wy0, stride, 1.0, false, vc, true,
            0.14, null, cutCaps));
        }
        let contacts = null;
        if (river.routeFinal && (river.source === 'gen' || cutCaps)) {
          const ends = [];
          if (river.headLake) ends.push(0);
          if (river.mouth && (river.mouth.type === 'lake' || river.mouth.type === 'sea')) ends.push(routePts.length - 1);
          contacts = ends.map((i) => {
            const width = Array.isArray(widths) ? widths[i] : widths;
            return { x: (routePts[i][0] - wx0) / stride, y: (routePts[i][1] - wy0) / stride,
              radius: Math.max(3, (width || 1) / stride + 2) };
          });
        }
        bb = hydroUnion2(bb, hydroStroke(routePts, widths, layer, outW, outH, wx0, wy0, stride, 0.7, false, col, true,
          null, contacts && contacts.length ? { coverage: mouthCoverage, ends: contacts } : null, cutCaps));
      }
      return { layer, mouthCoverage, bb: bb || HYDRO_EMPTY };
    }

    /**
     * Слой болот для региона. Болото — заболоченная суша, поэтому:
     *   • оно рисуется под реками (реки строятся позже, в отдельном слое);
     *   • заливка полигона считается в МИРОВЫХ координатах, поэтому тайл и
     *     монолит дают один и тот же пиксель на стыке;
     *   • цвет и шум выводятся из палитры карты, без отдельного поля в файле;
     *   • density задаёт плотность/непрозрачность, край мягкий (2×2 подвыборка).
     * Полигон может заходить в воду — при композите он режется по суше (d > 0).
     */
    #buildMarshLayer(outW, outH, wx0, wy0, stride) {
      const hydro = this.hydro;
      const n = outW * outH;
      if (!this._mLayer || this._mLayer.length !== n * 4) this._mLayer = new Uint8ClampedArray(n * 4);
      const layer = this._mLayer;
      layer.fill(0);
      if (!this._mCov || this._mCov.length !== n) this._mCov = new Float32Array(n);
      const cov = this._mCov;
      const c = this.colors;
      // Зелёно-бурый: берём цвет растительности и сдвигаем его в болото —
      // меньше красного и синего, больше зелёного. Так болото читается на
      // любой палитре и не требует нового поля в оформлении.
      const base = [c.veg[0] * 0.72, c.veg[1] * 0.86, c.veg[2] * 0.62];
      const dark = mixRgb(base, c.shadow, 0.35);
      const light = mixRgb(base, c.landHi, 0.18);
      const seed = this.seed;
      let bb = null;
      const marshes = hydro.marshes || [];
      for (const m of marshes) {
        const pts = m.pts;
        if (!pts || pts.length < 3) continue;
        const density = clamp(Number(m.density) || 0, 0, 1);
        if (density <= 0.01) continue;
        let minX = Infinity;
        let maxX = -Infinity;
        let minY = Infinity;
        let maxY = -Infinity;
        for (const p of pts) {
          if (p[0] < minX) minX = p[0];
          if (p[0] > maxX) maxX = p[0];
          if (p[1] < minY) minY = p[1];
          if (p[1] > maxY) maxY = p[1];
        }
        let x0 = Math.floor((minX - wx0) / stride) - 1;
        let x1 = Math.ceil((maxX - wx0) / stride) + 1;
        let y0 = Math.floor((minY - wy0) / stride) - 1;
        let y1 = Math.ceil((maxY - wy0) / stride) + 1;
        if (x1 <= 0 || y1 <= 0 || x0 >= outW || y0 >= outH) continue;
        if (x0 < 0) x0 = 0;
        if (y0 < 0) y0 = 0;
        if (x1 > outW) x1 = outW;
        if (y1 > outH) y1 = outH;
        if (x1 <= x0 || y1 <= y0) continue;

        for (let py = y0; py < y1; py++) cov.fill(0, py * outW + x0, py * outW + x1);

        // Заливка: две подстроки на пиксель по вертикали + точная доля
        // перекрытия по горизонтали. Это и есть мягкий край без размытия,
        // которое зависело бы от локального прямоугольника.
        const xs = [];
        for (let py = y0; py < y1; py++) {
          const row = py * outW;
          for (let sub = 0; sub < 2; sub++) {
            const wy = wy0 + (py + 0.25 + sub * 0.5) * stride;
            xs.length = 0;
            for (let i = 0; i < pts.length; i++) {
              const a = pts[i];
              const b = pts[(i + 1) % pts.length];
              if ((a[1] <= wy) === (b[1] <= wy)) continue;
              const t = (wy - a[1]) / (b[1] - a[1] || 1e-9);
              xs.push(a[0] + (b[0] - a[0]) * t);
            }
            if (xs.length < 2) continue;
            xs.sort((a, b) => a - b);
            for (let k = 0; k + 1 < xs.length; k += 2) {
              const ua = (xs[k] - wx0) / stride;
              const ub = (xs[k + 1] - wx0) / stride;
              if (ub <= ua) continue;
              let pa = Math.floor(ua);
              let pb = Math.floor(ub);
              if (pa < x0) pa = x0;
              if (pb >= x1) pb = x1 - 1;
              for (let px = pa; px <= pb; px++) {
                const ov = Math.min(ub, px + 1) - Math.max(ua, px);
                if (ov > 0) cov[row + px] += ov * 0.5;
              }
            }
          }
        }

        const amp = 0.20 + 0.62 * density;
        for (let py = y0; py < y1; py++) {
          const row = py * outW;
          const wy = wy0 + (py + 0.5) * stride;
          for (let px = x0; px < x1; px++) {
            let a = cov[row + px];
            if (a <= 0.004) continue;
            if (a > 1) a = 1;
            const wx = wx0 + (px + 0.5) * stride;
            // Камыш/кочки: крупные пятна и мелкое зерно в мировых координатах.
            const clump = fbm2(wx / 13, wy / 13, seed + 701);
            const fine = noise2(wx / 3.2, wy / 3.2, seed + 733);
            const tex = 0.50 + 0.35 * clump + 0.15 * fine;
            const alpha = a * amp * tex;
            if (alpha <= 0.004) continue;
            const t = clamp(clump * 0.65 + fine * 0.35, 0, 1);
            const col = mixRgb(light, dark, t);
            const idx = (row + px) << 2;
            layer[idx] = col[0];
            layer[idx + 1] = col[1];
            layer[idx + 2] = col[2];
            layer[idx + 3] = alpha * 255;
          }
        }
        bb = hydroUnion(bb, x0, y0, x1, y1);
      }
      return { layer, bb: bb || HYDRO_EMPTY };
    }

    /**
     * Слой гор: цепочки контурных треугольников в мировых координатах.
     *
     * Контур считается по мировой геометрии, а не по canvas: тайл и монолит
     * для одного и того же пикселя берут одни и те же точки треугольника,
     * поэтому на стыке нет шва. Перекрытие контуров берётся по максимуму,
     * иначе стык двух знаков чернеет. Заливки нет — только три ребра.
     *
     * Дальность камеры (stride) влияет только на размер знака: на общем плане
     * треугольник растягивается до минимального экранного размера, а линия —
     * до одного пикселя, иначе цепь превращается в пыль. Это правило одинаково
     * для всех тайлов.
     */
    #buildMountainLayer(outW, outH, wx0, wy0, stride, cones) {
      const m = this.mountains;
      const tris = m && m.visible !== false ? m.triangles : null;
      const n = outW * outH;
      if (!this._mtnLayer || this._mtnLayer.length !== n * 4) this._mtnLayer = new Uint8ClampedArray(n * 4);
      const layer = this._mtnLayer;
      layer.fill(0);
      if (!tris || !tris.length) return { layer, bb: HYDRO_EMPTY };
      const strokeCol = this.colors.coast;
      const alpha = 0.92;
      const minScreen = 2.2;
      const ss = stride <= 1.5 ? 3 : 2;
      const ssInv = 1 / (ss * ss);
      let bb = null;
      // Квадрат расстояния от точки до отрезка: контур треугольника — три
      // отрезка, заливки нет. Так знак читается как линия, а не как пятно.
      const segDist2 = (px, py, ax, ay, bx, by) => {
        const vx = bx - ax;
        const vy = by - ay;
        const wx = px - ax;
        const wy = py - ay;
        const t = clamp((wx * vx + wy * vy) / (vx * vx + vy * vy || 1e-9), 0, 1);
        const dx = wx - vx * t;
        const dy = wy - vy * t;
        return dx * dx + dy * dy;
      };

      for (let index = 0; index < tris.length; index++) {
        const t = tris[index];
        // LOD: на очень дальнем плане мелкие цепи только мешают, крупные
        // остаются. Порог считается от stride, а не от камеры — тайл и
        // монолит решают одинаково.
        if (stride >= 12 && t.rank < 0.35) continue;
        if (stride >= 6 && t.rank < 0.18) continue;

        if (this.visibility.reliefMountains && window.AF.Mountains) {
          const extent = Math.max(t.w * 1.8, t.h * 0.5) * 1.35;
          if (t.x + extent < wx0 || t.y + extent < wy0 ||
              t.x - extent > wx0 + outW * stride || t.y - extent > wy0 + outH * stride) continue;
          if (cones?.some(v => Math.hypot(t.x - v.x, t.y - v.y) < v.radius * 0.85 + t.w * 0.35)) continue;
          const prev = tris[index - 1], next = tris[index + 1];
          const linked = Number.isInteger(t.chain) && t.chain >= 0;
          const bounds = window.AF.Mountains.shadePeak(t, linked && prev?.chain === t.chain ? prev : null,
            linked && next?.chain === t.chain ? next : null,
            layer, outW, outH, wx0, wy0, stride);
          if (bounds) bb = hydroUnion(bb, ...bounds);
          continue;
        }

        // минимальный экранный размер: не даём знаку растаять в пиксель
        let scale = 1;
        if (stride > 1) {
          const need = minScreen * stride;
          if (t.w < need) scale = Math.min(2.5, need / t.w);
        }
        const tw = t.w * scale;
        const th = t.h * scale;
        const cx = t.x;
        const cy = t.y;
        const cos = Math.cos(t.rot || 0);
        const sin = Math.sin(t.rot || 0);
        const hw = tw * 0.5;
        const top = -th * 0.55;
        const bot = th * 0.45;
        const vx0 = cx + (0 * cos - top * sin);
        const vy0 = cy + (0 * sin + top * cos);
        const vx1 = cx + (-hw * cos - bot * sin);
        const vy1 = cy + (-hw * sin + bot * cos);
        const vx2 = cx + (hw * cos - bot * sin);
        const vy2 = cy + (hw * sin + bot * cos);

        // Толщина линии в мировых px: примерно 9 % ширины знака, но не тоньше
        // одного экранного пикселя — иначе на общем плане цепь исчезает.
        const stroke = Math.max(tw * 0.09, stride * 1.05);
        const half = stroke * 0.5;
        const half2 = half * half;

        const minX = Math.min(vx0, vx1, vx2) - half;
        const maxX = Math.max(vx0, vx1, vx2) + half;
        const minY = Math.min(vy0, vy1, vy2) - half;
        const maxY = Math.max(vy0, vy1, vy2) + half;
        let x0 = Math.floor((minX - wx0) / stride);
        let x1 = Math.ceil((maxX - wx0) / stride) + 1;
        let y0 = Math.floor((minY - wy0) / stride);
        let y1 = Math.ceil((maxY - wy0) / stride) + 1;
        if (x1 <= 0 || y1 <= 0 || x0 >= outW || y0 >= outH) continue;
        if (cones?.some(v => Math.hypot(cx - v.x, cy - v.y) < v.radius * 0.85 + tw * 0.35)) continue;
        if (x0 < 0) x0 = 0;
        if (y0 < 0) y0 = 0;
        if (x1 > outW) x1 = outW;
        if (y1 > outH) y1 = outH;
        if (x1 <= x0 || y1 <= y0) continue;

        for (let py = y0; py < y1; py++) {
          const row = py * outW;
          for (let px = x0; px < x1; px++) {
            let cover = 0;
            for (let sy = 0; sy < ss; sy++) {
              const wy = wy0 + (py + (sy + 0.5) / ss) * stride;
              for (let sx = 0; sx < ss; sx++) {
                const wx = wx0 + (px + (sx + 0.5) / ss) * stride;
                const d0 = segDist2(wx, wy, vx0, vy0, vx1, vy1);
                if (d0 <= half2) {
                  cover++;
                  continue;
                }
                const d1 = segDist2(wx, wy, vx1, vy1, vx2, vy2);
                if (d1 <= half2) {
                  cover++;
                  continue;
                }
                const d2 = segDist2(wx, wy, vx2, vy2, vx0, vy0);
                if (d2 <= half2) cover++;
              }
            }
            if (!cover) continue;
            const idx = (row + px) << 2;
            const a = Math.round(cover * ssInv * alpha * 255);
            if (a <= layer[idx + 3]) continue;
            layer[idx] = strokeCol[0];
            layer[idx + 1] = strokeCol[1];
            layer[idx + 2] = strokeCol[2];
            layer[idx + 3] = a;
          }
        }
        bb = hydroUnion(bb, x0, y0, x1, y1);
      }
      return { layer, bb: bb || HYDRO_EMPTY };
    }

    /**
     * Слой стран: кромки контуров в мировых координатах.
     *
     * Толщина задаётся в мировых пикселях, но не тоньше 1.2 экранного: на
     * общем плане граница должна читаться линией, а не исчезать. Пунктир
     * режется по мировой длине контура, поэтому рисунок одинаков у тайла и
     * у экспорта и не «плывёт» на стыке.
     *
     * Сложение по максимуму альфы, а не поверх: две страны, нарисованные по
     * одной границе, дают одну линию, а не двойную тёмную.
     */
    #buildCountryLayer(outW, outH, wx0, wy0, stride) {
      const n = outW * outH;
      if (!this._cLayer || this._cLayer.length !== n * 4) this._cLayer = new Uint8ClampedArray(n * 4);
      const layer = this._cLayer;
      layer.fill(0);
      const list = this.countries;
      if (!list || !list.length) return { layer, bb: HYDRO_EMPTY };
      const C = window.AF && window.AF.Countries;
      let bb = null;
      for (const country of list) {
        if (!country) continue;
        const color = hexToRgb(country.color || '#8a4b2a') || [138, 75, 42];
        const width = clamp(Number(country.width) || 2, 0.5, 12);
        const parts = Array.isArray(country.parts) ? country.parts : [];
        for (const province of country.provinces || []) {
          const rect = hydroStroke(province.pts, [width * 0.55], layer, outW, outH, wx0, wy0, stride, 1.2, true, color, true);
          if (rect) bb = hydroUnion(bb, rect.x0, rect.y0, rect.x1, rect.y1);
        }
        for (const part of parts.flatMap(p => window.AF.DrawShapes ? window.AF.DrawShapes.boundaries(p) : [p])) {
          if (!Array.isArray(part) || part.length < 3) continue;
          // на дальнем плане контур упрощается по stride, а не по зуму камеры:
          // тайл и монолит решают одинаково
          const pts = stride > 1.5 && C ? C.simplifyClosed(part, stride * 0.75) : part;
          if (pts.length < 3) continue;
          const dashed = country.dash && stride <= 3;
          const runs = dashed && C ? C.dashRuns(pts, 9, 7) : [pts];
          for (const run of runs) {
            if (run.length < 2) continue;
            const rect = hydroStroke(run, [width], layer, outW, outH, wx0, wy0, stride, 1.2, !dashed, color, true);
            if (rect) bb = hydroUnion(bb, rect.x0, rect.y0, rect.x1, rect.y1);
          }
        }
      }
      return { layer, bb: bb || HYDRO_EMPTY };
    }

    renderInto(img, outW, outH, wx0, wy0, stride, screenPx, previewOcean = false, geoPreview = null) {
      if (outW <= 0 || outH <= 0) return;
      if (!this.sdfHalf) this.rebuildSdfAll();
      const shoreW = Math.max(6, this.palette.shore || 40);
      // Мировые координаты считаются от начала карты. У монолита начало — 0,0.
      // Кусок карты (см. WorldDoc) держит только свой прямоугольник, поэтому
      // ему задают смещение — иначе шум, рваный край и текстуры поедут
      // относительно мира и на стыке появится шов.
      this.#shadeFromSdf(img, outW, outH, wx0 + this.originX, wy0 + this.originY, stride, shoreW, screenPx, previewOcean, geoPreview);
    }

    /** Цвет по знаковому расстоянию (берётся из кэша поля). */
    #shadeFromSdf(img, outW, outH, wx0, wy0, stride, shoreW, screenPx, previewOcean, geoPreview) {
      const W = this.w;
      const H = this.h;
      const mask = this.mask;
      const data = img.data;
      const c = this.colors;
      // Мировых пикселей на экранный: отступ русла от воды должен быть
      // ~1.5 экранных пикселя при любом зуме, иначе на 600 % река кончается
      // заметно раньше берега. Для экспорта и тестов — 1.
      const edgePad = Math.max(1 / 32, screenPx > 0 ? screenPx * 1.5 : 1.5);
      const seed = this.seed;
      const world = this.world;
      const sdf = this.sdfHalf;
      const sw = this.sdfW;
      const sh = this.sdfH;
      const half = this.SDF_STRIDE;

      const A = window.AF && window.AF.Appearance;
      const style = this.style || {};
      // Рваный край и виньетка живут в координатах ВСЕЙ карты, а не куска:
      // иначе у чанка рвалась бы своя кромка, и на стыке был бы виден шов.
      const mapW = this.mapW || W;
      const mapH = this.mapH || H;
      const ox0 = this.originX || 0;
      const oy0 = this.originY || 0;
      // Мировые координаты в пиксели маски: у мип-уровня один пиксель маски
      // покрывает несколько мировых, поэтому индекс делится на масштаб.
      const msc = this.maskScale || 1;
      const minv = 1 / msc;
      const tearAmp = A ? A.tearAmount(style.ragged, mapW, mapH) : 0;
      const grainAmt = clamp((style.grain || 0) / 100, 0, 1);
      const vignette = clamp((style.vignette || 0) / 100, 0, 1);
      const texScale = style.textureScale || 512;
      const texStrength = clamp(style.textureStrength == null ? 0 : style.textureStrength, 0, 1);
      const texBlend = style.textureBlend || 'multiply';
      const landTex = this.textures && this.textures.land;
      const waterTex = this.textures && this.textures.water;
      const landMul = landTex ? landTex.w / texScale : 0;
      const waterMul = waterTex ? waterTex.w / texScale : 0;
      const texSample = [0, 0, 0, 0];
      const vignetteW = Math.max(1, Math.min(mapW, mapH) * 0.09);

      const lMid = c.landMid;
      const sDeep = c.seaDeep;
      const sShallow = c.seaShallow;
      const sFoam = c.seaFoam;
      const sShadow = c.seaShadow;
      const coast = c.coast;
      const shadow = c.shadow;
      // Море по климату: температура воды (SST) и морской лёд. Поля уже
      // посчитаны климатом, слой чисто видовой; без климата всё как раньше.
      const sstArr = this.climate && this.climate.sst ? this.smoothedSst() : null;
      const tempArr = this.climate && this.climate.temp ? this.climate.temp : null;
      // Лёд — отдельный вид: галочка «Лёд» в панели «Видимость».
      const iceOn = !this.visibility || this.visibility.ice !== false;
      // Линия экватора — подсказка редактора мира, а не данные карты.
      const eqP = this.equatorAt();
      const eqY = eqP == null ? -1 : eqP * mapH;
      const eqCol = c.equatorLine || c.currentWarm;
      const eqDash = Math.max(10, mapW * 0.012);
      const eqOn = eqY >= 0 && (!this.visibility || this.visibility.equator !== false);
      const sstCell = this.climate ? this.climate.cell : 1;
      const sstGw = this.climate ? this.climate.gw : 0;
      const sstGh = this.climate ? this.climate.gh : 0;
      const sstMaxX = Math.max(0, sstGw - 1.002);
      const sstMaxY = Math.max(0, sstGh - 1.002);
      const seaWarm = c.seaWarm;
      const seaCold = c.seaCold;
      const iceCol = c.ice;
      // Борт кромки — тот же лёд, подмешанный к белому.
      const iceRim = [
        Math.min(255, iceCol[0] * 0.35 + 165),
        Math.min(255, iceCol[1] * 0.35 + 165),
        Math.min(255, iceCol[2] * 0.35 + 165)
      ];

      const riverCol = c.river;

      // Видимость базовых слоёв: суша, вода, реки и болота скрываются
      // независимо. Это только просмотр — маска и гидросеть не меняются.
      const vis = this.visibility || {};
      const oceanFlow = previewOcean || vis.oceanFlow;
      const showLand = vis.land !== false;
      const showWater = vis.water !== false;
      const depths = showWater && vis.heights && vis.climate !== false ? this.oceanDepths() : null;
      const showRivers = vis.rivers !== false;
      const showMarshes = vis.marshes !== false;
      // Биомы и снег: цвет суши по климату. Слой вида, а не данных.
      const climCols = vis.climate !== false ? this._climColors : null;
      const atlasOn = climCols && this._biomeAtlas && !vis.heights;
      const climCell = this._climCell || 1;
      const climGw = this._climGw || 0;
      const climGh = this._climGh || 0;
      // Горизонтали: линии по высоте, отдельный вид. Шаг 250 м на близком
      // зуме и 1000 м на дальнем — иначе при отдалении линии сливаются в фон.
      const contourOn = vis.contours === true && !!(this.climate && this.climate.alt);
      // Отмывка рельефа: свет с северо-запада по градиенту высоты. Это не
      // тень от солнца в 3D, а картографическая отмывка: она даёт объём там,
      // где цвет высоты сам по себе плоский.
      const reliefOn = vis.relief === true && !!(this.climate && this.climate.alt);
      const clAlt = contourOn || reliefOn ? this.contourField() : null;
      const reliefField = reliefOn ? this.reliefShade() : null;
      const contourStep = stride > 3 ? 1000 : 250;
      const contourCol = c.contour || shade(c.landMid, -0.62);
      const climMaxX = Math.max(0, climGw - 1.002);
      const climMaxY = Math.max(0, climGh - 1.002);
      // Солёные озёра: маска на сетке гидросети (мелкая, мягкая подсветка).
      const saltMask = showWater ? this.saltMask() : null;
      const saltCell = (this.hydro && this.hydro.cell) || 1;
      const saltGw = (this.hydro && this.hydro.gw) || 0;
      const saltGh = (this.hydro && this.hydro.gh) || 0;
      const saltMaxX = Math.max(0, saltGw - 1.002);
      const saltMaxY = Math.max(0, saltGh - 1.002);
      const saltCol = c.salt || c.seaShallow;

      // Вода — векторный слой: строим его один раз на регион. Для тайла и для
      // экспорта геометрия переводится в пиксели одной формулой, поэтому шва
      // на стыке тайлов нет.
      const hydro = this.hydro;
      const hasHydro = !!(showRivers && hydro && hydro.visible !== false &&
        ((hydro.rivers && hydro.rivers.length) || (hydro.lakes && hydro.lakes.length)));
      const hydroData = hasHydro ? this.#buildHydroLayer(outW, outH, wx0, wy0, stride) : null;
      const curData = showWater && this.climate && (oceanFlow || (vis.currents !== false && (this.climate.currents || this.climate.ocean)))
        ? this.#buildCurrentLayer(outW, outH, wx0, wy0, stride, screenPx, oceanFlow)
        : null;
      // Болото строится даже если рек на карте нет: это отдельный слой.
      const marshList = showMarshes && hydro && hydro.visible !== false && Array.isArray(hydro.marshes) ? hydro.marshes : null;
      const marshData = marshList && marshList.length ? this.#buildMarshLayer(outW, outH, wx0, wy0, stride) : null;
      // Горы — свой векторный слой: он не зависит от воды и слоёв символов.
      const mtnList = this.mountains && this.mountains.visible !== false ? this.mountains.triangles : null;
      const volcanic = (world?.plates?.length || this.geologicEvents?.length) && window.AF.Volcanoes
        ? window.AF.Volcanoes.tile(this, outW, outH, wx0, wy0, stride, vis, geoPreview) : null;
      const volcanicPixels = volcanic?.pixels;
      const mtnData = mtnList && mtnList.length ? this.#buildMountainLayer(outW, outH, wx0, wy0, stride, volcanic?.cones) : null;
      // Страны — свой векторный слой: кромки контуров, ничего больше.
      const showCountries = vis.countries !== false;
      const countryList = showCountries && Array.isArray(this.countries) ? this.countries : null;
      const countryData = countryList && countryList.length
        ? this.#buildCountryLayer(outW, outH, wx0, wy0, stride)
        : null;

      const shoreInv = 1 / shoreW;
      const maxHx = sw - 1.002;
      const maxHy = sh - 1.002;

      // --- рябь воды
      // Поле гладкое (волны ~90 и ~240 px), поэтому считать шум на каждый
      // пиксель незачем: строим сетку с шагом NF мировых пикселей и сэмплируем
      // билинейно. На 24 Мп это убирает ~70 % работы рендера: кадр и экспорт
      // дешевеют втрое, а рисунок ряби остаётся тем же — шаг много меньше волны.
      const NF = 4;
      const nGx0 = Math.floor(wx0 / NF) - 1;
      const nGy0 = Math.floor(wy0 / NF) - 1;
      const nGw = Math.ceil((outW * stride) / NF) + 3;
      const nGh = Math.ceil((outH * stride) / NF) + 3;
      const wnNeed = nGw * nGh;
      if (!this._wnBuf || this._wnBuf.length < wnNeed) this._wnBuf = new Float32Array(wnNeed);
      const waterNoise = this._wnBuf;
      for (let gy = 0; gy < nGh; gy++) {
        const wy = (nGy0 + gy) * NF;
        for (let gx = 0; gx < nGw; gx++) {
          const wx = (nGx0 + gx) * NF;
          // обе октавы складываем сразу: билинейная выборка линейна, поэтому
          // интерполировать сумму — то же самое, что сумму интерполяций
          waterNoise[gy * nGw + gx] =
            (noise2(wx * 0.0042, wy * 0.0042, seed + 3) - 0.5) * 14 +
            (noise2(wx * 0.011 + 31.7, wy * 0.011 - 12.3, seed + 11) - 0.5) * 8;
        }
      }
      // Кромка пакового льда: своё поле шума. Рябь воды для этого не годится —
      // её амплитуда двигала границу на считанные пиксели, и кромка шла
      // линейкой по изотерме. Три октавы в мировых координатах дают заливы и
      // мысы в сотни пикселей, шаг сетки тот же (4 px), поэтому выборка дешёвая.
      if (!this._iceBuf || this._iceBuf.length < wnNeed) this._iceBuf = new Float32Array(wnNeed);
      const iceNoise = this._iceBuf;
      for (let gy = 0; gy < nGh; gy++) {
        const wy = (nGy0 + gy) * NF;
        for (let gx = 0; gx < nGw; gx++) {
          const wx = (nGx0 + gx) * NF;
          iceNoise[gy * nGw + gx] =
            (noise2(wx * 0.0016, wy * 0.0016, seed + 41) - 0.5) * 3.0 +
            (noise2(wx * 0.0047 + 17.3, wy * 0.0047 - 9.1, seed + 53) - 0.5) * 1.65 +
            (noise2(wx * 0.0156 - 5.7, wy * 0.0156 + 22.9, seed + 67) - 0.5) * 0.83;
        }
      }
      const nMaxGx = nGw - 2;
      const nMaxGy = nGh - 2;

      for (let oy = 0; oy < outH; oy++) {
        const y = wy0 + oy * stride;
        const my = clamp(Math.round((y - oy0) * minv), 0, H - 1);
        const rowM = my * W;

        for (let ox = 0; ox < outW; ox++) {
          const x = wx0 + ox * stride;
          const mx = clamp(Math.round((x - ox0) * minv), 0, W - 1);
          const i = rowM + mx;
          const p = (oy * outW + ox) << 2;

          // --- рваный край: пиксель за контуром листа просто прозрачен
          if (tearAmp > 0 && A && A.isTornOut(x, y, mapW, mapH, tearAmp, seed)) {
            data[p + 3] = 0;
            continue;
          }

          // билинейная выборка поля расстояний (поле своё, у куска — своё начало)
          let hx = (x - ox0) * minv / half;
          let hy = (y - oy0) * minv / half;
          if (hx < 0) hx = 0;
          else if (hx > maxHx) hx = maxHx;
          if (hy < 0) hy = 0;
          else if (hy > maxHy) hy = maxHy;
          const ix = hx | 0;
          const iy = hy | 0;
          const fx = hx - ix;
          const fy = hy - iy;
          const si = iy * sw + ix;
          const s0 = sdf[si];
          const s1 = sdf[si + 1];
          const s2 = sdf[si + sw];
          const s3 = sdf[si + sw + 1];
          const d = (s0 + (s1 - s0) * fx) * (1 - fy) + (s2 + (s3 - s2) * fx) * fy;

          // --- вода: море, озёра, реки — одна вода, потому что озеро в маске
          // это такое же отсутствие суши, как и море
          // Мелкая вода не должна быть чёрной: у пруда глубины 5 px цвет
          // должен читаться как отмель, а не как глубина моря. Степень 1.5
          // растягивает светлую часть градиента, не трогая глубину.
          // шум ряби (шаг 4 px) переиспользуется кромкой льда ниже
          let rippleN = 0;
          let iceN = 0;
          let depth = -d * shoreInv;
          depth = depth < 0 ? 0 : depth > 1 ? 1 : depth;
          depth = depth * Math.sqrt(depth);
          const dw = depth * depth * (3 - 2 * depth);
          const shelf = 1 - dw;
          const shallowW = shelf * shelf;
          let atlasIce = 0;
          let r = sDeep[0] + (sShallow[0] - sDeep[0]) * shallowW;
          let g = sDeep[1] + (sShallow[1] - sDeep[1]) * shallowW;
          let b = sDeep[2] + (sShallow[2] - sDeep[2]) * shallowW;
          const metres = depths && d < 0 ? this.oceanDepthAt(x, y, depths) : 0;
          if (metres) {
            const shallow = Math.max(0, 1 - metres / 5000);
            const shade = 1 - 0.6 * Math.min(1, Math.max(0, metres - 5000) / 6000);
            r = (sDeep[0] + (sShallow[0] - sDeep[0]) * shallow) * shade;
            g = (sDeep[1] + (sShallow[1] - sDeep[1]) * shallow) * shade;
            b = (sDeep[2] + (sShallow[2] - sDeep[2]) * shallow) * shade;
          }

          // текстура воды ложится на базовый градиент, а прибой и тень — поверх
          if (waterTex && texStrength > 0) {
            sampleTexture(waterTex, x, y, waterMul, texSample);
            const ta = (texSample[3] / 255) * texStrength;
            if (ta > 0) {
              r += (blendChannel(r, texSample[0], texBlend) - r) * ta;
              g += (blendChannel(g, texSample[1], texBlend) - g) * ta;
              b += (blendChannel(b, texSample[2], texBlend) - b) * ta;
            }
          }

          if (d < 0 && d > -2.2 * Math.max(1, stride * 0.5)) {
            const w = 2.2 * Math.max(1, stride * 0.5);
            const foam = (1 + d / w) * 0.3;
            r += (sFoam[0] - r) * foam;
            g += (sFoam[1] - g) * foam;
            b += (sFoam[2] - b) * foam;
          }

          const zoomK = Math.max(1, stride * 0.5);
          if (d < 0 && d > -7 * zoomK) {
            const w = 7 * zoomK;
            const t = (1 + d / w) * 0.28;
            r += (sShadow[0] - r) * t;
            g += (sShadow[1] - g) * t;
            b += (sShadow[2] - b) * t;
          }

          // рябь воды; «зерно» добавляет ей бумажной шероховатости.
          // Только по воде: на суше (d >= 0) этот слой всё равно перекрывается.
          if (d < 0) {
            const nfx = x / NF - nGx0;
            const nfy = y / NF - nGy0;
            let nix = nfx | 0;
            let niy = nfy | 0;
            if (nix < 0) nix = 0;
            else if (nix > nMaxGx) nix = nMaxGx;
            if (niy < 0) niy = 0;
            else if (niy > nMaxGy) niy = nMaxGy;
            const ntx = nfx - nix;
            const nty = nfy - niy;
            const nk = niy * nGw + nix;
            const nk2 = nk + nGw;
            const wn = (waterNoise[nk] * (1 - ntx) + waterNoise[nk + 1] * ntx) * (1 - nty) +
              (waterNoise[nk2] * (1 - ntx) + waterNoise[nk2 + 1] * ntx) * nty;
            rippleN = wn;
            iceN = (iceNoise[nk] * (1 - ntx) + iceNoise[nk + 1] * ntx) * (1 - nty) +
              (iceNoise[nk2] * (1 - ntx) + iceNoise[nk2 + 1] * ntx) * nty;
            const ws = wn * (0.45 + shallowW * 0.55) * (1 + grainAmt * 0.5);
            r += ws;
            g += ws;
            b += ws;
          }

          // --- море по климату: бирюза в тепле, свинец в холоде, лёд у полюсов
          if (sstArr && d < 0) {
            let tx = x / sstCell - 0.5;
            // Кромка льда: сдвигаем саму выборку температуры по вертикали на
            // шум (до ±90 px). Иначе шум даёт смещение в градусах, и там, где
            // изотерма крутая (у южного берега), кромка всё равно шла
            // линейкой: смещение в пикселях зависит от градиента. Сдвиг
            // выборки не зависит — кромка гуляет везде одинаково.
            let ty = (y + iceN * 46) / sstCell - 0.5;
            if (tx < 0) tx = 0;
            else if (tx > sstMaxX) tx = sstMaxX;
            if (ty < 0) ty = 0;
            else if (ty > sstMaxY) ty = sstMaxY;
            const ix0 = tx | 0;
            const iy0 = ty | 0;
            const ux = tx - ix0;
            const uy = ty - iy0;
            const b0 = iy0 * sstGw + ix0;
            const t00 = sstArr[b0];
            const t10 = sstArr[b0 + 1];
            const t01 = sstArr[b0 + sstGw];
            const t11 = sstArr[b0 + sstGw + 1];
            const tv = (t00 + (t10 - t00) * ux) * (1 - uy) + (t01 + (t11 - t01) * ux) * uy;
            // Температура воздуха в этой же точке: по ней замерзают озёра и
            // реки (у моря свой порог — солёность). Берём холоднее из двух:
            // так лёд появляется и на континентальной воде.
            let iceT = tv;
            if (tempArr) {
              const q00 = tempArr[b0];
              const q10 = tempArr[b0 + 1];
              const q01 = tempArr[b0 + sstGw];
              const q11 = tempArr[b0 + sstGw + 1];
              const airT = (q00 + (q10 - q00) * ux) * (1 - uy) + (q01 + (q11 - q01) * ux) * uy;
              if (airT < iceT) iceT = airT;
            }
            // 12 °C — середина шкалы: там цвет остаётся палитровым.
            const warmK = clamp((tv - 12) / 16, 0, 1) * 0.5;
            if (!metres && warmK > 0) {
              r += (seaWarm[0] - r) * warmK;
              g += (seaWarm[1] - g) * warmK;
              b += (seaWarm[2] - b) * warmK;
            }
            const coldK = clamp((12 - tv) / 22, 0, 1) * 0.55;
            if (!metres && coldK > 0) {
              r += (seaCold[0] - r) * coldK;
              g += (seaCold[1] - g) * coldK;
              b += (seaCold[2] - b) * coldK;
            }
            // лёд: от −1.6 °C (кромка) до −8 °C (сплошной). Границу ведёт не
            // изотерма, а поле шума в мировых координатах (±3.5 °C): иначе
            // кромка шла линейкой по широте. Плита остаётся плитой — кромка
            // резкая, — а перед ней в воду выходят отдельные льдины.
            let iceK = iceOn ? (-1.6 - iceT) / 6.4 : 0;
            // Полосу берём шире порога −1.6 °C, но не теплее нуля: льдины
            // заходят в воду на десятки пикселей, иначе им негде оторваться
            // от плиты, а в тёплой воде льда быть не должно.
            if (iceOn && iceK > -0.3) {
              // мелкая рябь поверх крупного сдвига выборки: ±0.1 в единицах
              // iceK — это единицы пикселей, только чтобы кромка не была
              // гладкой линией
              const k = iceK - 0.5 + iceN * 0.1; // 0 — линия кромки
              // Полоса шире плиты: льдины уходят в воду на десятки пикселей,
              // иначе им негде быть — они срезаются о край плиты.
              if (k > -0.9) {
                // плита: мягкая только на 1–2 px, иначе лёд расплывается в туман;
                // ступень 0.5 стягивает кромку ещё сильнее — там, где шум почти
                // гасит перепад температур, иначе получилась бы плёнка
                let plate = clamp(k / 0.01 + 0.5, 0, 1);
                plate = plate * plate * (3 - 2 * plate);
                plate = clamp((plate - 0.5) * 3 + 0.5, 0, 1);
                // льдины — только за кромкой, отдельными пятнами: у самой плиты
                // они слились бы с ней и превратили кромку в кляксу. Пятна
                // 5–15 px, гуще у плиты, реже к открытой воде.
                let floe = 0;
                if (k < -0.04 && k > -0.75) {
                  // свой шум на пиксель только в узкой полосе у кромки:
                  // на готовой сетке 4 px пятна получаются угловатыми
                  const f1 = noise2(x * 0.05 + 3.1, y * 0.05 - 8.4, seed + 97);
                  const f2 = noise2(x * 0.11 - 5.2, y * 0.11 + 11.9, seed + 109);
                  const fv = f1 * 0.7 + f2 * 0.3;
                  const thr = 0.62 + (-0.04 - k) * 0.15;
                  floe = clamp((fv - thr) / 0.02, 0, 1);
                }
                const conc = floe > plate ? floe : plate;
                if (oceanFlow) atlasIce = conc;
                if (conc > 0.01) {
                  // Плита однородная по толщине: раньше у кромки был градиент
                  // «тонкого льда» на 25 px, и на юге, где льда много, кромка
                  // снова читалась туманом. Толщина — не градиент, её показывают
                  // борт и трещины.
                  const k3 = conc * 0.94;
                  r += (iceCol[0] - r) * k3;
                  g += (iceCol[1] - g) * k3;
                  b += (iceCol[2] - b) * k3;
                  // светлый борт по линии кромки: лёд читается плитой, а не
                  // заливкой; полоса узкая — 2–3 px
                  const rim = clamp(1 - Math.abs(k) / 0.03, 0, 1) * 0.7;
                  if (rim > 0.01) {
                    r += (iceRim[0] - r) * rim;
                    g += (iceRim[1] - g) * rim;
                    b += (iceRim[2] - b) * rim;
                  }
                  // плита не однотонная: медленный шум и рябь дают неровную
                  // поверхность, иначе это залитый контур, а не лёд
                  const lift = iceN * 9 + rippleN * 0.8;
                  r += lift;
                  g += lift;
                  b += lift;
                }
              }
            }
          }
          // --- солёное озеро: молочный оттенок по клеткам гидросети.
          // Маска мелкая (клетки солёных озёр), поэтому выборка билинейная:
          // кромка получается мягкой, а шва на стыке тайлов нет — координаты
          // мировые.
          if (saltMask && d < 0) {
            let su = x / saltCell - 0.5;
            let sv = y / saltCell - 0.5;
            if (su < 0) su = 0;
            else if (su > saltMaxX) su = saltMaxX;
            if (sv < 0) sv = 0;
            else if (sv > saltMaxY) sv = saltMaxY;
            const sx0 = su | 0;
            const sy0 = sv | 0;
            const uf = su - sx0;
            const vf = sv - sy0;
            const s00 = saltMask[sy0 * saltGw + sx0];
            const s10 = saltMask[sy0 * saltGw + sx0 + 1];
            const s01 = saltMask[(sy0 + 1) * saltGw + sx0];
            const s11 = saltMask[(sy0 + 1) * saltGw + sx0 + 1];
            const st = (s00 * (1 - uf) + s10 * uf) * (1 - vf) + (s01 * (1 - uf) + s11 * uf) * vf;
            if (st > 0.02) {
              const k2 = Math.min(1, st) * 0.8;
              r += (saltCol[0] - r) * k2;
              g += (saltCol[1] - g) * k2;
              b += (saltCol[2] - b) * k2;
            }
          }

          // --- суша
          if (d > -0.75 * Math.max(1, stride)) {
            const aLand = d <= 0 ? clamp(1 + d / Math.max(1, stride), 0, 1) : 1;
            if (aLand > 0) {
              let lr0;
              let lg0;
              let lb0;

              // Одна ветка на всю сушу: цвет палитры плюс едва заметное зерно.
              // Сгенерированная земля и мазок кистью выглядят одинаково — иначе
              // на стыке видно шов. Рельеф мира (world.shade) входит множителем;
              // пока генератор держит его ровным, это просто 1.
              const wShade = world && world.shade ? world.shade[i] / 128 : 1;
              // Координаты сетки климата нужны и цвету биома, и горизонталям:
              // считаем их один раз.
              let cw00 = 0;
              let cw10 = 0;
              let cw01 = 0;
              let cw11 = 0;
              let cBase = -1;
              if (climCols || contourOn || reliefOn) {
                let u = x / climCell - 0.5;
                let v = y / climCell - 0.5;
                if (u < 0) u = 0;
                else if (u > climMaxX) u = climMaxX;
                if (v < 0) v = 0;
                else if (v > climMaxY) v = climMaxY;
                const x0 = u | 0;
                const y0 = v | 0;
                const uf = u - x0;
                const vf = v - y0;
                cw00 = (1 - uf) * (1 - vf);
                cw10 = uf * (1 - vf);
                cw01 = (1 - uf) * vf;
                cw11 = uf * vf;
                cBase = y0 * climGw + x0;
              }
              if (climCols) {
                // Цвет биома билинейно по сетке климата: шаг сетки мельче любого
                // пятна, поэтому границы биомов — плавные, без квадратов и без
                // шва на стыке тайлов (координаты мировые).
                const i00 = cBase * 3;
                const i10 = i00 + 3;
                const i01 = i00 + climGw * 3;
                const i11 = i01 + 3;
                lr0 = (climCols[i00] * cw00 + climCols[i10] * cw10 +
                  climCols[i01] * cw01 + climCols[i11] * cw11) * wShade;
                lg0 = (climCols[i00 + 1] * cw00 + climCols[i10 + 1] * cw10 +
                  climCols[i01 + 1] * cw01 + climCols[i11 + 1] * cw11) * wShade;
                lb0 = (climCols[i00 + 2] * cw00 + climCols[i10 + 2] * cw10 +
                  climCols[i01 + 2] * cw01 + climCols[i11 + 2] * cw11) * wShade;
                if (atlasOn) {
                  const temp = this.climate.temp;
                  const cold = (temp[cBase] < -3 ? cw00 : 0) +
                    (temp[cBase + 1] < -3 ? cw10 : 0) +
                    (temp[cBase + climGw] < -3 ? cw01 : 0) +
                    (temp[cBase + climGw + 1] < -3 ? cw11 : 0);
                  if (cold < 1 || this.generatedBiomes || this.paintedBiomeAt(x, y) !== undefined) {
                    const id = this.atlasBiomeAt(x, y);
                    const color = this._atlasColors[id] || this._customAtlasColors.get(id);
                    if (color) {
                      const snow = !this.customBiomes.has(id) && this.paintedBiomeAt(x, y) === undefined ? cold : 0;
                      const shade = wShade * (1 - snow);
                      lr0 = lr0 * snow + color[0] * shade;
                      lg0 = lg0 * snow + color[1] * shade;
                      lb0 = lb0 * snow + color[2] * shade;
                    }
                  }
                }
              } else {
                lr0 = lMid[0] * wShade;
                lg0 = lMid[1] * wShade;
                lb0 = lMid[2] * wShade;
              }

              // --- горизонтали: линии по высоте, тонкие, в экранных пикселях.
              // Расстояние до уровня считается в метрах, а переводится в
              // пиксели через местный уклон — поэтому линия везде одной
              // толщины, и на плоском месте её просто нет.
              if (contourOn && cBase >= 0 && d > 0 && mask[i] > 127) {
                const h = clAlt[cBase] * cw00 + clAlt[cBase + 1] * cw10 +
                  clAlt[cBase + climGw] * cw01 + clAlt[cBase + climGw + 1] * cw11;
                const gx = Math.abs(clAlt[cBase + 1] - clAlt[cBase]) +
                  Math.abs(clAlt[cBase + climGw + 1] - clAlt[cBase + climGw]);
                const gy = Math.abs(clAlt[cBase + climGw] - clAlt[cBase]) +
                  Math.abs(clAlt[cBase + climGw + 1] - clAlt[cBase + 1]);
                const mPerPx = Math.max(0.08, ((gx + gy) * 0.5 / climCell) * stride);
                const f = h / contourStep;
                const fr = f - Math.floor(f);
                const level = Math.round(f) * contourStep;
                // индексная (каждая 1000 м) — толще и темнее
                const isIndex = level % 1000 === 0;
                const halfPx = isIndex ? 0.75 : 0.5;
                const distPx = Math.min(fr, 1 - fr) * contourStep / mPerPx;
                if (distPx < halfPx) {
                  const ca = (1 - distPx / halfPx) * (isIndex ? 0.42 : 0.22);
                  lr0 += (contourCol[0] - lr0) * ca;
                  lg0 += (contourCol[1] - lg0) * ca;
                  lb0 += (contourCol[2] - lb0) * ca;
                }
              }

              // --- отмывка рельефа: склоны светлее или темнее по освещённости.
              // Рисуется поверх цвета (и горизонталей), под зерном и текстурой.
              if (reliefOn && cBase >= 0 && d > 0 && mask[i] > 127) {
                const s = reliefField[cBase] * cw00 + reliefField[cBase + 1] * cw10 +
                  reliefField[cBase + climGw] * cw01 + reliefField[cBase + climGw + 1] * cw11;
                // Отмывка включается только в горах: на равнине она давала
                // «облачные» пятна от мелких бугров рельефа.
                const hh = clAlt[cBase] * cw00 + clAlt[cBase + 1] * cw10 +
                  clAlt[cBase + climGw] * cw01 + clAlt[cBase + climGw + 1] * cw11;
                const rise = clamp((hh - 200) / 700, 0, 1);
                const k = 1 + (0.82 + 0.36 * (s / 255) - 1) * rise;
                lr0 *= k;
                lg0 *= k;
                lb0 *= k;
              }

              // Зерно берётся от пикселя ВСЕЙ карты, а не от пикселя куска:
              // иначе у чанка своё зерно и на стыке видна сетка.
              const gx = clamp(Math.round(x), 0, mapW - 1);
              const gy = clamp(Math.round(y), 0, mapH - 1);
              const grain = (hash2(gx, gy, seed + 7) - 0.5) * (4 + grainAmt * 26);
              lr0 += grain;
              lg0 += grain;
              lb0 += grain;

              // текстура суши поверх базового цвета, до береговой тени и рек
              if (landTex && texStrength > 0) {
                sampleTexture(landTex, x, y, landMul, texSample);
                const ta = (texSample[3] / 255) * texStrength;
                if (ta > 0) {
                  lr0 += (blendChannel(lr0, texSample[0], texBlend) - lr0) * ta;
                  lg0 += (blendChannel(lg0, texSample[1], texBlend) - lg0) * ta;
                  lb0 += (blendChannel(lb0, texSample[2], texBlend) - lb0) * ta;
                }
              }

              // Тень на суше у берега: 12 px вместо 22 — иначе вокруг пруда
              // диаметром 15 px получается коричневое кольцо шире самого пруда.
              const zoomK = Math.max(1, stride * 0.5);
              if (d < 8 * zoomK) {
                const t = (1 - d / (8 * zoomK)) * 0.12;
                lr0 += (shadow[0] - lr0) * t;
                lg0 += (shadow[1] - lg0) * t;
                lb0 += (shadow[2] - lb0) * t;
              }

              r += (lr0 - r) * aLand;
              g += (lg0 - g) * aLand;
              b += (lb0 - b) * aLand;

              if (world && world.river && !hasHydro && showRivers) {
                const rv = world.river[i];
                if (rv > 0) {
                  const t = (rv / 255) * 0.9 * aLand;
                  r += (riverCol[0] - r) * t;
                  g += (riverCol[1] - g) * t;
                  b += (riverCol[2] - b) * t;
                }
              }
            }
          }

          // --- течения: стрелки поверх воды, под болотом и реками
          if (curData && curData.bb && d < 0 && mask[i] < 128) {
            const cb = curData.bb;
            if (ox >= cb.x0 && ox < cb.x1 && oy >= cb.y0 && oy < cb.y1) {
              const ca = curData.layer[p + 3];
              if (ca) {
                const k = ca * INV * (1-atlasIce);
                r += (curData.layer[p] - r) * k;
                g += (curData.layer[p + 1] - g) * k;
                b += (curData.layer[p + 2] - b) * k;
              }
            }
          }

          // --- болото: поверх суши, под реками и линией берега
          if (marshData) {
            const mb = marshData.bb;
            if (ox >= mb.x0 && ox < mb.x1 && oy >= mb.y0 && oy < mb.y1 && d > 0) {
              const ma = marshData.layer[p + 3];
              if (ma) {
                const k = ma * INV;
                r += (marshData.layer[p] - r) * k;
                g += (marshData.layer[p + 1] - g) * k;
                b += (marshData.layer[p + 2] - b) * k;
              }
            }
          }

          // --- горы: поверх суши и болота, под реками
          if (volcanicPixels && volcanicPixels[p + 3]) {
            const k = volcanicPixels[p + 3] * INV;
            r += (volcanicPixels[p] - r) * k;
            g += (volcanicPixels[p + 1] - g) * k;
            b += (volcanicPixels[p + 2] - b) * k;
          }
          // Режем по маске, а не по полю расстояний: у берега SDF может
          // оказаться положительным на пикселе воды, и треугольник капнет в море.
          if (mtnData && mask[i] > 127) {
            const tb = mtnData.bb;
            if (ox >= tb.x0 && ox < tb.x1 && oy >= tb.y0 && oy < tb.y1) {
              const ta = mtnData.layer[p + 3];
              if (ta) {
                const k = ta * INV;
                r += (mtnData.layer[p] - r) * k;
                g += (mtnData.layer[p + 1] - g) * k;
                b += (mtnData.layer[p + 2] - b) * k;
              }
            }
          }

          // --- страны: поверх гор и болота, под реками
          // Граница идёт и по воде (страны на островах, граница вдоль озера),
          // поэтому маской не режется.
          if (countryData) {
            const cb = countryData.bb;
            if (ox >= cb.x0 && ox < cb.x1 && oy >= cb.y0 && oy < cb.y1) {
              const ca = countryData.layer[p + 3];
              if (ca) {
                const k = ca * INV;
                r += (countryData.layer[p] - r) * k;
                g += (countryData.layer[p + 1] - g) * k;
                b += (countryData.layer[p + 2] - b) * k;
              }
            }
          }

          // --- вода: реки и озёра поверх суши, под линией берега
          // Реки режутся по маске и по видимой суше: русло не может лежать
          // в море или в озере. Озеро и море — это вода в маске, их рисует
          // сама вода, а не слой гидросети. Проверка `d > 0` нужна ещё и
          // потому, что берег рисуется по полю расстояний: на пикселе, где
          // mask уже суша, а SDF ещё вода (или наоборот после правки берега),
          // река иначе легла бы поверх видимой воды.
          // Отступ от воды ~1.5 экранных пикселя (`edgePad`): тайлы при зуме
          // растягиваются и сжимаются с билинейным сглаживанием, и тёмная
          // линия русла у самого берега размазывалась на соседние пиксели
          // моря. Отступ в мировых пикселях, а не экранных, на 600 % давал бы
          // дыру в несколько десятков пикселей — река обрывалась до берега.
          const mouth = hydroData ? hydroData.mouthCoverage[p >> 2] * INV : 0;
          if (hydroData && (mouth > 0 || (d > edgePad && mask[i] > 127))) {
            const hb = hydroData.bb;
            if (ox >= hb.x0 && ox < hb.x1 && oy >= hb.y0 && oy < hb.y1) {
              const ha = d > edgePad && mask[i] > 127 ? hydroData.layer[p + 3] : mouth * 255;
              if (ha) {
                const k = ha * INV;
                r += (hydroData.layer[p] - r) * k;
                g += (hydroData.layer[p + 1] - g) * k;
                b += (hydroData.layer[p + 2] - b) * k;
              }
            }
          }

          // --- линия берега
          const ad = d < 0 ? -d : d;
          const coastW = 1.35 * Math.max(1, stride * 0.75);
          if (ad < coastW) {
            const t = (1 - ad / coastW) * 0.95 * (1 - mouth);
            r += (coast[0] - r) * t;
            g += (coast[1] - g) * t;
            b += (coast[2] - b) * t;
          }

          // --- линия экватора: тёплый пунктир по миру, толщина ~1.5 px.
          // Шаг пунктира в мировых пикселях, поэтому на стыке тайлов он рвётся
          // там же, где и на монолите.
          if (eqOn) {
            const dE = y - eqY;
            if (dE > -1.5 && dE < 1.5 && (((x / eqDash) | 0) & 1) === 0) {
              const kEq = 0.85;
              r += (eqCol[0] - r) * kEq;
              g += (eqCol[1] - g) * kEq;
              b += (eqCol[2] - b) * kEq;
            }
          }

          // --- виньетка по краям листа
          if (vignette > 0) {
            const ex = Math.max(0, Math.min(x, mapW - 1 - x));
            const ey = Math.max(0, Math.min(y, mapH - 1 - y));
            const e = Math.min(ex, ey);
            const t = 1 - Math.min(1, e / vignetteW);
            const f = 1 - vignette * 0.55 * t * t;
            r *= f;
            g *= f;
            b *= f;
          }

          data[p] = r;
          data[p + 1] = g;
          data[p + 2] = b;
          // Скрытая часть листа должна быть прозрачной, иначе тайл зальёт фон
          // своим цветом. Вода лежит при d < 0, суша — при d > 0.
          let alpha = 255;
          if (!showLand || !showWater) {
            if (!showLand && !showWater) alpha = 0;
            else if (d > 0 ? !showLand : !showWater) alpha = 0;
          }
          data[p + 3] = alpha;
        }
      }
    }

    /** Полная карта в canvas — только для экспорта. */
    renderAllToCanvas() {
      const canvas = document.createElement('canvas');
      canvas.width = this.w;
      canvas.height = this.h;
      const ctx = canvas.getContext('2d');
      const strip = Math.max(64, Math.floor(1500000 / this.w));
      for (let y = 0; y < this.h; y += strip) {
        const hh = Math.min(strip, this.h - y);
        const img = ctx.createImageData(this.w, hh);
        this.renderInto(img, this.w, hh, 0, y, 1);
        ctx.putImageData(img, 0, y);
      }
      this.canvas = canvas;
      return canvas;
    }

    // ---------------------------------------------------------------- кисть

    paintSegment(x0, y0, x1, y1, opts) {
      const radius = Math.max(1, opts.radius);
      const strength = clamp(opts.strength, 0, 1);
      const softness = clamp(opts.softness, 0, 1);
      const mode = opts.mode === 'water' ? 'water' : 'land';
      const pressure = opts.pressure == null ? 1 : clamp(opts.pressure, 0.05, 1);
      const rough = clamp(opts.rough == null ? 0 : opts.rough, 0, 1);
      const detail = clamp(Math.round(opts.detail || 1), 1, 8);

      const dx = x1 - x0;
      const dy = y1 - y0;
      const len = Math.hypot(dx, dy);
      const spacing = Math.max(1.5, radius * 0.22);
      const steps = Math.max(1, Math.ceil(len / spacing));

      let bx0 = Infinity;
      let by0 = Infinity;
      let bx1 = -Infinity;
      let by1 = -Infinity;

      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const b = this.stamp(x0 + dx * t, y0 + dy * t, radius, strength * pressure, softness, mode, rough, detail);
        if (!b) continue;
        if (b.x0 < bx0) bx0 = b.x0;
        if (b.y0 < by0) by0 = b.y0;
        if (b.x1 > bx1) bx1 = b.x1;
        if (b.y1 > by1) by1 = b.y1;
      }

      if (bx1 <= bx0) return null;
      return { x0: bx0, y0: by0, x1: bx1, y1: by1 };
    }

    stamp(cx, cy, radius, amount, softness, mode, rough, detail) {
      const W = this.w;
      const H = this.h;
      const mask = this.mask;

      const x0 = clamp(Math.floor(cx - radius), 0, W);
      const y0 = clamp(Math.floor(cy - radius), 0, H);
      const x1 = clamp(Math.ceil(cx + radius), 0, W);
      const y1 = clamp(Math.ceil(cy + radius), 0, H);
      if (x1 <= x0 || y1 <= y0) return null;

      const invR = 1 / radius;
      const exp = 0.55 + (1 - softness) * 2.4;
      const gain = amount * 0.34;
      // Вода режется не ровным штампом, а с фрактальной модуляцией края:
      // получаются заливы и мысы, как у нарисованного озера. Амплитуду задаёт
      // «Шероховатость», число октав — «Детализация». Суша остаётся ровной.
      const roughAmt = mode === 'water' ? clamp(rough == null ? 0 : rough, 0, 1) : 0;
      const octaves = clamp(Math.round(detail || 1), 1, 8);
      const baseFreq = roughAmt > 0 ? 3 / Math.max(4, radius) : 0;
      const nSeed = this.seed + 17;

      for (let y = y0; y < y1; y++) {
        const dy = y - cy;
        const row = y * W;
        for (let x = x0; x < x1; x++) {
          const dx = x - cx;
          const dd = Math.sqrt(dx * dx + dy * dy) * invR;
          if (dd >= 1) continue;

          let a = gain * Math.pow(1 - dd, exp);
          if (roughAmt > 0) {
            let noiseSum = 0;
            let amp = 1;
            let freq = baseFreq;
            let norm = 0;
            for (let o = 0; o < octaves; o++) {
              noiseSum += (noise2(x * freq, y * freq, nSeed + o * 17) - 0.5) * amp;
              norm += amp;
              amp *= 0.55;
              freq *= 2.2;
            }
            a *= 1 + roughAmt * (noiseSum / norm) * 2.2;
          }
          if (a <= 0.0005) continue;

          const i = row + x;
          const old = mask[i];
          let next = mode === 'land' ? old + (255 - old) * a : old - old * a;
          next = next < 0 ? 0 : next > 255 ? 255 : next;
          mask[i] = next | 0;
        }
      }

      return { x0, y0, x1, y1 };
    }

    // ---------------------------------------------------------- служебное

    /** Применить сгенерированный мир: документу нужны маска и реки. */
    applyWorld(world) {
      this._bathymetry = null;
      // В документе держим только то, что читает рендер и сохранение.
      // height (4 байта на пиксель) и shade (1 байт) рисованию больше не нужны:
      // суша ровная, рельеф не считается. На 24 Мп это 120 МБ, которые иначе
      // висят в памяти до закрытия карты; в файл они и так не пишутся.
      this.world = {
        seed: world.seed,
        params: world.params,
        plates: world.plates,
        hotspots: world.hotspots,
        river: world.river
      };
      this.mask = world.mask;
      this.sdfHalf = null; // поле расстояний пересоберётся
      this._terrain = null; // рельеф для редактора рек посчитается заново
    }

    /** Убрать слои мира (остаётся только маска суши). */
    clearWorld() {
      this._bathymetry = null;
      this.world = null;
      this.hydro = null;
      this.mountains = null;
      this.countries = null;
      this.setClimate(null);
    }

    setMask(mask) {
      this._bathymetry = null;
      this.mask = mask;
      this.sdfHalf = null;
      this._terrain = null;
    }

    countLand() {
      let land = 0;
      const m = this.mask;
      for (let i = 0; i < m.length; i++) if (m[i] > 127) land++;
      return land / m.length;
    }
  }

  // ------------------------------------------------------- вода (гидросеть)
  // Реки и озёра — векторные фичи в мировых координатах. Рисуем их в отдельный
  // слой одной и той же формулой для тайла и для экспорта: геометрия переводится
  // в пиксели вывода, поэтому на стыке тайлов шва нет — оба считают расстояние
  // до одной и той же линии. Canvas не нужен: работает и в headless-проверках.

  const HYDRO_EMPTY = { x0: 0, y0: 0, x1: 0, y1: 0 };

  function hydroUnion(bb, x0, y0, x1, y1) {
    if (!bb) return { x0, y0, x1, y1 };
    if (x0 < bb.x0) bb.x0 = x0;
    if (y0 < bb.y0) bb.y0 = y0;
    if (x1 > bb.x1) bb.x1 = x1;
    if (y1 > bb.y1) bb.y1 = y1;
    return bb;
  }

  function hydroUnion2(a, b) {
    if (!a) return b;
    if (!b) return a;
    return hydroUnion(a, b.x0, b.y0, b.x1, b.y1);
  }

  /** Толстая линия с мягким краем: покрытие = близость к осевой, не больше 1. */
  /**
   * Сглаживание русла для показа: Chaikin срезает углы D8, из-за которых на
   * 1:1 река выглядит лестницей из прямых отрезков. Точки и ширины идут
   * вместе, иначе ширина «съезжает» относительно новой геометрии.
   */
  function smoothRoute(pts, widths, iterations) {
    let p = pts;
    let w = Array.isArray(widths) && widths.length === pts.length ? widths.slice() : null;
    for (let it = 0; it < iterations; it++) {
      if (p.length < 2) break;
      const np = [p[0]];
      const nw = w ? [w[0]] : null;
      for (let i = 0; i < p.length - 1; i++) {
        const a = p[i];
        const b = p[i + 1];
        np.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]);
        np.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
        if (w) {
          const wa = w[i];
          const wb = w[i + 1];
          nw.push(wa * 0.75 + wb * 0.25, wa * 0.25 + wb * 0.75);
        }
      }
      np.push(p[p.length - 1]);
      if (w) nw.push(w[w.length - 1]);
      p = np;
      if (w) w = nw;
    }
    return { pts: p, widths: w || widths };
  }

  function hydroStroke(pts, widths, layer, outW, outH, wx0, wy0, stride, minPx, closed, color, worldWidth, alpha, contacts, cutCaps) {
    const n = pts.length;
    if (n < 2) return null;
    // Ширина может быть числом, парой [исток, устье] (старые карты и ручные
    // реки) или массивом по точкам (новая генерация). Все три формы читаются
    // одинаково, поэтому старая карта не требует миграции.
    const nw = Array.isArray(widths) ? widths : [widths];
    const perPoint = nw.length === n;
    const wStart = nw.length ? nw[0] : 1;
    const wEnd = nw.length ? nw[nw.length - 1] : wStart;
    const widthAt = (i, t) => {
      if (perPoint) return nw[Math.min(nw.length - 1, Math.max(0, i))];
      if (nw.length <= 1) return wStart;
      return wStart + (wEnd - wStart) * t;
    };
    const cr = color[0];
    const cg = color[1];
    const cb = color[2];
    let bb = null;
    const segs = closed ? n : n - 1;
    // Капсулы соседних отрезков тоже могут выступать за край широкого русла.
    // Плоскостью среза ограничиваем только примыкающие к нему отрезки.
    const cutPlane = (start) => {
      const origin = pts[start ? 0 : n - 1];
      const next = pts[start ? 1 : n - 2];
      const dx = next[0] - origin[0];
      const dy = next[1] - origin[1];
      const len = Math.hypot(dx, dy);
      if (!len) return null;
      return { x: (origin[0] - wx0) / stride, y: (origin[1] - wy0) / stride, dx: dx / len, dy: dy / len };
    };
    const startCut = cutCaps?.start ? cutPlane(true) : null;
    const endCut = cutCaps?.end ? cutPlane(false) : null;
    let distance = 0;
    let length = 0;
    if (endCut) {
      for (let i = 1; i < n; i++) length += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]) / stride;
    }
    for (let s = 0; s < segs; s++) {
      const i0 = s;
      const i1 = (s + 1) % n;
      const ax = (pts[i0][0] - wx0) / stride;
      const ay = (pts[i0][1] - wy0) / stride;
      const bx = (pts[i1][0] - wx0) / stride;
      const by = (pts[i1][1] - wy0) / stride;
      const t0 = closed ? 0 : s / (n - 1);
      const t1 = closed ? 0 : (s + 1) / (n - 1);
      // Ширина реки хранится в мировых пикселях, поэтому на экране она делится
      // на stride. Оформление (берег озера) задаётся сразу в пикселях экрана.
      const wa = widthAt(i0, t0);
      const wb = widthAt(i1, t1);
      const halfA = Math.max(minPx, worldWidth ? wa / stride : wa) * 0.5;
      const halfB = Math.max(minPx, worldWidth ? wb / stride : wb) * 0.5;
      // Ширина интерполируется вдоль отрезка, а не берётся средняя на весь
      // отрезок: иначе каждый отрезок — капсула своей ширины, и русло
      // читается как цепочка сегментов, а не одна лента.
      const halfMax = Math.max(halfA, halfB);
      const dx = bx - ax;
      const dy = by - ay;
      const len2 = dx * dx + dy * dy || 1e-9;
      const flatStart = startCut && distance <= halfMax + 1;
      if (startCut || endCut) distance += Math.sqrt(len2);
      const flatEnd = endCut && length - distance <= halfMax + 1;

      let x0 = Math.floor(Math.min(ax, bx) - halfMax - 1);
      let x1 = Math.ceil(Math.max(ax, bx) + halfMax + 1);
      let y0 = Math.floor(Math.min(ay, by) - halfMax - 1);
      let y1 = Math.ceil(Math.max(ay, by) + halfMax + 1);
      if (x1 < 0 || y1 < 0 || x0 >= outW || y0 >= outH) continue;
      if (x0 < 0) x0 = 0;
      if (y0 < 0) y0 = 0;
      if (x1 > outW) x1 = outW;
      if (y1 > outH) y1 = outH;
      bb = hydroUnion(bb, x0, y0, x1, y1);
      const ends = contacts && contacts.ends.filter((e) =>
        e.x + e.radius >= x0 && e.x - e.radius <= x1 && e.y + e.radius >= y0 && e.y - e.radius <= y1);

      for (let py = y0; py < y1; py++) {
        const cy = py + 0.5;
        const row = py * outW;
        for (let px = x0; px < x1; px++) {
          const cx = px + 0.5;
          let t = ((cx - ax) * dx + (cy - ay) * dy) / len2;
          let cap = 1;
          if (flatStart) cap = Math.min(cap, 0.5 + (cx - startCut.x) * startCut.dx + (cy - startCut.y) * startCut.dy);
          if (flatEnd) cap = Math.min(cap, 0.5 + (cx - endCut.x) * endCut.dx + (cy - endCut.y) * endCut.dy);
          if (cap <= 0) continue;
          if (t < 0) t = 0;
          else if (t > 1) t = 1;
          const qx = ax + dx * t - cx;
          const qy = ay + dy * t - cy;
          const dist = Math.sqrt(qx * qx + qy * qy);
          const half = halfA + (halfB - halfA) * t;
          const c = Math.min(cap, half + 0.5 - dist);
          if (c <= 0) continue;
          let v = c > 1 ? 255 : (c * 255) | 0;
          if (alpha != null && alpha < 1) v = (v * alpha) | 0;
          if (v <= 0) continue;
          const idx = (row + px) << 2;
          if (ends && ends.some((e) => (cx - e.x) ** 2 + (cy - e.y) ** 2 <= e.radius ** 2)) {
            contacts.coverage[row + px] = Math.max(v, contacts.coverage[row + px]);
          }
          if (v > layer[idx + 3]) {
            layer[idx] = cr;
            layer[idx + 1] = cg;
            layer[idx + 2] = cb;
            layer[idx + 3] = v;
          }
        }
      }
    }
    return bb;
  }

  window.AF = window.AF || {};
  window.AF.MapDoc = MapDoc;
  // Оттенки биомов наружу — для проверки различимости (`scripts/tests/biomes.js`):
  // пара оттенков ближе ~18 по RGB на карте не читается как два биома.
  window.AF.MapDoc.BIOME_TINTS = BIOME_TINTS;
  window.AF.MapDoc.HEIGHT_RAMP = HEIGHT_RAMP;

  window.AF.PRESETS = PRESETS;
  window.AF.colorUtils = { hexToRgb, shade, mixRgb };
  window.AF.noise = { hash2, noise2, fbm2, clamp };
})();
