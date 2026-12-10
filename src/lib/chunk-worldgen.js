'use strict';

// Детализация грубой глобальной маски по независимым прямоугольникам. Все
// вычисления используют мировые координаты, поэтому соседние чанки совпадают
// попиксельно и не требуют общего буфера размером со весь мир.

function edt1d(f, n, out, v, z) {
  let k = 0;
  v[0] = 0;
  z[0] = -Infinity;
  z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    const fq = f[q] + q * q;
    let s = (fq - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) {
      k--;
      s = (fq - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const d = q - v[k];
    out[q] = d * d + f[v[k]];
  }
}

function edt2d(target, w, h) {
  const n = w * h;
  const f = new Float64Array(n);
  for (let i = 0; i < n; i++) f[i] = target[i] ? 0 : 1e20;
  const max = Math.max(w, h);
  const v = new Int32Array(max);
  const z = new Float64Array(max + 1);
  const line = new Float64Array(max);
  const out = new Float64Array(max);
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) line[y] = f[y * w + x];
    edt1d(line, h, out, v, z);
    for (let y = 0; y < h; y++) f[y * w + x] = out[y];
  }
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) line[x] = f[row + x];
    edt1d(line, w, out, v, z);
    for (let x = 0; x < w; x++) f[row + x] = out[x];
  }
  return f;
}

/** Плюс — суша, минус — вода; величина в клетках грубой маски. */
function signedDistance(mask, w, h) {
  if (!mask || mask.length !== w * h) throw new Error('Неверный размер грубой маски');
  const land = new Uint8Array(mask.length);
  const water = new Uint8Array(mask.length);
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] >= 128) land[i] = 1;
    else water[i] = 1;
  }
  const toWater = edt2d(water, w, h);
  const toLand = edt2d(land, w, h);
  const out = new Float32Array(mask.length);
  for (let i = 0; i < out.length; i++) out[i] = mask[i] >= 128 ? Math.sqrt(toWater[i]) : -Math.sqrt(toLand[i]);
  return out;
}

function blurSdf(src, w, h, passes = 2) {
  let a = new Float32Array(src);
  let b = new Float32Array(w * h);
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < h; y++) {
      const r0 = Math.max(0, y - 1) * w;
      const r1 = y * w;
      const r2 = Math.min(h - 1, y + 1) * w;
      for (let x = 0; x < w; x++) {
        const x0 = Math.max(0, x - 1);
        const x1 = Math.min(w - 1, x + 1);
        b[r1 + x] = (a[r0 + x0] + a[r0 + x] + a[r0 + x1] + a[r1 + x0] + a[r1 + x] + a[r1 + x1] + a[r2 + x0] + a[r2 + x] + a[r2 + x1]) / 9;
      }
    }
    const t = a; a = b; b = t;
  }
  return a;
}

function majority3(mask, w, h) {
  const sums = new Uint8Array(w * h);
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const a = Math.max(0, x - 1), b = Math.min(w - 1, x + 1);
      sums[row + x] = (mask[row + a] >> 7) + (mask[row + x] >> 7) + (mask[row + b] >> 7);
    }
  }
  for (let y = 0; y < h; y++) {
    const a = Math.max(0, y - 1) * w, b = y * w, c = Math.min(h - 1, y + 1) * w;
    for (let x = 0; x < w; x++) out[b + x] = sums[a + x] + sums[b + x] + sums[c + x] >= 5 ? 255 : 0;
  }
  return out;
}

function makeMaskRaw(o) {
  const { sdf, sdfW, sdfH, scale, seed, noise2 } = o;
  if (typeof noise2 !== 'function') throw new Error('Для детализации нужен noise2');
  const out = new Uint8Array(o.w * o.h);
  const x0s = new Int32Array(o.w);
  const x1s = new Int32Array(o.w);
  const txs = new Float32Array(o.w);
  const wxs = new Float64Array(o.w);
  for (let x = 0; x < o.w; x++) {
    const wx = o.x0 + x + 0.5;
    const fx = Math.max(0, Math.min(sdfW - 1, wx / scale - 0.5));
    const x0 = Math.floor(fx);
    wxs[x] = wx;
    x0s[x] = x0;
    x1s[x] = Math.min(sdfW - 1, x0 + 1);
    txs[x] = fx - x0;
  }
  let landPixels = 0;
  for (let y = 0; y < o.h; y++) {
    const wy = o.y0 + y + 0.5;
    const fy = Math.max(0, Math.min(sdfH - 1, wy / scale - 0.5));
    const y0 = Math.floor(fy), y1 = Math.min(sdfH - 1, y0 + 1), ty = fy - y0;
    for (let x = 0; x < o.w; x++) {
      const wx = wxs[x];
      const x0 = x0s[x], x1 = x1s[x], tx = txs[x];
      const top = sdf[y0 * sdfW + x0] * (1 - tx) + sdf[y0 * sdfW + x1] * tx;
      const bot = sdf[y1 * sdfW + x0] * (1 - tx) + sdf[y1 * sdfW + x1] * tx;
      const detail =
        (noise2(wx / 700, wy / 700, seed + 9100) - 0.5) * 40 +
        (noise2(wx / 260, wy / 260, seed + 9101) - 0.5) * 36 +
        (noise2(wx / 64, wy / 64, seed + 9102) - 0.5) * 18 +
        (noise2(wx / 13, wy / 13, seed + 9103) - 0.5) * 16;
      if ((top + (bot - top) * ty) * scale + detail > 0) {
        out[y * o.w + x] = 255;
        landPixels++;
      }
    }
  }
  return { mask: out, landPixels };
}

function makeMask(o) {
  if (o.clean === false) return makeMaskRaw(o);
  const raw = makeMaskRaw({ ...o, x0: o.x0 - 1, y0: o.y0 - 1, w: o.w + 2, h: o.h + 2 });
  const cleaned = majority3(raw.mask, o.w + 2, o.h + 2);
  const mask = new Uint8Array(o.w * o.h);
  let landPixels = 0;
  for (let y = 0; y < o.h; y++) {
    mask.set(cleaned.subarray((y + 1) * (o.w + 2) + 1, (y + 1) * (o.w + 2) + 1 + o.w), y * o.w);
  }
  for (let i = 0; i < mask.length; i++) if (mask[i]) landPixels++;
  return { mask, landPixels };
}

function isAllWater(mask) {
  for (let i = 0; i < mask.length; i++) if (mask[i] !== 0) return false;
  return true;
}

module.exports = { signedDistance, blurSdf, majority3, makeMaskRaw, makeMask, isAllWater };
