import { hasSavedWorld } from './systems/savePersistence';
import { SkySystem } from './sky';
import { AudioManager } from './audio';
import { MobManager, type ActiveBossHud } from './mobs';
import { ShaderPostPipeline } from './postProcessing';
import { BiomeAtmosphereSystem } from './atmosphereParticles';
import { DistantHorizonsSystem } from './distantHorizons';
import { type ColorGradeId } from '../game/neoRemaster';
import { type NeoCombatState } from '../game/neoCombat';
import { DropSystem } from './systems/dropSystem';
import { VoxelParticleSystem } from './particles';
import { WeatherSystem } from './weather';
import { type ChunkMeshExtraContext } from './mesher';
import { ChunkWorkerManager } from './ChunkWorkerManager';
import { GeoPlaceMarkerSystem } from './systems/geoMarkers';
import { UltraModelSystem } from './systems/ultraModels';
import { Ktx2BasisManager } from './ktx2Support';
import { createBlockAtlasTextures, type AtlasBundle } from './textures';
import { parseUltraAssetPrefs, type PbrAtlasTier } from '../game/ultraAssets';
import { createRaidState, createWardenAcousticState, loadWaypoints, type RaidState, type WardenAcousticState } from '../game/expansions';
import { type ChatMessage } from '../game/multiplayerProtocol';
import { MinimapSampler } from './systems/mapSampler';
import { ProjectileSystem } from './systems/projectileSystem';
import { VehicleSystem } from './systems/vehicleSystem';
import { TntSystem } from './systems/tntSystem';
import { HorseRidingSystem } from './systems/horseSystem';
import { CampfireJukeboxSystem } from './systems/campfireJukeboxSystem';
import { EndDimensionSystem } from './systems/endDimensionSystem';
import { WorldSimulationSystem } from './systems/worldSimulationSystem';
import { FluidSimulation } from '../game/fluids';
import { RedstoneEngine } from '../game/redstone';
import { createPlayerAvatarRig, type PlayerAvatarRig } from './playerAvatar';
import { ExplosionLightSystem } from './systems/explosionLightSystem';
import { ChatCommandSystem } from './systems/chatCommandSystem';
import { MineAiCompanionSystem } from './systems/mineAiCompanionSystem';
import type { CompanionMode } from '../game/mineAiCompanion';
import { type EnderDragonState } from '../game/endDimension';
import { EndBossRenderer } from './endBoss';
import { createCameraFeelState, type DoubleTapState, type TargetMobInfo } from '../game/gameplayPolish';
import { createBaseTerrainMaterials, createTerrainMaterials } from './systems/terrainMaterials';
import { resolveInitialShaderMode } from '../game/shaderPack';
import { createCrackTextures } from './texturesParts/texPbrLoader';
import * as THREE from 'three/webgpu';
import { ACOUSTIC_ZONE_LABELS_RU, type AcousticProfile, type NearbyWorldEmitters } from '../game/acoustics';
import { ActiveStatusEffect, EnchantmentId } from '../game/enchanting';
import { AdaptivePerformanceController } from '../game/perfOptimizer';
import { AdvancementDef, AdvancementId } from '../game/advancements';
import { ArmorLoadout, ArmorSlot, createEmptyArmorLoadout } from '../game/armor';
import { BeaconEffectId } from '../game/beacon';
import { BeaconSystem } from './systems/beaconSystem';
import { BlockId, isBlockSolid } from '../game/blocks';
import { BuildUndoHistory } from '../game/builderTools';
import { DIFFICULTY_STORAGE_KEY, parseStoredDifficulty, type DifficultyId } from '../game/difficulty';
import { DimensionId, GraphicsQuality } from '../game/dimensions';
import { END_ISLAND_BASE_Y, createInitialEndDragonState } from '../game/endDimension';
import { HOTBAR_SIZE, InventorySlot, createStarterInventory } from '../game/crafting';
import { InputBindingSystem } from './systems/inputBindingSystem';
import { PickupFeedItem } from '../game/mobLoot';
import { PlayerPhysicsState, createInitialPlayerState } from '../game/physics';
import { SEA_LEVEL, VoxelWorld, type BiomeType } from '../game/world';
import { TruthfulFpsTracker, resolveRenderBackendInfo, type RenderBackendInfo } from '../game/renderPerf';
import { ULTRA_ASSETS_PREFS_KEY, type UltraAssetPrefs } from '../game/ultraAssets';
import { VoxelHit } from '../game/raycast';
import { WorldWaypoint } from '../game/expansions';
import { createDefaultGameRules, type GameRulesState } from '../game/gamerules';
import { createDefaultPersistedStats, type PersistedWorldStats } from '../game/worldStats';
import { createDungeonRegistryState, type DungeonRegistryState } from '../game/dungeons';
import { createInitialLavaBurnState, type LavaBurnState } from '../game/blockSupport';
import { createInitialQuestState, type QuestJournalState } from '../game/quests';
import { createNeoCombatState } from '../game/neoCombat';
import { disposeImpl_9_1, emitHudImpl_9_1, updateShaderPackAndAtmosphereImpl_9_1 } from './minecraftEngineParts/methods09';
import { initRendererAsyncImpl_1_1 } from './minecraftEngineParts/methods01';
import { loadPlayerSettings, type PlayerSettings } from '../game/playerSettings';
import { onRustCanaryReady } from '../services/rustCanaryWasm';
import { stepImpl_8_1 } from './minecraftEngineParts/methods08';
import { type BrewingStandState } from '../game/brewing';
import { type GeoAerialTourStop, type GeoWorldProfile } from '../game/geoWorld';
import { type MinimapData } from './systems/mapSampler';
import { type MultiplayerClient } from './multiplayerClient';
import { type SavedWorldData } from './systems/savePersistence';
import { type ShaderMode } from '../game/shaderPack';
import { type WorldPresetId } from '../game/worldPresets';
import { uniform } from 'three/tsl';
import { MinecraftEngineDelegatesA } from './minecraftEngineParts/engineDelegatesA';
import { preloadInitialResourcesImpl, tickImpl } from './minecraftEngineParts/engineLifecycle';
import { type AppState, type CameraView, type GameMode, type HudSnapshot, type PreloadProgress, type RenderedChunk, detectGpuCapabilities } from './minecraftEngineParts/engineTypes';
export {
  type GameMode,
  type AppState,
  type CameraView,
  type HudSnapshot,
  type PreloadProgress,
  type RenderedChunk,
  _camDir,
  _eyeOriginScratch,
  _sunDirScratch,
  _sunProjScratch,
  detectGpuCapabilities,
} from './minecraftEngineParts/engineTypes';

