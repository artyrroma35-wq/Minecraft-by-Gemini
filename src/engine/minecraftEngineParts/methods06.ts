import { _camDir } from '../MinecraftEngine';
import { BeaconSystem } from '../systems/beaconSystem';
import { executeRightClickAction } from '../systems/blockInteractionSystem';
import { type MinimapData } from '../systems/mapSampler';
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

export function handleRightClickActionImpl_6_1(this: any): void {
    executeRightClickAction({
      camera: this.camera,
      world: this.world,
      dimension: this.dimension,
      mode: this.mode,
      player: this.player,
      inventory: this.inventory,
      selectedSlot: this.selectedSlot,
      currentTarget: this.currentTarget,
      maxHp: this.maxHp,
      maxHunger: this.maxHunger,
      sound: this.sound,
      sky: this.sky,
      mobs: this.mobs,
      redstone: this.redstone,
      fluids: this.fluids,
      endBoss: this.endBoss,
      avatar: this.avatar,
      particleSystem: this.particleSystem,
      vehicleSystem: this.vehicleSystem,
      horseSystem: this.horseSystem,
      campfireJukebox: this.campfireJukebox,
      multiplayer: this.multiplayer,
      remoteBlockApplying: this.remoteBlockApplying,
      boundGetBlock: this.boundGetBlock,
      ridingHorseId: this.ridingHorseId,
      ridingMinecartId: this.ridingMinecartId,
      ridingBoatId: this.ridingBoatId,
      getHp: () => this.hp,
      setHp: (hp) => {
        this.hp = hp;
      },
      getHunger: () => this.hunger,
      setHunger: (hunger) => {
        this.hunger = hunger;
      },
      getArmor: () => this.armor,
      setArmor: (loadout) => {
        this.armor = loadout;
      },
      armorEnchants: this.armorEnchants,
      getStatusEffects: () => this.statusEffects,
      setStatusEffects: (effects) => {
        this.statusEffects = effects;
      },
      setSwingTimer: (t) => {
        this.swingTimer = t;
      },
      setCustomSpawn: (pos) => {
        this.customSpawn = pos;
      },
      setConduitActive: (active) => {
        this.conduitActive = active;
      },
      incrementBlocksPlaced: () => ++this.blocksPlaced,
      dismountHorse: () => this.dismountHorse(),
      dismountMinecart: () => this.dismountMinecart(),
      dismountBoat: () => this.dismountBoat(),
      openTrade: () => this.openTrade(),
      openChest: (x, y, z) => this.openChest(x, y, z),
      openEnchantingTable: (x, y, z) => this.openEnchantingTable(x, y, z),
      openInventory: (craftingTable) => this.openInventory(craftingTable),
      openFurnace: () => this.openFurnace(),
      openAnvil: () => this.openAnvil(),
      openBeacon: (x, y, z) => this.openBeacon(x, y, z),
      openSmithing: () => this.openSmithing(),
      openBrewingStand: (x, y, z) => this.openBrewingStand(x, y, z),
      awakenCryptAltar: (x, y, z) => this.awakenCryptAltar(x, y, z),
      throwSplashPotion: (kind) => this.throwSplashPotion(kind),
      onPotionConsumed: () => this.recordQuestProgress('use_potion', 1),
      checkWitherSummonAt: (x, y, z) => this.checkWitherSummonAt(x, y, z),
      updateHeldViewmodel: () => this.updateHeldViewmodel(),
      wearSelectedSlotDurability: (amount) => this.wearSelectedSlotDurability(amount),
      spawnParticles: (x, y, z, color, count) => this.spawnParticles(x, y, z, color, count),
      spawnDrop: (id, count, x, y, z) => this.spawnDrop(id, count, x, y, z),
      spawnMinecart: (x, y, z, yaw) => this.spawnMinecart(x, y, z, yaw),
      spawnBoat: (x, y, z, yaw) => this.spawnBoat(x, y, z, yaw),
      spawnArrow: (x, y, z, vx, vy, vz, owner, kind, damage) =>
        this.spawnArrow(x, y, z, vx, vy, vz, owner, kind, damage),
      shootArrow: (charge) => this.shootArrow(charge),
      throwEnderPearl: () => this.throwEnderPearl(),
      igniteTnt: (x, y, z) => this.igniteTnt(x, y, z),
      startPillagerRaid: () => this.startPillagerRaid(),
      handleMobKilled: (mob) => this.handleMobKilled(mob),
      markLightAreaDirty: (x, z) => this.markLightAreaDirty(x, z),
      applyRedstoneResult: (res) => this.applyRedstoneResult(res),
      stopActiveJukebox: (dropDisc) => this.stopActiveJukebox(dropDisc),
      syncBeaconAt: (x, y, z) => this.syncBeaconAt(x, y, z),
      refreshBeaconsNear: (x, y, z) => this.refreshBeaconsNear(x, y, z),
      triggerAcousticVibration: (x, y, z, kind) => this.triggerAcousticVibration(x, y, z, kind),
      settleGravityAt: (x, y, z) => this.settleGravityAt(x, y, z),
      addXp: (amount) => this.addXp(amount),
      unlockAdvancement: (id) => this.unlockAdvancement(id),
      showToast: (msg) => this.showToast(msg),
      emitHud: (force) => this.emitHud(force),
    });
  }

