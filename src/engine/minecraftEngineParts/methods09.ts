import type { BiomeType } from '../../game/world';
import { _camDir, _sunDirScratch, _sunProjScratch } from '../MinecraftEngine';
import { applyColorGradeToShaderParams } from '../../game/neoRemaster';
import { computeGodRayAlignment } from '../../game/shaderPack';
import { computeShaderPackParams } from '../../game/shaderPack';
import { computeSurfaceWetness } from '../../game/texturePipeline';
import { tItemName } from '../../game/i18n';
import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  BlockId,
  computeAttackDamage,
  getCardinalDirection,
  getItemDef,
  getMiningDuration,
  isBlockSolid,
  isGravityBlock,
  settleGravityColumn,
  toggleDoorBlock,
} from '../../game/blocks';
import {
  collectUnsupportedColumnBlocks,
  createInitialLavaBurnState,
  type LavaBurnState,
  stepLavaBurnDamage,
} from '../../game/blockSupport';
import {
  addItemToInventory,
  consumeSlotItem,
  countItemInInventory,
  createStarterInventory,
  HOTBAR_SIZE,
  InventorySlot,
  removeItemsFromInventory,
  SmeltRecipe,
  smeltRecipeOnce,
} from '../../game/crafting';
import {
  brewingStandKey,
  cloneBrewingStandState,
  createBrewingStandState,
  deserializeBrewingStands,
  isBrewingBottle,
  isBrewingFuel,
  isBrewingIngredient,
  refuelBrewingStand,
  serializeBrewingStands,
  tickBrewingStand,
  type BrewingStandState,
} from '../../game/brewing';
import {
  createDungeonRegistryState,
  deserializeDungeonRegistry,
  findNearestDungeonCrypt,
  generateCryptLootSlots,
  getDungeonForChunk,
  markDungeonCleared,
  markDungeonDiscovered,
  type DungeonRegistryState,
} from '../../game/dungeons';
import {
  addDynamicQuest,
  claimQuestReward,
  createInitialQuestState,
  deserializeQuestState,
  recordQuestEvent,
  setActiveTrackedQuest,
  type QuestDefinition,
  type QuestEventType,
  type QuestJournalState,
} from '../../game/quests';
import {
  tryConsumeWitherSummonRitual,
  WITHER_DEFEAT_REWARDS,
  WITHER_EFFECT_DURATION_SEC,
} from '../systems/witherBossSystem';
import type { DirectorActionRecommendation } from '../../services/geminiDecisions';
import {
  blockIntersectsPlayer,
  createInitialPlayerState,
  PLAYER_EYE_HEIGHT,
  PlayerPhysicsState,
  stepPlayerPhysics,
} from '../../game/physics';
import { raycastVoxel, raycastVoxelInto, VoxelHit } from '../../game/raycast';
import { getRustCanaryKernel, loadRustCanaryWasm, onRustCanaryReady } from '../../services/rustCanaryWasm';
import {
  blockOffsetToLatLng,
  buildGeoAerialTourStops,
  buildSyntheticGeoDemoProfile,
  computeGeoPlaceApproachPoint,
  computeGeoTrackingVector,
  computeLiveGeoElevationM,
  findDiscoverableGeoPlace,
  type GeoAerialTourStop,
  type GeoWorldProfile,
  resolveGeoInitialTimeAndWeather,
} from '../../game/geoWorld';
import {
  type RenderBackendInfo,
  type RenderBackendKind,
  resolveRenderBackendInfo,
  TruthfulFpsTracker,
} from '../../game/renderPerf';
import type { GeoExplorerLocationInfo } from '../../components/GeoExplorerModal';
import { AdaptivePerformanceController } from '../../game/perfOptimizer';
import {
  computeChunkCacheLimit,
  computePureChunkMeshBudget,
  computeWorkerStreamingCaps,
  forEachConcentricCircularChunk,
  isChunkInCircularRadius,
  resolveHonestNearRadius,
} from '../../game/chunkStreaming';
import { AudioChannel, AudioSettings, getMovementSfxKind } from '../../game/audioMixer';
import {
  ACOUSTIC_ZONE_LABELS_RU,
  probeVoxelAcoustics,
  scanNearbyWorldEmitters,
  type AcousticProfile,
  type NearbyWorldEmitters,
} from '../../game/acoustics';
import {
  computeEffectiveBaseFov,
  computeMouseLookStep,
  loadPlayerSettings,
  type PlayerSettings,
  savePlayerSettings,
  shouldTriggerAutoJump,
} from '../../game/playerSettings';
import {
  createDefaultGameRules,
  GAME_RULES_META,
  type GameRuleId,
  type GameRulesState,
  normalizeGameRules,
} from '../../game/gamerules';
import {
  createDefaultPersistedStats,
  normalizePersistedStats,
  type PersistedWorldStats,
} from '../../game/worldStats';
import {
  type BlueprintId,
  BuildUndoHistory,
  computeBlueprintWorldBlocks,
  computeFillPlatformBlocks,
  computePyramidBlocks,
  computeSphereBlocks,
  resolvePickBlockAction,
  STRUCTURE_BLUEPRINTS,
  type WorldVoxelEdit,
} from '../../game/builderTools';
import { STARTER_KITS, type StarterKitId } from '../../game/kits';
import { stepRustCanaryFrame, syncRustCanaryStart } from '../../services/rustCanaryWasm';
import { clampPhotoFov, normalizePhotoTime } from '../../game/photoMode';
import { STATUS_EFFECT_META } from '../../game/statusEffects';
import {
  getWorldPresetConfig,
  normalizeWorldPreset,
  type WorldPresetId,
} from '../../game/worldPresets';
import {
  AdvancementDef,
  AdvancementId,
  computeDropThrowVelocity,
  getBlockInteractionHint,
  isInteractiveBlock,
  TOTAL_ADVANCEMENTS,
  tryUnlockAdvancement,
} from '../../game/advancements';
import { computeHeadingDegrees } from '../../game/hudPrefs';
import {
  ArmorLoadout,
  ArmorSlot,
  computeArmorTotals,
  computeMitigatedDamage,
  createEmptyArmorLoadout,
  equipArmorPiece,
  getArmorStats,
  isWearingElytra,
  MAX_ARMOR_DEFENSE,
  MAX_ARMOR_TOUGHNESS,
  sanitizeArmorLoadout,
} from '../../game/armor';
import {
  ChestStorageRecord,
  chestPosKey,
  deserializeChests,
  getOrCreateChestSlots,
  serializeChests,
} from '../../game/chestStorage';
import {
  ActiveStatusEffect,
  applyEnchantmentToStack,
  consumeItemDurability,
  EnchantmentId,
  EnchantOption,
  getEfficiencySpeedMultiplier,
  getSharpnessBonusDamage,
  hasStatusEffect,
  rollFortuneBonusCount,
  type StatusEffectId,
  tickStatusEffects,
  upsertStatusEffect,
} from '../../game/enchanting';
import {
  canTillBlock,
  isHoeItem,
  isWheatCropBlock,
  resolveLiquidReaction,
  rollCropHarvest,
  rollFishingCatch,
} from '../../game/farming';
import { getBlockEmission } from '../../game/lighting';
import {
  isMobLootKind,
  PickupFeedItem,
  rollMobLoot,
} from '../../game/mobLoot';
import { fastChunkKey } from '../../game/graphicsMath';
import {
  buildArrivalPortal,
  DimensionId,
  getGraphicsPresetConfig,
  GraphicsQuality,
  igniteNetherPortalAt,
} from '../../game/dimensions';
import { computeAnvilPreview, getDisplayItemName } from '../../game/anvil';
import {
  BeaconEffectId,
  computeBeaconPyramidTier,
  hasBeaconSkyAccess,
  isBeaconEffectUnlocked,
} from '../../game/beacon';
import {
  getCampfireCookResult,
  getMusicDiscInfo,
  isMusicDisc,
} from '../../game/jukebox';
import { isRailBlock } from '../../game/rails';
import {
  DIFFICULTY_STORAGE_KEY,
  type DifficultyId,
  getDifficultyConfig,
  parseStoredDifficulty,
  scaleHungerDrain,
  scaleIncomingDamage,
} from '../../game/difficulty';

