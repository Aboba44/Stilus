# Карта кода Stilus

> Сгенерировано `npm run code-map` (`scripts/code-map.js`); руками не править.
> Номера строк действительны на момент генерации — после крупных правок перегенерировать.

**Как пользоваться:** найти нужный раздел → `grep -n "имя" файл` → читать диапазон
через `offset`/`limit`. Файл целиком не читать: это десятки тысяч токенов.

| Файл | Строк | Символов | ≈токенов целиком |
|---|---|---|---|
| `app.js` | 16942 | 645623 | ~179340 |
| `hydro.js` | 3722 | 147203 | ~40890 |
| `mapdoc.js` | 3087 | 130697 | ~36305 |
| `worldgen.js` | 2226 | 96011 | ~26670 |
| `view.js` | 1613 | 59223 | ~16451 |
| `city-preview.js` | 1164 | 57328 | ~15924 |
| `climate.js` | 1103 | 41517 | ~11533 |
| `countries.js` | 913 | 30821 | ~8561 |
| `chunkdoc.js` | 650 | 24354 | ~6765 |
| `tectonics.js` | 575 | 23813 | ~6615 |
| `mountains.js` | 540 | 21070 | ~5853 |
| `city-details.js` | 393 | 19639 | ~5455 |
| `city-workshop.js` | 386 | 23168 | ~6436 |
| `hotkeys.js` | 386 | 14952 | ~4153 |
| `appearance.js` | 366 | 12043 | ~3345 |
| `assets.js` | 328 | 10250 | ~2847 |
| `coastsnap.js` | 324 | 11354 | ~3154 |
| `viewmodes.js` | 318 | 10564 | ~2934 |
| `city-editor.js` | 295 | 14822 | ~4117 |
| `region.js` | 279 | 9011 | ~2503 |
| `worlddoc.js` | 246 | 8970 | ~2492 |
| `city-walls.js` | 234 | 11383 | ~3162 |
| `worldsketch.js` | 233 | 9707 | ~2696 |
| `prefs.js` | 215 | 6850 | ~1903 |
| `city-network.js` | 198 | 9600 | ~2667 |
| `i18n.js` | 196 | 6714 | ~1865 |
| `volcanoes.js` | 177 | 8838 | ~2455 |
| `forests.js` | 175 | 10163 | ~2823 |
| `forest-editor.js` | 171 | 8440 | ~2344 |
| `worldtypes.js` | 165 | 5216 | ~1449 |
| `fonts.js` | 164 | 5556 | ~1543 |
| `tools.js` | 135 | 5100 | ~1417 |
| `draw-shapes.js` | 113 | 5784 | ~1607 |
| `city-riverbank.js` | 109 | 5642 | ~1567 |
| `controls.js` | 70 | 2247 | ~624 |
| `city-district.js` | 66 | 3126 | ~868 |
| `autosave.js` | 47 | 1801 | ~500 |
| `ui.js` | 44 | 1304 | ~362 |
| `world-preview-worker.js` | 14 | 405 | ~113 |
| `worldsketch-worker.js` | 11 | 295 | ~82 |
| `city-worker.js` | 9 | 317 | ~88 |

## app.js — 16942 строк

