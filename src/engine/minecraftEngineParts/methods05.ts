import { _camDir, _eyeOriginScratch } from '../MinecraftEngine';
import { InputBindingSystem } from '../systems/inputBindingSystem';
import { advanceRaidOnMobKilled } from '../../game/expansions';
import { createNeoCombatState } from '../../game/neoCombat';
import { damageEnderDragon } from '../../game/endDimension';
import { evaluateAerialCrit } from '../../game/neoCombat';
import { getItemIconUrl } from '../textures';
import { getTileUVRect } from '../textures';
import { isSwordItem } from '../../game/gameplayPolish';
import { normalizeColorGrade } from '../../game/neoRemaster';
import { registerCombatHit } from '../../game/neoCombat';
import { tItemName } from '../../game/i18n';
import { type SavedWorldData } from '../systems/savePersistence';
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

export function exportWorldSnapshotImpl_5_1(this: any): SavedWorldData {
    return {
      seed: this.world.seed,
      mode: this.mode,
      difficulty: this.difficulty,
      worldPreset: this.worldPreset,
      colorGrade: this.colorGrade,
      structuresBuilt: this.structuresBuilt,
      biomesVisited: Array.from(this.biomesVisited),
      bestComboStreak: this.neoCombat.bestStreak,
      player: {
        x: this.player.x,
        y: this.player.y,
        z: this.player.z,
        yaw: this.player.yaw,
        pitch: this.player.pitch,
      },
      spawnPoint: this.customSpawn ?? undefined,
      weather: this.sky.weather,
      openedChests: Array.from(this.openedChests),
      chests: serializeChests(this.chestStorages),
      advancements: Array.from(this.unlockedAdvancements),
      hp: this.hp,
      hunger: this.hunger,
      xpLevel: this.xpLevel,
      xpProgress: this.xpProgress,
      timeOfDay: this.sky.timeOfDay,
      dayCount: this.sky.dayCount,
      inventory: this.inventory,
      offhandSlot: this.offhandSlot,
      beacons: this.beaconSystem.exportAll(),
      armor: { ...this.armor },
      selectedSlot: this.selectedSlot,
      blocksMined: this.blocksMined,
      blocksPlaced: this.blocksPlaced,
      mobsDefeated: this.mobsDefeated,
      gameRules: { ...this.gameRules },
      stats: { ...this.worldStats },
      modifications: this.world.exportModifications(),
      brewingStands: serializeBrewingStands(this.brewingStands),
      dungeons: this.dungeonRegistry,
      quests: this.questState,
    };
  }