export { hasSavedWorld, type MinimapData, type SavedWorldData };

export class MinecraftEngine extends MinecraftEngineDelegatesA {
  private readonly container: HTMLElement;
  private readonly onHudUpdate: (snapshot: HudSnapshot) => void;
  private readonly isSoftwareGl: boolean;
  private gpuMaxTextureSize: number;
  private readonly renderer: THREE.WebGPURenderer;
  private rendererReady = false;
  private backendInfo: RenderBackendInfo;
  private readonly fpsTracker = new TruthfulFpsTracker();
  private lastReportedFps = 0;
  private lastReportedFrameMs = 0;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly sky: SkySystem;
  private readonly sound = new AudioManager();
  private readonly mobs: MobManager;
  private readonly companion: MineAiCompanionSystem;
  private readonly _companionPlayerScratch = new THREE.Vector3();

  // Sound 2.0 real-time voxel acoustics & living 3D mob voice scheduler
  private acousticProbeAccum = 0.25;
  private cachedAcousticProfile: AcousticProfile = {
    zone: 'outdoor',
    labelRu: ACOUSTIC_ZONE_LABELS_RU.outdoor,
    enclosure: 0,
    avgReflectDist: 14,
    stoneRatio: 0,
    woodRatio: 0,
    foliageRatio: 0,
    outdoorReverbSend: 0.14,
    roomReverbSend: 0.03,
    caveReverbSend: 0.02,
    masterLpfHz: 20000,
    caveAmbienceGain: 0,
    dimensionDroneGain: 0,
  };
  private cachedWorldEmitters: NearbyWorldEmitters = { campfire: null, water: null, lava: null };
  private mobVoiceTimer = 3.6;
  private lastPlayerSheltered = false;

  // Materials & animated water/foliage uniforms (TSL uniform nodes for WebGPU + WebGL2)
  private readonly atlasColorTexture: THREE.CanvasTexture;
  private readonly atlasBumpTexture: THREE.CanvasTexture;
  private readonly atlasNormalTexture: THREE.CanvasTexture;
  private readonly atlasRoughnessTexture: THREE.CanvasTexture;
  private readonly atlasMetalnessTexture: THREE.CanvasTexture;
  private readonly atlasEmissiveTexture: THREE.CanvasTexture;
  private readonly opaqueMaterial: THREE.MeshStandardNodeMaterial;
  private readonly cutoutMaterial: THREE.MeshStandardNodeMaterial;
  private readonly waterMaterial: THREE.MeshStandardNodeMaterial;
  private readonly baseOpaqueMaterial: THREE.MeshLambertNodeMaterial;
  private readonly baseCutoutMaterial: THREE.MeshLambertMaterial;
  private readonly baseWaterMaterial: THREE.MeshLambertMaterial;
  private usingBaseTerrainMaterials = false;
  private consecutiveZeroDrawFrames = 0;
  private readonly waterTimeUniform = uniform(0);
  private readonly swayEnabledUniform = uniform(1.0);
  private readonly causticsIntensityUniform = uniform(0.55);
  private readonly waterLevelUniform = uniform(SEA_LEVEL + 0.08);
  private readonly underwaterUniform = uniform(0.0);
  private readonly shaderPackUniform = uniform(1.0);
  private readonly vibrantStrengthUniform = uniform(1.0);
  private readonly v2StrengthUniform = uniform(1.0);
  private readonly pomDepthUniform = uniform(0.036);
  private readonly skyBounceUniform = uniform(0.48);
  private readonly aerialScatterUniform = uniform(0.62);
  private readonly pixelSpecularUniform = uniform(0.88);
  private readonly waterReflectionUniform = uniform(0.94);
  private readonly skyZenithColorUniform = uniform(new THREE.Color('#3b82f6'));
  private readonly skyHorizonColorUniform = uniform(new THREE.Color('#a8d8ff'));
  private readonly sunGlowColorUniform = uniform(new THREE.Color('#fff2cc'));
  private readonly wetnessUniform = uniform(0.0);
  private readonly sunDirUniform = uniform(new THREE.Vector3(0.4, 0.85, 0.35));
  private readonly postPipeline: ShaderPostPipeline;
  private readonly atmosphereParticles: BiomeAtmosphereSystem;
  private readonly distantHorizons: DistantHorizonsSystem;
  private shaderMode: ShaderMode = 'v2';
  private colorGrade: ColorGradeId = 'neo';
  private shaderPackEnabled = true;
  private handheldLightLabel = '';
  private structuresBuilt = 0;
  private readonly biomesVisited = new Set<BiomeType>();
  private lastVisitedBiome: BiomeType | null = null;
  private biomeBannerRu: string | null = null;
  private biomeBannerTimer = 0;
  private neoCombat: NeoCombatState = createNeoCombatState();
  private readonly completedNeoChallenges = new Set<string>();
  private neoJournalCheckAccum = 0;
  private lastShadowUpdateMs = 0;
  private lastShadowX = NaN;
  private lastShadowY = NaN;
  private lastShadowZ = NaN;
  private shadowDirty = true;
  private readonly crackTextures: THREE.CanvasTexture[];
  private readonly crackMesh: THREE.Mesh;
  private readonly highlightBox: THREE.LineSegments;
  private readonly dropSystem: DropSystem;