- 421–646 (226 стр.) **утилиты** — `setDirty`:423, `busy`:433, `setBusyText`:438, `idle`:442, `worldTypeLabel`:449, `updateWorldProgress`:456, `updateWorldProgressTime`:464, `showWorldProgress`:470, `hideWorldProgress`:484, `updateMeta`:491, `unionRect`:522, `requestFlush`:533, `flush`:539, `drawScene`:564
- 647–1169 (523 стр.) **карта** — `extractRect`:649, `restoreRect`:660, `leaveChunkProject`:672, `normalizeProjectRegions`:685, `saveProjectRegions`:704, `currentCamera`:710, `activeProjectRegion`:712, `rememberProjectRegionCamera`:714, `renderProjectRegions`:721, `addProjectRegion`:744, `enterProjectRegion`:753, `exitProjectRegion`:763, `newMap`:770, `commitStroke`:856 … ещё 3
- 1170–1432 (263 стр.) **генератор** — `generateWorld`:1177, `worldTectonics`:1245, `terrainSeed`:1251, `worldClimate`:1256, `lakeMinShareFrom`:1263, `worldLakeMinShare`:1268, `worldWidthKm`:1277, `buildWorldHydro`:1287, `buildWorldMountains`:1373, `syncMountainsToggle`:1408, `toggleMountains`:1419
- 1433–1886 (454 стр.) **климат** — `syncBiomeLock`:1438, `resetUnlockedBiomePaint`:1447, `rebuildClimateNow`:1457, `readClimateSliders`:1495, `updateBiomeTip`:1506, `syncClimatePanel`:1527, `openClimatePanel`:1567, `closeClimatePanel`:1604, `syncBiomeRestore`:1624, `finishBiomeStroke`:1633, `paintBiomeSegment`:1644, `fillBiomeArea`:1673, `syncBiomeChoices`:1693, `applyCustomBiome`:1730 … ещё 3
- 1887–2283 (397 стр.) **ручная вода** — `cloneHydro`:1894, `ensureHydro`:1899, `nextHydroId`:1917, `widthSpan`:1924, `updateHydroStats`:1933, `preserveHandHydro`:1973, `markHydroStale`:2015, `maskWaterFn`:2026, `pruneHydroToLand`:2043, `hydroFeature`:2064, `selectedWater`:2073, `hydroBounds`:2079, `distToSegmentSq`:2097, `pointInPolygon`:2108 … ещё 10
- 2284–2498 (215 стр.) **болото** — `startMarshDraw`:2287, `appendMarshPoint`:2301, `marshNearFirst`:2313, `finishMarshDraw`:2322, `cancelMarshDraw`:2361, `insertMarshNode`:2370, `deleteMarshNode`:2412, `setMarshDensity`:2446, `syncMarshPanel`:2475
- 2499–2715 (217 стр.) **страны** — `countryList`:2508, `cloneCountries`:2514, `selectedCountry`:2518, `countryById`:2524, `countryBoundsOf`:2530, `selectCountry`:2535, `countryHitAt`:2549, `countryNodeAt`:2575, `commitCountries`:2596, `countryBlockerParts`:2617, `countrySnapTolerance`:2633, `conformCountryParts`:2642, `clipCountryToNeighbors`:2665, `stitchCountryBorders`:2683
- 2716–2882 (167 стр.) **список стран, порядок старшинства и проверка границ** — `countryNameOf`:2718, `renderCountryList`:2724, `moveCountryOrder`:2787, `focusCountryOnMap`:2801, `countryIssueText`:2816, `renderCountryIssues`:2828, `focusCountryIssue`:2855, `checkCountryBorders`:2867, `clearCountryIssues`:2876
- 2883–3083 (201 стр.) **контур: клики или протяжка, замыкание у первой точки** — `startCountryDraw`:2885, `appendCountryPoint`:2899, `countryNearFirst`:2911, `finishCountryDraw`:2920, `cancelCountryDraw`:3013, `insertCountryNode`:3023, `deleteCountryNode`:3062
- 3084–3488 (405 стр.) **перетаскивание: страна целиком или один узел** — `beginCountryDrag`:3086, `moveCountryDrag`:3106, `endCountryDrag`:3157, `setCountryName`:3183, `setCountryStyle`:3197, `setCountryBrush`:3233, `snapCountryToCoast`:3246, `deleteCountry`:3268, `syncCountryPanel`:3287, `countryEditState`:3346, `syncProvincePanel`:3363, `bindCountryPanel`:3378, `waterMouthAt`:3483
- 3489–3720 (232 стр.) **рельеф для редактора** — `ensureTerrain`:3491, `waterKindAt`:3517, `nearestRiverHit`:3542, `waterParentField`:3578, `extendWaterDownhill`:3608
- 3721–4448 (728 стр.) **проверка физики и правка** — `segmentsCross`:3723, `computeWaterIssues`:3733, `refreshWaterIssues`:3798, `insertWaterNode`:3802, `deleteWaterNode`:3848, `splitWater`:3884, `reverseWater`:3928, `finishWaterDraw`:3949, `beginWaterDrag`:3990, `moveWaterDrag`:4057, `endWaterDrag`:4118, `commitHydro`:4137, `deleteWater`:4165, `renameWater`:4186 … ещё 9
- 4449–4614 (166 стр.) **кисть** — `worldFromEvent`:4451, `rulerDistanceKm`:4456, `cityHelp`:4461, `syncCityWallMaterial`:4470, `clearCityPreview`:4476, `previewCity`:4487, `refreshCityHouses`:4535, `placeCity`:4545, `applyCityChange`:4555, `commitCityChange`:4566, `formatDistance`:4576, `rulerViewState`:4582, `trackPointer`:4588, `activeBrush`:4596 … ещё 1
- 4615–4802 (188 стр.) **кисть высоты** — `heightAmount`:4622, `fillHeightArea`:4629, `startHeightStroke`:4641, `heightStrokeTo`:4652, `commitHeightStroke`:4696, `recalcClimateFromHeights`:4728, `syncHeightPanel`:4757, `startPaint`:4772, `paintTo`:4786
- 4803–5336 (534 стр.) **лассо** — `areaTool`:4805, `canChooseDrawMethod`:4810, `paintWithArea`:4816, `canPickDrawingSample`:4820, `pickDrawingSample`:4824, `setDrawMethodOpen`:4854, `syncDrawMethod`:4863, `setDrawMethod`:4899, `cancelAreaDraw`:4920, `startAreaDraw`:4926, `appendAreaPoint`:4937, `finishAreaDraw`:4959, `regionPercent`:5034, `syncRegionPanel`:5041 … ещё 11
- 5337–6117 (781 стр.) **события** — `onPointerDown`:5339, `onPointerMove`:5770, `onPointerUp`:5942, `onWheel`:6087, `wheelBrush`:6111
- 6118–6348 (231 стр.) **штампы** — `snapshotStamps`:6122, `commitStamps`:6127, `stampDims`:6137, `stampIndexAt`:6145, `selectedStamp`:6167, `isSelected`:6172, `selectedStamps`:6176, `pruneSelection`:6183, `stampBounds`:6190, `stampsInRect`:6213, `addStamp`:6222, `editSelected`:6254, `selectionCenter`:6267, `transformSelected`:6278 … ещё 3
- 6349–6799 (451 стр.) **слои и надписи** — `normalizeMapLayers`:6353, `layerName`:6381, `resetMapLayers`:6388, `nextLayerIdFromLayers`:6393, `layerById`:6402, `layerOf`:6407, `activeMapLayer`:6411, `layerForNewObject`:6418, `labelMeasure`:6425, `measureLabelDim`:6430, `normalizeBones`:6434, `boneRange`:6443, `labelFrameDims`:6453, `labelBounds`:6468 … ещё 19
- 6800–7799 (1000 стр.) **символы** — `cityAssetRels`:6817, `mapAssetRels`:6821, `volcanoAssetRels`:6825, `forestAssetRels`:6829, `pinMapAssets`:6833, `loadCityImage`:6839, `cityAssetImage`:6861, `chooseCitySymbol`:6869, `scheduleAssetReload`:6876, `ensureAssetCaches`:6885, `assetByRel`:6902, `topGroup`:6908, `packNameOf`:6913, `isHiddenAsset`:6921 … ещё 45
- 7800–8174 (375 стр.) **метаданные и меню** — `loadAssetInfo`:7804, `setAssetSort`:7823, `currentGroupPath`:7831, `afterImport`:7837, `importAssetsDialog`:7851, `importAssetPaths`:7860, `bindAssetExtras`:7866, `closeAssetMenu`:7946, `menuButton`:7952, `openAssetMenu`:7964, `toggleHiddenAsset`:7992, `normalizeAssetSize`:8002, `askText`:8013, `promptAssetSize`:8066 … ещё 5
- 8175–8287 (113 стр.) **оформление** — `paletteColor`:8182, `queueAppearance`:8229, `setMapPalette`:8246, `setMapColor`:8259, `applyMapPreset`:8269, `setMapShore`:8273, `applyMapStyle`:8281
- 8288–8356 (69 стр.) **текстуры карты** — `loadImage`:8290, `normalizeTextureImage`:8303, `makeTextureEntry`:8336, `applyTexturesToDoc`:8350
- 8357–8545 (189 стр.) **личная библиотека текстур** — `loadTextureLibrary`:8359, `saveTextureToLibrary`:8372, `libraryItemById`:8391, `applyLibraryTexture`:8395, `deleteLibraryTexture`:8429, `chooseLibraryTexture`:8444, `renderTextureLibrary`:8463
- 8546–8668 (123 стр.) **последнее оформление карты** — `lastAppearancePayload`:8548, `scheduleLastAppearanceSave`:8567, `saveLastAppearanceNow`:8576, `loadLastAppearance`:8587, `chooseMapTexture`:8634, `clearMapTexture`:8660
- 8669–8848 (180 стр.) **тема интерфейса** — `updateViewTheme`:8671, `applyUiThemeToApp`:8683, `setUiColor`:8689, `applyUiPreset`:8701, `scheduleThemeSave`:8713, `saveThemeNow`:8721, `loadTheme`:8731, `chooseUiTexture`:8744, `clearUiTexture`:8770, `resetMapAppearance`:8782, `resetUiAppearance`:8819, `applyLoadedAppearance`:8828
- 8849–9317 (469 стр.) **разметка ателье** — `fillSection`:8851, `makeColorRow`:8872, `makeRange`:8900, `makeSelect`:8933, `makeTextureCard`:8954, `buildMapPresets`:8994, `buildMapPreview`:9024, `buildMapColors`:9048, `buildMapTextures`:9117, `buildAtmosphere`:9165, `buildUiPresets`:9205, `buildUiColors`:9235, `buildUiTexture`:9247, `buildCustomizer`:9306
- 9318–9414 (97 стр.) **синхронизация UI** — `syncMapStyleControls`:9320, `syncTextureCards`:9340, `syncMapControls`:9352, `syncUiControls`:9376, `syncCustomizer`:9408
- 9415–9509 (95 стр.) **превью** — `schedulePreview`:9417, `renderMapPreview`:9423, `renderMapPreviewInner`:9434, `switchCustomizeTab`:9469, `openCustomize`:9486, `closeCustomize`:9503
- 9510–9519 (10 стр.) **настройки** — `hotkeyStatus`:9516
- 9520–9549 (30 стр.) **сброс и перенос настроек** — `renderPrefsList`:9531
- 9550–9650 (101 стр.) **мышь и жесты** — `saveControls`:9570, `renderControlsSettings`:9581, `loadControls`:9638
- 9651–9784 (134 стр.) **режим интерфейса и масштаб** — `uiApi`:9660, `saveUi`:9664, `applyUiMode`:9674, `applyUiScale`:9684, `setUiMode`:9694, `setUiScale`:9705, `renderUiSettings`:9717, `loadUi`:9770
- 9785–10497 (713 стр.) **память инструментов** — `toolsSnapshot`:9792, `toolsSignatureOf`:9815, `applyTools`:9819, `syncToolControls`:9838, `loadTools`:9896, `scheduleToolsSave`:9911, `saveToolsNow`:9917, `maybeSaveTools`:9930, `bindToolsMemory`:9938, `reloadPref`:9951, `reloadViewPrefs`:9999, `reloadNewMapPrefs`:10033, `reloadThemePrefs`:10047, `reloadAppearancePrefs`:10062 … ещё 19
- 10498–10709 (212 стр.) **видимость** — `stampCategory`:10508, `visibilityGroupCounts`:10513, `renderVisibilityList`:10522, `applyBaseVisibility`:10593, `applySymbolVisibility`:10600, `syncHeightLegend`:10609, `toggleVisibilityItem`:10638, `showAllVisibility`:10663, `resetVisibility`:10686
- 10710–10885 (176 стр.) **вид карты** — `viewModeLabel`:10718, `renderModeSelect`:10732, `applyViewMode`:10755, `markViewCustom`:10782, `mapViewPayload`:10797, `saveMapViewSoon`:10815, `saveMapViewNow`:10824, `loadMapView`:10836, `bindModeSelect`:10867
- 10886–11199 (314 стр.) **свои пресеты вида** — `currentViewMountains`:10892, `presetNameDefault`:10899, `presetHint`:10908, `nextPresetId`:10915, `renderPresetList`:10925, `openPresetDialog`:10970, `closePresetDialog`:10999, `createPreset`:11009, `renamePreset`:11045, `askUpdatePreset`:11069, `clearPresetConfirm`:11080, `updatePreset`:11088, `deletePreset`:11108, `bindPresetDialog`:11124 … ещё 4
- 11200–11291 (92 стр.) **выход из программы** — `messageLooksDangerous`:11208, `showNextMessage`:11212, `closeMessageDialog`:11229, `appMessage`:11238, `appAlert`:11245, `appConfirm`:11249, `openExitPrompt`:11260, `closeExitPrompt`:11273, `answerExit`:11279
- 11292–11422 (131 стр.) **кнопки окна в шапке** — `setWindowMaximized`:11294, `updateHint`:11339
- 11423–11675 (253 стр.) **инструменты и режимы** — `syncPanelModes`:11464, `positionToolsDrawer`:11484, `resizePanels`:11497, `setToolsOpen`:11503, `setWaterFlyout`:11523, `setLandFlyout`:11533, `setStampFlyout`:11543, `setUtilityFlyout`:11548, `closeOtherToolFlyouts`:11554, `toggleToolGroup`:11562, `setToolbarFlyout`:11577, `setTool`:11583, `updateZoomLabel`:11666, `zoomBy`:11670
- 11676–12378 (703 стр.) **файлы** — `terrainCoarsePayload`:11682, `buildMapPayload`:11695, `errText`:11781, `saveMap`:11788, `saveChunkProject`:11827, `saveAsChunkProject`:11853, `chunkWizardPreset`:11877, `chunkWorldDimensions`:11881, `chunkParamValues`:11888, `syncChunkParamLabels`:11894, `invalidateChunkPreview`:11909, `updateChunkWizard`:11919, `openChunkWizard`:11945, `closeChunkWizard`:11968 … ещё 19
- 12379–12431 (53 стр.) **автосохранение** — `markActivity`:12386, `runAutosave`:12390, `startAutosave`:12423
- 12432–12491 (60 стр.) **восстановление работы** — `openRecoveryPrompt`:12434, `closeRecoveryPrompt`:12447, `checkRecovery`:12453, `answerRecovery`:12464
- 12492–13095 (604 стр.) **сообщения о сбое** — `showAppError`:12494, `installErrorHandlers`:12505, `openMapData`:12525, `openMap`:12881, `openMapFromShell`:12891, `exportChunkPng`:12902, `exportPng`:12987
- 13096–13180 (85 стр.) **старт-экран математика листа** — `fitSheet`:13105, `sheetFromArea`:13128, `matchAspect`:13133, `matchStep`:13142, `ratioLabel`:13157, `mpLabel`:13172, `estimateSeconds`:13177
- 13181–13733 (553 стр.) **построение и синхронизация стартового экрана** — `makeChip`:13183, `renderStartScreen`:13191, `arrangeStartAdvanced`:13248, `applyAspect`:13281, `applyStep`:13293, `applyType`:13304, `resetStartWorld`:13322, `onSheetInput`:13332, `commitSheet`:13364, `swapSheet`:13378, `syncSheetChips`:13388, `syncSheetPreview`:13402, `scheduleStartPreview`:13423, `buildStartPreview`:13438 … ещё 15
- 13734–13791 (58 стр.) **память настроек новой карты (%APPDATA%\Stilus\settings.json)** — `saveNewMapOptions`:13736, `loadNewMapOptions`:13752
- 13792–13900 (109 стр.) **инициализация свои типы мира** — `selectedWorldSilhouette`:13802, `renderUserTypes`:13806, `saveWorldTypes`:13836, `loadWorldTypes`:13847, `applyUserWorldType`:13861, `saveCurrentWorldType`:13869, `deleteUserWorldType`:13893
- 13901–14321 (421 стр.) **инициализация панели «Надписи» и «Слои»** — `populateFontOptions`:13908, `renderUserFonts`:13934, `addUserFonts`:13959, `removeUserFont`:13997, `syncLabelPanel`:14016, `renderLayerPanel`:14072, `setActiveLayer`:14164, `renameLayer`:14171, `addLayer`:14214, `moveLayer`:14233, `deleteLayer`:14247, `moveSelectionToLayer`:14291
- 14322–15542 (1221 стр.) **обработчики интерфейса** — `bind`:14326, `bindProjectRegions`:14365, `bindToolbar`:14371, `bindBrushes`:14500, `bindPlateEditor`:14617, `bindLabelPanel`:14707, `bindLayerPanel`:14832, `bindAssetPanel`:14857, `bindStartScreen`:14884, `bindDialogs`:14927, `bindCanvasInput`:14945, `bindHotkeys`:14971, `bindShellEvents`:15383, `setBrushSize`:15410 … ещё 4
- 15543–16942 (1400 стр.) **плиты** — `plateSpeed`:15547, `plateAngleDeg`:15551, `syncPlatePanel`:15555, `selectPlate`:15613, `openPlateEditor`:15624, `geologyOverlay`:15668, `pickGeologicPoint`:15688, `inspectGeology`:15707, `closeGeoForm`:15715, `geologyLandAt`:15723, `resetGeoInteraction`:15729, `openGeoForm`:15735, `commitGeoEvents`:15758, `geoButton`:15767 … ещё 22

