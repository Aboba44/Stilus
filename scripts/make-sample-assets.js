'use strict';

/**
 * Генерирует демонстрационные символы карты (горы, лес, город) в assets-samples.
 * Запуск: node scripts/make-sample-assets.js
 */
const fs = require('fs');
const path = require('path');
const { encodePng } = require('./lib/png');

const outRoot = path.resolve(__dirname, '..', 'assets-samples');

const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (t) => t * t * (3 - 2 * t);

/** Собирает RGBA-буфер по функции (x, y) -> [r,g,b,a] с суперсэмплингом. */
function renderSprite(w, h, shapeFn, ss = 3) {
  const buf = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const px = x + (sx + 0.5) / ss;
          const py = y + (sy + 0.5) / ss;
          const s = shapeFn(px, py);
          if (!s || s[3] <= 0) continue;
          const al = s[3];
          r += s[0] * al;
          g += s[1] * al;
          b += s[2] * al;
          a += al;
        }
      }
      const i = (y * w + x) * 4;
      if (a > 0) {
        buf[i] = r / a;
        buf[i + 1] = g / a;
        buf[i + 2] = b / a;
        buf[i + 3] = Math.min(255, (a / (ss * ss)) * 255);
      }
    }
  }
  return buf;
}

// --------------------------------------------------------------- гора

function makeMountain(w = 256, h = 190) {
  const peaks = [
    { cx: w * 0.5, top: h * 0.06, base: h * 0.98, half: w * 0.46 },
    { cx: w * 0.24, top: h * 0.36, base: h * 0.98, half: w * 0.3 },
    { cx: w * 0.79, top: h * 0.3, base: h * 0.98, half: w * 0.32 }
  ];

  const rock = [116, 110, 99];
  const light = [156, 150, 137];
  const dark = [74, 71, 66];
  const snow = [238, 240, 242];

  return renderSprite(w, h, (x, y) => {
    let best = null;
    for (const p of peaks) {
      const t = (y - p.top) / (p.base - p.top);
      if (t < 0 || t > 1) continue;
      const half = p.half * t;
      if (Math.abs(x - p.cx) > half) continue;
      if (!best || p.top < best.p.top) best = { p, t };
    }
    if (!best) return null;
    const { p, t } = best;
    const half = p.half * t;
    const edgeDist = half - Math.abs(x - p.cx);
    const outline = edgeDist < 2.2 || y > p.base - 3;
    const side = (x - p.cx) / (p.half * (0.2 + t) + 1e-6);
    const shadeT = clamp01(0.5 - side * 0.62);
    let col = [0, 0, 0];
    for (let c = 0; c < 3; c++) {
      const mid = lerp(dark[c], light[c], smooth(shadeT));
      col[c] = lerp(rock[c], mid, 0.9);
    }
    // снежная шапка
    const snowLine = 0.24 + 0.05 * Math.sin(p.cx * 0.3);
    if (t < snowLine) {
      const k = clamp01((snowLine - t) / snowLine) * 0.95;
      for (let c = 0; c < 3; c++) col[c] = lerp(col[c], snow[c], k);
    }
    if (outline) {
      for (let c = 0; c < 3; c++) col[c] = lerp(col[c], [52, 48, 44][c], 0.75);
    }
    // затемнение у подошвы
    const foot = clamp01((t - 0.75) / 0.25) * 0.25;
    for (let c = 0; c < 3; c++) col[c] *= 1 - foot;
    return [col[0], col[1], col[2], 1];
  });
}

// --------------------------------------------------------------- лес

function makeForest(w = 190, h = 190) {
  const blobs = [
    { x: w * 0.36, y: h * 0.55, r: w * 0.22 },
    { x: w * 0.62, y: h * 0.5, r: w * 0.24 },
    { x: w * 0.5, y: h * 0.36, r: w * 0.2 },
    { x: w * 0.44, y: h * 0.7, r: w * 0.18 },
    { x: w * 0.66, y: h * 0.68, r: w * 0.16 }
  ];
  const deep = [47, 74, 46];
  const mid = [70, 102, 56];
  const tip = [108, 138, 76];

  return renderSprite(w, h, (x, y) => {
    let cover = 0;
    let shade = 0;
    for (const b of blobs) {
      const d = Math.hypot(x - b.x, y - b.y) / b.r;
      if (d > 1) continue;
      const c = smooth(clamp01((1 - d) * 2.4));
      if (c > cover) cover = c;
      shade += c * clamp01((b.y + b.r - y) / (b.r * 1.6));
    }
    if (cover <= 0.01) return null;
    const t = clamp01(shade / 2.2);
    const col = [
      lerp(deep[0], tip[0], t),
      lerp(deep[1], tip[1], t),
      lerp(deep[2], tip[2], t)
    ];
    return [col[0], col[1], col[2], cover];
  });
}

