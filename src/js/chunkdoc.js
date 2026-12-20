'use strict';

/**
 * ChunkDoc — документ мира, который читает чанки с мип-уровнями.
 *
 * Чем отличается от WorldDoc:
 *  - чанк хранит не только маску 1:1, но и пирамиду уменьшенных копий
 *    (1/2, 1/4 … 1/64). Дальний план рисуется по грубому уровню, поэтому
 *    регион «тайл + кольцо» остаётся маленьким на любом зуме;
 *  - уровень выбирается по stride кадра: при stride 8 берётся маска 1/8,
 *    и на один экранный пиксель приходится один пиксель маски;
 *  - SDF по-прежнему считается на регион, но регион теперь не растёт
 *    с зумом: 264–384 px вместо 2048² на общем плане.
 *
 * Маска уровня живёт в мировых координатах через `MapDoc.maskScale`:
 * шум, рваный край и текстуры считаются от мира, а поле расстояний
 * переводится в мировые пиксели. Поэтому шва между уровнями нет.
 *
 * Чего пока нет: записи (только чтение), асинхронного провайдера,
 * кэша SDF между кадрами, растрового слоя рек.
 */
(() => {
  const AF = window.AF || (window.AF = {});
  const { MapDoc } = AF;

  const DEFAULT_CHUNK = 1024;
  const DEFAULT_LEVELS = 7; // 1/1 … 1/64
  const DEFAULT_PAD = 64;
  const DEFAULT_BUDGET = 96 * 1024 * 1024;

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const unionRect = (a, b) => {
    if (!a) return { x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1 };
    return {
      x0: Math.min(a.x0, b.x0),
      y0: Math.min(a.y0, b.y0),
      x1: Math.max(a.x1, b.x1),
      y1: Math.max(a.y1, b.y1)
    };
  };

  /** Наибольшая степень двойки, не больше n. */
  function pow2AtMost(n) {
    let v = 1;
    while (v * 2 <= n) v *= 2;
    return v;
  }

  class ChunkDoc {
    /**
     * @param {{w:number,h:number,palette?:object,seed?:number,chunk?:number,
     *          levels?:number,
     *          provider:{readChunk:(cx:number,cy:number,level:number)=>Uint8Array|null},
     *          budget?:number,pad?:number}} opts
     */
    constructor(opts) {
      this.w = Math.max(1, Math.round(opts.w));
      this.h = Math.max(1, Math.round(opts.h));
      this.chunk = Math.max(16, Math.round(opts.chunk || DEFAULT_CHUNK));
      // Уровней не больше, чем позволяет чанк: 1024 → 1/1 … 1/512.
      const maxLevels = Math.floor(Math.log2(this.chunk)) + 1;
      this.levels = Math.max(1, Math.min(maxLevels, Math.round(opts.levels || DEFAULT_LEVELS)));
      this.cols = Math.ceil(this.w / this.chunk);
      this.rows = Math.ceil(this.h / this.chunk);
      this.provider = opts.provider;
      if (!this.provider || typeof this.provider.readChunk !== 'function') {
        throw new Error('ChunkDoc: нужен provider.readChunk(cx, cy, level)');
      }
      this.budget = opts.budget || DEFAULT_BUDGET;
      this.pad = Math.max(16, Math.round(opts.pad || DEFAULT_PAD));
      this.seed = opts.seed | 0;

      // Цвета и палитра — те же, что у монолита: считает MapDoc 1×1.
      this._colorDoc = new MapDoc(1, 1, opts.palette || (AF.PRESETS && AF.PRESETS[0]) || {});
      this.palette = this._colorDoc.palette;
      this.colors = this._colorDoc.colors;

      const A = AF.Appearance;
      this.style = A ? A.normalizeMapStyle(opts.style) : opts.style || {};
      this.textures = { land: null, water: null };
      if (opts.textures) this.setTextures(opts.textures);
      this.hydro = null;
      this.mountains = null;
      this.countries = null;
      // Одна запись в index.json на город, в том числе на стыке чанков.
      this.cities = [];
      this.climate = null;
      // Видимость — вид, а не данные (как у MapDoc).
      this.visibility = Object.assign({}, this._colorDoc.visibility || {});

      this._cache = new Map();
      this._bytes = 0;
      this._scratch = null;
      this._climateDirty = false;
      // Правленые чанки: { cx, cy, level0, levels } — живут до сохранения.
      // levels кэшируется лениво: во время мазка на 1:1 мипы не нужны.
      this._dirty = new Map();
      this._stroke = null;
      this.stats = { loads: 0, hits: 0, evictions: 0, peakBytes: 0, renders: 0 };
    }

    // ------------------------------------------------------------ оформление
    setPalette(palette) {
      this._colorDoc.setPalette(palette);
      this.palette = this._colorDoc.palette;
      this.colors = this._colorDoc.colors;
      // Цвета биомов зависят от палитры: куску нужно пересобрать LUT.
      this._climateDirty = true;
    }

    /** Пересобрать производные цвета — тот же контракт, что у MapDoc. */
    rebuildColors() {
      this._colorDoc.rebuildColors();
      this.palette = this._colorDoc.palette;
      this.colors = this._colorDoc.colors;
      this._climateDirty = true;
    }

    setStyle(style) {
      const A = AF.Appearance;
      this.style = A ? A.normalizeMapStyle(style) : Object.assign({}, style);
    }

    setTextures(textures) {
      this.textures = { land: null, water: null };
      if (!textures) return;
      for (const kind of ['land', 'water']) {
        const tex = textures[kind];
        const ok = tex && tex.data && tex.w && tex.h &&
          (tex.w & (tex.w - 1)) === 0 && (tex.h & (tex.h - 1)) === 0;
        if (ok) this.textures[kind] = tex;
      }
    }

    setHydro(hydro) {
      this.hydro = hydro || null;
    }

    setMountains(mountains) {
      this.mountains = mountains || null;
    }

    setCountries(countries) {
      this.countries = Array.isArray(countries) ? countries : null;
    }

    setClimate(climate) {
      this.climate = climate || null;
      this._climateDirty = true;
    }

    setVisibility(visibility) {
      this.visibility = visibility || {};
    }

    // ---------------------------------------------------------------- чанки

    /** Сколько байт занимает кэш масок прямо сейчас. */
    get cacheBytes() {
      return this._bytes;
    }

    /** Освободить только чистые данные чтения; правленые чанки не трогаются. */
    clearCache() {
      this._cache.clear();
      this._bytes = 0;
      this._scratch = null;
    }

    /** Временно ограничить кэш, например при последовательном экспорте. */
    setCacheBudget(bytes) {
      this.budget = Math.max(this.chunk * this.chunk, Math.round(Number(bytes) || 0));
      this.#evict();
      return this.budget;
    }

    /** Сколько всего чанков в сетке мира. */
    get chunkCount() {
      return this.cols * this.rows;
    }

    /** Полный размер маски мира в байтах — для сравнения с кэшем. */
    get worldBytes() {
      return this.w * this.h;
    }

    /** Размер стороны чанка на уровне: 1024, 512 … 16. */
    cellsAt(level) {
      return this.chunk >> level;
    }

    /**
     * Вся маска на грубом уровне — одной картинкой. Нужна климату: ему
     * достаточно суши на клетках, а не полного разрешения. Уровень надо
     * выбирать так, чтобы `w/L · h/L` оставалось в единицах мегапикселей:
     * для 48 Мп это 1/4 (≈3 Мп), а не 1/1.
     */
    levelMask(level) {
      const l = Math.max(0, Math.min(this.levels - 1, Math.round(level)));
      const cells = this.cellsAt(l);
      const gw = this.cols * cells;
      const gh = this.rows * cells;
      const out = new Uint8Array(gw * gh);
      for (let cy = 0; cy < this.rows; cy++) {
        for (let cx = 0; cx < this.cols; cx++) {
          const src = this.#read(cx, cy, l);
          if (!src) continue;
          const ox = cx * cells;
          const oy = cy * cells;
          for (let y = 0; y < cells; y++) {
            out.set(src.subarray(y * cells, (y + 1) * cells), (oy + y) * gw + ox);
          }
        }
      }
      return { data: out, w: gw, h: gh, cells, level: l };
    }

    // ------------------------------------------------------------- правка
    //
    // Кисть не держит всю маску: на каждый штамп собирается маленький патч
    // «круг + запас», он штампуется обычным MapDoc, а изменившийся
    // прямоугольник переносится в level0 задетых чанков. Куски помечаются
    // грязными, мипы пересобираются лениво (при чтении грубого уровня).

    /** Начать мазок: до первого штампа ничего не читается. */
    beginStroke() {
      this._stroke = { rect: null, before: null };
      return { chunkStroke: true };
    }

    /** Все правленые чанки — для сохранения. */
    dirtyChunks() {
      return Array.from(this._dirty.values(), (e) => ({ cx: e.cx, cy: e.cy, data: e.level0 }));
    }

    get dirtyCount() {
      return this._dirty.size;
    }

    /** После успешной записи: сбросить грязные и старый кэш этих чанков. */
    clearDirty() {
      for (const [idx] of this._dirty) {
        for (let l = 0; l < this.levels; l++) this._cache.delete(`${l}:${idx}`);
      }
      this._dirty.clear();
    }

    /** Снимок прямоугольника из чанков (level0), мировые координаты. */
    readMaskRect(rect) {
      const rw = Math.max(0, rect.x1 - rect.x0);
      const rh = Math.max(0, rect.y1 - rect.y0);
      const out = new Uint8Array(rw * rh);
      if (!rw || !rh) return out;
      const chunk = this.chunk;
      const c0x = Math.floor(rect.x0 / chunk);
      const c0y = Math.floor(rect.y0 / chunk);
      const c1x = Math.floor((rect.x1 - 1) / chunk);
      const c1y = Math.floor((rect.y1 - 1) / chunk);
      for (let cy = c0y; cy <= c1y; cy++) {
        for (let cx = c0x; cx <= c1x; cx++) {
          const src = this.#read(cx, cy, 0);
          if (!src) continue;
          const sx0 = cx * chunk;
          const sy0 = cy * chunk;
          const ix0 = Math.max(rect.x0, sx0);
          const iy0 = Math.max(rect.y0, sy0);
          const ix1 = Math.min(rect.x1, sx0 + chunk);
          const iy1 = Math.min(rect.y1, sy0 + chunk);
          for (let y = iy0; y < iy1; y++) {
            const srcRow = (y - sy0) * chunk + (ix0 - sx0);
            const dstRow = (y - rect.y0) * rw + (ix0 - rect.x0);
            out.set(src.subarray(srcRow, srcRow + (ix1 - ix0)), dstRow);
          }
        }
      }
      return out;
    }

    /** Грязный чанк: своя копия level0, чтобы кэш мог её выкинуть. */
    #dirtyChunk(cx, cy) {
      const idx = cy * this.cols + cx;
      let e = this._dirty.get(idx);
      if (e) return e;
      const src = this.#read(cx, cy, 0);
      const level0 = src ? src.slice() : new Uint8Array(this.chunk * this.chunk);
      e = { cx, cy, level0, levels: null };
      this._dirty.set(idx, e);
      return e;
    }

    /** Пирамида из level0: 1/1 … 1/64, как в файлах проекта. */
    #levels(level0) {
      const out = [level0];
      let src = level0;
      let dim = this.chunk;
      for (let l = 1; l < this.levels; l++) {
        const d = dim >> 1;
        const next = new Uint8Array(d * d);
        for (let y = 0; y < d; y++) {
          const r0 = (y * 2) * dim;
          const r1 = r0 + dim;
          for (let x = 0; x < d; x++) {
            const x0 = x * 2;
            next[y * d + x] = (src[r0 + x0] + src[r0 + x0 + 1] + src[r1 + x0] + src[r1 + x0 + 1] + 2) >> 2;
          }
        }
        out.push(next);
        src = next;
        dim = d;
      }
      return out;
    }

    /** Загрузить прямоугольник из чанков в маску маленького MapDoc. */
    #fillPatch(patch, px0, py0) {
      const rw = patch.w;
      const rh = patch.h;
      const chunk = this.chunk;
      const c0x = Math.floor(px0 / chunk);
      const c0y = Math.floor(py0 / chunk);
      const c1x = Math.floor((px0 + rw - 1) / chunk);
      const c1y = Math.floor((py0 + rh - 1) / chunk);
      for (let cy = c0y; cy <= c1y; cy++) {
        for (let cx = c0x; cx <= c1x; cx++) {
          const src = this.#read(cx, cy, 0);
          if (!src) continue;
          const sx0 = cx * chunk;
          const sy0 = cy * chunk;
          const ix0 = Math.max(px0, sx0);
          const iy0 = Math.max(py0, sy0);
          const ix1 = Math.min(px0 + rw, sx0 + chunk);
          const iy1 = Math.min(py0 + rh, sy0 + chunk);
          for (let y = iy0; y < iy1; y++) {
            const srcRow = (y - sy0) * chunk + (ix0 - sx0);
            patch.mask.set(src.subarray(srcRow, srcRow + (ix1 - ix0)), (y - py0) * rw + (ix0 - px0));
          }
        }
      }
    }

    /** Перенести прямоугольник из патча в level0 задетых чанков. */
    #copyPatch(patch, px0, py0, rect) {
      const chunk = this.chunk;
      const c0x = Math.floor(rect.x0 / chunk);
      const c0y = Math.floor(rect.y0 / chunk);
      const c1x = Math.floor((rect.x1 - 1) / chunk);
      const c1y = Math.floor((rect.y1 - 1) / chunk);
      for (let cy = c0y; cy <= c1y; cy++) {
        for (let cx = c0x; cx <= c1x; cx++) {
          const e = this.#dirtyChunk(cx, cy);
          const sx0 = cx * chunk;
          const sy0 = cy * chunk;
          const ix0 = Math.max(rect.x0, sx0);
          const iy0 = Math.max(rect.y0, sy0);
          const ix1 = Math.min(rect.x1, sx0 + chunk);
          const iy1 = Math.min(rect.y1, sy0 + chunk);
          for (let y = iy0; y < iy1; y++) {
            const pRow = (y - py0) * patch.w + (ix0 - px0);
            const cRow = (y - sy0) * chunk + (ix0 - sx0);
            e.level0.set(patch.mask.subarray(pRow, pRow + (ix1 - ix0)), cRow);
          }
          e.levels = null;
        }
      }
    }

    /** До-снимок «как было» для прямоугольника, до записи штампа. */
    #growBefore(rect) {
      const st = this._stroke;
      if (!st) return;
      const r = {
        x0: Math.max(0, Math.floor(rect.x0)),
        y0: Math.max(0, Math.floor(rect.y0)),
        x1: Math.min(this.w, Math.ceil(rect.x1)),
        y1: Math.min(this.h, Math.ceil(rect.y1))
      };
      if (r.x1 <= r.x0 || r.y1 <= r.y0) return;
      if (!st.rect) {
        st.rect = r;
        st.before = this.readMaskRect(r);
        return;
      }
      const old = st.rect;
      if (r.x0 >= old.x0 && r.y0 >= old.y0 && r.x1 <= old.x1 && r.y1 <= old.y1) return;
      const nr = unionRect(old, r);
      const nw = nr.x1 - nr.x0;
      const ow = old.x1 - old.x0;
      const oh = old.y1 - old.y0;
      // Читаем текущее состояние нового прямоугольника и возвращаем на место
      // старый «до»: в старом прямоугольнике чанки уже изменены мазком.
      const fresh = this.readMaskRect(nr);
      for (let y = 0; y < oh; y++) {
        fresh.set(st.before.subarray(y * ow, (y + 1) * ow), (y + old.y0 - nr.y0) * nw + (old.x0 - nr.x0));
      }
      st.rect = nr;
      st.before = fresh;
    }

    /** Один штамп в мировых координатах: патч, штамп, перенос в чанки. */
    #stampWorld(cx, cy, radius, amount, softness, mode, rough, detail) {
      const m = 2;
      const x0 = clamp(Math.floor(cx - radius) - m, 0, this.w);
      const y0 = clamp(Math.floor(cy - radius) - m, 0, this.h);
      const x1 = clamp(Math.ceil(cx + radius) + m, 0, this.w);
      const y1 = clamp(Math.ceil(cy + radius) + m, 0, this.h);
      const rw = x1 - x0;
      const rh = y1 - y0;
      if (rw <= 0 || rh <= 0) return null;
      const patch = new MapDoc(rw, rh, this.palette);
      patch.seed = this.seed;
      patch.mask.fill(0);
      this.#fillPatch(patch, x0, y0);
      const local = patch.stamp(cx - x0, cy - y0, radius, amount, softness, mode, rough, detail);
      if (!local) return null;
      const rect = {
        x0: clamp(x0 + local.x0, 0, this.w),
        y0: clamp(y0 + local.y0, 0, this.h),
        x1: clamp(x0 + local.x1, 0, this.w),
        y1: clamp(y0 + local.y1, 0, this.h)
      };
      if (rect.x1 <= rect.x0 || rect.y1 <= rect.y0) return null;
      this.#growBefore(rect);
      this.#copyPatch(patch, x0, y0, rect);
      return rect;
    }

    /** Тот же контракт, что у MapDoc.paintSegment: мазок по отрезку. */
    paintSegment(x0, y0, x1, y1, opts) {
      if (!this._stroke) this.beginStroke();
      const radius = Math.max(1, opts.radius || 1);
      const strength = clamp(opts.strength == null ? 1 : opts.strength, 0, 1);
      const softness = clamp(opts.softness == null ? 1 : opts.softness, 0, 1);
      const mode = opts.mode === 'water' ? 'water' : 'land';
      const pressure = opts.pressure == null ? 1 : clamp(opts.pressure, 0.05, 1);
      const rough = clamp(opts.rough == null ? 0 : opts.rough, 0, 1);
      const detail = clamp(Math.round(opts.detail || 1), 1, 8);
      const dx = x1 - x0;
      const dy = y1 - y0;
      const len = Math.hypot(dx, dy);
      const spacing = Math.max(1.5, radius * 0.22);
      const steps = Math.max(1, Math.ceil(len / spacing));
      let bb = null;
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const b = this.#stampWorld(
          x0 + dx * t, y0 + dy * t,
          radius, strength * pressure, softness, mode, rough, detail
        );
        if (b) bb = unionRect(bb, b);
      }
      return bb;
    }

    /** Итог мазка: прямоугольник и снимки «до/после». */
    strokeEntry() {
      const st = this._stroke;
      this._stroke = null;
      if (!st || !st.rect || !st.before) return null;
      const after = this.readMaskRect(st.rect);
      return { rect: st.rect, before: st.before, after };
    }

    /** Вернуть прямоугольник в чанки (undo/redo). */
    restoreRect(rect, data) {
      const rw = Math.max(0, rect.x1 - rect.x0);
      const rh = Math.max(0, rect.y1 - rect.y0);
      if (!rw || !rh || !data || data.length !== rw * rh) return false;
      const chunk = this.chunk;
      const c0x = Math.floor(rect.x0 / chunk);
      const c0y = Math.floor(rect.y0 / chunk);
      const c1x = Math.floor((rect.x1 - 1) / chunk);
      const c1y = Math.floor((rect.y1 - 1) / chunk);
      for (let cy = c0y; cy <= c1y; cy++) {
        for (let cx = c0x; cx <= c1x; cx++) {
          const e = this.#dirtyChunk(cx, cy);
          const sx0 = cx * chunk;
          const sy0 = cy * chunk;
          const ix0 = Math.max(rect.x0, sx0);
          const iy0 = Math.max(rect.y0, sy0);
          const ix1 = Math.min(rect.x1, sx0 + chunk);
          const iy1 = Math.min(rect.y1, sy0 + chunk);
          for (let y = iy0; y < iy1; y++) {
            const dRow = (y - rect.y0) * rw + (ix0 - rect.x0);
            const cRow = (y - sy0) * chunk + (ix0 - sx0);
            e.level0.set(data.subarray(dRow, dRow + (ix1 - ix0)), cRow);
          }
          e.levels = null;
        }
      }
      return true;
    }

    /** Значение маски в мировом пикселе (для проверок и отладки). */
    sample(x, y, level = 0) {
      level = Math.max(0, Math.min(this.levels - 1, Math.floor(level)));
      const px = Math.max(0, Math.min(this.w - 1, Math.round(x)));
      const py = Math.max(0, Math.min(this.h - 1, Math.round(y)));
      const cx = Math.floor(px / this.chunk);
      const cy = Math.floor(py / this.chunk);
      const src = this.#read(cx, cy, level);
      if (!src) return 0;
      const scale = 2 ** level, dim = this.chunk / scale;
      return src[Math.floor((py - cy * this.chunk) / scale) * dim + Math.floor((px - cx * this.chunk) / scale)];
    }

    /** У куска SDF пересобирается на регион; отдельного поля нет. */
    updateSdf() {}

    #read(cx, cy, level) {
      if (cx < 0 || cy < 0 || cx >= this.cols || cy >= this.rows) return null;
      const idx = cy * this.cols + cx;
      const dirty = this._dirty.get(idx);
      if (dirty) {
        if (level === 0) return dirty.level0;
        if (!dirty.levels) dirty.levels = this.#levels(dirty.level0);
        return dirty.levels[level];
      }
      const key = `${level}:${idx}`;
      const hit = this._cache.get(key);
      if (hit) {
        this._cache.delete(key);
        this._cache.set(key, hit);
        this.stats.hits++;
        return hit.mask;
      }
      const mask = this.provider.readChunk(cx, cy, level);
      if (!mask) return null;
      this.stats.loads++;
      this._cache.set(key, { mask, bytes: mask.length });
      this._bytes += mask.length;
      if (this._bytes > this.stats.peakBytes) this.stats.peakBytes = this._bytes;
      this.#evict();
      return mask;
    }

    #evict() {
      while (this._bytes > this.budget && this._cache.size > 1) {
        const key = this._cache.keys().next().value;
        const entry = this._cache.get(key);
        this._cache.delete(key);
        this._bytes -= entry.bytes;
        this.stats.evictions++;
      }
    }

    /** Копирует уровень маски региона из чанков. Пиксели вне чанков — нули. */
    #fillMask(dst, rw, rh, lx0, ly0, level) {
      const cells = this.cellsAt(level);
      const c0x = Math.floor(lx0 / cells);
      const c0y = Math.floor(ly0 / cells);
      const c1x = Math.floor((lx0 + rw - 1) / cells);
      const c1y = Math.floor((ly0 + rh - 1) / cells);
      for (let cy = c0y; cy <= c1y; cy++) {
        for (let cx = c0x; cx <= c1x; cx++) {
          const src = this.#read(cx, cy, level);
          if (!src) continue;
          const sx0 = cx * cells;
          const sy0 = cy * cells;
          const ix0 = Math.max(lx0, sx0);
          const iy0 = Math.max(ly0, sy0);
          const ix1 = Math.min(lx0 + rw, sx0 + cells);
          const iy1 = Math.min(ly0 + rh, sy0 + cells);
          for (let y = iy0; y < iy1; y++) {
            const srcRow = (y - sy0) * cells + (ix0 - sx0);
            const dstRow = (y - ly0) * rw + (ix0 - lx0);
            dst.set(src.subarray(srcRow, srcRow + (ix1 - ix0)), dstRow);
          }
        }
      }
    }

    /** Кусок карты нужного размера: маленький MapDoc со своим смещением. */
    #scratchFor(rw, rh) {
      const s = this._scratch;
      if (s && s.w === rw && s.h === rh) return s;
      const doc = new MapDoc(rw, rh, this.palette);
      this._scratch = doc;
      return doc;
    }

    // -------------------------------------------------------------- рендер

    /**
     * Тот же контракт, что у MapDoc.renderInto: рисует регион мира в img.
     * Уровень маски выбирается по stride: 1 → 1/1, 8 → 1/8, 64 → 1/64.
     */
    renderInto(img, outW, outH, wx0, wy0, stride, screenPx) {
      if (outW <= 0 || outH <= 0 || stride <= 0) return;
      const step = Math.max(1, stride);
      // Уровень на шаг мельче stride: тогда клетка SDF — половина экранного
      // пикселя, и расхождение с монолитом остаётся на уровне сглаживания,
      // а не превращается в сдвиг берега на целый пиксель.
      const level = Math.min(this.levels - 1, Math.max(0, Math.floor(Math.log2(pow2AtMost(step))) - 1));
      const scale = 1 << level;
      // Кольцо в пикселях уровня. 64 мировых хватает рендеру (замер — 32,
      // см. scripts/tests/seam-chunks.js), плюс 2 клетки запаса.
      const padL = Math.ceil(this.pad / scale) + 6;
      const lw = Math.ceil(this.w / scale);
      const lh = Math.ceil(this.h / scale);
      let x0 = Math.max(0, Math.floor(wx0 / scale) - padL);
      let y0 = Math.max(0, Math.floor(wy0 / scale) - padL);
      // Начало куска — на чётной клетке уровня. Тогда сетка SDF (полклетки)
      // привязана к мировым координатам, а не к случайному смещению региона:
      // иначе два куска одного места рисуются чуть по-разному, и на стыке
      // тайлов/чернового слоя кисти появляется дрожание берега.
      if (x0 & 1) x0 -= 1;
      if (y0 & 1) y0 -= 1;
      const x1 = Math.min(lw, Math.ceil((wx0 + outW * stride) / scale) + padL);
      const y1 = Math.min(lh, Math.ceil((wy0 + outH * stride) / scale) + padL);
      const rw = Math.max(0, x1 - x0);
      const rh = Math.max(0, y1 - y0);
      if (!rw || !rh) return;

      const doc = this.#scratchFor(rw, rh);
      doc.oceanSource = this;
      doc.originX = x0 * scale;
      doc.originY = y0 * scale;
      doc.mapW = this.w;
      doc.mapH = this.h;
      doc.maskScale = scale;
      doc.seed = this.seed;
      doc.palette = this.palette;
      doc.colors = this.colors;
      doc.style = this.style;
      doc.textures = this.textures;
      if (doc.hydro !== this.hydro) doc.setHydro(this.hydro);
      doc.mountains = this.mountains;
      doc.countries = this.countries;
      // Не просто присваиваем: setClimate собирает палитру биомов, снега,
      // SST и течений. Без него суша в режиме «Биомы» остаётся однотонной.
      if (doc.climate !== this.climate || this._climateDirty) {
        doc.setClimate(this.climate);
        this._climateDirty = false;
      }
      doc.visibility = this.visibility;
      // Растровое поле мира (тень/реки) у куска недоступно: кусок знает только
      // маску. Реки идут векторным слоем, тень сейчас ровная — это не влияет.
      doc.world = null;

      doc.mask.fill(0);
      this.#fillMask(doc.mask, rw, rh, x0, y0, level);
      doc.rebuildSdfAll();

      // MapDoc сам прибавит originX, поэтому сюда идёт координата относительно
      // начала куска — иначе шум и текстуры уедут на смещение региона.
      doc.renderInto(img, outW, outH, wx0 - x0 * scale, wy0 - y0 * scale, stride, screenPx);
      this.stats.renders++;
    }
  }

  AF.ChunkDoc = ChunkDoc;
})();
