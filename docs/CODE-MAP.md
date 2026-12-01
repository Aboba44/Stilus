# Карта кода Stilus

> Сгенерировано `npm run code-map` (`scripts/code-map.js`); руками не править.
> Номера строк действительны на момент генерации — после крупных правок перегенерировать.

**Как пользоваться:** найти нужный раздел → `grep -n "имя" файл` → читать диапазон
через `offset`/`limit`. Файл целиком не читать: это десятки тысяч токенов.

| Файл | Строк | Символов | ≈токенов целиком |
|---|---|---|---|
| `app.js` | 10438 | 374656 | ~104071 |
| `hydro.js` | 2390 | 87854 | ~24404 |
| `mapdoc.js` | 2349 | 97649 | ~27125 |
| `worldgen.js` | 1948 | 79146 | ~21985 |
| `view.js` | 1327 | 47627 | ~13230 |
| `climate.js` | 972 | 36785 | ~10218 |
| `countries.js` | 892 | 29631 | ~8231 |
| `mountains.js` | 453 | 16848 | ~4680 |
| `tectonics.js` | 403 | 14951 | ~4153 |
| `appearance.js` | 366 | 12043 | ~3345 |
| `hotkeys.js` | 350 | 13488 | ~3747 |
| `coastsnap.js` | 324 | 11354 | ~3154 |
| `viewmodes.js` | 318 | 10374 | ~2882 |
| `worlddoc.js` | 246 | 8950 | ~2486 |
| `i18n.js` | 196 | 6714 | ~1865 |
| `fonts.js` | 164 | 5556 | ~1543 |

## app.js — 10438 строк

