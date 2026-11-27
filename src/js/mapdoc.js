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

  // ------------------------------------------------------------------ MapDoc

  class MapDoc {
    constructor(width, height, palette) {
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

      // Оформление: текстуры и атмосфера. Цвета живут в palette.
      const A = window.AF && window.AF.Appearance;
      this.style = A ? A.normalizeMapStyle() : { textureScale: 512, textureStrength: 0.65, textureBlend: 'multiply', ragged: 0, grain: 0, vignette: 0 };
      this.textures = { land: null, water: null };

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

      this.rebuildColors();
    }

    rebuildColors() {
      const p = this.palette;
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
        coast,
        shadow: pick('shadow', shade(land, -0.45))
      };
    }

    setPalette(palette) {
      this.palette = Object.assign({}, palette);
      this.rebuildColors();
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
      const marginCells = Math.ceil((Math.max(6, this.palette.shore || 40) + 18) / half) + 2;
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
      const marginCells = Math.ceil((Math.max(6, this.palette.shore || 40) + 22) / half) + 2;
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

      // 4. знак и перевод в мировые пиксели
      for (let i = 0; i < n; i++) {
        const d = (Math.sqrt(dist[i]) + 0.5) * half;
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
    }

    clearHydro() {
      this.hydro = null;
    }

    /**
     * Слой воды для текущего региона: вода озёр, их берег, реки.
     * Возвращает готовый RGBA-слой и прямоугольник, где он не пуст.
     */
    #buildHydroLayer(outW, outH, wx0, wy0, stride) {
      const hydro = this.hydro;
      const n = outW * outH;
      if (!this._hLayer || this._hLayer.length !== n * 4) this._hLayer = new Uint8ClampedArray(n * 4);
      const layer = this._hLayer;
      layer.fill(0);
      const c = this.colors;
      const lakeCol = mixRgb(c.seaShallow, c.seaDeep, 0.35);
      let bb = null;

      // 1. вода озёр
      for (const lake of hydro.lakes) {
        if (!lake.pts || lake.pts.length < 3) continue;
        bb = hydroUnion2(bb, hydroFill(lake.pts, layer, outW, outH, wx0, wy0, stride, lakeCol));
      }

      // 2. берег озёр — тонкая линия постоянной толщины на экране
      const rimW = 1.2;
      for (const lake of hydro.lakes) {
        if (!lake.pts || lake.pts.length < 3) continue;
        bb = hydroUnion2(bb, hydroStroke(lake.pts, rimW, rimW, layer, outW, outH, wx0, wy0, stride, 0.9, true, c.coast, false));
      }

      // 3. реки; на отдалённой камере ручьи не рисуем — иначе на общем плане
      // получается чаща из одинаковых ниток. Чем дальше камера, тем меньше
      // подробностей; минимум на экране — тонкая нитка, а не полоса.
      const lod = stride > 8 ? 5 : stride > 4 ? 3 : stride > 2 ? 1 : 0;
      for (const river of hydro.rivers) {
        if (!river.pts || river.pts.length < 2) continue;
        if ((river.order || 1) <= lod) continue;
        bb = hydroUnion2(bb, hydroStroke(river.pts, river.w[0], river.w[1], layer, outW, outH, wx0, wy0, stride, 0.7, false, c.river, true));
      }
      return { layer, bb: bb || HYDRO_EMPTY };
    }

    renderInto(img, outW, outH, wx0, wy0, stride) {
      if (outW <= 0 || outH <= 0) return;
      if (!this.sdfHalf) this.rebuildSdfAll();
      const shoreW = Math.max(6, this.palette.shore || 40);
      // Мировые координаты считаются от начала карты. У монолита начало — 0,0.
      // Кусок карты (см. WorldDoc) держит только свой прямоугольник, поэтому
      // ему задают смещение — иначе шум, рваный край и текстуры поедут
      // относительно мира и на стыке появится шов.
      this.#shadeFromSdf(img, outW, outH, wx0 + this.originX, wy0 + this.originY, stride, shoreW);
    }

    /** Цвет по знаковому расстоянию (берётся из кэша поля). */
    #shadeFromSdf(img, outW, outH, wx0, wy0, stride, shoreW) {
      const W = this.w;
      const H = this.h;
      const data = img.data;
      const c = this.colors;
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
      const riverCol = c.river;

      // Вода — векторный слой: строим его один раз на регион. Для тайла и для
      // экспорта геометрия переводится в пиксели одной формулой, поэтому шва
      // на стыке тайлов нет.
      const hydro = this.hydro;
      const hasHydro = !!(hydro && hydro.visible !== false && ((hydro.rivers && hydro.rivers.length) || (hydro.lakes && hydro.lakes.length)));
      const hydroData = hasHydro ? this.#buildHydroLayer(outW, outH, wx0, wy0, stride) : null;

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
      const nMaxGx = nGw - 2;
      const nMaxGy = nGh - 2;

      for (let oy = 0; oy < outH; oy++) {
        const y = wy0 + oy * stride;
        const my = clamp(Math.round(y - oy0), 0, H - 1);
        const rowM = my * W;

        for (let ox = 0; ox < outW; ox++) {
          const x = wx0 + ox * stride;
          const mx = clamp(Math.round(x - ox0), 0, W - 1);
          const i = rowM + mx;
          const p = (oy * outW + ox) << 2;

          // --- рваный край: пиксель за контуром листа просто прозрачен
          if (tearAmp > 0 && A && A.isTornOut(x, y, mapW, mapH, tearAmp, seed)) {
            data[p + 3] = 0;
            continue;
          }

          // билинейная выборка поля расстояний (поле своё, у куска — своё начало)
          let hx = (x - ox0) / half;
          let hy = (y - oy0) / half;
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

          // --- море
          let depth = -d * shoreInv;
          depth = depth < 0 ? 0 : depth > 1 ? 1 : depth;
          const dw = depth * depth * (3 - 2 * depth);
          const shelf = 1 - dw;
          const shallowW = shelf * shelf;
          let r = sDeep[0] + (sShallow[0] - sDeep[0]) * shallowW;
          let g = sDeep[1] + (sShallow[1] - sDeep[1]) * shallowW;
          let b = sDeep[2] + (sShallow[2] - sDeep[2]) * shallowW;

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

          if (d < 0 && d > -9 * Math.max(1, stride * 0.5)) {
            const w = 9 * Math.max(1, stride * 0.5);
            const t = (1 + d / w) * 0.55;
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
            const ws = wn * (0.45 + shallowW * 0.55) * (1 + grainAmt * 0.5);
            r += ws;
            g += ws;
            b += ws;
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
              lr0 = lMid[0] * wShade;
              lg0 = lMid[1] * wShade;
              lb0 = lMid[2] * wShade;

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

              if (d < 22) {
                const t = (1 - d / 22) * 0.2;
                lr0 += (shadow[0] - lr0) * t;
                lg0 += (shadow[1] - lg0) * t;
                lb0 += (shadow[2] - lb0) * t;
              }

              r += (lr0 - r) * aLand;
              g += (lg0 - g) * aLand;
              b += (lb0 - b) * aLand;

              if (world && world.river && !hasHydro) {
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

          // --- вода: реки и озёра поверх суши, под линией берега
          if (hydroData) {
            const hb = hydroData.bb;
            if (ox >= hb.x0 && ox < hb.x1 && oy >= hb.y0 && oy < hb.y1) {
              const ha = hydroData.layer[p + 3];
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
            const t = (1 - ad / coastW) * 0.95;
            r += (coast[0] - r) * t;
            g += (coast[1] - g) * t;
            b += (coast[2] - b) * t;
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
          data[p + 3] = 255;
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
        const b = this.stamp(x0 + dx * t, y0 + dy * t, radius, strength * pressure, softness, mode);
        if (!b) continue;
        if (b.x0 < bx0) bx0 = b.x0;
        if (b.y0 < by0) by0 = b.y0;
        if (b.x1 > bx1) bx1 = b.x1;
        if (b.y1 > by1) by1 = b.y1;
      }

      if (bx1 <= bx0) return null;
      return { x0: bx0, y0: by0, x1: bx1, y1: by1 };
    }

    stamp(cx, cy, radius, amount, softness, mode) {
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

      for (let y = y0; y < y1; y++) {
        const dy = y - cy;
        const row = y * W;
        for (let x = x0; x < x1; x++) {
          const dx = x - cx;
          const dd = Math.sqrt(dx * dx + dy * dy) * invR;
          if (dd >= 1) continue;

          const a = gain * Math.pow(1 - dd, exp);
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
    }

    /** Убрать слои мира (остаётся только маска суши). */
    clearWorld() {
      this.world = null;
      this.hydro = null;
    }

    setMask(mask) {
      this.mask = mask;
      this.sdfHalf = null;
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
  function hydroStroke(pts, w0, w1, layer, outW, outH, wx0, wy0, stride, minPx, closed, color, worldWidth) {
    const n = pts.length;
    if (n < 2) return null;
    const cr = color[0];
    const cg = color[1];
    const cb = color[2];
    let bb = null;
    const segs = closed ? n : n - 1;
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
      const wa = w0 + (w1 - w0) * t0;
      const wb = w0 + (w1 - w0) * t1;
      const halfA = Math.max(minPx, worldWidth ? wa / stride : wa) * 0.5;
      const halfB = Math.max(minPx, worldWidth ? wb / stride : wb) * 0.5;
      const half = (halfA + halfB) * 0.5;

      let x0 = Math.floor(Math.min(ax, bx) - half - 1);
      let x1 = Math.ceil(Math.max(ax, bx) + half + 1);
      let y0 = Math.floor(Math.min(ay, by) - half - 1);
      let y1 = Math.ceil(Math.max(ay, by) + half + 1);
      if (x1 < 0 || y1 < 0 || x0 >= outW || y0 >= outH) continue;
      if (x0 < 0) x0 = 0;
      if (y0 < 0) y0 = 0;
      if (x1 > outW) x1 = outW;
      if (y1 > outH) y1 = outH;
      bb = hydroUnion(bb, x0, y0, x1, y1);

      const dx = bx - ax;
      const dy = by - ay;
      const len2 = dx * dx + dy * dy || 1e-9;
      for (let py = y0; py < y1; py++) {
        const cy = py + 0.5;
        const row = py * outW;
        for (let px = x0; px < x1; px++) {
          const cx = px + 0.5;
          let t = ((cx - ax) * dx + (cy - ay) * dy) / len2;
          if (t < 0) t = 0;
          else if (t > 1) t = 1;
          const qx = ax + dx * t - cx;
          const qy = ay + dy * t - cy;
          const dist = Math.sqrt(qx * qx + qy * qy);
          const c = half + 0.5 - dist;
          if (c <= 0) continue;
          const v = c > 1 ? 255 : (c * 255) | 0;
          const idx = (row + px) << 2;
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

  /** Заливка полигона: 4 подсэмпла на строку, дробное покрытие по X. */
  function hydroFill(pts, layer, outW, outH, wx0, wy0, stride, color) {
    const n = pts.length;
    if (n < 3) return null;
    const cr = color[0];
    const cg = color[1];
    const cb = color[2];
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    const px = new Float32Array(n);
    const py = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      px[i] = (pts[i][0] - wx0) / stride;
      py[i] = (pts[i][1] - wy0) / stride;
      if (px[i] < minX) minX = px[i];
      if (px[i] > maxX) maxX = px[i];
      if (py[i] < minY) minY = py[i];
      if (py[i] > maxY) maxY = py[i];
    }
    const x0 = Math.max(0, Math.floor(minX));
    const x1 = Math.min(outW, Math.ceil(maxX) + 1);
    const y0 = Math.max(0, Math.floor(minY));
    const y1 = Math.min(outH, Math.ceil(maxY) + 1);
    if (x1 <= x0 || y1 <= y0) return null;

    const xs = [];
    for (let y = y0; y < y1; y++) {
      const row = y * outW;
      for (let sub = 0; sub < 4; sub++) {
        const sy = y + (sub + 0.5) / 4;
        xs.length = 0;
        for (let i = 0; i < n; i++) {
          const j = (i + 1) % n;
          const ay = py[i];
          const by = py[j];
          if (ay <= sy === by <= sy) continue;
          const ax = px[i];
          const bx = px[j];
          xs.push(ax + ((sy - ay) * (bx - ax)) / (by - ay || 1e-9));
        }
        if (xs.length < 2) continue;
        xs.sort((a, b) => a - b);
        for (let k = 0; k + 1 < xs.length; k += 2) {
          const xa = xs[k];
          const xb = xs[k + 1];
          if (xb <= xa) continue;
          const ia = Math.max(x0, Math.floor(xa));
          const ib = Math.min(x1, Math.ceil(xb));
          for (let ix = ia; ix < ib; ix++) {
            const ov = Math.min(ix + 1, xb) - Math.max(ix, xa);
            if (ov <= 0) continue;
            const p = (row + ix) << 2;
            const add = (ov * 0.25 * 255) | 0;
            const a = layer[p + 3] + add;
            layer[p] = cr;
            layer[p + 1] = cg;
            layer[p + 2] = cb;
            layer[p + 3] = a > 255 ? 255 : a;
          }
        }
      }
    }
    return { x0, y0, x1, y1 };
  }

  window.AF = window.AF || {};
  window.AF.MapDoc = MapDoc;

  window.AF.PRESETS = PRESETS;
  window.AF.colorUtils = { hexToRgb, shade, mixRgb };
  window.AF.noise = { hash2, noise2, fbm2, clamp };
})();
