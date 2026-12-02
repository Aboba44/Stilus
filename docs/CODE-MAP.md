# Карта кода Stilus

> Сгенерировано `npm run code-map` (`scripts/code-map.js`); руками не править.
> Номера строк действительны на момент генерации — после крупных правок перегенерировать.

**Как пользоваться:** найти нужный раздел → `grep -n "имя" файл` → читать диапазон
через `offset`/`limit`. Файл целиком не читать: это десятки тысяч токенов.

| Файл | Строк | Символов | ≈токенов целиком |
|---|---|---|---|
| `app.js` | 13485 | 490591 | ~136275 |
| `mapdoc.js` | 2891 | 120319 | ~33422 |
| `hydro.js` | 2680 | 101114 | ~28087 |
| `worldgen.js` | 1963 | 80119 | ~22255 |
| `view.js` | 1413 | 51564 | ~14323 |
| `climate.js` | 1102 | 41503 | ~11529 |
| `countries.js` | 892 | 29631 | ~8231 |
| `chunkdoc.js` | 634 | 23745 | ~6596 |
| `mountains.js` | 489 | 18159 | ~5044 |
| `tectonics.js` | 403 | 14951 | ~4153 |
| `hotkeys.js` | 386 | 14952 | ~4153 |
| `appearance.js` | 366 | 12043 | ~3345 |
| `assets.js` | 328 | 10250 | ~2847 |
| `coastsnap.js` | 324 | 11354 | ~3154 |
| `viewmodes.js` | 318 | 10423 | ~2895 |
| `region.js` | 279 | 9011 | ~2503 |
| `worlddoc.js` | 246 | 8970 | ~2492 |
| `prefs.js` | 223 | 7078 | ~1966 |
| `i18n.js` | 196 | 6714 | ~1865 |
| `fonts.js` | 164 | 5556 | ~1543 |
| `worldtypes.js` | 150 | 4317 | ~1199 |
| `tools.js` | 135 | 5100 | ~1417 |
| `controls.js` | 70 | 2247 | ~624 |
| `ui.js` | 44 | 1304 | ~362 |

## app.js — 13485 строк

