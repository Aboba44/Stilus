'use strict';

/**
 * Atlas Forge — документ карты.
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
    { id: 'parchment', name: 'Пергамент', land: '#d9c9a2', sea: '#5f8492', coast: '#5a472f', veg: '#c3b184', shore: 34 },
    { id: 'emerald', name: 'Изумруд', land: '#b6cba3', sea: '#3f7f92', coast: '#3c4a37', veg: '#8fa87c', shore: 28 },
    { id: 'ash', name: 'Пепел', land: '#bab4a6', sea: '#4c5a68', coast: '#3a362f', veg: '#a49d8d', shore: 44 },
    { id: 'ink', name: 'Тушь', land: '#e7e2d4', sea: '#2f3f4a', coast: '#1c2228', veg: '#d6d0c0', shore: 22 }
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

      // буферы переиспользуются между кадрами
      this._buf = { ww: 0, wh: 0, land: null, dist: null, sd: null, scratch: null };

      this.rebuildColors();
    }

    rebuildColors() {
      const p = this.palette;
      const land = hexToRgb(p.land);
      const sea = hexToRgb(p.sea);
      const coast = hexToRgb(p.coast);
      const veg = p.veg ? hexToRgb(p.veg) : shade(land, -0.12);
      this.colors = {
        landLo: shade(land, -0.22),
        landMid: land,
        landHi: shade(land, 0.13),
        landDry: shade(land, 0.06),
        veg,
        seaDeep: shade(sea, -0.1),
        seaShallow: shade(sea, 0.02),
        seaFoam: shade(sea, 0.26),
        seaShadow: shade(sea, -0.3),
        river: shade(sea, -0.34),
        coast,
        shadow: shade(land, -0.45)
      };
    }

    setPalette(palette) {
      this.palette = Object.assign({}, palette);
      this.rebuildColors();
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
    renderInto(img, outW, outH, wx0, wy0, stride) {
      if (outW <= 0 || outH <= 0) return;
      const shoreW = Math.max(6, this.palette.shore || 40);
      const marginWorld = Math.max(32, shoreW + 18);
      const marginCells = Math.ceil(marginWorld / stride) + 2;

      const gw = outW + marginCells * 2;
      const gh = outH + marginCells * 2;
      const sd = this.#buildSdfGrid(wx0, wy0, gw, gh, stride, marginCells);
      this.#shadeGrid(img, outW, outH, sd, gw, marginCells, marginCells, stride, wx0, wy0, shoreW);
    }

    /** Знаковое расстояние до берега в мировых пикселях на сетке с шагом stride. */
    #buildSdfGrid(wx0, wy0, gw, gh, stride, marginCells) {
      const W = this.w;
      const H = this.h;
      const mask = this.mask;
      const buf = this._buf;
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

      // 1. выборка маски на сетке
      const baseX = wx0 - marginCells * stride;
      const baseY = wy0 - marginCells * stride;
      for (let gy = 0; gy < gh; gy++) {
        const my = clamp(Math.round(baseY + gy * stride), 0, H - 1);
        const rowM = my * W;
        const row = gy * gw;
        for (let gx = 0; gx < gw; gx++) {
          const mx = clamp(Math.round(baseX + gx * stride), 0, W - 1);
          land[row + gx] = mask[rowM + mx] >= 128 ? 1 : 0;
        }
      }

      // 2. граничные пиксели — источники расстояния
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

      // 4. знак, перевод в мировые пиксели и лёгкое сглаживание
      for (let i = 0; i < n; i++) {
        const d = (Math.sqrt(dist[i]) + 0.5) * stride;
        sd[i] = land[i] ? d : -d;
      }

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

      return sd;
    }

    /** Цвет по знаковому расстоянию для выходной сетки. */
    #shadeGrid(img, outW, outH, sd, gw, gx0, gy0, stride, wx0, wy0, shoreW) {
      const W = this.w;
      const H = this.h;
      const data = img.data;
      const c = this.colors;
      const seed = this.seed;
      const world = this.world;

      const lLo = c.landLo;
      const lMid = c.landMid;
      const lHi = c.landHi;
      const lDry = c.landDry;
      const sDeep = c.seaDeep;
      const sShallow = c.seaShallow;
      const sFoam = c.seaFoam;
      const sShadow = c.seaShadow;
      const coast = c.coast;
      const veg = c.veg;
      const shadow = c.shadow;
      const riverCol = c.river;

      const lr = lHi[0] - lLo[0];
      const lg = lHi[1] - lLo[1];
      const lb = lHi[2] - lLo[2];
      const shoreInv = 1 / shoreW;

      for (let oy = 0; oy < outH; oy++) {
        const gy = gy0 + oy;
        const srow = gy * gw;
        const wyWorld = wy0 + oy * stride;
        const my = clamp(Math.round(wyWorld), 0, H - 1);
        const rowM = my * W;

        for (let ox = 0; ox < outW; ox++) {
          const gx = gx0 + ox;
          const d = sd[srow + gx];
          const wxWorld = wx0 + ox * stride;
          const mx = clamp(Math.round(wxWorld), 0, W - 1);
          const i = rowM + mx;
          const x = wxWorld;
          const y = wyWorld;

          // --- море
          let depth = -d * shoreInv;
          depth = depth < 0 ? 0 : depth > 1 ? 1 : depth;
          const dw = depth * depth * (3 - 2 * depth);
          const shelf = 1 - dw;
          const shallowW = shelf * shelf;
          let r = sDeep[0] + (sShallow[0] - sDeep[0]) * shallowW;
          let g = sDeep[1] + (sShallow[1] - sDeep[1]) * shallowW;
          let b = sDeep[2] + (sShallow[2] - sDeep[2]) * shallowW;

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

          // рябь воды
          const wn = noise2(x * 0.0042, y * 0.0042, seed + 3);
          const wn2 = noise2(x * 0.011 + 31.7, y * 0.011 - 12.3, seed + 11);
          const ws = ((wn - 0.5) * 14 + (wn2 - 0.5) * 8) * (0.45 + shallowW * 0.55);
          r += ws;
          g += ws;
          b += ws;

          // --- суша
          if (d > -0.75 * Math.max(1, stride)) {
            const aLand = d <= 0 ? clamp(1 + d / Math.max(1, stride), 0, 1) : 1;
            if (aLand > 0) {
              let lr0;
              let lg0;
              let lb0;
              const hg = world ? world.height[i] : -1;

              if (world && hg > 0) {
                const sh = world.shade ? world.shade[i] * (1 / 128) : 1;
                lr0 = lMid[0] * sh;
                lg0 = lMid[1] * sh;
                lb0 = lMid[2] * sh;
                const grain0 = (hash2(mx, my, seed + 7) - 0.5) * 4;
                lr0 += grain0;
                lg0 += grain0;
                lb0 += grain0;
              } else {
                const nm = fbm2(x * 0.0105, y * 0.0105, seed + 31);
                const nMid = nm < 0.5 ? nm * 1.2 : 1 - (1 - nm) * 1.2;
                const nMacro = noise2(x * 0.0032, y * 0.0032, seed + 61);
                const nFine = noise2(x * 0.09, y * 0.09, seed + 83);

                lr0 = lLo[0] + lr * nMid;
                lg0 = lLo[1] + lg * nMid;
                lb0 = lLo[2] + lb * nMid;

                let pv = (nMacro - 0.46) * 2.2;
                pv = pv < 0 ? 0 : pv > 1 ? 1 : pv;
                pv *= 0.32;
                lr0 += (veg[0] - lr0) * pv;
                lg0 += (veg[1] - lg0) * pv;
                lb0 += (veg[2] - lb0) * pv;

                const nMid2 = noise2(x * 0.028 + 3.3, y * 0.028 - 6.1, seed + 97);
                const fine = 1 + (nFine - 0.5) * 0.1 + (nMid2 - 0.5) * 0.09;
                lr0 *= fine;
                lg0 *= fine;
                lb0 *= fine;

                if (d < 3.2 * Math.max(1, stride)) {
                  const w = 3.2 * Math.max(1, stride);
                  const t = (1 - d / w) * 0.18;
                  lr0 += (lDry[0] - lr0) * t;
                  lg0 += (lDry[1] - lg0) * t;
                  lb0 += (lDry[2] - lb0) * t;
                }

                const grain = (hash2(mx, my, seed + 7) - 0.5) * 6;
                lr0 += grain;
                lg0 += grain;
                lb0 += grain;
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

              if (world && world.river) {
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

          // --- линия берега
          const ad = d < 0 ? -d : d;
          const coastW = 1.35 * Math.max(1, stride * 0.75);
          if (ad < coastW) {
            const t = (1 - ad / coastW) * 0.95;
            r += (coast[0] - r) * t;
            g += (coast[1] - g) * t;
            b += (coast[2] - b) * t;
          }

          const p = (oy * outW + ox) << 2;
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

    /** Применить сгенерированный мир (рельеф, биомы, реки). */
    applyWorld(world) {
      this.world = {
        seed: world.seed,
        params: world.params,
        height: world.height,
        biome: world.biome,
        shade: world.shade,
        river: world.river,
        tint: world.tint,
        colors: world.biomeColors
      };
      this.mask = world.mask;
    }

    /** Убрать слои мира (остаётся только маска суши). */
    clearWorld() {
      this.world = null;
    }

    setMask(mask) {
      this.mask = mask;
    }

    countLand() {
      let land = 0;
      const m = this.mask;
      for (let i = 0; i < m.length; i++) if (m[i] > 127) land++;
      return land / m.length;
    }
  }

  window.AF = window.AF || {};
  window.AF.MapDoc = MapDoc;
  window.AF.PRESETS = PRESETS;
  window.AF.colorUtils = { hexToRgb, shade, mixRgb };
  window.AF.noise = { hash2, noise2, fbm2, clamp };
})();