## hydro.js — 3722 строк

- 36–79 (44 стр.) **шум** — `hash2`:40, `vnoise`:48, `fbm`:62, `ridged`:76
- 80–128 (49 стр.) **куча** — `Heap`:82
- 129–290 (162 стр.) **решётка** — `pickCell`:137, `sampleLand`:141, `distanceToSea`:154, `boxBlur`:183, `buildElevation`:217, `tectonicsField`:271
- 291–356 (66 стр.) **заполнение впадин** — `priorityFlood`:298
- 357–801 (445 стр.) **сток** — `steepest`:368, `fillTinyGridWater`:414, `carvePond`:473, `waterBodies`:490, `joinRasterLakes`:550, `join`:558, `lakeOutlets`:628, `terminal`:632, `flowNetwork`:693, `accumulate`:714
- 802–853 (52 стр.) **озёра** — `findDepressions`:804
- 854–1071 (218 стр.) **полигон по изолинии** — `sampleElev`:856, `lakePolygon`:874
- 1072–1372 (301 стр.) **геометрия** — `smoothOpen`:1074, `smoothClosed`:1091, `wobbleClosed`:1115, `simplifyIdx`:1135, `simplify`:1170, `bendInto`:1180, `riverSegmentsClash`:1196, `distSeg2`:1217, `riverShorePoint`:1224, `riverSegmentIndex`:1241, `visit`:1245, `shapeReach`:1293
- 1373–1609 (237 стр.) **болота** — `polygonArea`:1376, `simplifyClosed`:1388, `componentContour`:1421, `pullToLand`:1490, `suitable`:1493, `buildMarshes`:1558
- 1610–1673 (64 стр.) **диапазон высот суши**
- 1674–1715 (42 стр.) **порог: целимся в долю СУШИ, а не кандидатов. Иначе узкая полоса у**
- 1716–1783 (68 стр.) **связные компоненты (4-соседство), порядок обхода — по индексу**
- 1784–1873 (90 стр.) **сборка** — `addDeltaArms`:1806
- 1874–2693 (820 стр.) **узлы и правила** — `nearestOnRiver`:1880, `arcPointAt`:1905, `brushInterval`:1930, `circle`:1940, `riverWidthAt`:1971, `riverPaintBounds`:1978, `eraseRivers`:1985, `fragmentAt`:2088, `arcFractionAt`:2122, `buildNodes`:2143, `buildGrid`:2151, `dedupeRiver`:2233, `riverBounds`:2249, `rectsOverlap`:2261 … ещё 7
- 2694–2741 (48 стр.) **вес стока: осадки.**
- 2742–2785 (44 стр.) **пересыхание русла.**
- 2786–2976 (191 стр.) **порог «это уже река»: абсолютная площадь водосбора, а не доля суши.** — `waterNeighborOf`:2863, `shorePoint`:2884, `trace`:2910
- 2977–3577 (601 стр.) **склейка участков в речные системы.** — `placePart`:3084, `reachProfile`:3134, `makeFeature`:3153, `terrain`:3377, `cleanTinyWater`:3432, `pushRun`:3440, `scan`:3448, `flood`:3453, `carveMask`:3497, `buildClimate`:3548
- 3578–3652 (75 стр.) **суша и вода** — `keepOnLand`:3593, `hasSubmerged`:3602, `pruneSubmerged`:3622
- 3653–3722 (70 стр.) **файл** — `toJSON`:3655, `fromJSON`:3683