- 398–558 (161 стр.) **утилиты** — `setDirty`:400, `busy`:408, `setBusyText`:413, `idle`:417, `updateMeta`:421, `unionRect`:450, `requestFlush`:461, `flush`:467, `drawScene`:492
- 559–932 (374 стр.) **карта** — `extractRect`:561, `restoreRect`:572, `leaveChunkProject`:584, `newMap`:593, `commitStroke`:668, `undo`:714, `redo`:723, `applyEntry`:732
- 933–1180 (248 стр.) **генератор** — `generateWorld`:940, `worldTectonics`:997, `worldClimate`:1003, `lakeMinShareFrom`:1014, `worldLakeMinShare`:1020, `worldWidthKm`:1029, `buildWorldHydro`:1039, `buildWorldMountains`:1122, `syncMountainsToggle`:1156, `toggleMountains`:1167
- 1181–1399 (219 стр.) **климат** — `rebuildClimateNow`:1187, `readClimateSliders`:1224, `syncClimatePanel`:1235, `openClimatePanel`:1268, `closeClimatePanel`:1297, `bindClimatePanel`:1308, `rebuildHydro`:1348
- 1400–1708 (309 стр.) **ручная вода** — `cloneHydro`:1407, `ensureHydro`:1412, `nextHydroId`:1430, `widthSpan`:1437, `updateHydroStats`:1446, `preserveHandHydro`:1486, `markHydroStale`:1511, `maskWaterFn`:1522, `pruneHydroToLand`:1539, `hydroFeature`:1560, `selectedWater`:1569, `hydroBounds`:1575, `distToSegmentSq`:1593, `pointInPolygon`:1604 … ещё 4
- 1709–1923 (215 стр.) **болото** — `startMarshDraw`:1712, `appendMarshPoint`:1726, `marshNearFirst`:1738, `finishMarshDraw`:1747, `cancelMarshDraw`:1786, `insertMarshNode`:1795, `deleteMarshNode`:1837, `setMarshDensity`:1871, `syncMarshPanel`:1900
- 1924–2138 (215 стр.) **страны** — `countryList`:1933, `cloneCountries`:1939, `selectedCountry`:1943, `countryById`:1949, `countryBoundsOf`:1955, `selectCountry`:1960, `countryHitAt`:1972, `countryNodeAt`:1998, `commitCountries`:2019, `countryBlockerParts`:2040, `countrySnapTolerance`:2056, `conformCountryParts`:2065, `clipCountryToNeighbors`:2088, `stitchCountryBorders`:2106
- 2139–2305 (167 стр.) **список стран, порядок старшинства и проверка границ** — `countryNameOf`:2141, `renderCountryList`:2147, `moveCountryOrder`:2210, `focusCountryOnMap`:2224, `countryIssueText`:2239, `renderCountryIssues`:2251, `focusCountryIssue`:2278, `checkCountryBorders`:2290, `clearCountryIssues`:2299
- 2306–2485 (180 стр.) **контур: клики или протяжка, замыкание у первой точки** — `startCountryDraw`:2308, `appendCountryPoint`:2322, `countryNearFirst`:2334, `finishCountryDraw`:2343, `cancelCountryDraw`:2416, `insertCountryNode`:2425, `deleteCountryNode`:2464
- 2486–2846 (361 стр.) **перетаскивание: страна целиком или один узел** — `beginCountryDrag`:2488, `moveCountryDrag`:2507, `endCountryDrag`:2555, `setCountryName`:2581, `setCountryStyle`:2595, `setCountryBrush`:2631, `snapCountryToCoast`:2644, `deleteCountry`:2666, `syncCountryPanel`:2685, `countryEditState`:2742, `bindCountryPanel`:2758, `waterMouthAt`:2841
- 2847–3077 (231 стр.) **рельеф для редактора** — `ensureTerrain`:2849, `waterKindAt`:2874, `nearestRiverHit`:2899, `waterParentField`:2935, `extendWaterDownhill`:2965
- 3078–3710 (633 стр.) **проверка физики и правка** — `segmentsCross`:3080, `computeWaterIssues`:3090, `refreshWaterIssues`:3155, `insertWaterNode`:3159, `deleteWaterNode`:3205, `splitWater`:3240, `reverseWater`:3284, `finishWaterDraw`:3305, `beginWaterDrag`:3349, `moveWaterDrag`:3384, `endWaterDrag`:3428, `commitHydro`:3447, `deleteWater`:3463, `renameWater`:3484 … ещё 8
- 3711–3743 (33 стр.) **кисть** — `worldFromEvent`:3713, `trackPointer`:3718, `activeBrush`:3726, `brushOpts`:3732
- 3744–3909 (166 стр.) **кисть высоты** — `heightAmount`:3751, `startHeightStroke`:3758, `heightStrokeTo`:3769, `commitHeightStroke`:3812, `recalcClimateFromHeights`:3844, `syncHeightPanel`:3872, `startPaint`:3889, `paintTo`:3898
- 3910–4180 (271 стр.) **лассо** — `regionPercent`:3918, `syncRegionPanel`:3925, `bindRegionPanel`:3935, `startRegionDraw`:3940, `appendRegionPoint`:3948, `finishRegionDraw`:3959, `cancelRegion`:3979, `beginRegionDrag`:3994, `applyRegionDrag`:4014, `endRegionDrag`:4047, `moveRegionHeights`:4121, `fillRegionWithWater`:4154
- 4181–4798 (618 стр.) **события** — `onPointerDown`:4183, `onPointerMove`:4506, `onPointerUp`:4651, `onWheel`:4770, `wheelBrush`:4792
- 4799–5029 (231 стр.) **штампы** — `snapshotStamps`:4803, `commitStamps`:4808, `stampDims`:4818, `stampIndexAt`:4826, `selectedStamp`:4848, `isSelected`:4853, `selectedStamps`:4857, `pruneSelection`:4864, `stampBounds`:4871, `stampsInRect`:4894, `addStamp`:4903, `editSelected`:4935, `selectionCenter`:4948, `transformSelected`:4959 … ещё 3
- 5030–5480 (451 стр.) **слои и надписи** — `normalizeMapLayers`:5034, `layerName`:5062, `resetMapLayers`:5069, `nextLayerIdFromLayers`:5074, `layerById`:5083, `layerOf`:5088, `activeMapLayer`:5092, `layerForNewObject`:5099, `labelMeasure`:5106, `measureLabelDim`:5111, `normalizeBones`:5115, `boneRange`:5124, `labelFrameDims`:5134, `labelBounds`:5149 … ещё 19
- 5481–6387 (907 стр.) **символы** — `scheduleAssetReload`:5496, `ensureAssetCaches`:5505, `assetByRel`:5522, `topGroup`:5528, `packNameOf`:5533, `isHiddenAsset`:5541, `packMetaOf`:5546, `assetColumns`:5561, `assetSizeMulOf`:5566, `saveAssetMetaSoon`:5574, `touchRecent`:5585, `groupLabel`:5592, `groupCounts`:5597, `isFavorite`:5606 … ещё 37
- 6388–6734 (347 стр.) **метаданные и меню** — `loadAssetInfo`:6392, `setAssetSort`:6411, `currentGroupPath`:6419, `afterImport`:6425, `importAssetsDialog`:6439, `importAssetPaths`:6448, `bindAssetExtras`:6454, `closeAssetMenu`:6534, `menuButton`:6540, `openAssetMenu`:6552, `toggleHiddenAsset`:6579, `normalizeAssetSize`:6589, `askText`:6600, `promptAssetSize`:6653 … ещё 5
- 6735–6847 (113 стр.) **оформление** — `paletteColor`:6742, `queueAppearance`:6789, `setMapPalette`:6806, `setMapColor`:6819, `applyMapPreset`:6829, `setMapShore`:6833, `applyMapStyle`:6841
- 6848–6916 (69 стр.) **текстуры карты** — `loadImage`:6850, `normalizeTextureImage`:6863, `makeTextureEntry`:6896, `applyTexturesToDoc`:6910
- 6917–7105 (189 стр.) **личная библиотека текстур** — `loadTextureLibrary`:6919, `saveTextureToLibrary`:6932, `libraryItemById`:6951, `applyLibraryTexture`:6955, `deleteLibraryTexture`:6989, `chooseLibraryTexture`:7004, `renderTextureLibrary`:7023
- 7106–7228 (123 стр.) **последнее оформление карты** — `lastAppearancePayload`:7108, `scheduleLastAppearanceSave`:7127, `saveLastAppearanceNow`:7136, `loadLastAppearance`:7147, `chooseMapTexture`:7194, `clearMapTexture`:7220
- 7229–7408 (180 стр.) **тема интерфейса** — `updateViewTheme`:7231, `applyUiThemeToApp`:7243, `setUiColor`:7249, `applyUiPreset`:7261, `scheduleThemeSave`:7273, `saveThemeNow`:7281, `loadTheme`:7291, `chooseUiTexture`:7304, `clearUiTexture`:7330, `resetMapAppearance`:7342, `resetUiAppearance`:7379, `applyLoadedAppearance`:7388
- 7409–7877 (469 стр.) **разметка ателье** — `fillSection`:7411, `makeColorRow`:7432, `makeRange`:7460, `makeSelect`:7493, `makeTextureCard`:7514, `buildMapPresets`:7554, `buildMapPreview`:7584, `buildMapColors`:7608, `buildMapTextures`:7677, `buildAtmosphere`:7725, `buildUiPresets`:7765, `buildUiColors`:7795, `buildUiTexture`:7807, `buildCustomizer`:7866
- 7878–7974 (97 стр.) **синхронизация UI** — `syncMapStyleControls`:7880, `syncTextureCards`:7900, `syncMapControls`:7912, `syncUiControls`:7936, `syncCustomizer`:7968
- 7975–8069 (95 стр.) **превью** — `schedulePreview`:7977, `renderMapPreview`:7983, `renderMapPreviewInner`:7994, `switchCustomizeTab`:8029, `openCustomize`:8046, `closeCustomize`:8063
- 8070–8079 (10 стр.) **настройки** — `hotkeyStatus`:8076
- 8080–8109 (30 стр.) **сброс и перенос настроек** — `renderPrefsList`:8091
- 8110–8210 (101 стр.) **мышь и жесты** — `saveControls`:8130, `renderControlsSettings`:8141, `loadControls`:8198
- 8211–8344 (134 стр.) **режим интерфейса и масштаб** — `uiApi`:8220, `saveUi`:8224, `applyUiMode`:8234, `applyUiScale`:8244, `setUiMode`:8254, `setUiScale`:8265, `renderUiSettings`:8277, `loadUi`:8330
- 8345–9057 (713 стр.) **память инструментов** — `toolsSnapshot`:8352, `toolsSignatureOf`:8375, `applyTools`:8379, `syncToolControls`:8398, `loadTools`:8456, `scheduleToolsSave`:8471, `saveToolsNow`:8477, `maybeSaveTools`:8490, `bindToolsMemory`:8498, `reloadPref`:8511, `reloadViewPrefs`:8559, `reloadNewMapPrefs`:8593, `reloadThemePrefs`:8607, `reloadAppearancePrefs`:8622 … ещё 19
- 9058–9256 (199 стр.) **видимость** — `stampCategory`:9068, `visibilityGroupCounts`:9073, `renderVisibilityList`:9082, `applyBaseVisibility`:9143, `applySymbolVisibility`:9150, `syncHeightLegend`:9159, `toggleVisibilityItem`:9188, `showAllVisibility`:9211, `resetVisibility`:9233
- 9257–9432 (176 стр.) **вид карты** — `viewModeLabel`:9265, `renderModeSelect`:9279, `applyViewMode`:9302, `markViewCustom`:9329, `mapViewPayload`:9344, `saveMapViewSoon`:9362, `saveMapViewNow`:9371, `loadMapView`:9383, `bindModeSelect`:9414
- 9433–9746 (314 стр.) **свои пресеты вида** — `currentViewMountains`:9439, `presetNameDefault`:9446, `presetHint`:9455, `nextPresetId`:9462, `renderPresetList`:9472, `openPresetDialog`:9517, `closePresetDialog`:9546, `createPreset`:9556, `renamePreset`:9592, `askUpdatePreset`:9616, `clearPresetConfirm`:9627, `updatePreset`:9635, `deletePreset`:9655, `bindPresetDialog`:9671 … ещё 4
- 9747–9780 (34 стр.) **выход из программы** — `openExitPrompt`:9749, `closeExitPrompt`:9762, `answerExit`:9768
- 9781–9882 (102 стр.) **кнопки окна в шапке** — `setWindowMaximized`:9783, `updateHint`:9818
- 9883–10040 (158 стр.) **инструменты и режимы** — `syncPanelModes`:9916, `setToolsOpen`:9933, `setWaterFlyout`:9945, `setLandFlyout`:9954, `setTool`:9963, `updateZoomLabel`:10031, `zoomBy`:10035
- 10041–10695 (655 стр.) **файлы** — `terrainCoarsePayload`:10047, `buildMapPayload`:10060, `saveMap`:10139, `saveChunkProject`:10159, `saveAsChunkProject`:10187, `openChunkProject`:10211, `buildChunkClimate`:10231, `openMapData`:10284, `openMap`:10581, `openMapFromShell`:10591, `exportPng`:10599
- 10696–10780 (85 стр.) **старт-экран математика листа** — `fitSheet`:10705, `sheetFromArea`:10728, `matchAspect`:10733, `matchStep`:10742, `ratioLabel`:10757, `mpLabel`:10772, `estimateSeconds`:10777
- 10781–11226 (446 стр.) **построение и синхронизация стартового экрана** — `makeChip`:10783, `renderStartScreen`:10791, `applyAspect`:10853, `applyStep`:10865, `applyLegacy`:10876, `applyType`:10888, `onSheetInput`:10907, `commitSheet`:10938, `swapSheet`:10952, `syncSheetChips`:10962, `syncSheetPreview`:10976, `sheetInvalid`:10994, `syncSheetNote`:11000, `syncLayerUI`:11025 … ещё 9
- 11227–11280 (54 стр.) **память настроек новой карты (%APPDATA%\Stilus\settings.json)** — `saveNewMapOptions`:11229, `loadNewMapOptions`:11244
- 11281–11385 (105 стр.) **инициализация свои типы мира** — `renderUserTypes`:11291, `saveWorldTypes`:11321, `loadWorldTypes`:11332, `applyUserWorldType`:11346, `saveCurrentWorldType`:11354, `deleteUserWorldType`:11378
- 11386–11802 (417 стр.) **инициализация панели «Надписи» и «Слои»** — `populateFontOptions`:11393, `renderUserFonts`:11419, `addUserFonts`:11444, `removeUserFont`:11482, `syncLabelPanel`:11501, `renderLayerPanel`:11557, `setActiveLayer`:11649, `renameLayer`:11656, `addLayer`:11699, `moveLayer`:11718, `deleteLayer`:11732, `moveSelectionToLayer`:11772
- 11803–12729 (927 стр.) **обработчики интерфейса** — `bind`:11807, `bindToolbar`:11831, `bindBrushes`:11885, `bindPlateEditor`:12006, `bindLabelPanel`:12057, `bindLayerPanel`:12182, `bindAssetPanel`:12207, `bindStartScreen`:12233, `bindDialogs`:12264, `bindCanvasInput`:12275, `bindHotkeys`:12299, `bindShellEvents`:12589, `setBrushSize`:12615, `adjustBrush`:12632 … ещё 3
- 12730–13485 (756 стр.) **плиты** — `plateSpeed`:12734, `plateAngleDeg`:12738, `syncPlatePanel`:12742, `selectPlate`:12793, `openPlateEditor`:12804, `closePlateEditor`:12841, `plateHitAt`:12866, `movePlateDrag`:12892, `addPlate`:12917, `deletePlate`:12942, `applyPlateEdits`:12958, `togglePlates`:13069, `fitView`:13086, `handleAction`:13092 … ещё 1

