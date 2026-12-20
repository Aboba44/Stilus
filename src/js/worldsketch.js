/**
 * Мир из наброска. Берег смещается в полосе вокруг исходной кромки,
 * а локальная проверка связности сохраняет заливы, протоки и острова.
 */
(() => {
  const AF = (window.AF = window.AF || {});

  /** Кольцо соседей по часовой стрелке, начиная с верхнего. */
  function neighborBits(mask, i, w, h, x, y) {
    const north = y > 0;
    const south = y + 1 < h;
    const west = x > 0;
    const east = x + 1 < w;
    let bits = 0;
    if (north && mask[i - w] >= 128) bits |= 1;
    if (north && east && mask[i - w + 1] >= 128) bits |= 2;
    if (east && mask[i + 1] >= 128) bits |= 4;
    if (south && east && mask[i + w + 1] >= 128) bits |= 8;
    if (south && mask[i + w] >= 128) bits |= 16;
    if (south && west && mask[i + w - 1] >= 128) bits |= 32;
    if (west && mask[i - 1] >= 128) bits |= 64;
    if (north && west && mask[i - w - 1] >= 128) bits |= 128;
    return bits;
  }

  // При связности по четырём сторонам центральный пиксель может соединить
  // только цепочки, содержащие хотя бы одного из четырёх прямых соседей.
  function attachedRuns(bits) {
    if (bits === 255) return 1;
    let runs = 0;
    for (let k = 0; k < 8; k++) {
      if (!(bits & (1 << k)) || (bits & (1 << ((k + 7) & 7)))) continue;
      if ((k & 1) === 0 || (bits & (1 << ((k + 1) & 7)))) runs++;
    }
    return runs;
  }

  const simple = Uint8Array.from({ length: 256 }, (_, bits) =>
    attachedRuns(bits) === 1 && attachedRuns(bits ^ 255) === 1 ? 1 : 0
  );

  function maxShift(w, h, strength) {
    const amount = Math.max(0, Math.min(1, Number(strength) || 0));
    return Math.round(Math.min(2048, Math.min(w, h) * 0.18) * amount ** 1.65);
  }

  // На коротких отрезках воды между двумя берегами сохраняем исходный
  // просвет. Одной связности мало: она допускает пролив шириной в пиксель.
  function protectPassages(mask, changes, lines, length, startStep, step, maxWidth) {
    for (let line = 0; line < lines; line++) {
      const start = line * startStep;
      let waterStart = 0;
      for (let p = 0; p < length; p++) {
        if (mask[start + p * step] < 128) continue;
        const width = p - waterStart;
        if (waterStart > 0 && width > 0 && width < 3 * maxWidth) {
          // У входа защита плавно сходит на нет, чтобы не получить
          // искусственную ступень там, где пролив снова становится широким.
          const keep = Math.min(width, Math.ceil((3 * maxWidth - width) / 2));
          const first = waterStart + Math.floor((width - keep) / 2);
          for (let q = first; q < first + keep; q++) changes[start + q * step] = 0;
        }
        waterStart = p + 1;
      }
    }
  }

  function refine({ mask, w, h, seed, strength = 0.5 }) {
    if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1 || mask.length !== w * h) {
      throw new RangeError('Недопустимый размер маски наброска');
    }
    const out = new Uint8Array(mask);
    const radius = maxShift(w, h, strength);
    const limit = radius * 3;
    if (!limit || w < 3 || h < 3) return out;
    const Distance = limit < 255 ? Uint8Array : Uint16Array;
    const distance = new Distance(mask.length).fill(limit + 1);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const land = mask[i] >= 128;
        if ((x > 0 && (mask[i - 1] >= 128) !== land) ||
            (y > 0 && (mask[i - w] >= 128) !== land) ||
            (x + 1 < w && (mask[i + 1] >= 128) !== land) ||
            (y + 1 < h && (mask[i + w] >= 128) !== land)) {
          distance[i] = 0;
          continue;
        }
        let d = limit + 1;
        if (x > 0) d = Math.min(d, distance[i - 1] + 3);
        if (y > 0) {
          d = Math.min(d, distance[i - w] + 3);
          if (x > 0) d = Math.min(d, distance[i - w - 1] + 5);
          if (x + 1 < w) d = Math.min(d, distance[i - w + 1] + 5);
        }
        distance[i] = d;
      }
    }
    for (let y = h - 1; y >= 0; y--) {
      for (let x = w - 1; x >= 0; x--) {
        const i = y * w + x;
        let d = distance[i];
        if (x + 1 < w) d = Math.min(d, distance[i + 1] + 3);
        if (y + 1 < h) {
          d = Math.min(d, distance[i + w] + 3);
          if (x > 0) d = Math.min(d, distance[i + w - 1] + 5);
          if (x + 1 < w) d = Math.min(d, distance[i + w + 1] + 5);
        }
        distance[i] = d;
      }
    }

    const { fbm2 } = AF.noise;
    const shortSide = Math.min(w, h);
    const broadWave = Math.max(12, shortSide * 0.44);
    const fineWave = Math.max(7, shortSide * 0.085);
    // После расчёта расстояний тот же буфер отмечает желаемые изменения.
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const d = (distance[i] + 1.5) / 3;
        distance[i] = 0;
        // Оставляем пиксели у рамки на месте, включая выходы проливов.
        if (d > radius || x === 0 || x === w - 1 || y === 0 || y === h - 1) continue;
        const broad = fbm2(x / broadWave, y / broadWave, seed + 317) - 0.5;
        const fine = fbm2(x / fineWave, y / fineWave, seed) - 0.5;
        const noise = broad * 3.4 + fine * 0.7;
        const shift = Math.max(-1, Math.min(1, noise)) * radius;
        if (mask[i] >= 128 ? shift < -d : shift > d) distance[i] = 1;
      }
    }
    const passageWidth = Math.min(84, Math.max(3, Math.round(shortSide * 0.05)));
    protectPassages(mask, distance, h, w, w, 1, passageWidth);
    protectPassages(mask, distance, w, h, 1, w, passageWidth);

    // От кромки растут только изменения, которые сохраняют обе связности.
    // Чередование сторон позволяет и мысам, и бухтам расти в любом направлении.
    for (let pass = 0; pass < 6; pass++) {
      let changed = false;
      const n = out.length - 1;
      for (let k = 0; k <= n; k++) {
        const i = pass & 1 ? n - k : k;
        if (!distance[i]) continue;
        if (!simple[neighborBits(out, i, w, h, i % w, Math.floor(i / w))]) continue;
        out[i] = out[i] >= 128 ? 0 : 255;
        distance[i] = 0;
        changed = true;
      }
      if (!changed) break;
    }
    return out;
  }

  function suggestTectonics({ w, h, mask, seed, count = 12 }) {
    const { hash2 } = AF.noise;
    const target = Math.max(3, Math.min(32, Math.round(count) || 12));
    const step = Math.max(1, Math.ceil(Math.max(w, h) / 90));
    const samples = [];
    let landCount = 0;
    for (let gy = 0; gy < h; gy += step) {
      for (let gx = 0; gx < w; gx += step) {
        const x = Math.min(w - 1, gx + Math.floor(hash2(gx, gy, seed) * step));
        const y = Math.min(h - 1, gy + Math.floor(hash2(gx, gy, seed + 31) * step));
        const c = mask[y * w + x] >= 128 ? 1 : 0;
        landCount += c;
        samples.push({ x, y, c, d2: w * w + h * h, weight: 0.8 + 0.4 * hash2(gx, gy, seed + 61) });
      }
    }
    const plates = [];
    const oceanCount = samples.length - landCount;
    const maxLand = Math.min(landCount, oceanCount ? target - 1 : target);
    const minLand = Math.min(maxLand, Math.max(landCount ? 1 : 0, target - oceanCount));
    const desiredLand = Math.max(minLand, Math.min(maxLand, Math.round(target * landCount / samples.length)));
    let continental = 0;
    for (let k = 0; k < target && k < samples.length; k++) {
      const kind = continental < desiredLand && (k % 2 === 0 || k >= target - desiredLand + continental) ? 1 : 0;
      let best = null;
      let bestScore = -1;
      for (const p of samples) {
        if (p.d2 === 0 || p.c !== kind) continue;
        // Тип ядра по маске, положение по расстоянию от уже выбранных ядер.
        const score = p.d2 * p.weight;
        if (score <= bestScore) continue;
        best = p;
        bestScore = score;
      }
      if (!best) break;
      const { x, y, c } = best;
      const a = hash2(x, y, seed + 103) * Math.PI * 2;
      const speed = 0.35 + hash2(x, y, seed + 149) * 0.85;
      plates.push({ x, y, a, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, c });
      continental += c;
      for (const p of samples) p.d2 = Math.min(p.d2, (p.x - x) ** 2 + (p.y - y) ** 2);
    }
    const ocean = plates.filter((p) => p.c === 0);
    const hotspots = ocean.slice(0, Math.min(3, Math.ceil(ocean.length / 4))).map(({ x, y }) => ({
      x, y, strength: 0.6 + hash2(x, y, seed + 191) * 0.5
    }));
    return { plates, hotspots };
  }

  function build({ w, h, mask, seed, params, lakeMinShare, plates = null, hotspots = null }) {
    const tectonics = params.tectonics === 1 && plates?.length >= 3;
    const tectonicData = tectonics && AF.Tectonics.build({
      tectonicVersion: params.tectonicVersion,
      w, h, mask, seed, plates, hotspots, cell: AF.Hydro.pickCell(w, h)
    });
    const hydro = AF.Hydro.build({
      w, h, mask, seed, climate: params.climate, rivers: params.rivers, widthKm: params.widthKm,
      world: { w, h, seed, params, plates, hotspots },
      carveLakes: !tectonics, preserveSourceWater: true, lakeMinShare,
      tectonics, plates, hotspots, tectonicData
    });
    const heights = hydro.elevCoarse;
    if (!hydro.climate || !heights) return null;

    // Символы гор строятся по той же высоте, что климат и сток.
    const terrain = {
      cell: heights.cell,
      gw: heights.gw,
      gh: heights.gh,
      land: Uint8Array.from(heights.data, (height) => height > 0 ? 1 : 0),
      elev: Float32Array.from(heights.data, (height) => height / 255 * heights.max)
    };
    const mountains = AF.Mountains.build({
      w, h, seed, terrain, rivers: hydro.rivers, tectonics, tectonicData
    });
    const world = { w, h, seed, mask: hydro.carvedMask || mask, params, plates, hotspots, river: null };
    return { world, hydro, mountains };
  }

  AF.WorldSketch = { refine, maxShift, suggestTectonics, build };
})();