## mapdoc.js — 3087 строк

- 16–53 (38 стр.) **оттенки биомов**
- 54–99 (46 стр.) **гипсометрическая шкала** — `heightRampColor`:85
- 100–174 (75 стр.) **шум** — `hash2`:102, `smoothStep01`:109, `noise2`:113, `fbm2`:127, `sampleTexture`:135, `blendChannel`:165
- 175–205 (31 стр.) **преобразование** — `dt1d`:181
- 206–272 (67 стр.) **палитры** — `hexToRgb`:215, `mixRgb`:222, `shade`:226, `blurRgb`:231, `expandGridRect`:264
- 273–1198 (926 стр.) **MapDoc**
- 1199–1378 (180 стр.) **рендер**
- 1379–2158 (780 стр.) **вода**
- 2159–2212 (54 стр.) **рябь воды**
- 2213–2236 (24 стр.) **рваный край: пиксель за контуром листа просто прозрачен**
- 2237–2308 (72 стр.) **вода: море, озёра, реки — одна вода, потому что озеро в маске**
- 2309–2419 (111 стр.) **море по климату: бирюза в тепле, свинец в холоде, лёд у полюсов**
- 2420–2447 (28 стр.) **солёное озеро: молочный оттенок по клеткам гидросети.**
- 2448–2522 (75 стр.) **суша**
- 2523–2549 (27 стр.) **горизонтали: линии по высоте, тонкие, в экранных пикселях.**
- 2550–2611 (62 стр.) **отмывка рельефа: склоны светлее или темнее по освещённости.**
- 2612–2625 (14 стр.) **течения: стрелки поверх воды, под болотом и реками**
- 2626–2639 (14 стр.) **болото: поверх суши, под реками и линией берега**
- 2640–2661 (22 стр.) **горы: поверх суши и болота, под реками**
- 2662–2677 (16 стр.) **страны: поверх гор и болота, под реками**
- 2678–2703 (26 стр.) **вода: реки и озёра поверх суши, под линией берега**
- 2704–2713 (10 стр.) **линия берега**
- 2714–2726 (13 стр.) **линия экватора: тёплый пунктир по миру, толщина ~1.5 px.**
- 2727–2770 (44 стр.) **виньетка по краям листа**
- 2771–2863 (93 стр.) **кисть**
- 2864–2906 (43 стр.) **служебное**
- 2907–3087 (181 стр.) **вода (гидросеть)** — `hydroUnion`:2915, `hydroUnion2`:2924, `smoothRoute`:2936, `hydroStroke`:2962

