'use strict';

// Геометрия меняется в черновике сеанса. Карта получает один снимок при подтверждении.
(() => {
  const city = window.AF.CityPreview;
  const $ = id => document.getElementById(id);

  function bounds(ring) {
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
    for (let i = 0; i < ring.length; i += 2) {
      left = Math.min(left, ring[i]); right = Math.max(right, ring[i]);
      top = Math.min(top, ring[i + 1]); bottom = Math.max(bottom, ring[i + 1]);
    }
    return { left, right, top, bottom };
  }

  function hit(ring, x, y) {
    let inside = false;
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      if ((ring[i + 1] > y) !== (ring[j + 1] > y) &&
          x < ring[j] + (ring[i] - ring[j]) * (y - ring[j + 1]) / (ring[i + 1] - ring[j + 1])) inside = !inside;
    }
    return inside;
  }

  function overlaps(a, b) {
    if (a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top) return false;
    for (const ring of [a.ring, b.ring]) {
      for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
        const nx = ring[i + 1] - ring[j + 1], ny = ring[j] - ring[i];
        if (!nx && !ny) continue;
        const range = points => {
          let min = Infinity, max = -Infinity;
          for (let k = 0; k < points.length; k += 2) {
            const p = nx * points[k] + ny * points[k + 1];
            min = Math.min(min, p); max = Math.max(max, p);
          }
          return [min, max];
        };
        const [lo, hi] = range(a.ring), [otherLo, otherHi] = range(b.ring);
        if (hi <= otherLo || otherHi <= lo) return false;
      }
    }
    return true;
  }

  const shape = ring => ({ ring, ...bounds(ring) });
  const outline = lot => lot.house.slice(0, 4).concat(lot.yard.slice(4));

  // На занятом двором участке меняем местами уличную и дворовую стороны.
  // Даже у трапециевидного участка межи остаются на том же месте.
  function turned(house, yard) {
    if (yard && house.length === 8 && yard.length === 8 &&
        house.slice(4).every((v,i)=>Math.abs(v-yard[(i+2)%4])<0.001)) {
      const back = yard.slice(4), front = house.slice(0, 4);
      const seam = back.map((v, i) => v + front[(i + 2) % 4] - house[i + 4]);
      return { house: back.concat(seam.slice(2), seam.slice(0, 2)),
        yard: seam.slice(0, 2).concat(seam.slice(2), front) };
    }
    const box = bounds(house), cx = (box.left + box.right) / 2, cy = (box.top + box.bottom) / 2;
    return { house: house.map((v, i) => i % 2 ? cy + house[i - 1] - cx : cx - house[i + 1] + cy) };
  }

  function bind(onCommit, chooseSymbol, imageFor) {
    const dialog = $('city-editor'), canvas = $('city-edit-map'), ctx = canvas.getContext('2d');
    let edit = null, drag = null;
    const t = key => window.AF.I18n.t(key);
    const hint = key => { $('city-edit-hint').textContent = t(key); };
    const work = window.AF.CityWorkshop.workshop({session:()=>edit, canvas, ctx, paint, controls,
      metrics, position, hint, overlaps, shape, imageFor});
    function controls() {
      if (edit.inspect) return;
      const adding = edit.adding, selected = edit.selected >= 0;
      $('city-edit-select').setAttribute('aria-pressed', String(!adding));
      $('city-edit-add').setAttribute('aria-pressed', String(adding));
      $('city-edit-turn').disabled = $('city-edit-remove').disabled = !selected;
      $('city-edit-symbol').disabled = !selected;
      $('city-edit-default').hidden = !selected || !edit.plan.houseAssets?.[edit.selected];
      if (adding) hint(edit.free.length ? 'Выберите подсвеченный участок у улицы.' : 'Свободных участков у улиц не осталось.');
      else if (selected && edit.plan.houseAssets?.[edit.selected]) {
        const rel = edit.plan.houseAssets[edit.selected];
        $('city-edit-hint').textContent = t(imageFor(rel) ? 'Символ дома' : 'Символ дома недоступен') + ' · ' + rel;
      } else hint(selected ? 'Дом выбран. Можно изменить его вид, развернуть или убрать.' :
        'Щёлкните по дому или двору. Колесо приближает, перетаскивание сдвигает план.');
      work.observe();
    }
    function metrics() {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      return { w, h, scale: edit.zoom * Math.min(w / edit.width, h / edit.height) };
    }
    function position(e) {
      const rect = canvas.getBoundingClientRect(), { w, h, scale } = metrics();
      return { x: edit.cx + (e.clientX - rect.left - w / 2) / scale,
        y: edit.cy + (e.clientY - rect.top - h / 2) / scale };
    }
    function paint() {
      if (!edit || !dialog.open) return;
      const { w, h, scale } = metrics(), dpr = window.devicePixelRatio || 1;
      if (!w || !h) return;
      if (canvas.width !== Math.round(w * dpr)) canvas.width = Math.round(w * dpr);
      if (canvas.height !== Math.round(h * dpr)) canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.translate(w / 2, h / 2); ctx.scale(scale, scale); ctx.translate(-edit.cx, -edit.cy);
      const { plan, terrain } = edit, size = plan.extent, step = size / (edit.site.n - 1);
      ctx.drawImage(terrain, -step / 2, -step / 2, size + step, size + step);
      window.AF.CityScreen.begin(ctx);
      city.drawView(ctx, edit.inspect ? plan : work.display(), size / 2, size / 2, size, 0, imageFor, paint);
      window.AF.CityScreen.end(ctx);
      if (edit.inspect) return;
      function mark(ring, fill, stroke) {
        if (!ring) return;
        ctx.beginPath(); ctx.moveTo(ring[0], ring[1]);
        for (let i = 2; i < ring.length; i += 2) ctx.lineTo(ring[i], ring[i + 1]);
        ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
        ctx.lineWidth = 1.5 / scale; ctx.strokeStyle = stroke; ctx.stroke();
      }
      if (edit.adding) {
        for (const slot of edit.free) mark(slot.ring, 'rgba(33,105,86,.18)', '#477765');
        if (edit.hover) {
          const house=edit.hover.house;
          if (plan.town) {
            city.drawPlan(ctx,{extent:size,town:plan.town,footprint:[],blocks:[],square:[],
              houses:[house],yards:[edit.hover.yard]},size/2,size/2,size);
            mark(house,'transparent','#164a3e');
          } else {
            const square = city.houseSquare(house);
            city.paintRoof(ctx, square, scale * dpr);
            mark(square, 'transparent', '#164a3e');
          }
        }
      } else if (edit.selected >= 0) {
        const ring = plan.houses[edit.selected];
        mark(plan.town || plan.houseAssets?.[edit.selected] ? ring : city.houseSquare(ring), 'transparent', '#f0b548');
      }
      work.overlay(mark, scale);
    }
    function occupied(skip = -1) {
      return [edit.plan.houses || [], edit.plan.yards || []].flatMap(rings =>
        rings.filter((_, index) => index !== skip).map(shape)).concat((edit.plan.hall || []).map(shape),
          (edit.plan.objects || []).map(obj => shape(obj.ring)));
    }
    function mode(adding) {
      work.legacy();
      edit.adding = adding; edit.selected = -1; edit.hover = null;
      if (adding) {
        edit.slots ??= city.streetLots(edit.plan, edit.grid, edit.original.seed);
        const reserve = window.AF.CityDistrict.occupancy(edit.plan.extent,occupied(),overlaps), free = [];
        for (const lot of edit.removed.concat(edit.slots)) {
          const site = shape(outline(lot));
          if (reserve(site)) {
            free.push({ ...site, ...lot });
          }
        }
        edit.free = free;
      }
      controls(); paint();
    }
    function selectAt(point) {
      const { x, y } = point, plan = edit.plan;
      if (edit.adding) {
        const slot = edit.free.find(item => hit(item.ring, x, y));
        if (!slot) return;
        // Старые карты могут содержать дома без дворов. Парные записи
        // добавляем в начало обоих списков, сохраняя старые соответствия.
        edit.plan = { ...plan, houses: [slot.house, ...(plan.houses || [])], yards: [slot.yard, ...(plan.yards || [])] };
        if (plan.houseAssets) edit.plan.houseAssets = [null, ...plan.houseAssets];
        edit.plan.houseLocks = [true, ...(plan.houseLocks || (plan.houses || []).map(()=>false))];
        edit.adding = false; edit.hover = null; edit.selected = 0;
      } else {
        edit.selected = (plan.houses || []).findIndex((ring, i) =>
          hit(ring, x, y) || (plan.yards?.[i] && hit(plan.yards[i], x, y)));
      }
      work.legacySelected(); controls(); paint();
    }
    function remove() {
      const i = edit.selected, plan = edit.plan;
      if (i < 0) { work.remove(); return; }
      if (plan.yards?.[i] && plan.houses[i].length === 8 && plan.yards[i].length === 8) {
        const lot = { house: plan.houses[i], yard: plan.yards[i] };
        if (city.fitsBlock(outline(lot), edit.grid)) edit.removed.unshift(lot);
      }
      edit.plan = { ...plan, houses: plan.houses.filter((_, index) => index !== i) };
      edit.plan.reservedLots = [...(plan.reservedLots || []),plan.houses[i],...(plan.yards?.[i]?[plan.yards[i]]:[])];
      if (plan.houseLocks) edit.plan.houseLocks=plan.houseLocks.filter((_, index) => index !== i);
      if (plan.yards) edit.plan.yards = plan.yards.filter((_, index) => index !== i);
      if (plan.houseAssets) {
        edit.plan.houseAssets = plan.houseAssets.filter((_, index) => index !== i);
        if (!edit.plan.houseAssets.some(Boolean)) delete edit.plan.houseAssets;
      }
      mode(false);
    }
    function turn() {
      const i = edit.selected, plan = edit.plan;
      if (i < 0) return;
      const lot = turned(plan.houses[i], plan.yards?.[i]);
      if (lot.house.concat(lot.yard || []).some(v=>!Number.isFinite(v)||v<0||v>plan.extent) ||
          !lot.yard && (!city.fitsBlock(lot.house, edit.grid) ||
          occupied(i).some(other => overlaps(shape(lot.house), other)))) {
        hint('Для поворота здесь мало места.');
        return;
      }
      edit.plan = { ...plan, houses: plan.houses.with(i, lot.house) };
      edit.plan.houseLocks=(plan.houseLocks || plan.houses.map(()=>false)).with(i,true);
      if (lot.yard) edit.plan.yards = plan.yards.with(i, lot.yard);
      controls(); paint();
    }
    $('city-edit-select').onclick = () => mode(false);
    $('city-edit-add').onclick = () => mode(true);
    $('city-edit-turn').onclick = turn;
    function setSymbol(rel) {
      const plan = edit.plan, i = edit.selected;
      if (i < 0 || (plan.houseAssets?.[i] || null) === rel) return;
      const entries = (plan.houseAssets || Array(plan.houses.length).fill(null)).with(i, rel);
      edit.plan = { ...plan };
      edit.plan.houseLocks=(plan.houseLocks || plan.houses.map(()=>false)).with(i,true);
      if (entries.some(Boolean)) edit.plan.houseAssets = entries;
      else delete edit.plan.houseAssets;
      controls(); paint();
    }
    $('city-edit-symbol').onclick = async () => {
      const session = edit, ring = edit.plan.houses[edit.selected];
      const result = await chooseSymbol(edit.plan.houseAssets?.[edit.selected]);
      if (!dialog.open || edit !== session || edit.plan.houses[edit.selected] !== ring || !result) return;
      if (result.ok) setSymbol(result.rel);
      else hint('Не удалось открыть изображение.');
    };
    $('city-edit-default').onclick = () => setSymbol(null);
    dialog.addEventListener('city-art-ready', () => {
      if (edit && dialog.open) { controls(); paint(); }
    });
    $('city-edit-remove').onclick = remove;
    $('city-edit-cancel').onclick = () => dialog.close();
    $('city-edit-done').onclick = () => {
      if (!edit.inspect && edit.plan !== edit.original.plan) onCommit(edit.original, edit.plan);
      dialog.close();
    };
    dialog.addEventListener('close', () => {
      if (!dialog.open) {
        window.AF.CityScreen.begin(ctx);
        window.AF.CityScreen.end(ctx);
        work.close(); edit = null; drag = null;
      }
    });
    dialog.addEventListener('keydown', e => {
      if (edit?.inspect) return;
      if(work.key(e) || ['INPUT','SELECT'].includes(e.target.tagName)) return;
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove(); }
    });
    canvas.onwheel = e => {
      e.preventDefault();
      const p = position(e);
      const limit=Math.max(12,edit.plan.extent/28);
      edit.zoom = Math.min(limit, Math.max(0.65, edit.zoom * (e.deltaY < 0 ? 1.25 : 0.8)));
      const q = position(e);
      edit.cx += p.x - q.x; edit.cy += p.y - q.y;
      paint();
    };
    canvas.onpointerdown = e => {
      canvas.focus({preventScroll:true});
      if(!edit.inspect && work.down(e)) return;
      if (e.button !== 0 || !e.isPrimary) return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, cx: edit.cx, cy: edit.cy, moved: false };
      try { canvas.setPointerCapture(e.pointerId); } catch { /* ввод без активного указателя */ }
    };
    canvas.onpointermove = e => {
      if(!edit.inspect && work.move(e)) return;
      if (drag && e.pointerId === drag.id) {
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (Math.hypot(dx, dy) >= 3) drag.moved = true;
        if (drag.moved) {
          const { scale } = metrics();
          edit.cx = drag.cx - dx / scale; edit.cy = drag.cy - dy / scale;
          edit.hover = null; paint();
        }
      } else if (edit.adding) {
        const p = position(e), next = edit.free.find(lot => hit(lot.ring, p.x, p.y));
        if (next !== edit.hover) { edit.hover = next; paint(); }
      } else {
        const p = position(e), bridge = edit.plan.bridge;
        const object = edit.plan.objects?.find(o => hit(o.ring, p.x, p.y));
        const name = bridge && hit(bridge.ring, p.x, p.y) ?
          (bridge.kind === 'road' ? 'Дорожный мост' : 'Пешеходный мостик') : window.AF.CityDetails.names[object?.kind];
        const kind=edit.plan.town && window.AF.CityQuarters.index(edit.plan.town)(p.x,p.y);
        const ward=window.AF.CityQuarters.profiles[kind]?.name;
        canvas.title=name ? t(name) : ward ? t(ward) : '';
      }
    };
    canvas.onpointerup = e => {
      if(!edit.inspect && work.up(e)) return;
      if (!drag || drag.id !== e.pointerId) return;
      if (!edit.inspect && !drag.moved && ('select' === $('city-work-tool').value)) selectAt(position(e));
      drag = null;
    };
    canvas.onpointercancel = canvas.onlostpointercapture = () => { drag = null; if(edit) work.cancel(); };
    canvas.onpointerleave = () => { canvas.title = ''; if (edit?.hover) { edit.hover = null; paint(); } };
    new ResizeObserver(paint).observe(canvas);
    return (doc, original, previewSite = null) => {
      canvas.title = '';
      const inspect=!!previewSite;
      const plan = original.plan, site = previewSite || city.sampleSite(doc, original, original.size);
      const terrain = document.createElement('canvas');
      city.drawTerrain(terrain, site, plan);
      const rings=[...plan.footprint,...(plan.houses || []),...(plan.yards || []),...(plan.hall || []),
        ...(plan.objects || []).map(o=>o.ring),...(plan.walls?.runs || []),...(plan.bridge?[plan.bridge.ring]:[])];
      const boxes = rings.length ? rings.map(bounds) : [bounds([0,0,plan.extent,plan.extent])];
      const left = Math.min(...boxes.map(b => b.left)), right = Math.max(...boxes.map(b => b.right));
      const top = Math.min(...boxes.map(b => b.top)), bottom = Math.max(...boxes.map(b => b.bottom));
      edit = { original, plan, site, inspect, terrain, grid: inspect ? null : city.editGrid(plan, site), selected:-1, removed: [], free: [],
        width: Math.max(1, right - left) * 1.08, height: Math.max(1, bottom - top) * 1.08,
        cx: (left + right) / 2, cy: (top + bottom) / 2, zoom: 1 };
      dialog.classList.toggle('inspecting',inspect);
      const title=$('city-editor-title');
      title.dataset.i18n=inspect?'Предпросмотр города':'Редактировать город';
      title.textContent=t(title.dataset.i18n);
      if (inspect) {
        $('city-edit-done').disabled=false;
        hint('Приближайте колесом, перемещайте план мышью. Наведите указатель на квартал, чтобы узнать его тип.');
        dialog.showModal(); paint();
      } else {
        work.open(); dialog.showModal(); mode(false);
      }
    };
  }
  window.AF.CityEditor = { bind };
})();
