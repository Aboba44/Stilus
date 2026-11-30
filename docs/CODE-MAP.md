# Карта кода Stilus

> Сгенерировано `npm run code-map` (`scripts/code-map.js`); руками не править.
> Номера строк действительны на момент генерации — после крупных правок перегенерировать.

**Как пользоваться:** найти нужный раздел → `grep -n "имя" файл` → читать диапазон
через `offset`/`limit`. Файл целиком не читать: это десятки тысяч токенов.

| Файл | Строк | Символов | ≈токенов целиком |
|---|---|---|---|
| `app.js` | 9807 | 351131 | ~97536 |
| `hydro.js` | 2390 | 87854 | ~24404 |
| `mapdoc.js` | 2011 | 83911 | ~23309 |
| `worldgen.js` | 1948 | 79146 | ~21985 |
| `view.js` | 1327 | 47627 | ~13230 |
| `countries.js` | 892 | 29631 | ~8231 |
| `climate.js` | 720 | 26488 | ~7358 |
| `tectonics.js` | 403 | 14951 | ~4153 |
| `appearance.js` | 366 | 12043 | ~3345 |
| `hotkeys.js` | 350 | 13488 | ~3747 |
| `mountains.js` | 333 | 11520 | ~3200 |
| `coastsnap.js` | 324 | 11354 | ~3154 |
| `worlddoc.js` | 246 | 8950 | ~2486 |
| `i18n.js` | 196 | 6714 | ~1865 |
| `fonts.js` | 164 | 5556 | ~1543 |

## app.js — 9807 строк

