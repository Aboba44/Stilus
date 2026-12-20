'use strict';

/**
 * Прогон headless-проверок Stilus: один список, параллельно, с итогом.
 *
 * Зачем: после правки генератора надо гонять десяток скриптов, у каждого свой
 * запуск и свой поток сознания в консоли. Здесь список один, вывод — строка на
 * проверку, а полный лог каждой лежит в shots/check/<дата>/.
 *
 * Запуск:
 *   npm run check                  обычный набор: всё, кроме тяжёлого хвоста (~2 мин)
 *   npm run check -- --gen         всё про генерацию, включая тяжёлые (~7–10 мин)
 *   npm run check -- --fast        только совсем быстрые (~10 с)
 *   npm run check -- --slow        весь набор, включая 24–48 Мп (долго)
 *   npm run check -- --only=river  одна проверка по подстроке имени
 *   npm run check -- --list        что войдёт в прогон, с учётом флагов
 *   npm run check -- --jobs=2      сколько процессов разом (по умолчанию 3)
 *   npm run check -- --verbose     печатать лог каждой проверки целиком
 *
 * Проверки с порогом по времени (тег perf) идут после всех, по одной: иначе
 * соседние процессы съедают замер и проверка падает не по делу.
 *
 * Проверка проходит, если скрипт вышел с кодом 0. Проверки, которые только
 * печатают метрики и никогда не падают (gen-test, render-test), сюда не входят:
 * они инструменты просмотра, а не проверки.
 */
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const root = path.resolve(__dirname, '..');

/**
 * Список проверок. name — как звать в выводе, file — скрипт, args — аргументы,
 * tags — fast / gen / slow, timeout — секунды.
 */
