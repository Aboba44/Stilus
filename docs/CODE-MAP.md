# Карта кода Stilus

> Сгенерировано `npm run code-map` (`scripts/code-map.js`); руками не править.
> Номера строк действительны на момент генерации — после крупных правок перегенерировать.

**Как пользоваться:** найти нужный раздел → `grep -n "имя" файл` → читать диапазон
через `offset`/`limit`. Файл целиком не читать: это десятки тысяч токенов.

| Файл | Строк | Символов | ≈токенов целиком |
|---|---|---|---|
| `app.js` | 9289 | 331069 | ~91964 |
| `hydro.js` | 2390 | 87854 | ~24404 |
| `mapdoc.js` | 2011 | 83911 | ~23309 |
| `worldgen.js` | 1948 | 79146 | ~21985 |
| `view.js` | 1327 | 47525 | ~13201 |
| `climate.js` | 720 | 26488 | ~7358 |
| `tectonics.js` | 403 | 14951 | ~4153 |
| `countries.js` | 381 | 12339 | ~3428 |
| `appearance.js` | 366 | 12043 | ~3345 |
| `hotkeys.js` | 350 | 13488 | ~3747 |
| `mountains.js` | 333 | 11520 | ~3200 |
| `coastsnap.js` | 324 | 11354 | ~3154 |
| `worlddoc.js` | 246 | 8950 | ~2486 |
| `fonts.js` | 164 | 5556 | ~1543 |

## app.js — 9289 строк

