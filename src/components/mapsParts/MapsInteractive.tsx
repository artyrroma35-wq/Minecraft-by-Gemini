import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AdvancedMarker,
  APILoadingStatus,
  APIProvider,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useApiIsLoaded,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
  type MapMouseEvent,
} from '@vis.gl/react-google-maps';
import type { GameMode } from '../../engine/MinecraftEngine';
import {
  buildElevationProfileCurve,
  buildElevationSampleCoords,
  buildGeoWorldProfile,
  buildSyntheticGeoDemoProfile,
  estimateSolarLocalHour,
  getGeoArchetypeLabelRu,
  localHourToMinecraftTimeOfDay,
  mapGoogleWeatherToMinecraft,
  type GeoEnvironmentSnapshot,
  type GeoWorldProfile,
  type RawGeoPlaceInput,
} from '../../game/geoWorld';
import { tBiome } from '../../game/i18n';
import {
  coordsToMinecraftSeed,
  formatDistanceMeters,
  formatDurationSeconds,
  formatLatLngRu,
  isMapsQuotaError,
  parseRouteDurationSeconds,
  sanitizeMapsWaypointName,
  type LatLngPoint,
} from '../../services/googleMapsHelpers';
import { sanitizeExternalUrl } from '../../utils/safeUrl';

import { MapsSidebar } from './MapsSidebar';
import {
  BUILD_TIME_MAPS_KEY,
  buildFallbackEnvironment,
  dispatchQuotaExceeded,
  formatHourLabel,
  GEO_GRID_SIZE,
  GEO_RADIUS_BLOCKS,
  getMetersPerBlockForPreset,
  SelectedPointMarker,
  type ComputedRouteSummary,
  type GeoScanCache,
  type GeoScalePreset,
  type GoogleMapsModalProps,
  type MapViewType,
  type RouteTravelMode,
  type SelectedMapPoint,
} from './MapsSubcomponents';


