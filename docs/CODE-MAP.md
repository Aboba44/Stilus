# Карта кода Stilus

> Сгенерировано `npm run code-map` (`scripts/code-map.js`); руками не править.
> Номера строк действительны на момент генерации — после крупных правок перегенерировать.

**Как пользоваться:** найти нужный раздел → `grep -n "имя" файл` → читать диапазон
через `offset`/`limit`. Файл целиком не читать: это десятки тысяч токенов.

| Файл | Строк | Символов | ≈токенов целиком |
|---|---|---|---|
| `app.js` | 10706 | 384195 | ~106721 |
| `mapdoc.js` | 2514 | 104583 | ~29051 |
| `hydro.js` | 2390 | 87854 | ~24404 |
| `worldgen.js` | 1948 | 79146 | ~21985 |
| `view.js` | 1327 | 47627 | ~13230 |
| `climate.js` | 1007 | 38051 | ~10570 |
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

## app.js — 10706 строк

- 315–467 (153 стр.) **утилиты** — `setDirty`:317, `busy`:325, `setBusyText`:330, `idle`:334, `updateMeta`:338, `unionRect`:366, `requestFlush`:377, `flush`:383, `drawScene`:407
- 468–724 (257 стр.) **карта** — `extractRect`:470, `restoreRect`:481, `newMap`:489, `commitStroke`:554, `undo`:577, `redo`:586, `applyEntry`:595
- 725–958 (234 стр.) **генератор** — `generateWorld`:732, `worldTectonics`:788, `worldClimate`:794, `lakeMinShareFrom`:805, `worldLakeMinShare`:811, `buildWorldHydro`:820, `buildWorldMountains`:901, `syncMountainsToggle`:934, `toggleMountains`:945
- 959–1168 (210 стр.) **климат** — `rebuildClimateNow`:965, `readClimateSliders`:1002, `syncClimatePanel`:1013, `openClimatePanel`:1046, `closeClimatePanel`:1071, `bindClimatePanel`:1082, `rebuildHydro`:1122
- 1169–1438 (270 стр.) **ручная вода** — `cloneHydro`:1176, `ensureHydro`:1181, `nextHydroId`:1199, `widthSpan`:1206, `updateHydroStats`:1215, `preserveHandHydro`:1255, `markHydroStale`:1280, `hydroFeature`:1290, `selectedWater`:1299, `hydroBounds`:1305, `distToSegmentSq`:1323, `pointInPolygon`:1334, `waterHitAt`:1349, `selectWater`:1391 … ещё 2
- 1439–1653 (215 стр.) **болото** — `startMarshDraw`:1442, `appendMarshPoint`:1456, `marshNearFirst`:1468, `finishMarshDraw`:1477, `cancelMarshDraw`:1516, `insertMarshNode`:1525, `deleteMarshNode`:1567, `setMarshDensity`:1601, `syncMarshPanel`:1630
- 1654–1868 (215 стр.) **страны** — `countryList`:1663, `cloneCountries`:1669, `selectedCountry`:1673, `countryById`:1679, `countryBoundsOf`:1685, `selectCountry`:1690, `countryHitAt`:1702, `countryNodeAt`:1728, `commitCountries`:1749, `countryBlockerParts`:1770, `countrySnapTolerance`:1786, `conformCountryParts`:1795, `clipCountryToNeighbors`:1818, `stitchCountryBorders`:1836
- 1869–2035 (167 стр.) **список стран, порядок старшинства и проверка границ** — `countryNameOf`:1871, `renderCountryList`:1877, `moveCountryOrder`:1940, `focusCountryOnMap`:1954, `countryIssueText`:1969, `renderCountryIssues`:1981, `focusCountryIssue`:2008, `checkCountryBorders`:2020, `clearCountryIssues`:2029
- 2036–2215 (180 стр.) **контур: клики или протяжка, замыкание у первой точки** — `startCountryDraw`:2038, `appendCountryPoint`:2052, `countryNearFirst`:2064, `finishCountryDraw`:2073, `cancelCountryDraw`:2146, `insertCountryNode`:2155, `deleteCountryNode`:2194
- 2216–2576 (361 стр.) **перетаскивание: страна целиком или один узел** — `beginCountryDrag`:2218, `moveCountryDrag`:2237, `endCountryDrag`:2285, `setCountryName`:2311, `setCountryStyle`:2325, `setCountryBrush`:2361, `snapCountryToCoast`:2374, `deleteCountry`:2396, `syncCountryPanel`:2415, `countryEditState`:2472, `bindCountryPanel`:2488, `waterMouthAt`:2571
- 2577–2807 (231 стр.) **рельеф для редактора** — `ensureTerrain`:2579, `waterKindAt`:2604, `nearestRiverHit`:2629, `waterParentField`:2665, `extendWaterDownhill`:2695
- 2808–3429 (622 стр.) **проверка физики и правка** — `segmentsCross`:2810, `computeWaterIssues`:2820, `refreshWaterIssues`:2885, `insertWaterNode`:2889, `deleteWaterNode`:2935, `splitWater`:2970, `reverseWater`:3014, `finishWaterDraw`:3035, `beginWaterDrag`:3079, `moveWaterDrag`:3114, `endWaterDrag`:3158, `commitHydro`:3177, `deleteWater`:3193, `renameWater`:3213 … ещё 8
- 3430–3462 (33 стр.) **кисть** — `worldFromEvent`:3432, `trackPointer`:3437, `activeBrush`:3445, `brushOpts`:3451
- 3463–3621 (159 стр.) **кисть высоты** — `heightAmount`:3470, `startHeightStroke`:3477, `heightStrokeTo`:3488, `commitHeightStroke`:3524, `recalcClimateFromHeights`:3556, `syncHeightPanel`:3584, `startPaint`:3601, `paintTo`:3610
- 3622–4166 (545 стр.) **события** — `onPointerDown`:3624, `onPointerMove`:3896, `onPointerUp`:4030, `onWheel`:4141, `wheelBrush`:4161
- 4167–4383 (217 стр.) **штампы** — `snapshotStamps`:4171, `commitStamps`:4176, `stampIndexAt`:4186, `selectedStamp`:4208, `isSelected`:4213, `selectedStamps`:4217, `pruneSelection`:4224, `stampBounds`:4231, `stampsInRect`:4253, `addStamp`:4263, `editSelected`:4291, `selectionCenter`:4304, `transformSelected`:4315, `deleteSelection`:4342 … ещё 2
- 4384–5183 (800 стр.) **слои и надписи** — `normalizeMapLayers`:4388, `layerName`:4416, `resetMapLayers`:4423, `nextLayerIdFromLayers`:4428, `layerById`:4437, `layerOf`:4442, `activeMapLayer`:4446, `layerForNewObject`:4453, `labelMeasure`:4460, `measureLabelDim`:4465, `normalizeBones`:4469, `boneRange`:4478, `labelFrameDims`:4488, `labelBounds`:4503 … ещё 34
- 5184–5269 (86 стр.) **оформление** — `paletteColor`:5191, `queueAppearance`:5211, `setMapPalette`:5228, `setMapColor`:5241, `applyMapPreset`:5251, `setMapShore`:5255, `applyMapStyle`:5263
- 5270–5338 (69 стр.) **текстуры карты** — `loadImage`:5272, `normalizeTextureImage`:5285, `makeTextureEntry`:5318, `applyTexturesToDoc`:5332
- 5339–5527 (189 стр.) **личная библиотека текстур** — `loadTextureLibrary`:5341, `saveTextureToLibrary`:5354, `libraryItemById`:5373, `applyLibraryTexture`:5377, `deleteLibraryTexture`:5411, `chooseLibraryTexture`:5426, `renderTextureLibrary`:5445
- 5528–5650 (123 стр.) **последнее оформление карты** — `lastAppearancePayload`:5530, `scheduleLastAppearanceSave`:5549, `saveLastAppearanceNow`:5558, `loadLastAppearance`:5569, `chooseMapTexture`:5616, `clearMapTexture`:5642
- 5651–5811 (161 стр.) **тема интерфейса** — `updateViewTheme`:5653, `applyUiThemeToApp`:5665, `setUiColor`:5671, `applyUiPreset`:5683, `scheduleThemeSave`:5695, `saveThemeNow`:5703, `loadTheme`:5713, `chooseUiTexture`:5726, `clearUiTexture`:5752, `resetMapAppearance`:5764, `resetUiAppearance`:5782, `applyLoadedAppearance`:5791
- 5812–6237 (426 стр.) **разметка ателье** — `fillSection`:5814, `makeColorRow`:5835, `makeRange`:5863, `makeSelect`:5896, `makeTextureCard`:5917, `buildMapPresets`:5957, `buildMapPreview`:5987, `buildMapColors`:6011, `buildMapTextures`:6037, `buildAtmosphere`:6085, `buildUiPresets`:6125, `buildUiColors`:6155, `buildUiTexture`:6167, `buildCustomizer`:6226
- 6238–6332 (95 стр.) **синхронизация UI** — `syncMapStyleControls`:6240, `syncTextureCards`:6260, `syncMapControls`:6272, `syncUiControls`:6294, `syncCustomizer`:6326
- 6333–6423 (91 стр.) **превью** — `schedulePreview`:6335, `renderMapPreview`:6341, `renderMapPreviewInner`:6352, `switchCustomizeTab`:6387, `openCustomize`:6404, `closeCustomize`:6417
- 6424–6747 (324 стр.) **настройки** — `hotkeyStatus`:6430, `renderHotkeyList`:6435, `startHotkeyCapture`:6463, `onHotkeyCapture`:6472, `afterHotkeysChanged`:6515, `applyHotkeyTitles`:6522, `saveHotkeys`:6542, `loadHotkeys`:6550, `renderLangChips`:6561, `refreshTranslatedUi`:6579, `loadLang`:6631, `setUiLang`:6643, `openSettings`:6654, `closeSettings`:6668 … ещё 2
- 6748–6946 (199 стр.) **видимость** — `stampCategory`:6758, `visibilityGroupCounts`:6763, `renderVisibilityList`:6772, `applyBaseVisibility`:6833, `applySymbolVisibility`:6840, `syncHeightLegend`:6849, `toggleVisibilityItem`:6878, `showAllVisibility`:6901, `resetVisibility`:6923
- 6947–7122 (176 стр.) **вид карты** — `viewModeLabel`:6955, `renderModeSelect`:6969, `applyViewMode`:6992, `markViewCustom`:7019, `mapViewPayload`:7034, `saveMapViewSoon`:7052, `saveMapViewNow`:7061, `loadMapView`:7073, `bindModeSelect`:7104
- 7123–7436 (314 стр.) **свои пресеты вида** — `currentViewMountains`:7129, `presetNameDefault`:7136, `presetHint`:7145, `nextPresetId`:7152, `renderPresetList`:7162, `openPresetDialog`:7207, `closePresetDialog`:7236, `createPreset`:7246, `renamePreset`:7282, `askUpdatePreset`:7306, `clearPresetConfirm`:7317, `updatePreset`:7325, `deletePreset`:7345, `bindPresetDialog`:7361 … ещё 4
- 7437–7470 (34 стр.) **выход из программы** — `openExitPrompt`:7439, `closeExitPrompt`:7452, `answerExit`:7458
- 7471–7557 (87 стр.) **кнопки окна в шапке** — `setWindowMaximized`:7473, `updateHint`:7507
- 7558–7701 (144 стр.) **инструменты и режимы** — `syncPanelModes`:7589, `setToolsOpen`:7606, `setWaterFlyout`:7618, `setLandFlyout`:7627, `setTool`:7636, `updateZoomLabel`:7692, `zoomBy`:7696
- 7702–8138 (437 стр.) **файлы** — `terrainCoarsePayload`:7708, `saveMap`:7720, `openMapData`:7808, `openMap`:8046, `openMapFromShell`:8056, `exportPng`:8064
- 8139–8223 (85 стр.) **старт-экран математика листа** — `fitSheet`:8148, `sheetFromArea`:8171, `matchAspect`:8176, `matchStep`:8185, `ratioLabel`:8200, `mpLabel`:8215, `estimateSeconds`:8220
- 8224–8618 (395 стр.) **построение и синхронизация стартового экрана** — `makeChip`:8226, `renderStartScreen`:8234, `applyAspect`:8296, `applyStep`:8308, `applyLegacy`:8319, `applyType`:8331, `onSheetInput`:8344, `commitSheet`:8375, `swapSheet`:8389, `syncSheetChips`:8399, `syncSheetPreview`:8413, `sheetInvalid`:8431, `syncSheetNote`:8437, `syncLayerUI`:8462 … ещё 9
- 8619–8674 (56 стр.) **память настроек новой карты (%APPDATA%\Stilus\settings.json)** — `saveNewMapOptions`:8621, `loadNewMapOptions`:8636
- 8675–9091 (417 стр.) **инициализация панели «Надписи» и «Слои»** — `populateFontOptions`:8682, `renderUserFonts`:8708, `addUserFonts`:8733, `removeUserFont`:8771, `syncLabelPanel`:8790, `renderLayerPanel`:8846, `setActiveLayer`:8938, `renameLayer`:8945, `addLayer`:8988, `moveLayer`:9007, `deleteLayer`:9021, `moveSelectionToLayer`:9061
- 9092–9998 (907 стр.) **обработчики интерфейса** — `bind`:9096, `bindToolbar`:9118, `bindBrushes`:9172, `bindPlateEditor`:9293, `bindLabelPanel`:9344, `bindLayerPanel`:9469, `bindAssetPanel`:9494, `bindStartScreen`:9520, `bindDialogs`:9551, `bindCanvasInput`:9562, `bindHotkeys`:9586, `bindShellEvents`:9862, `setBrushSize`:9886, `adjustBrush`:9901 … ещё 3
- 9999–10706 (708 стр.) **плиты** — `plateSpeed`:10003, `plateAngleDeg`:10007, `syncPlatePanel`:10011, `selectPlate`:10062, `openPlateEditor`:10073, `closePlateEditor`:10106, `plateHitAt`:10131, `movePlateDrag`:10157, `addPlate`:10182, `deletePlate`:10207, `applyPlateEdits`:10223, `togglePlates`:10331, `fitView`:10348, `handleAction`:10354 … ещё 1

