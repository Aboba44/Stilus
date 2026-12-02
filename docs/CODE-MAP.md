# Карта кода Stilus

> Сгенерировано `npm run code-map` (`scripts/code-map.js`); руками не править.
> Номера строк действительны на момент генерации — после крупных правок перегенерировать.

**Как пользоваться:** найти нужный раздел → `grep -n "имя" файл` → читать диапазон
через `offset`/`limit`. Файл целиком не читать: это десятки тысяч токенов.

| Файл | Строк | Символов | ≈токенов целиком |
|---|---|---|---|
| `app.js` | 11738 | 424061 | ~117795 |
| `mapdoc.js` | 2775 | 114350 | ~31764 |
| `hydro.js` | 2390 | 87854 | ~24404 |
| `worldgen.js` | 1963 | 80119 | ~22255 |
| `view.js` | 1327 | 47627 | ~13230 |
| `climate.js` | 1102 | 41503 | ~11529 |
| `countries.js` | 892 | 29631 | ~8231 |
| `mountains.js` | 453 | 16848 | ~4680 |
| `tectonics.js` | 403 | 14951 | ~4153 |
| `hotkeys.js` | 385 | 14842 | ~4123 |
| `appearance.js` | 366 | 12043 | ~3345 |
| `coastsnap.js` | 324 | 11354 | ~3154 |
| `viewmodes.js` | 318 | 10423 | ~2895 |
| `worlddoc.js` | 246 | 8950 | ~2486 |
| `prefs.js` | 215 | 6803 | ~1890 |
| `i18n.js` | 196 | 6714 | ~1865 |
| `fonts.js` | 164 | 5556 | ~1543 |
| `tools.js` | 135 | 5100 | ~1417 |
| `worldtypes.js` | 98 | 2596 | ~721 |
| `controls.js` | 70 | 2247 | ~624 |
| `ui.js` | 44 | 1304 | ~362 |

## app.js — 11738 строк

