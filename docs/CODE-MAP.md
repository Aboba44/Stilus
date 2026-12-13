# Карта кода Stilus

> Сгенерировано `npm run code-map` (`scripts/code-map.js`); руками не править.
> Номера строк действительны на момент генерации — после крупных правок перегенерировать.

**Как пользоваться:** найти нужный раздел → `grep -n "имя" файл` → читать диапазон
через `offset`/`limit`. Файл целиком не читать: это десятки тысяч токенов.

| Файл | Строк | Символов | ≈токенов целиком |
|---|---|---|---|
| `app.js` | 17884 | 712244 | ~197846 |
| `hydro.js` | 3796 | 154908 | ~43030 |
| `mapdoc.js` | 3172 | 138916 | ~38588 |
| `worldgen.js` | 2425 | 106460 | ~29572 |
| `view.js` | 1735 | 67126 | ~18646 |
| `climate.js` | 1626 | 66206 | ~18391 |
| `city-preview.js` | 1164 | 57328 | ~15924 |
| `countries.js` | 913 | 30821 | ~8561 |
| `tectonics.js` | 671 | 30515 | ~8476 |
| `chunkdoc.js` | 651 | 24384 | ~6773 |
| `mountains.js` | 542 | 21667 | ~6019 |
| `city-details.js` | 393 | 19639 | ~5455 |
| `city-workshop.js` | 386 | 23168 | ~6436 |
| `hotkeys.js` | 386 | 14964 | ~4157 |
| `appearance.js` | 366 | 12043 | ~3345 |
| `season-view.js` | 357 | 18743 | ~5206 |
| `assets.js` | 328 | 10250 | ~2847 |
| `coastsnap.js` | 324 | 11354 | ~3154 |
| `viewmodes.js` | 318 | 10595 | ~2943 |
| `city-editor.js` | 295 | 14822 | ~4117 |
| `region.js` | 279 | 9011 | ~2503 |
| `ocean-flow.js` | 277 | 12173 | ~3381 |
| `ocean-atlas.js` | 256 | 12367 | ~3435 |
| `worlddoc.js` | 246 | 8970 | ~2492 |
| `city-walls.js` | 234 | 11383 | ~3162 |
| `worldsketch.js` | 233 | 9707 | ~2696 |
| `prefs.js` | 215 | 6850 | ~1903 |
| `city-network.js` | 198 | 9600 | ~2667 |
| `i18n.js` | 196 | 6714 | ~1865 |
| `volcanoes.js` | 185 | 9429 | ~2619 |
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

## app.js — 17884 строк

