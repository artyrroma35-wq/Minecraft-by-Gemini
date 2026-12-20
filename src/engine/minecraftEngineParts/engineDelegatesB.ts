import { cycleShaderMode, formatShaderFallbackToast, type ShaderFallbackReason } from '../../game/shaderPack';
import { getColorGradeConfig, type ColorGradeId } from '../../game/neoRemaster';
import { triggerEquipDip } from '../../game/gameplayPolish';
import { readSavedWorldFromStorage, writeSavedWorldToStorage } from '../systems/savePersistence';
import { type FluidTickResult } from '../../game/fluids';
import { type RedstoneEvalResult } from '../../game/redstoneParts/redstoneTypes';
import * as THREE from 'three/webgpu';
import { AdvancementId } from '../../game/advancements';
import { ArmorLoadout, sanitizeArmorLoadout } from '../../game/armor';
import { AudioChannel } from '../../game/audioMixer';
import { BeaconEffectId } from '../../game/beacon';
import { BlockId, getItemDef } from '../../game/blocks';
import { DimensionId, GraphicsQuality } from '../../game/dimensions';
import { HOTBAR_SIZE, InventorySlot, SmeltRecipe } from '../../game/crafting';
import { InputBindingSystem } from '../systems/inputBindingSystem';
import { WeatherType } from '../sky';
import { afterDrawImpl_7_1, damagePlayerImpl_7_1, spawnDropImpl_7_1, stepFluidsAndRedstoneImpl_7_1, updateDropsImpl_7_1 } from './methods07';
import { applyGraphicsQualityImpl_4_1, checkNeoJournalCompletionsImpl_4_1, resetWorldWithSeedImpl_4_1, setRenderDistanceImpl_4_1, setShaderModeImpl_4_1, setTrackedGeoPlaceImpl_4_1, switchDimensionImpl_4_1, teleportToGeoPlaceImpl_4_1, toggleGeoAerialTourImpl_4_1 } from './methods04';
import { applyTerrainMaterialModeImpl_3_1, respawnPlayerImpl_3_1, returnToTitleImpl_3_1, setGameModeImpl_3_1, smeltRecipeImpl_3_1 } from './methods03';
import { bindEventsImpl_5_1, captureScreenshotBlobImpl_5_1, dropActiveItemImpl_5_1, exitPointerLockSafeImpl_5_1, exportWorldSnapshotImpl_5_1, getHeldItemTextureImpl_5_1, handleMobKilledImpl_5_1, handleResizeImpl_5_1, importWorldSnapshotImpl_5_1, markLightAreaDirtyImpl_5_1, requestPointerLockSafeImpl_5_1, syncDocumentStateImpl_5_1, tryAttackMobImpl_5_1, unlockAdvancementImpl_5_1, updateHeldViewmodelImpl_5_1, wearSelectedSlotDurabilityImpl_5_1 } from './methods05';
import { breakUnsupportedAboveImpl_6_1, createFluidCallbacksImpl_6_1, createRedstoneCallbacksImpl_6_1, detonateExplosionImpl_6_1, getMinimapDataImpl_6_1, handleEndCrystalDestroyedImpl_6_1, handleRightClickActionImpl_6_1, igniteTntImpl_6_1, releaseHorseJumpImpl_6_1, settleGravityAtImpl_6_1, shootArrowImpl_6_1, spawnArrowImpl_6_1, stopActiveJukeboxImpl_6_1, throwEnderPearlImpl_6_1, tryBreakMinecartImpl_6_1, updateArrowsImpl_6_1, updateBeaconsImpl_6_1, updateBoatsImpl_6_1, updateCampfiresImpl_6_1, updateDynamicLightImpl_6_1, updateEndDimensionAndProjectilesImpl_6_1, updateJukeboxImpl_6_1, updateMinecartsImpl_6_1, updateMiningImpl_6_1, updatePrimedTntsImpl_6_1, updateRidingHorseImpl_6_1 } from './methods06';
import { buildSyntheticGeoDemoProfile, type GeoWorldProfile } from '../../game/geoWorld';
import { computeEffectiveBaseFov, savePlayerSettings, type PlayerSettings } from '../../game/playerSettings';
import { normalizeColorGrade } from '../../game/neoRemaster';
import { type MinimapData } from '../systems/mapSampler';
import { type SavedWorldData } from '../systems/savePersistence';
import { type ShaderMode } from '../../game/shaderPack';
import { type WorldPresetId } from '../../game/worldPresets';
import type { AppState, CameraView, GameMode, HudSnapshot, PreloadProgress, RenderedChunk } from './engineTypes';
export class MinecraftEngineDelegatesB {
  smeltRecipe(recipe: SmeltRecipe): boolean {
    return smeltRecipeImpl_3_1.apply(this, arguments as any);
  }

