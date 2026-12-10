# Карта кода Stilus

> Сгенерировано `npm run code-map` (`scripts/code-map.js`); руками не править.
> Номера строк действительны на момент генерации — после крупных правок перегенерировать.

**Как пользоваться:** найти нужный раздел → `grep -n "имя" файл` → читать диапазон
через `offset`/`limit`. Файл целиком не читать: это десятки тысяч токенов.

| Файл | Строк | Символов | ≈токенов целиком |
|---|---|---|---|
| `app.js` | 15682 | 587516 | ~163199 |
| `hydro.js` | 3720 | 147099 | ~40861 |
| `mapdoc.js` | 2939 | 123219 | ~34228 |
| `worldgen.js` | 2156 | 92312 | ~25642 |
| `view.js` | 1517 | 55715 | ~15476 |
| `city-preview.js` | 1164 | 57328 | ~15924 |
| `climate.js` | 1102 | 41503 | ~11529 |
| `countries.js` | 892 | 29631 | ~8231 |
| `chunkdoc.js` | 650 | 24354 | ~6765 |
| `mountains.js` | 489 | 18196 | ~5054 |
| `tectonics.js` | 403 | 14951 | ~4153 |
| `city-details.js` | 393 | 19639 | ~5455 |
| `city-workshop.js` | 386 | 23168 | ~6436 |
| `hotkeys.js` | 386 | 14952 | ~4153 |
| `appearance.js` | 366 | 12043 | ~3345 |
| `assets.js` | 328 | 10250 | ~2847 |
| `coastsnap.js` | 324 | 11354 | ~3154 |
| `viewmodes.js` | 318 | 10423 | ~2895 |
| `city-editor.js` | 295 | 14822 | ~4117 |
| `region.js` | 279 | 9011 | ~2503 |
| `worlddoc.js` | 246 | 8970 | ~2492 |
| `city-walls.js` | 234 | 11383 | ~3162 |
| `worldsketch.js` | 232 | 9660 | ~2683 |
| `prefs.js` | 215 | 6850 | ~1903 |
| `city-network.js` | 198 | 9600 | ~2667 |
| `i18n.js` | 196 | 6714 | ~1865 |
| `forests.js` | 175 | 10163 | ~2823 |
| `worldtypes.js` | 165 | 5216 | ~1449 |
| `fonts.js` | 164 | 5556 | ~1543 |
| `forest-editor.js` | 152 | 7651 | ~2125 |
| `tools.js` | 135 | 5100 | ~1417 |
| `city-riverbank.js` | 109 | 5642 | ~1567 |
| `controls.js` | 70 | 2247 | ~624 |
| `city-district.js` | 67 | 3127 | ~869 |
| `autosave.js` | 47 | 1801 | ~500 |
| `ui.js` | 44 | 1304 | ~362 |
| `world-preview-worker.js` | 14 | 405 | ~113 |
| `worldsketch-worker.js` | 11 | 295 | ~82 |
| `city-worker.js` | 9 | 317 | ~88 |

## app.js — 15682 строк