export function updateShaderPackAndAtmosphereImpl_9_1(this: any, 
    dt: number,
    anchorX: number,
    anchorY: number,
    anchorZ: number,
    biome: BiomeType,
    underwater: boolean,
  ): void {
    const rawParams = computeShaderPackParams({
      enabled: this.shaderPackEnabled,
      mode: this.shaderMode,
      quality: this.graphicsQuality,
      dimension: this.dimension,
      daylight: this.sky.daylight,
      twilight: this.sky.twilight,
      weatherBlend: this.dimension === 'overworld' ? this.sky.weatherBlend : 0,
      underwater,
    });
    const params = applyColorGradeToShaderParams(rawParams, this.colorGrade);

    this.shaderPackUniform.value = params.enabled ? 1.0 : 0.0;
    this.vibrantStrengthUniform.value = params.vibrantStrength;
    this.v2StrengthUniform.value = params.v2Strength;
    this.pomDepthUniform.value = params.pomDepth * (this.texturesPbrReady ? 1.0 : 0.42);
    this.skyBounceUniform.value = params.skyBounceStrength;
    this.aerialScatterUniform.value = params.aerialScatter;
    this.pixelSpecularUniform.value = params.pixelSpecularStrength;
    this.waterReflectionUniform.value = params.waterReflectionStrength;
    this.causticsIntensityUniform.value = params.causticsIntensity;
    this.underwaterUniform.value = params.underwaterGrade;

    this.sky.getSkyColors(
      this.skyZenithColorUniform.value,
      this.skyHorizonColorUniform.value,
      this.sunGlowColorUniform.value,
    );
    const effectivePrecip: 'none' | 'rain' | 'snow' =
      this.sky.weather === 'rain'
        ? biome === 'Snowy Peaks'
          ? 'snow'
          : biome === 'Desert'
            ? 'none'
            : 'rain'
        : this.sky.weather === 'snow'
          ? 'snow'
          : 'none';
    this.wetnessUniform.value = computeSurfaceWetness(
      this.dimension === 'overworld' ? this.sky.weatherBlend : 0,
      effectivePrecip,
      this.dimension,
    );
    this.opaqueMaterial.emissiveIntensity = params.emissiveBoost;
    this.cutoutMaterial.emissiveIntensity = params.enabled ? Math.min(2.0, params.emissiveBoost * 0.88) : 1.05;
    this.sky.setShaderPackState(params.enabled, params.sunDiskHdrScale, params.vibrantStrength, params.neoStrength);

    // Project Sun direction into screen UV space for radial Volumetric God Rays & Foliage SSS
    this.camera.updateMatrixWorld();
    this.camera.getWorldDirection(_camDir);
    this.sky.getSunDirection(_sunDirScratch);
    this.sunDirUniform.value.copy(_sunDirScratch);
    const rayAlign = computeGodRayAlignment(_camDir, _sunDirScratch, params.godRaysBaseStrength);

    _sunProjScratch
      .copy(this.camera.position)
      .addScaledVector(_sunDirScratch, 460)
      .project(this.camera);
    const sunScreenX = _sunProjScratch.x * 0.5 + 0.5;
    const sunScreenY = _sunProjScratch.y * 0.5 + 0.5;
    const sunInFront = _sunProjScratch.z < 1.0;

    this.postPipeline.update(
      params,
      sunScreenX,
      sunScreenY,
      sunInFront ? rayAlign.strength : 0,
      this.waterTimeUniform.value,
    );

    const qualityCfg = getGraphicsPresetConfig(this.graphicsQuality);
    this.atmosphereParticles.update(
      dt,
      params.enabled && !qualityCfg.disableAtmosphereParticles,
      this.dimension,
      biome,
      this.sky.daylight,
      this.sky.twilight,
      this.dimension === 'overworld' ? this.sky.weatherBlend : 0,
      underwater,
      anchorX,
      anchorY,
      anchorZ,
      this.renderer.getPixelRatio(),
    );
  }

