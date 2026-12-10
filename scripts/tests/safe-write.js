'use strict';

/**
 * Атомарная запись и резервная копия: файл не остаётся половинкой.
 *
 * Что проверяем:
 *  1. обычная запись кладёт ровно то, что просили, и не оставляет `.tmp-*`;
 *  2. запись поверх существующего файла подменяет его целиком;
 *  3. сбой на rename (Windows: файл занят антивирусом или синхронизацией)
 *     оставляет старую версию нетронутой, а временный файл убран;
 *  4. сбой на записи данных — то же самое;
 *  5. копия предыдущей версии появляется и содержит именно предыдущую версию;
 *  6. папку создаёт сама запись, битые байты проходят как есть.
 */
const assert = require('assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const SafeWrite = require('../../src/lib/safe-write');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'stilus-safe-'));
const leftovers = (dir) => fs.readdirSync(dir).filter((n) => n.includes('.tmp-'));

function withBroken(name, fn) {
  const original = fs[name];
  fs[name] = () => {
    throw new Error('имитация сбоя: ' + name);
  };
  try {
    return fn();
  } finally {
    fs[name] = original;
  }
}

try {
  // 1. чистая запись
  const file = path.join(tmp, 'map.wmap');
  const bytes = SafeWrite.writeFileAtomic(file, '{"v":1}');
  assert.equal(fs.readFileSync(file, 'utf8'), '{"v":1}');
  assert.equal(bytes, 7);
  assert.deepEqual(leftovers(tmp), [], 'после записи не должно остаться .tmp');

  // 2. подмена существующего
  SafeWrite.writeFileAtomic(file, '{"v":2}');
  assert.equal(fs.readFileSync(file, 'utf8'), '{"v":2}');
  const derived = path.join(tmp, 'world-from-sketch.wmap');
  SafeWrite.writeFileAtomic(derived, '{"v":1}', 'utf8', { exclusive: true });
  assert.throws(() => SafeWrite.writeFileAtomic(file, '{"v":3}', 'utf8', { exclusive: true }), { code: 'EEXIST' });
  assert.equal(fs.readFileSync(file, 'utf8'), '{"v":2}', 'новая карта не заменила исходник');
  assert.equal(fs.readFileSync(derived, 'utf8'), '{"v":1}');

  // 3. сбой rename: старая версия цела, мусора нет
  assert.throws(() => withBroken('renameSync', () => SafeWrite.writeFileAtomic(file, '{"v":3}')),
    /имитация сбоя: renameSync/);
  assert.equal(fs.readFileSync(file, 'utf8'), '{"v":2}', 'старая версия должна остаться');
  assert.deepEqual(leftovers(tmp), [], 'временный файл должен быть убран');

  // 4. сбой записи данных
  assert.throws(() => withBroken('writeFileSync', () => SafeWrite.writeFileAtomic(file, '{"v":4}')),
    /имитация сбоя: writeFileSync/);
  assert.equal(fs.readFileSync(file, 'utf8'), '{"v":2}');

  // 5. резервная копия — это предыдущая версия, а не текущая
  assert.equal(SafeWrite.copyBackup(file), true);
  assert.equal(fs.readFileSync(file + '.bak', 'utf8'), '{"v":2}');
  SafeWrite.writeFileAtomic(file, '{"v":5}');
  assert.equal(fs.readFileSync(file, 'utf8'), '{"v":5}');
  assert.equal(fs.readFileSync(file + '.bak', 'utf8'), '{"v":2}', 'копия не должна меняться от записи');
  // копии нет — не ошибка, просто false
  assert.equal(SafeWrite.copyBackup(path.join(tmp, 'нет-такого.wmap')), false);

  // 6. вложенная папка и двоичные данные
  const deep = path.join(tmp, 'a', 'b', 'chunk.bin');
  const raw = Buffer.from([0, 255, 13, 10, 128]);
  SafeWrite.writeFileAtomic(deep, raw);
  assert.deepEqual([...fs.readFileSync(deep)], [...raw]);

  // удаление не падает на отсутствующем файле
  assert.equal(SafeWrite.removeQuietly(path.join(tmp, 'нет.wmap')), false);
  assert.equal(SafeWrite.removeQuietly(file + '.bak'), true);
  assert.equal(fs.existsSync(file + '.bak'), false);

  console.log(JSON.stringify({ ok: true }, null, 2));
} catch (err) {
  console.error('FAIL', err);
  process.exitCode = 1;
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