  returnToTitle(): void {
    return returnToTitleImpl_3_1.apply(this, arguments as any);
  }

  respawnPlayer(): void {
    return respawnPlayerImpl_3_1.apply(this, arguments as any);
  }

  setGameMode(mode: GameMode): void {
    return setGameModeImpl_3_1.apply(this, arguments as any);
  }

  setTimeOfDay(preset: 'dawn' | 'day' | 'sunset' | 'night'): void {
    (this as any).sky.timeOfDay =
      preset === 'dawn' ? 0.026 : preset === 'day' ? 0.22 : preset === 'sunset' ? 0.48 : 0.75;
    const ruLabel =
      preset === 'dawn' ? 'Рассвет' : preset === 'day' ? 'День' : preset === 'sunset' ? 'Закат' : 'Ночь';
    (this as any).showToast(`Время: ${ruLabel}`);
    (this as any).emitHud(true);
  }

  protected applyTerrainMaterialMode(useBase: boolean): void {
    return applyTerrainMaterialModeImpl_3_1.apply(this, arguments as any);
  }

  protected triggerAutoShaderFallback(reason: ShaderFallbackReason, notify = true): void {
    (this as any).consecutiveZeroDrawFrames = 0;
    (this as any).applyTerrainMaterialMode(true);
    (this as any).setShaderMode('off', false);
    if (notify) {
      (this as any).showToast(formatShaderFallbackToast(reason), 3.0);
    }
    (this as any).emitHud(true);
  }

  setShaderMode(mode: ShaderMode, notify = true): void {
    return setShaderModeImpl_4_1.apply(this, arguments as any);
  }

  setColorGrade(grade: ColorGradeId, notify = true): void {
    (this as any).colorGrade = normalizeColorGrade(grade);
    const cfg = getColorGradeConfig((this as any).colorGrade);
    if (notify) {
      (this as any).showToast(`Цветокоррекция: ${cfg.labelRu}`);
    }
    (this as any).emitHud(true);
  }

  protected checkNeoJournalCompletions(): void {
    return checkNeoJournalCompletionsImpl_4_1.apply(this, arguments as any);
  }

  setShaderPackEnabled(enabled: boolean, notify = true): void {
    (this as any).setShaderMode(enabled ? 'v2' : 'off', notify);
  }

  toggleShaderPack(): void {
    (this as any).setShaderMode(cycleShaderMode((this as any).shaderMode), true);
  }

  /** Helper to orient camera toward the current Sun azimuth for scenic dawn/sunset showcases. */
  faceSun(): void {
    const angle = (this as any).sky.timeOfDay * Math.PI * 2;
    const sx = Math.cos(angle) * 115;
    const sy = Math.sin(angle) * 115;
    const sz = -28;
    // Camera forward vector is (-sin(yaw)*cos(pitch), sin(pitch), -cos(yaw)*cos(pitch))
    const horiz = Math.hypot(sx, sz) || 1;
    (this as any).player.yaw = Math.atan2(-sx, -sz);
    (this as any).player.pitch = THREE.MathUtils.clamp(Math.atan2(sy, horiz), -0.45, 0.55);
  }

  setWeather(weather: WeatherType, immediate = false): void {
    (this as any).sky.setWeather(weather, immediate);
    if (weather === 'clear' && immediate) {
      (this as any).weatherSystem.clear();
    }
    const label = weather === 'rain' ? 'Дождь' : weather === 'snow' ? 'Снег' : 'Ясно';
    (this as any).showToast(`Погода: ${label}`);
    (this as any).syncDocumentState();
    (this as any).emitHud(true);
  }

  toggleCameraView(): void {
    (this as any).cameraView = (this as any).cameraView === 'first' ? 'third' : 'first';
    (this as any).showToast((this as any).cameraView === 'third' ? 'Вид от 3-го лица' : 'Вид от 1-го лица');
    (this as any).emitHud(true);
  }

  setRenderDistance(chunks: number): void {
    return setRenderDistanceImpl_4_1.apply(this, arguments as any);
  }

