import { memo, useEffect, useRef, useState } from 'react';
import { BEACON_EFFECTS } from '../../game/beacon';
import { formatCoordinates } from '../../game/hudPrefs';
import { tBeaconEffect, tDimension, tEffect, tItemName } from '../../game/i18n';
import { formatComboLabelRu } from '../../game/neoCombat';
import { getActiveQuestSummary } from '../../game/quests';
import { getStatusEffectAccent } from '../../game/statusEffects';
import { computeWaypointNavigation, type TrackedWaypointTarget } from '../../game/waypointNav';
import { type HudSnapshot, type MinimapData } from '../../engine/MinecraftEngine';
import { formatLatLngRu } from '../../services/googleMapsHelpers';
import { ItemIcon } from '../ItemIcon';
import { Minimap } from '../Minimap';

interface HudCornerPanelsProps {
  hud: HudSnapshot;
  touchControlsEnabled: boolean;
  minimapVisible: boolean;
  coordsVisible: boolean;
  trackedWaypoint?: TrackedWaypointTarget | null;
  onClearTrackedWaypoint?: () => void;
  getMinimapData: () => MinimapData | null;
  onToggleTouchControls: () => void;
  onToggleCameraView: () => void;
  onOpenInventory: () => void;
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
 * Corner HUD panels, classic inverted crosshair + Java 1.21.2 attack cooldown bar,
 * advancement toast, collapsible quest tracker, and floating pickup feed.
 * Zero backdrop-blur, zero pills, zero pulsing dots.
 */
export const HudCornerPanels = memo(function HudCornerPanels({
  hud,
  touchControlsEnabled,
  minimapVisible,
  coordsVisible,
  trackedWaypoint,
  onClearTrackedWaypoint,
  getMinimapData,
  onToggleTouchControls,
  onToggleCameraView,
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
}: HudCornerPanelsProps) {
  const [moreOpen, setMoreOpen] = useState(false);
  const [questTrackerCollapsed, setQuestTrackerCollapsed] = useState(false);
  const moreRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!moreOpen) return;
    const onDocPointerDown = (e: PointerEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    };
    const onDocKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreOpen(false);
    };
    document.addEventListener('pointerdown', onDocPointerDown);
    document.addEventListener('keydown', onDocKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onDocPointerDown);
      document.removeEventListener('keydown', onDocKeyDown);
    };
  }, [moreOpen]);

  useEffect(() => {
    if (hud.appState !== 'playing' && moreOpen) setMoreOpen(false);
  }, [hud.appState, moreOpen]);

  const beaconDef = hud.beaconEffect
    ? BEACON_EFFECTS.find((e) => e.id === hud.beaconEffect) ?? null
    : null;
  const rx = Math.round(hud.x) || 0;
  const ry = Math.round(hud.y) || 0;
  const rz = Math.round(hud.z) || 0;
  const waypointNav =
    trackedWaypoint &&
    trackedWaypoint.dimension === hud.dimension &&
    hud.appState === 'playing'
      ? computeWaypointNavigation(hud.x, hud.y, hud.z, hud.headingDeg, trackedWaypoint)
      : null;

  return (
    <>
      {/* Top-Left Minimal Classic Java Readout: FPS · Backend · Position · Active Effects */}
      <div className="fixed top-2.5 left-2.5 sm:top-3 sm:left-3 flex flex-col items-start gap-1 max-w-[70vw] sm:max-w-none">
        <div
          data-testid="hud-perf-badge"
          title={hud.renderBackendLabel}
          className="px-2 py-0.5 text-[11px] font-mono-num text-[#f0f0f0] mc-text-shadow flex items-center gap-1.5 whitespace-nowrap"
          style={{
            backgroundColor: 'rgba(0, 0, 0, 0.55)',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          <span>{hud.fps > 0 ? `${hud.fps} FPS` : '… FPS'}</span>
          <span className="text-white/45" aria-hidden="true">·</span>
          <span className="text-[#dcdcdc]">
            {hud.renderBackend}
            {hud.isSoftwareRenderer ? ' SW' : ''}
          </span>
          {hud.multiplayer.connected && (
            <>
              <span className="text-white/45" aria-hidden="true">·</span>
              <span className="text-[#dcdcdc]" data-testid="hud-coop-badge">
                Онлайн: {hud.multiplayer.players.length + 1}
              </span>
            </>
          )}
          {hud.dimension !== 'overworld' && (
            <>
              <span className="text-white/45" aria-hidden="true">·</span>
              <span className="text-[#f0f0f0]" data-testid="hud-dimension-badge">
                {tDimension(hud.dimension)}
              </span>
            </>
          )}
          {hud.gliding && (
            <>
              <span className="text-white/45" aria-hidden="true">·</span>
              <span className="text-[#f0f0f0]" data-testid="hud-gliding-badge">Элитры</span>
            </>
          )}
          {hud.flying && !hud.gliding && (
            <>
              <span className="text-white/45" aria-hidden="true">·</span>
              <span className="text-[#dcdcdc]">Полёт</span>
            </>
          )}
        </div>

        {coordsVisible && (
          <div
            className="px-2 py-0.5 text-[11px] font-mono-num text-[#f0f0f0] mc-text-shadow whitespace-nowrap"
            style={{ backgroundColor: 'rgba(0, 0, 0, 0.55)' }}
            aria-label={formatCoordinates(rx, ry, rz)}
            data-testid="hud-coords"
          >
            Позиция: {rx}, {ry}, {rz}
          </div>
        )}

        {trackedWaypoint && waypointNav && (
          <div
            className="px-2 py-1 sm:px-2.5 sm:py-1 text-[11px] sm:text-xs font-mono-num text-white mc-text-shadow flex items-center gap-2 whitespace-nowrap pointer-events-auto"
            style={{ backgroundColor: '#1e1e1e', border: '2px solid #000000' }}
            data-testid="hud-waypoint-tracker"
          >
            <span
              className="w-2.5 h-2.5 shrink-0 border border-black"
              style={{ backgroundColor: trackedWaypoint.color }}
              aria-hidden="true"
            />
            <span
              className={`font-bold text-sm leading-none ${
                waypointNav.arrived ? 'text-[#7ec850]' : 'text-[#ffdf6b]'
              }`}
              aria-hidden="true"
            >
              {waypointNav.arrow}
            </span>
            <span className="font-pixel text-[10px] sm:text-[11px] text-[#f0f0f0] truncate max-w-[140px] sm:max-w-[180px]">
              {trackedWaypoint.name}
            </span>
            <span className={waypointNav.arrived ? 'text-[#7ec850] font-semibold' : 'text-[#ffdf6b]'}>
              {waypointNav.arrived ? 'На месте!' : waypointNav.distanceLabel}
            </span>
            {!waypointNav.arrived && waypointNav.elevationLabel && (
              <span className="hidden sm:inline text-[#b0b0b0] text-[10px]">{waypointNav.elevationLabel}</span>
            )}
            {onClearTrackedWaypoint && (
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onClearTrackedWaypoint();
                }}
                aria-label="Снять отслеживание метки"
                title="Снять отслеживание метки"
                className="ml-0.5 text-white/60 hover:text-white cursor-pointer leading-none px-0.5"
                data-testid="clear-waypoint-tracker-btn"
              >
                ×
              </button>
            )}
          </div>
        )}

        {hud.geoLocation && (
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenGeoExplorer?.();
            }}
            className="pointer-events-auto cursor-pointer text-left px-2 py-1 sm:px-2.5 sm:py-1 text-[10px] sm:text-[11px] font-mono-num text-[#e6e6e6] mc-text-shadow flex items-center gap-1.5 flex-wrap max-w-[78vw] sm:max-w-[600px] hover:brightness-110 transition-[filter]"
            style={{ backgroundColor: '#1e1e1e', border: '2px solid #000000' }}
            data-testid="hud-geo-badge"
            title="Открыть навигатор 3D-места (объекты, GPS-луч, телепорт, аэроблёт)"
          >
            <span className="font-semibold text-[#7ec850] truncate max-w-[140px] sm:max-w-[210px]">
              {hud.geoLocation.placeName}
            </span>
            <span className="hidden sm:inline text-white/40" aria-hidden="true">·</span>
            <span className="hidden sm:inline">{formatLatLngRu(hud.geoLocation.lat, hud.geoLocation.lng)}</span>
            <span className="text-white/40" aria-hidden="true">·</span>
            <span className="text-[#c6c6c6]">{hud.geoLocation.elevationM}м</span>
            {hud.geoLocation.places.length > 0 && (
              <>
                <span className="text-white/40" aria-hidden="true">·</span>
                <span className="text-[#ffdf6b]">
                  {hud.geoLocation.discoveredIds.length}/{hud.geoLocation.places.length}
                </span>
              </>
            )}
            {hud.geoLocation.aerialTourActive && hud.geoLocation.aerialTourCaption ? (
              <>
                <span className="text-white/40" aria-hidden="true">·</span>
                <span className="text-[#ffdf6b] font-semibold truncate max-w-[160px]">
                  ✈ {hud.geoLocation.aerialTourCaption}
                </span>
              </>
            ) : hud.geoLocation.trackedPlace ? (
              <>
                <span className="text-white/40" aria-hidden="true">·</span>
                <span className="text-[#ffdf6b] font-semibold truncate max-w-[160px]">
                  ➤ {hud.geoLocation.trackedPlace.name} ({hud.geoLocation.trackedPlace.distanceMeters}м)
                </span>
              </>
            ) : null}
            <span className="text-[#c6c6c6] font-pixel text-[9px] ml-0.5" aria-hidden="true">▸</span>
          </button>
        )}

        {(hud.statusEffects.length > 0 || beaconDef || hud.conduitActive || hud.heroOfVillage) && (
          <div className="flex items-center gap-1.5 flex-wrap" data-testid="hud-status-effects">
            {beaconDef && (
              <div
                className="px-2 py-0.5 text-[10px] sm:text-[11px] font-pixel text-white mc-text-shadow flex items-center gap-1.5"
                style={{ backgroundColor: '#1e1e1e', border: '2px solid #000000' }}
                data-testid="hud-beacon-aura"
              >
                <span className="w-2 h-2 inline-block shrink-0" style={{ backgroundColor: beaconDef.accent }} />
                <span>Маяк: {tBeaconEffect(beaconDef.id)}</span>
              </div>
            )}
            {hud.conduitActive && (
              <div
                className="px-2 py-0.5 text-[10px] sm:text-[11px] font-pixel text-[#d8e8f0] mc-text-shadow flex items-center gap-1.5"
                style={{ backgroundColor: '#1e1e1e', border: '2px solid #000000' }}
              >
                <span className="w-2 h-2 inline-block shrink-0 bg-[#5c94b8]" />
                <span>Сила источника</span>
              </div>
            )}
            {hud.heroOfVillage && (
              <div
                className="px-2 py-0.5 text-[10px] sm:text-[11px] font-pixel text-[#d4ecd0] mc-text-shadow flex items-center gap-1.5"
                style={{ backgroundColor: '#1e1e1e', border: '2px solid #000000' }}
              >
                <span className="w-2 h-2 inline-block shrink-0 bg-[#5a9649]" />
                <span>Герой деревни (-35%)</span>
              </div>
            )}
            {hud.statusEffects.map((eff) => {
              const accent = getStatusEffectAccent(eff.id);
              return (
                <div
                  key={eff.id}
                  className="px-2 py-0.5 text-[10px] sm:text-[11px] font-pixel text-white mc-text-shadow flex items-center gap-1.5"
                  style={{ backgroundColor: '#1e1e1e', border: '2px solid #000000' }}
                >
                  <span className="w-2 h-2 inline-block shrink-0" style={{ backgroundColor: accent }} />
                  <span>{tEffect(eff.id)}</span>
                  <span className="font-mono-num text-[#d4d4d4]">{Math.ceil(eff.remainingSec)}с</span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Top-Right Minimal Controls: Desktop Pause | Mobile Inventory + Menu */}
      <div className="fixed top-2.5 right-2.5 sm:top-3 sm:right-3 pointer-events-auto" ref={moreRef}>
        <div className="hidden sm:flex items-center" data-testid="hud-desktop-toolbar">
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              setMoreOpen(false);
              onPause();
            }}
            className="mc-btn w-9 h-9 flex items-center justify-center cursor-pointer opacity-80 hover:opacity-100 transition-opacity"
            aria-label="Пауза (Esc)"
            title="Пауза и настройки (Esc / P)"
            data-testid="hud-pause-btn"
          >
            <svg viewBox="0 0 20 20" className="w-4 h-4" fill="currentColor" aria-hidden="true">
              <rect x="4" y="3" width="4" height="14" />
              <rect x="12" y="3" width="4" height="14" />
            </svg>
          </button>
        </div>

        <div className="flex sm:hidden items-center gap-2" data-testid="hud-mobile-toolbar">
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenInventory();
            }}
            className="relative mc-btn w-11 h-11 flex items-center justify-center cursor-pointer"
            aria-label="Инвентарь"
            title="Инвентарь"
            data-testid="hud-mobile-inventory-btn"
            data-backpack-pulse={hud.backpackPulseToken}
          >
            {hud.backpackPulseToken > 0 && (
              <span
                key={`mob-bag-ring-${hud.backpackPulseToken}`}
                className="pointer-events-none absolute inset-0 mc-pickup-ring"
                aria-hidden="true"
              />
            )}
            <svg viewBox="0 0 20 20" className="w-5 h-5" fill="currentColor" aria-hidden="true">
              <path d="M3 3h6v6H3V3zm8 0h6v6h-6V3zM3 11h6v6H3v-6zm8 0h6v6h-6v-6z" />
            </svg>
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            className="mc-btn w-11 h-11 flex items-center justify-center cursor-pointer"
            aria-label="Меню и настройки"
            title="Меню и настройки"
            data-testid="hud-mobile-menu-btn"
          >
            <svg viewBox="0 0 20 20" className="w-5 h-5" fill="currentColor" aria-hidden="true">
              <rect x="3" y="4" width="14" height="2.4" />
              <rect x="3" y="8.8" width="14" height="2.4" />
              <rect x="3" y="13.6" width="14" height="2.4" />
            </svg>
          </button>
        </div>

        {moreOpen && (
          <div
            role="menu"
            data-testid="hud-more-menu"
            className="hidden sm:flex flex-col gap-1 mt-1.5 p-2 w-[232px] mc-panel-dark text-white absolute right-0 top-full z-40"
          >
            <button
              type="button"
              role="menuitem"
              data-testid="hud-chat-btn"
              onClick={() => {
                setMoreOpen(false);
                onOpenChat();
              }}
              className="mc-btn w-full py-1.5 px-2.5 text-left font-pixel text-[11px] flex items-center justify-between cursor-pointer"
            >
              <span>Чат и команды</span>
              <span className="text-white/60 text-[10px]">[T]</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMoreOpen(false);
                onToggleCameraView();
              }}
              className={`${hud.cameraView === 'third' ? 'mc-btn-primary' : 'mc-btn'} w-full py-1.5 px-2.5 text-left font-pixel text-[11px] flex items-center justify-between cursor-pointer`}
            >
              <span>Камера: {hud.cameraView === 'third' ? '3-е лицо' : '1-е лицо'}</span>
              <span className="text-white/60 text-[10px]">[F5]</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => onToggleMute()}
              className={`${hud.muted ? 'mc-btn' : 'mc-btn-primary'} w-full py-1.5 px-2.5 text-left font-pixel text-[11px] flex items-center justify-between cursor-pointer`}
            >
              <span>Звук: {hud.muted ? 'ВЫКЛ' : 'ВКЛ'}</span>
              <span className="text-white/60 text-[10px]">[N]</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMoreOpen(false);
                onToggleTouchControls();
              }}
              className={`${touchControlsEnabled ? 'mc-btn-primary' : 'mc-btn'} w-full py-1.5 px-2.5 text-left font-pixel text-[11px] flex items-center justify-between cursor-pointer`}
            >
              <span>Сенсорные кнопки</span>
              <span className="text-white/60 text-[10px]">{touchControlsEnabled ? 'ВКЛ' : 'ВЫКЛ'}</span>
            </button>
            <div className="border-t border-white/15 my-0.5" />
            {hud.geoLocation && onOpenGeoExplorer && (
              <button
                type="button"
                role="menuitem"
                data-testid="hud-more-geo-explorer-btn"
                onClick={() => {
                  setMoreOpen(false);
                  onOpenGeoExplorer();
                }}
                className="mc-btn-primary w-full py-1.5 px-2.5 text-left font-pixel text-[11px] cursor-pointer"
              >
                Навигатор 3D-места
              </button>
            )}
            {onOpenGoogleMaps && (
              <button
                type="button"
                role="menuitem"
                data-testid="hud-more-gmaps-btn"
                onClick={() => {
                  setMoreOpen(false);
                  onOpenGoogleMaps();
                }}
                className="mc-btn w-full py-1.5 px-2.5 text-left font-pixel text-[11px] cursor-pointer"
              >
                Google Карты · 3D-мир
              </button>
            )}
            {onStartGeoDemo && (
              <button
                type="button"
                role="menuitem"
                data-testid="hud-more-geodemo-btn"
                onClick={() => {
                  setMoreOpen(false);
                  onStartGeoDemo();
                }}
                className="mc-btn w-full py-1.5 px-2.5 text-left font-pixel text-[11px] cursor-pointer"
              >
                Демо 3D-город (Париж)
              </button>
            )}
            <div className="border-t border-white/15 my-0.5" />
            <button
              type="button"
              role="menuitem"
              data-testid="hud-multiplayer-btn"
              onClick={() => {
                setMoreOpen(false);
                onOpenMultiplayer();
              }}
              className={`${hud.multiplayer.connected ? 'mc-btn-primary' : 'mc-btn'} w-full py-1.5 px-2.5 text-left font-pixel text-[11px] cursor-pointer`}
            >
              {hud.multiplayer.connected ? `Кооп (${hud.multiplayer.players.length + 1})` : 'Сетевая игра (Кооп)'}
            </button>
            <button
              type="button"
              role="menuitem"
              data-testid="hud-gdrive-btn"
              onClick={() => {
                setMoreOpen(false);
                onOpenGoogleDrive();
              }}
              className="mc-btn w-full py-1.5 px-2.5 text-left font-pixel text-[11px] cursor-pointer"
            >
              Google Диск
            </button>
            <button
              type="button"
              role="menuitem"
              data-testid="hud-integrations-btn"
              onClick={() => {
                setMoreOpen(false);
                onOpenIntegrations();
              }}
              className="mc-btn w-full py-1.5 px-2.5 text-left font-pixel text-[11px] cursor-pointer"
            >
              Интеграции Google
            </button>
          </div>
        )}
      </div>

      {/* Exact Center Classic Java 1.21.2 Crosshair + Attack Cooldown Bar + Hit Marker */}
      <div
        className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none flex flex-col items-center"
        aria-hidden="true"
      >
        <div className="relative flex items-center justify-center">
          <svg viewBox="0 0 15 15" shapeRendering="crispEdges" className="w-[17px] h-[17px]">
            <rect x="6" y="1" width="3" height="13" fill="#000000" opacity="0.55" />
            <rect x="1" y="6" width="13" height="3" fill="#000000" opacity="0.55" />
            <rect
              x="7"
              y="2"
              width="1"
              height="11"
              fill={hud.targetMob ? '#ff8080' : hud.targetBlockName ? '#ffffa0' : '#ffffff'}
            />
            <rect
              x="2"
              y="7"
              width="11"
              height="1"
              fill={hud.targetMob ? '#ff8080' : hud.targetBlockName ? '#ffffa0' : '#ffffff'}
            />
          </svg>

          {hud.hitMarker > 0.02 && (
            <svg
              viewBox="0 0 24 24"
              shapeRendering="crispEdges"
              className="absolute w-6 h-6 pointer-events-none"
              style={{
                opacity: hud.hitMarker,
                transform: `scale(${0.85 + (1 - hud.hitMarker) * 0.35})`,
              }}
              data-testid="hit-marker"
            >
              <g
                stroke={hud.hitMarkerCrit ? '#fde047' : '#ffffff'}
                strokeWidth={hud.hitMarkerCrit ? '2.4' : '1.9'}
                strokeLinecap="square"
              >
                <line x1="4" y1="4" x2="8.5" y2="8.5" />
                <line x1="20" y1="4" x2="15.5" y2="8.5" />
                <line x1="4" y1="20" x2="8.5" y2="15.5" />
                <line x1="20" y1="20" x2="15.5" y2="15.5" />
              </g>
            </svg>
          )}
        </div>

        {hud.quickZooming && (
          <span
            className="mt-2 px-1.5 py-0.5 font-pixel text-[9px] text-[#f0f0f0] mc-text-shadow"
            style={{ backgroundColor: '#1e1e1e', border: '1px solid #000000' }}
            data-testid="quick-zoom-badge"
          >
            Зум 2× [Z]
          </span>
        )}

        {/* Classic Java 1.21.2 pixel bars under crosshair (mining / bow / attack cooldown) */}
        {hud.miningProgress > 0.04 ? (
          <div className="mt-2 w-[34px] h-[5px] bg-[#0f0f0f] border border-[#000000] p-px">
            <div
              className="h-full bg-[#80ff20]"
              style={{ width: `${Math.round(hud.miningProgress * 100)}%` }}
            />
          </div>
        ) : hud.bowCharge > 0.05 ? (
          <div className="mt-2 w-[34px] h-[5px] bg-[#0f0f0f] border border-[#000000] p-px">
            <div
              className="h-full bg-[#ffdf40]"
              style={{ width: `${Math.round(hud.bowCharge * 100)}%` }}
            />
          </div>
        ) : hud.attackCharge < 0.99 ? (
          <div className="mt-1.5 w-[22px] h-[4px] bg-[#000000]/75 p-px">
            <div
              className="h-full bg-[#f5f5f5]"
              style={{ width: `${Math.round(hud.attackCharge * 100)}%` }}
            />
          </div>
        ) : null}

        {hud.comboStreak >= 2 && hud.appState === 'playing' && (
          <span
            data-testid="hud-combo-streak"
            className="mt-2 px-2 py-0.5 font-pixel text-[10px] text-[#ffdf6b] mc-text-shadow whitespace-nowrap"
            style={{ backgroundColor: '#1e1e1e', border: '2px solid #000000' }}
          >
            {formatComboLabelRu(hud.comboStreak, hud.comboLastCrit)}
          </span>
        )}
      </div>

      {/* Biome Discovery Announcement Banner */}
      {hud.biomeBannerRu && hud.appState === 'playing' && (
        <div
          data-testid="biome-discovery-banner"
          className="fixed left-1/2 -translate-x-1/2 top-24 px-4 py-1.5 text-center pointer-events-none"
          style={{
            backgroundColor: '#1e1e1e',
            border: '2px solid #000000',
            boxShadow: 'inset 2px 2px 0 #555555, inset -2px -2px 0 #111111',
          }}
        >
          <div className="font-pixel text-[9px] uppercase tracking-wider text-[#c6c6c6] mc-text-shadow">
            Открыт новый биом
          </div>
          <div className="font-pixel text-sm text-[#ffdf6b] mc-text-shadow mt-0.5">
            {hud.biomeBannerRu}
          </div>
        </div>
      )}

      {/* Toast Message */}
      {hud.toastMessage && hud.toastMessage.trim().length > 0 && (
        <div
          data-testid="hud-toast"
          className={`fixed left-1/2 -translate-x-1/2 z-40 pointer-events-none px-3.5 py-1.5 font-pixel text-xs text-[#ffff55] mc-text-shadow max-w-[90vw] text-center ${
            hud.activeBoss || hud.raid.active ? 'top-20' : 'top-14'
          }`}
          style={{ backgroundColor: '#1e1e1e', border: '2px solid #000000' }}
        >
          {hud.toastMessage}
        </div>
      )}

      {/* Jukebox Now Playing Banner */}
      {hud.nowPlayingDisc && hud.appState === 'playing' && (
        <div
          className="fixed left-1/2 -translate-x-1/2 top-28 px-3 py-1 font-pixel text-[11px] text-[#f0f0f0] mc-text-shadow whitespace-nowrap"
          style={{ backgroundColor: '#1e1e1e', border: '2px solid #000000' }}
          data-testid="jukebox-now-playing"
        >
          ♪ Сейчас играет: {hud.nowPlayingDisc}
        </div>
      )}

      {/* Advancement Banner — Authentic Java Edition stone toast */}
      {hud.advancementBanner && (
        <div
          className="fixed top-14 right-2.5 sm:right-3 flex items-center gap-2.5 px-3 py-2 pointer-events-none"
          style={{
            backgroundColor: '#212121',
            border: '2px solid #000000',
            boxShadow: 'inset 2px 2px 0 #555555, inset -2px -2px 0 #141414',
          }}
          role="status"
          aria-live="polite"
          data-testid="advancement-banner"
        >
          <div className="w-8 h-8 flex items-center justify-center bg-[#323232] border border-[#000000] shrink-0">
            <ItemIcon id={hud.advancementBanner.icon} size={24} />
          </div>
          <div className="flex flex-col leading-tight">
            <span className="font-pixel text-[10px] text-[#ffff55] mc-text-shadow">
              Достижение получено!
            </span>
            <span className="font-pixel text-xs text-white mc-text-shadow mt-0.5">
              {hud.advancementBanner.title}
            </span>
          </div>
        </div>
      )}

      {/* Live Terrain Minimap Radar */}
      {minimapVisible && hud.appState === 'playing' && !touchControlsEnabled && (
        <div className="hidden sm:block">
          <Minimap getMinimapData={getMinimapData} />
        </div>
      )}

      {/* Compact Collapsible Adventure Quest & Crypt Tracker */}
      {hud.appState === 'playing' && !hud.advancementBanner && (() => {
        const qSummary = getActiveQuestSummary(hud.questState);
        const qPct = Math.min(
          100,
          Math.round((qSummary.entry.progress / Math.max(1, qSummary.quest.targetCount)) * 100),
        );
        return (
          <div
            className={`hidden sm:flex fixed right-3 flex-col pointer-events-auto text-white ${
              minimapVisible && !touchControlsEnabled ? 'top-40' : 'top-14'
            } ${questTrackerCollapsed ? 'w-auto' : 'w-[228px]'}`}
            style={{
              backgroundColor: '#1e1e1e',
              border: qSummary.unclaimedCount > 0 ? '2px solid #d99f2b' : '2px solid #000000',
              boxShadow: 'inset 2px 2px 0 #424242, inset -2px -2px 0 #121212',
            }}
            data-testid="quest-tracker"
          >
            <div className="flex items-center justify-between gap-2 px-2 py-1 border-b border-black/80">
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onOpenQuestJournal?.();
                }}
                className="font-pixel text-[10px] text-[#ffdf6b] mc-text-shadow hover:brightness-110 cursor-pointer text-left truncate"
                title="Открыть Кодекс приключений (Q)"
                data-testid="hud-quest-open-btn"
              >
                {qSummary.unclaimedCount > 0
                  ? `КОДЕКС [Q] · НАГРАДА (${qSummary.unclaimedCount})`
                  : 'КОДЕКС [Q]'}
              </button>
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  setQuestTrackerCollapsed((v) => !v);
                }}
                aria-label={questTrackerCollapsed ? 'Развернуть трекер квеста' : 'Свернуть трекер квеста'}
                className="font-mono-num text-[11px] text-white/70 hover:text-white px-1 cursor-pointer leading-none"
                data-testid="quest-tracker-toggle-btn"
              >
                {questTrackerCollapsed ? '+' : '−'}
              </button>
            </div>
            {!questTrackerCollapsed && (
              <div className="px-2 py-1.5 flex flex-col gap-1">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="font-pixel text-[10px] text-[#f2f2f0] truncate">
                    {qSummary.quest.titleRu}
                  </span>
                  <span className="font-mono-num text-[10px] text-[#ffdf6b] tabular-nums shrink-0">
                    {qSummary.entry.progress}/{qSummary.quest.targetCount}
                  </span>
                </div>
                <div className="w-full h-1.5 bg-[#0f0f0f] border border-[#000000]">
                  <div
                    className={`h-full ${qSummary.entry.completed ? 'bg-[#80ff20]' : 'bg-[#d99f2b]'}`}
                    style={{ width: `${qPct}%` }}
                  />
                </div>
                {hud.nearestDungeon && (
                  <div className="flex items-center justify-between gap-1 pt-0.5 text-[10px] font-mono-num text-[#c6c6c6]">
                    <span className="truncate">Склеп: ~{hud.nearestDungeon.distance}м</span>
                    {onTrackNearestDungeon && (
                      <button
                        type="button"
                        tabIndex={-1}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          onTrackNearestDungeon();
                        }}
                        className="text-[#93c5fd] hover:text-white cursor-pointer shrink-0"
                        data-testid="hud-track-dungeon-btn"
                      >
                        Метка ▸
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })()}

      {/* Animated Floating Item Pickup Feed */}
      {hud.pickupFeed.length > 0 && hud.appState === 'playing' && (
        <div
          className={`fixed right-3 sm:right-4 flex flex-col items-end gap-1.5 pointer-events-none ${
            touchControlsEnabled ? 'top-16' : 'bottom-3 sm:bottom-4'
          }`}
          aria-live="polite"
          data-testid="pickup-feed"
        >
          {hud.pickupFeed.map((entry) => {
            const fadeOpacity = entry.ttl < 0.45 ? Math.max(0, entry.ttl / 0.45) : 1;
            return (
              <div
                key={entry.uid}
                className="mc-pickup-feed-item flex items-center gap-2 px-2.5 py-1.5 text-white mc-text-shadow"
                style={{
                  backgroundColor: '#1e1e1e',
                  border: '2px solid #000000',
                  opacity: fadeOpacity,
                }}
                data-testid="pickup-feed-entry"
              >
                <div className="w-6 h-6 flex items-center justify-center shrink-0">
                  <ItemIcon id={entry.id} count={entry.count} size={22} showCount={false} />
                </div>
                <span className="font-pixel text-[10px] sm:text-[11px] text-[#ffdf6b] font-mono-num">
                  +{entry.count}
                </span>
                <span className="font-pixel text-[10px] sm:text-[11px] text-white whitespace-nowrap">
                  {tItemName(entry.id)}
                </span>
                {entry.toBackpack && (
                  <span className="font-mono-num text-[9px] text-[#b0b0b0] whitespace-nowrap">
                    (Рюкзак)
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </>
  );
});
