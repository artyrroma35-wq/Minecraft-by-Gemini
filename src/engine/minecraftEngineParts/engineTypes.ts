import { type ColorGradeId } from '../../game/neoRemaster';
import { type ActiveBossHud } from '../mobs';
import { type TargetMobInfo } from '../../game/gameplayPolish';
import { type RaidState } from '../../game/expansions';
import { type ChatMessage } from '../../game/multiplayerProtocol';
import { hasSavedWorld } from '../systems/savePersistence';
import * as THREE from 'three/webgpu';
import { ActiveStatusEffect } from '../../game/enchanting';
import { AdvancementDef, AdvancementId } from '../../game/advancements';
import { ArmorLoadout } from '../../game/armor';
import { AudioSettings } from '../../game/audioMixer';
import { BeaconEffectId } from '../../game/beacon';
import { BlockId } from '../../game/blocks';
import { DimensionId, GraphicsQuality } from '../../game/dimensions';
import { InventorySlot } from '../../game/crafting';
import { PickupFeedItem } from '../../game/mobLoot';
import { WeatherType } from '../sky';
import { WorldWaypoint } from '../../game/expansions';
import { type BiomeType } from '../../game/world';
import { type BrewingStandState } from '../../game/brewing';
import { type DifficultyId } from '../../game/difficulty';
import { type GameRulesState } from '../../game/gamerules';
import { type GeoExplorerLocationInfo } from '../../components/GeoExplorerModal';
import { type MinimapData } from '../systems/mapSampler';
import { type PersistedWorldStats } from '../../game/worldStats';
import { type PlayerSettings } from '../../game/playerSettings';
import { type QuestJournalState } from '../../game/quests';
import { type RenderBackendKind } from '../../game/renderPerf';
import { type SavedWorldData } from '../systems/savePersistence';
import { type ShaderMode } from '../../game/shaderPack';
import { type UltraAssetStatus } from '../../game/ultraAssets';
import { type WorldPresetId } from '../../game/worldPresets';
export type GameMode = 'survival' | 'creative';
export type AppState =
  | 'title'
  | 'playing'
  | 'inventory'
  | 'furnace'
  | 'chest'
  | 'enchant'
  | 'trade'
  | 'anvil'
  | 'beacon'
  | 'smithing'
  | 'brewing'
  | 'quests'
  | 'worldmap'
  | 'advancements'
  | 'multiplayer'
  | 'gdrive'
  | 'gsheets'
  | 'gmail'
  | 'gmaps'
  | 'workspace'
  | 'paused'
  | 'gameover';
export type CameraView = 'first' | 'third';

