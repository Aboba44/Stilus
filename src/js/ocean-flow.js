/* Диагностическое поле поверхностного переноса. Расход через грань — разность
 * функции тока на её концах. Сумма расходов по контуру клетки равна нулю.
 * Ось y направлена на юг. Все размеры ниже заданы в клетках климатической сетки. */
(function () {
  const AF = window.AF = window.AF || {};
  const EAST = 1, SOUTH = 2, WATER = 4;
  const OCEAN = 1, INLAND_SEA = 2, LAKE = 3;
  const cache = new WeakMap();

  function waterLinks(cl, raster) {
    const { gw, gh, cell, land } = cl;
    const links = new Uint8Array(gw * gh);
    const xs = new Int32Array(gw), ys = new Int32Array(gh);
    if (raster) {
      const lastX = raster.worldW ?? raster.w * raster.scale;
      const lastY = raster.worldH ?? raster.h * raster.scale;
      for (let x = 0; x < gw; x++) xs[x] = Math.floor(Math.min(lastX - 1, (x + 0.5) * cell) / raster.scale);
      for (let y = 0; y < gh; y++) ys[y] = Math.floor(Math.min(lastY - 1, (y + 0.5) * cell) / raster.scale);
    }
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
      const i = y * gw + x;
      const wet = raster ? raster.data[ys[y] * raster.w + xs[x]] < 128 : !land[i];
      if (!wet) continue;
      links[i] = WATER;
      if (x && (links[i - 1] & WATER)) {
        let p = xs[x - 1] + 1;
        while (raster && p < xs[x] && raster.data[ys[y] * raster.w + p] < 128) p++;
        if (!raster || p >= xs[x]) links[i - 1] |= EAST;
      }
      if (y && (links[i - gw] & WATER)) {
        let p = ys[y - 1] + 1;
        while (raster && p < ys[y] && raster.data[p * raster.w + xs[x]] < 128) p++;
        if (!raster || p >= ys[y]) links[i - gw] |= SOUTH;
      }
    }
    return links;
  }

  // Снимок рассчитанного климата может быть старше берега в редакторе.
  // Его байт уже содержит маску суши и воды. Проверяем обе стороны грани
  // перед передачей восстановленной связности расчёту.
  function landFromLinks(links, gw, gh) {
    if (!links || links.length !== gw * gh) return null;
    const land = new Uint8Array(links.length);
    for (let i = 0; i < links.length; i++) {
      const v = links[i];
      if (v && (!(v & WATER) || (v & ~(WATER | EAST | SOUTH)))) return null;
      if ((v & EAST) && (i % gw === gw-1 || !(links[i+1] & WATER))) return null;
      if ((v & SOUTH) && !(links[i+gw] & WATER)) return null;
      land[i] = v & WATER ? 0 : 1;
    }
    return land;
  }

  function findBasins(links, gw, gh) {
    const ids = new Int32Array(links.length), queue = new Int32Array(links.length);
    // Идентификатор 1 общий для малых озёр без переноса, в том числе на
    // масках с сотнями тысяч изолированных водных пикселей.
    const basins = [null, null], kind = new Uint8Array(links.length);
    const minSea = Math.max(32, links.length * 0.00012);
    for (let start = 0; start < links.length; start++) {
      if (!(links[start] & WATER) || ids[start]) continue;
      const id = basins.length;
      let count = 0, left = gw, right = 0, top = gh, bottom = 0, westCell = start;
      function visit(i) {
        if (ids[i]) return;
        ids[i] = id;
        queue[count++] = i;
      }
      visit(start);
      for (let k = 0; k < count; k++) {
        const i = queue[k], x = i % gw, y = Math.floor(i / gw);
        if (x < left) { left = x; westCell = i; }
        right = Math.max(right, x + 1);
        top = Math.min(top, y); bottom = Math.max(bottom, y + 1);
        if (links[i] & EAST) visit(i + 1);
        if (links[i] & SOUTH) visit(i + gw);
        if (x && (links[i - 1] & EAST)) visit(i - 1);
        if (y && (links[i - gw] & SOUTH)) visit(i - gw);
      }
      const edge = !left || !top || right === gw || bottom === gh;
      const type = edge ? OCEAN : count < minSea ? LAKE : INLAND_SEA;
      if (type !== LAKE) {
        const strength = Math.min(1, Math.sqrt(count / links.length / 0.08));
        basins.push({ left, right, top, bottom, westCell, strength });
      }
      for (let k = 0; k < count; k++) {
        kind[queue[k]] = type;
        if (type === LAKE) ids[queue[k]] = 1;
      }
    }
    return { ids, basins, kind };
  }

  // Все вершины одной непрерывной стенки имеют одну функцию тока.
  // Остров может иметь собственное значение: две его ветви обходят
  // берега и вновь соединяются. Внешний контур бассейна зафиксирован на нуле.
  function shorelines(links, gw, gh) {
    const stride = gw + 1, parents = new Int32Array(stride * (gh + 1)).fill(-1);
    function root(v) {
      while (parents[v] >= 0) {
        const p = parents[v];
        if (parents[p] >= 0) parents[v] = parents[p];
        v = p;
      }
      return v;
    }
    function join(a, b) {
      a = root(a); b = root(b);
      if (a === b) return;
      if (parents[a] > parents[b]) { const tmp = a; a = b; b = tmp; }
      parents[a] += parents[b]; parents[b] = a;
    }
    for (let y = 0; y <= gh; y++) for (let x = 0; x <= gw; x++) {
      const v = y * stride + x;
      if (y < gh && (!x || x === gw || !(links[y * gw + x - 1] & EAST))) join(v, v + stride);
      if (x < gw && (!y || y === gh || !(links[(y - 1) * gw + x] & SOUTH))) join(v, v + 1);
    }
    return { parents, root };
  }

  function build(cl, raster, savedLinks) {
    const { gw, gh } = cl, stride = gw + 1;
    const links = savedLinks?.length === gw * gh ? savedLinks : waterLinks(cl, raster);
    const { ids, basins, kind } = findBasins(links, gw, gh);
    const { parents, root } = shorelines(links, gw, gh);
    const psi = new Float32Array(parents.length);
    const coast = new Map();
    const wind = new Float64Array(gh + 1);
    // Интеграл зонального ветра от экватора: градиент по y воспроизводит
    // пассаты и западные ветры, узкая западная ветвь замыкает круговорот.
    const integral = new Float64Array(91);
    for (let degree = 1; degree <= 90; degree++) {
      integral[degree] = integral[degree - 1] - AF.Climate.zonalWind(degree - 0.5);
    }
    for (let y = 0; y <= gh; y++) {
      const lat = AF.Climate.latitudeAt(y - 0.5, gh, cl.equator, cl.band);
      const a = Math.abs(lat), lo = Math.min(89, Math.floor(a));
      wind[y] = Math.sign(lat) * (integral[lo] + (integral[lo + 1] - integral[lo]) * (a - lo)) *
        gh * (cl.band || 1) / 180;
    }
    for (let id = 2; id < basins.length; id++) {
      const b = basins[id];
      const v = b.westCell + Math.floor(b.westCell / gw);
      coast.set(root(v), { fixed: true, sum: 0, n: 0 });
    }
    for (let y = 0; y <= gh; y++) for (let x = 0; x <= gw; x++) {
      const v = y * stride + x, i = y * gw + x;
      const id = (x < gw && y < gh && ids[i]) || (x && y < gh && ids[i - 1]) ||
        (y && x < gw && ids[i - gw]) || (x && y && ids[i - gw - 1]);
      if (id < 2) continue;
      const b = basins[id];
      const width = b.right - b.left, height = b.bottom - b.top;
      const u = (x - b.left) / width;
      const taper = Math.min(1, (y - b.top) / Math.max(1, height * 0.14),
        (b.bottom - y) / Math.max(1, height * 0.14));
      psi[v] = b.strength * wind[y] * (1 - Math.exp(-u / 0.09)) * (1 - u) * taper;
      if (parents[v] !== -1) {
        const key = root(v);
        let c = coast.get(key);
        if (!c) { c = { sum: 0, n: 0 }; coast.set(key, c); }
        c.sum += psi[v]; c.n++;
      }
    }
    for (let v = 0; v < psi.length; v++) if (parents[v] !== -1) {
      const c = coast.get(root(v));
      psi[v] = c && !c.fixed && c.n ? c.sum / c.n : 0;
    }
    // Релаксация внутренних вершин огибает полуострова и сглаживает ветви
    // у островов. Стенки остаются непроницаемыми на каждом проходе.
    for (let pass = 0; pass < 8; pass++) {
      const reverse = pass % 2 === 1;
      for (let row = 1; row < gh; row++) for (let col = 1; col < gw; col++) {
        const v = (reverse ? gh - row : row) * stride + (reverse ? gw - col : col);
        if (parents[v] === -1) psi[v] = (psi[v - 1] + psi[v + 1] + psi[v - stride] + psi[v + stride]) * 0.25;
      }
    }
    // Общий расход на каждой грани. Знак «плюс» — восток или юг.
    const east = new Float32Array(links.length), south = new Float32Array(links.length);
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
      const i = y * gw + x, v = y * stride + x;
      if (kind[i] === LAKE) continue;
      if (links[i] & EAST) east[i] = psi[v + stride + 1] - psi[v + 1];
      if (links[i] & SOUTH) south[i] = psi[v + stride] - psi[v + stride + 1];
    }
    return { gw, gh, links, kind, east, south };
  }

  // Неявный перенос тепла в смешанном поверхностном слое. Через общую грань
  // уходят тепло набегающей воды и малая диффузионная добавка. Один и тот
  // же расход приходит соседу. Единица в диагонали задаёт теплоёмкость за
  // шаг; в стационарной задаче это обмен с заданной температурой атмосферы.
  function transportHeat(field, source, distance) {
    const { gw, links, east, south } = field, n = links.length;
    const westIn = new Float32Array(n), eastIn = new Float32Array(n);
    const northIn = new Float32Array(n), southIn = new Float32Array(n);
    const inv = new Float64Array(n), water = new Int32Array(n);
    let count = 0;
    for (let i = 0; i < n; i++) {
      if (!field.kind[i]) continue;
      if (links[i] & EAST) {
        westIn[i+1] = distance * Math.max(0, east[i]) + 0.04;
        eastIn[i] = distance * Math.max(0, -east[i]) + 0.04;
      }
      if (links[i] & SOUTH) {
        northIn[i+gw] = distance * Math.max(0, south[i]) + 0.04;
        southIn[i] = distance * Math.max(0, -south[i]) + 0.04;
      }
      water[count++] = i;
    }
    for (let k = 0; k < count; k++) {
      const i = water[k], x = i % gw;
      const out = (x ? eastIn[i-1] : 0) + (x+1 < gw ? westIn[i+1] : 0) +
        (i >= gw ? southIn[i-gw] : 0) + (i+gw < n ? northIn[i+gw] : 0);
      inv[i] = 1 / (1 + out);
    }
    // Рамка нулей позволяет читать все четыре слагаемых без ветвления.
    const offset = gw + 1, values = new Float64Array(n + 2 * offset);
    values.set(source, offset);
    for (let pass = 0; pass < 96; pass++) {
      let change = 0;
      const reverse = pass % 2;
      for (let k = 0; k < count; k++) {
        const i = water[reverse ? count-1-k : k], p = i + offset;
        const next = (source[i] + westIn[i]*values[p-1] + eastIn[i]*values[p+1] +
          northIn[i]*values[p-gw] + southIn[i]*values[p+gw]) * inv[i];
        change = Math.max(change, Math.abs(next - values[p]));
        values[p] = next;
      }
      if (change < 0.00002) break;
    }
    // Записываем общий поток через каждую грань один раз с двумя знаками.
    // Даже при достижении предела итераций тепло в замкнутом бассейне
    // сохраняется с точностью итогового Float32.
    const result = inv;
    result.set(source);
    for (let k = 0; k < count; k++) {
      const i = water[k], p = i + offset;
      if (links[i] & EAST) {
        const flux = westIn[i+1] * values[p] - eastIn[i] * values[p+1];
        result[i] -= flux; result[i+1] += flux;
      }
      if (links[i] & SOUTH) {
        const flux = northIn[i+gw] * values[p] - southIn[i] * values[p+gw];
        result[i] -= flux; result[i+gw] += flux;
      }
    }
    return Float32Array.from(result);
  }

  function forMap(doc) {
    const cl = doc.climate;
    if (!cl) return null;
    const hit = cache.get(doc);
    if (hit && hit.cl === cl) return hit.field;
    let raster;
    if (doc.levelMask) {
      let level = 0, scale = 1;
      while (level + 1 < doc.levels && Math.ceil(doc.w / scale) * Math.ceil(doc.h / scale) > 4e6) {
        level++; scale *= 2;
      }
      raster = { ...doc.levelMask(level), scale, worldW: doc.w, worldH: doc.h };
    } else if (doc.mask) raster = { data: doc.mask, w: doc.w, h: doc.h, scale: 1 };
    const links = waterLinks(cl, raster);
    const saved = cl.ocean;
    const field = saved && saved.links.length === links.length && links.every((v,i) => saved.links[i] === v)
      ? saved : build(cl, raster, links);
    cache.set(doc, { cl, field });
    return field;
  }
  function waterKinds(grid, raster) {
    return findBasins(waterLinks(grid, raster), grid.gw, grid.gh).kind;
  }

  AF.OceanFlow = { build, forMap, transportHeat, landFromLinks, waterKinds, invalidate: doc => cache.delete(doc), OCEAN, INLAND_SEA, LAKE, EAST, SOUTH };
})();
