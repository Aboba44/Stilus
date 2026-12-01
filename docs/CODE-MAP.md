# Карта кода Stilus

> Сгенерировано `npm run code-map` (`scripts/code-map.js`); руками не править.
> Номера строк действительны на момент генерации — после крупных правок перегенерировать.

**Как пользоваться:** найти нужный раздел → `grep -n "имя" файл` → читать диапазон
через `offset`/`limit`. Файл целиком не читать: это десятки тысяч токенов.

| Файл | Строк | Символов | ≈токенов целиком |
|---|---|---|---|
| `app.js` | 10659 | 382304 | ~106196 |
| `mapdoc.js` | 2487 | 103700 | ~28806 |
| `hydro.js` | 2390 | 87854 | ~24404 |
| `worldgen.js` | 1948 | 79146 | ~21985 |
| `view.js` | 1327 | 47627 | ~13230 |
| `climate.js` | 972 | 36785 | ~10218 |
| `countries.js` | 892 | 29631 | ~8231 |
| `mountains.js` | 453 | 16848 | ~4680 |
| `tectonics.js` | 403 | 14951 | ~4153 |
| `appearance.js` | 366 | 12043 | ~3345 |
| `hotkeys.js` | 351 | 13601 | ~3778 |
| `coastsnap.js` | 324 | 11354 | ~3154 |
| `viewmodes.js` | 318 | 10423 | ~2895 |
| `worlddoc.js` | 246 | 8950 | ~2486 |
| `i18n.js` | 196 | 6714 | ~1865 |
| `fonts.js` | 164 | 5556 | ~1543 |

## app.js — 10659 строк