## mapdoc.js — 2891 строк

- 16–53 (38 стр.) **оттенки биомов**
- 54–99 (46 стр.) **гипсометрическая шкала** — `heightRampColor`:85
- 100–174 (75 стр.) **шум** — `hash2`:102, `smoothStep01`:109, `noise2`:113, `fbm2`:127, `sampleTexture`:135, `blendChannel`:165
- 175–205 (31 стр.) **преобразование** — `dt1d`:181
- 206–272 (67 стр.) **палитры** — `hexToRgb`:215, `mixRgb`:222, `shade`:226, `blurRgb`:231, `expandGridRect`:264
- 273–1097 (825 стр.) **MapDoc**
- 1098–1277 (180 стр.) **рендер**
- 1278–2021 (744 стр.) **вода**
- 2022–2075 (54 стр.) **рябь воды**
- 2076–2099 (24 стр.) **рваный край: пиксель за контуром листа просто прозрачен**
- 2100–2171 (72 стр.) **вода: море, озёра, реки — одна вода, потому что озеро в маске**
- 2172–2282 (111 стр.) **море по климату: бирюза в тепле, свинец в холоде, лёд у полюсов**
- 2283–2310 (28 стр.) **солёное озеро: молочный оттенок по клеткам гидросети.**
- 2311–2367 (57 стр.) **суша**
- 2368–2394 (27 стр.) **горизонтали: линии по высоте, тонкие, в экранных пикселях.**
- 2395–2456 (62 стр.) **отмывка рельефа: склоны светлее или темнее по освещённости.**
- 2457–2470 (14 стр.) **течения: стрелки поверх воды, под болотом и реками**
- 2471–2484 (14 стр.) **болото: поверх суши, под реками и линией берега**
- 2485–2500 (16 стр.) **горы: поверх суши и болота, под реками**
- 2501–2516 (16 стр.) **страны: поверх гор и болота, под реками**
- 2517–2541 (25 стр.) **вода: реки и озёра поверх суши, под линией берега**
- 2542–2551 (10 стр.) **линия берега**
- 2552–2564 (13 стр.) **линия экватора: тёплый пунктир по миру, толщина ~1.5 px.**
- 2565–2608 (44 стр.) **виньетка по краям листа**
- 2609–2701 (93 стр.) **кисть**
- 2702–2744 (43 стр.) **служебное**
- 2745–2891 (147 стр.) **вода (гидросеть)** — `hydroUnion`:2753, `hydroUnion2`:2762, `smoothRoute`:2774, `hydroStroke`:2800

