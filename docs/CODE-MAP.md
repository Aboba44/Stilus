# Карта кода Stilus

> Сгенерировано `npm run code-map` (`scripts/code-map.js`); руками не править.
> Номера строк действительны на момент генерации — после крупных правок перегенерировать.

**Как пользоваться:** найти нужный раздел → `grep -n "имя" файл` → читать диапазон
через `offset`/`limit`. Файл целиком не читать: это десятки тысяч токенов.

| Файл | Строк | Символов | ≈токенов целиком |
|---|---|---|---|
| `app.js` | 17269 | 680083 | ~188912 |
| `hydro.js` | 3783 | 150435 | ~41788 |
| `mapdoc.js` | 3132 | 136721 | ~37978 |
| `worldgen.js` | 2226 | 96011 | ~26670 |
| `view.js` | 1665 | 63683 | ~17690 |
| `climate.js` | 1626 | 66206 | ~18391 |
| `city-preview.js` | 1164 | 57328 | ~15924 |
| `countries.js` | 913 | 30821 | ~8561 |
| `chunkdoc.js` | 651 | 24384 | ~6773 |
| `tectonics.js` | 575 | 23813 | ~6615 |
| `mountains.js` | 540 | 21070 | ~5853 |
| `city-details.js` | 393 | 19639 | ~5455 |
| `city-workshop.js` | 386 | 23168 | ~6436 |
| `hotkeys.js` | 386 | 14964 | ~4157 |
| `appearance.js` | 366 | 12043 | ~3345 |
| `season-view.js` | 355 | 18622 | ~5173 |
| `assets.js` | 328 | 10250 | ~2847 |
| `coastsnap.js` | 324 | 11354 | ~3154 |
| `viewmodes.js` | 318 | 10595 | ~2943 |
| `city-editor.js` | 295 | 14822 | ~4117 |
| `region.js` | 279 | 9011 | ~2503 |
| `ocean-flow.js` | 273 | 12046 | ~3346 |
| `ocean-atlas.js` | 256 | 12367 | ~3435 |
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

## app.js — 17269 строк

