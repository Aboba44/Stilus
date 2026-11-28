# Карта кода Stilus

> Сгенерировано `npm run code-map` (`scripts/code-map.js`); руками не править.
> Номера строк действительны на момент генерации — после крупных правок перегенерировать.

**Как пользоваться:** найти нужный раздел → `grep -n "имя" файл` → читать диапазон
через `offset`/`limit`. Файл целиком не читать: это десятки тысяч токенов.

| Файл | Строк | Символов | ≈токенов целиком |
|---|---|---|---|
| `app.js` | 6651 | 231489 | ~64303 |
| `worldgen.js` | 1726 | 71989 | ~19997 |
| `view.js` | 1115 | 39308 | ~10919 |
| `hydro.js` | 1042 | 35819 | ~9950 |
| `mapdoc.js` | 985 | 37756 | ~10488 |
| `appearance.js` | 366 | 12043 | ~3345 |
| `worlddoc.js` | 230 | 8325 | ~2313 |
| `fonts.js` | 164 | 5556 | ~1543 |

## app.js — 6651 строк

- 229–371 (143 стр.) **утилиты** — `setDirty`:231, `busy`:239, `setBusyText`:244, `idle`:248, `updateMeta`:252, `unionRect`:278, `requestFlush`:289, `flush`:295, `drawScene`:319
- 372–571 (200 стр.) **карта** — `extractRect`:374, `restoreRect`:385, `newMap`:393, `commitStroke`:441, `undo`:464, `redo`:473, `applyEntry`:482
- 572–671 (100 стр.) **генератор** — `generateWorld`:579, `buildWorldHydro`:616, `rebuildHydro`:639
- 672–1214 (543 стр.) **ручная вода** — `cloneHydro`:679, `ensureHydro`:684, `nextHydroId`:702, `updateHydroStats`:709, `preserveHandHydro`:734, `markHydroStale`:749, `hydroFeature`:757, `selectedWater`:766, `hydroBounds`:772, `distToSegmentSq`:790, `waterHitAt`:802, `selectWater`:826, `startWaterDraw`:843, `appendWaterPoint`:854 … ещё 16
- 1215–1258 (44 стр.) **кисть** — `worldFromEvent`:1217, `trackPointer`:1222, `brushOpts`:1229, `startPaint`:1238, `paintTo`:1247
- 1259–1633 (375 стр.) **события** — `onPointerDown`:1261, `onPointerMove`:1445, `onPointerUp`:1543, `onWheel`:1622
- 1634–1850 (217 стр.) **штампы** — `snapshotStamps`:1638, `commitStamps`:1643, `stampIndexAt`:1653, `selectedStamp`:1675, `isSelected`:1680, `selectedStamps`:1684, `pruneSelection`:1691, `stampBounds`:1698, `stampsInRect`:1720, `addStamp`:1730, `editSelected`:1758, `selectionCenter`:1771, `transformSelected`:1782, `deleteSelection`:1809 … ещё 2
- 1851–2636 (786 стр.) **слои и надписи** — `normalizeMapLayers`:1855, `resetMapLayers`:1876, `nextLayerIdFromLayers`:1882, `layerById`:1891, `layerOf`:1896, `activeMapLayer`:1900, `layerForNewObject`:1907, `labelMeasure`:1914, `measureLabelDim`:1919, `normalizeBones`:1923, `boneRange`:1932, `labelFrameDims`:1942, `labelBounds`:1957, `labelAt`:1983 … ещё 33
- 2637–2719 (83 стр.) **оформление** — `paletteColor`:2644, `queueAppearance`:2664, `setMapPalette`:2681, `setMapColor`:2691, `applyMapPreset`:2701, `setMapShore`:2705, `applyMapStyle`:2713
- 2720–2788 (69 стр.) **текстуры карты** — `loadImage`:2722, `normalizeTextureImage`:2735, `makeTextureEntry`:2768, `applyTexturesToDoc`:2782
- 2789–2974 (186 стр.) **личная библиотека текстур** — `loadTextureLibrary`:2791, `saveTextureToLibrary`:2804, `libraryItemById`:2823, `applyLibraryTexture`:2827, `deleteLibraryTexture`:2858, `chooseLibraryTexture`:2873, `renderTextureLibrary`:2892
- 2975–3094 (120 стр.) **последнее оформление карты** — `lastAppearancePayload`:2977, `scheduleLastAppearanceSave`:2996, `saveLastAppearanceNow`:3005, `loadLastAppearance`:3016, `chooseMapTexture`:3063, `clearMapTexture`:3086
- 3095–3255 (161 стр.) **тема интерфейса** — `updateViewTheme`:3097, `applyUiThemeToApp`:3109, `setUiColor`:3115, `applyUiPreset`:3127, `scheduleThemeSave`:3139, `saveThemeNow`:3147, `loadTheme`:3157, `chooseUiTexture`:3170, `clearUiTexture`:3196, `resetMapAppearance`:3208, `resetUiAppearance`:3226, `applyLoadedAppearance`:3235
- 3256–3681 (426 стр.) **разметка ателье** — `fillSection`:3258, `makeColorRow`:3279, `makeRange`:3307, `makeSelect`:3340, `makeTextureCard`:3361, `buildMapPresets`:3401, `buildMapPreview`:3431, `buildMapColors`:3455, `buildMapTextures`:3481, `buildAtmosphere`:3529, `buildUiPresets`:3569, `buildUiColors`:3599, `buildUiTexture`:3611, `buildCustomizer`:3670
- 3682–3776 (95 стр.) **синхронизация UI** — `syncMapStyleControls`:3684, `syncTextureCards`:3704, `syncMapControls`:3716, `syncUiControls`:3738, `syncCustomizer`:3770
- 3777–3865 (89 стр.) **превью** — `schedulePreview`:3779, `renderMapPreview`:3785, `renderMapPreviewInner`:3796, `switchCustomizeTab`:3831, `openCustomize`:3848, `closeCustomize`:3859
- 3866–3897 (32 стр.) **выход из программы** — `openExitPrompt`:3868, `closeExitPrompt`:3879, `answerExit`:3885
- 3898–3964 (67 стр.) **кнопки окна в шапке** — `setWindowMaximized`:3900, `updateHint`:3928
- 3965–4056 (92 стр.) **инструменты и режимы** — `syncPanelModes`:3988, `setToolsOpen`:4002, `setWaterFlyout`:4011, `setTool`:4019, `updateZoomLabel`:4047, `zoomBy`:4051
- 4057–4408 (352 стр.) **файлы** — `saveMap`:4059, `openMapData`:4139, `openMap`:4324, `openMapFromShell`:4334, `exportPng`:4342
- 4409–4493 (85 стр.) **старт-экран математика листа** — `fitSheet`:4418, `sheetFromArea`:4441, `matchAspect`:4446, `matchStep`:4455, `ratioLabel`:4470, `mpLabel`:4485, `estimateSeconds`:4490
- 4494–4872 (379 стр.) **построение и синхронизация стартового экрана** — `makeChip`:4496, `renderStartScreen`:4504, `applyAspect`:4566, `applyStep`:4578, `applyLegacy`:4589, `applyType`:4601, `onSheetInput`:4614, `commitSheet`:4645, `swapSheet`:4659, `syncSheetChips`:4669, `syncSheetPreview`:4683, `sheetInvalid`:4701, `syncSheetNote`:4707, `syncLayerUI`:4732 … ещё 9
- 4873–4925 (53 стр.) **память настроек новой карты (%APPDATA%\Stilus\settings.json)** — `saveNewMapOptions`:4875, `loadNewMapOptions`:4890
- 4926–5339 (414 стр.) **инициализация панели «Надписи» и «Слои»** — `populateFontOptions`:4933, `renderUserFonts`:4959, `addUserFonts`:4984, `removeUserFont`:5022, `syncLabelPanel`:5040, `renderLayerPanel`:5096, `setActiveLayer`:5188, `renameLayer`:5195, `addLayer`:5237, `moveLayer`:5256, `deleteLayer`:5270, `moveSelectionToLayer`:5309
- 5340–6093 (754 стр.) **обработчики интерфейса** — `bind`:5344, `bindToolbar`:5360, `bindBrushes`:5407, `bindPlateEditor`:5429, `bindLabelPanel`:5480, `bindLayerPanel`:5605, `bindAssetPanel`:5630, `bindStartScreen`:5656, `bindDialogs`:5687, `bindCanvasInput`:5698, `bindHotkeys`:5722, `bindShellEvents`:5972, `adjustBrush`:5993, `adjustSize`:6001 … ещё 2
- 6094–6651 (558 стр.) **плиты** — `plateSpeed`:6098, `plateAngleDeg`:6102, `syncPlatePanel`:6106, `selectPlate`:6157, `openPlateEditor`:6168, `closePlateEditor`:6201, `plateHitAt`:6226, `movePlateDrag`:6252, `addPlate`:6277, `deletePlate`:6302, `applyPlateEdits`:6318, `togglePlates`:6401, `fitView`:6418, `handleAction`:6424 … ещё 1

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