## hydro.js — 2680 строк

- 36–79 (44 стр.) **шум** — `hash2`:40, `vnoise`:48, `fbm`:62, `ridged`:76
- 80–128 (49 стр.) **куча** — `Heap`:82
- 129–285 (157 стр.) **решётка** — `pickCell`:137, `sampleLand`:141, `distanceToSea`:154, `boxBlur`:183, `buildElevation`:219, `tectonicsField`:268
- 286–341 (56 стр.) **заполнение впадин** — `priorityFlood`:293
- 342–693 (352 стр.) **сток** — `steepest`:353, `fillTinyGridWater`:399, `carvePond`:458, `waterBodies`:475, `lakeOutlets`:536, `flowNetwork`:584, `accumulate`:604
- 694–745 (52 стр.) **озёра** — `findDepressions`:696
- 746–950 (205 стр.) **полигон по изолинии** — `sampleElev`:748, `lakePolygon`:766
- 951–1074 (124 стр.) **геометрия** — `smoothOpen`:953, `smoothClosed`:969, `wobbleClosed`:993, `simplify`:1009, `meander`:1049
- 1075–1257 (183 стр.) **болота** — `polygonArea`:1078, `simplifyClosed`:1090, `componentContour`:1123, `pullToLand`:1192, `buildMarshes`:1253
- 1258–1283 (26 стр.) **расстояние до реки по суше (клетки)**
- 1284–1349 (66 стр.) **диапазон высот суши**
- 1350–1391 (42 стр.) **порог: целимся в долю СУШИ, а не кандидатов. Иначе узкая полоса у**
- 1392–1459 (68 стр.) **связные компоненты (4-соседство), порядок обхода — по индексу**
- 1460–1750 (291 стр.) **сборка** — `addDeltaArms`:1482, `build`:1542
- 1751–1801 (51 стр.) **вес стока: осадки.**
- 1802–1836 (35 стр.) **пересыхание русла.**
- 1837–1971 (135 стр.) **порог «это уже река»: абсолютная площадь водосбора, а не доля суши.** — `waterNeighborOf`:1884, `midPointToWater`:1903, `trace`:1913
- 1972–2545 (574 стр.) **склейка участков в речные системы.** — `makeFeature`:2029, `terrain`:2337, `cleanTinyWater`:2393, `carveMask`:2465, `buildClimate`:2516
- 2546–2620 (75 стр.) **суша и вода** — `keepOnLand`:2561, `hasSubmerged`:2570, `pruneSubmerged`:2590
- 2621–2680 (60 стр.) **файл** — `toJSON`:2623, `fromJSON`:2649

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

