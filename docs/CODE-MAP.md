# Карта кода Stilus

> Сгенерировано `npm run code-map` (`scripts/code-map.js`); руками не править.
> Номера строк действительны на момент генерации — после крупных правок перегенерировать.

**Как пользоваться:** найти нужный раздел → `grep -n "имя" файл` → читать диапазон
через `offset`/`limit`. Файл целиком не читать: это десятки тысяч токенов.

| Файл | Строк | Символов | ≈токенов целиком |
|---|---|---|---|
| `app.js` | 7258 | 254099 | ~70583 |
| `worldgen.js` | 1790 | 73675 | ~20465 |
| `hydro.js` | 1508 | 53577 | ~14883 |
| `view.js` | 1147 | 40657 | ~11294 |
| `mapdoc.js` | 1011 | 39043 | ~10845 |
| `appearance.js` | 366 | 12043 | ~3345 |
| `worlddoc.js` | 230 | 8325 | ~2313 |
| `fonts.js` | 164 | 5556 | ~1543 |

## app.js — 7258 строк

- 236–378 (143 стр.) **утилиты** — `setDirty`:238, `busy`:246, `setBusyText`:251, `idle`:255, `updateMeta`:259, `unionRect`:285, `requestFlush`:296, `flush`:302, `drawScene`:326
- 379–582 (204 стр.) **карта** — `extractRect`:381, `restoreRect`:392, `newMap`:400, `commitStroke`:450, `undo`:473, `redo`:482, `applyEntry`:491
- 583–687 (105 стр.) **генератор** — `generateWorld`:590, `buildWorldHydro`:627, `rebuildHydro`:653
- 688–900 (213 стр.) **ручная вода** — `cloneHydro`:695, `ensureHydro`:700, `nextHydroId`:718, `widthSpan`:725, `updateHydroStats`:734, `preserveHandHydro`:759, `markHydroStale`:774, `hydroFeature`:784, `selectedWater`:793, `hydroBounds`:799, `distToSegmentSq`:817, `waterHitAt`:829, `selectWater`:853, `startWaterDraw`:872 … ещё 2
- 901–1120 (220 стр.) **рельеф для редактора** — `ensureTerrain`:903, `waterKindAt`:917, `nearestRiverHit`:942, `waterParentField`:978, `extendWaterDownhill`:1008
- 1121–1725 (605 стр.) **проверка физики и правка** — `segmentsCross`:1123, `computeWaterIssues`:1133, `refreshWaterIssues`:1198, `insertWaterNode`:1203, `deleteWaterNode`:1249, `splitWater`:1284, `reverseWater`:1328, `finishWaterDraw`:1349, `beginWaterDrag`:1393, `moveWaterDrag`:1428, `endWaterDrag`:1472, `commitHydro`:1490, `deleteWater`:1505, `renameWater`:1523 … ещё 8
- 1726–1777 (52 стр.) **кисть** — `worldFromEvent`:1728, `trackPointer`:1733, `activeBrush`:1741, `brushOpts`:1745, `startPaint`:1757, `paintTo`:1766
- 1778–2158 (381 стр.) **события** — `onPointerDown`:1780, `onPointerMove`:1970, `onPointerUp`:2068, `onWheel`:2147
- 2159–2375 (217 стр.) **штампы** — `snapshotStamps`:2163, `commitStamps`:2168, `stampIndexAt`:2178, `selectedStamp`:2200, `isSelected`:2205, `selectedStamps`:2209, `pruneSelection`:2216, `stampBounds`:2223, `stampsInRect`:2245, `addStamp`:2255, `editSelected`:2283, `selectionCenter`:2296, `transformSelected`:2307, `deleteSelection`:2334 … ещё 2
- 2376–3161 (786 стр.) **слои и надписи** — `normalizeMapLayers`:2380, `resetMapLayers`:2401, `nextLayerIdFromLayers`:2407, `layerById`:2416, `layerOf`:2421, `activeMapLayer`:2425, `layerForNewObject`:2432, `labelMeasure`:2439, `measureLabelDim`:2444, `normalizeBones`:2448, `boneRange`:2457, `labelFrameDims`:2467, `labelBounds`:2482, `labelAt`:2508 … ещё 33
- 3162–3244 (83 стр.) **оформление** — `paletteColor`:3169, `queueAppearance`:3189, `setMapPalette`:3206, `setMapColor`:3216, `applyMapPreset`:3226, `setMapShore`:3230, `applyMapStyle`:3238
- 3245–3313 (69 стр.) **текстуры карты** — `loadImage`:3247, `normalizeTextureImage`:3260, `makeTextureEntry`:3293, `applyTexturesToDoc`:3307
- 3314–3499 (186 стр.) **личная библиотека текстур** — `loadTextureLibrary`:3316, `saveTextureToLibrary`:3329, `libraryItemById`:3348, `applyLibraryTexture`:3352, `deleteLibraryTexture`:3383, `chooseLibraryTexture`:3398, `renderTextureLibrary`:3417
- 3500–3619 (120 стр.) **последнее оформление карты** — `lastAppearancePayload`:3502, `scheduleLastAppearanceSave`:3521, `saveLastAppearanceNow`:3530, `loadLastAppearance`:3541, `chooseMapTexture`:3588, `clearMapTexture`:3611
- 3620–3780 (161 стр.) **тема интерфейса** — `updateViewTheme`:3622, `applyUiThemeToApp`:3634, `setUiColor`:3640, `applyUiPreset`:3652, `scheduleThemeSave`:3664, `saveThemeNow`:3672, `loadTheme`:3682, `chooseUiTexture`:3695, `clearUiTexture`:3721, `resetMapAppearance`:3733, `resetUiAppearance`:3751, `applyLoadedAppearance`:3760
- 3781–4206 (426 стр.) **разметка ателье** — `fillSection`:3783, `makeColorRow`:3804, `makeRange`:3832, `makeSelect`:3865, `makeTextureCard`:3886, `buildMapPresets`:3926, `buildMapPreview`:3956, `buildMapColors`:3980, `buildMapTextures`:4006, `buildAtmosphere`:4054, `buildUiPresets`:4094, `buildUiColors`:4124, `buildUiTexture`:4136, `buildCustomizer`:4195
- 4207–4301 (95 стр.) **синхронизация UI** — `syncMapStyleControls`:4209, `syncTextureCards`:4229, `syncMapControls`:4241, `syncUiControls`:4263, `syncCustomizer`:4295
- 4302–4390 (89 стр.) **превью** — `schedulePreview`:4304, `renderMapPreview`:4310, `renderMapPreviewInner`:4321, `switchCustomizeTab`:4356, `openCustomize`:4373, `closeCustomize`:4384
- 4391–4422 (32 стр.) **выход из программы** — `openExitPrompt`:4393, `closeExitPrompt`:4404, `answerExit`:4410
- 4423–4489 (67 стр.) **кнопки окна в шапке** — `setWindowMaximized`:4425, `updateHint`:4453
- 4490–4582 (93 стр.) **инструменты и режимы** — `syncPanelModes`:4514, `setToolsOpen`:4528, `setWaterFlyout`:4537, `setTool`:4545, `updateZoomLabel`:4573, `zoomBy`:4577
- 4583–4936 (354 стр.) **файлы** — `saveMap`:4585, `openMapData`:4665, `openMap`:4852, `openMapFromShell`:4862, `exportPng`:4870
- 4937–5021 (85 стр.) **старт-экран математика листа** — `fitSheet`:4946, `sheetFromArea`:4969, `matchAspect`:4974, `matchStep`:4983, `ratioLabel`:4998, `mpLabel`:5013, `estimateSeconds`:5018
- 5022–5400 (379 стр.) **построение и синхронизация стартового экрана** — `makeChip`:5024, `renderStartScreen`:5032, `applyAspect`:5094, `applyStep`:5106, `applyLegacy`:5117, `applyType`:5129, `onSheetInput`:5142, `commitSheet`:5173, `swapSheet`:5187, `syncSheetChips`:5197, `syncSheetPreview`:5211, `sheetInvalid`:5229, `syncSheetNote`:5235, `syncLayerUI`:5260 … ещё 9
- 5401–5453 (53 стр.) **память настроек новой карты (%APPDATA%\Stilus\settings.json)** — `saveNewMapOptions`:5403, `loadNewMapOptions`:5418
- 5454–5867 (414 стр.) **инициализация панели «Надписи» и «Слои»** — `populateFontOptions`:5461, `renderUserFonts`:5487, `addUserFonts`:5512, `removeUserFont`:5550, `syncLabelPanel`:5568, `renderLayerPanel`:5624, `setActiveLayer`:5716, `renameLayer`:5723, `addLayer`:5765, `moveLayer`:5784, `deleteLayer`:5798, `moveSelectionToLayer`:5837
- 5868–6673 (806 стр.) **обработчики интерфейса** — `bind`:5872, `bindToolbar`:5888, `bindBrushes`:5935, `bindPlateEditor`:6003, `bindLabelPanel`:6054, `bindLayerPanel`:6179, `bindAssetPanel`:6204, `bindStartScreen`:6230, `bindDialogs`:6261, `bindCanvasInput`:6272, `bindHotkeys`:6296, `bindShellEvents`:6546, `adjustBrush`:6567, `adjustSize`:6581 … ещё 2
- 6674–7258 (585 стр.) **плиты** — `plateSpeed`:6678, `plateAngleDeg`:6682, `syncPlatePanel`:6686, `selectPlate`:6737, `openPlateEditor`:6748, `closePlateEditor`:6781, `plateHitAt`:6806, `movePlateDrag`:6832, `addPlate`:6857, `deletePlate`:6882, `applyPlateEdits`:6898, `togglePlates`:6981, `fitView`:6998, `handleAction`:7004 … ещё 1

