'use strict';

/**
 * Stilus — библиотека ассетов: чистые функции без Electron и DOM.
 *
 * Здесь всё, что можно проверить обычным Node:
 *  • обход папки и относительные пути (`rel`);
 *  • размеры картинки по заголовку файла, без декодирования;
 *  • ключ кэша миниатюр и идентификатор библиотеки;
 *  • метаданные набора `.wonderdraft_symbols`.
 *
 * Модуль не знает про настройки и окно: путь ему передают снаружи.
 */

const fsp = require('fs').promises;
const path = require('path');
const crypto = require('crypto');
const IMAGE_EXT = new Set(['png', 'jpg', 'jpeg', 'webp', 'svg']);
const MAX_DEPTH = 6;
const HEADER_BYTES = 256 * 1024;

function extOf(name) {
  const i = String(name).lastIndexOf('.');
  return i < 0 ? '' : String(name).slice(i + 1).toLowerCase();
}

function isImageName(name) {
  return IMAGE_EXT.has(extOf(name));
}

/** Путь внутри библиотеки, всегда с `/`, без ведущего слэша и `..`. */
function cleanRel(rel) {
  if (typeof rel !== 'string' || !rel || rel.includes('\0')) return null;
  const s = rel.replace(/\\/g, '/');
  if (s.startsWith('/') || /^[a-zA-Z]:/.test(s)) return null;
  const parts = s.split('/');
  if (!parts.length || parts.some((p) => !p || p === '.' || p === '..')) return null;
  return parts.join('/');
}

/** Абсолютный путь по `rel` или null, если путь выходит за корень. */
function resolveRel(baseDir, rel) {
  const clean = cleanRel(rel);
  if (!clean) return null;
  const base = path.resolve(baseDir);
  const full = path.resolve(base, clean);
  const inside = path.relative(base, full);
  if (!inside || inside.startsWith('..') || path.isAbsolute(inside)) return null;
  return full;
}

function toRel(baseDir, full) {
  return path.relative(path.resolve(baseDir), path.resolve(full)).split(path.sep).join('/');
}

function groupOf(rel) {
  const i = rel.lastIndexOf('/');
  return i < 0 ? '' : rel.slice(0, i);
}

function nameOf(rel) {
  const base = rel.slice(rel.lastIndexOf('/') + 1);
  const i = base.lastIndexOf('.');
  return i < 0 ? base : base.slice(0, i);
}

/** Идентификатор библиотеки для папки с кэшем: путь, а не содержимое. */
function libraryId(dir) {
  const resolved = path.resolve(String(dir || ''));
  const key = process.platform === 'win32' ? resolved.toLowerCase() : resolved;
  return crypto.createHash('sha1').update(key).digest('hex').slice(0, 12);
}

/** Ключ миниатюры: путь + время + размер. Заменили файл — ключ другой. */
function thumbKey(rel, mtimeMs, size) {
  const m = Number(mtimeMs) || 0;
  const s = Number(size) || 0;
  return crypto
    .createHash('sha1')
    .update(`${rel}\0${Math.round(m)}\0${s}`)
    .digest('hex');
}

function readUInt24LE(buf, off) {
  return buf[off] | (buf[off + 1] << 8) | (buf[off + 2] << 16);
}