  protected applyGraphicsQuality(quality: GraphicsQuality, notify = true): void {
    return applyGraphicsQualityImpl_4_1.apply(this, arguments as any);
  }

  setGraphicsQuality(quality: GraphicsQuality): void {
    (this as any).applyGraphicsQuality(quality, true);
  }

  setPlayerSettings(patch: Partial<PlayerSettings>): void {
    (this as any).playerSettings = savePlayerSettings({ ...(this as any).playerSettings, ...patch });
    const nextBaseFov = computeEffectiveBaseFov((this as any).playerSettings.fov, (this as any).camera.aspect);
    if (!(this as any).spyglassZooming && !(this as any).quickZooming) {
      (this as any).camera.fov = nextBaseFov;
      (this as any).camera.updateProjectionMatrix();
    }
    (this as any).emitHud(true);
  }

  travelToDimension(target: DimensionId): void {
    if (target === (this as any).dimension) return;
    (this as any).switchDimension(target);
  }

  protected switchDimension(target: DimensionId): void {
    return switchDimensionImpl_4_1.apply(this, arguments as any);
  }

  toggleMute(): void {
    (this as any).sound.toggleMute();
    (this as any).emitHud(true);
  }

  setAudioVolume(channel: AudioChannel, value: number): void {
    (this as any).sound.setChannelVolume(channel, value);
    (this as any).emitHud(true);
  }

  setSound2Enabled(enabled: boolean): void {
    (this as any).sound.setSound2Enabled(enabled);
    (this as any).showToast(enabled ? 'Звук 2.0 (3D HRTF + Акустика): ВКЛ' : 'Звук 2.0: ВЫКЛ (классика)');
    (this as any).emitHud(true);
  }

  selectHotbarSlot(index: number): void {
    if (index < 0 || index >= HOTBAR_SIZE) return;
    if (index !== (this as any).selectedSlot) {
      triggerEquipDip((this as any).cameraFeel);
    }
    (this as any).selectedSlot = index;
    (this as any).updateHeldViewmodel();
    (this as any).emitHud(true);
  }

  setInventory(next: InventorySlot[]): void {
    (this as any).inventory = next;
    (this as any).updateHeldViewmodel();
    (this as any).emitHud(true);
  }

  setArmor(next: ArmorLoadout): void {
    (this as any).armor = sanitizeArmorLoadout(next);
    (this as any).avatar.updateArmor((this as any).armor);
    (this as any).sound.playPickup();
    (this as any).emitHud(true);
  }

  setOffhandSlot(slot: InventorySlot): void {
    (this as any).offhandSlot = slot
      ? { ...slot, enchants: slot.enchants ? { ...slot.enchants } : undefined }
      : null;
    (this as any).updateHeldViewmodel();
    (this as any).sound.playPickup();
    (this as any).emitHud(true);
  }

  swapOffhand(): void {
    triggerEquipDip((this as any).cameraFeel);
    const main = (this as any).inventory[(this as any).selectedSlot] ?? null;
    (this as any).inventory[(this as any).selectedSlot] = (this as any).offhandSlot;
    (this as any).offhandSlot = main;
    (this as any).swingTimer = 0.16;
    (this as any).sound.playPickup();
    (this as any).updateHeldViewmodel();
    (this as any).emitHud(true);
  }

  giveCreativeItem(id: BlockId): void {
    const def = getItemDef(id);
    (this as any).inventory[(this as any).selectedSlot] = { id, count: def.stackSize };
    (this as any).updateHeldViewmodel();
    (this as any).sound.playPickup();
    (this as any).emitHud(true);
  }

  protected clearGeoPlaceMarkers(): void {
    (this as any).geoMarkers.clear();
  }

  protected rebuildGeoPlaceMarkers(profile: GeoWorldProfile): void {
    (this as any).geoMarkers.rebuild(profile, (this as any).overworldWorld, (this as any).dimension === 'overworld');
  }

  resetWorldFromGeoProfile(profile: GeoWorldProfile, mode: GameMode = (this as any).mode): void {
    (this as any).resetWorldWithSeed(profile.seed, mode, profile);
    (this as any).gmapsOpenedFromTitle = false;
    (this as any).appState = 'playing';
    (this as any).emitHud(true);
  }