- 310–462 (153 стр.) **утилиты** — `setDirty`:312, `busy`:320, `setBusyText`:325, `idle`:329, `updateMeta`:333, `unionRect`:361, `requestFlush`:372, `flush`:378, `drawScene`:402
- 463–702 (240 стр.) **карта** — `extractRect`:465, `restoreRect`:476, `newMap`:484, `commitStroke`:547, `undo`:570, `redo`:579, `applyEntry`:588
- 703–936 (234 стр.) **генератор** — `generateWorld`:710, `worldTectonics`:766, `worldClimate`:772, `lakeMinShareFrom`:783, `worldLakeMinShare`:789, `buildWorldHydro`:798, `buildWorldMountains`:879, `syncMountainsToggle`:912, `toggleMountains`:923
- 937–1146 (210 стр.) **климат** — `rebuildClimateNow`:943, `readClimateSliders`:980, `syncClimatePanel`:991, `openClimatePanel`:1024, `closeClimatePanel`:1049, `bindClimatePanel`:1060, `rebuildHydro`:1100
- 1147–1416 (270 стр.) **ручная вода** — `cloneHydro`:1154, `ensureHydro`:1159, `nextHydroId`:1177, `widthSpan`:1184, `updateHydroStats`:1193, `preserveHandHydro`:1233, `markHydroStale`:1258, `hydroFeature`:1268, `selectedWater`:1277, `hydroBounds`:1283, `distToSegmentSq`:1301, `pointInPolygon`:1312, `waterHitAt`:1327, `selectWater`:1369 … ещё 2
- 1417–1631 (215 стр.) **болото** — `startMarshDraw`:1420, `appendMarshPoint`:1434, `marshNearFirst`:1446, `finishMarshDraw`:1455, `cancelMarshDraw`:1494, `insertMarshNode`:1503, `deleteMarshNode`:1545, `setMarshDensity`:1579, `syncMarshPanel`:1608
- 1632–1846 (215 стр.) **страны** — `countryList`:1641, `cloneCountries`:1647, `selectedCountry`:1651, `countryById`:1657, `countryBoundsOf`:1663, `selectCountry`:1668, `countryHitAt`:1680, `countryNodeAt`:1706, `commitCountries`:1727, `countryBlockerParts`:1748, `countrySnapTolerance`:1764, `conformCountryParts`:1773, `clipCountryToNeighbors`:1796, `stitchCountryBorders`:1814
- 1847–2013 (167 стр.) **список стран, порядок старшинства и проверка границ** — `countryNameOf`:1849, `renderCountryList`:1855, `moveCountryOrder`:1918, `focusCountryOnMap`:1932, `countryIssueText`:1947, `renderCountryIssues`:1959, `focusCountryIssue`:1986, `checkCountryBorders`:1998, `clearCountryIssues`:2007
- 2014–2193 (180 стр.) **контур: клики или протяжка, замыкание у первой точки** — `startCountryDraw`:2016, `appendCountryPoint`:2030, `countryNearFirst`:2042, `finishCountryDraw`:2051, `cancelCountryDraw`:2124, `insertCountryNode`:2133, `deleteCountryNode`:2172
- 2194–2554 (361 стр.) **перетаскивание: страна целиком или один узел** — `beginCountryDrag`:2196, `moveCountryDrag`:2215, `endCountryDrag`:2263, `setCountryName`:2289, `setCountryStyle`:2303, `setCountryBrush`:2339, `snapCountryToCoast`:2352, `deleteCountry`:2374, `syncCountryPanel`:2393, `countryEditState`:2450, `bindCountryPanel`:2466, `waterMouthAt`:2549
- 2555–2785 (231 стр.) **рельеф для редактора** — `ensureTerrain`:2557, `waterKindAt`:2582, `nearestRiverHit`:2607, `waterParentField`:2643, `extendWaterDownhill`:2673
- 2786–3407 (622 стр.) **проверка физики и правка** — `segmentsCross`:2788, `computeWaterIssues`:2798, `refreshWaterIssues`:2863, `insertWaterNode`:2867, `deleteWaterNode`:2913, `splitWater`:2948, `reverseWater`:2992, `finishWaterDraw`:3013, `beginWaterDrag`:3057, `moveWaterDrag`:3092, `endWaterDrag`:3136, `commitHydro`:3155, `deleteWater`:3171, `renameWater`:3191 … ещё 8
- 3408–3459 (52 стр.) **кисть** — `worldFromEvent`:3410, `trackPointer`:3415, `activeBrush`:3423, `brushOpts`:3427, `startPaint`:3439, `paintTo`:3448
- 3460–3979 (520 стр.) **события** — `onPointerDown`:3462, `onPointerMove`:3721, `onPointerUp`:3849, `onWheel`:3954, `wheelBrush`:3974
- 3980–4196 (217 стр.) **штампы** — `snapshotStamps`:3984, `commitStamps`:3989, `stampIndexAt`:3999, `selectedStamp`:4021, `isSelected`:4026, `selectedStamps`:4030, `pruneSelection`:4037, `stampBounds`:4044, `stampsInRect`:4066, `addStamp`:4076, `editSelected`:4104, `selectionCenter`:4117, `transformSelected`:4128, `deleteSelection`:4155 … ещё 2
- 4197–4996 (800 стр.) **слои и надписи** — `normalizeMapLayers`:4201, `layerName`:4229, `resetMapLayers`:4236, `nextLayerIdFromLayers`:4241, `layerById`:4250, `layerOf`:4255, `activeMapLayer`:4259, `layerForNewObject`:4266, `labelMeasure`:4273, `measureLabelDim`:4278, `normalizeBones`:4282, `boneRange`:4291, `labelFrameDims`:4301, `labelBounds`:4316 … ещё 34
- 4997–5082 (86 стр.) **оформление** — `paletteColor`:5004, `queueAppearance`:5024, `setMapPalette`:5041, `setMapColor`:5054, `applyMapPreset`:5064, `setMapShore`:5068, `applyMapStyle`:5076
- 5083–5151 (69 стр.) **текстуры карты** — `loadImage`:5085, `normalizeTextureImage`:5098, `makeTextureEntry`:5131, `applyTexturesToDoc`:5145
- 5152–5340 (189 стр.) **личная библиотека текстур** — `loadTextureLibrary`:5154, `saveTextureToLibrary`:5167, `libraryItemById`:5186, `applyLibraryTexture`:5190, `deleteLibraryTexture`:5224, `chooseLibraryTexture`:5239, `renderTextureLibrary`:5258
- 5341–5463 (123 стр.) **последнее оформление карты** — `lastAppearancePayload`:5343, `scheduleLastAppearanceSave`:5362, `saveLastAppearanceNow`:5371, `loadLastAppearance`:5382, `chooseMapTexture`:5429, `clearMapTexture`:5455
- 5464–5624 (161 стр.) **тема интерфейса** — `updateViewTheme`:5466, `applyUiThemeToApp`:5478, `setUiColor`:5484, `applyUiPreset`:5496, `scheduleThemeSave`:5508, `saveThemeNow`:5516, `loadTheme`:5526, `chooseUiTexture`:5539, `clearUiTexture`:5565, `resetMapAppearance`:5577, `resetUiAppearance`:5595, `applyLoadedAppearance`:5604
- 5625–6050 (426 стр.) **разметка ателье** — `fillSection`:5627, `makeColorRow`:5648, `makeRange`:5676, `makeSelect`:5709, `makeTextureCard`:5730, `buildMapPresets`:5770, `buildMapPreview`:5800, `buildMapColors`:5824, `buildMapTextures`:5850, `buildAtmosphere`:5898, `buildUiPresets`:5938, `buildUiColors`:5968, `buildUiTexture`:5980, `buildCustomizer`:6039
- 6051–6145 (95 стр.) **синхронизация UI** — `syncMapStyleControls`:6053, `syncTextureCards`:6073, `syncMapControls`:6085, `syncUiControls`:6107, `syncCustomizer`:6139
- 6146–6236 (91 стр.) **превью** — `schedulePreview`:6148, `renderMapPreview`:6154, `renderMapPreviewInner`:6165, `switchCustomizeTab`:6200, `openCustomize`:6217, `closeCustomize`:6230
- 6237–6560 (324 стр.) **настройки** — `hotkeyStatus`:6243, `renderHotkeyList`:6248, `startHotkeyCapture`:6276, `onHotkeyCapture`:6285, `afterHotkeysChanged`:6328, `applyHotkeyTitles`:6335, `saveHotkeys`:6355, `loadHotkeys`:6363, `renderLangChips`:6374, `refreshTranslatedUi`:6392, `loadLang`:6444, `setUiLang`:6456, `openSettings`:6467, `closeSettings`:6481 … ещё 2
- 6561–6757 (197 стр.) **видимость** — `stampCategory`:6571, `visibilityGroupCounts`:6576, `renderVisibilityList`:6585, `applyBaseVisibility`:6644, `applySymbolVisibility`:6651, `syncHeightLegend`:6660, `toggleVisibilityItem`:6689, `showAllVisibility`:6712, `resetVisibility`:6734
- 6758–6933 (176 стр.) **вид карты** — `viewModeLabel`:6766, `renderModeSelect`:6780, `applyViewMode`:6803, `markViewCustom`:6830, `mapViewPayload`:6845, `saveMapViewSoon`:6863, `saveMapViewNow`:6872, `loadMapView`:6884, `bindModeSelect`:6915
- 6934–7247 (314 стр.) **свои пресеты вида** — `currentViewMountains`:6940, `presetNameDefault`:6947, `presetHint`:6956, `nextPresetId`:6963, `renderPresetList`:6973, `openPresetDialog`:7018, `closePresetDialog`:7047, `createPreset`:7057, `renamePreset`:7093, `askUpdatePreset`:7117, `clearPresetConfirm`:7128, `updatePreset`:7136, `deletePreset`:7156, `bindPresetDialog`:7172 … ещё 4
- 7248–7281 (34 стр.) **выход из программы** — `openExitPrompt`:7250, `closeExitPrompt`:7263, `answerExit`:7269
- 7282–7366 (85 стр.) **кнопки окна в шапке** — `setWindowMaximized`:7284, `updateHint`:7316
- 7367–7489 (123 стр.) **инструменты и режимы** — `syncPanelModes`:7396, `setToolsOpen`:7413, `setWaterFlyout`:7422, `setTool`:7430, `updateZoomLabel`:7480, `zoomBy`:7484
- 7490–7926 (437 стр.) **файлы** — `terrainCoarsePayload`:7496, `saveMap`:7508, `openMapData`:7596, `openMap`:7834, `openMapFromShell`:7844, `exportPng`:7852
- 7927–8011 (85 стр.) **старт-экран математика листа** — `fitSheet`:7936, `sheetFromArea`:7959, `matchAspect`:7964, `matchStep`:7973, `ratioLabel`:7988, `mpLabel`:8003, `estimateSeconds`:8008
- 8012–8406 (395 стр.) **построение и синхронизация стартового экрана** — `makeChip`:8014, `renderStartScreen`:8022, `applyAspect`:8084, `applyStep`:8096, `applyLegacy`:8107, `applyType`:8119, `onSheetInput`:8132, `commitSheet`:8163, `swapSheet`:8177, `syncSheetChips`:8187, `syncSheetPreview`:8201, `sheetInvalid`:8219, `syncSheetNote`:8225, `syncLayerUI`:8250 … ещё 9
- 8407–8462 (56 стр.) **память настроек новой карты (%APPDATA%\Stilus\settings.json)** — `saveNewMapOptions`:8409, `loadNewMapOptions`:8424
- 8463–8879 (417 стр.) **инициализация панели «Надписи» и «Слои»** — `populateFontOptions`:8470, `renderUserFonts`:8496, `addUserFonts`:8521, `removeUserFont`:8559, `syncLabelPanel`:8578, `renderLayerPanel`:8634, `setActiveLayer`:8726, `renameLayer`:8733, `addLayer`:8776, `moveLayer`:8795, `deleteLayer`:8809, `moveSelectionToLayer`:8849
- 8880–9743 (864 стр.) **обработчики интерфейса** — `bind`:8884, `bindToolbar`:8906, `bindBrushes`:8953, `bindPlateEditor`:9043, `bindLabelPanel`:9094, `bindLayerPanel`:9219, `bindAssetPanel`:9244, `bindStartScreen`:9270, `bindDialogs`:9301, `bindCanvasInput`:9312, `bindHotkeys`:9336, `bindShellEvents`:9607, `setBrushSize`:9631, `adjustBrush`:9646 … ещё 3
- 9744–10438 (695 стр.) **плиты** — `plateSpeed`:9748, `plateAngleDeg`:9752, `syncPlatePanel`:9756, `selectPlate`:9807, `openPlateEditor`:9818, `closePlateEditor`:9851, `plateHitAt`:9876, `movePlateDrag`:9902, `addPlate`:9927, `deletePlate`:9952, `applyPlateEdits`:9968, `togglePlates`:10076, `fitView`:10093, `handleAction`:10099 … ещё 1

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

