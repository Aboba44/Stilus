/* Диагностический слой климата. Один растр климатической сетки для активного
 * периода. Привязан к окну редактора, в документ и в экспорт не попадает. */
(() => {
  'use strict';
  const AF = window.AF;
  const $ = id => document.getElementById(id);
  const t = (key, params) => AF.I18n.t(key, params);
  const months = ['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь'];
  const ramps = {
    temp: ['#394b86','#70a4ca','#e4ece1','#efb16c','#a43e38'],
    precip: ['#d5b580','#d1dfac','#68bba9','#4088a9','#313e70']
  };
  ramps.sst = ramps.temp;
  ramps.snow = ['#b8a986','#c9d9d6','#c6e2f3','#a7c9ed','#fafcff'];
  ramps.soil = ['#a36638','#d7b776','#d7dfaa','#79af9d','#226280'];
  ramps.pet = ['#e1edef','#e1dfa8','#edb369','#d37645','#994536'];
  const colorTables = {};
  for (const [key, colors] of Object.entries(ramps)) {
    const rgb = colors.map(hex => [1,3,5].map(j => parseInt(hex.slice(j,j+2),16)));
    const bytes = new Uint8ClampedArray(256 * 4);
    for (let k = 0; k < 256; k++) {
      const pos = k / 255 * (rgb.length - 1);
      const a = Math.min(rgb.length - 2, Math.floor(pos)), f = pos - a;
      for (let c = 0; c < 3; c++) bytes[k * 4 + c] = rgb[a][c] * (1 - f) + rgb[a + 1][c] * f;
      bytes[k * 4 + 3] = 215;
    }
    colorTables[key] = new Uint32Array(bytes.buffer);
  }
  const sectionLayers = {
    air: ['temp', 'precip', 'wind'],
    currents: ['sst'],
    inland: ['soil', 'pet', 'snow']
  };
  let activeSection = null;
  let activeDoc = null, point = -1, overlay = null, pixels = null;
  let cachedClimate, cachedLayer, cachedMonth, cachedPoint;
  let inspecting = false, selection = null, branch = null, branchField = null;
  const value = (cl, i, key, month) => AF.Climate.seasonalValue(cl, i, key, month);
  const month = () => Number($('season-month').value);
  const layer = () => $('season-layer').value;
  const soilLayer = key => key === 'soil' || key === 'pet';
  const landLayer = key => soilLayer(key) || key === 'snow';
  let riverAt;
  let displayedFlow = null;
  const active = () => Boolean(activeDoc?.climate?.seasons && ramps[layer()]);

  function cellAt(x, y) {
    const doc = activeDoc;
    if (!doc || x < 0 || y < 0 || x >= doc.w || y >= doc.h) return -1;
    return Math.floor(y / doc.climate.cell) * doc.climate.gw + Math.floor(x / doc.climate.cell);
  }

  function bearing(x,y) {
    if (Math.hypot(x,y)<0.025) return t('Штиль');
    const names=['В','ЮВ','Ю','ЮЗ','З','СЗ','С','СВ'];
    return t(names[(Math.round(Math.atan2(y,x)*4/Math.PI)+8)%8]);
  }

  function inspection() {
    const doc=activeDoc, cl=doc.climate;
    if (!selection) return t('Выберите точку в море или на суше.');
    const {x,y}=selection, i=cellAt(x,y), m=cl.seasons ? month() : -1;
    const wet=doc.mask[Math.floor(y)*doc.w+Math.floor(x)]<128;
    const lines=[t('Точка карты ({x}, {y})',{x:Math.floor(x),y:Math.floor(y)})];
    if (wet) {
      const depth = doc.oceanDepthAt?.(x, y);
      if (depth) lines.push(t('Глубина океана')+' · '+depth+' '+t('м'));
      const field=AF.OceanFlow.forMap(doc);
      if (!branch || branchField!==field) {
        branch=AF.OceanAtlas.inspect(doc,x,y); branchField=field;
      }
      if (!field.kind[i]) lines.push(t('На сетке течений здесь суша.'));
      else if (branch.speed<0.025) lines.push(t('Слабое течение'));
      else lines.push(t('Годовое течение')+' → '+bearing(branch.vector.x,branch.vector.y)+' · '+
        branch.speed.toFixed(2)+' '+t('отн. ед.'));
      const current = AF.OceanAtlas.monthlyCurrent(doc, x, y, m);
      if (current && field.kind[i] && field.kind[i] !== AF.OceanFlow.LAKE) {
        lines.push(t('Течение')+' · '+t(months[m])+' → '+bearing(current.vector.x, current.vector.y)+
          ' · '+current.speed.toFixed(2)+' '+t('отн. ед.'));
      }
      if (cl.land[i] || !cl.sst) lines.push(t('Нет рассчитанной температуры воды.'));
      else {
        const period=cl.seasons?.surface ? m : -1;
        const lat=AF.Climate.latitudeAt(Math.floor(i/cl.gw),cl.gh,cl.equator,cl.band);
        const water=cl.ocean ? value(cl,i,'sst',period) : cl.sst[i];
        const norm=cl.ocean ? AF.Climate.surfaceTemperature(cl,i,period,true) : AF.Climate.seaTempAt(lat,cl.version>=2 ? cl.heat : 0);
        lines.push(t('Температура воды')+' · '+t(period<0 ? 'За год' : months[period])+' · '+water.toFixed(1)+' °C',
          t('Отклонение от широтной нормы')+' '+signed(water-norm)+' °C');
        const cooling = AF.Climate.upwellingAt(cl, i, period);
        if (cooling >= 0.05) lines.push(t('Подъём холодной воды')+' · −'+cooling.toFixed(1)+' °C',
          t('Охлаждение до переноса течениями.'));
      }
    } else {
      branch=branchField=null;
      if (!cl.land[i]) return lines.concat(t('Для этой суши нужен пересчёт климата.')).join('\n');
      const annual=!cl.seasons?.wind || m<0, wind=AF.Climate.windAt(cl,i,annual ? -1 : m);
      const period = cl.air?.thermal ? m : -1;
      const effect=AF.Climate.coastalEffect(cl,i,period);
      lines.push(t('Температура')+' · '+t(m<0 ? 'За год' : months[m])+' · '+value(cl,i,'temp',m).toFixed(1)+' °C');
      lines.push(t('Ветер')+' · '+t(annual ? 'За год' : months[m])+' → '+bearing(wind.x,wind.y));
      lines.push((cl.air ? t('Вклад моря')+' · '+t(period < 0 ? 'За год' : months[period])+' · ' :
        t('Вклад моря в среднегодовую температуру')+' ')+signed(effect.delta)+' °C');
      if (effect.source>=0) lines.push(t(cl.air ? 'Основной источник за год' : 'Источник годовой морской поправки')+' ('+
        Math.min(doc.w-1,Math.floor((effect.source%cl.gw+0.5)*cl.cell))+', '+
        Math.min(doc.h-1,Math.floor((Math.floor(effect.source/cl.gw)+0.5)*cl.cell))+')');
      lines.push(t('Осадки')+' · '+t(m<0 ? 'За год' : months[m])+' · '+value(cl,i,'precip',m).toFixed(1)+' '+t(m<0 ? 'мм/год' : 'мм/мес'));
      if (cl.seasons?.soil) lines.push(soilSummary(cl, i, m).replace(' · ', '\n'));
      if (cl.seasons?.snow) lines.push(snowSummary(cl,i,m).replace(' · ', '\n'));
      if (cl.settings) {
        const manual = doc.paintedBiomeAt(x, y), match = doc.generatedBiomes?.[i];
        const title = id => doc.customBiomes.get(id)?.name ?? t(cl.biomeLabels[id]);
        if (manual !== undefined) lines.push(t('Биом кистью')+' · '+title(manual));
        else if (match) lines.push(t('Авторский биом')+' · '+title(match));
        else {
          const local = doc.atlasBiomeAt(x, y);
          if (local !== doc.atlasBiomeAt(x, y, false)) lines.push(t('У воды')+' · '+title(local));
        }
        lines.push(t('По климату')+' · '+title(cl.biome[i])+' · '+t('Высота')+' '+Math.round(cl.alt[i])+' '+t('м'));
        const c = AF.Climate.biomeConditions(cl, i);
        if (c) {
          const drainage = c.capacity < AF.Climate.SOIL_CAPACITY ? t('Быстрый отток') :
            c.capacity > AF.Climate.SOIL_CAPACITY ? t('Накопление воды') : t('Обычный дренаж');
          lines.push(t('Холодный и тёплый месяцы')+' · '+c.cold.toFixed(1)+'…'+c.warm.toFixed(1)+' °C',
            t('Месяцев для роста')+' '+c.growing,
            t('Со снегом')+' '+c.snowMonths+' · '+t('с засухой')+' '+c.dryMonths,
            drainage+' · '+t('Ёмкость почвы')+' '+c.capacity+' '+t('мм'));
        } else if (cl.seasons?.soil) lines.push(t('Месяцев с засухой')+' '+cl.seasons.soil.dryMonths[i]);
      }
    }
    if (cl.seasons?.snow) {
      const hit = riverAt?.(x,y);
      const river = hit?.deltaParent != null ? doc.hydro.rivers.find(r => r.id === hit.deltaParent) : hit;
      if (river?.source === 'gen') {
        const flow = river.monthlyFlow;
        lines.push(hit !== river ? t('Главное русло дельты') : river.name || t('Река'));
        if (doc.hydroStale || !Array.isArray(flow) || flow.length !== 12 ||
            !flow.every(v => Number.isFinite(v) && v >= 0 && v <= 100)) {
          lines.push(t('Для сезонного стока пересоберите климат и реки.'));
        }
        else {
          displayedFlow = flow;
          const peak = Math.max(...flow);
          if (peak === 0) lines.push(t('У устья нет расчётного стока.'));
          else {
            if (m >= 0) lines.push(t('Сток у устья')+' · '+t(months[m])+' · '+flow[m].toFixed(1)+'% '+t('годового стока'));
            if (peak - Math.min(...flow) < 0.1) lines.push(t('Сток почти равномерен весь год.'));
            else lines.push(t('Максимум стока у устья')+' · '+t(months[flow.indexOf(peak)])+' · '+peak.toFixed(1)+'%');
          }
        }
      }
    }
    return lines.join('\n');
  }
  function signed(n) { return (n>=0.05 ? '+' : '')+(Math.abs(n)<0.05 ? 0 : n).toFixed(1); }

  function soilSummary(cl, i, m) {
    return t(m < 0 ? 'Средняя влажность почвы' : 'Влажность почвы') + ' ' +
      value(cl,i,'soil',m).toFixed(1) + '% · ' + t('Испаряемость') + ' ' +
      value(cl,i,'pet',m).toFixed(1) + ' ' + t(m < 0 ? 'мм/год' : 'мм/мес');
  }

  function snowSummary(cl,i,m) {
    return t(m < 0 ? 'Средний запас воды в снеге' : 'Запас воды в снеге')+' '+value(cl,i,'snow',m).toFixed(1)+' '+t('мм')+
      ' · '+t('Таяние')+' '+value(cl,i,'melt',m).toFixed(1)+' '+t(m < 0 ? 'мм/год' : 'мм/мес');
  }

  function drawChart(cl, i, m) {
    const canvas = $('season-chart'), ctx = canvas.getContext('2d');
    const table = $('season-table');
    table.replaceChildren();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const soil = soilLayer(layer()), snow = layer() === 'snow';
    const lineKey = soil ? 'soil' : snow ? 'snow' : layer() === 'sst' ? 'sst' : 'temp';
    const temps = months.map((_, k) => value(cl, i, lineKey, k));
    const rain = months.map((_, k) => value(cl, i, soil ? 'pet' : snow ? 'melt' : 'precip', k));
    const low = soil || snow ? 0 : Math.min(-5, Math.floor(Math.min(...temps) / 5) * 5);
    const high = soil ? 100 : Math.max(5, Math.ceil(Math.max(...temps) / 5) * 5);
    $('season-line-unit').textContent = soil ? t('Влажность почвы') + ', %' : snow ? t('Запас воды в снеге')+', '+t('мм') : '°C';
    $('season-bar-unit').textContent = soil ? t('Испаряемость') + ', ' + t('мм') : snow ? t('Таяние')+', '+t('мм') : t('мм');
    const maxRain = Math.max(10, Math.ceil(Math.max(...rain) / 10) * 10);
    const left = 66, width = 344, top = 33, height = 164;
    const x = k => left + (k + 0.5) * width / 12;
    const tempY = t => top + (high - t) / (high - low) * height;
    const ink = getComputedStyle(canvas).color;
    ctx.font = '19px sans-serif';
    ctx.fillStyle = '#df7f44'; ctx.fillText(soil ? '%' : snow ? t('мм') : '°C', 6, 20);
    ctx.fillStyle = '#64b4cb'; ctx.fillText(t('мм'), 424, 20);
    for (const fraction of [0, 0.5, 1]) {
      const y = top + fraction * height;
      ctx.fillStyle = ink;
      ctx.fillText(String(Math.round(high - fraction * (high - low))), 4, y + 5);
      ctx.fillText(String(Math.round(maxRain * (1 - fraction))), 420, y + 5);
      ctx.globalAlpha = 0.22; ctx.fillRect(left, y, width, 1); ctx.globalAlpha = 1;
    }
    for (let k = 0; k < 12; k++) {
      const bar = rain[k] / maxRain * height;
      ctx.fillStyle = k === m ? '#258fb6' : '#64b4cb';
      ctx.fillRect(x(k)-9, top + height - bar, 18, bar);
      ctx.fillStyle = ink; ctx.fillText(String(k+1), x(k)-8, 225);
      const row = table.insertRow();
      for (const text of [t(months[k]),temps[k].toFixed(1),rain[k].toFixed(1)]) row.insertCell().textContent = text;
    }
    ctx.beginPath();
    temps.forEach((t,k) => { if (k) ctx.lineTo(x(k),tempY(t)); else ctx.moveTo(x(k),tempY(t)); });
    ctx.lineWidth = 4; ctx.strokeStyle = '#df7f44'; ctx.stroke();
    if (m >= 0) {
      ctx.beginPath(); ctx.arc(x(m),tempY(temps[m]),5,0,2*Math.PI); ctx.fillStyle = ctx.strokeStyle; ctx.fill();
    }
  }

  function buildOverlay(cl, key, m) {
    const min = key === 'sst' ? -10 : key === 'temp' ? -40 : 0;
    const max = key === 'snow' ? 1200 : key === 'soil' ? 100 : (key === 'precip' || key === 'pet') ? (m < 0 ? 3000 : 250) : 40;
    const colors = ramps[key];
    const canvas = overlay || document.createElement('canvas');
    if (canvas.width !== cl.gw) canvas.width = cl.gw;
    if (canvas.height !== cl.gh) canvas.height = cl.gh;
    const ctx = canvas.getContext('2d');
    if (!pixels || pixels.width !== cl.gw || pixels.height !== cl.gh) pixels = ctx.createImageData(cl.gw,cl.gh);
    const out = new Uint32Array(pixels.data.buffer), lut = colorTables[key];
    const factor = 255 / (max - min);
    for (let i = 0; i < out.length; i++) {
      const k = Math.round((value(cl,i,key,m) - min) * factor);
      out[i] = Number.isNaN(k) ? 0 : lut[Math.max(0, Math.min(255,k))];
    }
    ctx.putImageData(pixels,0,0);
    $('season-ramp').style.background = 'linear-gradient(to right,' + colors.join(',') + ')';
    const unit = key === 'snow' ? ' '+t('мм') : key === 'soil' ? '%' : (key === 'precip' || key === 'pet') ? ' ' + t(m < 0 ? 'мм/год' : 'мм/мес') : ' °C';
    const scale = $('season-scale'); scale.replaceChildren();
    for (const v of [min,(min+max)/2,max]) {
      const label=document.createElement('span'); label.textContent=v+unit; scale.append(label);
    }
    return canvas;
  }

  function refresh() {
    const cl = activeDoc?.climate;
    $('climate-inspect').disabled = !cl;
    $('climate-inspect').setAttribute('aria-pressed',String(inspecting));
    $('climate-inspection').hidden=!inspecting;
    displayedFlow = null;
    if (inspecting && cl) $('climate-inspection').textContent=inspection();
    const bars = $('river-months');
    bars.hidden = !displayedFlow;
    if (displayedFlow) {
      const peak = Math.max(0.01,...displayedFlow);
      Array.from(bars.children).forEach((button,m) => {
        const label = t(months[m])+' · '+displayedFlow[m].toFixed(1)+'% '+t('годового стока');
        button.title = label; button.setAttribute('aria-label',label);
        button.setAttribute('aria-pressed',String(m === month()));
        button.firstChild.style.height = (32*displayedFlow[m]/peak)+'px';
      });
    }
    const show = active(), m = month(), key = layer();
    $('season-legend').hidden = !show;
    const soilNote = $('season-soil-note');
    soilNote.hidden = !show || !landLayer(key);
    if (!soilNote.hidden) soilNote.textContent = key === 'snow' ? t('Запас воды в снеге к концу месяца. За год показан средний запас.') : key === 'soil'
      ? t('100% — полный запас воды для корней. Месяц показывает запас к его концу, год — среднее.')
      : t('Сколько воды могли бы испарить почва и растения при достаточном запасе влаги.');
    $('season-month').disabled = !cl?.seasons;
    const plot = show && point >= 0 && point < cl.land.length && (key !== 'sst' || cl.ocean?.kind[point]) &&
      (!landLayer(key) || cl.land[point]);
    $('season-chart').hidden = $('season-values').hidden = !plot;
    if (!show) {
      overlay = null; pixels = null; cachedClimate = null; cachedPoint = -1;
      $('season-point').textContent = '';
      return;
    }
    const changed = cl !== cachedClimate || m !== cachedMonth || key !== cachedLayer;
    if (changed) overlay = buildOverlay(cl,key,m);
    if (plot && (changed || cachedPoint !== point)) drawChart(cl,point,m);
    $('season-point').textContent = plot ? t('Точка карты ({x}, {y})', AF.SeasonView.point) +
      (key === 'snow' ? ' · '+snowSummary(cl,point,m) : soilLayer(key) ? ' · ' + soilSummary(cl,point,m) : '') :
      t(key === 'sst' ? 'Выберите точку на воде.' : landLayer(key) ? 'Выберите точку на суше.' : 'Нажмите на карту, чтобы посмотреть год в этой точке.');
    cachedClimate = cl; cachedMonth = m; cachedLayer = key; cachedPoint = point;
  }

  AF.SeasonView = {
    bind(redraw, lookupRiver) {
      riverAt = lookupRiver;
      $('season-tilt').oninput = () => { $('season-tilt-val').textContent = $('season-tilt').value + '°'; };
      months.forEach((name,m) => {
        const option = new Option(t(name),m);
        option.dataset.i18n = name; $('season-month').add(option);
        const button = document.createElement('button');
        button.type = 'button'; button.append(document.createElement('i'),String(m+1));
        button.onclick = () => { $('season-month').value=String(m); refresh(); redraw(); };
        $('river-months').append(button);
      });
      $('climate-inspect').onclick = () => {
        inspecting=!inspecting;
        if (inspecting || layer() === 'wind') $('season-layer').value='';
        selection=branch=branchField=null;
        refresh(); redraw();
      };
      $('season-month').onchange = () => { refresh(); redraw(); };
      $('season-layer').onchange = () => { inspecting=layer() === 'wind'; selection=branch=branchField=null; refresh(); redraw(); };
    },
    sync(doc, section) {
      const newDoc = doc !== activeDoc;
      if (newDoc) {
        activeDoc = doc;
        point = -1;
        $('season-month').value = '-1';
      }
      const seasons = doc?.climate?.seasons;
      if (!seasons) $('season-month').value = '-1';
      const select = $('season-layer');
      const allowed = sectionLayers[section] || [];
      const supported = {temp: seasons, precip: seasons, wind: doc?.climate, sst: seasons?.surface,
        soil: seasons?.soil, pet: seasons?.soil, snow: seasons?.snow};
      for (const option of select.options) {
        if (option.value) option.hidden = option.disabled = !(allowed.includes(option.value) && supported[option.value]);
      }
      const baseName = section === 'currents' ? 'Атлас течений' : 'Обычная карта';
      select.options[0].textContent = t(baseName);
      select.options[0].dataset.i18n = baseName;
      if (newDoc || section !== activeSection || select.selectedOptions[0]?.disabled) {
        activeSection = section;
        inspecting = false;
        selection = branch = branchField = null;
        select.value = section === 'air' && seasons ? 'temp' : section === 'inland' && seasons?.soil ? 'soil' : '';
      }
      $('season-tilt-field').hidden = !seasons;
      $('climate-upgrade').hidden = !doc?.climate || (doc.climate.version === AF.Climate.VERSION &&
        (!seasons || seasons.version === AF.Climate.SEASON_VERSION));
      $('season-controls').closest('fieldset').hidden = !seasons && section !== 'air';
      $('season-controls').hidden = !doc?.climate;
      $('season-enable').hidden = !!seasons;
      $('season-enable').disabled = !doc?.climate;
      if (seasons) {
        $('season-tilt').value = seasons.tilt;
        $('season-tilt-val').textContent = seasons.tilt + '°';
      }
      refresh();
    },
    select(x,y) {
      if (inspecting) {
        if (cellAt(x,y)>=0) { selection={x,y}; branch=branchField=null; refresh(); }
        return true;
      }
      if (!active()) return false;
      const i = cellAt(x,y);
      if (i >= 0) { point=i; refresh(); }
      return true;
    },
    closeLayer() {
      if (inspecting) {
        inspecting=false; selection=branch=branchField=null;
        if (layer() === 'wind') $('season-layer').value = '';
        refresh(); return true;
      }
      if (!active()) return false;
      $('season-layer').value = '';
      refresh();
      return true;
    },
    tip(x,y) {
      const i = active() ? cellAt(x,y) : -1;
      if (i < 0) return '';
      const m = month(), cl = activeDoc.climate;
      if (layer() === 'snow') return cl.land[i] ? snowSummary(cl,i,m) : t('Выберите точку на суше.');
      if (soilLayer(layer())) return cl.land[i] ? soilSummary(cl,i,m) : t('Выберите точку на суше.');
      if (layer() === 'sst') {
        if (!cl.ocean.kind[i]) return t('Выберите точку на воде.');
        const water = value(cl,i,'sst',m), anomaly = water - AF.Climate.surfaceTemperature(cl,i,m,true);
        const diff = (anomaly > 0 ? '+' : '') + anomaly.toFixed(1);
        return t(m < 0 ? 'За год' : months[m]) + ' · ' + t('Температура воды') + ' ' +
          water.toFixed(1) + ' °C · ' + t('Отклонение от широтной нормы') + ' ' + diff + ' °C';
      }
      return t(m < 0 ? 'За год' : months[m]) + ' · ' + value(cl,i,'temp',m).toFixed(1) + ' °C · ' +
        value(cl,i,'precip',m).toFixed(1) + ' ' + t(m < 0 ? 'мм/год' : 'мм/мес');
    },
    get point() {
      if (inspecting) return selection;
      if (!active() || point < 0) return null;
      const cl=activeDoc.climate;
      return { x: Math.min(activeDoc.w-1,Math.floor((point%cl.gw+0.5)*cl.cell)),
        y: Math.min(activeDoc.h-1,Math.floor((Math.floor(point/cl.gw)+0.5)*cl.cell)) };
    },
    get overlay() { return overlay; },
    get inspection() {
      return inspecting && activeDoc ? {wind:activeSection === 'air', month:activeDoc.climate.seasons ? month() : -1,path:branch?.path} : null;
    }
  };
})();
