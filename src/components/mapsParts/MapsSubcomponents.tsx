import type { GameMode } from '../../engine/MinecraftEngine';
import type { GeoWorldProfile } from '../../game/geoWorld';
import { AdvancedMarker, InfoWindow, Pin, useAdvancedMarkerRef } from '@vis.gl/react-google-maps';
import type { GeoEnvironmentSnapshot, RawGeoPlaceInput } from '../../game/geoWorld';
import { estimateSolarLocalHour, localHourToMinecraftTimeOfDay } from '../../game/geoWorld';
import { formatLatLngRu, sanitizeMapsWaypointName, type LatLngPoint } from '../../services/googleMapsHelpers';
import { sanitizeExternalUrl } from '../../utils/safeUrl';

export const BUILD_TIME_MAPS_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) || '';

export type MapViewType = 'roadmap' | 'satellite' | 'hybrid' | 'terrain';
export type RouteTravelMode = 'DRIVE' | 'WALK' | 'BICYCLE';
export type GeoScalePreset = 'block' | 'district' | 'landscape';

export const GEO_RADIUS_BLOCKS = 56;
export const GEO_GRID_SIZE = 13;

export function getMetersPerBlockForPreset(preset: GeoScalePreset): number {
  if (preset === 'block') return 3;
  if (preset === 'landscape') return 16;
  return 5;
}

export interface SelectedMapPoint {
  lat: number;
  lng: number;
  title: string;
  address?: string;
  rating?: number;
  googleMapsURI?: string;
}

export interface ComputedRouteSummary {
  distanceText: string;
  durationText: string;
  mode: RouteTravelMode;
  pathPoints: LatLngPoint[];
}

export interface GeoScanCache {
  lat: number;
  lng: number;
  scalePreset: GeoScalePreset;
  elevationSamples: number[] | null;
  nearbyPlaces: RawGeoPlaceInput[];
  environment: GeoEnvironmentSnapshot;
}

export interface GoogleMapsModalProps {
  currentSeed: string;
  currentMode?: GameMode;
  isPlayingWorld: boolean;
  onBuildGeoWorld: (profile: GeoWorldProfile, mode?: GameMode) => void;
  onStartGeoDemo?: () => void;
  onAddWaypointFromMap?: (name: string, color?: string) => void;
  onBackToIntegrations?: () => void;
  onClose: () => void;
}

export function dispatchQuotaExceeded(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
}