- 314–466 (153 стр.) **утилиты** — `setDirty`:316, `busy`:324, `setBusyText`:329, `idle`:333, `updateMeta`:337, `unionRect`:365, `requestFlush`:376, `flush`:382, `drawScene`:406
- 467–723 (257 стр.) **карта** — `extractRect`:469, `restoreRect`:480, `newMap`:488, `commitStroke`:553, `undo`:576, `redo`:585, `applyEntry`:594
- 724–957 (234 стр.) **генератор** — `generateWorld`:731, `worldTectonics`:787, `worldClimate`:793, `lakeMinShareFrom`:804, `worldLakeMinShare`:810, `buildWorldHydro`:819, `buildWorldMountains`:900, `syncMountainsToggle`:933, `toggleMountains`:944
- 958–1167 (210 стр.) **климат** — `rebuildClimateNow`:964, `readClimateSliders`:1001, `syncClimatePanel`:1012, `openClimatePanel`:1045, `closeClimatePanel`:1070, `bindClimatePanel`:1081, `rebuildHydro`:1121
- 1168–1437 (270 стр.) **ручная вода** — `cloneHydro`:1175, `ensureHydro`:1180, `nextHydroId`:1198, `widthSpan`:1205, `updateHydroStats`:1214, `preserveHandHydro`:1254, `markHydroStale`:1279, `hydroFeature`:1289, `selectedWater`:1298, `hydroBounds`:1304, `distToSegmentSq`:1322, `pointInPolygon`:1333, `waterHitAt`:1348, `selectWater`:1390 … ещё 2
- 1438–1652 (215 стр.) **болото** — `startMarshDraw`:1441, `appendMarshPoint`:1455, `marshNearFirst`:1467, `finishMarshDraw`:1476, `cancelMarshDraw`:1515, `insertMarshNode`:1524, `deleteMarshNode`:1566, `setMarshDensity`:1600, `syncMarshPanel`:1629
- 1653–1867 (215 стр.) **страны** — `countryList`:1662, `cloneCountries`:1668, `selectedCountry`:1672, `countryById`:1678, `countryBoundsOf`:1684, `selectCountry`:1689, `countryHitAt`:1701, `countryNodeAt`:1727, `commitCountries`:1748, `countryBlockerParts`:1769, `countrySnapTolerance`:1785, `conformCountryParts`:1794, `clipCountryToNeighbors`:1817, `stitchCountryBorders`:1835
- 1868–2034 (167 стр.) **список стран, порядок старшинства и проверка границ** — `countryNameOf`:1870, `renderCountryList`:1876, `moveCountryOrder`:1939, `focusCountryOnMap`:1953, `countryIssueText`:1968, `renderCountryIssues`:1980, `focusCountryIssue`:2007, `checkCountryBorders`:2019, `clearCountryIssues`:2028
- 2035–2214 (180 стр.) **контур: клики или протяжка, замыкание у первой точки** — `startCountryDraw`:2037, `appendCountryPoint`:2051, `countryNearFirst`:2063, `finishCountryDraw`:2072, `cancelCountryDraw`:2145, `insertCountryNode`:2154, `deleteCountryNode`:2193
- 2215–2575 (361 стр.) **перетаскивание: страна целиком или один узел** — `beginCountryDrag`:2217, `moveCountryDrag`:2236, `endCountryDrag`:2284, `setCountryName`:2310, `setCountryStyle`:2324, `setCountryBrush`:2360, `snapCountryToCoast`:2373, `deleteCountry`:2395, `syncCountryPanel`:2414, `countryEditState`:2471, `bindCountryPanel`:2487, `waterMouthAt`:2570
- 2576–2806 (231 стр.) **рельеф для редактора** — `ensureTerrain`:2578, `waterKindAt`:2603, `nearestRiverHit`:2628, `waterParentField`:2664, `extendWaterDownhill`:2694
- 2807–3428 (622 стр.) **проверка физики и правка** — `segmentsCross`:2809, `computeWaterIssues`:2819, `refreshWaterIssues`:2884, `insertWaterNode`:2888, `deleteWaterNode`:2934, `splitWater`:2969, `reverseWater`:3013, `finishWaterDraw`:3034, `beginWaterDrag`:3078, `moveWaterDrag`:3113, `endWaterDrag`:3157, `commitHydro`:3176, `deleteWater`:3192, `renameWater`:3212 … ещё 8
- 3429–3461 (33 стр.) **кисть** — `worldFromEvent`:3431, `trackPointer`:3436, `activeBrush`:3444, `brushOpts`:3450
- 3462–3606 (145 стр.) **кисть высоты** — `heightAmount`:3469, `startHeightStroke`:3476, `heightStrokeTo`:3487, `commitHeightStroke`:3513, `recalcClimateFromHeights`:3541, `syncHeightPanel`:3569, `startPaint`:3586, `paintTo`:3595
- 3607–4151 (545 стр.) **события** — `onPointerDown`:3609, `onPointerMove`:3881, `onPointerUp`:4015, `onWheel`:4126, `wheelBrush`:4146
- 4152–4368 (217 стр.) **штампы** — `snapshotStamps`:4156, `commitStamps`:4161, `stampIndexAt`:4171, `selectedStamp`:4193, `isSelected`:4198, `selectedStamps`:4202, `pruneSelection`:4209, `stampBounds`:4216, `stampsInRect`:4238, `addStamp`:4248, `editSelected`:4276, `selectionCenter`:4289, `transformSelected`:4300, `deleteSelection`:4327 … ещё 2
- 4369–5168 (800 стр.) **слои и надписи** — `normalizeMapLayers`:4373, `layerName`:4401, `resetMapLayers`:4408, `nextLayerIdFromLayers`:4413, `layerById`:4422, `layerOf`:4427, `activeMapLayer`:4431, `layerForNewObject`:4438, `labelMeasure`:4445, `measureLabelDim`:4450, `normalizeBones`:4454, `boneRange`:4463, `labelFrameDims`:4473, `labelBounds`:4488 … ещё 34
- 5169–5254 (86 стр.) **оформление** — `paletteColor`:5176, `queueAppearance`:5196, `setMapPalette`:5213, `setMapColor`:5226, `applyMapPreset`:5236, `setMapShore`:5240, `applyMapStyle`:5248
- 5255–5323 (69 стр.) **текстуры карты** — `loadImage`:5257, `normalizeTextureImage`:5270, `makeTextureEntry`:5303, `applyTexturesToDoc`:5317
- 5324–5512 (189 стр.) **личная библиотека текстур** — `loadTextureLibrary`:5326, `saveTextureToLibrary`:5339, `libraryItemById`:5358, `applyLibraryTexture`:5362, `deleteLibraryTexture`:5396, `chooseLibraryTexture`:5411, `renderTextureLibrary`:5430
- 5513–5635 (123 стр.) **последнее оформление карты** — `lastAppearancePayload`:5515, `scheduleLastAppearanceSave`:5534, `saveLastAppearanceNow`:5543, `loadLastAppearance`:5554, `chooseMapTexture`:5601, `clearMapTexture`:5627
- 5636–5796 (161 стр.) **тема интерфейса** — `updateViewTheme`:5638, `applyUiThemeToApp`:5650, `setUiColor`:5656, `applyUiPreset`:5668, `scheduleThemeSave`:5680, `saveThemeNow`:5688, `loadTheme`:5698, `chooseUiTexture`:5711, `clearUiTexture`:5737, `resetMapAppearance`:5749, `resetUiAppearance`:5767, `applyLoadedAppearance`:5776
- 5797–6222 (426 стр.) **разметка ателье** — `fillSection`:5799, `makeColorRow`:5820, `makeRange`:5848, `makeSelect`:5881, `makeTextureCard`:5902, `buildMapPresets`:5942, `buildMapPreview`:5972, `buildMapColors`:5996, `buildMapTextures`:6022, `buildAtmosphere`:6070, `buildUiPresets`:6110, `buildUiColors`:6140, `buildUiTexture`:6152, `buildCustomizer`:6211
- 6223–6317 (95 стр.) **синхронизация UI** — `syncMapStyleControls`:6225, `syncTextureCards`:6245, `syncMapControls`:6257, `syncUiControls`:6279, `syncCustomizer`:6311
- 6318–6408 (91 стр.) **превью** — `schedulePreview`:6320, `renderMapPreview`:6326, `renderMapPreviewInner`:6337, `switchCustomizeTab`:6372, `openCustomize`:6389, `closeCustomize`:6402
- 6409–6732 (324 стр.) **настройки** — `hotkeyStatus`:6415, `renderHotkeyList`:6420, `startHotkeyCapture`:6448, `onHotkeyCapture`:6457, `afterHotkeysChanged`:6500, `applyHotkeyTitles`:6507, `saveHotkeys`:6527, `loadHotkeys`:6535, `renderLangChips`:6546, `refreshTranslatedUi`:6564, `loadLang`:6616, `setUiLang`:6628, `openSettings`:6639, `closeSettings`:6653 … ещё 2
- 6733–6931 (199 стр.) **видимость** — `stampCategory`:6743, `visibilityGroupCounts`:6748, `renderVisibilityList`:6757, `applyBaseVisibility`:6818, `applySymbolVisibility`:6825, `syncHeightLegend`:6834, `toggleVisibilityItem`:6863, `showAllVisibility`:6886, `resetVisibility`:6908
- 6932–7107 (176 стр.) **вид карты** — `viewModeLabel`:6940, `renderModeSelect`:6954, `applyViewMode`:6977, `markViewCustom`:7004, `mapViewPayload`:7019, `saveMapViewSoon`:7037, `saveMapViewNow`:7046, `loadMapView`:7058, `bindModeSelect`:7089
- 7108–7421 (314 стр.) **свои пресеты вида** — `currentViewMountains`:7114, `presetNameDefault`:7121, `presetHint`:7130, `nextPresetId`:7137, `renderPresetList`:7147, `openPresetDialog`:7192, `closePresetDialog`:7221, `createPreset`:7231, `renamePreset`:7267, `askUpdatePreset`:7291, `clearPresetConfirm`:7302, `updatePreset`:7310, `deletePreset`:7330, `bindPresetDialog`:7346 … ещё 4
- 7422–7455 (34 стр.) **выход из программы** — `openExitPrompt`:7424, `closeExitPrompt`:7437, `answerExit`:7443
- 7456–7542 (87 стр.) **кнопки окна в шапке** — `setWindowMaximized`:7458, `updateHint`:7492
- 7543–7668 (126 стр.) **инструменты и режимы** — `syncPanelModes`:7574, `setToolsOpen`:7591, `setWaterFlyout`:7600, `setTool`:7608, `updateZoomLabel`:7659, `zoomBy`:7663
- 7669–8105 (437 стр.) **файлы** — `terrainCoarsePayload`:7675, `saveMap`:7687, `openMapData`:7775, `openMap`:8013, `openMapFromShell`:8023, `exportPng`:8031
- 8106–8190 (85 стр.) **старт-экран математика листа** — `fitSheet`:8115, `sheetFromArea`:8138, `matchAspect`:8143, `matchStep`:8152, `ratioLabel`:8167, `mpLabel`:8182, `estimateSeconds`:8187
- 8191–8585 (395 стр.) **построение и синхронизация стартового экрана** — `makeChip`:8193, `renderStartScreen`:8201, `applyAspect`:8263, `applyStep`:8275, `applyLegacy`:8286, `applyType`:8298, `onSheetInput`:8311, `commitSheet`:8342, `swapSheet`:8356, `syncSheetChips`:8366, `syncSheetPreview`:8380, `sheetInvalid`:8398, `syncSheetNote`:8404, `syncLayerUI`:8429 … ещё 9
- 8586–8641 (56 стр.) **память настроек новой карты (%APPDATA%\Stilus\settings.json)** — `saveNewMapOptions`:8588, `loadNewMapOptions`:8603
- 8642–9058 (417 стр.) **инициализация панели «Надписи» и «Слои»** — `populateFontOptions`:8649, `renderUserFonts`:8675, `addUserFonts`:8700, `removeUserFont`:8738, `syncLabelPanel`:8757, `renderLayerPanel`:8813, `setActiveLayer`:8905, `renameLayer`:8912, `addLayer`:8955, `moveLayer`:8974, `deleteLayer`:8988, `moveSelectionToLayer`:9028
- 9059–9953 (895 стр.) **обработчики интерфейса** — `bind`:9063, `bindToolbar`:9085, `bindBrushes`:9132, `bindPlateEditor`:9253, `bindLabelPanel`:9304, `bindLayerPanel`:9429, `bindAssetPanel`:9454, `bindStartScreen`:9480, `bindDialogs`:9511, `bindCanvasInput`:9522, `bindHotkeys`:9546, `bindShellEvents`:9817, `setBrushSize`:9841, `adjustBrush`:9856 … ещё 3
- 9954–10659 (706 стр.) **плиты** — `plateSpeed`:9958, `plateAngleDeg`:9962, `syncPlatePanel`:9966, `selectPlate`:10017, `openPlateEditor`:10028, `closePlateEditor`:10061, `plateHitAt`:10086, `movePlateDrag`:10112, `addPlate`:10137, `deletePlate`:10162, `applyPlateEdits`:10178, `togglePlates`:10286, `fitView`:10303, `handleAction`:10309 … ещё 1

