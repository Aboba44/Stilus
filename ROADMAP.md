# Stilus · Roadmap

[English README](README.md) · [По-русски](#ru) · [История изменений](CHANGELOG.md)

Stilus aims to let one person draw a continent and then work down to individual streets on a modest laptop. It will remain free. The directions below have no fixed release dates.

## Available in 2.1.0

- Generate a world or start with an empty sheet. Edit terrain, rivers, borders, cities and labels.
- Explore tectonics and seasonal climate on generated maps. Choose how much geography to simulate.
- Try chunked projects in beta. The editor loads sections of the world on demand and saves changed chunks.

## Development priorities

| Area | What a successful change would look like |
| --- | --- |
| Large maps | A brush stroke crosses a chunk boundary without a visible seam. Reopening and exporting preserve that stroke. Memory use stays manageable on a laptop with 4 GB of RAM. |
| Cities | Buildings keep their shape on angled lots. Neighbourhoods have distinct street patterns and block sizes. |
| Geography | Rivers and lakes remain connected across chunk boundaries. Detailed climate calculations agree along shared edges. |

## Longer-term ideas

Explore editable vector coastlines, roads and borders that stay sharp when zoomed in. Let authors refine one region without moving an entire continent, and preserve hand edits when generating local detail. These ideas are still under discussion.

[Suggest a change](https://github.com/Aboba44/Stilus/issues/new/choose) · [Project design](AGENTS.md)

---

<a id="ru"></a>

# Дорожная карта Stilus

[Русский README](README.ru.md) · [История изменений](CHANGELOG.md)

Цель Stilus — дать одному человеку возможность нарисовать материк и постепенно проработать его до отдельных улиц даже на слабом ноутбуке. Редактор останется бесплатным. У направлений ниже пока нет сроков выпуска.

## Уже доступно в 2.1.0

- Генерация мира или рисование с чистого листа. Правка рельефа, рек, границ, городов и подписей.
- Тектоника и сезонный климат на сгенерированных картах. Пользователь выбирает глубину расчёта.
- Проекты с чанками в бета-режиме. Редактор подгружает участки мира по мере необходимости и сохраняет изменённые чанки.

## Приоритеты разработки

| Направление | Как проверим результат |
| --- | --- |
| Большие карты | Мазок пересекает границу чанков без шва и так же выглядит после открытия и экспорта. Редактором можно пользоваться на ноутбуке с 4 ГБ оперативной памяти. |
| Города | Дома сохраняют форму на косых участках. У районов различаются рисунок улиц и размеры кварталов. |
| География | Реки и озёра сохраняют связность на границах чанков. Подробный расчёт климата даёт согласованные результаты на стыках. |

## Идеи на будущее

Обсуждаем векторные берега, дороги и границы, которые остаются чёткими при приближении. Хотим дать автору возможность уточнять берег в пределах региона и сохранять ручные правки при генерации местных деталей.

[Предложить идею](https://github.com/Aboba44/Stilus/issues/new/choose) · [Замысел проекта](AGENTS.md) · [План городов](PLAN-CITIES.md) · [План водоёмов](PLAN-WATER.md)
