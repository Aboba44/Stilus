(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const st = window.__stilus;
  const out = {};

  document.querySelectorAll('#start-sizes .size-option')[0].click();
  document.getElementById('start-create').click();
  await wait(6500);

  // Библиотека ленивая: полноразмерная картинка появляется после выбора.
  const tile = document.querySelector('.asset-tile');
  if (tile) tile.click();
  for (let i = 0; i < 80 && !(st.selectedAsset && st.selectedAsset.img); i++) await wait(100);
  const sample = st.selectedAsset;
  out.imageReady = Boolean(sample && sample.img);
  out.imageSize = sample && sample.img ? `${sample.img.width}x${sample.img.height}` : null;

  const doc = st.doc;
  const COUNT = 600;
  for (let i = 0; i < COUNT; i++) {
    st.stamps.push({
      id: st.nextStampId++,
      name: 'bench',
      rel: 'bench',
      img: sample.img,
      x: (((i * 97) % 1000) / 1000) * doc.w,
      y: (((i * 61) % 1000) / 1000) * doc.h,
      scale: 0.25,
      rot: (i % 7) * 0.12
    });
  }
  out.stamps = st.stamps.length;
  const opts = { grid: false, stamps: st.stamps, ghost: null, selected: [], marquee: null, brush: null };

  const frameTime = (n = 10) => {
    const t0 = performance.now();
    for (let i = 0; i < n; i++) st.view.draw(doc, opts);
    return +((performance.now() - t0) / n).toFixed(2);
  };

  // Далёкая камера: спрайты должны уйти в тайлы
  st.view.zoom = 0.1;
  st.view.cx = doc.w / 2;
  st.view.cy = doc.h / 2;
  st.view.resetTiles();
  st.view.draw(doc, opts);              // строим тайлы карты
  st.view.invalidateSprites();
  const t0 = performance.now();
  st.view.draw(doc, opts);              // первый кадр — строим спрайтовые тайлы
  out.spriteTileBuildMs = +(performance.now() - t0).toFixed(2);
  out.farStats = { ...st.view.stats };
  out.farFrameMs = frameTime();
  out.farStatsCached = { ...st.view.stats };

  // Приближённая камера: работает отсечение по экрану
  st.view.zoom = 3;
  st.view.cx = doc.w * 0.15;
  st.view.cy = doc.h * 0.15;
  st.view.resetTiles();
  st.view.draw(doc, opts);
  out.nearFrameMs = frameTime();
  out.nearStats = { ...st.view.stats };

  // После правки спрайтов кэш должен сбрасываться
  st.stamps[0].x += 50;
  st.view.invalidateSprites();
  st.view.zoom = 0.1;
  st.view.cx = doc.w / 2;
  st.view.cy = doc.h / 2;
  st.view.draw(doc, opts);
  out.rebuiltTiles = st.view.spriteTiles.size;

  const canvas = doc.renderAllToCanvas();
  out.exportCanvas = `${canvas.width}x${canvas.height}`;

  return out;
})()