export function importWorldSnapshotImpl_5_1(this: any, data: SavedWorldData, toastLabel?: string): boolean {
    try {
      this.gdriveOpenedFromTitle = false;
      this.gsheetsOpenedFromTitle = false;
      this.gmailOpenedFromTitle = false;
      this.gmapsOpenedFromTitle = false;
      this.workspaceOpenedFromTitle = false;
      this.resetWorldWithSeed(
        data.seed || 'MINECRAFT-42',
        data.mode || 'survival',
        undefined,
        normalizeWorldPreset(data.worldPreset),
      );
      this.world.importModifications(data.modifications || []);
      for (const chunk of this.world.getLoadedChunks()) {
        if (chunk.dirty) {
          this.buildAndAttachChunk(chunk.cx, chunk.cz);
        }
      }
      this.player.x = data.player.x;
      this.player.y = data.player.y;
      this.player.z = data.player.z;
      this.player.yaw = data.player.yaw;
      this.player.pitch = data.player.pitch;
      this.customSpawn = data.spawnPoint ?? null;
      this.openedChests.clear();
      if (Array.isArray(data.openedChests)) {
        for (const k of data.openedChests) this.openedChests.add(k);
      }
      this.chestStorages = deserializeChests(data.chests);
      this.unlockedAdvancements.clear();
      if (Array.isArray(data.advancements)) {
        for (const adv of data.advancements) this.unlockedAdvancements.add(adv);
      }
      if (data.weather === 'rain' || data.weather === 'snow' || data.weather === 'clear') {
        this.sky.setWeather(data.weather, true);
      }
      if (data.difficulty) {
        this.setDifficulty(parseStoredDifficulty(data.difficulty, this.difficulty), false);
      }
      this.hp = data.hp ?? 20;
      this.hunger = data.hunger ?? 20;
      this.xpLevel = data.xpLevel ?? 0;
      this.xpProgress = data.xpProgress ?? 0;
      this.sky.timeOfDay = data.timeOfDay ?? 0.22;
      this.sky.dayCount = data.dayCount ?? 1;
      if (Array.isArray(data.inventory) && data.inventory.length === this.inventory.length) {
        this.inventory = data.inventory;
      }
      this.offhandSlot = data.offhandSlot ?? null;
      this.armor = sanitizeArmorLoadout(data.armor);
      this.avatar.updateArmor(this.armor);
      this.selectedSlot = data.selectedSlot ?? 0;
      this.blocksMined = data.blocksMined ?? 0;
      this.blocksPlaced = data.blocksPlaced ?? 0;
      this.mobsDefeated = data.mobsDefeated ?? 0;
      this.structuresBuilt = data.structuresBuilt ?? 0;
      this.colorGrade = normalizeColorGrade(data.colorGrade);
      this.biomesVisited.clear();
      if (Array.isArray(data.biomesVisited)) {
        for (const b of data.biomesVisited) this.biomesVisited.add(b);
      }
      this.neoCombat = createNeoCombatState();
      this.neoCombat.bestStreak = Math.max(0, data.bestComboStreak ?? 0);
      this.gameRules = normalizeGameRules(data.gameRules);
      this.worldStats = normalizePersistedStats(data.stats);
      this.brewingStands = deserializeBrewingStands(data.brewingStands);
      this.dungeonRegistry = deserializeDungeonRegistry(data.dungeons);
      this.questState = deserializeQuestState(data.quests);
      if (Array.isArray(data.beacons)) {
        for (const b of data.beacons) {
          this.syncBeaconAt(b.x, b.y, b.z, b.effect);
        }
      }
      this.updateHeldViewmodel();
      this.startGame(this.mode);
      this.showToast(toastLabel ? `Загружен мир из Google Диска: «${toastLabel}»!` : 'Сохранённый мир загружен!');
      return true;
    } catch {
      return false;
    }
  }

export function captureScreenshotBlobImpl_5_1(this: any): Promise<Blob | null> {
    this.postPipeline.render();
    return new Promise((resolve) => {
      try {
        this.renderer.domElement.toBlob((blob: any) => resolve(blob), 'image/png');
      } catch {
        resolve(null);
      }
    });
  }

export function requestPointerLockSafeImpl_5_1(this: any): void {
    if (this.touchMode) return;
    try {
      if (document.pointerLockElement !== this.renderer.domElement && this.renderer.domElement.requestPointerLock) {
        const res = this.renderer.domElement.requestPointerLock() as unknown as Promise<void> | undefined;
        if (res && typeof res.catch === 'function') res.catch(() => {});
      }
    } catch {
      // Headless or sandboxed browsers may reject PointerLock; drag-look works seamlessly as fallback
    }
  }

export function exitPointerLockSafeImpl_5_1(this: any): void {
    try {
      const wasLocked = Boolean(document.pointerLockElement);
      this.overlayHadPointerLock = wasLocked;
      if (wasLocked) {
        this.programmaticPointerUnlock = true;
        document.exitPointerLock?.();
      }
    } catch {
      this.programmaticPointerUnlock = false;
    }
  }