- 427–658 (232 стр.) **утилиты** — `setDirty`:429, `busy`:439, `setBusyText`:444, `idle`:448, `worldTypeLabel`:455, `updateWorldProgress`:462, `updateWorldProgressTime`:470, `showWorldProgress`:476, `hideWorldProgress`:490, `updateMeta`:497, `unionRect`:528, `requestFlush`:539, `flush`:545, `drawScene`:570
- 659–1212 (554 стр.) **карта** — `extractRect`:661, `restoreRect`:672, `leaveChunkProject`:684, `normalizeProjectRegions`:697, `saveProjectRegions`:716, `currentCamera`:722, `activeProjectRegion`:724, `rememberProjectRegionCamera`:726, `renderProjectRegions`:733, `addProjectRegion`:756, `enterProjectRegion`:765, `exitProjectRegion`:775, `newMap`:782, `commitStroke`:876 … ещё 3
- 1213–1485 (273 стр.) **генератор** — `generateWorld`:1220, `worldTectonics`:1288, `terrainSeed`:1294, `worldClimate`:1299, `climateSeed`:1305, `lakeMinShareFrom`:1310, `worldLakeMinShare`:1315, `worldWidthKm`:1324, `buildWorldHydro`:1334, `buildWorldMountains`:1424, `syncMountainsToggle`:1461, `toggleMountains`:1472
- 1486–2162 (677 стр.) **климат** — `syncBiomeLock`:1491, `resetUnlockedBiomePaint`:1500, `rebuildClimateNow`:1510, `readClimateSliders`:1549, `climateSnapshot`:1565, `beginClimateEdit`:1582, `finishClimateEdit`:1588, `restoreClimateSnapshot`:1601, `applyClimateSliders`:1624, `updateBiomeTip`:1633, `syncClimatePanel`:1667, `climateSectionName`:1717, `openClimatePanel`:1721, `closeClimatePanel`:1760 … ещё 12
- 2163–2563 (401 стр.) **ручная вода** — `cloneHydro`:2170, `ensureHydro`:2175, `nextHydroId`:2193, `widthSpan`:2200, `updateHydroStats`:2209, `preserveHandHydro`:2249, `markHydroStale`:2291, `maskWaterFn`:2306, `pruneHydroToLand`:2323, `hydroFeature`:2344, `selectedWater`:2353, `hydroBounds`:2359, `distToSegmentSq`:2377, `pointInPolygon`:2388 … ещё 10
- 2564–2778 (215 стр.) **болото** — `startMarshDraw`:2567, `appendMarshPoint`:2581, `marshNearFirst`:2593, `finishMarshDraw`:2602, `cancelMarshDraw`:2641, `insertMarshNode`:2650, `deleteMarshNode`:2692, `setMarshDensity`:2726, `syncMarshPanel`:2755
- 2779–2995 (217 стр.) **страны** — `countryList`:2788, `cloneCountries`:2794, `selectedCountry`:2798, `countryById`:2804, `countryBoundsOf`:2810, `selectCountry`:2815, `countryHitAt`:2829, `countryNodeAt`:2855, `commitCountries`:2876, `countryBlockerParts`:2897, `countrySnapTolerance`:2913, `conformCountryParts`:2922, `clipCountryToNeighbors`:2945, `stitchCountryBorders`:2963
- 2996–3162 (167 стр.) **список стран, порядок старшинства и проверка границ** — `countryNameOf`:2998, `renderCountryList`:3004, `moveCountryOrder`:3067, `focusCountryOnMap`:3081, `countryIssueText`:3096, `renderCountryIssues`:3108, `focusCountryIssue`:3135, `checkCountryBorders`:3147, `clearCountryIssues`:3156
- 3163–3363 (201 стр.) **контур: клики или протяжка, замыкание у первой точки** — `startCountryDraw`:3165, `appendCountryPoint`:3179, `countryNearFirst`:3191, `finishCountryDraw`:3200, `cancelCountryDraw`:3293, `insertCountryNode`:3303, `deleteCountryNode`:3342
- 3364–3768 (405 стр.) **перетаскивание: страна целиком или один узел** — `beginCountryDrag`:3366, `moveCountryDrag`:3386, `endCountryDrag`:3437, `setCountryName`:3463, `setCountryStyle`:3477, `setCountryBrush`:3513, `snapCountryToCoast`:3526, `deleteCountry`:3548, `syncCountryPanel`:3567, `countryEditState`:3626, `syncProvincePanel`:3643, `bindCountryPanel`:3658, `waterMouthAt`:3763
- 3769–4001 (233 стр.) **рельеф для редактора** — `ensureTerrain`:3771, `waterKindAt`:3798, `nearestRiverHit`:3823, `waterParentField`:3859, `extendWaterDownhill`:3889
- 4002–4729 (728 стр.) **проверка физики и правка** — `segmentsCross`:4004, `computeWaterIssues`:4014, `refreshWaterIssues`:4079, `insertWaterNode`:4083, `deleteWaterNode`:4129, `splitWater`:4165, `reverseWater`:4209, `finishWaterDraw`:4230, `beginWaterDrag`:4271, `moveWaterDrag`:4338, `endWaterDrag`:4399, `commitHydro`:4418, `deleteWater`:4446, `renameWater`:4467 … ещё 9
- 4730–4895 (166 стр.) **кисть** — `worldFromEvent`:4732, `rulerDistanceKm`:4737, `cityHelp`:4742, `syncCityWallMaterial`:4751, `clearCityPreview`:4757, `previewCity`:4768, `refreshCityHouses`:4816, `placeCity`:4826, `applyCityChange`:4836, `commitCityChange`:4847, `formatDistance`:4857, `rulerViewState`:4863, `trackPointer`:4869, `activeBrush`:4877 … ещё 1
- 4896–5085 (190 стр.) **кисть высоты** — `heightAmount`:4903, `fillHeightArea`:4910, `startHeightStroke`:4922, `heightStrokeTo`:4933, `commitHeightStroke`:4977, `recalcClimateFromHeights`:5009, `syncHeightPanel`:5040, `startPaint`:5055, `paintTo`:5069
- 5086–5621 (536 стр.) **лассо** — `areaTool`:5088, `canChooseDrawMethod`:5093, `paintWithArea`:5099, `canPickDrawingSample`:5103, `pickDrawingSample`:5107, `setDrawMethodOpen`:5137, `syncDrawMethod`:5146, `setDrawMethod`:5184, `cancelAreaDraw`:5205, `startAreaDraw`:5211, `appendAreaPoint`:5222, `finishAreaDraw`:5244, `regionPercent`:5319, `syncRegionPanel`:5326 … ещё 11
- 5622–6410 (789 стр.) **события** — `onPointerDown`:5624, `onPointerMove`:6060, `onPointerUp`:6233, `onWheel`:6380, `wheelBrush`:6404
- 6411–6641 (231 стр.) **штампы** — `snapshotStamps`:6415, `commitStamps`:6420, `stampDims`:6430, `stampIndexAt`:6438, `selectedStamp`:6460, `isSelected`:6465, `selectedStamps`:6469, `pruneSelection`:6476, `stampBounds`:6483, `stampsInRect`:6506, `addStamp`:6515, `editSelected`:6547, `selectionCenter`:6560, `transformSelected`:6571 … ещё 3
- 6642–7092 (451 стр.) **слои и надписи** — `normalizeMapLayers`:6646, `layerName`:6674, `resetMapLayers`:6681, `nextLayerIdFromLayers`:6686, `layerById`:6695, `layerOf`:6700, `activeMapLayer`:6704, `layerForNewObject`:6711, `labelMeasure`:6718, `measureLabelDim`:6723, `normalizeBones`:6727, `boneRange`:6736, `labelFrameDims`:6746, `labelBounds`:6761 … ещё 19
- 7093–8092 (1000 стр.) **символы** — `cityAssetRels`:7110, `mapAssetRels`:7114, `volcanoAssetRels`:7118, `forestAssetRels`:7122, `pinMapAssets`:7126, `loadCityImage`:7132, `cityAssetImage`:7154, `chooseCitySymbol`:7162, `scheduleAssetReload`:7169, `ensureAssetCaches`:7178, `assetByRel`:7195, `topGroup`:7201, `packNameOf`:7206, `isHiddenAsset`:7214 … ещё 45
- 8093–8467 (375 стр.) **метаданные и меню** — `loadAssetInfo`:8097, `setAssetSort`:8116, `currentGroupPath`:8124, `afterImport`:8130, `importAssetsDialog`:8144, `importAssetPaths`:8153, `bindAssetExtras`:8159, `closeAssetMenu`:8239, `menuButton`:8245, `openAssetMenu`:8257, `toggleHiddenAsset`:8285, `normalizeAssetSize`:8295, `askText`:8306, `promptAssetSize`:8359 … ещё 5
- 8468–8580 (113 стр.) **оформление** — `paletteColor`:8475, `queueAppearance`:8522, `setMapPalette`:8539, `setMapColor`:8552, `applyMapPreset`:8562, `setMapShore`:8566, `applyMapStyle`:8574
- 8581–8649 (69 стр.) **текстуры карты** — `loadImage`:8583, `normalizeTextureImage`:8596, `makeTextureEntry`:8629, `applyTexturesToDoc`:8643
- 8650–8838 (189 стр.) **личная библиотека текстур** — `loadTextureLibrary`:8652, `saveTextureToLibrary`:8665, `libraryItemById`:8684, `applyLibraryTexture`:8688, `deleteLibraryTexture`:8722, `chooseLibraryTexture`:8737, `renderTextureLibrary`:8756
- 8839–8961 (123 стр.) **последнее оформление карты** — `lastAppearancePayload`:8841, `scheduleLastAppearanceSave`:8860, `saveLastAppearanceNow`:8869, `loadLastAppearance`:8880, `chooseMapTexture`:8927, `clearMapTexture`:8953
- 8962–9141 (180 стр.) **тема интерфейса** — `updateViewTheme`:8964, `applyUiThemeToApp`:8976, `setUiColor`:8982, `applyUiPreset`:8994, `scheduleThemeSave`:9006, `saveThemeNow`:9014, `loadTheme`:9024, `chooseUiTexture`:9037, `clearUiTexture`:9063, `resetMapAppearance`:9075, `resetUiAppearance`:9112, `applyLoadedAppearance`:9121
- 9142–9610 (469 стр.) **разметка ателье** — `fillSection`:9144, `makeColorRow`:9165, `makeRange`:9193, `makeSelect`:9226, `makeTextureCard`:9247, `buildMapPresets`:9287, `buildMapPreview`:9317, `buildMapColors`:9341, `buildMapTextures`:9410, `buildAtmosphere`:9458, `buildUiPresets`:9498, `buildUiColors`:9528, `buildUiTexture`:9540, `buildCustomizer`:9599
- 9611–9707 (97 стр.) **синхронизация UI** — `syncMapStyleControls`:9613, `syncTextureCards`:9633, `syncMapControls`:9645, `syncUiControls`:9669, `syncCustomizer`:9701
- 9708–9802 (95 стр.) **превью** — `schedulePreview`:9710, `renderMapPreview`:9716, `renderMapPreviewInner`:9727, `switchCustomizeTab`:9762, `openCustomize`:9779, `closeCustomize`:9796
- 9803–9812 (10 стр.) **настройки** — `hotkeyStatus`:9809
- 9813–9842 (30 стр.) **сброс и перенос настроек** — `renderPrefsList`:9824
- 9843–9943 (101 стр.) **мышь и жесты** — `saveControls`:9863, `renderControlsSettings`:9874, `loadControls`:9931
- 9944–10080 (137 стр.) **режим интерфейса и масштаб** — `uiApi`:9953, `saveUi`:9957, `applyUiMode`:9967, `applyUiScale`:9979, `setUiMode`:9989, `setUiScale`:10001, `renderUiSettings`:10013, `loadUi`:10066
- 10081–10793 (713 стр.) **память инструментов** — `toolsSnapshot`:10088, `toolsSignatureOf`:10111, `applyTools`:10115, `syncToolControls`:10134, `loadTools`:10192, `scheduleToolsSave`:10207, `saveToolsNow`:10213, `maybeSaveTools`:10226, `bindToolsMemory`:10234, `reloadPref`:10247, `reloadViewPrefs`:10295, `reloadNewMapPrefs`:10329, `reloadThemePrefs`:10343, `reloadAppearancePrefs`:10358 … ещё 19
- 10794–11037 (244 стр.) **видимость** — `stampCategory`:10804, `visibilityGroupCounts`:10809, `renderVisibilityList`:10818, `applyBaseVisibility`:10891, `applySymbolVisibility`:10898, `syncOceanLegend`:10908, `syncHeightLegend`:10921, `toggleVisibilityItem`:10963, `showAllVisibility`:10990, `resetVisibility`:11014
- 11038–11213 (176 стр.) **вид карты** — `viewModeLabel`:11046, `renderModeSelect`:11060, `applyViewMode`:11083, `markViewCustom`:11110, `mapViewPayload`:11125, `saveMapViewSoon`:11143, `saveMapViewNow`:11152, `loadMapView`:11164, `bindModeSelect`:11195
- 11214–11527 (314 стр.) **свои пресеты вида** — `currentViewMountains`:11220, `presetNameDefault`:11227, `presetHint`:11236, `nextPresetId`:11243, `renderPresetList`:11253, `openPresetDialog`:11298, `closePresetDialog`:11327, `createPreset`:11337, `renamePreset`:11373, `askUpdatePreset`:11397, `clearPresetConfirm`:11408, `updatePreset`:11416, `deletePreset`:11436, `bindPresetDialog`:11452 … ещё 4
- 11528–11619 (92 стр.) **выход из программы** — `messageLooksDangerous`:11536, `showNextMessage`:11540, `closeMessageDialog`:11557, `appMessage`:11566, `appAlert`:11573, `appConfirm`:11577, `openExitPrompt`:11588, `closeExitPrompt`:11601, `answerExit`:11607
- 11620–11760 (141 стр.) **кнопки окна в шапке** — `setWindowMaximized`:11622, `updateHint`:11667
- 11761–12027 (267 стр.) **инструменты и режимы** — `syncPanelModes`:11804, `positionToolsDrawer`:11830, `resizePanels`:11843, `setToolsOpen`:11849, `setWaterFlyout`:11873, `setLandFlyout`:11883, `setStampFlyout`:11893, `setUtilityFlyout`:11898, `closeOtherToolFlyouts`:11904, `toggleToolGroup`:11912, `setToolbarFlyout`:11927, `setTool`:11933, `updateZoomLabel`:12018, `zoomBy`:12022
- 12028–12748 (721 стр.) **файлы** — `terrainCoarsePayload`:12034, `buildMapPayload`:12051, `errText`:12139, `saveMap`:12146, `saveChunkProject`:12185, `saveAsChunkProject`:12211, `chunkWizardPreset`:12235, `chunkWorldDimensions`:12239, `chunkParamValues`:12246, `syncChunkParamLabels`:12252, `invalidateChunkPreview`:12267, `updateChunkWizard`:12277, `openChunkWizard`:12303, `closeChunkWizard`:12326 … ещё 19
- 12749–12801 (53 стр.) **автосохранение** — `markActivity`:12756, `runAutosave`:12760, `startAutosave`:12793
- 12802–12861 (60 стр.) **восстановление работы** — `openRecoveryPrompt`:12804, `closeRecoveryPrompt`:12817, `checkRecovery`:12823, `answerRecovery`:12834
- 12862–13480 (619 стр.) **сообщения о сбое** — `showAppError`:12864, `installErrorHandlers`:12875, `openMapData`:12895, `openMap`:13264, `openMapFromShell`:13275, `exportChunkPng`:13287, `exportPng`:13372
- 13481–13565 (85 стр.) **старт-экран математика листа** — `fitSheet`:13490, `sheetFromArea`:13513, `matchAspect`:13518, `matchStep`:13527, `ratioLabel`:13542, `mpLabel`:13557, `estimateSeconds`:13562
- 13566–14120 (555 стр.) **построение и синхронизация стартового экрана** — `makeChip`:13568, `renderStartScreen`:13576, `arrangeStartAdvanced`:13633, `applyAspect`:13666, `applyStep`:13678, `applyType`:13689, `resetStartWorld`:13707, `onSheetInput`:13717, `commitSheet`:13749, `swapSheet`:13763, `syncSheetChips`:13773, `syncSheetPreview`:13787, `scheduleStartPreview`:13808, `buildStartPreview`:13823 … ещё 15
- 14121–14178 (58 стр.) **память настроек новой карты (%APPDATA%\Stilus\settings.json)** — `saveNewMapOptions`:14123, `loadNewMapOptions`:14139
- 14179–14287 (109 стр.) **инициализация свои типы мира** — `selectedWorldSilhouette`:14189, `renderUserTypes`:14193, `saveWorldTypes`:14223, `loadWorldTypes`:14234, `applyUserWorldType`:14248, `saveCurrentWorldType`:14256, `deleteUserWorldType`:14280
- 14288–14708 (421 стр.) **инициализация панели «Надписи» и «Слои»** — `populateFontOptions`:14295, `renderUserFonts`:14321, `addUserFonts`:14346, `removeUserFont`:14384, `syncLabelPanel`:14403, `renderLayerPanel`:14459, `setActiveLayer`:14551, `renameLayer`:14558, `addLayer`:14601, `moveLayer`:14620, `deleteLayer`:14634, `moveSelectionToLayer`:14678
- 14709–16230 (1522 стр.) **обработчики интерфейса** — `bind`:14713, `bindProjectRegions`:14752, `bindToolbar`:14758, `bindBrushes`:14903, `bindPlateEditor`:15020, `bindLabelPanel`:15118, `bindLayerPanel`:15243, `bindAssetPanel`:15268, `bindStartScreen`:15295, `bindDialogs`:15339, `bindCanvasInput`:15357, `bindHotkeys`:15383, `bindShellEvents`:15812, `setBrushSize`:15840 … ещё 16
- 16231–17884 (1654 стр.) **плиты** — `plateSpeed`:16235, `plateAngleDeg`:16239, `syncPlatePanel`:16243, `selectPlate`:16309, `draftTectonics`:16320, `geoSnapshot`:16332, `needsPlateRebuild`:16337, `syncDraftAction`:16343, `confirmDraftExit`:16360, `readVolcanoEdits`:16373, `syncVolcanoControls`:16394, `updateVolcano`:16411, `volcanoDown`:16424, `bindVolcanoEditor`:16451 … ещё 38