## worldgen.js — 2226 строк

- 1–256 (256 стр.) начало файла — `mulberry32`:91, `boxBlurF32`:107, `coastOffset`:144, `addCoastRoughness`:190
- 257–764 (508 стр.) **шум границ** — `plateWiggle`:285, `generate`:724
- 765–800 (36 стр.) **скопления и материки** — `planSizes`:787
- 801–955 (155 стр.) **1. плиты**
- 956–1140 (185 стр.) **1.5. размер скелета**
- 1141–1657 (517 стр.) **2. скелет суши**
- 1658–1661 (4 стр.) **3. поле суши**
- 1662–1846 (185 стр.) **2.5. шероховатость**
- 1847–2008 (162 стр.) **4. маска, высоты, реки**
- 2009–2226 (218 стр.) **5. реки и озёра** — `countRivers`:2215

## view.js — 1613 строк

- 1–472 (472 стр.) начало файла — `measureLabel`:28, `drawLabel`:49, `boneRange`:132
- 473–1613 (1141 стр.) **draw**

## city-preview.js — 1164 строк

- 1–1164 (1164 стр.) начало файла — `heightAt`:13, `sampleSite`:23, `growthAxis`:75, `connected`:91, `mainRoad`:114, `sample`:117, `shoreDistances`:153, `mixSeed`:172, `oldTownStreets`:182, `townEnvelope`:205, `generate`:222, `contours`:424, `geometry`:457, `frontageVertices`:465 … ещё 23