export function syncDocumentStateImpl_5_1(this: any): void {
    const isModalInPlay =
      this.appState === 'inventory' ||
      this.appState === 'furnace' ||
      this.appState === 'chest' ||
      this.appState === 'enchant' ||
      this.appState === 'trade' ||
      this.appState === 'anvil' ||
      this.appState === 'beacon' ||
      this.appState === 'brewing' ||
      this.appState === 'quests';
    document.body.dataset.state = isModalInPlay ? 'playing' : this.appState;
    document.body.dataset.screen = this.appState;
    document.body.dataset.mode = this.mode;
    document.body.dataset.dimension = this.dimension;
    document.body.dataset.weather = this.sky.weather;
    document.body.dataset.shaders = this.shaderMode;
    document.body.dataset.backend = this.backendInfo.kind.toLowerCase();
  }

export function bindEventsImpl_5_1(this: any): void {
    const self = this;
    this.inputBindings = new InputBindingSystem({
      domElement: this.renderer.domElement,
      keys: this.keys,
      player: this.player,
      playerSettings: this.playerSettings,
      get touchMode() {
        return self.touchMode;
      },
      isSoftwareGl: this.isSoftwareGl,
      get disposed() {
        return self.disposed;
      },
      getAppState: () => this.appState,
      getMode: () => this.mode,
      getChatOpen: () => this.chatOpen,
      getSelectedSlot: () => this.selectedSlot,
      getHeldItem: () => this.getHeldItem(),
      getCurrentTarget: () => this.currentTarget,
      getPointerLocked: () => this.pointerLocked,
      setPointerLocked: (locked) => {
        this.pointerLocked = locked;
      },
      consumeProgrammaticPointerUnlock: () => {
        const wasProgrammatic = this.programmaticPointerUnlock;
        this.programmaticPointerUnlock = false;
        return wasProgrammatic;
      },
      getWeather: () => this.sky.weather,
      setWeather: (weather) => this.setWeather(weather),
      getSpyglassZooming: () => this.spyglassZooming,
      getQuickZooming: () => this.quickZooming,
      setQuickZooming: (active) => {
        this.quickZooming = active;
      },
      getDoubleTapSprint: () => this.doubleTapSprint,
      setDoubleTapSprint: (state) => {
        this.doubleTapSprint = state;
      },
      getLastSpaceTapTime: () => this.lastSpaceTapTime,
      setLastSpaceTapTime: (ms) => {
        this.lastSpaceTapTime = ms;
      },
      setLeftMouseDown: (down) => {
        this.leftMouseDown = down;
      },
      setRightMouseHeld: (held) => {
        this.rightMouseHeld = held;
      },
      setRightMouseJustPressed: (pressed) => {
        this.rightMouseJustPressed = pressed;
      },
      setJumpJustPressed: (pressed) => {
        this.jumpJustPressed = pressed;
      },
      setSwingTimer: (t) => {
        this.swingTimer = t;
      },
      getBowCharging: () => this.bowCharging,
      setBowCharging: (charging) => {
        this.bowCharging = charging;
      },
      getBowCharge: () => this.bowCharge,
      setBowCharge: (charge) => {
        this.bowCharge = charge;
      },
      isRidingHorse: () => this.horseSystem.isRiding,
      isHorseJumpCharging: () => this.horseSystem.jumpCharging,
      beginHorseJumpCharge: () => this.horseSystem.beginJumpCharge(),
      releaseHorseJump: () => this.releaseHorseJump(),
      unlockSound: () => this.sound.unlock(),
      playSwingSound: () => this.sound.playSwing(),
      silenceAmbientSound: () => this.sound.silenceAmbient(),
      startGame: () => this.startGame(),
      pauseGame: () => this.pauseGame(),
      resumeGame: () => this.resumeGame(),
      setChatOpen: (open) => this.setChatOpen(open),
      openInventory: (craftingTable) => this.openInventory(craftingTable),
      openWorldMap: () => this.openWorldMap(),
      openAdvancements: () => this.openAdvancements(),
      toggleCameraView: () => this.toggleCameraView(),
      toggleMute: () => this.toggleMute(),
      selectHotbarSlot: (slot) => this.selectHotbarSlot(slot),
      swapOffhand: () => this.swapOffhand(),
      dropActiveItem: () => this.dropActiveItem(),
      toggleShaderPack: () => this.toggleShaderPack(),
      pickTargetBlock: () => this.pickTargetBlock(),
      undoLastBuild: () => this.undoLastBuild(),
      showToast: (msg) => this.showToast(msg),
      requestPointerLockSafe: () => this.requestPointerLockSafe(),
      tryBreakMinecart: () => this.tryBreakMinecart(),
      tryAttackMob: () => this.tryAttackMob(),
      resetMining: () => this.resetMining(),
      shootArrow: (charge) => this.shootArrow(charge),
      clearAllInputs: () => this.clearAllInputs(),
      emitHud: (force) => this.emitHud(force),
      onTabVisibilityChanged: (hidden) => {
        this.tabHidden = hidden;
        if (this.tabHidden) {
          this.sound.silenceAmbient();
          if (this.frameId !== 0) {
            cancelAnimationFrame(this.frameId);
            clearTimeout(this.frameId);
            this.frameId = 0;
          }
        } else {
          this.lastFrameTime = performance.now();
          if (!this.disposed && this.frameId === 0) {
            this.frameId = this.isSoftwareGl
              ? window.setTimeout(this.tick, 0)
              : requestAnimationFrame(this.tick);
          }
        }
      },
    });
    this.inputBindings.bind();
  }

