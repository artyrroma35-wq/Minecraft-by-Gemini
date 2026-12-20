import { _camDir } from '../MinecraftEngine';
import { BeaconEffectId } from '../../game/beacon';
import { TradeOffer } from '../../game/trading';
import { computeAnvilPreview } from '../../game/anvil';
import { computeBeaconPyramidTier } from '../../game/beacon';
import { executeTrade } from '../../game/trading';
import { getDisplayItemName } from '../../game/anvil';
import { applyHeroDiscount, getSmithingUpgradeResult } from '../../game/expansions';
import { hasBeaconSkyAccess } from '../../game/beacon';
import { hasStatusEffect } from '../../game/enchanting';
import { isBeaconEffectUnlocked } from '../../game/beacon';
import { tItemName } from '../../game/i18n';
import { type MultiplayerClient } from '../multiplayerClient';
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

export function resumeGameImpl_2_1(this: any): void {
    if (this.appState === 'gdrive' && this.gdriveOpenedFromTitle) {
      this.gdriveOpenedFromTitle = false;
      this.returnToTitle();
      return;
    }
    if (this.appState === 'gsheets' && this.gsheetsOpenedFromTitle) {
      this.gsheetsOpenedFromTitle = false;
      this.returnToTitle();
      return;
    }
    if (this.appState === 'gmail' && this.gmailOpenedFromTitle) {
      this.gmailOpenedFromTitle = false;
      this.returnToTitle();
      return;
    }
    if (this.appState === 'gmaps' && this.gmapsOpenedFromTitle) {
      this.gmapsOpenedFromTitle = false;
      this.returnToTitle();
      return;
    }
    if (this.appState === 'workspace' && this.workspaceOpenedFromTitle) {
      this.workspaceOpenedFromTitle = false;
      this.returnToTitle();
      return;
    }
    if (
      this.appState === 'paused' ||
      this.appState === 'inventory' ||
      this.appState === 'furnace' ||
      this.appState === 'chest' ||
      this.appState === 'enchant' ||
      this.appState === 'trade' ||
      this.appState === 'anvil' ||
      this.appState === 'beacon' ||
      this.appState === 'smithing' ||
      this.appState === 'brewing' ||
      this.appState === 'quests' ||
      this.appState === 'worldmap' ||
      this.appState === 'advancements' ||
      this.appState === 'multiplayer' ||
      this.appState === 'gdrive' ||
      this.appState === 'gsheets' ||
      this.appState === 'gmail' ||
      this.appState === 'gmaps' ||
      this.appState === 'workspace'
    ) {
      this.clearAllInputs();
      if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      this.chatOpen = false;
      this.usingCraftingTable = false;
      this.activeChestKey = null;
      this.activeBeaconPos = null;
      this.activeBrewingKey = null;
      const shouldRelock = this.overlayHadPointerLock;
      this.overlayHadPointerLock = false;
      this.appState = 'playing';
      this.syncDocumentState();
      if (shouldRelock) {
        this.requestPointerLockSafe();
      }
      this.emitHud(true);
    }
  }

export function pauseGameImpl_2_1(this: any): void {
    if (
      this.appState === 'playing' ||
      this.appState === 'inventory' ||
      this.appState === 'furnace' ||
      this.appState === 'chest' ||
      this.appState === 'enchant' ||
      this.appState === 'trade' ||
      this.appState === 'anvil' ||
      this.appState === 'beacon' ||
      this.appState === 'smithing' ||
      this.appState === 'brewing' ||
      this.appState === 'quests' ||
      this.appState === 'worldmap' ||
      this.appState === 'multiplayer' ||
      this.appState === 'gdrive' ||
      this.appState === 'gsheets' ||
      this.appState === 'gmail' ||
      this.appState === 'gmaps' ||
      this.appState === 'workspace'
    ) {
      this.clearAllInputs();
      this.chatOpen = false;
      this.usingCraftingTable = false;
      this.activeChestKey = null;
      this.activeBeaconPos = null;
      this.activeBrewingKey = null;
      this.appState = 'paused';
      this.sound.silenceAmbient();
      this.exitPointerLockSafe();
      this.syncDocumentState();
      this.emitHud(true);
    }
  }

