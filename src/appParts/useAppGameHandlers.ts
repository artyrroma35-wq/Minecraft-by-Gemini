import type { WorldPresetId } from '../game/worldPresets';
import { useModalHotkeys } from '../hooks/useModalHotkeys';
import { persistCloudWorldSnapshot } from '../services/cloudSavesApi';
import type { DecisionMode, RustWorldTelemetry } from '../services/geminiDecisions';
import { useCallback } from 'react';
import type { GameMode, MinecraftEngine, SavedWorldData } from '../engine/MinecraftEngine';
import type { WeatherType } from '../engine/sky';
import type { ArmorLoadout } from '../game/armor';
import type { AudioChannel } from '../game/audioMixer';
import type { BeaconEffectId } from '../game/beacon';
import type { BlockId } from '../game/blocks';
import type { InventorySlot, SmeltRecipe } from '../game/crafting';
import type { DifficultyId } from '../game/difficulty';
import type { GraphicsQuality } from '../game/dimensions';
import type { EnchantOption } from '../game/enchanting';
import type { GameRuleId } from '../game/gamerules';
import type { GeoWorldProfile } from '../game/geoWorld';
import type { ColorGradeId } from '../game/neoRemaster';
import type { PlayerSettings } from '../game/playerSettings';
import { createDynamicContract, STORY_QUESTS } from '../game/quests';
import type { ShaderMode } from '../game/shaderPack';
import type { TradeOffer } from '../game/trading';
import type { DimensionId } from '../game/world';
import type { BrewingAction } from '../components/BrewingModal';
import { persistCloudWaypoint } from '../services/cloudSavesApi';
import { evaluateGeminiDecision } from '../services/geminiDecisions';
import { mineAiRuntime } from '../services/mineAiEngine';