export function handleResizeImpl_5_1(this: any): void {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.postPipeline.setSize(w, h);
  }

export function getHeldItemTextureImpl_5_1(this: any, id: BlockId): THREE.Texture {
    const existing = this.heldItemTextures.get(id);
    if (existing) return existing;
    const url = getItemIconUrl(id);
    const img = new Image();
    img.src = url;
    const tex = new THREE.Texture(img);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    img.onload = () => {
      tex.needsUpdate = true;
    };
    if (img.complete) tex.needsUpdate = true;
    this.heldItemTextures.set(id, tex);
    return tex;
  }

export function updateHeldViewmodelImpl_5_1(this: any): void {
    const heldId = this.getHeldItem();
    if (heldId !== this.lastHeldId) {
      this.lastHeldId = heldId;

      if (heldId === null) {
        this.handMesh.visible = true;
        this.heldBlockMesh.visible = false;
        this.heldToolMesh.visible = false;
      } else {
        const def = getItemDef(heldId);
        if (def.isBlock && def.faces && !def.cross && !def.torch) {
          this.handMesh.visible = false;
          this.heldToolMesh.visible = false;
          this.heldBlockMesh.visible = true;
          // BoxGeometry face order: +X, -X, +Y (top), -Y (bottom), +Z (front), -Z
          const faceTiles = [
            def.faces.side,
            def.faces.side,
            def.faces.top,
            def.faces.bottom,
            def.faces.front ?? def.faces.side,
            def.faces.side,
          ];
          const uvAttr = this.heldBlockMesh.geometry.attributes.uv as THREE.BufferAttribute;
          for (let f = 0; f < 6; f++) {
            const uvRect = getTileUVRect(faceTiles[f]);
            const i = f * 4;
            uvAttr.setXY(i, uvRect.u0, uvRect.v1);
            uvAttr.setXY(i + 1, uvRect.u1, uvRect.v1);
            uvAttr.setXY(i + 2, uvRect.u0, uvRect.v0);
            uvAttr.setXY(i + 3, uvRect.u1, uvRect.v0);
          }
          uvAttr.needsUpdate = true;
        } else {
          this.handMesh.visible = false;
          this.heldBlockMesh.visible = false;
          this.heldToolMesh.visible = true;
          const mat = this.heldToolMesh.material as THREE.MeshStandardMaterial;
          mat.map = this.getHeldItemTexture(heldId);
          mat.needsUpdate = true;
        }
      }
    }

    const offId = this.offhandSlot?.id ?? null;
    if (offId !== this.lastOffhandId) {
      this.lastOffhandId = offId;
      this.avatar.updateOffhand(offId);
      if (offId === null) {
        this.offhandMesh.visible = false;
      } else {
        this.offhandMesh.visible = true;
        const mat = this.offhandMesh.material as THREE.MeshStandardMaterial;
        mat.map = this.getHeldItemTexture(offId);
        mat.needsUpdate = true;
        if (offId === BlockId.Shield) {
          this.offhandMesh.scale.set(1.22, 1.38, 1.4);
          this.offhandMesh.position.set(-0.39, -0.26, -0.5);
        } else {
          this.offhandMesh.scale.set(0.95, 0.95, 1.0);
          this.offhandMesh.position.set(-0.37, -0.29, -0.52);
        }
      }
    }
  }

