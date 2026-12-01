'use strict';

/**
 * Режимы вида карты и свои пресеты (`src/js/viewmodes.js`).
 *
 * Проверяется то, на чём держится разметка: у каждого встроенного режима
 * полный набор флагов, режим узнаётся по своим флагам, «Своя» появляется
 * только когда набор ни с одним не совпал, диагностические слои (течения,
 * экватор) режим не сбивают. Свои пресеты дополнительно различаются
 * скрытыми категориями символов, переживают разбор `settings.json`,
 * а битые и лишние отбрасываются.
 *
 * Запуск: node scripts/tests/mapview.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..', '..');
global.window = {};
vm.runInThisContext(
  fs.readFileSync(path.join(root, 'src', 'js', 'viewmodes.js'), 'utf8'),
  { filename: 'viewmodes.js' }
);
const M = global.window.AF.ViewModes;

const fails = [];
const fail = (m) => fails.push(m);
const eq = (a, b, what) => {
  if (a !== b) fail(`${what}: ожидалось ${JSON.stringify(b)}, получено ${JSON.stringify(a)}`);
};
const ok = (v, what) => {
  if (!v) fail(what);
};

if (!M) {
  console.error('AF.ViewModes не загрузился');
  process.exit(1);
}

const modes = M.modes();
eq(modes.length, 6, 'число встроенных режимов');
if (!modes.some((m) => m.id === 'heights')) fail('нет режима «Высоты»');
else {
  const h = M.flagsOf('heights');
  eq(h.heights, true, '«Высоты»: флаг heights');
  eq(h.climate, true, '«Высоты»: климат остаётся (из него берутся высоты)');
  eq(M.match({ visibility: h, mountains: true, hiddenGroups: [] }, true, []), 'heights',
    '«Высоты»: узнавание');
}

const seen = new Set();
for (const mode of modes) {
  if (!mode.id || seen.has(mode.id)) fail(`пустой или повторный id: ${mode.id}`);
  seen.add(mode.id);
  eq(mode.kind, 'builtin', `${mode.id}: kind`);
  eq(mode.hiddenGroups.length, 0, `${mode.id}: встроенный не скрывает категории`);
  if (typeof mode.mountains !== 'boolean') fail(`${mode.id}: mountains не boolean`);
  for (const key of M.KEYS) {
    if (typeof mode.flags[key] !== 'boolean') fail(`${mode.id}: нет флага ${key}`);
  }
  const flags = M.flagsOf(mode.id);
  eq(M.match({ visibility: flags, mountains: mode.mountains, hiddenGroups: [] }, true, []), mode.id,
    `${mode.id}: узнавание с горами`);
  eq(M.match({ visibility: flags, mountains: null, hiddenGroups: [] }, false, []), mode.id,
    `${mode.id}: узнавание без гор`);
}

// физическая — это и есть вид по умолчанию
const def = M.defaults();
eq(JSON.stringify(def), JSON.stringify(M.flagsOf('physical')), 'умолчания = «Физическая»');
for (const key of M.KEYS) {
  if (typeof def[key] !== 'boolean') fail(`умолчания: нет флага ${key}`);
}

// копия, а не сам пресет: правка состояния не должна менять описание
const copy = M.flagsOf('physical');
copy.climate = false;
eq(M.flagsOf('physical').climate, true, 'flagsOf не отдаёт внутренний объект');
if (Object.isFrozen(M.flagsOf('physical'))) fail('flagsOf должен отдавать изменяемую копию');

// «Своя»: набор не совпал ни с одним встроенным
const custom = M.defaults();
custom.countries = false;
eq(M.match({ visibility: custom, mountains: null, hiddenGroups: [] }, false, []), 'custom',
  'чужие флаги → «Своя»');

// течения и экватор — диагностика: режим не сбивают
const diag = M.flagsOf('physical');
diag.currents = true;
diag.equator = true;
eq(M.match({ visibility: diag, mountains: null, hiddenGroups: [] }, false, []), 'physical',
  'течения и экватор не меняют режим');

// значки гор участвуют, только если они у карты есть
const political = M.flagsOf('political');
eq(M.match({ visibility: political, mountains: false, hiddenGroups: [] }, true, []), 'political',
  'горы выключены — политическая');
eq(M.match({ visibility: political, mountains: true, hiddenGroups: [] }, true, []), 'custom',
  'горы включены в политической → «Своя»');

// неизвестный режим не ломает список
eq(M.byId('nope'), null, 'byId неизвестного');
eq(M.flagsOf('nope'), null, 'flagsOf неизвестного');
eq(M.mountainsOn('nope'), null, 'mountainsOn неизвестного');

// ---------------------------------------------------------- свои пресеты

const snap = M.snapshot({
  visibility: { water: false, rivers: false },
  mountains: false,
  hiddenGroups: ['trees', 'trees', 5, '']
}, '  Мой   вид  ', 'user-1');
eq(snap.id, 'user-1', 'snapshot: id');
eq(snap.name, 'Мой вид', 'snapshot: имя без лишних пробелов');
eq(snap.visibility.water, false, 'snapshot: флаг сохранён');
eq(snap.visibility.land, true, 'snapshot: остальные флаги по умолчанию');
eq(snap.mountains, false, 'snapshot: горы');
eq(snap.hiddenGroups.join(','), 'trees', 'snapshot: категории без мусора и повторов');

const user = [snap];
eq(M.modes(user).length, 7, 'свои пресеты добавляются в список');
const userMode = M.byId('user-1', user);
eq(userMode.kind, 'user', 'byId: свой пресет');
eq(userMode.name, 'Мой вид', 'byId: имя своего пресета');
eq(M.flagsOf('user-1', user).water, false, 'flagsOf: флаги своего пресета');
eq(M.hiddenGroupsOf('user-1', user).join(','), 'trees', 'hiddenGroupsOf: свои категории');
eq(M.hiddenGroupsOf('physical', user).length, 0, 'hiddenGroupsOf: у встроенного нет категорий');

const userView = { visibility: snap.visibility, mountains: false, hiddenGroups: ['trees'] };
eq(M.match(userView, true, user), 'user-1', 'свой пресет узнаётся');
eq(M.match({ visibility: snap.visibility, mountains: false, hiddenGroups: [] }, true, user), 'custom',
  'другие категории — уже «Своя»');
eq(M.match({ visibility: snap.visibility, mountains: true, hiddenGroups: ['trees'] }, true, user), 'custom',
  'другие горы — уже «Своя»');
eq(M.match({ visibility: snap.visibility, mountains: null, hiddenGroups: ['trees'] }, false, user), 'user-1',
  'без гор на карте флаг гор не мешает');

// скрытые категории входят в вид: встроенный режим с ними уже «Своя»
eq(M.match({ visibility: M.flagsOf('physical'), mountains: true, hiddenGroups: ['trees'] }, true, user),
  'custom', 'скрытая категория у встроенного вида — «Своя»');
eq(M.match({ visibility: M.flagsOf('physical'), mountains: true, hiddenGroups: [] }, true, user),
  'physical', 'без скрытых категорий — встроенный');

// «Своя», совпавшая с пресетом по флагам, но с другим именем, — не пресет
eq(M.match({ visibility: snap.visibility, mountains: false, hiddenGroups: ['trees', 'towns'] }, true, user),
  'custom', 'лишняя категория — «Своя»');

// ------------------------------------------------------- восстановление

const r0 = M.restore(null);
eq(r0.mode, 'physical', 'restore(null) → «Физическая»');
eq(JSON.stringify(r0.visibility), JSON.stringify(M.defaults()), 'restore(null): полный вид');
eq(r0.hiddenGroups.length, 0, 'restore(null): без скрытых категорий');
eq(r0.presets.length, 0, 'restore(null): без своих пресетов');

const r1 = M.restore({ mode: 'political' });
eq(r1.mode, 'political', 'restore: встроенный пресет');
eq(r1.visibility.climate, false, 'restore: флаги встроенного');

const r1b = M.restore({ mode: 'physical', hiddenGroups: ['trees'] });
eq(r1b.hiddenGroups.length, 0, 'restore: встроенный режим не скрывает категории');

const r2 = M.restore({ mode: 'custom', visibility: { water: false }, hiddenGroups: ['trees'] });
eq(r2.mode, 'custom', 'restore: «Своя»');
eq(r2.visibility.water, false, 'restore: сохранённый флаг');
eq(r2.visibility.land, true, 'restore: остальное по умолчанию');
eq(r2.hiddenGroups[0], 'trees', 'restore: скрытая категория');

const savedWithUser = {
  mode: 'user-1',
  presets: [{ id: 'user-1', name: 'Мой вид', visibility: { water: false }, hiddenGroups: ['trees'], mountains: false }]
};
const r3 = M.restore(savedWithUser);
eq(r3.mode, 'user-1', 'restore: свой пресет');
eq(r3.visibility.water, false, 'restore: флаги своего пресета');
eq(r3.hiddenGroups[0], 'trees', 'restore: категории своего пресета');
eq(r3.presets.length, 1, 'restore: список своих пресетов');

// неизвестный id не теряет вид: становится «Своей» с сохранёнными флагами
const r4 = M.restore({ mode: 'deleted-id', visibility: { rivers: false } });
eq(r4.mode, 'custom', 'restore: удалённый пресет → «Своя»');
eq(r4.visibility.rivers, false, 'restore: вид при этом сохранён');

// битые и лишние пресеты отбрасываются, id встроенных заняты
const bad = M.restore({
  mode: 'physical',
  presets: [
    null,
    { name: 'Без id' },
    { id: 'physical', name: 'Чужой id' },
    { id: 'user-2', name: '' },
    { id: 'user-3', name: 'Нормальный', visibility: { labels: false }, hiddenGroups: ['towns'], mountains: true },
    { id: 'user-3', name: 'Дубль' },
    { id: '__save', name: 'Служебный' }
  ]
});
eq(bad.presets.length, 1, 'restore: мусор в пресетах отброшен');
eq(bad.presets[0].name, 'Нормальный', 'restore: хороший пресет остался');
eq(bad.presets[0].visibility.labels, false, 'restore: его флаги');

// лимит своих пресетов
const many = [];
for (let i = 0; i < 30; i++) many.push({ id: 'u' + i, name: 'P' + i });
eq(M.restore({ presets: many }).presets.length, M.MAX_USER, 'restore: лимит пресетов');

eq(M.cleanName('  A   b  '), 'A b', 'cleanName: пробелы');
eq(M.cleanName(null), '', 'cleanName: пусто');
ok(M.cleanName('x'.repeat(100)).length === M.NAME_MAX, 'cleanName: длина');

if (fails.length) {
  console.error('ПРОВАЛЫ:');
  for (const f of fails) console.error('  ✗ ' + f);
  process.exit(1);
}
console.log('mapview: ок — %d встроенных, свои пресеты, «Своя», restore', modes.length);