## mapdoc.js — 2487 строк

- 16–53 (38 стр.) **оттенки биомов**
- 54–98 (45 стр.) **гипсометрическая шкала** — `heightRampColor`:85
- 99–173 (75 стр.) **шум** — `hash2`:101, `smoothStep01`:108, `noise2`:112, `fbm2`:126, `sampleTexture`:134, `blendChannel`:164
- 174–204 (31 стр.) **преобразование** — `dt1d`:180
- 205–261 (57 стр.) **палитры** — `hexToRgb`:214, `mixRgb`:221, `shade`:225, `blurRgb`:230
- 262–805 (544 стр.) **MapDoc**
- 806–981 (176 стр.) **рендер**
- 982–1662 (681 стр.) **вода**
- 1663–1716 (54 стр.) **рябь воды**
- 1717–1740 (24 стр.) **рваный край: пиксель за контуром листа просто прозрачен**
- 1741–1812 (72 стр.) **вода: море, озёра, реки — одна вода, потому что озеро в маске**
- 1813–1923 (111 стр.) **море по климату: бирюза в тепле, свинец в холоде, лёд у полюсов**
- 1924–1951 (28 стр.) **солёное озеро: молочный оттенок по клеткам гидросети.**
- 1952–2008 (57 стр.) **суша**
- 2009–2035 (27 стр.) **горизонтали: линии по высоте, тонкие, в экранных пикселях.**
- 2036–2097 (62 стр.) **отмывка рельефа: склоны светлее или темнее по освещённости.**
- 2098–2111 (14 стр.) **течения: стрелки поверх воды, под болотом и реками**
- 2112–2125 (14 стр.) **болото: поверх суши, под реками и линией берега**
- 2126–2141 (16 стр.) **горы: поверх суши и болота, под реками**
- 2142–2157 (16 стр.) **страны: поверх гор и болота, под реками**
- 2158–2171 (14 стр.) **вода: реки и озёра поверх суши, под линией берега**
- 2172–2181 (10 стр.) **линия берега**
- 2182–2194 (13 стр.) **линия экватора: тёплый пунктир по миру, толщина ~1.5 px.**
- 2195–2238 (44 стр.) **виньетка по краям листа**
- 2239–2331 (93 стр.) **кисть**
- 2332–2374 (43 стр.) **служебное**
- 2375–2487 (113 стр.) **вода (гидросеть)** — `hydroUnion`:2383, `hydroUnion2`:2392, `hydroStroke`:2399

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