export function openInventoryImpl_2_1(this: any, craftingTable = false): void {
    if (this.appState === 'playing') {
      this.clearAllInputs();
      this.chatOpen = false;
      this.usingCraftingTable = craftingTable;
      this.appState = 'inventory';
      this.exitPointerLockSafe();
      this.syncDocumentState();
      this.emitHud(true);
    } else if (
      this.appState === 'inventory' ||
      this.appState === 'furnace' ||
      this.appState === 'chest' ||
      this.appState === 'enchant' ||
      this.appState === 'trade' ||
      this.appState === 'anvil' ||
      this.appState === 'beacon' ||
      this.appState === 'smithing' ||
      this.appState === 'brewing' ||
      this.appState === 'quests' ||
      this.appState === 'worldmap' ||
      this.appState === 'multiplayer' ||
      this.appState === 'gdrive' ||
      this.appState === 'gsheets' ||
      this.appState === 'gmail' ||
      this.appState === 'gmaps' ||
      this.appState === 'workspace'
    ) {
      this.resumeGame();
    }
  }

export function openAnvilImpl_2_1(this: any): void {
    if (this.appState === 'playing') {
      this.clearAllInputs();
      this.usingCraftingTable = false;
      this.activeChestKey = null;
      this.activeBeaconPos = null;
      this.appState = 'anvil';
      this.exitPointerLockSafe();
      this.syncDocumentState();
      this.emitHud(true);
    }
  }

export function applyAnvilForgeImpl_2_1(this: any, primaryIdx: number, secondaryIdx: number | null, customName: string): boolean {
    const primary = this.inventory[primaryIdx] ?? null;
    const secondary =
      secondaryIdx !== null && secondaryIdx !== primaryIdx ? this.inventory[secondaryIdx] ?? null : null;
    const preview = computeAnvilPreview(primary, secondary, customName);
    if (!preview.valid || !preview.result) {
      this.showToast(preview.summary);
      this.emitHud(true);
      return false;
    }
    if (this.mode !== 'creative' && this.xpLevel < preview.xpCost) {
      this.showToast(`Нужен ${preview.xpCost} ур. опыта для ковки!`);
      this.emitHud(true);
      return false;
    }
    if (this.mode !== 'creative') {
      this.xpLevel = Math.max(0, this.xpLevel - preview.xpCost);
    }
    this.inventory[primaryIdx] = preview.result;
    if (secondaryIdx !== null && secondary && preview.consumeSecondaryCount > 0) {
      const remaining = secondary.count - preview.consumeSecondaryCount;
      this.inventory[secondaryIdx] = remaining > 0 ? { ...secondary, count: remaining } : null;
    }
    this.sound.playAnvilClang();
    this.spawnParticles(this.player.x, this.player.y + 1.1, this.player.z, '#facc15', 14);
    this.updateHeldViewmodel();
    this.showToast(`Выковано: ${getDisplayItemName(preview.result)}!`);
    this.emitHud(true);
    return true;
  }

export function openBeaconImpl_2_1(this: any, x: number, y: number, z: number): void {
    if (this.appState !== 'playing') return;
    this.syncBeaconAt(x, y, z);
    this.clearAllInputs();
    this.usingCraftingTable = false;
    this.activeChestKey = null;
    this.activeBeaconPos = { x, y, z };
    this.appState = 'beacon';
    this.exitPointerLockSafe();
    this.syncDocumentState();
    this.emitHud(true);
  }

export function setBeaconEffectImpl_2_1(this: any, effect: BeaconEffectId | null): void {
    if (!this.activeBeaconPos) return;
    const { x, y, z } = this.activeBeaconPos;
    const tier = computeBeaconPyramidTier((bx, by, bz) => this.world.getBlock(bx, by, bz), x, y, z);
    const skyClear = hasBeaconSkyAccess((bx, by, bz) => this.world.getBlock(bx, by, bz), x, y, z);
    if (effect !== null && (!skyClear || !isBeaconEffectUnlocked(effect, tier))) {
      this.showToast('Постройте большую пирамиду из драгоценных блоков под маяком!');
      this.emitHud(true);
      return;
    }
    this.syncBeaconAt(x, y, z, effect);
    if (effect !== null) {
      this.sound.playBeaconActivate();
      this.unlockAdvancement('beaconator');
      this.spawnParticles(x + 0.5, y + 1.2, z + 0.5, '#67e8f9', 22);
      const effectLabel =
        effect === 'speed'
          ? 'Скорость'
          : effect === 'haste'
            ? 'Спешка'
            : effect === 'jump_boost'
              ? 'Прыгучесть'
              : 'Регенерация';
      this.showToast(`Маяк активирован: ${effectLabel}!`);
    } else {
      this.showToast('Аура маяка отключена');
    }
    this.emitHud(true);
  }

