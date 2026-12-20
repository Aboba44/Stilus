# Stilus user manual

[Download Stilus](https://github.com/Aboba44/Stilus/releases/latest) · [Русское руководство](MANUAL.ru.md) · [Ask a question](https://github.com/Aboba44/Stilus/discussions/categories/q-a)

This guide covers the desktop editor in **2.1.0**. Start with a single sheet to try all the tools. The [chunked project](#large-worlds) workflow is in beta and has a smaller set of editing tools.

[Install](#install-and-update) · [First map](#make-your-first-map) · [Controls](#controls) · [Terrain](#terrain-and-water) · [Climate](#climate-and-seasons) · [Cities](#countries-forests-and-cities) · [Symbols](#symbols-labels-and-layers) · [Export](#save-export-and-move-a-project) · [Troubleshooting](#troubleshooting)

## Install and update

Open **Assets** on the [latest release](https://github.com/Aboba44/Stilus/releases/latest). Choose one x64 package. The two source archives are for developers. No account, subscription, Node.js installation or AI service is required to run a packaged copy.

| System | Instructions |
| --- | --- |
| Windows 10 or 11 | Close Stilus. Run the file starting with `Stilus-Setup-`, choose a folder and complete the installer. It creates shortcuts and registers the `.wmap` extension. |
| Windows without installation | Run the file ending in `-portable.exe`. The program still stores preferences in your Windows profile. |
| Linux AppImage | Open a terminal in the download folder. Run `chmod +x filename.AppImage` and then `./filename.AppImage`, using the downloaded filename in both commands. |
| Debian or Ubuntu | Run `sudo apt install ./filename.deb` in the download folder, substituting the actual filename. |

Windows builds are unsigned. SmartScreen may warn you about the publisher. Check that the download came from the official release. To check file integrity, compare the result of `Get-FileHash .\filename.exe` in PowerShell or `sha256sum filename` on Linux with the matching line in `SHA256SUMS.txt`.

Updates are manual. Keep copies of your maps, project folders and libraries before upgrading. Exit Stilus and install the new version in the same location, or replace the portable executable or AppImage. There is no packaged macOS release.

## Make your first map

1. On the start screen select **Small**, **3:2** and **Continental clusters**. Enable rivers, islands and climate. For a hand-drawn map, choose the empty sheet option instead.
2. Enter a seed, for example `777`. To reproduce a world later, record the sheet dimensions, world type, layer choices, advanced settings and program version along with the seed. Save the file itself to preserve edits.
3. Click **Create world**. Once the map appears, zoom in with the wheel. Hold Space and drag to move along the shore.
4. Choose **Land** and drag a peninsula out into the sea. Hold `E` while using the land brush to cut a bay, then release it to go back to land. Use `Ctrl+Z` to undo the stroke.
5. Press `Ctrl+S` and save a `.wmap` file. Press `Ctrl+E` for a PNG you can share. Reopen the editable file with `Ctrl+O`.

![World creation screen with size, aspect ratio, world types, layers and seed](screenshots/start.png)

### Choose the starting point

- **Generated world** — Pick one of eight world types. Under the advanced options, adjust the balance between the main continent and smaller land masses, island shapes and coast detail. A saved custom world type is local to your settings. Generated maps retain their numerical parameters.
- **Blank sheet** — Paint the major land masses first. If you want to build terrain from this outline, save a copy and use **Project → World from sketch**. Review the preview before applying it. Use **Return to sketch** when available to revisit the source.
- **Large project** — Use **Project → Create a large project** for a world stored in sections. See [Large worlds](#large-worlds) before choosing it.

## Controls

The top bar groups file commands, project operations, general tools, land, water, tectonics and climate. Look to the right for the active tool's options. Drag the left edge of that panel to resize it. Double-click the edge to reset its width. The arrow at the upper left of the canvas opens the map summary.

The bottom bar shows cursor coordinates, hints, zoom and save status. It also contains **Visibility** and the map view selector. If a tool is missing, check the interface mode, the project type and whether the map has the required generated data.

| Default input | Action |
| --- | --- |
| Wheel / Space + drag | Zoom / pan |
| `Ctrl+0` or `0` | Fit the map to the window |
| `Ctrl++` / `Ctrl+-` | Zoom in / out |
| `G` or `Ctrl+G` | Toggle the grid |
| Right-click | Show options for the current tool, unless right-button panning is enabled |
| `Ctrl` + wheel, `[` and `]` | Change brush size when the corresponding brush control is active |
| `B` / `E` / `Shift+G` | Land / water / elevation |
| `R` / `L` / `M` | River / lake / marsh |
| `H` / `Q` / `C` | Pan / area selection / countries |
| `S` / `T` / `V` | Stamp a symbol / place a label / edit objects |
| `Ctrl+Z` / `Ctrl+Y` | Undo / redo in the current session |
| `Ctrl+N` / `Ctrl+O` | New map / open a map |
| `Ctrl+S` / `Ctrl+Shift+S` | Save / save as |
| `Ctrl+E` / `Ctrl+,` | Export PNG / open Appearance |
| `Esc` | Cancel the current operation, clear a selection or close a panel, depending on context |

While a text field is active, type normally. Some keys change meaning with the selection. For example, `R` rotates a selected label. To change a shortcut, open **Settings**, select the command and press the new combination. Check for conflicts because reassigning a combination removes it from its previous command.

## Terrain and water

### Coasts, elevation and selection

**Land** and **Water** change the coastline. Adjust size, strength and softness in the side panel. A broad soft brush helps block out a continent. Use a smaller, firmer brush to cut channels. The editor draws the shoreline, shadow and shallows automatically.

On an ordinary map, the drawing method selector offers a brush, lasso, rectangle and eyedropper where supported. Choose the tool first, then a method. A lasso applies the active tool inside an outline. **Area selection** (`Q`) moves part of the map. Trace a region, drag it to a new position and inspect both coastlines. The old location becomes water. Press `Esc` to clear the selection. Undo restores both locations.

Use **Elevation brush** (`Shift+G`) to raise terrain. Hold Alt to lower it. Inspect slopes with contours or elevation shading. Changing elevation and changing the land mask are distinct operations. To move a coastline, use Land or Water.

### Rivers, lakes and marshes

Generated rivers follow the relief and grow wider as tributaries join them. A lake changes the water mask. Hiding river lines leaves lakes and oceans visible.

1. Choose **River** and select the drawing mode. Place points for bends or use the freehand option. Inspect where the channel meets the sea, a lake or another river.
2. Adjust the river using its handles. Use the river eraser to remove a section. Follow the channel past junctions to check that tributaries still connect.
3. Use **Lake** to open a body of water in the land. Use **Marsh** to add wetlands. Switch off the marsh layer under Visibility if you need to inspect the land below it.

![Branches of a river converging near the coast](screenshots/rivers.png)

A warning about an uphill section or a closed basin is a geographical hint. You can keep an unusual river. After reshaping a coast, check for stale water data. Before rebuilding the climate and rivers, save a separate copy and read the prompt about manual edits.

### Plates and mountain ranges

On a generated map open **Tectonics → Plates**. Arrows show the direction of motion. Select a point in view mode to inspect a plate. In edit mode use **What’s here?** for the same inspection and press `Esc` to return to editing.

Use **Plate boundaries** to adjust a shared boundary. Inspect crust, hot spots, volcanoes and events in the other sections. Work in the draft and check the neighbouring plate before rebuilding. A draft has its own edit history. Rebuilding can change terrain, coastlines and downstream layers. Save a separate copy first.

Hiding mountain symbols changes the drawing only. Elevation still affects water and climate.

![Plate boundaries, motion and elevation](screenshots/tectonics.png)

## Climate and seasons

On a new world enable climate and select the simplified or realistic calculation. Each has three quality levels. Start with standard quality. If you only want a coastline, you can turn climate off.

- **World settings** — Adjust the equator, heat, moisture and latitude belts. Axial tilt affects seasonal contrasts. Dragging the equator changes the model. Hiding the equator changes the display.
- **Atmosphere** — Select temperature, precipitation or wind. Choose a month or the annual view. Click a location on the temperature or precipitation map for its monthly chart. The line shows temperature and the bars show precipitation.
- **Currents** — Compare warmer and cooler water in the ocean atlas. Select water temperature and click a sea or lake to examine the annual cycle. Compare the same coast in two months.
- **Inland water** — Follow seasonal water supply, snowfall and runoff. Compare a dry basin with the banks of a river. A local biome can differ from the regional climate.
- **Biomes** — Paint a local override or restore the calculated biome. Before rebuilding, check the option that protects manual edits. Switching the displayed month does not edit the map.

![Annual current atlas with warm and cold currents](screenshots/currents.png)

**Try a rain shadow.** Find a mountain belt, check the wind direction, then compare precipitation on opposite slopes in the same month. Change the month and repeat. Return to the ordinary map view when finished.

Older projects can retain a previous climate model. Save a copy before explicitly updating it. Rebuilding climate and rivers is an undoable operation within the current editing session. Undo history does not travel with the saved file.

## Countries, forests and cities

**Countries** (`C`). Outline a territory freehand or click to place points. Close the boundary near the start. Snap a boundary to the coast where appropriate. Neighbouring countries can share a border. Inspect both sides after moving a shared node. Adjust line weight, colour and dashes, then switch to the political view to check readability.

**Forest**. Select the forest tool and check the tree library before painting. Adjust density on a small test area. Compare the result at close range and at the scale you intend to export. For individually positioned trees, use symbols on a regular sheet.

**City**. Choose a location and inspect the preview. Try changing one setting at a time. Size affects the footprint, density affects how much of the available land is developed, and the seed changes the layout. Check the street network, districts and the relationship between gates, bridges and surrounding terrain. Place the city once you are satisfied. Both ordinary maps and chunked projects support cities.

![Medieval city preview with streets, squares and gardens](screenshots/city.png)

## Symbols, labels and layers

### Use a symbol library

1. Choose **Symbol** (`S`). Press `Y` to open the large browser. Filter by category or search by name. Click a tile to choose it, or press `Esc` to close the browser.
2. Use the size control or `[` and `]`. Click once to place a symbol or drag to distribute copies along a path. Variation in size and angle helps break up repeated shapes. Undo removes a continuous stroke as one operation.
3. Choose **Edit** (`V`) to select placed objects. Drag to move them, use arrow keys for fine positioning or hold Shift with an arrow for larger steps. Use `Ctrl+D` to duplicate or `Del` to remove the selection.

Four demonstration symbols ship with Stilus. Choose your own asset folder in the library to add more. Keep the folder structure stable. Refresh the library after adding files. A missing image may be a path problem, so restore the original folder before deleting any stamps.

### Label a river

Choose **Label** (`T`), click near the river and type a name in the side panel. Enter starts another line. Set the font, size, colour and outline. Use the corner handles to resize and the rotation handle to align the label with the river. Enable the three curve handles and drag the middle one to bend the baseline. All lines in a multiline label share the same curve.

Stilus includes eleven font families. Add TTF, OTF, WOFF or WOFF2 files for custom type. Maps reference a custom font by ID. Install it in Stilus on the destination computer too. Missing fonts fall back to PT Serif.

### Organise the map

- The layer stack controls symbols and labels. Create a layer for place names and another for decorative symbols. Select the active layer before placing objects. If it is locked or hidden, check where new objects are going.
- Move layers up and down to change their stacking order. Use the eye to hide a layer, the lock to protect it from edits and the opacity slider to fade it. Move selected objects to the active layer when reorganising.
- **Visibility** controls geographical features as well as symbols and labels. If a river disappears, check the river toggle before redrawing it.
- Use the map view selector to switch between physical, political, biome and water views. Save a named view to return to a useful combination of layers. View preferences are local to the application.

## Appearance and settings

Open **Appearance** with `Ctrl+,`. Start from a palette, then adjust land, sea, shore, river and frame colours. Zoom in to inspect the shallows before judging the whole sheet. Custom land and water textures repeat across the map. Check for visible tile boundaries at several zoom levels. A saved map embeds the normalised textures it uses.

Open **Settings** to change language, interface scale, tool availability, mouse behaviour and shortcuts. The simpler interface hides advanced options. Switch back to the full set to access them. Changing the interface mode does not erase map data.

Export preferences to JSON before moving between computers. Import the file from Settings. Use a section reset if only one group of preferences needs restoring. Settings transfer does not copy your maps or asset library. Before a reset or import, Stilus keeps preference backups in the profile's `backups` folder.

## Save, export and move a project

| Goal | What to keep |
| --- | --- |
| Edit an ordinary map later | Save the `.wmap` file with `Ctrl+S`. Use **Save as** to branch off a separate copy. |
| Send an image | Choose **Export PNG** (`Ctrl+E`). Check visibility and layer opacity first. A PNG does not contain editable layers. |
| Continue on another computer | Transfer your map plus any external symbol libraries and custom fonts you have permission to copy. Reconnect the folders in the new profile. |
| Back up a chunked world | Save, close the project and copy the complete directory, including `index.json`, `chunks` and any other project files. |

On Windows the default profile is `%APPDATA%\Stilus`. On Linux it is `~/.config/Stilus`. Your saved maps are wherever you chose to save them. Back up the profile and projects separately. If prompted to recover work after an interruption, inspect the recovered map and save a copy before replacing your original.

## Large worlds

A single sheet supports up to 48 megapixels and 16,384 pixels per side. Both limits apply. A chunked project stores the world in a folder and loads sections around the camera. Each base chunk covers 1,024 × 1,024 pixels. The editor joins the sections on screen and during export.

### Start or convert a project

1. Choose **Project → Create a large project**. Select a width of 8,192, 16,384 or 32,768 pixels and an aspect ratio. Height is rounded to a multiple of 256. At 2:1, the largest width gives a 32,768 × 16,384 world.
2. Choose the world type and seed. Adjust land share, islands, coasts and the advanced shape controls. Click **Build preview** to review the overall distribution of land.
3. Choose **Choose folder and create**. Wait for the editor to finish writing the project before moving the directory.

To convert a regular map, open the `.wmap`, save the original and select **Project → Save as chunk project (beta)**. The editor switches to the new project. Keep the original if you need to return to the full tool set.

To reopen a project choose **Open chunk project (beta)** on the start screen or under **Project**. Select the directory containing `index.json` and `chunks`.

### Work across boundaries

Pan, land, water, lake, forest, city and area selection are available for canvas editing. The manual river and country border tools are outside this set. Plan those edits before conversion. Layers carried over from a single sheet can be visible without being editable.

Paint across a boundary normally. Save with `Ctrl+S` to write modified chunks. **Export PNG** writes the full image in strips. Make sure the destination has enough space. A viewer decoding a 32,768 × 32,768 image at four bytes per pixel needs 4 GiB just for those pixels. The compressed file can be much smaller.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Double-clicking a map opens another program | Use **Open with** on Windows, or open the file from Stilus with `Ctrl+O`. The portable version does not install a file association. |
| A folder does not open as a map | Choose **Open chunk project** and point to the project root. Restore missing files from the same backup. |
| Right-click moves the canvas | Check right-button panning under mouse settings. Turn it off to use the brush menu. |
| A tool is disabled | Check the project format, interface mode and available layers. Try an ordinary generated map with the full tool set. |
| A symbol or label is missing | Check the map view, layer visibility and opacity, then check the external asset folder or font. |
| The map is slow | Start with a smaller sheet, reduce climate calculation quality and compare the same seed. Large exports may take longer than drawing the visible area. |
| You need to report a crash | Record the version, operating system, steps, map size, seed and layer settings. Use a separate test map if a file is needed. |

**Reports are public.** Never post an unedited `settings.json`, a full log or a private map. Settings may contain local paths to recent maps and libraries. Remove identifying information before sharing text or screenshots.

[Ask a question](https://github.com/Aboba44/Stilus/discussions/categories/q-a) · [Share a map](https://github.com/Aboba44/Stilus/discussions/categories/show-and-tell) · [Report a bug](https://github.com/Aboba44/Stilus/issues/new/choose) · [Source setup](../README.md#run-from-source) · [Licences](../THIRD-PARTY-NOTICES.md)
