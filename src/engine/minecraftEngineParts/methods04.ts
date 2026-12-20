import { type GameMode } from '../MinecraftEngine';
import { DimensionId } from '../../game/dimensions';
import { END_ARRIVAL_Z } from '../../game/endDimension';
import { END_ISLAND_BASE_Y } from '../../game/endDimension';
import { GraphicsQuality } from '../../game/dimensions';
import { MAX_RENDER_DISTANCE } from '../../game/distantHorizons';
import { MIN_RENDER_DISTANCE } from '../../game/distantHorizons';
import { SEA_LEVEL } from '../../game/world';
import { VoxelWorld } from '../../game/world';
import { WorldWaypoint, saveWaypoints } from '../../game/expansions';
import { buildArrivalPortal } from '../../game/dimensions';
import { createInitialEndDragonState } from '../../game/endDimension';
import { createNeoCombatState } from '../../game/neoCombat';
import { evaluateNeoJournal } from '../../game/neoQuests';
import { getGraphicsPresetConfig } from '../../game/dimensions';
import { type ShaderMode } from '../../game/shaderPack';
import { worldToChunk } from '../../game/world';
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

export function setShaderModeImpl_4_1(this: any, mode: ShaderMode, notify = true): void {
    this.shaderMode = mode;
    const enabled = mode !== 'off';
    this.shaderPackEnabled = enabled;
    this.consecutiveZeroDrawFrames = 0;
    this.applyTerrainMaterialMode(!enabled);
    this.shaderPackUniform.value = enabled ? 1.0 : 0.0;
    this.vibrantStrengthUniform.value = mode === 'vibrant' || mode === 'neo' || mode === 'v2' ? 1.0 : 0.0;
    this.v2StrengthUniform.value = mode === 'v2' ? 1.0 : 0.0;
    this.postPipeline.setEnabled(enabled);
    if (!enabled) {
      this.pomDepthUniform.value = 0;
      this.causticsIntensityUniform.value = 0;
      this.underwaterUniform.value = 0;
      this.skyBounceUniform.value = 0;
      this.aerialScatterUniform.value = 0;
      this.pixelSpecularUniform.value = 0;
      this.waterReflectionUniform.value = 0;
      this.opaqueMaterial.emissiveIntensity = 1.15;
      this.cutoutMaterial.emissiveIntensity = 1.05;
      this.renderer.toneMappingExposure = 1.08;
      this.sky.setShaderPackState(false, 1.0, 0, 0);
    }
    this.syncDocumentState();
    if (notify) {
      const label =
        mode === 'v2'
          ? `Графика V2 (${this.texturesPbrTier} POM) ВКЛ`
          : mode === 'neo'
            ? 'Шейдеры Neo 2.0 ВКЛ'
            : mode === 'vibrant'
              ? 'Шейдеры+: Vibrant Visuals ВКЛ'
              : mode === 'standard'
                ? 'Шейдеры: BSL ВКЛ'
                : 'Шейдеры: ВЫКЛ';
      this.showToast(label);
      this.emitHud(true);
    }
  }

export function checkNeoJournalCompletionsImpl_4_1(this: any): void {
    const summary = evaluateNeoJournal({
      blocksMined: this.blocksMined,
      blocksPlaced: this.blocksPlaced,
      mobsDefeated: this.mobsDefeated,
      distanceMeters: this.worldStats.distanceWalked,
      biomesVisitedCount: this.biomesVisited.size,
      structuresBuilt: this.structuresBuilt,
      bestComboStreak: this.neoCombat.bestStreak,
      advancementsUnlocked: this.unlockedAdvancements.size,
    });
    for (const ch of summary.challenges) {
      if (ch.completed && !this.completedNeoChallenges.has(ch.id)) {
        this.completedNeoChallenges.add(ch.id);
        this.xpLevel += ch.rewardXpLevels;
        this.sound.playAdvancement();
        this.showToast(`Испытание Neo: ${ch.titleRu} (+${ch.rewardXpLevels} ур. опыта)`);
      }
    }
  }