## hydro.js — 3796 строк

- 36–79 (44 стр.) **шум** — `hash2`:40, `vnoise`:48, `fbm`:62, `ridged`:76
- 80–128 (49 стр.) **куча** — `Heap`:82
- 129–292 (164 стр.) **решётка** — `pickCell`:137, `sampleLand`:141, `distanceToSea`:154, `boxBlur`:183, `buildElevation`:217, `tectonicsField`:272
- 293–358 (66 стр.) **заполнение впадин** — `priorityFlood`:300
- 359–803 (445 стр.) **сток** — `steepest`:370, `fillTinyGridWater`:416, `carvePond`:475, `waterBodies`:492, `joinRasterLakes`:552, `join`:560, `lakeOutlets`:630, `terminal`:634, `flowNetwork`:695, `accumulate`:716
- 804–890 (87 стр.) **озёра** — `riverSeasonality`:808, `findDepressions`:841
- 891–1108 (218 стр.) **полигон по изолинии** — `sampleElev`:893, `lakePolygon`:911
- 1109–1409 (301 стр.) **геометрия** — `smoothOpen`:1111, `smoothClosed`:1128, `wobbleClosed`:1152, `simplifyIdx`:1172, `simplify`:1207, `bendInto`:1217, `riverSegmentsClash`:1233, `distSeg2`:1254, `riverShorePoint`:1261, `riverSegmentIndex`:1278, `visit`:1282, `shapeReach`:1330
- 1410–1646 (237 стр.) **болота** — `polygonArea`:1413, `simplifyClosed`:1425, `componentContour`:1458, `pullToLand`:1527, `suitable`:1530, `buildMarshes`:1595
- 1647–1710 (64 стр.) **диапазон высот суши**
- 1711–1752 (42 стр.) **порог: целимся в долю СУШИ, а не кандидатов. Иначе узкая полоса у**
- 1753–1820 (68 стр.) **связные компоненты (4-соседство), порядок обхода — по индексу**
- 1821–1910 (90 стр.) **сборка** — `addDeltaArms`:1843
- 1911–2741 (831 стр.) **узлы и правила** — `nearestOnRiver`:1917, `arcPointAt`:1942, `brushInterval`:1967, `circle`:1977, `riverWidthAt`:2008, `riverPaintBounds`:2015, `eraseRivers`:2022, `fragmentAt`:2125, `arcFractionAt`:2159, `buildNodes`:2180, `buildGrid`:2188, `dedupeRiver`:2270, `riverBounds`:2286, `rectsOverlap`:2298 … ещё 7
- 2742–2789 (48 стр.) **вес стока: осадки.**
- 2790–2833 (44 стр.) **пересыхание русла.**
- 2834–3024 (191 стр.) **порог «это уже река»: абсолютная площадь водосбора, а не доля суши.** — `waterNeighborOf`:2911, `shorePoint`:2932, `trace`:2958
- 3025–3639 (615 стр.) **склейка участков в речные системы.** — `placePart`:3132, `reachProfile`:3183, `makeFeature`:3202, `terrain`:3434, `cleanTinyWater`:3489, `pushRun`:3497, `scan`:3505, `flood`:3510, `carveMask`:3554, `buildClimate`:3605
- 3640–3714 (75 стр.) **суша и вода** — `keepOnLand`:3655, `hasSubmerged`:3664, `pruneSubmerged`:3684
- 3715–3796 (82 стр.) **файл** — `toJSON`:3717, `fromJSON`:3745, `bathymetry`:3764

