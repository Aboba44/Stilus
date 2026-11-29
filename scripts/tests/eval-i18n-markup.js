(async () => {
  // Инвариант разметки: у [data-i18n] текст совпадает с ключом и нет детей
  // (apply() заменяет textContent целиком — дети были бы стёрты).
  const I = window.AF.I18n;
  I.init({ lang: 'ru' });
  const out = { violations: [], counts: {} };

  const nodes = Array.from(document.querySelectorAll('[data-i18n]'));
  out.counts.text = nodes.length;
  for (const node of nodes) {
    const key = node.dataset.i18n;
    if (node.children.length) {
      out.violations.push('дети: ' + node.tagName.toLowerCase() + ' «' + key + '»');
      continue;
    }
    if (node.textContent !== key) {
      out.violations.push('текст ≠ ключ: «' + key + '» → «' + node.textContent + '»');
    }
  }

  const labels = Array.from(document.querySelectorAll('[data-i18n-label]'));
  out.counts.label = labels.length;
  for (const node of labels) {
    const key = node.dataset.i18nLabel;
    if (!node.children.length) {
      out.violations.push('лейбл без детей: «' + key + '»');
      continue;
    }
    const first = Array.from(node.childNodes).find((n) => n.nodeType === 3 && n.nodeValue.trim());
    if (!first) {
      out.violations.push('лейбл без текста: «' + key + '»');
      continue;
    }
    if (first.nodeValue.trim() !== key) {
      out.violations.push('лейбл ≠ ключ: «' + key + '» → «' + first.nodeValue.trim() + '»');
    }
  }

  const attrNodes = document.querySelectorAll('[data-i18n-title],[data-i18n-ph],[data-i18n-aria],[data-i18n-alt]');
  out.counts.attr = attrNodes.length;

  out.violations = out.violations.slice(0, 15);
  out.bad = out.violations.length;
  return out;
})()
