import { triggerDamageTilt } from '../../game/gameplayPolish';
import { tryConsumeTotemOfUndying } from '../../game/expansions';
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

export function stepFluidsAndRedstoneImpl_7_1(this: any, dt: number): void {
    const pressurePlateEntities: Array<{ x: number; y: number; z: number }> = [
      { x: this.player.x, y: this.player.y, z: this.player.z },
    ];
    for (const m of this.mobs.mobs) {
      if (m.hp > 0) pressurePlateEntities.push({ x: m.x, y: m.y, z: m.z });
    }
    for (const d of this.dropSystem.items) {
      if (!d.pickingUp) pressurePlateEntities.push({ x: d.x, y: d.y, z: d.z });
    }
    this.worldSim.stepFluidsAndRedstone({
      dt,
      world: this.world,
      playerX: this.player.x,
      playerY: this.player.y,
      playerZ: this.player.z,
      pressurePlateEntities,
      onPlayRedstoneClick: (pressed: any) => this.sound.playRedstoneClick(pressed),
      fluidCallbacks: this.createFluidCallbacks(),
      redstoneCallbacks: this.createRedstoneCallbacks(),
    });
  }

export function damagePlayerImpl_7_1(this: any, amount: number, bypassArmor = false, isHostileSource = false): void {
    if (this.mode === 'creative' || amount <= 0 || this.appState !== 'playing') return;
    let finalDamage = scaleIncomingDamage(amount, this.difficulty, isHostileSource);
    if (finalDamage <= 0) return;

    // Active Shield blocking (main hand or offhand) reduces non-environmental attacks by 70%
    const hasShield = this.getHeldItem() === BlockId.Shield || this.offhandSlot?.id === BlockId.Shield;
    if (!bypassArmor && this.blockingWithShield && hasShield) {
      finalDamage = Math.max(1, Math.round(finalDamage * 0.3));
      if (this.getHeldItem() === BlockId.Shield) {
        this.wearSelectedSlotDurability(1);
      }
      this.sound.playBlockPlace('stone');
      this.showToast('Блок щитом! (-70% урона)');
    }

    if (!bypassArmor) {
      const totals = computeArmorTotals(this.armor);
      if (totals.defense > 0) {
        finalDamage = computeMitigatedDamage(finalDamage, totals.defense, totals.toughness);
      }
      // Arcane Protection enchantments on equipped armor pieces
      let totalProt = 0;
      for (const ench of Object.values(this.armorEnchants)) {
        const p = (ench as { protection?: number } | undefined)?.protection;
        if (p) totalProt += p;
      }
      if (totalProt > 0) {
        const protFactor = Math.max(0.35, 1 - totalProt * 0.08);
        finalDamage = Math.max(1, Math.round(finalDamage * protFactor));
      }
    }

    this.hp = Math.max(0, this.hp - finalDamage);
    this.damageFlash = 0.65;
    this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.45);
    triggerDamageTilt(this.cameraFeel, Math.random() < 0.5 ? 1 : -1);
    this.sound.playHurt();

    if (this.hp <= 0) {
      // Totem of Undying automatic lethal-damage save (main hand, offhand, or hotbar)!
      const totem = tryConsumeTotemOfUndying(this.inventory, this.selectedSlot, this.offhandSlot);
      if (totem.saved) {
        this.offhandSlot = totem.nextOffhand;
        this.hp = Math.min(this.maxHp, 10);
        this.statusEffects = upsertStatusEffect(this.statusEffects, 'regeneration', 30);
        this.statusEffects = upsertStatusEffect(this.statusEffects, 'fire_resistance', 40);
        this.totemFlash = 1.0;
        this.damageFlash = 0;
        this.sound.playTotemResurrect();
        this.unlockAdvancement('post_mortem');
        this.spawnParticles(this.player.x, this.player.y + 1.2, this.player.z, '#facc15', 28);
        this.updateHeldViewmodel();
        this.showToast('✨ Тотем бессмертия спас вас от гибели!');
        this.emitHud(true);
        return;
      }

      this.worldStats.deaths++;
      this.lastDeathPos = {
        x: Math.round(this.player.x),
        y: Math.round(this.player.y),
        z: Math.round(this.player.z),
        dimension: this.dimension,
      };
      if (!this.gameRules.keepInventory && this.mode === 'survival') {
        this.xpLevel = 0;
        this.xpProgress = 0;
        for (let i = HOTBAR_SIZE; i < this.inventory.length; i++) {
          const slot = this.inventory[i];
          if (!slot) continue;
          const angle = Math.random() * Math.PI * 2;
          const spd = 1.6 + Math.random() * 1.6;
          this.dropSystem.spawn(
            slot.id,
            slot.count,
            this.player.x,
            this.player.y + 0.7,
            this.player.z,
            Math.cos(angle) * spd,
            3.2,
            Math.sin(angle) * spd,
            0.9,
          );
          this.inventory[i] = null;
        }
      }
      this.appState = 'gameover';
      this.leftMouseDown = false;
      this.rightMouseHeld = false;
      this.blockingWithShield = false;
      this.keys.clear();
      this.exitPointerLockSafe();
      this.syncDocumentState();
    }
    this.emitHud(true);
  }

