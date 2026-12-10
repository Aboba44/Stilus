'use strict';

// Контрольный материк, его берег и плиты одинаковы для обеих версий рельефа.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
global.window = {};
for (const file of ['mapdoc', 'worldgen', 'tectonics', 'climate', 'hydro']) require('../../src/js/' + file + '.js');
const { Hydro, Tectonics } = window.AF;
const w = 720, h = 480, seed = 457;
function fixture(converge = false, strait = false) {
  const mask = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const shore = ((x - 350) / 320) ** 2 + ((y - 240) / 206) ** 2;
    if (shore < 1 && !(strait && Math.abs(x - 360) < 30)) mask[y * w + x] = 255;
  }
  const sign = converge ? 1 : -1;
  const plates = [{ x: 170, y: 240, vx: sign, vy: 0, c: 1 }, { x: 550, y: 240, vx: -sign, vy: 0, c: 1 }];
  return { w, h, seed, plates, mask, tectonics: 1, cell: 2, rivers: 0.75, carveLakes: true };
}
function digest(data) {
  return crypto.createHash('sha256').update(data).digest('hex').slice(0, 16);
}
function snapshot(opts) {
  const terrain = Hydro.terrain(opts), hydro = Hydro.build(opts);
  return { mask: digest(opts.mask), elev: digest(Buffer.from(terrain.elev.buffer)), rivers: digest(JSON.stringify(hydro.rivers)) };
}
if (require.main === module) {
  const controls = [
    [fixture(), 'e3c7dd88e58f0451', '75662d5b646e6cf1', 'da0417fc83819275'],
    [fixture(true), 'e3c7dd88e58f0451', 'ea608f71f0fafdad', 'e1f60844ad237fe5'],
    [fixture(false, true), 'ec6e9e79876d09e2', '88d025905486d84a', '1ec899411ae393e3']
  ];
  for (const [opts, mask, elev, rivers] of controls) {
    assert.deepEqual(snapshot({ ...opts, tectonicVersion: 2 }), { mask, elev, rivers });
  }
  const base = fixture();
  assert.deepEqual(snapshot({ ...base, tectonics: 0, tectonicVersion: 3 }), snapshot({ ...base, tectonics: 0, tectonicVersion: 2 }));
  for (const version of [1, 2]) assert.equal(Tectonics.build({ ...base, tectonicVersion: version }).riftDepth, null);
  for (const plates of [fixture(true).plates, base.plates.map(p => ({ ...p, c: 0 })),
    base.plates.map(p => ({ ...p, vx: 0, vy: 0 }))]) {
    assert.equal(Tectonics.build({ ...base, plates }).riftDepth, null);
  }
  const strait = fixture(false, true);
  const wetField = Tectonics.build(strait);
  for (let i = 0; i < wetField.riftDepth.length; i++) {
    const x = (i % wetField.gw) * 2 + 1, y = Math.floor(i / wetField.gw) * 2 + 1;
    if (!strait.mask[y * w + x]) assert.equal(wetField.riftDepth[i], 0);
  }
  for (const testSeed of [457, 771, 4242]) {
    const opts = { ...base, seed: testSeed, climate: {}, tectonicVersion: 3 };
    const t = Hydro.terrain(opts), hydro = Hydro.build(opts), field = t.tectonics.riftDepth;
    assert.deepEqual(field, hydro.tectonics.riftDepth);
    assert.equal(hydro.stats.lakesCarved, 0);
    assert.deepEqual(hydro.carvedMask || opts.mask, base.mask);
    const fieldAt = ([x, y]) => field[Math.floor(y / t.cell) * t.gw + Math.floor(x / t.cell)];
    for (const y of [80, 150, 240, 320, 394]) {
      const row = Math.floor(y / t.cell) * t.gw;
      let floor = row;
      for (let x = 0; x < t.gw; x++) if (field[row + x] > field[floor]) floor = row + x;
      assert(t.elev[floor] + 0.06 < Math.min(t.elev[floor - 14], t.elev[floor + 14]), 'Борта долины');
    }
    const channel = hydro.rivers.find(r => r.mouth.type === 'sea' && r.pts.filter(p => fieldAt(p) > 0.15).length > 50 &&
      hydro.rivers.some(tributary => tributary.mouth.parent === r.id));
    assert(channel, 'Река с притоком и выходом из рифта в море');
    assert.deepEqual(t.elev, hydro._elev, 'Редактор и генерация используют разные высоты');
  }
  // Соседние плиты ограничивают растяжение внутри материка. Котловина
  // питается притоками, её границы определяет существующий расчёт озёр.
  const basin = fixture();
  basin.plates[0].x = 310; basin.plates[1].x = 410;
  basin.plates.push({ x: 360, y: 80, c: 0, vx: 0, vy: 0 }, { x: 360, y: 400, c: 0, vx: 0, vy: 0 });
  const modern = Hydro.build({ ...basin, tectonicVersion: 3, climate: {} });
  const old = Hydro.build({ ...basin, tectonicVersion: 2, climate: {} });
  assert.equal(old.stats.lakesCarved, 0);
  const lake = modern._lakes.find(l => l.closedByTerrain && l.cells.some(i => modern.tectonics.riftDepth[i] > 0.1));
  assert(lake && modern.rivers.some(r => r.mouth.type === 'lake' && r.mouth.id === lake.id));
  const largeLakesOnly = Hydro.build({ ...basin, tectonicVersion: 3, climate: {}, lakeMinShare: 0.02 });
  assert.equal(largeLakesOnly.stats.lakesCarved, 0, 'Рифтовое озеро должно учитывать порог площади');
  // На стыках с поясами рифт понижает основание, сохраняя ту же амплитуду поднятия.
  assert.deepEqual(old.tectonics.uplift, modern.tectonics.uplift);
  assert.deepEqual(old.tectonics.belts, modern.tectonics.belts);
  console.log('Рифты: версии 1–3, контрольные сечения и сток в море проверены. Замкнутое озеро:', lake.areaPx, 'пикселей площади.');
}

module.exports = { fixture };
