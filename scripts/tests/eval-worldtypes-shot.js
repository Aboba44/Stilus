/**
 * Снимок «Свои типы мира» в расширенных параметрах старта.
 *
 *   $env:STILUS_SHOT="shots/world-types.png"
 *   $env:STILUS_EVAL_FILE="scripts/tests/eval-worldtypes-shot.js"
 *   $env:STILUS_USER_DATA="shots/worldtypestest/userdata-shot"
 *   node scripts/launch.js
 */
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  document.getElementById('start-advanced').open = true;
  await wait(150);
  const set = (key, value) => {
    const input = document.querySelector(`[data-gen="${key}"]`);
    input.value = String(value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };
  set('mainSize', 175);
  set('islandShare', 24);
  const name = document.getElementById('world-type-name');
  name.value = 'Свои острова';
  document.getElementById('world-type-save').click();
  await wait(250);
  name.value = 'Материки';
  document.getElementById('world-type-save').click();
  await wait(250);
  const host = document.getElementById('start-user-types');
  if (host) host.scrollIntoView({ block: 'center' });
  await wait(250);
  return {
    types: window.__stilus.worldTypes.map((t) => t.name),
    active: window.__stilus.gen.type
  };
})()
