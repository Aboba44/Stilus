'use strict';

// Рост от последнего перекрёстка на дальнем берегу. Координаты в клетках.
(() => {
  const BLOCK = 1, STREET = 2, SQUARE = 3;

  function grow(site, cells, tip, seed, form, bridge, previous) {
    const { n, land, height } = site;
    const x0 = tip % n, y0 = Math.floor(tip / n), ground = height[tip];
    const r = bridge.ring;
    const direction = Math.atan2(r[5] - r[3], r[4] - r[2]);
    const sign = seed & 1 ? 1 : -1;
    const at = (x, y) => {
      const i = Math.round(x), j = Math.round(y);
      return i >= 3 && j >= 3 && i < n - 3 && j < n - 3 ? j * n + i : -1;
    };
    const usable = k => k >= 0 && land[k] && Math.abs(height[k] - ground) <= 16;
    const length = (n === 201 ? 38 : n === 401 ? 85 : 180) + seed % 9;
    const breadth = (n === 201 ? 21 : n === 401 ? 44 : 94) + (seed >>> 4) % 7;
    // Сравниваем коридоры для главной улицы по глубине и ширине ровной суши.
    // При следующем расширении уже выбранная ось остаётся на месте.
    let angle = previous?.angle;
    if (angle === undefined) {
      let best = -Infinity;
      for (const turn of [0, .34, -.34, .72, -.72, 1.11, -1.11, 1.53, -1.53]) {
        const a = direction + sign * (turn + (form === 'grid' ? 0 : ((seed >>> 10) % 13 - 6) * .025));
        const cs = Math.cos(a), sn = Math.sin(a);
        let score = -Math.abs(turn) * 2;
        for (let u = 3; u <= 39; u += 3) {
          const k = at(x0 + cs * u, y0 + sn * u);
          if (!usable(k) || cells[k] === BLOCK) break;
          score += 3 - Math.abs(height[k] - ground) * .13;
          for (const v of [-10, 10]) if (usable(at(x0 + cs * u - sn * v, y0 + sn * u + cs * v))) score++;
        }
        if (score > best) { best = score; angle = a; }
      }
    }
    const cs = Math.cos(angle), sn = Math.sin(angle);
    const index = (u, v) => at(x0 + u * cs - v * sn, y0 + u * sn + v * cs);
    const bend = form === 'grid' ? 0 : sign * (2 + (seed >>> 8) % 4);
    const spine = u => bend * Math.sin(u / 17);
    const first = 12 + (seed >>> 5) % 6, spacing = 19 + (seed >>> 12) % 7;
    const lanes = 14 + (seed >>> 17) % 6;
    let plaza = previous?.plaza;
    // Для площади нужны ровная площадка с запасом под фасады и подход с улицы.
    if (!plaza && seed % 2 === 1) {
      for (const u of [first, first + spacing, first + 2 * spacing]) {
        if (u + 9 > length) continue;
        const v = spine(u), level = height[index(u, v)];
        let fits = true;
        for (let du = -9; du <= 9 && fits; du++) for (let dv = -9; dv <= 9; dv++) {
          const k = index(u + du, v + dv);
          if (!usable(k) || cells[k] || Math.abs(height[k] - level) > 6) { fits = false; break; }
        }
        if (fits) { plaza = { u, v }; break; }
      }
    }

    const width = plaza ? breadth * 1.18 : breadth;
    const reach = Math.ceil(Math.hypot(length, width)) + 4;
    const candidate = new Uint8Array(cells.length);
    const half = bridge.kind === 'foot' ? 1.15 : 1.7;
    const nearLine = (value, interval) => Math.abs(value - interval * Math.round(value / interval));
    for (let y = Math.max(3, y0 - reach); y <= Math.min(n - 4, y0 + reach); y++) {
      for (let x = Math.max(3, x0 - reach); x <= Math.min(n - 4, x0 + reach); x++) {
        const k = y * n + x;
        const u = (x - x0) * cs + (y - y0) * sn, v = (y - y0) * cs - (x - x0) * sn;
        const cross = v - spine(u);
        const edge = 1 + .065 * Math.sin(u / 6 + (seed % 11)) + .04 * Math.cos(v / 9);
        if (!usable(k) || u < -6 || ((u - .45 * length) / (.55 * length)) ** 2 +
            (cross / width) ** 2 > edge) continue;
        if (cells[k]) { candidate[k] = cells[k]; continue; }
        const branch = u - first - (form === 'grid' ? 0 : .15 * cross + 1.3 * Math.sin(cross / 8));
        const diagonal = plaza && form !== 'grid' && u >= plaza.u && u <= plaza.u + spacing &&
          Math.abs(v - plaza.v - sign * (u - plaza.u) * lanes / spacing) <= 1.35;
        const street = diagonal || Math.abs(cross) <= half || nearLine(branch, spacing) <= 1.35 ||
          (u >= first - 2 && nearLine(cross, lanes) <= 1.25);
        const square = plaza && Math.abs(u - plaza.u) <= 6 && Math.abs(v - plaza.v) <= 7;
        candidate[k] = square ? SQUARE : street ? STREET : BLOCK;
      }
    }
    // Сначала доказываем непрерывность улиц от моста. Затем заполняем только
    // кварталы, доступные с этих улиц. Залив внутри окна не создаёт остров домов.
    const distance = new Uint8Array(cells.length), queue = new Int32Array(cells.length);
    queue[0] = tip; distance[tip] = 1;
    let tail = 1;
    for (let head = 0; head < tail; head++) {
      const k = queue[head];
      for (const j of [k - 1, k + 1, k - n, k + n]) {
        if (distance[j] || candidate[j] < STREET || Math.abs(height[k] - height[j]) > 3) continue;
        distance[j] = 1; queue[tail++] = j;
      }
    }
    const reachedPlaza = plaza && distance[index(plaza.u, plaza.v)];
    for (let head = 0; head < tail; head++) {
      const k = queue[head];
      if (!cells[k] && candidate[k]) cells[k] = candidate[k] === SQUARE && !reachedPlaza ? STREET : candidate[k];
      if (distance[k] >= 10) continue;
      for (const j of [k - 1, k + 1, k - n, k + n]) {
        if (distance[j] || candidate[j] !== BLOCK || Math.abs(height[k] - height[j]) > 3) continue;
        distance[j] = distance[k] + 1; queue[tail++] = j;
      }
    }
    const squarePoint = reachedPlaza ? [2 * (x0 + cs * plaza.u - sn * plaza.v), 2 * (y0 + sn * plaza.u + cs * plaza.v)] : null;
    return { angle, plaza: reachedPlaza ? plaza : previous?.plaza, squarePoint };
  }
  (typeof window !== 'undefined' ? window : self).AF.CityRiverbank = { grow };
})();
