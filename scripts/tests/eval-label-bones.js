(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const frame = () => Promise.race([
    new Promise((r) => requestAnimationFrame(r)),
    new Promise((r) => setTimeout(r, 60))
  ]);
  const st = window.__stilus;
  const out = {};
  const canvas = document.getElementById('view');

  document.getElementById('start-empty').checked = true;
  document.getElementById('start-empty').dispatchEvent(new Event('change', { bubbles: true }));
  document.getElementById('start-create').click();
  await wait(2500);

  const tapWorld = async (wx, wy, id = 41) => {
    const rect = canvas.getBoundingClientRect();
    const p = st.view.worldToScreen(wx, wy);
    const common = {
      clientX: rect.left + p.x, clientY: rect.top + p.y, bubbles: true,
      pointerId: id, isPrimary: true, pointerType: 'mouse'
    };
    canvas.dispatchEvent(new PointerEvent('pointerdown', { ...common, button: 0, buttons: 1 }));
    canvas.dispatchEvent(new PointerEvent('pointerup', { ...common, button: 0, buttons: 0 }));
    await wait(120);
  };

  // 1. Надпись и выбор
  document.querySelector('.tool[data-tool="text"]').click();
  await tapWorld(st.doc.w * 0.45, st.doc.h * 0.4);
  const label = st.labels[0];
  const text = document.getElementById('label-text');
  text.value = 'Столица';
  text.dispatchEvent(new Event('input', { bubbles: true }));
  text.dispatchEvent(new Event('change', { bubbles: true }));
  document.querySelector('.tool[data-tool="select"]').click();
  await tapWorld(label.x, label.y);
  out.selected = st.labelSel === label.id;

  // геометрия ручек — та же формула, что в приложении
  const ctx = document.createElement('canvas').getContext('2d');
  const handles = () => {
    const l = st.labels[0];
    const dim = window.AF.measureLabel(ctx, l);
    const zoom = st.view.zoom;
    const pad = 5 / zoom;
    const b = l.bones || { left: 0, mid: 0, right: 0 };
    const lo = Math.min(0, b.left || 0, b.mid || 0, b.right || 0);
    const hi = Math.max(0, b.left || 0, b.mid || 0, b.right || 0);
    const left = -dim.w / 2 - pad;
    const right = dim.w / 2 + pad;
    const top = -dim.h / 2 + lo - pad;
    const bottom = dim.h / 2 + hi + pad;
    const c = Math.cos(l.rot || 0);
    const sn = Math.sin(l.rot || 0);
    const point = (lx, ly) => {
      const wx = l.x + lx * c - ly * sn;
      const wy = l.y + lx * sn + ly * c;
      const s = st.view.worldToScreen(wx, wy);
      const r = canvas.getBoundingClientRect();
      return { x: r.left + s.x, y: r.top + s.y };
    };
    return {
      dim,
      left, right, top, bottom,
      mid: point(0, b.mid || 0),
      leftBone: point(-dim.w / 2, b.left || 0),
      rightBone: point(dim.w / 2, b.right || 0),
      corner: point(right, bottom),
      rotate: point(0, top - 12 / zoom)
    };
  };

  const drag = async (from, dx, dy, id) => {
    const common = {
      clientX: from.x, clientY: from.y, bubbles: true,
      pointerId: id, isPrimary: true, pointerType: 'mouse'
    };
    canvas.dispatchEvent(new PointerEvent('pointerdown', { ...common, button: 0, buttons: 1 }));
    for (let i = 1; i <= 4; i++) {
      canvas.dispatchEvent(new PointerEvent('pointermove', {
        ...common, clientX: from.x + (dx * i) / 4, clientY: from.y + (dy * i) / 4,
        button: 0, buttons: 1
      }));
      await frame();
    }
    canvas.dispatchEvent(new PointerEvent('pointerup', {
      ...common, clientX: from.x + dx, clientY: from.y + dy, button: 0, buttons: 0
    }));
    await wait(150);
  };

  // 2. Кости: включаем и тянем середину вниз
  const bonesOn = document.getElementById('label-bones-on');
  bonesOn.checked = true;
  bonesOn.dispatchEvent(new Event('change', { bubbles: true }));
  out.bonesShown = st.labelBonesOn;
  const h0 = handles();
  await drag(h0.mid, 0, 70, 42);
  out.midAfterDrag = Math.round(st.labels[0].bones.mid);
  out.midIsSag = st.labels[0].bones.mid > 5;

  // 3. Крайняя кость тоже двигается
  const h1 = handles();
  await drag(h1.rightBone, 0, 30, 43);
  out.rightAfterDrag = Math.round(st.labels[0].bones.right);

  // 4. Уголок — масштаб
  const sizeBefore = st.labels[0].size;
  const h2 = handles();
  await drag(h2.corner, 36, 36, 44);
  out.sizeBefore = sizeBefore;
  out.sizeAfter = Math.round(st.labels[0].size);
  out.scaled = st.labels[0].size > sizeBefore;

  // 5. Кружок — поворот
  const rotBefore = st.labels[0].rot;
  const h3 = handles();
  await drag(h3.rotate, 90, 40, 45);
  out.rotBefore = +rotBefore.toFixed(3);
  out.rotAfter = +st.labels[0].rot.toFixed(3);
  out.rotated = Math.abs(st.labels[0].rot - rotBefore) > 0.01;

  // 6. Ползунок изгиба и «Выпрямить»
  const bend = document.getElementById('label-bend');
  bend.value = '-120';
  bend.dispatchEvent(new Event('input', { bubbles: true }));
  bend.dispatchEvent(new Event('change', { bubbles: true }));
  out.bendSlider = Math.round(st.labels[0].bones.mid);
  document.getElementById('label-straighten').click();
  await wait(150);
  out.straight = {
    left: st.labels[0].bones.left,
    mid: st.labels[0].bones.mid,
    right: st.labels[0].bones.right
  };
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
  await wait(250);
  out.undoStraighten = st.labels[0].bones.mid;

  // 7. Изгиб переживает сохранение/открытие
  bend.value = '90';
  bend.dispatchEvent(new Event('input', { bubbles: true }));
  bend.dispatchEvent(new Event('change', { bubbles: true }));
  await wait(150);
  document.querySelector('[data-action="save"]').click();
  await wait(2200);
  document.querySelector('[data-action="open"]').click();
  await wait(4000);
  out.afterOpen = {
    labels: st.labels.length,
    bones: st.labels[0] && st.labels[0].bones,
    text: st.labels[0] && st.labels[0].text
  };

  return out;
})()