const CHECKS = [
  // ---------------------------------------------------- данные и разбор файлов
  { name: 'assets', file: 'scripts/tests/assets.js', tags: ['fast'], note: 'библиотека ассетов: обход, размеры, ключи кэша' },
  { name: 'asset-meta', file: 'scripts/tests/asset-meta.js', tags: ['fast'], note: 'метаданные ассетов: избранное, скрытые, размеры' },
  { name: 'safe-write', file: 'scripts/tests/safe-write.js', tags: ['fast'], note: 'сохранение: атомарная замена, копия, сбой не портит файл' },
  { name: 'autosave', file: 'scripts/tests/autosave.js', tags: ['fast'], note: 'автосохранение: когда пишем копию, а когда не мешаем' },
  { name: 'recovery', file: 'scripts/tests/recovery.js', tags: ['fast'], note: 'копия работы: свежая предлагается, устаревшая молчит, чужая не удаляется' },
  { name: 'biomes', file: 'scripts/tests/biomes.js', tags: ['fast', 'gen'], note: 'правила биомов и различимость оттенков' },
  { name: 'prefs', file: 'scripts/tests/prefs.js', tags: ['fast'], note: 'реестр настроек и сброс к умолчаниям' },
  { name: 'controls', file: 'scripts/tests/controls.js', tags: ['fast'], note: 'мышь: пределы и формула колеса' },
  { name: 'tools', file: 'scripts/tests/tools.js', tags: ['fast'], note: 'память инструментов и пределы ползунков' },
  { name: 'draw-shapes', file: 'scripts/tests/draw-shapes.js', tags: ['fast'], note: 'область кисти: повторы, дырки, берег и формат' },
  { name: 'ui', file: 'scripts/tests/ui.js', tags: ['fast'], note: 'режим интерфейса и масштаб' },
  { name: 'worldtypes', file: 'scripts/tests/worldtypes.js', tags: ['fast', 'gen'], note: 'свои типы мира: разбор, пределы, имена' },
  { name: 'gen-defaults', file: 'scripts/tests/gen-defaults.js', tags: ['fast', 'gen'], note: 'у умолчаний генерации один источник правды' },
  { name: 'gen-profile', file: 'scripts/tests/gen-profile.js', tags: ['fast', 'gen'], note: 'профиль типа мира доходит до генератора' },
  { name: 'gen-presets', file: 'scripts/tests/gen-params-majors.js', args: ['--presets'], tags: ['gen'], note: 'силуэты встроенных референсов на пяти seed' },
  { name: 'worldsketch', file: 'scripts/tests/worldsketch.js', tags: ['fast', 'gen'], note: 'берег из наброска и связность проливов' },
  { name: 'mapview', file: 'scripts/tests/mapview.js', tags: ['fast'], note: 'режимы вида и свои пресеты' },
  { name: 'palette-biomes', file: 'scripts/tests/palette-biomes.js', tags: ['fast', 'gen'], note: 'цвета биомов и высот в палитре' },
  { name: 'contours', file: 'scripts/tests/contours.js', tags: ['gen'], note: 'горизонтали по высоте' },

  // -------------------------------------------------------- мир и его форма
  { name: 'plate-test', file: 'scripts/plate-test.js', tags: ['gen', 'slow'], note: 'плиты: ядра, границы, соседства' },
  { name: 'plates-shape', file: 'scripts/tests/plates-shape.js', tags: ['gen'], note: 'форма плит: прямые участки, площади' },
  { name: 'plate-authoring', file: 'scripts/tests/plate-authoring.js', tags: ['gen'], note: 'ручные границы, участки коры и горячие точки' },
  { name: 'island-test', file: 'scripts/island-test.js', tags: ['gen', 'slow'], note: 'острова: размер, зазоры, форма' },
  { name: 'coast-artifacts', file: 'scripts/tests/coast-artifacts.js', tags: ['gen'], note: 'берег: квадратная вода и прямые стены' },
  { name: 'coastsnap', file: 'scripts/tests/coastsnap.js', tags: ['fast', 'gen'], note: 'обхват берега страной' },
  { name: 'regions', file: 'scripts/tests/region.js', tags: ['fast'], note: 'выделение области и перенос суши' },
  { name: 'city-preview', file: 'scripts/tests/city-preview.js', tags: ['fast', 'gen'], note: 'формы города, рельеф и водные преграды' },
  { name: 'city-chunk-model', file: 'scripts/tests/city-chunk-model.js', tags: ['fast', 'gen'], note: 'город на четырёх чанках, правка маски и края карты' },
  { name: 'city-audit', file: 'scripts/tests/city-audit.js', tags: ['slow'], note: 'сотня городов, повторяемость, пересечения и доступ к площади' },
  { name: 'forests', file: 'scripts/tests/forests.js', tags: ['fast', 'gen'], note: 'лес: seed, плотность, вода, стыки и LOD' },

  // ------------------------------------------------------------------ гидросеть
  { name: 'hydro-test', file: 'scripts/hydro-test.js', tags: ['gen'], note: 'реки, озёра, шов воды' },
  { name: 'river-geography', file: 'scripts/tests/river-geography.js', args: ['1600', '1000'], tags: ['gen', 'perf'], note: 'физика рек: устья, озёра, ширина, пересечения' },
  { name: 'river-mouth-render', file: 'scripts/tests/river-mouth-render.js', tags: ['fast', 'gen'], note: 'соединение русла с берегом при четырёх масштабах' },
  { name: 'hydro-audit', file: 'scripts/tests/hydro-audit.js', args: ['--summary', '--strict', '--types=pangaea,supercontinent', '--seeds=7,42', '--size=1600x1000'], tags: ['gen'], note: 'пересечения и связность воды на серии миров' },
  { name: 'river-rebuild', file: 'scripts/tests/hydro-audit.js', args: ['--rebuild', '--climate', '--strict', '--summary', '--types=pangaea', '--seeds=1', '--size=800x500', '--max-straight=24'], tags: ['gen'], note: 'пересчёт рек на готовой карте: прямые участки, слияния и устья' },
  { name: 'hydro-audit-large', file: 'scripts/tests/hydro-audit.js', args: ['--summary', '--strict', '--climate', '--types=pangaea', '--seeds=7', '--size=6000x4000', '--lake-share=0.0002'], tags: ['slow'], note: 'дельты, переливы и связность тонких проливов на 24 Мп' },
  { name: 'river-handles', file: 'scripts/tests/river-handles.js', args: ['1600', '1000'], tags: ['gen'], note: 'ручки редактора: скелет реки и изгиб участка' },
  { name: 'river-main-stem', file: 'scripts/tests/river-main-stem.js', args: ['1600', '1000'], tags: ['gen'], note: 'главная река — один объект от истока до устья' },
  { name: 'river-nodes', file: 'scripts/tests/river-nodes.js', args: ['1600', '1000'], tags: ['gen'], note: 'система рек: узлы, инварианты, авторемонт' },
  { name: 'river-erase', file: 'scripts/tests/river-erase.js', tags: ['gen'], note: 'ластик рек: разрезы, ширины и притоки' },
  { name: 'rivers-land', file: 'scripts/tests/rivers-land.js', tags: ['gen'], note: 'реки только на суше' },
  { name: 'lakes-carve', file: 'scripts/tests/lakes-carve.js', tags: ['gen'], note: 'озёра-вырезы: маска меняется, источник цел' },
  { name: 'lakes-shape', file: 'scripts/tests/lakes-shape.js', tags: ['gen'], note: 'озёра: без прямых кромок' },
  { name: 'lake-balance', file: 'scripts/tests/lake-balance.js', tags: ['gen'], note: 'бессточность при недостатке осадков и перелив во влажном климате' },
  { name: 'hydro-density', file: 'scripts/tests/hydro-density.js', tags: ['gen'], note: 'густота рек и связанные озёра при стартовых настройках' },
  { name: 'lakes-render', file: 'scripts/tests/lakes-render.js', tags: ['gen'], note: 'озёра рисуются шейдером воды' },
  { name: 'lake-brush', file: 'scripts/tests/lake-brush.js', tags: ['gen'], note: 'кисть озера: шероховатость и детализация' },
  { name: 'marsh-test', file: 'scripts/tests/marsh-test.js', args: ['1600', '1000'], tags: ['gen', 'slow'], note: 'болота: где, уклон, вода, площадь' },

  // ------------------------------------------------------- рельеф и климат
  { name: 'continental-collision', file: 'scripts/tests/continental-collision.js', tags: ['gen'], note: 'профиль столкновения, водосборы и осадки на склонах' },
  { name: 'transform-boundaries', file: 'scripts/tests/transform-boundaries.js', tags: ['gen'], note: 'сдвиги и полярность океанической субдукции' },
  { name: 'bathymetry', file: 'scripts/tests/bathymetry.js', tags: ['gen'], note: 'глубины океана, желоба и срединные хребты' },
  { name: 'tectonics', file: 'scripts/tests/tectonics.js', args: ['--no-big'], tags: ['gen', 'slow'], note: 'тектоника: один рельеф для рек и гор' },
  { name: 'mountains', file: 'scripts/tests/mountains.js', tags: ['gen', 'slow'], note: 'горы: пояса, форма, LOD, стык' },
  { name: 'climate', file: 'scripts/tests/climate.js', tags: ['gen', 'slow', 'perf'], note: 'климат: пояса, дождевая тень, биомы' },
  { name: 'climate-reference', file: 'scripts/tests/climate-reference.js', tags: ['gen'], note: 'климат: высота по участкам, проливы, влияние течений и тектоники' },
  { name: 'climate-realistic', file: 'scripts/tests/climate-reference.js', args: ['--realistic'], tags: ['gen'], note: 'правдоподобный климат, дно океана, почва на стыках участков и баланс озёр' },
  { name: 'climate-coupling', file: 'scripts/tests/climate-coupling.js', tags: ['gen'], note: 'связь ветра, рельефа, сезонного океана и осадков' },
  { name: 'climate-v2', file: 'scripts/tests/climate-v2.js', tags: ['gen', 'slow', 'perf'], note: 'годовой климат: влажность, сухость, перенос влаги' },
  { name: 'seasons', file: 'scripts/tests/seasons.js', tags: ['gen', 'perf'], note: 'месячный цикл, местные полугодия, годовые балансы и память' },
  { name: 'currents', file: 'scripts/tests/currents.js', tags: ['gen'], note: 'стрелки течений: шов, видимость, суша' },
  { name: 'ocean-flow', file: 'scripts/tests/ocean-flow.js', tags: ['gen'], note: 'бассейны, баланс переноса, проливы, острова и швы' },
  { name: 'ocean-atlas', file: 'scripts/tests/ocean-atlas.js', tags: ['gen'], note: 'атлас: масштабы, стрелки, температура, лёд и стыки тайлов' },
  { name: 'ocean-heat', file: 'scripts/tests/ocean-heat.js', tags: ['gen'], note: 'тепловой баланс, морской ветер и годовой цикл воды' },
  { name: 'snowline', file: 'scripts/tests/snowline.js', tags: ['gen'], note: 'снег: кромка, а не градиент' },
  { name: 'ice-edge', file: 'scripts/tests/ice-edge.js', tags: ['gen'], note: 'кромка пакового льда' },
  { name: 'heights', file: 'scripts/tests/heights.js', tags: ['gen'], note: 'режим «Высоты»: цвет, легенда, возврат' },
  { name: 'height-edit', file: 'scripts/tests/height-edit.js', tags: ['gen', 'perf'], note: 'кисть высоты: что меняет и что нет' },
  { name: 'height-edit-local', file: 'scripts/tests/height-edit-local.js', tags: ['gen'], note: 'локальный пересчёт высоты = полный' },

  // -------------------------------------------------------------- рендер
  { name: 'render-seam', file: 'scripts/tests/render-seam.js', tags: ['gen'], note: 'шов «мир ↔ кисть»' },
  { name: 'render-water', file: 'scripts/tests/render-water.js', tags: ['gen'], note: 'рябь воды: приближение без шва' },
  { name: 'seam-chunks', file: 'scripts/tests/seam-chunks.js', tags: ['gen'], note: 'шов чанков: куски против монолита' },
  { name: 'worlddoc', file: 'scripts/tests/worlddoc.js', tags: ['gen'], note: 'WorldDoc: картинка как у монолита, память' },
  { name: 'chunk-save-recovery', file: 'scripts/tests/chunk-save-recovery.js', tags: ['fast'], note: 'восстановление прерванного сохранения чанков' },
  { name: 'png-stream', file: 'scripts/tests/png-stream.js', tags: ['fast'], note: 'потоковая запись PNG полосами' },

  // ------------------------------------------------------------ страны
  { name: 'countries', file: 'scripts/tests/countries.js', tags: [], note: 'страны: геометрия, вычитание, шов' },

  // ----------------------------------------------------- тяжёлые (--slow)
  { name: 'chunk-project', file: 'scripts/tests/chunk-project.js', nodeArgs: ['--expose-gc'], tags: ['slow'], timeout: 900, note: 'проект-чанки: папка, мипы, 48 Мп' },
  { name: 'chunk-spike', file: 'scripts/tests/chunk-spike.js', tags: ['slow'], timeout: 1800, note: 'спайк 32768² по чанкам' }
];

