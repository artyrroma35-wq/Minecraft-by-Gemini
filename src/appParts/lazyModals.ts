import { lazy } from 'react';
import { DEFAULT_PLAYER_SETTINGS, type PlayerSettings } from '../game/playerSettings';
import {
  GameMode,
  hasSavedWorld,
  HudSnapshot,
  MinecraftEngine,
  type SavedWorldData,
} from '../engine/MinecraftEngine';
import { WeatherType } from '../engine/sky';
import { TOTAL_ADVANCEMENTS } from '../game/advancements';
import type { GeoWorldProfile } from '../game/geoWorld';
import {
  ArmorLoadout,
  createEmptyArmorLoadout,
  MAX_ARMOR_DEFENSE,
  MAX_ARMOR_TOUGHNESS,
} from '../game/armor';
import { AudioChannel, DEFAULT_AUDIO_SETTINGS } from '../game/audioMixer';
import { BeaconEffectId } from '../game/beacon';
import { BlockId, ITEMS } from '../game/blocks';
import { createStarterInventory, InventorySlot, SmeltRecipe } from '../game/crafting';
import { GraphicsQuality } from '../game/dimensions';
import { type ColorGradeId, parseColorGradeToken } from '../game/neoRemaster';
import type { ShaderMode } from '../game/shaderPack';
import { EnchantOption } from '../game/enchanting';
import { createRaidState } from '../game/expansions';
import { formatScreenshotFilename } from '../game/debugHud';
import {
  BLOCK_INSPECTOR_PREF_STORAGE_KEY,
  parseBlockInspectorPref,
  serializeBlockInspectorPref,
} from '../game/blockInspector';
import type { DifficultyId } from '../game/difficulty';
import {
  COORDS_PREF_STORAGE_KEY,
  parseCoordsVisiblePref,
  serializeCoordsVisiblePref,
} from '../game/hudPrefs';
import type { User } from 'firebase/auth';
import { sanitizeCloudRoomCode } from '../services/cloudSanitizers';
import type { GoogleServiceId } from '../services/googleServiceScopes';
import { DimensionId } from '../game/world';
import type { CommandPaletteAction } from '../game/commandPalette';
import { parseWorldPresetToken, type WorldPresetId } from '../game/worldPresets';
import { createDefaultGameRules, type GameRuleId } from '../game/gamerules';
import { TradeOffer } from '../game/trading';
import type { TrackedWaypointTarget } from '../game/waypointNav';
import { createDefaultPersistedStats } from '../game/worldStats';
import {
  persistCloudWaypoint,
  persistCloudWorldSnapshot,
  syncCloudProfile,
} from '../services/cloudSavesApi';
import {
  evaluateGeminiDecision,
  type DecisionHistoryEntry,
  type DecisionMode,
  type DirectorActionRecommendation,
  type RustWorldTelemetry,
} from '../services/geminiDecisions';
import { createDynamicContract, createInitialQuestState, STORY_QUESTS } from '../game/quests';
import type { MineAiProactiveSignal } from '../game/mineAi';
import { mineAiRuntime } from '../services/mineAiEngine';
import { useModalHotkeys } from '../hooks/useModalHotkeys';
import type { BrewingAction } from '../components/BrewingModal';