- 423–653 (231 стр.) **утилиты** — `setDirty`:425, `busy`:435, `setBusyText`:440, `idle`:444, `worldTypeLabel`:451, `updateWorldProgress`:458, `updateWorldProgressTime`:466, `showWorldProgress`:472, `hideWorldProgress`:486, `updateMeta`:493, `unionRect`:524, `requestFlush`:535, `flush`:541, `drawScene`:566
- 654–1188 (535 стр.) **карта** — `extractRect`:656, `restoreRect`:667, `leaveChunkProject`:679, `normalizeProjectRegions`:692, `saveProjectRegions`:711, `currentCamera`:717, `activeProjectRegion`:719, `rememberProjectRegionCamera`:721, `renderProjectRegions`:728, `addProjectRegion`:751, `enterProjectRegion`:760, `exitProjectRegion`:770, `newMap`:777, `commitStroke`:871 … ещё 3
- 1189–1455 (267 стр.) **генератор** — `generateWorld`:1196, `worldTectonics`:1264, `terrainSeed`:1270, `worldClimate`:1275, `climateSeed`:1281, `lakeMinShareFrom`:1286, `worldLakeMinShare`:1291, `worldWidthKm`:1300, `buildWorldHydro`:1310, `buildWorldMountains`:1396, `syncMountainsToggle`:1431, `toggleMountains`:1442
- 1456–2130 (675 стр.) **климат** — `syncBiomeLock`:1461, `resetUnlockedBiomePaint`:1470, `rebuildClimateNow`:1480, `readClimateSliders`:1519, `climateSnapshot`:1535, `beginClimateEdit`:1552, `finishClimateEdit`:1558, `restoreClimateSnapshot`:1571, `applyClimateSliders`:1594, `updateBiomeTip`:1603, `syncClimatePanel`:1637, `climateSectionName`:1687, `openClimatePanel`:1691, `closeClimatePanel`:1729 … ещё 12
- 2131–2529 (399 стр.) **ручная вода** — `cloneHydro`:2138, `ensureHydro`:2143, `nextHydroId`:2161, `widthSpan`:2168, `updateHydroStats`:2177, `preserveHandHydro`:2217, `markHydroStale`:2259, `maskWaterFn`:2272, `pruneHydroToLand`:2289, `hydroFeature`:2310, `selectedWater`:2319, `hydroBounds`:2325, `distToSegmentSq`:2343, `pointInPolygon`:2354 … ещё 10
- 2530–2744 (215 стр.) **болото** — `startMarshDraw`:2533, `appendMarshPoint`:2547, `marshNearFirst`:2559, `finishMarshDraw`:2568, `cancelMarshDraw`:2607, `insertMarshNode`:2616, `deleteMarshNode`:2658, `setMarshDensity`:2692, `syncMarshPanel`:2721
- 2745–2961 (217 стр.) **страны** — `countryList`:2754, `cloneCountries`:2760, `selectedCountry`:2764, `countryById`:2770, `countryBoundsOf`:2776, `selectCountry`:2781, `countryHitAt`:2795, `countryNodeAt`:2821, `commitCountries`:2842, `countryBlockerParts`:2863, `countrySnapTolerance`:2879, `conformCountryParts`:2888, `clipCountryToNeighbors`:2911, `stitchCountryBorders`:2929
- 2962–3128 (167 стр.) **список стран, порядок старшинства и проверка границ** — `countryNameOf`:2964, `renderCountryList`:2970, `moveCountryOrder`:3033, `focusCountryOnMap`:3047, `countryIssueText`:3062, `renderCountryIssues`:3074, `focusCountryIssue`:3101, `checkCountryBorders`:3113, `clearCountryIssues`:3122
- 3129–3329 (201 стр.) **контур: клики или протяжка, замыкание у первой точки** — `startCountryDraw`:3131, `appendCountryPoint`:3145, `countryNearFirst`:3157, `finishCountryDraw`:3166, `cancelCountryDraw`:3259, `insertCountryNode`:3269, `deleteCountryNode`:3308
- 3330–3734 (405 стр.) **перетаскивание: страна целиком или один узел** — `beginCountryDrag`:3332, `moveCountryDrag`:3352, `endCountryDrag`:3403, `setCountryName`:3429, `setCountryStyle`:3443, `setCountryBrush`:3479, `snapCountryToCoast`:3492, `deleteCountry`:3514, `syncCountryPanel`:3533, `countryEditState`:3592, `syncProvincePanel`:3609, `bindCountryPanel`:3624, `waterMouthAt`:3729
- 3735–3966 (232 стр.) **рельеф для редактора** — `ensureTerrain`:3737, `waterKindAt`:3763, `nearestRiverHit`:3788, `waterParentField`:3824, `extendWaterDownhill`:3854
- 3967–4694 (728 стр.) **проверка физики и правка** — `segmentsCross`:3969, `computeWaterIssues`:3979, `refreshWaterIssues`:4044, `insertWaterNode`:4048, `deleteWaterNode`:4094, `splitWater`:4130, `reverseWater`:4174, `finishWaterDraw`:4195, `beginWaterDrag`:4236, `moveWaterDrag`:4303, `endWaterDrag`:4364, `commitHydro`:4383, `deleteWater`:4411, `renameWater`:4432 … ещё 9
- 4695–4860 (166 стр.) **кисть** — `worldFromEvent`:4697, `rulerDistanceKm`:4702, `cityHelp`:4707, `syncCityWallMaterial`:4716, `clearCityPreview`:4722, `previewCity`:4733, `refreshCityHouses`:4781, `placeCity`:4791, `applyCityChange`:4801, `commitCityChange`:4812, `formatDistance`:4822, `rulerViewState`:4828, `trackPointer`:4834, `activeBrush`:4842 … ещё 1
- 4861–5050 (190 стр.) **кисть высоты** — `heightAmount`:4868, `fillHeightArea`:4875, `startHeightStroke`:4887, `heightStrokeTo`:4898, `commitHeightStroke`:4942, `recalcClimateFromHeights`:4974, `syncHeightPanel`:5005, `startPaint`:5020, `paintTo`:5034
- 5051–5585 (535 стр.) **лассо** — `areaTool`:5053, `canChooseDrawMethod`:5058, `paintWithArea`:5064, `canPickDrawingSample`:5068, `pickDrawingSample`:5072, `setDrawMethodOpen`:5102, `syncDrawMethod`:5111, `setDrawMethod`:5148, `cancelAreaDraw`:5169, `startAreaDraw`:5175, `appendAreaPoint`:5186, `finishAreaDraw`:5208, `regionPercent`:5283, `syncRegionPanel`:5290 … ещё 11
- 5586–6364 (779 стр.) **события** — `onPointerDown`:5588, `onPointerMove`:6018, `onPointerUp`:6190, `onWheel`:6334, `wheelBrush`:6358
- 6365–6595 (231 стр.) **штампы** — `snapshotStamps`:6369, `commitStamps`:6374, `stampDims`:6384, `stampIndexAt`:6392, `selectedStamp`:6414, `isSelected`:6419, `selectedStamps`:6423, `pruneSelection`:6430, `stampBounds`:6437, `stampsInRect`:6460, `addStamp`:6469, `editSelected`:6501, `selectionCenter`:6514, `transformSelected`:6525 … ещё 3
- 6596–7046 (451 стр.) **слои и надписи** — `normalizeMapLayers`:6600, `layerName`:6628, `resetMapLayers`:6635, `nextLayerIdFromLayers`:6640, `layerById`:6649, `layerOf`:6654, `activeMapLayer`:6658, `layerForNewObject`:6665, `labelMeasure`:6672, `measureLabelDim`:6677, `normalizeBones`:6681, `boneRange`:6690, `labelFrameDims`:6700, `labelBounds`:6715 … ещё 19
- 7047–8046 (1000 стр.) **символы** — `cityAssetRels`:7064, `mapAssetRels`:7068, `volcanoAssetRels`:7072, `forestAssetRels`:7076, `pinMapAssets`:7080, `loadCityImage`:7086, `cityAssetImage`:7108, `chooseCitySymbol`:7116, `scheduleAssetReload`:7123, `ensureAssetCaches`:7132, `assetByRel`:7149, `topGroup`:7155, `packNameOf`:7160, `isHiddenAsset`:7168 … ещё 45
- 8047–8421 (375 стр.) **метаданные и меню** — `loadAssetInfo`:8051, `setAssetSort`:8070, `currentGroupPath`:8078, `afterImport`:8084, `importAssetsDialog`:8098, `importAssetPaths`:8107, `bindAssetExtras`:8113, `closeAssetMenu`:8193, `menuButton`:8199, `openAssetMenu`:8211, `toggleHiddenAsset`:8239, `normalizeAssetSize`:8249, `askText`:8260, `promptAssetSize`:8313 … ещё 5
- 8422–8534 (113 стр.) **оформление** — `paletteColor`:8429, `queueAppearance`:8476, `setMapPalette`:8493, `setMapColor`:8506, `applyMapPreset`:8516, `setMapShore`:8520, `applyMapStyle`:8528
- 8535–8603 (69 стр.) **текстуры карты** — `loadImage`:8537, `normalizeTextureImage`:8550, `makeTextureEntry`:8583, `applyTexturesToDoc`:8597
- 8604–8792 (189 стр.) **личная библиотека текстур** — `loadTextureLibrary`:8606, `saveTextureToLibrary`:8619, `libraryItemById`:8638, `applyLibraryTexture`:8642, `deleteLibraryTexture`:8676, `chooseLibraryTexture`:8691, `renderTextureLibrary`:8710
- 8793–8915 (123 стр.) **последнее оформление карты** — `lastAppearancePayload`:8795, `scheduleLastAppearanceSave`:8814, `saveLastAppearanceNow`:8823, `loadLastAppearance`:8834, `chooseMapTexture`:8881, `clearMapTexture`:8907
- 8916–9095 (180 стр.) **тема интерфейса** — `updateViewTheme`:8918, `applyUiThemeToApp`:8930, `setUiColor`:8936, `applyUiPreset`:8948, `scheduleThemeSave`:8960, `saveThemeNow`:8968, `loadTheme`:8978, `chooseUiTexture`:8991, `clearUiTexture`:9017, `resetMapAppearance`:9029, `resetUiAppearance`:9066, `applyLoadedAppearance`:9075
- 9096–9564 (469 стр.) **разметка ателье** — `fillSection`:9098, `makeColorRow`:9119, `makeRange`:9147, `makeSelect`:9180, `makeTextureCard`:9201, `buildMapPresets`:9241, `buildMapPreview`:9271, `buildMapColors`:9295, `buildMapTextures`:9364, `buildAtmosphere`:9412, `buildUiPresets`:9452, `buildUiColors`:9482, `buildUiTexture`:9494, `buildCustomizer`:9553
- 9565–9661 (97 стр.) **синхронизация UI** — `syncMapStyleControls`:9567, `syncTextureCards`:9587, `syncMapControls`:9599, `syncUiControls`:9623, `syncCustomizer`:9655
- 9662–9756 (95 стр.) **превью** — `schedulePreview`:9664, `renderMapPreview`:9670, `renderMapPreviewInner`:9681, `switchCustomizeTab`:9716, `openCustomize`:9733, `closeCustomize`:9750
- 9757–9766 (10 стр.) **настройки** — `hotkeyStatus`:9763
- 9767–9796 (30 стр.) **сброс и перенос настроек** — `renderPrefsList`:9778
- 9797–9897 (101 стр.) **мышь и жесты** — `saveControls`:9817, `renderControlsSettings`:9828, `loadControls`:9885
- 9898–10032 (135 стр.) **режим интерфейса и масштаб** — `uiApi`:9907, `saveUi`:9911, `applyUiMode`:9921, `applyUiScale`:9932, `setUiMode`:9942, `setUiScale`:9953, `renderUiSettings`:9965, `loadUi`:10018
- 10033–10745 (713 стр.) **память инструментов** — `toolsSnapshot`:10040, `toolsSignatureOf`:10063, `applyTools`:10067, `syncToolControls`:10086, `loadTools`:10144, `scheduleToolsSave`:10159, `saveToolsNow`:10165, `maybeSaveTools`:10178, `bindToolsMemory`:10186, `reloadPref`:10199, `reloadViewPrefs`:10247, `reloadNewMapPrefs`:10281, `reloadThemePrefs`:10295, `reloadAppearancePrefs`:10310 … ещё 19
- 10746–10976 (231 стр.) **видимость** — `stampCategory`:10756, `visibilityGroupCounts`:10761, `renderVisibilityList`:10770, `applyBaseVisibility`:10843, `applySymbolVisibility`:10850, `syncOceanLegend`:10860, `syncHeightLegend`:10873, `toggleVisibilityItem`:10902, `showAllVisibility`:10929, `resetVisibility`:10953
- 10977–11152 (176 стр.) **вид карты** — `viewModeLabel`:10985, `renderModeSelect`:10999, `applyViewMode`:11022, `markViewCustom`:11049, `mapViewPayload`:11064, `saveMapViewSoon`:11082, `saveMapViewNow`:11091, `loadMapView`:11103, `bindModeSelect`:11134
- 11153–11466 (314 стр.) **свои пресеты вида** — `currentViewMountains`:11159, `presetNameDefault`:11166, `presetHint`:11175, `nextPresetId`:11182, `renderPresetList`:11192, `openPresetDialog`:11237, `closePresetDialog`:11266, `createPreset`:11276, `renamePreset`:11312, `askUpdatePreset`:11336, `clearPresetConfirm`:11347, `updatePreset`:11355, `deletePreset`:11375, `bindPresetDialog`:11391 … ещё 4
- 11467–11558 (92 стр.) **выход из программы** — `messageLooksDangerous`:11475, `showNextMessage`:11479, `closeMessageDialog`:11496, `appMessage`:11505, `appAlert`:11512, `appConfirm`:11516, `openExitPrompt`:11527, `closeExitPrompt`:11540, `answerExit`:11546
- 11559–11696 (138 стр.) **кнопки окна в шапке** — `setWindowMaximized`:11561, `updateHint`:11606
- 11697–11959 (263 стр.) **инструменты и режимы** — `syncPanelModes`:11740, `positionToolsDrawer`:11766, `resizePanels`:11779, `setToolsOpen`:11785, `setWaterFlyout`:11807, `setLandFlyout`:11817, `setStampFlyout`:11827, `setUtilityFlyout`:11832, `closeOtherToolFlyouts`:11838, `toggleToolGroup`:11846, `setToolbarFlyout`:11861, `setTool`:11867, `updateZoomLabel`:11950, `zoomBy`:11954
- 11960–12677 (718 стр.) **файлы** — `terrainCoarsePayload`:11966, `buildMapPayload`:11983, `errText`:12070, `saveMap`:12077, `saveChunkProject`:12116, `saveAsChunkProject`:12142, `chunkWizardPreset`:12166, `chunkWorldDimensions`:12170, `chunkParamValues`:12177, `syncChunkParamLabels`:12183, `invalidateChunkPreview`:12198, `updateChunkWizard`:12208, `openChunkWizard`:12234, `closeChunkWizard`:12257 … ещё 19
- 12678–12730 (53 стр.) **автосохранение** — `markActivity`:12685, `runAutosave`:12689, `startAutosave`:12722
- 12731–12790 (60 стр.) **восстановление работы** — `openRecoveryPrompt`:12733, `closeRecoveryPrompt`:12746, `checkRecovery`:12752, `answerRecovery`:12763
- 12791–13405 (615 стр.) **сообщения о сбое** — `showAppError`:12793, `installErrorHandlers`:12804, `openMapData`:12824, `openMap`:13191, `openMapFromShell`:13201, `exportChunkPng`:13212, `exportPng`:13297
- 13406–13490 (85 стр.) **старт-экран математика листа** — `fitSheet`:13415, `sheetFromArea`:13438, `matchAspect`:13443, `matchStep`:13452, `ratioLabel`:13467, `mpLabel`:13482, `estimateSeconds`:13487
- 13491–14044 (554 стр.) **построение и синхронизация стартового экрана** — `makeChip`:13493, `renderStartScreen`:13501, `arrangeStartAdvanced`:13558, `applyAspect`:13591, `applyStep`:13603, `applyType`:13614, `resetStartWorld`:13632, `onSheetInput`:13642, `commitSheet`:13674, `swapSheet`:13688, `syncSheetChips`:13698, `syncSheetPreview`:13712, `scheduleStartPreview`:13733, `buildStartPreview`:13748 … ещё 15
- 14045–14102 (58 стр.) **память настроек новой карты (%APPDATA%\Stilus\settings.json)** — `saveNewMapOptions`:14047, `loadNewMapOptions`:14063
- 14103–14211 (109 стр.) **инициализация свои типы мира** — `selectedWorldSilhouette`:14113, `renderUserTypes`:14117, `saveWorldTypes`:14147, `loadWorldTypes`:14158, `applyUserWorldType`:14172, `saveCurrentWorldType`:14180, `deleteUserWorldType`:14204
- 14212–14632 (421 стр.) **инициализация панели «Надписи» и «Слои»** — `populateFontOptions`:14219, `renderUserFonts`:14245, `addUserFonts`:14270, `removeUserFont`:14308, `syncLabelPanel`:14327, `renderLayerPanel`:14383, `setActiveLayer`:14475, `renameLayer`:14482, `addLayer`:14525, `moveLayer`:14544, `deleteLayer`:14558, `moveSelectionToLayer`:14602
- 14633–15867 (1235 стр.) **обработчики интерфейса** — `bind`:14637, `bindProjectRegions`:14676, `bindToolbar`:14682, `bindBrushes`:14818, `bindPlateEditor`:14935, `bindLabelPanel`:15025, `bindLayerPanel`:15150, `bindAssetPanel`:15175, `bindStartScreen`:15202, `bindDialogs`:15246, `bindCanvasInput`:15264, `bindHotkeys`:15290, `bindShellEvents`:15708, `setBrushSize`:15735 … ещё 4
- 15868–17269 (1402 стр.) **плиты** — `plateSpeed`:15872, `plateAngleDeg`:15876, `syncPlatePanel`:15880, `selectPlate`:15938, `openPlateEditor`:15949, `geologyOverlay`:15993, `pickGeologicPoint`:16013, `inspectGeology`:16032, `closeGeoForm`:16040, `geologyLandAt`:16048, `resetGeoInteraction`:16054, `openGeoForm`:16060, `commitGeoEvents`:16083, `geoButton`:16092 … ещё 22

