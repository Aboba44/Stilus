'use strict';

/**
 * WorldDoc — документ мира, который не держит карту в памяти.
 *
 * Задача: тот же интерфейс, что у MapDoc (`w`, `h`, `renderInto`, `colors`,
 * `palette`), но данные приходят из провайдера по чанкам, а в памяти живёт
 * только то, что нужно кадру. Размер мира перестаёт влиять на память.
 *
 * Как устроено:
 *  1. Маска мира нарезана на чанки фиксированной сетки. Чанк — единственный
 *     владелец пикселя; сетка не двигается никогда.
 *  2. Провайдер (файлы, генератор, кэш) отдаёт чанк по индексу. Чтение
 *     синхронное: в Electron файлы читаются синхронно из main-процесса,
 *     а большой мир всё равно идёт через кэш.
 *  3. LRU-кэш масок с байтовым бюджетом: старые чанки выкидываются, память
 *     не растёт с размером мира.
 *  4. Рендер региона делегируется маленькому MapDoc размером «регион плюс
 *     кольцо». Этого достаточно, потому что рендер читает из мира только
 *     поле расстояний до берега, а оно точное, если посчитано с запасом
 *     (замер: 32 px на стандартной палитре, см. scripts/tests/seam-chunks.js).
 *     Сам MapDoc не переписывается: куску задаётся смещение originX/originY,
 *     чтобы шум, рваный край и виньетка считались от мировых координат.
 *
 * Чего пока нет: записи (только чтение), асинхронного провайдера, растрового
 * слоя рек (vector hydro работает), кэша поля расстояний между кадрами —
 * поле пересчитывается на каждый регион.
 */