export function setRenderDistanceImpl_4_1(this: any, chunks: number): void {
    this.renderDistance = Math.max(MIN_RENDER_DISTANCE, Math.min(MAX_RENDER_DISTANCE, Math.round(chunks)));
    this.chunksFullyStreamed = false;
    this.streamShellCursor = 0;
    this.lastStreamChunkX = 999999; // Force boundary eviction & pure Rust voxel streaming from inner ring
    getRustCanaryKernel()?.setRenderDistance(this.renderDistance);
    this.syncFogDistance();
    // Zero fake LOD rings — always stream 100% pure Rust WASM voxel chunks!
    this.chunkWorkers.invalidateLodJobs();
    this.distantHorizons.clear();
    if (this.preloadProgress.ready && this.chunkWorkers.isAvailable) {
      this.streamChunks();
    }
    this.emitHud(true);
  }

export function applyGraphicsQualityImpl_4_1(this: any, quality: GraphicsQuality, notify = true): void {
    this.graphicsQuality = quality;
    const cfg = getGraphicsPresetConfig(quality);
    const allowShadows = cfg.shadows && !this.isSoftwareGl;
    // Full 32-chunk render distance works smoothly everywhere thanks to Distant Horizons LOD!
    this.renderDistance = cfg.renderDistance;
    this.lastStreamChunkX = 999999;
    this.basePixelRatio = this.isSoftwareGl
      ? Math.min(1, cfg.pixelRatioCap)
      : Math.min(window.devicePixelRatio, cfg.pixelRatioCap);
    this.appliedDprScale = this.perfController.getBudgets().dprScale;
    const minDpr = Math.min(0.65, this.basePixelRatio);
    this.renderer.setPixelRatio(
      this.isSoftwareGl
        ? this.basePixelRatio
        : Math.max(minDpr, this.basePixelRatio * this.appliedDprScale),
    );
    if (cfg.disableShaders) {
      this.setShaderMode('off', false);
    }
    this.postPipeline.setBloomResolutionScale(
      quality === 'ultra_lite' || quality === 'low' || quality === 'medium' ? 0.22 : 0.28,
    );
    this.postPipeline.setSize(
      this.container.clientWidth || window.innerWidth,
      this.container.clientHeight || window.innerHeight,
    );
    const cappedParticleScale = Math.min(this.perfController.getBudgets().particleScale, cfg.particleDensityCap);
    this.particleSystem.setDensityScale(cappedParticleScale);
    this.weatherSystem.setDensityScale(cappedParticleScale);
    this.atmosphereParticles.setDensityScale(cfg.disableAtmosphereParticles ? 0 : cappedParticleScale);
    this.renderer.shadowMap.enabled = allowShadows;
    this.sky.sunLight.shadow.needsUpdate = allowShadows;
    this.shadowDirty = true;
    this.scene.environmentIntensity = cfg.environmentIntensity;
    this.swayEnabledUniform.value = cfg.foliageSway ? 1.0 : 0.0;
    this.sky.setGraphicsQuality(cfg, this.isSoftwareGl);
    this.chunksFullyStreamed = false;
    this.syncFogDistance();
    const pcx = worldToChunk(Math.floor(this.player.x));
    const pcz = worldToChunk(Math.floor(this.player.z));
    for (const rec of this.chunkMeshes.values()) {
      const adx = Math.abs(rec.cx - pcx);
      const adz = Math.abs(rec.cz - pcz);
      const cast = allowShadows && adx <= 3 && adz <= 3;
      const recv = allowShadows && adx <= 4 && adz <= 4;
      if (rec.opaqueMesh) {
        rec.opaqueMesh.castShadow = cast;
        rec.opaqueMesh.receiveShadow = recv;
      }
      if (rec.cutoutMesh) {
        rec.cutoutMesh.castShadow = cast;
        rec.cutoutMesh.receiveShadow = recv;
      }
    }
    if (notify) {
      const qLabel =
        quality === 'ultra_lite'
          ? 'Ультра лайт'
          : quality === 'low'
            ? 'Низкое'
            : quality === 'medium'
              ? 'Среднее'
              : quality === 'high'
                ? 'Высокое'
                : 'Ультра';
      this.showToast(`Качество графики: ${qLabel}`);
      this.emitHud(true);
    }
  }

