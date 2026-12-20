import { mineAiRuntime } from '../services/mineAiEngine';
import { Suspense } from 'react';
import { GameHud } from '../components/GameHud';
import { TitleScreen } from '../components/TitleScreen';
import { STORY_QUESTS } from '../game/quests';
import type { DecisionMode } from '../services/geminiDecisions';
import {
  AdvancementsModal, AnvilModal, BeaconModal, BrewingModal, ChatConsole, ChestModal,
  CommandPaletteModal, ControlsModal, DebugOverlay, EnchantModal, FurnaceModal, GameOverModal,
  GeoExplorerModal, GmailModal, GoogleDriveModal, GoogleMapsModal, GoogleSheetsModal,
  GoogleWorkspaceModal, InventoryModal, MobileControls, MultiplayerModal, NeoJournalModal,
  PauseModal, PhotoModeOverlay, QuestJournalModal, RustCanaryModal, GeminiDecisionsModal,
  MineAiModal, SmithingModal, TradeModal, WorldMapModal, WorldsModal,
} from './lazyModals';

export function AppOverlays({ ctx }: { ctx: any }) {
  const {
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
    handleToggleTouchControls, handleToggleMinimap, handleStart, handleContinue, handleSelectSlot,
    handleOpenInventory, handleOpenWorldMap, handleOpenMultiplayer, handleOpenMultiplayerFromTitle,
    handleOpenGoogleDrive, handleOpenGoogleSheets, handleOpenGmail, handleOpenGoogleMaps,
    handleBuildGeoWorld, handleStartGeoDemo, handleOpenGeoExplorer, handleCloseGeoExplorer,
    handleTrackGeoPlace, handleTeleportGeoPlace, handleToggleGeoAerialTour, handleToggleUltraAsset,
    handleOpenChatFromPause, handleOpenWorkspace, handleOpenGmailWithRecipient, handleImportWaypoints,
    handleExportWorld, handleImportWorld, handleCaptureScreenshot, handleOpenChat, handleCloseChat,
    handleSendChat, handleToggleMute, handleChangeAudioVolume, handleToggleSound2, handlePause,
    handleResume, handleSave, handleChangeMode, handleChangeDifficulty, handleSetGameRule,
    handleSetTime, handleSetWeather, handleToggleCameraView, handleSmelt, handleChangeRenderDistance,
    handleChangeGraphicsQuality, handleChangeShaderMode, handleChangeColorGrade, handleUpdatePlayerSettings,
    handleVillagerTrade, handleReturnToTitle, handleUpdateInventory, handleUpdateOffhand,
    handleSwapOffhand, handleVirtualMove, handleVirtualJump, handleVirtualSprint, handleVirtualSneak,
    handleVirtualMine, handleVirtualUse, handleUpdateArmor, handleUpdateChest, handleEnchantSlot,
    handleAnvilForge, handleBeaconEffect, handleSmithingUpgrade, handleOpenQuestJournal,
    handleBrewingAction, handleSelectTrackedQuest, handleClaimQuestReward, handleTrackNearestDungeon,
    handleTeleportNearestDungeon, handleGenerateDynamicContract, handleSampleWorldMap,
    handleAddWaypoint, handleAddWaypointAt, handleRemoveWaypoint, handleClearTrackedWaypoint,
    handleTeleport, handleConnectMultiplayer, handleDisconnectMultiplayer, handleTeleportToPlayer,
    handleGiveCreativeItem, handleRespawn, handleRespawnWithDeathPin, handleOpenGeminiDecisions,
    handleOpenMineAi, handleExecuteMineAiSignal, handleCompanionAction, handleExecutePlanStep, handleExecuteDecisionAction, runLiveDecisionPulse, getMinimapData, setGeoExplorerOpen, buildLiveDecisionTelemetry, handleRecordDecision, handleCaptureDecisionSnapshot, handleApplyDirectorAction,
    handleApplyDecisionAction, handleCloseDecisionModal, handleChangeDecisionMode,
    handleToggleAutoDirector, handleToggleChatShield, handleLaunchRustSeed, handleSelectServiceToken,
    backupCurrentWorldToCloud, setHud, hudRef, setServiceTokens,
  } = ctx;
  return (
    <main className="relative w-full h-full overflow-hidden bg-[#7db5ff] touch-game-surface">
      {mapsQuotaExceeded && (
        <div
          className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm"
          role="alert"
          data-testid="gmp-quota-banner"
        >
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {/* Isolated WebGL canvas container (never re-mounted on HUD updates) */}
      <div
        ref={canvasMountRef}
        data-testid="voxel-canvas"
        className="fixed inset-0 w-full h-full touch-game-surface"
      />

      {/* Brutal Forged Bedrock Startup Preload Screen: zero AI slop, hard chiseled voxel iron */}
      {!hud.preloadProgress.ready && (
        <div
          data-testid="preload-screen"
          className="fixed inset-0 z-[100] flex flex-col items-center justify-center px-5 select-none mc-brutal-bg text-[#f2f2f0]"
        >
          <div className="relative w-full max-w-[560px] mc-brutal-slab p-7 sm:p-8">
            {/* 4 Riveted Iron Corner Bolts */}
            <div className="pointer-events-none absolute top-2.5 left-2.5 w-2.5 h-2.5 bg-[#46464d] border border-[#050506]" />
            <div className="pointer-events-none absolute top-2.5 right-2.5 w-2.5 h-2.5 bg-[#46464d] border border-[#050506]" />
            <div className="pointer-events-none absolute bottom-2.5 left-2.5 w-2.5 h-2.5 bg-[#46464d] border border-[#050506]" />
            <div className="pointer-events-none absolute bottom-2.5 right-2.5 w-2.5 h-2.5 bg-[#46464d] border border-[#050506]" />

            <div className="flex items-end justify-between gap-4 pb-4">
              <h1
                className="font-pixel text-3xl sm:text-4xl font-black tracking-[0.08em] text-[#f4f4ef] uppercase leading-none"
                style={{ textShadow: '4px 4px 0 #050506, -1px -1px 0 #48484f' }}
              >
                MINECRAFT
              </h1>
              <div
                data-testid="preload-percent"
                className="font-mono text-2xl sm:text-3xl font-black tabular-nums text-[#f0f0eb] leading-none tracking-tight"
                style={{ textShadow: '3px 3px 0 #050506' }}
              >
                {hud.preloadProgress.percent}%
              </div>
            </div>

            {/* Heavy Forged Crimson Divider */}
            <div className="h-1.5 w-full bg-[#a82424] border-y border-[#050506] mb-6" />

            {/* Blunt Raw Stage Readout */}
            <div className="mb-3 flex items-baseline justify-between gap-3">
              <span className="font-mono text-xs sm:text-sm font-bold uppercase tracking-wide text-[#f0f0eb] truncate">
                {hud.preloadProgress.stage}
              </span>
              <span className="font-mono text-xs text-[#9c9ca6] truncate max-w-[46%] text-right shrink-0">
                {hud.preloadProgress.detail}
              </span>
            </div>

            {/* 20-Block Hard-Edged Segmented Voxel Forge Bar */}
            <div
              data-testid="preload-progress-bar"
              className="grid grid-cols-20 gap-1 bg-[#080809] border-4 border-[#040405] p-1.5 shadow-[inset_2px_2px_0_#000000,inset_-2px_-2px_0_#2b2b30]"
            >
              {Array.from({ length: 20 }).map((_, idx) => {
                const filledCount = Math.max(1, Math.round((hud.preloadProgress.percent / 100) * 20));
                const filled = idx < filledCount;
                const complete = hud.preloadProgress.percent >= 100;
                return (
                  <div
                    key={idx}
                    className={`h-5 ${
                      filled
                        ? complete
                          ? 'bg-[#4f8f34] border-t-2 border-l border-[#86c963] border-b-2 border-r border-[#234516]'
                          : 'bg-[#b92929] border-t-2 border-l border-[#ef5350] border-b-2 border-r border-[#5c1111]'
                        : 'bg-[#17171a] border border-[#232328]'
                    }`}
                  />
                );
              })}
            </div>

            <div className="mt-4 flex items-center justify-between font-mono text-[11px] text-[#7a7a85] uppercase tracking-wider">
              <span>RUST V1.5 STABLE · 512 ЧАНКОВ</span>
              <span>
                {hud.ultraAssets.texturesPbrTier} PBR · {hud.ultraAssets.modelsLoaded}/{hud.ultraAssets.modelsTotal} GLB
              </span>
            </div>
          </div>
        </div>
      )}

      {hud.preloadProgress.ready && hud.appState === 'title' && (
        <TitleScreen
          initialMode={hud.mode}
          initialSeed={hud.seed}
          initialDifficulty={hud.difficulty}
          initialWorldPreset={hud.worldPreset}
          hasSave={saveExists}
          onStart={handleStart}
          onContinue={handleContinue}
          onStartGeoDemo={handleStartGeoDemo}
          onOpenWorlds={handleOpenWorlds}
          onOpenMultiplayer={handleOpenMultiplayerFromTitle}
          onOpenRustCanary={() => setRustCanaryOpen(true)}
          onOpenGeminiDecisions={() => handleOpenGeminiDecisions('world_director')}
          onOpenMineAi={handleOpenMineAi}
          onOpenGoogleDrive={handleOpenGoogleDrive}
          onOpenIntegrations={handleOpenWorkspace}
        />
      )}

      {/* F2 Instant Screenshot Shutter Flash */}
      {screenshotFlash && (
        <div
          className="fixed inset-0 z-50 pointer-events-none bg-white/70 transition-opacity duration-150"
          aria-hidden="true"
        />
      )}

      {hud.preloadProgress.ready &&
        !cinematicHudHidden &&
        !photoModeOpen &&
        (hud.appState === 'playing' ||
          hud.appState === 'inventory' ||
          hud.appState === 'furnace' ||
          hud.appState === 'chest' ||
          hud.appState === 'enchant' ||
          hud.appState === 'trade' ||
          hud.appState === 'anvil' ||
          hud.appState === 'beacon' ||
          hud.appState === 'smithing' ||
          hud.appState === 'brewing' ||
          hud.appState === 'quests' ||
          hud.appState === 'advancements' ||
          hud.appState === 'multiplayer' ||
          hud.appState === 'gdrive' ||
          hud.appState === 'gsheets' ||
          hud.appState === 'gmail' ||
          hud.appState === 'gmaps' ||
          hud.appState === 'workspace') && (
          <GameHud
            hud={hud}
            touchControlsEnabled={touchControlsEnabled}
            minimapVisible={minimapVisible}
            coordsVisible={coordsVisible}
            blockInspectorVisible={blockInspectorVisible}
            trackedWaypoint={trackedWaypoint}
            onClearTrackedWaypoint={handleClearTrackedWaypoint}
            getMinimapData={getMinimapData}
            onToggleTouchControls={handleToggleTouchControls}
            onToggleCameraView={handleToggleCameraView}
            onSelectSlot={handleSelectSlot}
            onSwapOffhand={handleSwapOffhand}
            onOpenInventory={handleOpenInventory}
            onOpenWorldMap={handleOpenWorldMap}
            onOpenMultiplayer={handleOpenMultiplayer}
            onOpenGoogleDrive={handleOpenGoogleDrive}
            onOpenIntegrations={handleOpenWorkspace}
            onOpenGoogleMaps={handleOpenGoogleMaps}
            onOpenGeoExplorer={handleOpenGeoExplorer}
            onStartGeoDemo={handleStartGeoDemo}
            onOpenChat={handleOpenChat}
            onOpenQuestJournal={handleOpenQuestJournal}
            onTrackNearestDungeon={handleTrackNearestDungeon}
            onToggleMute={handleToggleMute}
            onPause={handlePause}
          />
        )}

      <Suspense fallback={null}>
        {debugOverlayVisible && !photoModeOpen && hud.appState === 'playing' && (
          <DebugOverlay
            hud={hud}
            hasTrackedWaypoint={Boolean(trackedWaypoint)}
            hasStatusEffects={
              hud.statusEffects.length > 0 ||
              hud.activeBeacon !== null ||
              hud.conduitActive ||
              hud.heroOfVillage
            }
          />
        )}

        {photoModeOpen && hud.appState === 'playing' && (
          <PhotoModeOverlay
            timeOfDay={hud.timeOfDay}
            weather={hud.weather}
            fov={photoFov}
            cameraView={hud.cameraView}
            shaderMode={hud.shaderMode}
            colorGrade={hud.colorGrade}
            onChangeTime={handlePhotoTimeChange}
            onChangeWeather={handlePhotoWeatherChange}
            onChangeFov={handlePhotoFovChange}
            onChangeShaderMode={handleChangeShaderMode}
            onChangeColorGrade={handleChangeColorGrade}
            onToggleCameraView={handleToggleCameraView}
            onCapturePhoto={handleQuickScreenshot}
            onClose={handleClosePhotoMode}
          />
        )}

        {commandPaletteOpen && hud.appState === 'playing' && (
          <CommandPaletteModal
            undoDepth={hud.undoDepth}
            onExecute={handleExecutePaletteAction}
            onClose={() => setCommandPaletteOpen(false)}
          />
        )}

        {neoJournalOpen && hud.appState === 'playing' && (
          <NeoJournalModal
            hud={hud}
            onClose={() => setNeoJournalOpen(false)}
            onOpenPalette={() => setCommandPaletteOpen(true)}
          />
        )}

        {!cinematicHudHidden && !photoModeOpen && hud.appState === 'playing' && (
          <ChatConsole
            open={hud.chatOpen}
            messages={hud.chatMessages}
            chatShieldEnabled={chatShieldEnabled}
            onToggleChatShield={() => setChatShieldEnabled((v: boolean) => !v)}
            onSubmit={handleSendChat}
            onClose={handleCloseChat}
          />
        )}

        {!cinematicHudHidden &&
          !photoModeOpen &&
          hud.appState === 'playing' &&
          (autoDirectorEnabled || decisionPulseActive) && (
            <div
              data-testid="decision-live-hud"
              className="fixed top-3 right-3 z-30 pointer-events-none bg-[#121214]/92 border-2 border-[#a82424] px-2.5 py-1 font-pixel text-[10px] text-[#f5f5f2] shadow-[3px_3px_0_#050506]"
            >
              {decisionPulseActive
                ? 'DECISION 2 · ОПРОС…'
                : 'DECISION 2 · АВТО [V]'}
            </div>
          )}

        {!cinematicHudHidden &&
          !photoModeOpen &&
          !mineAiOpen &&
          hud.appState === 'playing' &&
          mineAiBanner && (
            <div
              data-testid="mineai-proactive-banner"
              className="fixed top-14 right-3 z-30 w-[290px] max-w-[calc(100vw-24px)] bg-[#141418] border-2 border-[#4f8f34] p-2.5 text-[#f2f2f0] shadow-[4px_4px_0_#050506]"
            >
              <div className="flex items-center justify-between gap-2 pb-1 border-b border-[#2c2c34]">
                <span className="font-pixel text-[10px] text-[#7fe066] uppercase tracking-wider">
                  MineAI · Импульс
                </span>
                <button
                  type="button"
                  onClick={() => mineAiRuntime.dismissActiveBanner()}
                  className="font-mono text-[10px] text-[#9c9ca8] hover:text-white cursor-pointer px-1"
                  aria-label="Скрыть импульс MineAI"
                >
                  ✕
                </button>
              </div>
              <div className="mt-1.5 font-pixel text-[11px] text-white leading-snug">
                {mineAiBanner.title}
              </div>
              <p className="mt-1 font-mono text-[10px] text-[#b4b4c0] leading-snug">
                {mineAiBanner.reason}
              </p>
              <div className="mt-2 flex items-center gap-1.5">
                <button
                  type="button"
                  data-testid="mineai-banner-apply"
                  onClick={() => handleExecuteMineAiSignal(mineAiBanner)}
                  className="mc-btn-primary flex-1 py-1 px-2 font-pixel text-[10px] cursor-pointer whitespace-nowrap"
                >
                  {mineAiBanner.actionLabel}
                </button>
                <button
                  type="button"
                  onClick={handleOpenMineAi}
                  className="mc-btn py-1 px-2 font-pixel text-[10px] cursor-pointer whitespace-nowrap"
                >
                  Студия
                </button>
              </div>
            </div>
          )}

      {hud.appState === 'playing' && touchControlsEnabled && (
        <MobileControls
          flying={hud.flying}
          creative={hud.mode === 'creative'}
          onMoveChange={handleVirtualMove}
          onJumpChange={handleVirtualJump}
          onSprintToggle={handleVirtualSprint}
          onSneakChange={handleVirtualSneak}
          onMineChange={handleVirtualMine}
          onPlaceUse={handleVirtualUse}
        />
      )}

      {hud.appState === 'inventory' && (
        <InventoryModal
          mode={hud.mode}
          inventory={hud.inventory}
          offhandSlot={hud.offhandSlot}
          armor={hud.armor}
          usingCraftingTable={hud.usingCraftingTable}
          onUpdateInventory={handleUpdateInventory}
          onUpdateOffhand={handleUpdateOffhand}
          onUpdateArmor={handleUpdateArmor}
          onGiveCreativeItem={handleGiveCreativeItem}
          onClose={handleResume}
        />
      )}

      {hud.appState === 'furnace' && (
        <FurnaceModal
          inventory={hud.inventory}
          onSmelt={handleSmelt}
          onClose={handleResume}
        />
      )}

      {hud.appState === 'chest' && hud.activeChestSlots && (
        <ChestModal
          chestSlots={hud.activeChestSlots}
          inventory={hud.inventory}
          onUpdate={handleUpdateChest}
          onClose={handleResume}
        />
      )}

      {hud.appState === 'enchant' && (
        <EnchantModal
          inventory={hud.inventory}
          xpLevel={hud.xpLevel}
          creative={hud.mode === 'creative'}
          nearbyBookshelves={hud.activeEnchantBookshelves}
          onEnchantSlot={handleEnchantSlot}
          onClose={handleResume}
        />
      )}

      {hud.appState === 'trade' && (
        <TradeModal
          inventory={hud.inventory}
          creative={hud.mode === 'creative'}
          heroOfVillage={hud.heroOfVillage}
          onTrade={handleVillagerTrade}
          onClose={handleResume}
        />
      )}

      {hud.appState === 'anvil' && (
        <AnvilModal
          inventory={hud.inventory}
          xpLevel={hud.xpLevel}
          creative={hud.mode === 'creative'}
          onForge={handleAnvilForge}
          onClose={handleResume}
        />
      )}

      {hud.appState === 'beacon' && hud.activeBeacon && (
        <BeaconModal
          x={hud.activeBeacon.x}
          y={hud.activeBeacon.y}
          z={hud.activeBeacon.z}
          tier={hud.activeBeacon.tier}
          skyClear={hud.activeBeacon.skyClear}
          currentEffect={hud.activeBeacon.effect}
          onSelectEffect={handleBeaconEffect}
          onClose={handleResume}
        />
      )}

      {hud.appState === 'smithing' && (
        <SmithingModal
          inventory={hud.inventory}
          mode={hud.mode}
          onUpgrade={handleSmithingUpgrade}
          onClose={handleResume}
        />
      )}

      {hud.appState === 'brewing' && hud.activeBrewingStand && (
        <BrewingModal
          stand={hud.activeBrewingStand}
          inventory={hud.inventory}
          creative={hud.mode === 'creative'}
          onAction={handleBrewingAction}
          onClose={handleResume}
        />
      )}

      {hud.appState === 'quests' && (
        <QuestJournalModal
          questState={hud.questState}
          nearestDungeon={hud.nearestDungeon}
          discoveredDungeonsCount={hud.discoveredDungeonsCount}
          generatingContract={generatingContract}
          onSelectTrackedQuest={handleSelectTrackedQuest}
          onClaimReward={handleClaimQuestReward}
          onGenerateContract={handleGenerateDynamicContract}
          onTrackNearestDungeon={handleTrackNearestDungeon}
          onTeleportNearestDungeon={handleTeleportNearestDungeon}
          onClose={handleResume}
        />
      )}

      {hud.appState === 'worldmap' && (
        <WorldMapModal
          dimension={hud.dimension}
          playerX={Math.round(hud.x)}
          playerY={Math.round(hud.y)}
          playerZ={Math.round(hud.z)}
          headingDeg={hud.headingDeg}
          waypoints={hud.waypoints}
          trackedWaypointId={trackedWaypoint?.id ?? null}
          remotePlayers={hud.multiplayer.players}
          sampleMap={handleSampleWorldMap}
          onAddWaypoint={handleAddWaypoint}
          onAddWaypointAt={handleAddWaypointAt}
          onRemoveWaypoint={handleRemoveWaypoint}
          onTrackWaypoint={setTrackedWaypoint}
          onTeleport={handleTeleport}
          geoPlaceName={hud.geoLocation?.placeName ?? null}
          onOpenGoogleMaps={handleOpenGoogleMaps}
          onClose={handleResume}
        />
      )}

      {hud.appState === 'advancements' && (
        <AdvancementsModal
          unlockedIds={hud.unlockedAdvancementIds}
          blocksMined={hud.blocksMined}
          blocksPlaced={hud.blocksPlaced}
          mobsDefeated={hud.mobsDefeated}
          dayCount={hud.dayCount}
          seed={hud.seed}
          stats={hud.stats}
          onClose={handleResume}
        />
      )}

      {hud.appState === 'multiplayer' && (
        <MultiplayerModal
          authUser={authUser}
          authReady={authReady}
          connected={hud.multiplayer.connected}
          roomId={hud.multiplayer.roomId}
          roomSeed={hud.multiplayer.roomSeed}
          playerName={hud.multiplayer.playerName}
          errorMessage={hud.multiplayer.errorMessage}
          players={hud.multiplayer.players}
          onConnect={handleConnectMultiplayer}
          onDisconnect={handleDisconnectMultiplayer}
          onTeleportToPlayer={handleTeleportToPlayer}
          onClose={handleResume}
        />
      )}

      {hud.appState === 'gdrive' && (
        <GoogleDriveModal
          authUser={authUser}
          accessToken={serviceTokens.drive ?? null}
          currentSeed={hud.seed}
          currentDay={hud.dayCount}
          isPlayingWorld={true}
          onExportWorld={handleExportWorld}
          onImportWorld={handleImportWorld}
          onCaptureScreenshot={handleCaptureScreenshot}
          onClose={handleResume}
        />
      )}

      {hud.appState === 'gsheets' && (
        <GoogleSheetsModal
          authUser={authUser}
          accessToken={serviceTokens.sheets ?? null}
          worldStats={{
            seed: hud.seed,
            mode: hud.mode,
            dimension: hud.dimension,
            dayCount: hud.dayCount,
            biome: hud.biome,
            x: hud.x,
            y: hud.y,
            z: hud.z,
            blocksMined: hud.blocksMined,
            blocksPlaced: hud.blocksPlaced,
            mobsDefeated: hud.mobsDefeated,
            xpLevel: hud.xpLevel,
            advancementsUnlocked: hud.advancementsUnlocked,
            advancementsTotal: hud.advancementsTotal,
          }}
          inventory={hud.inventory}
          offhandSlot={hud.offhandSlot}
          waypoints={hud.waypoints}
          onImportWaypoints={handleImportWaypoints}
          onBackToIntegrations={handleOpenWorkspace}
          onClose={handleResume}
        />
      )}

      {hud.appState === 'gmail' && (
        <GmailModal
          authUser={authUser}
          accessToken={serviceTokens.gmail ?? null}
          initialRecipient={gmailInitialRecipient}
          worldContext={{
            seed: hud.seed,
            mode: hud.mode,
            dimension: hud.dimension,
            dayCount: hud.dayCount,
            biome: hud.biome,
            x: hud.x,
            y: hud.y,
            z: hud.z,
            blocksMined: hud.blocksMined,
            blocksPlaced: hud.blocksPlaced,
            mobsDefeated: hud.mobsDefeated,
            xpLevel: hud.xpLevel,
            advancementsUnlocked: hud.advancementsUnlocked,
            advancementsTotal: hud.advancementsTotal,
            roomId: hud.multiplayer.roomId,
            connectedMultiplayer: hud.multiplayer.connected,
            inviteUrl:
              typeof window !== 'undefined'
                ? `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(hud.multiplayer.roomId || 'SURVIVAL-1')}`
                : '',
            waypoints: hud.waypoints,
          }}
          onBackToIntegrations={handleOpenWorkspace}
          onClose={handleResume}
        />
      )}

      {hud.appState === 'gmaps' && (
        <GoogleMapsModal
          currentSeed={hud.seed}
          currentMode={hud.mode}
          isPlayingWorld={true}
          onBuildGeoWorld={handleBuildGeoWorld}
          onStartGeoDemo={handleStartGeoDemo}
          onAddWaypointFromMap={handleAddWaypoint}
          onBackToIntegrations={handleOpenWorkspace}
          onClose={handleResume}
        />
      )}

      {hud.appState === 'workspace' && (
        <GoogleWorkspaceModal
          authUser={authUser}
          serviceTokens={serviceTokens}
          worldContext={{
            seed: hud.seed,
            mode: hud.mode,
            dimension: hud.dimension,
            dayCount: hud.dayCount,
            biome: hud.biome,
            x: hud.x,
            y: hud.y,
            z: hud.z,
            blocksMined: hud.blocksMined,
            blocksPlaced: hud.blocksPlaced,
            mobsDefeated: hud.mobsDefeated,
            xpLevel: hud.xpLevel,
            advancementsUnlocked: hud.advancementsUnlocked,
            advancementsTotal: hud.advancementsTotal,
            roomId: hud.multiplayer.roomId,
            inviteUrl:
              typeof window !== 'undefined'
                ? `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(hud.multiplayer.roomId || 'SURVIVAL-1')}`
                : '',
            waypoints: hud.waypoints,
          }}
          onOpenSheets={handleOpenGoogleSheets}
          onOpenGmail={handleOpenGmail}
          onOpenMaps={handleOpenGoogleMaps}
          onOpenGmailWithRecipient={handleOpenGmailWithRecipient}
          onClose={handleResume}
        />
      )}

      {hud.appState === 'paused' && (
        <PauseModal
          hud={hud}
          touchControlsEnabled={touchControlsEnabled}
          minimapVisible={minimapVisible}
          coordsVisible={coordsVisible}
          blockInspectorVisible={blockInspectorVisible}
          onToggleTouchControls={handleToggleTouchControls}
          onToggleCameraView={handleToggleCameraView}
          onToggleMinimap={handleToggleMinimap}
          onToggleCoords={handleToggleCoords}
          onToggleBlockInspector={handleToggleBlockInspector}
          onOpenControls={handleOpenControls}
          onOpenWorldMap={handleOpenWorldMap}
          onOpenAdvancements={handleOpenAdvancements}
          onOpenWorlds={handleOpenWorlds}
          onOpenMultiplayer={handleOpenMultiplayer}
          onOpenRustCanary={() => setRustCanaryOpen(true)}
          onOpenGeminiDecisions={() => handleOpenGeminiDecisions('world_director')}
          onOpenMineAi={handleOpenMineAi}
          autoDirectorEnabled={autoDirectorEnabled}
          onOpenGoogleDrive={handleOpenGoogleDrive}
          onOpenIntegrations={handleOpenWorkspace}
          onOpenGoogleMaps={handleOpenGoogleMaps}
          onOpenChat={handleOpenChatFromPause}
          onOpenGeoExplorer={handleOpenGeoExplorer}
          onStartGeoDemo={handleStartGeoDemo}
          onSetWeather={handleSetWeather}
          onToggleMute={handleToggleMute}
          onChangeAudioVolume={handleChangeAudioVolume}
          onToggleSound2={handleToggleSound2}
          onResume={handleResume}
          onSave={handleSave}
          onChangeMode={handleChangeMode}
          onChangeDifficulty={handleChangeDifficulty}
          onSetGameRule={handleSetGameRule}
          onSetTime={handleSetTime}
          onChangeGraphicsQuality={handleChangeGraphicsQuality}
          onChangeShaderMode={handleChangeShaderMode}
          onChangeRenderDistance={handleChangeRenderDistance}
          onToggleUltraAsset={handleToggleUltraAsset}
          onUpdatePlayerSettings={handleUpdatePlayerSettings}
          onReturnToTitle={handleReturnToTitle}
        />
      )}

        {geoExplorerOpen && hud.geoLocation && hud.appState === 'playing' && (
          <GeoExplorerModal
            geo={hud.geoLocation}
            onTrackPlace={handleTrackGeoPlace}
            onTeleportPlace={handleTeleportGeoPlace}
            onToggleAerialTour={handleToggleGeoAerialTour}
            onOpenMaps={() => {
              setGeoExplorerOpen(false);
              handleOpenGoogleMaps();
            }}
            onClose={handleCloseGeoExplorer}
          />
        )}

        {hud.appState === 'gameover' && (
          <GameOverModal
            hud={hud}
            onRespawn={handleRespawn}
            onRespawnWithDeathPin={handleRespawnWithDeathPin}
            onReturnToTitle={handleReturnToTitle}
          />
        )}

        {worldsOpen && (
          <WorldsModal
            isPlayingWorld={hud.appState !== 'title'}
            currentSeed={hud.seed}
            currentMode={hud.mode}
            activeWorldId={activeWorldId}
            activeWorldName={activeWorldName}
            onExportCurrentWorld={handleExportWorld}
            onStartNewWorld={handleStartNewWorldFromSlots}
            onLoadWorldSlot={handleLoadWorldSlot}
            onWorldSaved={(meta) => {
              setActiveWorldId(meta.id);
              setActiveWorldName(meta.name);
              setSaveExists(true);
            }}
            onClose={handleCloseWorlds}
          />
        )}

        {controlsOpen && <ControlsModal onClose={handleCloseControls} />}

        {rustCanaryOpen && hud.preloadProgress.ready && (
          <RustCanaryModal
            initialSeed={hud.seed}
            isPlaying={hud.appState !== 'title'}
            onLaunchWithSeed={(seed) => handleStart(hud.mode, seed, hud.difficulty, hud.worldPreset)}
            onClose={() => setRustCanaryOpen(false)}
          />
        )}

        {geminiDecisionsOpen && (
          <GeminiDecisionsModal
            initialMode={geminiDecisionsMode}
            isPlaying={hud.appState !== 'title'}
            telemetry={buildLiveDecisionTelemetry()}
            autoDirectorEnabled={autoDirectorEnabled}
            chatShieldEnabled={chatShieldEnabled}
            history={decisionHistory}
            onToggleAutoDirector={() => setAutoDirectorEnabled((v: boolean) => !v)}
            onToggleChatShield={() => setChatShieldEnabled((v: boolean) => !v)}
            onRecordDecision={handleRecordDecision}
            onCaptureSnapshot={handleCaptureDecisionSnapshot}
            onApplyDirectorAction={handleApplyDirectorAction}
            onLaunchSeed={(seedText, creative) =>
              handleStart(creative ? 'creative' : 'survival', seedText, hud.difficulty, hud.worldPreset)
            }
            onSendSafeChat={(msg) => engineRef.current?.sendChatOrCommand(msg)}
            onClose={() => setGeminiDecisionsOpen(false)}
          />
        )}

        {mineAiOpen && hud.preloadProgress.ready && (
          <MineAiModal
            isPlaying={hud.appState !== 'title'}
            telemetry={buildLiveDecisionTelemetry()}
            onExecuteSignal={handleExecuteMineAiSignal}
            onCompanionAction={handleCompanionAction}
            onExecutePlanStep={handleExecutePlanStep}
            onOpenGeminiDecisions={() => {
              setMineAiOpen(false);
              handleOpenGeminiDecisions('world_director');
            }}
            onClose={() => setMineAiOpen(false)}
          />
        )}
      </Suspense>
    </main>
  );
}