## mapdoc.js — 3172 строк

- 16–53 (38 стр.) **оттенки биомов**
- 54–99 (46 стр.) **гипсометрическая шкала** — `heightRampColor`:85
- 100–174 (75 стр.) **шум** — `hash2`:102, `smoothStep01`:109, `noise2`:113, `fbm2`:127, `sampleTexture`:135, `blendChannel`:165
- 175–205 (31 стр.) **преобразование** — `dt1d`:181
- 206–272 (67 стр.) **палитры** — `hexToRgb`:215, `mixRgb`:222, `shade`:226, `blurRgb`:231, `expandGridRect`:264
- 273–1262 (990 стр.) **MapDoc**
- 1263–1442 (180 стр.) **рендер**
- 1443–2230 (788 стр.) **вода**
- 2231–2284 (54 стр.) **рябь воды**
- 2285–2308 (24 стр.) **рваный край: пиксель за контуром листа просто прозрачен**
- 2309–2389 (81 стр.) **вода: море, озёра, реки — одна вода, потому что озеро в маске**
- 2390–2501 (112 стр.) **море по климату: бирюза в тепле, свинец в холоде, лёд у полюсов**
- 2502–2529 (28 стр.) **солёное озеро: молочный оттенок по клеткам гидросети.**
- 2530–2604 (75 стр.) **суша**
- 2605–2631 (27 стр.) **горизонтали: линии по высоте, тонкие, в экранных пикселях.**
- 2632–2693 (62 стр.) **отмывка рельефа: склоны светлее или темнее по освещённости.**
- 2694–2707 (14 стр.) **течения: стрелки поверх воды, под болотом и реками**
- 2708–2721 (14 стр.) **болото: поверх суши, под реками и линией берега**
- 2722–2743 (22 стр.) **горы: поверх суши и болота, под реками**
- 2744–2759 (16 стр.) **страны: поверх гор и болота, под реками**
- 2760–2785 (26 стр.) **вода: реки и озёра поверх суши, под линией берега**
- 2786–2795 (10 стр.) **линия берега**
- 2796–2808 (13 стр.) **линия экватора: тёплый пунктир по миру, толщина ~1.5 px.**
- 2809–2852 (44 стр.) **виньетка по краям листа**
- 2853–2945 (93 стр.) **кисть**
- 2946–2991 (46 стр.) **служебное**
- 2992–3172 (181 стр.) **вода (гидросеть)** — `hydroUnion`:3000, `hydroUnion2`:3009, `smoothRoute`:3021, `hydroStroke`:3047