## climate.js — 1103 строк

- 106–721 (616 стр.) **модель v2 (новые карты). Старые карты без `params.climate.v` считаются** — `hash2`:154, `valueNoise`:160, `now`:174, `majorityBiome`:183, `latitudeAt`:228, `zonalWind`:239, `altitudeOf`:252, `smoothLand`:271, `capacityAt`:307, `subsidenceAt`:314, `storminessAt`:320, `seaTempAt`:326, `meridionalWind`:337, `waterAt`:348 … ещё 10
- 722–740 (19 стр.) **температура и высота**
- 741–751 (11 стр.) **течения и температура воды**
- 752–830 (79 стр.) **влага.**
- 831–856 (26 стр.) **биомы**
- 857–1103 (247 стр.) **статистика по поясам: тесты и документация читают одни числа.** — `estimate`:921, `latitudeAtY`:950, `altitudesFrom`:965, `altitudesFromRect`:1002

## countries.js — 913 строк

- 1–183 (183 стр.) начало файла — `num`:31, `cleanPart`:37, `normalize`:57, `fitsProvince`:100, `nextId`:112, `partsOf`:118, `bounds`:122, `partContains`:138, `pointIn`:151, `segDistSq`:156, `distanceToBorderSq`:170
- 184–422 (239 стр.) **общая граница** — `cross2`:201, `signedArea`:205, `segCross`:214, `splitEdges`:233, `loopKey`:257, `chainSegments`:262, `subtractPart`:323, `subtract`:379, `partBounds`:409
- 423–542 (120 стр.) **прилипание к соседу** — `closestOnSegment`:426, `snapParts`:452
- 543–690 (148 стр.) **проверка** — `properCross`:546, `buildEdges`:554, `edgesCross`:572, `entryCenter`:577, `findIssues`:601
- 691–759 (69 стр.) **упрощение** — `simplifyClosed`:703
- 760–866 (107 стр.) **штрих** — `hash2`:770, `smoothNoise`:778, `wobbleClosed`:792, `dashRuns`:827
- 867–913 (47 стр.) **файл** — `toJSON`:869, `fromJSON`:887

