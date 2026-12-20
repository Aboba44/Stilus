'use strict';

// На входе ответ GitHub /releases/latest. Сначала проверяем оба README,
// чтобы при смене имён пакетов сохранить рабочие ссылки прошлого выпуска.
const fs = require('node:fs');

function update(release) {
  const tag = release.tag_name;
  if (release.draft || release.prerelease || !/^v\d+\.\d+\.\d+$/.test(tag)) {
    throw new Error('Ожидался опубликованный выпуск vX.Y.Z');
  }
  const version = tag.slice(1);
  const base = 'https://github.com/Aboba44/Stilus/releases/download/' + tag + '/';
  const files = [
    `Stilus-Setup-${version}.exe`, `Stilus-${version}-portable.exe`,
    `Stilus-${version}-linux-x86_64.AppImage`, `Stilus-${version}-linux-amd64.deb`,
    'SHA256SUMS.txt'
  ];
  for (const name of files) {
    if (!release.assets.some(a => a.browser_download_url === base + name &&
        a.state === 'uploaded' && a.size > 0)) throw new Error('Нет файла ' + name);
  }
  const edits = ['README.md', 'README.ru.md'].map(path => {
    const before = fs.readFileSync(path, 'utf8');
    const section = /^## (?:Download|Скачать) (\d+\.\d+\.\d+)[\s\S]*?(?=^## )/m.exec(before);
    if (!section) throw new Error('Нет раздела загрузок в ' + path);
    const block = section[0].replaceAll(section[1], version);
    for (const name of files) {
      if (!block.includes('](' + base + name + ')')) throw new Error(path + ' — ' + name);
    }
    return { path, before, after: before.replace(section[0], () => block) };
  });
  for (const { path, before, after } of edits) {
    if (before !== after) fs.writeFileSync(path, after);
  }
}

if (require.main === module) update(JSON.parse(fs.readFileSync(process.argv[2], 'utf8')));
module.exports = update;
