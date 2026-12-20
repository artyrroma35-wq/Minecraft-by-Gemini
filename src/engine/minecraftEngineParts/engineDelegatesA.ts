import { buildChunkGeometry } from '../mesher';
import { sampleWorldMapGrid } from '../systems/mapSampler';
import { getRaidWaveMobs } from '../../game/expansions';
import * as THREE from 'three/webgpu';
import { BeaconEffectId } from '../../game/beacon';
import { BlockId } from '../../game/blocks';
import { DimensionId } from '../../game/dimensions';
import { EnchantOption, type StatusEffectId } from '../../game/enchanting';
import { GAME_RULES_META, type GameRuleId } from '../../game/gamerules';
import { InventorySlot, addItemToInventory } from '../../game/crafting';
import { MobKind } from '../mobs';
import { STARTER_KITS, type StarterKitId } from '../../game/kits';
import { TradeOffer } from '../../game/trading';
import { WorldWaypoint, saveWaypoints } from '../../game/expansions';
import { addDynamicQuest, setActiveTrackedQuest, type QuestDefinition, type QuestEventType } from '../../game/quests';
import { addWaypointAtImpl_3_1, addWaypointImpl_3_1, applyBatchVoxelEditsImpl_3_1, applyDecisionActionImpl_3_1, applyStatusEffectImpl_3_1, buildPyramidImpl_3_1, buildSphereImpl_3_1, buildStructureImpl_3_1, enchantInventorySlotImpl_3_1, importWaypointsImpl_3_1, openChestImpl_3_1, openEnchantingTableImpl_3_1, pickTargetBlockImpl_3_1, pushSystemChatImpl_3_1, sendChatOrCommandImpl_3_1, startPillagerRaidImpl_3_1, teleportToImpl_3_1, triggerAcousticVibrationImpl_3_1, undoLastBuildImpl_3_1, updateActiveChestImpl_3_1 } from './methods03';
import { apply4kTexturesAsyncImpl_1_1, attachBuiltChunkMeshesImpl_1_1, clearAllInputsImpl_1_1, disposeChunkMeshImpl_1_1, evictFarthestBehindCameraChunkImpl_1_1, getNearDetailRadiusImpl_1_1, getUltraAssetStatusImpl_1_1, rebuildInitialChunksImpl_1_1, registerPerfHookImpl_1_1, setDifficultyImpl_1_1, setUltraAssetPrefImpl_1_1, setVirtualJumpImpl_1_1, startGameImpl_1_1, streamChunksImpl_1_1, syncFogDistanceImpl_1_1 } from './methods01';
import { applyAnvilForgeImpl_2_1, applySmithingUpgradeImpl_2_1, awakenCryptAltarImpl_2_1, checkWitherSummonAtImpl_2_1, claimQuestRewardByIdImpl_2_1, connectMultiplayerImpl_2_1, ensureMultiplayerClientImpl_2_1, executeVillagerTradeImpl_2_1, locateOrTeleportDungeonImpl_2_1, openAdvancementsImpl_2_1, openAnvilImpl_2_1, openBeaconImpl_2_1, openBrewingQuickImpl_2_1, openBrewingStandImpl_2_1, openGmailImpl_2_1, openGoogleDriveImpl_2_1, openGoogleMapsImpl_2_1, openGoogleSheetsImpl_2_1, openGoogleWorkspaceImpl_2_1, openInventoryImpl_2_1, openMultiplayerImpl_2_1, openQuestJournalImpl_2_1, openWorldMapImpl_2_1, pauseGameImpl_2_1, recordQuestProgressImpl_2_1, resumeGameImpl_2_1, setBeaconEffectImpl_2_1, setChatOpenImpl_2_1, summonWitherBossAheadImpl_2_1, throwSplashPotionImpl_2_1 } from './methods02';
import { clampPhotoFov, normalizePhotoTime } from '../../game/photoMode';
import { computeFillPlatformBlocks, type BlueprintId, type WorldVoxelEdit } from '../../game/builderTools';
import { getDifficultyConfig, type DifficultyId } from '../../game/difficulty';
import { getWorldPresetConfig, type WorldPresetId } from '../../game/worldPresets';
import { type ChunkMeshes } from '../mesher';
import { type DirectorActionRecommendation } from '../../services/geminiDecisions';
import { type MultiplayerClient } from '../multiplayerClient';
import { type UltraAssetPrefs, type UltraAssetStatus } from '../../game/ultraAssets';
import { interactBrewingStandImpl } from './engineLifecycle';
import { MinecraftEngineDelegatesB } from './engineDelegatesB';
import type { AppState, CameraView, GameMode, HudSnapshot, MinimapData, PreloadProgress, RenderedChunk, SavedWorldData } from './engineTypes';
export class MinecraftEngineDelegatesA extends MinecraftEngineDelegatesB {
  protected getNearDetailRadius(): number {
    return getNearDetailRadiusImpl_1_1.apply(this, arguments as any);
  }