- 274–424 (151 стр.) **утилиты** — `setDirty`:276, `busy`:284, `setBusyText`:289, `idle`:293, `updateMeta`:297, `unionRect`:324, `requestFlush`:335, `flush`:341, `drawScene`:365
- 425–662 (238 стр.) **карта** — `extractRect`:427, `restoreRect`:438, `newMap`:446, `commitStroke`:507, `undo`:530, `redo`:539, `applyEntry`:548
- 663–870 (208 стр.) **генератор** — `generateWorld`:670, `worldTectonics`:718, `worldClimate`:724, `buildWorldHydro`:734, `buildWorldMountains`:814, `syncMountainsToggle`:847, `toggleMountains`:858
- 871–1070 (200 стр.) **климат** — `rebuildClimateNow`:877, `readClimateSliders`:914, `syncClimatePanel`:925, `openClimatePanel`:958, `closeClimatePanel`:974, `bindClimatePanel`:985, `rebuildHydro`:1025
- 1071–1340 (270 стр.) **ручная вода** — `cloneHydro`:1078, `ensureHydro`:1083, `nextHydroId`:1101, `widthSpan`:1108, `updateHydroStats`:1117, `preserveHandHydro`:1157, `markHydroStale`:1182, `hydroFeature`:1192, `selectedWater`:1201, `hydroBounds`:1207, `distToSegmentSq`:1225, `pointInPolygon`:1236, `waterHitAt`:1251, `selectWater`:1293 … ещё 2
- 1341–1552 (212 стр.) **болото** — `startMarshDraw`:1344, `appendMarshPoint`:1358, `marshNearFirst`:1370, `finishMarshDraw`:1379, `cancelMarshDraw`:1418, `insertMarshNode`:1427, `deleteMarshNode`:1469, `setMarshDensity`:1503, `syncMarshPanel`:1532
- 1553–1662 (110 стр.) **страны** — `countryList`:1562, `cloneCountries`:1568, `selectedCountry`:1572, `countryById`:1578, `countryBoundsOf`:1584, `selectCountry`:1589, `countryHitAt`:1601, `countryNodeAt`:1627, `commitCountries`:1648
- 1663–1831 (169 стр.) **контур: клики или протяжка, замыкание у первой точки** — `startCountryDraw`:1665, `appendCountryPoint`:1679, `countryNearFirst`:1691, `finishCountryDraw`:1700, `cancelCountryDraw`:1764, `insertCountryNode`:1773, `deleteCountryNode`:1812
- 1832–2132 (301 стр.) **перетаскивание: страна целиком или один узел** — `beginCountryDrag`:1834, `moveCountryDrag`:1853, `endCountryDrag`:1901, `setCountryName`:1917, `setCountryStyle`:1931, `setCountryBrush`:1967, `snapCountryToCoast`:1980, `deleteCountry`:2000, `syncCountryPanel`:2019, `countryEditState`:2068, `bindCountryPanel`:2084, `waterMouthAt`:2127
- 2133–2363 (231 стр.) **рельеф для редактора** — `ensureTerrain`:2135, `waterKindAt`:2160, `nearestRiverHit`:2185, `waterParentField`:2221, `extendWaterDownhill`:2251
- 2364–2980 (617 стр.) **проверка физики и правка** — `segmentsCross`:2366, `computeWaterIssues`:2376, `refreshWaterIssues`:2441, `insertWaterNode`:2445, `deleteWaterNode`:2491, `splitWater`:2526, `reverseWater`:2570, `finishWaterDraw`:2591, `beginWaterDrag`:2635, `moveWaterDrag`:2670, `endWaterDrag`:2714, `commitHydro`:2733, `deleteWater`:2749, `renameWater`:2769 … ещё 8
- 2981–3032 (52 стр.) **кисть** — `worldFromEvent`:2983, `trackPointer`:2988, `activeBrush`:2996, `brushOpts`:3000, `startPaint`:3012, `paintTo`:3021
- 3033–3552 (520 стр.) **события** — `onPointerDown`:3035, `onPointerMove`:3294, `onPointerUp`:3422, `onWheel`:3527, `wheelBrush`:3547
- 3553–3769 (217 стр.) **штампы** — `snapshotStamps`:3557, `commitStamps`:3562, `stampIndexAt`:3572, `selectedStamp`:3594, `isSelected`:3599, `selectedStamps`:3603, `pruneSelection`:3610, `stampBounds`:3617, `stampsInRect`:3639, `addStamp`:3649, `editSelected`:3677, `selectionCenter`:3690, `transformSelected`:3701, `deleteSelection`:3728 … ещё 2
- 3770–4556 (787 стр.) **слои и надписи** — `normalizeMapLayers`:3774, `resetMapLayers`:3795, `nextLayerIdFromLayers`:3801, `layerById`:3810, `layerOf`:3815, `activeMapLayer`:3819, `layerForNewObject`:3826, `labelMeasure`:3833, `measureLabelDim`:3838, `normalizeBones`:3842, `boneRange`:3851, `labelFrameDims`:3861, `labelBounds`:3876, `labelAt`:3902 … ещё 33
- 4557–4639 (83 стр.) **оформление** — `paletteColor`:4564, `queueAppearance`:4584, `setMapPalette`:4601, `setMapColor`:4611, `applyMapPreset`:4621, `setMapShore`:4625, `applyMapStyle`:4633
- 4640–4708 (69 стр.) **текстуры карты** — `loadImage`:4642, `normalizeTextureImage`:4655, `makeTextureEntry`:4688, `applyTexturesToDoc`:4702
- 4709–4894 (186 стр.) **личная библиотека текстур** — `loadTextureLibrary`:4711, `saveTextureToLibrary`:4724, `libraryItemById`:4743, `applyLibraryTexture`:4747, `deleteLibraryTexture`:4778, `chooseLibraryTexture`:4793, `renderTextureLibrary`:4812
- 4895–5014 (120 стр.) **последнее оформление карты** — `lastAppearancePayload`:4897, `scheduleLastAppearanceSave`:4916, `saveLastAppearanceNow`:4925, `loadLastAppearance`:4936, `chooseMapTexture`:4983, `clearMapTexture`:5006
- 5015–5175 (161 стр.) **тема интерфейса** — `updateViewTheme`:5017, `applyUiThemeToApp`:5029, `setUiColor`:5035, `applyUiPreset`:5047, `scheduleThemeSave`:5059, `saveThemeNow`:5067, `loadTheme`:5077, `chooseUiTexture`:5090, `clearUiTexture`:5116, `resetMapAppearance`:5128, `resetUiAppearance`:5146, `applyLoadedAppearance`:5155
- 5176–5601 (426 стр.) **разметка ателье** — `fillSection`:5178, `makeColorRow`:5199, `makeRange`:5227, `makeSelect`:5260, `makeTextureCard`:5281, `buildMapPresets`:5321, `buildMapPreview`:5351, `buildMapColors`:5375, `buildMapTextures`:5401, `buildAtmosphere`:5449, `buildUiPresets`:5489, `buildUiColors`:5519, `buildUiTexture`:5531, `buildCustomizer`:5590
- 5602–5696 (95 стр.) **синхронизация UI** — `syncMapStyleControls`:5604, `syncTextureCards`:5624, `syncMapControls`:5636, `syncUiControls`:5658, `syncCustomizer`:5690
- 5697–5787 (91 стр.) **превью** — `schedulePreview`:5699, `renderMapPreview`:5705, `renderMapPreviewInner`:5716, `switchCustomizeTab`:5751, `openCustomize`:5768, `closeCustomize`:5781
- 5788–6009 (222 стр.) **настройки** — `hotkeyStatus`:5794, `renderHotkeyList`:5799, `startHotkeyCapture`:5827, `onHotkeyCapture`:5836, `afterHotkeysChanged`:5875, `applyHotkeyTitles`:5882, `saveHotkeys`:5898, `loadHotkeys`:5906, `openSettings`:5916, `closeSettings`:5930, `runHotkey`:5939, `bindSettings`:5977
- 6010–6185 (176 стр.) **видимость** — `stampCategory`:6020, `visibilityGroupCounts`:6025, `renderVisibilityList`:6034, `applyBaseVisibility`:6088, `applySymbolVisibility`:6095, `toggleVisibilityItem`:6100, `showAllVisibility`:6122, `resetVisibility`:6139, `openVisibilityPanel`:6146, `closeVisibilityPanel`:6158, `toggleVisibilityPanel`:6166, `bindVisibilityPanel`:6171
- 6186–6219 (34 стр.) **выход из программы** — `openExitPrompt`:6188, `closeExitPrompt`:6201, `answerExit`:6207
- 6220–6297 (78 стр.) **кнопки окна в шапке** — `setWindowMaximized`:6222, `updateHint`:6254
- 6298–6420 (123 стр.) **инструменты и режимы** — `syncPanelModes`:6327, `setToolsOpen`:6344, `setWaterFlyout`:6353, `setTool`:6361, `updateZoomLabel`:6411, `zoomBy`:6415
- 6421–6854 (434 стр.) **файлы** — `terrainCoarsePayload`:6427, `saveMap`:6439, `openMapData`:6526, `openMap`:6762, `openMapFromShell`:6772, `exportPng`:6780
- 6855–6939 (85 стр.) **старт-экран математика листа** — `fitSheet`:6864, `sheetFromArea`:6887, `matchAspect`:6892, `matchStep`:6901, `ratioLabel`:6916, `mpLabel`:6931, `estimateSeconds`:6936
- 6940–7318 (379 стр.) **построение и синхронизация стартового экрана** — `makeChip`:6942, `renderStartScreen`:6950, `applyAspect`:7012, `applyStep`:7024, `applyLegacy`:7035, `applyType`:7047, `onSheetInput`:7060, `commitSheet`:7091, `swapSheet`:7105, `syncSheetChips`:7115, `syncSheetPreview`:7129, `sheetInvalid`:7147, `syncSheetNote`:7153, `syncLayerUI`:7178 … ещё 9
- 7319–7371 (53 стр.) **память настроек новой карты (%APPDATA%\Stilus\settings.json)** — `saveNewMapOptions`:7321, `loadNewMapOptions`:7336
- 7372–7785 (414 стр.) **инициализация панели «Надписи» и «Слои»** — `populateFontOptions`:7379, `renderUserFonts`:7405, `addUserFonts`:7430, `removeUserFont`:7468, `syncLabelPanel`:7486, `renderLayerPanel`:7542, `setActiveLayer`:7634, `renameLayer`:7641, `addLayer`:7683, `moveLayer`:7702, `deleteLayer`:7716, `moveSelectionToLayer`:7755
- 7786–8633 (848 стр.) **обработчики интерфейса** — `bind`:7790, `bindToolbar`:7810, `bindBrushes`:7857, `bindPlateEditor`:7947, `bindLabelPanel`:7998, `bindLayerPanel`:8123, `bindAssetPanel`:8148, `bindStartScreen`:8174, `bindDialogs`:8205, `bindCanvasInput`:8216, `bindHotkeys`:8240, `bindShellEvents`:8499, `setBrushSize`:8521, `adjustBrush`:8536 … ещё 3
- 8634–9289 (656 стр.) **плиты** — `plateSpeed`:8638, `plateAngleDeg`:8642, `syncPlatePanel`:8646, `selectPlate`:8697, `openPlateEditor`:8708, `closePlateEditor`:8741, `plateHitAt`:8766, `movePlateDrag`:8792, `addPlate`:8817, `deletePlate`:8842, `applyPlateEdits`:8858, `togglePlates`:8960, `fitView`:8977, `handleAction`:8983 … ещё 1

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

