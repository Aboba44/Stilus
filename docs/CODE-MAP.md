# Карта кода Stilus

> Сгенерировано `npm run code-map` (`scripts/code-map.js`); руками не править.
> Номера строк действительны на момент генерации — после крупных правок перегенерировать.

**Как пользоваться:** найти нужный раздел → `grep -n "имя" файл` → читать диапазон
через `offset`/`limit`. Файл целиком не читать: это десятки тысяч токенов.

| Файл | Строк | Символов | ≈токенов целиком |
|---|---|---|---|
| `app.js` | 6678 | 231670 | ~64353 |
| `worldgen.js` | 1726 | 70264 | ~19518 |
| `view.js` | 1115 | 39308 | ~10919 |
| `mapdoc.js` | 1054 | 39988 | ~11108 |
| `hydro.js` | 1031 | 34230 | ~9508 |
| `appearance.js` | 366 | 12043 | ~3345 |
| `worlddoc.js` | 230 | 8325 | ~2313 |
| `fonts.js` | 164 | 5556 | ~1543 |

## app.js — 6678 строк

- 229–370 (142 стр.) **утилиты** — `setDirty`:231, `busy`:239, `setBusyText`:244, `idle`:248, `updateMeta`:252, `unionRect`:277, `requestFlush`:288, `flush`:294, `drawScene`:318
- 371–570 (200 стр.) **карта** — `extractRect`:373, `restoreRect`:384, `newMap`:392, `commitStroke`:440, `undo`:463, `redo`:472, `applyEntry`:481
- 571–668 (98 стр.) **генератор** — `generateWorld`:578, `buildWorldHydro`:615, `rebuildHydro`:636
- 669–1257 (589 стр.) **ручная вода** — `cloneHydro`:676, `ensureHydro`:681, `nextHydroId`:700, `updateHydroStats`:707, `preserveHandHydro`:735, `markHydroStale`:757, `hydroFeature`:765, `selectedWater`:774, `hydroBounds`:780, `pointInPoly`:798, `distToSegmentSq`:810, `waterHitAt`:822, `selectWater`:852, `startWaterDraw`:869 … ещё 19
- 1258–1301 (44 стр.) **кисть** — `worldFromEvent`:1260, `trackPointer`:1265, `brushOpts`:1272, `startPaint`:1281, `paintTo`:1290
- 1302–1676 (375 стр.) **события** — `onPointerDown`:1304, `onPointerMove`:1488, `onPointerUp`:1586, `onWheel`:1665
- 1677–1893 (217 стр.) **штампы** — `snapshotStamps`:1681, `commitStamps`:1686, `stampIndexAt`:1696, `selectedStamp`:1718, `isSelected`:1723, `selectedStamps`:1727, `pruneSelection`:1734, `stampBounds`:1741, `stampsInRect`:1763, `addStamp`:1773, `editSelected`:1801, `selectionCenter`:1814, `transformSelected`:1825, `deleteSelection`:1852 … ещё 2
- 1894–2679 (786 стр.) **слои и надписи** — `normalizeMapLayers`:1898, `resetMapLayers`:1919, `nextLayerIdFromLayers`:1925, `layerById`:1934, `layerOf`:1939, `activeMapLayer`:1943, `layerForNewObject`:1950, `labelMeasure`:1957, `measureLabelDim`:1962, `normalizeBones`:1966, `boneRange`:1975, `labelFrameDims`:1985, `labelBounds`:2000, `labelAt`:2026 … ещё 33
- 2680–2762 (83 стр.) **оформление** — `paletteColor`:2687, `queueAppearance`:2707, `setMapPalette`:2724, `setMapColor`:2734, `applyMapPreset`:2744, `setMapShore`:2748, `applyMapStyle`:2756
- 2763–2831 (69 стр.) **текстуры карты** — `loadImage`:2765, `normalizeTextureImage`:2778, `makeTextureEntry`:2811, `applyTexturesToDoc`:2825
- 2832–3017 (186 стр.) **личная библиотека текстур** — `loadTextureLibrary`:2834, `saveTextureToLibrary`:2847, `libraryItemById`:2866, `applyLibraryTexture`:2870, `deleteLibraryTexture`:2901, `chooseLibraryTexture`:2916, `renderTextureLibrary`:2935
- 3018–3137 (120 стр.) **последнее оформление карты** — `lastAppearancePayload`:3020, `scheduleLastAppearanceSave`:3039, `saveLastAppearanceNow`:3048, `loadLastAppearance`:3059, `chooseMapTexture`:3106, `clearMapTexture`:3129
- 3138–3298 (161 стр.) **тема интерфейса** — `updateViewTheme`:3140, `applyUiThemeToApp`:3152, `setUiColor`:3158, `applyUiPreset`:3170, `scheduleThemeSave`:3182, `saveThemeNow`:3190, `loadTheme`:3200, `chooseUiTexture`:3213, `clearUiTexture`:3239, `resetMapAppearance`:3251, `resetUiAppearance`:3269, `applyLoadedAppearance`:3278
- 3299–3724 (426 стр.) **разметка ателье** — `fillSection`:3301, `makeColorRow`:3322, `makeRange`:3350, `makeSelect`:3383, `makeTextureCard`:3404, `buildMapPresets`:3444, `buildMapPreview`:3474, `buildMapColors`:3498, `buildMapTextures`:3524, `buildAtmosphere`:3572, `buildUiPresets`:3612, `buildUiColors`:3642, `buildUiTexture`:3654, `buildCustomizer`:3713
- 3725–3819 (95 стр.) **синхронизация UI** — `syncMapStyleControls`:3727, `syncTextureCards`:3747, `syncMapControls`:3759, `syncUiControls`:3781, `syncCustomizer`:3813
- 3820–3908 (89 стр.) **превью** — `schedulePreview`:3822, `renderMapPreview`:3828, `renderMapPreviewInner`:3839, `switchCustomizeTab`:3874, `openCustomize`:3891, `closeCustomize`:3902
- 3909–3940 (32 стр.) **выход из программы** — `openExitPrompt`:3911, `closeExitPrompt`:3922, `answerExit`:3928
- 3941–4007 (67 стр.) **кнопки окна в шапке** — `setWindowMaximized`:3943, `updateHint`:3971
- 4008–4099 (92 стр.) **инструменты и режимы** — `syncPanelModes`:4031, `setToolsOpen`:4045, `setWaterFlyout`:4054, `setTool`:4062, `updateZoomLabel`:4090, `zoomBy`:4094
- 4100–4437 (338 стр.) **файлы** — `saveMap`:4102, `openMapData`:4182, `openMap`:4353, `openMapFromShell`:4363, `exportPng`:4371
- 4438–4522 (85 стр.) **старт-экран математика листа** — `fitSheet`:4447, `sheetFromArea`:4470, `matchAspect`:4475, `matchStep`:4484, `ratioLabel`:4499, `mpLabel`:4514, `estimateSeconds`:4519
- 4523–4901 (379 стр.) **построение и синхронизация стартового экрана** — `makeChip`:4525, `renderStartScreen`:4533, `applyAspect`:4595, `applyStep`:4607, `applyLegacy`:4618, `applyType`:4630, `onSheetInput`:4643, `commitSheet`:4674, `swapSheet`:4688, `syncSheetChips`:4698, `syncSheetPreview`:4712, `sheetInvalid`:4730, `syncSheetNote`:4736, `syncLayerUI`:4761 … ещё 9
- 4902–4954 (53 стр.) **память настроек новой карты (%APPDATA%\Stilus\settings.json)** — `saveNewMapOptions`:4904, `loadNewMapOptions`:4919
- 4955–5368 (414 стр.) **инициализация панели «Надписи» и «Слои»** — `populateFontOptions`:4962, `renderUserFonts`:4988, `addUserFonts`:5013, `removeUserFont`:5051, `syncLabelPanel`:5069, `renderLayerPanel`:5125, `setActiveLayer`:5217, `renameLayer`:5224, `addLayer`:5266, `moveLayer`:5285, `deleteLayer`:5299, `moveSelectionToLayer`:5338
- 5369–6122 (754 стр.) **обработчики интерфейса** — `bind`:5373, `bindToolbar`:5389, `bindBrushes`:5436, `bindPlateEditor`:5458, `bindLabelPanel`:5509, `bindLayerPanel`:5634, `bindAssetPanel`:5659, `bindStartScreen`:5685, `bindDialogs`:5716, `bindCanvasInput`:5727, `bindHotkeys`:5751, `bindShellEvents`:6001, `adjustBrush`:6022, `adjustSize`:6030 … ещё 2
- 6123–6678 (556 стр.) **плиты** — `plateSpeed`:6127, `plateAngleDeg`:6131, `syncPlatePanel`:6135, `selectPlate`:6186, `openPlateEditor`:6197, `closePlateEditor`:6230, `plateHitAt`:6255, `movePlateDrag`:6281, `addPlate`:6306, `deletePlate`:6331, `applyPlateEdits`:6347, `togglePlates`:6428, `fitView`:6445, `handleAction`:6451 … ещё 1