  protected syncFogDistance(): void {
    return syncFogDistanceImpl_1_1.apply(this, arguments as any);
  }

  protected registerPerfHook(): void {
    return registerPerfHookImpl_1_1.apply(this, arguments as any);
  }

  protected getUltraAssetStatus(): UltraAssetStatus {
    return getUltraAssetStatusImpl_1_1.apply(this, arguments as any);
  }

  protected async apply4kTexturesAsync(
    enabled: boolean,
    notify = false,
    onProgress?: (fraction: number, detail: string) => void,
  ): Promise<void> {
    return apply4kTexturesAsyncImpl_1_1.apply(this, arguments as any);
  }

  setUltraAssetPref(key: keyof UltraAssetPrefs, value: boolean): void {
    return setUltraAssetPrefImpl_1_1.apply(this, arguments as any);
  }

  protected rebuildInitialChunks(): void {
    return rebuildInitialChunksImpl_1_1.apply(this, arguments as any);
  }

  protected attachBuiltChunkMeshes(cx: number, cz: number, built: ChunkMeshes): void {
    return attachBuiltChunkMeshesImpl_1_1.apply(this, arguments as any);
  }

  protected buildAndAttachChunk(cx: number, cz: number): void {
    const chunk = (this as any).world.getChunk(cx, cz);
    chunk.dirty = false;
    const extra = (this as any).fluids.hasDynamicFluidInChunk(cx, cz) ? (this as any).chunkMeshExtra : (this as any).chunkMeshExtraFast;
    const built = buildChunkGeometry((this as any).world, cx, cz, extra);
    (this as any).attachBuiltChunkMeshes(cx, cz, built);
  }

  protected disposeChunkMesh(rec: RenderedChunk): void {
    return disposeChunkMeshImpl_1_1.apply(this, arguments as any);
  }

  protected evictFarthestBehindCameraChunk(
    pcx: number,
    pcz: number,
    lookX: number,
    lookZ: number,
    minSafeDist: number,
  ): boolean {
    return evictFarthestBehindCameraChunkImpl_1_1.apply(this, arguments as any);
  }

  protected streamChunks(): void {
    return streamChunksImpl_1_1.apply(this, arguments as any);
  }

  // --- Public UI Controls ---

  protected clearAllInputs(): void {
    return clearAllInputsImpl_1_1.apply(this, arguments as any);
  }

  setVirtualMove(forward: number, strafe: number): void {
    (this as any).virtualForward = THREE.MathUtils.clamp(forward, -1, 1);
    (this as any).virtualStrafe = THREE.MathUtils.clamp(strafe, -1, 1);
  }

  setVirtualJump(held: boolean): void {
    return setVirtualJumpImpl_1_1.apply(this, arguments as any);
  }

  setVirtualSprint(active: boolean): void {
    (this as any).virtualSprint = active;
  }

  setVirtualSneak(active: boolean): void {
    (this as any).virtualSneak = active;
  }

  setVirtualMining(held: boolean): void {
    if (held && !(this as any).virtualMining && (this as any).appState === 'playing') {
      (this as any).swingTimer = 0.24;
      (this as any).sound.playSwing();
      (this as any).tryAttackMob();
    } else if (!held && (this as any).virtualMining) {
      (this as any).resetMining();
    }
    (this as any).virtualMining = held;
  }

  triggerVirtualUse(): void {
    if ((this as any).appState === 'playing') {
      (this as any).rightMouseJustPressed = true;
    }
  }

  startGame(
    mode?: GameMode,
    seed?: string,
    difficulty?: DifficultyId,
    worldPreset?: WorldPresetId,
  ): void {
    return startGameImpl_1_1.apply(this, arguments as any);
  }

  setDifficulty(next: DifficultyId, announce = true): void {
    return setDifficultyImpl_1_1.apply(this, arguments as any);
  }

  getGameRule(rule: GameRuleId): boolean {
    return (this as any).gameRules[rule];
  }

  setGameRule(rule: GameRuleId, value: boolean, announce = true): void {
    (this as any).gameRules = { ...(this as any).gameRules, [rule]: value };
    if (announce) {
      const meta = GAME_RULES_META[rule];
      (this as any).showToast(`Правило «${meta.labelRu}»: ${value ? 'ВКЛ' : 'ВЫКЛ'}`);
    }
    (this as any).emitHud(true);
  }