export function executeVillagerTradeImpl_2_1(this: any, offer: TradeOffer): boolean {
    const heroDiscount = hasStatusEffect(this.statusEffects, 'hero_of_village');
    const effectiveOffer: TradeOffer = heroDiscount
      ? { ...offer, costCount: applyHeroDiscount(offer.costCount, true) }
      : offer;
    const nextInv = this.inventory.map((s: any) => (s ? { ...s, enchants: s.enchants ? { ...s.enchants } : undefined } : null));
    const res = executeTrade(nextInv, effectiveOffer, this.mode === 'creative');
    if (!res.ok) {
      this.showToast(res.reason ?? 'Недостаточно ресурсов для обмена');
      this.emitHud(true);
      return false;
    }
    this.inventory = nextInv;
    this.addXp(0.32);
    this.unlockAdvancement('villager_trader');
    this.sound.playPickup();
    this.updateHeldViewmodel();
    this.showToast(`Обмен выполнен: ${effectiveOffer.rewardCount}× ${tItemName(effectiveOffer.rewardId)}!`);
    this.emitHud(true);
    return true;
  }

export function applySmithingUpgradeImpl_2_1(this: any, slotIdx: number): boolean {
    const baseStack = this.inventory[slotIdx] ?? null;
    const hasIngot = this.mode === 'creative' || countItemInInventory(this.inventory, BlockId.NetheriteIngot) >= 1;
    const upgraded = getSmithingUpgradeResult(baseStack, hasIngot ? BlockId.NetheriteIngot : null);
    if (!upgraded) {
      this.showToast(!baseStack ? 'Выберите алмазный инструмент или броню' : 'Нужен Незеритовый слиток');
      this.emitHud(true);
      return false;
    }
    if (this.mode !== 'creative') {
      removeItemsFromInventory(this.inventory, BlockId.NetheriteIngot, 1);
    }
    this.inventory[slotIdx] = upgraded;
    this.sound.playAnvilClang();
    this.unlockAdvancement('netherite_age');
    this.spawnParticles(this.player.x, this.player.y + 1.1, this.player.z, '#a855f7', 16);
    this.updateHeldViewmodel();
    this.showToast(`Выковано: ${tItemName(upgraded.id)} (Незерит)!`);
    this.emitHud(true);
    return true;
  }

export function openBrewingStandImpl_2_1(this: any, x: number, y: number, z: number): void {
    if (this.appState !== 'playing') return;
    const key = brewingStandKey(x, y, z);
    if (!this.brewingStands.has(key)) {
      this.brewingStands.set(key, createBrewingStandState(key));
    }
    this.activeBrewingKey = key;
    this.clearAllInputs();
    this.chatOpen = false;
    this.appState = 'brewing';
    this.exitPointerLockSafe();
    this.syncDocumentState();
    this.emitHud(true);
  }

export function openBrewingQuickImpl_2_1(this: any): void {
    const key = brewingStandKey(Math.floor(this.player.x), Math.floor(this.player.y), Math.floor(this.player.z));
    if (!this.brewingStands.has(key)) {
      const stand = createBrewingStandState(key);
      if (this.mode === 'creative') {
        stand.fuelCharges = stand.maxFuelCharges;
      }
      this.brewingStands.set(key, stand);
    }
    this.activeBrewingKey = key;
    this.clearAllInputs();
    this.chatOpen = false;
    this.appState = 'brewing';
    this.exitPointerLockSafe();
    this.syncDocumentState();
    this.emitHud(true);
  }

