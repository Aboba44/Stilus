'use strict';

/**
 * Реестр настроек и сброс к умолчаниям (`src/js/prefs.js`).
 *
 * Проверяется контракт между окном настроек и мостом: у каждого раздела есть
 * место хранения и поверхность перечитывания, сброс зовёт ровно один канал,
 * неизвестный раздел не трогает файлы, без моста возвращается ошибка, а список
 * наружу отдаётся копией. Файловую часть — удаление ключа, резервную копию,
 * экспорт и импорт — проверяет `scripts/tests/eval-prefs.js` в окне Electron
 * с отдельной папкой настроек; здесь — только модель.
 *
 * Запуск: node scripts/tests/prefs.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..', '..');
const calls = [];
const replies = {};

global.window = {
  api: {
    prefsReset: (id) => {
      calls.push(['reset', id]);
      return Promise.resolve(replies.reset || { ok: true, cleared: [id] });
    },
    prefsResetAll: () => {
      calls.push(['resetAll']);
      return Promise.resolve(replies.resetAll || { ok: true, cleared: ['hotkeys'] });
    },
    prefsExport: () => {
      calls.push(['export']);
      return Promise.resolve(replies.export || { ok: true, path: 'x.json', sections: ['hotkeys'] });
    },
    prefsImport: () => {
      calls.push(['import']);
      return Promise.resolve(replies.import || { ok: true, path: 'x.json', sections: ['hotkeys'] });
    }
  }
};

vm.runInThisContext(
  fs.readFileSync(path.join(root, 'src', 'js', 'prefs.js'), 'utf8'),
  { filename: 'prefs.js' }
);

const P = global.window.AF.Prefs;
const fails = [];
const fail = (m) => fails.push(m);
const eq = (a, b, what) => {
  if (a !== b) fail(`${what}: ожидалось ${JSON.stringify(b)}, получено ${JSON.stringify(a)}`);
};
const ok = (v, what) => {
  if (!v) fail(what);
};

if (!P) {
  console.error('AF.Prefs не загрузился');
  process.exit(1);
}

// --- реестр
const sections = P.list();
eq(sections.length, 10, 'число разделов');
ok(!sections.some((s) => s.id === 'newmap'), 'настройки новой карты сбрасываются на стартовом экране, не в общем списке');
const ids = new Set();
for (const s of sections) {
  ok(s.id && /^[a-z]+$/.test(s.id), `id раздела: ${s.id}`);
  if (ids.has(s.id)) fail(`повторный id: ${s.id}`);
  ids.add(s.id);
  ok(s.title && s.title.length > 2, `${s.id}: нет заголовка`);
  ok(s.note && s.note.length > 10, `${s.id}: нет пояснения`);
  ok(['settings', 'theme', 'appearance'].includes(s.storage), `${s.id}: storage`);
  if (s.storage === 'settings') {
    ok(typeof s.key === 'string' && s.key, `${s.id}: нет ключа settings.json`);
  } else {
    eq(s.key, null, `${s.id}: у файлового раздела не должно быть ключа`);
  }
  ok(['hotkeys', 'mapview', 'worldtypes', 'lang', 'controls', 'ui', 'tools', 'assets', 'theme', 'appearance'].includes(s.reload),
    `${s.id}: поверхность перечитывания`);
}

// список — копия: правка не меняет реестр
sections[0].title = 'испорчено';
eq(P.list()[0].title, 'Горячие клавиши', 'list отдаёт копию');
eq(P.list()[0].reload, 'hotkeys', 'reload первого раздела');

// section
eq(P.section('hotkeys').key, 'hotkeys', 'section: ключ hotkeys');
eq(P.section('appearance').storage, 'appearance', 'section: appearance — файл');
eq(P.section('nope'), null, 'section: неизвестный id');
eq(P.section(null), null, 'section: null');

// --- сброс одного раздела
(async () => {
  calls.length = 0;
  let res = await P.reset('hotkeys');
  ok(res.ok, 'reset: ok');
  eq(res.id, 'hotkeys', 'reset: id');
  eq(calls.length, 1, 'reset: один вызов');
  eq(calls[0][0], 'reset', 'reset: канал');
  eq(calls[0][1], 'hotkeys', 'reset: аргумент');

  calls.length = 0;
  res = await P.reset('nope');
  ok(!res.ok, 'reset: неизвестный раздел — отказ');
  eq(res.error, 'section', 'reset: код ошибки section');
  eq(calls.length, 0, 'reset: неизвестный раздел не зовёт мост');

  // мост ответил отказом
  replies.reset = { ok: false, error: 'io' };
  res = await P.reset('theme');
  ok(!res.ok && res.error === 'io', 'reset: отказ моста доходит до окна');
  replies.reset = { ok: true, cleared: ['theme'] };

  // без моста
  const saved = global.window.api;
  delete global.window.api;
  res = await P.reset('hotkeys');
  ok(!res.ok && res.error === 'bridge', 'reset: без моста — bridge');
  res = await P.resetAll();
  ok(!res.ok && res.error === 'bridge', 'resetAll: без моста — bridge');
  res = await P.exportFile();
  ok(!res.ok && res.error === 'bridge', 'export: без моста — bridge');
  res = await P.importFile();
  ok(!res.ok && res.error === 'bridge', 'import: без моста — bridge');
  global.window.api = saved;

  // --- всё
  calls.length = 0;
  res = await P.resetAll();
  ok(res.ok, 'resetAll: ok');
  eq(calls.length, 1, 'resetAll: один вызов');
  eq(calls[0][0], 'resetAll', 'resetAll: канал');

  // --- экспорт/импорт
  calls.length = 0;
  res = await P.exportFile();
  ok(res.ok && res.path === 'x.json', 'export: путь');
  eq(calls[0][0], 'export', 'export: канал');

  replies.import = { ok: false, canceled: true };
  res = await P.importFile();
  ok(!res.ok && res.canceled === true, 'import: отмена не ошибка');
  eq(res.error, undefined, 'import: у отмены нет кода ошибки');

  replies.import = { ok: true, path: 'y.json', sections: ['theme'] };
  res = await P.importFile();
  ok(res.ok && res.path === 'y.json', 'import: путь');

  if (fails.length) {
    console.error('ПРОВАЛЫ:');
    for (const f of fails) console.error('  ✗ ' + f);
    process.exit(1);
  }
  console.log('prefs: ок — %d разделов, сброс, экспорт и импорт', sections.length);
})();


