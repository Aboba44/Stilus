'use strict';

/**
 * Stilus — кэши библиотеки ассетов для renderer.
 *
 * Два независимых кэша:
 *  • ThumbCache — миниатюры 160 px: очередь на 4, кэш на диске через main,
 *    дедупликация, LRU по object URL;
 *  • ImageCache — полные картинки для карты: ImageBitmap, байтовый бюджет,
 *    освобождение через close().
 *
 * Модуль не знает про DOM карты и про state приложения: он отдаёт картинку
 * или URL, а что с ними делать, решает app.js.
 */
(() => {
  const AF = (window.AF = window.AF || {});

  const MIME = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    webp: 'image/webp',
    svg: 'image/svg+xml'
  };

  function mimeOf(rel) {
    const m = /\.([a-z0-9]+)$/i.exec(String(rel || ''));
    return (m && MIME[m[1].toLowerCase()]) || 'application/octet-stream';
  }

  function loadImage(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('image'));
      img.src = url;
    });
  }

  function canvasThumb(source, sw, sh) {
    const scale = Math.min(1, 160 / Math.max(sw, sh));
    const w = Math.max(1, Math.round(sw * scale));
    const h = Math.max(1, Math.round(sh * scale));
    const canvas = typeof OffscreenCanvas === 'function'
      ? new OffscreenCanvas(w, h)
      : Object.assign(document.createElement('canvas'), { width: w, height: h });
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, w, h);
    if (typeof canvas.convertToBlob === 'function') {
      return canvas.convertToBlob({ type: 'image/webp', quality: 0.82 });
    }
    return new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.82));
  }

  class ThumbCache {
    constructor(options = {}) {
      this.api = options.api || window.api;
      this.onReady = options.onReady || (() => {});
      this.concurrency = Math.max(1, Number(options.concurrency) || 4);
      this.max = Math.max(20, Number(options.max) || 220);
      this.urls = new Map();   // rel -> { url }
      this.pending = new Set();
      this.queue = [];
      this.failed = new Set();
      this.visible = new Set();
      this.active = 0;
      this.generation = 0;
      this.paused = false;
    }

    /** URL готовой миниатюры или null; отсутствующая ставится в очередь. */
    get(rel) {
      if (!rel) return null;
      const hit = this.urls.get(rel);
      if (hit) {
        this.urls.delete(rel);
        this.urls.set(rel, hit);
        return hit.url;
      }
      if (this.failed.has(rel) || this.pending.has(rel)) return null;
      this.pending.add(rel);
      this.queue.push(rel);
      this.#pump();
      return null;
    }

    has(rel) {
      return this.urls.has(rel);
    }

    #pump() {
      if (this.paused) return;
      while (this.active < this.concurrency && this.queue.length) {
        const rel = this.queue.shift();
        this.active++;
        this.#load(rel)
          .catch(() => {})
          .finally(() => {
            this.active--;
            this.pending.delete(rel);
            this.#pump();
          });
      }
    }

    async #load(rel) {
      const gen = this.generation;
      let blob = null;
      try {
        const cached = await this.api.assetThumbGet(rel);
        if (gen !== this.generation) return;
        if (cached && cached.ok && cached.bytes && cached.bytes.length) {
          blob = new Blob([cached.bytes], { type: 'image/webp' });
        } else {
          const full = await this.api.readAssetBytes(rel);
          if (gen !== this.generation) return;
          if (!full || !full.ok) throw new Error('read');
          blob = await this.#makeThumb(new Blob([full.bytes], { type: mimeOf(rel) }));
          if (!blob) throw new Error('decode');
          const bytes = new Uint8Array(await blob.arrayBuffer());
          // Кэш — производное: не смогли записать — миниатюра всё равно есть.
          this.api.assetThumbPut(rel, bytes).catch(() => {});
        }
        if (gen !== this.generation) return;
        const url = URL.createObjectURL(blob);
        this.urls.set(rel, { url });
        this.failed.delete(rel);
        this.#evict();
        this.onReady(rel, url);
      } catch {
        if (gen === this.generation) {
          this.failed.add(rel);
          this.onReady(rel, null);
        }
      }
    }

    async #makeThumb(blob) {
      try {
        const bmp = await createImageBitmap(blob, { resizeWidth: 160, resizeQuality: 'high' });
        const w = bmp.width;
        const h = bmp.height;
        const canvas = typeof OffscreenCanvas === 'function'
          ? new OffscreenCanvas(w, h)
          : Object.assign(document.createElement('canvas'), { width: w, height: h });
        canvas.getContext('2d').drawImage(bmp, 0, 0);
        if (typeof bmp.close === 'function') bmp.close();
        if (typeof canvas.convertToBlob === 'function') {
          return canvas.convertToBlob({ type: 'image/webp', quality: 0.82 });
        }
        return await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.82));
      } catch {
        // SVG и прочее, что не умеет createImageBitmap: через <img>.
        const url = URL.createObjectURL(blob);
        try {
          const img = await loadImage(url);
          return await canvasThumb(img, img.naturalWidth || 160, img.naturalHeight || 160);
        } finally {
          URL.revokeObjectURL(url);
        }
      }
    }

    /** Пауза на время открытия карты/экспорта: полные картинки важнее плиток. */
    pause() {
      this.paused = true;
    }

    resume() {
      this.paused = false;
      this.#pump();
    }

    /** Какие символы сейчас на экране: их URL не вытесняются. */
    retain(rels) {
      this.visible = new Set(rels || []);
      this.#evict();
    }

    #evict() {
      if (this.urls.size <= this.max) return;
      for (const [rel, item] of this.urls) {
        if (this.urls.size <= this.max) break;
        if (this.visible.has(rel)) continue;
        URL.revokeObjectURL(item.url);
        this.urls.delete(rel);
      }
    }

    clear() {
      this.generation++;
      this.queue.length = 0;
      this.pending.clear();
      this.failed.clear();
      this.visible.clear();
      for (const item of this.urls.values()) URL.revokeObjectURL(item.url);
      this.urls.clear();
    }

    stats() {
      return { urls: this.urls.size, queued: this.queue.length, active: this.active, failed: this.failed.size };
    }
  }

  class ImageCache {
    constructor(options = {}) {
      this.api = options.api || window.api;
      this.maxBytes = Math.max(32 * 1024 * 1024, Number(options.maxBytes) || 256 * 1024 * 1024);
      this.map = new Map();      // rel -> { img, w, h, bytes, url? }
      this.pending = new Map();  // rel -> Promise
      this.pinned = new Set();
      this.total = 0;
      this.generation = 0;
      this.stats = { loads: 0, evictions: 0, peakBytes: 0 };
    }

    has(rel) {
      return this.map.has(rel);
    }

    peek(rel) {
      return this.map.get(rel) || null;
    }

    async get(rel) {
      if (!rel) return null;
      const hit = this.map.get(rel);
      if (hit) {
        this.map.delete(rel);
        this.map.set(rel, hit);
        return hit;
      }
      const wait = this.pending.get(rel);
      if (wait) return wait;
      const gen = this.generation;
      const task = this.#load(rel, gen)
        .finally(() => {
          if (this.pending.get(rel) === task) this.pending.delete(rel);
        });
      this.pending.set(rel, task);
      return task;
    }

    async #load(rel, gen) {
      const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const res = await this.api.readAssetBytes(rel);
      const readMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
      if (gen !== this.generation) return null;
      if (!res || !res.ok) throw new Error('asset-read');
      const blob = new Blob([res.bytes], { type: mimeOf(rel) });
      let img = null;
      let url = '';
      const t1 = (typeof performance !== 'undefined' ? performance.now() : Date.now());
      try {
        img = await createImageBitmap(blob);
      } catch {
        url = URL.createObjectURL(blob);
        try {
          img = await loadImage(url);
        } catch (err) {
          URL.revokeObjectURL(url);
          throw err;
        }
      }
      const decodeMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t1;
      if (gen !== this.generation) {
        if (img && typeof img.close === 'function') img.close();
        if (url) URL.revokeObjectURL(url);
        return null;
      }
      const w = img.width || img.naturalWidth || 1;
      const h = img.height || img.naturalHeight || 1;
      const entry = { img, w, h, bytes: Math.max(1, w * h * 4), url };
      this.map.set(rel, entry);
      this.total += entry.bytes;
      this.stats.loads++;
      this.stats.last = { rel, readMs: Math.round(readMs), decodeMs: Math.round(decodeMs), bytes: entry.bytes };
      if (this.total > this.stats.peakBytes) this.stats.peakBytes = this.total;
      this.#evict(rel);
      return entry;
    }

    #evict(keep) {
      if (this.total <= this.maxBytes) return;
      for (const [rel, entry] of this.map) {
        if (this.total <= this.maxBytes) break;
        if (rel === keep || this.pinned.has(rel)) continue;
        this.#drop(rel, entry);
      }
    }

    #drop(rel, entry) {
      if (!entry) return;
      if (entry.url) URL.revokeObjectURL(entry.url);
      else if (entry.img && typeof entry.img.close === 'function') entry.img.close();
      this.map.delete(rel);
      this.total -= entry.bytes;
      this.stats.evictions++;
    }

    pin(rels) {
      for (const rel of rels || []) this.pinned.add(rel);
    }

    unpinAll() {
      this.pinned.clear();
    }

    clear() {
      this.generation++;
      this.pending.clear();
      this.pinned.clear();
      for (const [rel, entry] of this.map) this.#drop(rel, entry);
      this.map.clear();
      this.total = 0;
    }
  }

  AF.Assets = {
    ThumbCache,
    ImageCache,
    mimeOf,
    loadImage
  };
})();