  startSyntheticGeoDemo(mode: GameMode = 'creative'): void {
    const demo = buildSyntheticGeoDemoProfile();
    (this as any).resetWorldFromGeoProfile(demo, mode);
    (this as any).showToast(`3D-мир создан: ${demo.placeName} (${demo.places.length} объектов)`);
  }

  setTrackedGeoPlace(placeId: string | null): void {
    return setTrackedGeoPlaceImpl_4_1.apply(this, arguments as any);
  }

  teleportToGeoPlace(placeId: string): void {
    return teleportToGeoPlaceImpl_4_1.apply(this, arguments as any);
  }

  toggleGeoAerialTour(): void {
    return toggleGeoAerialTourImpl_4_1.apply(this, arguments as any);
  }

  resetWorldWithSeed(
    seed: string,
    mode: GameMode = (this as any).mode,
    geoProfile?: GeoWorldProfile,
    worldPreset?: WorldPresetId,
  ): void {
    return resetWorldWithSeedImpl_4_1.apply(this, arguments as any);
  }

  exportWorldSnapshot(): SavedWorldData {
    return exportWorldSnapshotImpl_5_1.apply(this, arguments as any);
  }

  importWorldSnapshot(data: SavedWorldData, toastLabel?: string): boolean {
    return importWorldSnapshotImpl_5_1.apply(this, arguments as any);
  }

  captureScreenshotBlob(): Promise<Blob | null> {
    return captureScreenshotBlobImpl_5_1.apply(this, arguments as any);
  }

  notifyScreenshotSaved(filename: string): void {
    (this as any).sound.playPickup();
    (this as any).pushSystemChat(`Скриншот сохранён: ${filename}`);
    (this as any).showToast(`Скриншот: ${filename}`);
    (this as any).emitHud(true);
  }

  saveWorld(): boolean {
    const data = (this as any).exportWorldSnapshot();
    const ok = writeSavedWorldToStorage(data);
    (this as any).showToast(ok ? 'Мир сохранён!' : 'Не удалось сохранить мир');
    if (ok) (this as any).emitHud(true);
    return ok;
  }

  loadSavedWorld(): boolean {
    const data = readSavedWorldFromStorage();
    if (!data) return false;
    return (this as any).importWorldSnapshot(data);
  }

  protected showToast(msg: string, durationSec = 2.8): void {
    const clean = msg.trim();
    if (!clean) return;
    (this as any).toastMessage = clean;
    (this as any).toastTimer = Math.max(1.5, durationSec);
    (this as any).emitHud(true);
  }

  setTouchMode(enabled: boolean): void {
    (this as any).touchMode = enabled;
    if (enabled) {
      (this as any).exitPointerLockSafe();
    }
  }

  protected requestPointerLockSafe(): void {
    return requestPointerLockSafeImpl_5_1.apply(this, arguments as any);
  }

  protected exitPointerLockSafe(): void {
    return exitPointerLockSafeImpl_5_1.apply(this, arguments as any);
  }

  protected syncDocumentState(): void {
    return syncDocumentStateImpl_5_1.apply(this, arguments as any);
  }

  // --- Input Events (delegated to InputBindingSystem) ---

  protected bindEvents(): void {
    return bindEventsImpl_5_1.apply(this, arguments as any);
  }

  protected handleResize(): void {
    return handleResizeImpl_5_1.apply(this, arguments as any);
  }

  // --- Gameplay Actions ---

  protected getHeldItem(): BlockId | null {
    return (this as any).inventory[(this as any).selectedSlot]?.id ?? null;
  }

  protected getHeldItemTexture(id: BlockId): THREE.Texture {
    return getHeldItemTextureImpl_5_1.apply(this, arguments as any);
  }

  protected updateHeldViewmodel(): void {
    return updateHeldViewmodelImpl_5_1.apply(this, arguments as any);
  }

  protected markLightAreaDirty(wx: number, wz: number): void {
    return markLightAreaDirtyImpl_5_1.apply(this, arguments as any);
  }

  protected wearSelectedSlotDurability(amount = 1): void {
    return wearSelectedSlotDurabilityImpl_5_1.apply(this, arguments as any);
  }

  protected tryAttackMob(): void {
    return tryAttackMobImpl_5_1.apply(this, arguments as any);
  }

  protected unlockAdvancement(id: AdvancementId): void {
    return unlockAdvancementImpl_5_1.apply(this, arguments as any);
  }

