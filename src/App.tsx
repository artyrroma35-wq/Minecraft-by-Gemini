/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import { TitleScreen } from './components/TitleScreen';

import { DEFAULT_PLAYER_SETTINGS, type PlayerSettings } from './game/playerSettings';
import {
  GameMode,
  hasSavedWorld,
  HudSnapshot,
  MinecraftEngine,
  type SavedWorldData,
} from './engine/MinecraftEngine';
import { WeatherType } from './engine/sky';
import { TOTAL_ADVANCEMENTS } from './game/advancements';
import type { GeoWorldProfile } from './game/geoWorld';
import {
  ArmorLoadout,
  createEmptyArmorLoadout,
  MAX_ARMOR_DEFENSE,
  MAX_ARMOR_TOUGHNESS,
} from './game/armor';
import { AudioChannel, DEFAULT_AUDIO_SETTINGS } from './game/audioMixer';
import { BeaconEffectId } from './game/beacon';
import { BlockId, ITEMS } from './game/blocks';
import { createStarterInventory, InventorySlot, SmeltRecipe } from './game/crafting';
import { GraphicsQuality } from './game/dimensions';
import { type ColorGradeId, parseColorGradeToken } from './game/neoRemaster';
import type { ShaderMode } from './game/shaderPack';
import { EnchantOption } from './game/enchanting';
import { createRaidState } from './game/expansions';
import { formatScreenshotFilename } from './game/debugHud';
import {
  BLOCK_INSPECTOR_PREF_STORAGE_KEY,
  parseBlockInspectorPref,
  serializeBlockInspectorPref,
} from './game/blockInspector';
import type { DifficultyId } from './game/difficulty';
import {
  COORDS_PREF_STORAGE_KEY,
  parseCoordsVisiblePref,
  serializeCoordsVisiblePref,
} from './game/hudPrefs';
import type { User } from 'firebase/auth';
import { sanitizeCloudRoomCode } from './services/cloudSanitizers';
import type { GoogleServiceId } from './services/googleServiceScopes';
import { DimensionId } from './game/world';
import type { CommandPaletteAction } from './game/commandPalette';
import { parseWorldPresetToken, type WorldPresetId } from './game/worldPresets';
import { createDefaultGameRules, type GameRuleId } from './game/gamerules';
import { TradeOffer } from './game/trading';
import type { TrackedWaypointTarget } from './game/waypointNav';
import { createDefaultPersistedStats } from './game/worldStats';
import {
  persistCloudWaypoint,
  persistCloudWorldSnapshot,
  syncCloudProfile,
} from './services/cloudSavesApi';
import {
  evaluateGeminiDecision,
  type DecisionHistoryEntry,
  type DecisionMode,
  type DirectorActionRecommendation,
  type RustWorldTelemetry,
} from './services/geminiDecisions';
import { createDynamicContract, createInitialQuestState, STORY_QUESTS } from './game/quests';
import type { MineAiProactiveSignal } from './game/mineAi';
import type { CompanionMode, MineAiPlanStep } from './game/mineAiCompanion';
import { mineAiRuntime } from './services/mineAiEngine';
import { useModalHotkeys } from './hooks/useModalHotkeys';
import type { BrewingAction } from './components/BrewingModal';

import { detectMobileDevice, INITIAL_HUD } from './appParts/lazyModals';
import { useAppGameHandlers } from './appParts/useAppGameHandlers';
import { AppOverlays } from './appParts/AppOverlays';

export default function App() {
  return <MinecraftGameApp />;
}