- 376–528 (153 стр.) **утилиты** — `setDirty`:378, `busy`:386, `setBusyText`:391, `idle`:395, `updateMeta`:399, `unionRect`:427, `requestFlush`:438, `flush`:444, `drawScene`:468
- 529–807 (279 стр.) **карта** — `extractRect`:531, `restoreRect`:542, `newMap`:550, `commitStroke`:615, `undo`:638, `redo`:647, `applyEntry`:656
- 808–1041 (234 стр.) **генератор** — `generateWorld`:815, `worldTectonics`:871, `worldClimate`:877, `lakeMinShareFrom`:888, `worldLakeMinShare`:894, `buildWorldHydro`:903, `buildWorldMountains`:984, `syncMountainsToggle`:1017, `toggleMountains`:1028
- 1042–1251 (210 стр.) **климат** — `rebuildClimateNow`:1048, `readClimateSliders`:1085, `syncClimatePanel`:1096, `openClimatePanel`:1129, `closeClimatePanel`:1154, `bindClimatePanel`:1165, `rebuildHydro`:1205
- 1252–1521 (270 стр.) **ручная вода** — `cloneHydro`:1259, `ensureHydro`:1264, `nextHydroId`:1282, `widthSpan`:1289, `updateHydroStats`:1298, `preserveHandHydro`:1338, `markHydroStale`:1363, `hydroFeature`:1373, `selectedWater`:1382, `hydroBounds`:1388, `distToSegmentSq`:1406, `pointInPolygon`:1417, `waterHitAt`:1432, `selectWater`:1474 … ещё 2
- 1522–1736 (215 стр.) **болото** — `startMarshDraw`:1525, `appendMarshPoint`:1539, `marshNearFirst`:1551, `finishMarshDraw`:1560, `cancelMarshDraw`:1599, `insertMarshNode`:1608, `deleteMarshNode`:1650, `setMarshDensity`:1684, `syncMarshPanel`:1713
- 1737–1951 (215 стр.) **страны** — `countryList`:1746, `cloneCountries`:1752, `selectedCountry`:1756, `countryById`:1762, `countryBoundsOf`:1768, `selectCountry`:1773, `countryHitAt`:1785, `countryNodeAt`:1811, `commitCountries`:1832, `countryBlockerParts`:1853, `countrySnapTolerance`:1869, `conformCountryParts`:1878, `clipCountryToNeighbors`:1901, `stitchCountryBorders`:1919
- 1952–2118 (167 стр.) **список стран, порядок старшинства и проверка границ** — `countryNameOf`:1954, `renderCountryList`:1960, `moveCountryOrder`:2023, `focusCountryOnMap`:2037, `countryIssueText`:2052, `renderCountryIssues`:2064, `focusCountryIssue`:2091, `checkCountryBorders`:2103, `clearCountryIssues`:2112
- 2119–2298 (180 стр.) **контур: клики или протяжка, замыкание у первой точки** — `startCountryDraw`:2121, `appendCountryPoint`:2135, `countryNearFirst`:2147, `finishCountryDraw`:2156, `cancelCountryDraw`:2229, `insertCountryNode`:2238, `deleteCountryNode`:2277
- 2299–2659 (361 стр.) **перетаскивание: страна целиком или один узел** — `beginCountryDrag`:2301, `moveCountryDrag`:2320, `endCountryDrag`:2368, `setCountryName`:2394, `setCountryStyle`:2408, `setCountryBrush`:2444, `snapCountryToCoast`:2457, `deleteCountry`:2479, `syncCountryPanel`:2498, `countryEditState`:2555, `bindCountryPanel`:2571, `waterMouthAt`:2654
- 2660–2890 (231 стр.) **рельеф для редактора** — `ensureTerrain`:2662, `waterKindAt`:2687, `nearestRiverHit`:2712, `waterParentField`:2748, `extendWaterDownhill`:2778
- 2891–3521 (631 стр.) **проверка физики и правка** — `segmentsCross`:2893, `computeWaterIssues`:2903, `refreshWaterIssues`:2968, `insertWaterNode`:2972, `deleteWaterNode`:3018, `splitWater`:3053, `reverseWater`:3097, `finishWaterDraw`:3118, `beginWaterDrag`:3162, `moveWaterDrag`:3197, `endWaterDrag`:3241, `commitHydro`:3260, `deleteWater`:3276, `renameWater`:3296 … ещё 8
- 3522–3554 (33 стр.) **кисть** — `worldFromEvent`:3524, `trackPointer`:3529, `activeBrush`:3537, `brushOpts`:3543
- 3555–3720 (166 стр.) **кисть высоты** — `heightAmount`:3562, `startHeightStroke`:3569, `heightStrokeTo`:3580, `commitHeightStroke`:3623, `recalcClimateFromHeights`:3655, `syncHeightPanel`:3683, `startPaint`:3700, `paintTo`:3709
- 3721–4269 (549 стр.) **события** — `onPointerDown`:3723, `onPointerMove`:3996, `onPointerUp`:4130, `onWheel`:4241, `wheelBrush`:4263
- 4270–4486 (217 стр.) **штампы** — `snapshotStamps`:4274, `commitStamps`:4279, `stampIndexAt`:4289, `selectedStamp`:4311, `isSelected`:4316, `selectedStamps`:4320, `pruneSelection`:4327, `stampBounds`:4334, `stampsInRect`:4356, `addStamp`:4366, `editSelected`:4394, `selectionCenter`:4407, `transformSelected`:4418, `deleteSelection`:4445 … ещё 2
- 4487–5286 (800 стр.) **слои и надписи** — `normalizeMapLayers`:4491, `layerName`:4519, `resetMapLayers`:4526, `nextLayerIdFromLayers`:4531, `layerById`:4540, `layerOf`:4545, `activeMapLayer`:4549, `layerForNewObject`:4556, `labelMeasure`:4563, `measureLabelDim`:4568, `normalizeBones`:4572, `boneRange`:4581, `labelFrameDims`:4591, `labelBounds`:4606 … ещё 34
- 5287–5399 (113 стр.) **оформление** — `paletteColor`:5294, `queueAppearance`:5341, `setMapPalette`:5358, `setMapColor`:5371, `applyMapPreset`:5381, `setMapShore`:5385, `applyMapStyle`:5393
- 5400–5468 (69 стр.) **текстуры карты** — `loadImage`:5402, `normalizeTextureImage`:5415, `makeTextureEntry`:5448, `applyTexturesToDoc`:5462
- 5469–5657 (189 стр.) **личная библиотека текстур** — `loadTextureLibrary`:5471, `saveTextureToLibrary`:5484, `libraryItemById`:5503, `applyLibraryTexture`:5507, `deleteLibraryTexture`:5541, `chooseLibraryTexture`:5556, `renderTextureLibrary`:5575
- 5658–5780 (123 стр.) **последнее оформление карты** — `lastAppearancePayload`:5660, `scheduleLastAppearanceSave`:5679, `saveLastAppearanceNow`:5688, `loadLastAppearance`:5699, `chooseMapTexture`:5746, `clearMapTexture`:5772
- 5781–5960 (180 стр.) **тема интерфейса** — `updateViewTheme`:5783, `applyUiThemeToApp`:5795, `setUiColor`:5801, `applyUiPreset`:5813, `scheduleThemeSave`:5825, `saveThemeNow`:5833, `loadTheme`:5843, `chooseUiTexture`:5856, `clearUiTexture`:5882, `resetMapAppearance`:5894, `resetUiAppearance`:5931, `applyLoadedAppearance`:5940
- 5961–6429 (469 стр.) **разметка ателье** — `fillSection`:5963, `makeColorRow`:5984, `makeRange`:6012, `makeSelect`:6045, `makeTextureCard`:6066, `buildMapPresets`:6106, `buildMapPreview`:6136, `buildMapColors`:6160, `buildMapTextures`:6229, `buildAtmosphere`:6277, `buildUiPresets`:6317, `buildUiColors`:6347, `buildUiTexture`:6359, `buildCustomizer`:6418
- 6430–6526 (97 стр.) **синхронизация UI** — `syncMapStyleControls`:6432, `syncTextureCards`:6452, `syncMapControls`:6464, `syncUiControls`:6488, `syncCustomizer`:6520
- 6527–6617 (91 стр.) **превью** — `schedulePreview`:6529, `renderMapPreview`:6535, `renderMapPreviewInner`:6546, `switchCustomizeTab`:6581, `openCustomize`:6598, `closeCustomize`:6611
- 6618–6627 (10 стр.) **настройки** — `hotkeyStatus`:6624
- 6628–6657 (30 стр.) **сброс и перенос настроек** — `renderPrefsList`:6639
- 6658–6758 (101 стр.) **мышь и жесты** — `saveControls`:6678, `renderControlsSettings`:6689, `loadControls`:6746
- 6759–6892 (134 стр.) **режим интерфейса и масштаб** — `uiApi`:6768, `saveUi`:6772, `applyUiMode`:6782, `applyUiScale`:6792, `setUiMode`:6802, `setUiScale`:6813, `renderUiSettings`:6825, `loadUi`:6878
- 6893–7601 (709 стр.) **память инструментов** — `toolsSnapshot`:6900, `toolsSignatureOf`:6923, `applyTools`:6927, `syncToolControls`:6946, `loadTools`:7004, `scheduleToolsSave`:7019, `saveToolsNow`:7025, `maybeSaveTools`:7038, `bindToolsMemory`:7046, `reloadPref`:7059, `reloadViewPrefs`:7104, `reloadNewMapPrefs`:7138, `reloadThemePrefs`:7152, `reloadAppearancePrefs`:7167 … ещё 19
- 7602–7800 (199 стр.) **видимость** — `stampCategory`:7612, `visibilityGroupCounts`:7617, `renderVisibilityList`:7626, `applyBaseVisibility`:7687, `applySymbolVisibility`:7694, `syncHeightLegend`:7703, `toggleVisibilityItem`:7732, `showAllVisibility`:7755, `resetVisibility`:7777
- 7801–7976 (176 стр.) **вид карты** — `viewModeLabel`:7809, `renderModeSelect`:7823, `applyViewMode`:7846, `markViewCustom`:7873, `mapViewPayload`:7888, `saveMapViewSoon`:7906, `saveMapViewNow`:7915, `loadMapView`:7927, `bindModeSelect`:7958
- 7977–8290 (314 стр.) **свои пресеты вида** — `currentViewMountains`:7983, `presetNameDefault`:7990, `presetHint`:7999, `nextPresetId`:8006, `renderPresetList`:8016, `openPresetDialog`:8061, `closePresetDialog`:8090, `createPreset`:8100, `renamePreset`:8136, `askUpdatePreset`:8160, `clearPresetConfirm`:8171, `updatePreset`:8179, `deletePreset`:8199, `bindPresetDialog`:8215 … ещё 4
- 8291–8324 (34 стр.) **выход из программы** — `openExitPrompt`:8293, `closeExitPrompt`:8306, `answerExit`:8312
- 8325–8411 (87 стр.) **кнопки окна в шапке** — `setWindowMaximized`:8327, `updateHint`:8361
- 8412–8555 (144 стр.) **инструменты и режимы** — `syncPanelModes`:8443, `setToolsOpen`:8460, `setWaterFlyout`:8472, `setLandFlyout`:8481, `setTool`:8490, `updateZoomLabel`:8546, `zoomBy`:8550
- 8556–8992 (437 стр.) **файлы** — `terrainCoarsePayload`:8562, `saveMap`:8574, `openMapData`:8662, `openMap`:8900, `openMapFromShell`:8910, `exportPng`:8918
- 8993–9077 (85 стр.) **старт-экран математика листа** — `fitSheet`:9002, `sheetFromArea`:9025, `matchAspect`:9030, `matchStep`:9039, `ratioLabel`:9054, `mpLabel`:9069, `estimateSeconds`:9074
- 9078–9517 (440 стр.) **построение и синхронизация стартового экрана** — `makeChip`:9080, `renderStartScreen`:9088, `applyAspect`:9150, `applyStep`:9162, `applyLegacy`:9173, `applyType`:9185, `onSheetInput`:9204, `commitSheet`:9235, `swapSheet`:9249, `syncSheetChips`:9259, `syncSheetPreview`:9273, `sheetInvalid`:9291, `syncSheetNote`:9297, `syncLayerUI`:9322 … ещё 9
- 9518–9578 (61 стр.) **память настроек новой карты (%APPDATA%\Stilus\settings.json)** — `saveNewMapOptions`:9520, `loadNewMapOptions`:9535
- 9579–9683 (105 стр.) **инициализация свои типы мира** — `renderUserTypes`:9589, `saveWorldTypes`:9619, `loadWorldTypes`:9630, `applyUserWorldType`:9644, `saveCurrentWorldType`:9652, `deleteUserWorldType`:9676
- 9684–10100 (417 стр.) **инициализация панели «Надписи» и «Слои»** — `populateFontOptions`:9691, `renderUserFonts`:9717, `addUserFonts`:9742, `removeUserFont`:9780, `syncLabelPanel`:9799, `renderLayerPanel`:9855, `setActiveLayer`:9947, `renameLayer`:9954, `addLayer`:9997, `moveLayer`:10016, `deleteLayer`:10030, `moveSelectionToLayer`:10070
- 10101–11012 (912 стр.) **обработчики интерфейса** — `bind`:10105, `bindToolbar`:10128, `bindBrushes`:10182, `bindPlateEditor`:10303, `bindLabelPanel`:10354, `bindLayerPanel`:10479, `bindAssetPanel`:10504, `bindStartScreen`:10530, `bindDialogs`:10561, `bindCanvasInput`:10572, `bindHotkeys`:10596, `bindShellEvents`:10872, `setBrushSize`:10898, `adjustBrush`:10915 … ещё 3
- 11013–11738 (726 стр.) **плиты** — `plateSpeed`:11017, `plateAngleDeg`:11021, `syncPlatePanel`:11025, `selectPlate`:11076, `openPlateEditor`:11087, `closePlateEditor`:11120, `plateHitAt`:11145, `movePlateDrag`:11171, `addPlate`:11196, `deletePlate`:11221, `applyPlateEdits`:11237, `togglePlates`:11345, `fitView`:11362, `handleAction`:11368 … ещё 1

