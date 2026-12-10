'use strict';

// Панель леса. Все изменения документа проходят через историю app.js.
(() => {
  window.AF.createForestEditor = bridge => {
    const F = window.AF.Forests, $ = id => document.getElementById(id), T = bridge.t;
    let doc = null, draft = null, selected = null, drawing = false, species = [];
    function reset() {
      doc = bridge.doc(); draft = null; selected = null; drawing = false;
      sync();
    }
    function checkDoc() { if (doc !== bridge.doc()) reset(); }
    function values() {
      return { density: +$('forest-density').value, treeSize: +$('forest-size').value,
        seed: Number($('forest-seed').value) >>> 0, species: species.map(s => ({ ...s })) };
    }
    function sync() {
      $('forest-density-value').textContent = $('forest-density').value + '%';
      $('forest-size-value').textContent = $('forest-size').value + ' px';
      const list = $('forest-species'); list.replaceChildren();
      for (const s of species) {
        const button = document.createElement('button'); button.className = 'btn';
        button.type = 'button'; button.textContent = s.rel.split('/').pop() + ' ×';
        button.title = T('Убрать вид дерева');
        button.onclick = () => { species = species.filter(v => v.rel !== s.rel); update(); };
        list.appendChild(button);
      }
      $('forest-help').textContent = !species.length ? T('Выберите деревья в библиотеке ниже.') :
        drawing ? T('Обведите лес и отпустите кнопку мыши.') :
          draft?.polygon.length >= 6 ? T('Проверьте лес и нажмите «Применить лес».') :
            bridge.method?.() === 'brush' ? T('Зажмите ЛКМ и рисуйте кистью · [ ] — размер · Esc — отмена') : T('Обведите участок или щёлкните по существующему лесу.');
      $('forest-apply').disabled = drawing || !draft || draft.polygon.length < 6 || !species.length;
      $('forest-delete').disabled = !selected;
    }
    function update() {
      if (draft) Object.assign(draft, values());
      sync(); bridge.draw();
    }
    function cancel() { draft = null; selected = null; drawing = false; sync(); bridge.draw(); }
    function addAsset(asset) {
      checkDoc();
      if (!species.some(s => s.rel === asset.rel) && species.length < 16) {
        species.push({ rel: asset.rel, w: asset.w || asset.img?.width || 256, h: asset.h || asset.img?.height || 256 });
      }
      update();
    }
    function open(forest) {
      checkDoc(); selected = forest.id; draft = F.read(forest); species = draft.species.map(s => ({ ...s }));
      $('forest-density').value = draft.density; $('forest-size').value = draft.treeSize;
      $('forest-seed').value = draft.seed; sync(); bridge.draw();
    }
    function hit(world) {
      return (bridge.doc()?.forests || []).findLast(f => bridge.editable(f.layer) && F.contains(f.polygon, world.x, world.y));
    }
    function point(world) {
      const region = bridge.region();
      return { x: Math.max(region?.x0 || 0, Math.min(region?.x1 ?? doc.w, world.x)),
        y: Math.max(region?.y0 || 0, Math.min(region?.y1 ?? doc.h, world.y)) };
    }
    function down(world) {
      checkDoc();
      if (!doc) return;
      const existing = hit(world);
      if (!draft && existing) { open(existing); return; }
      if (!species.length) { sync(); return; }
      const layer = bridge.newLayer();
      if (!layer) return;
      const p = point(world);
      selected = null; drawing = true;
      draft = { id: crypto.randomUUID(), version: 1, name: T('Лес'), layer: layer.id,
        polygon: [p.x, p.y], ...values() };
      sync(); bridge.draw();
    }
    function beginShape(world) {
      checkDoc();
      const existing = hit(world);
      if (!draft && existing) { open(existing); return false; }
      if (!doc || !species.length) { sync(); return false; }
      const layer = bridge.newLayer();
      if (!layer) return false;
      selected = null;
      draft = { id: crypto.randomUUID(), version: 1, name: T('Лес'), layer: layer.id,
        polygon: [], ...values() };
      sync(); return true;
    }
    function finishShape(points) {
      if (!draft) return;
      draft.polygon = points.flat();
      if (!F.read(draft)) draft = null;
      sync(); bridge.draw();
    }
    function move(world) {
      if (!drawing) return false;
      const p = point(world), pts = draft.polygon;
      if (Math.hypot(p.x - pts[pts.length - 2], p.y - pts[pts.length - 1]) >= Math.max(2, 4 / bridge.zoom()) && pts.length < 4096) {
        pts.push(p.x, p.y); bridge.draw();
      }
      return true;
    }
    function up(world) {
      if (!drawing) return false;
      move(world); drawing = false;
      if (!F.read(draft)) draft = null;
      sync(); bridge.draw(); return true;
    }
    function apply() {
      if (!doc || !draft || !bridge.editable(draft.layer)) return;
      const forest = F.read({ ...draft, ...values() });
      if (!forest) return;
      if ((doc.forests || []).length >= 500 && !selected) return;
      const index = (doc.forests || []).findIndex(f => f.id === selected);
      const before = index >= 0 ? doc.forests[index] : null;
      bridge.commit({ type: 'forest', index: index < 0 ? (doc.forests || []).length : index, before, after: forest });
      cancel();
    }
    $('forest-apply').onclick = apply;
    $('forest-new').onclick = cancel;
    $('forest-delete').onclick = () => {
      const index = (doc?.forests || []).findIndex(f => f.id === selected);
      if (index >= 0 && bridge.editable(doc.forests[index].layer)) {
        bridge.commit({ type: 'forest', index, before: doc.forests[index], after: null }); cancel();
      }
    };
    for (const id of ['forest-density', 'forest-size', 'forest-seed']) $(id).addEventListener('input', update);
    $('forest-seed-roll').onclick = () => { $('forest-seed').value = crypto.getRandomValues(new Uint32Array(1))[0]; update(); };
    const image = rel => bridge.image(rel);
    function drawLayer(ctx, rect, layer, zoom, visibility, hiddenGroups, preview = true) {
      checkDoc();
      if (!doc || visibility?.symbols === false) return;
      if (!doc.forests?.length && !draft) return;
      const suitable = F.suitableFor(doc, Math.max(0, Math.floor(Math.log2(1 / zoom))), rect);
      const active = preview && bridge.tool() === 'forest';
      const forests = (doc.forests || []).filter(f => !active || f.id !== selected);
      if (active && draft && draft.polygon.length >= 6) forests.push(draft);
      for (const f of forests) {
        if (f.layer !== layer.id) continue;
        const speciesVisible = f.species.filter(s => !hiddenGroups?.includes(s.rel.split('/')[0]));
        if (!speciesVisible.length) continue;
        // Не перенумеровываем породы при скрытии категории: другие деревья остаются на месте.
        const b = F.bounds(f.polygon), pad = f.treeSize * 5;
        if (b.x1 + pad < rect.x0 || b.x0 - pad > rect.x1 || b.y1 + pad < rect.y0 || b.y0 - pad > rect.y1) continue;
        F.draw(ctx, f, rect, suitable, rel => hiddenGroups?.includes(rel.split('/')[0]) ? null : image(rel), zoom,
          (layer.opacity ?? 1) * (f === draft ? 0.75 : 1), rel => !hiddenGroups?.includes(rel.split('/')[0]));
      }
    }
    function overlay(ctx, zoom) {
      if (bridge.tool() !== 'forest' || !draft) return;
      ctx.save(); ctx.strokeStyle = '#e7bd62'; ctx.lineWidth = 2 / zoom; ctx.setLineDash([6 / zoom, 4 / zoom]);
      ctx.beginPath();
      for (let i = 0; i < draft.polygon.length; i += 2) {
        if (!i) ctx.moveTo(draft.polygon[i], draft.polygon[i + 1]); else ctx.lineTo(draft.polygon[i], draft.polygon[i + 1]);
      }
      if (!drawing) ctx.closePath(); ctx.stroke(); ctx.restore();
    }
    function key(e) {
      if (bridge.tool() !== 'forest') return false;
      if (e.key === 'Escape') { cancel(); return true; }
      if (e.key === 'Enter' && !drawing) { apply(); return true; }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selected) { $('forest-delete').click(); return true; }
      return false;
    }
    return { reset, sync, cancel, addAsset, open, hit, down, move, up, key, drawLayer, overlay, beginShape, finishShape,
      renameRel(oldRel, newRel) {
        species = species.map(s => s.rel === oldRel ? { ...s, rel: newRel } : s);
        if (draft) draft.species = draft.species.map(s => s.rel === oldRel ? { ...s, rel: newRel } : s);
        sync();
      },
      get drawing() { return drawing; }, get draft() { return draft; } };
  };
})();
