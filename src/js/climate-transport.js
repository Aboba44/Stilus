/* Климат v5. Расчёты на общей сетке мира. Шаг сетки не зависит от окна
 * просмотра. Направление x на восток, y на юг. Скорости относительные. */
(function () {
  'use strict';
  const AF = window.AF = window.AF || {};
  const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
  const WIND_SCALE = 32;
  const packed = v => clamp(Math.round(v * WIND_SCALE), -127, 127);

  function settings(p = {}) {
    return {
      preset: p.preset === 'realistic' ? 'realistic' : 'simple',
      quality: ['economy', 'high'].includes(p.quality) ? p.quality : 'standard',
      widthKm: clamp(Number(p.widthKm) || 40000, 1000, 1000000)
    };
  }

  // Контраст нагрева задаёт градиент сезонной термической депрессии.
  // Суммы площади суши внутри окна считаются по четырём углам.
  // Для экономного режима группируем клетки от начала координат мира.
  function pressureGrid(land, gw, gh, step) {
    const w = Math.ceil(gw / step), h = Math.ceil(gh / step), stride = w + 1;
    const area = new Uint32Array(stride * (h + 1));
    for (let y = 0; y < gh; y++) {
      const row = (Math.floor(y / step) + 1) * stride;
      for (let x = 0; x < gw; x++) area[row + Math.floor(x / step) + 1] += land[y * gw + x];
    }
    for (let y = 1; y <= h; y++) {
      let sum = 0;
      for (let x = 1; x <= w; x++) {
        const i = y * stride + x;
        sum += area[i];
        area[i] = area[i - stride] + sum;
      }
    }
    function mean(x0, y0, x1, y1) {
      const n = (Math.min(gw, x1 * step) - x0 * step) * (Math.min(gh, y1 * step) - y0 * step);
      return (area[y1 * stride + x1] - area[y0 * stride + x1] -
        area[y1 * stride + x0] + area[y0 * stride + x0]) / n;
    }
    return { w, h, mean };
  }

  // Два опорных поля храним как среднее и амплитуду. Четыре байта
  // на клетку, один источник для осадков, океана и просмотра любого месяца.
  function wind(cl, tilt, pressure) {
    const { gw, gh, land, alt, settings: cfg } = cl;
    const { latitudeAt, zonalWind, meridionalWind } = AF.Climate;
    const detailed = cfg.preset === 'realistic';
    const n = land.length, u = new Int8Array(n), v = new Int8Array(n);
    const du = new Int8Array(n), dv = new Int8Array(n);
    const block = cfg.quality === 'economy' ? (detailed ? 2 : 4) : !detailed && cfg.quality === 'standard' ? 2 : 1;
    const step = Math.min(gw, gh) >= 64 ? block : 1;
    const { w, h, mean } = step === 1 && pressure ? pressure : pressureGrid(land, gw, gh, step);
    const km = cfg.widthKm / gw;
    const radius = Math.max(2, Math.min(Math.round(Math.min(w, h) * 0.13), Math.round(1050 / (step * km))));
    const forcing = Math.sin(tilt * Math.PI / 180);
    const span = Math.max(1, Math.min(6, Math.round(70 / km)));
    const gradientX = new Float32Array(w), gradientY = new Float32Array(w);
    for (let y = 0; y < gh; y++) {
      const lat = latitudeAt(y, gh, cl.equator, cl.band), a = Math.abs(lat), sign = Math.sign(lat);
      const yy = Math.floor(y / step), top = Math.max(0, yy - radius), bottom = Math.min(h, yy + radius + 1);
      const north = Math.max(0, y - span) * gw, south = Math.min(gh - 1, y + span) * gw;
      const wave = sign * forcing * Math.min(1, a / 14);
      const tropical = Math.exp(-(((a - 24) / 16) ** 2));
      const monsoon = wave * (detailed ? 0.85 + 4.3 * tropical : 1 + 2.5 * tropical);
      const shift = detailed ? 12 * wave : 0;
      const east = zonalWind(a), down = meridionalWind(a, sign);
      const eastSwing = (zonalWind(Math.abs(lat - shift * sign)) - zonalWind(Math.abs(lat + shift * sign))) * 0.5;
      const turn = detailed ? sign * Math.min(0.65, a / 42) : 0;
      const broad = detailed ? wave * 2.9 * Math.exp(-(((a - 34) / 14) ** 2)) : 0;
      const spanX = radius * 3;
      // Повторно используем градиент для всего блока, даже при неполной
      // последней строке. Широтный ветер и уклон остаются на исходной сетке.
      if (y % step === 0) for (let xx = 0; xx < w; xx++) {
        const left = Math.max(0, xx - radius), right = Math.min(w, xx + radius + 1);
        gradientX[xx] = mean(xx, top, right, bottom) - mean(left, top, xx + 1, bottom);
        gradientY[xx] = mean(left, yy, right, bottom) - mean(left, top, right, yy + 1);
      }
      // У субтропических западных берегов вдольбереговой ветер направлен
      // к экватору. У восточных берегов знак меняется. Поле используется
      // и для сдвига потока, и для подъёма воды, и для переноса в воздухе.
      const coast = detailed ? sign * 0.28 * Math.exp(-(((a - 28) / 13) ** 2)) : 0;
      for (let x = 0; x < gw; x++) {
        const xx = Math.floor(x / step), i = y * gw + x;
        const dx = gradientX[xx], dy = gradientY[xx];
        let ux = east - coast * dy, vy = down + coast * dx;
        // На востоке большого материка летняя термическая депрессия
        // ослабляет западные ветры даже над цепью прибрежных островов.
        const inflow = broad ? broad * Math.min(0,
          mean(xx, top, Math.min(w, xx + spanX + 1), bottom) -
          mean(Math.max(0, xx - spanX), top, xx + 1, bottom)) : 0;
        let sx = eastSwing + monsoon * (dx - turn * dy) + inflow;
        let sy = monsoon * (dy + turn * dx) + 0.42 * inflow;
        if (detailed && land[i]) {
          // Массивный хребет тормозит поперечную составляющую и оставляет
          // продольную. На плоской местности поправка строго нулевая.
          const gx = alt[y * gw + Math.min(gw - 1, x + span)] - alt[y * gw + Math.max(0, x - span)];
          const gy = alt[south + x] - alt[north + x];
          const scale = 0.82 / (gx * gx + gy * gy + 750 * 750);
          const along = scale * (ux * gx + vy * gy), swing = scale * (sx * gx + sy * gy);
          ux -= along * gx;
          vy -= along * gy;
          sx -= swing * gx;
          sy -= swing * gy;
        }
        u[i] = packed(ux);
        v[i] = packed(vy);
        du[i] = packed(sx);
        dv[i] = packed(sy);
      }
    }
    return { u, v, du, dv, scale: WIND_SCALE, seasonal: tilt > 0 };
  }

  // Проекция экмановского переноса поперёк берега. В северном полушарии
  // вода отклоняется вправо от ветра, в южном — влево. Для глубины
  // учитываем запас воды со стороны открытого моря, а не в самом прибое.
  function upwelling(cl, ocean, pressure) {
    const { gw, gh, land, wind, settings } = cl;
    const { depth, kind } = ocean;
    const { mean } = pressure;
    const radius = clamp(Math.round(350 * gw / settings.widthKm), 2, Math.max(2, Math.round(gh * 0.05)));
    const average = new Uint8Array(land.length), swing = new Int8Array(land.length);
    for (let y = 0; y < gh; y++) {
      const lat = AF.Climate.latitudeAt(y, gh, cl.equator, cl.band), a = Math.abs(lat);
      const response = Math.min(1, a / 7) * clamp((58 - a) / 30, 0, 1);
      if (!response) continue;
      const top = Math.max(0, y - radius), bottom = Math.min(gh, y + radius + 1);
      for (let x = 0; x < gw; x++) {
        const i = y * gw + x;
        if (kind[i] !== AF.OceanFlow.OCEAN) continue;
        const left = Math.max(0, x - radius), right = Math.min(gw, x + radius + 1);
        const dx = mean(x, top, right, bottom) - mean(left, top, x + 1, bottom);
        const dy = mean(left, y, right, bottom) - mean(left, top, right, y + 1);
        if (dx === 0 && dy === 0) continue;
        let access = 1;
        if (depth) {
          const sx = clamp(Math.round(x - 2 * radius * dx), 0, gw - 1);
          const sy = clamp(Math.round(y - 2 * radius * dy), 0, gh - 1);
          access = Math.min(1, Math.max(depth[i], depth[sy * gw + sx]) / 350);
        }
        const k = 2.5 * Math.sign(lat) / wind.scale;
        const flow = k * (wind.v[i] * dx - wind.u[i] * dy);
        const change = k * (wind.dv[i] * dx - wind.du[i] * dy);
        // Единица хранения 0,05 °C. Два опорных месяца. Верхняя
        // граница 8 °C — параметр приближённой модели перемешанного слоя.
        const offshore = -(wind.u[i] * dx + wind.v[i] * dy) / wind.scale;
        const cooling = 160 * response * access * clamp(0.75 + offshore, 0.15, 1);
        const jan = cooling * clamp(flow - change, 0, 1);
        const jul = cooling * clamp(flow + change, 0, 1);
        average[i] = Math.round((jan + jul) * 0.5);
        swing[i] = Math.round((jul - jan) * 0.5);
      }
    }
    return { average, swing };
  }

  // Суша с наветренной стороны охлаждает воду зимой. Для протяжённого
  // открытого пояса преобладает перемешивание. В пассатах подъём воды
  // у восточного берега даёт уходящий к западу холодный язык.
  // Здесь меняется внешний нагрев. Перенос внутри каждого бассейна
  // затем отдельно сохраняет тепло в обоих опорных месяцах.
  function oceanExchange(cl, ocean, target, pressure) {
    const { gw, gh, land, tilt } = cl;
    const swing = new Float32Array(land.length);
    const { mean } = pressure;
    const km = cl.settings.widthKm / gw;
    const radius = clamp(Math.round(3500 / km), 1, Math.ceil(gw * 0.2));
    const band = Math.max(1, Math.round(radius * 0.15));
    const memory = Math.exp(-km / 1100), decay = Math.exp(-km / 2900);
    const forcing = Math.sin(tilt * Math.PI / 180);
    for (let y = 0; y < gh; y++) {
      const lat = AF.Climate.latitudeAt(y, gh, cl.equator, cl.band), a = Math.abs(lat);
      const top = Math.max(0, y - band), bottom = Math.min(gh, y + band + 1);
      const coverage = clamp(mean(0, top, gw, bottom) * 4, 0, 1);
      const west = Math.exp(-(((a - 49) / 14) ** 2));
      const polar = Math.exp(-(((a - 63) / 10) ** 2));
      const temperate = Math.exp(-(((a - 53) / 18) ** 2));
      const trades = clamp(-AF.Climate.zonalWind(a), 0, 1) * Math.exp(-((a / 15) ** 2));
      let fetch = 0;
      for (let x = 0; x < gw; x++) {
        const i = y * gw + x;
        if (land[i]) { fetch = 1 - (1 - fetch) * memory; continue; }
        fetch *= memory;
        if (ocean.kind[i] !== AF.OceanFlow.OCEAN) continue;
        const up = mean(Math.max(0, x - radius), top, x + 1, bottom);
        const continental = 0.65 * up + 0.35 * fetch;
        const air = 13 * west * continental;
        target[i] += (3.3 * west - air + 3.8 * polar * (1 - continental) ** 2) * coverage -
          3.7 * temperate * (1 - coverage) + 1.6 * trades * fetch;
        swing[i] = air * forcing * Math.sign(lat);
      }
      let coast = 0;
      if (trades > 0.001) for (let x = gw - 1; x >= 0; x--) {
        const i = y * gw + x;
        coast *= decay;
        if (land[i]) coast = Math.min(1, coast + km / 1100);
        else if (ocean.kind[i] === AF.OceanFlow.OCEAN) target[i] -= 2.5 * coast * trades;
      }
    }
    return swing;
  }

  // Для упрощённого пресета достаточно одного годового расчёта.
  // В западном переносе считаем долю материка за последние 3500 км.
  // В пассатах оцениваем подъём воды у берега по длине открытого моря
  // к западу. Остров ослабляет разгон, материк полностью его обрывает.
  function annualExchange(cl, ocean, target) {
    const { gw, gh, land, settings } = cl;
    const up = ocean.upwelling = new Uint8Array(land.length);
    const open = new Float32Array(gw), area = new Uint32Array(gh + 1);
    const km = settings.widthKm / gw, fade = Math.exp(-km / 500);
    const reach = Math.ceil(3500 / km), band = Math.ceil(0.013 * gh);
    for (let y = 0; y < gh; y++) {
      let sum = area[y];
      for (let i = y * gw; i < (y + 1) * gw; i++) sum += land[i];
      area[y + 1] = sum;
    }
    for (let y = 0; y < gh; y++) {
      const a = Math.abs(AF.Climate.latitudeAt(y, gh, cl.equator, cl.band));
      const top = Math.max(0, y - band), bottom = Math.min(gh, y + band + 1);
      const cover = clamp(4 * (area[bottom] - area[top]) / (gw * (bottom - top)), 0, 1);
      const trades = clamp((37 - a) / 12, 0, 1) * Math.min(1, a / 9) * clamp(-AF.Climate.zonalWind(a), 0, 1);
      const west = Math.exp(-(((a - 52) / 15) ** 2)), polar = 3 * Math.exp(-(((a - 63) / 10) ** 2));
      let count = 0, water = 0;
      for (let x = 0; x < gw; x++) {
        const i = y * gw + x;
        count += land[i] - (x >= reach ? land[i - reach] : 0);
        if (land[i]) { water = Math.max(0, water - 5 * km); continue; }
        water = Math.min(4600, water + km);
        open[x] = clamp((water - 2100) / 2500, 0, 1);
        if (ocean.kind[i] !== AF.OceanFlow.OCEAN) continue;
        const fetch = count / reach;
        target[i] += west * ((2.3 - 8 * fetch) * cover - 3.8 * (1 - cover)) + polar * cover * (1 - fetch) ** 2;
      }
      let coast = 0;
      if (trades > 0) for (let x = gw - 1; x >= 0; x--) {
        const i = y * gw + x;
        if (land[i]) { coast = Math.min(1, coast + km / 500); continue; }
        if (ocean.kind[i] === AF.OceanFlow.OCEAN) {
          up[i] = Math.round(110 * coast * trades * open[x]);
          target[i] -= up[i] / 20;
        }
        coast *= fade;
      }
    }
  }

  function oceanHeat(cl, ocean, target, distance, pressure, work = {}) {
    const F = AF.OceanFlow;
    if (cl.settings.preset !== 'realistic') {
      annualExchange(cl, ocean, target);
      return F.transportHeat(ocean, target, distance, 0, work);
    }
    const { average, swing } = upwelling(cl, ocean, pressure);
    const exchange = oceanExchange(cl, ocean, target, pressure);
    ocean.upwelling = average;
    if (ocean.swing) ocean.upwellingSwing = swing;
    const source = new Float32Array(target.length);
    const solve = sign => {
      for (let i = 0; i < target.length; i++) {
        source[i] = target[i] + sign * exchange[i] - (average[i] + sign * swing[i]) / 20;
      }
      return F.transportHeat(ocean, source, distance, sign, work);
    };
    if (!ocean.swing) return solve(0);
    const jan = solve(-1), jul = solve(1);
    // Сохраняем год и полуразность в сотых долях градуса. Сезонный
    // радиационный цикл добавляется отдельно в surfaceTemperature.
    const thermal = ocean.thermal = new Int16Array(target.length);
    for (let i = 0; i < target.length; i++) {
      thermal[i] = Math.round((jul[i] - jan[i]) * 50);
      jan[i] = (jan[i] + jul[i]) / 2;
    }
    return jan;
  }

  // Холодный поверхностный слой и устойчивая инверсия распространяются
  // на приморскую равнину. Важны и подпитка снизу, и фактическая
  // температура воды. Обходы идут от границ мира, без локальных швов.
  function coastalStability(cl, length) {
    const { gw, gh, land, sst, ocean } = cl;
    if (!ocean?.upwelling) return null;
    const cold = new Float32Array(land.length);
    const decay = Math.exp(-length / 100);
    for (let y = 0; y < gh; y++) {
      const lat = AF.Climate.latitudeAt(y, gh, cl.equator, cl.band);
      const subsidence = clamp((40 - Math.abs(lat)) / 12, 0, 1);
      if (!subsidence) continue;
      const normal = AF.Climate.seaTempAt(lat, cl.heat, cl.version);
      for (let x = 0; x < gw; x++) {
        const i = y * gw + x;
        if (!ocean.upwelling[i]) continue;
        // Краткий сезонный подъём в тёплом море сам по себе не создаёт
        // устойчивую инверсию. Нужен сохраняющийся в среднем дефицит тепла.
        const deficit = Math.max(0, normal - sst[i]);
        cold[i] = subsidence * Math.sqrt(ocean.upwelling[i] / 20 * deficit) *
          clamp((deficit - 1.3) / 1.9, 0, 1);
      }
    }
    for (let pass = 0; pass < 2; pass++) {
      const step = pass ? -1 : 1;
      for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
        const k = y * gw + x, i = pass ? land.length - 1 - k : k;
        if (!land[i]) continue;
        const a = i - step, b = i - step * gw;
        const horiz = x ? cold[a] * (land[a] ? decay : 1) : 0;
        const vert = y ? cold[b] * (land[b] ? decay : 1) : 0;
        cold[i] = Math.max(cold[i], horiz, vert);
      }
    }
    return cold;
  }

  // Воздух несёт влагу и морскую температурную поправку. Нормированные
  // запасы влаги переводятся в мм осадков текущего сезона за условный год.
  // Выборки января и июля усредняются, их контраст задаёт месячные доли.
  function atmosphere(cl, tilt, surface, pressure, work = {}) {
    const { gw, gh, land, alt, wind, temp, precip, moist, settings, sst, ocean } = cl;
    const C = AF.Climate, n = land.length;
    const detailed = settings.preset === 'realistic';
    const km = settings.widthKm / gw;
    const length = clamp(km, 8, 240);
    const decay = Math.exp(-length / 1150);
    const heating = Math.sin(tilt * Math.PI / 180);
    const inland = new Uint8Array(n), rainSwing = new Int8Array(n);
    // Рабочие массивы высот и океана принадлежат только этой сборке.
    // Перед первым переносом заполняем каждую клетку заново. Подъём
    // и конденсация нужны только на суше. В ответ эти массивы не входят.
    const maritime = work.tmp ?? new Float32Array(n), carried = work.out ?? new Float32Array(n);
    const [vapour = new Float32Array(n), ascent = new Float32Array(n),
      stability = new Float32Array(n), lift = new Float32Array(n)] = work.heat?.flux ?? [];
    const origin = work.heat?.water ?? new Int32Array(n);
    work.heat = null;
    const delta = new Float32Array(n), mixing = new Float32Array(n);
    const source = new Int32Array(n).fill(-1);
    const thermal = detailed && tilt ? new Int16Array(n) : null;
    const cold = detailed ? coastalStability(cl, length) : null;
    const passes = settings.quality === 'high' ? 6 : settings.quality === 'economy' ? 2 : detailed ? 4 : 2;
    const once = !detailed && settings.quality === 'economy';
    const horizontal = new Float32Array(n), upwind = new Uint8Array(n);
    const belt = new Float32Array(gh), recycle = new Float32Array(gh);
    const flux = new Float32Array(gh), rowTemp = new Float32Array(gh);
    const midWinter = tilt > 0 ? -1 : 0;
    const conversion = clamp(length / 50, 0.25, 2.5);
    const seaOffset = new Float32Array(4), seaScale = new Float32Array(4);
    const reference = new Float32Array(4);
    const coastGrid = detailed && ocean ? pressure : null;
    const fetch = clamp(Math.round(1800 / km), 2, Math.max(3, Math.round(gh * 0.16)));
    const band = Math.max(1, Math.round(fetch * 0.2));
    // Крупные стационарные волны слегка смещают влажные и сухие участки
    // по долготе. Фаза привязана к seed и координате мира, не к окну.
    const fronts = new Float32Array(gw);
    const phase = (Math.imul(cl.seed, 0x9e3779b1) >>> 0) * (2 * Math.PI / 4294967296);
    for (let x = 0; x < gw; x++) {
      const lon = (x + 0.5) * 2 * Math.PI / gw;
      fronts[x] = 1 + 0.06 * Math.sin(3 * lon + phase) + 0.04 * Math.cos(7 * lon - phase);
    }
    const reach = clamp(Math.round(100 / length), 1, 5);
    for (let sign = midWinter; sign <= 1; sign += 2) {
      for (let y = 0; y < gh; y++) {
        const lat = C.latitudeAt(y, gh, cl.equator, cl.band);
        const a = Math.abs(lat - sign * 0.4 * tilt);
        const tropical = Math.exp(-((a / 13) ** 2));
        const rainLimit = 0.96 - 0.24 * Math.exp(-((lat / 14) ** 2));
        const evergreen = Math.exp(-((lat / 12) ** 2));
        const storms = Math.exp(-(((a - 48) / 15) ** 2)) * (1 - 0.65 * sign * Math.sign(lat) * heating);
        const dry = Math.exp(-(((a - 27) / 11) ** 2));
        const base = C.temperatureAt(lat, 0, cl.heat, cl.version);
        rowTemp[y] = base;
        const seaBase = C.seaTempAt(lat, cl.heat, cl.version);
        const latitude = Math.abs(lat);
        const phase = sign * Math.sign(lat);
        const cooling = heating * (6 - 10 * phase) * clamp((latitude - 15) / 20, 0, 1);
        const monsoon = clamp((latitude - 21) / 12, 0, 1) * clamp((47 - latitude) / 9, 0, 1);
        const top = Math.max(0, y - band), bottom = Math.min(gh, y + band + 1);
        belt[y] = (1 + 0.75 * storms + 0.75 * tropical + 0.36 * evergreen) * (1 - 0.91 * dry);
        const humid = Math.max(tropical, evergreen);
        if (cl.version >= 6) {
          // Влага не исчерпывается между фронтами. Зональный
          // обмен с соседними воздушными массами шире полосы ливней.
          // За горой остаётся дефицит, восполнение идёт по пути ветра.
          const frontsBand = Math.exp(-(((latitude - 58 - phase * heating * 7) / 16) ** 2));
          recycle[y] = 0.05 + (detailed ? 0.49 : 0.34) * humid + 0.15 * storms + 0.19 * frontsBand;
          flux[y] = (0.001 + (detailed ? 0.005 : 0.0028) * humid + 0.0016 * storms +
            (detailed ? 0.0022 : 0.00095) * frontsBand) * cl.wet * conversion;
        } else {
          recycle[y] = 0.05 + 0.70 * humid + 0.19 * storms;
          flux[y] = (0.001 + 0.0085 * humid + 0.0016 * storms) * cl.wet * conversion;
        }
        // Общая фаза вынесена из цикла по воде. У льда и у течения
        // местный размах учитывается той же формулой, что при просмотре.
        if (surface) for (let k = 1; k <= 3; k++) {
          const row = (y * 4 + k) * 13;
          const freeze = k === AF.OceanFlow.LAKE ? 0 : -1.8;
          seaOffset[k] = surface[row + (sign > 0 ? 6 : 0)];
          seaScale[k] = surface[row + 12];
          const scale = seaScale[k] ? clamp((seaBase - freeze) / seaScale[k], 0, 1) : 1;
          reference[k] = Math.max(freeze, seaBase) + scale * seaOffset[k];
        }
        for (let x = 0; x < gw; x++) {
          const i = y * gw + x;
          if (!land[i]) {
            const kind = ocean.kind[i], freeze = kind === AF.OceanFlow.LAKE ? 0 : -1.8;
            const swing = ocean.thermal ? ocean.thermal[i] * 0.01 : 0;
            const amplitude = seaScale[kind] + Math.abs(swing);
            const scale = amplitude ? Math.min(1, (sst[i] - freeze) / amplitude) : 1;
            const sea = Math.max(freeze, sst[i] + (seaOffset[kind] + sign * swing) * scale);
            const anomaly = sea - reference[kind];
            const open = clamp((sea - freeze) / 3, 0, 1);
            const size = ocean.kind[i] === AF.OceanFlow.LAKE ? 0.12 :
              ocean.kind[i] === AF.OceanFlow.INLAND_SEA ? 0.65 : 1;
            // Пройдя узкий пролив, воздух ещё хранит свойства материка.
            // Над открытым океаном влияние предыдущей суши затухает.
            const east = wind.u[i] + sign * wind.du[i] >= 0;
            const overLand = coastGrid ? coastGrid.mean(east ? Math.max(0, x - fetch) : x, top,
              east ? x + 1 : Math.min(gw, x + fetch + 1), bottom) : 0;
            const supply = (0.12 + 0.88 * open) * Math.exp((Math.min(32, sea) - 27) / 20);
            vapour[i] = clamp(supply * cl.wet * (1 - 0.8 * overLand), 0.025, 1.65) * (0.32 + 0.68 * size);
            maritime[i] = size * (1 - 0.57 * overLand) * (0.20 + 0.80 * open);
            carried[i] = maritime[i] * (0.90 * anomaly + 0.56 * (Math.max(freeze, seaBase) - base)) -
              overLand * cooling * size;
            stability[i] = size * clamp(anomaly / 4, -1, 1);
            origin[i] = i;
            const share = sign === 0 ? 1 : 0.5;
            const amount = Math.min(4200, vapour[i] * 1450 * belt[y]);
            if (sign > 0) {
              const january = 2 * precip[i];
              rainSwing[i] = Math.round(100 * clamp((amount - january) / (amount + january || 1), -rainLimit, rainLimit));
            }
            precip[i] += share * amount;
            moist[i] += share * vapour[i];
            continue;
          }
          const u = wind.u[i] + sign * wind.du[i], v = wind.v[i] + sign * wind.dv[i];
          const dx = u >= 0 ? -1 : 1, dy = v >= 0 ? -1 : 1;
          const w = Math.abs(u) / (Math.abs(u) + Math.abs(v) || 1);
          const hx = x + dx >= 0 && x + dx < gw, hy = y + dy >= 0 && y + dy < gh;
          // При штиле нет притока с условного «севера» и чужого морского источника.
          const calm = !u && !v;
          upwind[i] = calm ? 16 : (hx ? dx < 0 ? 1 : 2 : 0) | (hy ? dy < 0 ? 4 : 8 : 0);
          horizontal[i] = w;
          const before = w * (hx ? alt[i + dx] : alt[i]) + (1 - w) * (hy ? alt[i + dy * gw] : alt[i]);
          const rise = calm ? 0 : Math.max(0, alt[i] - before);
          ascent[i] = 0.68 * rise / (1200 + rise);
          if (!detailed) {
            // Инверсия в одном прибрежном узле. Дальше влага уже
            // переносится обычным ветром без отдельной сетки устойчивости.
            const chill = ocean && x && alt[i] < 1500 ? ocean.upwelling[i - 1] / 32 : 0;
            const square = chill * chill;
            lift[i] = (0.019 * conversion + 0.2 * ascent[i]) * belt[y] / (1 + square * square);
          } else {
            // Подъём начинается перед горой. У пологого склона меньше
            // конденсация, за гребнем нисходящий воздух нагревается.
            const tx = clamp(x - dx * reach, 0, gw - 1);
            const ty = clamp(y - dy * reach, 0, gh - 1);
            const ahead = w * alt[y * gw + tx] + (1 - w) * alt[ty * gw + x];
            const front = calm ? 0 : Math.max(0, ahead - alt[i]);
            const fall = calm ? 0 : Math.max(0, before - alt[i]);
            const ceiling = clamp((1650 - alt[i]) / 650, 0, 1);
            const chill = cold ? cold[i] * ceiling : 0;
            const square = (chill / 1.9) * (chill / 1.9);
            const inversion = 1 / (1 + square * square);
            const local = 0.43 * rise / (2200 + rise) * rise / (160 + rise);
            const upstream = 0.039 * conversion * front / (750 + front);
            // В летнем притоке с океана конвекция усиливается, в зимнем
            // оттоке с материка слабеет. du уже содержит наклон оси.
            const reversal = monsoon * clamp(-wind.du[i] * Math.sign(lat) / wind.scale, 0, 1);
            const rate = phase > 0 ? belt[y] + 1.75 * reversal : belt[y] * (1 - 0.75 * reversal);
            lift[i] = (0.019 * conversion + local + upstream) * inversion * rate / (1 + fall / 240);
          }
          vapour[i] = 0.22 * cl.wet;
          carried[i] = maritime[i] = stability[i] = 0;
          origin[i] = -1;
        }
      }
      // Разный порядок обхода нужен при смене направления ветра и у гор.
      for (let pass = 0; pass < passes; pass++) {
        const reverseY = pass & 1;
        for (let row = 0; row < gh; row++) {
          const y = reverseY ? gh - row - 1 : row, offset = y * gw;
          const middle = offset + (gw >> 1);
          const reverseX = (wind.u[middle] + sign * wind.du[middle] < 0) !== (pass % 4 === 2);
          const returned = recycle[y], evap = flux[y];
          const edge = clamp(0.65 * cl.wet * Math.exp((rowTemp[y] - 27) / 25), 0.02, 1.3);
          const lat = C.latitudeAt(y, gh, cl.equator, cl.band);
          const limit = 0.96 - 0.24 * Math.exp(-((lat / 14) ** 2));
          for (let k = 0; k < gw; k++) {
            const i = offset + (reverseX ? gw - 1 - k : k);
            if (!land[i]) continue;
            const f = upwind[i], w = horizontal[i];
            // В простом экономном режиме обходим каждую клетку единожды,
            // в том из двух проходов, который направлен по местному ветру.
            if (once && (f & 8 ? 1 : 0) !== reverseY) continue;
            const x = f & 1 ? i - 1 : f & 2 ? i + 1 : -1;
            const z = f & 4 ? i - gw : f & 8 ? i + gw : -1;
            const air = f === 16 ? vapour[i] : w * (x < 0 ? edge : vapour[x]) + (1 - w) * (z < 0 ? edge : vapour[z]);
            const barrier = decay * Math.max(0, 1 - 1.5 * ascent[i]);
            const wx = x < 0 ? 0 : barrier * w, wz = z < 0 ? 0 : barrier * (1 - w);
            const a = x < 0 ? i : x, b = z < 0 ? i : z;
            carried[i] = wx * carried[a] + wz * carried[b];
            maritime[i] = wx * maritime[a] + wz * maritime[b];
            stability[i] = wx * stability[a] + wz * stability[b];
            origin[i] = wx * maritime[a] > wz * maritime[b] ? origin[a] : origin[b];
            const marine = stability[i];
            const cond = Math.min(0.80, lift[i] *
              fronts[reverseX ? gw - 1 - k : k] *
              (1 + (marine < 0 ? 0.9 : 0.5) * marine));
            const rain = air * cond;
            vapour[i] = Math.min(1.65, (air - rain) * (1 - 0.005 * conversion) + evap + rain * returned);
            if (!once && pass !== passes - 1) continue;
            const share = sign === 0 ? 1 : 0.5;
            const amount = Math.min(4200, rain * 105000 / conversion);
            if (maritime[i] > mixing[i] * 2 && origin[i] >= 0) source[i] = origin[i];
            if (thermal && sign > 0) thermal[i] = Math.round(50 * (carried[i] - 2 * delta[i]));
            delta[i] += share * carried[i];
            mixing[i] += share * maritime[i];
            moist[i] += share * vapour[i];
            if (sign > 0) {
              const january = 2 * precip[i];
              rainSwing[i] = Math.round(100 * clamp((amount - january) / (amount + january || 1), -limit, limit));
            }
            precip[i] += share * amount;
          }
        }
      }
    }
    for (let y = 0; y < gh; y++) {
      const a = Math.abs(C.latitudeAt(y, gh, cl.equator, cl.band));
      const winter = 8.2 * clamp((a - 32) / 24, 0, 1) * Math.min(1.25, heating / 0.4);
      const dry = 4 * Math.exp(-(((a - 25) / 12) ** 2));
      const lapseCorrection = 0.0016 * Math.exp(-((a / 45) ** 2));
      for (let i = y * gw; i < (y + 1) * gw; i++) {
        if (!land[i]) continue;
        // Приземная инверсия сглаживает сезонность даже в сухом
        // приморском поясе, когда основной ветер дует от берега.
        const coast = cold ? clamp(cold[i] * 0.19, 0, 0.85) * clamp((1600 - alt[i]) / 600, 0, 1) : 0;
        const continental = clamp((1 - mixing[i]) * (1 - coast), 0, 1);
        inland[i] = Math.round(31 * continental);
        if (coast) delta[i] -= 0.48 * coast * cold[i] * (1 - mixing[i]);
        // На сухой суше меньше энергии тратится на испарение. В низких
        // широтах температурный градиент в горах положе (до 4,9 °C/км).
        const aridity = clamp(1 - precip[i] / 620, 0, 1);
        temp[i] += delta[i] + lapseCorrection * alt[i] + continental * (dry * aridity - winter);
      }
    }
    return { rainSwing, inland, delta, thermal, source };
  }

  AF.ClimateTransport = { settings, pressureGrid, wind, oceanHeat, atmosphere };
})();