- 409–626 (218 стр.) **утилиты** — `setDirty`:411, `busy`:421, `setBusyText`:426, `idle`:430, `worldTypeLabel`:437, `updateWorldProgress`:444, `updateWorldProgressTime`:452, `showWorldProgress`:458, `hideWorldProgress`:472, `updateMeta`:479, `unionRect`:510, `requestFlush`:521, `flush`:527, `drawScene`:552
- 627–1120 (494 стр.) **карта** — `extractRect`:629, `restoreRect`:640, `leaveChunkProject`:652, `normalizeProjectRegions`:665, `saveProjectRegions`:684, `currentCamera`:690, `activeProjectRegion`:692, `rememberProjectRegionCamera`:694, `renderProjectRegions`:701, `addProjectRegion`:724, `enterProjectRegion`:733, `exitProjectRegion`:743, `newMap`:750, `commitStroke`:832 … ещё 3
- 1121–1375 (255 стр.) **генератор** — `generateWorld`:1128, `worldTectonics`:1196, `worldClimate`:1202, `lakeMinShareFrom`:1209, `worldLakeMinShare`:1214, `worldWidthKm`:1223, `buildWorldHydro`:1233, `buildWorldMountains`:1317, `syncMountainsToggle`:1351, `toggleMountains`:1362
- 1376–1594 (219 стр.) **климат** — `rebuildClimateNow`:1382, `readClimateSliders`:1419, `syncClimatePanel`:1430, `openClimatePanel`:1463, `closeClimatePanel`:1492, `bindClimatePanel`:1503, `rebuildHydro`:1543
- 1595–1991 (397 стр.) **ручная вода** — `cloneHydro`:1602, `ensureHydro`:1607, `nextHydroId`:1625, `widthSpan`:1632, `updateHydroStats`:1641, `preserveHandHydro`:1681, `markHydroStale`:1723, `maskWaterFn`:1734, `pruneHydroToLand`:1751, `hydroFeature`:1772, `selectedWater`:1781, `hydroBounds`:1787, `distToSegmentSq`:1805, `pointInPolygon`:1816 … ещё 10
- 1992–2206 (215 стр.) **болото** — `startMarshDraw`:1995, `appendMarshPoint`:2009, `marshNearFirst`:2021, `finishMarshDraw`:2030, `cancelMarshDraw`:2069, `insertMarshNode`:2078, `deleteMarshNode`:2120, `setMarshDensity`:2154, `syncMarshPanel`:2183
- 2207–2421 (215 стр.) **страны** — `countryList`:2216, `cloneCountries`:2222, `selectedCountry`:2226, `countryById`:2232, `countryBoundsOf`:2238, `selectCountry`:2243, `countryHitAt`:2255, `countryNodeAt`:2281, `commitCountries`:2302, `countryBlockerParts`:2323, `countrySnapTolerance`:2339, `conformCountryParts`:2348, `clipCountryToNeighbors`:2371, `stitchCountryBorders`:2389
- 2422–2588 (167 стр.) **список стран, порядок старшинства и проверка границ** — `countryNameOf`:2424, `renderCountryList`:2430, `moveCountryOrder`:2493, `focusCountryOnMap`:2507, `countryIssueText`:2522, `renderCountryIssues`:2534, `focusCountryIssue`:2561, `checkCountryBorders`:2573, `clearCountryIssues`:2582
- 2589–2768 (180 стр.) **контур: клики или протяжка, замыкание у первой точки** — `startCountryDraw`:2591, `appendCountryPoint`:2605, `countryNearFirst`:2617, `finishCountryDraw`:2626, `cancelCountryDraw`:2699, `insertCountryNode`:2708, `deleteCountryNode`:2747
- 2769–3129 (361 стр.) **перетаскивание: страна целиком или один узел** — `beginCountryDrag`:2771, `moveCountryDrag`:2790, `endCountryDrag`:2838, `setCountryName`:2864, `setCountryStyle`:2878, `setCountryBrush`:2914, `snapCountryToCoast`:2927, `deleteCountry`:2949, `syncCountryPanel`:2968, `countryEditState`:3025, `bindCountryPanel`:3041, `waterMouthAt`:3124
- 3130–3360 (231 стр.) **рельеф для редактора** — `ensureTerrain`:3132, `waterKindAt`:3157, `nearestRiverHit`:3182, `waterParentField`:3218, `extendWaterDownhill`:3248
- 3361–4088 (728 стр.) **проверка физики и правка** — `segmentsCross`:3363, `computeWaterIssues`:3373, `refreshWaterIssues`:3438, `insertWaterNode`:3442, `deleteWaterNode`:3488, `splitWater`:3524, `reverseWater`:3568, `finishWaterDraw`:3589, `beginWaterDrag`:3630, `moveWaterDrag`:3697, `endWaterDrag`:3758, `commitHydro`:3777, `deleteWater`:3805, `renameWater`:3826 … ещё 9
- 4089–4254 (166 стр.) **кисть** — `worldFromEvent`:4091, `rulerDistanceKm`:4096, `cityHelp`:4101, `syncCityWallMaterial`:4110, `clearCityPreview`:4116, `previewCity`:4127, `refreshCityHouses`:4175, `placeCity`:4185, `applyCityChange`:4195, `commitCityChange`:4206, `formatDistance`:4216, `rulerViewState`:4222, `trackPointer`:4228, `activeBrush`:4236 … ещё 1
- 4255–4430 (176 стр.) **кисть высоты** — `heightAmount`:4262, `startHeightStroke`:4269, `heightStrokeTo`:4280, `commitHeightStroke`:4323, `recalcClimateFromHeights`:4355, `syncHeightPanel`:4383, `startPaint`:4400, `paintTo`:4414
- 4431–4701 (271 стр.) **лассо** — `regionPercent`:4439, `syncRegionPanel`:4446, `bindRegionPanel`:4456, `startRegionDraw`:4461, `appendRegionPoint`:4469, `finishRegionDraw`:4480, `cancelRegion`:4500, `beginRegionDrag`:4515, `applyRegionDrag`:4535, `endRegionDrag`:4568, `moveRegionHeights`:4642, `fillRegionWithWater`:4675
- 4702–5409 (708 стр.) **события** — `onPointerDown`:4704, `onPointerMove`:5082, `onPointerUp`:5245, `onWheel`:5379, `wheelBrush`:5403
- 5410–5640 (231 стр.) **штампы** — `snapshotStamps`:5414, `commitStamps`:5419, `stampDims`:5429, `stampIndexAt`:5437, `selectedStamp`:5459, `isSelected`:5464, `selectedStamps`:5468, `pruneSelection`:5475, `stampBounds`:5482, `stampsInRect`:5505, `addStamp`:5514, `editSelected`:5546, `selectionCenter`:5559, `transformSelected`:5570 … ещё 3
- 5641–6091 (451 стр.) **слои и надписи** — `normalizeMapLayers`:5645, `layerName`:5673, `resetMapLayers`:5680, `nextLayerIdFromLayers`:5685, `layerById`:5694, `layerOf`:5699, `activeMapLayer`:5703, `layerForNewObject`:5710, `labelMeasure`:5717, `measureLabelDim`:5722, `normalizeBones`:5726, `boneRange`:5735, `labelFrameDims`:5745, `labelBounds`:5760 … ещё 19
- 6092–7082 (991 стр.) **символы** — `cityAssetRels`:6109, `mapAssetRels`:6113, `forestAssetRels`:6117, `pinMapAssets`:6121, `loadCityImage`:6127, `cityAssetImage`:6148, `chooseCitySymbol`:6156, `scheduleAssetReload`:6163, `ensureAssetCaches`:6172, `assetByRel`:6189, `topGroup`:6195, `packNameOf`:6200, `isHiddenAsset`:6208, `packMetaOf`:6213 … ещё 44
- 7083–7449 (367 стр.) **метаданные и меню** — `loadAssetInfo`:7087, `setAssetSort`:7106, `currentGroupPath`:7114, `afterImport`:7120, `importAssetsDialog`:7134, `importAssetPaths`:7143, `bindAssetExtras`:7149, `closeAssetMenu`:7229, `menuButton`:7235, `openAssetMenu`:7247, `toggleHiddenAsset`:7275, `normalizeAssetSize`:7285, `askText`:7296, `promptAssetSize`:7349 … ещё 5
- 7450–7562 (113 стр.) **оформление** — `paletteColor`:7457, `queueAppearance`:7504, `setMapPalette`:7521, `setMapColor`:7534, `applyMapPreset`:7544, `setMapShore`:7548, `applyMapStyle`:7556
- 7563–7631 (69 стр.) **текстуры карты** — `loadImage`:7565, `normalizeTextureImage`:7578, `makeTextureEntry`:7611, `applyTexturesToDoc`:7625
- 7632–7820 (189 стр.) **личная библиотека текстур** — `loadTextureLibrary`:7634, `saveTextureToLibrary`:7647, `libraryItemById`:7666, `applyLibraryTexture`:7670, `deleteLibraryTexture`:7704, `chooseLibraryTexture`:7719, `renderTextureLibrary`:7738
- 7821–7943 (123 стр.) **последнее оформление карты** — `lastAppearancePayload`:7823, `scheduleLastAppearanceSave`:7842, `saveLastAppearanceNow`:7851, `loadLastAppearance`:7862, `chooseMapTexture`:7909, `clearMapTexture`:7935
- 7944–8123 (180 стр.) **тема интерфейса** — `updateViewTheme`:7946, `applyUiThemeToApp`:7958, `setUiColor`:7964, `applyUiPreset`:7976, `scheduleThemeSave`:7988, `saveThemeNow`:7996, `loadTheme`:8006, `chooseUiTexture`:8019, `clearUiTexture`:8045, `resetMapAppearance`:8057, `resetUiAppearance`:8094, `applyLoadedAppearance`:8103
- 8124–8592 (469 стр.) **разметка ателье** — `fillSection`:8126, `makeColorRow`:8147, `makeRange`:8175, `makeSelect`:8208, `makeTextureCard`:8229, `buildMapPresets`:8269, `buildMapPreview`:8299, `buildMapColors`:8323, `buildMapTextures`:8392, `buildAtmosphere`:8440, `buildUiPresets`:8480, `buildUiColors`:8510, `buildUiTexture`:8522, `buildCustomizer`:8581
- 8593–8689 (97 стр.) **синхронизация UI** — `syncMapStyleControls`:8595, `syncTextureCards`:8615, `syncMapControls`:8627, `syncUiControls`:8651, `syncCustomizer`:8683
- 8690–8784 (95 стр.) **превью** — `schedulePreview`:8692, `renderMapPreview`:8698, `renderMapPreviewInner`:8709, `switchCustomizeTab`:8744, `openCustomize`:8761, `closeCustomize`:8778
- 8785–8794 (10 стр.) **настройки** — `hotkeyStatus`:8791
- 8795–8824 (30 стр.) **сброс и перенос настроек** — `renderPrefsList`:8806
- 8825–8925 (101 стр.) **мышь и жесты** — `saveControls`:8845, `renderControlsSettings`:8856, `loadControls`:8913
- 8926–9059 (134 стр.) **режим интерфейса и масштаб** — `uiApi`:8935, `saveUi`:8939, `applyUiMode`:8949, `applyUiScale`:8959, `setUiMode`:8969, `setUiScale`:8980, `renderUiSettings`:8992, `loadUi`:9045
- 9060–9772 (713 стр.) **память инструментов** — `toolsSnapshot`:9067, `toolsSignatureOf`:9090, `applyTools`:9094, `syncToolControls`:9113, `loadTools`:9171, `scheduleToolsSave`:9186, `saveToolsNow`:9192, `maybeSaveTools`:9205, `bindToolsMemory`:9213, `reloadPref`:9226, `reloadViewPrefs`:9274, `reloadNewMapPrefs`:9308, `reloadThemePrefs`:9322, `reloadAppearancePrefs`:9337 … ещё 19
- 9773–9971 (199 стр.) **видимость** — `stampCategory`:9783, `visibilityGroupCounts`:9788, `renderVisibilityList`:9797, `applyBaseVisibility`:9858, `applySymbolVisibility`:9865, `syncHeightLegend`:9874, `toggleVisibilityItem`:9903, `showAllVisibility`:9926, `resetVisibility`:9948
- 9972–10147 (176 стр.) **вид карты** — `viewModeLabel`:9980, `renderModeSelect`:9994, `applyViewMode`:10017, `markViewCustom`:10044, `mapViewPayload`:10059, `saveMapViewSoon`:10077, `saveMapViewNow`:10086, `loadMapView`:10098, `bindModeSelect`:10129
- 10148–10461 (314 стр.) **свои пресеты вида** — `currentViewMountains`:10154, `presetNameDefault`:10161, `presetHint`:10170, `nextPresetId`:10177, `renderPresetList`:10187, `openPresetDialog`:10232, `closePresetDialog`:10261, `createPreset`:10271, `renamePreset`:10307, `askUpdatePreset`:10331, `clearPresetConfirm`:10342, `updatePreset`:10350, `deletePreset`:10370, `bindPresetDialog`:10386 … ещё 4
- 10462–10553 (92 стр.) **выход из программы** — `messageLooksDangerous`:10470, `showNextMessage`:10474, `closeMessageDialog`:10491, `appMessage`:10500, `appAlert`:10507, `appConfirm`:10511, `openExitPrompt`:10522, `closeExitPrompt`:10535, `answerExit`:10541
- 10554–10670 (117 стр.) **кнопки окна в шапке** — `setWindowMaximized`:10556, `updateHint`:10599
- 10671–10865 (195 стр.) **инструменты и режимы** — `syncPanelModes`:10711, `setToolsOpen`:10729, `setWaterFlyout`:10743, `setLandFlyout`:10752, `setStampFlyout`:10761, `setUtilityFlyout`:10765, `setToolbarFlyout`:10769, `setTool`:10775, `updateZoomLabel`:10856, `zoomBy`:10860
- 10866–11564 (699 стр.) **файлы** — `terrainCoarsePayload`:10872, `buildMapPayload`:10885, `errText`:10966, `saveMap`:10973, `saveChunkProject`:11012, `saveAsChunkProject`:11038, `chunkWizardPreset`:11062, `chunkWorldDimensions`:11066, `chunkParamValues`:11073, `syncChunkParamLabels`:11079, `invalidateChunkPreview`:11094, `updateChunkWizard`:11104, `openChunkWizard`:11130, `closeChunkWizard`:11153 … ещё 19
- 11565–11617 (53 стр.) **автосохранение** — `markActivity`:11572, `runAutosave`:11576, `startAutosave`:11609
- 11618–11677 (60 стр.) **восстановление работы** — `openRecoveryPrompt`:11620, `closeRecoveryPrompt`:11633, `checkRecovery`:11639, `answerRecovery`:11650
- 11678–12248 (571 стр.) **сообщения о сбое** — `showAppError`:11680, `installErrorHandlers`:11691, `openMapData`:11711, `openMap`:12035, `openMapFromShell`:12045, `exportChunkPng`:12056, `exportPng`:12141
- 12249–12333 (85 стр.) **старт-экран математика листа** — `fitSheet`:12258, `sheetFromArea`:12281, `matchAspect`:12286, `matchStep`:12295, `ratioLabel`:12310, `mpLabel`:12325, `estimateSeconds`:12330
- 12334–12886 (553 стр.) **построение и синхронизация стартового экрана** — `makeChip`:12336, `renderStartScreen`:12344, `arrangeStartAdvanced`:12401, `applyAspect`:12434, `applyStep`:12446, `applyType`:12457, `resetStartWorld`:12475, `onSheetInput`:12485, `commitSheet`:12517, `swapSheet`:12531, `syncSheetChips`:12541, `syncSheetPreview`:12555, `scheduleStartPreview`:12576, `buildStartPreview`:12591 … ещё 15
- 12887–12944 (58 стр.) **память настроек новой карты (%APPDATA%\Stilus\settings.json)** — `saveNewMapOptions`:12889, `loadNewMapOptions`:12905
- 12945–13053 (109 стр.) **инициализация свои типы мира** — `selectedWorldSilhouette`:12955, `renderUserTypes`:12959, `saveWorldTypes`:12989, `loadWorldTypes`:13000, `applyUserWorldType`:13014, `saveCurrentWorldType`:13022, `deleteUserWorldType`:13046
- 13054–13474 (421 стр.) **инициализация панели «Надписи» и «Слои»** — `populateFontOptions`:13061, `renderUserFonts`:13087, `addUserFonts`:13112, `removeUserFont`:13150, `syncLabelPanel`:13169, `renderLayerPanel`:13225, `setActiveLayer`:13317, `renameLayer`:13324, `addLayer`:13367, `moveLayer`:13386, `deleteLayer`:13400, `moveSelectionToLayer`:13444
- 13475–14632 (1158 стр.) **обработчики интерфейса** — `bind`:13479, `bindProjectRegions`:13517, `bindToolbar`:13523, `bindBrushes`:13650, `bindPlateEditor`:13775, `bindLabelPanel`:13826, `bindLayerPanel`:13951, `bindAssetPanel`:13976, `bindStartScreen`:14003, `bindDialogs`:14046, `bindCanvasInput`:14064, `bindHotkeys`:14088, `bindShellEvents`:14488, `setBrushSize`:14515 … ещё 4
- 14633–15682 (1050 стр.) **плиты** — `plateSpeed`:14637, `plateAngleDeg`:14641, `syncPlatePanel`:14645, `selectPlate`:14703, `openPlateEditor`:14714, `closePlateEditor`:14758, `plateHitAt`:14789, `movePlateDrag`:14815, `addPlate`:14840, `deletePlate`:14865, `applySketchPlates`:14881, `applyPlateEdits`:14928, `togglePlates`:15057, `fitView`:15078 … ещё 5

