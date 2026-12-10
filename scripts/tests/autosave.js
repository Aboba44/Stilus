'use strict';

/**
 * Правило автосохранения: когда писать копию, а когда не мешать.
 *
 * Проверяем не «файл появился» (это делает main), а само решение — самое
 * опасное место: слишком ретивое автосохранение подвешивает редактор во время
 * мазка, слишком ленивое не спасает работу.
 */
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

global.window = {};
vm.runInThisContext(fs.readFileSync(path.join(__dirname, '../../src/js/autosave.js'), 'utf8'),
  { filename: 'autosave.js' });
const { Autosave } = global.window.AF;

const MIN = 60 * 1000;
const base = {
  dirty: true,
  hasMap: true,
  doc: {},
  chunkProject: false,
  generating: false,
  busy: false,
  now: 100 * MIN,
  lastAt: 0,
  lastActivityAt: 0
};
const with_ = (patch) => Object.assign({}, base, patch);

// 1. обычная ситуация: есть правки, человек отошёл — пишем
assert.equal(Autosave.shouldSave(with_({ lastActivityAt: 90 * MIN })), true);

// 2. свежая правка — ждём паузы, иначе копия снимет мазок половинкой
assert.equal(Autosave.shouldSave(with_({ lastActivityAt: 99 * MIN })), true, 'минута паузы — уже можно');
assert.equal(Autosave.shouldSave(with_({ lastActivityAt: 100 * MIN - Autosave.IDLE_MS + 1000 })), false, '19 секунд — рано');
assert.equal(Autosave.shouldSave(with_({ lastActivityAt: 100 * MIN - Autosave.IDLE_MS })), true, 'ровно выдержали паузу');

// 3. только что сохраняли — не частим
assert.equal(Autosave.shouldSave(with_({ lastAt: 100 * MIN - Autosave.MIN_GAP_MS + 1, lastActivityAt: 0 })), false);
assert.equal(Autosave.shouldSave(with_({ lastAt: 100 * MIN - Autosave.MIN_GAP_MS, lastActivityAt: 0 })), true);

// 4. нечего сохранять
assert.equal(Autosave.shouldSave(with_({ dirty: false, lastActivityAt: 0 })), false);
assert.equal(Autosave.shouldSave(with_({ hasMap: false, lastActivityAt: 0 })), false);
assert.equal(Autosave.shouldSave(with_({ doc: null, lastActivityAt: 0 })), false);
assert.equal(Autosave.shouldSave(null), false);
assert.equal(Autosave.shouldSave(undefined), false);

// 5. занятость: генерация, модальное окно, проект-чанки
assert.equal(Autosave.shouldSave(with_({ generating: true, lastActivityAt: 0 })), false);
assert.equal(Autosave.shouldSave(with_({ busy: true, lastActivityAt: 0 })), false);
assert.equal(Autosave.shouldSave(with_({ chunkProject: true, lastActivityAt: 0 })), false);

// 6. мусор во времени не должен включать сохранение
assert.equal(Autosave.shouldSave(with_({ now: NaN, lastActivityAt: 0 })), false);
assert.equal(Autosave.shouldSave(with_({ now: 0, lastAt: 0, lastActivityAt: 0 })), false);

console.log(JSON.stringify({ ok: true }, null, 2));