## climate.js — 972 строк

- 106–721 (616 стр.) **модель v2 (новые карты). Старые карты без `params.climate.v` считаются** — `hash2`:154, `valueNoise`:160, `now`:174, `majorityBiome`:183, `latitudeAt`:228, `zonalWind`:239, `altitudeOf`:252, `smoothLand`:271, `capacityAt`:307, `subsidenceAt`:314, `storminessAt`:320, `seaTempAt`:326, `meridionalWind`:337, `waterAt`:348 … ещё 10
- 722–740 (19 стр.) **температура и высота**
- 741–751 (11 стр.) **течения и температура воды**
- 752–830 (79 стр.) **влага.**
- 831–856 (26 стр.) **биомы**
- 857–972 (116 стр.) **статистика по поясам: тесты и документация читают одни числа.** — `estimate`:921, `latitudeAtY`:950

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

## appearance.js — 366 строк

- 18–46 (29 стр.) **стиль карты** — `normalizeMapStyle`:31
- 47–83 (37 стр.) **цвета** — `hexToRgb`:49, `rgbToHex`:57, `mixRgb`:61, `mixHex`:65, `hexToRgba`:69, `luminance`:74
- 84–189 (106 стр.) **рваный край** — `hash1`:86, `noise1`:93, `tearAmount`:101, `tearInset`:108, `isTornOut`:118, `traceTear`:136, `applyTearMask`:177
- 190–366 (177 стр.) **тема интерфейса** — `normalizeUiTheme`:255, `themeCss`:272, `applyUiTheme`:333