export function openQuestJournalImpl_2_1(this: any): void {
    if (this.appState === 'quests') {
      this.resumeGame();
      return;
    }
    if (this.appState === 'playing' || this.appState === 'paused') {
      this.clearAllInputs();
      this.chatOpen = false;
      this.appState = 'quests';
      this.exitPointerLockSafe();
      this.syncDocumentState();
      this.emitHud(true);
    }
  }

export function claimQuestRewardByIdImpl_2_1(this: any, questId: string): boolean {
    const res = claimQuestReward(this.questState, questId);
    if (!res.quest) return false;
    this.questState = res.state;
    for (const item of res.quest.rewards) {
      addItemToInventory(this.inventory, item.id, item.count);
    }
    if (res.quest.xpLevels > 0) {
      this.grantXpLevels(res.quest.xpLevels);
    }
    this.sound.playAdvancement();
    this.updateHeldViewmodel();
    this.showToast(`Награда за «${res.quest.titleRu}» получена!`);
    this.emitHud(true);
    return true;
  }

export function recordQuestProgressImpl_2_1(this: any, eventType: QuestEventType, amount = 1): void {
    const outcome = recordQuestEvent(this.questState, eventType, amount);
    if (outcome.state === this.questState) return;
    this.questState = outcome.state;
    if (outcome.newlyCompleted.length > 0) {
      this.sound.playAdvancement();
      const first = outcome.newlyCompleted[0];
      this.showToast(`Контракт выполнен: «${first.titleRu}»! Заберите награду (Q)`);
      this.pushSystemChat(`✓ Квест выполнен: «${first.titleRu}» — откройте Кодекс приключений (Q), чтобы забрать награду.`);
    }
    this.emitHud(true);
  }

export function locateOrTeleportDungeonImpl_2_1(this: any, teleport: boolean): string {
    if (this.dimension !== 'overworld') {
      if (!teleport) return 'Подземные склепы находятся в Обычном мире (используйте /dim overworld).';
      this.travelToDimension('overworld');
    }
    const crypt = findNearestDungeonCrypt(
      this.overworldWorld.seed,
      this.player.x,
      this.player.z,
      this.dungeonRegistry.clearedIds,
    );
    if (!crypt) return 'Подземные склепы поблизости не найдены.';
    const surfaceY = Math.max(20, this.overworldWorld.findHighestSolidY(crypt.entranceX, crypt.entranceZ + 2) + 1);
    if (teleport) {
      this.teleportTo(crypt.entranceX + 0.5, surfaceY + 0.5, crypt.entranceZ + 2.5);
      const disc = markDungeonDiscovered(this.dungeonRegistry, crypt.id);
      this.dungeonRegistry = disc.state;
      this.recordQuestProgress('discover_crypt', 1);
      this.showToast(`Вы у входа в «${crypt.nameRu}»!`);
      return `Телепортация к подземелью «${crypt.nameRu}» (${crypt.entranceX}, ${surfaceY}, ${crypt.entranceZ + 2}). Спуститесь по лестнице вниз!`;
    }
    return `Ближайший склеп: «${crypt.nameRu}» в (${crypt.entranceX}, ${crypt.floorY}, ${crypt.entranceZ}), дистанция ~${Math.round(crypt.distance)}м. Введите /dungeon tp для перехода.`;
  }

export function summonWitherBossAheadImpl_2_1(this: any): void {
    this.camera.getWorldDirection(_camDir);
    const sx = this.player.x + _camDir.x * 8;
    const sz = this.player.z + _camDir.z * 8;
    const sy = Math.max(this.player.y + 1.5, this.world.findHighestSolidY(Math.floor(sx), Math.floor(sz)) + 2);
    this.mobs.spawnMob('wither_boss', sx, sy, sz);
    this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.45);
    this.sound.playExplosion();
    this.spawnParticles(sx, sy + 1.5, sz, '#a855f7', 24);
    this.showToast('Иссушитель (300 HP) пробудился! Остерегайтесь 2-й фазы (<50% HP)!');
    this.emitHud(true);
  }