- 292–443 (152 стр.) **утилиты** — `setDirty`:294, `busy`:302, `setBusyText`:307, `idle`:311, `updateMeta`:315, `unionRect`:343, `requestFlush`:354, `flush`:360, `drawScene`:384
- 444–682 (239 стр.) **карта** — `extractRect`:446, `restoreRect`:457, `newMap`:465, `commitStroke`:527, `undo`:550, `redo`:559, `applyEntry`:568
- 683–890 (208 стр.) **генератор** — `generateWorld`:690, `worldTectonics`:738, `worldClimate`:744, `buildWorldHydro`:754, `buildWorldMountains`:834, `syncMountainsToggle`:867, `toggleMountains`:878
- 891–1090 (200 стр.) **климат** — `rebuildClimateNow`:897, `readClimateSliders`:934, `syncClimatePanel`:945, `openClimatePanel`:978, `closeClimatePanel`:994, `bindClimatePanel`:1005, `rebuildHydro`:1045
- 1091–1360 (270 стр.) **ручная вода** — `cloneHydro`:1098, `ensureHydro`:1103, `nextHydroId`:1121, `widthSpan`:1128, `updateHydroStats`:1137, `preserveHandHydro`:1177, `markHydroStale`:1202, `hydroFeature`:1212, `selectedWater`:1221, `hydroBounds`:1227, `distToSegmentSq`:1245, `pointInPolygon`:1256, `waterHitAt`:1271, `selectWater`:1313 … ещё 2
- 1361–1575 (215 стр.) **болото** — `startMarshDraw`:1364, `appendMarshPoint`:1378, `marshNearFirst`:1390, `finishMarshDraw`:1399, `cancelMarshDraw`:1438, `insertMarshNode`:1447, `deleteMarshNode`:1489, `setMarshDensity`:1523, `syncMarshPanel`:1552
- 1576–1790 (215 стр.) **страны** — `countryList`:1585, `cloneCountries`:1591, `selectedCountry`:1595, `countryById`:1601, `countryBoundsOf`:1607, `selectCountry`:1612, `countryHitAt`:1624, `countryNodeAt`:1650, `commitCountries`:1671, `countryBlockerParts`:1692, `countrySnapTolerance`:1708, `conformCountryParts`:1717, `clipCountryToNeighbors`:1740, `stitchCountryBorders`:1758
- 1791–1957 (167 стр.) **список стран, порядок старшинства и проверка границ** — `countryNameOf`:1793, `renderCountryList`:1799, `moveCountryOrder`:1862, `focusCountryOnMap`:1876, `countryIssueText`:1891, `renderCountryIssues`:1903, `focusCountryIssue`:1930, `checkCountryBorders`:1942, `clearCountryIssues`:1951
- 1958–2137 (180 стр.) **контур: клики или протяжка, замыкание у первой точки** — `startCountryDraw`:1960, `appendCountryPoint`:1974, `countryNearFirst`:1986, `finishCountryDraw`:1995, `cancelCountryDraw`:2068, `insertCountryNode`:2077, `deleteCountryNode`:2116
- 2138–2498 (361 стр.) **перетаскивание: страна целиком или один узел** — `beginCountryDrag`:2140, `moveCountryDrag`:2159, `endCountryDrag`:2207, `setCountryName`:2233, `setCountryStyle`:2247, `setCountryBrush`:2283, `snapCountryToCoast`:2296, `deleteCountry`:2318, `syncCountryPanel`:2337, `countryEditState`:2394, `bindCountryPanel`:2410, `waterMouthAt`:2493
- 2499–2729 (231 стр.) **рельеф для редактора** — `ensureTerrain`:2501, `waterKindAt`:2526, `nearestRiverHit`:2551, `waterParentField`:2587, `extendWaterDownhill`:2617
- 2730–3350 (621 стр.) **проверка физики и правка** — `segmentsCross`:2732, `computeWaterIssues`:2742, `refreshWaterIssues`:2807, `insertWaterNode`:2811, `deleteWaterNode`:2857, `splitWater`:2892, `reverseWater`:2936, `finishWaterDraw`:2957, `beginWaterDrag`:3001, `moveWaterDrag`:3036, `endWaterDrag`:3080, `commitHydro`:3099, `deleteWater`:3115, `renameWater`:3135 … ещё 8
- 3351–3402 (52 стр.) **кисть** — `worldFromEvent`:3353, `trackPointer`:3358, `activeBrush`:3366, `brushOpts`:3370, `startPaint`:3382, `paintTo`:3391
- 3403–3922 (520 стр.) **события** — `onPointerDown`:3405, `onPointerMove`:3664, `onPointerUp`:3792, `onWheel`:3897, `wheelBrush`:3917
- 3923–4139 (217 стр.) **штампы** — `snapshotStamps`:3927, `commitStamps`:3932, `stampIndexAt`:3942, `selectedStamp`:3964, `isSelected`:3969, `selectedStamps`:3973, `pruneSelection`:3980, `stampBounds`:3987, `stampsInRect`:4009, `addStamp`:4019, `editSelected`:4047, `selectionCenter`:4060, `transformSelected`:4071, `deleteSelection`:4098 … ещё 2
- 4140–4939 (800 стр.) **слои и надписи** — `normalizeMapLayers`:4144, `layerName`:4172, `resetMapLayers`:4179, `nextLayerIdFromLayers`:4184, `layerById`:4193, `layerOf`:4198, `activeMapLayer`:4202, `layerForNewObject`:4209, `labelMeasure`:4216, `measureLabelDim`:4221, `normalizeBones`:4225, `boneRange`:4234, `labelFrameDims`:4244, `labelBounds`:4259 … ещё 34
- 4940–5022 (83 стр.) **оформление** — `paletteColor`:4947, `queueAppearance`:4967, `setMapPalette`:4984, `setMapColor`:4994, `applyMapPreset`:5004, `setMapShore`:5008, `applyMapStyle`:5016
- 5023–5091 (69 стр.) **текстуры карты** — `loadImage`:5025, `normalizeTextureImage`:5038, `makeTextureEntry`:5071, `applyTexturesToDoc`:5085
- 5092–5280 (189 стр.) **личная библиотека текстур** — `loadTextureLibrary`:5094, `saveTextureToLibrary`:5107, `libraryItemById`:5126, `applyLibraryTexture`:5130, `deleteLibraryTexture`:5164, `chooseLibraryTexture`:5179, `renderTextureLibrary`:5198
- 5281–5403 (123 стр.) **последнее оформление карты** — `lastAppearancePayload`:5283, `scheduleLastAppearanceSave`:5302, `saveLastAppearanceNow`:5311, `loadLastAppearance`:5322, `chooseMapTexture`:5369, `clearMapTexture`:5395
- 5404–5564 (161 стр.) **тема интерфейса** — `updateViewTheme`:5406, `applyUiThemeToApp`:5418, `setUiColor`:5424, `applyUiPreset`:5436, `scheduleThemeSave`:5448, `saveThemeNow`:5456, `loadTheme`:5466, `chooseUiTexture`:5479, `clearUiTexture`:5505, `resetMapAppearance`:5517, `resetUiAppearance`:5535, `applyLoadedAppearance`:5544
- 5565–5990 (426 стр.) **разметка ателье** — `fillSection`:5567, `makeColorRow`:5588, `makeRange`:5616, `makeSelect`:5649, `makeTextureCard`:5670, `buildMapPresets`:5710, `buildMapPreview`:5740, `buildMapColors`:5764, `buildMapTextures`:5790, `buildAtmosphere`:5838, `buildUiPresets`:5878, `buildUiColors`:5908, `buildUiTexture`:5920, `buildCustomizer`:5979
- 5991–6085 (95 стр.) **синхронизация UI** — `syncMapStyleControls`:5993, `syncTextureCards`:6013, `syncMapControls`:6025, `syncUiControls`:6047, `syncCustomizer`:6079
- 6086–6176 (91 стр.) **превью** — `schedulePreview`:6088, `renderMapPreview`:6094, `renderMapPreviewInner`:6105, `switchCustomizeTab`:6140, `openCustomize`:6157, `closeCustomize`:6170
- 6177–6498 (322 стр.) **настройки** — `hotkeyStatus`:6183, `renderHotkeyList`:6188, `startHotkeyCapture`:6216, `onHotkeyCapture`:6225, `afterHotkeysChanged`:6268, `applyHotkeyTitles`:6275, `saveHotkeys`:6295, `loadHotkeys`:6303, `renderLangChips`:6314, `refreshTranslatedUi`:6332, `loadLang`:6382, `setUiLang`:6394, `openSettings`:6405, `closeSettings`:6419 … ещё 2
- 6499–6674 (176 стр.) **видимость** — `stampCategory`:6509, `visibilityGroupCounts`:6514, `renderVisibilityList`:6523, `applyBaseVisibility`:6577, `applySymbolVisibility`:6584, `toggleVisibilityItem`:6589, `showAllVisibility`:6611, `resetVisibility`:6628, `openVisibilityPanel`:6635, `closeVisibilityPanel`:6647, `toggleVisibilityPanel`:6655, `bindVisibilityPanel`:6660
- 6675–6708 (34 стр.) **выход из программы** — `openExitPrompt`:6677, `closeExitPrompt`:6690, `answerExit`:6696
- 6709–6793 (85 стр.) **кнопки окна в шапке** — `setWindowMaximized`:6711, `updateHint`:6743
- 6794–6916 (123 стр.) **инструменты и режимы** — `syncPanelModes`:6823, `setToolsOpen`:6840, `setWaterFlyout`:6849, `setTool`:6857, `updateZoomLabel`:6907, `zoomBy`:6911
- 6917–7352 (436 стр.) **файлы** — `terrainCoarsePayload`:6923, `saveMap`:6935, `openMapData`:7023, `openMap`:7260, `openMapFromShell`:7270, `exportPng`:7278
- 7353–7437 (85 стр.) **старт-экран математика листа** — `fitSheet`:7362, `sheetFromArea`:7385, `matchAspect`:7390, `matchStep`:7399, `ratioLabel`:7414, `mpLabel`:7429, `estimateSeconds`:7434
- 7438–7816 (379 стр.) **построение и синхронизация стартового экрана** — `makeChip`:7440, `renderStartScreen`:7448, `applyAspect`:7510, `applyStep`:7522, `applyLegacy`:7533, `applyType`:7545, `onSheetInput`:7558, `commitSheet`:7589, `swapSheet`:7603, `syncSheetChips`:7613, `syncSheetPreview`:7627, `sheetInvalid`:7645, `syncSheetNote`:7651, `syncLayerUI`:7676 … ещё 9
- 7817–7869 (53 стр.) **память настроек новой карты (%APPDATA%\Stilus\settings.json)** — `saveNewMapOptions`:7819, `loadNewMapOptions`:7834
- 7870–8286 (417 стр.) **инициализация панели «Надписи» и «Слои»** — `populateFontOptions`:7877, `renderUserFonts`:7903, `addUserFonts`:7928, `removeUserFont`:7966, `syncLabelPanel`:7985, `renderLayerPanel`:8041, `setActiveLayer`:8133, `renameLayer`:8140, `addLayer`:8183, `moveLayer`:8202, `deleteLayer`:8216, `moveSelectionToLayer`:8256
- 8287–9134 (848 стр.) **обработчики интерфейса** — `bind`:8291, `bindToolbar`:8311, `bindBrushes`:8358, `bindPlateEditor`:8448, `bindLabelPanel`:8499, `bindLayerPanel`:8624, `bindAssetPanel`:8649, `bindStartScreen`:8675, `bindDialogs`:8706, `bindCanvasInput`:8717, `bindHotkeys`:8741, `bindShellEvents`:9000, `setBrushSize`:9022, `adjustBrush`:9037 … ещё 3
- 9135–9807 (673 стр.) **плиты** — `plateSpeed`:9139, `plateAngleDeg`:9143, `syncPlatePanel`:9147, `selectPlate`:9198, `openPlateEditor`:9209, `closePlateEditor`:9242, `plateHitAt`:9267, `movePlateDrag`:9293, `addPlate`:9318, `deletePlate`:9343, `applyPlateEdits`:9359, `togglePlates`:9461, `fitView`:9478, `handleAction`:9484 … ещё 1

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