export function settleGravityAtImpl_6_1(this: any, x: number, startY: number, z: number): void {
    const moved = settleGravityColumn(
      x,
      startY,
      z,
      (bx, by, bz) => this.world.getBlock(bx, by, bz),
      (bx, by, bz, id) => this.world.setBlock(bx, by, bz, id),
    );
    for (const m of moved) {
      const def = getItemDef(m.id);
      this.spawnParticles(x + 0.5, m.toY + 0.5, z + 0.5, def.particleColor, 5);
    }
    if (moved.length > 0) {
      const highestMovedFromY = moved.reduce((acc, m) => Math.max(acc, m.fromY), startY);
      this.breakUnsupportedAbove(x, highestMovedFromY + 1, z);
    }
  }

export function breakUnsupportedAboveImpl_6_1(this: any, x: number, startY: number, z: number): void {
    const unsupported = collectUnsupportedColumnBlocks(x, startY, z, this.boundGetBlock);
    for (let i = 0; i < unsupported.length; i++) {
      const item = unsupported[i];
      const def = getItemDef(item.blockId);
      const wasLight = getBlockEmission(item.blockId) > 0;
      this.world.setBlock(item.x, item.y, item.z, BlockId.Air);
      if (!this.remoteBlockApplying) {
        this.multiplayer?.sendBlockDelta(this.dimension, item.x, item.y, item.z, BlockId.Air);
      }
      if (wasLight) {
        this.markLightAreaDirty(item.x, item.z);
      }
      this.particleSystem.emitBlockBreak(item.x, item.y, item.z, item.blockId);
      this.sound.playBlockBreak(def.sound);
      if (this.mode === 'survival') {
        if (isWheatCropBlock(item.blockId)) {
          const harvest = rollCropHarvest(item.blockId, 0);
          if (harvest.wheatCount > 0) {
            this.spawnDrop(BlockId.Wheat, harvest.wheatCount, item.x + 0.5, item.y + 0.45, item.z + 0.5);
          }
          if (harvest.seedCount > 0) {
            this.spawnDrop(BlockId.WheatSeeds, harvest.seedCount, item.x + 0.5, item.y + 0.5, item.z + 0.5);
          }
        } else if (item.blockId === BlockId.TallGrass) {
          if (Math.random() < 0.35) {
            this.spawnDrop(BlockId.WheatSeeds, 1, item.x + 0.5, item.y + 0.45, item.z + 0.5);
          }
        } else {
          const dropId = def.dropId !== undefined ? def.dropId : item.blockId;
          if (dropId !== BlockId.Air) {
            this.spawnDrop(dropId, def.dropCount ?? 1, item.x + 0.5, item.y + 0.45, item.z + 0.5);
          }
        }
      }
    }
  }

