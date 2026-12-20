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

  function findBasins(links, gw, gh, separate = false) {
    const ids = new Int32Array(links.length), queue = new Int32Array(links.length);
    // Для v4 идентификатор 1 общий для малых озёр. Для баланса v5 даже
    // малые озёра имеют собственный номер, без объекта описания на каждое.
    const basins = [null, null], kind = new Uint8Array(links.length);
    const minSea = Math.max(32, links.length * 0.00012);
    let number = 1;
    for (let start = 0; start < links.length; start++) {
      if (!(links[start] & WATER) || ids[start]) continue;
      const id = separate ? ++number : basins.length;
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
      if (!separate && type !== LAKE) {
        const strength = Math.min(1, Math.sqrt(count / links.length / 0.08));
        basins.push({ left, right, top, bottom, westCell, strength });
      }
      for (let k = 0; k < count; k++) {
        kind[queue[k]] = type;
        if (!separate && type === LAKE) ids[queue[k]] = 1;
      }
    }
    return { ids, basins, kind, number };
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

  // Для v5 ширина берётся между соседними крупными берегами на данной
  // широте. Узкая перемычка в другом полушарии не меняет этот интервал.
  function localGyres(cl, kind, parents, root, psi, depth) {
    const { gw, gh, equator, band, settings, wind } = cl, stride = gw + 1;
    const small = Math.max(9, (Math.min(gw, gh) * 0.06) ** 2);
    const edge = root(0), islands = new Map();
    const wall = new Uint8Array(psi.length);
    for (let i = 0; i < parents.length; i++) {
      if (parents[i] === -1) continue;
      const r = root(i);
      if (r === edge || -parents[r] >= small) wall[i] = 1;
      else if (!islands.has(r)) islands.set(r, { sum: 0, n: 0 });
    }
    const clearance = new Uint16Array(psi.length);
    for (let v = stride; v < psi.length; v++) {
      if (!wall[v]) clearance[v] = clearance[v - stride] + 1;
    }
    for (let v = psi.length - stride - 1; v >= 0; v--) {
      clearance[v] = Math.min(clearance[v], clearance[v + stride] + 1);
    }
    // Интеграл широтного ветра даёт противоположные знаки функции
    // тока в полушариях. Сам расход через стену всегда равен нулю.
    const integral = new Float64Array(91);
    for (let d = 1; d <= 90; d++) integral[d] = integral[d - 1] - AF.Climate.zonalWind(d - 0.5);
    const scale = gh * band / 180;
    for (let y = 1; y < gh; y++) {
      const lat = AF.Climate.latitudeAt(y - 0.5, gh, equator, band);
      const a = Math.abs(lat), lo = Math.min(89, Math.floor(a));
      const zonal = integral[lo] + (a - lo) * (integral[lo + 1] - integral[lo]);
      // Там, где западные ветры сменяются полярными восточными,
      // завихренность ветрового напряжения меняет знак. Так возникает
      // субполярный круговорот с холодной западной ветвью.
      const curl = AF.Climate.zonalWind(a + 12) - AF.Climate.zonalWind(Math.abs(a - 12));
      const drive = Math.sign(lat) * scale * (0.65 * zonal * Math.min(1, (90 - a) / 23) + 10 * curl);
      const row = y * stride;
      let x = 1;
      while (x < gw) {
        if (wall[row + x]) { x++; continue; }
        const left = x - 1;
        while (x < gw && !wall[row + x]) x++;
        const width = x - left;
        // В узком заливе расход ограничен шириной. В очень широком
        // бассейне один вихрь переоценивает связность удалённых берегов.
        // По мере роста ширины ослабляем эту крупномасштабную ветвь.
        const force = drive * Math.min(1, width / Math.max(1, gh * 0.55), Math.sqrt(0.6 * gh / width));
        const taper = 1 / Math.max(1, Math.min(gh * 0.14, width * 0.22));
        // Шаг у экспонент постоянный на всём интервале между берегами.
        const decay = Math.exp(-1 / (width * 0.09)), growth = Math.exp(1 / (width * 0.15));
        let west = 1, east = Math.exp(-1 / 0.15);
        for (let col = left + 1; col < x; col++) {
          const v = row + col, i = y * gw + col;
          const t = (col - left) / width;
          const shelf = depth && depth[i] ? 0.28 + 0.72 * Math.min(1, depth[i] / 900) : 1;
          const shear = settings.preset === 'realistic' && wind
            ? 1 + 0.22 * (wind.v[i] - wind.v[i - 1]) / wind.scale : 1;
          // Возврат к экватору идёт и широкой ветвью, и вдоль восточного
          // края бассейна. Западная струя остаётся уже и быстрее.
          west *= decay;
          east *= growth;
          const back = 0.55 * (1 - t) + 0.45 * (1 - east);
          const value = force * (1 - west) * back *
            Math.min(1, clearance[v] * taper) * shelf * shear;
          if (parents[v] === -1) {
            if (kind[i] !== LAKE) psi[v] = value;
          } else {
            const c = islands.get(root(v));
            c.sum += value;
            c.n++;
          }
        }
      }
    }
    if (islands.size) for (let v = 0; v < psi.length; v++) {
      if (!wall[v] && parents[v] !== -1) {
        const c = islands.get(root(v));
        psi[v] = c.n ? c.sum / c.n : 0;
      }
    }
  }

  function build(cl, raster, savedLinks) {
    const { gw, gh } = cl, stride = gw + 1;
    const links = savedLinks?.length === gw * gh ? savedLinks : waterLinks(cl, raster);
    const { ids, basins, kind, number } = findBasins(links, gw, gh, !!cl.settings);
    const { parents, root } = shorelines(links, gw, gh);
    const psi = new Float32Array(parents.length);
    let depth = null;
    if (cl.settings?.preset === 'realistic') {
      if (cl.depth?.length === kind.length) depth = cl.depth;
      else if (Number(cl.world?.params?.tectonics) === 1 && cl.world.plates?.length >= 2 && AF.Hydro?.oceanFloorGrid) {
        depth = AF.Hydro.oceanFloorGrid(cl.world, cl.w, cl.h, { gw, gh, cell: cl.cell, kind }).data;
      }
    }
    if (cl.settings) localGyres(cl, kind, parents, root, psi, depth);
    else legacyGyres(cl, ids, basins, parents, root, psi);
    const passes = cl.settings?.quality === 'economy' ? 3 : cl.settings?.quality === 'high' ? 12 : 8;
    const field = faceFlows(gw, gh, links, kind, parents, psi, passes, depth, cl.settings);
    if (cl.settings) {
      field.basin = number < 65536 ? Uint16Array.from(ids) : ids;
      field.basinCount = number;
    }
    if (cl.settings?.preset === 'realistic' && cl.wind?.seasonal) {
      // Ветровой перенос от экватора к полюсу. Возмущение затухает
      // по мере удаления от источника. На всём берегу задаём ноль,
      // поэтому сезонная поправка также не проводит воду сквозь сушу.
      const mid = Math.round(gh * cl.equator);
      const memory = Math.exp(-1 / Math.max(2, gh * 0.06));
      psi.fill(0);
      for (const sign of [-1, 1]) {
        for (let y = mid + sign; y > 0 && y < gh; y += sign) {
          for (let x = 1; x < gw; x++) {
            const v = y * stride + x;
            if (parents[v] !== -1) continue;
            const i = (sign > 0 ? y - 1 : y) * gw + x;
            psi[v] = memory * psi[v - sign * stride] + sign * 0.44 * cl.wind.du[i] / cl.wind.scale;
          }
        }
      }
      const { east, south } = faceFlows(gw, gh, links, kind, parents, psi, passes);
      field.swing = { east, south };
    }
    return field;
  }

  function legacyGyres(cl, ids, basins, parents, root, psi) {
    const { gw, gh } = cl, stride = gw + 1;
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
  }

  function faceFlows(gw, gh, links, kind, parents, psi, passes, depth, settings) {
    const stride = gw + 1;
    // Релаксация внутренних вершин огибает полуострова и сглаживает ветви
    // у островов. Стенки остаются непроницаемыми на каждом проходе.
    for (let pass = 0; pass < passes; pass++) {
      const reverse = pass % 2 === 1;
      // Во внешней рамке нет свободных вершин, поэтому при линейном
      // обходе можно пропустить пересчёт номера строки для каждой клетки.
      const step = reverse ? -1 : 1;
      const first = reverse ? gh * stride - 1 : stride;
      const end = reverse ? stride - 1 : gh * stride;
      for (let v = first; v !== end; v += step) {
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
    const result = { gw, gh, links, kind, east, south };
    if (settings) result.quality = settings.quality;
    if (depth) result.depth = depth;
    return result;
  }

  // Глобальные проходы с пропуском уже сошедшихся областей. Внутри строки
  // храним только индексы воды. Граница блока не является стенкой: значения
  // читаются с общей сетки, а изменение вновь активирует соседей по граням.
  // Четыре порядка обхода нужны, чтобы не замедлять ветвь одного направления.
  function relaxHeat(field, water, count, source, values, inv, west, east, north, south) {
    const { gw, gh, quality } = field, offset = gw + 1;
    const size = 32, cols = Math.ceil(gw / size), stride = cols + 2;
    const start = new Int32Array(gh * cols + 1);
    let index = 0;
    for (let y = 0; y < gh; y++) for (let b = 0; b < cols; b++) {
      const end = y * gw + Math.min(gw, (b + 1) * size);
      start[y * cols + b] = index;
      while (index < count && water[index] < end) index++;
    }
    start[gh * cols] = count;
    let active = new Uint8Array((Math.ceil(gh / size) + 2) * stride).fill(1);
    let next = new Uint8Array(active.length);
    const tolerance = quality === 'economy' ? 0.008 : quality === 'high' ? 0.000002 : 0.0002;
    const passes = quality === 'economy' ? 16 : quality === 'high' ? 192 : 80;
    for (let pass = 0; pass < passes; pass++) {
      const reverseY = pass & 1, reverseX = (pass & 3) === 1 || (pass & 3) === 2;
      const step = reverseX ? -1 : 1;
      let change = 0;
      next.fill(0);
      for (let row = 0; row < gh; row++) {
        const y = reverseY ? gh - row - 1 : row;
        const base = (1 + Math.floor(y / size)) * stride + 1;
        for (let col = 0; col < cols; col++) {
          const b = reverseX ? cols - col - 1 : col, tile = base + b;
          if (!active[tile]) continue;
          const j = y * cols + b;
          const from = reverseX ? start[j + 1] - 1 : start[j];
          const end = reverseX ? start[j] - 1 : start[j + 1];
          let difference = 0;
          for (let k = from; k !== end; k += step) {
            const i = water[k], p = i + offset;
            const v = (source[i] + west[i]*values[p-1] + east[i]*values[p+1] +
              north[i]*values[p-gw] + south[i]*values[p+gw]) * inv[i];
            difference = Math.max(difference, Math.abs(v - values[p]));
            values[p] = v;
          }
          if (difference > tolerance * 0.1) {
            next[tile] = next[tile-1] = next[tile+1] = next[tile-stride] = next[tile+stride] = 1;
          }
          change = Math.max(change, difference);
        }
      }
      if (change < tolerance) break;
      const old = active;
      active = next;
      next = old;
    }
  }

  // Незавершённая итерация в быстрой струе даёт малую ошибку температуры,
  // но большую невязку потока. Повторное применение потока к такой оценке
  // создаёт горячие точки. Вместо этого уравниваем суммарные нагрев и
  // охлаждение отдельно в каждом связном водоёме. Уменьшается только
  // избыточная часть уже рассчитанных изменений, знак не меняется.
  function balanceHeat(field, water, count, source, values) {
    const { basin, basinCount, gw } = field, offset = gw + 1;
    const gain = new Float64Array(basinCount + 1), loss = new Float64Array(basinCount + 1);
    for (let k = 0; k < count; k++) {
      const i = water[k], b = basin[i], d = values[i + offset] - source[i];
      if (d > 0) gain[b] += d;
      else loss[b] -= d;
    }
    for (let b = 1; b <= basinCount; b++) {
      const warm = gain[b], cool = loss[b];
      gain[b] = warm > cool ? cool / warm : 1;
      loss[b] = cool > warm ? warm / cool : 1;
    }
    const result = Float32Array.from(source);
    for (let k = 0; k < count; k++) {
      const i = water[k], b = basin[i], d = values[i + offset] - source[i];
      result[i] += d * (d > 0 ? gain[b] : loss[b]);
    }
    return result;
  }

  // Неявный перенос тепла в смешанном поверхностном слое. Через общую грань
  // уходят тепло набегающей воды и малая диффузионная добавка. Один и тот
  // же расход приходит соседу. Единица в диагонали задаёт теплоёмкость за
  // шаг; в стационарной задаче это обмен с заданной температурой атмосферы.
  function transportHeat(field, source, distance, phase = 0, work = {}) {
    const { gw, links, east, south } = field, n = links.length;
    // Январь и июль одной сборки имеют одни открытые грани. Поэтому
    // перезаписываем коэффициенты только этих граней, остальные равны
    // нулю с момента выделения. Результат всегда имеет отдельный буфер.
    const offset = gw + 1;
    if (work.heat?.field !== field) {
      work.heat = { field, flux: Array.from({ length: 4 }, () => new Float32Array(n)),
        water: new Int32Array(n), inv: new Float64Array(n), values: new Float64Array(n + 2 * offset) };
    }
    const { flux, inv, water, values } = work.heat;
    const [westIn, eastIn, northIn, southIn] = flux;
    let count = 0;
    for (let i = 0; i < n; i++) {
      if (!field.kind[i]) continue;
      if (links[i] & EAST) {
        const u = phase && field.swing ? east[i] + phase * field.swing.east[i] : east[i];
        westIn[i+1] = distance * Math.max(0, u) + 0.04;
        eastIn[i] = distance * Math.max(0, -u) + 0.04;
      }
      if (links[i] & SOUTH) {
        const v = phase && field.swing ? south[i] + phase * field.swing.south[i] : south[i];
        northIn[i+gw] = distance * Math.max(0, v) + 0.04;
        southIn[i] = distance * Math.max(0, -v) + 0.04;
      }
      water[count++] = i;
    }
    for (let k = 0; k < count; k++) {
      const i = water[k], x = i % gw;
      // На замкнутой сетке вход равен выходу. Суммируем входящие
      // коэффициенты для v5, чтобы и после округления каждая итерация
      // оставалась выпуклой комбинацией местной температуры и соседних.
      const out = field.basin ? westIn[i] + eastIn[i] + northIn[i] + southIn[i] :
        (x ? eastIn[i-1] : 0) + (x+1 < gw ? westIn[i+1] : 0) +
        (i >= gw ? southIn[i-gw] : 0) + (i+gw < n ? northIn[i+gw] : 0);
      inv[i] = 1 / (1 + out);
    }
    // Рамка нулей позволяет читать все четыре слагаемых без ветвления.
    values.set(source, offset);
    if (field.quality) {
      relaxHeat(field, water, count, source, values, inv, westIn, eastIn, northIn, southIn);
      if (field.basin) return balanceHeat(field, water, count, source, values);
    } else for (let pass = 0; pass < 96; pass++) {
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
    let field = saved;
    if (!saved || saved.links.length !== links.length || !links.every((v,i) => saved.links[i] === v)) {
      const grid = { ...cl, world: doc.world, w: doc.w, h: doc.h };
      if (cl.settings) {
        grid.land = landFromLinks(links, cl.gw, cl.gh);
        grid.wind = AF.ClimateTransport.wind(grid, cl.seasons?.tilt ?? 23.5);
      }
      field = build(grid, raster, links);
    }
    cache.set(doc, { cl, field });
    return field;
  }
  function waterKinds(grid, raster) {
    return findBasins(waterLinks(grid, raster), grid.gw, grid.gh).kind;
  }

  AF.OceanFlow = { build, forMap, transportHeat, landFromLinks, waterKinds, invalidate: doc => cache.delete(doc), OCEAN, INLAND_SEA, LAKE, EAST, SOUTH };
})();