  protected dropActiveItem(): void {
    return dropActiveItemImpl_5_1.apply(this, arguments as any);
  }

  protected handleMobKilled(mob: { kind: string; hostile?: boolean; x: number; y: number; z: number }): void {
    return handleMobKilledImpl_5_1.apply(this, arguments as any);
  }

  protected handleRightClickAction(): void {
    return handleRightClickActionImpl_6_1.apply(this, arguments as any);
  }

  protected settleGravityAt(x: number, startY: number, z: number): void {
    return settleGravityAtImpl_6_1.apply(this, arguments as any);
  }

  protected breakUnsupportedAbove(x: number, startY: number, z: number): void {
    return breakUnsupportedAboveImpl_6_1.apply(this, arguments as any);
  }

  protected igniteTnt(bx: number, by: number, bz: number, fuseSeconds = 2.2): void {
    return igniteTntImpl_6_1.apply(this, arguments as any);
  }

  protected updatePrimedTnts(dt: number): void {
    return updatePrimedTntsImpl_6_1.apply(this, arguments as any);
  }

  protected clearPrimedTnts(): void {
    (this as any).tntSystem.clear();
  }

  protected spawnArrow(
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
    return spawnArrowImpl_6_1.apply(this, arguments as any);
  }

  protected shootArrow(charge = 0.85): void {
    return shootArrowImpl_6_1.apply(this, arguments as any);
  }

  protected throwEnderPearl(): void {
    return throwEnderPearlImpl_6_1.apply(this, arguments as any);
  }

  protected spawnBoat(x: number, y: number, z: number, yaw: number): void {
    (this as any).vehicleSystem.spawnBoat(x, y, z, yaw);
  }

  protected dismountBoat(): void {
    (this as any).vehicleSystem.dismountBoat((this as any).player);
    (this as any).emitHud(true);
  }

  protected clearBoats(): void {
    (this as any).vehicleSystem.clearBoats();
  }

  protected updateBoats(dt: number, forward: number, strafe: number, activePlay: boolean): void {
    return updateBoatsImpl_6_1.apply(this, arguments as any);
  }

  // --- Minecarts, Rideable Horses, Beacons, Campfires & Jukebox ---

  protected hasSpyglass(): boolean {
    if ((this as any).getHeldItem() === BlockId.Spyglass) return true;
    if ((this as any).offhandSlot?.id === BlockId.Spyglass) return true;
    return (this as any).inventory.some((s: any) => s?.id === BlockId.Spyglass);
  }

  protected spawnMinecart(x: number, y: number, z: number, yaw: number): void {
    (this as any).vehicleSystem.spawnMinecart(x, y, z, yaw);
  }

  protected tryBreakMinecart(): boolean {
    return tryBreakMinecartImpl_6_1.apply(this, arguments as any);
  }

  protected dismountMinecart(): void {
    (this as any).vehicleSystem.dismountMinecart((this as any).player);
    (this as any).emitHud(true);
  }

  protected clearMinecarts(): void {
    (this as any).vehicleSystem.clearMinecarts();
  }

  protected updateMinecarts(dt: number, forward: number, activePlay: boolean): void {
    return updateMinecartsImpl_6_1.apply(this, arguments as any);
  }

  protected dismountHorse(): void {
    if ((this as any).horseSystem.dismount((this as any).mobs.mobs, (this as any).player)) {
      (this as any).emitHud(true);
    }
  }

  protected releaseHorseJump(): void {
    return releaseHorseJumpImpl_6_1.apply(this, arguments as any);
  }

  protected updateRidingHorse(dt: number, forward: number, strafe: number, activePlay: boolean): void {
    return updateRidingHorseImpl_6_1.apply(this, arguments as any);
  }

  protected syncBeaconAt(x: number, y: number, z: number, overrideEffect?: BeaconEffectId | null): void {
    (this as any).beaconSystem.syncAt((this as any).boundGetBlock, x, y, z, overrideEffect);
  }

  protected refreshBeaconsNear(px: number, py: number, pz: number): void {
    (this as any).beaconSystem.refreshNear((this as any).boundGetBlock, px, py, pz);
  }

  protected clearBeaconBeams(): void {
    (this as any).beaconSystem.clear();
    (this as any).activeBeaconPos = null;
  }

  protected updateBeacons(dt: number, activePlay: boolean): void {
    return updateBeaconsImpl_6_1.apply(this, arguments as any);
  }