export function igniteTntImpl_6_1(this: any, bx: number, by: number, bz: number, fuseSeconds = 2.2): void {
    if (this.world.getBlock(bx, by, bz) === BlockId.TNT) {
      this.world.setBlock(bx, by, bz, BlockId.Air);
    }
    this.tntSystem.ignite(bx, by, bz, fuseSeconds);
    this.sound.playCreeperHiss();
    this.unlockAdvancement('demolitionist');
    this.spawnParticles(bx + 0.5, by + 1.05, bz + 0.5, '#ffcf5c', 8);
    this.showToast('Динамит подожжён! Отойдите!');
    this.emitHud(true);
  }

export function updatePrimedTntsImpl_6_1(this: any, dt: number): void {
    this.tntSystem.update({
      dt,
      getBlock: this.boundGetBlock,
      onSpawnParticle: (x: any, y: any, z: any, hex: any, count: any) => this.spawnParticles(x, y, z, hex, count),
      onDetonate: (x: any, y: any, z: any, radius: any) => this.detonateExplosion(x, y, z, radius),
    });
  }

export function spawnArrowImpl_6_1(this: any, 
    sx: number,
    sy: number,
    sz: number,
    vx: number,
    vy: number,
    vz: number,
    owner: 'player' | 'mob',
    kind: 'arrow' | 'fireball' | 'pearl' = 'arrow',
    damage = owner === 'mob' ? 3 : 8,
  ): void {
    this.projectileSystem.spawn(sx, sy, sz, vx, vy, vz, owner, kind, damage);
  }

export function shootArrowImpl_6_1(this: any, charge = 0.85): void {
    if (this.mode === 'survival') {
      if (countItemInInventory(this.inventory, BlockId.Arrow) <= 0) {
        this.showToast('Нужны стрелы! Скрафтите их или найдите в сундуке.');
        this.emitHud(true);
        return;
      }
      removeItemsFromInventory(this.inventory, BlockId.Arrow, 1);
    }

    const power = THREE.MathUtils.clamp(charge, 0.25, 1.0);
    this.camera.getWorldDirection(_camDir);
    const eyeY = this.player.y + (this.player.sneaking ? PLAYER_EYE_HEIGHT - 0.22 : PLAYER_EYE_HEIGHT);
    const sx = this.player.x + _camDir.x * 0.65;
    const sy = eyeY + _camDir.y * 0.65 - 0.08;
    const sz = this.player.z + _camDir.z * 0.65;
    const speed = 17 + power * 22;
    const damage = 4 + Math.round(power * 7);
    this.spawnArrow(sx, sy, sz, _camDir.x * speed, _camDir.y * speed + 1.4, _camDir.z * speed, 'player', 'arrow', damage);

    this.swingTimer = 0.24;
    this.sound.playBowShoot();
    this.emitHud(true);
  }

export function throwEnderPearlImpl_6_1(this: any): void {
    if (this.mode === 'survival') {
      consumeSlotItem(this.inventory, this.selectedSlot, 1);
      this.updateHeldViewmodel();
    }
    this.camera.getWorldDirection(_camDir);
    const eyeY = this.player.y + (this.player.sneaking ? PLAYER_EYE_HEIGHT - 0.22 : PLAYER_EYE_HEIGHT);
    const sx = this.player.x + _camDir.x * 0.7;
    const sy = eyeY + _camDir.y * 0.7;
    const sz = this.player.z + _camDir.z * 0.7;
    const speed = 24;
    this.spawnArrow(sx, sy, sz, _camDir.x * speed, _camDir.y * speed + 2.5, _camDir.z * speed, 'player', 'pearl', 0);
    this.swingTimer = 0.22;
    this.sound.playSwing();
    this.emitHud(true);
  }

export function updateBoatsImpl_6_1(this: any, dt: number, forward: number, strafe: number, activePlay: boolean): void {
    this.vehicleSystem.updateBoats({
      dt,
      forward,
      strafe,
      activePlay,
      wantsDismount:
        this.keys.has('ShiftLeft') ||
        this.keys.has('ShiftRight') ||
        this.keys.has('Space') ||
        this.virtualJumpHeld,
      waterTime: this.waterTimeUniform.value,
      player: this.player,
      getBlock: this.boundGetBlock,
      onSpawnParticles: (x: any, y: any, z: any, hex: any, count: any) => this.spawnParticles(x, y, z, hex, count),
      onDismounted: () => this.emitHud(true),
    });
  }