export function awakenCryptAltarImpl_2_1(this: any, x: number, y: number, z: number): void {
    const existing = this.mobs.mobs.find((m: any) => m.kind === 'wither_boss' && !m.dead && m.dyingTimer <= 0);
    if (existing) {
      this.showToast('Иссушитель уже пробуждён поблизости!');
      return;
    }
    this.world.setBlock(x, y, z, BlockId.Obsidian);
    this.mobs.spawnMob('wither_boss', x + 0.5, y + 1.5, z + 0.5);
    this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.5);
    this.sound.playExplosion();
    this.spawnParticles(x + 0.5, y + 1.4, z + 0.5, '#a855f7', 28);
    this.pushSystemChat('☠ Алтарь склепа активирован! Пробудился двухфазный Иссушитель (300 HP)!');
    this.showToast('☠ Иссушитель пробудился в Алтарном зале!');
    this.emitHud(true);
  }

export function checkWitherSummonAtImpl_2_1(this: any, x: number, y: number, z: number): void {
    const match = tryConsumeWitherSummonRitual(
      this.boundGetBlock,
      (bx, by, bz, id) => this.world.setBlock(bx, by, bz, id),
      x,
      y,
      z,
    );
    if (!match) return;
    this.mobs.spawnMob('wither_boss', match.spawnX, match.spawnY + 1.2, match.spawnZ);
    this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.55);
    this.sound.playExplosion();
    this.spawnParticles(match.spawnX, match.spawnY + 1.5, match.spawnZ, '#a855f7', 28);
    this.pushSystemChat('☠ Ритуал песка душ завершён! Призван Иссушитель (300 HP)!');
    this.showToast('☠ Призван Иссушитель (300 HP)!');
    this.emitHud(true);
  }

export function throwSplashPotionImpl_2_1(this: any, kind: 'harming' | 'healing'): void {
    this.camera.getWorldDirection(_camDir);
    const impactX = this.player.x + _camDir.x * 3.8;
    const impactY = this.player.y + 1.1 + _camDir.y * 2.2;
    const impactZ = this.player.z + _camDir.z * 3.8;
    const color = kind === 'healing' ? '#fb7185' : '#9333ea';
    this.spawnParticles(impactX, impactY, impactZ, color, 20);

    if (kind === 'healing') {
      this.hp = Math.min(this.maxHp, this.hp + 8);
    }

    let hitCount = 0;
    for (const mob of [...this.mobs.mobs]) {
      if (mob.dead || mob.dyingTimer > 0) continue;
      const d = Math.hypot(mob.x - impactX, mob.y + 1.0 - impactY, mob.z - impactZ);
      if (d > 5.2) continue;
      if (kind === 'healing') {
        const isUndead = mob.kind === 'wither_boss' || mob.kind === 'zombie' || mob.kind === 'skeleton';
        if (!isUndead) continue;
        const killed = this.mobs.damageMob(mob, 12, impactX, impactZ, 'splash_healing');
        this.spawnParticles(mob.x, mob.y + 1.2, mob.z, '#ff8fa3', 12);
        if (killed) this.handleMobKilled(mob);
        hitCount++;
      } else {
        const killed = this.mobs.damageMob(mob, 10, impactX, impactZ, 'splash_harming');
        this.spawnParticles(mob.x, mob.y + 1.2, mob.z, '#c084fc', 12);
        if (killed) this.handleMobKilled(mob);
        hitCount++;
      }
    }

    if (kind === 'healing') {
      this.showToast(
        hitCount > 0
          ? `Взрывное лечение (+8 HP, поражено нежити: ${hitCount})!`
          : 'Взрывное зелье лечения (+8 HP)',
      );
    } else {
      this.showToast(
        hitCount > 0
          ? `Взрывное зелье урона: поражено целей ${hitCount}!`
          : 'Взрывное зелье урона разбилось',
      );
    }
  }

export function openWorldMapImpl_2_1(this: any): void {
    if (this.appState === 'worldmap') {
      this.resumeGame();
      return;
    }
    if (this.appState === 'playing' || this.appState === 'paused') {
      this.clearAllInputs();
      this.chatOpen = false;
      this.appState = 'worldmap';
      this.exitPointerLockSafe();
      this.syncDocumentState();
      this.emitHud(true);
    }
  }

export function openAdvancementsImpl_2_1(this: any): void {
    if (this.appState === 'advancements') {
      this.resumeGame();
      return;
    }
    if (this.appState === 'playing' || this.appState === 'paused') {
      this.clearAllInputs();
      this.chatOpen = false;
      this.appState = 'advancements';
      this.exitPointerLockSafe();
      this.syncDocumentState();
      this.emitHud(true);
    }
  }