## mapdoc.js — 2775 строк

- 16–53 (38 стр.) **оттенки биомов**
- 54–99 (46 стр.) **гипсометрическая шкала** — `heightRampColor`:85
- 100–174 (75 стр.) **шум** — `hash2`:102, `smoothStep01`:109, `noise2`:113, `fbm2`:127, `sampleTexture`:135, `blendChannel`:165
- 175–205 (31 стр.) **преобразование** — `dt1d`:181
- 206–272 (67 стр.) **палитры** — `hexToRgb`:215, `mixRgb`:222, `shade`:226, `blurRgb`:231, `expandGridRect`:264
- 273–1092 (820 стр.) **MapDoc**
- 1093–1268 (176 стр.) **рендер**
- 1269–1949 (681 стр.) **вода**
- 1950–2003 (54 стр.) **рябь воды**
- 2004–2027 (24 стр.) **рваный край: пиксель за контуром листа просто прозрачен**
- 2028–2099 (72 стр.) **вода: море, озёра, реки — одна вода, потому что озеро в маске**
- 2100–2210 (111 стр.) **море по климату: бирюза в тепле, свинец в холоде, лёд у полюсов**
- 2211–2238 (28 стр.) **солёное озеро: молочный оттенок по клеткам гидросети.**
- 2239–2295 (57 стр.) **суша**
- 2296–2322 (27 стр.) **горизонтали: линии по высоте, тонкие, в экранных пикселях.**
- 2323–2384 (62 стр.) **отмывка рельефа: склоны светлее или темнее по освещённости.**
- 2385–2398 (14 стр.) **течения: стрелки поверх воды, под болотом и реками**
- 2399–2412 (14 стр.) **болото: поверх суши, под реками и линией берега**
- 2413–2428 (16 стр.) **горы: поверх суши и болота, под реками**
- 2429–2444 (16 стр.) **страны: поверх гор и болота, под реками**
- 2445–2458 (14 стр.) **вода: реки и озёра поверх суши, под линией берега**
- 2459–2468 (10 стр.) **линия берега**
- 2469–2481 (13 стр.) **линия экватора: тёплый пунктир по миру, толщина ~1.5 px.**
- 2482–2525 (44 стр.) **виньетка по краям листа**
- 2526–2618 (93 стр.) **кисть**
- 2619–2661 (43 стр.) **служебное**
- 2662–2775 (114 стр.) **вода (гидросеть)** — `hydroUnion`:2670, `hydroUnion2`:2679, `hydroStroke`:2686