## hydro.js — 3783 строк

- 36–79 (44 стр.) **шум** — `hash2`:40, `vnoise`:48, `fbm`:62, `ridged`:76
- 80–128 (49 стр.) **куча** — `Heap`:82
- 129–290 (162 стр.) **решётка** — `pickCell`:137, `sampleLand`:141, `distanceToSea`:154, `boxBlur`:183, `buildElevation`:217, `tectonicsField`:271
- 291–356 (66 стр.) **заполнение впадин** — `priorityFlood`:298
- 357–801 (445 стр.) **сток** — `steepest`:368, `fillTinyGridWater`:414, `carvePond`:473, `waterBodies`:490, `joinRasterLakes`:550, `join`:558, `lakeOutlets`:628, `terminal`:632, `flowNetwork`:693, `accumulate`:714
- 802–888 (87 стр.) **озёра** — `riverSeasonality`:806, `findDepressions`:839
- 889–1106 (218 стр.) **полигон по изолинии** — `sampleElev`:891, `lakePolygon`:909
- 1107–1407 (301 стр.) **геометрия** — `smoothOpen`:1109, `smoothClosed`:1126, `wobbleClosed`:1150, `simplifyIdx`:1170, `simplify`:1205, `bendInto`:1215, `riverSegmentsClash`:1231, `distSeg2`:1252, `riverShorePoint`:1259, `riverSegmentIndex`:1276, `visit`:1280, `shapeReach`:1328
- 1408–1644 (237 стр.) **болота** — `polygonArea`:1411, `simplifyClosed`:1423, `componentContour`:1456, `pullToLand`:1525, `suitable`:1528, `buildMarshes`:1593
- 1645–1708 (64 стр.) **диапазон высот суши**
- 1709–1750 (42 стр.) **порог: целимся в долю СУШИ, а не кандидатов. Иначе узкая полоса у**
- 1751–1818 (68 стр.) **связные компоненты (4-соседство), порядок обхода — по индексу**
- 1819–1908 (90 стр.) **сборка** — `addDeltaArms`:1841
- 1909–2739 (831 стр.) **узлы и правила** — `nearestOnRiver`:1915, `arcPointAt`:1940, `brushInterval`:1965, `circle`:1975, `riverWidthAt`:2006, `riverPaintBounds`:2013, `eraseRivers`:2020, `fragmentAt`:2123, `arcFractionAt`:2157, `buildNodes`:2178, `buildGrid`:2186, `dedupeRiver`:2268, `riverBounds`:2284, `rectsOverlap`:2296 … ещё 7
- 2740–2787 (48 стр.) **вес стока: осадки.**
- 2788–2831 (44 стр.) **пересыхание русла.**
- 2832–3022 (191 стр.) **порог «это уже река»: абсолютная площадь водосбора, а не доля суши.** — `waterNeighborOf`:2909, `shorePoint`:2930, `trace`:2956
- 3023–3637 (615 стр.) **склейка участков в речные системы.** — `placePart`:3130, `reachProfile`:3181, `makeFeature`:3200, `terrain`:3432, `cleanTinyWater`:3487, `pushRun`:3495, `scan`:3503, `flood`:3508, `carveMask`:3552, `buildClimate`:3603
- 3638–3712 (75 стр.) **суша и вода** — `keepOnLand`:3653, `hasSubmerged`:3662, `pruneSubmerged`:3682
- 3713–3783 (71 стр.) **файл** — `toJSON`:3715, `fromJSON`:3743