## worldgen.js — 1726 строк

- 1–454 (454 стр.) начало файла — `mulberry32`:91, `boxBlurF32`:107, `coastOffset`:144, `addCoastRoughness`:190, `generate`:430
- 455–458 (4 стр.) **скопления и материки**
- 459–654 (196 стр.) **1. плиты**
- 655–1099 (445 стр.) **2. скелет суши**
- 1100–1103 (4 стр.) **3. поле суши**
- 1104–1213 (110 стр.) **2.5. шероховатость**
- 1214–1520 (307 стр.) **4. маска, высоты, реки**
- 1521–1726 (206 стр.) **5. реки и озёра** — `countRivers`:1715

## view.js — 1115 строк

- 1–443 (443 стр.) начало файла — `measureLabel`:28, `drawLabel`:49, `boneRange`:132
- 444–1115 (672 стр.) **draw**

## mapdoc.js — 1054 строк

- 16–90 (75 стр.) **шум** — `hash2`:18, `smoothStep01`:25, `noise2`:29, `fbm2`:43, `sampleTexture`:51, `blendChannel`:81
- 91–121 (31 стр.) **преобразование** — `dt1d`:97
- 122–145 (24 стр.) **палитры** — `hexToRgb`:131, `mixRgb`:138, `shade`:142
- 146–247 (102 стр.) **MapDoc**
- 248–423 (176 стр.) **рендер**
- 424–537 (114 стр.) **вода**
- 538–575 (38 стр.) **рябь воды**
- 576–599 (24 стр.) **рваный край: пиксель за контуром листа просто прозрачен**
- 600–659 (60 стр.) **море**
- 660–719 (60 стр.) **суша**
- 720–733 (14 стр.) **вода: реки и озёра поверх суши, под линией берега**
- 734–743 (10 стр.) **линия берега**
- 744–780 (37 стр.) **виньетка по краям листа**
- 781–851 (71 стр.) **кисть**
- 852–889 (38 стр.) **служебное**
- 890–1054 (165 стр.) **вода (гидросеть)** — `hydroUnion`:898, `hydroUnion2`:907, `hydroStroke`:914, `hydroFill`:981

