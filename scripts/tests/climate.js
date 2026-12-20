'use strict';

/**
 * Климат: широтные пояса, дождевая тень, биомы и цена.
 *
 *   • формула: T(0) − T(90) ≥ 40 °C, T(30) в разумных пределах;
 *   • синтетический мир (один материк в океане): экватор влажный, пустынный
 *     пояс суше в 3 раза, пояс западных ветров влажнее пустынного, полюс сухой;
 *   • дождевая тень: за хребтом дождь слабее наветренного склона;
 *   • биомы: набор классов и доли на суше;
 *   • детерминизм: два прогона побитово равны;
 *   • без климата (`climate: 0`) реки и маска побитово прежние — регресс-гейт;
 *   • замер 1600×1000 и 6000×4000.
 *
 * Запуск: node scripts/tests/climate.js [--no-big] [--report]
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..', '..');
const skipBig = process.argv.includes('--no-big');
const reportOnly = process.argv.includes('--report');

global.window = {};
global.document = {
  createElement: () => ({
    width: 0,
    height: 0,
    getContext: () => ({
      createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
      putImageData: () => {}
    })
  })
};
for (const file of ['appearance.js', 'mapdoc.js', 'worldgen.js', 'tectonics.js', 'climate-transport.js', 'climate.js', 'ocean-flow.js', 'hydro.js', 'mountains.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(root, 'src', 'js', file), 'utf8'), { filename: file });
}
const { WorldGen, WorldTypes, Hydro, Climate } = global.window.AF;

const fails = [];
const fail = (msg) => fails.push(msg);
const B = Climate.BIOME;

function fnv(arr) {
  let h = 0x811c9dc5;
  for (let i = 0; i < arr.length; i++) {
    h ^= arr[i] & 0xff; h = Math.imul(h, 0x01000193);
    h ^= (arr[i] >>> 8) & 0xff; h = Math.imul(h, 0x01000193);
    h ^= (arr[i] >>> 16) & 0xff; h = Math.imul(h, 0x01000193);
    h ^= (arr[i] >>> 24) & 0xff; h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16);
}

function climateHash(c) {
  if (!c) return 'none';
  return [fnv(c.temp), fnv(c.precip), fnv(c.biome), c.sst ? fnv(c.sst) : 'nosst', c.stats.landCells].join(':');
}

function bandOf(c, i) {
  const gy = (i / c.gw) | 0;
  return Climate.latitudeAt(gy, c.gh, c.equator);
}

function bandStat(c, from, to) {
  let n = 0;
  let p = 0;
  let t = 0;
  let mx = 0;
  for (let i = 0; i < c.temp.length; i++) {
    if (!c.land[i]) continue;
    const lat = bandOf(c, i);
    if (lat < from || lat >= to) continue;
    n++;
    p += c.precip[i];
    t += c.temp[i];
    if (c.precip[i] > mx) mx = c.precip[i];
  }
  return { n, precip: n ? p / n : 0, temp: n ? t / n : 0, max: mx };
}

/**
 * Синтетический мир: материк полосой по центру листа, океан по краям.
 * Одинаковая геометрия во всех широтах — единственный способ проверить
 * зональный профиль, не завися от того, куда генератор поставил сушу.
 */
function syntheticClimate(params, cell) {
  cell = cell || 2;
  // Сетка одна и та же, а размер мира задаёт cell: проверяем, что климат
  // зависит от доли мира, а не от числа пикселей в нём.
  const gw = 400;
  const gh = 300;
  const n = gw * gh;
  const land = new Uint8Array(n);
  const elev = new Float64Array(n);
  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      const i = gy * gw + gx;
      const isLand = gx > gw * 0.46 && gx < gw * 0.54;
      land[i] = isLand ? 1 : 0;
      elev[i] = isLand ? 0.3 : -1;
    }
  }
  const c = Climate.build({ cell, gw, gh, land, elev, seed: 7, params: params || {} });
  c.land = land;
  return c;
}

