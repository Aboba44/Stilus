'use strict';

// У меню и жестов нет собственной копии настроек. Все изменения проходят
// через обычные поля боковой панели, включая фиксацию значения по change.
(() => {
  const send = (source, type) => source.dispatchEvent(new Event(type, { bubbles: true }));

  function field(source) {
    const original = source.closest('label');
    const copy = original.cloneNode(true);
    copy.removeAttribute('id');
    copy.querySelectorAll('[id]').forEach(node => node.removeAttribute('id'));
    const input = copy.querySelector('input');
    input.value = source.value;
    input.checked = source.checked;
    for (const type of ['input', 'change']) input.addEventListener(type, () => {
      if (input.type === 'checkbox') source.checked = input.checked;
      else source.value = input.value;
      send(source, type);
      const label = copy.querySelector('b');
      if (label) label.textContent = original.querySelector('b').textContent;
    });
    return copy;
  }

  // Координаты в CSS-пикселях окна, независимо от зума карты и плотности экрана.
  function menuBounds(stage) {
    // Сам canvas округляется до целого пикселя и может выходить за обрезку.
    const r = stage.getBoundingClientRect();
    return new DOMRect(r.left + 8, r.top + 8, Math.max(0, r.width - 16), Math.max(0, r.height - 16));
  }

  function place(node, x, y, stage) {
    const box = menuBounds(stage);
    node.style.maxWidth = box.width + 'px';
    node.style.maxHeight = box.height + 'px';
    const r = node.getBoundingClientRect();
    const pos = (p, size, min, max) => Math.max(min, Math.min(max - size,
      p + size + 12 <= max ? p + 12 : p - size - 12));
    node.style.left = pos(x, r.width, box.left, box.right) + 'px';
    node.style.top = pos(y, r.height, box.top, box.bottom) + 'px';
  }

  function bindGestures(canvas, options) {
    const tip = document.createElement('output');
    tip.id = 'brush-feedback';
    tip.hidden = true;
    document.body.append(tip);
    let drag = null;
    function finish(cancel) {
      const d = drag;
      if (!d) return;
      drag = null;
      tip.hidden = true;
      if (d.source) {
        if (cancel) {
          d.source.value = d.start;
          send(d.source, 'input');
        }
        send(d.source, 'change');
      }
      if (canvas.hasPointerCapture(d.id)) canvas.releasePointerCapture(d.id);
      options.done();
    }
    const stop = e => { e.preventDefault(); e.stopImmediatePropagation(); };
    canvas.addEventListener('pointerdown', e => {
      if (drag) { stop(e); return; }
      if (e.button !== 2 || !e.altKey || !options.allowed(e)) return;
      const [size, soft] = options.fields();
      if (!size) return;
      stop(e);
      options.track(e);
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, size, soft };
      try { canvas.setPointerCapture(e.pointerId); } catch { /* Синтетическое событие. */ }
    }, true);
    canvas.addEventListener('pointermove', e => {
      const d = drag;
      if (!d || e.pointerId !== d.id) return;
      stop(e);
      const dx = e.clientX - d.x, dy = d.y - e.clientY;
      if (!d.source) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 4) return;
        d.source = Math.abs(dx) >= Math.abs(dy) ? d.size : d.soft;
        if (!d.source) return;
        d.start = Number(d.source.value);
      }
      const source = d.source;
      const prev = source.value;
      // Весь диапазон доступен примерно за 300 экранных пикселей.
      const offset = source === d.size ? dx : dy;
      source.value = d.start + offset * (source.max - source.min) / 300;
      if (source.value !== prev) send(source, 'input');
      tip.textContent = source.closest('label').querySelector('span').textContent.trim();
      tip.hidden = false;
      place(tip, e.clientX, e.clientY, canvas.parentElement);
    }, true);
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      canvas.addEventListener(type, e => {
        if (!drag || e.pointerId !== drag.id) return;
        stop(e);
        finish(type !== 'pointerup');
      }, true);
    }
    canvas.addEventListener('wheel', e => { if (drag) stop(e); }, { capture: true, passive: false });
    window.addEventListener('keydown', e => {
      if (!drag) return;
      if (e.key === 'Escape') finish(true);
      if (!e.ctrlKey && !e.metaKey) stop(e);
    }, true);
    window.addEventListener('blur', () => finish(true));
  }

  window.AF.BrushControls = { field, menuBounds, place, bindGestures };
})();
