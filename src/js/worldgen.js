'use strict';

/**
 * Генератор мира Atlas Forge.
 *
 * Суша строится не «порогом по размытому шуму», а скелетом:
 *  1) литосферные плиты (Вороной) с движением и типом;
 *  2) ядра материков ставятся на континентальные плиты, ствол растёт вдоль
 *     движения плиты; на дивергентных границах появляются проливы-рифты,
 *     на конвергентных — островные дуги;
 *  3) материк = граф сужающихся капсул (ствол, руки, косы), заливы вычитаются;
 *  4) доля суши задаётся масштабом ширины капсул (бисекция), а не порогом —
 *     поэтому проливы и разделение материков не разваливаются;
 *  5) берег получает многооктавную шероховатость в пикселях.
 *
 * Дальше: высоты, освещённость, сток по уклону (D8), реки и озёра.
 * Всё детерминировано по seed.
 */
(() => {
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const smooth = (t) => t * t * (3 - 2 * t);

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

    const N = w * h;
    const { noise2, fbm2, hash2 } = window.AF.noise;
    const rng = mulberry32(seed ^ 0x5f356495);
    const minDim = Math.min(w, h);
    const report = (stage, ratio) => {
      if (onProgress) onProgress(stage, clamp(ratio, 0, 1));
    };

    // ---------------------------------------------------------- 1. плиты
    report('Литосферные плиты', 0);
    const plates = [];
    {
      const cols = Math.max(2, Math.round(Math.sqrt((plateCount * w) / h)));
      const rows = Math.max(2, Math.ceil(plateCount / cols));
      for (let i = 0; i < plateCount; i++) {
        const gx = i % cols;
        const gy = Math.floor(i / cols);
        const cx = ((gx + 0.5 + (rng() - 0.5) * 0.8) / cols) * w;
        const cy = ((gy + 0.5 + (rng() - 0.5) * 0.8) / rows) * h;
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
    }

    // --- кластеры материков: 3 скопления, в каждом 4–7 материков (как на Земле)
    const clusterCount = clamp(Math.round(opts.clusters == null ? 3 : opts.clusters), 1, 5);
    const perCluster = clamp(Math.round(opts.continents == null ? 5 : opts.continents), 1, 8);

    const clusters = [];
    {
      const marginX = w * 0.14;
      const marginY = h * 0.16;
      let guard = 0;
      while (clusters.length < clusterCount && guard++ < 400) {
        const px = marginX + rng() * (w - marginX * 2);
        const py = marginY + rng() * (h - marginY * 2);
        let ok = true;
        for (const c of clusters) {
          if (Math.hypot(px - c.x, py - c.y) < minDim * 0.34) {
            ok = false;
            break;
          }
        }
        if (!ok) continue;
        // радиус скопления: в нём должны уместиться все материки кластера
        clusters.push({ x: px, y: py, r: minDim * (0.1 + 0.045 * Math.sqrt(perCluster)) });
      }
      if (!clusters.length) clusters.push({ x: w * 0.5, y: h * 0.5, r: minDim * 0.18 });
    }

    // континентальные плиты — те, что попадают в скопления
    for (const p of plates) {
      for (const c of clusters) {
        if (Math.hypot(p.cx - c.x, p.cy - c.y) < c.r * 2.1) {
          p.continental = true;
          break;
        }
      }
    }
    if (!plates.some((p) => p.continental)) plates[0].continental = true;

    // ядра материков внутри скоплений
    const nuclei = [];
    for (const cl of clusters) {
      for (let k = 0; k < perCluster; k++) {
        for (let attempt = 0; attempt < 40; attempt++) {
          const a = rng() * Math.PI * 2;
          const d = cl.r * Math.sqrt(rng());
          const nx = clamp(cl.x + Math.cos(a) * d, w * 0.06, w * 0.94);
          const ny = clamp(cl.y + Math.sin(a) * d, h * 0.08, h * 0.92);
          let ok = true;
          for (const n of nuclei) {
            if (Math.hypot(nx - n.x, ny - n.y) < cl.r * 0.26) {
              ok = false;
              break;
            }
          }
          if (!ok) continue;
          const hostPlate = plates.reduce((best, p) =>
            Math.hypot(p.cx - nx, p.cy - ny) < Math.hypot(best.cx - nx, best.cy - ny) ? p : best
          , plates[0]);
          nuclei.push({ x: nx, y: ny, ang: hostPlate.ang });
          break;
        }
      }
    }
    if (!nuclei.length) nuclei.push({ x: w * 0.5, y: h * 0.5, ang: rng() * Math.PI * 2 });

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

    // размер материка подстраивается под их количество, иначе 15 материков
    // выйдут одного размера с тремя и всё сольётся
    const R0 = minDim * 0.17 * clamp(Math.sqrt(3 / Math.max(1, nuclei.length)), 0.32, 1);

    // 2.1. плиты сами создают крупные формы: рифты-проливы и островные дуги
    for (let i = 0; i < plates.length; i++) {
      for (let j = i + 1; j < plates.length; j++) {
        const A = plates[i];
        const B = plates[j];
        const dx = B.cx - A.cx;
        const dy = B.cy - A.cy;
        const dist = Math.hypot(dx, dy);
        if (dist > minDim * 0.55) continue; // не соседи
        const nx = dx / (dist || 1);
        const ny = dy / (dist || 1);
        const conv = -((A.vx - B.vx) * nx + (A.vy - B.vy) * ny); // >0 сближаются
        const mx = (A.cx + B.cx) / 2;
        const my = (A.cy + B.cy) / 2;
        // граница плит идёт перпендикулярно линии центров
        const bx = -ny;
        const by = nx;
        const halfLen = Math.min(dist * 0.55, minDim * 0.22);

        if (conv < -0.15 && A.continental && B.continental) {
          // расхождение континентальных плит: рифт превращается в пролив
          const r = minDim * 0.016;
          addBay(mx - bx * halfLen, my - by * halfLen, mx + bx * halfLen, my + by * halfLen, r);
        } else if (conv > 0.25 && A.continental !== B.continental) {
          // субдукция: дуга островов на океанической стороне
          const oc = A.continental ? B : A;
          const dirX = (oc.cx - mx) / (Math.hypot(oc.cx - mx, oc.cy - my) || 1);
          const dirY = (oc.cy - my) / (Math.hypot(oc.cx - mx, oc.cy - my) || 1);
          const offset = minDim * 0.05;
          const arcX = mx + dirX * offset;
          const arcY = my + dirY * offset;
          const count = 3 + ((rng() * 3) | 0);
          for (let k = 0; k < count; k++) {
            const t = k / (count - 1) - 0.5;
            const px = arcX + bx * halfLen * 1.1 * t + (rng() - 0.5) * minDim * 0.02;
            const py = arcY + by * halfLen * 1.1 * t + (rng() - 0.5) * minDim * 0.02;
            const r = minDim * (0.012 + rng() * 0.018);
            addCapsule(px, py, px + (rng() - 0.5) * r * 2.4, py + (rng() - 0.5) * r * 2.4, r, r * 0.55);
          }
        }
      }
    }

    // 2.2. материки: длинный ствол вдоль движения плиты, редкие руки, косы
    for (const nucleus of nuclei) {
      let x = nucleus.x + (rng() - 0.5) * minDim * 0.03;
      let y = nucleus.y + (rng() - 0.5) * minDim * 0.03;
      let ang = nucleus.ang + (rng() - 0.5) * 0.6;
      let r = R0 * (0.46 + rng() * 0.12);
      const trunkLen = R0 * (2.0 + rng() * 0.9);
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
          const aLen = R0 * (0.75 + rng() * 0.65);
          const ax = nx + Math.cos(aAng) * aLen;
          const ay = ny + Math.sin(aAng) * aLen;
          addCapsule(nx, ny, ax, ay, r2 * (0.62 + rng() * 0.12), r2 * 0.24);

          // коса: продолжение руки, тонкая и длинная
          if (rng() < 0.55) {
            const cAng = aAng + (rng() - 0.5) * 0.7;
            const cLen = aLen * (0.7 + rng() * 0.6);
            addCapsule(ax, ay, ax + Math.cos(cAng) * cLen, ay + Math.sin(cAng) * cLen, r2 * 0.2, r2 * 0.05);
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
        ang += (rng() - 0.5) * 0.7;
      }
    }

    // 2.3. острова: степенное распределение размеров + цепочки
    {
      const lone = Math.round(islandAmount * 18);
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
          const r = minDim * (0.004 + Math.pow(rng(), 3.2) * 0.035);
          const a = rng() * Math.PI * 2;
          const len = r * (rng() * 0.9);
          addCapsule(px, py, px + Math.cos(a) * len, py + Math.sin(a) * len, r, r * (0.25 + rng() * 0.5));
          break;
        }
      }

      // цепочки островов
      const chains = Math.round(islandAmount * 3);
      for (let c = 0; c < chains; c++) {
        const a0 = rng() * Math.PI * 2;
        const sx = w * (0.15 + rng() * 0.7);
        const sy = h * (0.15 + rng() * 0.7);
        const count = 3 + ((rng() * 4) | 0);
        const step = minDim * (0.035 + rng() * 0.03);
        for (let k = 0; k < count; k++) {
          const px = sx + Math.cos(a0) * step * k + (rng() - 0.5) * step * 0.5;
          const py = sy + Math.sin(a0) * step * k + (rng() - 0.5) * step * 0.5;
          if (px < 0 || py < 0 || px >= w || py >= h) continue;
          const r = minDim * (0.006 + rng() * 0.012);
          addCapsule(px, py, px + Math.cos(a0) * r * 1.6, py + Math.sin(a0) * r * 1.6, r, r * 0.4);
        }
      }
    }

    report('Скелет материков', 0.25);
    await tick();

    // ------------------------------------------------- 3. поле суши
    // Значение поля — расстояние внутри суши в пикселях (0 на берегу).
    // fieldR хранит радиус «выигравшей» капсулы: по нему масштабируется
    // шероховатость, чтобы маленькие острова не разваливались.
    const newField = (cw, ch) => {
      const f = new Float32Array(cw * ch);
      f.fill(-1e9);
      return f;
    };

    const rasterize = (field, fieldR, cw, ch, stride, scale, withBays) => {
      // запас под смещение берега: иначе поле обрывается по границе bbox
      // и острова превращаются в прямоугольники
      const marginPx = minDim * 0.07 + 16;

      for (let ci = 0; ci < caps.length; ci++) {
        const c = caps[ci];
        const r1 = Math.max(0.6, c.r1 * scale);
        const r2 = Math.max(0.6, c.r2 * scale);
        const rmax = Math.max(r1, r2);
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

    // бисекция масштаба ширины: доля суши задаётся площадью, а не порогом
    report('Баланс суши', 0.3);
    const areaStride = Math.max(3, Math.round(minDim / 100));
    const acw = Math.ceil(w / areaStride);
    const ach = Math.ceil(h / areaStride);
    const areaField = newField(acw, ach);
    let lo = 0.3;
    let hi = 3.0;
    let scaleK = 1;
    for (let iter = 0; iter < 11; iter++) {
      const mid = (lo + hi) / 2;
      areaField.fill(-1e9);
      rasterize(areaField, null, acw, ach, areaStride, mid, true);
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

    const mask = new Uint8Array(N);
    let maxField = 1;
    for (let i = 0; i < N; i++) if (field[i] > maxField) maxField = field[i];

    const roughness = 0.5 + 0.9 * coastComplexity;
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        const i = row + x;
        let v = field[i];

        if (v > -maxDimSafe()) {
          // многооктавная шероховатость берега. Амплитуда привязана к местному
          // радиусу: у мелкого острова не может быть бухты в 20 пикселей,
          // иначе берег обрезается границей bbox и получаются прямоугольники
          const rLocal = fieldR[i] > 0 ? fieldR[i] * 0.25 : 1;
          const amp = clamp(rLocal * 0.55, 1.2, 38) * roughness;
          const n1 = (fbm2(x * 0.004, y * 0.004, seed + 61) - 0.5) * 2;
          const n2 = (noise2(x * 0.012, y * 0.012, seed + 67) - 0.5) * 2;
          const n3 = (noise2(x * 0.035, y * 0.035, seed + 71) - 0.5) * 2;
          const n4 = (noise2(x * 0.09, y * 0.09, seed + 73) - 0.5) * 2;
          const n5 = (noise2(x * 0.2, y * 0.2, seed + 79) - 0.5) * 2;
          const n6 = (hash2(x, y, seed + 81) - 0.5) * 2;
          const shape = n1 * 0.45 + n2 * 0.2 + n3 * 0.15 + n4 * 0.08 + n5 * 0.07 + n6 * 0.05;
          v += shape * amp;
        }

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

    function maxDimSafe() {
      return minDim * 0.5;
    }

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

    // Суша рендерится ровным цветом палитры: подсветку рельефа не считаем,
    // горы будут спрайтами. Массив оставляем для совместимости формата.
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
      stats: {
        land: landPixels / N,
        rivers: countRivers(river),
        plates: plates.length,
        continental: plates.filter((p) => p.continental).length,
        capsules: caps.length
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
})();
