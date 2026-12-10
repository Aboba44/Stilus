'use strict';

/**
 * Файлы чанкового проекта: раскладка маски по чанкам с пирамидой уровней.
 *
 * Используется main-процессом (создание проекта из `.wmap`) и тестом
 * `scripts/tests/chunk-project.js`. Лежит в `src/lib`, потому что в собранную
 * версию попадает только `src/**` (см. `build.files` в package.json).
 *
 * Формат:
 *
 *   <проект>/index.json              — всё глобальное (без маски)
 *   <проект>/chunks/l0/cx_cy.bin     — маска 1/1, чанк 1024²
 *   <проект>/chunks/l1/cx_cy.bin     — 1/2
 *   …
 *   <проект>/chunks/l6/cx_cy.bin     — 1/64
 *
 * Пиксель принадлежит одному чанку; на стыке уровней чанк считается
 * независимо, поэтому шва нет. Крайние чанки повторяют крайнюю строку/столбец
 * листа — так же, как это делает MapDoc при чтении за границей.
 */
const fs = require('fs');
const path = require('path');
const SafeWrite = require('./safe-write');

const CHUNK = 1024;
const LEVELS = 7;

/** Нарезать маску одного чанка на уровни (0 — 1/1, дальше вдвое меньше). */
function chunkLevels(mask, w, h, cx, cy, chunk = CHUNK, levels = LEVELS) {
  const base = new Uint8Array(chunk * chunk);
  for (let y = 0; y < chunk; y++) {
    const sy = Math.min(h - 1, cy * chunk + y);
    const row = sy * w;
    for (let x = 0; x < chunk; x++) {
      const sx = Math.min(w - 1, cx * chunk + x);
      base[y * chunk + x] = mask[row + sx];
    }
  }
  const out = [base];
  let src = base;
  let dim = chunk;
  for (let l = 1; l < levels; l++) {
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

function ensureChunkDirs(dir, levels = LEVELS) {
  for (let l = 0; l < levels; l++) fs.mkdirSync(path.join(dir, 'chunks', `l${l}`), { recursive: true });
}

/** Записать/перезаписать один чанк со всеми уровнями. */
function writeChunk(dir, mask, w, h, cx, cy, chunk = CHUNK, levels = LEVELS) {
  ensureChunkDirs(dir, levels);
  const parts = chunkLevels(mask, w, h, cx, cy, chunk, levels);
  let bytes = 0;
  for (let l = 0; l < levels; l++) {
    const file = path.join(dir, 'chunks', `l${l}`, `${cx}_${cy}.bin`);
    fs.writeFileSync(file, parts[l]);
    bytes += parts[l].length;
  }
  return { files: levels, bytes };
}

/**
 * Разложить маску в проект. `index` — то, что уйдёт в index.json (без маски);
 * вызывающий сам добавляет `format`, `chunk`, `levels`.
 */
function writeProject(dir, mask, w, h, index, opts = {}) {
  const chunk = opts.chunk || CHUNK;
  const levels = opts.levels || LEVELS;
  if (mask.length !== w * h) throw new Error(`маска ${mask.length} байт, а лист ${w} × ${h}`);
  ensureChunkDirs(dir, levels);
  const cols = Math.ceil(w / chunk);
  const rows = Math.ceil(h / chunk);
  let bytes = 0;
  let files = 0;
  const t0 = Date.now();
  for (let cy = 0; cy < rows; cy++) {
    for (let cx = 0; cx < cols; cx++) {
      const r = writeChunk(dir, mask, w, h, cx, cy, chunk, levels);
      bytes += r.bytes;
      files += r.files;
    }
  }
  fs.writeFileSync(path.join(dir, 'index.json'), JSON.stringify(index), 'utf8');
  return { bytes, files, chunks: cols * rows, cols, rows, ms: Date.now() - t0 };
}

/** Прочитать уровень чанка. Нет файла — null (это чистая вода). */
function readChunk(dir, cx, cy, level, chunk = CHUNK) {
  const l = level | 0;
  if (l < 0 || l > 10) return null;
  const cells = chunk >> l;
  try {
    const data = fs.readFileSync(path.join(dir, 'chunks', `l${l}`, `${cx | 0}_${cy | 0}.bin`));
    return data.length === cells * cells ? data : null;
  } catch (_) {
    return null;
  }
}

/** Пирамида из level0: 1/1 … 1/64. */
function levelsFromChunk(level0, chunk = CHUNK, levels = LEVELS) {
  const out = [level0];
  let src = level0;
  let dim = chunk;
  for (let l = 1; l < levels; l++) {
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

/**
 * Записать один правленый чанк: level0 пришёл из renderer, мипы считаются
 * здесь. Каждый файл пишется атомарно (temp + rename).
 */
function writeChunkData(dir, chunk, cx, cy, level0, levels = LEVELS) {
  if (!level0 || level0.length !== chunk * chunk) {
    throw new Error(`чанк ${cx},${cy}: ${level0 ? level0.length : 0} байт вместо ${chunk * chunk}`);
  }
  ensureChunkDirs(dir, levels);
  let hasLand = false;
  for (let i = 0; i < level0.length; i++) {
    if (level0[i] !== 0) { hasLand = true; break; }
  }
  // Отсутствующий файл уже является каноническим представлением чистой воды.
  // Удаляем всю пирамиду, чтобы после стирания суши не остались старые mip-уровни.
  if (!hasLand) {
    for (let l = 0; l < levels; l++) {
      const file = path.join(dir, 'chunks', `l${l}`, `${cx}_${cy}.bin`);
      try { fs.unlinkSync(file); } catch (err) { if (err && err.code !== 'ENOENT') throw err; }
      try { fs.unlinkSync(`${file}.tmp`); } catch (err) { if (err && err.code !== 'ENOENT') throw err; }
    }
    return 0;
  }
  const parts = levelsFromChunk(level0, chunk, levels);
  let bytes = 0;
  for (let l = 0; l < levels; l++) {
    const file = path.join(dir, 'chunks', `l${l}`, `${cx}_${cy}.bin`);
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, parts[l]);
    fs.renameSync(tmp, file);
    bytes += parts[l].length;
  }
  return bytes;
}

const PENDING_SAVE = '.stilus-save-pending';

/** Завершить подготовленное сохранение до чтения проекта. */
function recoverSave(dir, expectedChunk) {
  const pending = path.join(dir, PENDING_SAVE);
  if (!fs.existsSync(pending)) return false;
  const manifest = JSON.parse(fs.readFileSync(path.join(pending, 'manifest.json'), 'utf8'));
  if (manifest.version !== 1 || !Number.isInteger(manifest.chunk) || manifest.chunk < 16 ||
      manifest.chunk > 16384 || !Array.isArray(manifest.chunks) || !manifest.chunks.length) {
    throw new Error('Повреждён журнал сохранения чанков');
  }
  if (expectedChunk && manifest.chunk !== expectedChunk) throw new Error('Размер чанка в журнале не совпадает с проектом');
  const seen = new Set();
  manifest.chunks.forEach((entry, i) => {
    if (!entry || !Number.isSafeInteger(entry.cx) || entry.cx < 0 ||
        !Number.isSafeInteger(entry.cy) || entry.cy < 0) {
      throw new Error('Повреждены координаты в журнале чанков');
    }
    const data = fs.readFileSync(path.join(pending, `${i}.bin`));
    if (data.length !== manifest.chunk * manifest.chunk) throw new Error('Повреждён чанк в журнале');
    const key = `${entry.cx},${entry.cy}`;
    if (seen.has(key)) throw new Error('Повторный чанк в журнале');
    seen.add(key);
  });
  for (let i = 0; i < manifest.chunks.length; i++) {
    const entry = manifest.chunks[i];
    writeChunkData(dir, manifest.chunk, entry.cx, entry.cy, fs.readFileSync(path.join(pending, `${i}.bin`)));
  }
  // После переименования повторное открытие уже не будет воспроизводить журнал.
  const completed = `${pending}-done-${process.pid}-${Date.now()}`;
  fs.renameSync(pending, completed);
  try { fs.rmSync(completed, { recursive: true, force: true }); } catch (_) { /* сохранение уже завершено */ }
  return true;
}

/** Подготовить все изменённые чанки до изменения файлов проекта. */
function saveChunks(dir, chunk, chunks) {
  recoverSave(dir, chunk);
  if (!Number.isInteger(chunk) || chunk < 16 || chunk > 16384 || !Array.isArray(chunks) || !chunks.length) {
    throw new Error('Неверные параметры сохранения чанков');
  }
  const seen = new Set();
  const entries = chunks.map(c => {
    if (!c || !Number.isSafeInteger(c.cx) || c.cx < 0 || !Number.isSafeInteger(c.cy) || c.cy < 0 ||
        !c.data || c.data.length !== chunk * chunk) throw new Error('Неверные данные чанка');
    const key = `${c.cx},${c.cy}`;
    if (seen.has(key)) throw new Error('Повторный чанк');
    seen.add(key);
    return { cx: c.cx, cy: c.cy, data: c.data instanceof Uint8Array ? c.data : Uint8Array.from(c.data) };
  });
  const staging = fs.mkdtempSync(path.join(dir, '.stilus-save-preparing-'));
  let published = false;
  try {
    for (let i = 0; i < entries.length; i++) SafeWrite.writeFileAtomic(path.join(staging, `${i}.bin`), entries[i].data);
    SafeWrite.writeFileAtomic(path.join(staging, 'manifest.json'), JSON.stringify({
      version: 1, chunk, chunks: entries.map(({ cx, cy }) => ({ cx, cy }))
    }));
    fs.renameSync(staging, path.join(dir, PENDING_SAVE));
    published = true;
    recoverSave(dir, chunk);
    return { chunks: entries.length, bytes: entries.length * chunk * chunk };
  } finally {
    if (!published) { try { fs.rmSync(staging, { recursive: true, force: true }); } catch (_) { /* остаток подготовки безвреден */ } }
  }
}

function readIndex(dir) {
  return JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'));
}

module.exports = {
  CHUNK,
  LEVELS,
  chunkLevels,
  ensureChunkDirs,
  writeChunk,
  writeProject,
  writeChunkData,
  saveChunks,
  recoverSave,
  levelsFromChunk,
  readChunk,
  readIndex
};