## chunkdoc.js — 650 строк

- 1–99 (99 стр.) начало файла — `pow2AtMost`:43
- 100–153 (54 стр.) **оформление**
- 154–215 (62 стр.) **чанки**
- 216–578 (363 стр.) **правка**
- 579–650 (72 стр.) **рендер**

## tectonics.js — 575 строк

- 33–72 (40 стр.) **шум** — `hash2`:37, `vnoise`:45, `fbm`:59
- 73–265 (193 стр.) **геометрия** — `pointInPoly`:75, `plateOf`:87, `hostPlate`:100, `distToSeg`:117, `build`:131, `stampRift`:241
- 266–363 (98 стр.) **границы плит**
- 364–575 (212 стр.) **горячие точки: короткие цепочки по движению плиты.** — `now`:434, `hotspotLayout`:440, `savedTrack`:444, `geology`:449, `pickGeology`:546

## mountains.js — 540 строк

- 36–45 (10 стр.) **шум** — `hash2`:38
- 46–84 (39 стр.) **расстояние** — `distanceToSea`:49
- 85–321 (237 стр.) **геометрия** — `simplify`:87, `smooth`:121, `polylineLength`:138, `build`:151
- 322–464 (143 стр.) **рельефные горы: высокие места вне поясов** — `now`:461
- 465–540 (76 стр.) **файл** — `toJSON`:467, `fromJSON`:479, `shadePeak`:493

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