## hydro.js — 2390 строк

- 36–79 (44 стр.) **шум** — `hash2`:40, `vnoise`:48, `fbm`:62, `ridged`:76
- 80–128 (49 стр.) **куча** — `Heap`:82
- 129–280 (152 стр.) **решётка** — `pickCell`:132, `sampleLand`:136, `distanceToSea`:149, `boxBlur`:178, `buildElevation`:214, `tectonicsField`:263
- 281–336 (56 стр.) **заполнение впадин** — `priorityFlood`:288
- 337–591 (255 стр.) **сток** — `steepest`:348, `waterBodies`:392, `lakeOutlets`:449, `flowNetwork`:482, `accumulate`:502
- 592–643 (52 стр.) **озёра** — `findDepressions`:594
- 644–848 (205 стр.) **полигон по изолинии** — `sampleElev`:646, `lakePolygon`:664
- 849–973 (125 стр.) **геометрия** — `smoothOpen`:851, `smoothClosed`:868, `wobbleClosed`:892, `simplify`:908, `meander`:948
- 974–1156 (183 стр.) **болота** — `polygonArea`:977, `simplifyClosed`:989, `componentContour`:1022, `pullToLand`:1091, `buildMarshes`:1152
- 1157–1182 (26 стр.) **расстояние до реки по суше (клетки)**
- 1183–1248 (66 стр.) **диапазон высот суши**
- 1249–1290 (42 стр.) **порог: целимся в долю СУШИ, а не кандидатов. Иначе узкая полоса у**
- 1291–1358 (68 стр.) **связные компоненты (4-соседство), порядок обхода — по индексу**
- 1359–1640 (282 стр.) **сборка** — `addDeltaArms`:1381, `build`:1438
- 1641–1691 (51 стр.) **вес стока: осадки.**
- 1692–1717 (26 стр.) **пересыхание русла.**
- 1718–1841 (124 стр.) **порог «это уже река»: доля площади суши в водосборе** — `waterNeighborOf`:1754, `midPointToWater`:1773, `trace`:1783
- 1842–2338 (497 стр.) **склейка участков в речные системы.** — `makeFeature`:1899, `terrain`:2130, `cleanTinyWater`:2186, `carveMask`:2258, `buildClimate`:2309
- 2339–2390 (52 стр.) **файл** — `toJSON`:2341, `fromJSON`:2363

