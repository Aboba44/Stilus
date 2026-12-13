'use strict';

(() => {
  const AF = window.AF;
  const cache = new WeakMap();
  const spritePixels = new WeakMap();
  const tau = Math.PI * 2;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  function landAt(doc, x, y) {
    return x >= 0 && y >= 0 && x < doc.w && y < doc.h &&
      doc.mask[Math.floor(y) * doc.w + Math.floor(x)] > 127;
  }

  function coneRadius(doc, p) {
    if (!p) return 4;
    const phase = ((p.x * 0.13 + p.y * 0.29) % tau);
    return clamp(p.radius || p.shapes?.[0]?.r1 || Math.min(doc.w, doc.h) * (0.015 + 0.002 * Math.sin(phase)), 4, 100);
  }

  function centers(doc, preview) {
    const world = doc.world;
    if (!world?.plates?.length || !AF.Tectonics) return [];
    const geo = preview || doc;
    const previous = cache.get(geo);
    if (previous?.world === world && previous.plates === world.plates && previous.hotspots === world.hotspots &&
        previous.seed === world.seed && previous.events === geo.geologicEvents && previous.assets === geo.volcanoAssets &&
        previous.changes === geo.volcanoEdits) return previous.centers;
    const data = preview?.data || AF.Tectonics.geology(world.plates, doc.w, doc.h, world.seed || doc.seed || 1,
      world.hotspots || [], false, world.params?.tectonicVersion ?? 1, doc.geologicEvents, doc.volcanoAssets, world.params?.crust, doc.volcanoEdits);
    const list = [...data.volcanoes, ...data.oldCenters].map(p => {
      const age = p.active === false ? 7 : p.age || 0;
      const phase = ((p.x * 0.13 + p.y * 0.29) % tau);
      const radius = coneRadius(doc, p);
      return { x: p.x, y: p.y, age, phase, radius, source: p.source };
    });
    cache.set(geo, { world, seed: world.seed, plates: world.plates, hotspots: world.hotspots,
      events: geo.geologicEvents, assets: geo.volcanoAssets, changes: geo.volcanoEdits, centers: list });
    return list;
  }

  function spriteFor(image) {
    if (spritePixels.has(image)) return spritePixels.get(image);
    const canvas = document.createElement('canvas');
    // Даже самый большой конус занимает на карте не более 200 мировых пикселей.
    const scale = Math.min(1, 256 / Math.max(image.width, image.height));
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const sprite = ctx.getImageData(0, 0, canvas.width, canvas.height);
    spritePixels.set(image, sprite);
    return sprite;
  }

  // Все выборки привязаны к мировой сетке. Полоса PNG и экранный тайл
  // воспроизводят тот же склон и тот же след извержения.
  function tile(doc, width, height, x0, y0, stride, visibility, preview = null) {
    const geo = preview || doc;
    const cones = [];
    let pixels = null;
    function paint(cx, cy, radius, sample) {
      const left = Math.max(0, Math.ceil((cx - radius - x0) / stride));
      const right = Math.min(width - 1, Math.floor((cx + radius - x0) / stride));
      const top = Math.max(0, Math.ceil((cy - radius - y0) / stride));
      const bottom = Math.min(height - 1, Math.floor((cy + radius - y0) / stride));
      if (left > right || top > bottom) return;
      pixels ||= new Uint8ClampedArray(width * height * 4);
      for (let y = top; y <= bottom; y++) {
        for (let x = left; x <= right; x++) {
          const wx = x0 + x * stride, wy = y0 + y * stride;
          sample(wx - cx, wy - cy, (y * width + x) * 4, wx, wy);
        }
      }
    }
    function ink(i, r, g, b, opacity) {
      if (opacity <= 0) return;
      const under = pixels[i + 3] / 255 * (1 - opacity);
      const alpha = opacity + under;
      pixels[i] = (r * opacity + pixels[i] * under) / alpha;
      pixels[i + 1] = (g * opacity + pixels[i + 1] * under) / alpha;
      pixels[i + 2] = (b * opacity + pixels[i + 2] * under) / alpha;
      pixels[i + 3] = 255 * alpha;
    }

    for (const v of centers(doc, preview)) {
      const land = landAt(doc, v.x, v.y);
      if (land ? visibility.land === false || visibility.volcanoes === false :
        visibility.water === false || !visibility.submarineVolcanoes) continue;
      if (land) cones.push(v);
      const age = Math.min(1, v.age / 7);
      const radius = v.radius;
      if (v.x + radius * 1.22 < x0 || v.y + radius * 1.22 < y0 ||
          v.x - radius * 1.22 > x0 + width * stride || v.y - radius * 1.22 > y0 + height * stride) continue;
      const rel = geo.volcanoAssets?.[v.source];
      const image = rel && doc.volcanoImage?.(rel);
      if (image) {
        const sprite = spriteFor(image);
        const pxPerUnit = Math.max(sprite.width, sprite.height) / (2 * radius);
        paint(v.x, v.y, radius, (dx, dy, i) => {
          const x = Math.floor(dx * pxPerUnit + sprite.width / 2);
          const y = Math.floor(dy * pxPerUnit + sprite.height / 2);
          if (x < 0 || y < 0 || x >= sprite.width || y >= sprite.height) return;
          const s = (y * sprite.width + x) * 4;
          ink(i, sprite.data[s], sprite.data[s + 1], sprite.data[s + 2], sprite.data[s + 3] / 255);
        });
        continue;
      }
      paint(v.x, v.y, radius * 1.22, (dx, dy, i, wx, wy) => {
        if (landAt(doc, wx, wy) !== land) return;
        const ux = dx / radius, uy = dy / (radius * 0.84);
        const angle = Math.atan2(uy, ux);
        const ridge = Math.cos(7 * angle + v.phase + 0.8 * Math.hypot(ux, uy));
        const distance = Math.hypot(ux, uy) / (1 + 0.10 * ridge + 0.05 * Math.sin(3 * angle + v.phase));
        if (distance >= 1) return;
        const light = -Math.cos(angle - Math.PI / 4);
        const crater = Math.hypot(ux, (uy + 0.065) * 1.5);
        const rim = 0.23 - age * 0.10;
        const blend = clamp((1 - distance) * 2, 0, 1);
        let tone = 116 + light * (44 - 17 * age) + ridge * (15 - 9 * age) + 24 * (1 - distance);
        if (crater < rim) tone = 67 + age * 48 - light * 30;
        else if (crater < rim + 0.09) tone += 38 * (1 - age * 0.75);
        if (land) ink(i, tone + 16, tone + 6, tone - 9, blend * (0.92 - 0.30 * age));
        else ink(i, tone * 0.42, tone * 0.70, tone * 0.77, blend * 0.65);
      });
    }

    for (const e of geo.geologicEvents || []) {
      if (e.kind !== 'eruption' || !e.effects || visibility.volcanoes === false || visibility.land === false) continue;
      const unit = clamp(Math.min(doc.w, doc.h) * 0.018, 8, 100);
      if (e.x + unit * 5 < x0 || e.x - unit * 5 > x0 + width * stride ||
          e.y + unit * 5 < y0 || e.y - unit * 5 > y0 + height * stride) continue;
      const phase = e.x * 0.17 + e.y * 0.03;
      for (const kind of ['ash', 'lava']) {
        const bearing = e.effects[kind];
        if (!Number.isInteger(bearing) || bearing < 0 || bearing > 7) continue;
        const a = bearing * tau / 8;
        const vx = Math.sin(a), vy = -Math.cos(a);
        if (kind === 'ash') {
          paint(e.x, e.y, 4.8 * unit, (dx, dy, i, wx, wy) => {
            if (!landAt(doc, wx, wy)) return;
            const along = (dx * vx + dy * vy) / unit;
            if (along < -0.3 || along > 4.2) return;
            const cross = (dy * vx - dx * vy) / unit - 0.14 * Math.sin(along * 2 + phase);
            const span = 0.25 + Math.max(0, along) * 0.34;
            const grain = AF.noise.noise2(wx * 0.17, wy * 0.17, doc.seed | 0);
            const cover = clamp(1 - Math.abs(cross) / span + 0.18 * grain, 0, 1);
            ink(i, 111 + 20 * grain, 108 + 18 * grain, 103 + 17 * grain,
              cover * clamp((4.2 - along) / 1.4, 0, 1) * 0.65);
          });
        } else {
          // Шагаем по суше от кратера. За проливом поток не появляется вновь.
          const length = 2.8 * unit;
          const bend = t => unit * t * (0.30 * Math.sin(8 * t + phase) + 0.13 * Math.sin(16 * t));
          let reach = 0;
          while (reach < length) {
            const side = bend(reach / length);
            if (!landAt(doc, e.x + reach * vx - side * vy, e.y + reach * vy + side * vx)) break;
            reach += 0.65;
          }
          if (reach < 1) continue;
          paint(e.x, e.y, reach + unit * 0.5, (dx, dy, i, wx, wy) => {
            const along = dx * vx + dy * vy;
            if (along < unit * 0.10 || along > reach || !landAt(doc, wx, wy)) return;
            const t = along / length, progress = along / reach;
            const cross = dy * vx - dx * vy - bend(t);
            const texture = AF.noise.noise2(wx * 0.55, wy * 0.55, doc.seed | 0);
            const lobe = Math.sin(Math.PI * clamp((progress - 0.64) / 0.36, 0, 1));
            const half = unit * (0.09 + 0.08 * t + lobe * 0.13 + 0.035 * texture);
            const edge = Math.min(half - Math.abs(cross), reach - along);
            if (edge < -0.5) return;
            const seam = Math.abs(cross + half * 0.28 * Math.sin(t * 17 + phase));
            const core = clamp(1 - seam / Math.max(0.6, half * 0.42), 0, 1) * (1 - 0.6 * t);
            ink(i, 81 + 21 * texture + core * 106, 61 + 15 * texture + core * 42,
              55 + 10 * texture - core * 13, clamp(edge + 0.5, 0, 0.94));
          });
        }
      }
    }
    return { pixels, cones };
  }

  AF.Volcanoes = { tile, radius: coneRadius };
})();