## mapdoc.js — 2514 строк

- 16–53 (38 стр.) **оттенки биомов**
- 54–98 (45 стр.) **гипсометрическая шкала** — `heightRampColor`:85
- 99–173 (75 стр.) **шум** — `hash2`:101, `smoothStep01`:108, `noise2`:112, `fbm2`:126, `sampleTexture`:134, `blendChannel`:164
- 174–204 (31 стр.) **преобразование** — `dt1d`:180
- 205–261 (57 стр.) **палитры** — `hexToRgb`:214, `mixRgb`:221, `shade`:225, `blurRgb`:230
- 262–832 (571 стр.) **MapDoc**
- 833–1008 (176 стр.) **рендер**
- 1009–1689 (681 стр.) **вода**
- 1690–1743 (54 стр.) **рябь воды**
- 1744–1767 (24 стр.) **рваный край: пиксель за контуром листа просто прозрачен**
- 1768–1839 (72 стр.) **вода: море, озёра, реки — одна вода, потому что озеро в маске**
- 1840–1950 (111 стр.) **море по климату: бирюза в тепле, свинец в холоде, лёд у полюсов**
- 1951–1978 (28 стр.) **солёное озеро: молочный оттенок по клеткам гидросети.**
- 1979–2035 (57 стр.) **суша**
- 2036–2062 (27 стр.) **горизонтали: линии по высоте, тонкие, в экранных пикселях.**
- 2063–2124 (62 стр.) **отмывка рельефа: склоны светлее или темнее по освещённости.**
- 2125–2138 (14 стр.) **течения: стрелки поверх воды, под болотом и реками**
- 2139–2152 (14 стр.) **болото: поверх суши, под реками и линией берега**
- 2153–2168 (16 стр.) **горы: поверх суши и болота, под реками**
- 2169–2184 (16 стр.) **страны: поверх гор и болота, под реками**
- 2185–2198 (14 стр.) **вода: реки и озёра поверх суши, под линией берега**
- 2199–2208 (10 стр.) **линия берега**
- 2209–2221 (13 стр.) **линия экватора: тёплый пунктир по миру, толщина ~1.5 px.**
- 2222–2265 (44 стр.) **виньетка по краям листа**
- 2266–2358 (93 стр.) **кисть**
- 2359–2401 (43 стр.) **служебное**
- 2402–2514 (113 стр.) **вода (гидросеть)** — `hydroUnion`:2410, `hydroUnion2`:2419, `hydroStroke`:2426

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

## climate.js — 1007 строк

- 106–721 (616 стр.) **модель v2 (новые карты). Старые карты без `params.climate.v` считаются** — `hash2`:154, `valueNoise`:160, `now`:174, `majorityBiome`:183, `latitudeAt`:228, `zonalWind`:239, `altitudeOf`:252, `smoothLand`:271, `capacityAt`:307, `subsidenceAt`:314, `storminessAt`:320, `seaTempAt`:326, `meridionalWind`:337, `waterAt`:348 … ещё 10
- 722–740 (19 стр.) **температура и высота**
- 741–751 (11 стр.) **течения и температура воды**
- 752–830 (79 стр.) **влага.**
- 831–856 (26 стр.) **биомы**
- 857–1007 (151 стр.) **статистика по поясам: тесты и документация читают одни числа.** — `estimate`:921, `latitudeAtY`:950, `altitudesFrom`:965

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
