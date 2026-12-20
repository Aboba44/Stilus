![Stilus — open-source map editor](docs/screenshots/stilus-banner.jpg)

**English** · [Русский](README.ru.md)　|　[User manual](docs/MANUAL.en.md) · [Roadmap](ROADMAP.md) · [Releases](https://github.com/Aboba44/Stilus/releases) · [Report a bug](https://github.com/Aboba44/Stilus/issues/new/choose)

# Stilus

A free, open-source map editor for Windows and Linux. Sketch a coastline by hand or generate a world, follow a river to the sea and build a town at its mouth. Stilus runs locally, with no account or subscription.

**AI wrote all of the code for Stilus.** The project's creator conceived the editor and directs its development. The world generator runs on your computer and needs no AI service.

## Download 2.1.0 · Alpha

[![Windows installer](https://img.shields.io/badge/Windows-Installer-14736f?style=for-the-badge)](https://github.com/Aboba44/Stilus/releases/download/v2.1.0/Stilus-Setup-2.1.0.exe)
[![Windows portable](https://img.shields.io/badge/Windows-Portable-a07a3d?style=for-the-badge)](https://github.com/Aboba44/Stilus/releases/download/v2.1.0/Stilus-2.1.0-portable.exe)
[![Linux AppImage](https://img.shields.io/badge/Linux-AppImage-14736f?style=for-the-badge)](https://github.com/Aboba44/Stilus/releases/download/v2.1.0/Stilus-2.1.0-linux-x86_64.AppImage)
[![Debian and Ubuntu](https://img.shields.io/badge/Linux-DEB-a07a3d?style=for-the-badge)](https://github.com/Aboba44/Stilus/releases/download/v2.1.0/Stilus-2.1.0-linux-amd64.deb)

All builds are **x64**. [Latest release and installation instructions](https://github.com/Aboba44/Stilus/releases/latest) · [SHA-256 checksums](https://github.com/Aboba44/Stilus/releases/download/v2.1.0/SHA256SUMS.txt)

- **Windows 10/11** — The installer adds shortcuts and registers `.wmap` files. Choose Portable to run without installing. Windows builds are unsigned and may trigger a SmartScreen warning.
- **Linux** — Make the AppImage executable with `chmod +x Stilus-2.1.0-linux-x86_64.AppImage` or install the Debian package with `sudo apt install ./Stilus-2.1.0-linux-amd64.deb`.

Keep a backup before editing an older project. Updates are manual. There is no macOS build.

## Your first map

1. Choose **Small** and **Continental clusters**. Keep rivers and climate enabled, then click **Create world**. For a blank canvas, select **Empty sheet** instead.
2. Use **Land** and **Water** to reshape the coast. Right-click the canvas to adjust your brush. Stilus draws the shoreline, shallows and shadows as you paint.
3. Press **Ctrl+S** to save an editable `.wmap` file. Export a PNG to share the finished map.

<details>
<summary>See the world creation screen</summary>

![Map proportions, sheet size, world type, layers and seed](docs/screenshots/start.png)

</details>

## Explore a world

### From plates to coastlines

Inspect plate motion, move a hot spot or bend a boundary in a draft before rebuilding the world. Use elevation shading and contours to see where mountain chains rise.

![Twelve tectonic plates with direction arrows and an elevation legend](docs/screenshots/tectonics.png)

### Follow heat and water

Compare ocean currents across seasons, then check rainfall on opposite sides of a mountain range. Choose a simplified or realistic climate model and one of three quality levels. You can also leave climate off.

![Warm and cold currents in the annual ocean atlas](docs/screenshots/currents.png)

Trace tributaries to the coast. Edit a river point by point, adjust its course or erase a section.

![Tributaries joining a wide river near the coast](docs/screenshots/rivers.png)

### Place a city

Preview a medieval settlement down to individual houses and gardens. Draw borders shared by neighbouring countries, add symbols and curve labels along the coast. Switch between political, physical and biome views without redrawing the map.

![A generated medieval town with a central square and winding streets](docs/screenshots/city.png)

## Project formats

| Format | When to use it |
| --- | --- |
| Single sheet · `.wmap` | Start here for the full editor. Choose from eight world types and seven sheet sizes up to 48 megapixels. |
| Chunked project · beta | Work on a large map in sections. Stilus loads the area around the camera and saves changed chunks. Create worlds up to 32,768 pixels wide and export full-size PNGs. [Check available tools](docs/MANUAL.en.md#large-worlds) before converting. Back up the entire project folder. |

The interface is available in English and Russian. Remap shortcuts in Settings. Four demo symbols and eleven font families are included. You can also use your own libraries.

## Run from source

Install Node.js 22.12 or later and npm. Run these commands from the repository root.

```bash
npm ci
npm start
```

Run `npm run check` for the standard tests. On Windows, `npm run dist:dir` builds an unpacked app in `dist/win-unpacked/`.

## Documentation and contributions

[Roadmap](ROADMAP.md) · [Contributing](CONTRIBUTING.md) · [Issues and ideas](https://github.com/Aboba44/Stilus/issues/new/choose)

[Ask a question](https://github.com/Aboba44/Stilus/discussions/categories/q-a) · [Suggest an idea](https://github.com/Aboba44/Stilus/discussions/categories/ideas) · [Share your map](https://github.com/Aboba44/Stilus/discussions/categories/show-and-tell)

[English manual](docs/MANUAL.en.md) · [Русское руководство](docs/MANUAL.ru.md)

Additional documentation in Russian

- [Settings](docs/PREFS.md) · [Changelog](CHANGELOG.md)
- [World generation](docs/GENERATOR.md) · [Climate](docs/CLIMATE.md) · [Climate validation](docs/CLIMATE-REFERENCE.md) · [Cities](PLAN-CITIES.md)
- [Development and builds](docs/DEV.md) · [Performance](docs/PERF.md) · [Project design](AGENTS.md)

Stilus is free under the [MIT License](LICENSE). Fonts use SIL OFL 1.1. See [third-party notices](THIRD-PARTY-NOTICES.md).
