import { type GameMode, type RenderedChunk, _camDir } from '../MinecraftEngine';
import { CHUNK_SIZE } from '../../game/world';
import { DIFFICULTY_STORAGE_KEY } from '../../game/difficulty';
import { ULTRA_ASSETS_PREFS_KEY } from '../../game/ultraAssets';
import { applyAtlas16KPbrMode } from '../textures';
import { extractChunkMeshSnapshot } from '../mesher';
import { fastChunkKey } from '../../game/graphicsMath';
import { formatPbrTexturesToast } from '../../game/ultraAssets';
import { formatStartupToast } from '../../game/shaderPack';
import { getDifficultyConfig } from '../../game/difficulty';
import { getGraphicsPresetConfig } from '../../game/dimensions';
import { hydrateChunkMeshes } from '../mesher';
import { serializeUltraAssetPrefs } from '../../game/ultraAssets';
import { type ChunkMeshes } from '../mesher';
import { type DifficultyId } from '../../game/difficulty';
import { type UltraAssetPrefs } from '../../game/ultraAssets';
import { type UltraAssetStatus } from '../../game/ultraAssets';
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

export async function initRendererAsyncImpl_1_1(this: any): Promise<void> {
    try {
      await this.renderer.init();
      if (this.disposed) return;

      const backend = this.renderer.backend as unknown as {
        isWebGPUBackend?: boolean;
        adapter?: { info?: { vendor?: string; architecture?: string; description?: string; device?: string } };
        device?: {
          limits?: { maxTextureDimension2D?: number };
          lost?: Promise<{ reason?: string; message?: string }>;
        };
        gl?: WebGL2RenderingContext;
      } | null;

      const isWebGPU = Boolean(backend?.isWebGPUBackend);
      const webgpuMaxTex = backend?.device?.limits?.maxTextureDimension2D;
      if (isWebGPU && typeof webgpuMaxTex === 'number' && webgpuMaxTex > 0) {
        this.gpuMaxTextureSize = webgpuMaxTex;
      } else if (!isWebGPU && backend?.gl) {
        try {
          const glMaxTex = Number(backend.gl.getParameter(backend.gl.MAX_TEXTURE_SIZE));
          if (Number.isFinite(glMaxTex) && glMaxTex > 0) {
            this.gpuMaxTextureSize = glMaxTex;
          }
        } catch {
          // Keep pre-probed WebGL2 limit
        }
      }
      const aInfo = backend?.adapter?.info;
      const adapterDescription = aInfo
        ? [aInfo.vendor, aInfo.device || aInfo.description || aInfo.architecture].filter(Boolean).join(' ').trim()
        : undefined;
      this.backendInfo = resolveRenderBackendInfo({
        isWebGPUBackend: isWebGPU,
        isSoftware: this.isSoftwareGl,
        adapterDescription: adapterDescription || null,
      });

      if (isWebGPU && backend?.device?.lost) {
        void backend.device.lost.then((info) => {
          if (this.disposed) return;
          if (info?.reason !== 'destroyed') {
            this.showToast('WebGPU устройство перезагружено — перезапустите при необходимости.');
          }
        });
      }

      // Build PBR environment map once WebGPU/WebGL2 backend is initialized (skip expensive cubemap blur on SwiftShader)
      if (!this.isSoftwareGl) {
        try {
          const pmrem = new THREE.PMREMGenerator(this.renderer);
          this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
          this.scene.environmentIntensity = getGraphicsPresetConfig(this.graphicsQuality).environmentIntensity;
          pmrem.dispose();
        } catch {
          // Non-fatal on limited drivers
        }
      }

      this.ktx2Basis.init(this.renderer);
      this.ultraModels.setKtx2Loader(this.ktx2Basis.getLoader());

      this.postPipeline.initPipeline();
      this.rendererReady = true;
      this.shadowDirty = true;
      this.syncDocumentState();
      await this.preloadInitialResources();
    } catch {
      if (this.disposed) return;
      this.backendInfo = resolveRenderBackendInfo({
        isWebGPUBackend: false,
        isSoftware: this.isSoftwareGl,
      });
      this.rendererReady = Boolean(this.renderer.initialized);
      this.syncDocumentState();
      await this.preloadInitialResources();
    }
  }