export function markLightAreaDirtyImpl_5_1(this: any, wx: number, wz: number): void {
    const cx = worldToChunk(wx);
    const cz = worldToChunk(wz);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const ch = this.world.getChunkIfLoaded(cx + dx, cz + dz);
        if (ch) ch.dirty = true;
      }
    }
  }

export function wearSelectedSlotDurabilityImpl_5_1(this: any, amount = 1): void {
    if (this.mode !== 'survival') return;
    const slot = this.inventory[this.selectedSlot];
    if (!slot) return;
    const { nextStack, broke } = consumeItemDurability(slot, amount);
    if (nextStack !== slot) {
      const brokenName = tItemName(slot.id);
      this.inventory[this.selectedSlot] = nextStack;
      if (broke) {
        this.sound.playHurt();
        this.showToast(`Сломано: ${brokenName}!`);
        this.updateHeldViewmodel();
      }
      this.emitHud(true);
    }
  }

export function tryAttackMobImpl_5_1(this: any): void {
    const heldStack = this.inventory[this.selectedSlot];
    const heldId = heldStack?.id ?? null;
    const isSword = isSwordItem(heldId);
    const chargeMult = 0.45 + 0.55 * Math.max(0, 1 - this.attackCooldown / 0.55);
    this.attackCooldown = 0.55;

    this.camera.getWorldDirection(_camDir);
    _eyeOriginScratch.set(this.player.x, this.player.y + PLAYER_EYE_HEIGHT, this.player.z);

    // Check Ender Dragon & End Crystal melee strikes in The End
    if (this.dimension === 'end') {
      const crystalId = this.endBoss.raycastCrystal(this.endDragon, _eyeOriginScratch, _camDir, 6.0);
      if (crystalId !== null) {
        this.hitMarkerTimer = 0.24;
        this.hitMarkerCrit = true;
        this.handleEndCrystalDestroyed(crystalId);
        return;
      }
      if (this.endBoss.raycastDragon(this.endDragon, _eyeOriginScratch, _camDir, 7.5)) {
        const sharpnessBonus = getSharpnessBonusDamage(heldStack);
        const { damage: rawDmg } = computeAttackDamage(heldId, false, sharpnessBonus);
        const dmg = Math.max(2, Math.round(rawDmg * chargeMult));
        damageEnderDragon(this.endDragon, dmg);
        this.wearSelectedSlotDurability(1);
        this.sound.playHurt();
        this.hitstopTimer = 0.05;
        this.hitMarkerTimer = 0.24;
        this.hitMarkerCrit = false;
        this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.24);
        this.spawnParticles(this.endDragon.x, this.endDragon.y, this.endDragon.z, '#e879f9', 16);
        this.emitHud(true);
        return;
      }
    }

    const hitMob = this.mobs.hitTestRay(
      this.player.x,
      this.player.y + PLAYER_EYE_HEIGHT,
      this.player.z,
      _camDir.x,
      _camDir.y,
      _camDir.z,
      4.2,
    );
    if (!hitMob) return;

    const aerial = evaluateAerialCrit(
      this.player.vy,
      this.player.onGround,
      this.player.inWater,
      false,
    );
    const isFallingCrit = aerial.isCrit && chargeMult > 0.85;
    const sharpnessBonus = getSharpnessBonusDamage(heldStack);
    const { damage: rawDmg, critical } = computeAttackDamage(heldId, isFallingCrit, sharpnessBonus);
    const strengthMult = hasStatusEffect(this.statusEffects, 'strength') ? 1.6 : 1;
    const baseChargeDmg = Math.max(1, Math.round(rawDmg * chargeMult * strengthMult));
    const comboHit = registerCombatHit(this.neoCombat, baseChargeDmg, critical, hitMob.hp <= baseChargeDmg);
    const dmg = comboHit.finalDamage;
    const killed = this.mobs.damageMob(hitMob, dmg, this.player.x, this.player.z, 'melee');
    this.wearSelectedSlotDurability(1);
    this.sound.playHurt();
    this.hitstopTimer = Math.max(critical ? 0.055 : 0.04, comboHit.hitstop);
    this.hitMarkerTimer = critical ? 0.30 : 0.22;
    this.hitMarkerCrit = critical;
    this.lastHitMobId = killed ? null : hitMob.id;
    this.lastHitMobTimer = killed ? 0 : 2.6;
    this.cameraTrauma = Math.min(1, this.cameraTrauma + (critical ? 0.24 : 0.16));
    this.spawnParticles(hitMob.x, hitMob.y + 0.9, hitMob.z, critical ? '#ffe066' : '#e04a4a', killed ? 18 : critical ? 12 : 7);
    if (critical) {
      this.showToast(`Критический удар! (-${dmg}${comboHit.streak >= 2 ? ` · ${comboHit.streak}×` : ''})`);
    }
    this.emitHud(true);

    if (killed) {
      this.handleMobKilled(hitMob);
    }

    // Fully charged Sword Sweep Cleave hits nearby secondary enemies!
    if (isSword && chargeMult > 0.85) {
      const cleaveDmg = Math.max(2, Math.round(dmg * 0.6));
      let cleaved = 0;
      for (const other of [...this.mobs.mobs]) {
        if (other.id === hitMob.id || other.dead || other.dyingTimer > 0) continue;
        if (!other.hostile) continue;
        const d = Math.hypot(other.x - hitMob.x, other.y - hitMob.y, other.z - hitMob.z);
        if (d <= 2.4) {
          const okill = this.mobs.damageMob(other, cleaveDmg, this.player.x, this.player.z);
          this.spawnParticles(other.x, other.y + 0.9, other.z, '#bae6fd', okill ? 14 : 6);
          if (okill) this.handleMobKilled(other);
          cleaved++;
        }
      }
      if (cleaved > 0) {
        this.spawnParticles(hitMob.x, hitMob.y + 1.0, hitMob.z, '#e0f2fe', 10);
      }
    }
  }