## hydro.js — 3720 строк

- 36–79 (44 стр.) **шум** — `hash2`:40, `vnoise`:48, `fbm`:62, `ridged`:76
- 80–128 (49 стр.) **куча** — `Heap`:82
- 129–286 (158 стр.) **решётка** — `pickCell`:137, `sampleLand`:141, `distanceToSea`:154, `boxBlur`:183, `buildElevation`:219, `tectonicsField`:268
- 287–352 (66 стр.) **заполнение впадин** — `priorityFlood`:294
- 353–797 (445 стр.) **сток** — `steepest`:364, `fillTinyGridWater`:410, `carvePond`:469, `waterBodies`:486, `joinRasterLakes`:546, `join`:554, `lakeOutlets`:624, `terminal`:628, `flowNetwork`:689, `accumulate`:710
- 798–849 (52 стр.) **озёра** — `findDepressions`:800
- 850–1067 (218 стр.) **полигон по изолинии** — `sampleElev`:852, `lakePolygon`:870
- 1068–1368 (301 стр.) **геометрия** — `smoothOpen`:1070, `smoothClosed`:1087, `wobbleClosed`:1111, `simplifyIdx`:1131, `simplify`:1166, `bendInto`:1176, `riverSegmentsClash`:1192, `distSeg2`:1213, `riverShorePoint`:1220, `riverSegmentIndex`:1237, `visit`:1241, `shapeReach`:1289
- 1369–1605 (237 стр.) **болота** — `polygonArea`:1372, `simplifyClosed`:1384, `componentContour`:1417, `pullToLand`:1486, `suitable`:1489, `buildMarshes`:1554
- 1606–1669 (64 стр.) **диапазон высот суши**
- 1670–1711 (42 стр.) **порог: целимся в долю СУШИ, а не кандидатов. Иначе узкая полоса у**
- 1712–1779 (68 стр.) **связные компоненты (4-соседство), порядок обхода — по индексу**
- 1780–1869 (90 стр.) **сборка** — `addDeltaArms`:1802
- 1870–2690 (821 стр.) **узлы и правила** — `nearestOnRiver`:1876, `arcPointAt`:1901, `brushInterval`:1926, `circle`:1936, `riverWidthAt`:1967, `riverPaintBounds`:1974, `eraseRivers`:1981, `fragmentAt`:2084, `arcFractionAt`:2118, `buildNodes`:2139, `buildGrid`:2147, `dedupeRiver`:2229, `riverBounds`:2245, `rectsOverlap`:2257 … ещё 7
- 2691–2738 (48 стр.) **вес стока: осадки.**
- 2739–2782 (44 стр.) **пересыхание русла.**
- 2783–2973 (191 стр.) **порог «это уже река»: абсолютная площадь водосбора, а не доля суши.** — `waterNeighborOf`:2860, `shorePoint`:2881, `trace`:2907
- 2974–3575 (602 стр.) **склейка участков в речные системы.** — `placePart`:3081, `reachProfile`:3131, `makeFeature`:3150, `terrain`:3374, `cleanTinyWater`:3430, `pushRun`:3438, `scan`:3446, `flood`:3451, `carveMask`:3495, `buildClimate`:3546
- 3576–3650 (75 стр.) **суша и вода** — `keepOnLand`:3591, `hasSubmerged`:3600, `pruneSubmerged`:3620
- 3651–3720 (70 стр.) **файл** — `toJSON`:3653, `fromJSON`:3681