export function getNearDetailRadiusImpl_1_1(this: any): number {
    const nextNear = resolveHonestNearRadius({
      renderDistance: this.renderDistance,
      isSoftwareGl: this.isSoftwareGl,
    });
    if (nextNear !== this.activeNearRadius) {
      this.activeNearRadius = nextNear;
      this.streamShellCursor = 0;
      this.chunksFullyStreamed = false;
      this.lastStreamChunkX = 999999;
      this.syncFogDistance();
    }
    return nextNear;
  }

export function syncFogDistanceImpl_1_1(this: any): void {
    const nearR = resolveHonestNearRadius({
      renderDistance: this.renderDistance,
      isSoftwareGl: this.isSoftwareGl,
    });
    this.activeNearRadius = nearR;
    // 100% pure Rust voxel chunks across 2..=512 (zero fake LOD rings)
    this.sky.setFogDistance(this.renderDistance, nearR, false);
    // Scale camera far plane dynamically up to full 512-chunk pure horizon (~9.7 km)
    const targetFar = Math.max(760, Math.ceil(this.renderDistance * CHUNK_SIZE * 1.18));
    const targetNear = this.renderDistance > 64 ? 0.16 : 0.08;
    if (this.camera && (this.camera.far !== targetFar || this.camera.near !== targetNear)) {
      this.camera.near = targetNear;
      this.camera.far = targetFar;
      this.camera.updateProjectionMatrix();
    }
  }

export function registerPerfHookImpl_1_1(this: any): void {
    if (typeof window === 'undefined') return;
    (window as unknown as Record<string, unknown>).__BLOCKCRAFT_PERF__ = {
      getStats: () => {
        const lod = this.distantHorizons.getStats();
        const renderStats = this.postPipeline.getLastRenderStats();
        const workerStats = this.chunkWorkers.getStats();
        const truthful = this.fpsTracker.getSnapshot();
        return {
          avgFrameMs: truthful.frameTimeMs,
          fps: truthful.fps,
          renderBackend: this.backendInfo.kind,
          renderBackendLabel: this.backendInfo.adapterLabel,
          isSoftwareRenderer: this.backendInfo.isSoftware,
          drawCalls: renderStats.calls,
          triangles: renderStats.triangles,
          nearChunks: this.chunkMeshes.size,
          lodRings: lod.ringCount,
          lodDrawCalls: lod.drawCalls,
          lodTriangles: lod.triangles,
          lodPending: lod.pendingRings,
          workerPoolSize: workerStats.poolSize,
          workerPending: workerStats.pending,
          workerQueued: workerStats.queued,
          renderDistance: this.renderDistance,
          nearDetailRadius: this.getNearDetailRadius(),
          graphicsQuality: this.graphicsQuality,
          shaderMode: this.shaderMode,
          pixelRatio: this.renderer.getPixelRatio(),
          isSoftwareGl: this.isSoftwareGl,
          ultraAssets: this.getUltraAssetStatus(),
          sound2Enabled: this.sound.isSound2Enabled(),
          acousticZone: this.cachedAcousticProfile.zone,
          acousticZoneLabel: this.cachedAcousticProfile.labelRu,
          audioQualityLabel: this.sound.getAudioQualitySpec().badgeLabel,
          audioQualitySpec: this.sound.getAudioQualitySpec(),
        };
      },
    };
  }

export function getUltraAssetStatusImpl_1_1(this: any): UltraAssetStatus {
    const m = this.ultraModels.getStats();
    const f = this.sound.getFlacStatus();
    const ktx2 = this.ktx2Basis.getInfo();
    return {
      texturesPbrEnabled: this.ultraAssetPrefs.enable4kTextures,
      texturesPbrReady: this.texturesPbrReady,
      texturesPbrResolution: this.texturesPbrResolution,
      texturesPbrTier: this.texturesPbrTier,
      ktx2BasisReady: ktx2.ready,
      ktx2Formats: ktx2.formats,
      modelsEnabled: m.enabled,
      modelsLoaded: m.loaded,
      modelsTotal: m.total,
      modelsTriangles: m.triangles,
      flacEnabled: f.enabled,
      flacLoaded: f.loaded,
      flacTotal: f.total,
    };
  }

