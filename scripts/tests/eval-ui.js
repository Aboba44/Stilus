(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const frame = () => new Promise((r) => requestAnimationFrame(r));
  const out = {};

  // 1. модальное окно новой карты
  document.querySelector('[data-action="new"]').click();
  await wait(200);
  const backdrop = document.getElementById('modal-backdrop');
  out.modalVisible = !backdrop.hidden;
  out.sizeOptions = document.querySelectorAll('.size-option').length;

  document.querySelectorAll('.size-option')[0].click();
  document.querySelector('[data-action="modal-create"]').click();
  await wait(3500);
  out.modalClosed = backdrop.hidden;
  out.metaSize = document.getElementById('meta-size').textContent;

  // 2. символы
  out.assetTiles = document.querySelectorAll('.asset-tile').length;
  const tiles = document.querySelectorAll('.asset-tile');
  if (tiles.length) tiles[0].click();
  await wait(300);
  out.toolAfterPick = document.querySelector('.tool.active') ? document.querySelector('.tool.active').dataset.tool : null;

  // 3. штампы на карту
  const canvas = document.getElementById('view');
  const rect = canvas.getBoundingClientRect();
  const tap = (x, y) => {
    const common = {
      clientX: rect.left + x,
      clientY: rect.top + y,
      bubbles: true,
      pointerId: 3,
      isPrimary: true,
      pointerType: 'mouse'
    };
    canvas.dispatchEvent(new PointerEvent('pointerdown', { ...common, button: 0, buttons: 1 }));
    canvas.dispatchEvent(new PointerEvent('pointerup', { ...common, button: 0, buttons: 0 }));
  };
  tap(rect.width * 0.45, rect.height * 0.42);
  await frame();
  tap(rect.width * 0.55, rect.height * 0.55);
  await wait(300);
  out.stampCount = document.getElementById('meta-stamps').textContent;
  out.zoom = document.getElementById('status-zoom').textContent;

  return out;
})()