export function switchDimensionImpl_4_1(this: any, target: DimensionId): void {
    // Unload active dimension's meshes, entities, drops, boats
    this.chunkWorkers.invalidateAll();
    for (const rec of this.chunkMeshes.values()) {
      this.disposeChunkMesh(rec);
    }
    this.chunkMeshes.clear();
    this.distantHorizons.clear();
    this.clearDrops();
    this.clearPrimedTnts();
    this.clearArrows();
    this.clearBoats();
    this.clearMinecarts();
    this.clearBeaconBeams();
    this.dismountHorse();
    this.stopActiveJukebox(false);
    this.campfireJukebox.clearCampfires();
    this.fluids.clear();
    this.redstone.clear();
    this.worldSim.resetTimers();
    this.mobs.clearAll();
    this.endBoss.clearDimensionProjectiles();
    this.activeBoss = null;
    this.portalTimer = 0;
    this.portalOverlay = 0;
    this.portalCooldown = 3.5;

    this.dimension = target;
    this.overworldWorld.setActiveRustWorld(false);
    this.netherWorld.setActiveRustWorld(false);
    this.endWorld.setActiveRustWorld(false);
    this.world =
      target === 'nether'
        ? this.netherWorld
        : target === 'end'
          ? this.endWorld
          : this.overworldWorld;
    this.world.setActiveRustWorld(true);
    this.multiplayer?.setActiveDimension(target);

    if (target === 'nether') {
      this.endBoss.syncDragon(this.endDragon, false);
      // Ensure arrival chunks exist and carve guaranteed-safe Obsidian platform & return portal
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          this.world.getChunk(dx, dz);
        }
      }
      const landing = this.netherArrivalBuilt
        ? { x: 4.0, y: 27.1, z: 6.2 }
        : buildArrivalPortal(this.world, 4, 26, 4);
      this.netherArrivalBuilt = true;
      this.player.x = landing.x;
      this.player.y = landing.y;
      this.player.z = landing.z;
      this.player.yaw = -Math.PI * 0.46;
      this.player.pitch = -0.06;
      this.player.vx = 0;
      this.player.vy = 0;
      this.player.vz = 0;
      this.player.gliding = false;
      this.mobs.spawnInitialNetherMobs(this.world);
      this.unlockAdvancement('enter_nether');
      this.showToast('Вы вошли в Незер · Ищите Крепость Незера на востоке!');
    } else if (target === 'end') {
      // Preload the entire floating End Stone island + Obsidian spires & Bedrock Exit Fountain
      for (let dz = -2; dz <= 2; dz++) {
        for (let dx = -2; dx <= 2; dx++) {
          this.world.getChunk(dx, dz);
        }
      }
      this.player.x = 0.5;
      this.player.y = END_ISLAND_BASE_Y + 1.15;
      this.player.z = END_ARRIVAL_Z + 0.5;
      this.player.yaw = 0; // Look straight North (-Z) toward the spires, crystals & Ender Dragon!
      this.player.pitch = 0.12;
      this.player.vx = 0;
      this.player.vy = 0;
      this.player.vz = 0;
      this.player.gliding = false;
      this.mobs.spawnInitialEndMobs(this.world);
      this.endBoss.syncDragon(this.endDragon, true);
      if (this.endDragon.phase !== 'dead') {
        this.activeBoss = {
          name: 'Дракон Края',
          hp: Math.ceil(this.endDragon.hp),
          maxHp: this.endDragon.maxHp,
        };
      }
      this.unlockAdvancement('enter_end');
      this.sound.playDragonRoar();
      this.showToast('Вы вошли в Край · Уничтожьте Кристаллы Края и победите Дракона!');
    } else {
      this.endBoss.syncDragon(this.endDragon, false);
      const spawn = this.customSpawn ?? this.overworldWorld.findSafeSpawn();
      this.player.x = spawn.x;
      this.player.y = spawn.y;
      this.player.z = spawn.z;
      this.player.vx = 0;
      this.player.vy = 0;
      this.player.vz = 0;
      this.player.gliding = false;
      this.mobs.spawnInitialPassiveMobs(this.world, spawn.x, spawn.z);
      this.showToast('Возвращение в Обычный мир!');
    }

    this.geoMarkers.setVisible(target === 'overworld');
    this.ultraModels.setDimensionActive(target === 'overworld');
    this.rebuildInitialChunks();
    this.sound.playAdvancement();
    this.spawnParticles(this.player.x, this.player.y + 1.1, this.player.z, '#c084fc', 24);
    this.syncDocumentState();
    this.emitHud(true);
  }