## worldgen.js — 1963 строк

- 1–256 (256 стр.) начало файла — `mulberry32`:91, `boxBlurF32`:107, `coastOffset`:144, `addCoastRoughness`:190
- 257–730 (474 стр.) **шум границ** — `plateWiggle`:285, `generate`:691
- 731–734 (4 стр.) **скопления и материки**
- 735–950 (216 стр.) **1. плиты**
- 951–1422 (472 стр.) **2. скелет суши**
- 1423–1426 (4 стр.) **3. поле суши**
- 1427–1595 (169 стр.) **2.5. шероховатость**
- 1596–1757 (162 стр.) **4. маска, высоты, реки**
- 1758–1963 (206 стр.) **5. реки и озёра** — `countRivers`:1952

## view.js — 1327 строк

- 1–443 (443 стр.) начало файла — `measureLabel`:28, `drawLabel`:49, `boneRange`:132
- 444–1327 (884 стр.) **draw**

## climate.js — 1102 строк

- 106–721 (616 стр.) **модель v2 (новые карты). Старые карты без `params.climate.v` считаются** — `hash2`:154, `valueNoise`:160, `now`:174, `majorityBiome`:183, `latitudeAt`:228, `zonalWind`:239, `altitudeOf`:252, `smoothLand`:271, `capacityAt`:307, `subsidenceAt`:314, `storminessAt`:320, `seaTempAt`:326, `meridionalWind`:337, `waterAt`:348 … ещё 10
- 722–740 (19 стр.) **температура и высота**
- 741–751 (11 стр.) **течения и температура воды**
- 752–830 (79 стр.) **влага.**
- 831–856 (26 стр.) **биомы**
- 857–1102 (246 стр.) **статистика по поясам: тесты и документация читают одни числа.** — `estimate`:921, `latitudeAtY`:950, `altitudesFrom`:965, `altitudesFromRect`:1002

