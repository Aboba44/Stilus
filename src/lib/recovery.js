'use strict';

/**
 * Копия несохранённой работы: есть ли она, нужна ли ещё и как её убрать.
 *
 * Модуль без Electron: пути приходят снаружи, поэтому правило проверяется
 * headless. Правило одно, но с двумя сторонами, и обе дорогие:
 *
 *  - **не предложить свежую копию** — потерять работу, которую спасти было
 *    чем (человек закрыл окно, не сохранив);
 *  - **предложить устаревшую** — приучить закрывать окно не читая, а заодно
 *    вернуть старую карту поверх новой.
 *
 * Поэтому копия считается нужной, если она новее файла карты. Если файла нет
 * вовсе — нужна тем более: кроме копии, работы не осталось нигде.
 */

const fs = require('fs');
const path = require('path');
const SafeWrite = require('./safe-write');

/** Разорвать связь со старым описанием до замены карты. */
function write(paths, json, meta) {
  try { fs.unlinkSync(paths.metaPath); } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
  SafeWrite.writeFileAtomic(paths.file, json, 'utf8');
  SafeWrite.writeFileAtomic(paths.metaPath, JSON.stringify(meta), 'utf8');
}

/** Сохранить отложенную копию отдельно от текущего автосохранения. */
function defer(paths, deferred) {
  if (!fs.existsSync(paths.file)) return false;
  fs.mkdirSync(path.dirname(deferred.file), { recursive: true });
  if (fs.existsSync(deferred.file)) throw new Error('Уже есть отложенная копия');
  const tmp = deferred.file + '.tmp';
  try {
    if (fs.existsSync(paths.metaPath)) fs.copyFileSync(paths.metaPath, deferred.metaPath);
    else { try { fs.unlinkSync(deferred.metaPath); } catch { /* нет описания */ } }
    fs.copyFileSync(paths.file, tmp);
    fs.renameSync(tmp, deferred.file);
  } catch (err) {
    try { fs.unlinkSync(tmp); } catch { /* временного файла нет */ }
    throw err;
  }
  drop(paths);
  return true;
}

/** Описание копии; битый или отсутствующий meta.json — не ошибка. */
function readMeta(metaPath) {
  try {
    return JSON.parse(fs.readFileSync(metaPath, 'utf8'));
  } catch {
    return null;
  }
}

/**
 * @param {{file:string, metaPath:string}} paths
 * @returns {{exists:false, stale?:boolean}|{exists:true, meta:object}}
 */
function info(paths) {
  let stat = null;
  try {
    stat = fs.statSync(paths.file);
  } catch {
    return { exists: false };
  }
  const meta = readMeta(paths.metaPath) || {};
  // Время берём из описания, а если его нет — из самого файла.
  const savedAt = Number(meta.savedAt) || stat.mtimeMs;
  if (meta.path) {
    try {
      const src = fs.statSync(meta.path);
      if (src.mtimeMs >= savedAt) return { exists: false, stale: true };
    } catch {
      // Исходного файла нет — копия остаётся единственным экземпляром.
    }
  }
  return {
    exists: true,
    meta: {
      path: meta.path || null,
      name: meta.name || null,
      w: Number(meta.w) || 0,
      h: Number(meta.h) || 0,
      savedAt,
      bytes: stat.size
    }
  };
}

/**
 * Удалить копию.
 *
 * `onlyPath` — защита от чужих рук: если копия относится к другой карте, её не
 * трогаем. Так успешное сохранение карты B не уносит единственную копию работы
 * над картой A, которую человек ещё не решил восстанавливать.
 *
 * @returns {boolean} удалось ли что-то удалить
 */
function drop(paths, onlyPath) {
  const meta = readMeta(paths.metaPath);
  if (onlyPath && (!meta || !meta.path || path.resolve(meta.path) !== path.resolve(onlyPath))) {
    return false;
  }
  let removed = false;
  for (const file of [paths.file, paths.metaPath]) {
    try {
      fs.unlinkSync(file);
      removed = true;
    } catch {
      // файла нет — это не ошибка
    }
  }
  return removed;
}

module.exports = { info, drop, readMeta, defer, write };