(() => {
  const AF = window.AF || (window.AF = {});
  const { MapDoc } = AF;

  const DEFAULT_CHUNK = 512;
  const DEFAULT_PAD = 64;
  const DEFAULT_BUDGET = 96 * 1024 * 1024;

  class WorldDoc {
    /**
     * @param {{w:number,h:number,palette?:object,seed?:number,chunk?:number,
     *          provider:{readChunk:(cx:number,cy:number)=>Uint8Array|null},
     *          budget?:number,pad?:number}} opts
     */
    constructor(opts) {
      this.w = Math.max(1, Math.round(opts.w));
      this.h = Math.max(1, Math.round(opts.h));
      this.chunk = Math.max(16, Math.round(opts.chunk || DEFAULT_CHUNK));
      this.cols = Math.ceil(this.w / this.chunk);
      this.rows = Math.ceil(this.h / this.chunk);
      this.provider = opts.provider;
      if (!this.provider || typeof this.provider.readChunk !== 'function') {
        throw new Error('WorldDoc: нужен provider.readChunk(cx, cy)');
      }
      this.budget = opts.budget || DEFAULT_BUDGET;
      this.pad = Math.max(16, Math.round(opts.pad || DEFAULT_PAD));
      this.seed = opts.seed | 0;

      // Цвета и палитра — общие для карты. Считает их MapDoc, чтобы формулы
      // не разъехались между монолитом и кусками; здесь держим документ 1×1.
      this._colorDoc = new MapDoc(1, 1, opts.palette || (AF.PRESETS && AF.PRESETS[0]) || {});
      this.palette = this._colorDoc.palette;
      this.colors = this._colorDoc.colors;

      const A = AF.Appearance;
      this.style = A ? A.normalizeMapStyle(opts.style) : opts.style || {};
      this.textures = { land: null, water: null };
      if (opts.textures) this.setTextures(opts.textures);
      this.hydro = null;
      // Горы — векторный слой в мировых координатах: куску отдаётся тот же
      // объект, что и монолиту, поэтому цепочки не рвутся на границе чанков.
      this.mountains = null;
      // Страны — тоже глобальный векторный слой: кусок рисует пересекающиеся
      // контуры теми же мировыми координатами, поэтому граница не рвётся.
      this.countries = null;

      this._cache = new Map();
      this._bytes = 0;
      this._scratch = null;
      this.stats = { loads: 0, hits: 0, evictions: 0, peakBytes: 0, renders: 0 };
    }

    // ------------------------------------------------------------ оформление
    setPalette(palette) {
      this._colorDoc.setPalette(palette);
      this.palette = this._colorDoc.palette;
      this.colors = this._colorDoc.colors;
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

    clearHydro() {
      this.hydro = null;
    }

    setMountains(mountains) {
      this.mountains = mountains || null;
    }

    setCountries(countries) {
      this.countries = Array.isArray(countries) ? countries : null;
    }

    // ---------------------------------------------------------------- чанки

    /** Сколько байт занимает кэш масок прямо сейчас. */
    get cacheBytes() {
      return this._bytes;
    }

    #chunk(cx, cy) {
      if (cx < 0 || cy < 0 || cx >= this.cols || cy >= this.rows) return null;
      const key = cy * this.cols + cx;
      const hit = this._cache.get(key);
      if (hit) {
        // отметка «свежий»: переставляем в конец
        this._cache.delete(key);
        this._cache.set(key, hit);
        this.stats.hits++;
        return hit.mask;
      }
      const mask = this.provider.readChunk(cx, cy);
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

    /** Копирует маску региона из чанков. Пиксели вне чанков остаются нулями. */
    #fillMask(dst, rw, rh, x0, y0) {
      const c0x = Math.floor(x0 / this.chunk);
      const c0y = Math.floor(y0 / this.chunk);
      const c1x = Math.floor((x0 + rw - 1) / this.chunk);
      const c1y = Math.floor((y0 + rh - 1) / this.chunk);
      for (let cy = c0y; cy <= c1y; cy++) {
        for (let cx = c0x; cx <= c1x; cx++) {
          const src = this.#chunk(cx, cy);
          if (!src) continue;
          const sx0 = cx * this.chunk;
          const sy0 = cy * this.chunk;
          const ix0 = Math.max(x0, sx0);
          const iy0 = Math.max(y0, sy0);
          const ix1 = Math.min(x0 + rw, sx0 + this.chunk);
          const iy1 = Math.min(y0 + rh, sy0 + this.chunk);
          for (let y = iy0; y < iy1; y++) {
            const srcRow = (y - sy0) * this.chunk + (ix0 - sx0);
            const dstRow = (y - y0) * rw + (ix0 - x0);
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
     * Внутри собирает маленький документ «регион + кольцо» из чанков.
     */
    renderInto(img, outW, outH, wx0, wy0, stride, screenPx) {
      if (outW <= 0 || outH <= 0 || stride <= 0) return;
      const pad = this.pad;
      const x0 = Math.max(0, Math.floor(wx0 - pad));
      const y0 = Math.max(0, Math.floor(wy0 - pad));
      const x1 = Math.min(this.w, Math.ceil(wx0 + outW * stride + pad));
      const y1 = Math.min(this.h, Math.ceil(wy0 + outH * stride + pad));
      const rw = Math.max(1, x1 - x0);
      const rh = Math.max(1, y1 - y0);

      const doc = this.#scratchFor(rw, rh);
      doc.originX = x0;
      doc.originY = y0;
      doc.mapW = this.w;
      doc.mapH = this.h;
      doc.seed = this.seed;
      doc.palette = this.palette;
      doc.colors = this.colors;
      doc.style = this.style;
      doc.textures = this.textures;
      doc.hydro = this.hydro;
      doc.mountains = this.mountains;
      doc.countries = this.countries;
      // растровое поле мира (тень/реки) у куска недоступно: кусок знает только
      // маску. Реки идут векторным слоем, тень сейчас ровная — это не влияет.
      doc.world = null;

      doc.mask.fill(0);
      this.#fillMask(doc.mask, rw, rh, x0, y0);
      doc.rebuildSdfAll();

      doc.renderInto(img, outW, outH, wx0 - x0, wy0 - y0, stride, screenPx);
      this.stats.renders++;
    }

    /** Сколько всего чанков в сетке мира. */
    get chunkCount() {
      return this.cols * this.rows;
    }

    /** Полный размер маски мира в байтах — для сравнения с кэшем в тестах. */
    get worldBytes() {
      return this.w * this.h;
    }
  }

  AF.WorldDoc = WorldDoc;
})();
