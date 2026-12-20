/**
 * Проверка листа на стартовом экране: пропорции × ступени, свой размер,
 * пределы, замок пропорции и перестановка сторон. Мир здесь не создаётся —
 * только математика и подсветка чипов, поэтому сценарий быстрый.
 */
(async () => {
  const out = { fails: [] };
  const fail = (msg) => out.fails.push(msg);

  const wEl = document.getElementById('sheet-w');
  const hEl = document.getElementById('sheet-h');
  const noteEl = document.getElementById('sheet-note');
  const aspectBtns = Array.from(document.querySelectorAll('#start-aspects .chip'));
  const stepBtns = Array.from(document.querySelectorAll('#start-sizes .size-option'));

  out.counts = {
    aspects: aspectBtns.length,
    steps: stepBtns.length,
    types: document.querySelectorAll('#world-types .type-option').length,
    layers: document.querySelectorAll('#start-layers input[type=checkbox]').length,
    sliders: document.querySelectorAll('#start-screen input[type=range][data-gen]').length,
    selectors: document.querySelectorAll('#start-screen select[data-gen]').length,
    panelSliders: document.querySelectorAll('.panel [data-gen]').length,
    generateButtons: document.querySelectorAll('[data-action="generate-world"]').length,
    legacy: document.querySelectorAll('#start-legacy .size-option').length
  };
  if (out.counts.aspects !== 10) fail('пропорций не 10');
  if (out.counts.steps !== 7) fail('ступеней размера не 7');
  if (out.counts.types !== 8) fail('типов мира не 8');
  if (out.counts.layers !== 4) fail('галочек слоёв не 4');
  if (out.counts.sliders !== 20) fail('ползунков в меню не 20');
  if (out.counts.selectors !== 2) fail('не найдены два списка настроек климата');
  if (out.counts.panelSliders !== 0) fail('в правой панели остались ползунки генератора');
  if (out.counts.generateButtons !== 0) fail('кнопка «Сгенерировать мир» ещё на месте');
  if (out.counts.legacy !== 0) fail('вернулись устаревшие готовые размеры');

  // --- матрица: каждая пропорция × каждая ступень -----------------------
  let worstArea = 0;
  let worstRatio = 0;
  for (const a of aspectBtns) {
    const [rw, rh] = a.textContent.trim().split(':').map(Number);
    const ratio = rw / rh;
    for (const s of stepBtns) {
      const mp = parseFloat(s.querySelector('small').textContent);
      a.click();
      s.click();
      const w = Number(wEl.value);
      const h = Number(hEl.value);
      if (!(w > 0 && h > 0)) {
        fail(`пустой размер ${a.textContent.trim()} ${s.textContent.trim()}`);
        continue;
      }
      const areaErr = Math.abs((w * h) / 1e6 - mp) / mp;
      const ratioErr = Math.abs(w / h - ratio) / ratio;
      worstArea = Math.max(worstArea, areaErr);
      worstRatio = Math.max(worstRatio, ratioErr);
      if (areaErr > 0.02) fail(`площадь ${a.textContent.trim()} ${mp} Мп: ${w}×${h}`);
      if (ratioErr > 0.01) fail(`пропорции ${a.textContent.trim()}: ${w}×${h}`);
      if (w % 2 !== 0 || h % 2 !== 0) fail(`нечётная сторона ${w}×${h}`);
      if (w > 16384 || h > 16384) fail(`сторона за пределом: ${w}×${h}`);
      if ((w * h) / 1e6 > 48.05) fail(`площадь за пределом: ${w}×${h}`);
    }
  }
  out.worstAreaErr = +worstArea.toFixed(4);
  out.worstRatioErr = +worstRatio.toFixed(4);

  // --- свой размер ------------------------------------------------------
  const setDim = (el, v) => {
    el.value = String(v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const pick = (label) => aspectBtns.find((b) => b.textContent.trim() === label).click();

  pick('3:2');
  setDim(wEl, 20000);
  out.customBig = { w: Number(wEl.value), h: Number(hEl.value), note: noteEl.textContent };
  if (Number(wEl.value) > 16384) fail('ширина не подрезана до 16384');
  if ((Number(wEl.value) * Number(hEl.value)) / 1e6 > 48.05) fail('площадь не подрезана до 48 Мп');
  if (!(noteEl.classList.contains('warn') && noteEl.textContent.includes('16384'))) {
    fail('подпись не объясняет подрезку: ' + noteEl.textContent);
  }

  setDim(wEl, 100);
  out.customSmall = { w: Number(wEl.value), h: Number(hEl.value) };
  if (Number(wEl.value) < 320) fail('минимальная сторона меньше 320');
  if ((Number(wEl.value) * Number(hEl.value)) / 1e6 < 0.099) fail('площадь меньше 0.1 Мп');

  // --- перестановка сторон и замок пропорции ----------------------------
  pick('16:9');
  stepBtns[2].click(); // Стандарт, 6 Мп
  const before = { w: Number(wEl.value), h: Number(hEl.value) };
  document.getElementById('sheet-swap').click();
  const swapped = { w: Number(wEl.value), h: Number(hEl.value), note: noteEl.textContent };
  out.swap = { before, swapped };
  if (swapped.w !== before.h || swapped.h !== before.w) fail('⇄ не поменял стороны');
  if (!swapped.note.includes('9:16')) fail('после ⇄ подпись не 9:16: ' + swapped.note);

  const lock = document.getElementById('sheet-lock');
  lock.checked = true;
  lock.dispatchEvent(new Event('change', { bubbles: true }));
  setDim(wEl, 1000);
  out.locked = { w: Number(wEl.value), h: Number(hEl.value) };
  const lockRatio = out.locked.w / out.locked.h;
  if (Math.abs(lockRatio - 9 / 16) > 0.01) fail('замок не удержал пропорцию: ' + JSON.stringify(out.locked));
  lock.checked = false;
  lock.dispatchEvent(new Event('change', { bubbles: true }));

  // --- тип мира и галочки ----------------------------------------------
  document.querySelector('#world-types .type-option[data-type="ocean"]').click();
  out.ocean = {
    land: document.querySelector('[data-gen="land"]').value,
    note: document.getElementById('world-type-note').textContent,
    active: document.querySelector('#world-types .type-option.active')?.dataset.type
  };
  if (Number(out.ocean.land) !== 9) fail('тип «Мир-океан» не подставил сушу 9 %');
  if (out.ocean.active !== 'ocean') fail('чип типа не подсветился');

  const rivers = document.getElementById('layer-rivers');
  rivers.checked = false;
  rivers.dispatchEvent(new Event('change', { bubbles: true }));
  out.riversOff = {
    sliderDisabled: document.querySelector('[data-gen="rivers"]').disabled,
    rowClass: document.querySelector('[data-gen-row="rivers"]').className
  };
  if (!out.riversOff.sliderDisabled) fail('ползунок рек не погас');
  rivers.checked = true;
  rivers.dispatchEvent(new Event('change', { bubbles: true }));

  const climate = document.getElementById('layer-climate');
  climate.checked = false;
  climate.dispatchEvent(new Event('change', { bubbles: true }));
  out.climateOff = {
    eqDisabled: document.querySelector('[data-gen="climateEq"]').disabled,
    wetDisabled: document.querySelector('[data-gen="climateWet"]').disabled,
    presetDisabled: document.querySelector('[data-gen="climatePreset"]').disabled,
    qualityDisabled: document.querySelector('[data-gen="climateQuality"]').disabled,
    rowClass: document.querySelector('[data-gen-row="climate"]').className
  };
  if (!out.climateOff.eqDisabled || !out.climateOff.wetDisabled) fail('ползунки климата не погасли');
  if (!out.climateOff.presetDisabled || !out.climateOff.qualityDisabled) fail('списки климата остались доступны');
  climate.checked = true;
  climate.dispatchEvent(new Event('change', { bubbles: true }));
  if (document.querySelector('#start-screen select[data-gen]:disabled')) fail('списки климата не включились');

  // Ползунок отмели должен доходить до состояния и перерисовывать подпись.
  const shore = document.querySelector('[data-gen="shore"]');
  shore.value = '80';
  shore.dispatchEvent(new Event('input', { bubbles: true }));
  out.shore = document.querySelector('[data-gen-val="shore"]').textContent;
  if (out.shore !== '80 px') fail('подпись отмели не обновилась: ' + out.shore);

  // --- пустой лист ------------------------------------------------------
  const empty = document.getElementById('start-empty');
  empty.checked = true;
  empty.dispatchEvent(new Event('change', { bubbles: true }));
  out.empty = {
    fieldsClass: document.getElementById('world-fields').className,
    createLabel: document.getElementById('start-create').textContent
  };
  if (!out.empty.fieldsClass.includes('is-empty')) fail('блок «Мир» не погас при пустом листе');
  if (!out.empty.createLabel.includes('лист')) fail('кнопка не стала «Создать лист»');
  empty.checked = false;
  empty.dispatchEvent(new Event('change', { bubbles: true }));

  out.ok = out.fails.length === 0;
  return out;
})()