export function tryBreakMinecartImpl_6_1(this: any): boolean {
    this.camera.getWorldDirection(_camDir);
    const eyeY = this.player.y + (this.player.sneaking ? PLAYER_EYE_HEIGHT - 0.22 : PLAYER_EYE_HEIGHT);
    return this.vehicleSystem.tryBreakMinecart({
      player: this.player,
      eyeY,
      camDir: _camDir,
      onDismounted: () => this.emitHud(true),
      onBreakEffects: (x: any, y: any, z: any) => {
        this.sound.playBlockBreak('stone');
        this.spawnParticles(x, y, z, '#94a3b8', 10);
        if (this.mode === 'survival') {
          this.spawnDrop(BlockId.Minecart, 1, x, y, z);
        }
      },
    });
  }

export function updateMinecartsImpl_6_1(this: any, dt: number, forward: number, activePlay: boolean): void {
    this.vehicleSystem.updateMinecarts({
      dt,
      forward,
      activePlay,
      wantsDismount:
        this.keys.has('KeyC') ||
        this.keys.has('ControlLeft') ||
        this.keys.has('ShiftLeft') ||
        this.keys.has('ShiftRight'),
      player: this.player,
      getBlock: this.boundGetBlock,
      onPlayClick: () => this.sound.playMinecartClick(),
      onSpawnParticles: (x: any, y: any, z: any, hex: any, count: any) => this.spawnParticles(x, y, z, hex, count),
      onDismounted: () => this.emitHud(true),
    });
  }

export function releaseHorseJumpImpl_6_1(this: any): void {
    this.horseSystem.releaseJump({
      mobs: this.mobs.mobs,
      getBlock: this.boundGetBlock,
      onJumpLaunched: (x: any, y: any, z: any) => {
        this.sound.playHorseNeigh();
        this.spawnParticles(x, y, z, '#fde68a', 8);
      },
      onHudDirty: () => this.emitHud(true),
    });
  }

export function updateRidingHorseImpl_6_1(this: any, dt: number, forward: number, strafe: number, activePlay: boolean): void {
    this.horseSystem.update({
      dt,
      forward,
      strafe,
      activePlay,
      wantsDismount: this.keys.has('KeyC') || this.keys.has('ControlLeft') || this.keys.has('ShiftLeft'),
      mobs: this.mobs.mobs,
      player: this.player,
      getBlock: this.boundGetBlock,
      onDismounted: () => this.emitHud(true),
    });
  }

export function updateBeaconsImpl_6_1(this: any, dt: number, activePlay: boolean): void {
    const heal = this.beaconSystem.update(
      dt,
      activePlay,
      this.player.x,
      this.player.z,
      this.hp < this.maxHp,
      this.boundGetBlock,
    );
    if (heal > 0) {
      this.hp = Math.min(this.maxHp, this.hp + heal);
    }
  }

export function updateCampfiresImpl_6_1(this: any, dt: number): void {
    this.campfireJukebox.updateCampfires({
      dt,
      playerX: this.player.x,
      playerY: this.player.y,
      playerZ: this.player.z,
      getBlock: this.boundGetBlock,
      onSpawnParticles: (x: any, y: any, z: any, hex: any, count: any) => this.spawnParticles(x, y, z, hex, count),
      onEmitSmoke: (x: any, y: any, z: any, hex: any, count: any) => this.particleSystem.emitBurst(x, y, z, hex, count, true),
      onSpawnDrop: (id: any, count: any, x: any, y: any, z: any, vx: any, vy: any, vz: any, delay: any) =>
        this.spawnDrop(id, count, x, y, z, vx, vy, vz, delay),
      onPlaySizzle: () => this.sound.playCampfireSizzle(),
    });
  }

export function stopActiveJukeboxImpl_6_1(this: any, returnDisc: boolean): void {
    const jb = this.campfireJukebox.takeActiveJukebox();
    this.sound.stopJukebox();
    if (!jb) return;
    if (returnDisc && this.mode === 'survival') {
      const added = addItemToInventory(this.inventory, jb.discId, 1);
      if (added <= 0) {
        this.spawnDrop(jb.discId, 1, jb.x + 0.5, jb.y + 1.1, jb.z + 0.5);
      }
      this.updateHeldViewmodel();
    }
  }