  protected updateCampfires(dt: number): void {
    return updateCampfiresImpl_6_1.apply(this, arguments as any);
  }

  protected stopActiveJukebox(returnDisc: boolean): void {
    return stopActiveJukeboxImpl_6_1.apply(this, arguments as any);
  }

  protected updateJukebox(dt: number): void {
    return updateJukeboxImpl_6_1.apply(this, arguments as any);
  }

  protected clearArrows(): void {
    (this as any).projectileSystem.clear();
  }

  protected updateArrows(dt: number): void {
    return updateArrowsImpl_6_1.apply(this, arguments as any);
  }

  protected handleEndCrystalDestroyed(crystalId: number): void {
    return handleEndCrystalDestroyedImpl_6_1.apply(this, arguments as any);
  }

  protected updateEndDimensionAndProjectiles(dt: number, activePlay: boolean): void {
    return updateEndDimensionAndProjectilesImpl_6_1.apply(this, arguments as any);
  }

  getMinimapData(): MinimapData {
    return getMinimapDataImpl_6_1.apply(this, arguments as any);
  }

  protected detonateExplosion(cx: number, cy: number, cz: number, radius = 3.2): void {
    return detonateExplosionImpl_6_1.apply(this, arguments as any);
  }

  protected updateDynamicLight(dt: number): void {
    return updateDynamicLightImpl_6_1.apply(this, arguments as any);
  }

  protected resetMining(): void {
    (this as any).miningBlockKey = null;
    (this as any).miningElapsed = 0;
    (this as any).crackMesh.visible = false;
  }

  protected updateMining(dt: number): void {
    return updateMiningImpl_6_1.apply(this, arguments as any);
  }

  protected tickNearbyCrops(dt: number): void {
    (this as any).worldSim.tickNearbyCrops(dt, (this as any).world, (this as any).player.x, (this as any).player.y, (this as any).player.z);
  }

  protected createFluidCallbacks() {
    return createFluidCallbacksImpl_6_1.apply(this, arguments as any);
  }

  protected createRedstoneCallbacks() {
    return createRedstoneCallbacksImpl_6_1.apply(this, arguments as any);
  }

  protected stepFluidsAndRedstone(dt: number): void {
    return stepFluidsAndRedstoneImpl_7_1.apply(this, arguments as any);
  }

  protected applyFluidResult(res: FluidTickResult): void {
    (this as any).worldSim.applyFluidResult(res, (this as any).createFluidCallbacks());
  }

  protected applyRedstoneResult(res: RedstoneEvalResult): void {
    (this as any).worldSim.applyRedstoneResult(res, (this as any).createRedstoneCallbacks());
  }

  protected addXp(amount: number): void {
    (this as any).xpProgress += amount;
    while ((this as any).xpProgress >= 1) {
      (this as any).xpProgress -= 1;
      (this as any).xpLevel++;
    }
  }

  protected damagePlayer(amount: number, bypassArmor = false, isHostileSource = false): void {
    return damagePlayerImpl_7_1.apply(this, arguments as any);
  }

  // --- Particles & Dropped Items ---

  protected spawnParticles(x: number, y: number, z: number, hexColor: string, count: number): void {
    (this as any).particleSystem.emitBurst(x, y, z, hexColor, count, false);
  }

  protected updateParticles(dt: number): void {
    (this as any).particleSystem.update(dt, (this as any).camera, (this as any).boundIsSolidAt);
  }

  /** O(1) roof height query backed by per-chunk heightMap (zero 45-block vertical scans!) */
  protected readonly getPrecipitationSurfaceY = (bx: number, bz: number): number => {
    const topY = (this as any).world.findHighestSolidYIfLoaded(bx, bz);
    return topY > 0 ? topY + 1 : 0;
  };

  protected spawnDrop(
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
    return spawnDropImpl_7_1.apply(this, arguments as any);
  }

  protected updateDrops(dt: number): void {
    return updateDropsImpl_7_1.apply(this, arguments as any);
  }

  protected removeDropAt(idx: number): void {
    (this as any).dropSystem.removeAt(idx);
  }

  protected clearDrops(): void {
    (this as any).dropSystem.clear();
  }

  // --- Main Render & Simulation Loop (with Software-WebGL afterDraw pacing) ---

  protected afterDraw(cb: () => void): void {
    return afterDrawImpl_7_1.apply(this, arguments as any);
  }
}
