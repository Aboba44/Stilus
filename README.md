# Stilus

Map editor for fantasy and real-world maps: you paint land and water with a brush,
the program draws the coastline, shallows and coastal shadow by itself. A
geography-based generator builds continents, climate, rivers, mountains and
marshes; on top of that — country borders, symbols, labels and layers.

[![release](https://img.shields.io/github/v/release/Aboba44/Stilus?label=release&color=f0c96a)](https://github.com/Aboba44/Stilus/releases/latest)
[![build](https://github.com/Aboba44/Stilus/actions/workflows/build.yml/badge.svg?branch=master)](https://github.com/Aboba44/Stilus/actions/workflows/build.yml)
[![MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Windows | Linux](https://img.shields.io/badge/platform-Windows%20%7C%20Linux-informational)](https://github.com/Aboba44/Stilus/releases/latest)

**[Download the latest release](https://github.com/Aboba44/Stilus/releases/latest)** — free, MIT, alpha.

[What’s new in the 2.1.0 source tree](CHANGELOG.md) · Use the version number from the release you download in place of `<version>`.

![Generated world showing elevation, plate boundaries and directions of plate motion](docs/screenshots/tectonics.png)

| Platform | File | Notes |
| --- | --- | --- |
| Windows 10/11 x64 | `Stilus-Setup-<version>.exe` | installer: shortcuts, uninstall entry, `.wmap` association |
| Windows 10/11 x64 | `Stilus-<version>-portable.exe` | single file, no installation |
| Linux x64 | `Stilus-<version>-linux-x86_64.AppImage` | `chmod +x` and run |
| Linux x64 | `Stilus-<version>-linux-amd64.deb` | `sudo apt install ./Stilus-<version>-linux-amd64.deb` |

Windows builds are unsigned, so SmartScreen says "unknown publisher": choose
**More info → Run anyway**. Maps, settings and fonts live in `%APPDATA%\Stilus`
(Linux: `~/.config/Stilus`); install and uninstall never touch them.

## Features

- **Brushes** — paint land and water, right-click to adjust the active brush;
  coastline, shallow water and land shadow are drawn automatically.
- **World generator** — 8 world types, 7 sheet sizes (1.5–48 Mpix), plates,
  tectonics, mountain chains, rivers with width by catchment, marshes.
- **Tectonics** — inspect plates, edit boundaries and hot spots, and preview
  changes before rebuilding a generated world.
- **Climate** — choose a simplified or realistic model and one of three quality
  levels. Explore winds, rainfall, currents, biomes and seasonal water flow.
- **Cities** — preview a medieval settlement with districts, streets and buildings
  before placing it on the map.
- **Large worlds** — work on sections of a chunked project as you move the camera.
- **Countries** — draw borders freehand or with a brush, snap them to the coast,
  neighbours share one border line; thickness, dash, colour, nodes.
- **Map views** — one-click presets in the status bar: physical, political,
  biomes, hydrology, land only; save your own named presets, then rename, update
  or delete them. The view is remembered in the app settings, never written to
  the map file.
- **Symbols, labels, layers** — 11 bundled OFL fonts plus your own files, label
  bones (rotation, scale, curved baseline), layers with visibility and locks.
- **Editing** — undo, visibility panel, PNG export, `.wmap` project files and
  reproducible world generation by seed.
- **Interface** — Russian and English, follows the system language; hotkeys are
  remappable in Settings.

## Screenshots

Choose a world type, map size and seed, or start with a blank sheet.

![World creation settings with a preview of continental clusters](docs/screenshots/start.png)

Compare warm and cold ocean currents with the biomes along each coast.

![Annual ocean current atlas with flow arrows and polar ice](docs/screenshots/currents.png)

Follow tributaries downstream to the coast.

![Close-up of a branching river network and its outlet to the sea](docs/screenshots/rivers.png)

Inspect a generated city down to individual houses and gardens.

![Medieval city with winding streets, a central square and gardens](docs/screenshots/city.png)

## Run from source

Install Node.js 22.12 or later and npm. From the
repository root, run the following commands on Windows or Linux.

```bash
npm ci
npm start
```

Run `npm run check` for the standard test suite. On Windows, `npm run dist:dir`
creates an unpacked application in `dist/win-unpacked/`.

## Limits

Stilus is in alpha. Keep a backup before editing an older project.
The 48 Mpix limit applies to single sheets. Chunked projects support a
different set of tools. No macOS build, no auto-update, no code signing. The bundle
ships 4 demo symbols — connect your own asset folders for more.

## Documentation

- [Полная документация (по-русски)](docs/MANUAL.ru.md) — every feature, panel and check
- [AGENTS.md](AGENTS.md) — what the project is for and how it is built
- [docs/DEV.md](docs/DEV.md) — headless checks, builds, CI
- [docs/PREFS.md](docs/PREFS.md) — settings, reset and transfer, interface mode and scale
- [docs/GENERATOR.md](docs/GENERATOR.md) — world generator internals
- [docs/CLIMATE.md](docs/CLIMATE.md) — climate model
- [docs/CLIMATE-REFERENCE.md](docs/CLIMATE-REFERENCE.md) — climate validation
- [PLAN-CITIES.md](PLAN-CITIES.md) — city generator, current limits and roadmap
- [docs/PERF.md](docs/PERF.md) — performance measurements
- [CONTRIBUTING.md](CONTRIBUTING.md) — how to report a bug and change the code

## License

MIT. Bundled fonts are SIL OFL 1.1; demo symbols are generated by this project.
See [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