## mapdoc.js — 3132 строк

- 16–53 (38 стр.) **оттенки биомов**
- 54–99 (46 стр.) **гипсометрическая шкала** — `heightRampColor`:85
- 100–174 (75 стр.) **шум** — `hash2`:102, `smoothStep01`:109, `noise2`:113, `fbm2`:127, `sampleTexture`:135, `blendChannel`:165
- 175–205 (31 стр.) **преобразование** — `dt1d`:181
- 206–272 (67 стр.) **палитры** — `hexToRgb`:215, `mixRgb`:222, `shade`:226, `blurRgb`:231, `expandGridRect`:264
- 273–1234 (962 стр.) **MapDoc**
- 1235–1414 (180 стр.) **рендер**
- 1415–2201 (787 стр.) **вода**
- 2202–2255 (54 стр.) **рябь воды**
- 2256–2279 (24 стр.) **рваный край: пиксель за контуром листа просто прозрачен**
- 2280–2352 (73 стр.) **вода: море, озёра, реки — одна вода, потому что озеро в маске**
- 2353–2464 (112 стр.) **море по климату: бирюза в тепле, свинец в холоде, лёд у полюсов**
- 2465–2492 (28 стр.) **солёное озеро: молочный оттенок по клеткам гидросети.**
- 2493–2567 (75 стр.) **суша**
- 2568–2594 (27 стр.) **горизонтали: линии по высоте, тонкие, в экранных пикселях.**
- 2595–2656 (62 стр.) **отмывка рельефа: склоны светлее или темнее по освещённости.**
- 2657–2670 (14 стр.) **течения: стрелки поверх воды, под болотом и реками**
- 2671–2684 (14 стр.) **болото: поверх суши, под реками и линией берега**
- 2685–2706 (22 стр.) **горы: поверх суши и болота, под реками**
- 2707–2722 (16 стр.) **страны: поверх гор и болота, под реками**
- 2723–2748 (26 стр.) **вода: реки и озёра поверх суши, под линией берега**
- 2749–2758 (10 стр.) **линия берега**
- 2759–2771 (13 стр.) **линия экватора: тёплый пунктир по миру, толщина ~1.5 px.**
- 2772–2815 (44 стр.) **виньетка по краям листа**
- 2816–2908 (93 стр.) **кисть**
- 2909–2951 (43 стр.) **служебное**
- 2952–3132 (181 стр.) **вода (гидросеть)** — `hydroUnion`:2960, `hydroUnion2`:2969, `smoothRoute`:2981, `hydroStroke`:3007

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