## view.js — 1413 строк

- 1–472 (472 стр.) начало файла — `measureLabel`:28, `drawLabel`:49, `boneRange`:132
- 473–1413 (941 стр.) **draw**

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

## chunkdoc.js — 634 строк

- 1–99 (99 стр.) начало файла — `pow2AtMost`:43
- 100–153 (54 стр.) **оформление**
- 154–201 (48 стр.) **чанки**
- 202–562 (361 стр.) **правка**
- 563–634 (72 стр.) **рендер**

## mountains.js — 489 строк

- 36–45 (10 стр.) **шум** — `hash2`:38
- 46–84 (39 стр.) **расстояние** — `distanceToSea`:49
- 85–319 (235 стр.) **геометрия** — `simplify`:87, `smooth`:121, `polylineLength`:138, `build`:151
- 320–460 (141 стр.) **рельефные горы: высокие места вне поясов** — `now`:457
- 461–489 (29 стр.) **файл** — `toJSON`:463, `fromJSON`:475

## tectonics.js — 403 строк

- 33–72 (40 стр.) **шум** — `hash2`:37, `vnoise`:45, `fbm`:59
- 73–234 (162 стр.) **геометрия** — `pointInPoly`:75, `plateOf`:87, `hostPlate`:99, `distToSeg`:116, `build`:130
- 235–327 (93 стр.) **границы плит**
- 328–403 (76 стр.) **горячие точки: короткие цепочки по движению плиты.** — `now`:397