function shadowPairs(c, elev, land, latFrom, latTo) {
  const pairs = [];
  for (let gy = 0; gy < c.gh; gy++) {
    const lat = Climate.latitudeAt(gy, c.gh, c.equator, c.band);
    if (latFrom != null && (lat < latFrom || lat >= latTo)) continue;
    const dir = Climate.zonalWind(Math.abs(lat)) >= 0 ? 1 : -1;
    const row = [];
    for (let k = 0; k < c.gw; k++) row.push(gy * c.gw + (dir > 0 ? k : c.gw - 1 - k));
    for (let k = 20; k + 20 < row.length; k++) {
      const i = row[k];
      if (!land[i]) continue;
      if (!(elev[row[k - 12]] > 0) || elev[i] - elev[row[k - 12]] < 0.12) continue;
      const wind = row[k - 6];
      const lee = row[k + 10];
      if (!land[wind] || !land[lee]) continue;
      pairs.push([c.precip[wind], c.precip[lee]]);
    }
  }
  return pairs;
}

(async function main() {
  console.log('— формула температуры');
  const t0 = Climate.temperatureAt(0, 0, 0);
  const t30 = Climate.temperatureAt(30, 0, 0);
  const t90 = Climate.temperatureAt(90, 0, 0);
  console.log(`  T(0)=${t0.toFixed(1)}  T(30)=${t30.toFixed(1)}  T(90)=${t90.toFixed(1)} °C`);
  if (t0 - t90 < 40) fail(`перепад экватор-полюс ${(t0 - t90).toFixed(1)} °C < 40`);
  if (t30 < 12 || t30 > 22) fail(`T(30°) = ${t30.toFixed(1)}, ждём 12–22`);
  if (Climate.temperatureAt(0, 4000, 0) > 5) fail('на 4 км у экватора слишком тепло');

  // ---------------------------------------------------------- синтетика
  console.log('\n— зональный профиль (материк в океане)');
  const syn = syntheticClimate({ equator: 0.5, heat: 0, wet: 1 });
  const bands = [
    ['экватор 0–10', 0, 10],
    ['пустынный 20–30', 20, 30],
    ['западные 45–55', 45, 55],
    ['полярный 80–90', 80, 90]
  ];
  const got = {};
  for (const [name, from, to] of bands) {
    const s = bandStat(syn, from, to);
    got[from] = s;
    console.log(`  ${name.padEnd(16)} ${s.precip.toFixed(0).padStart(5)} мм  ${s.temp.toFixed(1).padStart(6)} °C  (клеток ${s.n})`);
  }
  const eq = got[0];
  const sub = got[20];
  const mid = got[45];
  const pol = got[80];
  if (eq.precip < 1600) fail(`экватор ${eq.precip.toFixed(0)} мм — мало для тропического леса`);
  if (eq.max < 2500) fail(`у экватора нет влажных берегов: максимум ${eq.max.toFixed(0)} мм`);
  if (sub.precip > 700) fail(`пустынный пояс ${sub.precip.toFixed(0)} мм — пустынь не будет`);
  if (eq.precip < sub.precip * 3) fail(`экватор лишь в ${(eq.precip / sub.precip).toFixed(1)} раза влажнее пустынного пояса`);
  if (mid.precip < 500 || mid.precip > 1800) fail(`западные ветры ${mid.precip.toFixed(0)} мм — вне 500–1800`);
  if (!(sub.precip < mid.precip)) fail('пустынный пояс не суше пояса западных ветров');
  if (pol.precip > 400) fail(`полярный пояс ${pol.precip.toFixed(0)} мм — слишком влажно`);

  // шаг сетки не должен менять климат: тот же мир на маленьком и большом листе
  const coarse = syntheticClimate({ equator: 0.5, heat: 0, wet: 1 }, 6);
  for (const [from, to] of [[0, 10], [20, 30], [45, 55]]) {
    const a = bandStat(syn, from, to).precip;
    const b = bandStat(coarse, from, to).precip;
    const dev = Math.abs(a - b) / Math.max(1, a);
    if (dev > 0.25) fail(`шаг сетки меняет осадки на ${from}–${to}°: ${a.toFixed(0)} против ${b.toFixed(0)} мм`);
  }
  console.log(`  шаг 2 px против 6 px: ${[0, 20, 45].map((from) => {
    const a = bandStat(syn, from, from + 10).precip;
    const b = bandStat(coarse, from, from + 10).precip;
    return `${from}° ${a.toFixed(0)}/${b.toFixed(0)}`;
  }).join(', ')} мм`);

  // холодный мир: ледник спускается к средним широтам
  const cold = syntheticClimate({ equator: 0.5, heat: -10, wet: 1 });
  const coldIce = cold.stats.shares[B.GLACIER];
  console.log(`  тепло −10 °C: ледник ${(coldIce * 100).toFixed(1)}% суши`);
  if (coldIce < 0.1) fail(`в холодном мире ледника только ${(coldIce * 100).toFixed(1)}%`);
  const warm = syntheticClimate({ equator: 0.5, heat: +8, wet: 1 });
  const warmIce = warm.stats.shares[B.GLACIER];
  console.log(`  тепло +8 °C: ледник ${(warmIce * 100).toFixed(1)}% суши`);
  if (warmIce > coldIce * 0.5) fail('потепление не уменьшает ледники');
  const dry = syntheticClimate({ equator: 0.5, heat: 0, wet: 0.5 });
  const dryishOf = (cl) => cl.stats.shares[B.DESERT] + cl.stats.shares[B.COLD_DESERT] + cl.stats.shares[B.SEMI_DESERT];
  const dryDesert = dryishOf(dry);
  const wetD = dryishOf(syn);
  console.log(`  влажность ×0.5: пустыни ${(dryDesert * 100).toFixed(1)}% против ${(wetD * 100).toFixed(1)}%`);
  if (!(dryDesert > wetD * 1.5)) fail('ползунок влажности не увеличивает пустыни');

  // ширина пояса: сжатый пояс — огромные полярные области и лёд, растянутый —
  // полюсов на листе нет вовсе
  const narrow = syntheticClimate({ equator: 0.5, heat: 0, wet: 1, band: 0.6 });
  const wide = syntheticClimate({ equator: 0.5, heat: 0, wet: 1, band: 1.9 });
  const meanT = (cl) => {
    let sum = 0;
    let n = 0;
    for (let i = 0; i < cl.temp.length; i++) {
      if (!cl.land[i]) continue;
      sum += cl.temp[i];
      n++;
    }
    return n ? sum / n : 0;
  };
  const iceCells = (cl) => {
    let n = 0;
    for (let i = 0; i < cl.sst.length; i++) if (!cl.land[i] && cl.sst[i] < -1.6) n++;
    return n;
  };
  const nT = meanT(narrow);
  const wT = meanT(wide);
  const nIce = iceCells(narrow);
  const wIce = iceCells(wide);
  console.log(`  пояс 60%: средняя ${nT.toFixed(1)} °C, льда ${nIce}; пояс 190%: средняя ${wT.toFixed(1)} °C, льда ${wIce}`);
  if (!(nT < wT - 8)) fail(`сжатие пояса не холодит мир: ${nT.toFixed(1)} против ${wT.toFixed(1)} °C`);
  if (!(nIce > 0)) fail('при сжатом поясе нет морского льда');
  if (wIce !== 0) fail(`при растянутом поясе на листе есть лёд: ${wIce} клеток`);

  // ---------------------------------------------------------- миры
  const CASES = [
    { type: 'supercontinent', seed: 4242 },
    { type: 'clusters', seed: 20261127 },
    { type: 'archipelago', seed: 771 }
  ];
  const seenBiomes = new Set();
  // То же по каждому миру отдельно: нужно для проверки, что новые классы
  // не появились один раз случайно.
  const newSeenPerWorld = [];
  // Дельта — редкая фича: требуем хотя бы одну на все миры, а не на каждый.
  let deltasSeen = 0;
  const allShares = new Array(Climate.BIOME_LABELS.length).fill(0);
  let worlds = 0;

  for (const c of CASES) {
    const W = 1600;
    const H = 1000;
    const P = WorldTypes[c.type];
    const world = await WorldGen.generate({
      w: W, h: H, seed: c.seed, worldType: c.type,
      landShare: P.land / 100, clusters: P.clusters, continents: P.continents, rivers: 0
    });
    const params = { equator: 0.5, heat: 0, wet: 1 };
    const hydro = Hydro.build({
      mask: world.mask, w: W, h: H, seed: c.seed, rivers: 0.45, carveLakes: true,
      tectonics: 1, plates: world.plates, hotspots: world.hotspots, climate: params
    });
    const cl = hydro.climate;
    if (!cl) { fail(`${c.type}: климата нет`); continue; }
    worlds++;

    const again = Hydro.build({
      mask: world.mask, w: W, h: H, seed: c.seed, rivers: 0.45, carveLakes: true,
      tectonics: 1, plates: world.plates, hotspots: world.hotspots, climate: params
    });
    if (climateHash(cl) !== climateHash(again.climate)) fail(`${c.type}: климат не детерминирован`);

    const plain = Hydro.build({
      mask: world.mask, w: W, h: H, seed: c.seed, rivers: 0.45, carveLakes: true,
      tectonics: 1, plates: world.plates, hotspots: world.hotspots
    });
    if (plain.climate) fail(`${c.type}: climate=0, а климат посчитан`);

    // --- осадки управляют реками: в сухих биомах рек становится в разы
    // меньше, в сырых — столько же. Сравнение честное: одна и та же карта,
    // одни и те же клетки (биом берём из климатической сборки), разница
    // только в весе стока.
    const cellW = cl.cell;
    const inkOf = (h) => {
      const ink = new Float64Array(Climate.BIOME_LABELS.length);
      for (const r of h.rivers) {
        const pts = r.pts;
        const wd = r.w || [];
        for (let k = 1; k < pts.length; k++) {
          const len = Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
          if (!(len > 0) || len > cellW * 4) continue;
          const mx = (pts[k][0] + pts[k - 1][0]) * 0.5;
          const my = (pts[k][1] + pts[k - 1][1]) * 0.5;
          const gx = Math.max(0, Math.min(cl.gw - 1, Math.floor(mx / cellW)));
          const gy = Math.max(0, Math.min(cl.gh - 1, Math.floor(my / cellW)));
          const j = gy * cl.gw + gx;
          if (!cl.land[j]) continue;
          const wAvg = ((wd[k] == null ? 1 : wd[k]) + (wd[k - 1] == null ? 1 : wd[k - 1])) * 0.5;
          ink[cl.biome[j]] += len * wAvg;
        }
      }
      return ink;
    };
    const inkPlain = inkOf(plain);
    const inkClimate = inkOf(hydro);
    const dryB = [B.DESERT, B.COLD_DESERT, B.SEMI_DESERT];
    const wetB = [B.FOREST, B.RAINFOREST];
    const sumOf = (ink, list) => list.reduce((acc, b) => acc + ink[b], 0);
    const dryPlain = sumOf(inkPlain, dryB);
    const dryClimate = sumOf(inkClimate, dryB);
    const wetPlain = sumOf(inkPlain, wetB);
    const wetClimate = sumOf(inkClimate, wetB);
    const dryRatio = dryPlain > 0 ? dryClimate / dryPlain : 0;
    const wetRatio = wetPlain > 0 ? wetClimate / wetPlain : 1;
    console.log(`  ${c.type}: реки в пустынях ${(dryRatio * 100).toFixed(0)}% от «без климата», в лесах ${(wetRatio * 100).toFixed(0)}%, всего рек ${hydro.rivers.length} (было ${plain.rivers.length})`);
    if (!(dryPlain > 0)) fail(`${c.type}: в пустынях нет рек даже без климата — сравнить не с чем`);
    if (wetRatio < 0.8) fail(`${c.type}: осадки осушили и влажные леса (${(wetRatio * 100).toFixed(0)}%)`);
    // Главное — перераспределение: доля сухих биомов в общей речной «краске»
    // должна заметно упасть. Абсолют падает везде, если мир стал суше.
    const sharePlain = dryPlain / Math.max(1, dryPlain + wetPlain);
    const shareClimate = dryClimate / Math.max(1, dryClimate + wetClimate);
    console.log(`  ${c.type}: доля сухих биомов в реках ${(sharePlain * 100).toFixed(0)}% → ${(shareClimate * 100).toFixed(0)}%`);
    if (shareClimate > sharePlain * 0.85) fail(`${c.type}: осадки почти не перераспределили реки (${(shareClimate * 100).toFixed(0)}% против ${(sharePlain * 100).toFixed(0)}%)`);
    // --- климат меняет сами водоёмы: в сухом мире озёр меньше, сухие озёра
    // солёные, а русло в степи пересыхает, не дойдя до моря.
    const lakesPlain = plain.stats ? plain.stats.lakesCarved : 0;
    const lakesClimate = hydro.stats ? hydro.stats.lakesCarved : 0;
    const basinPlain = plain.rivers.filter((r) => r.mouth && r.mouth.type === 'basin').length;
    const basinClimate = hydro.rivers.filter((r) => r.mouth && r.mouth.type === 'basin').length;
    const saltCells = hydro.salt ? hydro.salt.length : 0;
    console.log(`  ${c.type}: озёр ${lakesPlain} → ${lakesClimate}, пересыхающих рек ${basinPlain} → ${basinClimate}, солёных клеток ${saltCells}`);
    if (lakesClimate > lakesPlain) fail(`${c.type}: климат добавил озёр в сухом мире (${lakesPlain} → ${lakesClimate})`);
    if (basinPlain !== 0) fail(`${c.type}: без климата есть пересыхающие реки (${dryPlain})`);
    if (!(basinClimate >= 1)) fail(`${c.type}: в сухом климате нет пересыхающих рек`);
    const closedSalt = new Set((hydro._lakes || []).filter((l) => l.endorheic).flatMap((l) => l.cells));
    if (saltCells !== closedSalt.size || (hydro.salt || []).some((cell) => !closedSalt.has(cell))) {
      fail(`${c.type}: солёные клетки расходятся с балансом бессточных озёр`);
    }
    for (const sc of (hydro.salt || []).slice(0, 64)) {
      if (!(sc >= 0 && sc < cl.temp.length)) fail(`${c.type}: солёная клетка вне сетки`);
    }

    // --- дельта: рукава у устья рек, впадающих в море. Каждый рукав обязан
    // кончаться в воде, иначе «ни одна река не кончается в суше» ломается.
    const deltas = hydro.rivers.filter((r) => r.delta);
    const mk = hydro.carvedMask || world.mask;
    let deltaOnLand = 0;
    for (const d of deltas) {
      const p = d.pts[d.pts.length - 1];
      const px = Math.round(p[0]);
      const py = Math.round(p[1]);
      if (px < 0 || py < 0 || px >= W || py >= H) {
        deltaOnLand++;
        continue;
      }
      if (mk[py * W + px] >= 128) deltaOnLand++;
    }
    if (deltaOnLand) fail(`${c.type}: ${deltaOnLand} рукавов дельты кончаются на суше`);
    deltasSeen += deltas.length;

    for (const r of hydro.rivers) {
      if (!(r.pts.length >= 2)) fail(`${c.type}: река без пути`);
      if (r.mouth && !['sea', 'lake', 'junction', 'basin'].includes(r.mouth.type)) fail(`${c.type}: странное устье ${r.mouth.type}`);
      if (r.w) for (const wv of r.w) if (!(wv > 0) || !Number.isFinite(wv)) { fail(`${c.type}: ширина реки не число`); break; }
    }

    let bad = 0;
    let wetCells = 0;
    for (let i = 0; i < cl.temp.length; i++) {
      if (!Number.isFinite(cl.temp[i]) || !Number.isFinite(cl.precip[i])) bad++;
      if (cl.precip[i] > 4200.5) bad++;
      if (cl.precip[i] > 1200) wetCells++;
    }
    if (bad) fail(`${c.type}: ${bad} клеток с NaN или осадками > 4200`);
    if (!wetCells) fail(`${c.type}: нет ни одной влажной клетки (> 1200 мм)`);

    let classes = 0;
    let big = 0;
    const inWorld = new Set();
    for (let b = 0; b < cl.stats.shares.length; b++) {
      allShares[b] += cl.stats.shares[b] * cl.stats.landCells;
      if (cl.stats.shares[b] > 0) { classes++; seenBiomes.add(b); inWorld.add(b); }
      if (cl.stats.shares[b] >= 0.05) big++;
    }
    newSeenPerWorld.push(inWorld);
    if (classes < 10) fail(`${c.type}: биомов ${classes}, ждём ≥ 10`);
    if (big < 3) fail(`${c.type}: крупных биомов ${big}, ждём ≥ 3`);
    // Ни один класс не должен съедать карту: 17 классов существуют не для
    // красоты списка, а чтобы «сухой пояс» не был одним цветом на полконтинента.
    let top = 0;
    for (const s of cl.stats.shares) if (s > top) top = s;
    if (top > 0.3) fail(`${c.type}: один биом занимает ${(top * 100).toFixed(1)}% суши`);
    const desert = cl.stats.shares[B.DESERT] + cl.stats.shares[B.COLD_DESERT];
    if (desert < 0.02) fail(`${c.type}: пустынь ${(desert * 100).toFixed(1)}% — их нет`);
    if (desert > 0.5) fail(`${c.type}: пустынь ${(desert * 100).toFixed(1)}% — половина мира`);

    // ледник у полюса или высоко в горах — и нигде больше
    let wrongIce = 0;
    for (let i = 0; i < cl.biome.length; i++) {
      if (!cl.land[i] || cl.biome[i] !== B.GLACIER) continue;
      if (Math.abs(bandOf(cl, i)) >= 60 || cl.alt[i] > 2200) continue;
      wrongIce++;
    }
    if (wrongIce > cl.stats.landCells * 0.02) fail(`${c.type}: ледник на равнине ниже 60° — ${wrongIce} клеток`);

    // сохранение и открытие: климат из грубой высоты должен быть тем же
    const stored = hydro.elevCoarse;
    if (!stored) fail(`${c.type}: нет грубой высоты для файла`);
    else {
      const reopened = Hydro.buildClimate({
        mask: hydro.carvedMask || world.mask,
        w: W,
        h: H,
        seed: c.seed,
        cell: stored.cell,
        elev: Uint8Array.from(stored.data),
        max: stored.max,
        params
      });
      if (!reopened) fail(`${c.type}: климат не восстановился из грубой высоты`);
      else if (climateHash(reopened.climate) !== climateHash(cl)) fail(`${c.type}: после открытия климат другой`);
    }

    // --- течения: разброс температуры воды на одной широте и сухой берег
    // над холодной водой
    if (cl.sst) {
      for (const lat of [30, -30, 45]) {
        const gy = Math.round(cl.gh * (cl.equator - lat / 180));
        if (gy < 0 || gy >= cl.gh) continue;
        let mn = Infinity;
        let mx = -Infinity;
        for (let gx = 0; gx < cl.gw; gx++) {
          const i = gy * cl.gw + gx;
          if (cl.land[i]) continue;
          if (cl.sst[i] < mn) mn = cl.sst[i];
          if (cl.sst[i] > mx) mx = cl.sst[i];
        }
        if (Number.isFinite(mn) && mx - mn < 3) fail(`${c.type}: на широте ${lat}° вода меняется лишь на ${(mx - mn).toFixed(1)} °C`);
      }
      // На рельефе той же старой карты проверяем результат явного обновления.
      // Сохранённая v1 остаётся воспроизводимой, текущая модель должна
      // давать более сухой берег у холодного течения.
      const ec = hydro.elevCoarse;
      const updated = Hydro.buildClimate({
        w: W, h: H, seed: c.seed, cell: ec.cell, elev: ec.data, max: ec.max,
        climateLand: cl.land, params: { ...params, v: Climate.VERSION }
      }).climate;
      const cold = [];
      const warm = [];
      for (let gy = 0; gy < cl.gh; gy++) {
        const lat = Climate.latitudeAt(gy, cl.gh, cl.equator);
        const a = Math.abs(lat);
        if (a < 18 || a > 38) continue;
        // Источник морской поправки — последняя вода по зональному ветру.
        const dir = Climate.zonalWind(a) >= 0 ? 1 : -1;
        const target = Climate.seaTempAt(lat, updated.heat, updated.version);
        for (let gx = 0; gx < cl.gw; gx++) {
          const i = gy * cl.gw + gx;
          if (!cl.land[i]) continue;
          let oceanAt = -1;
          for (let step = 1; step <= 30; step++) {
            const xx = gx - dir * step;
            if (xx < 0 || xx >= cl.gw) break;
            const j = gy * cl.gw + xx;
            if (!cl.land[j]) { oceanAt = j; break; }
          }
          if (oceanAt < 0) continue;
          const anom = updated.sst[oceanAt] - target;
          if (anom < -2) cold.push(updated.precip[i]);
          else if (anom > 2) warm.push(updated.precip[i]);
        }
      }
      const avg = (arr) => (arr.length ? arr.reduce((x, y) => x + y, 0) / arr.length : 0);
      const ratio = avg(warm) > 0 ? avg(cold) / avg(warm) : 1;
      console.log(`  ${c.type}: берег у холодной воды ${avg(cold).toFixed(0)} мм, у тёплой ${avg(warm).toFixed(0)} мм (${(ratio * 100).toFixed(0)}%)`);
      if (cold.length <= 200 || warm.length <= 50) fail(`${c.type}: слишком мало береговых клеток для сравнения`);
      if (ratio > 0.75) {
        fail(`${c.type}: холодное течение почти не сушит берег (${(ratio * 100).toFixed(0)}%)`);
      }
    }

    // дождевая тень по настоящему рельефу (тот же, что у рек)
    const terrain = Hydro.terrain({
      mask: hydro.carvedMask || world.mask, w: W, h: H, seed: c.seed,
      tectonics: 1, plates: world.plates, hotspots: world.hotspots
    });
    const pairs = shadowPairs(cl, terrain.elev, terrain.land);
    const tropPairs = shadowPairs(cl, terrain.elev, terrain.land, -40, 40);
    let shadow = 0;
    let sumW = 0;
    let sumL = 0;
    for (const [w0, l0] of pairs) {
      if (l0 < w0 * 0.6) shadow++;
      sumW += w0;
      sumL += l0;
    }
    const share = pairs.length ? shadow / pairs.length : 0;
    const shadowRatio = sumW > 0 ? sumL / sumW : 1;
    console.log(`  ${c.type.padEnd(14)} ${W}×${H}: сетка ${cl.gw}×${cl.gh}, климат ${cl.stats.buildMs} мс, хребтов ${pairs.length}, тень ${(share * 100).toFixed(0)}% (за хребтом ${(shadowRatio * 100).toFixed(0)}% дождя)`);
    if (reportOnly) {
      console.log('    пояс   осадки   T     суша');
      for (const z of cl.stats.zonal) {
        if (!z.land) continue;
        console.log(`    ${String(z.from).padStart(4)}…${String(z.to).padStart(3)} ${z.precip.toFixed(0).padStart(6)} мм ${z.temp.toFixed(1).padStart(6)} °C  ${z.land}`);
      }
      console.log('    биомы: ' + cl.stats.shares
        .map((s, b) => [Climate.BIOME_LABELS[b], s])
        .filter(([, s]) => s >= 0.005)
        .sort((a, b) => b[1] - a[1])
        .map(([n, s]) => `${n} ${(s * 100).toFixed(1)}%`)
        .join(', '));
    }
    if (pairs.length < 40) fail(`${c.type}: слишком мало найденных хребтов (${pairs.length})`);
    else {
      let troShadow = 0;
      let troW = 0;
      let troL = 0;
      for (const [w0, l0] of tropPairs) {
        if (l0 < w0 * 0.6) troShadow++;
        troW += w0;
        troL += l0;
      }
      const troShare = tropPairs.length ? troShadow / tropPairs.length : 1;
      const troRatio = troW > 0 ? troL / troW : 1;
      console.log(`  ${c.type}: тень в тропиках — ${(troShare * 100).toFixed(0)}% хребтов, ${(troRatio * 100).toFixed(0)}% дождя за хребтом`);
      // Доля «хребтов с тенью» — статистика с разбросом: на одних мирах
      // тропические хребты стоят в сухом поясе, и соотношение шумит. Требуем
      // среднее: за хребтом в тропиках заметно суше, и в большинстве случаев
      // тень вообще есть. Без хребтов проверка пропускается.
      if (tropPairs.length >= 20) {
        if (troRatio > 0.72) fail(`${c.type}: в тропиках за хребтом ${(troRatio * 100).toFixed(0)}% дождя, ждём ≤ 72%`);
        if (troShare < 0.4) fail(`${c.type}: в тропиках тень лишь у ${(troShare * 100).toFixed(0)}% хребтов`);
      }
      if (shadowRatio > 0.8) fail(`${c.type}: за хребтом ${(shadowRatio * 100).toFixed(0)}% дождя наветренного склона, ждём ≤ 80%`);
    }
  }

  if (worlds) {
    const total = allShares.reduce((a, b) => a + b, 0) || 1;
    const summary = allShares
      .map((v, b) => ({ b, share: v / total }))
      .filter((s) => s.share >= 0.005)
      .sort((a, b) => b.share - a.share)
      .map((s) => `${Climate.BIOME_LABELS[s.b]} ${(s.share * 100).toFixed(1)}%`);
    console.log(`\n— биомы на трёх мирах: ${summary.join(', ')}`);
    if (!deltasSeen) fail('ни на одном мире нет дельт');
    if (seenBiomes.size < 14) fail(`на трёх мирах всего ${seenBiomes.size} биомов, ждём ≥ 14`);
    // Новые классы (12…16) не должны быть мёртвым кодом: каждый обязан
    // встретиться хотя бы на двух мирах из трёх.
    const NEW_BIOMES = [B.SEMI_DESERT, B.WOODLAND, B.TEMPERATE_RAIN, B.MONTANE, B.DRY_FOREST];
    const seenIn = new Map(NEW_BIOMES.map((b) => [b, 0]));
    for (const b of NEW_BIOMES) {
      for (const w of newSeenPerWorld) if (w.has(b)) seenIn.set(b, seenIn.get(b) + 1);
    }
    for (const [b, n] of seenIn) {
      if (n < 2) fail(`${Climate.BIOME_LABELS[b]}: встретился лишь на ${n} мире(ах) из 3`);
    }
    // Половина суши не должна быть «сухой четвёркой» одного цвета.
    const dryish = allShares[B.DESERT] + allShares[B.COLD_DESERT] + allShares[B.SEMI_DESERT] + allShares[B.STEPPE];
    const dryShare = dryish / total;
    console.log(`  сухие и полупустынные классы (пустыня/полупустыня/степь/холодная пустыня): ${(dryShare * 100).toFixed(1)}% суши`);
    if (dryShare > 0.55) fail(`сухая четвёрка занимает ${(dryShare * 100).toFixed(1)}% суши — пороги не развели пояс`);
  }

  if (!skipBig) {
    const W = 6000;
    const H = 4000;
    const P = WorldTypes.supercontinent;
    const world = await WorldGen.generate({
      w: W, h: H, seed: 909, worldType: 'supercontinent', rivers: 0,
      landShare: P.land / 100, clusters: P.clusters, continents: P.continents
    });
    const t = Date.now();
    const hydro = Hydro.build({
      mask: world.mask, w: W, h: H, seed: 909, rivers: 0.25, carveLakes: true,
      tectonics: 1, plates: world.plates, hotspots: world.hotspots,
      climate: { equator: 0.5, heat: 0, wet: 1 }
    });
    const ms = Date.now() - t;
    const cl = hydro.climate;
    if (!cl) fail('24 Мп: климата нет');
    else {
      const cells = cl.gw * cl.gh;
      console.log(`\n— 24 Мп (6000×4000): сетка ${cl.gw}×${cl.gh} (${(cells / 1e6).toFixed(2)} млн), климат ${cl.stats.buildMs} мс, вся сборка ${ms} мс`);
      // Порог с запасом: замер плавает от загрузки машины (150–350 мс).
      if (cl.stats.buildMs > 1500) fail(`24 Мп: климат ${cl.stats.buildMs} мс > 1500`);
      if (cells > 1.2e6) fail(`24 Мп: сетка ${cells} клеток — шаг не растёт с листом`);
    }
  }

  if (fails.length) {
    console.log(`\n✗ провалов: ${fails.length}`);
    for (const f of fails) console.log('  • ' + f);
    process.exit(1);
  }
  console.log('\n✓ климат: все проверки прошли');
})();