## view.js — 1665 строк

- 1–472 (472 стр.) начало файла — `measureLabel`:28, `drawLabel`:49, `boneRange`:132
- 473–1665 (1193 стр.) **draw**

## climate.js — 1626 строк

- 106–1222 (1117 стр.) **модель v2 (новые карты). Старые карты без `params.climate.v` считаются** — `hash2`:154, `valueNoise`:160, `now`:174, `majorityBiome`:183, `latitudeAt`:228, `zonalWind`:239, `altitudeOf`:252, `smoothLand`:271, `capacityAt`:307, `subsidenceAt`:314, `storminessAt`:320, `seaTempAt`:326, `meridionalWind`:337, `waterAt`:348 … ещё 31
- 1223–1241 (19 стр.) **температура и высота**
- 1242–1263 (22 стр.) **течения и температура воды**
- 1264–1344 (81 стр.) **влага.**
- 1345–1358 (14 стр.) **биомы**
- 1359–1626 (268 стр.) **статистика по поясам: тесты и документация читают одни числа.** — `estimate`:1425, `latitudeAtY`:1460, `altitudesFrom`:1475, `altitudesFromRect`:1512

## city-preview.js — 1164 строк

- 1–1164 (1164 стр.) начало файла — `heightAt`:13, `sampleSite`:23, `growthAxis`:75, `connected`:91, `mainRoad`:114, `sample`:117, `shoreDistances`:153, `mixSeed`:172, `oldTownStreets`:182, `townEnvelope`:205, `generate`:222, `contours`:424, `geometry`:457, `frontageVertices`:465 … ещё 23