export function unlockAdvancementImpl_5_1(this: any, id: AdvancementId): void {
    const def = tryUnlockAdvancement(this.unlockedAdvancements, id);
    if (!def) return;
    this.advancementBanner = def;
    this.advancementBannerTimer = 3.8;
    this.addXp(def.xpReward);
    this.sound.playAdvancement();
    this.emitHud(true);
  }

export function dropActiveItemImpl_5_1(this: any): void {
    const slot = this.inventory[this.selectedSlot];
    if (!slot || slot.count <= 0) return;
    const itemId = slot.id;
    if (this.mode === 'survival') {
      consumeSlotItem(this.inventory, this.selectedSlot, 1);
      this.updateHeldViewmodel();
    }
    this.camera.getWorldDirection(_camDir);
    const eyeY = this.player.y + (this.player.sneaking ? PLAYER_EYE_HEIGHT - 0.22 : PLAYER_EYE_HEIGHT);
    const vel = computeDropThrowVelocity(_camDir.x, _camDir.y, _camDir.z);
    this.spawnDrop(
      itemId,
      1,
      this.player.x + _camDir.x * 0.75,
      eyeY - 0.2,
      this.player.z + _camDir.z * 0.75,
      vel.vx,
      vel.vy,
      vel.vz,
      0.55,
    );
    this.swingTimer = 0.2;
    this.sound.playItemDrop();
    this.emitHud(true);
  }