export function openMultiplayerImpl_2_1(this: any, initialRoomId?: string): void {
    if (initialRoomId && initialRoomId.trim()) {
      this.mpRoomId = initialRoomId.trim().toUpperCase();
    }
    if (this.appState === 'multiplayer') {
      this.resumeGame();
      return;
    }
    if (this.appState === 'title') {
      this.startGame();
    }
    this.clearAllInputs();
    this.chatOpen = false;
    this.appState = 'multiplayer';
    this.exitPointerLockSafe();
    this.syncDocumentState();
    this.emitHud(true);
  }

export function openGoogleDriveImpl_2_1(this: any): void {
    if (this.appState === 'gdrive') {
      this.resumeGame();
      return;
    }
    this.gdriveOpenedFromTitle = this.appState === 'title';
    this.clearAllInputs();
    this.chatOpen = false;
    this.appState = 'gdrive';
    this.exitPointerLockSafe();
    this.syncDocumentState();
    this.emitHud(true);
  }

export function openGoogleSheetsImpl_2_1(this: any): void {
    if (this.appState === 'gsheets') {
      this.resumeGame();
      return;
    }
    this.gsheetsOpenedFromTitle =
      this.appState === 'title' ||
      (this.appState === 'workspace' && this.workspaceOpenedFromTitle) ||
      (this.appState === 'gmail' && this.gmailOpenedFromTitle);
    this.workspaceOpenedFromTitle = false;
    this.gmailOpenedFromTitle = false;
    this.clearAllInputs();
    this.chatOpen = false;
    this.appState = 'gsheets';
    this.exitPointerLockSafe();
    this.syncDocumentState();
    this.emitHud(true);
  }

export function openGmailImpl_2_1(this: any): void {
    if (this.appState === 'gmail') {
      this.resumeGame();
      return;
    }
    this.gmailOpenedFromTitle =
      this.appState === 'title' ||
      (this.appState === 'workspace' && this.workspaceOpenedFromTitle) ||
      (this.appState === 'gsheets' && this.gsheetsOpenedFromTitle);
    this.workspaceOpenedFromTitle = false;
    this.gsheetsOpenedFromTitle = false;
    this.clearAllInputs();
    this.chatOpen = false;
    this.appState = 'gmail';
    this.exitPointerLockSafe();
    this.syncDocumentState();
    this.emitHud(true);
  }

export function openGoogleMapsImpl_2_1(this: any): void {
    if (this.appState === 'gmaps') {
      this.resumeGame();
      return;
    }
    this.gmapsOpenedFromTitle =
      this.appState === 'title' ||
      (this.appState === 'workspace' && this.workspaceOpenedFromTitle) ||
      (this.appState === 'gsheets' && this.gsheetsOpenedFromTitle) ||
      (this.appState === 'gmail' && this.gmailOpenedFromTitle);
    this.workspaceOpenedFromTitle = false;
    this.gsheetsOpenedFromTitle = false;
    this.gmailOpenedFromTitle = false;
    this.clearAllInputs();
    this.chatOpen = false;
    this.appState = 'gmaps';
    this.exitPointerLockSafe();
    this.syncDocumentState();
    this.emitHud(true);
  }

export function openGoogleWorkspaceImpl_2_1(this: any): void {
    if (this.appState === 'workspace') {
      this.resumeGame();
      return;
    }
    this.workspaceOpenedFromTitle =
      this.appState === 'title' ||
      (this.appState === 'gsheets' && this.gsheetsOpenedFromTitle) ||
      (this.appState === 'gmail' && this.gmailOpenedFromTitle) ||
      (this.appState === 'gmaps' && this.gmapsOpenedFromTitle);
    this.gsheetsOpenedFromTitle = false;
    this.gmailOpenedFromTitle = false;
    this.gmapsOpenedFromTitle = false;
    this.clearAllInputs();
    this.chatOpen = false;
    this.appState = 'workspace';
    this.exitPointerLockSafe();
    this.syncDocumentState();
    this.emitHud(true);
  }

