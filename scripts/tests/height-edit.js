'use strict';

/**
 * Кисть высоты: правит `hydro.elevCoarse` — ту высоту, из которой считается
 * климат. Проверки:
 *   • мазок меняет только клетки внутри радиуса и по маске, если включено
 *     «только суша»;
 *   • затухание к краю: центр меняется сильнее края;
 *   • клампится в 0…255 и не уходит за пределы;
 *   • подъём делает климат холоднее в этом месте (пересчёт из новых байт);
 *   • снимок байт возвращает всё побитово (на нём держится undo);
 *   • детерминизм.
 *
 * Запуск: node scripts/tests/height-edit.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..', '..');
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
for (const file of ['appearance.js', 'mapdoc.js', 'worldgen.js', 'tectonics.js', 'climate.js', 'hydro.js', 'mountains.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(root, 'src', 'js', file), 'utf8'), { filename: file });
}
const { MapDoc, PRESETS, WorldGen, WorldTypes, Hydro } = global.window.AF;

const fails = [];
const fail = (m) => fails.push(m);

(async () => {
  const W = 1600;
  const H = 1000;
  const seed = 20261204;
  const P = WorldTypes.supercontinent;
  const world = await WorldGen.generate({
    w: W, h: H, seed, worldType: 'supercontinent',
    landShare: P.land / 100, clusters: P.clusters, continents: P.continents, rivers: 0
  });
  const hydro = Hydro.build({
    mask: world.mask, w: W, h: H, seed, rivers: 0.45, carveLakes: true,
    tectonics: 1, plates: world.plates, hotspots: world.hotspots,
    climate: { equator: 0.5, heat: 0, wet: 1 }
  });
  const doc = new MapDoc(W, H, PRESETS[0]);
  doc.seed = seed;
  doc.applyWorld(world);
  if (hydro.carvedMask) doc.mask = hydro.carvedMask;
  doc.setHydro(hydro);
  doc.setClimate(hydro.climate);
  doc.rebuildSdfAll();

  const ec = doc.hydro.elevCoarse;
  if (!ec || !ec.data) {
    fail('нет грубой высоты');
    return report();
  }
  const cell = ec.cell;
  const gw = ec.gw;
  const gh = ec.gh;

  // --- точка в глубине суши: 3×3 клетки вокруг — суша
  let landX = -1;
  let landY = -1;
  for (let gy = 5; gy < gh - 5 && landX < 0; gy += 3) {
    for (let gx = 5; gx < gw - 5; gx += 3) {
      let ok = true;
      for (let dy = -2; dy <= 2 && ok; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          if (doc.mask[Math.min(H - 1, (gy + dy) * cell) * W + Math.min(W - 1, (gx + dx) * cell)] <= 127) {
            ok = false;
            break;
          }
        }
      }
      if (ok) {
        landX = (gx + 0.5) * cell;
        landY = (gy + 0.5) * cell;
        break;
      }
    }
  }
  if (landX < 0) {
    fail('не нашлось точки в глубине суши');
    return report();
  }

  const snap = Uint8Array.from(ec.data);
  const idx = (x, y) => ((y / cell) | 0) * gw + ((x / cell) | 0);
  const R = 60;
  const AMOUNT = 12;

  // Низина: первый подъём проходит порог высот, с плавным краем.
  ec.data.fill(40);
  doc.stampHeight({ x: landX, y: landY, radius: R, amount: 4, softness: 0.6, landOnly: true, liftLowland: true });
  const centreLowland = ec.data[idx(landX, landY)];
  let edgeLowland = 40;
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
    const distance = Math.hypot((gx + 0.5) * cell - landX, (gy + 0.5) * cell - landY);
    if (distance > R * 0.7 && distance < R * 0.9) edgeLowland = Math.max(edgeLowland, ec.data[gy * gw + gx]);
  }
  if (centreLowland <= 56) fail('первый мазок не поднял низину выше порога');
  if (!(edgeLowland > 40 && edgeLowland < centreLowland)) fail('край подъёма низины не плавный');
  doc.stampHeight({ x: landX, y: landY, radius: R, amount: -4, softness: 0.6, landOnly: true, liftLowland: true });
  if (!(ec.data[idx(landX, landY)] < centreLowland)) fail('опускание низины не сработало');
  ec.data.set(snap);

  // ---------------------------------------------------- 1. подъём
  const rect = doc.stampHeight({ x: landX, y: landY, radius: R, amount: AMOUNT, softness: 0.6, landOnly: true });
  if (!rect) fail('мазок ничего не изменил');
  let centreDelta = 0;
  let edgeDelta = 0;
  let outsideChanged = 0;
  let changed = 0;
  for (let i = 0; i < ec.data.length; i++) {
    const d = ec.data[i] - snap[i];
    if (d) changed++;
  }
  centreDelta = ec.data[idx(landX, landY)] - snap[idx(landX, landY)];
  // Затухание считаем по фактически изменённым клеткам: у края круга часть
  // клеток может быть водой, и «точка на 0.5R» там ничего не докажет.
  let centreSum = 0;
  let centreN = 0;
  let farSum = 0;
  let farN = 0;
  for (let i = 0; i < ec.data.length; i++) {
    const delta = ec.data[i] - snap[i];
    if (!delta) continue;
    const gx = (i % gw + 0.5) * cell;
    const gy = (((i / gw) | 0) + 0.5) * cell;
    const d = Math.hypot(gx - landX, gy - landY);
    if (d > R + cell) outsideChanged++;
    if (d < R * 0.3) { centreSum += delta; centreN++; }
    else if (d > R * 0.7) { farSum += delta; farN++; }
  }
  const centreAvg = centreN ? centreSum / centreN : 0;
  const farAvg = farN ? farSum / farN : 0;
  console.log(`  подъём: изменено ${changed} клеток, центр +${centreAvg.toFixed(1)}, край +${farAvg.toFixed(1)}, снаружи ${outsideChanged}`);
  if (!(centreDelta > 0)) fail('центр не поднялся');
  if (!(centreAvg > farAvg)) fail(`затухание не работает: центр ${centreAvg.toFixed(1)}, край ${farAvg.toFixed(1)}`);
  if (outsideChanged) fail(`изменены клетки вне радиуса: ${outsideChanged}`);

  // ---------------------------------------------------- 2. опускание
  const before2 = Uint8Array.from(ec.data);
  doc.stampHeight({ x: landX, y: landY, radius: R, amount: -AMOUNT, softness: 0.6, landOnly: true });
  if (!(ec.data[idx(landX, landY)] < before2[idx(landX, landY)])) fail('опускание не сработало');

  // ---------------------------------------------------- 3. кламп
  doc.stampHeight({ x: landX, y: landY, radius: R, amount: 9999, softness: 0.6, landOnly: true });
  let maxV = 0;
  let minV = 255;
  for (let i = 0; i < ec.data.length; i++) {
    if (ec.data[i] > maxV) maxV = ec.data[i];
  }
  if (maxV !== 255) fail(`верхний кламп не 255: ${maxV}`);
  doc.stampHeight({ x: landX, y: landY, radius: R, amount: -9999, softness: 0.6, landOnly: true });
  for (let i = 0; i < ec.data.length; i++) {
    if (ec.data[i] < minV) minV = ec.data[i];
  }
  if (minV !== 0) fail(`нижний кламп не 0: ${minV}`);

  // ---------------------------------------------------- 4. только суша
  ec.data.set(snap);
  // точка в океане
  let seaX = -1;
  let seaY = -1;
  for (let gy = 3; gy < gh - 3 && seaX < 0; gy += 2) {
    for (let gx = 3; gx < gw - 3; gx += 2) {
      if (doc.mask[(gy * cell) * W + gx * cell] <= 127) {
        seaX = (gx + 0.5) * cell;
        seaY = (gy + 0.5) * cell;
        break;
      }
    }
  }
  if (seaX < 0) fail('не нашлось точки в океане');
  else {
    const beforeSea = Uint8Array.from(ec.data);
    doc.stampHeight({ x: seaX, y: seaY, radius: 40, amount: 20, softness: 0.5, landOnly: true });
    let seaChanged = 0;
    for (let i = 0; i < ec.data.length; i++) if (ec.data[i] !== beforeSea[i]) seaChanged++;
    console.log(`  «только суша»: в океане изменено ${seaChanged} клеток`);
    if (seaChanged) fail(`«только суша» всё равно подняла дно: ${seaChanged}`);
    const r2 = doc.stampHeight({ x: seaX, y: seaY, radius: 40, amount: 20, softness: 0.5, landOnly: false });
    if (!r2) fail('без «только суша» дно не поднялось');
  }

  // ---------------------------------------------------- 5. снимок = undo
  ec.data.set(snap);
  const test = Uint8Array.from(ec.data);
  doc.stampHeight({ x: landX, y: landY, radius: R, amount: 30, softness: 0.4, landOnly: true });
  ec.data.set(test);
  let same = true;
  for (let i = 0; i < ec.data.length; i++) if (ec.data[i] !== snap[i]) { same = false; break; }
  if (!same) fail('снимок байт не вернул исходные высоты');

  // ------------------------------------- 6. мгновенный пересчёт высот
  // Кисть должна показывать правку сразу: alt пересчитывается из байтов,
  // температура и осадки остаются старыми до кнопки.
  ec.data.set(snap);
  doc.refreshHeights();
  const altBefore = Float32Array.from(doc.climate.alt);
  const tempBefore = Float32Array.from(doc.climate.temp);
  const t0 = Date.now();
  doc.stampHeight({ x: landX, y: landY, radius: 90, amount: 80, softness: 0.5, landOnly: true });
  const okRefresh = doc.refreshHeights();
  const ms = Date.now() - t0;
  const altAfter = doc.climate.alt;
  const altGain = altAfter[idx(landX, landY)] - altBefore[idx(landX, landY)];
  let altFar = 0;
  for (let i = 0; i < altAfter.length; i++) {
    if (Math.abs(altAfter[i] - altBefore[i]) > 1) altFar++;
  }
  let tempDrift = 0;
  for (let i = 0; i < tempBefore.length; i++) if (doc.climate.temp[i] !== tempBefore[i]) tempDrift++;
  console.log(`  мгновенный пересчёт: высота +${altGain.toFixed(0)} м, тронуто ${altFar} клеток, ${ms} мс, T изменилась у ${tempDrift} клеток`);
  if (!okRefresh) fail('refreshHeights не сработал');
  if (!(altGain > 50)) fail(`высота не выросла сразу: +${altGain.toFixed(0)} м`);
  if (!(altFar > 20)) fail('пересчёт высот не затронул область мазка');
  if (tempDrift) fail('мгновенный пересчёт не должен трогать температуру');
  if (ms > 400) fail(`мгновенный пересчёт слишком долгий: ${ms} мс`);
  if (doc._contourField !== null) fail('кэш горизонталей не сброшен после правки высот');

  // ---------------------------------------------------- 7. климат от новой высоты
  const raised = Uint8Array.from(snap);
  doc.stampHeight({ x: landX, y: landY, radius: 120, amount: 60, softness: 0.5, landOnly: true });
  const edited = Uint8Array.from(ec.data);
  ec.data.set(raised);
  const cl0 = doc.climate;
  const reopened = Hydro.buildClimate({
    mask: doc.mask,
    w: W,
    h: H,
    seed,
    cell: ec.cell,
    elev: edited,
    max: ec.max,
    params: doc.world && doc.world.params ? doc.world.params.climate : null
  });
  if (!reopened) fail('климат из правленой высоты не посчитался');
  else {
    const a0 = cl0.alt[idx(landX, landY)];
    const a1 = reopened.climate.alt[idx(landX, landY)];
    console.log(`  высота в точке: ${a0.toFixed(0)} → ${a1.toFixed(0)} м, T ${cl0.temp[idx(landX, landY)].toFixed(1)} → ${reopened.climate.temp[idx(landX, landY)].toFixed(1)} °C`);
    if (!(a1 > a0 + 20)) fail(`пересчёт не поднял высоту: ${a0} → ${a1}`);
    if (!(reopened.climate.temp[idx(landX, landY)] < cl0.temp[idx(landX, landY)])) {
      fail('пересчёт не охладил точку');
    }
  }

  // ---------------------------------------------------- 7. детерминизм
  const c1 = Uint8Array.from(snap);
  const c2 = Uint8Array.from(snap);
  ec.data.set(c1);
  doc.stampHeight({ x: landX, y: landY, radius: R, amount: 17, softness: 0.7, landOnly: true });
  const r1 = Uint8Array.from(ec.data);
  ec.data.set(c2);
  doc.stampHeight({ x: landX, y: landY, radius: R, amount: 17, softness: 0.7, landOnly: true });
  const r2 = Uint8Array.from(ec.data);
  let det = true;
  for (let i = 0; i < r1.length; i++) if (r1[i] !== r2[i]) { det = false; break; }
  if (!det) fail('мазок недетерминирован');

  report();

  function report() {
    if (fails.length) {
      console.error('\nПРОВАЛ:');
      for (const f of fails) console.error('  • ' + f);
      process.exit(1);
    }
    console.log('\nOK: кисть высоты меняет только сушу по маске, затухает к краю, клампится и пересчитывает климат.');
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