  resumeGame(): void {
    return resumeGameImpl_2_1.apply(this, arguments as any);
  }

  pauseGame(): void {
    return pauseGameImpl_2_1.apply(this, arguments as any);
  }

  openInventory(craftingTable = false): void {
    return openInventoryImpl_2_1.apply(this, arguments as any);
  }

  openFurnace(): void {
    if ((this as any).appState === 'playing') {
      (this as any).clearAllInputs();
      (this as any).usingCraftingTable = false;
      (this as any).appState = 'furnace';
      (this as any).exitPointerLockSafe();
      (this as any).syncDocumentState();
      (this as any).emitHud(true);
    }
  }

  openAnvil(): void {
    return openAnvilImpl_2_1.apply(this, arguments as any);
  }

  applyAnvilForge(primaryIdx: number, secondaryIdx: number | null, customName: string): boolean {
    return applyAnvilForgeImpl_2_1.apply(this, arguments as any);
  }

  openBeacon(x: number, y: number, z: number): void {
    return openBeaconImpl_2_1.apply(this, arguments as any);
  }

  setBeaconEffect(effect: BeaconEffectId | null): void {
    return setBeaconEffectImpl_2_1.apply(this, arguments as any);
  }

  openTrade(): void {
    if ((this as any).appState === 'playing') {
      (this as any).clearAllInputs();
      (this as any).usingCraftingTable = false;
      (this as any).activeChestKey = null;
      (this as any).appState = 'trade';
      (this as any).exitPointerLockSafe();
      (this as any).syncDocumentState();
      (this as any).emitHud(true);
    }
  }

  executeVillagerTrade(offer: TradeOffer): boolean {
    return executeVillagerTradeImpl_2_1.apply(this, arguments as any);
  }

  // --- Expansion Modals & Actions: Smithing, World Map, Waypoints, Chat/Commands, Raids & Multiplayer ---

  openSmithing(): void {
    if ((this as any).appState === 'playing') {
      (this as any).clearAllInputs();
      (this as any).chatOpen = false;
      (this as any).appState = 'smithing';
      (this as any).exitPointerLockSafe();
      (this as any).syncDocumentState();
      (this as any).emitHud(true);
    }
  }

  applySmithingUpgrade(slotIdx: number): boolean {
    return applySmithingUpgradeImpl_2_1.apply(this, arguments as any);
  }

  // --- v4.1 Dungeons, Alchemy Brewing Stand, Two-Phase Wither & Adventure Quests ---

  openBrewingStand(x: number, y: number, z: number): void {
    return openBrewingStandImpl_2_1.apply(this, arguments as any);
  }

  openBrewingQuick(): void {
    return openBrewingQuickImpl_2_1.apply(this, arguments as any);
  }

  openQuestJournal(): void {
    return openQuestJournalImpl_2_1.apply(this, arguments as any);
  }

  interactBrewingStand(
    action:
      | { type: 'refuel'; invSlot: number }
      | { type: 'set_ingredient'; invSlot: number }
      | { type: 'take_ingredient' }
      | { type: 'set_bottle'; bottleIdx: 0 | 1 | 2; invSlot: number }
      | { type: 'take_bottle'; bottleIdx: 0 | 1 | 2 }
      | { type: 'quick_load'; ingredientId: BlockId; bottleId: BlockId },
  ): boolean {
    return interactBrewingStandImpl.call(this, action);
  }

  selectTrackedQuest(questId: string): void {
    (this as any).questState = setActiveTrackedQuest((this as any).questState, questId);
    (this as any).emitHud(true);
  }

  claimQuestRewardById(questId: string): boolean {
    return claimQuestRewardByIdImpl_2_1.apply(this, arguments as any);
  }

  addDynamicQuestContract(contract: QuestDefinition): void {
    (this as any).questState = addDynamicQuest((this as any).questState, contract);
    (this as any).showToast(`Новый контракт: ${contract.titleRu}`);
    (this as any).emitHud(true);
  }

  recordQuestProgress(eventType: QuestEventType, amount = 1): void {
    return recordQuestProgressImpl_2_1.apply(this, arguments as any);
  }

  locateOrTeleportDungeon(teleport: boolean): string {
    return locateOrTeleportDungeonImpl_2_1.apply(this, arguments as any);
  }

  summonWitherBossAhead(): void {
    return summonWitherBossAheadImpl_2_1.apply(this, arguments as any);
  }