export async function ensureMultiplayerClientImpl_2_1(this: any): Promise<MultiplayerClient> {
    if (this.multiplayer) return this.multiplayer;
    const { MultiplayerClient: MpClient } = await import('../multiplayerClient');
    if (this.multiplayer) return this.multiplayer;
    this.multiplayer = new MpClient(this.scene, {
      onWelcome: (_playerId, roomId, roomSeed, players, blockDeltas, chat) => {
        this.mpConnected = true;
        this.mpRoomId = roomId;
        this.mpRoomSeed = roomSeed;
        this.mpError = null;
        if (roomSeed && roomSeed !== this.overworldWorld.seed) {
          this.resetWorldWithSeed(roomSeed, this.mode);
        }
        this.mpPlayers = players.map((p) => ({
          id: p.id,
          name: p.name,
          color: p.color,
          dimension: p.dimension,
          x: Math.round(p.x),
          y: Math.round(p.y),
          z: Math.round(p.z),
        }));
        if (chat.length > 0) {
          this.chatMessages = [...this.chatMessages.slice(-12), ...chat].slice(-40);
        }
        this.remoteBlockApplying = true;
        try {
          for (const d of blockDeltas) {
            const targetWorld =
              d.dimension === 'nether' ? this.netherWorld : d.dimension === 'end' ? this.endWorld : this.overworldWorld;
            targetWorld.setBlock(d.x, d.y, d.z, d.id);
          }
        } finally {
          this.remoteBlockApplying = false;
        }
        this.showToast(`Подключено к облачной комнате «${roomId}» (сид: ${roomSeed})`);
        this.emitHud(true);
      },
      onBlockDelta: (delta) => {
        this.remoteBlockApplying = true;
        try {
          const targetWorld =
            delta.dimension === 'nether'
              ? this.netherWorld
              : delta.dimension === 'end'
                ? this.endWorld
                : this.overworldWorld;
          targetWorld.setBlock(delta.x, delta.y, delta.z, delta.id);
          if (delta.dimension === this.dimension) {
            this.markLightAreaDirty(delta.x, delta.z);
          }
        } finally {
          this.remoteBlockApplying = false;
        }
      },
      onChat: (msg) => {
        if (this.chatMessages.some((m: any) => m.id === msg.id)) return;
        this.chatMessages = [...this.chatMessages, msg].slice(-40);
        this.emitHud(true);
      },
      onPlayersChanged: (players) => {
        this.mpPlayers = players.map((p) => ({
          id: p.id,
          name: p.name,
          color: p.color,
          dimension: p.dimension,
          x: Math.round(p.x),
          y: Math.round(p.y),
          z: Math.round(p.z),
        }));
        this.emitHud(true);
      },
      onStatusChanged: (connected, roomId, playerName, error) => {
        this.mpConnected = connected;
        this.mpRoomId = roomId;
        this.mpPlayerName = playerName;
        this.mpError = error ?? null;
        this.emitHud(true);
      },
    });
    return this.multiplayer;
  }

export async function connectMultiplayerImpl_2_1(this: any, roomId: string, playerName: string, isPublic = true): Promise<void> {
    this.mpRoomId = roomId.trim().toUpperCase() || 'SURVIVAL-1';
    this.mpPlayerName = playerName.trim() || 'Стив';
    this.mpError = null;
    this.emitHud(true);
    const mp = await this.ensureMultiplayerClient();
    await mp.connect(
      this.mpRoomId,
      this.mpPlayerName,
      this.overworldWorld.seed,
      {
        dimension: this.dimension,
        x: this.player.x,
        y: this.player.y,
        z: this.player.z,
      },
      isPublic,
    );
    this.emitHud(true);
  }

export function setChatOpenImpl_2_1(this: any, open: boolean): void {
    if (this.appState !== 'playing' && open) return;
    this.chatOpen = open;
    if (open) {
      this.chatHadPointerLock = Boolean(document.pointerLockElement);
      this.clearAllInputs();
      this.exitPointerLockSafe();
    } else if (this.appState === 'playing' && this.chatHadPointerLock) {
      this.chatHadPointerLock = false;
      this.requestPointerLockSafe();
    } else {
      this.chatHadPointerLock = false;
    }
    this.emitHud(true);
  }