## mapdoc.js — 2939 строк

- 16–53 (38 стр.) **оттенки биомов**
- 54–99 (46 стр.) **гипсометрическая шкала** — `heightRampColor`:85
- 100–174 (75 стр.) **шум** — `hash2`:102, `smoothStep01`:109, `noise2`:113, `fbm2`:127, `sampleTexture`:135, `blendChannel`:165
- 175–205 (31 стр.) **преобразование** — `dt1d`:181
- 206–272 (67 стр.) **палитры** — `hexToRgb`:215, `mixRgb`:222, `shade`:226, `blurRgb`:231, `expandGridRect`:264
- 273–1098 (826 стр.) **MapDoc**
- 1099–1278 (180 стр.) **рендер**
- 1279–2034 (756 стр.) **вода**
- 2035–2088 (54 стр.) **рябь воды**
- 2089–2112 (24 стр.) **рваный край: пиксель за контуром листа просто прозрачен**
- 2113–2184 (72 стр.) **вода: море, озёра, реки — одна вода, потому что озеро в маске**
- 2185–2295 (111 стр.) **море по климату: бирюза в тепле, свинец в холоде, лёд у полюсов**
- 2296–2323 (28 стр.) **солёное озеро: молочный оттенок по клеткам гидросети.**
- 2324–2380 (57 стр.) **суша**
- 2381–2407 (27 стр.) **горизонтали: линии по высоте, тонкие, в экранных пикселях.**
- 2408–2469 (62 стр.) **отмывка рельефа: склоны светлее или темнее по освещённости.**
- 2470–2483 (14 стр.) **течения: стрелки поверх воды, под болотом и реками**
- 2484–2497 (14 стр.) **болото: поверх суши, под реками и линией берега**
- 2498–2513 (16 стр.) **горы: поверх суши и болота, под реками**
- 2514–2529 (16 стр.) **страны: поверх гор и болота, под реками**
- 2530–2555 (26 стр.) **вода: реки и озёра поверх суши, под линией берега**
- 2556–2565 (10 стр.) **линия берега**
- 2566–2578 (13 стр.) **линия экватора: тёплый пунктир по миру, толщина ~1.5 px.**
- 2579–2622 (44 стр.) **виньетка по краям листа**
- 2623–2715 (93 стр.) **кисть**
- 2716–2758 (43 стр.) **служебное**
- 2759–2939 (181 стр.) **вода (гидросеть)** — `hydroUnion`:2767, `hydroUnion2`:2776, `smoothRoute`:2788, `hydroStroke`:2814

