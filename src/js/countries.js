'use strict';

/**
 * Страны — векторный слой: замкнутые контуры в мировых координатах.
 *
 * Границы не хранятся отдельно от стран: граница — это кромка страны.
 * Поэтому у страны может быть несколько частей (материк и острова), а
 * соседние страны, нарисованные по одной и той же линии, дают на карте
 * одну общую границу: рендер складывает слои по максимуму альфы, а не
 * поверх, поэтому совпадающие линии не чернеют и не двоятся.
 *
 * Данные:
 *   { id, name, parts: [ [[x,y], …], … ], color, width, dash,
 *     capital: [x,y]|null, source: 'hand'|'gen' }
 *
 * Геометрия — мировые пиксели, как у рек и гор. Отсюда следствие: тайл и
 * монолит для одного и того же пикселя берут одни и те же точки, поэтому
 * на стыке чанков шва нет по построению, а не по совпадению.
 *
 * Файл `.wmap`: секция `countries`. Старые карты приходят без неё и получают
 * пустой список — ничего не досчитывается при открытии.
 */
(function () {
  const AF = (window.AF = window.AF || {});
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  const DEFAULT_COLOR = '#8a4b2a';
  const DEFAULT_WIDTH = 2;
  const HEX = /^#[0-9a-f]{6}$/i;

  function num(v, fallback) {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }

  /** Привести контур к массиву точек с конечными координатами. */
  function cleanPart(part) {
    if (!Array.isArray(part)) return null;
    const pts = [];
    for (const p of part) {
      if (!p || p.length < 2) continue;
      const x = Number(p[0]);
      const y = Number(p[1]);
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      pts.push([+x.toFixed(1), +y.toFixed(1)]);
    }
    // три точки — минимум, чтобы контур что-то ограничивал
    return pts.length >= 3 ? pts : null;
  }

  /**
   * Нормализовать список стран из файла или из памяти. Всё, что не похоже на
   * страну, отбрасывается молча: битый файл не должен ломать открытие карты.
   * Понимает и старую форму `pts` (одна часть), чтобы переезд формата был
   * односторонним и без миграции.
   */
  function normalize(list) {
    const out = [];
    if (!Array.isArray(list)) return out;
    let nextId = 1;
    for (const raw of list) {
      if (!raw || typeof raw !== 'object') continue;
      const src = Array.isArray(raw.parts) ? raw.parts : (Array.isArray(raw.pts) ? [raw.pts] : []);
      const parts = [];
      for (const part of src) {
        const clean = cleanPart(part);
        if (clean) parts.push(clean);
      }
      if (!parts.length) continue;
      let id = Math.round(num(raw.id, 0));
      if (!(id > 0)) id = nextId;
      nextId = Math.max(nextId, id + 1);
      const capital = Array.isArray(raw.capital) && raw.capital.length >= 2 &&
        Number.isFinite(Number(raw.capital[0])) && Number.isFinite(Number(raw.capital[1]))
        ? [+Number(raw.capital[0]).toFixed(1), +Number(raw.capital[1]).toFixed(1)]
        : null;
      out.push({
        id,
        ...(Array.isArray(raw.provinces) && raw.provinces.length ? {
          provinces: raw.provinces.flatMap((p) => {
            const pts = cleanPart(p && p.pts);
            return pts ? [{ name: String(p.name || '').trim().slice(0, 120), pts }] : [];
          })
        } : {}),
        name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 120) : null,
        parts,
        color: typeof raw.color === 'string' && HEX.test(raw.color) ? raw.color.toLowerCase() : DEFAULT_COLOR,
        width: +clamp(num(raw.width, DEFAULT_WIDTH), 1, 12).toFixed(2),
        dash: raw.dash === 1 || raw.dash === true ? 1 : 0,
        // 1 — граница снята с берега (обхват), 0 — нарисована вручную
        coast: raw.coast === 1 || raw.coast === true ? 1 : 0,
        capital,
        source: raw.source === 'gen' ? 'gen' : 'hand'
      });
    }
    return out;
  }

  // Для первого ручного контура требуется свободная область внутри одной части страны.
  function fitsProvince(country, pts) {
    if (pts.length < 3 || Math.abs(signedArea(pts)) < 1) return false;
    const edges = pts.map((a, i) => [a, pts[(i + 1) % pts.length]]);
    const crosses = (part) => edges.some(([a, b]) => part.some((c, j) =>
      segCross(a, b, c, part[(j + 1) % part.length])));
    if (!country.parts.some(part => pts.every(([x, y]) => partContains(part, x, y)) && !crosses(part))) return false;
    if (edges.some(([a, b], i) => edges.some(([c, d], j) =>
      j > i + 1 && !(i === 0 && j === edges.length - 1) && segCross(a, b, c, d)))) return false;
    return !(country.provinces || []).some(p => crosses(p.pts) ||
      partContains(p.pts, ...pts[0]) || partContains(pts, ...p.pts[0]));
  }

  function nextId(list) {
    let max = 0;
    for (const c of list || []) if (c && c.id > max) max = c.id;
    return max + 1;
  }

  function partsOf(country) {
    return country && Array.isArray(country.parts) ? country.parts : [];
  }

  function bounds(country) {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const part of partsOf(country)) {
      for (const p of part) {
        if (p[0] < x0) x0 = p[0];
        if (p[1] < y0) y0 = p[1];
        if (p[0] > x1) x1 = p[0];
        if (p[1] > y1) y1 = p[1];
      }
    }
    return x0 === Infinity ? null : { x0, y0, x1, y1 };
  }

  function partContains(pts, x, y) {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const xi = pts[i][0];
      const yi = pts[i][1];
      const xj = pts[j][0];
      const yj = pts[j][1];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi || 1e-9) + xi) inside = !inside;
    }
    return inside;
  }

  /** Точка внутри любой части страны. */
  function pointIn(country, x, y) {
    for (const part of partsOf(country)) if (partContains(part, x, y)) return true;
    return false;
  }

  function segDistSq(px, py, ax, ay, bx, by) {
    const vx = bx - ax;
    const vy = by - ay;
    const wx = px - ax;
    const wy = py - ay;
    const l2 = vx * vx + vy * vy;
    let t = l2 > 0 ? (wx * vx + wy * vy) / l2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const dx = wx - vx * t;
    const dy = wy - vy * t;
    return dx * dx + dy * dy;
  }

  /** Квадрат расстояния до ближайшей кромки (для попадания мышью). */
  function distanceToBorderSq(country, x, y) {
    let best = Infinity;
    for (const part of partsOf(country)) {
      const n = part.length;
      for (let i = 0; i < n; i++) {
        const a = part[i];
        const b = part[(i + 1) % n];
        const d = segDistSq(x, y, a[0], a[1], b[0], b[1]);
        if (d < best) best = d;
      }
    }
    return best;
  }

  // ------------------------------------------------------ общая граница

  /**
   * Границы соседей не должны пересекаться: у двух стран, стоящих рядом,
   * кромка одна на двоих. Данные остаются простыми — у каждой страны свой
   * замкнутый контур, — но при рисовании новая страна обрезается по уже
   * нарисованным. Кромка новой страны тогда идёт ровно по кромке соседа,
   * а рендер (сложение по максимуму альфы) рисует одну линию, а не две.
   *
   * Вычитание — обычное `subject \ clip`: дуги subject снаружи clip плюс дуги
   * clip внутри subject в обратном направлении. Углы, где контуры пересеклись,
   * становятся общими вершинами обеих стран.
   *
   * Совпадающие (коллинеарные) участки пересечением не считаются: если линия
   * уже общая, резать её нечего, и операция возвращает `changed: false`.
   */

  function cross2(ax, ay, bx, by) {
    return ax * by - ay * bx;
  }

  function signedArea(pts) {
    let sum = 0;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      sum += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1];
    }
    return sum / 2;
  }

  /** Пересечение двух отрезков; параллельные и совпавшие — null. */
  function segCross(a, b, c, d) {
    const rx = b[0] - a[0];
    const ry = b[1] - a[1];
    const sx = d[0] - c[0];
    const sy = d[1] - c[1];
    const den = cross2(rx, ry, sx, sy);
    if (Math.abs(den) < 1e-9) return null;
    const qx = c[0] - a[0];
    const qy = c[1] - a[1];
    let t = cross2(qx, qy, sx, sy) / den;
    let u = cross2(qx, qy, rx, ry) / den;
    const eps = 1e-7;
    if (t < -eps || t > 1 + eps || u < -eps || u > 1 + eps) return null;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    u = u < 0 ? 0 : u > 1 ? 1 : u;
    return { t, u, x: a[0] + rx * t, y: a[1] + ry * t };
  }

  /** Нарезать кромку по отметкам пересечений (t в 0..1). */
  function splitEdges(pts, marks) {
    const out = [];
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      const cuts = marks[i].slice().sort((p, q) => p.t - q.t);
      let prevT = 0;
      let prevP = a;
      for (const m of cuts) {
        if (!(m.t > 1e-7 && m.t < 1 - 1e-7)) continue;
        if (m.t - prevT < 1e-7) {
          prevP = m.p;
          continue;
        }
        out.push({ a: prevP, b: m.p });
        prevT = m.t;
        prevP = m.p;
      }
      out.push({ a: prevP, b });
    }
    return out;
  }

  function loopKey(p) {
    return p[0].toFixed(3) + ',' + p[1].toFixed(3);
  }

  /** Склеить направленные отрезки в замкнутые петли по совпадающим концам. */
  function chainSegments(segs) {
    const starts = new Map();
    for (let i = 0; i < segs.length; i++) {
      const k = loopKey(segs[i].a);
      if (!starts.has(k)) starts.set(k, []);
      starts.get(k).push(i);
    }
    const used = new Uint8Array(segs.length);
    const loops = [];
    for (let s = 0; s < segs.length; s++) {
      if (used[s]) continue;
      used[s] = 1;
      const pts = [segs[s].a, segs[s].b];
      const startKey = loopKey(segs[s].a);
      let cur = segs[s].b;
      let curIdx = s;
      let guard = segs.length + 4;
      while (guard-- > 0 && loopKey(cur) !== startKey) {
        const cand = starts.get(loopKey(cur));
        if (!cand) break;
        let next = -1;
        // в точке пересечения меняем страну: дуга subject уступает дуге clip
        for (const idx of cand) {
          if (used[idx]) continue;
          if (segs[idx].src !== segs[curIdx].src) {
            next = idx;
            break;
          }
          if (next < 0) next = idx;
        }
        if (next < 0) break;
        used[next] = 1;
        cur = segs[next].b;
        curIdx = next;
        pts.push(cur);
      }
      if (loopKey(cur) !== startKey || pts.length < 4) continue;
      // округлить и убрать повторы подряд
      const clean = [];
      for (const p of pts) {
        const q = [+p[0].toFixed(1), +p[1].toFixed(1)];
        const last = clean[clean.length - 1];
        if (last && Math.abs(last[0] - q[0]) < 0.11 && Math.abs(last[1] - q[1]) < 0.11) continue;
        clean.push(q);
      }
      if (clean.length > 1) {
        const first = clean[0];
        const last = clean[clean.length - 1];
        if (Math.abs(first[0] - last[0]) < 0.11 && Math.abs(first[1] - last[1]) < 0.11) clean.pop();
      }
      if (clean.length < 3) continue;
      if (Math.abs(signedArea(clean)) < 0.5) continue;
      loops.push(clean);
    }
    return loops;
  }

  /**
   * `subject \ clip` для одной простой петли.
   * null — кромки не пересекаются, менять нечего (полностью внутри или снаружи).
   */
  function subtractPart(subject, clip) {
    if (!Array.isArray(subject) || !Array.isArray(clip)) return null;
    if (subject.length < 3 || clip.length < 3) return null;
    // Одинаковое направление обхода: иначе обратные дуги clip не склеятся.
    const S = signedArea(subject) < 0 ? subject.slice().reverse() : subject;
    const C = signedArea(clip) < 0 ? clip.slice().reverse() : clip;
    const ns = S.length;
    const nc = C.length;
    const sm = Array.from({ length: ns }, () => []);
    const cm = Array.from({ length: nc }, () => []);
    let hits = 0;
    let cuts = 0;
    for (let i = 0; i < ns; i++) {
      const a = S[i];
      const b = S[(i + 1) % ns];
      for (let j = 0; j < nc; j++) {
        const c = C[j];
        const d = C[(j + 1) % nc];
        const hit = segCross(a, b, c, d);
        if (!hit) continue;
        hits++;
        const p = [+hit.x.toFixed(4), +hit.y.toFixed(4)];
        if (hit.t > 1e-7 && hit.t < 1 - 1e-7) {
          sm[i].push({ t: hit.t, p });
          cuts++;
        }
        if (hit.u > 1e-7 && hit.u < 1 - 1e-7) {
          cm[j].push({ t: hit.u, p });
          cuts++;
        }
      }
    }
    // касание вершинами без разреза кромки — не повод что-то менять
    if (!hits || !cuts) return null;

    const segs = [];
    for (const s of splitEdges(S, sm)) {
      const mx = (s.a[0] + s.b[0]) / 2;
      const my = (s.a[1] + s.b[1]) / 2;
      if (!partContains(C, mx, my)) segs.push({ a: s.a, b: s.b, src: 0 });
    }
    for (const c of splitEdges(C, cm)) {
      const mx = (c.a[0] + c.b[0]) / 2;
      const my = (c.a[1] + c.b[1]) / 2;
      if (!partContains(S, mx, my)) continue;
      // кромка выреза идёт против обхода clip
      segs.push({ a: c.b, b: c.a, src: 1 });
    }
    return chainSegments(segs);
  }

  /**
   * Вырезать из набора петель все петли-препятствия.
   * @returns {{parts: Array, changed: boolean, intersections: number}}
   *   parts не пуст, если что-то осталось; changed — были ли пересечения.
   */
  function subtract(parts, blockers) {
    const src = Array.isArray(parts) ? parts.filter((p) => Array.isArray(p) && p.length >= 3) : [];
    const clips = Array.isArray(blockers) ? blockers.filter((p) => Array.isArray(p) && p.length >= 3) : [];
    let current = src.map((p) => p.map((q) => [q[0], q[1]]));
    let changed = false;
    let intersections = 0;
    for (const clip of clips) {
      const next = [];
      for (const part of current) {
        // быстрый отсев по габаритам: большинство соседей далеко
        const sb = partBounds(part);
        const cb = partBounds(clip);
        if (!sb || !cb || sb.x1 < cb.x0 || sb.x0 > cb.x1 || sb.y1 < cb.y0 || sb.y0 > cb.y1) {
          next.push(part);
          continue;
        }
        const res = subtractPart(part, clip);
        if (!res) {
          next.push(part);
          continue;
        }
        changed = true;
        intersections++;
        for (const p of res) next.push(p);
      }
      current = next;
    }
    return { parts: current, changed, intersections };
  }

  function partBounds(pts) {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const p of pts) {
      if (p[0] < x0) x0 = p[0];
      if (p[1] < y0) y0 = p[1];
      if (p[0] > x1) x1 = p[0];
      if (p[1] > y1) y1 = p[1];
    }
    return x0 === Infinity ? null : { x0, y0, x1, y1 };
  }

  // ----------------------------------------------------- прилипание к соседу

  /** Ближайшая точка отрезка и расстояние до неё. */
  function closestOnSegment(px, py, ax, ay, bx, by) {
    const dx = bx - ax;
    const dy = by - ay;
    const l2 = dx * dx + dy * dy;
    let t = l2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const x = ax + dx * t;
    const y = ay + dy * t;
    const ex = px - x;
    const ey = py - y;
    return { x, y, t, d2: ex * ex + ey * ey };
  }

  /**
   * Подтянуть кромки subject к кромкам соседей в пределах `tol` мировых px.
   *
   * Вычитание убирает пересечение, но не зазор: две линии, проведённые в
   * двух пикселях друг от друга, остаются двумя линиями. Здесь вершины
   * subject проецируются на ближайшую чужую кромку, а в его рёбра
   * вставляются чужие вершины, попавшие в полосу допуска (T-узлы). После
   * этого общий участок совпадает с кромкой соседа, а не просто лежит рядом.
   *
   * @returns {{parts: Array, moved: number, inserted: number}}
   *   `moved` — сколько вершин сдвинуто, `inserted` — сколько чужих вершин
   *   добавлено; 0/0 значит, что в допуск ничего не попало.
   */
  function snapParts(parts, blockers, tol) {
    const src = Array.isArray(parts)
      ? parts.filter((p) => Array.isArray(p) && p.length >= 3).map((p) => p.map((q) => [q[0], q[1]]))
      : [];
    const clips = Array.isArray(blockers) ? blockers.filter((p) => Array.isArray(p) && p.length >= 3) : [];
    const t = Number(tol);
    if (!src.length || !clips.length || !(t > 0)) return { parts: src, moved: 0, inserted: 0 };
    const t2 = t * t;
    const clipInfo = clips.map((p) => ({ pts: p, bb: partBounds(p) }));
    let moved = 0;
    let inserted = 0;
    const out = [];

    for (const part of src) {
      const pts = part.map((p) => [p[0], p[1]]);

      // 1. Вершины, стоящие близко к чужой кромке, садятся на неё.
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        let best = null;
        let bestD = t2;
        for (const info of clipInfo) {
          const bb = info.bb;
          if (!bb || p[0] < bb.x0 - t || p[0] > bb.x1 + t || p[1] < bb.y0 - t || p[1] > bb.y1 + t) continue;
          const cp = info.pts;
          for (let j = 0; j < cp.length; j++) {
            const a = cp[j];
            const b = cp[(j + 1) % cp.length];
            const q = closestOnSegment(p[0], p[1], a[0], a[1], b[0], b[1]);
            if (q.d2 <= bestD && (!best || q.d2 < best.d2)) {
              best = q;
              bestD = q.d2;
            }
          }
        }
        if (best && best.d2 > 1e-8) {
          pts[i] = [+best.x.toFixed(1), +best.y.toFixed(1)];
          moved++;
        }
      }

      // 2. Чужие вершины в полосе вдоль ребра становятся T-узлами: иначе
      //    длинное ребро пройдёт рядом с изломом соседа и разойдётся с ним.
      const grown = [];
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        grown.push(a);
        const minX = Math.min(a[0], b[0]) - t;
        const maxX = Math.max(a[0], b[0]) + t;
        const minY = Math.min(a[1], b[1]) - t;
        const maxY = Math.max(a[1], b[1]) + t;
        const cuts = [];
        for (const info of clipInfo) {
          const bb = info.bb;
          if (!bb || bb.x1 < minX || bb.x0 > maxX || bb.y1 < minY || bb.y0 > maxY) continue;
          for (const q of info.pts) {
            if (q[0] < minX || q[0] > maxX || q[1] < minY || q[1] > maxY) continue;
            const pr = closestOnSegment(q[0], q[1], a[0], a[1], b[0], b[1]);
            if (pr.d2 > t2 || pr.t <= 1e-6 || pr.t >= 1 - 1e-6) continue;
            cuts.push({ t: pr.t, p: q });
          }
        }
        if (!cuts.length) continue;
        cuts.sort((u, v) => u.t - v.t);
        let lastT = -1;
        for (const cut of cuts) {
          if (cut.t - lastT < 1e-6) continue;
          grown.push([cut.p[0], cut.p[1]]);
          lastT = cut.t;
          inserted++;
        }
      }

      const clean = [];
      for (const p of grown) {
        const last = clean[clean.length - 1];
        if (last && Math.abs(last[0] - p[0]) < 1e-6 && Math.abs(last[1] - p[1]) < 1e-6) continue;
        clean.push(p);
      }
      if (clean.length > 1) {
        const first = clean[0];
        const last = clean[clean.length - 1];
        if (Math.abs(first[0] - last[0]) < 1e-6 && Math.abs(first[1] - last[1]) < 1e-6) clean.pop();
      }
      if (clean.length >= 3) out.push(clean);
      else out.push(pts);
    }
    return { parts: out, moved, inserted };
  }

  // ------------------------------------------------------------ проверка

  /** Настоящее пересечение: обе точки резания внутри отрезков, не касание. */
  function properCross(a, b, c, d) {
    const hit = segCross(a, b, c, d);
    if (!hit) return null;
    if (hit.t <= 1e-6 || hit.t >= 1 - 1e-6 || hit.u <= 1e-6 || hit.u >= 1 - 1e-6) return null;
    return hit;
  }

  /** Рёбра петли с габаритами: проверка не перебирает заведомо далёкие пары. */
  function buildEdges(pts) {
    const out = [];
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      out.push({
        a,
        b,
        x0: Math.min(a[0], b[0]),
        y0: Math.min(a[1], b[1]),
        x1: Math.max(a[0], b[0]),
        y1: Math.max(a[1], b[1])
      });
    }
    return out;
  }

  function edgesCross(e, f) {
    if (e.x1 < f.x0 || e.x0 > f.x1 || e.y1 < f.y0 || e.y0 > f.y1) return null;
    return properCross(e.a, e.b, f.a, f.b);
  }

  function entryCenter(pts) {
    let x = 0;
    let y = 0;
    for (const p of pts) {
      x += p[0];
      y += p[1];
    }
    return [+(x / pts.length).toFixed(1), +(y / pts.length).toFixed(1)];
  }

  /**
   * Проверить границы. Ищет три вещи:
   *   cross      — кромки двух разных стран пересекаются;
   *   self       — кромка страны пересекает саму себя (внутри одной петли
   *                или между её частями);
   *   degenerate — петель меньше трёх точек или площадь почти нулевая.
   *
   * Совпадающие (коллинеарные) участки и касание вершинами не считаются:
   * это как раз общая граница, а не ошибка.
   *
   * @returns {Array<{type, a, b?, part?, partB?, at, count}>}
   *   `a`/`b` — id стран, `at` — точка для перехода, `count` — сколько
   *   пересечений в этой паре/петле.
   */
  function findIssues(list, opts = {}) {
    const limit = opts.limit > 0 ? opts.limit : 120;
    const entries = [];
    let next = 1;
    for (const country of list || []) {
      if (!country) continue;
      const id = country.id || next++;
      const parts = partsOf(country);
      for (let pi = 0; pi < parts.length; pi++) {
        const pts = parts[pi];
        if (!Array.isArray(pts) || pts.length < 3) continue;
        const area = Math.abs(signedArea(pts));
        const entry = {
          id,
          part: pi,
          pts,
          area,
          bb: partBounds(pts),
          edges: buildEdges(pts),
          issues: 0
        };
        entries.push(entry);
      }
    }
    const issues = [];
    const push = (issue) => {
      if (issues.length >= limit) return;
      issues.push(issue);
    };

    for (const entry of entries) {
      if (entry.area < 1) {
        push({
          type: 'degenerate',
          a: entry.id,
          part: entry.part,
          at: entryCenter(entry.pts),
          count: 1
        });
      }
    }

    // Внутри одной петли. Соседние рёбра не считаем: у них общая вершина.
    for (const entry of entries) {
      const edges = entry.edges;
      let count = 0;
      let at = null;
      for (let i = 0; i < edges.length; i++) {
        for (let j = i + 1; j < edges.length; j++) {
          if (j === i + 1 || (i === 0 && j === edges.length - 1)) continue;
          const hit = edgesCross(edges[i], edges[j]);
          if (!hit) continue;
          count++;
          if (!at) at = [+hit.x.toFixed(1), +hit.y.toFixed(1)];
        }
      }
      if (count) {
        push({ type: 'self', a: entry.id, part: entry.part, at, count });
      }
    }

    // Между петлями: разные страны — cross, части одной страны — self.
    for (let i = 0; i < entries.length; i++) {
      const ea = entries[i];
      for (let j = i + 1; j < entries.length; j++) {
        const eb = entries[j];
        if (ea.id === eb.id && ea.part === eb.part) continue;
        if (!ea.bb || !eb.bb) continue;
        if (ea.bb.x1 < eb.bb.x0 || ea.bb.x0 > eb.bb.x1 || ea.bb.y1 < eb.bb.y0 || ea.bb.y0 > eb.bb.y1) continue;
        let count = 0;
        let at = null;
        for (const e of ea.edges) {
          for (const f of eb.edges) {
            const hit = edgesCross(e, f);
            if (!hit) continue;
            count++;
            if (!at) at = [+hit.x.toFixed(1), +hit.y.toFixed(1)];
          }
        }
        if (!count) continue;
        if (ea.id === eb.id) {
          push({ type: 'self', a: ea.id, part: ea.part, partB: eb.part, at, count });
        } else {
          push({ type: 'cross', a: ea.id, b: eb.id, part: ea.part, partB: eb.part, at, count });
        }
      }
    }
    return issues;
  }

  // ------------------------------------------------------------- упрощение

  /**
   * Дуглас–Пекер для замкнутого контура. На дальнем плане тысячи точек
   * периметра не нужны: порог задаётся в мировых пикселях (stride), поэтому
   * форма на экране не меняется заметно, а работы меньше на порядок.
   *
   * У замкнутого контура нельзя брать первую и последнюю точку как якоря —
   * они совпадают, отрезок вырождается в ноль, и упрощение не убирает ничего.
   * Поэтому берём два якоря: первую точку и самую далёкую от неё, и упрощаем
   * две дуги между ними.
   */
  function simplifyClosed(pts, tol) {
    const n = pts.length;
    if (n < 8 || !(tol > 0)) return pts;
    let far = 0;
    let best = -1;
    for (let i = 1; i < n; i++) {
      const dx = pts[i][0] - pts[0][0];
      const dy = pts[i][1] - pts[0][1];
      const d = dx * dx + dy * dy;
      if (d > best) {
        best = d;
        far = i;
      }
    }
    if (far < 2) return pts;
    const keep = new Uint8Array(n);
    keep[0] = 1;
    keep[far] = 1;
    const dp = (idx) => {
      const m = idx.length;
      if (m < 3) return;
      const stack = [[0, m - 1]];
      while (stack.length) {
        const [a, b] = stack.pop();
        const pa = pts[idx[a]];
        const pb = pts[idx[b]];
        const dx = pb[0] - pa[0];
        const dy = pb[1] - pa[1];
        const len = Math.hypot(dx, dy) || 1;
        let at = -1;
        let dist = tol;
        for (let k = a + 1; k < b; k++) {
          const p = pts[idx[k]];
          const d = Math.abs((p[0] - pa[0]) * dy - (p[1] - pa[1]) * dx) / len;
          if (d > dist) {
            dist = d;
            at = k;
          }
        }
        if (at > 0) {
          keep[idx[at]] = 1;
          stack.push([a, at], [at, b]);
        }
      }
    };
    const first = [];
    for (let i = 0; i <= far; i++) first.push(i);
    dp(first);
    const second = [];
    for (let i = far; i < n; i++) second.push(i);
    second.push(0);
    dp(second);
    const out = [];
    for (let i = 0; i < n; i++) if (keep[i]) out.push(pts[i]);
    return out.length >= 3 ? out : pts;
  }

  // --------------------------------------------------------------- штрих

  /**
   * Дрожание контура «от руки». Амплитуда и длина волны — в мировых px,
   * поэтому на большом листе дрожание такое же заметное, как на малом.
   *
   * Смещение идёт по нормали к линии, а шум берётся на окружности
   * (`cos t`, `sin t`), а не на отрезке: тогда в точке замыкания контура нет
   * разрыва — шум периодичен по построению, а не по совпадению.
   */
  function hash2(ix, iy, seed) {
    let h = Math.imul(ix | 0, 0x27d4eb2d) ^ Math.imul(iy | 0, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }

  function smoothNoise(x, y, seed) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const a = hash2(ix, iy, seed);
    const b = hash2(ix + 1, iy, seed);
    const c = hash2(ix, iy + 1, seed);
    const d = hash2(ix + 1, iy + 1, seed);
    return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
  }

  function wobbleClosed(pts, amp, wavelength, seed) {
    const n = pts.length;
    if (n < 3 || !(amp > 0)) return pts;
    let perim = 0;
    for (let i = 1; i < n; i++) perim += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    perim += Math.hypot(pts[0][0] - pts[n - 1][0], pts[0][1] - pts[n - 1][1]);
    if (!(perim > 0)) return pts;
    const k = perim / Math.max(1, wavelength);
    const out = [];
    let s = 0;
    for (let i = 0; i < n; i++) {
      const p = pts[i];
      const prev = pts[(i - 1 + n) % n];
      const next = pts[(i + 1) % n];
      let tx = next[0] - prev[0];
      let ty = next[1] - prev[1];
      const tl = Math.hypot(tx, ty) || 1;
      tx /= tl;
      ty /= tl;
      const t = (s / perim) * Math.PI * 2;
      const v = smoothNoise(Math.cos(t) * k + 11.3, Math.sin(t) * k - 7.7, seed) - 0.5;
      const d = v * 2 * amp;
      // нормаль к касательной: (-ty, tx)
      out.push([+(p[0] - ty * d).toFixed(1), +(p[1] + tx * d).toFixed(1)]);
      const q = pts[(i + 1) % n];
      s += Math.hypot(q[0] - p[0], q[1] - p[1]);
    }
    return out;
  }

  /**
   * Разрезать замкнутый контур на отрезки пунктира. Длина в мировых
   * пикселях, поэтому рисунок не зависит от зума и не «плывёт» на стыке
   * тайлов. Возвращает открытые ломаные — рендер рисует каждую отдельно.
   */
  function dashRuns(pts, on, off) {
    if (!(on > 0) || !(off > 0)) return [pts];
    const period = on + off;
    const runs = [];
    const n = pts.length;
    let run = null;
    let phase = 0;
    for (let i = 0; i < n; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len = Math.hypot(dx, dy);
      if (len < 1e-9) continue;
      let pos = 0;
      while (pos < len - 1e-9) {
        // граница текущей фазы: конец штриха или конец промежутка
        const limit = phase < on ? on : period;
        const step = Math.min(limit - phase, len - pos);
        if (phase < on) {
          const x0 = a[0] + (dx * pos) / len;
          const y0 = a[1] + (dy * pos) / len;
          const x1 = a[0] + (dx * (pos + step)) / len;
          const y1 = a[1] + (dy * (pos + step)) / len;
          if (!run) run = [[x0, y0], [x1, y1]];
          else run.push([x1, y1]);
        } else if (run) {
          runs.push(run);
          run = null;
        }
        pos += step;
        phase += step;
        if (phase >= period - 1e-9) phase = 0;
        else if (phase >= on - 1e-9) phase = on;
      }
    }
    if (run && run.length >= 2) runs.push(run);
    return runs.length ? runs : [pts];
  }

  // ------------------------------------------------------------------ файл

  function toJSON(list) {
    return {
      version: 1,
      countries: (list || []).map((c) => ({
        id: c.id,
        ...(c.provinces?.length ? { provinces: c.provinces } : {}),
        name: c.name || null,
        parts: c.parts || [],
        color: c.color,
        width: c.width,
        dash: c.dash ? 1 : 0,
        coast: c.coast ? 1 : 0,
        capital: c.capital || null,
        source: c.source === 'gen' ? 'gen' : 'hand'
      }))
    };
  }

  function fromJSON(data) {
    if (!data) return [];
    if (Array.isArray(data)) return normalize(data);
    return normalize(Array.isArray(data.countries) ? data.countries : []);
  }

  AF.Countries = {
    DEFAULT_COLOR,
    DEFAULT_WIDTH,
    normalize,
    nextId,
    bounds,
    pointIn,
    fitsProvince,
    distanceToBorderSq,
    signedArea,
    subtract,
    snapParts,
    findIssues,
    simplifyClosed,
    wobbleClosed,
    dashRuns,
    toJSON,
    fromJSON
  };
})();
