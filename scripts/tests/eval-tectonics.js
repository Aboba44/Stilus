/**
 * Старая карта и тектоника.
 *
 *   • новая карта получает `world.params.tectonics = 1` и горы;
 *   • карта без этого поля открывается с теми же реками и без гор;
 *   • «Пересобрать мир» на такой карте не включает тектонику молча
 *     (`params.tectonics` остаётся 0, горы пустые).
 *
 * Нужна тестовая папка (STILUS_TEST_DIR) — карта сохраняется и открывается.
 */
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const busyEl = document.getElementById('busy');
  const idle = async (limit = 240000) => {
    const t0 = Date.now();
    while (busyEl.classList.contains('show') && Date.now() - t0 < limit) await wait(100);
  };
  const st = window.__stilus;
  const out = { fails: [] };
  const fail = (msg) => out.fails.push(msg);

  document.querySelector('#start-sizes .size-option[data-step="xs"]').click();
  document.getElementById('start-create').click();
  await wait(300);
  await idle();
  await wait(400);

  const doc = st.doc;
  const riversJson = doc.hydro ? JSON.stringify(doc.hydro.rivers) : '';
  out.fresh = {
    tectonics: doc.world && doc.world.params ? doc.world.params.tectonics : null,
    rivers: doc.hydro ? doc.hydro.rivers.length : 0,
    mountains: doc.mountains ? doc.mountains.triangles.length : 0
  };
  if (out.fresh.tectonics !== 1) fail('новая карта не получила tectonics=1: ' + out.fresh.tectonics);
  if (!out.fresh.mountains) fail('у новой карты нет гор');
  if (!out.fresh.rivers) fail('у новой карты нет рек');

  // Новая карта переживает сохранение/открытие вместе с tectonics=1 и горами.
  document.querySelector('[data-action="save"]').click();
  await wait(1200);
  await idle();
  document.querySelector('[data-action="open"]').click();
  await wait(300);
  await idle();
  await wait(600);
  const saved = st.doc;
  out.saved = {
    tectonics: saved.world && saved.world.params ? saved.world.params.tectonics : null,
    mountains: saved.mountains ? saved.mountains.triangles.length : 0,
    sameRivers: (saved.hydro ? JSON.stringify(saved.hydro.rivers) : '') === riversJson
  };
  if (out.saved.tectonics !== 1) fail('после открытия новой карты tectonics не 1: ' + out.saved.tectonics);
  if (!out.saved.mountains) fail('после открытия новой карты пропали горы');
  if (!out.saved.sameRivers) fail('реки новой карты изменились при открытии');

  // Делаем из неё «старую»: без поля tectonics и без гор, как .wmap до этой
  // версии. Сохраняем и открываем — реки должны остаться теми же.
  delete saved.world.params.tectonics;
  saved.setMountains(null);
  document.querySelector('[data-action="save"]').click();
  await wait(1200);
  await idle();
  document.querySelector('[data-action="open"]').click();
  await wait(300);
  await idle();
  await wait(600);

  const old = st.doc;
  const openJson = old.hydro ? JSON.stringify(old.hydro.rivers) : '';
  out.opened = {
    tectonics: old.world && old.world.params ? old.world.params.tectonics : undefined,
    mountains: old.mountains ? old.mountains.triangles.length : 0,
    rivers: old.hydro ? old.hydro.rivers.length : 0,
    sameRivers: openJson === riversJson
  };
  if (out.opened.tectonics !== undefined) fail('старая карта получила поле tectonics');
  if (out.opened.mountains) fail('у старой карты появились горы');
  if (!out.opened.sameRivers) fail('реки старой карты изменились при открытии');

  // «Пересобрать мир» на старой карте: тектоника не должна включиться сама.
  window.confirm = () => true;
  document.querySelector('[data-action="edit-plates"]').click();
  await wait(250);
  document.getElementById('plate-apply').click();
  await wait(300);
  await idle();
  await wait(600);

  out.rebuilt = {
    tectonics: old.world && old.world.params ? old.world.params.tectonics : undefined,
    mountains: old.mountains ? old.mountains.triangles.length : 0,
    rivers: old.hydro ? old.hydro.rivers.length : 0
  };
  if (out.rebuilt.tectonics === 1) fail('«Пересобрать мир» молча включил тектонику');
  if (out.rebuilt.mountains) fail('«Пересобрать мир» старой карты насыпал горы');

  out.ok = out.fails.length === 0;
  return out;
})();