function svgSize(text) {
  const tag = /<svg\b[^>]*>/i.exec(text);
  if (!tag) return null;
  const attrs = tag[0];
  const num = (re) => {
    const m = re.exec(attrs);
    if (!m) return 0;
    const v = parseFloat(m[1]);
    return Number.isFinite(v) && v > 0 ? v : 0;
  };
  let w = num(/\bwidth\s*=\s*["']\s*([0-9.]+)/i);
  let h = num(/\bheight\s*=\s*["']\s*([0-9.]+)/i);
  if (w && h) return { w: Math.round(w), h: Math.round(h) };
  const vb = /\bviewBox\s*=\s*["']\s*([-0-9.]+)[\s,]+([-0-9.]+)[\s,]+([0-9.]+)[\s,]+([0-9.]+)/i.exec(attrs);
  if (vb) {
    const vw = parseFloat(vb[3]);
    const vh = parseFloat(vb[4]);
    if (vw > 0 && vh > 0) return { w: Math.round(vw), h: Math.round(vh) };
  }
  return null;
}

/**
 * Размеры картинки по первым байтам. Поддержаны PNG, JPEG, WebP и SVG —
 * ровно те форматы, которые принимает библиотека. Без декодирования:
 * для списка на 10 000 файлов это важно.
 */
function imageSizeBuffer(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 16) return null;

  // PNG: сигнатура и IHDR.
  if (buf.length >= 24 && buf.readUInt32BE(0) === 0x89504e47 && buf.readUInt32BE(4) === 0x0d0a1a0a) {
    if (buf.toString('ascii', 12, 16) !== 'IHDR') return null;
    const w = buf.readUInt32BE(16);
    const h = buf.readUInt32BE(20);
    return w > 0 && h > 0 ? { w, h } : null;
  }

  // JPEG: идём по маркерам до SOF.
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) { i++; continue; }
      let marker = buf[i + 1];
      while (marker === 0xff && i + 2 < buf.length) { i++; marker = buf[i + 1]; }
      i += 2;
      if (marker === 0xd8 || marker === 0xd9) continue;
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      if (i + 2 > buf.length) break;
      const len = buf.readUInt16BE(i);
      if (len < 2) break;
      const sof = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
      if (sof) {
        if (i + 7 >= buf.length) return null;
        const h = buf.readUInt16BE(i + 3);
        const w = buf.readUInt16BE(i + 5);
        return w > 0 && h > 0 ? { w, h } : null;
      }
      i += len;
    }
    return null;
  }

  // WebP: RIFF....WEBP и один из трёх вариантов заголовка.
  if (buf.length >= 30 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    const chunk = buf.toString('ascii', 12, 16);
    if (chunk === 'VP8X') {
      const w = readUInt24LE(buf, 24) + 1;
      const h = readUInt24LE(buf, 27) + 1;
      return { w, h };
    }
    if (chunk === 'VP8L') {
      if (buf[20] !== 0x2f) return null;
      const bits = buf.readUInt32LE(21);
      const w = (bits & 0x3fff) + 1;
      const h = ((bits >>> 14) & 0x3fff) + 1;
      return { w, h };
    }
    if (chunk === 'VP8 ') {
      if (buf[23] !== 0x9d || buf[24] !== 0x01 || buf[25] !== 0x2a) return null;
      const w = buf.readUInt16LE(26) & 0x3fff;
      const h = buf.readUInt16LE(28) & 0x3fff;
      return w > 0 && h > 0 ? { w, h } : null;
    }
    return null;
  }

  // SVG: текстовый разбор первых килобайт.
  const head = buf.toString('utf8', 0, Math.min(buf.length, 8192));
  if (/<svg\b/i.test(head)) return svgSize(head);

  return null;
}

async function imageSize(file) {
  let fh = null;
  try {
    fh = await fsp.open(file, 'r');
    const buf = Buffer.alloc(HEADER_BYTES);
    const { bytesRead } = await fh.read(buf, 0, HEADER_BYTES, 0);
    return imageSizeBuffer(buf.subarray(0, bytesRead));
  } catch {
    return null;
  } finally {
    if (fh) {
      try { await fh.close(); } catch { /* уже закрыт */ }
    }
  }
}

/** Сведения о файле: вес, время, размеры. Без падения на битом файле. */
async function fileInfo(file) {
  try {
    const stat = await fsp.stat(file);
    if (!stat.isFile()) return { ok: false };
    const size = stat.size;
    const mtime = Math.round(stat.mtimeMs);
    const dims = await imageSize(file);
    return {
      ok: true,
      size,
      mtime,
      w: dims ? dims.w : 0,
      h: dims ? dims.h : 0
    };
  } catch {
    return { ok: false };
  }
}

function normalizePack(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const out = { name: '', radius: 0, offsetX: 0, offsetY: 0, drawMode: '' };
  if (typeof raw.name === 'string') out.name = raw.name.trim().slice(0, 120);
  const num = (v, lo, hi) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : 0;
  };
  out.radius = Math.round(num(raw.radius, 0, 10000));
  out.offsetX = Math.round(num(raw.offset_x, -10000, 10000));
  out.offsetY = Math.round(num(raw.offset_y, -10000, 10000));
  if (typeof raw.draw_mode === 'string') out.drawMode = raw.draw_mode.trim().slice(0, 32);
  if (!out.name && !out.radius && !out.offsetX && !out.offsetY && !out.drawMode) return null;
  return out;
}

/** Читает `.wonderdraft_symbols` из папки; это чужие данные, только чтение. */
async function readPack(dir) {
  const file = path.join(dir, '.wonderdraft_symbols');
  try {
    const raw = await fsp.readFile(file, 'utf8');
    return normalizePack(JSON.parse(raw));
  } catch {
    return null;
  }
}

/**
 * Сканирует библиотеку: только имена и группы, без `stat` и пикселей.
 * `packs` — метаданные наборов по группам, если файлы есть.
 */
async function scanLibrary(root, options = {}) {
  const base = path.resolve(String(root || ''));
  const maxDepth = Number.isFinite(options.maxDepth) ? options.maxDepth : MAX_DEPTH;
  const items = [];
  const imageDirs = new Set();

  async function walk(dir, depth) {
    if (depth > maxDepth) return;
    let entries;
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(full, depth + 1);
      } else if (entry.isFile() && isImageName(entry.name)) {
        const rel = toRel(base, full);
        items.push({
          rel,
          name: nameOf(rel),
          group: groupOf(rel),
          ext: extOf(entry.name),
          file: full
        });
        imageDirs.add(groupOf(rel));
      }
    }
  }

  await walk(base, 0);

  const packs = {};
  for (const group of imageDirs) {
    const dir = group ? path.join(base, ...group.split('/')) : base;
    const meta = await readPack(dir);
    if (meta) packs[group || '.'] = meta;
  }

  return { dir: base, items, packs };
}

module.exports = {
  IMAGE_EXT,
  MAX_DEPTH,
  extOf,
  isImageName,
  cleanRel,
  resolveRel,
  toRel,
  groupOf,
  nameOf,
  libraryId,
  thumbKey,
  imageSizeBuffer,
  imageSize,
  fileInfo,
  normalizePack,
  readPack,
  scanLibrary
};
