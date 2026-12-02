'use strict';

/**
 * Метаданные библиотеки ассетов: избранное, скрытые, недавние, свои размеры
 * и настройки наборов. Отдельный `assets.json` в userData — это данные, а не
 * настройки программы: сброс настроек и экспорт их не трогают.
 *
 * Здесь нет DOM и Electron: путь передаёт main.
 */

const fsp = require('fs').promises;
const path = require('path');

const VERSION = 1;
const FILE_APP = 'stilus-assets';
const MAX_LIST = 5000;

function uniqStrings(value, limit = MAX_LIST) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  const out = [];
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const s = item.replace(/\\/g, '/').slice(0, 400);
    if (!s || seen.has(s)) continue;
    seen.add(s);
    out.push(s);
    if (out.length >= limit) break;
  }
  return out;
}

function num(value, lo, hi, fallback = 0) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(lo, Math.min(hi, n));
}

function normalizeSizeMul(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  let n = 0;
  for (const [rel, value] of Object.entries(raw)) {
    if (typeof rel !== 'string' || !rel) continue;
    const rawMul = Number(value);
    if (!Number.isFinite(rawMul) || rawMul <= 0) continue;
    const mul = Math.max(0.05, Math.min(8, rawMul));
    out[rel.replace(/\\/g, '/')] = Math.round(mul * 1000) / 1000;
    if (++n >= MAX_LIST) break;
  }
  return out;
}

function normalizePacks(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [group, value] of Object.entries(raw)) {
    if (typeof group !== 'string' || !value || typeof value !== 'object') continue;
    const pack = {};
    if (typeof value.name === 'string') pack.name = value.name.trim().slice(0, 120);
    if (value.offsetX != null) pack.offsetX = Math.round(num(value.offsetX, -10000, 10000));
    if (value.offsetY != null) pack.offsetY = Math.round(num(value.offsetY, -10000, 10000));
    if (value.sizeMul != null) {
      const rawMul = Number(value.sizeMul);
      if (Number.isFinite(rawMul) && rawMul > 0) {
        pack.sizeMul = Math.round(Math.max(0.05, Math.min(8, rawMul)) * 1000) / 1000;
      }
    }
    if (Object.keys(pack).length) out[group.replace(/\\/g, '/')] = pack;
  }
  return out;
}

function normalizeTags(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [rel, list] of Object.entries(raw)) {
    const tags = uniqStrings(list, 12).map((t) => t.slice(0, 32)).filter(Boolean);
    if (tags.length && typeof rel === 'string') out[rel.replace(/\\/g, '/')] = tags;
  }
  return out;
}

function normalize(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    app: FILE_APP,
    version: VERSION,
    favorites: uniqStrings(src.favorites),
    hidden: uniqStrings(src.hidden),
    recent: uniqStrings(src.recent, 24),
    sizeMul: normalizeSizeMul(src.sizeMul),
    packs: normalizePacks(src.packs),
    tags: normalizeTags(src.tags)
  };
}

/** Читает файл; если его нет — пустые метаданные (и подсказка для миграции). */
async function load(file, seedFavorites = []) {
  let raw = null;
  let missing = false;
  try {
    const text = await fsp.readFile(file, 'utf8');
    try {
      raw = JSON.parse(text);
    } catch {
      raw = null;
    }
  } catch (err) {
    missing = Boolean(err && err.code === 'ENOENT');
    raw = null;
  }
  const meta = normalize(raw);
  if (missing && seedFavorites.length) meta.favorites = uniqStrings(seedFavorites);
  return meta;
}

async function save(file, meta) {
  const clean = normalize(meta);
  await fsp.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await fsp.writeFile(tmp, JSON.stringify(clean, null, 2), 'utf8');
  await fsp.rename(tmp, file);
  return clean;
}

/** Точечное обновление: приходят только изменённые разделы. */
async function patch(file, changes, seedFavorites = []) {
  const meta = await load(file, seedFavorites);
  if (changes && typeof changes === 'object') {
    for (const key of ['favorites', 'hidden', 'recent', 'sizeMul', 'packs', 'tags']) {
      if (Object.prototype.hasOwnProperty.call(changes, key)) meta[key] = changes[key];
    }
  }
  return save(file, meta);
}

module.exports = {
  VERSION,
  normalize,
  load,
  save,
  patch
};