export function updateJukeboxImpl_6_1(this: any, dt: number): void {
    this.campfireJukebox.updateJukebox({
      dt,
      getBlock: this.boundGetBlock,
      onStepAudio: (stepDt: any) => this.sound.stepJukebox(stepDt),
      onSpawnParticles: (x: any, y: any, z: any, hex: any, count: any) => this.spawnParticles(x, y, z, hex, count),
      onStopMissing: () => {
        this.stopActiveJukebox(true);
        this.emitHud(true);
      },
    });
  }

export function updateArrowsImpl_6_1(this: any, dt: number): void {
    this.projectileSystem.update({
      dt,
      dimension: this.dimension,
      mode: this.mode,
      player: this.player,
      statusEffects: this.statusEffects,
      endDragon: this.endDragon,
      mobs: this.mobs.mobs,
      getBlock: this.boundGetBlock,
      damageMob: (mob: any, amount: any, fromX: any, fromZ: any) => this.mobs.damageMob(mob, amount, fromX, fromZ, 'projectile'),
      onMobKilled: (mob: any) => this.handleMobKilled(mob),
      onEndCrystalDestroyed: (id: any) => this.handleEndCrystalDestroyed(id),
      onDamagePlayer: (amount: any, bypassArmor: any) => {
        this.damagePlayer(amount, bypassArmor);
        if (this.activeBoss && this.activeBoss.name.includes('Иссушитель')) {
          this.statusEffects = upsertStatusEffect(this.statusEffects, 'wither', WITHER_EFFECT_DURATION_SEC);
        }
      },
      onPlayHurt: () => this.sound.playHurt(),
      onPlayAdvancement: () => this.sound.playAdvancement(),
      onPlayMineTick: (sound: any) => this.sound.playMineTick(sound),
      onSpawnParticles: (x: any, y: any, z: any, hex: any, count: any) => this.spawnParticles(x, y, z, hex, count),
      onToast: (msg: any) => this.showToast(msg),
      onHudDirty: () => this.emitHud(true),
    });
  }

export function handleEndCrystalDestroyedImpl_6_1(this: any, crystalId: number): void {
    this.endDimensionSystem.handleCrystalDestroyed({
      endDragon: this.endDragon,
      crystalId,
      onPlayExplosion: () => this.sound.playExplosion(),
      onAddCameraTrauma: (amount: any) => {
        this.cameraTrauma = Math.min(1, this.cameraTrauma + amount);
      },
      onSpawnParticles: (x: any, y: any, z: any, hex: any, count: any) => this.spawnParticles(x, y, z, hex, count),
      onToast: (msg: any) => this.showToast(msg),
      onHudDirty: () => this.emitHud(true),
    });
  }

export function updateEndDimensionAndProjectilesImpl_6_1(this: any, dt: number, activePlay: boolean): void {
    this.endDimensionSystem.update({
      dt,
      activePlay,
      dimension: this.dimension,
      mode: this.mode,
      scene: this.scene,
      endBoss: this.endBoss,
      endDragon: this.endDragon,
      endWorld: this.endWorld,
      player: this.player,
      getBlock: this.boundGetBlock,
      onSetActiveBoss: (boss: any) => {
        this.activeBoss = boss;
      },
      onPlayFireworkBurst: () => this.sound.playFireworkBurst(),
      onPlayDragonRoar: () => this.sound.playDragonRoar(),
      onPlayEndPortalActivate: () => this.sound.playEndPortalActivate(),
      onSpawnParticles: (x: any, y: any, z: any, hex: any, count: any) => this.spawnParticles(x, y, z, hex, count),
      onDamagePlayer: (amount: any, bypassArmor: any) => this.damagePlayer(amount, bypassArmor),
      onRebuildChunk: (cx: any, cz: any) => this.buildAndAttachChunk(cx, cz),
      onGrantDragonVictoryRewards: () => {
        addItemToInventory(this.inventory, BlockId.Elytra, 1);
        addItemToInventory(this.inventory, BlockId.FireworkRocket, 16);
        this.addXp(5.0);
        this.unlockAdvancement('free_the_end');
      },
      onToast: (msg: any) => this.showToast(msg),
      onHudDirty: () => this.emitHud(true),
    });
  }

