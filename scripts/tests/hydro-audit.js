'use strict';

/**
 * Аудит гидрографии на серии миров. --strict проверяет топологию, устья
 * и связь озёр. Теснота, извилистость и форма берега выводятся как метрики.
 *
 * Запуск:
 *   npm run hydro-audit
 *   node scripts/tests/hydro-audit.js --types=clusters,pangaea --seeds=1,7 --size=800x500
 *   node scripts/tests/hydro-audit.js --strict --summary --determinism
 *   node scripts/tests/hydro-audit.js --climate --lake-share=0.0002
 *   node scripts/tests/hydro-audit.js --climate-v6 --realistic --strict --summary
 *   node scripts/tests/hydro-audit.js --rebuild --climate --types=pangaea --seeds=1 --max-straight=24
 *   node scripts/tests/hydro-audit.js --size=1600x1000 --sheet=shots/hydro-before-after.png
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { createHash } = require('crypto');
const { execFileSync } = require('child_process');
const { encodePng } = require('../lib/png');

const root = path.resolve(__dirname, '..', '..');
const argv = process.argv.slice(2);
const value = (name, fallback) => {
  const p = '--' + name + '=';
  const hit = argv.find((a) => a.startsWith(p));
  return hit ? hit.slice(p.length) : fallback;
};
const strict = argv.includes('--strict');
const summary = argv.includes('--summary');
const latestClimate = argv.includes('--climate-v5') || argv.includes('--climate-v6');
const climate = latestClimate || argv.includes('--climate');
const preset = argv.includes('--realistic') ? 'realistic' : 'simple';
if (!latestClimate && preset === 'realistic') throw new Error('Укажите --climate-v6 или --climate-v5 для правдоподобного расчёта');
const determinism = argv.includes('--determinism');
const rebuild = argv.includes('--rebuild');
const maxStraight = Number(value('max-straight', 'Infinity'));
if (!(maxStraight > 0)) throw new Error('Порог прямого участка должен быть положительным числом');
const sheet = value('sheet', '');
const compare = argv.includes('--compare');
const ref = value('before', 'HEAD');
const [W, H] = value('size', '800x500').split('x').map(Number);
const seeds = value('seeds', '1,7,42').split(',').map(Number).filter(Number.isFinite);
const types = value('types', 'clusters,archipelago,supercontinent,pangaea').split(',').filter(Boolean);

global.window = {};
global.document = {
  createElement: () => ({
    width: 0, height: 0,
    getContext: () => ({
      createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
      putImageData: () => {}
    })
  })
};
for (const file of ['appearance.js', 'mapdoc.js', 'worldgen.js', 'tectonics.js', 'climate-transport.js', 'climate.js', 'ocean-flow.js', 'hydro.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(root, 'src', 'js', file), 'utf8'), { filename: file });
}
const AF = global.window.AF;
const { WorldGen, WorldTypes, Hydro, Tectonics } = AF;
const climateParams = latestClimate ? { v: argv.includes('--climate-v6') ? 6 : 5, seasonVersion: 5, tilt: 23.5, preset, quality: 'standard' }
  : climate ? { v: 2 } : null;
const lakeMinShare = Number(value('lake-share', Hydro.lakeMinShareFrom()));
if (!Number.isInteger(W) || !Number.isInteger(H) || W < 64 || H < 64 || !types.length || !seeds.length ||
    !Number.isFinite(lakeMinShare) || lakeMinShare < 0) throw new Error('Проверьте --size, --types, --seeds и --lake-share');
const panels = new Map();
const panelTitles = ['озеро без связи', 'пересечение', 'устье', 'кромка озера', 'прямая река'];

function loadBefore() {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._/@~^{}-]*$/.test(ref)) throw new Error('Неверная ревизия для сравнения: ' + ref);
  const oldWindow = { AF: { Climate: AF.Climate, Tectonics: AF.Tectonics } };
  for (const file of ['appearance.js', 'mapdoc.js', 'hydro.js']) {
    const src = `src/js/${file}`;
    const code = execFileSync('git', ['show', `${ref}:${src}`], { cwd: root, encoding: 'utf8' });
    vm.compileFunction(code, ['window', 'document'], { filename: src })(oldWindow, global.document);
  }
  return oldWindow.AF;
}
const beforeAF = sheet || compare ? loadBefore() : null;

function smoothRoute(pts, iterations) {
  let p = pts.map((q) => q.slice());
  for (let it = 0; it < iterations; it++) {
    if (p.length < 2) break;
    const out = [p[0]];
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[i], b = p[i + 1];
      out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]);
      out.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    out.push(p[p.length - 1]);
    p = out;
  }
  return p;
}

function orient(a, b, c) {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

function crosses(a, b, c, d) {
  const ab1 = orient(a, b, c), ab2 = orient(a, b, d);
  const cd1 = orient(c, d, a), cd2 = orient(c, d, b);
  return ab1 * ab2 < -1e-10 && cd1 * cd2 < -1e-10;
}

function pointSeg(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
  return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t);
}

function segDistance(a, b, c, d) {
  if (crosses(a, b, c, d)) return 0;
  return Math.min(pointSeg(a, c, d), pointSeg(b, c, d), pointSeg(c, a, b), pointSeg(d, a, b));
}

function visibleNetwork(hydro) {
  const segs = [];
  const routes = new Map();
  for (const r of hydro.rivers) {
    const pts = r.routeFinal ? (r.pts || []).map((q) => q.slice()) : smoothRoute(r.pts || [], 1);
    routes.set(r.id, pts);
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      segs.push({ river: r, i, a, b, x0: Math.min(a[0], b[0]), y0: Math.min(a[1], b[1]), x1: Math.max(a[0], b[0]), y1: Math.max(a[1], b[1]) });
    }
  }
  return { segs, routes };
}

function crowding(hydro, segs) {
  const near = Math.max(3, hydro.cell * 1.5);
  const bin = Math.max(8, near * 2);
  const grid = new Map();
  const seen = new Set();
  const nodes = new Map((hydro.nodes || []).map((n) => [n.id, [n.x, n.y]]));
  const parent = new Map(hydro.rivers.map((r) => [r.id, r.id]));
  const root = (id) => {
    let p = parent.get(id);
    while (p != null && p !== parent.get(p)) p = parent.get(p);
    return p == null ? id : p;
  };
  const join = (a, b) => {
    const ra = root(a), rb = root(b);
    if (ra !== rb) parent.set(ra, rb);
  };
  for (const r of hydro.rivers) {
    if (r.mouth && r.mouth.type === 'junction' && parent.has(r.mouth.parent)) join(r.id, r.mouth.parent);
    if (parent.has(r.deltaParent)) join(r.id, r.deltaParent);
  }
  const crossCells = new Set(), innerCells = new Set(), selfCells = new Set();
  const closeCells = new Set(), touching = new Set(), innerTight = new Set();
  const crossSamples = [], closeSamples = [];
  const halfWidth = (segment) => {
    const w = segment.river.w;
    return Array.isArray(w) ? (w[Math.min(w.length - 1, segment.i)] || 1) / 2 : (w || 1) / 2;
  };
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    seen.clear();
    const x0 = Math.floor(s.x0 / bin), x1 = Math.floor(s.x1 / bin);
    const y0 = Math.floor(s.y0 / bin), y1 = Math.floor(s.y1 / bin);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const k = x + ',' + y;
      for (const j of grid.get(k) || []) seen.add(j);
    }
    for (const j of seen) {
      const t = segs[j];
      const same = s.river === t.river;
      if (same && Math.abs(s.i - t.i) <= 1) continue;
      if (s.x0 - near > t.x1 || t.x0 - near > s.x1 || s.y0 - near > t.y1 || t.y0 - near > s.y1) continue;
      const connected = root(s.river.id) === root(t.river.id);
      const proper = crosses(s.a, s.b, t.a, t.b);
      const d = proper ? 0 : segDistance(s.a, s.b, t.a, t.b);
      if (d >= near) continue;
      const mx = (s.a[0] + s.b[0] + t.a[0] + t.b[0]) * 0.25;
      const my = (s.a[1] + s.b[1] + t.a[1] + t.b[1]) * 0.25;
      const zone = Math.floor(mx / bin) + ',' + Math.floor(my / bin);
      // Истинное пересечение считаем и внутри системы. Допускаем лишь
      // касание в объявленном узле (включая два притока в один узел).
      const atJoint = (a, b) => {
        if (a.river.deltaParent === b.river.id && a.i === 1 && pointSeg(a.a, b.a, b.b) < 0.01) return true;
        if (a.river.delta && b.river.delta && a.river.deltaParent === b.river.deltaParent && a.i === 1 && b.i === 1 &&
            Math.hypot(a.a[0] - b.a[0], a.a[1] - b.a[1]) < 0.01) return true;
        const am = a.river.mouth, bm = b.river.mouth;
        const p = nodes.get(am && am.node);
        return p && (am.parent === b.river.id || am.node === (bm && bm.node)) &&
          pointSeg(p, a.a, a.b) < 0.01 && pointSeg(p, b.a, b.b) < 0.01;
      };
      if (proper || (d < 0.001 && (same || (!atJoint(s, t) && !atJoint(t, s))))) {
        const zones = same ? selfCells : connected ? innerCells : crossCells;
        if (!zones.has(zone) && crossSamples.length < 10) crossSamples.push({
          rivers: [s.river.id, t.river.id], at: [+mx.toFixed(1), +my.toFixed(1)], sameSystem: connected, proper
        });
        zones.add(zone);
      } else if (!connected) {
        if (!closeCells.has(zone) && closeSamples.length < 5) closeSamples.push({
          rivers: [s.river.id, t.river.id], at: [+mx.toFixed(1), +my.toFixed(1)], gap: +d.toFixed(2)
        });
        closeCells.add(zone);
        if (d < halfWidth(s) + halfWidth(t)) touching.add(zone);
      } else if (!same && !s.river.delta && !t.river.delta && d < halfWidth(s) + halfWidth(t)) {
        // Схождение ветвей перед узлом ожидаемо. Вдали от устья считаем
        // наложения их ширины даже у ветвей одной речной системы.
        const nearMouth = (r) => {
          const m = r.mouth && nodes.get(r.mouth.node);
          return m && Math.hypot(m[0] - mx, m[1] - my) < near * 2;
        };
        if (!nearMouth(s.river) && !nearMouth(t.river)) innerTight.add(zone);
      }
    }
    for (let y = Math.floor((s.y0 - near) / bin); y <= Math.floor((s.y1 + near) / bin); y++) {
      for (let x = Math.floor((s.x0 - near) / bin); x <= Math.floor((s.x1 + near) / bin); x++) {
        const k = x + ',' + y;
        let list = grid.get(k);
        if (!list) grid.set(k, (list = []));
        list.push(i);
      }
    }
  }
  return { crossings: crossCells.size, inner: innerCells.size, self: selfCells.size,
    close: closeCells.size, touching: touching.size, innerTight: innerTight.size, crossSamples, closeSamples };
}

function waterDistance(mask, w, h, p, limit) {
  const cx = Math.round(p[0]), cy = Math.round(p[1]);
  // За краем листа море: генератор стока использует то же правило. Иначе
  // устье в крайней клетке ошибочно считалось оторванным от воды в маске.
  let best = Math.min(p[0], p[1], w - 1 - p[0], h - 1 - p[1]);
  for (let y = Math.max(0, cy - limit); y <= Math.min(h - 1, cy + limit); y++) {
    for (let x = Math.max(0, cx - limit); x <= Math.min(w - 1, cx + limit); x++) {
      if (mask[y * w + x] >= 128) continue;
      best = Math.min(best, Math.hypot(x - p[0], y - p[1]));
    }
  }
  return best;
}

function straightRivers(hydro, routes) {
  let long = 0, straight = 0, worst = 0;
  let longestRun = 0;
  let example = null;
  for (const r of hydro.rivers) {
    const pts = routes.get(r.id);
    let len = 0;
    let run = 0, direction = null;
    for (let i = 1; i < pts.length; i++) {
      const dx = pts[i][0] - pts[i - 1][0], dy = pts[i][1] - pts[i - 1][1];
      const distance = Math.hypot(dx, dy);
      if (!distance) continue;
      len += distance;
      if (!direction || (dx * direction[0] + dy * direction[1]) / distance < 0.9986) {
        run = 0;
        direction = [dx / distance, dy / distance];
      }
      run += distance;
      longestRun = Math.max(longestRun, run);
    }
    if (len < Math.max(20, hydro.cell * 12)) continue;
    long++;
    const chord = Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]);
    const ratio = chord / Math.max(1e-9, len);
    worst = Math.max(worst, ratio);
    if (ratio > 0.965) straight++;
    if (ratio > 0.965 && (!example || len > example.score)) example = { at: pts[(pts.length / 2) | 0], score: len };
  }
  return { long, straight, worst: +worst.toFixed(3), longestRun: +longestRun.toFixed(1), example };
}

function straightLakeEdges(shapes, cell) {
  let worst = 0, flagged = 0;
  let at = null;
  for (const poly of shapes || []) {
    let polyWorst = 0;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      for (let step = 2; step < Math.min(poly.length, 40); step++) {
        const b = poly[(i + step) % poly.length];
        let maxDev = 0, chain = 0, prev = a;
        for (let k = 1; k <= step; k++) {
          const p = poly[(i + k) % poly.length];
          chain += Math.hypot(p[0] - prev[0], p[1] - prev[1]);
          maxDev = Math.max(maxDev, pointSeg(p, a, b));
          prev = p;
        }
        if (maxDev <= Math.max(1.5, cell * 0.45)) {
          polyWorst = Math.max(polyWorst, chain);
          if (chain > worst) {
            worst = chain;
            at = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
          }
        }
      }
    }
    worst = Math.max(worst, polyWorst);
    if (polyWorst > Math.max(24, cell * 10)) flagged++;
  }
  return { flagged, worst: +worst.toFixed(1), at };
}

const panelW = 320, panelH = 164;
function capturePanels(world, old, current, type, seed) {
  const oldMask = old.carvedMask || world.mask;
  const visible = visibleNetwork(old);
  const crowd = crowding(old, visible.segs);
  const edge = straightLakeEdges(old._lakeShapes, old.cell);
  const currentEdge = straightLakeEdges(current._lakeShapes, current.cell);
  const river = straightRivers(old, visible.routes).example;
  const iso = (old._lakes || []).filter((l) => !old.rivers.some((r) => r.mouth && r.mouth.type === 'lake' && r.mouth.id === l.id))
    .sort((a, b) => b.cells.length - a.cells.length)[0];
  let mouth;
  for (const r of old.rivers) {
    if (r.mouth?.type !== 'sea' && r.mouth?.type !== 'lake') continue;
    const p = r.pts[r.pts.length - 1];
    if (Math.min(p[0], p[1], W - 1 - p[0], H - 1 - p[1]) < 12) continue;
    const width = r.w[r.w.length - 1];
    const score = waterDistance(oldMask, W, H, p, 12) + width * 0.4;
    if (!mouth || score > mouth.score) mouth = { at: p, score };
  }
  const nearEdge = (p) => Math.min(p.at[0], p.at[1], W - p.at[0], H - p.at[1]) < 30;
  const intersection = crowd.crossSamples.find((p) => p.proper && !nearEdge(p)) ||
    crowd.crossSamples.find((p) => !nearEdge(p)) || crowd.crossSamples[0];
  const candidates = [
    iso && { at: [((iso.cells[0] % old.gw) + 0.5) * old.cell, (Math.floor(iso.cells[0] / old.gw) + 0.5) * old.cell], score: iso.cells.length },
    intersection && { at: intersection.at, score: (intersection.proper ? 2 : 1) + (nearEdge(intersection) ? 0 : 3) },
    mouth, (currentEdge.at || edge.at) && { at: currentEdge.at || edge.at, score: currentEdge.worst || edge.worst * 0.01 }, river
  ];
  const selected = candidates.map((candidate, i) => candidate && candidate.score > (panels.get(i)?.score ?? -1)).some(Boolean);
  if (!selected) return;
  function makeDoc(api, hydro) {
    const doc = new api.MapDoc(W, H, api.PRESETS[0]);
    doc.applyWorld({ ...world, mask: hydro.carvedMask || world.mask });
    doc.setHydro({ ...hydro, kmPerPx: 0 });
    if (hydro.climate) doc.setClimate(hydro.climate);
    doc.rebuildSdfAll();
    return doc;
  }
  const a = makeDoc(beforeAF, old), b = makeDoc(AF, current);
  candidates.forEach((candidate, i) => {
    if (!candidate || candidate.score <= (panels.get(i)?.score ?? -1)) return;
    const stride = i === 2 ? 0.25 : 0.5;
    const x = Math.min(W - panelW * stride, Math.max(0, Math.round(candidate.at[0] - panelW * stride / 2)));
    const y = Math.min(H - panelH * stride, Math.max(0, Math.round(candidate.at[1] - panelH * stride / 2)));
    const images = [a, b].map((doc) => {
      const img = { width: panelW, height: panelH, data: new Uint8ClampedArray(panelW * panelH * 4) };
      doc.renderInto(img, panelW, panelH, x, y, stride, stride);
      return img.data;
    });
    panels.set(i, { ...candidate, images, type, seed });
  });
}

function writeSheet() {
  const width = panelW * 2 + 3, pitch = panelH + 3;
  const sorted = [...panels].sort(([a], [b]) => a - b);
  const height = sorted.length * pitch - 3;
  if (height <= 0) throw new Error('Нет вырезок для сравнения');
  const rgba = new Uint8Array(width * height * 4).fill(255);
  for (let i = 0; i < sorted.length; i++) {
    const [index, panel] = sorted[i];
    for (let y = 0; y < panelH; y++) for (let side = 0; side < 2; side++) {
      const start = y * panelW * 4;
      rgba.set(panel.images[side].subarray(start, start + panelW * 4), ((i * pitch + y) * width + side * (panelW + 3)) * 4);
    }
    console.log(`${panelTitles[index]} — ${panel.type}, seed ${panel.seed}, x=${panel.at[0].toFixed(1)}, y=${panel.at[1].toFixed(1)}`);
  }
  fs.writeFileSync(sheet, encodePng(rgba, width, height));
}

async function audit(type, seed) {
  const P = WorldTypes[type];
  if (!P) throw new Error('Неизвестный тип мира: ' + type);
  const world = await WorldGen.generate({
    w: W, h: H, seed, worldType: type, landShare: P.land / 100,
    clusters: P.clusters, continents: P.continents, plates: 10,
    islands: 0.55, coast: 0.65, rivers: 0
  }, () => {});
  const opts = { mask: world.mask, w: W, h: H, seed, rivers: 0.45, carveLakes: true, cleanSourceLakes: true,
    lakeMinShare, climate: climateParams, tectonics: climate ? 1 : 0, plates: world.plates, hotspots: world.hotspots,
    ...(latestClimate ? { world, widthKm: 40000, tectonicVersion: Tectonics.VERSION, crust: world.params.crust } : {}),
    debug: true };
  if (rebuild) {
    opts.mask = Hydro.build(opts).carvedMask || world.mask;
    opts.carveLakes = false;
    opts.cleanSourceLakes = false;
  }
  const before = beforeAF && beforeAF.Hydro.build(opts);
  const hydro = Hydro.build(opts);
  if (latestClimate && (hydro.climate?.version !== 5 || hydro.climate.settings?.preset !== preset ||
    hydro.climate.seasons?.version !== 5 || !hydro.climate.ocean)) {
    throw new Error('Аудит требует климат v5 с выбранным пресетом и расчётом океана');
  }
  if (sheet) capturePanels({ ...world, mask: opts.mask }, before, hydro, type, seed);
  const mask = hydro.carvedMask || opts.mask;
  let hash;
  if (determinism) {
    const digest = (result) => createHash('sha256').update(result.carvedMask || opts.mask)
      .update(JSON.stringify([result.rivers, result.nodes, result.marshes, result.salt])).digest('hex');
    hash = digest(hydro);
    if (digest(Hydro.build({ ...opts, debug: false })) !== hash) throw new Error(`${type}/${seed}: гидросеть изменилась при повторной сборке`);
  }
  const visible = visibleNetwork(hydro);
  const crowd = crowding(hydro, visible.segs);
  let baseline;
  if (compare) {
    const routes = visibleNetwork(before);
    const conflicts = crowding(before, routes.segs);
    const straight = straightRivers(before, routes.routes);
    baseline = { rivers: before.rivers.length, crossings: conflicts.crossings, innerCrossings: conflicts.inner,
      selfCrossings: conflicts.self, closeZones: conflicts.close, innerTightZones: conflicts.innerTight,
      touchingZones: conflicts.touching, straightRivers: straight.straight, longRivers: straight.long };
  }
  let mouthGaps = 0, maxGap = 0, dryMouths = 0, edgeOutflows = 0;
  const mouthGapSamples = [];
  for (const r of hydro.rivers) {
    if (!r.mouth || (r.mouth.type !== 'sea' && r.mouth.type !== 'lake')) continue;
    const p = r.pts[r.pts.length - 1];
    const atEdge = Math.min(p[0], p[1], W - 1 - p[0], H - 1 - p[1]) < 0.01;
    if (r.mouth.type === 'sea' && atEdge) edgeOutflows++;
    const dry = !(r.mouth.type === 'sea' && atEdge) && mask[Math.floor(p[1]) * W + Math.floor(p[0])] >= 128;
    if (dry) dryMouths++;
    const d = waterDistance(mask, W, H, p, Math.max(16, hydro.cell * 6));
    if (Number.isFinite(d)) maxGap = Math.max(maxGap, d);
    if (d > 1.5) mouthGaps++;
    if ((dry || d > 1.5) && mouthGapSamples.length < 5) mouthGapSamples.push({ river: r.id, type: r.mouth.type, at: p, gap: +d.toFixed(2) });
  }
  const threshold = hydro._threshold || 1;
  let isolatedLakes = 0, endorheic = 0;
  const lakeMouths = new Map();
  for (const r of hydro.rivers) {
    if (r.mouth && r.mouth.type === 'lake' && r.mouth.id > 1) {
      lakeMouths.set(r.mouth.id, (lakeMouths.get(r.mouth.id) || 0) + 1);
    }
  }
  const lakeStarts = new Set(hydro.rivers.map((r) => r.headLake).filter(Boolean));
  const lakeWetStarts = new Set(hydro.rivers.filter((r) => r.headLake && mask[Math.floor(r.pts[0][1]) * W + Math.floor(r.pts[0][0])] < 128)
    .map((r) => r.headLake));
  for (const lake of hydro._lakes || []) {
    if (lake.outlet < 0) continue;
    const p = [(lake.outlet % hydro.gw) * hydro.cell + hydro.cell * 0.5,
      ((lake.outlet / hydro.gw) | 0) * hydro.cell + hydro.cell * 0.5];
    if (hydro.rivers.some((r) => r.pts && r.pts.length && Math.hypot(r.pts[0][0] - p[0], r.pts[0][1] - p[1]) <= hydro.cell * 0.51)) {
      lakeStarts.add(lake.id);
    }
  }
  const isolatedLakeSamples = [];
  for (const lake of hydro._lakes || []) {
    if (lake.endorheic) endorheic++;
    if (!(lakeMouths.get(lake.id) > 0) && !lakeStarts.has(lake.id)) {
      isolatedLakes++;
      if (isolatedLakeSamples.length < 5) isolatedLakeSamples.push({
        id: lake.id, cells: lake.cells.length,
        inflow: +lake.inflow.toFixed(1), threshold: +threshold.toFixed(1),
        at: [((lake.cells[0] % hydro.gw) + 0.5) * hydro.cell, (Math.floor(lake.cells[0] / hydro.gw) + 0.5) * hydro.cell],
        outlet: lake.outlet, endorheic: !!lake.endorheic, balance: lake.balance,
        fromDepression: (hydro._lakeShapes || []).some((poly) => poly.cells.some((i) => hydro._water[i] === lake.id)),
        raster: lakeRasterSize(mask, W, H, hydro, lake.cells[0])
      });
    }
  }
  return {
    type, seed, rivers: hydro.rivers.length, lakes: (hydro._lakes || []).length,
    isolatedLakes, endorheic, mouthGaps, dryMouths, edgeOutflows, lakeWetStarts: lakeWetStarts.size, deltas: hydro.rivers.filter((r) => r.delta).length,
    seasonalLakes: (hydro._lakes || []).filter((l) => l.seasonal).length,
    maxGap: +maxGap.toFixed(2),
    visibleCrossings: crowd.crossings, innerCrossings: crowd.inner, selfCrossings: crowd.self, closeZones: crowd.close,
    touchingZones: crowd.touching, innerTightZones: crowd.innerTight, hash,
    samples: { mouths: mouthGapSamples, crossings: crowd.crossSamples, close: crowd.closeSamples, isolatedLakes: isolatedLakeSamples },
    straightRivers: straightRivers(hydro, visible.routes),
    straightLakes: straightLakeEdges(hydro._lakeShapes, hydro.cell),
    buildMs: hydro.stats.buildMs, beforeMs: before?.stats.buildMs, baseline
  };
}

function lakeRasterSize(mask, w, h, hydro, c) {
  const x = Math.min(w - 1, Math.floor((c % hydro.gw + 0.5) * hydro.cell));
  const y = Math.min(h - 1, Math.floor((Math.floor(c / hydro.gw) + 0.5) * hydro.cell));
  const seen = new Set([y * w + x]);
  const pending = [...seen];
  const push = (i) => {
    if (!seen.has(i) && mask[i] < 128) { seen.add(i); pending.push(i); }
  };
  while (pending.length && seen.size < 60000) {
    const i = pending.pop(), ix = i % w;
    if (ix > 0) push(i - 1);
    if (ix < w - 1) push(i + 1);
    if (i >= w) push(i - w);
    if (i < (h - 1) * w) push(i + w);
  }
  return { pixels: seen.size, truncated: pending.length > 0 };
}

(async () => {
  const rows = [];
  for (const type of types) for (const seed of seeds) {
    const row = await audit(type, seed);
    rows.push(row);
    console.log(`${type.padEnd(15)} seed=${String(seed).padEnd(6)} rivers=${String(row.rivers).padStart(4)} ` +
      `lakes=${String(row.lakes).padStart(3)} isolated=${String(row.isolatedLakes).padStart(3)} ` +
      `gaps=${String(row.mouthGaps).padStart(3)} cross=${row.visibleCrossings}/${row.innerCrossings}/${row.selfCrossings} ` +
      `close=${String(row.closeZones).padStart(4)} straight=${row.straightRivers.straight}/${row.straightRivers.long} ` +
      `lakeEdge=${row.straightLakes.worst}`);
  }
  const sum = (key) => rows.reduce((n, r) => n + key(r), 0);
  const report = {
    size: `${W}x${H}`, worlds: rows.length, climate, climateParams, rebuild, lakeMinShare,
    totals: {
      rivers: sum((r) => r.rivers), lakes: sum((r) => r.lakes),
      isolatedLakes: sum((r) => r.isolatedLakes), mouthGaps: sum((r) => r.mouthGaps),
      dryMouths: sum((r) => r.dryMouths), edgeOutflows: sum((r) => r.edgeOutflows),
      lakeWetStarts: sum((r) => r.lakeWetStarts), deltas: sum((r) => r.deltas),
      endorheic: sum((r) => r.endorheic), seasonalLakes: sum((r) => r.seasonalLakes),
      visibleCrossings: sum((r) => r.visibleCrossings), closeZones: sum((r) => r.closeZones),
      touchingZones: sum((r) => r.touchingZones),
      innerTightZones: sum((r) => r.innerTightZones),
      innerCrossings: sum((r) => r.innerCrossings), selfCrossings: sum((r) => r.selfCrossings),
      straightRivers: sum((r) => r.straightRivers.straight), longRivers: sum((r) => r.straightRivers.long),
      straightLakeEdges: sum((r) => r.straightLakes.flagged)
    },
    worstMouthGap: Math.max(0, ...rows.map((r) => r.maxGap)), buildMsTotal: sum((r) => r.buildMs),
    longestStraightRun: Math.max(0, ...rows.map((r) => r.straightRivers.longestRun)),
    peakRssMiB: Math.round(process.resourceUsage().maxRSS / 1024)
  };
  if (!summary) report.rows = rows;
  if (beforeAF) report.beforeMsTotal = sum((r) => r.beforeMs);
  if (compare) report.baseline = Object.fromEntries(Object.keys(rows[0].baseline).map((key) => [key, sum((r) => r.baseline[key])]));
  if (determinism) report.hashes = rows.map((r) => ({ type: r.type, seed: r.seed, sha256: r.hash }));
  console.log('\n' + JSON.stringify(report, null, 2));
  if (sheet) writeSheet();
  if (report.longestStraightRun > maxStraight) {
    console.error(`Прямой участок ${report.longestStraightRun} px превышает порог ${maxStraight} px`);
    process.exitCode = 1;
  }
  if (strict && (report.totals.dryMouths || report.totals.mouthGaps || report.totals.visibleCrossings || report.totals.innerCrossings ||
    report.totals.selfCrossings || report.totals.isolatedLakes)) process.exitCode = 1;
})().catch((err) => { console.error(err.stack || err); process.exitCode = 1; });
