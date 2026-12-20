'use strict';

// Координаты в плане измеряются в половинах клетки, как у кварталов.
(() => {
  const length = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  function area(r) {
    let sum = 0;
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) sum += r[j] * r[i + 1] - r[i] * r[j + 1];
    return Math.abs(sum / 2);
  }

  // Отступаем от внешнего края первых кварталов. На уступе нужен больший
  // запас. Узкий перешеек и противоположный берег не попадают в старое ядро.
  function build(site, cells, connected, contours, vertices, bridge, pier) {
    const { n, land, height, centerIndex } = site;
    const core = connected(cells, 1);
    const inside = core.slice();
    for (let k = n; k < core.length - n; k++) {
      if (!core[k]) continue;
      for (let dy = -3; dy <= 3 && inside[k]; dy++) for (let dx = -3; dx <= 3; dx++) {
        if (dx * dx + dy * dy > 10) continue;
        const q = k + dy * n + dx;
        if (!land[q] || Math.abs(height[q] - height[k]) > 9) { inside[k] = 0; break; }
      }
    }
    if (!inside[centerIndex]) return;
    const rings = contours(connected(inside, 1), Boolean);
    const ring = rings.sort((a, b) => area(b) - area(a))[0];
    if (!ring || area(ring) < 275) return;
    const outline = vertices(ring, 1.05);
    if (outline.length < 3) return;
    const roads = connected(cells, 2), samples = [], entrances = [];
    const at = (x, y) => Math.round(y) * n + Math.round(x);
    const landing = item => item && [(item.ring[0] + item.ring[2]) / 4, (item.ring[1] + item.ring[3]) / 4];
    const bridgeEnd = landing(bridge), pierEnd = landing(pier);
    let walk = 0;
    for (let i = 0; i < outline.length; i++) {
      const a = outline[i], b = outline[(i + 1) % outline.length];
      const count = Math.ceil(length(a, b) * 2);
      for (let j = 0; j < count; j++) {
        const point = t => [a[0] + (b[0] - a[0]) * t / count, a[1] + (b[1] - a[1]) * t / count];
        const p = point(j + .5), [x, y] = p, edge = length(a, b);
        const tx = (b[0] - a[0]) / edge, ty = (b[1] - a[1]) / edge;
        const side = inside[at(x - ty * 2, y + tx * 2)] ? 1 : -1;
        const normal = d => at(x - side * ty * d, y + side * tx * d);
        const dry = [0, .7, -.7].every(d => land[normal(d)] && Math.abs(height[normal(d)] - height[normal(0)]) < 10);
        const nearBridge = bridgeEnd && length(p, bridgeEnd);
        const nearPier = pierEnd && length(p, pierEnd) < 2.8;
        const sample = { start: point(j), end: point(j + 1), edge: i, distance: walk + edge / count / 2, dry, nearPier };
        samples.push(sample);
        walk += edge / count;
        if (!dry || nearPier) continue;
        const isBridge = bridge && nearBridge < 6 && roads[normal(1)];
        const approach = [1, 2, 3, 4, 5, 7].filter(d => roads[normal(d)]).length;
        if (!isBridge && (!land[normal(-2)] || !roads[normal(1)] || approach < 4)) continue;
        // Два края ворот выходят за края улицы. На параллельной берегу
        // улице ширину отсчитываем поперёк моста, а не вдоль набережной.
        let half = 2;
        if (isBridge) half = Math.hypot(bridge.ring[0] - bridge.ring[2], bridge.ring[1] - bridge.ring[3]) / 4 + 1.25;
        else while (half < 5 && [-1, 1].some(s => roads[at(x - side * ty * 2 + s * tx * half,
          y + side * tx * 2 + s * ty * half)])) half++;
        entrances.push({ distance: sample.distance, half: half + .5, score: isBridge ? 30 - nearBridge : approach - half * .06 });
      }
    }
    const arc = (a, b) => Math.min(Math.abs(a - b), walk - Math.abs(a - b));
    const chosen = [];
    for (const gate of entrances.sort((a, b) => b.score - a.score)) {
      if (chosen.every(other => arc(gate.distance, other.distance) > Math.max(16, walk * .14))) chosen.push(gate);
    }
    const groups = [];
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      const gate = chosen.some(g => arc(s.distance, g.distance) <= g.half);
      const type = !s.dry || s.nearPier ? 'break' : gate ? 'gate' : 'wall';
      let group = groups.at(-1);
      if (group?.type !== type) {
        group = { type, points: [s.start] };
        groups.push(group);
      } else if (s.edge === samples[i - 1].edge) group.points.pop();
      group.points.push(s.end);
    }
    if (groups.length > 1 && groups[0].type === groups.at(-1).type) {
      groups[0].points = groups.pop().points.slice(0, -1).concat(groups[0].points);
    }
    const runs = [], gates = [];
    for (const { type, points } of groups) {
      const span = points.slice(1).reduce((sum, p, i) => sum + length(points[i], p), 0);
      const encode = pts => pts.flat().map(v => Math.round(v * 2000) / 1000);
      if (type === 'wall' && span >= 1.5) runs.push(encode(points));
      if (type === 'gate' && span >= 2) gates.push(encode([points[0], points.at(-1)]));
    }
    if (runs.length && gates.length) return { runs, gates };
  }

  function shift(walls, offset) {
    const move = lines => lines.map(line => line.map(v => Math.round((v + offset) * 1000) / 1000));
    return { runs: move(walls.runs), gates: move(walls.gates) };
  }

  // При росте снаружи к прежней улице может подойти новая. Прорезаем проход
  // только там, где улица действительно продолжается поперёк линии с двух сторон.
  function openStreets(walls, cells, n) {
    const runs = [], gates = walls.gates.slice();
    const street = (x, y) => cells[Math.round(y / 2) * n + Math.round(x / 2)] >= 2;
    for (const line of walls.runs) {
      const groups = [];
      for (let i = 2; i < line.length; i += 2) {
        const ax = line[i - 2], ay = line[i - 1], dx = line[i] - ax, dy = line[i + 1] - ay;
        const len = Math.hypot(dx, dy), count = Math.ceil(len);
        for (let j = 0; j < count; j++) {
          const x = ax + dx * (j + .5) / count, y = ay + dy * (j + .5) / count;
          const road = street(x, y) && [-1, 1].every(side => [2, 4].every(d =>
            street(x - side * d * dy / len, y + side * d * dx / len)));
          let group = groups.at(-1);
          if (group?.road !== road) {
            group = { road, path: [ax + dx * j / count, ay + dy * j / count] };
            groups.push(group);
          } else if (j) group.path.length -= 2;
          group.path.push(ax + dx * (j + 1) / count, ay + dy * (j + 1) / count);
        }
      }
      for (const group of groups) {
        const p = group.path.map(v => Math.round(v * 1000) / 1000);
        if (!group.road) runs.push(p);
        else if (Math.hypot(p[0] - p.at(-2), p[1] - p.at(-1)) >= 7) gates.push(p.slice(0, 2).concat(p.slice(-2)));
      }
    }
    return runs.length ? { runs, gates } : undefined;
  }

  // Резервируем только пятно частокола и столбов ворот. Разрыв между
  // столбами остаётся улицей, в том числе в ручном редакторе.
  function reserve(cells, walls, step) {
    if (!walls) return;
    const n = Math.sqrt(cells.length);
    function strip(ax, ay, bx, by, radius) {
      const dx = bx - ax, dy = by - ay, d2 = dx * dx + dy * dy;
      const left = Math.max(0, Math.ceil((Math.min(ax, bx) - radius) / step));
      const right = Math.min(n - 1, Math.floor((Math.max(ax, bx) + radius) / step));
      const top = Math.max(0, Math.ceil((Math.min(ay, by) - radius) / step));
      const bottom = Math.min(n - 1, Math.floor((Math.max(ay, by) + radius) / step));
      for (let j = top; j <= bottom; j++) for (let i = left; i <= right; i++) {
        const k = j * n + i;
        if (cells[k] !== 1 && cells[k] !== 3) continue;
        const x = i * step - ax, y = j * step - ay;
        const t = d2 ? Math.max(0, Math.min(1, (x * dx + y * dy) / d2)) : 0;
        if (Math.hypot(x - t * dx, y - t * dy) <= radius) cells[k] = 0;
      }
    }
    for (const line of walls.runs) for (let i = 2; i < line.length; i += 2) {
      strip(line[i - 2], line[i - 1], line[i], line[i + 1], 3.4);
    }
    for (const gate of walls.gates) for (const i of [0, 2]) strip(gate[i], gate[i + 1], gate[i], gate[i + 1], 3.4);
  }

  function valid(walls, extent) {
    if (walls === undefined) return true;
    const line = p => Array.isArray(p) && p.length >= 4 && p.length % 2 === 0 && p.every(v => Number.isFinite(v) && v >= 0 && v <= extent);
    return walls && (walls.material === undefined || walls.material === 'wood' || walls.material === 'stone') &&
      Array.isArray(walls.runs) && walls.runs.length > 0 && walls.runs.every(line) &&
      Array.isArray(walls.gates) && walls.gates.length > 0 && walls.gates.every(p => line(p) && p.length === 4);
  }

  // Башня выступает от проезда к стене. Радиус 2,4 со смещением 0,9
  // укладывается в резерв 3,4 и оставляет тот же просвет, что деревянный столб.
  function stoneTower(ctx, side, pixels) {
    ctx.translate(side * .9, 0);
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const angle = (i + .5) * Math.PI / 4;
      const x = 2.4 * Math.cos(angle), y = 2.4 * Math.sin(angle);
      if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = '#4a4943'; ctx.fill();
    if (pixels < .65) return;
    ctx.scale(.84, .84);
    ctx.beginPath(); ctx.arc(0, 0, 2.25, 0, Math.PI * 2);
    ctx.fillStyle = '#beb9a3'; ctx.fill();
    ctx.beginPath(); ctx.arc(0, 0, 1.4, 0, Math.PI * 2);
    ctx.fillStyle = '#827e6d'; ctx.fill();
    if (pixels >= 1.5) {
      ctx.fillStyle = '#e2d7b8';
      for (let i = 0; i < 8; i++) {
        ctx.fillRect(-.51, -2.16, 1.02, .60);
        ctx.rotate(Math.PI / 4);
      }
      ctx.fillStyle = '#605b50'; ctx.fillRect(-.55, -.44, 1.1, .88);
    }
  }

  function draw(ctx, walls, pixels) {
    if (!walls) return;
    ctx.save();
    ctx.beginPath();
    for (const run of walls.runs) {
      ctx.moveTo(run[0], run[1]);
      for (let i = 2; i < run.length; i += 2) ctx.lineTo(run[i], run[i + 1]);
    }
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    const stone = walls.material === 'stone';
    ctx.lineWidth = stone ? 3.9 : 2.7;
    ctx.strokeStyle = stone ? '#545650' : '#544334'; ctx.stroke();
    if (stone) {
      ctx.lineWidth = 2.85; ctx.strokeStyle = '#a8a693'; ctx.stroke();
      if (pixels >= 1) {
        // Зубцы по обеим сторонам боевого хода, с разборчивым силуэтом вдали.
        ctx.lineCap = 'butt'; ctx.setLineDash([1.45, 1.1]);
        ctx.lineWidth = 3.35; ctx.strokeStyle = '#d5ccb1'; ctx.stroke();
        ctx.setLineDash([]); ctx.lineWidth = 1.25; ctx.strokeStyle = '#888878'; ctx.stroke();
      }
    } else if (pixels >= .8) {
      ctx.lineWidth = 1.65; ctx.strokeStyle = '#a18158'; ctx.stroke();
      ctx.lineWidth = 1.75; ctx.lineCap = 'butt'; ctx.setLineDash([.4, 1.45]);
      ctx.strokeStyle = '#72563d'; ctx.stroke();
    }
    for (const gate of walls.gates) {
      const angle = Math.atan2(gate[3] - gate[1], gate[2] - gate[0]);
      for (const i of [0, 2]) {
        ctx.save(); ctx.translate(gate[i], gate[i + 1]); ctx.rotate(angle);
        if (stone) stoneTower(ctx, i === 0 ? -1 : 1, pixels);
        else {
          ctx.fillStyle = '#514132'; ctx.fillRect(-1.5, -1.85, 3, 3.7);
          ctx.fillStyle = '#b29268'; ctx.fillRect(-1.04, -1.38, 2.08, 2.76);
          ctx.fillStyle = '#816447'; ctx.fillRect(0, -1.38, 1.04, 2.76);
        }
        ctx.restore();
      }
    }
    ctx.restore();
  }
  const apiCityWalls = { build, shift, openStreets, reserve, valid, draw };
  if (typeof window !== 'undefined') window.AF.CityWalls = apiCityWalls;
  else if (typeof module !== 'undefined') module.exports = apiCityWalls;
  else self.AF.CityWalls = apiCityWalls;
})();