export function useAppGameHandlers(ctx: any) {
  const {
    engineRef, hudRef, authUserRef, manualTouchPrefRef, manualMinimapPrefRef,
    setTouchControlsEnabled, setMinimapVisible, setSaveExists, setGeoExplorerOpen,
    setGmailInitialRecipient, generatingContract, setGeneratingContract, setTrackedWaypoint, chatShieldEnabled, setGeminiDecisionsMode, setGeminiDecisionsOpen, setMineAiOpen, runLiveDecisionPulseRef, setDecisionHistory,
  } = ctx;

  const handleToggleTouchControls = useCallback(() => {
    manualTouchPrefRef.current = true;
    setTouchControlsEnabled((v: boolean) => !v);
  }, []);

  const handleToggleMinimap = useCallback(() => {
    manualMinimapPrefRef.current = true;
    setMinimapVisible((v: boolean) => !v);
  }, []);

  const getMinimapData = useCallback(() => {
    return engineRef.current?.getMinimapData() ?? null;
  }, []);

  const handleStart = useCallback(
    (mode: GameMode, seed: string, difficulty: DifficultyId, worldPreset: WorldPresetId) => {
      engineRef.current?.startGame(mode, seed, difficulty, worldPreset);
    },
    [],
  );

  const handleContinue = useCallback(() => {
    engineRef.current?.loadSavedWorld();
  }, []);

  const handleSelectSlot = useCallback((idx: number) => {
    engineRef.current?.selectHotbarSlot(idx);
  }, []);

  const handleOpenInventory = useCallback(() => {
    engineRef.current?.openInventory(false);
  }, []);

  const handleOpenWorldMap = useCallback(() => {
    engineRef.current?.openWorldMap();
  }, []);

  const handleOpenMultiplayer = useCallback(() => {
    engineRef.current?.openMultiplayer();
  }, []);

  const handleOpenMultiplayerFromTitle = useCallback(() => {
    engineRef.current?.startGame(hudRef.current.mode, hudRef.current.seed);
    engineRef.current?.openMultiplayer();
  }, []);

  const handleOpenGoogleDrive = useCallback(() => {
    engineRef.current?.openGoogleDrive();
  }, []);

  const handleOpenGoogleSheets = useCallback(() => {
    engineRef.current?.openGoogleSheets();
  }, []);

  const handleOpenGmail = useCallback(() => {
    setGmailInitialRecipient(undefined);
    engineRef.current?.openGmail();
  }, []);

  const handleOpenGoogleMaps = useCallback(() => {
    engineRef.current?.openGoogleMaps();
  }, []);

  const handleBuildGeoWorld = useCallback((profile: GeoWorldProfile, modeOverride?: GameMode) => {
    const mode = modeOverride ?? hudRef.current.mode;
    setGeoExplorerOpen(false);
    engineRef.current?.resetWorldFromGeoProfile(profile, mode);
  }, []);

  const handleStartGeoDemo = useCallback(() => {
    setGeoExplorerOpen(false);
    engineRef.current?.startSyntheticGeoDemo('creative');
  }, []);

  const handleOpenGeoExplorer = useCallback(() => {
    if (hudRef.current.appState === 'paused') {
      engineRef.current?.resumeGame();
    }
    if (document.pointerLockElement) {
      document.exitPointerLock?.();
    }
    setGeoExplorerOpen(true);
  }, []);

  const handleCloseGeoExplorer = useCallback(() => {
    setGeoExplorerOpen(false);
  }, []);

  const handleTrackGeoPlace = useCallback((placeId: string | null) => {
    engineRef.current?.setTrackedGeoPlace(placeId);
  }, []);

  const handleTeleportGeoPlace = useCallback((placeId: string) => {
    engineRef.current?.teleportToGeoPlace(placeId);
    setGeoExplorerOpen(false);
  }, []);

  const handleToggleGeoAerialTour = useCallback(() => {
    engineRef.current?.toggleGeoAerialTour();
  }, []);

  const handleToggleUltraAsset = useCallback(
    (key: 'enable4kTextures' | 'enableUltraModels' | 'enableFlacAudio', value: boolean) => {
      engineRef.current?.setUltraAssetPref(key, value);
    },
    [],
  );

  const handleOpenChatFromPause = useCallback(() => {
    engineRef.current?.resumeGame();
    engineRef.current?.setChatOpen(true);
  }, []);

  const handleOpenWorkspace = useCallback(() => {
    engineRef.current?.openGoogleWorkspace();
  }, []);

  const handleOpenGmailWithRecipient = useCallback((email: string) => {
    setGmailInitialRecipient(email);
    engineRef.current?.openGmail();
  }, []);

  const handleImportWaypoints = useCallback((waypoints: Parameters<MinecraftEngine['importWaypoints']>[0]): number => {
    return engineRef.current?.importWaypoints(waypoints) ?? 0;
  }, []);

  const handleExportWorld = useCallback((): SavedWorldData | null => {
    return engineRef.current?.exportWorldSnapshot() ?? null;
  }, []);

  const handleImportWorld = useCallback((data: SavedWorldData, label: string): boolean => {
    return engineRef.current?.importWorldSnapshot(data, label) ?? false;
  }, []);

  const handleCaptureScreenshot = useCallback(async (): Promise<Blob | null> => {
    return (await engineRef.current?.captureScreenshotBlob()) ?? null;
  }, []);

  const handleOpenChat = useCallback(() => {
    engineRef.current?.setChatOpen(true);
  }, []);

  const handleCloseChat = useCallback(() => {
    engineRef.current?.setChatOpen(false);
  }, []);

  const handleSendChat = useCallback(
    (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      const lower = trimmed.toLowerCase();

      if (lower === '/decision' || lower === '/d2') {
        if (document.pointerLockElement) document.exitPointerLock?.();
        setGeminiDecisionsMode('world_director');
        setGeminiDecisionsOpen(true);
        return;
      }
      if (lower === '/mineai') {
        if (document.pointerLockElement) document.exitPointerLock?.();
        setMineAiOpen(true);
        return;
      }
      if (lower === '/companion' || lower.startsWith('/companion ')) {
        const arg = lower.replace('/companion', '').trim() || 'spawn';
        const engine = engineRef.current;
        if (!engine) return;
        const mapMode: Record<string, 'follow' | 'combat' | 'build' | 'gather' | 'explore' | 'idle'> = {
          follow: 'follow',
          guard: 'combat',
          combat: 'combat',
          build: 'build',
          gather: 'gather',
          explore: 'explore',
          idle: 'idle',
          stop: 'idle',
        };
        if (arg === 'hide' || arg === 'dismiss' || arg === 'off') {
          engine.dismissMineAiCompanion();
          engine.notifyDecision('Напарник MineAI скрыт', '[MineAI] 3D-напарник отозван.');
        } else if (arg === 'spawn' || arg === 'show' || arg === 'on') {
          engine.spawnMineAiCompanion();
          engine.notifyDecision('Напарник MineAI призван', '[MineAI] 3D-напарник рядом и следует за вами.');
        } else if (mapMode[arg]) {
          engine.setMineAiCompanionMode(mapMode[arg]);
          engine.notifyDecision(
            `MineAI: режим ${mapMode[arg]}`,
            `[MineAI] Режим 3D-напарника переключён: ${mapMode[arg]}.`,
          );
        } else {
          engine.notifyDecision(
            'Использование: /companion [spawn|follow|guard|build|gather|explore|idle|hide]',
          );
        }
        const status = engine.getMineAiCompanionStatus();
        mineAiRuntime.setCompanionState({
          spawned: status.spawned,
          mode: status.mode,
          position: status.position,
          lastActionLabel: status.spawned ? `Режим: ${status.mode}` : 'Скрыт',
        });
        return;
      }
      if (lower === '/director') {
        void runLiveDecisionPulseRef.current?.('world_director', 'chat', true);
        return;
      }
      if (lower === '/tactics') {
        void runLiveDecisionPulseRef.current?.('combat_tactics', 'chat', true);
        return;
      }
      if (lower === '/architect') {
        void runLiveDecisionPulseRef.current?.('world_architect', 'chat', true);
        return;
      }
      if (lower === '/critic') {
        void runLiveDecisionPulseRef.current?.('scene_critic', 'chat', false);
        return;
      }

      if (chatShieldEnabled && !trimmed.startsWith('/')) {
        const engine = engineRef.current;
        engine?.notifyDecision('Щит Decision 2 проверяет сообщение…');
        void evaluateGeminiDecision({
          mode: 'chat_moderation',
          textInput: trimmed,
        })
          .then((res) => {
            const safeAns = res.answers.find((a) => a.key === 'is_safe');
            const intentAns = res.answers.find((a) => a.key === 'intent');
            const urgencyAns = res.answers.find((a) => a.key === 'urgency');
            const isSafe = safeAns?.type === 'noul' ? safeAns.verdict : true;
            const safePct = safeAns?.type === 'noul' ? Math.round(safeAns.noul * 100) : 100;

            setDecisionHistory((prev: any) =>
              [
                {
                  id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                  timestamp: Date.now(),
                  mode: 'chat_moderation' as DecisionMode,
                  source: 'chat' as const,
                  elapsedMs: res.elapsedMs,
                  headline: isSafe ? `Чат одобрен (${safePct}%)` : `Чат заблокирован (${safePct}%)`,
                  confidence: safeAns?.confidence ?? 1,
                  response: res,
                },
                ...prev,
              ].slice(0, 12),
            );

            if (!isSafe) {
              engine?.notifyDecision(
                `Щит Decision 2 заблокировал сообщение (${safePct}%)`,
                `[Щит Decision 2] Сообщение отклонено (P(safe) = ${safePct}%).`,
              );
              return;
            }
            const tagMap: Record<string, string> = {
              building_showcase: '[ПОСТРОЙКА]',
              trade_offer: '[ТОРГ]',
              team_quest: '[КОМАНДА]',
              help_request: '[ПОМОЩЬ]',
            };
            const intentTag =
              intentAns?.type === 'choice' && tagMap[intentAns.choice] ? `${tagMap[intentAns.choice]} ` : '';
            const urgentTag =
              urgencyAns?.type === 'score' && urgencyAns.score >= 1.5 ? '[СРОЧНО] ' : '';
            engine?.sendChatOrCommand(`${urgentTag}${intentTag}${trimmed}`);
          })
          .catch((err: unknown) => {
            const msg = err instanceof Error ? err.message : 'Ошибка Щита Decision 2';
            engine?.notifyDecision(`Щит Decision 2: ${msg}`, `[Щит Decision 2] ${msg}`);
          });
        return;
      }

      engineRef.current?.sendChatOrCommand(trimmed);
    },
    [chatShieldEnabled],
  );

  const handleToggleMute = useCallback(() => {
    engineRef.current?.toggleMute();
  }, []);

  const handleChangeAudioVolume = useCallback((channel: AudioChannel, value: number) => {
    engineRef.current?.setAudioVolume(channel, value);
  }, []);

  const handleToggleSound2 = useCallback((enabled: boolean) => {
    engineRef.current?.setSound2Enabled(enabled);
  }, []);

  const handlePause = useCallback(() => {
    engineRef.current?.pauseGame();
  }, []);

  const handleResume = useCallback(() => {
    engineRef.current?.resumeGame();
  }, []);

  const backupCurrentWorldToCloud = useCallback(() => {
    const user = authUserRef.current;
    const snapshot = engineRef.current?.exportWorldSnapshot();
    if (!user || !snapshot) return;
    const current = hudRef.current;
    void persistCloudWorldSnapshot(user, {
      name: `Мир ${current.seed}`,
      seed: current.seed,
      mode: current.mode,
      dimension: current.dimension,
      dayCount: current.dayCount,
      blocksMined: current.blocksMined,
      blocksPlaced: current.blocksPlaced,
      mobsDefeated: current.mobsDefeated,
      xpLevel: current.xpLevel,
      advancementsUnlocked: current.advancementsUnlocked,
      snapshot,
    });
  }, []);

  const handleSave = useCallback(() => {
    const ok = engineRef.current?.saveWorld();
    if (ok) {
      setSaveExists(true);
      backupCurrentWorldToCloud();
    }
  }, [backupCurrentWorldToCloud]);

  const handleChangeMode = useCallback((mode: GameMode) => {
    engineRef.current?.setGameMode(mode);
  }, []);

  const handleChangeDifficulty = useCallback((difficulty: DifficultyId) => {
    engineRef.current?.setDifficulty(difficulty);
  }, []);

  const handleSetGameRule = useCallback((rule: GameRuleId, value: boolean) => {
    engineRef.current?.setGameRule(rule, value);
  }, []);

  const handleSetTime = useCallback((preset: 'dawn' | 'day' | 'sunset' | 'night') => {
    engineRef.current?.setTimeOfDay(preset);
  }, []);

  const handleSetWeather = useCallback((weather: WeatherType) => {
    engineRef.current?.setWeather(weather);
  }, []);

  const handleToggleCameraView = useCallback(() => {
    engineRef.current?.toggleCameraView();
  }, []);

  const handleSmelt = useCallback((recipe: SmeltRecipe) => {
    engineRef.current?.smeltRecipe(recipe);
  }, []);

  const handleChangeRenderDistance = useCallback((chunks: number) => {
    engineRef.current?.setRenderDistance(chunks);
  }, []);

  const handleChangeGraphicsQuality = useCallback((quality: GraphicsQuality) => {
    engineRef.current?.setGraphicsQuality(quality);
  }, []);

  const handleChangeShaderMode = useCallback((mode: ShaderMode) => {
    engineRef.current?.setShaderMode(mode);
  }, []);

  const handleChangeColorGrade = useCallback((grade: ColorGradeId) => {
    engineRef.current?.setColorGrade(grade);
  }, []);

  const handleUpdatePlayerSettings = useCallback((patch: Partial<PlayerSettings>) => {
    engineRef.current?.setPlayerSettings(patch);
  }, []);

  const handleVillagerTrade = useCallback((offer: TradeOffer) => {
    engineRef.current?.executeVillagerTrade(offer);
  }, []);

  const handleReturnToTitle = useCallback(() => {
    const ok = engineRef.current?.saveWorld();
    if (ok) {
      setSaveExists(true);
      backupCurrentWorldToCloud();
    }
    engineRef.current?.returnToTitle();
  }, [backupCurrentWorldToCloud]);

  const handleUpdateInventory = useCallback((next: InventorySlot[]) => {
    engineRef.current?.setInventory(next);
  }, []);

  const handleUpdateOffhand = useCallback((next: InventorySlot) => {
    engineRef.current?.setOffhandSlot(next);
  }, []);

  const handleSwapOffhand = useCallback(() => {
    engineRef.current?.swapOffhand();
  }, []);

  const handleVirtualMove = useCallback((fwd: number, strafe: number) => {
    engineRef.current?.setVirtualMove(fwd, strafe);
  }, []);

  const handleVirtualJump = useCallback((held: boolean) => {
    engineRef.current?.setVirtualJump(held);
  }, []);

  const handleVirtualSprint = useCallback((active: boolean) => {
    engineRef.current?.setVirtualSprint(active);
  }, []);

  const handleVirtualSneak = useCallback((active: boolean) => {
    engineRef.current?.setVirtualSneak(active);
  }, []);

  const handleVirtualMine = useCallback((held: boolean) => {
    engineRef.current?.setVirtualMining(held);
  }, []);

  const handleVirtualUse = useCallback(() => {
    engineRef.current?.triggerVirtualUse();
  }, []);

  const handleUpdateArmor = useCallback((next: ArmorLoadout) => {
    engineRef.current?.setArmor(next);
  }, []);

  const handleUpdateChest = useCallback((nextChest: InventorySlot[], nextInventory: InventorySlot[]) => {
    engineRef.current?.updateActiveChest(nextChest, nextInventory);
  }, []);

  const handleEnchantSlot = useCallback((slotIndex: number, option: EnchantOption) => {
    engineRef.current?.enchantInventorySlot(slotIndex, option);
  }, []);

  const handleAnvilForge = useCallback(
    (primaryIdx: number, secondaryIdx: number | null, customName: string) => {
      engineRef.current?.applyAnvilForge(primaryIdx, secondaryIdx, customName);
    },
    [],
  );

  const handleBeaconEffect = useCallback((effect: BeaconEffectId | null) => {
    engineRef.current?.setBeaconEffect(effect);
  }, []);

  const handleSmithingUpgrade = useCallback((slotIdx: number) => {
    engineRef.current?.applySmithingUpgrade(slotIdx);
  }, []);

  const handleOpenQuestJournal = useCallback(() => {
    engineRef.current?.openQuestJournal();
  }, []);

  useModalHotkeys({
    hudRef,
    onToggleQuestJournal: handleOpenQuestJournal,
  });

  const handleBrewingAction = useCallback((action: BrewingAction) => {
    engineRef.current?.interactBrewingStand(action);
  }, []);

  const handleSelectTrackedQuest = useCallback((questId: string) => {
    engineRef.current?.selectTrackedQuest(questId);
  }, []);

  const handleClaimQuestReward = useCallback((questId: string) => {
    engineRef.current?.claimQuestRewardById(questId);
  }, []);

  const handleTrackNearestDungeon = useCallback(() => {
    const nearest = hudRef.current.nearestDungeon;
    if (!nearest) return;
    setTrackedWaypoint({
      id: `crypt-${nearest.id}`,
      name: nearest.nameRu,
      x: nearest.x,
      y: nearest.y,
      z: nearest.z,
      dimension: 'overworld',
      color: '#c084fc',
    });
  }, []);

  const handleTeleportNearestDungeon = useCallback(() => {
    engineRef.current?.locateOrTeleportDungeon(true);
  }, []);

  const handleGenerateDynamicContract = useCallback(() => {
    if (generatingContract) return;
    setGeneratingContract(true);
    const seedIndex =
      hudRef.current.questState.dynamicQuests.length +
      hudRef.current.discoveredDungeonsCount +
      hudRef.current.dayCount;
    const telemetry: RustWorldTelemetry = {
      seed: hudRef.current.seed,
      creative: hudRef.current.mode === 'creative',
      pos: { x: hudRef.current.x, y: hudRef.current.y, z: hudRef.current.z },
      health: hudRef.current.hp,
      hunger: hudRef.current.hunger,
      blocksMined: hudRef.current.blocksMined,
      blocksPlaced: hudRef.current.blocksPlaced,
      renderedChunks: hudRef.current.renderDistance * hudRef.current.renderDistance * 4,
      mobCount: hudRef.current.mobsDefeated + 12,
      timeOfDay: hudRef.current.timeOfDay,
      selectedBlock: hudRef.current.targetBlockName ?? 'Блок',
      biome: hudRef.current.biome,
      dimension: hudRef.current.dimension,
      weather: hudRef.current.weather,
      mobsDefeated: hudRef.current.mobsDefeated,
      xpLevel: hudRef.current.xpLevel,
      armorDefense: hudRef.current.armorDefense,
      dayCount: hudRef.current.dayCount,
      shaderMode: hudRef.current.shaderMode,
      colorGrade: hudRef.current.colorGrade,
      difficulty: hudRef.current.difficulty,
    };
    void evaluateGeminiDecision({
      mode: 'world_director',
      telemetry,
    })
      .then((res) => {
        const rawSummary = res.directorAction?.summary ?? res.directorAction?.label ?? '';
        const summaryHint = rawSummary.trim().length > 0
          ? `Decision 2: ${rawSummary.trim()}`
          : undefined;
        const contract = createDynamicContract(seedIndex, summaryHint);
        engineRef.current?.addDynamicQuestContract(contract);
      })
      .catch(() => {
        const contract = createDynamicContract(seedIndex);
        engineRef.current?.addDynamicQuestContract(contract);
      })
      .finally(() => {
        setGeneratingContract(false);
      });
  }, [generatingContract]);

  const handleSampleWorldMap = useCallback((radius: number) => {
    return (
      engineRef.current?.getWorldMapSample(radius) ?? {
        size: 1,
        centerX: 0,
        centerZ: 0,
        colors: ['#1e293b'],
      }
    );
  }, []);

  const handleAddWaypoint = useCallback((name: string, color?: string) => {
    engineRef.current?.addWaypoint(name, color);
    const user = authUserRef.current;
    if (user) {
      const current = hudRef.current;
      void persistCloudWaypoint(user, {
        seed: current.seed,
        dimension: current.dimension,
        name,
        x: current.x,
        y: current.y,
        z: current.z,
        color,
      });
    }
  }, []);

  const handleAddWaypointAt = useCallback(
    (name: string, x: number, z: number, color?: string) => {
      engineRef.current?.addWaypointAt(name, x, z, color);
      const user = authUserRef.current;
      if (user) {
        const current = hudRef.current;
        void persistCloudWaypoint(user, {
          seed: current.seed,
          dimension: current.dimension,
          name,
          x,
          y: current.y,
          z,
          color,
        });
      }
    },
    [],
  );

  const handleRemoveWaypoint = useCallback((id: string) => {
    engineRef.current?.removeWaypoint(id);
    setTrackedWaypoint((prev: any) => (prev?.id === id ? null : prev));
  }, []);

  const handleClearTrackedWaypoint = useCallback(() => {
    setTrackedWaypoint(null);
  }, []);

  const handleTeleport = useCallback((x: number, y: number, z: number) => {
    engineRef.current?.teleportTo(x, y, z);
  }, []);

  const handleConnectMultiplayer = useCallback(async (roomId: string, playerName: string, isPublic = true) => {
    await engineRef.current?.connectMultiplayer(roomId, playerName, isPublic);
  }, []);

  const handleDisconnectMultiplayer = useCallback(() => {
    engineRef.current?.disconnectMultiplayer();
  }, []);

  const handleTeleportToPlayer = useCallback((x: number, y: number, z: number, dimension: DimensionId) => {
    engineRef.current?.teleportToPlayer(x, y, z, dimension);
  }, []);

  const handleGiveCreativeItem = useCallback((id: BlockId) => {
    engineRef.current?.giveCreativeItem(id);
  }, []);

  const handleRespawn = useCallback(() => {
    engineRef.current?.respawnPlayer();
  }, []);

  const handleRespawnWithDeathPin = useCallback(() => {
    const death = hudRef.current.lastDeathPos;
    if (death) {
      const pinName = `Смерть (${death.x}, ${death.z})`;
      engineRef.current?.addWaypointAt(pinName, death.x, death.z, '#ef4444');
      setTrackedWaypoint({
        id: `death-${death.x}-${death.z}`,
        name: pinName,
        x: death.x,
        y: death.y,
        z: death.z,
        dimension: death.dimension,
        color: '#ef4444',
      });
    }
    engineRef.current?.respawnPlayer();
  }, []);


  return {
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
  };
}