## hydro.js — 1042 строк

- 30–73 (44 стр.) **шум** — `hash2`:34, `vnoise`:42, `fbm`:56, `ridged`:70
- 74–122 (49 стр.) **куча** — `Heap`:76
- 123–240 (118 стр.) **решётка** — `pickCell`:126, `sampleLand`:130, `distanceToSea`:143, `boxBlur`:172, `buildElevation`:203
- 241–296 (56 стр.) **заполнение впадин** — `priorityFlood`:248
- 297–369 (73 стр.) **сток** — `flowNetwork`:300
- 370–421 (52 стр.) **озёра** — `findDepressions`:372
- 422–626 (205 стр.) **полигон по изолинии** — `sampleElev`:424, `lakePolygon`:442
- 627–745 (119 стр.) **геометрия** — `smoothOpen`:629, `smoothClosed`:646, `wobbleClosed`:670, `simplify`:686, `meander`:726
- 746–814 (69 стр.) **сборка** — `build`:752
- 815–902 (88 стр.) **порог «это уже река»: доля площади суши в водосборе** — `trace`:855
- 903–1004 (102 стр.) **реки: упрощение, сглаживание, извилистость** — `carveMask`:961
- 1005–1042 (38 стр.) **файл** — `toJSON`:1007, `fromJSON`:1026