export interface HudSnapshot {
  appState: AppState;
  mode: GameMode;
  difficulty: DifficultyId;
  worldPreset: WorldPresetId;
  dimension: DimensionId;
  graphicsQuality: GraphicsQuality;
  shaderPackEnabled: boolean;
  shaderMode: ShaderMode;
  colorGrade: ColorGradeId;
  handheldLightLabel: string;
  comboStreak: number;
  comboBestStreak: number;
  comboLastCrit: boolean;
  structuresBuilt: number;
  biomesVisitedCount: number;
  biomeBannerRu: string | null;
  seed: string;
  hp: number;
  maxHp: number;
  hunger: number;
  maxHunger: number;
  oxygen: number;
  maxOxygen: number;
  armor: ArmorLoadout;
  armorDefense: number;
  maxArmorDefense: number;
  armorToughness: number;
  maxArmorToughness: number;
  xpLevel: number;
  xpProgress: number;
  selectedSlot: number;
  inventory: InventorySlot[];
  offhandSlot: InventorySlot;
  x: number;
  y: number;
  z: number;
  facing: 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW';
  headingDeg: number;
  biome: BiomeType;
  timeLabel: 'Dawn' | 'Day' | 'Sunset' | 'Night';
  timeOfDay: number;
  weather: WeatherType;
  cameraView: CameraView;
  dayCount: number;
  flying: boolean;
  gliding: boolean;
  underwater: boolean;
  inLava: boolean;
  blockingWithShield: boolean;
  ridingBoat: boolean;
  ridingHorse: boolean;
  ridingMinecart: boolean;
  horseJumpCharge: number;
  spyglassZooming: boolean;
  quickZooming: boolean;
  nowPlayingDisc: string | null;
  activeBeacon: {
    x: number;
    y: number;
    z: number;
    tier: number;
    skyClear: boolean;
    effect: BeaconEffectId | null;
  } | null;
  beaconEffect: BeaconEffectId | null;
  bowCharge: number;
  attackCharge: number;
  portalOverlay: number;
  activeBoss: ActiveBossHud | null;
  targetMob: TargetMobInfo | null;
  hitMarker: number;
  hitMarkerCrit: boolean;
  statusEffects: ActiveStatusEffect[];
  activeChestSlots: InventorySlot[] | null;
  activeEnchantBookshelves: number;
  damageFlash: number;
  pointerLocked: boolean;
  targetBlockId: BlockId | null;
  targetBlockName: string | null;
  targetBlockPos: { x: number; y: number; z: number } | null;
  targetInteractionHint: string | null;
  arrowCount: number;
  miningProgress: number;
  blocksMined: number;
  blocksPlaced: number;
  mobsDefeated: number;
  gameRules: GameRulesState;
  stats: PersistedWorldStats;
  lastDeathPos: { x: number; y: number; z: number; dimension: DimensionId } | null;
  undoDepth: number;
  usingCraftingTable: boolean;
  hasCustomSpawn: boolean;
  muted: boolean;
  audioSettings: AudioSettings;
  sound2Enabled: boolean;
  acousticZoneLabel: string;
  audioQualityLabel: string;
  playerSettings: PlayerSettings;
  renderDistance: number;
  toastMessage: string | null;
  advancementBanner: AdvancementDef | null;
  advancementsUnlocked: number;
  advancementsTotal: number;
  unlockedAdvancementIds: AdvancementId[];
  pickupFeed: PickupFeedItem[];
  hotbarPulseTokens: number[];
  backpackPulseToken: number;
  raid: RaidState;
  totemFlash: number;
  darknessPulse: number;
  conduitActive: boolean;
  heroOfVillage: boolean;
  chatOpen: boolean;
  chatMessages: ChatMessage[];
  waypoints: WorldWaypoint[];
  fps: number;
  frameTimeMs: number;
  renderBackend: RenderBackendKind;
  renderBackendLabel: string;
  isSoftwareRenderer: boolean;
  ultraAssets: UltraAssetStatus;
  preloadProgress: PreloadProgress;
  geoLocation: (GeoExplorerLocationInfo & {
    realElevationM: number;
    minElevationM: number;
    maxElevationM: number;
    hasRoute: boolean;
    conditionText: string | null;
  }) | null;
  activeBrewingStand: BrewingStandState | null;
  questState: QuestJournalState;
  nearestDungeon: { id: string; nameRu: string; x: number; y: number; z: number; distance: number } | null;
  discoveredDungeonsCount: number;
  multiplayer: {
    connected: boolean;
    roomId: string;
    roomSeed: string;
    playerName: string;
    errorMessage: string | null;
    players: Array<{ id: string; name: string; color: string; dimension: DimensionId; x: number; y: number; z: number }>;
  };
}

export interface PreloadProgress {
  ready: boolean;
  percent: number;
  stage: string;
  detail: string;
}

export { hasSavedWorld, type MinimapData, type SavedWorldData };

export interface RenderedChunk {
  cx: number;
  cz: number;
  opaqueMesh?: THREE.Mesh;
  cutoutMesh?: THREE.Mesh;
  waterMesh?: THREE.Mesh;
}

// Reusable scratch math objects (zero GC in render loop)
export const _camDir = new THREE.Vector3();
export const _eyeOriginScratch = new THREE.Vector3();
export const _sunDirScratch = new THREE.Vector3();
export const _sunProjScratch = new THREE.Vector3();

export function detectGpuCapabilities(): { isSoftwareGl: boolean; maxTextureSize: number } {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return { isSoftwareGl: true, maxTextureSize: 4096 };
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    const maxTex = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 4096;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return {
      isSoftwareGl: /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu),
      maxTextureSize: maxTex,
    };
  } catch {
    return { isSoftwareGl: true, maxTextureSize: 4096 };
  }
}

