import { stepImpl_8_2 } from './methods08b';
import { _camDir } from '../MinecraftEngine';
import { SEA_LEVEL } from '../../game/world';
import { computeConduitPower } from '../../game/expansions';
import { stepCameraFeel } from '../../game/gameplayPolish';
import { stepNeoCombat } from '../../game/neoCombat';
import { tBiome } from '../../game/i18n';
import { tMob } from '../../game/i18n';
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

export function stepImpl_8_1(this: any, dt: number): void {
    this.waterTimeUniform.value += dt;

    if (this.toastTimer > 0 && (this.appState !== 'playing' || this.firstPlayFrameRendered)) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) {
        this.toastMessage = null;
        this.emitHud(true);
      }
    }
    if (this.advancementBannerTimer > 0) {
      this.advancementBannerTimer -= dt;
      if (this.advancementBannerTimer <= 0) {
        this.advancementBanner = null;
        this.emitHud(true);
      }
    }

    if (this.damageFlash > 0) {
      this.damageFlash = Math.max(0, this.damageFlash - dt * 1.8);
    }
    if (this.cameraTrauma > 0) {
      this.cameraTrauma = Math.max(0, this.cameraTrauma - dt * 2.4);
    }

    if (this.appState === 'title') {
      // Live World Camera Tour panning gently over the sunlit voxel valley
      this.titleOrbitAngle += dt * 0.09;
      const radius = 22;
      const cx = this.player.x + Math.cos(this.titleOrbitAngle) * radius;
      const cz = this.player.z + Math.sin(this.titleOrbitAngle) * radius;
      const cy = Math.max(this.player.y + 11, 34);
      this.camera.position.set(cx, cy, cz);
      this.camera.lookAt(this.player.x - 4, this.player.y + 2, this.player.z - 8);
      const titleBiome = this.world.getBiomeAt(Math.floor(this.player.x), Math.floor(this.player.z));
      this.sky.update(dt * 0.35, this.player.x, this.player.y, this.player.z, false, titleBiome, this.dimension);
      this.updateShaderPackAndAtmosphere(dt, this.player.x, this.player.y, this.player.z, titleBiome, false);
      this.weatherSystem.update(
        dt,
        this.sky.weather,
        this.sky.weatherBlend,
        titleBiome,
        false,
        this.sky.daylight,
        this.player.x,
        this.player.y,
        this.player.z,
        this.camera,
        this.getPrecipitationSurfaceY,
      );
      this.mobs.update(dt, this.world, this.player.x, this.player.y, this.player.z, false, true);
      this.streamChunks();
      return;
    }

    if (this.appState === 'paused' || this.appState === 'gameover') {
      // Keep pure Rust WASM worker chunk streaming & shader toggles responsive even while Pause menu is open
      if (this.preloadProgress.ready && this.chunkWorkers.isAvailable) {
        this.streamChunks();
      }
      const pausedBiome = this.world.getBiomeAt(Math.floor(this.player.x), Math.floor(this.player.z));
      this.updateShaderPackAndAtmosphere(0, this.player.x, this.player.y, this.player.z, pausedBiome, this.player.headInWater);
      return;
    }

    // Hitstop pauses sim physics briefly while keeping visual hit feedback alive
    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      this.updateParticles(dt);
      return;
    }

    const activePlay = this.appState === 'playing';
    const keyForward = activePlay
      ? (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
        (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0)
      : 0;
    const keyStrafe = activePlay
      ? (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
        (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0)
      : 0;
    const forward = activePlay ? THREE.MathUtils.clamp(keyForward + this.virtualForward, -1, 1) : 0;
    const strafe = activePlay ? THREE.MathUtils.clamp(keyStrafe + this.virtualStrafe, -1, 1) : 0;

    if (activePlay) {
      stepRustCanaryFrame(
        dt,
        this.player.yaw,
        this.player.pitch,
        forward,
        strafe,
        this.keys.has('ControlLeft') || this.keys.has('ControlRight') || this.virtualSprint,
        this.keys.has('Space') || this.jumpJustPressed,
      );
    }

    const prevX = this.player.x;
    const prevZ = this.player.z;
    const prevOnGround = this.player.onGround;
    const prevInWater = this.player.inWater;
    if (prevOnGround) {
      this.airPeakY = this.player.y;
    } else if (this.player.y > this.airPeakY) {
      this.airPeakY = this.player.y;
    }

    const feetBlockPre = this.world.getBlock(
      Math.floor(this.player.x),
      Math.floor(this.player.y + 0.3),
      Math.floor(this.player.z),
    );
    const headBlockPre = this.world.getBlock(
      Math.floor(this.player.x),
      Math.floor(this.player.y + 1.3),
      Math.floor(this.player.z),
    );
    const inCobweb = feetBlockPre === BlockId.Cobweb || headBlockPre === BlockId.Cobweb;
    const beaconSpeedMult = this.activeBeaconAura === 'speed' ? 1.32 : 1;
    const swiftnessMultiplier =
      (hasStatusEffect(this.statusEffects, 'swiftness') ? 1.38 : 1) * beaconSpeedMult * (inCobweb ? 0.28 : 1);

    // Spyglass telescope zoom (RMB while holding Spyglass, or hold Z when carrying Spyglass)
    // Plus OptiFine-style quick-zoom when holding Z without a Spyglass!
    const wantsSpyglass =
      activePlay &&
      ((this.rightMouseHeld && this.getHeldItem() === BlockId.Spyglass) ||
        (this.keys.has('KeyZ') && this.hasSpyglass()));
    const wantsQuickZoom = activePlay && this.keys.has('KeyZ') && !wantsSpyglass;
    if (wantsSpyglass !== this.spyglassZooming || wantsQuickZoom !== this.quickZooming) {
      if (wantsSpyglass !== this.spyglassZooming) {
        this.spyglassZooming = wantsSpyglass;
        this.sound.playSpyglassClick(wantsSpyglass);
      }
      this.quickZooming = wantsQuickZoom;
      this.emitHud(true);
    }

    if (this.hitMarkerTimer > 0) {
      this.hitMarkerTimer = Math.max(0, this.hitMarkerTimer - dt);
    }
    if (this.lastHitMobTimer > 0) {
      this.lastHitMobTimer = Math.max(0, this.lastHitMobTimer - dt);
      if (this.lastHitMobTimer === 0) this.lastHitMobId = null;
    }

    if (this.attackCooldown > 0) {
      this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    }
    if (this.bowCharging && activePlay && this.getHeldItem() === BlockId.Bow) {
      this.bowCharge = Math.min(1, this.bowCharge + dt / 0.85);
    } else if (this.bowCharging) {
      this.bowCharging = false;
      this.bowCharge = 0;
    }

    const preStepVy = this.player.vy;
    if (this.ridingBoatId === null && this.ridingMinecartId === null && this.ridingHorseId === null) {
      const playerFlow = this.fluids.computeFlowVector(
        this.world,
        this.player.x,
        this.player.y + 0.35,
        this.player.z,
      );
      const sneakInput = activePlay && (this.keys.has('KeyC') || this.keys.has('ControlLeft') || this.virtualSneak);
      const autoJumpTrigger =
        activePlay &&
        shouldTriggerAutoJump({
          enabled: this.playerSettings.autoJump,
          onGround: this.player.onGround,
          flying: this.player.flying,
          sneaking: sneakInput,
          inWater: this.player.inWater,
          forwardInput: forward,
          x: this.player.x,
          y: this.player.y,
          z: this.player.z,
          yaw: this.player.yaw,
          isSolidAt: this.boundIsSolidAt,
        });
      stepPlayerPhysics(
        this.player,
        {
          forward,
          strafe,
          jumpHeld: activePlay && (this.keys.has('Space') || this.virtualJumpHeld || autoJumpTrigger),
          jumpJustPressed: activePlay && (this.jumpJustPressed || autoJumpTrigger),
          sprint:
            activePlay &&
            (this.keys.has('ShiftLeft') ||
              this.keys.has('ShiftRight') ||
              this.doubleTapSprint.active ||
              this.virtualSprint),
          sneak: sneakInput,
          creative: this.mode === 'creative',
          wearingElytra: isWearingElytra(this.armor),
          speedMultiplier: swiftnessMultiplier,
          fluidCurrent: playerFlow,
        },
        dt,
        (bx, by, bz) => this.world.getBlock(bx, by, bz),
      );
      if (prevOnGround && !this.player.onGround && this.player.vy > 2.5) {
        this.worldStats.jumps++;
      }
      if (
        (this.activeBeaconAura === 'jump_boost' || hasStatusEffect(this.statusEffects, 'jump_boost')) &&
        prevOnGround &&
        !this.player.onGround &&
        this.player.vy > 4.0
      ) {
        this.player.vy *= hasStatusEffect(this.statusEffects, 'jump_boost') ? 1.36 : 1.24;
      }
    }
    this.updateBoats(dt, forward, strafe, activePlay);
    this.updateMinecarts(dt, forward, activePlay);
    this.updateRidingHorse(dt, forward, strafe, activePlay);
    this.jumpJustPressed = false;
    const shieldEquipped =
      this.getHeldItem() === BlockId.Shield || this.offhandSlot?.id === BlockId.Shield;
    this.blockingWithShield =
      activePlay &&
      shieldEquipped &&
      (this.player.sneaking || (this.rightMouseHeld && !this.spyglassZooming));

    // Nether Portal & End Portal standing detection + seamless dimension warp
    if (this.portalCooldown > 0) {
      this.portalCooldown = Math.max(0, this.portalCooldown - dt);
    }
    const feetBlock = this.world.getBlock(Math.floor(this.player.x), Math.floor(this.player.y + 0.3), Math.floor(this.player.z));
    const headBlock = this.world.getBlock(Math.floor(this.player.x), Math.floor(this.player.y + 1.3), Math.floor(this.player.z));
    const insideNetherPortal =
      activePlay && this.portalCooldown <= 0 && (feetBlock === BlockId.NetherPortal || headBlock === BlockId.NetherPortal);
    const insideEndPortal =
      activePlay && this.portalCooldown <= 0 && (feetBlock === BlockId.EndPortal || headBlock === BlockId.EndPortal);
    if (insideEndPortal) {
      this.portalTimer += dt;
      this.portalOverlay = Math.min(1, this.portalTimer / 0.45);
      if (Math.random() < dt * 22) {
        this.spawnParticles(this.player.x, this.player.y + 1.0, this.player.z, '#34d399', 2);
      }
      if (this.portalTimer >= 0.45) {
        this.switchDimension(this.dimension === 'end' ? 'overworld' : 'end');
        return;
      }
    } else if (insideNetherPortal) {
      this.portalTimer += dt;
      this.portalOverlay = Math.min(1, this.portalTimer / 1.45);
      if (Math.random() < dt * 16) {
        this.spawnParticles(this.player.x, this.player.y + 1.0, this.player.z, '#c084fc', 2);
      }
      if (this.portalTimer >= 1.45) {
        this.switchDimension(this.dimension === 'overworld' ? 'nether' : 'overworld');
        return;
      }
    } else {
      this.portalTimer = Math.max(0, this.portalTimer - dt * 2.5);
      this.portalOverlay = Math.max(0, this.portalOverlay - dt * 2.5);
    }

    const stepDist = Math.hypot(this.player.x - prevX, this.player.z - prevZ);
    if (this.appState === 'playing') {
      this.worldStats.playTimeSeconds += dt;
      if (stepDist > 0 && stepDist < 8) {
        this.worldStats.distanceWalked += stepDist;
      }
    }
    const underBlock = this.world.getBlock(
      Math.floor(this.player.x),
      Math.floor(this.player.y - 0.2),
      Math.floor(this.player.z),
    );
    const underSound = getItemDef(underBlock).sound;

    // Desert Pyramid Stone Pressure Plate TNT trap!
    if (this.pressurePlateCooldown > 0) {
      this.pressurePlateCooldown = Math.max(0, this.pressurePlateCooldown - dt);
    }
    if (
      activePlay &&
      this.pressurePlateCooldown <= 0 &&
      (feetBlock === BlockId.PressurePlate ||
        feetBlock === BlockId.PressurePlatePressed ||
        underBlock === BlockId.PressurePlate ||
        underBlock === BlockId.PressurePlatePressed)
    ) {
      const px = Math.floor(this.player.x);
      const py = Math.floor(this.player.y);
      const pz = Math.floor(this.player.z);
      let triggered = false;
      for (let dy = -2; dy <= 0; dy++) {
        for (let dz = -1; dz <= 1; dz++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (this.world.getBlock(px + dx, py + dy, pz + dz) === BlockId.TNT) {
              this.igniteTnt(px + dx, py + dy, pz + dz, 1.7 + Math.random() * 0.25);
              triggered = true;
            }
          }
        }
      }
      if (triggered) {
        this.pressurePlateCooldown = 4.0;
        this.unlockAdvancement('dungeon_raider');
        this.showToast('Сработала ловушка в пустынной пирамиде! Бегите!');
        this.emitHud(true);
      }
    }

    // Jump takeoff, landing impact, and water entry/exit audio foley
    if (activePlay) {
      if (prevOnGround && !this.player.onGround && !this.player.inWater && this.player.vy > 4.0) {
        this.sound.playJump(underSound);
      }
      const fallDist = Math.max(0, this.airPeakY - this.player.y);
      const moveSfx = getMovementSfxKind(
        this.wasOnGround,
        this.player.onGround,
        this.wasInWater,
        this.player.inWater,
        fallDist,
      );
      if (moveSfx === 'splash_enter') {
        this.sound.playWaterSplash(true);
      } else if (moveSfx === 'splash_exit') {
        this.sound.playWaterSplash(false);
      } else if (moveSfx === 'land_heavy') {
        this.sound.playLand(underSound, true);
      } else if (moveSfx === 'land_soft') {
        this.sound.playLand(underSound, false);
      }
    }
    this.wasOnGround = this.player.onGround;
    this.wasInWater = this.player.inWater;

    // Fall damage
    if (this.player.lastFallDamage > 0) {
      this.damagePlayer(this.player.lastFallDamage);
    }

    // Footsteps / swimming strokes audio + distance-synced viewmodel bob + sprint surface dust
    if (this.player.inWater && stepDist > 0.001) {
      this.walkBobPhase += stepDist * 1.8;
      this.swimStrokeDist += stepDist;
      if (this.swimStrokeDist >= 2.25) {
        this.swimStrokeDist = 0;
        this.sound.playSwimStroke();
      }
    } else if (this.player.onGround && stepDist > 0.001) {
      this.walkBobPhase += stepDist * 2.8;
      this.footstepDist += stepDist;
      const stride = this.player.sprinting ? 1.65 : this.player.sneaking ? 2.3 : 1.95;
      if (this.footstepDist >= stride) {
        this.footstepDist = 0;
        const isWetSurface =
          this.dimension === 'overworld' &&
          this.sky.weather === 'rain' &&
          this.sky.weatherBlend > 0.25 &&
          !this.lastPlayerSheltered;
        const hasArmorWorn = Boolean(
          this.armor.helmet || this.armor.chestplate || this.armor.leggings || this.armor.boots,
        );
        this.sound.playFootstep(
          underSound,
          this.player.sprinting,
          this.player.sneaking,
          isWetSurface,
          hasArmorWorn,
        );
        this.triggerAcousticVibration(
          this.player.x,
          this.player.y,
          this.player.z,
          this.player.sprinting ? 'sprint' : 'step',
        );
        if (this.player.sprinting && underBlock !== BlockId.Air && underBlock !== BlockId.Water) {
          this.particleSystem.emitFootstepDust(this.player.x, this.player.y, this.player.z, underBlock, 2);
        }
      }
    }

    // Survival hunger, natural regen, and underwater oxygen
    if (this.mode === 'survival' && activePlay) {
      const diffCfg = getDifficultyConfig(this.difficulty);
      if (diffCfg.hungerDrainMultiplier <= 0) {
        this.hunger = this.maxHunger;
        this.hungerDrainDist = 0;
      } else {
        this.hungerDrainDist += scaleHungerDrain(
          stepDist * (this.player.sprinting ? 1.8 : 0.7),
          this.difficulty,
        );
        if (this.hungerDrainDist >= 38) {
          this.hungerDrainDist = 0;
          this.hunger = Math.max(0, this.hunger - 1);
        }
      }

      const regenInterval =
        diffCfg.peacefulRegenIntervalSec > 0
          ? diffCfg.peacefulRegenIntervalSec
          : this.hunger >= 16
            ? 4.0
            : 0;
      if (regenInterval > 0 && this.hp < this.maxHp) {
        this.regenTimer += dt;
        if (this.regenTimer >= regenInterval) {
          this.regenTimer = 0;
          this.hp = Math.min(this.maxHp, this.hp + 1);
        }
      } else {
        this.regenTimer = 0;
      }

      if (this.player.headInWater) {
        if (hasStatusEffect(this.statusEffects, 'conduit_power')) {
          this.oxygen = this.maxOxygen;
        } else {
          this.oxygen = Math.max(0, this.oxygen - dt * 1.25);
          if (this.oxygen <= 0) {
            this.regenTimer += dt;
            if (this.regenTimer >= 1.2) {
              this.regenTimer = 0;
              this.damagePlayer(2, true);
            }
          }
        }
      } else {
        this.oxygen = Math.min(this.maxOxygen, this.oxygen + dt * 3.5);
      }

      // Lava contact & lingering fire afterburn (cannot be bypassed by holding Jump; mitigated by Fire Resistance)
      const lavaRes = stepLavaBurnDamage(this.lavaBurnState, {
        dt,
        inLava: this.player.inLava,
        inWater: this.player.inWater,
        fireResistant: hasStatusEffect(this.statusEffects, 'fire_resistance'),
      });
      if (lavaRes.damage > 0) {
        this.damagePlayer(lavaRes.damage, true);
      }
      if (lavaRes.emitEmbers) {
        this.spawnParticles(this.player.x, this.player.y + 0.85, this.player.z, '#ff6b00', lavaRes.source === 'lava' ? 8 : 4);
      }
    }

    // Active Potion Status Effects, Background Brewing Stands, Crypt Discovery & Crop Growth ticks
    if (this.statusEffects.length > 0 && activePlay) {
      this.statusEffects = tickStatusEffects(this.statusEffects, dt);
      if (hasStatusEffect(this.statusEffects, 'regeneration') && this.hp < this.maxHp) {
        this.regenEffectAccum += dt;
        if (this.regenEffectAccum >= 1.6) {
          this.regenEffectAccum = 0;
          this.hp = Math.min(this.maxHp, this.hp + 1);
        }
      } else {
        this.regenEffectAccum = 0;
      }
      if (hasStatusEffect(this.statusEffects, 'wither') && this.mode === 'survival') {
        this.witherEffectAccum += dt;
        if (this.witherEffectAccum >= 1.5) {
          this.witherEffectAccum = 0;
          this.damagePlayer(1, true);
          this.spawnParticles(this.player.x, this.player.y + 1.2, this.player.z, '#a855f7', 5);
        }
      } else {
        this.witherEffectAccum = 0;
      }
    }
    if (this.brewingStands.size > 0 && (activePlay || this.appState === 'brewing')) {
      let brewingUpdated = false;
      for (const stand of this.brewingStands.values()) {
        const wasActive = stand.active;
        const brewRes = tickBrewingStand(stand, dt);
        if (stand.active || wasActive) brewingUpdated = true;
        if (brewRes.completedCount > 0) {
          this.sound.playPickup();
          this.recordQuestProgress('brew_potion', brewRes.completedCount);
          const hasSplash = brewRes.outputIds.some(
            (id) => id === BlockId.SplashPotionHarming || id === BlockId.SplashPotionHealing,
          );
          if (hasSplash) {
            this.recordQuestProgress('brew_splash_potion', 1);
          }
          this.showToast(`Сварено зелий: ${brewRes.completedCount}×!`);
          brewingUpdated = true;
        }
      }
      if (brewingUpdated && this.appState === 'brewing') {
        this.emitHud(false);
      }
    }
    if (activePlay) {
      this.tickNearbyCrops(dt);
      if (this.dimension === 'overworld') {
        this.cryptCheckTimer += dt;
        if (this.cryptCheckTimer >= 1.0) {
          this.cryptCheckTimer = 0;
          const cx = Math.floor(this.player.x / 16);
          const cz = Math.floor(this.player.z / 16);
          const crypt = getDungeonForChunk(this.overworldWorld.seed, cx, cz);
          if (crypt && this.player.y <= crypt.floorY + 6) {
            const disc = markDungeonDiscovered(this.dungeonRegistry, crypt.id);
            if (disc.isNew) {
              this.dungeonRegistry = disc.state;
              this.unlockAdvancement('dungeon_raider');
              this.recordQuestProgress('discover_crypt', 1);
              this.showToast(`Открыто подземелье: «${crypt.nameRu}»!`);
              this.pushSystemChat(`⚔ Вы вошли в «${crypt.nameRu}»! Ищите сундуки, Варочную стойку и Алтарь склепа.`);
            }
          }
        }
      }
    }

    stepImpl_8_2.call(this, dt, activePlay, forward, strafe, prevOnGround, preStepVy, stepDist);
  }