## worldgen.js — 2425 строк

- 1–256 (256 стр.) начало файла — `mulberry32`:91, `boxBlurF32`:107, `coastOffset`:144, `addCoastRoughness`:190
- 257–867 (611 стр.) **шум границ** — `plateWiggle`:285
- 868–903 (36 стр.) **скопления и материки** — `planSizes`:890
- 904–1058 (155 стр.) **1. плиты**
- 1059–1246 (188 стр.) **1.5. размер скелета**
- 1247–1834 (588 стр.) **2. скелет суши** — `buildMainlands`:1336, `onUpperPlate`:1440, `tryArcIsland`:1449
- 1835–1838 (4 стр.) **3. поле суши**
- 1839–2023 (185 стр.) **2.5. шероховатость**
- 2024–2185 (162 стр.) **4. маска, высоты, реки**
- 2186–2425 (240 стр.) **5. реки и озёра** — `countRivers`:2395, `generate`:2401, `planCrust`:2411, `planTectonics`:2416

## view.js — 1735 строк

- 1–472 (472 стр.) начало файла — `measureLabel`:28, `drawLabel`:49, `boneRange`:132
- 473–1735 (1263 стр.) **draw**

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

## tectonics.js — 671 строк

- 33–72 (40 стр.) **шум** — `hash2`:37, `vnoise`:45, `fbm`:59
- 73–270 (198 стр.) **геометрия** — `pointInPoly`:75, `plateOf`:87, `hostPlate`:100, `distToSeg`:117, `build`:131, `stampRift`:246
- 271–393 (123 стр.) **границы плит**
- 394–671 (278 стр.) **горячие точки: короткие цепочки по движению плиты.** — `now`:464, `hotspotLayout`:470, `savedTrack`:474, `geology`:479, `inspect`:586, `pickGeology`:599, `oceanFloor`:628

