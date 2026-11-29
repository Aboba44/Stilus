(async () => {
  // Английский интерфейс: что перевелось, а что осталось русским.
  // Остатки — это строки, собранные в JS, их и предстоит перевести.
  const I = window.AF.I18n;
  const out = { left: [], counts: {} };
  out.bootMode = I.getMode();
  out.bootLang = I.getLang();
  const CYR = /[\u0400-\u04FF]/;
  const collect = () => {
    const seen = new Set();
    const list = [];
    for (const node of document.querySelectorAll('body *')) {
      if (node.children.length) continue;
      const text = (node.textContent || '').trim();
      if (!text || !CYR.test(text)) continue;
      if (seen.has(text)) continue;
      seen.add(text);
      list.push(text.slice(0, 60));
    }
    return list;
  };
  out.leftAtBoot = collect().length;
  I.init({ lang: 'en' });
  out.left = collect();
  out.counts.left = out.left.length;
  out.counts.translated = document.querySelectorAll('[data-i18n]').length;
  out.startTitle = document.querySelector('.start-sub').textContent.slice(0, 40);
  out.create = document.getElementById('start-create').textContent;
  out.landTool = document.querySelector('[data-tool="land"]').textContent.trim();
  out.left = out.left.slice(0, 12);
  return out;
})()
