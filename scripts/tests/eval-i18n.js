(async () => {
  // Шаг 1 локализации: ядро i18n, переключатель в «Настройках», сохранение выбора.
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = {};
  const I = window.AF && window.AF.I18n;
  out.hasI18n = !!I;
  if (!I) return out;

  // 1. по умолчанию — «как в системе»
  out.mode = I.getMode();
  out.lang = I.getLang();
  out.chips = document.querySelectorAll('#lang-chips [data-lang]').length;
  out.autoActive = document.querySelector('#lang-chips [data-lang="auto"]').classList.contains('active');
  out.titleAtBoot = document.querySelector('#settings-modal .disclosure-title').textContent;

  // 2. русский: ключ — сам текст, параметры подставляются
  I.init({ lang: 'ru' });
  out.ruTitle = document.querySelector('#settings-modal .disclosure-title').textContent;
  out.ruDone = document.querySelector('#settings-modal .btn-accent[data-action="close-settings"]').textContent;
  out.ruPlural1 = I.t('{n} озеро|{n} озера|{n} озёр', { n: 1 });
  out.ruPlural5 = I.t('{n} озеро|{n} озера|{n} озёр', { n: 5 });
  out.ruNoun1 = I.plural(1, 'болото', 'болота', 'болот');
  out.ruNoun5 = I.plural(5, 'болото', 'болота', 'болот');

  // 3. английский: перевод, формы числа, обратный фолбэк на русский
  I.init({ lang: 'en' });
  out.enTitle = document.querySelector('#settings-modal .disclosure-title').textContent;
  out.enDone = document.querySelector('#settings-modal .btn-accent[data-action="close-settings"]').textContent;
  out.enMenuFile = I.t('Файл');
  out.enPlural1 = I.t('{n} озеро|{n} озера|{n} озёр', { n: 1 });
  out.enPlural5 = I.t('{n} озеро|{n} озера|{n} озёр', { n: 5 });
  out.enNoun1 = I.plural(1, 'болото', 'болота', 'болот');
  out.enNoun5 = I.plural(5, 'болото', 'болота', 'болот');
  out.fallback = I.t('Такого ключа нет');
  out.titleForClose = document.querySelector('#settings-modal [data-action="close-settings"]').title;

  // 4. переключатель: клик по чипу меняет вид и пишет настройку
  document.querySelector('#lang-chips [data-lang="en"]').click();
  await wait(400);
  out.savedEn = await window.api.getLang();
  out.chipEn = document.querySelector('#lang-chips [data-lang="en"]').classList.contains('active');
  out.titleAfterEn = document.querySelector('#settings-modal .disclosure-title').textContent;
  // строки, собранные в JS, должны перерисоваться, а не остаться русскими
  out.toolEn = document.getElementById('status-tool').textContent;
  out.hintEn = document.getElementById('status-hint').textContent.slice(0, 24);
  out.metaEn = document.getElementById('meta-world').textContent;

  document.querySelector('#lang-chips [data-lang="ru"]').click();
  await wait(400);
  out.savedRu = await window.api.getLang();
  out.titleAfterRu = document.querySelector('#settings-modal .disclosure-title').textContent;

  // 5. «как в системе» возвращает авто-режим и не ломает подписи
  document.querySelector('#lang-chips [data-lang="auto"]').click();
  await wait(400);
  out.savedAuto = await window.api.getLang();
  out.modeAfter = I.getMode();
  out.chipsAfter = document.querySelectorAll('#lang-chips .chip.active').length;

  return out;
})()
