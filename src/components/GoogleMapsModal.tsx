import { useCallback, useEffect, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { buildSyntheticGeoDemoProfile } from '../game/geoWorld';
import { GoogleMapsInteractiveContent } from './mapsParts/MapsInteractive';
import { BUILD_TIME_MAPS_KEY, type GoogleMapsModalProps } from './mapsParts/MapsSubcomponents';

export function GoogleMapsModal({
  currentSeed,
  currentMode = 'creative',
  isPlayingWorld,
  onBuildGeoWorld,
  onStartGeoDemo,
  onAddWaypointFromMap,
  onBackToIntegrations,
  onClose,
}: GoogleMapsModalProps) {
  const [apiKey, setApiKey] = useState<string>(BUILD_TIME_MAPS_KEY);
  const [resolvingKey, setResolvingKey] = useState<boolean>(!BUILD_TIME_MAPS_KEY);

  const handleLaunchParisDemo = useCallback(() => {
    if (onStartGeoDemo) {
      onStartGeoDemo();
    } else {
      onBuildGeoWorld(buildSyntheticGeoDemoProfile(), currentMode);
    }
  }, [currentMode, onBuildGeoWorld, onStartGeoDemo]);

  useEffect(() => {
    if (BUILD_TIME_MAPS_KEY) return;
    let cancelled = false;
    fetch('/api/maps-config')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { apiKey?: string } | null) => {
        if (!cancelled && data?.apiKey) {
          setApiKey(data.apiKey);
        }
      })
      .catch(() => {
        // Ignore network errors; fallback UI will guide user
      })
      .finally(() => {
        if (!cancelled) setResolvingKey(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Google Карты"
    >
      <div
        className="mc-panel-dark relative w-full max-w-[1100px] max-h-[92vh] overflow-y-auto p-4 sm:p-5 text-white"
        data-testid="gmaps-modal"
      >
        <div className="flex flex-wrap items-center justify-between border-b-2 border-black/40 pb-3 mb-3 gap-2">
          <div>
            <h2 className="font-pixel text-base sm:text-lg text-[#f8fafc] mc-text-shadow">
              Google Карты · Реальный мир в 3D
            </h2>
            <p className="text-[11px] text-[#cbd5e1]">
              Выберите точку на Земле — игра перенесёт рельеф 13×13, архитектуру, здания с 3D-лучами, дороги и погоду в Minecraft
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
            <button
              type="button"
              data-testid="gmaps-paris-demo-btn"
              onClick={handleLaunchParisDemo}
              className="mc-btn-primary px-2.5 py-1.5 font-pixel text-xs cursor-pointer"
            >
              Демо 3D-город (Париж)
            </button>
            {onBackToIntegrations && (
              <button
                type="button"
                data-testid="gmaps-back-integrations-btn"
                onClick={onBackToIntegrations}
                className="mc-btn px-2.5 py-1.5 font-pixel text-xs cursor-pointer"
              >
                ← Интеграции
              </button>
            )}
            <button
              type="button"
              data-testid="gmaps-close-btn"
              onClick={onClose}
              className="mc-btn px-3 py-1.5 font-pixel text-xs cursor-pointer"
            >
              Закрыть
            </button>
          </div>
        </div>

        {resolvingKey ? (
          <div className="h-[380px] flex items-center justify-center text-xs text-[#cbd5e1] bg-[#0f172a] border-2 border-black/80">
            Инициализация Google Карт...
          </div>
        ) : !apiKey ? (
          <div className="bg-[#1e293b]/90 border-2 border-[#f59e0b]/60 p-5 text-center flex flex-col items-center gap-3">
            <p className="text-xs text-[#fde68a] max-w-lg">
              Ключ Google Maps Platform пока не активен в текущем окружении. Вы можете сразу запустить готовый 3D-район Парижа с реальными координатами, Эйфелевой башней, кварталами и аэроблётом!
            </p>
            <button
              type="button"
              onClick={handleLaunchParisDemo}
              className="mc-btn-primary px-4 py-2 font-pixel text-xs cursor-pointer"
            >
              Построить 3D-Париж без ключа API
            </button>
          </div>
        ) : (
          <APIProvider
            apiKey={apiKey}
            language="ru"
            region="US"
            libraries={['marker', 'places', 'routes', 'elevation']}
          >
            <GoogleMapsInteractiveContent
              currentSeed={currentSeed}
              currentMode={currentMode}
              isPlayingWorld={isPlayingWorld}
              onBuildGeoWorld={onBuildGeoWorld}
              onAddWaypointFromMap={onAddWaypointFromMap}
            />
          </APIProvider>
        )}
      </div>
    </div>
  );
}