## mapdoc.js — 2011 строк

- 16–90 (75 стр.) **шум** — `hash2`:18, `smoothStep01`:25, `noise2`:29, `fbm2`:43, `sampleTexture`:51, `blendChannel`:81
- 91–121 (31 стр.) **преобразование** — `dt1d`:97
- 122–178 (57 стр.) **палитры** — `hexToRgb`:131, `mixRgb`:138, `shade`:142, `blurRgb`:147
- 179–484 (306 стр.) **MapDoc**
- 485–660 (176 стр.) **рендер**
- 661–1306 (646 стр.) **вода**
- 1307–1344 (38 стр.) **рябь воды**
- 1345–1368 (24 стр.) **рваный край: пиксель за контуром листа просто прозрачен**
- 1369–1437 (69 стр.) **вода: море, озёра, реки — одна вода, потому что озеро в маске**
- 1438–1503 (66 стр.) **море по климату: бирюза в тепле, свинец в холоде, лёд у полюсов**
- 1504–1531 (28 стр.) **солёное озеро: молочный оттенок по клеткам гидросети.**
- 1532–1624 (93 стр.) **суша**
- 1625–1638 (14 стр.) **течения: стрелки поверх воды, под болотом и реками**
- 1639–1652 (14 стр.) **болото: поверх суши, под реками и линией берега**
- 1653–1668 (16 стр.) **горы: поверх суши и болота, под реками**
- 1669–1684 (16 стр.) **страны: поверх гор и болота, под реками**
- 1685–1698 (14 стр.) **вода: реки и озёра поверх суши, под линией берега**
- 1699–1708 (10 стр.) **линия берега**
- 1709–1721 (13 стр.) **линия экватора: тёплый пунктир по миру, толщина ~1.5 px.**
- 1722–1765 (44 стр.) **виньетка по краям листа**
- 1766–1858 (93 стр.) **кисть**
- 1859–1901 (43 стр.) **служебное**
- 1902–2011 (110 стр.) **вода (гидросеть)** — `hydroUnion`:1910, `hydroUnion2`:1919, `hydroStroke`:1926

