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
export function stepImpl_8_2(
  this: any,
  dt: number,
  activePlay: boolean,
  forward: number,
  strafe: number,
  prevOnGround: boolean,
  preStepVy: number,
  stepDist: number,
): void {
    // Camera position (1st or 3rd person with collision pull-in), smooth sneak/step-up glide, sprint FOV & trauma shake
    const baseFov =
      this.photoFovOverride !== null
        ? this.photoFovOverride
        : computeEffectiveBaseFov(this.playerSettings.fov, this.camera.aspect);
    const justLandedImpact = !prevOnGround && this.player.onGround && !this.player.inWater;
    const camFeel = stepCameraFeel(this.cameraFeel, {
      dt,
      justLanded: justLandedImpact,
      impactSpeed: Math.max(0, -preStepVy),
      strafe,
      sprinting: this.player.sprinting,
      gliding: this.player.gliding,
      underwater: this.player.headInWater,
      spyglassZooming: this.spyglassZooming,
      quickZooming: this.quickZooming,
      baseFov,
      sneaking: this.player.sneaking,
      stepUpDelta: this.player.lastStepUpDelta ?? 0,
      yaw: this.player.yaw,
      pitch: this.player.pitch,
    });
    const effectiveEyeHeight = PLAYER_EYE_HEIGHT + camFeel.eyeDipOffset;

    const shake = this.cameraTrauma * this.cameraTrauma;
    const shakeX = (Math.random() - 0.5) * shake * 0.16;
    const shakeY = (Math.random() - 0.5) * shake * 0.16;

    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.player.yaw;
    this.camera.rotation.x = this.player.pitch;
    this.camera.rotation.z = this.cameraView === 'first' ? camFeel.cameraRollRad : 0;

    if (this.dimension === 'overworld') {
      this.ultraModels.update(dt);
    }

    if (this.geoProfile && this.dimension === 'overworld') {
      this.geoMarkers.update(dt);
      const discovered = findDiscoverableGeoPlace(
        this.geoProfile.places,
        this.geoDiscoveredIds,
        this.player.x,
        this.player.z,
      );
      if (discovered) {
        this.geoDiscoveredIds.add(discovered.id);
        this.geoMarkers.markPlaceDiscovered(discovered.id);
        this.sound.playAdvancement();
        this.showToast(
          `Открыто место: ${discovered.name} (${this.geoDiscoveredIds.size}/${this.geoProfile.places.length})`,
        );
      }
      if (this.geoAerialTourActive && (Math.abs(forward) > 0.05 || Math.abs(strafe) > 0.05)) {
        this.geoAerialTourActive = false;
        this.geoAerialTourCaption = null;
      }
    }

    if (this.geoAerialTourActive && this.geoAerialTourStops.length > 0 && this.dimension === 'overworld') {
      this.geoAerialTourTime += dt;
      const stopDur = 5.5;
      const total = this.geoAerialTourStops.length;
      const seg = Math.floor(this.geoAerialTourTime / stopDur) % total;
      const nextSeg = (seg + 1) % total;
      const tRaw = (this.geoAerialTourTime % stopDur) / stopDur;
      const tSmooth = tRaw * tRaw * (3 - 2 * tRaw);
      const a = this.geoAerialTourStops[seg];
      const b = this.geoAerialTourStops[nextSeg];
      const camX = THREE.MathUtils.lerp(a.x, b.x, tSmooth);
      const camZ = THREE.MathUtils.lerp(a.z, b.z, tSmooth);
      const groundAtCam = this.overworldWorld.getSurfaceHeightAt(Math.round(camX), Math.round(camZ));
      const camY = Math.max(groundAtCam + 12, SEA_LEVEL + 16) + THREE.MathUtils.lerp(a.yOffset, b.yOffset, tSmooth) * 0.45;
      const lookX = THREE.MathUtils.lerp(a.lookX, b.lookX, tSmooth);
      const lookZ = THREE.MathUtils.lerp(a.lookZ, b.lookZ, tSmooth);
      const lookY = this.overworldWorld.getSurfaceHeightAt(Math.round(lookX), Math.round(lookZ)) + 4;
      this.camera.position.set(camX, camY, camZ);
      this.camera.lookAt(lookX, lookY, lookZ);
      this.viewmodelGroup.visible = false;
      this.avatar.group.visible = false;
      this.geoAerialTourCaption = a.caption;
    } else if (this.cameraView === 'third') {
      this.camera.getWorldDirection(_camDir);
      let pullDist = 3.8;
      // Step backward from player's eyes so 3rd-person camera never clips inside solid walls
      for (let d = 0.5; d <= 3.8; d += 0.25) {
        const cx = this.player.x - _camDir.x * d;
        const cy = this.player.y + effectiveEyeHeight - _camDir.y * d + 0.25;
        const cz = this.player.z - _camDir.z * d;
        if (isBlockSolid(this.world.getBlock(Math.floor(cx), Math.floor(cy), Math.floor(cz)))) {
          pullDist = Math.max(0.65, d - 0.35);
          break;
        }
      }
      this.camera.position.set(
        this.player.x - _camDir.x * pullDist + shakeX,
        this.player.y + effectiveEyeHeight - _camDir.y * pullDist + 0.25 + shakeY,
        this.player.z - _camDir.z * pullDist,
      );
      this.viewmodelGroup.visible = false;
      this.avatar.group.visible = true;
    } else {
      this.camera.position.set(this.player.x + shakeX, this.player.y + effectiveEyeHeight + shakeY, this.player.z);
      this.viewmodelGroup.visible =
        !this.spyglassZooming && !this.quickZooming && this.photoFovOverride === null;
      this.avatar.group.visible = false;
    }

    if (Math.abs(this.camera.fov - camFeel.targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, camFeel.targetFov, camFeel.fovDampRate, dt);
      this.camera.updateProjectionMatrix();
    }

    // Animate first-person viewmodel & third-person Steve avatar (with crisp hotbar equip spring dip!)
    this.updateHeldViewmodel();
    if (this.swingTimer > 0) this.swingTimer = Math.max(0, this.swingTimer - dt);
    const swingAngle = Math.sin((this.swingTimer / 0.24) * Math.PI) * 0.72;
    const bobX = Math.cos(this.walkBobPhase) * 0.022;
    const bobY = Math.abs(Math.sin(this.walkBobPhase)) * 0.028;
    const portraitOffsetX = this.camera.aspect < 1 ? -0.26 : 0;
    const portraitOffsetY = this.camera.aspect < 1 ? 0.08 : 0;
    this.viewmodelGroup.position.set(
      portraitOffsetX + bobX + camFeel.viewmodelSwayX,
      portraitOffsetY - bobY + camFeel.viewmodelEquipYOffset + camFeel.viewmodelSwayY,
      -swingAngle * 0.18,
    );
    this.viewmodelGroup.rotation.set(-swingAngle * 0.85, swingAngle * 0.35 + camFeel.viewmodelSwayX * 1.4, 0);

    if (this.avatar.group.visible) {
      this.avatar.group.position.set(this.player.x, this.player.y, this.player.z);
      this.avatar.group.rotation.y = this.player.yaw;
      this.avatar.head.rotation.x = this.player.pitch * 0.75;
      this.avatar.setGliding(this.player.gliding);
      const limbSwing = stepDist > 0.002 ? Math.sin(this.walkBobPhase) * 0.65 : 0;
      this.avatar.leftLeg.rotation.x = limbSwing;
      this.avatar.rightLeg.rotation.x = -limbSwing;
      this.avatar.leftArm.rotation.x = -limbSwing * 0.8;
      this.avatar.rightArm.rotation.x = limbSwing * 0.8 + swingAngle * 1.4;
    }

    // Zero-GC Voxel raycast from player eye line
    const voxelReach = 5.5;
    this.camera.getWorldDirection(_camDir);
    this.currentTarget = raycastVoxelInto(
      this.rayHitScratch,
      this.player.x,
      this.player.y + effectiveEyeHeight,
      this.player.z,
      _camDir.x,
      _camDir.y,
      _camDir.z,
      voxelReach,
      this.boundGetBlock,
    )
      ? this.rayHitScratch
      : null;

    // Live Target Mob Inspector (shows aimed or recently struck mob's name & HP bar on HUD)
    if (activePlay) {
      let inspected = this.mobs.hitTestRay(
        this.player.x,
        this.player.y + effectiveEyeHeight,
        this.player.z,
        _camDir.x,
        _camDir.y,
        _camDir.z,
        9.0,
      );
      if (!inspected && this.lastHitMobId !== null && this.lastHitMobTimer > 0) {
        inspected =
          this.mobs.mobs.find((m: any) => m.id === this.lastHitMobId && !m.dead && m.dyingTimer <= 0) ?? null;
      }
      if (inspected && inspected.kind !== 'wither_boss' && inspected.kind !== 'warden') {
        const dist = Math.hypot(
          inspected.x - this.player.x,
          inspected.y - this.player.y,
          inspected.z - this.player.z,
        );
        this.targetMobInfo = {
          id: inspected.id,
          kind: inspected.kind,
          name: tMob(inspected.kind),
          hp: Math.max(0, Math.ceil(inspected.hp)),
          maxHp: inspected.maxHp,
          hostile: inspected.hostile && !inspected.tamed,
          tamed: inspected.tamed,
          isBaby: inspected.isBaby,
          distance: Math.round(dist * 10) / 10,
        };
      } else {
        this.targetMobInfo = null;
      }
    } else {
      this.targetMobInfo = null;
    }

    if (this.currentTarget && activePlay) {
      this.highlightBox.position.set(this.currentTarget.x + 0.5, this.currentTarget.y + 0.5, this.currentTarget.z + 0.5);
      const boxMat = this.highlightBox.material as THREE.LineBasicMaterial;
      boxMat.color.setHex(isInteractiveBlock(this.currentTarget.blockId) ? 0xffe066 : 0x111111);
      boxMat.opacity = isInteractiveBlock(this.currentTarget.blockId) ? 0.92 : 0.75;
      this.highlightBox.visible = true;
    } else {
      this.highlightBox.visible = false;
    }

    // Handle mining & placement
    if (activePlay) {
      this.updateMining(dt);
      if (this.rightMouseJustPressed) {
        this.rightMouseJustPressed = false;
        this.handleRightClickAction();
      }
    }

    // Update sky/Nether/End atmosphere, Neo 2.0 shaderpack post-processing & biome particles, weather, torch light, etc.
    const currentBiome = this.world.getBiomeAt(Math.floor(this.player.x), Math.floor(this.player.z));
    stepNeoCombat(this.neoCombat, dt);
    if (this.biomeBannerTimer > 0) {
      this.biomeBannerTimer = Math.max(0, this.biomeBannerTimer - dt);
      if (this.biomeBannerTimer === 0) {
        this.biomeBannerRu = null;
      }
    }
    if (activePlay) {
      if (this.lastVisitedBiome === null) {
        this.lastVisitedBiome = currentBiome;
        this.biomesVisited.add(currentBiome);
      } else if (currentBiome !== this.lastVisitedBiome) {
        this.lastVisitedBiome = currentBiome;
        const isNewDiscovery = !this.biomesVisited.has(currentBiome);
        this.biomesVisited.add(currentBiome);
        if (isNewDiscovery) {
          this.biomeBannerRu = tBiome(currentBiome);
          this.biomeBannerTimer = 3.2;
        }
      }
      this.neoJournalCheckAccum += dt;
      if (this.neoJournalCheckAccum >= 1.5) {
        this.neoJournalCheckAccum = 0;
        this.checkNeoJournalCompletions();
      }
    }
    this.sky.update(
      dt,
      this.player.x,
      this.player.y,
      this.player.z,
      this.player.headInWater,
      currentBiome,
      this.dimension,
      this.gameRules.doDaylightCycle,
      this.gameRules.doWeatherCycle,
    );
    if (hasStatusEffect(this.statusEffects, 'night_vision')) {
      this.sky.hemiLight.intensity = Math.max(this.sky.hemiLight.intensity, 1.38);
    }
    this.updateShaderPackAndAtmosphere(dt, this.player.x, this.player.y, this.player.z, currentBiome, this.player.headInWater);
    const weatherResult = this.weatherSystem.update(
      dt,
      this.dimension !== 'overworld' ? 'clear' : this.sky.weather,
      this.dimension !== 'overworld' ? 0 : this.sky.weatherBlend,
      currentBiome,
      this.player.headInWater,
      this.sky.daylight,
      this.player.x,
      this.player.y,
      this.player.z,
      this.camera,
      this.getPrecipitationSurfaceY,
    );
    this.updateDynamicLight(dt);
    this.updatePrimedTnts(dt);
    this.updateArrows(dt);
    this.updateBeacons(dt, activePlay);
    this.updateCampfires(dt);
    this.updateJukebox(dt);
    if (activePlay) {
      const playerRoofY = this.getPrecipitationSurfaceY(Math.floor(this.player.x), Math.floor(this.player.z));
      const sheltered = this.dimension !== 'overworld' || playerRoofY > this.player.y + 1.8;
      this.lastPlayerSheltered = sheltered;
      const headY = this.player.y + PLAYER_EYE_HEIGHT;
      const spatialListener = {
        x: this.player.x,
        y: headY,
        z: this.player.z,
        yaw: this.player.yaw,
      };
      this.sound.updateListenerTransform(
        this.player.x,
        headY,
        this.player.z,
        this.player.yaw,
        this.player.pitch,
      );

      this.acousticProbeAccum += dt;
      if (this.acousticProbeAccum >= 0.25) {
        this.acousticProbeAccum = 0;
        this.cachedAcousticProfile = probeVoxelAcoustics(
          this.player.x,
          headY,
          this.player.z,
          this.dimension,
          this.player.headInWater,
          this.boundGetBlock,
        );
        this.cachedWorldEmitters = scanNearbyWorldEmitters(
          this.player.x,
          this.player.y + 0.5,
          this.player.z,
          this.boundGetBlock,
          7,
        );
      }

      const weatherInt = this.dimension !== 'overworld' ? 0 : this.sky.weatherBlend;
      this.sound.updateEnvironment(dt, {
        biome: currentBiome,
        weather: weatherResult.mode,
        weatherIntensity: weatherInt,
        isNight: this.dimension !== 'overworld' ? true : this.sky.isNight(),
        underwater: this.player.headInWater,
        sheltered,
        altitude: this.player.y,
      });
      this.sound.updateAcoustics(
        dt,
        this.cachedAcousticProfile,
        this.cachedWorldEmitters,
        weatherResult.mode === 'rain' ? weatherInt : 0,
        spatialListener,
        this.boundGetBlock,
      );

      // Periodic 3D HRTF Living Mob Voices from nearby mobs (occluded by walls + live cave/room reverb!)
      if (this.sound.isSound2Enabled() && this.mobs.mobs.length > 0) {
        this.mobVoiceTimer -= dt;
        if (this.mobVoiceTimer <= 0) {
          this.mobVoiceTimer = 3.2 + Math.random() * 3.6;
          const nearby: typeof this.mobs.mobs = [];
          for (let i = 0; i < this.mobs.mobs.length; i++) {
            const m = this.mobs.mobs[i];
            if (m.dead || m.dyingTimer > 0) continue;
            const dSq =
              (m.x - this.player.x) ** 2 +
              (m.y - this.player.y) ** 2 +
              (m.z - this.player.z) ** 2;
            if (dSq <= 18 * 18) nearby.push(m);
          }
          if (nearby.length > 0) {
            const pick = nearby[Math.floor(Math.random() * nearby.length)];
            this.sound.playSpatial(
              spatialListener,
              { x: pick.x, y: pick.y + 1.0, z: pick.z },
              20,
              () => this.sound.playMobVoice(pick.kind),
              this.boundGetBlock,
            );
          }
        }
      }
    } else {
      this.sound.silenceAmbient();
    }
    this.streamChunks();

    this.camera.getWorldDirection(_camDir);
    const peacefulMode = !getDifficultyConfig(this.difficulty).hostilesAllowed;
    const mobResult = this.mobs.update(
      dt,
      this.world,
      this.player.x,
      this.player.y,
      this.player.z,
      this.dimension !== 'overworld' ? true : this.sky.isNight(),
      this.mode === 'creative',
      { x: _camDir.x, y: _camDir.y, z: _camDir.z },
      peacefulMode,
      this.gameRules.doMobSpawning,
    );
    this.companion.update(dt);
    const mobListener = {
      x: this.player.x,
      y: this.player.y + PLAYER_EYE_HEIGHT,
      z: this.player.z,
      yaw: this.player.yaw,
    };
    this.activeBoss = mobResult.activeBoss;
    if (mobResult.creeperHiss) this.sound.playCreeperHiss();
    if (mobResult.endermanScreamed) {
      this.sound.playEndermanScream();
      this.showToast('Вы разозлили Эндермена!');
    }
    if (mobResult.endermanTeleports.length > 0) {
      const firstTp = mobResult.endermanTeleports[0];
      this.sound.playSpatial(
        mobListener,
        { x: firstTp.toX, y: firstTp.toY + 1.4, z: firstTp.toZ },
        28,
        () => this.sound.playEndermanTeleport(),
        this.boundGetBlock,
      );
      for (const tp of mobResult.endermanTeleports) {
        this.spawnParticles(tp.fromX, tp.fromY + 1.4, tp.fromZ, '#c084fc', 12);
        this.spawnParticles(tp.toX, tp.toY + 1.4, tp.toZ, '#e879f9', 14);
      }
    }
    if (mobResult.firedArrows.length > 0) {
      const firstShot = mobResult.firedArrows[0];
      this.sound.playSpatial(
        mobListener,
        { x: firstShot.x, y: firstShot.y, z: firstShot.z },
        28,
        () => this.sound.playBowShoot(),
        this.boundGetBlock,
      );
      for (const shot of mobResult.firedArrows) {
        this.spawnArrow(
          shot.x,
          shot.y,
          shot.z,
          shot.vx,
          shot.vy,
          shot.vz,
          'mob',
          shot.isFireball ? 'fireball' : 'arrow',
          shot.isFireball ? 5 : 3,
        );
      }
    }
    if (mobResult.explosionAt) {
      this.detonateExplosion(mobResult.explosionAt.x, mobResult.explosionAt.y, mobResult.explosionAt.z, 3.2);
    }
    if (mobResult.wardenSonicBoom) {
      this.sound.playSpatial(
        mobListener,
        {
          x: mobResult.wardenSonicBoom.x,
          y: mobResult.wardenSonicBoom.y,
          z: mobResult.wardenSonicBoom.z,
        },
        36,
        () => this.sound.playWardenSonicBoom(),
        this.boundGetBlock,
      );
      this.spawnParticles(mobResult.wardenSonicBoom.x, mobResult.wardenSonicBoom.y, mobResult.wardenSonicBoom.z, '#22d3ee', 20);
      this.spawnParticles(this.player.x, this.player.y + 1.2, this.player.z, '#06b6d4', 18);
      this.darknessPulse = Math.max(this.darknessPulse, 0.88);
    }
    if (mobResult.nearWarden) {
      this.darknessPulse = Math.min(1, this.darknessPulse + dt * 0.85);
    } else if (this.darknessPulse > 0) {
      this.darknessPulse = Math.max(0, this.darknessPulse - dt * 0.45);
    }
    if (mobResult.nearDolphin && this.player.inWater) {
      this.statusEffects = upsertStatusEffect(this.statusEffects, 'swiftness', 6);
    }
    if (this.totemFlash > 0) {
      this.totemFlash = Math.max(0, this.totemFlash - dt * 0.72);
    }
    if (mobResult.playerDamage > 0) {
      this.damagePlayer(mobResult.playerDamage, false, true);
    }
    if (mobResult.slainByEnvironment.length > 0) {
      for (const slain of mobResult.slainByEnvironment) {
        this.handleMobKilled(slain);
      }
    }

    // Periodic Conduit aura scan & Hopper auto-vacuum into chests
    if (activePlay) {
      this.conduitCheckAccum += dt;
      if (this.conduitCheckAccum >= 2.0) {
        this.conduitCheckAccum = 0;
        let foundConduit = false;
        const px = Math.floor(this.player.x);
        const py = Math.floor(this.player.y);
        const pz = Math.floor(this.player.z);
        for (let dy = -6; dy <= 6 && !foundConduit; dy += 2) {
          for (let dz = -8; dz <= 8 && !foundConduit; dz += 2) {
            for (let dx = -8; dx <= 8 && !foundConduit; dx += 2) {
              if (this.world.getBlock(px + dx, py + dy, pz + dz) === BlockId.Conduit) {
                const power = computeConduitPower(this.boundGetBlock, px + dx, py + dy, pz + dz);
                if (power.active) {
                  foundConduit = true;
                  this.statusEffects = upsertStatusEffect(this.statusEffects, 'conduit_power', 12);
                }
              }
            }
          }
        }
        this.conduitActive = foundConduit;
      }

      // Hopper item vacuum: any drop resting on top of a Hopper is sucked into adjacent Chest or player inventory
      this.hopperAccum += dt;
      if (this.hopperAccum >= 0.45 && this.dropSystem.items.length > 0) {
        this.hopperAccum = 0;
        for (let di = this.dropSystem.items.length - 1; di >= 0; di--) {
          const drop = this.dropSystem.items[di];
          if (drop.pickingUp) continue;
          const bx = Math.floor(drop.x);
          const by = Math.floor(drop.y - 0.15);
          const bz = Math.floor(drop.z);
          if (this.world.getBlock(bx, by, bz) === BlockId.Hopper) {
            // Check below or adjacent chest
            const dirs: Array<[number, number, number]> = [
              [0, -1, 0],
              [1, 0, 0],
              [-1, 0, 0],
              [0, 0, 1],
              [0, 0, -1],
            ];
            let stored = false;
            for (const [ox, oy, oz] of dirs) {
              if (this.world.getBlock(bx + ox, by + oy, bz + oz) === BlockId.Chest) {
                const chestSlots = getOrCreateChestSlots(this.chestStorages, bx + ox, by + oy, bz + oz, false);
                const added = addItemToInventory(chestSlots, drop.id, drop.count);
                if (added > 0) {
                  stored = true;
                  break;
                }
              }
            }
            if (stored) {
              this.spawnParticles(bx + 0.5, by + 0.9, bz + 0.5, '#94a3b8', 5);
              this.removeDropAt(di);
            }
          }
        }
      }
    }

    // Real-time Cloud Multiplayer pose sync & smooth 3D remote avatar animation
    if (this.mpConnected && this.multiplayer) {
      this.multiplayer.sendPose(
        dt,
        this.dimension,
        this.player.x,
        this.player.y,
        this.player.z,
        this.player.yaw,
        this.player.pitch,
        this.getHeldItem(),
        this.player.sneaking,
        this.swingTimer > 0,
        this.player.gliding,
      );
      this.multiplayer.updateAvatars(dt, this.dimension);
    }

    this.updateEndDimensionAndProjectiles(dt, activePlay);
    this.updateParticles(dt);
    this.updateDrops(dt);
    this.stepFluidsAndRedstone(dt);

    // Throttle React HUD updates to <= 10Hz
    this.hudSyncAccum += dt;
    if (this.hudSyncAccum >= 0.1) {
      this.hudSyncAccum = 0;
      this.emitHud(false);
    }
  }


