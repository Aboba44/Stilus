'use strict';

// Единицы расчёта — клетки. В сохранённых контурах две единицы на клетку.
// Новый стиль застройки можно описать другим набором этих же правил.
(() => {
  const profiles = {
    market: { name:'Торговый квартал', width:4.7, gap:.15, depth:7.5, built:.79, density:2.6, yard:'stall', roofs:['tile','tile','clay','slate'] },
    homes:  { name:'Жилой квартал', width:5.5, gap:.28, depth:8.6, built:.68, density:1.35, yard:'beds', roofs:['clay','tile','timber','slate'] },
    craft:  { name:'Ремесленная слобода', width:5.9, gap:.22, depth:9.6, built:.64, density:1.5, yard:'work', roofs:['timber','clay','clay','tile'] },
    poor:   { name:'Трущобы', width:3.75, gap:.12, depth:6.1, built:.8, density:3.5, yard:'shack', roofs:['straw','timber','straw','timber'] },
    manor:  { name:'Аристократический квартал', width:10.8, gap:.56, depth:12.5, built:.53, density:1.04, yard:'garden', roofs:['copper','slate','slate','tile'] },
    port:   { name:'Портовый квартал', width:6.4, gap:.21, depth:10, built:.76, density:1.65, yard:'work', roofs:['slate','timber','timber','tile'] },
    abbey:  { name:'Храмовый квартал', width:8.4, gap:.37, depth:11.5, built:.61, density:1.13, yard:'garden', roofs:['copper','slate','clay'] },
    guard:  { name:'Гарнизон', width:7.9, gap:.24, depth:9.5, built:.73, density:1.5, yard:'drill', roofs:['slate','slate','clay'] },
    farms:  { name:'Предместье', width:7.1, gap:.46, depth:12, built:.49, density:.88, yard:'farm', roofs:['straw','clay','straw','timber'] }
  };
  // Узнаваемые места новых районов за пределами исторического центра.
  const landmarks = {
    market:['stalls','exchange'], homes:['well','inn'], craft:['pottery','smithy','dyer'],
    poor:['well','inn'], manor:['garden'], port:['warehouse','fishMarket'],
    abbey:['chapel'], guard:['barracks','watchtower'], farms:['stable','well']
  };
  const kinds = Object.keys(profiles);
  const code = kind => kinds.indexOf(kind) + 1;
  function hash(seed, x, y) {
    let v = seed ^ Math.imul(Math.round(x * 32), 73856093) ^ Math.imul(Math.round(y * 32), 19349663);
    v = Math.imul(v ^ (v >>> 16), 0x21f0aaad);
    v = Math.imul(v ^ (v >>> 15), 0x735a2d97);
    return (v ^ (v >>> 15)) >>> 0;
  }

  // Уже застроенные территории сохраняют принадлежность при росте. За стенами
  // возникают новые центры, у которых своя область влияния. Вода разрывает
  // фронт роста. На дальнем берегу он стартует у конца моста.
  function grow(site, cells, seed, character, pier, tip, bankSquare, previous) {
    const { n, height } = site, mid = (n - 1) / 2;
    const field = new Uint8Array(cells.length);
    const queue = new Int32Array(cells.length);
    const plots = [], centres = [];
    const at = (x, y) => Math.round(x) + n * Math.round(y);
    let tail = 0;
    function start(k, kind) {
      if (!cells[k] || field[k]) return;
      field[k] = code(kind);
      queue[tail++] = k;
      centres.push({x:k % n, y:Math.floor(k / n), kind});
    }
    if (previous) {
      const gap = (n - previous.n) / 2;
      for (let i = 0; i < previous.field.length; i++) {
        if (!previous.field[i]) continue;
        const k = (Math.floor(i / previous.n) + gap) * n + i % previous.n + gap;
        field[k] = previous.field[i];
      }
    } else start(site.centerIndex, 'market');
    if (pier) {
      const r = pier.ring;
      start(at((r[0] + r[2]) / 4, (r[1] + r[3]) / 4), 'port');
    }
    if (tip != null) start(tip, 'homes');
    if (bankSquare) start(at(bankSquare[0] / 2, bankSquare[1] / 2), 'market');
    // Кандидат на центр должен лежать в настоящем квартале и иметь окрестность.
    for (let y = 2; y < n - 2; y += 3) for (let x = 2; x < n - 2; x += 3) {
      const k = x + y * n;
      if (field[k] || cells[k] !== 1) continue;
      let space = 0;
      for (const d of [1,-1,n,-n]) if (cells[k+2*d] === 1) space++;
      if (space < 2) continue;
      plots.push({ k, x, y, space, level:height[k] - height[site.centerIndex] });
    }
    const a = hash(seed, 9, 34) / 4294967296 * 2 * Math.PI;
    const targets = previous
      ? ['manor','homes','abbey','craft','poor','farms','homes','farms']
      : ['manor',character === 'fortified' ? 'guard' : 'homes','craft','poor'];
    if (character === 'trade') targets.push('market');
    if (character === 'craft') targets.push('craft');
    if (character === 'fortified' && previous) targets.push('guard');
    if (previous && n >= 401) {
      const count = n === 401 ? 10 : 34;
      const outer = ['homes','farms','craft','homes','poor','farms','manor'];
      for (let j = 0; j < count; j++) targets.push(outer[(j + (seed >>> 0)) % outer.length]);
    }
    if (pier && previous) targets.unshift('port');
    const spread = n === 101 ? 15 : n === 201 ? 19 : 27;
    for (let i = 0; i < targets.length; i++) {
      const kind = targets[i];
      const angle = a + (i < 4 && !previous ? i * 1.58 : i * 2.4) + (previous ? n / 31 : 0);
      const radius = mid * (kind === 'poor' || kind === 'farms' ? .81 : kind === 'market' ? .36 : .57);
      const tx = mid + Math.cos(angle) * radius, ty = mid + Math.sin(angle) * radius;
      let best, min = Infinity;
      for (const p of plots) {
        if (field[p.k]) continue;
        const water = pier && Math.hypot(p.x - pier.ring[0]/2, p.y - pier.ring[1]/2);
        if (kind === 'port' && water > 55) continue;
        const slope = Math.min(24, Math.max(-24, p.level));
        const aim = kind === 'port' ? water : Math.hypot(p.x - tx, p.y - ty);
        const estate = kind === 'manor' || kind === 'abbey';
        let cost = aim - (estate ? p.space * 3 + slope * .85 : kind === 'poor' ? -slope * .75 : 0);
        if (cost >= min) continue;
        for (const c of centres) {
          const d = (p.x-c.x)**2 + (p.y-c.y)**2;
          if (d < spread * spread) { cost = Infinity; break; }
          if (d < (spread * 1.7)**2) cost += spread * .65;
        }
        if (cost < min) { min = cost; best = p; }
      }
      if (best) start(best.k, kind);
    }
    // Граница старого города участвует наравне с новыми точками.
    if (previous) for (let k = 0; k < field.length; k++) {
      if (!field[k]) continue;
      if ((cells[k-1] && !field[k-1]) || (cells[k+1] && !field[k+1]) ||
          (cells[k-n] && !field[k-n]) || (cells[k+n] && !field[k+n])) queue[tail++] = k;
    }
    const offsets = [1,-1,n,-n,1+n,1-n,n-1,-n-1];
    for (let head = 0; head < tail; head++) {
      const k = queue[head];
      for (const d of offsets) {
        const j = k+d;
        if (!cells[j] || field[j]) continue;
        field[j] = field[k];
        queue[tail++] = j;
      }
    }
    for (let k = 0; k < field.length; k++) if (cells[k] && !field[k]) field[k] = code('homes');
    const kindAt=(x,y)=>kinds[field[at(x,y)]-1];
    return { n, field, centres, kindAt, profile(x,y) {
      return profiles[kinds[field[at(x,y)] - 1]] || profiles.homes;
    }};
  }

  function serialize({field}, seed, contours) {
    const wards = [];
    for (const kind of kinds) {
      const value = code(kind);
      if (field.includes(value)) wards.push({kind, rings:contours(field, v => v === value)});
    }
    return { v:1, style:'medieval', seed, wards };
  }
  function valid(town, extent) {
    if (town === undefined) return true;
    const seen = new Set();
    return town && extent <= 1600 && town.v === 1 && town.style === 'medieval' && Number.isInteger(town.seed) &&
      Array.isArray(town.wards) && town.wards.every(w => {
        if (!w || !kinds.includes(w.kind) || seen.has(w.kind)) return false;
        seen.add(w.kind);
        return Array.isArray(w.rings) && w.rings.every(r => Array.isArray(r) && r.length >= 6 &&
          !(r.length%2) && r.every(v => Number.isFinite(v) && v >= 0 && v <= extent));
      });
  }
  // Развёртка границ для частых запросов дворов и подсказок. Храним только
  // отрезки строк, не вторую маску города.
  const scans = new WeakMap();
  function index(town) {
    if (scans.has(town)) return scans.get(town);
    const rows = [];
    for (const {kind,rings} of town.wards) {
      const edges = [];
      for (const r of rings) for (let i = 0, j = r.length-2; i < r.length; j=i,i+=2) {
        const a = r[j+1], b = r[i+1];
        for (let y = Math.ceil(Math.min(a,b)); y < Math.max(a,b); y++) {
          (edges[y] ||= []).push(r[j] + (r[i] - r[j]) * (y-a)/(b-a));
        }
      }
      edges.forEach((row,y) => {
        row.sort((a,b)=>a-b);
        for (let i = 0; i < row.length-1; i+=2) (rows[y] ||= []).push([row[i],row[i+1],kind]);
      });
    }
    // В точке встречи трёх контуров marching squares остаётся полклетки.
    // Принадлежность определяет исходная клетка квартала.
    const lookup = (x,y) => rows[y]?.find(([a,b]) => x >= a && x < b)?.[2];
    const result = (x,y) => lookup(x,Math.round(y)) || lookup(Math.round(x/2)*2,Math.round(y/2)*2);
    scans.set(town, result);
    return result;
  }
  const api = { profiles, landmarks, hash, grow, serialize, index, valid };
  if (typeof window !== 'undefined') window.AF.CityQuarters = api;
  else if (typeof module !== 'undefined') module.exports = api;
  else self.AF.CityQuarters = api;
})();