// --------------------------------------------------------------- город

function makeTown(w = 150, h = 170) {
  const stone = [186, 178, 160];
  const stoneDark = [140, 132, 118];
  const roof = [150, 78, 62];
  const roofDark = [110, 55, 45];
  const ink = [58, 52, 45];

  const rects = [
    { x: w * 0.3, y: h * 0.52, w: w * 0.4, h: h * 0.36, roofH: h * 0.16 },
    { x: w * 0.12, y: h * 0.64, w: w * 0.22, h: h * 0.24, roofH: h * 0.1 },
    { x: w * 0.66, y: h * 0.6, w: w * 0.22, h: h * 0.28, roofH: h * 0.12 }
  ];
  const tower = { x: w * 0.42, y: h * 0.24, w: w * 0.16, h: h * 0.28 };

  return renderSprite(w, h, (x, y) => {
    // башня
    if (x >= tower.x && x <= tower.x + tower.w && y >= tower.y && y <= tower.y + tower.h) {
      const t = (x - tower.x) / tower.w;
      const col = [lerp(stone[0], stoneDark[0], t), lerp(stone[1], stoneDark[1], t), lerp(stone[2], stoneDark[2], t)];
      return [col[0], col[1], col[2], 1];
    }
    // коническая крыша башни
    const roofTop = tower.y - h * 0.06;
    const t2 = (y - roofTop) / (tower.y - roofTop);
    if (t2 >= 0 && t2 <= 1) {
      const half = (tower.w * 0.72) * t2;
      const cx = tower.x + tower.w / 2;
      if (Math.abs(x - cx) <= half) {
        const side = (x - cx) / (half + 1e-6);
        const shadeT = clamp01(0.5 - side * 0.5);
        return [
          lerp(roofDark[0], roof[0], shadeT),
          lerp(roofDark[1], roof[1], shadeT),
          lerp(roofDark[2], roof[2], shadeT),
          1
        ];
      }
    }
    for (const r of rects) {
      if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
        const t = (x - r.x) / r.w;
        const shadeT = clamp01(1 - t * 0.9);
        let col = [
          lerp(stoneDark[0], stone[0], shadeT),
          lerp(stoneDark[1], stone[1], shadeT),
          lerp(stoneDark[2], stone[2], shadeT)
        ];
        // окна
        const inWin = ((x - r.x) % (r.w / 3)) < r.w / 9 && y > r.y + r.h * 0.35 && y < r.y + r.h * 0.6;
        if (inWin) col = [ink[0] + 10, ink[1] + 10, ink[2] + 12];
        return [col[0], col[1], col[2], 1];
      }
      // двускатная крыша
      if (y >= r.y - r.roofH && y <= r.y) {
        const tt = (y - (r.y - r.roofH)) / r.roofH;
        const half = (r.w * 0.62) * tt;
        const cx = r.x + r.w / 2;
        if (Math.abs(x - cx) <= half) {
          const side = (x - cx) / (half + 1e-6);
          const shadeT = clamp01(0.5 - side * 0.5);
          return [
            lerp(roofDark[0], roof[0], shadeT),
            lerp(roofDark[1], roof[1], shadeT),
            lerp(roofDark[2], roof[2], shadeT),
            1
          ];
        }
      }
    }
    return null;
  });
}

// --------------------------------------------------------------- запись

const files = [
  { rel: 'mountains/peak-01.png', w: 256, h: 190, fn: () => makeMountain(256, 190) },
  { rel: 'mountains/peak-02.png', w: 220, h: 160, fn: () => makeMountain(220, 160) },
  { rel: 'trees/forest-01.png', w: 190, h: 190, fn: () => makeForest(190, 190) },
  { rel: 'towns/town-01.png', w: 150, h: 170, fn: () => makeTown(150, 170) }
];

for (const f of files) {
  const target = path.join(outRoot, f.rel);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, encodePng(f.fn(), f.w, f.h, true));
  console.log('written', path.relative(outRoot, target));
}