## countries.js — 892 строк

- 1–164 (164 стр.) начало файла — `num`:31, `cleanPart`:37, `normalize`:57, `nextId`:93, `partsOf`:99, `bounds`:103, `partContains`:119, `pointIn`:132, `segDistSq`:137, `distanceToBorderSq`:151
- 165–403 (239 стр.) **общая граница** — `cross2`:182, `signedArea`:186, `segCross`:195, `splitEdges`:214, `loopKey`:238, `chainSegments`:243, `subtractPart`:304, `subtract`:360, `partBounds`:390
- 404–523 (120 стр.) **прилипание к соседу** — `closestOnSegment`:407, `snapParts`:433
- 524–671 (148 стр.) **проверка** — `properCross`:527, `buildEdges`:535, `edgesCross`:553, `entryCenter`:558, `findIssues`:582
- 672–740 (69 стр.) **упрощение** — `simplifyClosed`:684
- 741–847 (107 стр.) **штрих** — `hash2`:751, `smoothNoise`:759, `wobbleClosed`:773, `dashRuns`:808
- 848–892 (45 стр.) **файл** — `toJSON`:850, `fromJSON`:867

## mountains.js — 453 строк

- 36–45 (10 стр.) **шум** — `hash2`:38
- 46–84 (39 стр.) **расстояние** — `distanceToSea`:49
- 85–285 (201 стр.) **геометрия** — `simplify`:87, `smooth`:121, `polylineLength`:138, `build`:151
- 286–424 (139 стр.) **рельефные горы: высокие места вне поясов** — `now`:421
- 425–453 (29 стр.) **файл** — `toJSON`:427, `fromJSON`:439

## tectonics.js — 403 строк