export function setTrackedGeoPlaceImpl_4_1(this: any, placeId: string | null): void {
    if (!this.geoProfile) return;
    this.geoTrackedPlaceId = placeId;
    this.geoMarkers.setTrackedPlace(placeId);
    if (placeId) {
      const target = this.geoProfile.places.find((p: any) => p.id === placeId);
      if (target) {
        this.showToast(`GPS-луч наведён: ${target.name}`);
      }
    } else {
      this.showToast('GPS-луч отключён');
    }
    this.emitHud(true);
  }

export function teleportToGeoPlaceImpl_4_1(this: any, placeId: string): void {
    if (!this.geoProfile) return;
    const place = this.geoProfile.places.find((p: any) => p.id === placeId);
    if (!place) return;
    this.geoAerialTourActive = false;
    this.geoAerialTourCaption = null;
    if (this.dimension !== 'overworld') {
      this.switchDimension('overworld');
    }
    const approach = computeGeoPlaceApproachPoint(place);
    const groundY = this.overworldWorld.getSurfaceHeightAt(approach.x, approach.z);
    this.player.x = approach.x + 0.5;
    this.player.y = Math.max(groundY + 1.5, SEA_LEVEL + 2);
    this.player.z = approach.z + 0.5;
    this.player.yaw = approach.yaw;
    this.player.pitch = 0.14;
    this.player.vx = 0;
    this.player.vy = 0;
    this.player.vz = 0;
    this.geoDiscoveredIds.add(place.id);
    this.geoMarkers.markPlaceDiscovered(place.id);
    this.showToast(`Телепорт: ${place.name}`);
    this.emitHud(true);
  }

export function toggleGeoAerialTourImpl_4_1(this: any): void {
    if (!this.geoProfile || this.dimension !== 'overworld') return;
    if (this.geoAerialTourActive) {
      this.geoAerialTourActive = false;
      this.geoAerialTourCaption = null;
      this.showToast('3D-облёт района остановлен');
      this.emitHud(true);
      return;
    }
    this.geoAerialTourStops = buildGeoAerialTourStops(this.geoProfile);
    this.geoAerialTourTime = 0;
    this.geoAerialTourActive = this.geoAerialTourStops.length > 0;
    this.geoAerialTourCaption = this.geoAerialTourStops[0]?.caption ?? null;
    if (this.geoAerialTourActive) {
      this.showToast('Запущен 3D-облёт района (нажмите WASD для выхода)');
    }
    this.emitHud(true);
  }