// --------------------------------------------------------------- аргументы

const argv = process.argv.slice(2);
const has = (name) => argv.includes('--' + name);
const value = (name, def) => {
  const hit = argv.find((a) => a.startsWith('--' + name + '='));
  return hit ? hit.slice(name.length + 3) : def;
};

if (has('help') || has('h')) {
  console.log('npm run check -- [--gen|--fast|--slow] [--only=имя] [--jobs=N] [--list] [--verbose]');
  process.exit(0);
}

const only = value('only', null);
let list = CHECKS.slice();
if (only) {
  // --only нарочно игнорирует --slow: одну проверку зовут осознанно
  list = list.filter((c) => c.name.includes(only));
} else {
  if (has('gen')) list = list.filter((c) => c.tags.includes('gen'));
  if (has('fast')) list = list.filter((c) => c.tags.includes('fast'));
  // --gen — это «проверить генерацию», а самые чувствительные проверки как раз
  // тяжёлые, поэтому он берёт и slow; обычный прогон идёт без тяжёлого хвоста.
  if (!has('slow') && !has('gen')) list = list.filter((c) => !c.tags.includes('slow'));
}

if (!list.length) {
  console.error('Ни одной проверки по этим флагам. Список: npm run check -- --list');
  process.exit(2);
}

if (has('list')) {
  console.log('Проверки Stilus (headless): ' + list.length + ' из ' + CHECKS.length + '\n');
  const w = Math.max.apply(null, list.map((c) => c.name.length));
  for (const c of list) {
    const tags = c.tags.length ? ' [' + c.tags.join(',') + ']' : '';
    console.log('  ' + c.name.padEnd(w) + tags.padEnd(18) + (c.note || ''));
  }
  console.log('\nбез флагов — обычный набор без slow; --gen берёт и тяжёлые');
  process.exit(0);
}