## countries.js — 892 строк

- 1–164 (164 стр.) начало файла — `num`:31, `cleanPart`:37, `normalize`:57, `nextId`:93, `partsOf`:99, `bounds`:103, `partContains`:119, `pointIn`:132, `segDistSq`:137, `distanceToBorderSq`:151
- 165–403 (239 стр.) **общая граница** — `cross2`:182, `signedArea`:186, `segCross`:195, `splitEdges`:214, `loopKey`:238, `chainSegments`:243, `subtractPart`:304, `subtract`:360, `partBounds`:390
- 404–523 (120 стр.) **прилипание к соседу** — `closestOnSegment`:407, `snapParts`:433
- 524–671 (148 стр.) **проверка** — `properCross`:527, `buildEdges`:535, `edgesCross`:553, `entryCenter`:558, `findIssues`:582
- 672–740 (69 стр.) **упрощение** — `simplifyClosed`:684
- 741–847 (107 стр.) **штрих** — `hash2`:751, `smoothNoise`:759, `wobbleClosed`:773, `dashRuns`:808
- 848–892 (45 стр.) **файл** — `toJSON`:850, `fromJSON`:867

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

## i18n.js — 196 строк

- 1–196 (196 стр.) начало файла — `dictionaries`:29, `resolve`:34, `detect`:41, `ruIndex`:48, `pluralCategory`:58, `fill`:67, `ruText`:79, `t`:90, `plural`:109, `apply`:129, `setLang`:166

## fonts.js — 164 строк

- 1–164 (164 стр.) начало файла — `byId`:51, `family`:58, `list`:64, `resolveId`:69, `prettify`:74, `register`:81, `refresh`:106, `preloadBundled`:137, `init`:147, `customCount`:157