## mapdoc.js — 985 строк

- 16–90 (75 стр.) **шум** — `hash2`:18, `smoothStep01`:25, `noise2`:29, `fbm2`:43, `sampleTexture`:51, `blendChannel`:81
- 91–121 (31 стр.) **преобразование** — `dt1d`:97
- 122–145 (24 стр.) **палитры** — `hexToRgb`:131, `mixRgb`:138, `shade`:142
- 146–247 (102 стр.) **MapDoc**
- 248–423 (176 стр.) **рендер**
- 424–524 (101 стр.) **вода**
- 525–562 (38 стр.) **рябь воды**
- 563–586 (24 стр.) **рваный край: пиксель за контуром листа просто прозрачен**
- 587–647 (61 стр.) **вода: море, озёра, реки — одна вода, потому что озеро в маске**
- 648–707 (60 стр.) **суша**
- 708–721 (14 стр.) **вода: реки и озёра поверх суши, под линией берега**
- 722–731 (10 стр.) **линия берега**
- 732–768 (37 стр.) **виньетка по краям листа**
- 769–849 (81 стр.) **кисть**
- 850–887 (38 стр.) **служебное**
- 888–985 (98 стр.) **вода (гидросеть)** — `hydroUnion`:896, `hydroUnion2`:905, `hydroStroke`:912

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
