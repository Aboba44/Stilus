'use strict';

// Клетки генератора и контуры сохранённого плана различаются масштабом вдвое.
(() => {
  const BLOCK = 1, STREET = 2, SQUARE = 3;
  const names = {
    stalls: 'Торговый ряд', well: 'Колодец', garden: 'Сад', inn: 'Постоялый двор', stable: 'Конюшня',
    smithy: 'Кузница', pier: 'Рыбацкий причал', warehouse: 'Пакгауз', exchange: 'Торговая палата',
    townHall: 'Ратуша', pottery: 'Гончарная мастерская', dyer: 'Красильня', boatShed: 'Лодочный сарай',
    fishMarket: 'Рыбный рынок', watchtower: 'Дозорная башня', barracks: 'Казармы', chapel: 'Часовня'
  };
  const characters = ['trade', 'craft', 'port', 'fortified'];
  const directions = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  const outline = lot => lot.corners.slice(0, 4).concat(lot.yard.slice(4));
  const centre = r => [(r[0] + r[2] + r[4] + r[6]) / 4, (r[1] + r[3] + r[5] + r[7]) / 4];

  function frame(n, x, y, dx, dy) {
    function index(u, v) {
      const i = x + u * dx - v * dy, j = y + u * dy + v * dx;
      return i > 0 && j > 0 && i < n - 1 && j < n - 1 ? j * n + i : -1;
    }
    const ring = points => points.flatMap(([u, v]) => [2 * (x + u * dx - v * dy), 2 * (y + u * dy + v * dx)]);
    return { index, ring };
  }

  function deck(f, first, last, half) {
    return f.ring([[first, -half], [first, half], [last, half], [last, -half]]);
  }

  function bounds(r) {
    return [Math.min(r[0], r[2], r[4], r[6]), Math.min(r[1], r[3], r[5], r[7]),
      Math.max(r[0], r[2], r[4], r[6]), Math.max(r[1], r[3], r[5], r[7])];
  }
  function intersects(a, b) {
    return a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
  }

  // Ищем от берега назад до связанной улицы, вперёд — до места под два ряда домов.
  // Стоимость учитывает пролёт, длину подъезда, перепад высот и расстояние до центра.
  function crossing(site, cells, fixed, roads, form, seed, objects) {
    const { n, land, water, height } = site, mid = (n - 1) / 2;
    const road = form === 'road' || (form !== 'coastal' && (seed >>> 0) % 3 !== 0);
    const half = road ? 2 : 1;
    // Берега улицы осваиваются по отдельности. Длина рядов и ширина дворов
    // меняют силуэт слободы, а размеры фасадов остаются в масштабе города.
    let randomState = Math.imul(seed ^ 0x731af5, 0x45d9f3b) >>> 0;
    const roll = count => {
      randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0;
      return Math.floor(randomState / 4294967296 * count);
    };
    const rows = [-1, 1].map(side => {
      const start = roll(4), firstWidth = 4 + roll(3), second = start + firstWidth + 2 + roll(3);
      const end = second + 4 + roll(3);
      return { side, start, end, depth: 7 + roll(3), plots: [[start + 1, start + firstWidth], [second, end]] };
    });
    const depth = Math.max(...rows.map(row => row.depth));
    const length = Math.max(...rows.map(row => row.end)) + 2;
    const rowWidth = (row, along) => along >= row.start && along <= row.end + 1 ? half + row.depth : half;
    const obstructions = objects.filter(o => o.kind === 'pier').map(o => bounds(o.ring));
    let best = null;
    for (let k = 0; k < land.length; k++) {
      if (!land[k]) continue;
      for (const [dx, dy] of directions) {
        const step = dx + dy * n;
        if (water[k + step] !== 2) continue;
        const x = k % n, y = Math.floor(k / n), f = frame(n, x, y, dx, dy);
        // В косом русле края настила выходят на берег в разных точках.
        let first = 0, last = 0, suitable = true;
        for (let v = -half; v <= half && suitable; v++) {
          let start = -half - 2, end;
          if (!land[f.index(start, v)]) { suitable = false; break; }
          while (start <= half + 2 && land[f.index(start, v)]) start++;
          end = start;
          while (end <= 18 && water[f.index(end, v)] === 2) end++;
          if (end === start || end > 18 || !land[f.index(end, v)]) suitable = false;
          first = Math.min(first, start - 1);
          last = Math.max(last, end);
        }
        if (!suitable || last - first > 18) continue;
        let join = first;
        while (join >= first - 20 && !roads[f.index(join, 0)]) join--;
        if (join < first - 20) continue;
        // У косого берега дальний угол первого двора оказывается ближе к воде,
        // чем ось улицы. Отодвигаем оба ряда до общей сухой линии фасадов.
        let setback = 2;
        while (setback <= 13 && ![-1, 1].every(side =>
          land[f.index(last + setback, (half + depth) * side)])) setback++;
        if (setback > 13) continue;
        const streetEnd = setback + length;
        const footprint = bounds(deck(f, join, last + streetEnd, half + depth));
        if (obstructions.some(box => intersects(footprint, box))) continue;
        let low = height[k], high = low;
        for (let u = join; u <= last + streetEnd && suitable; u++) {
          const along = u - last - setback;
          for (let v = -rowWidth(rows[0], along); v <= rowWidth(rows[1], along); v++) {
            const i = f.index(u, v);
            if (i < 0 || (u <= first || u >= last ? !land[i] : !land[i] && water[i] !== 2) ||
                (u >= last && cells[i]) || fixed[i] === BLOCK || cells[i] === SQUARE) {
              suitable = false; break;
            }
            if (land[i]) { low = Math.min(low, height[i]); high = Math.max(high, height[i]); }
          }
        }
        if (!suitable || high - low > 13) continue;
        const score = last - first + (first - join) * .9 + (high - low) * 1.5 + Math.hypot(x - mid, y - mid) * .12;
        if (!best || score < best.score) best = { score, f, join, first, last, setback, streetEnd };
      }
    }
    if (!best) return null;
    const { f, first, last, setback, streetEnd } = best;
    let join = best.join;
    // Первая найденная улица иногда тянется узкой полосой по самой кромке
    // берега. Доводим съезд вглубь до улицы за прибрежным кварталом.
    for (let u = join - 1; u >= first - 14; u--) {
      let clear = true;
      for (let v = -half; v <= half; v++) {
        const k = f.index(u, v);
        if (!land[k] || fixed[k] === BLOCK || Math.abs(height[k] - height[f.index(first, 0)]) > 10) clear = false;
      }
      if (!clear) break;
      if (u <= first - 6 && roads[f.index(u, 0)]) { join = u; break; }
    }
    for (let u = join; u <= last + streetEnd; u++) {
      const along = u - last - setback;
      for (let v = -rowWidth(rows[0], along); v <= rowWidth(rows[1], along); v++) {
        const k = f.index(u, v);
        if (land[k] && cells[k] !== SQUARE) cells[k] = Math.abs(v) <= half ? STREET : BLOCK;
      }
    }
    // У первых дворов гарантированный уличный фасад, даже на косом берегу.
    const lots = [];
    for (const { side, depth: plotDepth, plots } of rows) {
      for (const [from, to] of plots) {
        const a = last + setback + from, b = last + setback + to;
        const row = (near, far) => {
          const left = side > 0 ? b : a, right = side > 0 ? a : b;
          return f.ring([[left, side * near], [right, side * near], [right, side * far], [left, side * far]]);
        };
        const wall = half + plotDepth - 3;
        lots.push({ rank: from === plots[0][0] ? 0 : .36, corners: row(half + 1, wall), yard: row(wall, half + plotDepth - .7) });
      }
    }
    return { bridge: { kind: road ? 'road' : 'foot', ring: deck(f, first - .4, last + .4, half + .35) },
      lots, tip: f.index(last + streetEnd, 0) };
  }

  // Настил начинается у улицы. Сухой подъезд резервируем до раздачи дворов.
  function pier(site, cells, fixed, bridge, seed) {
    const { n, land, water, height } = site, mid = (n - 1) / 2;
    const bridgeBox = bridge && bounds(bridge.ring);
    let best;
    for (let k = 0; k < land.length; k++) {
      if (!land[k]) continue;
      for (const [dx, dy] of directions) {
        if (!water[k + dx + dy * n]) continue;
        const x = k % n, y = Math.floor(k / n), f = frame(n, x, y, dx, dy);
        let join = 0;
        while (join >= -12 && cells[f.index(join, 0)] !== STREET) join--;
        if (join < -12) continue;
        let valid = true;
        for (let u = Math.min(join, -2); u <= 5 && valid; u++) for (let v = -1; v <= 1; v++) {
          const i = f.index(u, v);
          if (i < 0 || (u <= -2 && !land[i]) || (u >= 2 && !water[i]) || (!land[i] && !water[i]) ||
              (land[i] && (fixed[i] === BLOCK || cells[i] === SQUARE || Math.abs(height[k] - height[i]) > 9))) {
            valid = false; break;
          }
        }
        if (!valid || (bridgeBox && intersects(bridgeBox, bounds(deck(f, Math.min(join, -2), 5, 2))))) continue;
        const score = Math.hypot(x - mid, y - mid) * .4 - join + ((k ^ seed) & 7) * .06;
        if (!best || score < best.score) best = { f, join, score };
      }
    }
    if (!best) return null;
    for (let u = Math.min(best.join, -2); u < 2; u++) for (let v = -1; v <= 1; v++) {
      const i = best.f.index(u, v);
      if (land[i]) cells[i] = STREET;
    }
    return { kind: 'pier', ring: deck(best.f, -2, 5, 1.25) };
  }

  function cityCharacter(requested, form, hasPier, seed) {
    if (characters.includes(requested)) return requested;
    if (form === 'market') return 'trade';
    if (hasPier) return 'port';
    if (form === 'road' || form === 'terraced') return 'craft';
    return ['trade', 'fortified', 'craft'][(seed >>> 0) % 3];
  }

  function placeObjects(objects, lots, start, form, site, seed, character, bankSquare, wards, landmarks) {
    const { n, land } = site;
    const reserved = new Set(), mid = n - 1;
    const byKind = kind => objects.find(obj => obj.kind === kind);
    const port = byKind('pier');
    const candidates=[];
    for (let i=start;i<lots.length;i++) {
      const r=outline(lots[i]), [x,y]=centre(r);
      const width=Math.hypot(r[2]-r[0],r[3]-r[1]);
      candidates.push({i,x,y,width,district:wards?.kindAt(x/2,y/2)});
    }
    function place(kind, target, radius, preferLarge = false, waterfront = false, district) {
      if (!district && byKind(kind)) return;
      let best = -1, min = Infinity;
      for (const lot of candidates) {
        const {i,x,y,width}=lot;
        if (district && (lot.district!==district || Math.abs(x-target[0])>radius ||
            Math.abs(y-target[1])>radius)) continue;
        if (reserved.has(i)) continue;
        const d = Math.hypot(x - target[0], y - target[1]);
        if (d > radius || width < (preferLarge ? 7 : 4)) continue;
        if (waterfront) {
          let dry = true;
          const steps = Math.max(1, Math.ceil(d / 2));
          for (let j = 0; j <= steps; j++) {
            const px = Math.round((target[0] + (x - target[0]) * j / steps) / 2);
            const py = Math.round((target[1] + (y - target[1]) * j / steps) / 2);
            if (!land[py * n + px]) { dry = false; break; }
          }
          if (!dry) continue;
        }
        const score = d - Math.min(width, 14) * (preferLarge ? .8 : .2);
        if (score < min) { best = i; min = score; }
      }
      if (best >= 0) {
        reserved.add(best);
        objects.push({ kind, ring: outline(lots[best]) });
      }
    }
    if (port) {
      const r = port.ring, landing = [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2];
      place('warehouse', landing, 64, true, true);
      if (character === 'port') {
        place('boatShed', landing, 68, true, true);
        place('fishMarket', landing, 76, false, true);
      }
    }
    const square = [mid, mid];
    if (character === 'trade' || form === 'market') place('stalls', square, 54, true);
    place('well', square, 65);
    const angle = (seed * 2.4) % (2 * Math.PI);
    const outer = [mid + Math.cos(angle) * mid * .57, mid + Math.sin(angle) * mid * .57];
    const near = (kind, fallback) => byKind(kind) ? centre(byKind(kind).ring) : fallback;
    if (character === 'trade') {
      place('exchange', near('stalls', square), 54, true);
      if (n >= 201) place('townHall', square, 96, true);
    } else if (character === 'craft') {
      place('pottery', outer, mid * .7, true);
      if (n >= 201) place('dyer', near('pottery', outer), 76);
    } else if (character === 'fortified') {
      place('watchtower', outer, mid * .7);
      if (n >= 201) place('barracks', near('watchtower', outer), 86, true);
    }
    // Большой город получает второй центр на новой улице, за пределами старого ядра.
    if (n === 401) {
      const far = [mid - .69 * mid * Math.cos(angle), mid - .69 * mid * Math.sin(angle)];
      place('chapel', far, mid * .45, true);
      if (character !== 'trade') place('townHall', near('chapel', far), 66, true);
      else place('pottery', near('chapel', far), 66, true);
    }
    if (form === 'road') {
      place('inn', outer, mid * .65, true);
      const inn = byKind('inn');
      if (inn) place('stable', centre(inn.ring), 45, true);
    }
    place('garden', outer, mid * .68, true);
    if (form === 'road' || n > 101) place('smithy', byKind('stable') ? centre(byKind('stable').ring) : outer, 70);
    if (bankSquare) place(form === 'road' ? 'exchange' : 'inn', bankSquare, 33, true, true);
    // У площадей и слобод большой столицы есть собственные места притяжения.
    // Берём только свободный участок этого района с уже проверенным выходом.
    if (wards && n>=401) for (const p of wards.centres) {
      const x=2*p.x,y=2*p.y;
      const options=landmarks[p.kind];
      if (!options || Math.hypot(x-mid,y-mid)<135) continue;
      const pick=(seed ^ Math.imul(p.x,73856093) ^ Math.imul(p.y,19349663))>>>0;
      const kind=options[pick%options.length];
      const near=objects.some(o=>{
        const [a,b]=centre(o.ring);
        return Math.hypot(a-x,b-y)<(o.kind===kind?105:36);
      });
      if (!near) place(kind,[x,y],54,kind!=='well',false,p.kind);
    }
    return reserved;
  }

  function valid(plan) {
    const quad = r => Array.isArray(r) && r.length === 8 && r.every(v => Number.isFinite(v) && v >= 0 && v <= plan.extent);
    return (plan.character == null || characters.includes(plan.character)) &&
      (plan.objects == null || (Array.isArray(plan.objects) &&
      plan.objects.every(o => o && Object.hasOwn(names, o.kind) && quad(o.ring)))) &&
      (plan.bridge == null || (['foot', 'road'].includes(plan.bridge.kind) && quad(plan.bridge.ring)));
  }
  function hitWaterwork(plan, x, y) {
    return [plan.bridge, plan.objects?.find(o => o.kind === 'pier')].some(o => {
      if (!o) return false;
      const b = bounds(o.ring);
      return x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3];
    });
  }

  // Рисуем в единичном дворе. Первая сторона — фасад или начало настила.
  function symbol(ctx, { kind, ring: r }) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(r[0], r[1]);
    for (let i = 2; i < 8; i += 2) ctx.lineTo(r[i], r[i + 1]);
    ctx.closePath(); ctx.clip();
    ctx.transform(r[2] - r[0], r[3] - r[1], r[6] - r[0], r[7] - r[1], r[0], r[1]);
    const box = (x, y, w, h, color) => { ctx.fillStyle = color; ctx.fillRect(x, y, w, h); };
    const oval = (x, y, a, b, color) => {
      ctx.fillStyle = color; ctx.beginPath(); ctx.ellipse(x, y, a, b, 0, 0, Math.PI * 2); ctx.fill();
    };
    const roof = (x, y, w, h, light, dark) => {
      box(x, y, w, h, '#463b31'); box(x + .025, y + .025, w - .05, h * .44, light);
      box(x + .025, y + h * .49, w - .05, h * .45, dark);
    };
    if (kind === 'pier') {
      // Вид сверху. Узкий сход и поперечная площадка образуют Т.
      // Лодка занимает свободную воду внутри сохранённого контура причала.
      box(.10, 0, .36, .87, '#69503a');
      box(.14, 0, .28, .87, '#b59065');
      for (let i = 1; i < 8; i++) box(.14, i * .10, .28, .012, '#876648');
      box(.02, .83, .96, .17, '#75583e'); box(.05, .85, .90, .11, '#c09d72');
      for (const x of [.06, .84]) box(x, .84, .08, .12, '#504034');
      ctx.beginPath(); ctx.moveTo(.70, .25); ctx.bezierCurveTo(.94, .36, .93, .64, .79, .76);
      ctx.quadraticCurveTo(.69, .80, .60, .73); ctx.bezierCurveTo(.49, .55, .55, .36, .70, .25);
      ctx.fillStyle = '#4d4033'; ctx.fill();
      oval(.715, .54, .103, .181, '#c59c69');
      box(.61, .49, .21, .025, '#78583c'); box(.62, .61, .19, .025, '#78583c');
      ctx.beginPath(); ctx.moveTo(.70, .27); ctx.lineTo(.38, .19);
      ctx.strokeStyle = '#765f48'; ctx.lineWidth = .018; ctx.stroke();
    } else if (kind === 'foot' || kind === 'road') {
      const stone = kind === 'road';
      box(0, 0, 1, 1, stone ? '#857668' : '#6c5140');
      box(.11, 0, .78, 1, stone ? '#cbbaa0' : '#b48e65');
      const length = Math.hypot(r[6] - r[0], r[7] - r[1]);
      const count = Math.max(3, Math.round(length / (stone ? 3.5 : 2)));
      for (let i = 0; i < count; i++) {
        box(.09, i / count, .82, .14 / count, stone ? '#9f907d' : '#74573e');
        if (stone) box(i % 2 ? .32 : .65, i / count, .035, 1 / count, '#a79a86');
      }
      for (const x of [.03, .85]) for (const y of [.03, .47, .91]) box(x, y, .12, .06, '#574435');
    } else if (kind === 'garden') {
      box(.04, .04, .92, .92, '#758060'); box(.46, .04, .09, .92, '#ceb995');
      for (const x of [.25, .74]) for (const y of [.21, .51, .8]) {
        oval(x, y, .15, .12, '#4b624c'); oval(x - .035, y - .025, .1, .078, '#95a16b');
      }
    } else if (kind === 'well') {
      box(.08, .09, .84, .82, '#cbbd9f'); oval(.50, .51, .33, .30, '#72695a');
      oval(.49, .48, .25, .22, '#d6c9ab'); oval(.49, .48, .17, .15, '#456568');
      box(.18, .44, .63, .055, '#624934');
    } else if (kind === 'stalls') {
      for (const y of [.08, .59]) {
        box(.06, y, .88, .31, '#574938');
        for (let i = 0; i < 6; i++) box(.07 + i * .143, y, .142, .25, i % 2 ? '#e1c997' : '#ab6450');
      }
    } else if (kind === 'inn') {
      roof(.05, .07, .88, .43, '#ac8061', '#785443'); roof(.58, .47, .35, .45, '#b78d6a', '#785443');
      box(.20, .57, .21, .17, '#b79b69');
    } else if (kind === 'stable') {
      roof(.05, .07, .9, .37, '#ab926d', '#77644a');
      box(.06, .54, .88, .35, '#8c7759'); box(.10, .58, .80, .27, '#c0a87c');
      for (const x of [.34, .64]) box(x, .55, .045, .32, '#806446');
    } else if (kind === 'smithy') {
      roof(.07, .12, .66, .69, '#756e61', '#514d47');
      oval(.73, .59, .20, .22, '#544a40'); oval(.73, .59, .105, .12, '#c47b46');
      box(.56, .14, .19, .24, '#453e38');
    } else if (kind === 'warehouse') {
      roof(.045, .08, .9, .61, '#88908a', '#596765');
      for (const x of [.12, .37, .68]) box(x, .76, .17, .16, '#876b47');
    } else if (kind === 'exchange' || kind === 'townHall') {
      const civic = kind === 'townHall';
      roof(.06, .21, .88, .53, civic ? '#919592' : '#ae7458', civic ? '#586569' : '#794d41');
      for (const x of [.13, .36, .59, .82]) box(x, .14, .045, .12, '#d4c3a1');
      if (civic) roof(.36, .32, .27, .30, '#aaa393', '#5c6360');
      else box(.12, .78, .72, .065, '#b9a176');
    } else if (kind === 'pottery' || kind === 'dyer') {
      roof(.05, .07, .85, .43, '#aa896a', '#675749');
      if (kind === 'pottery') {
        oval(.33, .70, .21, .20, '#a15e43'); oval(.33, .68, .09, .09, '#614b3c');
        for (const x of [.65, .81]) oval(x, .71, .063, .083, '#be8461');
      } else {
        for (const [x, color] of [[.21, '#737d9a'], [.51, '#8e625b'], [.79, '#77876b']]) {
          oval(x, .71, .13, .15, '#635744'); oval(x, .70, .095, .11, color);
        }
      }
    } else if (kind === 'boatShed' || kind === 'fishMarket') {
      roof(.08, .11, .79, .46, '#78938f', '#4a6466');
      if (kind === 'boatShed') {
        oval(.51, .76, .37, .12, '#624f3c'); oval(.51, .75, .29, .071, '#c2a578');
      } else {
        for (const x of [.12, .42, .72]) {
          box(x, .66, .19, .21, '#857158'); oval(x + .09, .75, .038, .08, '#c2c9bd');
        }
      }
    } else if (kind === 'watchtower' || kind === 'barracks') {
      box(.07, .08, .86, .82, '#9b9987');
      if (kind === 'watchtower') {
        box(.2, .19, .60, .59, '#555a53'); box(.30, .29, .40, .39, '#777b6e');
        for (const x of [.14, .70]) for (const y of [.14, .69]) box(x, y, .16, .16, '#c4bda6');
      } else {
        for (const y of [.15, .57]) roof(.11, y, .78, .28, '#81877c', '#555e58');
      }
    } else if (kind === 'chapel') {
      roof(.30, .08, .40, .83, '#8c868b', '#655e64'); roof(.11, .37, .78, .28, '#a29a95', '#6a6362');
      box(.43, .38, .15, .18, '#cabda1');
    }
    ctx.restore();
  }
  function draw(ctx, plan) {
    for (const obj of plan.objects || []) symbol(ctx, obj);
    if (plan.bridge) symbol(ctx, plan.bridge);
  }
  const apiCityDetails = { names, crossing, pier, cityCharacter, placeObjects, valid, hitWaterwork, draw };
  if (typeof window !== 'undefined') window.AF.CityDetails = apiCityDetails;
  else if (typeof module !== 'undefined') module.exports = apiCityDetails;
  else self.AF.CityDetails = apiCityDetails;
})();
