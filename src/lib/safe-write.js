'use strict';

/**
 * Запись файлов, которая не оставляет после себя половину карты.
 *
 * Зачем отдельный модуль: `.wmap` пишется поверх старого файла одним
 * `writeFile`, поэтому обрыв питания, кончившееся место или падение процесса
 * посреди записи оставляли вместо карты обрезанный JSON — и старой версии
 * тоже не было, её уже затёрли. Здесь два приёма, которые это снимают:
 *
 *  1. **Атомарная замена**: данные пишутся во временный файл рядом, ему
 *     делается fsync (иначе после сброса питания на диске может оказаться
 *     пустой файл), и только потом `rename` подменяет целевой файл. Rename
 *     в пределах одной папки атомарен: читатель видит либо старый файл
 *     целиком, либо новый целиком, но никогда — половину.
 *  2. **Резервная копия**: перед подменой предыдущая версия копируется в
 *     `<файл>.bak`. Копия делается через copyFile, а не переносом: в любой
 *     момент целевой файл существует, и даже сбой между шагами не оставляет
 *     пользователя без карты.
 *
 * Чего модуль не делает: не сжимает, не проверяет формат и не решает, надо ли
 * сохранять. Это ответственность вызывающего.
 */

const fs = require('fs');
const path = require('path');

let counter = 0;

/** Имя временного файла рядом с целевым: тот же том, поэтому rename атомарен. */
function tmpName(file) {
  counter += 1;
  return `${file}.tmp-${process.pid}-${counter}`;
}

/**
 * Записать файл атомарно.
 *
 * @param {string} file — целевой путь; папка создаётся, если её нет
 * @param {string|Buffer} data
 * @param {string} [encoding] — кодировка для строк, по умолчанию utf8
 * @param {{exclusive?:boolean}} [options] — записать только в новый файл
 * @returns {number} сколько байт записано
 */
function writeFileAtomic(file, data, encoding = 'utf8', options = {}) {
  const dir = path.dirname(file);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = tmpName(file);
  let fd = null;
  try {
    fd = fs.openSync(tmp, 'w');
    fs.writeFileSync(fd, data, { encoding });
    // Данные должны лечь на диск до rename: иначе после сброса питания
    // метаданные уже указывают на новый файл, а содержимого ещё нет.
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = null;
    if (options.exclusive) {
      try {
        fs.linkSync(tmp, file);
      } catch (err) {
        if (!['ENOTSUP', 'EOPNOTSUPP', 'ENOSYS', 'EPERM'].includes(err.code)) throw err;
        fs.copyFileSync(tmp, file, fs.constants.COPYFILE_EXCL);
      }
      removeQuietly(tmp);
    } else {
      fs.renameSync(tmp, file);
    }
    return Buffer.byteLength(data, typeof data === 'string' ? encoding : undefined);
  } catch (err) {
    if (fd != null) {
      try { fs.closeSync(fd); } catch { /* уже закрыт */ }
    }
    try { fs.unlinkSync(tmp); } catch { /* временного файла может не быть */ }
    throw err;
  }
}

/**
 * Скопировать текущую версию файла в `<файл>.bak`.
 *
 * Ошибку копирования намеренно не пробрасываем: если места на диске хватает
 * только на саму карту, сохранить карту важнее, чем сделать копию.
 *
 * @returns {boolean} получилось ли
 */
function copyBackup(file) {
  try {
    if (!fs.existsSync(file)) return false;
    fs.copyFileSync(file, `${file}.bak`);
    return true;
  } catch {
    return false;
  }
}

/** Удалить файл, не падая на его отсутствии. */
function removeQuietly(file) {
  try {
    fs.unlinkSync(file);
    return true;
  } catch {
    return false;
  }
}

module.exports = { writeFileAtomic, copyBackup, removeQuietly };