export function formatHourLabel(hour: number): string {
  const norm = ((hour % 24) + 24) % 24;
  const h = Math.floor(norm);
  const m = Math.floor((norm - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function buildFallbackEnvironment(lng: number): GeoEnvironmentSnapshot {
  const localHour = estimateSolarLocalHour(lng);
  return {
    source: 'solar-fallback',
    temperatureC: null,
    conditionType: 'CLEAR',
    conditionText: null,
    isDaytime: localHour >= 6 && localHour < 19.5,
    localHour,
    localTimeLabel: formatHourLabel(localHour),
    timeZoneId: null,
    minecraftWeather: 'clear',
    minecraftTimeOfDay: localHourToMinecraftTimeOfDay(localHour),
  };
}

export function ElevationSparkline({
  curve,
  minM,
  maxM,
  riverElevM,
  isCoastal,
}: {
  curve: number[];
  minM: number;
  maxM: number;
  riverElevM: number | null;
  isCoastal: boolean;
}) {
  if (curve.length < 2) return null;
  const width = 240;
  const height = 40;
  const span = Math.max(2, maxM - minM);
  const pts = curve.map((val, idx) => {
    const x = (idx / (curve.length - 1)) * width;
    const norm = Math.max(0, Math.min(1, (val - minM) / span));
    const y = height - 4 - norm * (height - 10);
    return { x, y };
  });
  const polylinePoints = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const areaPoints = `0,${height} ${polylinePoints} ${width},${height}`;

  let waterLineY: number | null = null;
  if (isCoastal && minM <= 0.5) {
    const norm = Math.max(0, Math.min(1, (0.35 - minM) / span));
    waterLineY = height - 4 - norm * (height - 10);
  } else if (riverElevM !== null) {
    const norm = Math.max(0, Math.min(1, (riverElevM - minM) / span));
    waterLineY = height - 4 - norm * (height - 10);
  }

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full h-10 bg-[#0b111b] border border-[#22c55e]/30"
      role="img"
      aria-label={`Профиль рельефа от ${Math.round(minM)} до ${Math.round(maxM)} метров`}
      data-testid="gmaps-elevation-sparkline"
    >
      <defs>
        <linearGradient id="geoElevFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#4ade80" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#166534" stopOpacity="0.08" />
        </linearGradient>
      </defs>
      {waterLineY !== null && (
        <line
          x1="0"
          y1={waterLineY}
          x2={width}
          y2={waterLineY}
          stroke="#38bdf8"
          strokeWidth="1"
          strokeDasharray="3 2"
          opacity="0.85"
        />
      )}
      <polygon points={areaPoints} fill="url(#geoElevFill)" />
      <polyline
        points={polylinePoints}
        fill="none"
        stroke="#4ade80"
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function SelectedPointMarker({
  point,
  infoOpen,
  buildingWorld,
  onToggleInfo,
  onCloseInfo,
  onBuildRealWorld,
  onAddWaypoint,
  isPlayingWorld,
}: {
  point: SelectedMapPoint;
  infoOpen: boolean;
  buildingWorld: boolean;
  onToggleInfo: () => void;
  onCloseInfo: () => void;
  onBuildRealWorld: () => void;
  onAddWaypoint?: (name: string) => void;
  isPlayingWorld: boolean;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: point.lat, lng: point.lng }}
        title={point.title}
        onClick={onToggleInfo}
      >
        <Pin background="#22c55e" borderColor="#14532d" glyphColor="#ffffff" scale={1.15} />
      </AdvancedMarker>
      {infoOpen && marker && (
        <InfoWindow anchor={marker} maxWidth={270} onCloseClick={onCloseInfo}>
          <div className="text-[#0f172a] text-xs space-y-1.5 p-0.5">
            <div className="font-bold text-sm leading-tight">{point.title}</div>
            {point.address && <div className="text-[11px] text-[#334155]">{point.address}</div>}
            <div className="text-[11px] font-mono text-[#475569]">
              {formatLatLngRu(point.lat, point.lng)}
            </div>
            {typeof point.rating === 'number' && (
              <div className="text-[11px] text-[#b45309] font-medium">
                Рейтинг Google: {point.rating.toFixed(1)} / 5
              </div>
            )}
            <div className="text-[10px] text-[#166534] bg-[#dcfce7] px-1.5 py-1 leading-snug">
              Рельеф 13×13, реальные здания с 3D-табличками и живая погода места
            </div>
            <div className="flex flex-wrap gap-1.5 pt-1">
              <button
                type="button"
                disabled={buildingWorld}
                onClick={onBuildRealWorld}
                className="bg-[#16a34a] hover:bg-[#15803d] disabled:opacity-60 text-white text-[11px] font-semibold px-2 py-1 cursor-pointer"
              >
                {buildingWorld ? 'Строим...' : 'Построить 3D-мир'}
              </button>
              {isPlayingWorld && onAddWaypoint && (
                <button
                  type="button"
                  onClick={() =>
                    onAddWaypoint(sanitizeMapsWaypointName(point.title, point.lat, point.lng))
                  }
                  className="bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-[11px] font-semibold px-2 py-1 cursor-pointer"
                >
                  В метки
                </button>
              )}
              {(() => {
                const safeMapsUri = sanitizeExternalUrl(point.googleMapsURI, ['google.com', 'goo.gl']);
                return safeMapsUri ? (
                  <a
                    href={safeMapsUri}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[11px] text-[#1d4ed8] underline self-center"
                  >
                    Открыть в Maps
                  </a>
                ) : null;
              })()}
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
}
