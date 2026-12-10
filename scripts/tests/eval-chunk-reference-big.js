(async () => {
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const st = window.__stilus;
  window.__stilusAction('project-open');
  for (let i = 0; i < 600 && !st.chunkProject; i++) await wait(100);
  if (!st.chunkProject) throw new Error('Проект не открыт');
  const regions = [];
  for (const [x,y] of [[896,896],[16256,16256]]) {
    const canvas = document.createElement('canvas'); canvas.width = 256; canvas.height = 256;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(256, 256);
    st.doc.renderInto(img, 256, 256, x, y, 1, 1);
    ctx.putImageData(img, 0, 0);
    const data = ctx.getImageData(0, 0, 256, 256).data;
    const digest = await crypto.subtle.digest('SHA-256', data);
    const sha256 = [...new Uint8Array(digest)].map(v => v.toString(16).padStart(2, '0')).join('');
    regions.push({x,y,sha256});
  }
  return {regions, memory: await window.api.memory(), cacheMB: +(st.doc.cacheBytes / 1048576).toFixed(1)};
})()
