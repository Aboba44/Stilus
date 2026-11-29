# Сторонние материалы и лицензии

Код Stilus распространяется по MIT (см. [`LICENSE`](LICENSE)). Ниже — то, что
написано не нами или написано нами, но лежит под отдельными условиями.

## Шрифты

11 семейств в `src/fonts/` — все под SIL Open Font License 1.1:

- PT Serif, PT Sans;
- Old Standard TT;
- Playfair Display;
- Cormorant;
- Alegreya;
- Yeseva One;
- Forum;
- Caveat;
- Marck Script;
- Podkova.

Полные тексты лицензий лежат рядом со шрифтами: `src/fonts/licenses/`. Список
авторов и семейств — `src/fonts/LICENSES.md`. Эти файлы **нельзя удалять** при
распространении сборки; добавлять шрифты без свободной лицензии — тоже нельзя.

## Демо-символы

`assets-samples/` (дерево, две горы, город) сгенерированы скриптом проекта
`scripts/make-sample-assets.js` и принадлежат проекту; распространяются вместе
с ним.

## Чужие библиотеки символов

В репозиторий, релизы и архивы **не попадают** чужие наборы спрайтов, скачанные
без разрешения авторов. Они живут только в пользовательской папке
`%APPDATA%\Stilus\assets` (на Linux — `~/.config/Stilus/assets`) и в git не
кладутся. Подробности и порядок проверки — `AGENTS.md` §16.

## Electron и Chromium

Сборка содержит Electron. Его лицензия — `LICENSE.electron.txt` и
`LICENSES.chromium.html` в папке установки.
