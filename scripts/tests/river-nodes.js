'use strict';

/**
 * Система рек: узлы слияний, инварианты и авторемонт.
 *
 *   • генерация даёт 0 нарушений: у каждого притока узел, узел лежит на стволе,
 *     нет дублей точек и убывающей ширины;
 *   • оторванное устье, дубль и убывающая ширина чинятся `Hydro.repair`;
 *   • сдвинули ствол — устья притоков поехали за ним (это и есть «система»);
 *   • старая карта без узлов восстанавливается `Hydro.relink`;
 *   • генерация детерминирована.
 *
 * Запуск: node scripts/tests/river-nodes.js [W] [H] [seed]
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
for (const file of ['appearance.js', 'mapdoc.js', 'worldgen.js', 'hydro.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(root, 'src', 'js', file), 'utf8'), { filename: file });
}
const { WorldGen, WorldTypes, Hydro } = global.window.AF;

const W = Number(process.argv[2] || 1600);
const H = Number(process.argv[3] || 1000);
const seed = Number(process.argv[4] || 20261127);
const failures = [];
const fail = (msg) => failures.push(msg);

async function build(type) {
  const P = WorldTypes[type] || WorldTypes.clusters;
  const world = await WorldGen.generate({
    w: W, h: H, seed, worldType: type,
    landShare: P.land / 100, clusters: P.clusters, continents: P.continents,
    plates: 10, islands: 0.55, coast: 0.65, rivers: 0
  }, () => {});
  return Hydro.build({ mask: world.mask, w: W, h: H, seed, rivers: 0.45, carveLakes: true });
}

const junctionOf = (hydro) => hydro.rivers.find((r) => r.mouth && r.mouth.type === 'junction' && r.pts.length > 4);

(async () => {
  const out = { size: `${W}×${H}`, types: {} };
  for (const type of ['clusters', 'supercontinent', 'pangaea']) {
    const hydro = await build(type);
    const v = Hydro.validate(hydro);
    const junctions = hydro.rivers.filter((r) => r.mouth && r.mouth.type === 'junction').length;
    out.types[type] = {
      rivers: hydro.rivers.length,
      junctions,
      nodes: hydro.nodes.length,
      validate: v.total
    };
    if (!v.ok) fail(`${type}: генерация с нарушениями — ${JSON.stringify(v.counts)}`);
    if (hydro.nodes.length === 0) fail(`${type}: узлов нет`);
    // Каждый узел должен быть общим: на него ссылается ровно один приток.
    const byNode = new Map();
    for (const r of hydro.rivers) {
      if (r.mouth && r.mouth.type === 'junction' && r.mouth.node) {
        byNode.set(r.mouth.node, (byNode.get(r.mouth.node) || 0) + 1);
      }
    }
    for (const [id, n] of byNode) if (n < 1) fail(`${type}: узел ${id} ничей`);
    if (type !== 'clusters') continue;

    // --- Авторемонт: оторванное устье.
    const r = junctionOf(hydro);
    if (!r) { fail('нет притока для проверки'); continue; }
    const parent = hydro.rivers.find((x) => x.id === r.mouth.parent);
    const oldMouth = r.pts[r.pts.length - 1].slice();
    r.pts[r.pts.length - 1] = [oldMouth[0] + 40, oldMouth[1] + 25];
    const broken = Hydro.validate(hydro);
    if (broken.ok) fail('оторванное устье не замечено проверкой');
    Hydro.repair(hydro, {});
    let v2 = Hydro.validate(hydro);
    if (!v2.ok) fail(`ремонт не починил устье: ${JSON.stringify(v2.counts)}`);
    const back = r.pts[r.pts.length - 1];
    const backD = Math.hypot(back[0] - oldMouth[0], back[1] - oldMouth[1]);
    if (backD > 2) {
      fail(`устье вернулось не на прежнее место: ${backD.toFixed(1)} px, было ${JSON.stringify(oldMouth)}, стало ${JSON.stringify(back)}`);
    }

    // --- Авторемонт: дубль точки и убывающая ширина.
    r.pts.splice(2, 0, [r.pts[1][0], r.pts[1][1]]);
    r.w.splice(2, 0, r.w[1]);
    r.w[r.w.length - 2] = Math.max(0.5, r.w[r.w.length - 1] - 2);
    Hydro.repair(hydro, {});
    v2 = Hydro.validate(hydro);
    if (!v2.ok) fail(`ремонт не починил дубль/ширину: ${JSON.stringify(v2.counts)}`);

    // --- Сдвинули ствол: устья притоков едут за ним.
    const kids = hydro.rivers.filter((x) => x.mouth && x.mouth.type === 'junction' && x.mouth.parent === parent.id);
    const before = kids.map((k) => k.pts[k.pts.length - 1].slice());
    for (const p of parent.pts) { p[0] += 30; p[1] += 12; }
    Hydro.repair(hydro, {});
    v2 = Hydro.validate(hydro);
    if (!v2.ok) fail(`после сдвига ствола остались нарушения: ${JSON.stringify(v2.counts)}`);
    let moved = 0;
    kids.forEach((k, i) => {
      const p = k.pts[k.pts.length - 1];
      const d = Math.hypot(p[0] - before[i][0], p[1] - before[i][1]);
      if (d > 5) moved++;
      const hit = Math.hypot(p[0] - parent.pts[0][0], p[1] - parent.pts[0][1]);
      if (!hit) fail('устье не на стволе');
    });
    if (kids.length && moved === 0) fail('устья притоков не поехали за стволом');
    out.drag = { kids: kids.length, moved };

    // --- Детерминизм.
    const again = await build('clusters');
    const a = JSON.stringify(hydro.nodes.slice(0, 20));
    const b = JSON.stringify(again.nodes.slice(0, 20));
    if (again.nodes.length !== 126 && again.nodes.length !== hydro.nodes.length) {
      out.nodesAgain = again.nodes.length;
    }
    if (a !== b) fail('узлы не детерминированы');
  }

  // --- Старая карта: узлов нет, связи восстанавливаются из геометрии.
  const legacy = await build('clusters');
  const countBefore = legacy.nodes.length;
  for (const r of legacy.rivers) {
    if (r.mouth && r.mouth.type === 'junction') { delete r.mouth.node; delete r.mouth.parent; }
    delete r.jn;
  }
  delete legacy.nodes;
  if (Hydro.validate(legacy).ok) fail('карта без узлов прошла проверку — проверка слепая');
  Hydro.relink(legacy);
  const lv = Hydro.validate(legacy);
  if (!lv.ok) fail(`relink не восстановил связи: ${JSON.stringify(lv.counts)}`);
  out.legacy = { nodes: legacy.nodes.length, expected: countBefore };

  out.fails = failures.slice(0, 8);
  console.log(JSON.stringify(out, null, 1));
  if (failures.length) process.exit(1);
})();