## worldsketch.js — 233 строк

- 1–233 (233 стр.) начало файла — `neighborBits`:9, `attachedRuns`:28, `maxShift`:42, `protectPassages`:49, `refine`:68, `suggestTectonics`:154, `build`:202

## prefs.js — 215 строк

- 1–215 (215 стр.) начало файла — `list`:127, `section`:131, `bridge`:136, `failure`:140, `messageOf`:144, `reset`:152, `resetAll`:167, `exportFile`:180, `importFile`:193

## city-network.js — 198 строк

- 1–198 (198 стр.) начало файла — `project`:10, `thin`:15, `extract`:37, `trace`:59, `segment`:116, `route`:130, `bridgeRing`:135, `rebuild`:141, `valid`:179

## i18n.js — 196 строк

- 1–196 (196 стр.) начало файла — `dictionaries`:29, `resolve`:34, `detect`:41, `ruIndex`:48, `pluralCategory`:58, `fill`:67, `ruText`:79, `t`:90, `plural`:109, `apply`:129, `setLang`:166

## volcanoes.js — 177 строк

- 1–177 (177 стр.) начало файла — `landAt`:10, `centers`:15, `spriteFor`:35, `tile`:51, `paint`:54, `ink`:68

## forests.js — 175 строк

- 1–175 (175 стр.) начало файла — `contains`:12, `bounds`:20, `read`:28, `noise`:45, `generate`:52, `riverIndex`:77, `suitableFor`:110, `sprite`:130, `draw`:146

## forest-editor.js — 171 строк

- 1–171 (171 стр.) начало файла — `reset`:8, `checkDoc`:12, `values`:13, `sync`:17, `update`:35, `cancel`:39, `addAsset`:40, `open`:47, `hit`:52, `point`:55, `down`:60, `beginShape`:74, `finishShape`:86, `move`:92 … ещё 5

## worldtypes.js — 165 строк

- 1–165 (165 стр.) начало файла — `clamp`:89, `cleanName`:93, `cleanValues`:97, `totalContinents`:108, `idTaken`:116, `cleanList`:122, `snapshot`:142

## fonts.js — 164 строк

- 1–164 (164 стр.) начало файла — `byId`:51, `family`:58, `list`:64, `resolveId`:69, `prettify`:74, `register`:81, `refresh`:106, `preloadBundled`:137, `init`:147, `customCount`:157

## tools.js — 135 строк

- 1–135 (135 стр.) начало файла — `num`:21, `int`:28, `bool`:32, `hexOrNull`:36, `brushOf`:59, `normalize`:75, `defaults`:125

## draw-shapes.js — 113 строк

- 1–113 (113 стр.) начало файла — `trace`:9, `joinHole`:34, `stroke`:49, `boundaries`:106

## city-riverbank.js — 109 строк

- 1–109 (109 стр.) начало файла — `grow`:7

## controls.js — 70 строк

- 1–70 (70 стр.) начало файла — `num`:27, `normalize`:36, `zoomFactor`:49, `brushFactor`:57

## city-district.js — 66 строк

- 1–66 (66 стр.) начало файла — `hit`:5, `centre`:13, `records`:18, `housing`:22, `containsLot`:31, `fill`:38

## autosave.js — 47 строк

- 1–47 (47 стр.) начало файла — `shouldSave`:32

## ui.js — 44 строк

- 1–44 (44 стр.) начало файла — `normalize`:25

## world-preview-worker.js — 14 строк


## worldsketch-worker.js — 11 строк


## city-worker.js — 9 строк