## worldgen.js — 1790 строк

- 1–459 (459 стр.) начало файла — `mulberry32`:91, `boxBlurF32`:107, `coastOffset`:144, `addCoastRoughness`:190, `generate`:435
- 460–463 (4 стр.) **скопления и материки**
- 464–659 (196 стр.) **1. плиты**
- 660–1104 (445 стр.) **2. скелет суши**
- 1105–1108 (4 стр.) **3. поле суши**
- 1109–1277 (169 стр.) **2.5. шероховатость**
- 1278–1584 (307 стр.) **4. маска, высоты, реки**
- 1585–1790 (206 стр.) **5. реки и озёра** — `countRivers`:1779

## hydro.js — 1508 строк

- 30–73 (44 стр.) **шум** — `hash2`:34, `vnoise`:42, `fbm`:56, `ridged`:70
- 74–122 (49 стр.) **куча** — `Heap`:76
- 123–240 (118 стр.) **решётка** — `pickCell`:126, `sampleLand`:130, `distanceToSea`:143, `boxBlur`:172, `buildElevation`:203
- 241–296 (56 стр.) **заполнение впадин** — `priorityFlood`:248
- 297–538 (242 стр.) **сток** — `steepest`:308, `waterBodies`:352, `lakeOutlets`:409, `flowNetwork`:442, `accumulate`:462
- 539–590 (52 стр.) **озёра** — `findDepressions`:541
- 591–795 (205 стр.) **полигон по изолинии** — `sampleElev`:593, `lakePolygon`:611
- 796–920 (125 стр.) **геометрия** — `smoothOpen`:798, `smoothClosed`:815, `wobbleClosed`:839, `simplify`:855, `meander`:895
- 921–1005 (85 стр.) **сборка** — `build`:927
- 1006–1123 (118 стр.) **порог «это уже река»: доля площади суши в водосборе** — `waterNeighborOf`:1042, `midPointToWater`:1061, `trace`:1071
- 1124–1470 (347 стр.) **склейка участков в речные системы.** — `makeFeature`:1181, `terrain`:1381, `carveMask`:1427
- 1471–1508 (38 стр.) **файл** — `toJSON`:1473, `fromJSON`:1492

## view.js — 1147 строк

- 1–443 (443 стр.) начало файла — `measureLabel`:28, `drawLabel`:49, `boneRange`:132
- 444–1147 (704 стр.) **draw**

## mapdoc.js — 1011 строк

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
- 769–861 (93 стр.) **кисть**
- 862–901 (40 стр.) **служебное**
- 902–1011 (110 стр.) **вода (гидросеть)** — `hydroUnion`:910, `hydroUnion2`:919, `hydroStroke`:926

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