  protected awakenCryptAltar(x: number, y: number, z: number): void {
    return awakenCryptAltarImpl_2_1.apply(this, arguments as any);
  }

  protected checkWitherSummonAt(x: number, y: number, z: number): void {
    return checkWitherSummonAtImpl_2_1.apply(this, arguments as any);
  }

  protected throwSplashPotion(kind: 'harming' | 'healing'): void {
    return throwSplashPotionImpl_2_1.apply(this, arguments as any);
  }

  openWorldMap(): void {
    return openWorldMapImpl_2_1.apply(this, arguments as any);
  }

  openAdvancements(): void {
    return openAdvancementsImpl_2_1.apply(this, arguments as any);
  }

  openMultiplayer(initialRoomId?: string): void {
    return openMultiplayerImpl_2_1.apply(this, arguments as any);
  }

  openGoogleDrive(): void {
    return openGoogleDriveImpl_2_1.apply(this, arguments as any);
  }

  openGoogleSheets(): void {
    return openGoogleSheetsImpl_2_1.apply(this, arguments as any);
  }

  openGmail(): void {
    return openGmailImpl_2_1.apply(this, arguments as any);
  }

  openGoogleMaps(): void {
    return openGoogleMapsImpl_2_1.apply(this, arguments as any);
  }

  openGoogleWorkspace(): void {
    return openGoogleWorkspaceImpl_2_1.apply(this, arguments as any);
  }

  protected async ensureMultiplayerClient(): Promise<MultiplayerClient> {
    return ensureMultiplayerClientImpl_2_1.apply(this, arguments as any);
  }

  async connectMultiplayer(roomId: string, playerName: string, isPublic = true): Promise<void> {
    return connectMultiplayerImpl_2_1.apply(this, arguments as any);
  }

  disconnectMultiplayer(): void {
    void (this as any).multiplayer?.disconnect();
    (this as any).mpError = null;
    (this as any).showToast('Отключено от облачной комнаты');
    (this as any).emitHud(true);
  }

  teleportToPlayer(x: number, y: number, z: number, dimension: DimensionId): void {
    if (dimension !== (this as any).dimension) {
      (this as any).travelToDimension(dimension);
    }
    (this as any).teleportTo(x, Math.max(2, y + 0.5), z);
  }

  setChatOpen(open: boolean): void {
    return setChatOpenImpl_2_1.apply(this, arguments as any);
  }

  protected pushSystemChat(text: string): void {
    return pushSystemChatImpl_3_1.apply(this, arguments as any);
  }

  addWaypoint(name: string, color = '#38bdf8'): void {
    return addWaypointImpl_3_1.apply(this, arguments as any);
  }

  addWaypointAt(name: string, x: number, z: number, color = '#38bdf8'): WorldWaypoint {
    return addWaypointAtImpl_3_1.apply(this, arguments as any);
  }

  removeWaypoint(id: string): void {
    (this as any).waypoints = (this as any).waypoints.filter((w: WorldWaypoint) => w.id !== id);
    saveWaypoints((this as any).waypoints);
    (this as any).emitHud(true);
  }

  importWaypoints(incoming: WorldWaypoint[]): number {
    return importWaypointsImpl_3_1.apply(this, arguments as any);
  }

  teleportTo(x: number, y: number, z: number): void {
    return teleportToImpl_3_1.apply(this, arguments as any);
  }

  /** Samples a square grid of surface colors around the player for the fullscreen interactive World Map */
  getWorldMapSample(radius = 56): { size: number; centerX: number; centerZ: number; colors: string[] } {
    return sampleWorldMapGrid((this as any).world, (this as any).player.x, (this as any).player.z, radius);
  }

  startPillagerRaid(): void {
    return startPillagerRaidImpl_3_1.apply(this, arguments as any);
  }

  protected spawnRaidWave(wave: number): void {
    const kinds = getRaidWaveMobs(wave);
    kinds.forEach((kind, idx) => {
      const ang = (idx / Math.max(1, kinds.length)) * Math.PI * 2;
      const dist = 12 + (idx % 3) * 3;
      const sx = Math.floor((this as any).player.x + Math.cos(ang) * dist);
      const sz = Math.floor((this as any).player.z + Math.sin(ang) * dist);
      const sy = Math.max(20, (this as any).world.findHighestSolidY(sx, sz) + 1);
      (this as any).mobs.spawnMob(kind as MobKind, sx + 0.5, sy, sz + 0.5);
    });
  }

  sendChatOrCommand(raw: string): void {
    return sendChatOrCommandImpl_3_1.apply(this, arguments as any);
  }