## hotkeys.js — 386 строк

- 33–39 (7 стр.) **файл**
- 40–44 (5 стр.) **правка**
- 45–53 (9 стр.) **вид**
- 54–70 (17 стр.) **инструменты**
- 71–79 (9 стр.) **программа**
- 80–193 (114 стр.) **разбор клавиш** — `canonicalKey`:108, `eventKey`:120, `eventCombo`:145, `parseCombo`:161, `isBindable`:190
- 194–386 (193 стр.) **привязки** — `rebuild`:196, `apply`:212, `defaults`:233, `serialize`:240, `keysOf`:249, `hasBinding`:253, `labelOf`:257, `display`:263, `assign`:273, `add`:297, `isDefault`:318, `clear`:325, `resetOne`:331, `resetAll`:345 … ещё 1

## appearance.js — 366 строк

- 18–46 (29 стр.) **стиль карты** — `normalizeMapStyle`:31
- 47–83 (37 стр.) **цвета** — `hexToRgb`:49, `rgbToHex`:57, `mixRgb`:61, `mixHex`:65, `hexToRgba`:69, `luminance`:74
- 84–189 (106 стр.) **рваный край** — `hash1`:86, `noise1`:93, `tearAmount`:101, `tearInset`:108, `isTornOut`:118, `traceTear`:136, `applyTearMask`:177
- 190–366 (177 стр.) **тема интерфейса** — `normalizeUiTheme`:255, `themeCss`:272, `applyUiTheme`:333

