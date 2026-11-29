(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const state = window.__stilus;
  const canvas = document.getElementById('view');
  // стартовый экран перекрывает холст; для проверки колеса он не нужен
  document.getElementById('start-screen').hidden = true;

  const wheel = (opts = {}) => {
    canvas.dispatchEvent(new WheelEvent('wheel', {
      bubbles: true,
      cancelable: true,
      deltaX: 0,
      deltaY: 0,
      clientX: 420,
      clientY: 300,
      ...opts
    }));
  };

  const out = {};
  document.querySelector('[data-tool="land"]').click();
  const size0 = state.brush.size;
  const zoom0 = state.view.zoom;

  // Ctrl+колесо вверх — кисть больше, зум не меняется
  wheel({ ctrlKey: true, deltaY: -120 });
  await wait(40);
  out.grows = state.brush.size > size0;
  out.zoomUntouched = state.view.zoom === zoom0;
  out.sliderSynced = Number(document.getElementById('brush-size').value) === state.brush.size;
  out.even = state.brush.size % 2 === 0;

  // вниз — меньше
  const grown = state.brush.size;
  wheel({ ctrlKey: true, deltaY: 120 });
  await wait(30);
  out.shrinks = state.brush.size < grown;

  // пределы 10–700
  state.brush.size = 690;
  wheel({ ctrlKey: true, deltaY: -900 });
  await wait(20);
  out.max = state.brush.size;
  state.brush.size = 12;
  wheel({ ctrlKey: true, deltaY: 900 });
  await wait(20);
  out.min = state.brush.size;

  // у «Озера» своя кисть
  document.querySelector('[data-tool="lake"]').click();
  const lakeBefore = state.lakeBrush.size;
  const landBefore = state.brush.size;
  wheel({ ctrlKey: true, deltaY: -120 });
  await wait(30);
  out.lakeGrows = state.lakeBrush.size > lakeBefore;
  out.landUntouched = state.brush.size === landBefore;
  out.lakeSliderSynced = Number(document.getElementById('lake-size').value) === state.lakeBrush.size;

  // обычное колесо по-прежнему зумит, Shift+колесо — панорама
  const zoom1 = state.view.zoom;
  wheel({ deltaY: -120 });
  await wait(30);
  out.plainZoom = state.view.zoom > zoom1;
  const cy = state.view.cy;
  wheel({ shiftKey: true, deltaY: 90 });
  await wait(30);
  out.shiftPan = state.view.cy !== cy;

  return out;
})()