export function getMinimapDataImpl_6_1(this: any): MinimapData {
    return this.minimapSampler.sample(
      this.world,
      this.dimension,
      this.player.x,
      this.player.z,
      this.player.yaw,
      this.mobs.mobs,
      this.mpPlayers,
    );
  }

export function detonateExplosionImpl_6_1(this: any, cx: number, cy: number, cz: number, radius = 3.2): void {
    this.explosionLightSystem.detonate({
      cx,
      cy,
      cz,
      radius,
      world: this.world,
      mobs: this.mobs.mobs,
      player: this.player,
      onPlayExplosion: () => {
        this.sound.playSpatial(
          { x: this.player.x, y: this.player.y + PLAYER_EYE_HEIGHT, z: this.player.z, yaw: this.player.yaw },
          { x: cx, y: cy, z: cz },
          44,
          () => this.sound.playExplosion(),
          this.boundGetBlock,
        );
      },
      onAddCameraTrauma: (amount: any) => {
        this.cameraTrauma = Math.min(1, this.cameraTrauma + amount);
      },
      onSpawnParticles: (x: any, y: any, z: any, hex: any, count: any) => this.spawnParticles(x, y, z, hex, count),
      onEmitSmokeBurst: (x: any, y: any, z: any, hex: any, count: any) => this.particleSystem.emitBurst(x, y, z, hex, count, true),
      onChainIgniteTnt: (bx: any, by: any, bz: any, fuse: any) => this.igniteTnt(bx, by, bz, fuse),
      onSettleGravityColumn: (bx: any, startY: any, bz: any) => this.settleGravityAt(bx, startY, bz),
      onDamageMob: (mob: any, dmg: any, fromX: any, fromZ: any) => this.mobs.damageMob(mob, dmg, fromX, fromZ),
      onDamagePlayer: (dmg: any) => this.damagePlayer(dmg),
    });
  }

export function updateDynamicLightImpl_6_1(this: any, dt: number): void {
    this.handheldLightLabel = this.explosionLightSystem.updateDynamicLight({
      dt,
      nowMs: performance.now(),
      activePlay: this.appState === 'playing',
      heldMainId: this.getHeldItem(),
      heldOffhandId: this.offhandSlot?.id ?? null,
      player: this.player,
      world: this.world,
      torchLight: this.torchLight,
      onSpawnParticles: (x: any, y: any, z: any, hex: any, count: any) => this.spawnParticles(x, y, z, hex, count),
    });
  }