export function GoogleMapsInteractiveContent({
  currentSeed,
  currentMode = 'creative',
  isPlayingWorld,
  onBuildGeoWorld,
  onAddWaypointFromMap,
}: {
  currentSeed: string;
  currentMode?: GameMode;
  isPlayingWorld: boolean;
  onBuildGeoWorld: (profile: GeoWorldProfile, mode?: GameMode) => void;
  onAddWaypointFromMap?: (name: string, color?: string) => void;
}) {
  const map = useMap();
  const isLoaded = useApiIsLoaded();
  const loadingStatus = useApiLoadingStatus();
  const placesLib = useMapsLibrary('places');
  const routesLib = useMapsLibrary('routes');
  const elevationLib = useMapsLibrary('elevation');

  const [mapTypeId, setMapTypeId] = useState<MapViewType>('roadmap');
  const [scalePreset, setScalePreset] = useState<GeoScalePreset>('district');
  const [reliefBoost, setReliefBoost] = useState<boolean>(true);
  const [targetMode, setTargetMode] = useState<GameMode>(currentMode === 'survival' ? 'creative' : currentMode);
  const [syncEnvironment, setSyncEnvironment] = useState<boolean>(true);

  const [searchInput, setSearchInput] = useState('');
  const [suggestions, setSuggestions] = useState<google.maps.places.AutocompleteSuggestion[]>([]);
  const [searching, setSearching] = useState(false);
  const [selectedPoint, setSelectedPoint] = useState<SelectedMapPoint | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [buildingWorld, setBuildingWorld] = useState(false);
  const [scanCache, setScanCache] = useState<GeoScanCache | null>(null);
  const [disabledPlaceIds, setDisabledPlaceIds] = useState<Set<string>>(() => new Set());
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);

  // Route planner state using modern Routes API (Route.computeRoutes)
  const [routeOrigin, setRouteOrigin] = useState<SelectedMapPoint | null>(null);
  const [routeDestination, setRouteDestination] = useState<SelectedMapPoint | null>(null);
  const [travelMode, setTravelMode] = useState<RouteTravelMode>('DRIVE');
  const [computingRoute, setComputingRoute] = useState(false);
  const [routeSummary, setRouteSummary] = useState<ComputedRouteSummary | null>(null);
  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const scanCircleRef = useRef<google.maps.Circle | null>(null);

  // Autocomplete session token lifecycle (created per session, reset after fetchFields)
  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const suppressAutocompleteRef = useRef<boolean>(false);

  const metersPerBlock = getMetersPerBlockForPreset(scalePreset);
  const scanFootprintMeters = GEO_RADIUS_BLOCKS * metersPerBlock;

  const clearRoutePolylines = useCallback(() => {
    for (const line of polylinesRef.current) {
      line.setMap(null);
    }
    polylinesRef.current = [];
  }, []);

  useEffect(() => {
    return () => {
      clearRoutePolylines();
      if (scanCircleRef.current) {
        scanCircleRef.current.setMap(null);
        scanCircleRef.current = null;
      }
    };
  }, [clearRoutePolylines]);

  // Render live translucent green scan-zone footprint Circle around selectedPoint
  useEffect(() => {
    if (!map || !selectedPoint || typeof google === 'undefined' || !google.maps?.Circle) {
      if (scanCircleRef.current) {
        scanCircleRef.current.setMap(null);
        scanCircleRef.current = null;
      }
      return;
    }

    if (!scanCircleRef.current) {
      scanCircleRef.current = new google.maps.Circle({
        map,
        center: { lat: selectedPoint.lat, lng: selectedPoint.lng },
        radius: scanFootprintMeters,
        fillColor: '#22c55e',
        fillOpacity: 0.14,
        strokeColor: '#4ade80',
        strokeOpacity: 0.9,
        strokeWeight: 2,
        clickable: false,
      });
    } else {
      scanCircleRef.current.setMap(map);
      scanCircleRef.current.setCenter({ lat: selectedPoint.lat, lng: selectedPoint.lng });
      scanCircleRef.current.setRadius(scanFootprintMeters);
    }
  }, [map, scanFootprintMeters, selectedPoint]);

  const activeScanMatchesSelection = Boolean(
    selectedPoint &&
      scanCache &&
      Math.abs(scanCache.lat - selectedPoint.lat) < 1e-6 &&
      Math.abs(scanCache.lng - selectedPoint.lng) < 1e-6 &&
      scanCache.scalePreset === scalePreset,
  );

  // Compute full candidate profile (all discovered places) for preview checklist & mini-pins
  const previewCandidateProfile = useMemo<GeoWorldProfile | null>(() => {
    if (!selectedPoint || !scanCache || !activeScanMatchesSelection) return null;
    return buildGeoWorldProfile({
      seed: coordsToMinecraftSeed(selectedPoint.lat, selectedPoint.lng, selectedPoint.title),
      placeName: selectedPoint.title,
      address: selectedPoint.address,
      centerLat: selectedPoint.lat,
      centerLng: selectedPoint.lng,
      metersPerBlock,
      radiusBlocks: GEO_RADIUS_BLOCKS,
      gridSize: GEO_GRID_SIZE,
      reliefScale: reliefBoost ? 1.7 : 1.0,
      elevationSamples: scanCache.elevationSamples,
      nearbyPlaces: scanCache.nearbyPlaces,
      routeLatLngs: routeSummary?.pathPoints,
      routeSummary: routeSummary
        ? `${routeSummary.distanceText}, ${routeSummary.durationText}`
        : undefined,
      environment: scanCache.environment,
      syncEnvironment,
    });
  }, [
    activeScanMatchesSelection,
    metersPerBlock,
    reliefBoost,
    routeSummary,
    scanCache,
    selectedPoint,
    syncEnvironment,
  ]);

  const previewSparklineCurve = useMemo(() => {
    if (!previewCandidateProfile) return [];
    return buildElevationProfileCurve(
      previewCandidateProfile.elevationGrid,
      previewCandidateProfile.gridSize,
    );
  }, [previewCandidateProfile]);

  // Debounced Places Autocomplete (New) using AutocompleteSuggestion + sessionToken
  useEffect(() => {
    if (!placesLib) return;
    if (suppressAutocompleteRef.current) {
      suppressAutocompleteRef.current = false;
      setSuggestions([]);
      setSearching(false);
      return;
    }
    const trimmed = searchInput.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      setSearching(false);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        setSearching(true);
        if (!sessionTokenRef.current) {
          sessionTokenRef.current = new placesLib.AutocompleteSessionToken();
        }
        const response = await placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: trimmed,
          sessionToken: sessionTokenRef.current,
          language: 'ru',
        });
        if (!cancelled) {
          setSuggestions(response.suggestions ?? []);
        }
      } catch (err) {
        if (isMapsQuotaError(err)) {
          dispatchQuotaExceeded();
        }
        if (!cancelled) {
          setSuggestions([]);
        }
      } finally {
        if (!cancelled) {
          setSearching(false);
        }
      }
    }, 260);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [placesLib, searchInput]);

  const handleSelectSuggestion = useCallback(
    async (suggestion: google.maps.places.AutocompleteSuggestion) => {
      if (!suggestion.placePrediction) return;
      setErrorMessage(null);
      setStatusMessage(null);
      try {
        const place = suggestion.placePrediction.toPlace();
        await place.fetchFields({
          fields: ['displayName', 'formattedAddress', 'location', 'viewport', 'rating', 'googleMapsURI'],
        });
        sessionTokenRef.current = null;
        setSuggestions([]);

        const loc = place.location;
        if (!loc) {
          setErrorMessage('У выбранного места не найдены координаты.');
          return;
        }
        const lat = loc.lat();
        const lng = loc.lng();
        const title = place.displayName || suggestion.placePrediction.text?.text || 'Выбранное место';

        suppressAutocompleteRef.current = true;
        setSearchInput(title);
        setScanCache(null);
        setDisabledPlaceIds(new Set());
        setSelectedPoint({
          lat,
          lng,
          title,
          address: place.formattedAddress || undefined,
          rating: typeof place.rating === 'number' ? place.rating : undefined,
          googleMapsURI: place.googleMapsURI || undefined,
        });
        setInfoOpen(true);

        if (map) {
          if (place.viewport) {
            map.fitBounds(place.viewport);
          } else {
            map.panTo({ lat, lng });
            map.setZoom(15);
          }
        }
      } catch (err) {
        if (isMapsQuotaError(err)) {
          dispatchQuotaExceeded();
          setErrorMessage('Достигнут лимит запросов Google Maps Platform.');
        } else {
          setErrorMessage('Не удалось загрузить детали выбранного места.');
        }
      }
    },
    [map],
  );

  const handleMapClick = useCallback((ev: MapMouseEvent) => {
    const latLng = ev.detail.latLng;
    if (!latLng) return;
    setErrorMessage(null);
    setStatusMessage(null);
    setScanCache(null);
    setDisabledPlaceIds(new Set());
    setSelectedPoint({
      lat: latLng.lat,
      lng: latLng.lng,
      title: 'Точка на карте',
    });
    setInfoOpen(true);
  }, []);

  const handleLocateMe = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setErrorMessage('Геолокация не поддерживается этим браузером.');
      return;
    }
    setLocating(true);
    setErrorMessage(null);
    setStatusMessage(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setScanCache(null);
        setDisabledPlaceIds(new Set());
        setSelectedPoint({
          lat,
          lng,
          title: 'Моё местоположение',
        });
        setInfoOpen(true);
        if (map) {
          map.panTo({ lat, lng });
          map.setZoom(15);
        }
        setLocating(false);
      },
      () => {
        setErrorMessage('Доступ к геолокации отклонён или недоступен.');
        setLocating(false);
      },
      { enableHighAccuracy: false, timeout: 10_000 },
    );
  }, [map]);

  const handleComputeRoute = useCallback(async () => {
    if (!routesLib || !map || !routeOrigin || !routeDestination) return;
    setComputingRoute(true);
    setErrorMessage(null);
    setStatusMessage(null);
    clearRoutePolylines();
    setRouteSummary(null);

    try {
      const origin: LatLngPoint = { lat: routeOrigin.lat, lng: routeOrigin.lng };
      const destination: LatLngPoint = { lat: routeDestination.lat, lng: routeDestination.lng };
      const routeApi = routesLib as unknown as {
        Route: {
          computeRoutes: (req: Record<string, unknown>) => Promise<{
            routes?: Array<{
              distanceMeters?: number;
              durationMillis?: number;
              duration?: unknown;
              path?: google.maps.LatLng[];
              viewport?: google.maps.LatLngBounds;
              createPolylines?: (options?: Record<string, unknown>) => google.maps.Polyline[];
            }>;
          }>;
        };
      };

      const response = await routeApi.Route.computeRoutes({
        origin,
        destination,
        travelMode,
        fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
      });

      const firstRoute = response?.routes?.[0];
      if (!firstRoute) {
        setErrorMessage('Маршрут между выбранными точками не найден.');
        return;
      }

      if (typeof firstRoute.createPolylines === 'function') {
        const lines = firstRoute.createPolylines({
          polylineOptions: {
            strokeColor: '#22c55e',
            strokeOpacity: 0.92,
            strokeWeight: 5,
          },
        });
        for (const line of lines) {
          line.setMap(map);
        }
        polylinesRef.current = lines;
      }

      if (firstRoute.viewport) {
        map.fitBounds(firstRoute.viewport);
      }

      const pathPoints: LatLngPoint[] = Array.isArray(firstRoute.path)
        ? firstRoute.path.map((pt) => ({ lat: pt.lat(), lng: pt.lng() }))
        : [origin, destination];

      const durationSec =
        typeof firstRoute.durationMillis === 'number'
          ? firstRoute.durationMillis / 1000
          : parseRouteDurationSeconds(firstRoute.duration);

      setRouteSummary({
        distanceText: formatDistanceMeters(firstRoute.distanceMeters),
        durationText: formatDurationSeconds(durationSec),
        mode: travelMode,
        pathPoints,
      });
    } catch (err) {
      if (isMapsQuotaError(err)) {
        dispatchQuotaExceeded();
        setErrorMessage('Достигнут лимит запросов Google Maps Platform.');
      } else {
        setErrorMessage('Не удалось построить маршрут между выбранными точками.');
      }
    } finally {
      setComputingRoute(false);
    }
  }, [clearRoutePolylines, map, routeDestination, routeOrigin, routesLib, travelMode]);

  /**
   * Scans real-world 13x13 Elevation grid, Places API (New) nearby landmarks/buildings,
   * and real-time Weather & local solar time from /api/maps/environment.
   */
  const scanTargetLocation = useCallback(
    async (target: SelectedMapPoint, preset: GeoScalePreset): Promise<GeoScanCache> => {
      const mPerBlock = getMetersPerBlockForPreset(preset);
      const sampleCoords = buildElevationSampleCoords(
        target.lat,
        target.lng,
        GEO_GRID_SIZE,
        GEO_RADIUS_BLOCKS,
        mPerBlock,
      );

      // 1. High-resolution 13x13 real-world Elevation grid (169 samples in 1 batch call)
      const fetchElevation = async (): Promise<number[] | null> => {
        if (!elevationLib?.ElevationService) return null;
        try {
          const elevator = new elevationLib.ElevationService();
          const res = await elevator.getElevationForLocations({ locations: sampleCoords });
          if (res?.results && res.results.length === sampleCoords.length) {
            return res.results.map((r) => r.elevation);
          }
          return null;
        } catch (err) {
          if (isMapsQuotaError(err)) {
            dispatchQuotaExceeded();
          }
          return null;
        }
      };

      // 2. Real nearby buildings & landmarks via Places API (New)
      const fetchNearbyPlaces = async (): Promise<RawGeoPlaceInput[]> => {
        if (!placesLib?.Place || typeof placesLib.Place.searchNearby !== 'function') return [];
        try {
          const scanRadiusMeters = Math.min(2000, Math.max(160, GEO_RADIUS_BLOCKS * mPerBlock));
          const res = await placesLib.Place.searchNearby({
            fields: ['displayName', 'location', 'primaryType', 'types', 'rating'],
            locationRestriction: {
              center: { lat: target.lat, lng: target.lng },
              radius: scanRadiusMeters,
            },
            maxResultCount: 16,
            language: 'ru',
            internalUsageAttributionIds: ['gmp_mcp_codeassist_v1_aistudio'],
          });
          const places = res?.places ?? [];
          const out: RawGeoPlaceInput[] = [];
          for (let idx = 0; idx < places.length; idx++) {
            const p = places[idx];
            if (!p.location) continue;
            const name = p.displayName || '';
            if (!name) continue;
            out.push({
              id: `geo-p-${idx}`,
              name,
              lat: p.location.lat(),
              lng: p.location.lng(),
              primaryType: p.primaryType ?? undefined,
              types: Array.isArray(p.types) ? p.types : undefined,
              rating: typeof p.rating === 'number' ? p.rating : undefined,
            });
          }
          return out;
        } catch (err) {
          if (isMapsQuotaError(err)) {
            dispatchQuotaExceeded();
          }
          return [];
        }
      };

      // 3. Live Weather & Local Time via server-side Google Weather API proxy
      const fetchEnvironment = async (): Promise<GeoEnvironmentSnapshot> => {
        try {
          const resp = await fetch(
            `/api/maps/environment?lat=${encodeURIComponent(target.lat.toFixed(6))}&lng=${encodeURIComponent(target.lng.toFixed(6))}`,
          );
          if (resp.status === 429) {
            dispatchQuotaExceeded();
            return buildFallbackEnvironment(target.lng);
          }
          if (!resp.ok) {
            return buildFallbackEnvironment(target.lng);
          }
          const data = (await resp.json()) as {
            quotaExceeded?: boolean;
            source?: 'google-weather' | 'solar-fallback';
            temperatureC?: number | null;
            conditionType?: string;
            conditionText?: string | null;
            isDaytime?: boolean;
            localHour?: number;
            localTimeLabel?: string;
            timeZoneId?: string | null;
          };
          if (data.quotaExceeded) {
            dispatchQuotaExceeded();
            return buildFallbackEnvironment(target.lng);
          }
          const localHour =
            typeof data.localHour === 'number' && Number.isFinite(data.localHour)
              ? data.localHour
              : estimateSolarLocalHour(target.lng);
          const conditionType = data.conditionType || 'CLEAR';
          const tempC = typeof data.temperatureC === 'number' ? data.temperatureC : null;
          return {
            source: data.source === 'google-weather' ? 'google-weather' : 'solar-fallback',
            temperatureC: tempC,
            conditionType,
            conditionText: data.conditionText ?? null,
            isDaytime: typeof data.isDaytime === 'boolean' ? data.isDaytime : localHour >= 6 && localHour < 19.5,
            localHour,
            localTimeLabel: data.localTimeLabel || formatHourLabel(localHour),
            timeZoneId: data.timeZoneId ?? null,
            minecraftWeather: mapGoogleWeatherToMinecraft(conditionType, tempC),
            minecraftTimeOfDay: localHourToMinecraftTimeOfDay(localHour),
          };
        } catch {
          return buildFallbackEnvironment(target.lng);
        }
      };

      const [elevationSamples, nearbyPlaces, environment] = await Promise.all([
        fetchElevation(),
        fetchNearbyPlaces(),
        fetchEnvironment(),
      ]);

      return {
        lat: target.lat,
        lng: target.lng,
        scalePreset: preset,
        elevationSamples,
        nearbyPlaces,
        environment,
      };
    },
    [elevationLib, placesLib],
  );

  const handleScanPreview = useCallback(async () => {
    if (!selectedPoint || scanning || buildingWorld) return;
    setScanning(true);
    setErrorMessage(null);
    setStatusMessage('Сканируем рельеф 13×13, здания рядом и текущую погоду...');
    try {
      const scanned = await scanTargetLocation(selectedPoint, scalePreset);
      setScanCache(scanned);
      setDisabledPlaceIds(new Set());
      setInfoOpen(false);
      setStatusMessage(null);
    } catch (err) {
      if (isMapsQuotaError(err)) {
        dispatchQuotaExceeded();
        setErrorMessage('Достигнут лимит запросов Google Maps Platform.');
      } else {
        setErrorMessage('Не удалось просканировать местность.');
      }
      setStatusMessage(null);
    } finally {
      setScanning(false);
    }
  }, [buildingWorld, scalePreset, scanTargetLocation, scanning, selectedPoint]);

  const handleTogglePlaceId = useCallback((id: string) => {
    setDisabledPlaceIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }, []);

  const handleBuildRealWorld = useCallback(
    async (anchorOverride?: SelectedMapPoint) => {
      const target = anchorOverride ?? selectedPoint;
      if (!target || buildingWorld || scanning) return;

      setBuildingWorld(true);
      setErrorMessage(null);

      try {
        let activeScan: GeoScanCache;
        const canReuseCache =
          !anchorOverride &&
          scanCache &&
          Math.abs(scanCache.lat - target.lat) < 1e-6 &&
          Math.abs(scanCache.lng - target.lng) < 1e-6 &&
          scanCache.scalePreset === scalePreset;

        if (canReuseCache) {
          activeScan = scanCache;
          setStatusMessage('Строим 3D-мир по отсканированным данным...');
        } else {
          setStatusMessage('Сканируем рельеф 13×13, здания рядом и погоду...');
          activeScan = await scanTargetLocation(target, scalePreset);
          if (!anchorOverride) {
            setScanCache(activeScan);
          }
        }

        const filteredPlaces = activeScan.nearbyPlaces.filter(
          (p, idx) => !disabledPlaceIds.has(p.id || `geo-p-${idx}`),
        );

        const seed = coordsToMinecraftSeed(target.lat, target.lng, target.title);
        const profile = buildGeoWorldProfile({
          seed,
          placeName: target.title,
          address: target.address,
          centerLat: target.lat,
          centerLng: target.lng,
          metersPerBlock: getMetersPerBlockForPreset(scalePreset),
          radiusBlocks: GEO_RADIUS_BLOCKS,
          gridSize: GEO_GRID_SIZE,
          reliefScale: reliefBoost ? 1.7 : 1.0,
          elevationSamples: activeScan.elevationSamples,
          nearbyPlaces: filteredPlaces,
          routeLatLngs: routeSummary?.pathPoints,
          routeSummary: routeSummary
            ? `${routeSummary.distanceText}, ${routeSummary.durationText}`
            : undefined,
          environment: activeScan.environment,
          syncEnvironment,
        });

        onBuildGeoWorld(profile, targetMode);
      } catch (err) {
        if (isMapsQuotaError(err)) {
          dispatchQuotaExceeded();
          setErrorMessage('Достигнут лимит запросов Google Maps Platform.');
        } else {
          setErrorMessage('Не удалось отсканировать местность для построения 3D-мира.');
        }
      } finally {
        setBuildingWorld(false);
        setStatusMessage(null);
      }
    },
    [
      buildingWorld,
      disabledPlaceIds,
      onBuildGeoWorld,
      reliefBoost,
      routeSummary,
      scalePreset,
      scanCache,
      scanTargetLocation,
      scanning,
      selectedPoint,
      syncEnvironment,
      targetMode,
    ],
  );

  const handleAddSelectedWaypoint = useCallback(
    (name: string) => {
      if (!onAddWaypointFromMap) return;
      onAddWaypointFromMap(name, '#22c55e');
      setStatusMessage(`Метка «${name}» добавлена в текущий мир Minecraft!`);
    },
    [onAddWaypointFromMap],
  );

  const enabledPlacesCount = previewCandidateProfile
    ? previewCandidateProfile.places.filter((p) => !disabledPlaceIds.has(p.id)).length
    : 0;

  return (
    <div className="flex flex-col gap-3">
      {/* Top Toolbar: Places Search (New) + Map Type + Geolocation */}
      <div className="flex flex-col md:flex-row gap-2">
        <div className="relative flex-1">
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Найдите город, гору, парк или улицу (Places API)..."
            aria-label="Поиск места на Google Картах"
            data-testid="gmaps-search-input"
            className="w-full bg-[#111318] border-2 border-white/20 focus:border-[#4ade80] px-3 py-2 text-xs text-white outline-none"
          />
          {searching && (
            <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] text-[#94a3b8]">
              Поиск...
            </span>
          )}
          {suggestions.length > 0 && (
            <ul
              className="absolute left-0 right-0 top-full mt-1 z-30 bg-[#181c24] border-2 border-[#4ade80]/70 max-h-56 overflow-y-auto shadow-xl"
              role="listbox"
              aria-label="Подсказки мест Google"
            >
              {suggestions.map((suggestion, idx) => {
                const label = suggestion.placePrediction?.text?.text;
                if (!label) return null;
                return (
                  <li key={`${suggestion.placePrediction?.placeId ?? idx}`}>
                    <button
                      type="button"
                      onClick={() => void handleSelectSuggestion(suggestion)}
                      className="w-full text-left px-3 py-2 text-xs text-[#e2e8f0] hover:bg-[#1e293b] hover:text-white border-b border-white/10 last:border-b-0 cursor-pointer"
                    >
                      {label}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['roadmap', 'Карта'],
              ['satellite', 'Спутник'],
              ['hybrid', 'Гибрид'],
              ['terrain', 'Рельеф'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setMapTypeId(id)}
              className={`${
                mapTypeId === id ? 'mc-btn-primary' : 'mc-btn'
              } px-2.5 py-1.5 font-pixel text-[10px] cursor-pointer`}
            >
              {label}
            </button>
          ))}
          <button
            type="button"
            disabled={locating}
            onClick={handleLocateMe}
            data-testid="gmaps-locate-btn"
            className="mc-btn px-2.5 py-1.5 font-pixel text-[10px] cursor-pointer disabled:opacity-60"
          >
            {locating ? 'Поиск...' : 'Моё место'}
          </button>
        </div>
      </div>

      {errorMessage && (
        <div className="bg-[#7f1d1d]/80 border-2 border-[#ef4444] px-3 py-2 text-xs text-[#fecaca]">
          {errorMessage}
        </div>
      )}

      {statusMessage && (
        <div className="bg-[#14532d]/80 border-2 border-[#22c55e] px-3 py-2 text-xs text-[#dcfce7]">
          {statusMessage}
        </div>
      )}

      {/* Main Layout: Explicit-height Map (CF2) + Real-World 3D Geo Studio Sidebar */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_335px] gap-3">
        <div
          className="relative w-full h-[380px] sm:h-[500px] bg-[#0f172a] border-2 border-black/80 overflow-hidden"
          data-testid="gmaps-canvas-container"
        >
          {loadingStatus === APILoadingStatus.FAILED ||
          loadingStatus === APILoadingStatus.AUTH_FAILURE ? (
            <div className="w-full h-full flex items-center justify-center p-5 text-center text-xs text-[#fecaca]">
              Не удалось загрузить Google Карты. Проверьте подключение к сети или настройки ключа API.
            </div>
          ) : (
            <>
              {!isLoaded && (
                <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#0f172a]/85 text-xs text-[#cbd5e1]">
                  Загрузка Google Карт...
                </div>
              )}
              <GoogleMap
                mapId="DEMO_MAP_ID"
                defaultCenter={{ lat: 25, lng: 15 }}
                defaultZoom={2}
                mapTypeId={mapTypeId}
                gestureHandling="greedy"
                onClick={handleMapClick}
                internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                style={{ width: '100%', height: '100%' }}
              >
                {selectedPoint && (
                  <SelectedPointMarker
                    point={selectedPoint}
                    infoOpen={infoOpen}
                    buildingWorld={buildingWorld}
                    onToggleInfo={() => setInfoOpen((v) => !v)}
                    onCloseInfo={() => setInfoOpen(false)}
                    onBuildRealWorld={() => void handleBuildRealWorld()}
                    onAddWaypoint={onAddWaypointFromMap ? handleAddSelectedWaypoint : undefined}
                    isPlayingWorld={isPlayingWorld}
                  />
                )}
                {/* Color-coded mini markers for discovered nearby real places inside scan footprint */}
                {previewCandidateProfile?.places.map((p) => {
                  const disabled = disabledPlaceIds.has(p.id);
                  return (
                    <AdvancedMarker
                      key={p.id}
                      position={{ lat: p.lat, lng: p.lng }}
                      title={`${p.name} (${getGeoArchetypeLabelRu(p.archetype)}, ${p.distanceMeters} м)`}
                      onClick={() => handleTogglePlaceId(p.id)}
                    >
                      <div
                        className="w-3.5 h-3.5 rounded-full border-2 border-[#0f172a] shadow-md transition-opacity"
                        style={{
                          backgroundColor: p.color,
                          opacity: disabled ? 0.25 : 0.96,
                        }}
                      />
                    </AdvancedMarker>
                  );
                })}
                {routeOrigin && (
                  <AdvancedMarker
                    position={{ lat: routeOrigin.lat, lng: routeOrigin.lng }}
                    title={`Старт: ${routeOrigin.title}`}
                  >
                    <Pin background="#3b82f6" borderColor="#1e3a8a" glyphColor="#ffffff" glyphText="A" />
                  </AdvancedMarker>
                )}
                {routeDestination && (
                  <AdvancedMarker
                    position={{ lat: routeDestination.lat, lng: routeDestination.lng }}
                    title={`Финиш: ${routeDestination.title}`}
                  >
                    <Pin background="#ef4444" borderColor="#7f1d1d" glyphColor="#ffffff" glyphText="B" />
                  </AdvancedMarker>
                )}
              </GoogleMap>
            </>
          )}
        </div>

        {/* Right Sidebar: Real-World 3D Geo Studio + Routes API */}
        <MapsSidebar
          currentSeed={currentSeed} isPlayingWorld={isPlayingWorld} onAddWaypointFromMap={onAddWaypointFromMap}
          selectedPoint={selectedPoint} scanFootprintMeters={scanFootprintMeters}
          scalePreset={scalePreset} setScalePreset={setScalePreset} reliefBoost={reliefBoost}
          setReliefBoost={setReliefBoost} targetMode={targetMode} setTargetMode={setTargetMode}
          syncEnvironment={syncEnvironment} setSyncEnvironment={setSyncEnvironment}
          previewCandidateProfile={previewCandidateProfile} scanCache={scanCache}
          previewSparklineCurve={previewSparklineCurve} enabledPlacesCount={enabledPlacesCount}
          disabledPlaceIds={disabledPlaceIds} setDisabledPlaceIds={setDisabledPlaceIds}
          handleTogglePlaceId={handleTogglePlaceId} scanning={scanning} buildingWorld={buildingWorld}
          activeScanMatchesSelection={activeScanMatchesSelection} handleScanPreview={handleScanPreview}
          handleBuildRealWorld={handleBuildRealWorld} handleAddSelectedWaypoint={handleAddSelectedWaypoint}
          routeOrigin={routeOrigin} setRouteOrigin={setRouteOrigin} routeDestination={routeDestination}
          setRouteDestination={setRouteDestination} travelMode={travelMode} setTravelMode={setTravelMode}
          computingRoute={computingRoute} handleComputeRoute={handleComputeRoute}
          clearRoutePolylines={clearRoutePolylines} routeSummary={routeSummary} setRouteSummary={setRouteSummary}
        />
      </div>
    </div>
  );
}