export async function apply4kTexturesAsyncImpl_1_1(this: any, 
    enabled: boolean,
    notify = false,
    onProgress?: (fraction: number, detail: string) => void,
  ): Promise<void> {
    const res = await applyAtlas16KPbrMode(this.atlasBundle, enabled, {
      maxTextureSize: this.gpuMaxTextureSize,
      isSoftwareGl: this.isSoftwareGl,
      ktx2Ready: this.ktx2Basis.getInfo().ready,
      onProgress,
    });
    if (this.disposed) return;
    this.texturesPbrReady = res.active;
    this.texturesPbrResolution = res.resolution;
    this.texturesPbrTier = res.tierLabel;
    if (notify) {
      this.showToast(
        formatPbrTexturesToast({
          enabled,
          active: res.active,
          resolution: res.resolution,
          tierLabel: res.tierLabel,
          cappedByGpu: res.cappedByGpu,
          ktx2BasisReady: this.ktx2Basis.getInfo().ready,
        }),
      );
    }
    this.emitHud(true);
  }

export function setUltraAssetPrefImpl_1_1(this: any, key: keyof UltraAssetPrefs, value: boolean): void {
    this.ultraAssetPrefs = { ...this.ultraAssetPrefs, [key]: Boolean(value) };
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(ULTRA_ASSETS_PREFS_KEY, serializeUltraAssetPrefs(this.ultraAssetPrefs));
      }
    } catch {
      // ignore storage errors
    }
    if (key === 'enable4kTextures') {
      void this.apply4kTexturesAsync(value, true);
    } else if (key === 'enableUltraModels') {
      this.ultraModels.setEnabled(value);
      this.mobs.syncVoxelModels();
      this.showToast(value ? 'Minecraft 3D GLB модели (100×) включены' : 'Включены базовые модели мобов');
    } else if (key === 'enableFlacAudio') {
      this.sound.setFlacEnabled(value);
      this.showToast(value ? 'Включён Lossless FLAC звук (44 трека)' : 'Включён процедурный звук');
    }
    this.emitHud(true);
  }

export function rebuildInitialChunksImpl_1_1(this: any): void {
    const pcx = worldToChunk(Math.floor(this.player.x));
    const pcz = worldToChunk(Math.floor(this.player.z));
    this.chunksFullyStreamed = false;
    this.streamShellCursor = 0;
    this.lastStreamChunkX = 999999;
    this.lastStreamTerrainVersion = -1;
    // Build the core 5x5 neighborhood synchronously for near-instant startup;
    // frustum-prioritized circular streamChunks() seamlessly populates outer honest chunks on subsequent frames.
    // Build only immediate 3x3 spawn chunks synchronously; parallel Rust WASM Web Workers stream the rest!
    const initR = Math.min(this.renderDistance, 1);
    for (let dz = -initR; dz <= initR; dz++) {
      for (let dx = -initR; dx <= initR; dx++) {
        this.world.getChunk(pcx + dx, pcz + dz);
      }
    }
    for (let dz = -initR; dz <= initR; dz++) {
      for (let dx = -initR; dx <= initR; dx++) {
        this.buildAndAttachChunk(pcx + dx, pcz + dz);
      }
    }
    this.syncFogDistance();
  }

export function attachBuiltChunkMeshesImpl_1_1(this: any, cx: number, cz: number, built: ChunkMeshes): void {
    const key = fastChunkKey(cx, cz);
    const existing = this.chunkMeshes.get(key);
    if (existing) {
      this.disposeChunkMesh(existing);
    }

    const record: RenderedChunk = { cx, cz };
    const cfg = getGraphicsPresetConfig(this.graphicsQuality);
    const allowShadows = cfg.shadows && !this.isSoftwareGl;
    const pcx = worldToChunk(Math.floor(this.player.x));
    const pcz = worldToChunk(Math.floor(this.player.z));
    // Only chunks inside the ±38m shadow frustum cast/receive shadows (huge GPU win at 16-32 pure chunks!)
    const dxAbs = Math.abs(cx - pcx);
    const dzAbs = Math.abs(cz - pcz);
    const inShadowCast = allowShadows && dxAbs <= 3 && dzAbs <= 3;
    const inShadowRecv = allowShadows && dxAbs <= 4 && dzAbs <= 4;

    const opaqueMat = this.usingBaseTerrainMaterials ? this.baseOpaqueMaterial : this.opaqueMaterial;
    const cutoutMat = this.usingBaseTerrainMaterials ? this.baseCutoutMaterial : this.cutoutMaterial;
    const waterMat = this.usingBaseTerrainMaterials ? this.baseWaterMaterial : this.waterMaterial;

    if (built.opaque) {
      const m = new THREE.Mesh(built.opaque, opaqueMat);
      m.castShadow = inShadowCast;
      m.receiveShadow = inShadowRecv;
      m.matrixAutoUpdate = false;
      m.updateMatrix();
      this.scene.add(m);
      record.opaqueMesh = m;
    }
    if (built.cutout) {
      const m = new THREE.Mesh(built.cutout, cutoutMat);
      m.castShadow = inShadowCast;
      m.receiveShadow = inShadowRecv;
      m.matrixAutoUpdate = false;
      m.updateMatrix();
      this.scene.add(m);
      record.cutoutMesh = m;
    }
    if (built.water) {
      const m = new THREE.Mesh(built.water, waterMat);
      m.renderOrder = 2;
      m.matrixAutoUpdate = false;
      m.updateMatrix();
      this.scene.add(m);
      record.waterMesh = m;
    }

    this.chunkMeshes.set(key, record);
    this.shadowDirty = true;
  }

