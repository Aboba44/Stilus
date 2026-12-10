'use strict';

/**
 * Автосохранение: решает, когда писать копию, и ничего не пишет само.
 *
 * Модуль без DOM и без Electron — только правило. Так его можно проверить
 * headless: время подставляется числом, состояние карты — флагами.
 *
 * Правило намеренно осторожное. Автосохранение не должно мешать:
 *  - не чаще, чем раз в MIN_GAP_MS (полная запись 48 Мп — это сотни мегабайт);
 *  - только когда человек не работает IDLE_MS (иначе копия снимет мазок
 *    половинкой и подвиснет ровно в момент рисования);
 *  - никогда во время генерации мира или другой занятости;
 *  - не для проекта-чанков: там свои грязные чанки и своё сохранение.
 *
 * Копия пишется не в файл карты, а в папку восстановления (main.js),
 * поэтому «не сохранил» и «потерял» перестают быть одним и тем же.
 */
(() => {
  const AF = (window.AF = window.AF || {});

  const INTERVAL_MS = 60 * 1000;      // как часто просыпается таймер
  const MIN_GAP_MS = 3 * 60 * 1000;   // не чаще одной записи в три минуты
  const IDLE_MS = 20 * 1000;          // и только после паузы в работе

  /**
   * @param {{dirty:boolean, hasMap:boolean, doc:object|null, chunkProject:boolean,
   *          generating:boolean, busy:boolean, now:number, lastAt:number,
   *          lastActivityAt:number}} s
   * @returns {boolean}
   */
  function shouldSave(s) {
    if (!s) return false;
    if (!s.dirty || !s.hasMap || !s.doc) return false;
    if (s.chunkProject) return false;
    if (s.generating || s.busy) return false;
    const now = Number(s.now) || 0;
    const last = Number(s.lastAt) || 0;
    const active = Number(s.lastActivityAt) || 0;
    if (now - last < MIN_GAP_MS) return false;
    if (now - active < IDLE_MS) return false;
    return true;
  }

  AF.Autosave = { INTERVAL_MS, MIN_GAP_MS, IDLE_MS, shouldSave };
})();