const jobs = Math.max(1, Number(value('jobs', Math.min(3, Math.max(1, os.cpus().length - 1)))) || 1);
const verbose = has('verbose');

// ------------------------------------------------------------------- прогон

// Метка папки — по местному времени: по UTC она уезжает на сутки и путает.
const now = new Date();
const two = (n) => String(n).padStart(2, '0');
const stamp =
  now.getFullYear() + '-' + two(now.getMonth() + 1) + '-' + two(now.getDate()) + '_' +
  two(now.getHours()) + '-' + two(now.getMinutes()) + '-' + two(now.getSeconds());
const logDir = path.join(root, 'shots', 'check', stamp);
fs.mkdirSync(logDir, { recursive: true });

function runOne(check, idx) {
  const logPath = path.join(logDir, String(idx + 1).padStart(2, '0') + '-' + check.name + '.log');
  const started = Date.now();
  return new Promise((resolve) => {
    let fd = null;
    let child;
    try {
      fd = fs.openSync(logPath, 'w');
      child = spawn(process.execPath, (check.nodeArgs || []).concat([check.file], check.args || []), {
        cwd: root,
        stdio: ['ignore', fd, fd],
        windowsHide: true
      });
    } catch (err) {
      if (fd !== null) try { fs.closeSync(fd); } catch (_) {}
      resolve({ check, logPath, code: -1, ms: 0, error: err.message });
      return;
    }
    // ребёнку fd уже продублирован, свою копию закрываем сразу: иначе на Windows
    // файл останется занятым и его нельзя будет прочитать
    if (fd !== null) try { fs.closeSync(fd); } catch (_) {}

    let timedOut = false;
    const limit = (check.timeout || 300) * 1000;
    const timer = setTimeout(() => {
      timedOut = true;
      try { child.kill('SIGKILL'); } catch (_) {}
    }, limit);

    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({ check, logPath, code: -1, ms: Date.now() - started, error: err.message });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ check, logPath, code, timedOut, ms: Date.now() - started, limit });
    });
  });
}