export function emitHudImpl_9_1(this: any, immediate: boolean): void {
    const miningProgress =
      this.miningBlockKey && Number.isFinite(this.miningDuration) && this.miningDuration > 0
        ? Math.min(1, this.miningElapsed / this.miningDuration)
        : 0;

    const rx = Math.round(this.player.x);
    const ry = Math.round(this.player.y);
    const rz = Math.round(this.player.z);
    const headingDeg = computeHeadingDegrees(this.player.yaw);
    const facing = getCardinalDirection(this.player.yaw);
    const biome = this.world.getBiomeAt(Math.floor(this.player.x), Math.floor(this.player.z));
    const timeLabel = this.sky.getTimeLabel();
    const hpR = Math.round(this.hp);
    const hungerR = Math.round(this.hunger);
    const oxyR = Math.round(this.oxygen);
    const bowCharge = this.bowCharging ? this.bowCharge : 0;
    const attackCharge = Math.max(0, 1 - this.attackCooldown / 0.55);
    const horseJump = this.horseSystem.activeJumpCharge;
    const targetBlockSig = this.currentTarget
      ? `${this.currentTarget.blockId}@${this.currentTarget.x},${this.currentTarget.y},${this.currentTarget.z}`
      : '0';
    const bossSig = this.activeBoss
      ? `${this.activeBoss.name}:${this.activeBoss.hp}:${this.activeBoss.phase ?? 1}:${this.activeBoss.armored ? 1 : 0}`
      : '';
    const activeBrewRaw =
      this.activeBrewingKey && this.brewingStands.has(this.activeBrewingKey)
        ? this.brewingStands.get(this.activeBrewingKey)!
        : null;
    const brewingSig = activeBrewRaw
      ? `${activeBrewRaw.fuelCharges}:${Math.round(activeBrewRaw.progressSec * 20)}:${activeBrewRaw.active ? 1 : 0}:${activeBrewRaw.ingredient?.id ?? 0}:${activeBrewRaw.bottles.map((b: any) => b?.id ?? 0).join(',')}`
      : '';
    const activeQuestEntry = this.questState.entries[this.questState.activeQuestId];
    const questSig = `${this.questState.activeQuestId}:${activeQuestEntry?.progress ?? 0}:${activeQuestEntry?.completed ? 1 : 0}:${activeQuestEntry?.claimed ? 1 : 0}:${this.questState.dynamicQuests.length}:${this.dungeonRegistry.discoveredIds.length}:${this.dungeonRegistry.clearedIds.length}`;
    const targetMobSig = this.targetMobInfo ? `${this.targetMobInfo.id}:${this.targetMobInfo.hp}` : '';
    const hitMarkerSig = this.hitMarkerTimer > 0.01 ? `${Math.round(this.hitMarkerTimer * 25)}:${this.hitMarkerCrit ? 1 : 0}` : '';
    const effectsSig =
      this.statusEffects.length > 0
        ? this.statusEffects.map((e: any) => `${e.id}:${Math.ceil(e.remainingSec)}`).join(',')
        : '';

    const ultraSnap = this.getUltraAssetStatus();
    const sig = `${this.appState}|${this.preloadProgress.ready ? 1 : 0}:${this.preloadProgress.percent}:${this.preloadProgress.stage}|${this.mode}|${this.difficulty}|${this.dimension}|${this.shaderMode}|${this.colorGrade}|${this.handheldLightLabel}|${this.neoCombat.streak}:${this.neoCombat.bestStreak}|${this.structuresBuilt}|${this.biomesVisited.size}|${this.biomeBannerRu ?? ''}|${rx},${ry},${rz}|${Math.round(headingDeg)}|${biome}|${timeLabel}|${this.sky.weather}|${this.sky.dayCount}|${hpR}|${hungerR}|${oxyR}|${targetBlockSig}|${Math.round(miningProgress * 50)}|${Math.round(bowCharge * 50)}|${Math.round(attackCharge * 50)}|${Math.round(this.damageFlash * 25)}|${Math.round(this.portalOverlay * 25)}|${Math.round(this.totemFlash * 20)}|${Math.round(this.darknessPulse * 20)}|${this.raid.active ? `${this.raid.wave}:${this.raid.remainingInWave}` : ''}|${this.chatOpen ? 1 : 0}:${this.chatMessages.length}|${this.mpConnected ? 1 : 0}:${this.mpPlayers.length}|${Math.round(horseJump * 50)}|${this.player.flying ? 1 : 0}${this.player.gliding ? 1 : 0}${this.player.headInWater ? 1 : 0}${this.player.inLava ? 1 : 0}${this.blockingWithShield ? 1 : 0}${this.spyglassZooming ? 1 : 0}${this.quickZooming ? 1 : 0}|${this.ridingBoatId ?? ''}:${this.ridingHorseId ?? ''}:${this.ridingMinecartId ?? ''}|${bossSig}|${brewingSig}|${questSig}|${targetMobSig}|${hitMarkerSig}|${effectsSig}|${this.pickupFeed.length}|${this.toastMessage ?? ''}|${this.activeBeaconAura ?? ''}|${this.unlockedAdvancements.size}|${this.lastReportedFps}|${this.backendInfo.kind}|${this.geoDiscoveredIds.size}|${this.geoTrackedPlaceId ?? ''}|${this.geoAerialTourActive ? this.geoAerialTourCaption ?? '1' : '0'}|${ultraSnap.texturesPbrEnabled ? 1 : 0}${ultraSnap.texturesPbrReady ? 1 : 0}${ultraSnap.ktx2BasisReady ? 1 : 0}${ultraSnap.modelsEnabled ? 1 : 0}:${ultraSnap.modelsLoaded}:${ultraSnap.flacEnabled ? 1 : 0}:${ultraSnap.flacLoaded}`;

    // Skip React re-render completely on periodic 10Hz ticks when zero visible HUD fields changed!
    if (!immediate && sig === this.lastHudSignature) {
      return;
    }
    this.lastHudSignature = sig;

    const targetHint = this.currentTarget
      ? getBlockInteractionHint(
          this.currentTarget.blockId,
          this.sky.isNight() || timeLabel === 'Sunset',
          this.openedChests.has(`${this.currentTarget.x},${this.currentTarget.y},${this.currentTarget.z}`),
        )
      : null;

    const armorTotals = computeArmorTotals(this.armor);

    const activeChestRaw = this.activeChestKey ? this.chestStorages.get(this.activeChestKey) ?? null : null;
    const activeBeaconInfo = this.activeBeaconPos
      ? {
          x: this.activeBeaconPos.x,
          y: this.activeBeaconPos.y,
          z: this.activeBeaconPos.z,
          tier: computeBeaconPyramidTier(
            this.boundGetBlock,
            this.activeBeaconPos.x,
            this.activeBeaconPos.y,
            this.activeBeaconPos.z,
          ),
          skyClear: hasBeaconSkyAccess(
            this.boundGetBlock,
            this.activeBeaconPos.x,
            this.activeBeaconPos.y,
            this.activeBeaconPos.z,
          ),
          effect: this.beaconSystem.getEffectAt(
            this.activeBeaconPos.x,
            this.activeBeaconPos.y,
            this.activeBeaconPos.z,
          ),
        }
      : null;
    const nowPlayingInfo = this.campfireJukebox.activeJukebox
      ? getMusicDiscInfo(this.campfireJukebox.activeJukebox.discId)
      : null;

    this.onHudUpdate({
      appState: this.appState,
      mode: this.mode,
      difficulty: this.difficulty,
      worldPreset: this.worldPreset,
      dimension: this.dimension,
      graphicsQuality: this.graphicsQuality,
      shaderPackEnabled: this.shaderPackEnabled,
      shaderMode: this.shaderMode,
      colorGrade: this.colorGrade,
      handheldLightLabel: this.handheldLightLabel,
      comboStreak: this.neoCombat.streak,
      comboBestStreak: this.neoCombat.bestStreak,
      comboLastCrit: this.neoCombat.lastCrit,
      structuresBuilt: this.structuresBuilt,
      biomesVisitedCount: this.biomesVisited.size,
      biomeBannerRu: this.biomeBannerRu,
      seed: this.world.seed,
      hp: hpR,
      maxHp: this.maxHp,
      hunger: Math.round(this.hunger),
      maxHunger: this.maxHunger,
      oxygen: Math.round(this.oxygen),
      maxOxygen: this.maxOxygen,
      armor: { ...this.armor },
      armorDefense: armorTotals.defense,
      maxArmorDefense: MAX_ARMOR_DEFENSE,
      armorToughness: armorTotals.toughness,
      maxArmorToughness: MAX_ARMOR_TOUGHNESS,
      xpLevel: this.xpLevel,
      xpProgress: this.xpProgress,
      selectedSlot: this.selectedSlot,
      inventory: this.inventory.map((s: any) =>
        s ? { ...s, enchants: s.enchants ? { ...s.enchants } : undefined } : null,
      ),
      offhandSlot: this.offhandSlot
        ? {
            ...this.offhandSlot,
            enchants: this.offhandSlot.enchants ? { ...this.offhandSlot.enchants } : undefined,
          }
        : null,
      x: rx,
      y: ry,
      z: rz,
      facing,
      headingDeg,
      biome,
      timeLabel,
      timeOfDay: this.sky.timeOfDay,
      weather: this.sky.weather,
      cameraView: this.cameraView,
      dayCount: this.sky.dayCount,
      flying: this.player.flying,
      gliding: this.player.gliding,
      underwater: this.player.headInWater,
      inLava: this.player.inLava,
      blockingWithShield: this.blockingWithShield,
      ridingBoat: this.ridingBoatId !== null,
      ridingHorse: this.horseSystem.isRiding,
      ridingMinecart: this.ridingMinecartId !== null,
      horseJumpCharge: this.horseSystem.activeJumpCharge,
      spyglassZooming: this.spyglassZooming,
      quickZooming: this.quickZooming,
      nowPlayingDisc: nowPlayingInfo ? `${nowPlayingInfo.title} — ${nowPlayingInfo.subtitle}` : null,
      activeBeacon: activeBeaconInfo,
      beaconEffect: this.activeBeaconAura,
      bowCharge: this.bowCharging ? this.bowCharge : 0,
      attackCharge: Math.max(0, 1 - this.attackCooldown / 0.55),
      portalOverlay: this.portalOverlay,
      activeBoss: this.activeBoss,
      targetMob: this.targetMobInfo ? { ...this.targetMobInfo } : null,
      hitMarker: Math.min(1, this.hitMarkerTimer / 0.24),
      hitMarkerCrit: this.hitMarkerCrit,
      statusEffects: this.statusEffects.map((e: any) => ({ ...e })),
      activeChestSlots: activeChestRaw
        ? activeChestRaw.map((s: any) =>
            s ? { ...s, enchants: s.enchants ? { ...s.enchants } : undefined } : null,
          )
        : null,
      activeEnchantBookshelves: this.activeEnchantBookshelves,
      damageFlash: this.damageFlash,
      pointerLocked: this.pointerLocked,
      targetBlockId: this.currentTarget ? this.currentTarget.blockId : null,
      targetBlockName: this.currentTarget ? tItemName(this.currentTarget.blockId) : null,
      targetBlockPos: this.currentTarget
        ? { x: this.currentTarget.x, y: this.currentTarget.y, z: this.currentTarget.z }
        : null,
      targetInteractionHint: targetHint,
      arrowCount: countItemInInventory(this.inventory, BlockId.Arrow),
      miningProgress,
      blocksMined: this.blocksMined,
      blocksPlaced: this.blocksPlaced,
      mobsDefeated: this.mobsDefeated,
      gameRules: { ...this.gameRules },
      stats: { ...this.worldStats },
      lastDeathPos: this.lastDeathPos ? { ...this.lastDeathPos } : null,
      undoDepth: this.buildUndoHistory.size,
      usingCraftingTable: this.usingCraftingTable,
      hasCustomSpawn: this.customSpawn !== null,
      muted: this.sound.muted,
      audioSettings: this.sound.getSettings(),
      sound2Enabled: this.sound.isSound2Enabled(),
      acousticZoneLabel: this.cachedAcousticProfile.labelRu,
      audioQualityLabel: this.sound.getAudioQualitySpec().badgeLabel,
      playerSettings: { ...this.playerSettings },
      renderDistance: this.renderDistance,
      toastMessage: this.toastMessage,
      advancementBanner: this.advancementBanner,
      advancementsUnlocked: this.unlockedAdvancements.size,
      advancementsTotal: TOTAL_ADVANCEMENTS,
      unlockedAdvancementIds: Array.from(this.unlockedAdvancements),
      pickupFeed: this.pickupFeed.map((item: any) => ({ ...item, targetSlots: [...item.targetSlots] })),
      hotbarPulseTokens: [...this.hotbarPulseTokens],
      backpackPulseToken: this.backpackPulseToken,
      raid: { ...this.raid },
      totemFlash: this.totemFlash,
      darknessPulse: this.darknessPulse,
      conduitActive: this.conduitActive,
      heroOfVillage: hasStatusEffect(this.statusEffects, 'hero_of_village'),
      chatOpen: this.chatOpen,
      chatMessages: [...this.chatMessages],
      waypoints: [...this.waypoints],
      fps: this.lastReportedFps,
      frameTimeMs: this.lastReportedFrameMs,
      renderBackend: this.backendInfo.kind,
      renderBackendLabel: this.backendInfo.adapterLabel,
      isSoftwareRenderer: this.backendInfo.isSoftware,
      ultraAssets: ultraSnap,
      preloadProgress: { ...this.preloadProgress },
      activeBrewingStand:
        this.activeBrewingKey && this.brewingStands.has(this.activeBrewingKey)
          ? cloneBrewingStandState(this.brewingStands.get(this.activeBrewingKey)!)
          : null,
      questState: this.questState,
      nearestDungeon:
        this.dimension === 'overworld'
          ? (() => {
              const d = findNearestDungeonCrypt(
                this.overworldWorld.seed,
                this.player.x,
                this.player.z,
                this.dungeonRegistry.clearedIds,
              );
              return d
                ? {
                    id: d.id,
                    nameRu: d.nameRu,
                    x: d.entranceX,
                    y: d.floorY + 1,
                    z: d.entranceZ,
                    distance: Math.round(d.distance),
                  }
                : null;
            })()
          : null,
      discoveredDungeonsCount: this.dungeonRegistry.discoveredIds.length,
      geoLocation:
        this.geoProfile && this.dimension === 'overworld'
          ? (() => {
              const liveLatLng = blockOffsetToLatLng(
                this.geoProfile.centerLat,
                this.geoProfile.centerLng,
                this.player.x,
                this.player.z,
                this.geoProfile.metersPerBlock,
              );
              const liveElev = computeLiveGeoElevationM(
                this.geoProfile,
                this.player.x,
                this.player.y,
                this.player.z,
              );
              const tracked = this.geoTrackedPlaceId
                ? this.geoProfile.places.find((p: any) => p.id === this.geoTrackedPlaceId) ?? null
                : null;
              const trackedVec = tracked
                ? computeGeoTrackingVector(
                    this.player.x,
                    this.player.z,
                    tracked,
                    this.geoProfile.metersPerBlock,
                  )
                : null;
              return {
                placeName: this.geoProfile.placeName,
                address: this.geoProfile.address,
                lat: liveLatLng.lat,
                lng: liveLatLng.lng,
                elevationM: liveElev,
                realElevationM: liveElev,
                minElevationM: Math.round(this.geoProfile.minElevationM),
                maxElevationM: Math.round(this.geoProfile.maxElevationM),
                metersPerBlock: this.geoProfile.metersPerBlock,
                radiusBlocks: this.geoProfile.radiusBlocks,
                archStyle: this.geoProfile.archStyle,
                urbanDensity: this.geoProfile.urbanDensity,
                placesCount: this.geoProfile.places.length,
                places: this.geoProfile.places,
                discoveredIds: Array.from(this.geoDiscoveredIds),
                trackedPlace: trackedVec,
                aerialTourActive: this.geoAerialTourActive,
                aerialTourCaption: this.geoAerialTourCaption,
                hasRoute: this.geoProfile.routePoints.length >= 2,
                routeSummary: this.geoProfile.routeSummary,
                weatherText: this.geoProfile.environment?.conditionText ?? null,
                temperatureC: this.geoProfile.environment?.temperatureC ?? null,
                localTimeLabel: this.geoProfile.environment?.localTimeLabel ?? null,
                conditionText: this.geoProfile.environment?.conditionText ?? null,
              };
            })()
          : null,
      multiplayer: {
        connected: this.mpConnected,
        roomId: this.mpRoomId,
        roomSeed: this.mpRoomSeed,
        playerName: this.mpPlayerName,
        errorMessage: this.mpError,
        players: [...this.mpPlayers],
      },
    });
  }