function MinecraftGameApp() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<MinecraftEngine | null>(null);
  const manualTouchPrefRef = useRef<boolean>(false);
  const manualMinimapPrefRef = useRef<boolean>(false);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const hudRef = useRef<HudSnapshot>(INITIAL_HUD);
  hudRef.current = hud;
  const [authUser, setAuthUser] = useState<User | null>(null);
  const authUserRef = useRef<User | null>(null);
  authUserRef.current = authUser;
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [serviceTokens, setServiceTokens] = useState<Partial<Record<GoogleServiceId, string>>>({});
  const [gmailInitialRecipient, setGmailInitialRecipient] = useState<string | undefined>(undefined);
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState<boolean>(false);
  const pendingInviteRoomRef = useRef<string | null>(null);
  const [saveExists, setSaveExists] = useState<boolean>(() => hasSavedWorld());
  const [touchControlsEnabled, setTouchControlsEnabled] = useState<boolean>(() =>
    detectMobileDevice(),
  );
  const [minimapVisible, setMinimapVisible] = useState<boolean>(false);
  const [debugOverlayVisible, setDebugOverlayVisible] = useState<boolean>(false);
  const [cinematicHudHidden, setCinematicHudHidden] = useState<boolean>(false);
  const [screenshotFlash, setScreenshotFlash] = useState<boolean>(false);
  const [worldsOpen, setWorldsOpen] = useState<boolean>(false);
  const [rustCanaryOpen, setRustCanaryOpen] = useState<boolean>(false);
  const [mineAiOpen, setMineAiOpen] = useState<boolean>(false);
  const [mineAiBanner, setMineAiBanner] = useState<MineAiProactiveSignal | null>(
    () => mineAiRuntime.getSnapshot().activeBannerSignal,
  );
  const [geminiDecisionsOpen, setGeminiDecisionsOpen] = useState<boolean>(false);
  const [geminiDecisionsMode, setGeminiDecisionsMode] = useState<DecisionMode>('world_director');
  const [autoDirectorEnabled, setAutoDirectorEnabled] = useState<boolean>(false);
  const [chatShieldEnabled, setChatShieldEnabled] = useState<boolean>(false);
  const [decisionPulseActive, setDecisionPulseActive] = useState<boolean>(false);
  const [decisionHistory, setDecisionHistory] = useState<DecisionHistoryEntry[]>([]);
  const decisionPulseBusyRef = useRef<boolean>(false);
  const runLiveDecisionPulseRef = useRef<
    ((mode: DecisionMode, source: 'auto' | 'hotkey' | 'chat', autoExecute: boolean) => Promise<void>) | null
  >(null);
  const [controlsOpen, setControlsOpen] = useState<boolean>(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState<boolean>(false);
  const [neoJournalOpen, setNeoJournalOpen] = useState<boolean>(false);
  const [geoExplorerOpen, setGeoExplorerOpen] = useState<boolean>(false);
  const [photoModeOpen, setPhotoModeOpen] = useState<boolean>(false);
  const [photoFov, setPhotoFov] = useState<number>(72);
  const [generatingContract, setGeneratingContract] = useState<boolean>(false);
  const [trackedWaypoint, setTrackedWaypoint] = useState<TrackedWaypointTarget | null>(null);
  const [activeWorldId, setActiveWorldId] = useState<string | null>(null);
  const [activeWorldName, setActiveWorldName] = useState<string | null>(null);
  const [coordsVisible, setCoordsVisible] = useState<boolean>(() => {
    try {
      return parseCoordsVisiblePref(window.localStorage.getItem(COORDS_PREF_STORAGE_KEY), true);
    } catch {
      return true;
    }
  });
  const [blockInspectorVisible, setBlockInspectorVisible] = useState<boolean>(() => {
    try {
      return parseBlockInspectorPref(
        window.localStorage.getItem(BLOCK_INSPECTOR_PREF_STORAGE_KEY),
        false,
      );
    } catch {
      return false;
    }
  });

  const firebaseStartedRef = useRef<boolean>(false);
  const firebaseCleanupRef = useRef<(() => void) | null>(null);

  const ensureFirebaseAuth = useCallback(() => {
    if (firebaseStartedRef.current) return;
    firebaseStartedRef.current = true;
    let cancelled = false;
    void Promise.all([import('firebase/auth'), import('./firebase')])
      .then(([{ onAuthStateChanged }, { auth, subscribeServiceTokens }]) => {
        if (cancelled) return;
        const unsubAuth = onAuthStateChanged(auth, (user) => {
          setAuthUser(user);
          setAuthReady(true);
          if (user) {
            void syncCloudProfile(user);
          }
        });
        const unsubTokens = subscribeServiceTokens((tokens) => {
          setServiceTokens(tokens);
        });
        firebaseCleanupRef.current = () => {
          unsubAuth();
          unsubTokens();
        };
      })
      .catch(() => {
        if (!cancelled) setAuthReady(true);
      });
    firebaseCleanupRef.current = () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const unsub = mineAiRuntime.subscribe((snap) => {
      setMineAiBanner(snap.activeBannerSignal);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!hud.preloadProgress.ready) return;
    let hasFood = false;
    let hasTorches = false;
    let hasPotion = false;
    let hasWeapon = false;
    for (const slot of hud.inventory) {
      if (!slot || slot.count <= 0) continue;
      const def = ITEMS[slot.id];
      if (!def) continue;
      if ((def.foodRestore ?? 0) > 0) hasFood = true;
      if (def.torch || slot.id === BlockId.Torch) hasTorches = true;
      if (def.potionEffect) hasPotion = true;
      if ((def.attackDamage ?? 0) >= 5) hasWeapon = true;
    }
    const totalQuestsCount = STORY_QUESTS.length + hud.questState.dynamicQuests.length;
    const completedQuestsCount = Object.values(hud.questState.entries).filter((e) => e.completed).length;
    const activeQuestsCount = Math.max(0, totalQuestsCount - completedQuestsCount);

    mineAiRuntime.observeHud({
      seed: hud.seed,
      mode: hud.mode,
      difficulty: hud.difficulty,
      dimension: hud.dimension,
      biome: hud.biome,
      x: hud.x,
      y: hud.y,
      z: hud.z,
      hp: hud.hp,
      maxHp: hud.maxHp,
      hunger: hud.hunger,
      armorDefense: hud.armorDefense,
      timeOfDay: hud.timeOfDay,
      dayCount: hud.dayCount,
      weather: hud.weather,
      blocksMined: hud.blocksMined,
      blocksPlaced: hud.blocksPlaced,
      mobsDefeated: hud.mobsDefeated,
      xpLevel: hud.xpLevel,
      activeQuestsCount,
      completedQuestsCount,
      bossActive: Boolean(hud.activeBoss),
      bossName: hud.activeBoss?.name,
      pbrTier: hud.ultraAssets.texturesPbrTier,
      modelTriangles: hud.ultraAssets.modelsTriangles,
      hasFood,
      hasTorches,
      hasPotion,
      hasWeapon,
    });
  }, [hud]);

  useEffect(() => {
    const onMapsQuotaExceeded = () => {
      setMapsQuotaExceeded(true);
    };
    window.addEventListener('gmp-quota-exceeded', onMapsQuotaExceeded);
    return () => {
      firebaseCleanupRef.current?.();
      window.removeEventListener('gmp-quota-exceeded', onMapsQuotaExceeded);
    };
  }, []);

  // Load Firebase Auth lazily ONLY when entering a cloud/multiplayer/Google integration view or ?room= invite
  useEffect(() => {
    if (
      hud.appState === 'multiplayer' ||
      hud.appState === 'gdrive' ||
      hud.appState === 'gsheets' ||
      hud.appState === 'gmail' ||
      hud.appState === 'workspace' ||
      pendingInviteRoomRef.current !== null
    ) {
      ensureFirebaseAuth();
    }
  }, [hud.appState, ensureFirebaseAuth]);

  const handleToggleCoords = useCallback(() => {
    setCoordsVisible((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(COORDS_PREF_STORAGE_KEY, serializeCoordsVisiblePref(next));
      } catch {
        // Ignore storage quota / privacy restrictions
      }
      return next;
    });
  }, []);

  const handleToggleBlockInspector = useCallback(() => {
    setBlockInspectorVisible((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(
          BLOCK_INSPECTOR_PREF_STORAGE_KEY,
          serializeBlockInspectorPref(next),
        );
      } catch {
        // Ignore storage quota / privacy restrictions
      }
      return next;
    });
  }, []);

  const handleOpenControls = useCallback(() => {
    setControlsOpen(true);
  }, []);

  const handleCloseControls = useCallback(() => {
    setControlsOpen(false);
  }, []);

  const handleQuickScreenshot = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine) return;
    setScreenshotFlash(true);
    window.setTimeout(() => setScreenshotFlash(false), 160);
    const blob = await engine.captureScreenshotBlob();
    if (!blob) return;
    const filename = formatScreenshotFilename();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    engine.notifyScreenshotSaved(filename);
  }, []);

  const handleOpenAdvancements = useCallback(() => {
    engineRef.current?.openAdvancements();
  }, []);

  const handleClosePhotoMode = useCallback(() => {
    setPhotoModeOpen(false);
    engineRef.current?.setPhotoFovOverride(null);
  }, []);

  const handleTogglePhotoMode = useCallback(() => {
    setPhotoModeOpen((prev) => {
      const next = !prev;
      if (next) {
        setCommandPaletteOpen(false);
        const startFov = hudRef.current.playerSettings.fov;
        setPhotoFov(startFov);
        engineRef.current?.setPhotoFovOverride(startFov);
        if (document.pointerLockElement) {
          document.exitPointerLock?.();
        }
      } else {
        engineRef.current?.setPhotoFovOverride(null);
      }
      return next;
    });
  }, []);

  const handlePhotoTimeChange = useCallback((t: number) => {
    engineRef.current?.setNormalizedTimeOfDay(t);
  }, []);

  const handlePhotoFovChange = useCallback((fov: number) => {
    setPhotoFov(fov);
    engineRef.current?.setPhotoFovOverride(fov);
  }, []);

  const handlePhotoWeatherChange = useCallback((weather: WeatherType) => {
    engineRef.current?.setWeather(weather, true);
  }, []);

  const handleExecutePaletteAction = useCallback(
    (action: CommandPaletteAction) => {
      setCommandPaletteOpen(false);
      if (action.command) {
        engineRef.current?.sendChatOrCommand(action.command);
        return;
      }
      if (action.uiAction === 'photo_mode') {
        if (!photoModeOpen) handleTogglePhotoMode();
      } else if (action.uiAction === 'neo_journal') {
        setNeoJournalOpen(true);
        if (document.pointerLockElement) document.exitPointerLock?.();
      } else if (action.uiAction === 'screenshot') {
        void handleQuickScreenshot();
      } else if (action.uiAction === 'world_map') {
        engineRef.current?.openWorldMap();
      } else if (action.uiAction === 'advancements') {
        engineRef.current?.openAdvancements();
      } else if (action.uiAction === 'controls') {
        setControlsOpen(true);
      } else if (action.uiAction === 'worlds') {
        setWorldsOpen(true);
      }
    },
    [handleQuickScreenshot, handleTogglePhotoMode, photoModeOpen],
  );

  const handleOpenWorlds = useCallback(() => {
    setWorldsOpen(true);
  }, []);

  const handleCloseWorlds = useCallback(() => {
    setWorldsOpen(false);
  }, []);

  const handleStartNewWorldFromSlots = useCallback(
    (mode: GameMode, seed: string, worldName: string) => {
      setWorldsOpen(false);
      setActiveWorldId(null);
      setActiveWorldName(worldName);
      engineRef.current?.startGame(mode, seed);
    },
    [],
  );

  const handleLoadWorldSlot = useCallback((id: string, name: string, data: SavedWorldData) => {
    setWorldsOpen(false);
    setActiveWorldId(id);
    setActiveWorldName(name);
    const ok = engineRef.current?.importWorldSnapshot(data);
    if (ok) {
      setSaveExists(true);
    }
  }, []);

  useEffect(() => {
    if (!worldsOpen) return;
    const onEscapeWorlds = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        setWorldsOpen(false);
      }
    };
    window.addEventListener('keydown', onEscapeWorlds, true);
    return () => window.removeEventListener('keydown', onEscapeWorlds, true);
  }, [worldsOpen]);

  useEffect(() => {
    if (!controlsOpen) return;
    const onEscapeControls = (e: KeyboardEvent) => {
      if (e.code === 'Escape' || e.code === 'KeyH') {
        e.preventDefault();
        e.stopImmediatePropagation();
        setControlsOpen(false);
      }
    };
    window.addEventListener('keydown', onEscapeControls, true);
    return () => window.removeEventListener('keydown', onEscapeControls, true);
  }, [controlsOpen]);

  useEffect(() => {
    const onResize = () => {
      const mobile = detectMobileDevice();
      if (!manualTouchPrefRef.current) {
        setTouchControlsEnabled(mobile);
      }
      if (!manualMinimapPrefRef.current) {
        setMinimapVisible(!mobile);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      const isCtrlK = (e.ctrlKey || e.metaKey) && e.code === 'KeyK';
      if (isCtrlK && hudRef.current.appState === 'playing' && !hudRef.current.chatOpen) {
        e.preventDefault();
        setCommandPaletteOpen((v) => {
          const next = !v;
          if (next && document.pointerLockElement) document.exitPointerLock?.();
          return next;
        });
        return;
      }
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === 'KeyK' && hudRef.current.appState === 'playing' && !hudRef.current.chatOpen) {
        e.preventDefault();
        setNeoJournalOpen(false);
        setCommandPaletteOpen((v) => {
          const next = !v;
          if (next && document.pointerLockElement) document.exitPointerLock?.();
          return next;
        });
      } else if (e.code === 'KeyJ' && hudRef.current.appState === 'playing' && !hudRef.current.chatOpen) {
        e.preventDefault();
        setCommandPaletteOpen(false);
        setNeoJournalOpen((v) => {
          const next = !v;
          if (next && document.pointerLockElement) document.exitPointerLock?.();
          return next;
        });
      } else if (e.code === 'F4' && hudRef.current.appState === 'playing' && !hudRef.current.chatOpen) {
        e.preventDefault();
        setNeoJournalOpen(false);
        handleTogglePhotoMode();
      } else if (e.code === 'KeyB') {
        manualMinimapPrefRef.current = true;
        setMinimapVisible((v) => !v);
      } else if (e.code === 'KeyG' && hudRef.current.appState === 'playing' && !hudRef.current.chatOpen) {
        e.preventDefault();
        setGeminiDecisionsMode('world_director');
        setGeminiDecisionsOpen((v) => {
          const next = !v;
          if (next && document.pointerLockElement) document.exitPointerLock?.();
          return next;
        });
      } else if (e.code === 'KeyV' && hudRef.current.appState === 'playing' && !hudRef.current.chatOpen) {
        e.preventDefault();
        const cur = hudRef.current;
        const isNight = cur.timeOfDay > 0.78 || cur.timeOfDay < 0.14;
        const pulseMode: DecisionMode = cur.hp <= 12 || isNight ? 'combat_tactics' : 'world_director';
        void runLiveDecisionPulseRef.current?.(pulseMode, 'hotkey', true);
      } else if (e.code === 'KeyH') {
        if (!hudRef.current.chatOpen && (hudRef.current.appState === 'playing' || hudRef.current.appState === 'paused')) {
          e.preventDefault();
          setControlsOpen((v) => !v);
        }
      } else if (e.code === 'F1') {
        e.preventDefault();
        setCinematicHudHidden((v) => !v);
      } else if (e.code === 'F2') {
        e.preventDefault();
        if (hudRef.current.appState === 'playing') {
          void handleQuickScreenshot();
        }
      } else if (e.code === 'F3') {
        e.preventDefault();
        setDebugOverlayVisible((v) => !v);
      } else if (e.code === 'Escape' && geoExplorerOpen) {
        e.preventDefault();
        setGeoExplorerOpen(false);
      } else if (e.code === 'Escape' && neoJournalOpen) {
        e.preventDefault();
        setNeoJournalOpen(false);
      } else if (e.code === 'Escape' && photoModeOpen) {
        e.preventDefault();
        handleClosePhotoMode();
      } else if (e.code === 'Escape' && cinematicHudHidden) {
        setCinematicHudHidden(false);
      }
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [handleQuickScreenshot, handleTogglePhotoMode, handleClosePhotoMode, cinematicHudHidden, photoModeOpen, neoJournalOpen, geoExplorerOpen]);

  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const engine = new MinecraftEngine(mount, (snapshot) => {
      setHud(snapshot);
    });
    engine.setTouchMode(detectMobileDevice());
    engineRef.current = engine;

    const params = new URLSearchParams(window.location.search);
    const qualityParam = params.get('quality');
    if (
      qualityParam === 'ultra_lite' ||
      qualityParam === 'low' ||
      qualityParam === 'medium' ||
      qualityParam === 'high' ||
      qualityParam === 'ultra'
    ) {
      engine.setGraphicsQuality(qualityParam);
    }
    const rdParam = params.get('renderDistance');
    if (rdParam !== null) {
      const parsedRd = Number(rdParam);
      if (Number.isFinite(parsedRd)) {
        engine.setRenderDistance(parsedRd);
      }
    }
    const shadersParam = params.get('shaders');
    if (shadersParam === '0' || shadersParam === 'false' || shadersParam === 'off') {
      engine.setShaderMode('off', false);
    } else if (shadersParam === 'bsl' || shadersParam === 'standard') {
      engine.setShaderMode('standard', false);
    } else if (shadersParam === 'vibrant' || shadersParam === 'plus') {
      engine.setShaderMode('vibrant', false);
    } else if (shadersParam === 'neo') {
      engine.setShaderMode('neo', false);
    } else if (shadersParam === '1' || shadersParam === 'true' || shadersParam === 'v2') {
      engine.setShaderMode('v2', false);
    }
    const gradeParam = parseColorGradeToken(params.get('grade') ?? undefined);
    if (gradeParam) {
      engine.setColorGrade(gradeParam, false);
    }
    const weatherParam = params.get('weather');
    if (weatherParam === 'rain' || weatherParam === 'snow') {
      engine.setWeather(weatherParam, true);
    }
    const timeParam = params.get('time');
    if (timeParam === 'dawn' || timeParam === 'day' || timeParam === 'sunset' || timeParam === 'night') {
      engine.setTimeOfDay(timeParam);
    }
    const inviteRoomParam = params.get('room');
    if (params.get('canary') === '1') {
      setRustCanaryOpen(true);
    }
    if (params.get('mineai') === '1') {
      setMineAiOpen(true);
    }
    if (inviteRoomParam && inviteRoomParam.trim().length > 0) {
      const cleanCode = sanitizeCloudRoomCode(inviteRoomParam);
      pendingInviteRoomRef.current = cleanCode;
      engine.startGame('survival');
      engine.openMultiplayer(cleanCode);
    } else if (params.get('geodemo') === '1') {
      const modeParam = params.get('mode') === 'survival' ? 'survival' : 'creative';
      engine.startSyntheticGeoDemo(modeParam);
    } else if (params.get('autostart') === '1') {
      const modeParam = params.get('mode') === 'creative' ? 'creative' : 'survival';
      const presetParam = parseWorldPresetToken(params.get('preset') ?? undefined) ?? undefined;
      engine.startGame(modeParam, undefined, undefined, presetParam);
      const dimParam = params.get('dimension');
      if (dimParam === 'nether' || dimParam === 'end') {
        engine.travelToDimension(dimParam);
      }
      if (params.get('look') === 'sun') {
        engine.faceSun();
      }
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Auto-join invited ?room=CODE room as soon as Firebase auth is ready & user is signed in
  useEffect(() => {
    const inviteCode = pendingInviteRoomRef.current;
    if (!inviteCode || !authReady || !authUser || !engineRef.current) return;
    pendingInviteRoomRef.current = null;
    const displayName = authUser.displayName?.split(' ')[0]?.slice(0, 18) || 'Стив';
    void engineRef.current.connectMultiplayer(inviteCode, displayName, true);
  }, [authReady, authUser]);

  useEffect(() => {
    engineRef.current?.setTouchMode(touchControlsEnabled);
  }, [touchControlsEnabled]);

  const gameHandlers = useAppGameHandlers({
    engineRef, hudRef, authUserRef, manualTouchPrefRef, manualMinimapPrefRef,
    setTouchControlsEnabled, setMinimapVisible, setSaveExists, setGeoExplorerOpen,
    setGmailInitialRecipient, generatingContract, setGeneratingContract, setTrackedWaypoint, chatShieldEnabled, setGeminiDecisionsMode, setGeminiDecisionsOpen, setMineAiOpen, runLiveDecisionPulseRef, setDecisionHistory,
  });
  const {
    handleToggleTouchControls,
    handleToggleMinimap,
    handleStart,
    handleContinue,
    handleSelectSlot,
    handleOpenInventory,
    handleOpenWorldMap,
    handleOpenMultiplayer,
    handleOpenMultiplayerFromTitle,
    handleOpenGoogleDrive,
    handleOpenGoogleSheets,
    handleOpenGmail,
    handleOpenGoogleMaps,
    handleBuildGeoWorld,
    handleStartGeoDemo,
    handleOpenGeoExplorer,
    handleCloseGeoExplorer,
    handleTrackGeoPlace,
    handleTeleportGeoPlace,
    handleToggleGeoAerialTour,
    handleToggleUltraAsset,
    handleOpenChatFromPause,
    handleOpenWorkspace,
    handleOpenGmailWithRecipient,
    handleImportWaypoints,
    handleExportWorld,
    handleImportWorld,
    handleCaptureScreenshot,
    handleOpenChat,
    handleCloseChat,
    handleSendChat,
    handleToggleMute,
    handleChangeAudioVolume,
    handleToggleSound2,
    handlePause,
    handleResume,
    handleSave,
    handleChangeMode,
    handleChangeDifficulty,
    handleSetGameRule,
    handleSetTime,
    handleSetWeather,
    handleToggleCameraView,
    handleSmelt,
    handleChangeRenderDistance,
    handleChangeGraphicsQuality,
    handleChangeShaderMode,
    handleChangeColorGrade,
    handleUpdatePlayerSettings,
    handleVillagerTrade,
    handleReturnToTitle,
    handleUpdateInventory,
    handleUpdateOffhand,
    handleSwapOffhand,
    handleVirtualMove,
    handleVirtualJump,
    handleVirtualSprint,
    handleVirtualSneak,
    handleVirtualMine,
    handleVirtualUse,
    handleUpdateArmor,
    handleUpdateChest,
    handleEnchantSlot,
    handleAnvilForge,
    handleBeaconEffect,
    handleSmithingUpgrade,
    handleOpenQuestJournal,
    handleBrewingAction,
    handleSelectTrackedQuest,
    handleClaimQuestReward,
    handleTrackNearestDungeon,
    handleTeleportNearestDungeon,
    handleGenerateDynamicContract,
    handleSampleWorldMap,
    handleAddWaypoint,
    handleAddWaypointAt,
    handleRemoveWaypoint,
    handleClearTrackedWaypoint,
    handleTeleport,
    handleConnectMultiplayer,
    handleDisconnectMultiplayer,
    handleTeleportToPlayer,
    handleGiveCreativeItem,
    handleRespawn,
    handleRespawnWithDeathPin
  } = gameHandlers;

  const handleOpenGeminiDecisions = useCallback((mode: DecisionMode = 'world_director') => {
    if (document.pointerLockElement) document.exitPointerLock?.();
    setGeminiDecisionsMode(mode);
    setGeminiDecisionsOpen(true);
  }, []);

  const handleOpenMineAi = useCallback(() => {
    if (document.pointerLockElement) document.exitPointerLock?.();
    setMineAiOpen(true);
  }, []);

  const handleExecuteMineAiSignal = useCallback((signal: MineAiProactiveSignal): string => {
    const engine = engineRef.current;
    if (!engine || hudRef.current.appState === 'title') {
      return 'Запустите мир, чтобы выполнить импульс MineAI в живой 3D-сцене.';
    }
    const intent = signal.intent;
    let outcome = '';
    switch (intent.type) {
      case 'build_blueprint':
        engine.sendChatOrCommand(`/build ${intent.blueprintId}`);
        outcome = `Построена 3D-структура (${intent.blueprintId}).`;
        break;
      case 'grant_supply_kit':
        if (intent.kit === 'emergency_survival') {
          engine.sendChatOrCommand('/heal');
          engine.sendChatOrCommand('/kit miner');
          outcome = 'Восстановлено здоровье и выдан экстренный набор выживания.';
        } else {
          engine.sendChatOrCommand(`/kit ${intent.kit}`);
          outcome = `Выдан набор снаряжения (${intent.kit}).`;
        }
        break;
      case 'set_weather':
        engine.setWeather(intent.weather, true);
        outcome = `Погода изменена на ${intent.weather}.`;
        break;
      case 'set_time':
        engine.setTimeOfDay(intent.preset);
        outcome = `Время суток установлено: ${intent.preset}.`;
        break;
      case 'open_brewing':
        setMineAiOpen(false);
        engine.sendChatOrCommand('/brew');
        outcome = 'Открыта Варочная стойка.';
        break;
      case 'open_quests':
        setMineAiOpen(false);
        engine.openQuestJournal();
        outcome = 'Открыт журнал квестов.';
        break;
      case 'locate_dungeon':
        outcome = engine.locateOrTeleportDungeon(false);
        break;
      case 'spawn_ally':
        engine.sendChatOrCommand(`/summon ${intent.mob}`);
        engine.setMineAiCompanionMode('combat');
        outcome = `Призван союзник (${intent.mob}), напарник перешёл в защиту.`;
        break;
      case 'run_gemini_pulse':
        void runLiveDecisionPulseRef.current?.(intent.mode, 'chat', true);
        outcome = `Запущен импульс Gemini Decision 2 (${intent.mode}).`;
        break;
    }
    mineAiRuntime.markSignalExecuted(signal, outcome);
    return outcome;
  }, []);

  const handleCompanionAction = useCallback((action: 'spawn' | 'dismiss' | CompanionMode): string => {
    const engine = engineRef.current;
    if (!engine || hudRef.current.appState === 'title') {
      return 'Запустите мир, чтобы управлять 3D-напарником в сцене.';
    }
    let label = '';
    if (action === 'spawn') {
      engine.spawnMineAiCompanion();
      label = '3D-напарник MineAI призван рядом';
    } else if (action === 'dismiss') {
      engine.dismissMineAiCompanion();
      label = '3D-напарник MineAI скрыт';
    } else {
      engine.setMineAiCompanionMode(action);
      label = `Режим напарника: ${action}`;
    }
    const status = engine.getMineAiCompanionStatus();
    mineAiRuntime.setCompanionState({
      spawned: status.spawned,
      mode: status.mode,
      position: status.position,
      lastActionLabel: label,
    });
    return label;
  }, []);

  const handleExecutePlanStep = useCallback((step: MineAiPlanStep): string => {
    const engine = engineRef.current;
    if (!engine || hudRef.current.appState === 'title') {
      return 'Запустите мир для исполнения шага плана.';
    }
    let result = '';
    switch (step.tool) {
      case 'move_companion': {
        const mode = (typeof step.args.mode === 'string' ? step.args.mode : 'follow') as CompanionMode;
        engine.setMineAiCompanionMode(mode);
        result = `Напарник переключён в режим ${mode}.`;
        break;
      }
      case 'build_blueprint': {
        const bp = String(step.args.blueprintId ?? 'tower');
        engine.setMineAiCompanionMode('build');
        engine.sendChatOrCommand(`/build ${bp}`);
        result = `Построен чертёж: ${bp}.`;
        break;
      }
      case 'gather_resource': {
        const res = String(step.args.resource ?? 'coal');
        const cnt = Number(step.args.count ?? 8);
        engine.setMineAiCompanionMode('gather');
        result = `Напарник отправлен за ресурсом ${res} (×${cnt}).`;
        break;
      }
      case 'combat_protect':
        engine.setMineAiCompanionMode('combat');
        result = 'Напарник занял оборонительную позицию рядом.';
        break;
      case 'set_weather': {
        const w = String(step.args.weather ?? 'clear') as 'clear' | 'rain' | 'snow';
        engine.setWeather(w, true);
        result = `Погода изменена на ${w}.`;
        break;
      }
      case 'set_time': {
        const t = String(step.args.preset ?? 'day') as 'dawn' | 'day' | 'sunset' | 'night';
        engine.setTimeOfDay(t);
        result = `Время суток установлено: ${t}.`;
        break;
      }
      case 'locate_dungeon':
        result = engine.locateOrTeleportDungeon(false);
        break;
      case 'spawn_ally': {
        const mob = String(step.args.mob ?? 'wolf');
        engine.sendChatOrCommand(`/summon ${mob}`);
        result = `Призван союзник: ${mob}.`;
        break;
      }
      case 'remember_event': {
        const note = String(step.args.note ?? '').trim();
        if (note) mineAiRuntime.addSemanticNote(note, { importance: 0.85 });
        result = note ? `Сохранено в память: ${note}` : 'Пустая заметка пропущена.';
        break;
      }
    }
    const status = engine.getMineAiCompanionStatus();
    mineAiRuntime.setCompanionState({
      spawned: status.spawned,
      mode: status.mode,
      position: status.position,
      lastActionLabel: result,
    });
    mineAiRuntime.markPlanStepStatus(step.id, 'done', result);
    return result;
  }, []);

  const buildLiveDecisionTelemetry = useCallback((): RustWorldTelemetry => {
    const cur = hudRef.current;
    return {
      seed: cur.seed,
      creative: cur.mode === 'creative',
      pos: { x: cur.x, y: cur.y, z: cur.z },
      health: cur.hp,
      hunger: cur.hunger,
      blocksMined: cur.blocksMined,
      blocksPlaced: cur.blocksPlaced,
      renderedChunks: cur.renderDistance * cur.renderDistance * 4,
      mobCount: cur.mobsDefeated + 12,
      timeOfDay: cur.timeOfDay,
      selectedBlock: cur.targetBlockName ?? 'Блок',
      biome: cur.biome,
      dimension: cur.dimension,
      weather: cur.weather,
      mobsDefeated: cur.mobsDefeated,
      xpLevel: cur.xpLevel,
      armorDefense: cur.armorDefense,
      dayCount: cur.dayCount,
      shaderMode: cur.shaderMode,
      colorGrade: cur.colorGrade,
      difficulty: cur.difficulty,
    };
  }, []);

  const handleRecordDecision = useCallback(
    (entry: Omit<DecisionHistoryEntry, 'id' | 'timestamp'>) => {
      setDecisionHistory((prev) =>
        [
          {
            ...entry,
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            timestamp: Date.now(),
          },
          ...prev,
        ].slice(0, 12),
      );
    },
    [],
  );

  const handleCaptureDecisionSnapshot = useCallback(async (): Promise<string | null> => {
    const engine = engineRef.current;
    if (!engine) return null;
    try {
      const blob = await engine.captureScreenshotBlob();
      if (!blob) return null;
      const bitmap = await createImageBitmap(blob);
      const targetW = 640;
      const targetH = Math.max(180, Math.round((bitmap.height / Math.max(1, bitmap.width)) * targetW));
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        bitmap.close();
        return null;
      }
      ctx.drawImage(bitmap, 0, 0, targetW, targetH);
      bitmap.close();
      return canvas.toDataURL('image/jpeg', 0.78);
    } catch {
      return null;
    }
  }, []);

  const handleApplyDirectorAction = useCallback((action: DirectorActionRecommendation): string => {
    const engine = engineRef.current;
    if (!engine) return 'Движок ещё инициализируется.';
    return engine.applyDecisionAction(action);
  }, []);

  const runLiveDecisionPulse = useCallback(
    async (mode: DecisionMode, source: 'auto' | 'hotkey' | 'chat', autoExecute: boolean) => {
      const engine = engineRef.current;
      if (!engine || hudRef.current.appState !== 'playing') return;
      if (decisionPulseBusyRef.current) return;

      decisionPulseBusyRef.current = true;
      setDecisionPulseActive(true);
      if (source !== 'auto') {
        engine.notifyDecision(`Decision 2: анализ (${mode})…`);
      }

      try {
        const snapshot = await handleCaptureDecisionSnapshot();
        const data = await evaluateGeminiDecision({
          mode,
          telemetry: buildLiveDecisionTelemetry(),
          screenshotDataUrl: snapshot,
          imageResolution: mode === 'world_architect' || mode === 'scene_critic' ? 'medium' : 'low',
        });

        const minConf = source === 'auto' ? 0.58 : 0.45;
        let appliedMessage: string | undefined;

        if (autoExecute && data.directorAction && data.directorAction.confidence >= minConf) {
          appliedMessage = engine.applyDecisionAction(data.directorAction);
        } else if (mode === 'scene_critic') {
          const scoreAns = data.answers.find((a) => a.key === 'scene_quality');
          const buildAns = data.answers.find((a) => a.key === 'recommended_build');
          const scoreText =
            scoreAns?.type === 'score'
              ? `${scoreAns.topLevelLabel} (${scoreAns.score.toFixed(1)}/${scoreAns.maxScore})`
              : 'Готово';
          const buildText = buildAns?.type === 'choice' ? ` · Совет: ${buildAns.choiceLabel}` : '';
          appliedMessage = `Оценка кадра: ${scoreText}${buildText} (${data.elapsedMs} мс, 0 ток.)`;
          engine.notifyDecision(appliedMessage, `[Decision 2 Критик] ${appliedMessage}`);
        } else if (data.directorAction) {
          const pct = Math.round(data.directorAction.confidence * 100);
          appliedMessage = `Decision 2 (${pct}%): ${data.directorAction.label} (ниже порога авто-исполнения)`;
          engine.notifyDecision(appliedMessage, `[Decision 2] ${appliedMessage}`);
        }

        const firstChoice = data.answers.find((a) => a.type === 'choice');
        const headline =
          data.directorAction?.label ??
          (firstChoice && firstChoice.type === 'choice' ? firstChoice.choiceLabel : mode);
        const topConf = data.directorAction?.confidence ?? data.answers[0]?.confidence ?? 0;

        handleRecordDecision({
          mode,
          source,
          elapsedMs: data.elapsedMs,
          headline,
          confidence: topConf,
          appliedMessage,
          response: data,
        });
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Сбой Gemini Decisions API';
        if (source === 'auto') {
          setAutoDirectorEnabled(false);
          engine.notifyDecision(
            'Авто-Директор приостановлен (ошибка API)',
            `[Авто-Директор Decision 2] Остановлен: ${msg}`,
          );
        } else {
          engine.notifyDecision(`Decision 2: ${msg}`, `[Decision 2] ${msg}`);
        }
      } finally {
        decisionPulseBusyRef.current = false;
        setDecisionPulseActive(false);
      }
    },
    [buildLiveDecisionTelemetry, handleCaptureDecisionSnapshot, handleRecordDecision],
  );

  runLiveDecisionPulseRef.current = runLiveDecisionPulse;

  useEffect(() => {
    if (!autoDirectorEnabled) return;
    const timer = window.setInterval(() => {
      const cur = hudRef.current;
      if (cur.appState !== 'playing' || cur.chatOpen || geminiDecisionsOpen) return;
      const isNight = cur.timeOfDay > 0.78 || cur.timeOfDay < 0.14;
      const mode: DecisionMode = cur.hp <= 13 || isNight ? 'combat_tactics' : 'world_director';
      void runLiveDecisionPulse(mode, 'auto', true);
    }, 45_000);
    return () => window.clearInterval(timer);
  }, [autoDirectorEnabled, geminiDecisionsOpen, runLiveDecisionPulse]);

  const overlayCtx = {
    mapsQuotaExceeded, canvasMountRef, hud, saveExists, touchControlsEnabled, minimapVisible,
    debugOverlayVisible, cinematicHudHidden, screenshotFlash, worldsOpen, rustCanaryOpen,
    mineAiOpen, mineAiBanner, geminiDecisionsOpen, geminiDecisionsMode, autoDirectorEnabled,
    chatShieldEnabled, decisionPulseActive, decisionHistory, controlsOpen, commandPaletteOpen,
    neoJournalOpen, geoExplorerOpen, photoModeOpen, photoFov, generatingContract, trackedWaypoint,
    activeWorldId, activeWorldName, coordsVisible, blockInspectorVisible, authUser, authReady,
    serviceTokens, gmailInitialRecipient, engineRef, pendingInviteRoomRef, manualTouchPrefRef,
    setMinimapVisible, setDebugOverlayVisible, setCinematicHudHidden, setRustCanaryOpen,
    setMineAiOpen, setMineAiBanner, setGeminiDecisionsOpen, setGeminiDecisionsMode,
    setAutoDirectorEnabled, setChatShieldEnabled, setCommandPaletteOpen, setNeoJournalOpen,
    setTrackedWaypoint, setActiveWorldId, setActiveWorldName, setSaveExists, setGmailInitialRecipient,
    handleToggleCoords, handleToggleBlockInspector, handleOpenControls, handleCloseControls,
    handleQuickScreenshot, handleOpenAdvancements, handleClosePhotoMode, handleTogglePhotoMode,
    handlePhotoTimeChange, handlePhotoFovChange, handlePhotoWeatherChange, handleExecutePaletteAction,
    handleOpenWorlds, handleCloseWorlds, handleStartNewWorldFromSlots, handleLoadWorldSlot,
    ...gameHandlers,
    handleOpenGeminiDecisions, handleOpenMineAi, handleExecuteMineAiSignal, handleCompanionAction, handleExecutePlanStep, runLiveDecisionPulse, setGeoExplorerOpen, buildLiveDecisionTelemetry, handleRecordDecision, handleCaptureDecisionSnapshot, handleApplyDirectorAction, setHud, hudRef, setServiceTokens,
  };

  return <AppOverlays ctx={overlayCtx} />;
}