## mapdoc.js — 2349 строк

- 16–53 (38 стр.) **оттенки биомов**
- 54–98 (45 стр.) **гипсометрическая шкала** — `heightRampColor`:85
- 99–173 (75 стр.) **шум** — `hash2`:101, `smoothStep01`:108, `noise2`:112, `fbm2`:126, `sampleTexture`:134, `blendChannel`:164
- 174–204 (31 стр.) **преобразование** — `dt1d`:180
- 205–261 (57 стр.) **палитры** — `hexToRgb`:214, `mixRgb`:221, `shade`:225, `blurRgb`:230
- 262–688 (427 стр.) **MapDoc**
- 689–864 (176 стр.) **рендер**
- 865–1540 (676 стр.) **вода**
- 1541–1594 (54 стр.) **рябь воды**
- 1595–1618 (24 стр.) **рваный край: пиксель за контуром листа просто прозрачен**
- 1619–1690 (72 стр.) **вода: море, озёра, реки — одна вода, потому что озеро в маске**
- 1691–1801 (111 стр.) **море по климату: бирюза в тепле, свинец в холоде, лёд у полюсов**
- 1802–1829 (28 стр.) **солёное озеро: молочный оттенок по клеткам гидросети.**
- 1830–1886 (57 стр.) **суша**
- 1887–1959 (73 стр.) **горизонтали: линии по высоте, тонкие, в экранных пикселях.**
- 1960–1973 (14 стр.) **течения: стрелки поверх воды, под болотом и реками**
- 1974–1987 (14 стр.) **болото: поверх суши, под реками и линией берега**
- 1988–2003 (16 стр.) **горы: поверх суши и болота, под реками**
- 2004–2019 (16 стр.) **страны: поверх гор и болота, под реками**
- 2020–2033 (14 стр.) **вода: реки и озёра поверх суши, под линией берега**
- 2034–2043 (10 стр.) **линия берега**
- 2044–2056 (13 стр.) **линия экватора: тёплый пунктир по миру, толщина ~1.5 px.**
- 2057–2100 (44 стр.) **виньетка по краям листа**
- 2101–2193 (93 стр.) **кисть**
- 2194–2236 (43 стр.) **служебное**
- 2237–2349 (113 стр.) **вода (гидросеть)** — `hydroUnion`:2245, `hydroUnion2`:2254, `hydroStroke`:2261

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

## hotkeys.js — 350 строк

- 33–39 (7 стр.) **файл**
- 40–44 (5 стр.) **правка**
- 45–53 (9 стр.) **вид**
- 54–68 (15 стр.) **инструменты**
- 69–77 (9 стр.) **программа**
- 78–191 (114 стр.) **разбор клавиш** — `canonicalKey`:106, `eventKey`:118, `eventCombo`:143, `parseCombo`:159, `isBindable`:188
- 192–350 (159 стр.) **привязки** — `rebuild`:194, `apply`:210, `defaults`:231, `serialize`:238, `keysOf`:247, `hasBinding`:251, `labelOf`:255, `display`:261, `assign`:271, `clear`:291, `resetOne`:297, `resetAll`:311, `resolve`:321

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
