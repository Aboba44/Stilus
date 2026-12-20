'use strict';

// Локальная сетка предпросмотра. Её размер не зависит от площади мира.
(() => {
  const CELL_SIZE = 0.32; // пиксели карты на клетку городской сетки
  const TAU = 2 * Math.PI;
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const BLOCK = 1, STREET = 2, SQUARE = 3;
  const details = (typeof window !== 'undefined' ? window : self).AF.CityDetails;
  const cityWalls = (typeof window !== 'undefined' ? window : self).AF.CityWalls;
  const riverbank = (typeof window !== 'undefined' ? window : self).AF.CityRiverbank;
  const quarters = (typeof window !== 'undefined' ? window : self).AF.CityQuarters;

  function heightAt(grid, x, y) {
    if (!grid?.data) return 0;
    const gx = clamp(x / grid.cell - 0.5, 0, grid.gw - 1);
    const gy = clamp(y / grid.cell - 0.5, 0, grid.gh - 1);
    const x0 = Math.floor(gx), y0 = Math.floor(gy);
    const x1 = Math.min(x0 + 1, grid.gw - 1), y1 = Math.min(y0 + 1, grid.gh - 1);
    const row = (j) => grid.data[j * grid.gw + x0] * (1 - gx + x0) + grid.data[j * grid.gw + x1] * (gx - x0);
    return row(y0) * (1 - gy + y0) + row(y1) * (gy - y0);
  }

  function sampleSite(doc, center, size) {
    const N = clamp(2 * Math.round(size / (2 * CELL_SIZE)) + 1, 3, 801);
    const step = size / (N - 1);
    const left = center.x - size / 2, top = center.y - size / 2;
    // Одно окно исходной маски на весь участок, вместе с ещё не сохранёнными
    // мазками. Дробное положение центра оставляем для выборки высот и рек.
    const x0 = Math.max(0, Math.floor(left)), y0 = Math.max(0, Math.floor(top));
    const x1 = Math.min(doc.w, Math.floor(center.x + size / 2) + 1);
    const y1 = Math.min(doc.h, Math.floor(center.y + size / 2) + 1);
    const patch = !doc.mask && size <= 256 && doc.readMaskRect?.({ x0, y0, x1, y1 });
    const land = new Uint8Array(N * N);
    // 1 — вода в маске карты, 2 — русло на суше. За краем листа оба поля пусты.
    const water = new Uint8Array(N * N);
    const height = new Float32Array(N * N);
    for (let j = 0; j < N; j++) {
      const y = center.y + (j - (N - 1) / 2) * step;
      for (let i = 0; i < N; i++) {
        const x = center.x + (i - (N - 1) / 2) * step, k = j * N + i;
        const px = Math.floor(x), py = Math.floor(y);
        if (px >= 0 && py >= 0 && px < doc.w && py < doc.h) {
          const value = patch ? patch[(py - y0) * (x1 - x0) + px - x0]
            : doc.mask ? doc.mask[py * doc.w + px] : doc.sample(px, py);
          land[k] = Number(value >= 128);
          if (!land[k]) water[k] = 1;
        }
        height[k] = heightAt(doc.hydro?.elevCoarse, x, y);
      }
    }
    // Реки в документе векторные. Растеризуем только отрезки в окне города.
    for (const river of doc.hydro?.rivers || []) {
      for (let n = 1; n < river.pts.length; n++) {
        const [ax, ay] = river.pts[n - 1], [bx, by] = river.pts[n];
        const widths = river.w;
        const ra = Math.max(step, (widths?.[n - 1] ?? (typeof widths === 'number' ? widths : 1)) / 2);
        const rb = Math.max(step, (widths?.[n] ?? ra * 2) / 2);
        const r = Math.max(ra, rb);
        const i0 = Math.max(0, Math.ceil((Math.min(ax, bx) - r - left) / step));
        const i1 = Math.min(N - 1, Math.floor((Math.max(ax, bx) + r - left) / step));
        const j0 = Math.max(0, Math.ceil((Math.min(ay, by) - r - top) / step));
        const j1 = Math.min(N - 1, Math.floor((Math.max(ay, by) + r - top) / step));
        if (i0 > i1 || j0 > j1) continue;
        const dx = bx - ax, dy = by - ay, length2 = dx * dx + dy * dy;
        for (let j = j0; j <= j1; j++) {
          for (let i = i0; i <= i1; i++) {
            const x = left + i * step - ax, y = top + j * step - ay;
            const t = length2 ? clamp((x * dx + y * dy) / length2, 0, 1) : 0;
            const k = j * N + i;
            if (land[k] && Math.hypot(x - t * dx, y - t * dy) <= ra + t * (rb - ra)) {
              land[k] = 0;
              water[k] = 2;
            }
          }
        }
      }
    }
    return { land, water, height, n: N, centerIndex: (land.length - 1) / 2 };
  }

  // Сравниваем направления роста по обе стороны от центра. На ровном месте
  // направление задаёт seed, на склоне выигрывает путь вдоль горизонтали.
  function growthAxis(site, angle) {
    const { n: N, centerIndex: CENTER } = site;
    let best = Infinity, axis = angle;
    for (let d = 0; d < 24; d++) {
      const a = angle + d * Math.PI / 24;
      let cost = 0;
      for (const dist of [-40, -25, -12, 12, 25, 40]) {
        const k = CENTER + Math.round(Math.cos(a) * dist) + N * Math.round(Math.sin(a) * dist);
        cost += site.land[k] ? Math.abs(site.height[k] - site.height[CENTER]) : 96;
      }
      if (cost < best) { best = cost; axis = a; }
    }
    return axis;
  }

  // Оставляем только площадки, до которых можно дойти по суше от центра.
  function connected(cells, minimum) {
    const N = Math.sqrt(cells.length), CENTER = (cells.length - 1) / 2;
    const seen = new Uint8Array(cells.length);
    if (cells[CENTER] < minimum) return seen;
    const queue = new Int32Array(cells.length);
    queue[0] = CENTER;
    seen[CENTER] = 1;
    let tail = 1;
    for (let head = 0; head < tail; head++) {
      const k = queue[head];
      // Контур всегда внутри рамки с отступом.
      for (const next of [k - N, k + N, k - 1, k + 1]) {
        if (!seen[next] && cells[next] >= minimum) {
          seen[next] = 1;
          queue[tail++] = next;
        }
      }
    }
    return seen;
  }

  // После переноса старого ядра новая дорога может упереться в прежний
  // квартал. Ищем кратчайший проезд по свободной земле до связной улицы.
  // По реке пройти можно только в пределах сохранённого моста.
  function joinStreets(cells, fixed, bridge) {
    const n = Math.sqrt(cells.length), mid = (cells.length - 1) / 2;
    const walk = cells.slice();
    if (bridge) {
      const r = bridge.ring;
      for (let y = Math.ceil(Math.min(r[1],r[5])/2); y <= Math.max(r[1],r[5])/2; y++)
        for (let x = Math.ceil(Math.min(r[0],r[4])/2); x <= Math.max(r[0],r[4])/2; x++)
          if (!cells[y*n+x]) walk[y*n+x] = STREET;
    }
    const reached = connected(walk, STREET);
    if (!reached[mid] || !cells.some((v,k) => v >= STREET && !reached[k])) return;
    const offsets = [1,-1,n,-n];
    const prev = new Int32Array(cells.length), queue = new Int32Array(cells.length);
    // Распространяем расстояние от всех выходов в предместья однократно.
    let end = 0;
    for (let k = 0; k < cells.length; k++) if (reached[k] && cells[k] >= STREET) {
      queue[end++] = k;
      prev[k] = -1;
    }
    for (let head = 0; head < end; head++) {
      const k = queue[head];
      for (const d of offsets) {
        const j = k+d;
        if (!cells[j] || fixed[j] === BLOCK || prev[j]) continue;
        prev[j] = k;
        queue[end++] = j;
      }
    }
    // Первый подход к каждой отрезанной ветви уже самый короткий.
    const branch = [];
    for (let i = 0; i < end; i++) {
      const k = queue[i];
      if (cells[k] < STREET || reached[k]) continue;
      for (let j = prev[k]; j > 0 && !reached[j]; j = prev[j]) {
        cells[j] = STREET;
        reached[j] = 1;
      }
      branch.length = 0;
      branch.push(k);
      reached[k] = 1;
      for (let p = 0; p < branch.length; p++) for (const d of offsets) {
        const j = branch[p]+d;
        if (cells[j] >= STREET && !reached[j]) { reached[j] = 1; branch.push(j); }
      }
    }
    for (let k = 0; k < cells.length; k++)
      if (!fixed[k] && cells[k] >= STREET && !reached[k]) cells[k] = BLOCK;
  }

  // Ось дороги растёт от площади в две стороны. Каждый следующий отрезок
  // сравнивает уклон и запас суши впереди, переносит прежний поворот плавно.
  function mainRoad(site, cs, sn, phase) {
    const mid = (site.n - 1) / 2, reach = Math.ceil(mid * 1.42 / 4);
    const offsets = new Float32Array(reach * 2 + 1);
    function sample(u, v) {
      const x = Math.round(mid + cs * u - sn * v), y = Math.round(mid + sn * u + cs * v);
      return x >= 0 && y >= 0 && x < site.n && y < site.n ? y * site.n + x : -1;
    }
    for (const sign of [-1, 1]) {
      let v = 0, heading = 0;
      for (let i = 1; i <= reach; i++) {
        const u = sign * (i - 1) * 4;
        const base = site.height[sample(u, v)] ?? site.height[site.centerIndex];
        const target = 5 * (Math.sin((u + sign * 4) / 30 + phase) - Math.sin(phase));
        let best = Infinity, next = 0;
        for (const turn of [-0.9, -0.6, -0.3, 0, 0.3, 0.6, 0.9]) {
          const direction = clamp(heading + turn, -1.15, 1.15);
          let cost = Math.abs(v + direction * 4 - target) * 0.12 + Math.abs(turn) * 1.3;
          for (const ahead of [4, 9, 14]) {
            for (const side of [-3, 0, 3]) {
              const k = sample(u + sign * ahead, v + direction * ahead + side);
              if (k < 0) continue;
              cost += site.land[k] ? Math.abs(site.height[k] - base) * 0.12 : (side ? 12 : 45);
            }
          }
          if (cost < best) { best = cost; next = direction; }
        }
        heading = next;
        v += heading * 4;
        offsets[reach + i * sign] = v;
      }
    }
    return u => {
      const t = clamp(reach + u / 4, 0, 2 * reach - 1e-6), left = Math.floor(t);
      return offsets[left] + (offsets[left + 1] - offsets[left]) * (t - left);
    };
  }

  // Ближняя полоса вдоль реального берега. Граница окна города сама по себе
  // берегом не считается. Два прохода учитывают и диагональные направления.
  function shoreDistances(site, limit = 8) {
    const { land, n } = site;
    const dist = Float32Array.from(land, v => v ? limit : 0);
    for (const step of [1, -1]) {
      for (let j = step > 0 ? 0 : n - 1; j >= 0 && j < n; j += step) {
        for (let i = step > 0 ? 0 : n - 1; i >= 0 && i < n; i += step) {
          const k = j * n + i, prev = k - step * n;
          if (!dist[k]) continue;
          if (i - step >= 0 && i - step < n) dist[k] = Math.min(dist[k], dist[k - step] + 1);
          if (j - step < 0 || j - step >= n) continue;
          dist[k] = Math.min(dist[k], dist[prev] + 1);
          if (i > 0) dist[k] = Math.min(dist[k], dist[prev - 1] + Math.SQRT2);
          if (i + 1 < n) dist[k] = Math.min(dist[k], dist[prev + 1] + Math.SQRT2);
        }
      }
    }
    return dist;
  }

  function mixSeed(value) {
    value = Math.imul(value ^ (value >>> 16), 0x21f0aaad);
    value = Math.imul(value ^ (value >>> 15), 0x735a2d97);
    return (value ^ (value >>> 15)) >>> 0;
  }

  const lineDistance = (v, spacing) => Math.abs(v - spacing * Math.round(v / spacing));

  // Извилистые границы соседних кварталов становятся переулками старого города.
  function oldTownStreets(mid, spacing, seed) {
    const reach = Math.ceil(mid * 1.6 / spacing) + 3, stride = 2 * reach + 1;
    const centres = Array.from({ length: stride * stride }, (_, k) => {
      const col = k % stride - reach, row = Math.floor(k / stride) - reach;
      const h = mixSeed(seed ^ Math.imul(col, 73856093) ^ Math.imul(row, 19349663));
      return [(col + 0.12 + 0.76 * (h & 65535) / 65536) * spacing,
        (row + 0.12 + 0.76 * (h >>> 16) / 65536) * spacing];
    });
    return (u, v) => {
      const base = Math.floor(u / spacing) + reach + (Math.floor(v / spacing) + reach) * stride;
      let first = Infinity, second = Infinity;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const [x, y] = centres[base + dy * stride + dx];
        const d = (x - u) ** 2 + (y - v) ** 2;
        if (d < first) { second = first; first = d; }
        else if (d < second) second = d;
      }
      return Math.sqrt(second) - Math.sqrt(first) < 2.4;
    };
  }

  // Эллиптические районы с общими границами роста. Площадь и уличная сетка
  // строятся независимо от силуэта, поэтому прямые кварталы возможны и в излучине.
  function townEnvelope(seed, stretch) {
    const profiles = [
      [[-0.24, 0, .66, .49], [.29, .15, .47, .59]],
      [[-.42, .12, .43, .39], [.03, -.02, .49, .49], [.44, -.25, .43, .32]],
      [[-.28, -.26, .54, .42], [.02, .13, .55, .48], [.39, .36, .40, .35]],
      [[-.37, -.05, .45, .68], [.06, .18, .51, .40], [.46, -.15, .36, .47]]
    ];
    const h = mixSeed(seed ^ 0xd1b54a35);
    const flip = (h & 8) ? 1 : -1;
    const lobes = profiles[h % profiles.length].map(([x, y, a, b], i) => {
      const jitter = mixSeed(h + i) / 4294967296;
      return [x, flip * y, 1 / (a * (.95 + .15 * jitter)), 1 / (b * stretch)];
    });
    return (u, v, relief) => lobes.some(([x, y, a, b]) =>
      ((u - x) * a) ** 2 + ((v - y) * b) ** 2 + relief < 1);
  }

  function generate(site, form, seed, rotation = 0) {
    const { n: N, centerIndex: CENTER } = site, MID = (N - 1) / 2;
    const cells = new Uint8Array(N * N);
    if (!site.land[CENTER]) return cells;
    // У тракта сохраняем исходное направление и профиль главной дороги.
    // План кварталов получает отдельную последовательность даже для соседних seed.
    const advance = n => (Math.imul(n, 1664525) + 1013904223) >>> 0;
    let value = mixSeed(seed);
    const random = () => {
      value = advance(value);
      return value / 4294967296;
    };
    const phase = random() * TAU, angle = random() * Math.PI;
    const roadSeed = advance(seed);
    let axis = growthAxis(site, form === 'road' ? advance(roadSeed) / 4294967296 * Math.PI : angle);
    const shore = form === 'grid' || form === 'coastal' ? shoreDistances(site, form === 'grid' ? 8 : N * 2) : null;
    // Локальная нормаль задаёт направление от берега или вверх по склону.
    if (form === 'coastal' || form === 'terraced') {
      const field = shore || site.height, delta = 5;
      const gx = field[CENTER + delta] - field[CENTER - delta];
      const gy = field[CENTER + N * delta] - field[CENTER - N * delta];
      if (Math.hypot(gx, gy) > 0.1) axis = Math.atan2(gy, gx) - Math.PI / 2;
    }
    axis += rotation * Math.PI / 180;
    const cs = Math.cos(axis), sn = Math.sin(axis);
    const planned = form !== 'market' && form !== 'road';
    const road = planned ? null : mainRoad(site, cs, sn, form === 'road' ? roadSeed / 4294967296 * TAU : phase);
    const blockLength = 20 + random() * 11, blockWidth = 15 + random() * 8;
    const stretch = 0.78 + random() * 0.42, lean = (random() - 0.5) * 0.28;
    const arms = 5 + Math.floor(random() * 5), beltStep = 17 + random() * 9;
    const wiggle = 2.5 + random() * 4, bay = random() * TAU;
    const envelope = form === 'grid' || form === 'market' ? townEnvelope(seed, stretch) : null;
    const marketStyle = mixSeed(seed ^ 0x789a21) % 3;
    const portProfile = mixSeed(seed ^ 0xb5297a4d) % 3;
    const portDepth = [0.34, 0.53, 0.72][portProfile];
    const portLength = [0.94, 0.88, 0.79][portProfile];
    const oldStreets = form === 'old-town' ? oldTownStreets(MID, blockWidth, seed) : null;
    const hubs = [];
    if (form === 'multi-centre') {
      const count = 2 + Math.floor(random() * 3);
      for (let i = 0; i < count * 2; i++) {
        const angle = (i + random() * 0.42) * TAU / count + (i >= count ? 0.47 : 0);
        const distance = (i < count ? 24 : 65) + random() * 14;
        const x = Math.cos(angle) * distance, y = Math.sin(angle) * distance;
        const px = MID + Math.round(cs * x - sn * y), py = MID + Math.round(sn * x + cs * y);
        if (px > 0 && py > 0 && px < N - 1 && py < N - 1 && site.land[py * N + px]) {
          hubs.push({ distance, tx: x / distance, ty: y / distance });
        }
      }
    }
    const gates = Array.from({ length: 6 }, (_, i) => (i + (random() - 0.5) * 0.36) * TAU / 6);
    const laneOffset = N>401 ? 18 : 11;
    const lanes = new Float64Array(2*laneOffset+1);
    for (let i=-11;i<=11;i++) lanes[laneOffset+i]=(i+.45+random()*.28)*26;
    // На новом максимальном размере поперечные улицы продолжаются до
    // окраины. Сохраняем фазу, наклон и случайные числа всех прежних рядов.
    if (form === 'road' && N > 401) for (let i=12;i<=18;i++) {
      lanes[laneOffset+i]=(i+.45+random()*.28)*26;
      lanes[laneOffset-i]=(-i+.45+random()*.28)*26;
    }
    for (let j = 1; j < N - 1; j++) {
      for (let i = 1; i < N - 1; i++) {
        const k = j * N + i;
        if (!site.land[k]) continue;
        const x = i - MID, y = j - MID;
        const u = x * cs + y * sn;
        const v = -x * sn + y * cs - (planned ? 0 : road(u));
        const relief = Math.abs(site.height[k] - site.height[CENTER]) / 60;
        const shifted = v - lean * u;
        if (envelope && x * x + y * y > (MID * .975) ** 2) continue;
        if (form === 'grid') {
          if (!envelope(u / MID, shifted / MID, relief)) continue;
          const col = Math.round(u / blockLength), row = Math.round(v / blockWidth);
          const square = Math.abs(u) < 10 && Math.abs(v) < 8;
          const street = Math.abs(u - col * blockLength) < (col === 0 ? 2.1 : 1.25) ||
            Math.abs(v - row * blockWidth) < (row === 0 ? 2.1 : 1.25) || (shore[k] >= 2 && shore[k] < 4.6);
          cells[k] = square ? SQUARE : street ? STREET : BLOCK;
        } else if (form === 'radial') {
          const radius = Math.hypot(u, v);
          const angle = Math.atan2(v, u);
          const edge = Math.min(0.97, stretch * (0.79 + 0.09 * Math.cos(angle - bay) + 0.05 * Math.cos(arms * angle + phase)));
          if (radius / (MID * edge) + relief > 1) continue;
          const sector = TAU / (radius >= 44 ? arms * 2 : arms);
          const spoke = radius * Math.abs(Math.sin(angle - sector * Math.round(angle / sector))) < 1.6;
          const ring = Math.abs(radius - 23) < 1.6 || (radius >= 42 && lineDistance(radius - 44, beltStep) < 1.6);
          cells[k] = radius < 10 ? SQUARE : ring || spoke ? STREET : BLOCK;
        } else if (form === 'old-town') {
          const theta = Math.atan2(v, u), r = Math.hypot(u, shifted / stretch);
          const edge = 0.77 + 0.10 * Math.cos(3 * theta + bay) + 0.07 * Math.sin(2 * theta + phase);
          if (r / MID + relief > edge) continue;
          const a = u + wiggle * Math.sin(v / 18 + phase), b = v + wiggle * Math.sin(u / 24 + bay);
          const street = Math.abs(b - wiggle * Math.sin(bay)) < 1.8 || oldStreets(a, b);
          cells[k] = Math.hypot(u + 0.2 * v, v * 1.18) < 12 ? SQUARE : street ? STREET : BLOCK;
        } else if (form === 'coastal') {
          const nearWater = shore[CENTER] < MID * 1.25;
          const depth = MID * stretch * (portDepth + 0.09 * Math.sin(u / (MID * 0.55) + bay));
          const reach = nearWater && v < 0 ? Math.max(depth, Math.min(MID * .86, shore[CENTER] + 8)) : depth;
          if ((u / (MID * portLength)) ** 2 + (v / reach) ** 2 + relief > 1 ||
              Math.hypot(x, y) > MID * .95) continue;
          // Расстояние до берега задаёт только набережную. В глубине районы
          // выходят к рынку по собственным улицам, независимо от изгибов воды.
          const quay = nearWater && shore[k] >= 1.5 && shore[k] < 4.8;
          const inland = v + wiggle * (Math.sin(u / 28 + bay) - Math.sin(bay));
          const row = Math.round(inland / blockWidth);
          const cross = u + 0.32 * inland + 0.33 * blockLength * row;
          const street = Math.abs(inland) < 2 || lineDistance(u + .23 * v, blockLength * 1.8) < 1.55 ||
            lineDistance(cross, blockLength) < 1.3 ||
            (Math.abs(u) < MID * .68 && lineDistance(inland, blockWidth) < 1.35);
          cells[k] = Math.abs(u) < 11 && Math.abs(v) < 8 ? SQUARE : quay || street ? STREET : BLOCK;
        } else if (form === 'terraced') {
          const level = site.height[k] - site.height[CENTER];
          const terrace = v * 0.78 + 0.55 * level + wiggle * (Math.sin(u / 23 + phase) - Math.sin(phase));
          if ((u / (MID * 0.91)) ** 2 + (shifted / (MID * 0.53 * stretch)) ** 2 + relief * 0.45 > 1) continue;
          const tier = Math.floor(terrace / blockWidth);
          const slopeRun = terrace - (tier + 0.5) * blockWidth;
          const switchback = u + (tier % 2 ? -0.72 : 0.72) * slopeRun + 0.41 * blockLength * tier;
          const street = lineDistance(terrace, blockWidth) < 1.6 || lineDistance(switchback, blockLength * 1.45) < 1.5;
          cells[k] = Math.abs(u) < 10 && Math.abs(v) < 8 ? SQUARE : street ? STREET : BLOCK;
        } else if (form === 'multi-centre') {
          let nearest = Math.hypot(u, v), localU = u, localV = v, connector = false, primary = true;
          for (const hub of hubs) {
            const along = u * hub.tx + v * hub.ty, across = v * hub.tx - u * hub.ty;
            if (along >= 0 && along <= hub.distance && Math.abs(across) < 1.9) connector = true;
            const d = Math.hypot(along - hub.distance, across);
            if (d < nearest) {
              nearest = d;
              localU = along - hub.distance;
              localV = across;
              primary = false;
            }
          }
          if (Math.hypot(u, shifted / stretch) > MID * 0.9 || nearest / (MID * 0.46) + relief > 1) continue;
          const street = connector || lineDistance(localU, blockLength) < 1.45 || lineDistance(localV, blockWidth) < 1.45;
          cells[k] = nearest < (primary ? 11 : 6.5) ? SQUARE : street ? STREET : BLOCK;
        } else if (form === 'road') {
          const across = shifted / (MID * (0.34*stretch + 0.065 * Math.sin(u / 22 + phase)));
          if ((u / (MID * 0.89)) ** 2 + across ** 2 + relief > 1) continue;
          const square = Math.abs(u + 0.17 * v) < 12 && Math.abs(v) < 8;
          const side = Math.abs(v) + 2 * Math.sin(u / 21 + phase);
          const parallel = side > 12 && Math.abs(side - 23 * Math.round(side / 23)) < 1.35;
          const lane = clamp(Math.round(u / 26) + laneOffset, 1, lanes.length - 2);
          let street = Math.abs(v) < 2.35 || parallel;
          for (let l = lane - 1; !street && l <= lane + 1; l++) {
            street = Math.abs(u - lanes[l] - ((l-laneOffset)%2 ? -0.24 : 0.32) * v) < 1.3;
          }
          cells[k] = square ? SQUARE : street ? STREET : BLOCK;
        } else {
          const b = shifted / (0.82*stretch), theta = Math.atan2(b, u), radius = Math.hypot(u, b);
          const edge = 0.78 + 0.055 * Math.cos(3 * theta + phase) + 0.035 * Math.sin(5 * theta - phase);
          if (!envelope(u / MID, shifted / MID, relief)) continue;
          const square = marketStyle === 1 ? Math.abs(u) < 16 && Math.abs(v) < 8 :
            marketStyle === 2 ? Math.abs(u) * .78 + Math.abs(v) < 16 :
              Math.max(Math.abs(u + 0.26 * b), Math.abs(b - 0.18 * u) * 1.3) < 15.5;
          const radiusRoad = radius * 0.8 / edge + 2 * Math.sin(theta * 2 + radius / 33 + phase);
          const belt = Math.round((radiusRoad - 38) / 28);
          const ring = belt >= 0 && Math.abs(radiusRoad - 38 - belt * 28) < 1.5;
          const angle = theta + 0.12 * Math.sin(radius / 48 + phase);
          const spoke = Math.abs(v) < 2.2 || gates.some((a, g) => {
            const delta = angle - a;
            if (g % 3 && Math.cos(delta) > 0 && Math.abs(Math.sin(delta) * radius) < 1.65) return true;
            const branch = delta - 0.48;
            if (radiusRoad >= 38 + (g % 2) * 28 && Math.cos(branch) > 0 && Math.abs(Math.sin(branch) * radius) < 1.3) return true;
            const lane = delta - (g % 2 ? 0.74 : 0.25);
            return radiusRoad >= 94 && Math.cos(lane) > 0 && Math.abs(Math.sin(lane) * radius) < 1.25;
          });
          let street = ring || spoke;
          if (marketStyle === 1) {
            // Торговая улица с боковыми площадками и косыми подходами.
            const cross = u + (b > 0 ? 0.48 : -0.30) * b;
            street = Math.abs(v) < 2.15 || Math.abs(cross) < 2 ||
              lineDistance(cross, blockLength) < 1.45 || lineDistance(b, blockWidth) < 1.4;
          } else if (marketStyle === 2) {
            // Две диагональные дороги сходятся на рынке, дальние кварталы
            // замыкаются короткими переулками по обе стороны от этих дорог.
            const diagonal = v - .55 * Math.abs(u) + 3 * Math.sin(u / 19);
            street = Math.abs(v) < 2 || lineDistance(diagonal, blockWidth) < 1.55 ||
              lineDistance(u + .28 * v, blockLength) < 1.45;
          }
          cells[k] = square ? SQUARE : street ? STREET : BLOCK;
        }
      }
    }
    // Освоенная земля должна иметь сухой подход от улицы. Если залив отрезал
    // сеть, удалённый мыс остаётся обычной землёй, даже когда оба берега
    // соединены далеко за пределами городской застройки.
    const roads = connected(cells, STREET), distance = new Uint8Array(cells.length);
    const queue = new Int32Array(cells.length);
    let tail = 0;
    for (let k = 0; k < cells.length; k++) {
      if (roads[k]) { distance[k] = 1; queue[tail++] = k; }
      else if (cells[k] >= STREET) cells[k] = BLOCK;
    }
    for (let head = 0; head < tail; head++) {
      const k = queue[head];
      if (distance[k] >= 21) continue;
      for (const next of [k - 1, k + 1, k - N, k + N]) {
        if (cells[next] && !distance[next]) {
          distance[next] = distance[k] + 1;
          queue[tail++] = next;
        }
      }
    }
    for (let k = 0; k < cells.length; k++) if (!distance[k]) cells[k] = 0;
    return cells;
  }

  // Marching squares. Координаты целые в половинах шага сетки. Диагональные
  // соседи остаются разделёнными, как и при проверке связности застройки.
  const edgePairs = [[], [3, 0], [0, 1], [3, 1], [1, 2], [3, 0, 1, 2], [0, 2], [3, 2],
    [2, 3], [2, 0], [0, 1, 2, 3], [2, 1], [1, 3], [1, 0], [0, 3], []];
  function contours(cells, inside) {
    const N = Math.sqrt(cells.length);
    const stride = 2 * N + 1;
    const links = new Map();
    const match = new Uint8Array(256);
    for (let i=0;i<match.length;i++) match[i]=Number(inside(i));
    for (let y = 0; y < N - 1; y++) {
      for (let x = 0; x < N - 1; x++) {
        const k = y * N + x;
        const mask = match[cells[k]] + 2 * match[cells[k + 1]] +
          4 * match[cells[k + N + 1]] + 8 * match[cells[k + N]];
        if (!mask || mask === 15) continue;
        const origin = 2 * (y * stride + x);
        const edges = [origin + 1, origin + stride + 2, origin + 2 * stride + 1, origin + stride];
        const pairs = edgePairs[mask];
        for (let i = 0; i < pairs.length; i += 2) links.set(edges[pairs[i]], edges[pairs[i + 1]]);
      }
    }
    const rings = [];
    for (const start of links.keys()) {
      let cur = start, prevDirection = 0;
      const points = [];
      do {
        const next = links.get(cur);
        if (next===undefined) throw Error('Незамкнутый контур городской сетки');
        const direction = next - cur;
        if (direction !== prevDirection) points.push(cur % stride, Math.floor(cur / stride));
        links.delete(cur);
        prevDirection = direction;
        cur = next;
      } while (cur !== start);
      rings.push(points);
    }
    return rings;
  }

  function geometry(cells) {
    const N = Math.sqrt(cells.length);
    return { extent: 2 * (N - 1), footprint: contours(cells, v => v > 0),
      blocks: contours(cells, v => v === BLOCK), square: contours(cells, v => v === SQUARE) };
  }

  // Спрямляем только ступеньки растра. Углы перекрёстков остаются вершинами
  // квартала, общими для двух рядов участков.
  function frontageVertices(ring, tolerance = 0.85) {
    const points = [];
    for (let i = 0; i < ring.length; i += 2) points.push([ring[i] / 2, ring[i + 1] / 2]);
    points.push(points[0]);
    const result = [points[0]];
    function split(first, last) {
      const [x, y] = points[first];
      const dx = points[last][0] - x, dy = points[last][1] - y;
      let far = -1, error = tolerance ** 2;
      for (let i = first + 1; i < last; i++) {
        const px = points[i][0] - x, py = points[i][1] - y;
        const t = clamp((px * dx + py * dy) / (dx * dx + dy * dy || 1), 0, 1);
        const d = (px - t * dx) ** 2 + (py - t * dy) ** 2;
        if (d > error) { error = d; far = i; }
      }
      if (far >= 0) { split(first, far); split(far, last); }
      else result.push(points[last]);
    }
    split(0, points.length - 1);
    result.pop();
    return result;
  }

  // Решётка проверяет все клетки, которых касается выпуклый дом. Разделяющими
  // осями служат x, y и нормали стен. Между домами остаётся проход к дворам.
  function plotShape(corners, path = false) {
    const walls = [];
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    for (let j = 0; j < 4; j++) {
      const a = corners[j], b = corners[(j + 1) % 4];
      const nx = b[1] - a[1], ny = a[0] - b[0];
      walls.push([nx, ny, a[0] * nx + a[1] * ny]);
      left = Math.min(left, a[0]); right = Math.max(right, a[0]);
      top = Math.min(top, a[1]); bottom = Math.max(bottom, a[1]);
    }
    return { left, right, top, bottom, corners, walls, path };
  }

  // Узкая межа бывает меньше клетки. Сравниваем сами многоугольники.
  function separate(outline, vertices) {
    for (const [a,b,c] of outline) {
      let outside = true;
      for (let i = 0; i < 4; i++) {
        const p = vertices[i];
        if (a*p[0]+b*p[1] > c+1e-9) { outside = false; break; }
      }
      if (outside) return true;
    }
    return false;
  }

  function fitHouse(plot, cells, ground = BLOCK) {
    const N = Math.sqrt(cells.length);
    const { left, top, bottom, right, walls } = plot;
    for (let y = Math.ceil(top - 0.5); y <= bottom + 0.5; y++) {
      for (let x = Math.ceil(left - 0.5); x <= right + 0.5; x++) {
        if (x >= 0 && x < N && cells[y * N + x] === ground) continue;
        // Касание границы не меняет владельца при переносе на целое число клеток.
        if (!walls.some(([a,b,c]) => a*x + b*y < c - (Math.abs(a)+Math.abs(b)) / 2 - 1e-8)) return false;
      }
    }
    return true;
  }

  // Короткий выход от середины фасада до тротуара. Домам и дворам нельзя
  // перекрывать даже чужой выход. Две дорожки могут сходиться в одну.
  function entrance(corners, cells, n) {
    const [a,b] = corners;
    const width = Math.hypot(b[0]-a[0],b[1]-a[1]);
    if (!width) return null;
    const tx = (b[0]-a[0])/width, ty = (b[1]-a[1])/width;
    const x = (a[0]+b[0])/2, y = (a[1]+b[1])/2;
    const point = (u,d) => [x+tx*u-ty*d,y+ty*u+tx*d];
    for (let d = 0; d <= 5; d += .125) {
      const i = Math.round(x-ty*d), j = Math.round(y+tx*d);
      const v = cells[j*n+i];
      if (!v || i < 0 || i >= n) return null;
      if (v >= STREET)
        return plotShape([point(-.16,0),point(-.16,d),point(.16,d),point(.16,0)],true);
    }
    return null;
  }

  function houseLots(cells, seed, blocks = contours(cells, v => v === BLOCK), previous = [], wards, hall = []) {
    const N = Math.sqrt(cells.length);
    let value = seed >>> 0;
    const random = () => {
      value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
      return value / 4294967296;
    };
    const lots = previous.slice();
    // Соседей ищем в ячейках 12×12. Число проверок на дом не зависит от
    // длины улицы, даже когда город занимает весь участок в 256 пикселей.
    const buckets = new Map(), stride = Math.ceil(N/12) + 2;
    const occupied = new Uint8Array(cells.length);
    function markInterior(plot) {
      const {left,right,top,bottom,walls}=plot;
      for (let y=Math.ceil(top);y<=bottom;y++) for (let x=Math.ceil(left);x<=right;x++) {
        let inside=true;
        for (const [a,b,c] of walls) if (a*x+b*y<=c+1e-7) { inside=false; break; }
        if (inside) occupied[y*N+x]=1;
      }
    }
    function visit(plot, add) {
      const top = Math.floor(plot.top/12), bottom = Math.floor(plot.bottom/12);
      const left = Math.floor(plot.left/12), right = Math.floor(plot.right/12);
      for (let y = top; y <= bottom; y++) for (let x = left; x <= right; x++) {
        const k = y*stride+x;
        const list = buckets.get(k);
        if (add) {
          if (list) list.push(plot);
          else buckets.set(k,[plot]);
        } else if (list) for (const other of list) {
          if ((other.path && plot.path) || plot.right < other.left || plot.left > other.right ||
              plot.bottom < other.top || plot.top > other.bottom) continue;
          if (!separate(plot.walls,other.corners) && !separate(other.walls,plot.corners)) return false;
        }
      }
      return true;
    }
    function reserve(corners, inherited = false) {
      const plot = plotShape(corners);
      if (!inherited && (!visit(plot,false) || !fitHouse(plot,cells))) return false;
      const path = entrance(corners,cells,N);
      if (!inherited && (!path || !visit(path,false))) return false;
      visit(plot,true);
      markInterior(plot);
      if (path) visit(path,true);
      return true;
    }
    for (const ring of hall) visit(plotShape([0,2,4,6].map(i => [ring[i]/2, ring[i+1]/2])),true);
    for (const lot of previous) {
      const ring = [...lot.corners.slice(0, 4), ...lot.yard.slice(4)];
      const corners = [0, 2, 4, 6].map(i => [ring[i] / 2, ring[i + 1] / 2]);
      reserve(corners, true);
    }
    const at = (x, y) => cells[Math.round(y) * N + Math.round(x)] || 0;
    for (const ring of blocks) {
      const vertices = frontageVertices(ring);
      if (vertices.length < 3) continue;
      const sides = vertices.map(([x, y], i) => {
        const [bx, by] = vertices[(i + 1) % vertices.length];
        const length = Math.hypot(bx - x, by - y);
        return { x, y, length, tx: (bx - x) / length, ty: (by - y) / length };
      });
      for (let i = 0; i < sides.length; i++) {
        const { x, y, length, tx, ty } = sides[i];
        if (length < 3.7) continue;
        const prev = sides[(i + sides.length - 1) % sides.length], next = sides[(i + 1) % sides.length];
        // Межи на перекрёстке идут по биссектрисе. Соседние ряды делят угол.
        const skew = s => clamp((s.ty * tx - s.tx * ty) / Math.max(0.1, 1 + tx * s.tx + ty * s.ty), -1, 1);
        const skewA = skew(prev), skewB = skew(next);
        const point = (along, inward) => {
          const reach = Math.min(length / 2, 2 * Math.abs(inward));
          const shift = along + inward * (skewA * Math.max(0, 1 - along / reach) +
            skewB * Math.max(0, 1 - (length - along) / reach));
          return [x + tx * shift + ty * inward, y + ty * shift - tx * inward];
        };
        const zone = wards?.profile(x + tx * length/2 + ty * 2, y + ty * length/2 - tx * 2);
        const width = zone ? zone.width * (.89 + random() * .22) : 4.8 + random() * 1.9;
        const count = Math.max(1, Math.round(length / width));
        const weights = Array.from({ length: count }, () => 0.72 + random() * 0.65);
        const scale = length / weights.reduce((a, b) => a + b, 0);
        let start = 0;
        for (const weight of weights) {
          const end = start + weight * scale;
          const gap = zone?.gap ?? .36;
          const a = start + gap, b = end - gap;
          start = end;
          if (b - a < 2.25) continue;
          // Только фасад, обращённый на улицу. Берег и внешняя граница не улицы.
          const street = t => {
            const [px, py] = point(t, -0.85);
            return at(px, py);
          };
          const kind = street((a + b) / 2);
          if (kind < STREET || street(a) < STREET || street(b) < STREET) continue;
          const distance = Math.hypot(x + tx * (a + b) / 2 - (N - 1) / 2, y + ty * (a + b) / 2 - (N - 1) / 2);
          const centrality = Math.exp(-distance / 60);
          const rank = random() ** (kind === SQUARE ? 3 : zone ? zone.density + centrality : .65 + 1.6 * centrality);
          const depth = zone ? zone.depth * (.86 + random() * .32) : 6.2 + random() * 4.5;
          // Дом занимает уличную часть участка; тыл резервируется под двор.
          for (const back of [depth, depth * 0.76, depth * 0.56]) {
            if (back < 5) continue;
            const corners = [point(a, 1.15), point(b, 1.15), point(b, back), point(a, back)]
              .map(p => p.map(v => Math.round(v * 2000) / 2000));
            const [fa, fb, rb, ra] = corners;
            if ((rb[0] - ra[0]) * tx + (rb[1] - ra[1]) * ty < 2.2) continue;
            if (!reserve(corners)) continue;
            const builtPart = kind === SQUARE ? .81 : zone ? zone.built + .065 * (rank-.5) : .56 + .17 * centrality + .1 * rank;
            const wall = (f, r) => f.map((v, j) => v + (r[j] - v) * builtPart);
            const wa = wall(fa, ra), wb = wall(fb, rb);
            const encode = pts => pts.flat().map(v => Math.round(v * 2000) / 1000);
            lots.push({ rank, corners: encode([fa, fb, wb, wa]), yard: encode([wa, wb, rb, ra]) });
            break;
          }
        }
      }
    }
    // На изгибах и перекрёстках вдоль спрямлённого контура остаются окна.
    // Ищем второй набор участков от самой улицы, после резервирования дворов.
    const encode = pts => pts.flat().map(v => v * 2);
    const directions = Array.from({ length: 8 }, (_, i) => [Math.cos(i * Math.PI / 4), Math.sin(i * Math.PI / 4)]);
    const candidates = [];
    const middle = (N - 1) / 2;
    for (let y = 1; y < N - 1; y++) {
      for (let x = 1; x < N - 1; x++) {
        const k = y * N + x;
        if (cells[k] < STREET || (cells[k - 1] !== BLOCK && cells[k + 1] !== BLOCK &&
            cells[k - N] !== BLOCK && cells[k + N] !== BLOCK)) continue;
        let hash = seed ^ Math.imul(x - middle, 73856093) ^ Math.imul(y - middle, 19349663);
        hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b);
        candidates.push({ x, y, order: (hash ^ (hash >>> 16)) >>> 0 });
      }
    }
    candidates.sort((a, b) => a.order - b.order);
    for (const { x, y, order } of candidates) {
      for (let d = 0; d < directions.length; d++) {
        const [nx, ny] = directions[(d + order) % 8];
        if (at(x + nx, y + ny) !== BLOCK) continue;
        const point = (side, depth) => [Math.round((x + depth * nx - side * ny) * 2000) / 2000,
          Math.round((y + depth * ny + side * nx) * 2000) / 2000];
        const zone = wards?.profile(x+nx*3,y+ny*3);
        const width = 3.8 + (order % 13) / 10;
        let placed = false;
        const specs = zone?.yard === 'garden' ? [[8.3,1.5,9.4],[6.4,1.35,7.1],[5.8,1.2,5.8]]
          : zone?.yard === 'shack' ? [[3.45,1.4,4.6],[3,1.5,4],[2.65,1.15,3.5]]
          : [[width, 1.65, 5.25], [3.65, 2.65, 4.65], [3.3, 1.2, 4.1], [3.6, 4.3, 4.5]];
        for (const [span, front, depth] of specs) {
          const back = front + depth;
          // Две точки по оси участка. Даже после округления до узла сетки
          // они строго внутри. Попадание в застройку заведомо даёт наложение.
          if (occupied[Math.round(y+(front+1)*ny)*N+Math.round(x+(front+1)*nx)] ||
              occupied[Math.round(y+(back-1)*ny)*N+Math.round(x+(back-1)*nx)]) continue;
          const corners = [point(-span / 2, front), point(span / 2, front),
            point(span / 2, back), point(-span / 2, back)];
          if (!reserve(corners)) continue;
          const seamAt = zone ? front + zone.built * depth : back - 1.1;
          const seam = [point(-span / 2, seamAt), point(span / 2, seamAt)];
          const min = zone?.yard === 'shack' ? .14 : zone?.yard === 'stall' ? .31 : zone?.yard === 'garden' ? .63 : zone ? .56 : .7;
          lots.push({ rank: min + (1-min) * (order / 4294967296),
            corners: encode([corners[0], corners[1], seam[1], seam[0]]),
            yard: encode([seam[0], seam[1], corners[2], corners[3]]) });
          placed = true;
          break;
        }
        if (placed) break;
      }
    }
    return lots;
  }

  function housesAt(lots, density, part = 'corners') {
    return lots.filter(lot => lot.rank < density / 100).map(lot => lot[part]);
  }

  function fillRings(cells, step, rings, kind) {
    const n = Math.sqrt(cells.length);
    const rows = Array.from({ length: n }, () => []);
    for (const ring of rings) {
      for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
        const y0 = ring[j + 1] / step, y1 = ring[i + 1] / step;
        for (let y = Math.ceil(Math.min(y0, y1)); y < Math.max(y0, y1); y++) {
          rows[y].push((ring[j] + (ring[i] - ring[j]) * (y - y0) / (y1 - y0)) / step);
        }
      }
    }
    for (let y = 0; y < n; y++) {
      const xs = rows[y].sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i += 2) {
        cells.fill(kind, y * n + Math.ceil(xs[i]), y * n + Math.ceil(xs[i + 1]));
      }
    }
  }

  // Восстанавливаем клетки по утверждённым контурам, включая отверстия в
  // кварталах. Размер сетки ограничен размером локального редактора.
  function editGrid(plan, site) {
    const { n, land } = site, step = plan.extent / (n - 1);
    const cells = new Uint8Array(n * n);
    fillRings(cells, step, plan.footprint, STREET);
    fillRings(cells, step, plan.square, SQUARE);
    fillRings(cells, step, plan.blocks, BLOCK);
    for (let i = 0; i < cells.length; i++) if (!land[i]) cells[i] = 0;
    cityWalls.reserve(cells, plan.walls, step);
    return { cells, step };
  }

  function streetLots(plan, grid, seed) {
    const scale = grid.step / 2;
    const blocks = plan.blocks.map(ring => ring.map(v => v / scale));
    const district=plan.town && quarters.index(plan.town);
    const wards=district && {profile:(x,y)=>quarters.profiles[district(x*grid.step,y*grid.step)] || quarters.profiles.homes};
    const hall=plan.hall?.map(ring=>ring.map(v=>v/scale));
    return houseLots(grid.cells, seed, blocks, [], wards, hall).map(lot => ({
      house: lot.corners.map(v => v * scale), yard: lot.yard.map(v => v * scale)
    }));
  }

  function fitsBlock(ring, grid) {
    if (ring.length !== 8) return false;
    const corners = [0, 2, 4, 6].map(i => [ring[i] / grid.step, ring[i + 1] / grid.step]);
    return fitHouse(plotShape(corners), grid.cells);
  }

  // Зал рынка стоит у края площади. Длинный фасад следует её оси, середина
  // площади остаётся свободной. На тесном мысу ищем место меньшего размера.
  function marketHall(cells) {
    const n = Math.sqrt(cells.length), m = (n - 1) / 2;
    let xx = 0, yy = 0, xy = 0;
    for (let k = 0; k < cells.length; k++) {
      if (cells[k] !== SQUARE) continue;
      const x = k % n - m, y = Math.floor(k / n) - m;
      xx += x * x; yy += y * y; xy += x * y;
    }
    const major = Math.atan2(2 * xy, xx - yy) / 2;
    for (const [width, angle] of [[14, major], [12, major - 0.24], [12, major + 0.24], [11, major]]) {
      const cs = Math.cos(angle), sn = Math.sin(angle);
      for (const side of [-1, 1]) {
        for (const offset of [8, 6.5, 5, 4.25]) {
          for (const along of [0, -3, 3]) {
            const corners = [[-width / 2, 3], [width / 2, 3], [width / 2, -3], [-width / 2, -3]]
              .map(([u, v]) => [m + cs * (along + u) - sn * (side * offset + v),
                m + sn * (along + u) + cs * (side * offset + v)]);
            if (fitHouse(plotShape(corners), cells, SQUARE)) return [corners.flat().map(v => Math.round(v * 2000) / 1000)];
          }
        }
      }
    }
    return [];
  }

  // Каждый размер достраивает предыдущий. Координаты в файле отсчитываются
  // от угла участка, поэтому положение старых вершин сдвигается на отступ.
  function buildDistricts(site, form, seed, rotation = 0, character = 'auto') {
    let previous = null;
    for (const n of [101, 201, 401, 801]) {
      if (n > site.n) break;
      const pad = (site.n - n) / 2;
      const crop = source => {
        const dest = new source.constructor(n * n);
        for (let y = 0; y < n; y++) {
          const k = (y + pad) * site.n + pad;
          dest.set(source.subarray(k, k + n), y * n);
        }
        return dest;
      };
      const stage = pad ? { n, centerIndex: (n * n - 1) / 2, land: crop(site.land),
        water: site.water && crop(site.water), height: crop(site.height) } : site;
      const cells = generate(stage, form, seed, rotation);
      let retained = [], hall, bridge, objects = [], tip, bankGrowth;
      const fixed = new Uint8Array(cells.length);
      if (previous) {
        const gap = (n - previous.n) / 2;
        const shift = ring => ring.map(v => v + 2 * gap);
        for (let y = 0; y < previous.n; y++) {
          for (let x = 0; x < previous.n; x++) {
            const kind = previous.cells[y * previous.n + x];
            if (kind) {
              const k = (y + gap) * n + x + gap;
              fixed[k] = cells[k] = kind;
            }
          }
        }
        retained = previous.allLots.map(lot => ({ rank: lot.rank, corners: shift(lot.corners), yard: shift(lot.yard) }));
        hall = previous.plan.hall.map(shift);
        objects = previous.plan.objects.map(obj => ({ kind: obj.kind, ring: shift(obj.ring) }));
        if (previous.plan.bridge) {
          bridge = { kind: previous.plan.bridge.kind, ring: shift(previous.plan.bridge.ring) };
          tip = (Math.floor(previous.tip / previous.n) + gap) * n + previous.tip % previous.n + gap;
          bankGrowth = previous.bankGrowth;
        }
      }
      const inherited = retained.length;
      if (!bridge && stage.water?.includes(2)) {
        const crossing = details.crossing(stage, cells, fixed, connected(cells, STREET), form, seed, objects);
        if (crossing) { bridge = crossing.bridge; tip = crossing.tip; retained.push(...crossing.lots); }
      }
      if (bridge && n >= 201) bankGrowth = riverbank.grow(stage, cells, tip, mixSeed(seed), form, bridge, bankGrowth);
      if (previous) joinStreets(cells, fixed, bridge);
      if (!objects.some(o => o.kind === 'pier') && stage.water?.some(Boolean)) {
        const pier = details.pier(stage, cells, fixed, bridge, seed);
        if (pier) objects.push(pier);
      }
      // На промежуточных шагах нужны только кварталы. Внешний контур
      // и мостовые берём из окончательной сетки.
      const plan = 2*n-1>site.n ? geometry(cells) : {blocks:contours(cells,v=>v===BLOCK)};
      plan.character = details.cityCharacter(character, form, objects.some(o => o.kind === 'pier'), seed);
      if (previous?.plan.walls) {
        const walls = cityWalls.openStreets(cityWalls.shift(previous.plan.walls, n - previous.n), cells, n);
        if (walls) plan.walls = walls;
        plan.character = 'fortified';
      } else if (!previous && plan.character === 'fortified') {
        const walls = cityWalls.build(stage, cells, connected, contours, frontageVertices, bridge, objects.find(o => o.kind === 'pier'));
        if (walls) plan.walls = walls;
      }
      const buildable = plan.walls ? cells.slice() : cells;
      cityWalls.reserve(buildable, plan.walls, 2);
      plan.hall = hall?.length ? hall : marketHall(buildable);
      const wards = quarters.grow(stage, cells, seed, plan.character, objects.find(o => o.kind === 'pier'), tip,
        bankGrowth?.squarePoint, previous?.wards);
      const allLots = houseLots(buildable, seed, plan.blocks, retained, wards, plan.hall);
      const reserved = details.placeObjects(objects, allLots, retained.length, form, stage, seed,
        plan.character, bankGrowth?.squarePoint, wards, quarters.landmarks);
      // Объекты младшего города занимают те же участки при расширении.
      for (let i = 0; i < inherited; i++) if (previous.reserved.has(i)) reserved.add(i);
      plan.objects = objects;
      if (bridge) plan.bridge = bridge;
      previous = { n, cells, plan, lots: allLots.filter((_, i) => !reserved.has(i)), allLots, reserved, tip, bankGrowth, wards };
    }
    if (!previous) return null;
    const { n, cells, plan, lots } = previous;
    plan.town = quarters.serialize(previous.wards, seed, contours);
    return { n, cells, plan, lots };
  }

  const readCities = raw => window.AF.CityData.readCities(raw);

  function contains(city, point) {
    const u = (point.x - city.x) / city.size + 0.5, v = (point.y - city.y) / city.size + 0.5;
    if (u < 0 || u > 1 || v < 0 || v > 1) return false;
    const x = u * city.plan.extent, y = v * city.plan.extent;
    let inside = false;
    for (const ring of city.plan.footprint) {
      for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
        const y0 = ring[j + 1], y1 = ring[i + 1];
        if ((y0 > y) !== (y1 > y) && x < ring[j] + (ring[i] - ring[j]) * (y - y0) / (y1 - y0)) inside = !inside;
      }
    }
    if (inside || details.hitWaterwork(city.plan, x, y)) return true;
    const test = ring => {
      let found = false;
      for (let i=0,j=ring.length-2;i<ring.length;j=i,i+=2)
        if ((ring[i+1]>y)!==(ring[j+1]>y) && x<ring[j]+(ring[i]-ring[j])*(y-ring[j+1])/(ring[i+1]-ring[j+1])) found=!found;
      return found;
    };
    return (city.plan.houses || []).some(test) || (city.plan.yards || []).some(test) ||
      (city.plan.hall || []).some(test) || (city.plan.objects || []).some(o => test(o.ring)) ||
      [...(city.plan.walls?.runs || []),...(city.plan.walls?.gates || [])].some(line=>{
        for(let i=2;i<line.length;i+=2){
          const ax=line[i-2],ay=line[i-1],dx=line[i]-ax,dy=line[i+1]-ay;
          const t=clamp(((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy || 1),0,1);
          if(Math.hypot(x-ax-t*dx,y-ay-t*dy)<=2)return true;
        }
        return false;
      });
  }

  const pathCache = new WeakMap();
  function pathFor(rings, key = rings) {
    let path = pathCache.get(key);
    if (path) return path;
    path = new Path2D();
    for (const ring of rings) {
      path.moveTo(ring[0], ring[1]);
      for (let i = 2; i < ring.length; i += 2) path.lineTo(ring[i], ring[i + 1]);
      path.closePath();
    }
    pathCache.set(key, path);
    return path;
  }

  // Стороны квадрата параллельны фасаду. Межи скошенных участков остаются
  // прежними и по-прежнему участвуют в проверках строительства.
  const silhouettes = new WeakMap(), silhouetteGroups = new WeakMap();
  function houseSquare(ring) {
    if (silhouettes.has(ring)) return silhouettes.get(ring);
    const angle = Math.atan2(ring[3] - ring[1], ring[2] - ring[0]);
    const ux = Math.cos(angle), uy = Math.sin(angle);
    let x = 0, y = 0;
    for (let i = 0; i < ring.length; i += 2) { x += ring[i]; y += ring[i + 1]; }
    x /= ring.length / 2; y /= ring.length / 2;
    let half = Infinity;
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const nx = ring[j + 1] - ring[i + 1], ny = ring[i] - ring[j];
      const span = Math.abs(nx * ux + ny * uy) + Math.abs(ny * ux - nx * uy);
      if (span) half = Math.min(half, Math.abs(nx * (x - ring[j]) + ny * (y - ring[j + 1])) / span);
    }
    if (!Number.isFinite(half)) half = 0;
    const square = [[-1,-1], [1,-1], [1,1], [-1,1]].flatMap(([a, b]) =>
      [x + half * (a * ux - b * uy), y + half * (a * uy + b * ux)]);
    silhouettes.set(ring, square);
    return square;
  }

  // Слегка скругляем ступени городской сетки только при рисовании.
  const groundPaths = new WeakMap();
  function groundPath(rings,key=rings) {
    let path = groundPaths.get(key);
    if (path) return path;
    path = new Path2D();
    for (const original of rings) {
      const reduced = frontageVertices(original, 0.45);
      const ring = reduced.length >= 3 ? reduced.flat().map(v => v * 2) : original;
      const count = ring.length;
      for (let i = 0; i < count; i += 2) {
        const prev = (i + count - 2) % count, next = (i + 2) % count;
        const x = ring[i], y = ring[i + 1];
        const ax = ring[prev] - x, ay = ring[prev + 1] - y;
        const bx = ring[next] - x, by = ring[next + 1] - y;
        const a = Math.min(0.48, 1.4 / (Math.hypot(ax, ay) || 1));
        const b = Math.min(0.48, 1.4 / (Math.hypot(bx, by) || 1));
        if (!i) path.moveTo(x + ax * a, y + ay * a);
        else path.lineTo(x + ax * a, y + ay * a);
        path.quadraticCurveTo(x, y, x + bx * b, y + by * b);
      }
      path.closePath();
    }
    groundPaths.set(key, path);
    return path;
  }

  const groundBounds=new WeakMap();
  // Не сглаживаем тысячи дворов за экраном. Внешний контур и отверстия
  // отбираем по пересечению прямоугольников, даже если все вершины снаружи.
  function visibleGround(c,m,extent) {
    if (m.b || m.c || m.a<=0 || m.d<=0 ||
        m.a*extent<c.canvas.width*1.25 && m.d*extent<c.canvas.height*1.25) return groundPath;
    const x0=-m.e/m.a-5, x1=(c.canvas.width-m.e)/m.a+5;
    const y0=-m.f/m.d-5, y1=(c.canvas.height-m.f)/m.d+5;
    return rings=>{
      const path=new Path2D();
      for (const ring of rings) {
        let box=groundBounds.get(ring);
        if (!box) {
          let l=Infinity,t=Infinity,r=-Infinity,b=-Infinity;
          for (let i=0;i<ring.length;i+=2) {
            l=Math.min(l,ring[i]); t=Math.min(t,ring[i+1]);
            r=Math.max(r,ring[i]); b=Math.max(b,ring[i+1]);
          }
          box={l,t,r,b};
          groundBounds.set(ring,box);
        }
        if (box.l<=x1 && box.r>=x0 && box.t<=y1 && box.b>=y0)
          path.addPath(groundPath([ring],ring));
      }
      return path;
    };
  }

  const groundPatterns = new Map();
  function surfacePattern(ctx, kind) {
    if (groundPatterns.has(kind)) return groundPatterns.get(kind);
    const tile = new OffscreenCanvas(96, 96), g = tile.getContext('2d');
    let seed = 971;
    const random = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
    if (kind === 'stone') {
      // Плиты перевязаны в полкамня, включая стык повторов.
      for (let row = 0; row < 8; row++) {
        for (let col = 0; col < 4; col++) {
          const x = col * 24 + (row % 2) * 12, y = row * 12;
          const shade = random();
          for (const dx of [0, -96]) {
            g.fillStyle = shade < 0.5 ? 'rgba(254,244,217,.22)' : 'rgba(122,104,80,.08)';
            g.fillRect(x + dx + 1, y + 1, 22, 10);
            g.fillStyle = 'rgba(98,85,70,.27)';
            g.fillRect(x + dx, y, 24, 1.5); g.fillRect(x + dx, y, 1.5, 12);
          }
        }
      }
    } else {
      for (let i = 0; i < 250; i++) {
        g.fillStyle = random() < 0.5 ? 'rgba(255,243,202,.16)' : 'rgba(79,70,45,.095)';
        g.fillRect(random() * 96, random() * 96, 1 + random() * 3, 1 + random() * 1.5);
      }
    }
    const pattern = ctx.createPattern(tile, 'repeat');
    pattern.setTransform(new DOMMatrix().scale(0.14));
    groundPatterns.set(kind, pattern);
    return pattern;
  }

  // Небольшой набор общих образцов. В кадре остаётся одна отрисовка
  // изображения на крышу, независимо от числа черепиц.
  const roofTiles = new Map();
  const roofColours = [
    ['#6b6560', '#454548'], ['#637070', '#424c50'],
    ['#80695c', '#514940'], ['#ab7659', '#80513e']
  ];
  function roofTile(material, lightFirst) {
    const key = 2 * material + Number(lightFirst);
    if (roofTiles.has(key)) return roofTiles.get(key);
    const width = material === 3 ? 192 : 96, height = 96;
    const tile = new OffscreenCanvas(width, height), g = tile.getContext('2d');
    g.fillStyle = '#373736'; g.fillRect(0, 0, width, height);
    const [light, shade] = roofColours[material];
    for (let half = 0; half < 2; half++) {
      g.save();
      if (half) { g.translate(0, height); g.scale(1, -1); }
      g.fillStyle = (half === 0) === lightFirst ? light : shade;
      g.fillRect(2, 2, width - 4, 46);
      for (let row = 0; row < 5; row++) {
        const y = 3 + row * 9;
        for (let col = -1; col < width / 13; col++) {
          const x = 2 + col * 13 + (row % 2) * 6.5;
          const from = Math.max(x, 2), to = Math.min(x + 13, width - 2);
          if (to <= from) continue;
          const v = Math.abs((row * 37 + col * 13 + half * 23) % 11);
          g.fillStyle = 'rgba(245,224,197,' + (0.016 * v) + ')';
          g.fillRect(from, y, to - from, 7);
          g.fillStyle = 'rgba(32,30,28,.33)';
          g.fillRect(from, y, to - from, 1.5);
          if (x >= 2) g.fillRect(x, y + 1, 1.2, 7);
        }
      }
      const slope = g.createLinearGradient(0, 2, 0, 48);
      slope.addColorStop(0, 'rgba(27,24,22,.20)');
      slope.addColorStop(1, 'rgba(246,229,197,.09)');
      g.fillStyle = slope;
      g.fillRect(2, 2, width - 4, 46);
      g.restore();
    }
    // Вальмы на части домов и на рыночном зале сходятся к концам конька.
    const hip = material >= 2 ? 23 : 0;
    if (hip) {
      for (let end = 0; end < 2; end++) {
        g.save();
        if (end) { g.translate(width, 0); g.scale(-1, 1); }
        g.beginPath(); g.moveTo(2, 2); g.lineTo(hip, 48); g.lineTo(2, 94); g.closePath();
        g.clip();
        g.fillStyle = end ? shade : light; g.fillRect(0, 0, hip, height);
        g.fillStyle = 'rgba(35,28,25,.30)';
        for (let x = 5; x < hip; x += 5) {
          g.fillRect(x, 0, 1, height);
          for (let y = x % 9; y < height; y += 12) g.fillRect(x, y, 5, 1);
        }
        g.restore();
      }
    }
    g.fillStyle = '#393635'; g.fillRect(1 + hip, 46, width - 2 - 2 * hip, 4);
    g.fillStyle = material === 3 ? '#c19575' : '#9a8d7e';
    g.fillRect(2 + hip, 46, width - 4 - 2 * hip, 2);
    if (material === 0 || material === 2) {
      g.fillStyle = 'rgba(34,29,27,.35)'; g.fillRect(65, 23, 9, 12);
      g.fillStyle = '#a18c78'; g.fillRect(62, 20, 9, 10);
      g.fillStyle = '#4d433c'; g.fillRect(64, 22, 5, 6);
    }
    roofTiles.set(key, tile);
    return tile;
  }

  function paintRoof(ctx, ring, pixels, hall = false) {
    const [x, y, bx, by, , , dx, dy] = ring;
    const ux = bx - x, uy = by - y, vx = dx - x, vy = dy - y;
    const side = Math.min(Math.hypot(ux, uy), Math.hypot(vx, vy));
    if (!side) return;
    if (side * pixels < 5) {
      ctx.fillStyle = hall ? '#99674f' : '#4b4038';
      ctx.fill(pathFor([ring], ring));
      return;
    }
    const material = hall ? 3 : Math.abs(Math.round(ux * 19 + uy * 37)) % 3;
    const tile = roofTile(material, vx + vy >= 0);
    ctx.save();
    ctx.translate(side * 0.08, side * 0.12);
    ctx.fillStyle = 'rgba(61,49,38,.31)';
    ctx.fill(pathFor([ring], ring));
    ctx.restore();
    ctx.save();
    ctx.transform(ux, uy, vx, vy, x, y);
    ctx.drawImage(tile, 0, 0, 1, 1);
    ctx.restore();
  }

  function drawHouseAsset(ctx, ring, img) {
    const [ax, ay, bx, by] = ring;
    const angle = Math.atan2(by - ay, bx - ax), cos = Math.cos(angle), sin = Math.sin(angle);
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
    for (let i = 0; i < ring.length; i += 2) {
      const dx = ring[i] - ax, dy = ring[i + 1] - ay;
      const u = dx * cos + dy * sin, v = dy * cos - dx * sin;
      left = Math.min(left, u); right = Math.max(right, u);
      top = Math.min(top, v); bottom = Math.max(bottom, v);
    }
    const scale = Math.min((right - left) / img.width, (bottom - top) / img.height);
    const w = img.width * scale, h = img.height * scale;
    ctx.save();
    ctx.clip(pathFor([ring], ring));
    ctx.translate(ax, ay); ctx.rotate(angle);
    ctx.drawImage(img, (left + right - w) / 2, (top + bottom - h) / 2, w, h);
    ctx.restore();
  }

  // При отсечении одного и того же векторного контура границей полосы
  // Canvas меняет покрытие субпикселей. В PNG (1:1) берём целый отпечаток
  // города и копируем целые пиксели. Кэш ограничен последними 16 городами.
  const prints = new WeakMap(), printOrder = [];
  function drawPlan(ctx, plan, x, y, size, selectionWidth = 0, imageFor) {
    const m = ctx.getTransform();
    if (size <= 256 && size / plan.extent < .4 && !selectionWidth &&
        m.a === 1 && m.d === 1 && !m.b && !m.c && Number.isInteger(m.e) && Number.isInteger(m.f)) {
      const left = Math.floor(x - size / 2) - 3, top = Math.floor(y - size / 2) - 3;
      const dx = x - left, dy = y - top, side = Math.ceil(size) + 7;
      let item = prints.get(plan);
      if (!item || item.dx !== dx || item.dy !== dy || item.size !== size ||
          item.houses !== plan.houses || item.material !== plan.walls?.material) {
        const canvas = new OffscreenCanvas(side, side);
        paintPlan(canvas.getContext('2d', {willReadFrequently:true}), plan, dx, dy, size, 0, imageFor);
        item = { canvas, dx, dy, size, houses:plan.houses, material:plan.walls?.material };
      }
      if (!plan.houseAssets) {
        if (!prints.has(plan)) printOrder.push(new WeakRef(plan));
        if (printOrder.length > 16) prints.delete(printOrder.shift().deref());
        prints.set(plan,item);
      }
      ctx.drawImage(item.canvas, left, top);
      return;
    }
    paintPlan(ctx, plan, x, y, size, selectionWidth, imageFor);
  }

  function paintPlan(ctx, plan, x, y, size, selectionWidth, imageFor) {
    ctx.save();
    ctx.translate(x - size / 2, y - size / 2);
    ctx.scale(size / plan.extent, size / plan.extent);
    const transform = ctx.getTransform(), pixels = Math.hypot(transform.a, transform.b);
    const ground = plan.town ? visibleGround(ctx,transform,plan.extent) : groundPath;
    const footprint = ground(plan.footprint), blocks = ground(plan.blocks), plaza = ground(plan.square);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'medium';
    if (plan.town) {
      globalThis.AF.CityScene.draw(ctx,plan,pixels,{footprint,blocks,plaza,groundPath:ground,pathFor},imageFor,drawHouseAsset);
    } else paintLegacy(ctx,plan,pixels,footprint,blocks,plaza,imageFor);
    if (plan.town) globalThis.AF.CityLandmarks.crossings(ctx,plan,pixels);
    else {
      cityWalls.draw(ctx, plan.walls, pixels);
      details.draw(ctx, plan);
    }
    if (selectionWidth > 0) {
      ctx.strokeStyle = '#ffcd64';
      ctx.lineWidth = selectionWidth * plan.extent / size;
      ctx.stroke(footprint);
      if (!plan.footprint.length) {
        ctx.stroke(pathFor(plan.houses || []));
        for (const obj of plan.objects || []) ctx.stroke(pathFor([obj.ring], obj));
      }
    }
    ctx.restore();
  }

  function paintLegacy(ctx,plan,pixels,footprint,blocks,plaza,imageFor) {
    ctx.save();
    ctx.clip(footprint, 'evenodd');
    ctx.fillStyle = '#d8c6a4';
    ctx.fill(footprint, 'evenodd');
    if (pixels >= 1) {
      ctx.fillStyle = surfacePattern(ctx, 'earth');
      ctx.fill(footprint, 'evenodd');
    }
    ctx.fillStyle = pixels < 1 ? '#f9ebd1' : '#e4d8bf';
    ctx.fill(plaza, 'evenodd');
    if (pixels >= 1) {
      ctx.fillStyle = surfacePattern(ctx, 'stone');
      ctx.fill(plaza, 'evenodd');
    }
    ctx.fillStyle = '#b7b397';
    ctx.fill(blocks, 'evenodd');
    if (pixels >= 1) {
      ctx.fillStyle = surfacePattern(ctx, 'earth');
      ctx.fill(blocks, 'evenodd');
    }
    ctx.strokeStyle = '#a79a7d';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 0.85;
    ctx.stroke(blocks);
    ctx.strokeStyle = '#998b70';
    ctx.lineWidth = 1.3;
    ctx.stroke(footprint);
    ctx.restore();
    if (plan.houses?.length) {
      ctx.fillStyle = '#4b4038';
      if (pixels < 0.42 && (!plan.houseAssets || !imageFor)) {
        let squares = silhouetteGroups.get(plan.houses);
        if (!squares) { squares = plan.houses.map(houseSquare); silhouetteGroups.set(plan.houses, squares); }
        ctx.fill(pathFor(squares));
      } else {
        for (let i = 0; i < plan.houses.length; i++) {
          const ring = plan.houses[i], rel = plan.houseAssets?.[i], img = rel && imageFor?.(rel);
          if (img?.overlay) continue;
          if (img?.width && img.height) drawHouseAsset(ctx, ring, img);
          else paintRoof(ctx, houseSquare(ring), pixels);
        }
      }
    }
    for (const hall of plan.hall || []) paintRoof(ctx, hall, pixels, true);
  }

  function drawTerrain(canvas, site, plan) {
    if (plan?.town) {
      globalThis.AF.CityScene.landscape(canvas,site,plan.extent,contours,groundPath);
      return;
    }
    const { n: N, centerIndex: CENTER } = site;
    if (canvas.width !== N) canvas.width = canvas.height = N;
    const ctx = canvas.getContext('2d');
    const image = ctx.createImageData(N, N);
    for (let k = 0; k < site.land.length; k++) {
      let rgb;
      if (!site.land[k]) rgb = [139, 179, 184];
      else {
        const shade = clamp((site.height[k] - site.height[CENTER]) * 0.65, -22, 22);
        rgb = [214 - shade, 210 - shade, 187 - shade];
      }
      const p = k * 4;
      image.data[p] = rgb[0]; image.data[p + 1] = rgb[1]; image.data[p + 2] = rgb[2]; image.data[p + 3] = 255;
    }
    ctx.putImageData(image, 0, 0);
  }

  function draw(canvas, site, plan) {
    if (screen) return screen.preview(canvas,site,plan);
    drawTerrain(canvas, site);
    drawPlan(canvas.getContext('2d'), plan, site.n / 2, site.n / 2, site.n - 1);
  }

  const screen = typeof window !== 'undefined' && window.AF.CityScreen;
  const api = { drawView:screen?.draw, whenReady:screen?.whenReady, outline:groundPath, sampleSite, generate, buildDistricts, geometry, houseLots, housesAt, readCities, contains,
    draw, drawTerrain, drawPlan, drawHouseAsset, fillRings, editGrid, streetLots, fitsBlock, houseSquare, paintRoof };
  (typeof window !== 'undefined' ? window : self).AF.CityPreview = api;
})();