## assets.js — 328 строк

- 1–328 (328 стр.) начало файла — `mimeOf`:26, `loadImage`:31, `canvasThumb`:40

## coastsnap.js — 324 строк

- 1–324 (324 стр.) начало файла — `pointInContours`:26, `touchesWater`:42, `regionHasWater`:63, `shoelace`:115, `smoothLoop`:123, `dedupe`:140, `snap`:158

## viewmodes.js — 318 строк

- 1–318 (318 стр.) начало файла — `flags`:54, `cleanName`:124, `cleanGroups`:129, `cleanVisibility`:145, `sameGroups`:155, `idTaken`:164, `cleanPresets`:172, `userMode`:194, `modes`:206, `byId`:211, `flagsOf`:217, `mountainsOn`:223, `hiddenGroupsOf`:229, `defaults`:235 … ещё 3

## region.js — 279 строк

- 1–279 (279 стр.) начало файла — `bboxOf`:29, `pointInPoly`:51, `coverage`:74, `pieceOf`:138, `cut`:164, `eraseBySel`:172, `clearSource`:194, `paste`:215, `shiftRect`:240, `area`:250, `landArea`:258

## worlddoc.js — 246 строк

- 81–119 (39 стр.) **оформление**
- 120–191 (72 стр.) **чанки**
- 192–246 (55 стр.) **рендер**

## prefs.js — 223 строк

- 1–223 (223 стр.) начало файла — `list`:135, `section`:139, `bridge`:144, `failure`:148, `messageOf`:152, `reset`:160, `resetAll`:175, `exportFile`:188, `importFile`:201

## i18n.js — 196 строк

- 1–196 (196 стр.) начало файла — `dictionaries`:29, `resolve`:34, `detect`:41, `ruIndex`:48, `pluralCategory`:58, `fill`:67, `ruText`:79, `t`:90, `plural`:109, `apply`:129, `setLang`:166

## fonts.js — 164 строк

- 1–164 (164 стр.) начало файла — `byId`:51, `family`:58, `list`:64, `resolveId`:69, `prettify`:74, `register`:81, `refresh`:106, `preloadBundled`:137, `init`:147, `customCount`:157

## worldtypes.js — 150 строк

- 1–150 (150 стр.) начало файла — `clamp`:88, `cleanName`:92, `cleanValues`:96, `idTaken`:107, `cleanList`:113, `snapshot`:130

## tools.js — 135 строк

- 1–135 (135 стр.) начало файла — `num`:21, `int`:28, `bool`:32, `hexOrNull`:36, `brushOf`:59, `normalize`:75, `defaults`:125

## controls.js — 70 строк

- 1–70 (70 стр.) начало файла — `num`:27, `normalize`:36, `zoomFactor`:49, `brushFactor`:57

## ui.js — 44 строк

- 1–44 (44 стр.) начало файла — `normalize`:25
