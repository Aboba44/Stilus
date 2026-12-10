'use strict';

// Лес — область и seed. Деревья существуют только в запрошенном окне.
(() => {
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const number = (v, fallback, a, b) => Number.isFinite(Number(v)) ? clamp(Number(v), a, b) : fallback;
  const hash = (seed, x, y, slot = 0) => {
    let n = (seed ^ Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(slot + 1, 1274126177)) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  function contains(points, x, y) {
    let hit = false;
    for (let i = 0, j = points.length - 2; i < points.length; j = i, i += 2) {
      const ax = points[i], ay = points[i + 1], bx = points[j], by = points[j + 1];
      if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) hit = !hit;
    }
    return hit;
  }
  function bounds(points) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < points.length; i += 2) {
      x0 = Math.min(x0, points[i]); y0 = Math.min(y0, points[i + 1]);
      x1 = Math.max(x1, points[i]); y1 = Math.max(y1, points[i + 1]);
    }
    return { x0, y0, x1, y1 };
  }
  function read(raw) {
    if (!raw || raw.version !== 1 || !Array.isArray(raw.polygon) || raw.polygon.length < 6 ||
        raw.polygon.length > 4096 || raw.polygon.length % 2 ||
        !raw.polygon.every(v => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 1e8)) return null;
    const species = (Array.isArray(raw.species) ? raw.species : []).slice(0, 16).filter(s =>
      s && typeof s.rel === 'string' && s.rel.length < 400 && !s.rel.startsWith('/') &&
      !s.rel.includes('\\') && !s.rel.includes(':') && !s.rel.split('/').some(p => !p || p === '.' || p === '..')
    ).map(s => ({ rel: s.rel, w: number(s.w, 256, 1, 16384), h: number(s.h, 256, 1, 16384) }));
    if (!species.length) return null;
    const b = bounds(raw.polygon);
    if (b.x1 - b.x0 < 1 || b.y1 - b.y0 < 1) return null;
    return { id: String(raw.id || '').slice(0, 80), name: String(raw.name || '').slice(0, 120),
      version: 1, seed: Number(raw.seed) >>> 0, polygon: raw.polygon.slice(),
      density: number(raw.density, 65, 0, 100), treeSize: number(raw.treeSize, 40, 8, 256),
      layer: String(raw.layer || 'layer-main').slice(0, 80), species };
  }
  const readAll = raw => (Array.isArray(raw) ? raw : []).slice(0, 500).map(read).filter(Boolean);
  function noise(seed, x, y) {
    const ix = Math.floor(x), iy = Math.floor(y), u = x - ix, v = y - iy;
    const a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
    const top = hash(seed, ix, iy, 21) * (1 - a) + hash(seed, ix + 1, iy, 21) * a;
    const bottom = hash(seed, ix, iy + 1, 21) * (1 - a) + hash(seed, ix + 1, iy + 1, 21) * a;
    return top * (1 - b) + bottom * b;
  }
  function generate(forest, rect, suitable = () => true, lod = 1) {
    if (!forest.density) return [];
    const size = forest.treeSize, step = size * 0.43, pad = size * 1.4;
    const b = bounds(forest.polygon), trees = [];
    const x0 = Math.max(rect.x0 - pad, b.x0), x1 = Math.min(rect.x1 + pad, b.x1);
    const y0 = Math.max(rect.y0 - pad, b.y0), y1 = Math.min(rect.y1 + pad, b.y1);
    lod = Math.max(1, 2 ** Math.floor(Math.log2(lod)));
    const ix0 = Math.floor(x0 / step / lod) * lod, iy0 = Math.floor(y0 / step / lod) * lod;
    for (let j = iy0; j <= Math.floor(y1 / step); j += lod) {
      for (let i = ix0; i <= Math.floor(x1 / step); i += lod) {
        const x = (i + 0.15 + hash(forest.seed, i, j, 0) * 0.7) * step;
        const y = (j + 0.15 + hash(forest.seed, i, j, 1) * 0.7) * step;
        if (x < x0 || x > x1 || y < y0 || y > y1 || !contains(forest.polygon, x, y)) continue;
        const threshold = hash(forest.seed, i, j, 2) * (0.65 + 0.7 * noise(forest.seed, i / 8, j / 8));
        if (threshold >= forest.density / 100 || !suitable(x, y)) continue;
        const species = forest.species[Math.floor(hash(forest.seed, i, j, 3) * forest.species.length)];
        const side = size * (0.82 + hash(forest.seed, i, j, 4) * 0.32), ratio = species.w / species.h;
        const h = side / Math.max(1, ratio);
        trees.push({ id: `${i}:${j}`, x, y, h, w: h * ratio, rel: species.rel });
      }
    }
    return trees.sort((a, b) => a.y - b.y || a.x - b.x);
  }
  let riverCache = new WeakMap();
  const invalidateWater = () => { riverCache = new WeakMap(); };
  function riverIndex(doc, rect) {
    const rivers = doc.hydro?.rivers || [];
    const area = rect || { x0: 0, y0: 0, x1: doc.w, y1: doc.h };
    // Точное окно + запас на кроны. Индекс хранит только местные отрезки;
    // размер мира не превращается в размер кэша проверки воды.
    const box = { x0: Math.floor((area.x0 - 512) / 512) * 512, y0: Math.floor((area.y0 - 512) / 512) * 512,
      x1: Math.ceil((area.x1 + 512) / 512) * 512, y1: Math.ceil((area.y1 + 512) / 512) * 512 };
    const key = `${box.x0}:${box.y0}:${box.x1}:${box.y1}`;
    let cached = riverCache.get(doc);
    if (cached?.rivers === rivers && cached.key === key) return cached.grid;
    const grid = new Map(), cell = 128;
    for (const river of rivers) for (let i = 1; i < (river.pts?.length || 0); i++) {
      const a = river.pts[i - 1], b = river.pts[i];
      const radius = Math.max(1, typeof river.w === 'number' ? river.w / 2 : Math.max(river.w?.[i - 1] || 1, river.w?.[i] || 1) / 2);
      if (Math.max(a[0], b[0]) + radius < box.x0 || Math.min(a[0], b[0]) - radius > box.x1 ||
          Math.max(a[1], b[1]) + radius < box.y0 || Math.min(a[1], b[1]) - radius > box.y1) continue;
      const item = { a, b, radius };
      // Длинный отрезок индексируется частями, без огромного прямоугольника по диагонали.
      const parts = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / cell));
      for (let k = 0; k < parts; k++) {
        const ax = a[0] + (b[0] - a[0]) * k / parts, ay = a[1] + (b[1] - a[1]) * k / parts;
        const bx = a[0] + (b[0] - a[0]) * (k + 1) / parts, by = a[1] + (b[1] - a[1]) * (k + 1) / parts;
        for (let cy = Math.max(box.y0 / cell, Math.floor((Math.min(ay, by) - radius) / cell)); cy <= Math.min(box.y1 / cell, Math.floor((Math.max(ay, by) + radius) / cell)); cy++)
          for (let cx = Math.max(box.x0 / cell, Math.floor((Math.min(ax, bx) - radius) / cell)); cx <= Math.min(box.x1 / cell, Math.floor((Math.max(ax, bx) + radius) / cell)); cx++) {
            const key = `${cx}:${cy}`;
            if (!grid.has(key)) grid.set(key, new Set());
            grid.get(key).add(item);
          }
      }
    }
    riverCache.set(doc, { rivers, key, grid });
    return grid;
  }
  function suitableFor(doc, level = 0, rect = null) {
    const grid = riverIndex(doc, rect);
    return (x, y) => {
      if (x < 0 || y < 0 || x >= doc.w || y >= doc.h) return false;
      const px = Math.floor(x), py = Math.floor(y);
      const value = doc.sample ? doc.sample(px, py, level) : doc.mask[py * doc.w + px];
      if (value < 128) return false;
      for (const s of grid.get(`${Math.floor(x / 128)}:${Math.floor(y / 128)}`) || []) {
        const dx = s.b[0] - s.a[0], dy = s.b[1] - s.a[1];
        const t = clamp(((x - s.a[0]) * dx + (y - s.a[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1);
        if (Math.hypot(x - s.a[0] - dx * t, y - s.a[1] - dy * t) <= s.radius) return false;
      }
      return true;
    };
  }
  // Одна и та же уменьшенная крона для экрана и полос PNG. Если масштабировать
  // исходный PNG прямо в обрезанную полосу, Canvas может иначе округлить фильтр.
  const imageIds = new WeakMap(), spriteCache = new Map();
  let nextImageId = 1, spriteBytes = 0;
  const SPRITE_BUDGET = 16 * 1024 * 1024;
  function sprite(img, w, h) {
    if (!imageIds.has(img)) imageIds.set(img, nextImageId++);
    const key = `${imageIds.get(img)}:${w}:${h}`;
    let entry = spriteCache.get(key);
    if (entry) { spriteCache.delete(key); spriteCache.set(key, entry); return entry.canvas; }
    const canvas = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(w, h) : document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d'); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, w, h);
    entry = { canvas, bytes: w * h * 4 }; spriteCache.set(key, entry); spriteBytes += entry.bytes;
    while (spriteBytes > SPRITE_BUDGET && spriteCache.size > 1) {
      const [oldKey, old] = spriteCache.entries().next().value;
      spriteCache.delete(oldKey); spriteBytes -= old.bytes; old.canvas.width = 1; old.canvas.height = 1;
    }
    return canvas;
  }
  function draw(ctx, forest, rect, suitable, imageFor, zoom = 1, opacity = 1, visible = () => true) {
    const lod = zoom < 0.25 ? 2 ** Math.max(0, Math.ceil(Math.log2(10 / (forest.treeSize * 0.43 * zoom)))) : 1;
    const trees = generate(forest, rect, suitable, lod);
    ctx.save(); ctx.globalAlpha = opacity;
    if (lod > 1) { ctx.fillStyle = '#466644'; ctx.beginPath(); }
    for (const tree of trees) {
      if (!visible(tree.rel)) continue;
      const img = imageFor(tree.rel);
      if (!img) continue;
      if (lod > 1) {
        const rx = forest.treeSize * lod * 0.28, ry = forest.treeSize * lod * 0.23;
        ctx.moveTo(tree.x + rx, tree.y - tree.h * 0.35);
        ctx.ellipse(tree.x, tree.y - tree.h * 0.35, rx, ry, 0, 0, Math.PI * 2);
      } else {
        // Целые мировые пиксели исключают разное округление частично обрезанного
        // drawImage у границы экспортной полосы. Порядок и геометрия везде одни.
        const w = Math.max(1, Math.round(tree.w)), h = Math.max(1, Math.round(tree.h));
        ctx.drawImage(sprite(img, w, h), Math.round(tree.x - tree.w / 2), Math.round(tree.y - tree.h));
      }
    }
    if (lod > 1) ctx.fill();
    ctx.restore();
    return trees.length;
  }
  const api = { read, readAll, contains, bounds, hash, generate, suitableFor, draw, invalidateWater,
    cacheStats: () => ({ sprites: spriteCache.size, bytes: spriteBytes, budget: SPRITE_BUDGET }) };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else (window.AF = window.AF || {}).Forests = api;
})();
