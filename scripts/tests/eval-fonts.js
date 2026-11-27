(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const st = window.__stilus;
  const out = {};
  const canvas = document.getElementById('view');

  document.getElementById('start-empty').checked = true;
  document.getElementById('start-empty').dispatchEvent(new Event('change', { bubbles: true }));
  document.getElementById('start-create').click();
  await wait(2500);

  const tap = async (x, y) => {
    const rect = canvas.getBoundingClientRect();
    const common = {
      clientX: rect.left + x, clientY: rect.top + y, bubbles: true,
      pointerId: 31, isPrimary: true, pointerType: 'mouse'
    };
    canvas.dispatchEvent(new PointerEvent('pointerdown', { ...common, button: 0, buttons: 1 }));
    canvas.dispatchEvent(new PointerEvent('pointerup', { ...common, button: 0, buttons: 0 }));
    await wait(150);
  };
  const key = async (opts) => {
    window.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, ...opts }));
    await wait(120);
  };
  const inked = (fontId) => {
    const probe = document.createElement('canvas');
    probe.width = 260;
    probe.height = 140;
    const ctx = probe.getContext('2d');
    window.AF.drawLabel(ctx, {
      text: 'Столица', x: 130, y: 70, size: 64, font: fontId,
      color: '#000000', halo: false, bold: false, italic: false, rot: 0
    }, 1);
    const data = ctx.getImageData(0, 0, probe.width, probe.height).data;
    let n = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] > 8) n++;
    return n;
  };

  // 1. Встроенные шрифты на месте
  const select = document.getElementById('label-font');
  out.bundledOptions = select.options.length;
  out.bundledIds = Array.from(select.options).map((o) => o.value);
  out.ptLoaded = document.fonts.check('16px "Stilus PT Serif"');
  out.playfairLoaded = document.fonts.check('16px "Stilus Playfair"');
  out.caveatLoaded = document.fonts.check('16px "Stilus Caveat"');
  out.cyrillicPixels = {
    pt: inked('serif'),
    playfair: inked('playfair'),
    caveat: inked('caveat'),
    forum: inked('forum')
  };
  out.families = {
    pt: window.AF.Fonts.family('serif'),
    userMissing: window.AF.Fonts.family('user:nope.ttf')
  };
  out.legacy = {
    script: window.AF.Fonts.resolveId('script'),
    black: window.AF.Fonts.resolveId('black')
  };

  // 2. Смена шрифта у надписи
  document.querySelector('.tool[data-tool="text"]').click();
  await tap(st.view.vw * 0.45, st.view.vh * 0.4);
  const label = st.labels[0];
  select.value = 'playfair';
  select.dispatchEvent(new Event('change', { bubbles: true }));
  await wait(150);
  out.changedFont = st.labels[0].font;
  out.playfairPixels = inked(st.labels[0].font);

  // 3. Добавление своего шрифта (в тестовом режиме — shots/fonttest/font.ttf)
  document.getElementById('font-add').click();
  await wait(1800);
  out.optionsAfterAdd = select.options.length;
  out.userRows = document.querySelectorAll('.user-font-row').length;
  out.userFontId = st.labels[0].font;
  out.isUserFont = st.labels[0].font.startsWith('user:');
  const userEntry = window.AF.Fonts.byId(st.labels[0].font);
  out.userLoaded = !!userEntry && document.fonts.check(`16px "${userEntry.family}"`);
  out.userPixels = inked(st.labels[0].font);

  // 4. Шрифт и карта переживают сохранение/открытие
  document.querySelector('[data-action="save"]').click();
  await wait(2200);
  document.querySelector('[data-action="open"]').click();
  await wait(4000);
  out.afterOpen = {
    labels: st.labels.length,
    font: st.labels[0] && st.labels[0].font,
    userRows: document.querySelectorAll('.user-font-row').length,
    userLoaded: !!(st.labels[0] && window.AF.Fonts.byId(st.labels[0].font))
  };

  // 5. Удаление своего шрифта: файл уходит, надпись остаётся и рисуется fallback
  const realConfirm = window.confirm;
  window.confirm = () => true;
  document.querySelector('.user-font-row .font-remove').click();
  await wait(1500);
  window.confirm = realConfirm;
  out.afterRemove = {
    options: select.options.length,
    userRows: document.querySelectorAll('.user-font-row').length,
    labelFont: st.labels[0] && st.labels[0].font,
    fallbackPixels: inked(st.labels[0] ? st.labels[0].font : 'user:nope.ttf')
  };

  // 6. Ctrl+Z не должен ломать шрифт и надпись
  await key({ key: 'z', ctrlKey: true });
  await wait(200);
  out.afterUndoLabels = st.labels.length;

  return out;
})()