export function disposeImpl_9_1(this: any): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.resizeObserver.disconnect();

    this.inputBindings?.unbind();

    this.chunkWorkers.dispose();
    for (const rec of this.chunkMeshes.values()) {
      this.disposeChunkMesh(rec);
    }
    this.chunkMeshes.clear();
    this.distantHorizons.dispose();
    this.clearDrops();
    this.clearPrimedTnts();
    this.projectileSystem.dispose();
    this.vehicleSystem.clearAll();
    this.clearBeaconBeams();
    this.clearGeoPlaceMarkers();
    this.ultraModels.dispose();
    this.ktx2Basis.dispose();
    this.stopActiveJukebox(false);
    this.mobs.clearAll();
    this.companion.dispose();
    this.multiplayer?.dispose();
    this.endBoss.dispose();
    this.particleSystem.dispose();
    this.weatherSystem.dispose();
    this.atmosphereParticles.dispose();
    this.postPipeline.dispose();
    this.avatar.dispose();
    this.sky.dispose();
    this.sound.dispose();

    this.scene.environment?.dispose();
    this.atlasColorTexture.dispose();
    this.atlasBumpTexture.dispose();
    this.atlasNormalTexture.dispose();
    this.atlasRoughnessTexture.dispose();
    this.atlasMetalnessTexture.dispose();
    this.atlasEmissiveTexture.dispose();
    this.opaqueMaterial.dispose();
    this.cutoutMaterial.dispose();
    this.waterMaterial.dispose();
    this.baseOpaqueMaterial.dispose();
    this.baseCutoutMaterial.dispose();
    this.baseWaterMaterial.dispose();
    this.crackTextures.forEach((t: any) => t.dispose());
    this.heldItemTextures.forEach((t: any) => t.dispose());
    this.heldItemTextures.clear();
    this.dropSystem.dispose();

    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }

