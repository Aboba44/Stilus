'use strict';

/**
 * Копия несохранённой работы: когда предлагать, когда молчать, когда удалять.
 *
 * Обе ошибки дорогие: не предложить свежую копию — потерять работу, которую
 * спасти было чем; предложить устаревшую — приучить закрывать окно не читая
 * и вернуть старую карту поверх новой. Поэтому проверяем именно границы.
 */
const assert = require('assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Recovery = require('../../src/lib/recovery');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'stilus-recovery-'));
const paths = {
  file: path.join(tmp, 'recovery', 'map.wmap'),
  metaPath: path.join(tmp, 'recovery', 'meta.json')
};
const source = path.join(tmp, 'Моя карта.wmap');
fs.mkdirSync(path.dirname(paths.file), { recursive: true });

const setTime = (file, ms) => {
  const t = new Date(ms);
  fs.utimesSync(file, t, t);
};

try {
  // 1. копии нет — нечего предлагать
  assert.deepEqual(Recovery.info(paths), { exists: false });

  // 2. копия новее карты — предлагаем, все поля на месте
  fs.writeFileSync(paths.file, '{"copy":true}');
  fs.writeFileSync(source, '{"saved":true}');
  setTime(source, 1000);
  fs.writeFileSync(paths.metaPath, JSON.stringify({
    path: source, name: 'Моя карта.wmap', w: 6000, h: 4000, savedAt: 5000
  }));
  const fresh = Recovery.info(paths);
  assert.equal(fresh.exists, true);
  assert.equal(fresh.meta.name, 'Моя карта.wmap');
  assert.equal(fresh.meta.w, 6000);
  assert.equal(fresh.meta.savedAt, 5000);
  assert.equal(fresh.meta.bytes, 13);

  // 3. карта сохранена позже копии — молчим: работа уже в файле
  setTime(source, 9000);
  assert.deepEqual(Recovery.info(paths), { exists: false, stale: true });

  // 4. исходного файла нет — копия единственная, предлагаем
  fs.unlinkSync(source);
  assert.equal(Recovery.info(paths).exists, true);

  // 5. битый meta.json — берём время файла, но копию всё равно показываем
  fs.writeFileSync(paths.metaPath, '{ это не json');
  const broken = Recovery.info(paths);
  assert.equal(broken.exists, true);
  assert.equal(broken.meta.savedAt, fs.statSync(paths.file).mtimeMs);

  // 6. копия другой карты не удаляется сохранением текущей
  fs.writeFileSync(paths.metaPath, JSON.stringify({ path: '/maps/Другая.wmap', savedAt: 5000 }));
  assert.equal(Recovery.drop(paths, '/maps/Текущая.wmap'), false);
  assert.equal(fs.existsSync(paths.file), true, 'чужая копия должна остаться');

  // 7. своя копия удаляется
  fs.writeFileSync(paths.metaPath, JSON.stringify({ path: '/maps/Текущая.wmap', savedAt: 5000 }));
  assert.equal(Recovery.drop(paths, '/maps/Текущая.wmap'), true);
  assert.equal(fs.existsSync(paths.file), false);
  assert.equal(fs.existsSync(paths.metaPath), false);
  assert.equal(Recovery.info(paths).exists, false);

  // 8. безусловное удаление и удаление пустого места не падают
  assert.equal(Recovery.drop(paths), false);
  fs.writeFileSync(paths.file, '{"copy":true}');
  assert.equal(Recovery.drop(paths), true);

  // Отложенная копия переживает автосохранение другой карты.
  const deferred = { file: path.join(tmp, 'deferred', 'map.wmap'), metaPath: path.join(tmp, 'deferred', 'meta.json') };
  fs.writeFileSync(paths.file, 'карта A');
  fs.writeFileSync(paths.metaPath, JSON.stringify({ name: 'A', savedAt: 5000 }));
  assert.equal(Recovery.defer(paths, deferred), true);
  fs.writeFileSync(paths.file, 'карта B');
  fs.writeFileSync(paths.metaPath, JSON.stringify({ name: 'B', savedAt: 6000 }));
  assert.equal(fs.readFileSync(deferred.file, 'utf8'), 'карта A');
  assert.equal(Recovery.info(deferred).meta.name, 'A');
  assert.throws(() => Recovery.defer(paths, deferred), /отложенная копия/);
  assert.equal(fs.readFileSync(paths.file, 'utf8'), 'карта B');

  // Сбой после записи карты не оставляет рядом описание другой карты.
  const SafeWrite = require('../../src/lib/safe-write');
  const originalWrite = SafeWrite.writeFileAtomic;
  try {
    SafeWrite.writeFileAtomic = (file, data, encoding) => {
      if (file === paths.metaPath) throw new Error('сбой описания');
      return originalWrite(file, data, encoding);
    };
    assert.throws(() => Recovery.write(paths, 'карта C', { name: 'C', path: source }), /сбой описания/);
  } finally {
    SafeWrite.writeFileAtomic = originalWrite;
  }
  assert.equal(fs.readFileSync(paths.file, 'utf8'), 'карта C');
  assert.equal(Recovery.info(paths).meta.path, null);
  assert.equal(Recovery.info(paths).meta.name, null);
  assert.equal(Recovery.drop(paths, source), false, 'копию без надёжного пути нельзя удалить');
  assert.equal(fs.readFileSync(deferred.file, 'utf8'), 'карта A');

  console.log(JSON.stringify({ ok: true }, null, 2));
} catch (err) {
  console.error('FAIL', err);
  process.exitCode = 1;
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