## worldgen.js — 2156 строк

- 1–256 (256 стр.) начало файла — `mulberry32`:91, `boxBlurF32`:107, `coastOffset`:144, `addCoastRoughness`:190
- 257–730 (474 стр.) **шум границ** — `plateWiggle`:285, `generate`:691
- 731–766 (36 стр.) **скопления и материки** — `planSizes`:753
- 767–920 (154 стр.) **1. плиты**
- 921–1105 (185 стр.) **1.5. размер скелета**
- 1106–1585 (480 стр.) **2. скелет суши**
- 1586–1589 (4 стр.) **3. поле суши**
- 1590–1774 (185 стр.) **2.5. шероховатость**
- 1775–1936 (162 стр.) **4. маска, высоты, реки**
- 1937–2156 (220 стр.) **5. реки и озёра** — `countRivers`:2145

## view.js — 1517 строк

- 1–472 (472 стр.) начало файла — `measureLabel`:28, `drawLabel`:49, `boneRange`:132
- 473–1517 (1045 стр.) **draw**

## city-preview.js — 1164 строк

- 1–1164 (1164 стр.) начало файла — `heightAt`:13, `sampleSite`:23, `growthAxis`:75, `connected`:91, `mainRoad`:114, `sample`:117, `shoreDistances`:153, `mixSeed`:172, `oldTownStreets`:182, `townEnvelope`:205, `generate`:222, `contours`:424, `geometry`:457, `frontageVertices`:465 … ещё 23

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

