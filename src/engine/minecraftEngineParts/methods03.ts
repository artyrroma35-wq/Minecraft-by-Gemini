import { type GameMode, _camDir } from '../MinecraftEngine';
import { EnchantOption } from '../../game/enchanting';
import { MobKind } from '../mobs';
import { WeatherType } from '../sky';
import { WorldWaypoint } from '../../game/expansions';
import { applyEnchantmentToStack } from '../../game/enchanting';
import { getBlockEmission } from '../../game/lighting';
import { getVibrationLoudness } from '../../game/expansions';
import { saveWaypoints } from '../../game/expansions';
import { startRaidState } from '../../game/expansions';
import { stepWardenAcousticAlert } from '../../game/expansions';
import { tItemName } from '../../game/i18n';
import { type StatusEffectId } from '../../game/enchanting';
import { upsertStatusEffect } from '../../game/enchanting';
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

export function pushSystemChatImpl_3_1(this: any, text: string): void {
    this.chatMessages = [
      ...this.chatMessages,
      {
        id: `sys-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        sender: 'Система',
        color: '#38bdf8',
        text,
        kind: 'system' as const,
        ts: Date.now(),
      },
    ].slice(-40);
  }

export function addWaypointImpl_3_1(this: any, name: string, color = '#38bdf8'): void {
    const clean = name.trim().slice(0, 24) || `Метка ${this.waypoints.length + 1}`;
    const wp: WorldWaypoint = {
      id: `wp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: clean,
      x: Math.round(this.player.x),
      y: Math.round(this.player.y),
      z: Math.round(this.player.z),
      dimension: this.dimension,
      color,
    };
    this.waypoints = [...this.waypoints, wp];
    saveWaypoints(this.waypoints);
    this.showToast(`Метка «${clean}» сохранена (${wp.x}, ${wp.y}, ${wp.z})`);
    this.emitHud(true);
  }

export function addWaypointAtImpl_3_1(this: any, name: string, x: number, z: number, color = '#38bdf8'): WorldWaypoint {
    const clean = name.trim().slice(0, 24) || `Точка (${Math.round(x)}, ${Math.round(z)})`;
    const rx = Math.round(x);
    const rz = Math.round(z);
    const surfY = this.world.findHighestSolidYIfLoaded(rx, rz);
    const ry = surfY > 0 ? surfY + 1 : Math.round(this.player.y);
    const wp: WorldWaypoint = {
      id: `wp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: clean,
      x: rx,
      y: ry,
      z: rz,
      dimension: this.dimension,
      color,
    };
    this.waypoints = [...this.waypoints, wp];
    saveWaypoints(this.waypoints);
    this.showToast(`Метка «${clean}» на карте (${rx}, ${ry}, ${rz})`);
    this.emitHud(true);
    return wp;
  }

export function importWaypointsImpl_3_1(this: any, incoming: WorldWaypoint[]): number {
    const existingKeys = new Set(
      this.waypoints.map((w: any) => `${w.name.toLowerCase()}|${w.x}|${w.y}|${w.z}|${w.dimension}`),
    );
    const toAdd: WorldWaypoint[] = [];
    for (const wp of incoming) {
      const key = `${wp.name.toLowerCase()}|${wp.x}|${wp.y}|${wp.z}|${wp.dimension}`;
      if (!existingKeys.has(key)) {
        existingKeys.add(key);
        toAdd.push(wp);
      }
    }
    if (toAdd.length > 0) {
      this.waypoints = [...this.waypoints, ...toAdd].slice(-60);
      saveWaypoints(this.waypoints);
      this.showToast(`Импортировано меток из Google Таблиц: ${toAdd.length}`);
      this.emitHud(true);
    }
    return toAdd.length;
  }

export function teleportToImpl_3_1(this: any, x: number, y: number, z: number): void {
    const safeY = Math.max(2, Math.min(60, y));
    this.player.x = x;
    this.player.y = safeY;
    this.player.z = z;
    this.player.vx = 0;
    this.player.vy = 0;
    this.player.vz = 0;
    this.rebuildInitialChunks();
    this.showToast(`Телепортация: ${Math.round(x)}, ${Math.round(safeY)}, ${Math.round(z)}`);
    this.emitHud(true);
  }

export function startPillagerRaidImpl_3_1(this: any): void {
    if (this.dimension !== 'overworld') {
      this.showToast('Рейд разбойников возможен только в Обычном мире!');
      return;
    }
    const started = startRaidState(Math.round(this.player.x), Math.round(this.player.z));
    this.raid = started.state;
    this.sound.playRaidHorn();
    this.spawnRaidWave(1);
    this.pushSystemChat('⚔ Начался Рейд разбойников! Волна 1/3 — защитите деревню!');
    this.showToast('⚔ Рейд разбойников! Волна 1 / 3');
    this.emitHud(true);
  }

export function sendChatOrCommandImpl_3_1(this: any, raw: string): void {
    const handled = this.chatCommandSystem.execute(raw, {
      seed: this.overworldWorld.seed,
      dimension: this.dimension,
      playerName: this.mpPlayerName,
      mpConnected: this.mpConnected,
      sendMultiplayerChat: (text: any) => {
        this.multiplayer?.sendChat(text);
      },
      pushChatMessage: (msg: any) => {
        this.chatMessages = [...this.chatMessages, msg].slice(-40);
      },
      pushSystemChat: (text: any) => {
        this.pushSystemChat(text);
      },
      clearChatMessages: () => {
        this.chatMessages = [];
      },
      teleportTo: (x: any, y: any, z: any) => {
        this.teleportTo(x, y, z);
      },
      teleportToSpawn: () => {
        if (this.dimension !== 'overworld') {
          this.travelToDimension('overworld');
        }
        const spawn = this.customSpawn ?? this.overworldWorld.findSafeSpawn();
        this.teleportTo(spawn.x, spawn.y, spawn.z);
      },
      giveItem: (itemId: any, count: any) => {
        addItemToInventory(this.inventory, itemId, count);
        this.updateHeldViewmodel();
        this.sound.playPickup();
      },
      setTimeOfDay: (preset: any) => {
        this.setTimeOfDay(preset);
      },
      setWeather: (weather: any) => {
        this.setWeather(weather, true);
      },
      setGameMode: (mode: any) => {
        this.setGameMode(mode);
      },
      setDifficulty: (diff: any) => {
        this.setDifficulty(diff, false);
      },
      getGameRule: (rule: any) => this.getGameRule(rule),
      setGameRule: (rule: any, value: any) => {
        this.setGameRule(rule, value, true);
      },
      applyStatusEffect: (effect: any, durationSec: any) => {
        this.applyStatusEffect(effect, durationSec);
      },
      buildStructure: (blueprint: any) => this.buildStructure(blueprint),
      fillRegion: (blockId: any, radius: any) => this.fillRegion(blockId, radius),
      buildSphere: (blockId: any, radius: any, hollow: any) => this.buildSphere(blockId, radius, hollow),
      buildPyramid: (blockId: any, radius: any, hollow: any) => this.buildPyramid(blockId, radius, hollow),
      setShaderMode: (mode: any) => this.setShaderMode(mode, true),
      setColorGrade: (grade: any) => this.setColorGrade(grade, true),
      grantStarterKit: (kitId: any) => this.grantStarterKit(kitId),
      getWorldInfoSummary: () => this.getWorldInfoSummary(),
      undoLastBuild: () => this.undoLastBuild(),
      grantXpLevels: (levels: any) => {
        this.grantXpLevels(levels);
      },
      healPlayer: () => {
        this.hp = this.maxHp;
        this.hunger = this.maxHunger;
        this.oxygen = this.maxOxygen;
        this.sound.playPickup();
      },
      summonMobAhead: (kind: any) => {
        this.camera.getWorldDirection(_camDir);
        const sx = this.player.x + _camDir.x * 6;
        const sz = this.player.z + _camDir.z * 6;
        const sy = Math.max(this.player.y, this.world.findHighestSolidY(Math.floor(sx), Math.floor(sz)) + 1);
        this.mobs.spawnMob(kind, sx, sy, sz);
      },
      startPillagerRaid: () => {
        this.startPillagerRaid();
      },
      travelToDimension: (dim: any) => {
        this.travelToDimension(dim);
      },
      addWaypoint: (name: any) => {
        this.addWaypoint(name);
      },
      locateOrTeleportDungeon: (teleport: any) => this.locateOrTeleportDungeon(teleport),
      summonWitherBoss: () => this.summonWitherBossAhead(),
      openBrewingQuick: () => this.openBrewingQuick(),
    });
    if (handled) {
      this.emitHud(true);
    }
  }

export function applyStatusEffectImpl_3_1(this: any, effect: StatusEffectId | 'clear', durationSec?: number): void {
    if (effect === 'clear') {
      this.statusEffects = [];
      this.showToast('Эффекты статуса сняты');
      this.emitHud(true);
      return;
    }
    const meta = STATUS_EFFECT_META[effect];
    const sec = durationSec ?? meta.defaultDurationSec;
    this.statusEffects = upsertStatusEffect(this.statusEffects, effect, sec);
    this.sound.playPickup();
    this.showToast(`Эффект: ${meta.labelRu} (${sec}с)`);
    this.emitHud(true);
  }

export function applyBatchVoxelEditsImpl_3_1(this: any, edits: readonly WorldVoxelEdit[], label: string): number {
    const previousBlocks: WorldVoxelEdit[] = [];
    let placed = 0;
    for (const edit of edits) {
      const prev = this.world.getBlock(edit.x, edit.y, edit.z);
      if (prev === BlockId.Bedrock) continue;
      if (prev === edit.blockId) continue;
      previousBlocks.push({ x: edit.x, y: edit.y, z: edit.z, blockId: prev });
      if (this.world.setBlock(edit.x, edit.y, edit.z, edit.blockId)) {
        placed++;
        if (getBlockEmission(edit.blockId) > 0 || getBlockEmission(prev) > 0) {
          this.markLightAreaDirty(edit.x, edit.z);
        }
        if (!this.remoteBlockApplying) {
          this.multiplayer?.sendBlockDelta(this.dimension, edit.x, edit.y, edit.z, edit.blockId);
        }
      }
    }
    if (previousBlocks.length > 0) {
      if (!this.remoteBlockApplying) {
        void this.multiplayer?.flushPendingBlockDeltas();
      }
      this.buildUndoHistory.push({
        label,
        dimension: this.dimension,
        previousBlocks,
      });
      this.blocksPlaced += placed;
      this.sound.playBlockPlace('wood');
      this.showToast(`${label} (${placed} блоков)`);
      this.emitHud(true);
    }
    return placed;
  }

export function buildStructureImpl_3_1(this: any, blueprintId: BlueprintId): number {
    const edits = computeBlueprintWorldBlocks(
      blueprintId,
      this.player.x,
      this.player.y,
      this.player.z,
      this.player.yaw,
    );
    const meta = STRUCTURE_BLUEPRINTS[blueprintId];
    const placed = this.applyBatchVoxelEdits(edits, `Построено: ${meta.labelRu}`);
    if (placed > 0) {
      this.structuresBuilt++;
      this.checkNeoJournalCompletions();
      this.emitHud(true);
    }
    return placed;
  }

export function buildSphereImpl_3_1(this: any, blockId: BlockId, radius: number, hollow: boolean): number {
    const edits = computeSphereBlocks(
      this.player.x,
      this.player.y + 1,
      this.player.z,
      radius,
      blockId,
      hollow,
    );
    const label = hollow ? `Купол R=${radius}` : `Сфера R=${radius}`;
    const placed = this.applyBatchVoxelEdits(edits, label);
    if (placed > 0) {
      this.structuresBuilt++;
      this.checkNeoJournalCompletions();
      this.emitHud(true);
    }
    return placed;
  }

export function buildPyramidImpl_3_1(this: any, blockId: BlockId, radius: number, hollow: boolean): number {
    const edits = computePyramidBlocks(
      this.player.x,
      this.player.y,
      this.player.z,
      radius,
      blockId,
      hollow,
    );
    const label = hollow ? `Полая пирамида R=${radius}` : `Пирамида R=${radius}`;
    const placed = this.applyBatchVoxelEdits(edits, label);
    if (placed > 0) {
      this.structuresBuilt++;
      this.checkNeoJournalCompletions();
      this.emitHud(true);
    }
    return placed;
  }

export function applyDecisionActionImpl_3_1(this: any, action: DirectorActionRecommendation): string {
    const notes: string[] = [];

    if (typeof action.timeOfDay === 'number') {
      const preset =
        action.timeOfDay >= 0.85
          ? 'night'
          : action.timeOfDay >= 0.62
            ? 'sunset'
            : action.timeOfDay <= 0.16
              ? 'dawn'
              : 'day';
      this.setTimeOfDay(preset);
      notes.push(
        preset === 'sunset'
          ? 'закат'
          : preset === 'dawn'
            ? 'рассвет'
            : preset === 'night'
              ? 'ночь'
              : 'день',
      );
    }

    if (typeof action.weatherCode === 'number') {
      const weather: WeatherType =
        action.weatherCode === 2 ? 'snow' : action.weatherCode === 1 ? 'rain' : 'clear';
      this.setWeather(weather, true);
      notes.push(weather === 'clear' ? 'ясно' : weather === 'rain' ? 'ливень' : 'снег');
    }

    if (action.shaderMode) {
      this.setShaderMode(action.shaderMode, false);
      notes.push(`шейдер ${action.shaderMode}`);
    }

    if (action.colorGrade) {
      this.setColorGrade(action.colorGrade, false);
      notes.push(`LUT ${action.colorGrade}`);
    }

    if (action.blueprintId) {
      const placed = this.buildStructure(action.blueprintId);
      if (placed > 0) {
        notes.push(`построено: ${action.blueprintId} (${placed} бл.)`);
      }
    }

    const mobKind = action.spawnMobKind;
    const mobCode = action.spawnMobCode;
    if (mobKind || typeof mobCode === 'number') {
      this.camera.getWorldDirection(_camDir);
      const count = Math.max(1, Math.min(3, action.spawnCount ?? 1));
      let engineKind: MobKind = 'sheep';
      let tamed = false;
      let labelRu = 'овца';

      if (mobKind === 'iron_golem') {
        engineKind = 'wolf';
        tamed = true;
        labelRu = 'страж-волк (союзник)';
        this.applyStatusEffect('regeneration', 25);
      } else if (mobKind === 'wolf') {
        engineKind = 'wolf';
        tamed = true;
        labelRu = 'боевой волк';
      } else if (mobKind === 'villager' || mobCode === 2) {
        engineKind = 'villager';
        labelRu = 'житель-торговец';
      } else if (mobKind === 'zombie' || mobCode === 4) {
        engineKind = 'zombie';
        labelRu = 'ночной патруль';
      } else if (mobKind === 'skeleton') {
        engineKind = 'skeleton';
        labelRu = 'скелет-лучник';
      }

      for (let i = 0; i < count; i++) {
        const spread = (i - (count - 1) * 0.5) * 2.2;
        const sx = this.player.x + _camDir.x * 6 - _camDir.z * spread;
        const sz = this.player.z + _camDir.z * 6 + _camDir.x * spread;
        const sy = Math.max(this.player.y, this.world.findHighestSolidY(Math.floor(sx), Math.floor(sz)) + 1);
        this.mobs.spawnMob(engineKind, sx, sy, sz, tamed ? { tamed: true } : undefined);
      }
      notes.push(`${labelRu} ×${count}`);
    }

    if (action.healPlayer) {
      this.hp = this.maxHp;
      this.hunger = this.maxHunger;
      this.oxygen = this.maxOxygen;
      this.sound.playPickup();
      notes.push('полное лечение');
    }

    if (action.grantSupplyKit === 'emergency_survival') {
      addItemToInventory(this.inventory, BlockId.GoldenApple, 2);
      addItemToInventory(this.inventory, BlockId.CookedBeef, 6);
      addItemToInventory(this.inventory, BlockId.Torch, 16);
      this.updateHeldViewmodel();
      this.sound.playPickup();
      notes.push('экстренный паёк');
    } else if (action.grantSupplyKit === 'knight' || action.grantSupplyKit === 'builder') {
      this.grantStarterKit(action.grantSupplyKit);
      notes.push(`набор ${action.grantSupplyKit}`);
    }

    if (action.triggerRaid) {
      this.startPillagerRaid();
      notes.push('рейд разбойников');
    }

    const summary =
      notes.length > 0
        ? `Decision 2: ${notes.join(' · ')}`
        : `Decision 2: ${action.label}`;
    this.showToast(summary);
    this.pushSystemChat(`[Decision 2 · ${Math.round(action.confidence * 100)}%] ${summary}`);
    this.emitHud(true);
    return summary;
  }

export function undoLastBuildImpl_3_1(this: any): { label: string; restored: number } | null {
    const batch = this.buildUndoHistory.pop();
    if (!batch) return null;
    if (batch.dimension !== this.dimension) {
      this.buildUndoHistory.push(batch);
      this.showToast('Последняя постройка находится в другом измерении');
      return null;
    }
    let restored = 0;
    for (let i = batch.previousBlocks.length - 1; i >= 0; i--) {
      const prev = batch.previousBlocks[i];
      const cur = this.world.getBlock(prev.x, prev.y, prev.z);
      if (this.world.setBlock(prev.x, prev.y, prev.z, prev.blockId)) {
        restored++;
        if (getBlockEmission(prev.blockId) > 0 || getBlockEmission(cur) > 0) {
          this.markLightAreaDirty(prev.x, prev.z);
        }
        if (!this.remoteBlockApplying) {
          this.multiplayer?.sendBlockDelta(this.dimension, prev.x, prev.y, prev.z, prev.blockId);
        }
      }
    }
    if (!this.remoteBlockApplying && restored > 0) {
      void this.multiplayer?.flushPendingBlockDeltas();
    }
    this.sound.playBlockBreak('wood');
    this.showToast(`Отменено: ${batch.label} (${restored} блоков)`);
    this.emitHud(true);
    return { label: batch.label, restored };
  }

export function pickTargetBlockImpl_3_1(this: any): boolean {
    if (!this.currentTarget) return false;
    const picked = this.currentTarget.blockId;
    const result = resolvePickBlockAction(this.inventory, this.selectedSlot, picked, this.mode);
    if (result.action === 'none') return false;
    if (result.action === 'select') {
      this.selectHotbarSlot(result.slotIndex);
      this.sound.playPickup();
      return true;
    }
    if (result.action === 'swap') {
      const tmp = this.inventory[result.toHotbarIndex];
      this.inventory[result.toHotbarIndex] = this.inventory[result.fromBackpackIndex];
      this.inventory[result.fromBackpackIndex] = tmp;
      this.selectHotbarSlot(result.toHotbarIndex);
      this.sound.playPickup();
      this.showToast(`Выбран блок: ${tItemName(picked)}`);
      this.emitHud(true);
      return true;
    }
    if (result.action === 'creative_give') {
      this.inventory[result.toHotbarIndex] = { id: result.blockId, count: result.count };
      this.selectHotbarSlot(result.toHotbarIndex);
      this.sound.playPickup();
      this.showToast(`Выдан блок: ${tItemName(picked)}`);
      this.emitHud(true);
      return true;
    }
    return false;
  }

export function triggerAcousticVibrationImpl_3_1(this: any, x: number, y: number, z: number, source: 'step' | 'sprint' | 'mine' | 'place' | 'projectile' | 'explosion'): void {
    const loudness = getVibrationLoudness(source, this.player.sneaking);
    if (loudness <= 0) return;

    // 1. Activate nearby Sculk Sensors -> emit 15-power redstone pulse!
    const sculkRes = this.redstone.triggerSculkSensorsNear(this.world, x, y, z, 8);
    if (sculkRes.triggered.length > 0) {
      this.applyRedstoneResult(sculkRes.evalResult);
      this.sound.playSculkClick();
      this.unlockAdvancement('deep_dark');
    }

    // 2. Deep caves / Ancient City Warden acoustic summon check
    if (this.dimension === 'overworld' && y <= 18) {
      const inDeepDark =
        this.world.getBlock(Math.floor(x), Math.floor(y - 1), Math.floor(z)) === BlockId.SculkBlock ||
        Math.hypot(x + 36, z - 28) < 22;
      if (inDeepDark) {
        this.unlockAdvancement('deep_dark');
        const hasWarden = this.mobs.mobs.some((m: any) => m.kind === 'warden' && !m.dead);
        const step = stepWardenAcousticAlert(this.wardenAcoustic, { x, y, z }, source, this.player.sneaking, 0);
        if (step.triggeredWardenSummon && !hasWarden) {
          const wy = Math.max(6, Math.floor(y));
          this.mobs.spawnMob('warden', x + 5, wy, z + 5);
          this.darknessPulse = 1.0;
          this.sound.playWardenSonicBoom();
          this.pushSystemChat('⚠ Из глубин Древнего города пробудился Хранитель (Warden)!');
          this.showToast('⚠ Пробудился Хранитель (Warden)! Крадитесь на Shift!');
        }
      }
    }
  }

export function openChestImpl_3_1(this: any, x: number, y: number, z: number): void {
    if (this.appState !== 'playing') return;
    const key = chestPosKey(x, y, z);
    const isFirstOpen = !this.openedChests.has(key) && !this.chestStorages.has(key);
    const cx = Math.floor(x / 16);
    const cz = Math.floor(z / 16);
    const crypt = this.dimension === 'overworld' ? getDungeonForChunk(this.overworldWorld.seed, cx, cz) : null;
    const isCryptVault = Boolean(crypt && y <= crypt.floorY + 3);
    if (isFirstOpen && isCryptVault && crypt) {
      const chestIdx = crypt.chestPositions.findIndex((p) => p.x === x && p.z === z);
      this.chestStorages.set(key, generateCryptLootSlots(crypt.id, Math.max(0, chestIdx)));
      this.recordQuestProgress('loot_crypt_chest', 1);
      const disc = markDungeonDiscovered(this.dungeonRegistry, crypt.id);
      this.dungeonRegistry = disc.state;
      this.showToast(`Сокровищница «${crypt.nameRu}» открыта!`);
    }
    const slots = getOrCreateChestSlots(this.chestStorages, x, y, z, isFirstOpen && !isCryptVault);
    if (isFirstOpen) {
      this.openedChests.add(key);
      this.addXp(isCryptVault ? 0.85 : 0.35);
      this.unlockAdvancement('treasure_hunter');
      if (isCryptVault) this.unlockAdvancement('dungeon_raider');
      if (slots.some((s) => s?.id === BlockId.Diamond)) {
        this.unlockAdvancement('diamonds');
      }
      this.spawnParticles(x + 0.5, y + 1.0, z + 0.5, isCryptVault ? '#a855f7' : '#ffdf6b', 14);
    }
    this.sound.playChestOpen();
    this.clearAllInputs();
    this.usingCraftingTable = false;
    this.activeChestKey = key;
    this.appState = 'chest';
    this.exitPointerLockSafe();
    this.syncDocumentState();
    this.emitHud(true);
  }

export function updateActiveChestImpl_3_1(this: any, nextChest: InventorySlot[], nextInventory: InventorySlot[]): void {
    if (this.activeChestKey) {
      this.chestStorages.set(
        this.activeChestKey,
        nextChest.map((s) => (s ? { ...s, enchants: s.enchants ? { ...s.enchants } : undefined } : null)),
      );
    }
    this.inventory = nextInventory.map((s) =>
      s ? { ...s, enchants: s.enchants ? { ...s.enchants } : undefined } : null,
    );
    this.updateHeldViewmodel();
    this.emitHud(true);
  }

export function openEnchantingTableImpl_3_1(this: any, x: number, y: number, z: number): void {
    if (this.appState !== 'playing') return;
    let shelves = 0;
    for (let dy = -1; dy <= 2; dy++) {
      for (let dz = -3; dz <= 3; dz++) {
        for (let dx = -3; dx <= 3; dx++) {
          if (this.world.getBlock(x + dx, y + dy, z + dz) === BlockId.Bookshelf) {
            shelves++;
          }
        }
      }
    }
    this.activeEnchantBookshelves = Math.min(15, shelves);
    this.clearAllInputs();
    this.usingCraftingTable = false;
    this.activeChestKey = null;
    this.appState = 'enchant';
    this.exitPointerLockSafe();
    this.syncDocumentState();
    this.emitHud(true);
  }

export function enchantInventorySlotImpl_3_1(this: any, slotIndex: number, option: EnchantOption): void {
    const slot = this.inventory[slotIndex];
    if (!slot) return;
    if (this.mode !== 'creative' && this.xpLevel < option.xpCost) {
      this.showToast(`Нужен ${option.xpCost} ур. опыта для зачарования!`);
      this.emitHud(true);
      return;
    }
    if (this.mode !== 'creative') {
      this.xpLevel = Math.max(0, this.xpLevel - option.xpCost);
    }
    this.inventory[slotIndex] = applyEnchantmentToStack(slot, option.id, option.level);
    this.sound.playAdvancement();
    this.showToast(`Зачаровано: ${tItemName(slot.id)} (${option.name})!`);
    this.updateHeldViewmodel();
    this.emitHud(true);
  }

export function smeltRecipeImpl_3_1(this: any, recipe: SmeltRecipe): boolean {
    const nextInv = this.inventory.map((s: any) => (s ? { ...s, enchants: s.enchants ? { ...s.enchants } : undefined } : null));
    const res = smeltRecipeOnce(nextInv, recipe);
    if (!res.ok) return false;
    this.inventory = nextInv;
    this.addXp(recipe.xp);
    this.sound.playPickup();
    this.unlockAdvancement('hot_topic');
    this.updateHeldViewmodel();
    this.showToast(`Переплавлено: ${tItemName(recipe.output.id)}!`);
    this.emitHud(true);
    return true;
  }

export function returnToTitleImpl_3_1(this: any): void {
    this.clearAllInputs();
    this.usingCraftingTable = false;
    this.activeChestKey = null;
    this.appState = 'title';
    this.sound.silenceAmbient();
    this.viewmodelGroup.visible = false;
    this.avatar.group.visible = false;
    this.highlightBox.visible = false;
    this.crackMesh.visible = false;
    this.exitPointerLockSafe();
    this.syncDocumentState();
    this.emitHud(true);
  }

export function respawnPlayerImpl_3_1(this: any): void {
    if (this.customSpawn) {
      this.player = createInitialPlayerState(this.customSpawn.x, this.customSpawn.y, this.customSpawn.z, 0);
      this.showToast(
        this.gameRules.keepInventory
          ? 'Возрождение у кровати · Инвентарь и опыт сохранены'
          : 'Возрождение у вашей кровати',
      );
    } else {
      const spawn = this.world.findSafeSpawn();
      this.player = createInitialPlayerState(spawn.x, spawn.y, spawn.z, spawn.yaw);
      this.showToast(
        this.gameRules.keepInventory
          ? 'Возрождение · Инвентарь и опыт сохранены'
          : 'Возрождение в точке спавна',
      );
    }
    this.hp = this.maxHp;
    this.hunger = this.maxHunger;
    this.oxygen = this.maxOxygen;
    this.lavaBurnState = createInitialLavaBurnState();
    this.damageFlash = 0;
    this.appState = 'playing';
    this.viewmodelGroup.visible = this.cameraView === 'first';
    this.syncDocumentState();
    this.requestPointerLockSafe();
    this.emitHud(true);
  }

export function setGameModeImpl_3_1(this: any, mode: GameMode): void {
    this.mode = mode;
    if (mode === 'creative') {
      this.hp = this.maxHp;
      this.hunger = this.maxHunger;
      this.oxygen = this.maxOxygen;
    } else {
      this.player.flying = false;
    }
    this.showToast(`Режим: ${mode === 'creative' ? 'Творческий' : 'Выживание'}`);
    this.emitHud(true);
  }

export function applyTerrainMaterialModeImpl_3_1(this: any, useBase: boolean): void {
    if (this.usingBaseTerrainMaterials === useBase) return;
    this.usingBaseTerrainMaterials = useBase;
    const opaqueMat = useBase ? this.baseOpaqueMaterial : this.opaqueMaterial;
    const cutoutMat = useBase ? this.baseCutoutMaterial : this.cutoutMaterial;
    const waterMat = useBase ? this.baseWaterMaterial : this.waterMaterial;
    for (const rec of this.chunkMeshes.values()) {
      if (rec.opaqueMesh) rec.opaqueMesh.material = opaqueMat;
      if (rec.cutoutMesh) rec.cutoutMesh.material = cutoutMat;
      if (rec.waterMesh) rec.waterMesh.material = waterMat;
    }
  }