## worldgen.js — 1948 строк

- 1–256 (256 стр.) начало файла — `mulberry32`:91, `boxBlurF32`:107, `coastOffset`:144, `addCoastRoughness`:190
- 257–715 (459 стр.) **шум границ** — `plateWiggle`:285, `generate`:691
- 716–719 (4 стр.) **скопления и материки**
- 720–935 (216 стр.) **1. плиты**
- 936–1407 (472 стр.) **2. скелет суши**
- 1408–1411 (4 стр.) **3. поле суши**
- 1412–1580 (169 стр.) **2.5. шероховатость**
- 1581–1742 (162 стр.) **4. маска, высоты, реки**
- 1743–1948 (206 стр.) **5. реки и озёра** — `countRivers`:1937

## view.js — 1327 строк

- 1–443 (443 стр.) начало файла — `measureLabel`:28, `drawLabel`:49, `boneRange`:132
- 444–1327 (884 стр.) **draw**

## climate.js — 720 строк

- 1–490 (490 стр.) начало файла — `now`:107, `majorityBiome`:116, `latitudeAt`:161, `zonalWind`:172, `altitudeOf`:185, `smoothLand`:204, `capacityAt`:240, `subsidenceAt`:247, `storminessAt`:253, `seaTempAt`:259, `meridionalWind`:270, `waterAt`:281, `buildCurrents`:292, `advectSst`:374 … ещё 4
- 491–509 (19 стр.) **температура и высота**
- 510–520 (11 стр.) **течения и температура воды**
- 521–579 (59 стр.) **влага: строчный проход по зональному ветру.**
- 580–605 (26 стр.) **биомы**
- 606–720 (115 стр.) **статистика по поясам: тесты и документация читают одни числа.** — `estimate`:670, `latitudeAtY`:699