  // First-person held hand / tool / block / offhand viewmodel
  private readonly viewmodelGroup = new THREE.Group();
  private readonly handMesh: THREE.Mesh;
  private readonly heldBlockMesh: THREE.Mesh;
  private readonly heldToolMesh: THREE.Mesh;
  private readonly offhandMesh: THREE.Mesh;
  private swingTimer = 0;
  private walkBobPhase = 0;
  private lastHeldId: BlockId | null = null;
  private lastOffhandId: BlockId | null | undefined = undefined;
  private readonly heldItemTextures = new Map<BlockId, THREE.Texture>();

  // Dual-layer pooled voxel debris + dust particle system (zero GC)
  private readonly particleSystem: VoxelParticleSystem;

  // Dynamic visual weather particle system (rain streaks, spinning snow crystals, ground splashes)
  private readonly weatherSystem: WeatherSystem;

  // Performance Governor, Spatial Index, Shared Drop Caches & Zero-GC Scratch Buffers
  private readonly perfController = new AdaptivePerformanceController();
  private worldPreset: WorldPresetId = 'default';
  private photoFovOverride: number | null = null;
  private basePixelRatio = 1;
  private appliedDprScale = 1;
  private tabHidden = false;
  private lastStreamChunkX = 999999;
  private lastStreamChunkZ = 999999;
  private activeNearRadius = 4;
  private streamShellCursor = 0;
  private lastStreamLookX = 0;
  private lastStreamLookZ = -1;
  private lastStreamTerrainVersion = -1;
  private chunksFullyStreamed = false;
  private preloadProgress: PreloadProgress = {
    ready: false,
    percent: 4,
    stage: 'Инициализация движка',
    detail: 'Запуск графического конвейера...',
  };
  private readonly pendingChunksScratch: Array<{ cx: number; cz: number; score: number }> = [];
  private readonly rayHitScratch: VoxelHit = {
    x: 0,
    y: 0,
    z: 0,
    nx: 0,
    ny: 0,
    nz: 0,
    blockId: BlockId.Air,
    distance: 0,
  };
  private readonly boundGetBlock = (bx: number, by: number, bz: number): BlockId =>
    this.world.getBlock(bx, by, bz);
  private readonly boundIsSolidAt = (bx: number, by: number, bz: number): boolean =>
    isBlockSolid(this.world.getBlock(bx, by, bz));
  private readonly chunkMeshExtra: ChunkMeshExtraContext = {
    getFluidHeight: (x, y, z) => this.fluids.getVisualHeight(this.world, x, y, z),
    getRedstonePower: (x, y, z) => this.redstone.getPower(x, y, z),
    getPistonFacing: (x, y, z) => this.redstone.getPistonFacing(x, y, z),
    isPistonExtended: (x, y, z) => this.redstone.isPistonExtended(x, y, z),
    isPistonHeadSticky: (x, y, z) => this.redstone.isPistonHeadSticky(x, y, z),
    isSculkSensorActive: (x, y, z) => this.redstone.isSculkSensorActive(x, y, z),
    getRepeaterState: (x, y, z) => this.redstone.getRepeaterState(x, y, z),
  };
  /** Rust WASM fast-path extra context (omits getFluidHeight for chunks without dynamic flowing fluids). */
  private readonly chunkMeshExtraFast: ChunkMeshExtraContext = {
    getRedstonePower: (x, y, z) => this.redstone.getPower(x, y, z),
    getPistonFacing: (x, y, z) => this.redstone.getPistonFacing(x, y, z),
    isPistonExtended: (x, y, z) => this.redstone.isPistonExtended(x, y, z),
    isPistonHeadSticky: (x, y, z) => this.redstone.isPistonHeadSticky(x, y, z),
    isSculkSensorActive: (x, y, z) => this.redstone.isSculkSensorActive(x, y, z),
    getRepeaterState: (x, y, z) => this.redstone.getRepeaterState(x, y, z),
  };

