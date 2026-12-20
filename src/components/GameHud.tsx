import { memo } from 'react';
import { computeLowHealthUrgency } from '../game/gameplayPolish';
import { type HudSnapshot, type MinimapData } from '../engine/MinecraftEngine';
import { type TrackedWaypointTarget } from '../game/waypointNav';
import { HudCornerPanels } from './hudParts/HudCornerPanels';
import { HudHotbar } from './hudParts/HudHotbar';
import { HudTopOverlays } from './hudParts/HudTopOverlays';

interface GameHudProps {
  hud: HudSnapshot;
  touchControlsEnabled: boolean;
  minimapVisible: boolean;
  coordsVisible: boolean;
  blockInspectorVisible: boolean;
  trackedWaypoint?: TrackedWaypointTarget | null;
  onClearTrackedWaypoint?: () => void;
  getMinimapData: () => MinimapData | null;
  onToggleTouchControls: () => void;
  onToggleCameraView: () => void;
  onSelectSlot: (idx: number) => void;
  onSwapOffhand: () => void;
  onOpenInventory: () => void;
  onOpenWorldMap: () => void;
  onOpenMultiplayer: () => void;
  onOpenGoogleDrive: () => void;
  onOpenIntegrations: () => void;
  onOpenGoogleMaps?: () => void;
  onOpenGeoExplorer?: () => void;
  onStartGeoDemo?: () => void;
  onOpenChat: () => void;
  onOpenQuestJournal?: () => void;
  onTrackNearestDungeon?: () => void;
  onToggleMute: () => void;
  onPause: () => void;
}

/**
 * Classic Minecraft Java Edition 1.21.2 Pixel HUD orchestrator.
 * Composes modular hudParts with zero backdrop-blur, zero pills, and zero pulsing dots.
 */
export const GameHud = memo(function GameHud({
  hud,
  touchControlsEnabled,
  minimapVisible,
  coordsVisible,
  blockInspectorVisible,
  trackedWaypoint,
  onClearTrackedWaypoint,
  getMinimapData,
  onToggleTouchControls,
  onToggleCameraView,
  onSelectSlot,
  onSwapOffhand,
  onOpenInventory,
  onOpenMultiplayer,
  onOpenGoogleDrive,
  onOpenIntegrations,
  onOpenGoogleMaps,
  onOpenGeoExplorer,
  onStartGeoDemo,
  onOpenChat,
  onOpenQuestJournal,
  onTrackNearestDungeon,
  onToggleMute,
  onPause,
}: GameHudProps) {
  const lowHealthUrgency = computeLowHealthUrgency(hud.hp, hud.maxHp, hud.mode);

  return (
    <div className="fixed inset-0 z-20 pointer-events-none select-none">
      <HudTopOverlays
        hud={hud}
        lowHealthUrgency={lowHealthUrgency}
        blockInspectorVisible={blockInspectorVisible}
        coordsVisible={coordsVisible}
      />

      <HudCornerPanels
        hud={hud}
        touchControlsEnabled={touchControlsEnabled}
        minimapVisible={minimapVisible}
        coordsVisible={coordsVisible}
        trackedWaypoint={trackedWaypoint}
        onClearTrackedWaypoint={onClearTrackedWaypoint}
        getMinimapData={getMinimapData}
        onToggleTouchControls={onToggleTouchControls}
        onToggleCameraView={onToggleCameraView}
        onOpenInventory={onOpenInventory}
        onOpenMultiplayer={onOpenMultiplayer}
        onOpenGoogleDrive={onOpenGoogleDrive}
        onOpenIntegrations={onOpenIntegrations}
        onOpenGoogleMaps={onOpenGoogleMaps}
        onOpenGeoExplorer={onOpenGeoExplorer}
        onStartGeoDemo={onStartGeoDemo}
        onOpenChat={onOpenChat}
        onOpenQuestJournal={onOpenQuestJournal}
        onTrackNearestDungeon={onTrackNearestDungeon}
        onToggleMute={onToggleMute}
        onPause={onPause}
      />

      <HudHotbar
        hud={hud}
        lowHealthUrgency={lowHealthUrgency}
        onSelectSlot={onSelectSlot}
        onSwapOffhand={onSwapOffhand}
      />
    </div>
  );
});