export function resetWorldWithSeedImpl_4_1(this: any, 
    seed: string,
    mode: GameMode = this.mode,
    geoProfile?: GeoWorldProfile,
    worldPreset?: WorldPresetId,
  ): void {
    this.chunkWorkers.invalidateAll();
    for (const rec of this.chunkMeshes.values()) {
      this.disposeChunkMesh(rec);
    }
    this.chunkMeshes.clear();
    this.distantHorizons.clear();
    this.clearDrops();
    this.clearPrimedTnts();
    this.clearArrows();
    this.clearBoats();
    this.clearMinecarts();
    this.clearBeaconBeams();
    this.clearGeoPlaceMarkers();
    this.dismountHorse();
    this.stopActiveJukebox(false);
    this.campfireJukebox.clearCampfires();
    this.particleSystem.clear();
    this.openedChests.clear();
    this.chestStorages.clear();
    this.activeChestKey = null;
    this.activeBeaconPos = null;
    this.statusEffects = [];
    this.unlockedAdvancements.clear();
    this.advancementBanner = null;
    this.advancementBannerTimer = 0;
    this.pickupFeed = [];
    this.hotbarPulseTokens = new Array(HOTBAR_SIZE).fill(0);
    this.backpackPulseToken = 0;
    this.mobs.clearAll();
    this.endBoss.clearDimensionProjectiles();
    this.activeBoss = null;
    this.portalTimer = 0;
    this.portalCooldown = 0;
    this.portalOverlay = 0;
    this.netherArrivalBuilt = false;
    this.endDimensionSystem.resetForNewWorld();
    this.worldSim.resetTimers();
    this.buildUndoHistory.clear();
    this.lastDeathPos = null;

    this.mode = mode;
    this.geoProfile = geoProfile ?? null;
    this.geoDiscoveredIds.clear();
    this.geoTrackedPlaceId = null;
    this.geoAerialTourActive = false;
    this.geoAerialTourStops = [];
    this.geoAerialTourTime = 0;
    this.geoAerialTourCaption = null;
    this.worldPreset = geoProfile
      ? 'default'
      : normalizeWorldPreset(worldPreset ?? this.worldPreset);
    this.overworldWorld.setActiveRustWorld(false);
    this.netherWorld.setActiveRustWorld(false);
    this.endWorld.setActiveRustWorld(false);
    this.overworldWorld = new VoxelWorld(seed, 'overworld', geoProfile, this.worldPreset);
    this.netherWorld = new VoxelWorld(`${seed}-NETHER`, 'nether');
    this.endWorld = new VoxelWorld(`${seed}-END`, 'end');
    this.endDragon = createInitialEndDragonState(END_ISLAND_BASE_Y);
    this.endBoss.syncDragon(this.endDragon, false);
    this.world = this.overworldWorld;
    this.world.setActiveRustWorld(true);
    this.dimension = 'overworld';
    const spawn = this.world.findSafeSpawn();
    this.player = createInitialPlayerState(spawn.x, spawn.y, spawn.z, spawn.yaw);
    this.customSpawn = null;
    this.inventory = createStarterInventory(mode === 'creative');
    this.offhandSlot = null;
    this.armor = createEmptyArmorLoadout();
    this.armorEnchants = {};
    this.avatar.updateArmor(this.armor);
    this.avatar.updateOffhand(null);
    this.selectedSlot = 0;
    this.hp = this.maxHp;
    this.hunger = this.maxHunger;
    this.oxygen = this.maxOxygen;
    this.xpLevel = 0;
    this.xpProgress = 0;
    this.blocksMined = 0;
    this.blocksPlaced = 0;
    this.mobsDefeated = 0;
    this.structuresBuilt = 0;
    this.biomesVisited.clear();
    this.biomesVisited.add(this.world.getBiomeAt(Math.floor(spawn.x), Math.floor(spawn.z)));
    this.lastVisitedBiome = this.world.getBiomeAt(Math.floor(spawn.x), Math.floor(spawn.z));
    this.biomeBannerRu = null;
    this.biomeBannerTimer = 0;
    this.neoCombat = createNeoCombatState();
    this.completedNeoChallenges.clear();
    this.gameRules = createDefaultGameRules();
    this.worldStats = createDefaultPersistedStats();
    if (geoProfile) {
      const initialEnv = resolveGeoInitialTimeAndWeather(geoProfile);
      this.sky.timeOfDay = initialEnv.timeOfDay;
      this.sky.setWeather(initialEnv.weather, true);
    } else {
      this.sky.timeOfDay = 0.22;
      this.sky.setWeather('clear', true);
    }
    this.sky.dayCount = 1;
    this.weatherSystem.clear();

    this.rebuildInitialChunks();
    this.mobs.spawnInitialPassiveMobs(this.world, spawn.x, spawn.z);
    this.ultraModels.reanchor(
      spawn.x,
      spawn.z,
      (x: any, z: any) => this.overworldWorld.findHighestSolidY(x, z),
    );
    this.ultraModels.setDimensionActive(this.dimension === 'overworld');

    if (geoProfile) {
      this.rebuildGeoPlaceMarkers(geoProfile);
      // Tilt spawn view gently upward so the hero landmark tower, glowing beacon & 3D holographic sign frame cleanly
      if (geoProfile.places.length > 0) {
        this.player.pitch = 0.24;
      }

      // Populate named Overworld waypoints for every real Google Maps place built into this world
      const nonGeoWaypoints = this.waypoints.filter((w: any) => !w.id.startsWith('geo-'));
      const centerNorm = geoProfile.placeName.trim().toLowerCase();
      const hasMatchingPlace = geoProfile.places.some(
        (p) => p.name.trim().toLowerCase() === centerNorm,
      );
      const centerWaypoint: WorldWaypoint[] = hasMatchingPlace
        ? []
        : [
            {
              id: `geo-center-${Date.now()}`,
              name: geoProfile.placeName.slice(0, 24),
              x: 0,
              y: Math.round(spawn.y),
              z: 0,
              dimension: 'overworld',
              color: '#facc15',
            },
          ];
      const geoWaypoints: WorldWaypoint[] = [
        ...centerWaypoint,
        ...geoProfile.places.map((p, idx) => {
          const py = Math.max(SEA_LEVEL + 2, this.overworldWorld.getSurfaceHeightAt(p.x, p.z) + 2);
          return {
            id: `geo-place-${Date.now()}-${idx}`,
            name: p.name.slice(0, 24),
            x: p.x,
            y: py,
            z: p.z,
            dimension: 'overworld' as const,
            color: p.color,
          };
        }),
      ];
      this.waypoints = [...nonGeoWaypoints, ...geoWaypoints].slice(-60);
      saveWaypoints(this.waypoints);

      const elevText = geoProfile.hasRealElevation
        ? `рельеф ${Math.round(geoProfile.minElevationM)}…${Math.round(geoProfile.maxElevationM)} м`
        : 'рельеф местности';
      const routeText = geoProfile.routePoints.length >= 2 ? ', дорога по маршруту проложена' : '';
      const envPart =
        geoProfile.syncEnvironment && geoProfile.environment
          ? `, время ${geoProfile.environment.localTimeLabel}${
              typeof geoProfile.environment.temperatureC === 'number'
                ? ` (${geoProfile.environment.temperatureC > 0 ? '+' : ''}${Math.round(geoProfile.environment.temperatureC)}°C)`
                : ''
            }`
          : '';
      const summary = `Построен 3D-мир «${geoProfile.placeName}»: ${elevText}, объектов рядом: ${geoProfile.places.length}${routeText}${envPart}. Нажмите M для карты объектов!`;
      this.pushSystemChat(summary);
      this.showToast(`3D-мир «${geoProfile.placeName}» построен (${geoProfile.places.length} мест рядом)!`);
    }
    this.updateHeldViewmodel();
    this.emitHud(true);
  }