## chunkdoc.js — 650 строк

- 1–99 (99 стр.) начало файла — `pow2AtMost`:43
- 100–153 (54 стр.) **оформление**
- 154–215 (62 стр.) **чанки**
- 216–578 (363 стр.) **правка**
- 579–650 (72 стр.) **рендер**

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

## city-details.js — 393 строк

- 1–393 (393 стр.) начало файла — `frame`:17, `index`:18, `deck`:26, `bounds`:30, `intersects`:34, `crossing`:40, `pier`:148, `cityCharacter`:181, `placeObjects`:189, `place`:194, `valid`:263, `hitWaterwork`:270, `symbol`:279, `draw`:387

## city-workshop.js — 386 строк

- 1–386 (386 стр.) начало файла — `features`:10, `workshop`:15, `clearGesture`:24, `stopAnimation`:25, `open`:26, `sync`:31, `animate`:51, `observe`:74, `choose`:84, `accept`:88, `travel`:93, `legacy`:100, `legacySelected`:101, `changeTool`:104 … ещё 23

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

## city-editor.js — 295 строк

- 1–295 (295 стр.) начало файла — `bounds`:8, `hit`:17, `overlaps`:26, `turned`:52, `bind`:64, `controls`:71, `metrics`:86, `position`:90, `paint`:95, `mark`:107, `occupied`:127, `mode`:132, `selectAt`:148, `remove`:165 … ещё 2