export const AdvancementsModal = lazy(() =>
  import('../components/AdvancementsModal').then((m) => ({ default: m.AdvancementsModal })),
);
export const AnvilModal = lazy(() => import('../components/AnvilModal').then((m) => ({ default: m.AnvilModal })));
export const BeaconModal = lazy(() => import('../components/BeaconModal').then((m) => ({ default: m.BeaconModal })));
export const BrewingModal = lazy(() => import('../components/BrewingModal').then((m) => ({ default: m.BrewingModal })));
export const ChatConsole = lazy(() => import('../components/ChatConsole').then((m) => ({ default: m.ChatConsole })));
export const ChestModal = lazy(() => import('../components/ChestModal').then((m) => ({ default: m.ChestModal })));
export const CommandPaletteModal = lazy(() =>
  import('../components/CommandPaletteModal').then((m) => ({ default: m.CommandPaletteModal })),
);
export const ControlsModal = lazy(() =>
  import('../components/ControlsModal').then((m) => ({ default: m.ControlsModal })),
);
export const DebugOverlay = lazy(() =>
  import('../components/DebugOverlay').then((m) => ({ default: m.DebugOverlay })),
);
export const EnchantModal = lazy(() => import('../components/EnchantModal').then((m) => ({ default: m.EnchantModal })));
export const FurnaceModal = lazy(() => import('../components/FurnaceModal').then((m) => ({ default: m.FurnaceModal })));
export const GameOverModal = lazy(() => import('../components/GameOverModal').then((m) => ({ default: m.GameOverModal })));
export const GeoExplorerModal = lazy(() =>
  import('../components/GeoExplorerModal').then((m) => ({ default: m.GeoExplorerModal })),
);
export const GmailModal = lazy(() => import('../components/GmailModal').then((m) => ({ default: m.GmailModal })));
export const GoogleDriveModal = lazy(() =>
  import('../components/GoogleDriveModal').then((m) => ({ default: m.GoogleDriveModal })),
);
export const GoogleMapsModal = lazy(() =>
  import('../components/GoogleMapsModal').then((m) => ({ default: m.GoogleMapsModal })),
);
export const GoogleSheetsModal = lazy(() =>
  import('../components/GoogleSheetsModal').then((m) => ({ default: m.GoogleSheetsModal })),
);
export const GoogleWorkspaceModal = lazy(() =>
  import('../components/GoogleWorkspaceModal').then((m) => ({ default: m.GoogleWorkspaceModal })),
);
export const InventoryModal = lazy(() =>
  import('../components/InventoryModal').then((m) => ({ default: m.InventoryModal })),
);
export const MobileControls = lazy(() =>
  import('../components/MobileControls').then((m) => ({ default: m.MobileControls })),
);
export const MultiplayerModal = lazy(() =>
  import('../components/MultiplayerModal').then((m) => ({ default: m.MultiplayerModal })),
);
export const NeoJournalModal = lazy(() =>
  import('../components/NeoJournalModal').then((m) => ({ default: m.NeoJournalModal })),
);
export const PauseModal = lazy(() => import('../components/PauseModal').then((m) => ({ default: m.PauseModal })));
export const PhotoModeOverlay = lazy(() =>
  import('../components/PhotoModeOverlay').then((m) => ({ default: m.PhotoModeOverlay })),
);
export const QuestJournalModal = lazy(() =>
  import('../components/QuestJournalModal').then((m) => ({ default: m.QuestJournalModal })),
);
export const RustCanaryModal = lazy(() =>
  import('../components/RustCanaryModal').then((m) => ({ default: m.RustCanaryModal })),
);
export const GeminiDecisionsModal = lazy(() =>
  import('../components/GeminiDecisionsModal').then((m) => ({ default: m.GeminiDecisionsModal })),
);
export const MineAiModal = lazy(() =>
  import('../components/MineAiModal').then((m) => ({ default: m.MineAiModal })),
);
export const SmithingModal = lazy(() =>
  import('../components/SmithingModal').then((m) => ({ default: m.SmithingModal })),
);
export const TradeModal = lazy(() => import('../components/TradeModal').then((m) => ({ default: m.TradeModal })));
export const WorldMapModal = lazy(() =>
  import('../components/WorldMapModal').then((m) => ({ default: m.WorldMapModal })),
);
export const WorldsModal = lazy(() =>
  import('../components/WorldsModal').then((m) => ({ default: m.WorldsModal })),
);

export function detectMobileDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const narrow = window.innerWidth <= 900;
  return coarse || narrow;
}