  applyStatusEffect(effect: StatusEffectId | 'clear', durationSec?: number): void {
    return applyStatusEffectImpl_3_1.apply(this, arguments as any);
  }

  grantXpLevels(levels: number): void {
    const safeLevels = Math.max(1, Math.min(100, Math.round(levels)));
    (this as any).xpLevel += safeLevels;
    (this as any).sound.playPickup();
    (this as any).showToast(`+${safeLevels} ур. опыта (всего ${(this as any).xpLevel})`);
    (this as any).emitHud(true);
  }

  protected applyBatchVoxelEdits(edits: readonly WorldVoxelEdit[], label: string): number {
    return applyBatchVoxelEditsImpl_3_1.apply(this, arguments as any);
  }

  buildStructure(blueprintId: BlueprintId): number {
    return buildStructureImpl_3_1.apply(this, arguments as any);
  }

  fillRegion(blockId: BlockId, radius: number): number {
    const edits = computeFillPlatformBlocks((this as any).player.x, (this as any).player.y, (this as any).player.z, radius, blockId);
    const label = blockId === BlockId.Air ? `Расчистка R=${radius}` : `Площадка R=${radius}`;
    return (this as any).applyBatchVoxelEdits(edits, label);
  }

  buildSphere(blockId: BlockId, radius: number, hollow: boolean): number {
    return buildSphereImpl_3_1.apply(this, arguments as any);
  }

  buildPyramid(blockId: BlockId, radius: number, hollow: boolean): number {
    return buildPyramidImpl_3_1.apply(this, arguments as any);
  }

  grantStarterKit(kitId: StarterKitId): number {
    const kit = STARTER_KITS[kitId];
    for (const grant of kit.items) {
      addItemToInventory((this as any).inventory, grant.itemId, grant.count);
    }
    (this as any).updateHeldViewmodel();
    (this as any).sound.playPickup();
    (this as any).showToast(`Выдан: ${kit.labelRu}`);
    (this as any).emitHud(true);
    return kit.items.length;
  }

  notifyDecision(toastText: string, chatText?: string): void {
    (this as any).showToast(toastText);
    if (chatText) {
      (this as any).pushSystemChat(chatText);
    }
    (this as any).emitHud(true);
  }

  applyDecisionAction(action: DirectorActionRecommendation): string {
    return applyDecisionActionImpl_3_1.apply(this, arguments as any);
  }

  getWorldInfoSummary(): string {
    const presetCfg = getWorldPresetConfig((this as any).worldPreset);
    const diffCfg = getDifficultyConfig((this as any).difficulty);
    const dimLabel =
      (this as any).dimension === 'nether' ? 'Незер' : (this as any).dimension === 'end' ? 'Край' : 'Обычный мир';
    return `Мир «${(this as any).world.seed}» · Тип: ${presetCfg.labelRu} · Измерение: ${dimLabel} · Сложность: ${diffCfg.labelRu} · Отмены /undo: ${(this as any).buildUndoHistory.size}`;
  }

  setNormalizedTimeOfDay(timeOfDay: number): void {
    (this as any).sky.timeOfDay = normalizePhotoTime(timeOfDay);
    (this as any).emitHud(true);
  }

  setPhotoFovOverride(fov: number | null): void {
    (this as any).photoFovOverride = fov === null ? null : clampPhotoFov(fov);
    if ((this as any).photoFovOverride !== null) {
      (this as any).camera.fov = (this as any).photoFovOverride;
      (this as any).camera.updateProjectionMatrix();
    }
  }

  undoLastBuild(): { label: string; restored: number } | null {
    return undoLastBuildImpl_3_1.apply(this, arguments as any);
  }

  pickTargetBlock(): boolean {
    return pickTargetBlockImpl_3_1.apply(this, arguments as any);
  }

  protected triggerAcousticVibration(x: number, y: number, z: number, source: 'step' | 'sprint' | 'mine' | 'place' | 'projectile' | 'explosion'): void {
    return triggerAcousticVibrationImpl_3_1.apply(this, arguments as any);
  }

  protected openChest(x: number, y: number, z: number): void {
    return openChestImpl_3_1.apply(this, arguments as any);
  }

  updateActiveChest(nextChest: InventorySlot[], nextInventory: InventorySlot[]): void {
    return updateActiveChestImpl_3_1.apply(this, arguments as any);
  }

  protected openEnchantingTable(x: number, y: number, z: number): void {
    return openEnchantingTableImpl_3_1.apply(this, arguments as any);
  }

  enchantInventorySlot(slotIndex: number, option: EnchantOption): void {
    return enchantInventorySlotImpl_3_1.apply(this, arguments as any);
  }

}