## region.js — 279 строк

- 1–279 (279 стр.) начало файла — `bboxOf`:29, `pointInPoly`:51, `coverage`:74, `pieceOf`:138, `cut`:164, `eraseBySel`:172, `clearSource`:194, `paste`:215, `shiftRect`:240, `area`:250, `landArea`:258

## worlddoc.js — 246 строк

- 81–119 (39 стр.) **оформление**
- 120–191 (72 стр.) **чанки**
- 192–246 (55 стр.) **рендер**

## city-walls.js — 234 строк

- 1–234 (234 стр.) начало файла — `area`:6, `build`:14, `shift`:95, `openStreets`:102, `reserve`:133, `strip`:136, `valid`:156, `stoneTower`:166, `draw`:192

## worldsketch.js — 232 строк

- 1–232 (232 стр.) начало файла — `neighborBits`:9, `attachedRuns`:28, `maxShift`:42, `protectPassages`:49, `refine`:68, `suggestTectonics`:154, `build`:202

## prefs.js — 215 строк

- 1–215 (215 стр.) начало файла — `list`:127, `section`:131, `bridge`:136, `failure`:140, `messageOf`:144, `reset`:152, `resetAll`:167, `exportFile`:180, `importFile`:193

## city-network.js — 198 строк

- 1–198 (198 стр.) начало файла — `project`:10, `thin`:15, `extract`:37, `trace`:59, `segment`:116, `route`:130, `bridgeRing`:135, `rebuild`:141, `valid`:179

