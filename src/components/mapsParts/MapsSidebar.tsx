import type { Dispatch, SetStateAction } from 'react';
import type { GameMode } from '../../engine/MinecraftEngine';
import type { GeoWorldProfile } from '../../game/geoWorld';
import { tBiome } from '../../game/i18n';
import { formatLatLngRu, sanitizeMapsWaypointName } from '../../services/googleMapsHelpers';
import {
  ElevationSparkline,
  type ComputedRouteSummary,
  type GeoScanCache,
  type GeoScalePreset,
  type RouteTravelMode,
  type SelectedMapPoint,
} from './MapsSubcomponents';

export interface MapsSidebarProps {
  currentSeed: string;
  isPlayingWorld: boolean;
  onAddWaypointFromMap?: (name: string, color?: string) => void;
  selectedPoint: SelectedMapPoint | null;
  scanFootprintMeters: number;
  scalePreset: GeoScalePreset;
  setScalePreset: (p: GeoScalePreset) => void;
  reliefBoost: boolean;
  setReliefBoost: Dispatch<SetStateAction<boolean>>;
  targetMode: GameMode;
  setTargetMode: Dispatch<SetStateAction<GameMode>>;
  syncEnvironment: boolean;
  setSyncEnvironment: (v: boolean) => void;
  previewCandidateProfile: GeoWorldProfile | null;
  scanCache: GeoScanCache | null;
  previewSparklineCurve: number[];
  enabledPlacesCount: number;
  disabledPlaceIds: Set<string>;
  setDisabledPlaceIds: (s: Set<string>) => void;
  handleTogglePlaceId: (id: string) => void;
  scanning: boolean;
  buildingWorld: boolean;
  activeScanMatchesSelection: boolean;
  handleScanPreview: () => Promise<void>;
  handleBuildRealWorld: (point?: SelectedMapPoint) => Promise<void>;
  handleAddSelectedWaypoint: (name: string) => void;
  routeOrigin: SelectedMapPoint | null;
  setRouteOrigin: (p: SelectedMapPoint | null) => void;
  routeDestination: SelectedMapPoint | null;
  setRouteDestination: (p: SelectedMapPoint | null) => void;
  travelMode: RouteTravelMode;
  setTravelMode: (m: RouteTravelMode) => void;
  computingRoute: boolean;
  handleComputeRoute: () => Promise<void>;
  clearRoutePolylines: () => void;
  routeSummary: ComputedRouteSummary | null;
  setRouteSummary: (s: ComputedRouteSummary | null) => void;
}

