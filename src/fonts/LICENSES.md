# Шрифты в Stilus

В папке `src/fonts/` лежат шрифты, которые программа показывает в списке
«Надписи → Шрифт». Все они распространяются по **SIL Open Font License 1.1**
(OFL). Это не «шрифты без авторского права»: авторство у них есть и указано
ниже. Но лицензия разрешает бесплатно использовать шрифты в любых программах,
встраивать их, изменять и передавать вместе с приложением — в том числе
коммерчески. Запрещено только продавать сами шрифты отдельно и убирать из них
уведомление об авторстве.

Полные тексты лицензий — в папке [`licenses/`](licenses/), по файлу на семейство.
Исходники скачаны из официального репозитория Google Fonts:
<https://github.com/google/fonts>.

| Семейство | Файлы | Автор / copyright | Лицензия |
|---|---|---|---|
| **PT Serif** | `pt-serif-*.ttf` | © 2010 ParaType Ltd. (paratype.com/public) | [ptserif-OFL.txt](licenses/ptserif-OFL.txt) |
| **PT Sans** | `pt-sans-*.ttf` | © 2010 ParaType Ltd. (paratype.com/public) | [ptsans-OFL.txt](licenses/ptsans-OFL.txt) |
| **Old Standard TT** | `old-standard-*.ttf` | © 2011 The Old Standard Project Authors (amkryukov@gmail.com) | [oldstandardtt-OFL.txt](licenses/oldstandardtt-OFL.txt) |
| **Playfair Display** | `playfair-display*.ttf` | © 2017 The Playfair Display Project Authors | [playfairdisplay-OFL.txt](licenses/playfairdisplay-OFL.txt) |
| **Cormorant** | `cormorant*.ttf` | © 2015 The Cormorant Project Authors (CatharsisFonts) | [cormorant-OFL.txt](licenses/cormorant-OFL.txt) |
| **Alegreya** | `alegreya*.ttf` | © 2011 The Alegreya Project Authors (Huerta Tipográfica) | [alegreya-OFL.txt](licenses/alegreya-OFL.txt) |
| **Yeseva One** | `yeseva-one.ttf` | © 2012 The Yeseva One Project Authors (lemonad@jovanny.ru) | [yesevaone-OFL.txt](licenses/yesevaone-OFL.txt) |
| **Forum** | `forum.ttf` | © 2011 Denis Masharov | [forum-OFL.txt](licenses/forum-OFL.txt) |
| **Caveat** | `caveat.ttf` | © 2014 The Caveat Project Authors | [caveat-OFL.txt](licenses/caveat-OFL.txt) |
| **Marck Script** | `marck-script.ttf` | © 2011 Denis Masharov, Marck Fogel | [marckscript-OFL.txt](licenses/marckscript-OFL.txt) |
| **Podkova** | `podkova.ttf` | © 2011 The Podkova Project Authors (Cyreal) | [podkova-OFL.txt](licenses/podkova-OFL.txt) |

Все перечисленные семейства проверены на кириллицу: буквы `А–я`, `Ё`, `ё`,
`«»` и тире есть в каждом файле.

## Свои шрифты пользователя

Пользователь может добавить любой свой `.ttf`, `.otf`, `.woff` или `.woff2`
кнопкой «＋ Добавить шрифт» в панели «Надписи». Файлы копируются в личную папку
`%APPDATA%\Stilus\fonts` и **не попадают** ни в git, ни в релиз. Ответственность
за право использовать такой шрифт лежит на пользователе.

## Почему не «совсем без копирайта»

Шрифты без каких-либо условий почти не встречаются среди качественных
кириллических семейств. OFL — самый близкий к «делай что хочешь» вариант:
единственные ограничения касаются продажи шрифта как отдельного товара и
сохранения уведомления об авторстве. Для карт, PNG и коммерческих проектов
пользователя это ничего не меняет.