function logExcerpt(file) {
  let text = '';
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (err) {
    return ['    (лог не прочитался: ' + err.message + ')'];
  }
  const lines = text.replace(/\r/g, '').split('\n').filter((l) => l.trim() !== '');
  if (lines.length === 0) return ['    (лог пуст)'];
  if (lines.length <= 34) return lines.map((l) => '    ' + l);
  return lines.slice(0, 24).map((l) => '    ' + l)
    .concat(['    … ещё ' + (lines.length - 34) + ' строк в логе …'])
    .concat(lines.slice(-10).map((l) => '    ' + l));
}

function fmtMs(ms) {
  if (ms < 1000) return ms + ' мс';
  const s = ms / 1000;
  return (s < 60 ? s.toFixed(1) + ' с' : Math.floor(s / 60) + ' мин ' + Math.round(s % 60) + ' с');
}

(async () => {
  const t0 = Date.now();
  const width = Math.max.apply(null, list.map((c) => c.name.length));
  const queue = list.filter((c) => !c.tags.includes('perf'));
  const perfQueue = list.filter((c) => c.tags.includes('perf'));
  console.log('Проверки Stilus · ' + list.length + ' шт · ' + jobs + ' процесса · логи: shots/check/' + stamp);
  console.log('');

  const results = [];
  let next = 0;

  function report(check, res) {
    const ok = res.code === 0 && !res.timedOut;
    console.log((ok ? '  ok   ' : ' FAIL  ') + check.name.padEnd(width) + ' ' + fmtMs(res.ms));
    if (!ok) {
      if (res.timedOut) console.log('    таймаут: ' + Math.round(res.limit / 1000) + ' с');
      if (res.error) console.log('    не запустилось: ' + res.error);
      console.log(logExcerpt(res.logPath).join('\n'));
      console.log('');
    } else if (verbose) {
      console.log(logExcerpt(res.logPath).join('\n'));
      console.log('');
    }
  }

  async function worker() {
    while (next < queue.length) {
      const check = queue[next++];
      const idx = list.indexOf(check);
      const res = await runOne(check, idx);
      results[idx] = res;
      report(check, res);
    }
  }

  await Promise.all(Array.from({ length: Math.min(jobs, queue.length) }, () => worker()));

  // Порог времени меряется в тишине: соседние процессы делают замер нечестным.
  if (perfQueue.length) {
    console.log('');
    console.log('по одной, порог времени: ' + perfQueue.map((c) => c.name).join(', '));
    for (const check of perfQueue) {
      const idx = list.indexOf(check);
      const res = await runOne(check, idx);
      results[idx] = res;
      report(check, res);
    }
  }

  const failed = results.filter((r) => r && (r.code !== 0 || r.timedOut));
  const passed = results.filter((r) => r && r.code === 0 && !r.timedOut);
  const total = fmtMs(Date.now() - t0);
  console.log('—'.repeat(52));
  console.log('итог: ' + passed.length + ' ok' + (failed.length ? ', ' + failed.length + ' FAIL' : '') + ' · ' + total);
  if (failed.length) {
    console.log('упали: ' + failed.map((r) => r.check.name).join(', '));
  }
  console.log('логи: ' + path.relative(root, logDir));
  process.exit(failed.length ? 1 : 0);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