- 33–72 (40 стр.) **шум** — `hash2`:37, `vnoise`:45, `fbm`:59
- 73–234 (162 стр.) **геометрия** — `pointInPoly`:75, `plateOf`:87, `hostPlate`:99, `distToSeg`:116, `build`:130
- 235–327 (93 стр.) **границы плит**
- 328–403 (76 стр.) **горячие точки: короткие цепочки по движению плиты.** — `now`:397

## hotkeys.js — 385 строк

- 33–39 (7 стр.) **файл**
- 40–44 (5 стр.) **правка**
- 45–53 (9 стр.) **вид**
- 54–69 (16 стр.) **инструменты**
- 70–78 (9 стр.) **программа**
- 79–192 (114 стр.) **разбор клавиш** — `canonicalKey`:107, `eventKey`:119, `eventCombo`:144, `parseCombo`:160, `isBindable`:189
- 193–385 (193 стр.) **привязки** — `rebuild`:195, `apply`:211, `defaults`:232, `serialize`:239, `keysOf`:248, `hasBinding`:252, `labelOf`:256, `display`:262, `assign`:272, `add`:296, `isDefault`:317, `clear`:324, `resetOne`:330, `resetAll`:344 … ещё 1

## appearance.js — 366 строк

- 18–46 (29 стр.) **стиль карты** — `normalizeMapStyle`:31
- 47–83 (37 стр.) **цвета** — `hexToRgb`:49, `rgbToHex`:57, `mixRgb`:61, `mixHex`:65, `hexToRgba`:69, `luminance`:74
- 84–189 (106 стр.) **рваный край** — `hash1`:86, `noise1`:93, `tearAmount`:101, `tearInset`:108, `isTornOut`:118, `traceTear`:136, `applyTearMask`:177
- 190–366 (177 стр.) **тема интерфейса** — `normalizeUiTheme`:255, `themeCss`:272, `applyUiTheme`:333

## coastsnap.js — 324 строк

- 1–324 (324 стр.) начало файла — `pointInContours`:26, `touchesWater`:42, `regionHasWater`:63, `shoelace`:115, `smoothLoop`:123, `dedupe`:140, `snap`:158

## viewmodes.js — 318 строк

- 1–318 (318 стр.) начало файла — `flags`:54, `cleanName`:124, `cleanGroups`:129, `cleanVisibility`:145, `sameGroups`:155, `idTaken`:164, `cleanPresets`:172, `userMode`:194, `modes`:206, `byId`:211, `flagsOf`:217, `mountainsOn`:223, `hiddenGroupsOf`:229, `defaults`:235 … ещё 3

## worlddoc.js — 246 строк

- 81–119 (39 стр.) **оформление**
- 120–191 (72 стр.) **чанки**
- 192–246 (55 стр.) **рендер**

## prefs.js — 215 строк

- 1–215 (215 стр.) начало файла — `list`:127, `section`:131, `bridge`:136, `failure`:140, `messageOf`:144, `reset`:152, `resetAll`:167, `exportFile`:180, `importFile`:193

## i18n.js — 196 строк

- 1–196 (196 стр.) начало файла — `dictionaries`:29, `resolve`:34, `detect`:41, `ruIndex`:48, `pluralCategory`:58, `fill`:67, `ruText`:79, `t`:90, `plural`:109, `apply`:129, `setLang`:166

## fonts.js — 164 строк

- 1–164 (164 стр.) начало файла — `byId`:51, `family`:58, `list`:64, `resolveId`:69, `prettify`:74, `register`:81, `refresh`:106, `preloadBundled`:137, `init`:147, `customCount`:157

## tools.js — 135 строк

- 1–135 (135 стр.) начало файла — `num`:21, `int`:28, `bool`:32, `hexOrNull`:36, `brushOf`:59, `normalize`:75, `defaults`:125

## worldtypes.js — 98 строк

- 1–98 (98 стр.) начало файла — `clamp`:38, `cleanName`:42, `cleanValues`:46, `idTaken`:57, `cleanList`:63, `snapshot`:80

## controls.js — 70 строк

- 1–70 (70 стр.) начало файла — `num`:27, `normalize`:36, `zoomFactor`:49, `brushFactor`:57

## ui.js — 44 строк

- 1–44 (44 стр.) начало файла — `normalize`:25