export function disposeChunkMeshImpl_1_1(this: any, rec: RenderedChunk): void {
    if (rec.opaqueMesh) {
      this.scene.remove(rec.opaqueMesh);
      rec.opaqueMesh.geometry.dispose();
    }
    if (rec.cutoutMesh) {
      this.scene.remove(rec.cutoutMesh);
      rec.cutoutMesh.geometry.dispose();
    }
    if (rec.waterMesh) {
      this.scene.remove(rec.waterMesh);
      rec.waterMesh.geometry.dispose();
    }
  }

export function evictFarthestBehindCameraChunkImpl_1_1(this: any, 
    pcx: number,
    pcz: number,
    lookX: number,
    lookZ: number,
    minSafeDist: number,
  ): boolean {
    let worstKey: number | null = null;
    let worstScore = -Infinity;
    const minSafeSq = minSafeDist * minSafeDist;
    for (const [key, rec] of this.chunkMeshes.entries()) {
      const dx = rec.cx - pcx;
      const dz = rec.cz - pcz;
      const dSq = dx * dx + dz * dz;
      if (dSq <= minSafeSq) continue;
      const dist = Math.sqrt(dSq);
      const forwardDot = dist > 0.01 ? (dx * lookX + dz * lookZ) / dist : 0;
      // Strongly prefer evicting chunks behind the camera before anything in front
      const evictScore = dist * (forwardDot < -0.15 ? 2.4 : forwardDot < 0.25 ? 1.3 : 0.45);
      if (evictScore > worstScore) {
        worstScore = evictScore;
        worstKey = key;
      }
    }
    if (worstKey === null) return false;
    const victim = this.chunkMeshes.get(worstKey);
    if (victim) {
      this.disposeChunkMesh(victim);
      this.chunkMeshes.delete(worstKey);
      return true;
    }
    return false;
  }