export const INITIAL_HUD: HudSnapshot = {
  appState: 'title',
  mode: 'survival',
  difficulty: 'normal',
  worldPreset: 'default',
  dimension: 'overworld',
  graphicsQuality: 'high',
  shaderPackEnabled: true,
  shaderMode: 'neo',
  colorGrade: 'neo',
  handheldLightLabel: '',
  comboStreak: 0,
  comboBestStreak: 0,
  comboLastCrit: false,
  structuresBuilt: 0,
  biomesVisitedCount: 1,
  biomeBannerRu: null,
  seed: 'MINECRAFT-42',
  hp: 20,
  maxHp: 20,
  hunger: 20,
  maxHunger: 20,
  oxygen: 10,
  maxOxygen: 10,
  armor: createEmptyArmorLoadout(),
  armorDefense: 0,
  maxArmorDefense: MAX_ARMOR_DEFENSE,
  armorToughness: 0,
  maxArmorToughness: MAX_ARMOR_TOUGHNESS,
  xpLevel: 0,
  xpProgress: 0,
  selectedSlot: 0,
  inventory: createStarterInventory(false),
  offhandSlot: null,
  x: 0,
  y: 26,
  z: 0,
  facing: 'N',
  headingDeg: 0,
  biome: 'Plains',
  timeLabel: 'Day',
  timeOfDay: 0.22,
  weather: 'clear',
  cameraView: 'first',
  dayCount: 1,
  flying: false,
  gliding: false,
  underwater: false,
  inLava: false,
  blockingWithShield: false,
  ridingBoat: false,
  ridingHorse: false,
  ridingMinecart: false,
  horseJumpCharge: 0,
  spyglassZooming: false,
  quickZooming: false,
  nowPlayingDisc: null,
  activeBeacon: null,
  beaconEffect: null,
  bowCharge: 0,
  attackCharge: 1,
  portalOverlay: 0,
  activeBoss: null,
  targetMob: null,
  hitMarker: 0,
  hitMarkerCrit: false,
  statusEffects: [],
  activeChestSlots: null,
  activeEnchantBookshelves: 0,
  damageFlash: 0,
  pointerLocked: false,
  targetBlockId: null,
  targetBlockName: null,
  targetBlockPos: null,
  targetInteractionHint: null,
  arrowCount: 0,
  miningProgress: 0,
  blocksMined: 0,
  blocksPlaced: 0,
  mobsDefeated: 0,
  gameRules: createDefaultGameRules(),
  stats: createDefaultPersistedStats(),
  lastDeathPos: null,
  undoDepth: 0,
  usingCraftingTable: false,
  hasCustomSpawn: false,
  muted: false,
  audioSettings: { ...DEFAULT_AUDIO_SETTINGS },
  sound2Enabled: true,
  acousticZoneLabel: 'Открытый воздух',
  audioQualityLabel: '24-bit / 192 кГц · 7.1 HRTF',
  playerSettings: { ...DEFAULT_PLAYER_SETTINGS },
  renderDistance: 3,
  toastMessage: null,
  advancementBanner: null,
  advancementsUnlocked: 0,
  advancementsTotal: TOTAL_ADVANCEMENTS,
  unlockedAdvancementIds: [],
  pickupFeed: [],
  hotbarPulseTokens: [0, 0, 0, 0, 0, 0, 0, 0, 0],
  backpackPulseToken: 0,
  raid: createRaidState(),
  totemFlash: 0,
  darknessPulse: 0,
  conduitActive: false,
  heroOfVillage: false,
  chatOpen: false,
  chatMessages: [],
  waypoints: [],
  fps: 0,
  frameTimeMs: 0,
  renderBackend: 'WebGL2',
  renderBackendLabel: 'WebGL2 (Fallback)',
  isSoftwareRenderer: false,
  ultraAssets: {
    texturesPbrEnabled: true,
    texturesPbrReady: false,
    texturesPbrResolution: '16384×16384 (16K)',
    texturesPbrTier: '16K',
    ktx2BasisReady: false,
    ktx2Formats: [],
    modelsEnabled: true,
    modelsLoaded: 0,
    modelsTotal: 26,
    modelsTriangles: 0,
    flacEnabled: true,
    flacLoaded: 0,
    flacTotal: 44,
  },
  preloadProgress: {
    ready: false,
    percent: 4,
    stage: 'Инициализация движка',
    detail: '16K PBR · 26 GLB · Rust V1.5 Stable',
  },
  activeBrewingStand: null,
  questState: createInitialQuestState(),
  nearestDungeon: null,
  discoveredDungeonsCount: 0,
  geoLocation: null,
  multiplayer: {
    connected: false,
    roomId: 'SURVIVAL-1',
    roomSeed: 'MINECRAFT-42',
    playerName: 'Стив',
    errorMessage: null,
    players: [],
  },
};