export function updateMiningImpl_6_1(this: any, dt: number): void {
    const isMiningHeld = this.leftMouseDown || this.virtualMining;
    if (!isMiningHeld || !this.currentTarget) {
      this.resetMining();
      return;
    }

    const hit = this.currentTarget;
    const key = `${hit.x},${hit.y},${hit.z}`;
    const def = getItemDef(hit.blockId);

    if (key !== this.miningBlockKey) {
      this.miningBlockKey = key;
      this.miningElapsed = 0;
      const heldStack = this.inventory[this.selectedSlot];
      const hasteMult = this.activeBeaconAura === 'haste' ? 1.45 : 1.0;
      const effMult = getEfficiencySpeedMultiplier(heldStack) * hasteMult;
      this.miningDuration = getMiningDuration(hit.blockId, this.getHeldItem(), this.mode === 'creative', effMult);
      this.mineTickAccum = 0;
      if (Number.isFinite(this.miningDuration) && this.mode !== 'creative') {
        this.particleSystem.emitMiningHit(hit.x, hit.y, hit.z, hit.nx, hit.ny, hit.nz, hit.blockId, 0.12);
      }
    }

    if (!Number.isFinite(this.miningDuration)) {
      this.crackMesh.visible = false;
      return;
    }

    this.miningElapsed += dt;
    this.mineTickAccum += dt;
    if (this.swingTimer <= 0.04) {
      this.swingTimer = 0.22;
    }

    const progress = Math.min(1, this.miningElapsed / this.miningDuration);

    if (this.mineTickAccum >= 0.14) {
      this.mineTickAccum = 0;
      this.sound.playMineTick(def.sound, progress);
      this.particleSystem.emitMiningHit(hit.x, hit.y, hit.z, hit.nx, hit.ny, hit.nz, hit.blockId, progress);
    }

    const stageIdx = Math.min(this.crackTextures.length - 1, Math.floor(progress * this.crackTextures.length));
    const mat = this.crackMesh.material as THREE.MeshBasicMaterial;
    mat.map = this.crackTextures[stageIdx];
    this.crackMesh.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
    this.crackMesh.visible = progress > 0.05 && this.mode !== 'creative';

    if (this.miningElapsed >= this.miningDuration) {
      // Break block!
      if (hit.blockId === BlockId.TNT) {
        this.igniteTnt(hit.x, hit.y, hit.z);
      } else {
        const wasLightSource = getBlockEmission(hit.blockId) > 0;
        this.world.setBlock(hit.x, hit.y, hit.z, BlockId.Air);
        if (!this.remoteBlockApplying) {
          this.multiplayer?.sendBlockDelta(this.dimension, hit.x, hit.y, hit.z, BlockId.Air);
        }
        this.fluids.onBlockChanged(this.world, hit.x, hit.y, hit.z);
        const rsBroken = this.redstone.onBlockBroken(this.world, hit.x, hit.y, hit.z);
        this.applyRedstoneResult(rsBroken);
        const obsBroken = this.redstone.notifyBlockChanged(this.world, hit.x, hit.y, hit.z);
        this.applyRedstoneResult(obsBroken);
        this.triggerAcousticVibration(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5, 'mine');
        if (wasLightSource) {
          this.markLightAreaDirty(hit.x, hit.z);
        }
        this.breakUnsupportedAbove(hit.x, hit.y + 1, hit.z);
        this.settleGravityAt(hit.x, hit.y + 1, hit.z);
        const breakListener = {
          x: this.player.x,
          y: this.player.y + PLAYER_EYE_HEIGHT,
          z: this.player.z,
          yaw: this.player.yaw,
        };
        this.sound.playSpatial(
          breakListener,
          { x: hit.x + 0.5, y: hit.y + 0.5, z: hit.z + 0.5 },
          16,
          () => {
            if (hit.blockId === BlockId.AmethystBlock || hit.blockId === BlockId.AmethystCluster) {
              this.sound.playAmethystChime();
            } else {
              this.sound.playBlockBreak(def.sound);
            }
          },
          this.boundGetBlock,
        );
        this.particleSystem.emitBlockBreak(hit.x, hit.y, hit.z, hit.blockId);
        this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.075);

        // Spill stored items when breaking a chest
        if (hit.blockId === BlockId.Chest) {
          const ck = chestPosKey(hit.x, hit.y, hit.z);
          const stored = this.chestStorages.get(ck);
          if (stored) {
            for (const s of stored) {
              if (s && s.count > 0) {
                this.spawnDrop(s.id, s.count, hit.x + 0.5, hit.y + 0.55, hit.z + 0.5);
              }
            }
            this.chestStorages.delete(ck);
          }
        }
        if (hit.blockId === BlockId.Beacon) {
          this.beaconSystem.remove(BeaconSystem.key(hit.x, hit.y, hit.z));
        } else {
          this.refreshBeaconsNear(hit.x, hit.y, hit.z);
        }
        if (hit.blockId === BlockId.Jukebox && this.campfireJukebox.isJukeboxAt(hit.x, hit.y, hit.z)) {
          this.stopActiveJukebox(true);
        }

        if (this.mode === 'survival') {
          const heldStack = this.inventory[this.selectedSlot];
          const fortuneBonus = rollFortuneBonusCount(heldStack);

          if (isWheatCropBlock(hit.blockId)) {
            const harvest = rollCropHarvest(hit.blockId, fortuneBonus);
            if (harvest.wheatCount > 0) {
              this.spawnDrop(BlockId.Wheat, harvest.wheatCount, hit.x + 0.5, hit.y + 0.45, hit.z + 0.5);
            }
            if (harvest.seedCount > 0) {
              this.spawnDrop(BlockId.WheatSeeds, harvest.seedCount, hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
            }
          } else if (hit.blockId === BlockId.TallGrass) {
            if (Math.random() < 0.35) {
              this.spawnDrop(BlockId.WheatSeeds, 1, hit.x + 0.5, hit.y + 0.45, hit.z + 0.5);
            }
          } else {
            const dropId = def.dropId !== undefined ? def.dropId : hit.blockId;
            if (dropId !== BlockId.Air) {
              const extraOre =
                hit.blockId === BlockId.CoalOre ||
                hit.blockId === BlockId.DiamondOre ||
                hit.blockId === BlockId.EmeraldOre ||
                hit.blockId === BlockId.QuartzOre
                  ? fortuneBonus
                  : 0;
              this.spawnDrop(dropId, (def.dropCount ?? 1) + extraOre, hit.x + 0.5, hit.y + 0.45, hit.z + 0.5);
            }
            if ((hit.blockId === BlockId.OakLeaves || hit.blockId === BlockId.SpruceLeaves) && Math.random() < 0.16) {
              this.spawnDrop(BlockId.Apple, 1, hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
            }
          }

          if (def.category === 'ores') {
            this.addXp(0.35);
            this.unlockAdvancement('stone_age');
            if (hit.blockId === BlockId.DiamondOre) {
              this.unlockAdvancement('diamonds');
            }
          } else if (hit.blockId === BlockId.Stone || hit.blockId === BlockId.Cobblestone) {
            this.unlockAdvancement('stone_age');
          } else if (hit.blockId === BlockId.OakLog || hit.blockId === BlockId.BirchLog || hit.blockId === BlockId.SpruceLog) {
            this.unlockAdvancement('getting_wood');
          }

          this.wearSelectedSlotDurability(1);
        }
      }

      this.blocksMined++;
      this.resetMining();
      if (this.mode === 'creative') {
        this.leftMouseDown = false;
        this.virtualMining = false;
      }
      this.emitHud(true);
    }
  }

export function createFluidCallbacksImpl_6_1(this: any) {
    return {
      onMarkLightDirty: (x: number, z: number) => this.markLightAreaDirty(x, z),
      onSpawnDrop: (id: BlockId, count: number, x: number, y: number, z: number) =>
        this.spawnDrop(id, count, x, y, z),
      onPlaySteamHiss: () => this.sound.playSteamHiss(),
      onUnlockHydrodynamics: () => this.unlockAdvancement('hydrodynamics'),
      onSpawnParticles: (x: number, y: number, z: number, hex: string, count: number) =>
        this.spawnParticles(x, y, z, hex, count),
    };
  }

export function createRedstoneCallbacksImpl_6_1(this: any) {
    return {
      world: this.world,
      playerX: this.player.x,
      playerZ: this.player.z,
      onMarkLightDirty: (x: number, z: number) => this.markLightAreaDirty(x, z),
      onIgniteTnt: (x: number, y: number, z: number, fuseSeconds: number) =>
        this.igniteTnt(x, y, z, fuseSeconds),
      onPlayNoteBlock: (pitch: number, instrument: 'harp' | 'bass' | 'snare' | 'bell') =>
        this.sound.playNoteBlock(pitch, instrument),
      onFireDispenserArrow: (x: number, y: number, z: number, vx: number, vy: number, vz: number) =>
        this.spawnArrow(x, y, z, vx, vy, vz, 'player', 'arrow', 6),
      onPlayBowShoot: () => this.sound.playBowShoot(),
      onPlayDoorToggle: (open: boolean) => this.sound.playDoorToggle(open),
      onPlayPiston: (extended: boolean) => this.sound.playPiston(extended),
      onUnlockRedstoneEngineer: () => this.unlockAdvancement('redstone_engineer'),
      onUnlockRedstoneMaster: () => this.unlockAdvancement('redstone_master'),
      onSpawnParticles: (x: number, y: number, z: number, hex: string, count: number) =>
        this.spawnParticles(x, y, z, hex, count),
    };
  }

