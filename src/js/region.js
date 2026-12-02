'use strict';

/**
 * Region — выделенная область и перенос суши.
 *
 * Задача: обвести материк лассо и перенести его по карте (а в следующих шагах —
 * скопировать и сохранить в файл). Модуль без DOM и без знания о документе:
 * работает с маской суши (1 байт на пиксель, 0…255 — покрытие), полигоном в
 * мировых пикселях и прямоугольником, в котором полигон помещается.
 *
 * Почему не «просто сдвинуть пиксели»:
 *  - пиксель принадлежит одному месту, поэтому перенос — это вырезать и вставить,
 *    а не копировать поверх;
 *  - край среза должен быть мягким, иначе на месте разреза видна лестница из
 *    целых пикселей; поэтому покрытие считается по двум подстрокам на пиксель
 *    и точным кускам по горизонтали (0…255);
 *  - вставка не имеет права съедать чужую сушу: при наложении берётся максимум,
 *    иначе мягкий край вырезал бы дырку в том материке, на который его положили.
 *
 * Что здесь есть: прямоугольник, попадание точки, покрытие, «взять кусок»
 * (с вырезанием и без), «положить кусок», прямоугольник со сдвигом, площадь.
 */
(() => {
  const AF = (window.AF = window.AF || {});

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  /** Прямоугольник, в который помещается полигон: целые, [x0, x1) × [y0, y1). */
  function bboxOf(pts, w, h) {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const p of pts || []) {
      if (!p) continue;
      if (p[0] < x0) x0 = p[0];
      if (p[0] > x1) x1 = p[0];
      if (p[1] < y0) y0 = p[1];
      if (p[1] > y1) y1 = p[1];
    }
    if (!Number.isFinite(x0)) return null;
    const rx0 = clamp(Math.floor(x0), 0, w);
    const ry0 = clamp(Math.floor(y0), 0, h);
    const rx1 = clamp(Math.ceil(x1) + 1, 0, w);
    const ry1 = clamp(Math.ceil(y1) + 1, 0, h);
    if (rx1 <= rx0 || ry1 <= ry0) return null;
    return { x0: rx0, y0: ry0, x1: rx1, y1: ry1 };
  }

  /** Точка внутри замкнутого полигона (правило чётности). */
  function pointInPoly(pts, x, y) {
    if (!pts || pts.length < 3) return false;
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const xi = pts[i][0];
      const yi = pts[i][1];
      const xj = pts[j][0];
      const yj = pts[j][1];
      if ((yi > y) !== (yj > y)) {
        const xc = xi + ((y - yi) * (xj - xi)) / (yj - yi);
        if (x < xc) inside = !inside;
      }
    }
    return inside;
  }

  /**
   * Покрытие полигона: Uint8Array размером с прямоугольник, 0…255.
   *
   * Две подстроки на пиксель по вертикали (0.25 и 0.75) и точный кусок по
   * горизонтали. Полностью покрытый пиксель даёт 2 × 128 → 255, край — долю.
   * Это ровно один мягкий пиксель на границе, без лестницы и без размытия.
   */
  function coverage(pts, rect) {
    const rw = rect.x1 - rect.x0;
    const rh = rect.y1 - rect.y0;
    const cov = new Uint16Array(rw * rh);
    if (!pts || pts.length < 3 || rw <= 0 || rh <= 0) return new Uint8Array(rw * rh);

    // Рёбра один раз: на каждой подстроке нужны только они.
    const edges = [];
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const ax = pts[j][0];
      const ay = pts[j][1];
      const bx = pts[i][0];
      const by = pts[i][1];
      if (ay === by) continue;
      edges.push(ax, ay, bx, by);
    }
    const ec = edges.length / 4;
    if (!ec) return new Uint8Array(rw * rh);

    const SUB = 2;
    const half = 255 / SUB;
    const xs = [];
    for (let row = 0; row < rh; row++) {
      const rowBase = row * rw;
      for (let s = 0; s < SUB; s++) {
        const y = rect.y0 + row + (s + 0.5) / SUB;
        xs.length = 0;
        for (let e = 0; e < ec; e++) {
          const o = e * 4;
          const ay = edges[o + 1];
          const by = edges[o + 3];
          if ((ay > y) === (by > y)) continue;
          const ax = edges[o];
          const bx = edges[o + 2];
          xs.push(ax + ((y - ay) * (bx - ax)) / (by - ay));
        }
        if (xs.length < 2) continue;
        xs.sort((a, b) => a - b);
        for (let k = 0; k + 1 < xs.length; k += 2) {
          const xa = xs[k];
          const xb = xs[k + 1];
          if (!(xb > xa)) continue;
          const p0 = Math.floor(xa);
          const p1 = Math.ceil(xb);
          for (let px = p0; px < p1; px++) {
            const ix = px - rect.x0;
            if (ix < 0 || ix >= rw) continue;
            const ov = Math.min(px + 1, xb) - Math.max(px, xa);
            if (ov <= 0) continue;
            cov[rowBase + ix] += Math.round(ov * half);
          }
        }
      }
    }

    const out = new Uint8Array(rw * rh);
    for (let i = 0; i < out.length; i++) out[i] = cov[i] > 255 ? 255 : cov[i];
    return out;
  }

  /**
   * Взять кусок из маски, не трогая её: {rect, cov, piece}.
   * `piece` — то, что уйдёт на новое место, с сохранением мягкого края.
   */
  function pieceOf(mask, w, h, pts) {
    const rect = bboxOf(pts, w, h);
    if (!rect) return null;
    const cov = coverage(pts, rect);
    const rw = rect.x1 - rect.x0;
    const rh = rect.y1 - rect.y0;
    const piece = new Uint8Array(rw * rh);
    for (let y = 0; y < rh; y++) {
      const src = (rect.y0 + y) * w + rect.x0;
      const dst = y * rw;
      for (let x = 0; x < rw; x++) {
        const c = cov[dst + x];
        if (!c) continue;
        const m = mask[src + x];
        if (!m) continue;
        piece[dst + x] = c >= 255 ? m : Math.round((m * c) / 255);
      }
    }
    return { rect, cov, piece };
  }

  /**
   * Вырезать кусок из маски на месте (источник остаётся пустым).
   * Возвращает {rect, cov, piece}; повторный вызов на уже вырезанном месте
   * ничего не портит — берётся разница, а не «обнуление по полигону».
   */
  function cut(mask, w, h, pts) {
    const sel = pieceOf(mask, w, h, pts);
    if (!sel) return null;
    eraseBySel(mask, w, sel);
    return sel;
  }

  /** Стереть из маски ровно то, что лежит в куске (источник — в ноль). */
  function eraseBySel(mask, w, sel) {
    const rect = sel.rect;
    const rw = rect.x1 - rect.x0;
    const rh = rect.y1 - rect.y0;
    for (let y = 0; y < rh; y++) {
      const row = (rect.y0 + y) * w + rect.x0;
      const src = y * rw;
      for (let x = 0; x < rw; x++) {
        const v = sel.piece[src + x];
        if (!v) continue;
        const i = row + x;
        const m = mask[i];
        mask[i] = m > v ? m - v : 0;
      }
    }
  }

  /**
   * Стереть источник, считая от исходной копии: mask = base - piece.
   * Так повторный проход по тому же месту не вычитает пиксель дважды —
   * при перетаскивании это важно, драг пересчитывает картинку каждый кадр.
   */
  function clearSource(mask, base, w, sel) {
    const rect = sel.rect;
    const rw = rect.x1 - rect.x0;
    const rh = rect.y1 - rect.y0;
    for (let y = 0; y < rh; y++) {
      const row = (rect.y0 + y) * w + rect.x0;
      const src = y * rw;
      for (let x = 0; x < rw; x++) {
        const v = sel.piece[src + x];
        const i = row + x;
        if (!v) {
          mask[i] = base[i];
          continue;
        }
        const m = base[i];
        mask[i] = m > v ? m - v : 0;
      }
    }
  }

  /** Положить кусок в маску со сдвигом. Суша только добавляется (максимум). */
  function paste(mask, w, h, sel, dx, dy) {
    const rect = sel.rect;
    const rw = rect.x1 - rect.x0;
    const rh = rect.y1 - rect.y0;
    const x0 = Math.round(rect.x0 + dx);
    const y0 = Math.round(rect.y0 + dy);
    const ix0 = Math.max(0, x0);
    const iy0 = Math.max(0, y0);
    const ix1 = Math.min(w, x0 + rw);
    const iy1 = Math.min(h, y0 + rh);
    if (ix1 <= ix0 || iy1 <= iy0) return null;
    for (let y = iy0; y < iy1; y++) {
      const srcRow = (y - y0) * rw;
      const dstRow = y * w;
      for (let x = ix0; x < ix1; x++) {
        const v = sel.piece[srcRow + (x - x0)];
        if (!v) continue;
        const i = dstRow + x;
        if (mask[i] < v) mask[i] = v;
      }
    }
    return { x0: ix0, y0: iy0, x1: ix1, y1: iy1 };
  }

  /** Прямоугольник куска после сдвига, обрезанный по листу. */
  function shiftRect(rect, dx, dy, w, h) {
    const x0 = Math.max(0, Math.round(rect.x0 + dx));
    const y0 = Math.max(0, Math.round(rect.y0 + dy));
    const x1 = Math.min(w, Math.round(rect.x1 + dx));
    const y1 = Math.min(h, Math.round(rect.y1 + dy));
    if (x1 <= x0 || y1 <= y0) return null;
    return { x0, y0, x1, y1 };
  }

  /** Площадь выделения в пикселях листа (по мягкому покрытию). */
  function area(sel) {
    if (!sel || !sel.cov) return 0;
    let sum = 0;
    for (let i = 0; i < sel.cov.length; i++) sum += sel.cov[i];
    return sum / 255;
  }

  /** Сумма суши внутри куска — «сколько реально унесём». */
  function landArea(sel) {
    if (!sel || !sel.piece) return 0;
    let sum = 0;
    for (let i = 0; i < sel.piece.length; i++) sum += sel.piece[i];
    return sum / 255;
  }

  AF.Region = {
    bboxOf,
    pointInPoly,
    coverage,
    pieceOf,
    cut,
    eraseBySel,
    clearSource,
    paste,
    shiftRect,
    area,
    landArea
  };
})();