export function MapsSidebar({
  currentSeed, isPlayingWorld, onAddWaypointFromMap, selectedPoint, scanFootprintMeters,
  scalePreset, setScalePreset, reliefBoost, setReliefBoost, targetMode, setTargetMode,
  syncEnvironment, setSyncEnvironment, previewCandidateProfile, scanCache, previewSparklineCurve,
  enabledPlacesCount, disabledPlaceIds, setDisabledPlaceIds, handleTogglePlaceId,
  scanning, buildingWorld, activeScanMatchesSelection, handleScanPreview, handleBuildRealWorld,
  handleAddSelectedWaypoint, routeOrigin, setRouteOrigin, routeDestination, setRouteDestination,
  travelMode, setTravelMode, computingRoute, handleComputeRoute, clearRoutePolylines,
  routeSummary, setRouteSummary,
}: MapsSidebarProps) {
  return (
        <div className="flex flex-col gap-3">
          <div className="bg-[#23262e] border-2 border-black/60 p-3 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <div className="font-pixel text-xs text-[#4ade80]">3D-мир по реальному месту</div>
              {selectedPoint && (
                <span className="text-[10px] font-mono text-[#86efac]">
                  R={scanFootprintMeters}м
                </span>
              )}
            </div>

            {selectedPoint ? (
              <>
                <div className="text-xs font-semibold text-white break-words leading-snug">
                  {selectedPoint.title}
                </div>
                {selectedPoint.address && (
                  <div className="text-[11px] text-[#cbd5e1] break-words leading-snug">
                    {selectedPoint.address}
                  </div>
                )}
                <div className="text-[10px] font-mono text-[#93c5fd]">
                  {formatLatLngRu(selectedPoint.lat, selectedPoint.lng)}
                </div>

                {/* Scale selector: 3 presets */}
                <div className="flex flex-col gap-1 pt-0.5">
                  <span className="text-[10px] text-[#94a3b8]">Масштаб зоны (13×13 рельеф):</span>
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        ['block', 'Квартал 3м'],
                        ['district', 'Район 5м'],
                        ['landscape', 'Горы 16м'],
                      ] as const
                    ).map(([preset, label]) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setScalePreset(preset)}
                        data-testid={`gmaps-scale-${preset}`}
                        className={`${
                          scalePreset === preset ? 'mc-btn-primary' : 'mc-btn'
                        } py-1 px-1 font-pixel text-[8px] sm:text-[9px] cursor-pointer`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Relief Boost + Mode selector */}
                <div className="grid grid-cols-2 gap-1.5">
                  <div className="flex flex-col gap-1">
                    <span className="text-[10px] text-[#94a3b8]">Высоты рельефа:</span>
                    <button
                      type="button"
                      onClick={() => setReliefBoost((v) => !v)}
                      data-testid="gmaps-relief-toggle"
                      className={`${
                        reliefBoost ? 'mc-btn-primary' : 'mc-btn'
                      } py-1 px-1.5 font-pixel text-[9px] cursor-pointer`}
                    >
                      {reliefBoost ? 'Усилен ×1.7' : 'Реалист ×1.0'}
                    </button>
                  </div>
                  <div className="flex flex-col gap-1">
                    <span className="text-[10px] text-[#94a3b8]">Режим игры:</span>
                    <button
                      type="button"
                      onClick={() =>
                        setTargetMode((m) => (m === 'creative' ? 'survival' : 'creative'))
                      }
                      data-testid="gmaps-mode-toggle"
                      className={`${
                        targetMode === 'creative' ? 'mc-btn-primary' : 'mc-btn'
                      } py-1 px-1.5 font-pixel text-[9px] cursor-pointer`}
                    >
                      {targetMode === 'creative' ? 'Творч. (полёт)' : 'Выживание'}
                    </button>
                  </div>
                </div>

                {/* Real Weather & Solar Time Sync checkbox */}
                <label className="flex items-center gap-2 text-[11px] text-[#e2e8f0] cursor-pointer select-none pt-0.5">
                  <input
                    type="checkbox"
                    checked={syncEnvironment}
                    onChange={(e) => setSyncEnvironment(e.target.checked)}
                    data-testid="gmaps-sync-env-checkbox"
                    className="accent-[#22c55e] w-3.5 h-3.5 cursor-pointer"
                  />
                  <span>Реальная погода и время суток</span>
                </label>

                {/* Scanned Preview Panel: Elevation Sparkline + Weather/Time + Interactive Place Checklist */}
                {previewCandidateProfile && scanCache ? (
                  <div
                    className="bg-[#11151d] border border-[#22c55e]/45 p-2 flex flex-col gap-1.5"
                    data-testid="gmaps-scan-preview"
                  >
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-[#4ade80] font-semibold">
                        {tBiome(previewCandidateProfile.baseBiome)}
                        {previewCandidateProfile.isCoastal
                          ? ' · Берег'
                          : previewCandidateProfile.carveRiverValley
                            ? ' · Река'
                            : ''}
                      </span>
                      <span className="font-mono text-[#93c5fd]">
                        {Math.round(previewCandidateProfile.minElevationM)}…
                        {Math.round(previewCandidateProfile.maxElevationM)} м
                      </span>
                    </div>

                    <ElevationSparkline
                      curve={previewSparklineCurve}
                      minM={previewCandidateProfile.minElevationM}
                      maxM={previewCandidateProfile.maxElevationM}
                      riverElevM={previewCandidateProfile.riverWaterElevM}
                      isCoastal={previewCandidateProfile.isCoastal}
                    />

                    {/* Real-world time & live weather */}
                    <div
                      className="flex items-center justify-between gap-1 text-[10px] bg-[#18202c] px-2 py-1 border border-white/10"
                      data-testid="gmaps-env-preview"
                    >
                      <span className="text-[#fde68a] font-mono">
                        {scanCache.environment.localTimeLabel}
                        {typeof scanCache.environment.temperatureC === 'number'
                          ? ` · ${scanCache.environment.temperatureC > 0 ? '+' : ''}${Math.round(scanCache.environment.temperatureC)}°C`
                          : ''}
                      </span>
                      <span className="text-[#cbd5e1] truncate">
                        {scanCache.environment.conditionText ||
                          (scanCache.environment.minecraftWeather === 'rain'
                            ? 'Дождь'
                            : scanCache.environment.minecraftWeather === 'snow'
                              ? 'Снег'
                              : scanCache.environment.isDaytime
                                ? 'Ясно (день)'
                                : 'Ясно (ночь)')}
                      </span>
                    </div>

                    {/* Interactive Checklist of Real Buildings to Build in 3D */}
                    <div className="flex items-center justify-between text-[10px] text-[#94a3b8] pt-0.5">
                      <span>
                        Объекты в 3D ({enabledPlacesCount}/{previewCandidateProfile.places.length}):
                      </span>
                      {disabledPlaceIds.size > 0 && (
                        <button
                          type="button"
                          onClick={() => setDisabledPlaceIds(new Set())}
                          className="text-[#4ade80] hover:underline cursor-pointer"
                        >
                          Вкл. все
                        </button>
                      )}
                    </div>

                    {previewCandidateProfile.places.length > 0 ? (
                      <div
                        className="max-h-32 overflow-y-auto flex flex-col gap-1 pr-0.5"
                        data-testid="gmaps-places-checklist"
                      >
                        {previewCandidateProfile.places.map((p) => {
                          const checked = !disabledPlaceIds.has(p.id);
                          return (
                            <label
                              key={p.id}
                              className="flex items-center gap-1.5 text-[10px] text-[#e2e8f0] hover:bg-white/5 px-1 py-0.5 cursor-pointer"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => handleTogglePlaceId(p.id)}
                                className="accent-[#22c55e] w-3 h-3 shrink-0 cursor-pointer"
                              />
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: p.color }}
                              />
                              <span className="truncate flex-1" title={p.name}>
                                {p.name}
                              </span>
                              <span className="text-[9px] text-[#94a3b8] font-mono shrink-0">
                                {typeof p.rating === 'number' ? `★${p.rating.toFixed(1)}` : `${p.distanceMeters}м`}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="text-[10px] text-[#94a3b8] italic">
                        Природная зона — рельеф построится без городской застройки.
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="bg-[#111318] border border-[#22c55e]/30 px-2 py-1.5 text-[10px] text-[#cbd5e1] leading-snug">
                    Нажмите «Сканировать» для предпросмотра профиля высот, погоды и выбора зданий — или сразу «Построить 3D-мир».
                  </div>
                )}

                {/* Primary Actions: Scan Preview + Build 3D World */}
                <div className="flex flex-col gap-1.5 pt-0.5">
                  <div className="grid grid-cols-[auto_1fr] gap-1.5">
                    <button
                      type="button"
                      disabled={scanning || buildingWorld}
                      data-testid="gmaps-scan-btn"
                      onClick={() => void handleScanPreview()}
                      className="mc-btn py-2 px-2.5 font-pixel text-[10px] cursor-pointer disabled:opacity-60"
                    >
                      {scanning ? '...' : activeScanMatchesSelection ? 'Обновить' : 'Сканировать'}
                    </button>
                    <button
                      type="button"
                      disabled={buildingWorld || scanning}
                      data-testid="gmaps-create-world-btn"
                      onClick={() => void handleBuildRealWorld()}
                      className="mc-btn-primary py-2 px-2.5 font-pixel text-[10px] cursor-pointer disabled:opacity-60"
                    >
                      {buildingWorld ? 'Строим 3D...' : 'Построить 3D-мир'}
                    </button>
                  </div>
                  {isPlayingWorld && onAddWaypointFromMap && (
                    <button
                      type="button"
                      data-testid="gmaps-add-waypoint-btn"
                      onClick={() =>
                        handleAddSelectedWaypoint(
                          sanitizeMapsWaypointName(
                            selectedPoint.title,
                            selectedPoint.lat,
                            selectedPoint.lng,
                          ),
                        )
                      }
                      className="mc-btn w-full py-1.5 px-2.5 font-pixel text-[10px] cursor-pointer"
                    >
                      Добавить метку в мир
                    </button>
                  )}
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setRouteOrigin(selectedPoint)}
                      className="mc-btn py-1 px-2 font-pixel text-[9px] cursor-pointer"
                    >
                      Точка A (Старт)
                    </button>
                    <button
                      type="button"
                      onClick={() => setRouteDestination(selectedPoint)}
                      className="mc-btn py-1 px-2 font-pixel text-[9px] cursor-pointer"
                    >
                      Точка B (Финиш)
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <div className="text-[11px] text-[#94a3b8] leading-relaxed">
                Найдите любой город, гору, парк или улицу выше — или кликните в любую точку карты. Игра отсканирует рельеф 13×13, реальные здания с 3D-табличками и текущую погоду места!
              </div>
            )}
          </div>

          {/* Routes API (New) Card */}
          <div className="bg-[#23262e] border-2 border-black/60 p-3 flex flex-col gap-2">
            <div className="font-pixel text-xs text-[#60a5fa]">Маршрут (Routes API)</div>
            <div className="text-[11px] text-[#cbd5e1] space-y-1">
              <div className="truncate">
                <span className="text-[#60a5fa] font-bold">A:</span>{' '}
                {routeOrigin ? routeOrigin.title : 'не выбрана'}
              </div>
              <div className="truncate">
                <span className="text-[#f87171] font-bold">B:</span>{' '}
                {routeDestination ? routeDestination.title : 'не выбрана'}
              </div>
            </div>
            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  ['DRIVE', 'Авто'],
                  ['WALK', 'Пешком'],
                  ['BICYCLE', 'Вело'],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setTravelMode(mode)}
                  className={`${
                    travelMode === mode ? 'mc-btn-primary' : 'mc-btn'
                  } py-1 px-1 font-pixel text-[9px] cursor-pointer`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="flex gap-1.5">
              <button
                type="button"
                disabled={!routeOrigin || !routeDestination || computingRoute}
                onClick={() => void handleComputeRoute()}
                data-testid="gmaps-route-btn"
                className="mc-btn-primary flex-1 py-1.5 px-2 font-pixel text-[10px] cursor-pointer disabled:opacity-50"
              >
                {computingRoute ? 'Расчёт...' : 'Построить'}
              </button>
              {(routeOrigin || routeDestination || routeSummary) && (
                <button
                  type="button"
                  onClick={() => {
                    clearRoutePolylines();
                    setRouteOrigin(null);
                    setRouteDestination(null);
                    setRouteSummary(null);
                  }}
                  className="mc-btn px-2 py-1.5 font-pixel text-[10px] cursor-pointer"
                >
                  Сброс
                </button>
              )}
            </div>
            {routeSummary && (
              <>
                <div className="bg-[#111318] border border-[#22c55e]/40 px-2.5 py-1.5 text-[11px] text-[#dcfce7] flex justify-between">
                  <span>Дистанция: <strong>{routeSummary.distanceText}</strong></span>
                  <span>Время: <strong>{routeSummary.durationText}</strong></span>
                </div>
                {routeOrigin && (
                  <button
                    type="button"
                    disabled={buildingWorld}
                    data-testid="gmaps-build-route-world-btn"
                    onClick={() => void handleBuildRealWorld(routeOrigin)}
                    className="mc-btn-primary w-full py-1.5 px-2 font-pixel text-[10px] cursor-pointer disabled:opacity-60"
                  >
                    {buildingWorld ? 'Строим дорогу...' : 'Проложить маршрут A→B в 3D'}
                  </button>
                )}
              </>
            )}
          </div>

          <div className="text-[10px] text-[#94a3b8] px-1">
            Текущий сид мира: <span className="font-mono text-[#e2e8f0]">{currentSeed}</span>
          </div>
        </div>
  );
}