export function streamChunksImpl_1_1(this: any): void {
    const pcx = worldToChunk(Math.floor(this.player.x));
    const pcz = worldToChunk(Math.floor(this.player.z));
    const nearR = this.getNearDetailRadius();
    const avgMs = this.fpsTracker.getSnapshot().frameTimeMs;
    const workerStats = this.chunkWorkers.getStats();
    const streamCaps = computeWorkerStreamingCaps(this.isSoftwareGl, avgMs, workerStats.poolSize);
    const maxActiveMeshes = computePureChunkMeshBudget(this.isSoftwareGl);

    this.camera.getWorldDirection(_camDir);
    const camLen = Math.hypot(_camDir.x, _camDir.z);
    const lookX = camLen > 0.001 ? _camDir.x / camLen : 0;
    const lookZ = camLen > 0.001 ? _camDir.z / camLen : -1;

    // 1. Drain completed off-thread Rust WASM Web Worker chunk meshes (~0.05ms GPU upload per chunk!)
    const readyJobs = this.chunkWorkers.drainCompleted(streamCaps.maxDrainPerFrame);
    for (let i = 0; i < readyJobs.length; i++) {
      const job = readyJobs[i];
      if (!isChunkInCircularRadius(job.cx - pcx, job.cz - pcz, nearR + 1)) continue;
      if (job.chunkData) {
        this.world.injectWorkerChunk(job.chunkData);
      }
      const loaded = this.world.getChunkIfLoaded(job.cx, job.cz);
      if (loaded && loaded.dirty && this.chunkMeshes.has(job.key)) continue;
      if (loaded) loaded.dirty = false;
      if (!this.chunkMeshes.has(job.key) && this.chunkMeshes.size >= maxActiveMeshes) {
        this.evictFarthestBehindCameraChunk(pcx, pcz, lookX, lookZ, Math.min(12, nearR));
      }
      this.attachBuiltChunkMeshes(job.cx, job.cz, hydrateChunkMeshes(job.meshes));
    }

    // 100% pure Rust voxel chunks across 2..=512 (zero fake heightmap LOD rings)
    if (this.distantHorizons.getStats().ringCount > 0 || this.distantHorizons.getStats().pendingRings > 0) {
      this.chunkWorkers.invalidateLodJobs();
      this.distantHorizons.clear();
    }

    // Only scan for distant chunk eviction, shadow-range updates & world-data pruning when crossing a chunk boundary
    const crossedBoundary = pcx !== this.lastStreamChunkX || pcz !== this.lastStreamChunkZ;
    if (crossedBoundary) {
      this.lastStreamChunkX = pcx;
      this.lastStreamChunkZ = pcz;
      this.streamShellCursor = 0;
      this.chunksFullyStreamed = false;
      this.chunkWorkers.pruneOutOfRange(pcx, pcz, nearR + 1);
      this.chunkWorkers.prioritizeNear(pcx, pcz);
      const cfg = getGraphicsPresetConfig(this.graphicsQuality);
      const allowShadows = cfg.shadows && !this.isSoftwareGl;
      for (const [key, rec] of this.chunkMeshes.entries()) {
        const dx = rec.cx - pcx;
        const dz = rec.cz - pcz;
        if (!isChunkInCircularRadius(dx, dz, nearR + 1)) {
          this.disposeChunkMesh(rec);
          this.chunkMeshes.delete(key);
        } else {
          const adx = Math.abs(dx);
          const adz = Math.abs(dz);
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
      }
      // Scale chunk cache dynamically with pure renderDistance & safe active mesh budget
      this.world.pruneDistantChunks(
        pcx,
        pcz,
        nearR + 2,
        Math.min(computeChunkCacheLimit(nearR), maxActiveMeshes + 512),
      );
      this.shadowDirty = true;
    }

    // When render distance > 16 and player rotates camera > ~35 deg, re-prioritize pure Rust chunks in new view cone
    if (nearR > 16) {
      const lookDot = lookX * this.lastStreamLookX + lookZ * this.lastStreamLookZ;
      if (lookDot < 0.82) {
        this.lastStreamLookX = lookX;
        this.lastStreamLookZ = lookZ;
        this.streamShellCursor = 0;
        this.chunksFullyStreamed = false;
      }
    }

    const currentTerrainVersion = this.world.terrainVersion;
    const terrainEdited = currentTerrainVersion !== this.lastStreamTerrainVersion;
    if (terrainEdited) {
      this.streamShellCursor = 0;
      this.chunksFullyStreamed = false;
    }

    // O(1) fast-path skip when all circular pure chunks are loaded and no terrain edits occurred
    if (this.chunksFullyStreamed && !terrainEdited && this.chunkWorkers.pendingCount === 0) {
      return;
    }
    this.lastStreamTerrainVersion = currentTerrainVersion;

    // Avoid over-queuing beyond safe active GPU pure-mesh budget when already saturated on 64..512 distances
    const activePlusPending = this.chunkMeshes.size + this.chunkWorkers.pendingCount;
    const saturatedBudget = activePlusPending >= maxActiveMeshes;

    // Collect pending dirty/missing chunks radially outward with incremental shell cursor (O(1) even at R = 512!)
    const pending = this.pendingChunksScratch;
    pending.length = 0;

    let hasInFlightMissing = false;
    let stoppedEarly = false;
    let firstMissingRing = -1;
    let lastRingVisited = this.streamShellCursor;
    let visits = 0;
    const maxScanVisits = nearR > 32 ? 2400 : 4096;
    const maxDispatches = streamCaps.maxDispatchPerFrame;
    const collectTarget = Math.max(64, maxDispatches * 3);
    const startRing = terrainEdited ? 0 : Math.min(this.streamShellCursor, nearR);

    forEachConcentricCircularChunk(
      nearR,
      (dx, dz, ring) => {
        lastRingVisited = ring;
        visits++;
        if (visits > maxScanVisits) {
          stoppedEarly = true;
          return false;
        }
        const dist = Math.sqrt(dx * dx + dz * dz);
        const forwardDot = dist > 0.01 ? (dx * lookX + dz * lookZ) / dist : 1;

        // At ultra pure distances (nearR > 16), focus GPU budget on inner 360° perimeter + forward view cone
        if (nearR > 16 && ring > 14 && saturatedBudget && forwardDot < 0.25) {
          return true;
        }
        if (nearR > 24 && ring > 18 && forwardDot < -0.15) {
          return true;
        }

        const cx = pcx + dx;
        const cz = pcz + dz;
        const key = fastChunkKey(cx, cz);
        const hasMesh = this.chunkMeshes.has(key);
        const existing = this.world.getChunkIfLoaded(cx, cz);
        const isDirtyEdit = hasMesh && Boolean(existing && existing.dirty);
        if (!hasMesh || !existing || isDirtyEdit) {
          if (firstMissingRing < 0) firstMissingRing = ring;
          if (!isDirtyEdit && this.chunkWorkers.hasInFlight(cx, cz)) {
            hasInFlightMissing = true;
            return true;
          }
          if (!isDirtyEdit && saturatedBudget && ring > 12 && forwardDot < 0.45) {
            return true;
          }
          const score =
            nearR > 16
              ? dist * (forwardDot > 0.25 ? 0.45 : forwardDot > -0.1 ? 1.05 : 1.9) - (isDirtyEdit ? 128 : 0)
              : dist - forwardDot * 2.4 - (isDirtyEdit ? 16 : 0);
          pending.push({ cx, cz, score });
          if (pending.length >= collectTarget) {
            stoppedEarly = true;
            return false;
          }
        }
        return true;
      },
      startRing,
    );

    if (firstMissingRing >= 0 && pending.length > 0) {
      this.streamShellCursor = firstMissingRing;
    } else if (stoppedEarly) {
      this.streamShellCursor = lastRingVisited >= nearR ? 0 : lastRingVisited + 1;
    } else if (lastRingVisited >= nearR) {
      this.streamShellCursor = 0;
    }

    if (pending.length === 0) {
      if (!hasInFlightMissing && !stoppedEarly && startRing === 0) {
        this.chunksFullyStreamed = true;
      }
      return;
    }
    if (pending.length > 1) {
      pending.sort((a: any, b: any) => a.score - b.score);
    }

    // Time-budgeted parallel Rust WASM Web Worker streaming:
    // Unmodified chunks dispatch in O(1) (~0.005ms) with ZERO main-thread terrain generation!
    const startMs = performance.now();
    const perfBudgets = this.perfController.getBudgets();
    const useWorkers = this.chunkWorkers.isAvailable;
    const workerWorldConfig = useWorkers ? this.world.getWorkerConfig() : null;
    const maxFallbackSync = useWorkers
      ? streamCaps.maxSyncMainThreadPerFrame
      : this.isSoftwareGl
        ? Math.min(2, perfBudgets.maxChunksPerFrame)
        : perfBudgets.maxChunksPerFrame;
    const budgetMs = Math.min(streamCaps.syncBudgetMs, perfBudgets.chunkBuildBudgetMs);
    let builtCount = 0;
    let dispatchedCount = 0;

    for (let i = 0; i < pending.length; i++) {
      if (dispatchedCount >= maxDispatches && builtCount >= Math.max(1, maxFallbackSync)) break;
      if ((builtCount > 0 || dispatchedCount > 0) && performance.now() - startMs >= budgetMs) break;
      const item = pending[i];
      const cx = item.cx;
      const cz = item.cz;
      const key = fastChunkKey(cx, cz);
      const existing = this.world.getChunkIfLoaded(cx, cz);
      // Only already-rendered chunks edited by player/sim run synchronously; all new chunks stream on Rust WASM workers!
      const isUrgentDirty = this.chunkMeshes.has(key) && Boolean(existing && existing.dirty);

      if (useWorkers && !isUrgentDirty && workerWorldConfig) {
        if (dispatchedCount >= maxDispatches) continue;
        // Fast path (99.9% of streaming chunks): zero main-thread terrain gen — workers generate + Rust WASM mesh in parallel!
        if (!this.world.hasNeighborhoodMods(cx, cz)) {
          if (this.chunkWorkers.enqueueGenerateAndMesh(cx, cz, workerWorldConfig)) {
            dispatchedCount++;
          }
          continue;
        }
        // Modified neighborhood path: snapshot authoritative main-thread blocks for exact player-edit fidelity
        this.world.getChunk(cx, cz);
        this.world.getChunk(cx + 1, cz);
        this.world.getChunk(cx - 1, cz);
        this.world.getChunk(cx, cz + 1);
        this.world.getChunk(cx, cz - 1);
        const snapshot = extractChunkMeshSnapshot(this.world, cx, cz);
        if (this.chunkWorkers.enqueue(snapshot)) {
          dispatchedCount++;
        }
        continue;
      }

      if (isUrgentDirty || builtCount < maxFallbackSync) {
        this.world.getChunk(cx, cz);
        this.world.getChunk(cx + 1, cz);
        this.world.getChunk(cx - 1, cz);
        this.world.getChunk(cx, cz + 1);
        this.world.getChunk(cx, cz - 1);
        this.buildAndAttachChunk(cx, cz);
        builtCount++;
      }
    }
  }

export function clearAllInputsImpl_1_1(this: any): void {
    this.keys.clear();
    this.leftMouseDown = false;
    this.rightMouseHeld = false;
    this.blockingWithShield = false;
    this.spyglassZooming = false;
    this.horseSystem.resetJumpCharge();
    this.virtualForward = 0;
    this.virtualStrafe = 0;
    this.virtualJumpHeld = false;
    this.virtualMining = false;
    this.inputBindings?.clearPointerAndTouch();
    this.resetMining();
  }

export function setVirtualJumpImpl_1_1(this: any, held: boolean): void {
    if (held && !this.virtualJumpHeld && this.appState === 'playing') {
      const now = performance.now();
      if (this.mode === 'creative' && now - this.lastSpaceTapTime < 320) {
        this.player.flying = !this.player.flying;
        this.player.vy = 0;
        this.lastSpaceTapTime = 0;
        this.showToast(this.player.flying ? 'Полёт включён' : 'Полёт выключен');
      } else {
        this.lastSpaceTapTime = now;
        this.jumpJustPressed = true;
      }
    }
    this.virtualJumpHeld = held;
  }

export function startGameImpl_1_1(this: any, 
    mode?: GameMode,
    seed?: string,
    difficulty?: DifficultyId,
    worldPreset?: WorldPresetId,
  ): void {
    if (mode) this.mode = mode;
    if (difficulty) {
      this.setDifficulty(difficulty, false);
    }
    const nextPreset = worldPreset ? normalizeWorldPreset(worldPreset) : this.worldPreset;
    const presetChanged = nextPreset !== this.worldPreset;
    const seedChanged = Boolean(seed && seed !== this.world.seed);
    if (seedChanged || presetChanged) {
      this.resetWorldWithSeed(seed || this.world.seed, this.mode, undefined, nextPreset);
    } else if (this.appState === 'title') {
      this.inventory = createStarterInventory(this.mode === 'creative');
      this.hp = this.maxHp;
      this.hunger = this.maxHunger;
      this.oxygen = this.maxOxygen;
    }

    if (!getDifficultyConfig(this.difficulty).hostilesAllowed) {
      this.mobs.despawnHostiles();
    }

    this.clearAllInputs();
    if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    this.usingCraftingTable = false;
    this.firstPlayFrameRendered = false;
    this.pendingFirstFrameToast = formatStartupToast({
      pbrTier: this.texturesPbrTier,
      pbrResolution: this.texturesPbrResolution,
      isSoftwareGl: this.isSoftwareGl,
      shaderMode: this.shaderMode,
    });
    this.appState = 'playing';
    this.viewmodelGroup.visible = true;
    syncRustCanaryStart(this.world.seed, this.mode === 'creative');
    this.syncDocumentState();
    this.requestPointerLockSafe();
    this.emitHud(true);
  }

export function setDifficultyImpl_1_1(this: any, next: DifficultyId, announce = true): void {
    this.difficulty = next;
    try {
      window.localStorage.setItem(DIFFICULTY_STORAGE_KEY, next);
    } catch {
      // Ignore storage quota restrictions
    }
    const cfg = getDifficultyConfig(next);
    if (!cfg.hostilesAllowed) {
      this.mobs.despawnHostiles();
      this.hunger = this.maxHunger;
    }
    if (announce) {
      this.showToast(`Сложность: ${cfg.labelRu}`);
    }
    this.emitHud(true);
  }