## chunkdoc.js — 651 строк

- 1–99 (99 стр.) начало файла — `pow2AtMost`:43
- 100–153 (54 стр.) **оформление**
- 154–215 (62 стр.) **чанки**
- 216–578 (363 стр.) **правка**
- 579–651 (73 стр.) **рендер**

## mountains.js — 542 строк

- 36–45 (10 стр.) **шум** — `hash2`:38
- 46–84 (39 стр.) **расстояние** — `distanceToSea`:49
- 85–323 (239 стр.) **геометрия** — `simplify`:87, `smooth`:121, `polylineLength`:138, `build`:151
- 324–466 (143 стр.) **рельефные горы: высокие места вне поясов** — `now`:463
- 467–542 (76 стр.) **файл** — `toJSON`:469, `fromJSON`:481, `shadePeak`:495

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

## season-view.js — 357 строк

- 1–357 (357 стр.) начало файла — `cellAt`:47, `bearing`:53, `inspection`:59, `signed`:123, `soilSummary`:125, `snowSummary`:131, `drawChart`:136, `buildOverlay`:180, `refresh`:205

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

## ocean-flow.js — 277 строк

- 1–277 (277 стр.) начало файла — `waterLinks`:10, `landFromLinks`:42, `findBasins`:55, `visit`:65, `shorelines`:98, `root`:100, `join`:108, `build`:122, `transportHeat`:193, `forMap`:251, `waterKinds`:271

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

## volcanoes.js — 185 строк

- 1–185 (185 стр.) начало файла — `landAt`:10, `coneRadius`:15, `centers`:21, `spriteFor`:42, `tile`:58, `paint`:62, `ink`:76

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