export function handleMobKilledImpl_5_1(this: any, mob: { kind: string; hostile?: boolean; x: number; y: number; z: number }): void {
    this.mobsDefeated++;
    this.addXp(mob.kind === 'wither_boss' ? 3.5 : mob.kind === 'blaze' ? 0.65 : 0.28);
    if (mob.hostile || mob.kind === 'zombie' || mob.kind === 'skeleton' || mob.kind === 'creeper' || mob.kind === 'blaze') {
      this.unlockAdvancement('monster_hunter');
    }
    if (mob.kind === 'wither_boss') {
      this.unlockAdvancement('nether_slayer');
      this.recordQuestProgress('defeat_wither', 1);
      const crypt = this.dimension === 'overworld'
        ? getDungeonForChunk(this.overworldWorld.seed, Math.floor(mob.x / 16), Math.floor(mob.z / 16))
        : null;
      if (crypt) {
        this.dungeonRegistry = markDungeonCleared(this.dungeonRegistry, crypt.id).state;
        this.recordQuestProgress('clear_crypt', 1);
      }
      for (const reward of WITHER_DEFEAT_REWARDS) {
        addItemToInventory(this.inventory, reward.id, reward.count);
      }
      this.updateHeldViewmodel();
      this.showToast('Иссушитель повержен! Получена Звезда Незера + награды!');
    } else if (mob.kind === 'warden') {
      this.unlockAdvancement('deep_dark');
      this.showToast('Хранитель (Warden) повержен! Выпали Осколки эха!');
    } else if (mob.kind === 'guardian') {
      this.unlockAdvancement('aquatic_explorer');
      this.showToast('Древний Страж повержен! Получены Сердце моря и Трезубец!');
    }

    // Pillager Raid wave & victory progression
    if (this.raid.active && (mob.kind === 'pillager' || mob.kind === 'evoker' || mob.kind === 'ravager')) {
      const adv = advanceRaidOnMobKilled(this.raid);
      if (adv.nextWaveMobs.length > 0) {
        this.sound.playRaidHorn();
        this.spawnRaidWave(this.raid.wave);
        this.pushSystemChat(`⚔ Рейд: началась Волна ${this.raid.wave} / ${this.raid.maxWaves}!`);
        this.showToast(`⚔ Волна ${this.raid.wave} / ${this.raid.maxWaves}!`);
      } else if (adv.raidVictory) {
        this.statusEffects = upsertStatusEffect(this.statusEffects, 'hero_of_village', 300);
        this.unlockAdvancement('hero_of_the_village');
        this.sound.playAdvancement();
        this.pushSystemChat('🏆 Победа в рейде! Вы получили эффект «Герой деревни» (скидка 35% у торговца)!');
        this.showToast('🏆 Победа в рейде! Герой деревни (-35% цены)');
      }
    }

    const loot = isMobLootKind(mob.kind)
      ? rollMobLoot(mob.kind)
      : [{ id: BlockId.Coal, count: 1 }];

    loot.forEach((entry, idx) => {
      const spreadAngle = (idx / Math.max(1, loot.length)) * Math.PI * 2 + Math.random() * 0.9;
      const spreadSpeed = loot.length > 1 ? 1.55 + Math.random() * 0.65 : 0.9;
      this.spawnDrop(
        entry.id,
        entry.count,
        mob.x,
        mob.y + 0.65,
        mob.z,
        Math.cos(spreadAngle) * spreadSpeed,
        3.5 + Math.random() * 0.7,
        Math.sin(spreadAngle) * spreadSpeed,
        0.24,
      );
      const def = getItemDef(entry.id);
      this.spawnParticles(mob.x, mob.y + 0.7, mob.z, def.particleColor, 5);
    });

    this.emitHud(true);
  }