  // 7-Expansion State: Deep Caves/Warden, Aquatic Conduit, Raids/Totem, Chat/Commands, Waypoints, Multiplayer
  private readonly chunkWorkers = new ChunkWorkerManager();
  private readonly geoMarkers: GeoPlaceMarkerSystem;
  private readonly ultraModels: UltraModelSystem;
  private readonly ktx2Basis = new Ktx2BasisManager();
  private readonly atlasBundle: AtlasBundle;
  private ultraAssetPrefs: UltraAssetPrefs;
  private texturesPbrReady = false;
  private texturesPbrResolution = '16384×16384 (16K)';
  private texturesPbrTier: PbrAtlasTier = '16K';
  private readonly beaconSystem: BeaconSystem;
  private multiplayer: MultiplayerClient | null = null;
  private remoteBlockApplying = false;
  private raid: RaidState = createRaidState();
  private wardenAcoustic: WardenAcousticState = createWardenAcousticState();
  private totemFlash = 0;
  private darknessPulse = 0;
  private conduitActive = false;
  private conduitCheckAccum = 0;
  private hopperAccum = 0;
  private chatOpen = false;
  private chatHadPointerLock = false;
  private overlayHadPointerLock = false;
  private gdriveOpenedFromTitle = false;
  private gsheetsOpenedFromTitle = false;
  private gmailOpenedFromTitle = false;
  private gmapsOpenedFromTitle = false;
  private workspaceOpenedFromTitle = false;
  private chatMessages: ChatMessage[] = [];
  private waypoints: WorldWaypoint[] = [];
  private geoProfile: GeoWorldProfile | null = null;
  private readonly geoDiscoveredIds = new Set<string>();
  private geoTrackedPlaceId: string | null = null;
  private geoAerialTourActive = false;
  private geoAerialTourStops: GeoAerialTourStop[] = [];
  private geoAerialTourTime = 0;
  private geoAerialTourCaption: string | null = null;
  private mpConnected = false;
  private mpRoomId = 'SURVIVAL-1';
  private mpRoomSeed = 'MINECRAFT-42';
  private mpPlayerName = 'Стив';
  private mpError: string | null = null;
  private mpPlayers: Array<{ id: string; name: string; color: string; dimension: DimensionId; x: number; y: number; z: number }> = [];

  // Cached Minimap sampler (recomputes only when player moves or terrainVersion changes)
  private readonly minimapSampler = new MinimapSampler(21, 2);

  // Dirty-check signature for throttled HUD emission
  private lastHudSignature = '';

  private readonly openedChests = new Set<string>();
  private readonly unlockedAdvancements = new Set<AdvancementId>();
  private advancementBanner: AdvancementDef | null = null;
  private advancementBannerTimer = 0;
  private pickupFeed: PickupFeedItem[] = [];
  private nextPickupUid = 1;
  private hotbarPulseTokens: number[] = new Array(HOTBAR_SIZE).fill(0);
  private backpackPulseToken = 0;
  private readonly projectileSystem: ProjectileSystem;
  private readonly vehicleSystem: VehicleSystem;
  private readonly tntSystem: TntSystem;
  private get ridingBoatId(): number | null {
    return this.vehicleSystem.ridingBoatId;
  }
  private get ridingMinecartId(): number | null {
    return this.vehicleSystem.ridingMinecartId;
  }
  private readonly horseSystem = new HorseRidingSystem();
  private readonly campfireJukebox = new CampfireJukeboxSystem();
  private readonly endDimensionSystem = new EndDimensionSystem();
  private readonly worldSim = new WorldSimulationSystem();
  private get ridingHorseId(): number | null {
    return this.horseSystem.ridingHorseId;
  }
  private get fluids(): FluidSimulation {
    return this.worldSim.fluids;
  }
  private get redstone(): RedstoneEngine {
    return this.worldSim.redstone;
  }
  private spyglassZooming = false;
  private activeBeaconPos: { x: number; y: number; z: number } | null = null;
  private get activeBeaconAura(): BeaconEffectId | null {
    return this.beaconSystem.activeAura;
  }
  private pressurePlateCooldown = 0;

  // Third-person player avatar & dynamic warm torch/glowstone light
  private readonly avatar: PlayerAvatarRig;
  private readonly torchLight: THREE.PointLight;
  private readonly explosionLightSystem = new ExplosionLightSystem();
  private readonly chatCommandSystem = new ChatCommandSystem();
  private cameraView: CameraView = 'first';