## hydro.js — 1031 строк

- 30–73 (44 стр.) **шум** — `hash2`:34, `vnoise`:42, `fbm`:56, `ridged`:70
- 74–122 (49 стр.) **куча** — `Heap`:76
- 123–240 (118 стр.) **решётка** — `pickCell`:126, `sampleLand`:130, `distanceToSea`:143, `boxBlur`:172, `buildElevation`:203
- 241–296 (56 стр.) **заполнение впадин** — `priorityFlood`:248
- 297–369 (73 стр.) **сток** — `flowNetwork`:300
- 370–421 (52 стр.) **озёра** — `findDepressions`:372
- 422–614 (193 стр.) **полигон по изолинии** — `sampleElev`:424, `lakePolygon`:442
- 615–720 (106 стр.) **геометрия** — `smoothOpen`:617, `smoothClosed`:634, `simplify`:651, `meander`:691, `polygonArea`:711
- 721–776 (56 стр.) **сборка** — `build`:727
- 777–871 (95 стр.) **порог «это уже река»: доля площади суши в водосборе** — `trace`:818
- 872–923 (52 стр.) **озёра: полигон, уровень, сток**
- 924–996 (73 стр.) **реки: упрощение, сглаживание, извилистость**
- 997–1031 (35 стр.) **файл** — `toJSON`:999, `fromJSON`:1014

## appearance.js — 366 строк

- 18–46 (29 стр.) **стиль карты** — `normalizeMapStyle`:31
- 47–83 (37 стр.) **цвета** — `hexToRgb`:49, `rgbToHex`:57, `mixRgb`:61, `mixHex`:65, `hexToRgba`:69, `luminance`:74
- 84–189 (106 стр.) **рваный край** — `hash1`:86, `noise1`:93, `tearAmount`:101, `tearInset`:108, `isTornOut`:118, `traceTear`:136, `applyTearMask`:177
- 190–366 (177 стр.) **тема интерфейса** — `normalizeUiTheme`:255, `themeCss`:272, `applyUiTheme`:333

## worlddoc.js — 230 строк

- 75–105 (31 стр.) **оформление**
- 106–177 (72 стр.) **чанки**
- 178–230 (53 стр.) **рендер**

## fonts.js — 164 строк

- 1–164 (164 стр.) начало файла — `byId`:51, `family`:58, `list`:64, `resolveId`:69, `prettify`:74, `register`:81, `refresh`:106, `preloadBundled`:137, `init`:147, `customCount`:157
