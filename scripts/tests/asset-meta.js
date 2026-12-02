'use strict';

/** Метаданные библиотеки ассетов: разбор, миграция избранного, patch. */
const assert = require('assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Meta = require('../../src/lib/asset-meta');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'stilus-meta-'));
const file = path.join(tmp, 'assets.json');

(async () => {
  const empty = await Meta.load(file, ['trees/oak.png']);
  assert.deepEqual(empty.favorites, ['trees/oak.png']);
  assert.deepEqual(empty.hidden, []);
  assert.equal(empty.version, 1);

  const saved = await Meta.save(file, {
    favorites: ['a.png', 'a.png', 42],
    hidden: ['b.png'],
    recent: Array.from({ length: 40 }, (_, i) => `r${i}.png`),
    sizeMul: { 'a.png': 0.5, 'b.png': 99, 'c.png': 0 },
    packs: { 'trees': { name: ' Oak ', offsetY: -100000, sizeMul: 2 } },
    tags: { 'a.png': ['oak', 'oak', 7] }
  });
  assert.deepEqual(saved.favorites, ['a.png']);
  assert.equal(saved.recent.length, 24);
  assert.equal(saved.sizeMul['b.png'], 8);
  assert.equal(saved.sizeMul['c.png'], undefined);
  assert.equal(saved.packs.trees.name, 'Oak');
  assert.equal(saved.packs.trees.offsetY, -10000);
  assert.deepEqual(saved.tags['a.png'], ['oak']);

  const patched = await Meta.patch(file, { hidden: ['c.png'] });
  assert.deepEqual(patched.hidden, ['c.png']);
  assert.deepEqual(patched.favorites, ['a.png']);
  assert.equal(patched.packs.trees.sizeMul, 2);

  const reread = await Meta.load(file);
  assert.deepEqual(reread, patched);

  // битый файл не роняет чтение и не затирает возможность начать заново
  fs.writeFileSync(file, '{ not json', 'utf8');
  const broken = await Meta.load(file, ['fallback.png']);
  assert.deepEqual(broken.favorites, []);
  assert.deepEqual(broken.hidden, []);

  console.log(JSON.stringify({ ok: true }, null, 2));
  fs.rmSync(tmp, { recursive: true, force: true });
})().catch((err) => {
  console.error('FAIL', err);
  process.exitCode = 1;
});