## tectonics.js — 403 строк

- 33–72 (40 стр.) **шум** — `hash2`:37, `vnoise`:45, `fbm`:59
- 73–234 (162 стр.) **геометрия** — `pointInPoly`:75, `plateOf`:87, `hostPlate`:99, `distToSeg`:116, `build`:130
- 235–327 (93 стр.) **границы плит**
- 328–403 (76 стр.) **горячие точки: короткие цепочки по движению плиты.** — `now`:397

## countries.js — 381 строк

- 1–164 (164 стр.) начало файла — `num`:31, `cleanPart`:37, `normalize`:57, `nextId`:93, `partsOf`:99, `bounds`:103, `partContains`:119, `pointIn`:132, `segDistSq`:137, `distanceToBorderSq`:151
- 165–233 (69 стр.) **упрощение** — `simplifyClosed`:177
- 234–340 (107 стр.) **штрих** — `hash2`:244, `smoothNoise`:252, `wobbleClosed`:266, `dashRuns`:301
- 341–381 (41 стр.) **файл** — `toJSON`:343, `fromJSON`:360

## appearance.js — 366 строк

- 18–46 (29 стр.) **стиль карты** — `normalizeMapStyle`:31
- 47–83 (37 стр.) **цвета** — `hexToRgb`:49, `rgbToHex`:57, `mixRgb`:61, `mixHex`:65, `hexToRgba`:69, `luminance`:74
- 84–189 (106 стр.) **рваный край** — `hash1`:86, `noise1`:93, `tearAmount`:101, `tearInset`:108, `isTornOut`:118, `traceTear`:136, `applyTearMask`:177
- 190–366 (177 стр.) **тема интерфейса** — `normalizeUiTheme`:255, `themeCss`:272, `applyUiTheme`:333

## hotkeys.js — 350 строк

- 33–39 (7 стр.) **файл**
- 40–44 (5 стр.) **правка**
- 45–53 (9 стр.) **вид**
- 54–68 (15 стр.) **инструменты**
- 69–77 (9 стр.) **программа**
- 78–191 (114 стр.) **разбор клавиш** — `canonicalKey`:106, `eventKey`:118, `eventCombo`:143, `parseCombo`:159, `isBindable`:188
- 192–350 (159 стр.) **привязки** — `rebuild`:194, `apply`:210, `defaults`:231, `serialize`:238, `keysOf`:247, `hasBinding`:251, `labelOf`:255, `display`:261, `assign`:271, `clear`:291, `resetOne`:297, `resetAll`:311, `resolve`:321

## mountains.js — 333 строк

- 30–39 (10 стр.) **шум** — `hash2`:32
- 40–78 (39 стр.) **расстояние** — `distanceToSea`:43
- 79–304 (226 стр.) **геометрия** — `simplify`:81, `smooth`:115, `polylineLength`:132, `build`:145, `now`:301
- 305–333 (29 стр.) **файл** — `toJSON`:307, `fromJSON`:319

## coastsnap.js — 324 строк

- 1–324 (324 стр.) начало файла — `pointInContours`:26, `touchesWater`:42, `regionHasWater`:63, `shoelace`:115, `smoothLoop`:123, `dedupe`:140, `snap`:158

## worlddoc.js — 246 строк

- 81–119 (39 стр.) **оформление**
- 120–191 (72 стр.) **чанки**
- 192–246 (55 стр.) **рендер**

## fonts.js — 164 строк

- 1–164 (164 стр.) начало файла — `byId`:51, `family`:58, `list`:64, `resolveId`:69, `prettify`:74, `register`:81, `refresh`:106, `preloadBundled`:137, `init`:147, `customCount`:157
