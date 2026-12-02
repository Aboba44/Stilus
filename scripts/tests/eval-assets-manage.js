/**
 * Управление библиотекой: импорт, переименование, скрытие и метаданные.
 * Требует `STILUS_TEST_DIR/import.png` (демо-символ) и отдельную папку ассетов.
 *
 *   Copy-Item assets-samples/trees/forest-01.png shots/managetest/files/import.png
 *   $env:STILUS_SHOT="shots/managetest/eval.png"
 *   $env:STILUS_EVAL_FILE="scripts/tests/eval-assets-manage.js"
 *   $env:STILUS_USER_DATA="shots/managetest/userdata"
 *   $env:STILUS_TEST_DIR="shots/managetest/files"
 *   node scripts/launch.js
 */
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const st = window.__stilus;
  const out = { fails: [] };
  const fail = (m) => out.fails.push(m);

  for (let i = 0; i < 200 && !st.assetsLoaded; i++) await wait(50);
  if (!st.assetsLoaded) return { fails: ['библиотека не загрузилась'] };

  const before = st.assets.length;
  const imp = await window.api.importAssetsDialog();
  out.import = imp;
  if (!imp || !imp.ok || imp.added !== 1) fail('импорт не добавил файл');
  for (let i = 0; i < 80 && st.assets.length <= before; i++) await wait(50);
  out.afterImport = st.assets.length;

  let added = null;
  for (const item of st.assets) {
    if (item.name === 'import') added = item;
  }
  if (!added) {
    fail('импортированный символ не появился в списке');
    return out;
  }

  const ren = await window.api.renameAsset(added.rel, 'renamed');
  out.rename = ren;
  if (!ren || !ren.ok) fail('переименование не удалось');
  await wait(900);
  const scan = await window.api.scanAssets();
  out.renamedVisible = scan.items.some((it) => it.name === 'renamed');
  if (!out.renamedVisible) fail('после переименования файла нет');

  const meta = await window.api.setAssetMeta({
    hidden: [ren.rel],
    sizeMul: { [ren.rel]: 0.5 },
    packs: { '.': { offsetY: -3 } }
  });
  out.meta = meta && meta.ok ? meta.meta : meta;
  const reread = await window.api.getAssetMeta();
  if (!reread.hidden.includes(ren.rel)) fail('скрытые не сохранились');
  if (reread.sizeMul[ren.rel] !== 0.5) fail('множитель размера не сохранился');
  if (reread.packs['.']?.offsetY !== -3) fail('настройка набора не сохранилась');

  out.total = st.assets.length;
  return out;
})()