## countries.js — 913 строк

- 1–183 (183 стр.) начало файла — `num`:31, `cleanPart`:37, `normalize`:57, `fitsProvince`:100, `nextId`:112, `partsOf`:118, `bounds`:122, `partContains`:138, `pointIn`:151, `segDistSq`:156, `distanceToBorderSq`:170
- 184–422 (239 стр.) **общая граница** — `cross2`:201, `signedArea`:205, `segCross`:214, `splitEdges`:233, `loopKey`:257, `chainSegments`:262, `subtractPart`:323, `subtract`:379, `partBounds`:409
- 423–542 (120 стр.) **прилипание к соседу** — `closestOnSegment`:426, `snapParts`:452
- 543–690 (148 стр.) **проверка** — `properCross`:546, `buildEdges`:554, `edgesCross`:572, `entryCenter`:577, `findIssues`:601
- 691–759 (69 стр.) **упрощение** — `simplifyClosed`:703
- 760–866 (107 стр.) **штрих** — `hash2`:770, `smoothNoise`:778, `wobbleClosed`:792, `dashRuns`:827
- 867–913 (47 стр.) **файл** — `toJSON`:869, `fromJSON`:887

## chunkdoc.js — 651 строк

- 1–99 (99 стр.) начало файла — `pow2AtMost`:43
- 100–153 (54 стр.) **оформление**
- 154–215 (62 стр.) **чанки**
- 216–578 (363 стр.) **правка**
- 579–651 (73 стр.) **рендер**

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

## season-view.js — 355 строк

- 1–355 (355 стр.) начало файла — `cellAt`:47, `bearing`:53, `inspection`:59, `signed`:121, `soilSummary`:123, `snowSummary`:129, `drawChart`:134, `buildOverlay`:178, `refresh`:203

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

## ocean-flow.js — 273 строк

- 1–273 (273 стр.) начало файла — `waterLinks`:10, `landFromLinks`:42, `findBasins`:55, `visit`:65, `shorelines`:98, `root`:100, `join`:108, `build`:122, `transportHeat`:193, `forMap`:251

## ocean-atlas.js — 256 строк

- 1–256 (256 стр.) начало файла — `velocity`:11, `connected`:24, `traceHalf`:37, `addLevel`:59, `reserve`:64, `pixelSize`:125, `atlasFor`:130, `colors`:141, `draw`:147, `stroke`:164, `hasUnratedWater`:224, `inspect`:227, `half`:235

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