  // Tri-dimension worlds (Overworld, The Nether & The End) + chunks (32-bit packed numeric keys)
  private overworldWorld: VoxelWorld;
  private netherWorld: VoxelWorld;
  private endWorld: VoxelWorld;
  private world: VoxelWorld;
  private dimension: DimensionId = 'overworld';
  private netherArrivalBuilt = false;
  private endDragon: EnderDragonState;
  private readonly endBoss: EndBossRenderer;
  private portalTimer = 0;
  private portalCooldown = 0;
  private portalOverlay = 0;
  private readonly chunkMeshes = new Map<number, RenderedChunk>();
  private renderDistance = 3; // Adjustable 2..6 chunks via Pause or Graphics Presets
  private graphicsQuality: GraphicsQuality = 'high';

  // Game state
  private appState: AppState = 'title';
  private mode: GameMode = 'survival';
  private difficulty: DifficultyId = (() => {
    try {
      return parseStoredDifficulty(
        typeof window !== 'undefined' ? window.localStorage.getItem(DIFFICULTY_STORAGE_KEY) : null,
        'normal',
      );
    } catch {
      return 'normal';
    }
  })();
  private player: PlayerPhysicsState;
  private customSpawn: { x: number; y: number; z: number } | null = null;
  private hp = 20;
  private readonly maxHp = 20;
  private hunger = 20;
  private readonly maxHunger = 20;
  private oxygen = 10;
  private readonly maxOxygen = 10;
  private xpLevel = 0;
  private xpProgress = 0;
  private inventory: InventorySlot[] = createStarterInventory(false);
  private offhandSlot: InventorySlot = null;
  private armor: ArmorLoadout = createEmptyArmorLoadout();
  private armorEnchants: Partial<Record<ArmorSlot, Partial<Record<EnchantmentId, number>>>> = {};
  private selectedSlot = 0;
  private usingCraftingTable = false;
  private chestStorages = new Map<string, InventorySlot[]>();
  private activeChestKey: string | null = null;
  private brewingStands = new Map<string, BrewingStandState>();
  private activeBrewingKey: string | null = null;
  private dungeonRegistry: DungeonRegistryState = createDungeonRegistryState();
  private questState: QuestJournalState = createInitialQuestState();
  private witherEffectAccum = 0;
  private cryptCheckTimer = 0;
  private activeEnchantBookshelves = 0;
  private statusEffects: ActiveStatusEffect[] = [];
  private lavaBurnState: LavaBurnState = createInitialLavaBurnState();
  private regenEffectAccum = 0;
  private blockingWithShield = false;
  private bowCharging = false;
  private bowCharge = 0;
  private attackCooldown = 0;
  private activeBoss: ActiveBossHud | null = null;

  // Stats & feedback
  private blocksMined = 0;
  private blocksPlaced = 0;
  private mobsDefeated = 0;
  private gameRules: GameRulesState = createDefaultGameRules();
  private worldStats: PersistedWorldStats = createDefaultPersistedStats();
  private readonly buildUndoHistory = new BuildUndoHistory(20);
  private lastDeathPos: { x: number; y: number; z: number; dimension: DimensionId } | null = null;
  private damageFlash = 0;
  private cameraTrauma = 0;
  private hitstopTimer = 0;
  private cameraFeel = createCameraFeelState();
  private playerSettings: PlayerSettings = loadPlayerSettings();
  private doubleTapSprint: DoubleTapState = { lastTapMs: 0, active: false };
  private quickZooming = false;
  private hitMarkerTimer = 0;
  private hitMarkerCrit = false;
  private targetMobInfo: TargetMobInfo | null = null;
  private lastHitMobId: number | null = null;
  private lastHitMobTimer = 0;
  private regenTimer = 0;
  private hungerDrainDist = 0;
  private footstepDist = 0;
  private swimStrokeDist = 0;
  private wasOnGround = true;
  private wasInWater = false;
  private airPeakY = 0;
  private toastMessage: string | null = null;
  private toastTimer = 0;
  private pendingFirstFrameToast: string | null = null;
  private firstPlayFrameRendered = false;
  private titleOrbitAngle = 0.25;

  // Mining state
  private currentTarget: VoxelHit | null = null;
  private miningBlockKey: string | null = null;
  private miningElapsed = 0;
  private miningDuration = 1;
  private mineTickAccum = 0;

  // Input state
  private readonly keys = new Set<string>();
  private jumpJustPressed = false;
  private lastSpaceTapTime = 0;
  private leftMouseDown = false;
  private rightMouseHeld = false;
  private rightMouseJustPressed = false;
  private pointerLocked = false;
  private programmaticPointerUnlock = false;
  private inputBindings!: InputBindingSystem;

  // Virtual touch controls state (mobile / tablet)
  private touchMode = false;
  private virtualForward = 0;
  private virtualStrafe = 0;
  private virtualJumpHeld = false;
  private virtualSprint = false;
  private virtualSneak = false;
  private virtualMining = false;

  // Loop lifecycle
  private frameId = 0;
  private disposed = false;
  private lastFrameTime = performance.now();
  private hudSyncAccum = 0;
  private resizeObserver: ResizeObserver;