export function spawnDropImpl_7_1(this: any, 
    id: BlockId,
    count: number,
    x: number,
    y: number,
    z: number,
    vx = (Math.random() - 0.5) * 1.4,
    vy = 3.2,
    vz = (Math.random() - 0.5) * 1.4,
    pickupDelay = 0.2,
  ): void {
    this.dropSystem.spawn(id, count, x, y, z, vx, vy, vz, pickupDelay);
  }

export function updateDropsImpl_7_1(this: any, dt: number): void {
    this.dropSystem.update({
      dt,
      world: this.world,
      fluids: this.fluids,
      playerX: this.player.x,
      playerY: this.player.y,
      playerZ: this.player.z,
      inventory: this.inventory,
      pickupFeed: this.pickupFeed,
      hotbarPulseTokens: this.hotbarPulseTokens,
      allocatePickupUid: () => this.nextPickupUid++,
      onPickupFeedUpdated: (nextFeed: any) => {
        this.pickupFeed = nextFeed;
      },
      onBackpackPulse: () => {
        this.backpackPulseToken++;
      },
      onDiamondPickedUp: () => this.unlockAdvancement('diamonds'),
      onPlayPickupSound: () => this.sound.playPickup(),
      onPlaySteamHiss: () => this.sound.playSteamHiss(),
      onSpawnLavaParticles: (x: any, y: any, z: any) => this.spawnParticles(x, y, z, '#ff6a00', 8),
      onHeldViewmodelChanged: () => this.updateHeldViewmodel(),
      onHudDirty: () => this.emitHud(true),
    });
  }

export function afterDrawImpl_7_1(this: any, cb: () => void): void {
    if (!this.rendererReady || !this.renderer.initialized || this.backendInfo.kind === 'WebGPU') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    let gl: Partial<WebGL2RenderingContext> | null = null;
    try {
      gl = this.renderer.getContext() as Partial<WebGL2RenderingContext> | null;
    } catch {
      gl = null;
    }
    if (!gl || typeof gl.fenceSync !== 'function' || typeof gl.flush !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE!, 0);
    gl.flush();
    const idleGapMs = this.appState === 'title' ? 140 : 80;
    const waitDeadline = performance.now() + 240;
    const poll = () => {
      if (this.disposed) {
        if (sync && typeof gl.deleteSync === 'function') gl.deleteSync(sync);
        return;
      }
      const state =
        sync && typeof gl.getSyncParameter === 'function'
          ? gl.getSyncParameter(sync, gl.SYNC_STATUS!)
          : gl.SIGNALED;
      if (state === gl.UNSIGNALED && performance.now() < waitDeadline) {
        this.frameId = window.setTimeout(poll, 12);
      } else {
        if (sync && typeof gl.deleteSync === 'function') gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, idleGapMs);
      }
    };
    this.frameId = window.setTimeout(poll, 12);
  }