## i18n.js — 196 строк

- 1–196 (196 стр.) начало файла — `dictionaries`:29, `resolve`:34, `detect`:41, `ruIndex`:48, `pluralCategory`:58, `fill`:67, `ruText`:79, `t`:90, `plural`:109, `apply`:129, `setLang`:166

## forests.js — 175 строк

- 1–175 (175 стр.) начало файла — `contains`:12, `bounds`:20, `read`:28, `noise`:45, `generate`:52, `riverIndex`:77, `suitableFor`:110, `sprite`:130, `draw`:146

## worldtypes.js — 165 строк

- 1–165 (165 стр.) начало файла — `clamp`:89, `cleanName`:93, `cleanValues`:97, `totalContinents`:108, `idTaken`:116, `cleanList`:122, `snapshot`:142

## fonts.js — 164 строк

- 1–164 (164 стр.) начало файла — `byId`:51, `family`:58, `list`:64, `resolveId`:69, `prettify`:74, `register`:81, `refresh`:106, `preloadBundled`:137, `init`:147, `customCount`:157

## forest-editor.js — 152 строк

- 1–152 (152 стр.) начало файла — `reset`:8, `checkDoc`:12, `values`:13, `sync`:17, `update`:34, `cancel`:38, `addAsset`:39, `open`:46, `hit`:51, `point`:54, `down`:59, `move`:73, `up`:81, `apply`:87 … ещё 3

## tools.js — 135 строк

- 1–135 (135 стр.) начало файла — `num`:21, `int`:28, `bool`:32, `hexOrNull`:36, `brushOf`:59, `normalize`:75, `defaults`:125

## city-riverbank.js — 109 строк

- 1–109 (109 стр.) начало файла — `grow`:7

## controls.js — 70 строк

- 1–70 (70 стр.) начало файла — `num`:27, `normalize`:36, `zoomFactor`:49, `brushFactor`:57

## city-district.js — 67 строк

- 1–67 (67 стр.) начало файла — `hit`:5, `centre`:13, `records`:18, `housing`:22, `containsLot`:31, `fill`:38

## autosave.js — 47 строк

- 1–47 (47 стр.) начало файла — `shouldSave`:32

## ui.js — 44 строк

- 1–44 (44 стр.) начало файла — `normalize`:25

## world-preview-worker.js — 14 строк


## worldsketch-worker.js — 11 строк


## city-worker.js — 9 строк