  constructor(container: HTMLElement, onHudUpdate: (snapshot: HudSnapshot) => void, initialSeed = 'MINECRAFT-42') {
    super();
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    const gpuCaps = detectGpuCapabilities();
    this.isSoftwareGl = gpuCaps.isSoftwareGl;
    this.gpuMaxTextureSize = gpuCaps.maxTextureSize;
    this.backendInfo = resolveRenderBackendInfo({
      isWebGPUBackend: false,
      isSoftware: this.isSoftwareGl,
    });

    // Primary WebGPURenderer with automatic WebGL2 fallback when WebGPU is unavailable
    this.renderer = new THREE.WebGPURenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 1.35));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();

    const aspect = (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight);
    // 760m far plane accommodates full 32-chunk (512m) Distant Horizons terrain + 620m sky dome!
    this.camera = new THREE.PerspectiveCamera(72, aspect, 0.08, 760);
    this.scene.add(this.camera);

    // Sky & lighting
    this.sky = new SkySystem(this.scene, !this.isSoftwareGl);
    this.syncFogDistance();

    // Distant Horizons multi-ring LOD renderer (projects 32-chunk / 512m vistas in 2-6 draw calls!)
    this.distantHorizons = new DistantHorizonsSystem(this.scene, {
      uVibrantStrength: this.vibrantStrengthUniform,
      uSkyBounce: this.skyBounceUniform,
      uAerialScatter: this.aerialScatterUniform,
      uWaterReflection: this.waterReflectionUniform,
      uUnderwater: this.underwaterUniform,
      uWaterLevel: this.waterLevelUniform,
      uWaterTime: this.waterTimeUniform,
      uSunDir: this.sunDirUniform,
      uSkyZenithColor: this.skyZenithColorUniform,
      uSkyHorizonColor: this.skyHorizonColorUniform,
      uSunGlowColor: this.sunGlowColorUniform,
    });

    this.geoMarkers = new GeoPlaceMarkerSystem(this.scene);
    this.ultraModels = new UltraModelSystem(
      this.scene,
      (x, z) => this.overworldWorld.getSurfaceHeightAt(x, z),
      () => {
        if (this.mobs) this.mobs.syncVoxelModels();
        if (this.player) this.emitHud(true);
      },
    );
    this.ultraAssetPrefs = parseUltraAssetPrefs(
      typeof localStorage !== 'undefined' ? localStorage.getItem(ULTRA_ASSETS_PREFS_KEY) : null,
    );
    this.sound.setFlacEnabled(this.ultraAssetPrefs.enableFlacAudio);
    this.sound.setFlacStatusListener(() => {
      if (this.player) this.emitHud(true);
    });
    this.beaconSystem = new BeaconSystem(this.scene);
    this.tntSystem = new TntSystem(this.scene);
    this.projectileSystem = new ProjectileSystem(this.scene);
    this.vehicleSystem = new VehicleSystem(this.scene);

    // Procedural Faithful-32+ 512x512 pixel-art texture atlas + async 8192x8192 Poly Haven 8K PBR+POM upgrade
    const atlas = createBlockAtlasTextures(this.isSoftwareGl ? 2 : 16);
    this.atlasBundle = atlas;
    this.atlasColorTexture = atlas.colorTexture;
    this.atlasBumpTexture = atlas.bumpTexture;
    this.atlasNormalTexture = atlas.normalTexture;
    this.atlasRoughnessTexture = atlas.roughnessTexture;
    this.atlasMetalnessTexture = atlas.metalnessTexture;
    this.atlasEmissiveTexture = atlas.emissiveTexture;

    const terrainMats = createTerrainMaterials(atlas, {
      uWaterTime: this.waterTimeUniform,
      uSwayEnabled: this.swayEnabledUniform,
      uCausticsIntensity: this.causticsIntensityUniform,
      uWaterLevel: this.waterLevelUniform,
      uUnderwater: this.underwaterUniform,
      uShaderPack: this.shaderPackUniform,
      uVibrantStrength: this.vibrantStrengthUniform,
      uV2Strength: this.v2StrengthUniform,
      uPomDepth: this.pomDepthUniform,
      uSkyBounce: this.skyBounceUniform,
      uAerialScatter: this.aerialScatterUniform,
      uPixelSpecular: this.pixelSpecularUniform,
      uWaterReflection: this.waterReflectionUniform,
      uSkyZenithColor: this.skyZenithColorUniform,
      uSkyHorizonColor: this.skyHorizonColorUniform,
      uSunGlowColor: this.sunGlowColorUniform,
      uWetness: this.wetnessUniform,
      uSunDir: this.sunDirUniform,
    });
    this.opaqueMaterial = terrainMats.opaqueMaterial;
    this.cutoutMaterial = terrainMats.cutoutMaterial;
    this.waterMaterial = terrainMats.waterMaterial;
    const baseTerrainMats = createBaseTerrainMaterials(atlas);
    this.baseOpaqueMaterial = baseTerrainMats.opaqueMaterial;
    this.baseCutoutMaterial = baseTerrainMats.cutoutMaterial;
    this.baseWaterMaterial = baseTerrainMats.waterMaterial;
    this.shaderMode = resolveInitialShaderMode(this.isSoftwareGl);
    this.shaderPackEnabled = this.shaderMode !== 'off';
    this.usingBaseTerrainMaterials = this.isSoftwareGl || this.shaderMode === 'off';
    this.dropSystem = new DropSystem({
      scene: this.scene,
      dropShadowGeo: terrainMats.dropShadowGeo,
      dropShadowMat: terrainMats.dropShadowMat,
      dropBlockOpaqueMat: terrainMats.dropBlockOpaqueMat,
      dropBlockCutoutMat: terrainMats.dropBlockCutoutMat,
      getHeldItemTexture: (id) => this.getHeldItemTexture(id),
    });

    // Block highlight wireframe
    const boxEdges = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.006, 1.006, 1.006));
    this.highlightBox = new THREE.LineSegments(
      boxEdges,
      new THREE.LineBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.75 }),
    );
    this.highlightBox.visible = false;
    this.scene.add(this.highlightBox);

    // Mining crack overlay mesh
    this.crackTextures = createCrackTextures();
    this.crackMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.008, 1.008, 1.008),
      new THREE.MeshBasicMaterial({
        map: this.crackTextures[0],
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    );
    this.crackMesh.visible = false;
    this.scene.add(this.crackMesh);

    // First-person held hand / block / item viewmodel attached to camera
    this.handMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.52, 0.18),
      new THREE.MeshStandardMaterial({ color: 0xd6a57c, roughness: 0.78 }),
    );
    this.handMesh.position.set(0.36, -0.34, -0.52);
    this.handMesh.rotation.set(0.45, -0.35, 0.18);
    this.viewmodelGroup.add(this.handMesh);

    this.heldBlockMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.27, 0.27, 0.27),
      new THREE.MeshStandardMaterial({
        map: atlas.colorTexture,
        normalMap: atlas.normalTexture,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughnessMap: atlas.roughnessTexture,
        metalnessMap: atlas.metalnessTexture,
        emissive: new THREE.Color(0xffffff),
        emissiveMap: atlas.emissiveTexture,
        emissiveIntensity: 1.05,
        roughness: 1.0,
        metalness: 1.0,
      }),
    );
    this.heldBlockMesh.position.set(0.38, -0.28, -0.52);
    this.heldBlockMesh.rotation.set(0.22, 0.68, 0.06);
    this.heldBlockMesh.visible = false;
    this.viewmodelGroup.add(this.heldBlockMesh);

    // Crisp pixel-art first-person held tool / item (clean DoubleSide plane with zero top-edge UV bleed)
    this.heldToolMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.38, 0.38),
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        transparent: true,
        alphaTest: 0.45,
        side: THREE.DoubleSide,
        roughness: 0.5,
        metalness: 0.12,
      }),
    );
    this.heldToolMesh.position.set(0.38, -0.25, -0.5);
    this.heldToolMesh.rotation.set(0.08, -0.52, -0.1);
    this.heldToolMesh.visible = false;
    this.viewmodelGroup.add(this.heldToolMesh);

    // Left-hand Offhand item viewmodel (Shield / Torch / Lantern / Spyglass / Tools)
    this.offhandMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.32, 0.32),
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        transparent: true,
        alphaTest: 0.45,
        side: THREE.DoubleSide,
        roughness: 0.5,
        metalness: 0.14,
      }),
    );
    this.offhandMesh.position.set(-0.37, -0.28, -0.52);
    this.offhandMesh.rotation.set(0.08, 0.48, 0.1);
    this.offhandMesh.visible = false;
    this.viewmodelGroup.add(this.offhandMesh);

    this.viewmodelGroup.visible = false;
    this.camera.add(this.viewmodelGroup);

    // Dual-layer atlas-textured debris + dust puff particle system
    this.particleSystem = new VoxelParticleSystem(this.scene, atlas.colorTexture, 240, 128);

    // Dynamic rain & snow visual weather particle system
    this.weatherSystem = new WeatherSystem(this.scene, 900, 140);

    // BSL / Complementary Shaderpack HDR Post-Processing (Bloom + Volumetric God Rays + Underwater Shafts)
    // and single draw-call Living Biome Atmosphere Particles (Fireflies, Nether Embers, Sun Motes, End Spores)
    this.postPipeline = new ShaderPostPipeline(
      this.renderer,
      this.scene,
      this.camera,
      container.clientWidth || window.innerWidth,
      container.clientHeight || window.innerHeight,
      this.isSoftwareGl,
    );
    this.atmosphereParticles = new BiomeAtmosphereSystem(this.scene);

    // Articulated third-person Steve avatar & warm torch/glowstone point light
    this.avatar = createPlayerAvatarRig();
    this.avatar.updateArmor(this.armor);
    this.avatar.updateOffhand(null);
    this.scene.add(this.avatar.group);

    this.torchLight = new THREE.PointLight(0xffb454, 0, 15, 1.5);
    this.torchLight.castShadow = false;
    this.scene.add(this.torchLight);

    // Initialize Overworld, Nether & The End worlds + Ender Dragon boss renderer
    this.overworldWorld = new VoxelWorld(initialSeed, 'overworld');
    this.netherWorld = new VoxelWorld(`${initialSeed}-NETHER`, 'nether');
    this.endWorld = new VoxelWorld(`${initialSeed}-END`, 'end');
    this.endDragon = createInitialEndDragonState(END_ISLAND_BASE_Y);
    this.endBoss = new EndBossRenderer(this.scene);
    this.world = this.overworldWorld;
    this.world.setActiveRustWorld(true);
    onRustCanaryReady(() => {
      this.world.syncAllChunksToRust();
    });
    this.dimension = 'overworld';
    const spawn = this.world.findSafeSpawn();
    this.player = createInitialPlayerState(spawn.x, spawn.y, spawn.z, spawn.yaw);
    this.mobs = new MobManager(this.scene);
    this.mobs.setVoxelProvider(this.ultraModels);
    this.companion = new MineAiCompanionSystem({
      scene: this.scene,
      getPlayerPosition: () => this._companionPlayerScratch.set(this.player.x, this.player.y, this.player.z),
      getBlock: (x, y, z) => this.world.getBlock(x, y, z),
      getGroundY: (x, z, hintY) => {
        const bx = Math.floor(x);
        const bz = Math.floor(z);
        const base = Math.floor(hintY);
        for (let dy = 3; dy >= -5; dy--) {
          const y = base + dy;
          if (y < 1) break;
          if (
            isBlockSolid(this.world.getBlock(bx, y - 1, bz)) &&
            !isBlockSolid(this.world.getBlock(bx, y, bz)) &&
            !isBlockSolid(this.world.getBlock(bx, y + 1, bz))
          ) {
            return y;
          }
        }
        return this.world.getSurfaceHeightAt(x, z) + 1;
      },
    });
    this.waypoints = loadWaypoints();

    // MultiplayerClient is lazily loaded on first connectMultiplayer() so Firebase SDK stays out of initial boot bundle

    // Apply initial graphics preset (low = 4 pure chunks on software GL, high = 12 pure chunks on GPU)
    // and ensure software WebGL2 (SwiftShader) starts in guaranteed-compilable base shader mode
    this.applyGraphicsQuality(this.isSoftwareGl ? 'low' : 'high', false);
    this.setShaderMode(resolveInitialShaderMode(this.isSoftwareGl), false);
    this.syncFogDistance();

    // Spawn initial passive mobs; starter chunks + Rust WASM + 8K PBR + 26 GLBs finish during startup preload screen
    this.mobs.spawnInitialPassiveMobs(this.world, spawn.x, spawn.z);

    this.bindEvents();
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    this.syncDocumentState();
    this.registerPerfHook();
    this.emitHud(true);
    void this.initRendererAsync();
    this.tick();
  }

  protected async initRendererAsync(): Promise<void> {
    return initRendererAsyncImpl_1_1.apply(this, arguments as any);
  }

  protected updatePreloadProgress(percent: number, stage: string, detail: string, ready = false): void {
    if (this.disposed) return;
    this.preloadProgress = {
      ready,
      percent: Math.max(0, Math.min(100, Math.round(percent))),
      stage,
      detail,
    };
    this.emitHud(true);
  }

  protected yieldPreloadFrame(): Promise<void> {
    return new Promise((resolve) => {
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => resolve());
      } else {
        setTimeout(resolve, 0);
      }
    });
  }

  /**
   * Loads Rust WASM, 8K PBR texture atlases, all 26 Blender GLB 3D models, and initial Rust voxel chunks
   * smoothly on the startup loading screen BEFORE showing the Title Screen or gameplay — preventing
   * procedural pop-in and eliminating mid-menu / mid-game freezes.
   */
  protected async preloadInitialResources(): Promise<void> {
    return preloadInitialResourcesImpl.call(this);
  }

  private readonly tick = () => {
    return tickImpl.call(this);
  };

  protected step(dt: number): void {
    return stepImpl_8_1.apply(this, arguments as any);
  }

  protected updateShaderPackAndAtmosphere(
    dt: number,
    anchorX: number,
    anchorY: number,
    anchorZ: number,
    biome: BiomeType,
    underwater: boolean,
  ): void {
    return updateShaderPackAndAtmosphereImpl_9_1.apply(this, arguments as any);
  }

  protected emitHud(immediate: boolean): void {
    return emitHudImpl_9_1.apply(this, arguments as any);
  }

  spawnMineAiCompanion(): void {
    this.companion.spawnNearPlayer();
  }

  dismissMineAiCompanion(): void {
    this.companion.dismiss();
  }

  setMineAiCompanionMode(mode: CompanionMode): void {
    this.companion.setMode(mode);
  }

  getMineAiCompanionStatus(): { spawned: boolean; mode: CompanionMode; position: { x: number; y: number; z: number } } {
    return {
      spawned: this.companion.isSpawned(),
      mode: this.companion.getMode(),
      position: this.companion.getPosition(),
    };
  }

  dispose(): void {
    return disposeImpl_9_1.apply(this, arguments as any);
  }
}