## hotkeys.js — 351 строк

- 33–39 (7 стр.) **файл**
- 40–44 (5 стр.) **правка**
- 45–53 (9 стр.) **вид**
- 54–69 (16 стр.) **инструменты**
- 70–78 (9 стр.) **программа**
- 79–192 (114 стр.) **разбор клавиш** — `canonicalKey`:107, `eventKey`:119, `eventCombo`:144, `parseCombo`:160, `isBindable`:189
- 193–351 (159 стр.) **привязки** — `rebuild`:195, `apply`:211, `defaults`:232, `serialize`:239, `keysOf`:248, `hasBinding`:252, `labelOf`:256, `display`:262, `assign`:272, `clear`:292, `resetOne`:298, `resetAll`:312, `resolve`:322

## coastsnap.js — 324 строк

- 1–324 (324 стр.) начало файла — `pointInContours`:26, `touchesWater`:42, `regionHasWater`:63, `shoelace`:115, `smoothLoop`:123, `dedupe`:140, `snap`:158

## viewmodes.js — 318 строк

- 1–318 (318 стр.) начало файла — `flags`:54, `cleanName`:124, `cleanGroups`:129, `cleanVisibility`:145, `sameGroups`:155, `idTaken`:164, `cleanPresets`:172, `userMode`:194, `modes`:206, `byId`:211, `flagsOf`:217, `mountainsOn`:223, `hiddenGroupsOf`:229, `defaults`:235 … ещё 3

## worlddoc.js — 246 строк

- 81–119 (39 стр.) **оформление**
- 120–191 (72 стр.) **чанки**
- 192–246 (55 стр.) **рендер**

## i18n.js — 196 строк

- 1–196 (196 стр.) начало файла — `dictionaries`:29, `resolve`:34, `detect`:41, `ruIndex`:48, `pluralCategory`:58, `fill`:67, `ruText`:79, `t`:90, `plural`:109, `apply`:129, `setLang`:166

## fonts.js — 164 строк

- 1–164 (164 стр.) начало файла — `byId`:51, `family`:58, `list`:64, `resolveId`:69, `prettify`:74, `register`:81, `refresh`:106, `preloadBundled`:137, `init`:147, `customCount`:157
