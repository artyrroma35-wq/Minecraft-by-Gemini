import { useCallback, useEffect, useRef, useState } from 'react';
import {
  evaluateGeminiDecision,
  type DecisionEvaluateResponse,
  type DecisionMode,
  type DirectorActionRecommendation,
} from '../services/geminiDecisions';
import {
  runRustCanaryBenchmarkSuite,
  sampleRustCanaryTerrainGrid,
  type RustCanaryBenchmarkReport,
  type RustCanaryScannerMode,
  type RustCanaryStressProfile,
  type RustCanaryTerrainGrid,
} from '../services/rustCanaryBenchmark';
import { loadRustCanaryWasm, type RustCanaryKernel } from '../services/rustCanaryWasm';
import { getRustLiveLogicStats, type RustLiveLogicStats } from '../services/rustLiveLogic';
import {
  RustUltraCanaryRenderer,
  type RustWebGlFrameStats,
} from '../services/rustUltraCanaryRenderer';

import { CanaryTabs } from './canaryParts/CanaryTabs';
import { colorForScannerValue, DEFAULT_FRAME_STATS, formatDayPhase, RENDER_DISTANCE_OPTIONS, RUST_HOTBAR_SLOTS, type StudioTab, TIME_PRESETS, WEATHER_PRESETS } from './canaryParts/canaryHelpers';

interface RustCanaryModalProps {
  initialSeed: string;
  isPlaying: boolean;
  onLaunchWithSeed: (seed: string) => void;
  onClose: () => void;
}


export function RustCanaryModal({
  initialSeed,
  isPlaying,
  onLaunchWithSeed,
  onClose,
}: RustCanaryModalProps) {
  const [seed, setSeed] = useState(initialSeed || 'ultra-canary-11');
  const [appliedSeed, setAppliedSeed] = useState(initialSeed || 'ultra-canary-11');
  const [activeTab, setActiveTab] = useState<StudioTab>('stress');

  // Engine & renderer state
  const [kernel, setKernel] = useState<RustCanaryKernel | null>(null);
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [frameStats, setFrameStats] = useState<RustWebGlFrameStats>(DEFAULT_FRAME_STATS);
  const [renderDistance, setRenderDistance] = useState<number>(32);
  const [weatherCode, setWeatherCode] = useState<0 | 1 | 2>(0);
  const [audioOn, setAudioOn] = useState<boolean>(false);
  const [firstPerson, setFirstPerson] = useState<boolean>(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  // Benchmark & Live Hybrid Rust state
  const [runningProfile, setRunningProfile] = useState<RustCanaryStressProfile | null>(null);
  const [report, setReport] = useState<RustCanaryBenchmarkReport | null>(null);
  const [liveHybridStats, setLiveHybridStats] = useState<RustLiveLogicStats>(() =>
    getRustLiveLogicStats(),
  );

  // World Scanner state
  const [scannerMode, setScannerMode] = useState<RustCanaryScannerMode>('terrain');
  const [chunkX, setChunkX] = useState(0);
  const [chunkZ, setChunkZ] = useState(0);
  const [ySlice, setYSlice] = useState(24);
  const [terrainGrid, setTerrainGrid] = useState<RustCanaryTerrainGrid | null>(null);

  // Decision 2 embedded Rust Director state
  const [decisionBusy, setDecisionBusy] = useState<boolean>(false);
  const [decisionError, setDecisionError] = useState<string | null>(null);
  const [decisionResult, setDecisionResult] = useState<DecisionEvaluateResponse | null>(null);
  const [decisionSnapshot, setDecisionSnapshot] = useState<string | null>(null);
  const [decisionAppliedText, setDecisionAppliedText] = useState<string | null>(null);

  const webglCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const scannerCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<RustUltraCanaryRenderer | null>(null);
  const keysRef = useRef<Set<string>>(new Set());
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; lastX: number; lastY: number; moved: boolean }>({
    active: false,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    moved: false,
  });

  const flashNotice = useCallback((msg: string) => {
    setStatusNotice(msg);
  }, []);

  useEffect(() => {
    if (!statusNotice) return;
    const timer = window.setTimeout(() => setStatusNotice(null), 3200);
    return () => window.clearTimeout(timer);
  }, [statusNotice]);

  // Refresh Hybrid Rust kernel stats periodically
  useEffect(() => {
    const id = window.setInterval(() => {
      setLiveHybridStats(getRustLiveLogicStats());
    }, 900);
    return () => window.clearInterval(id);
  }, []);

  // Load real mc_canary.wasm binary
  useEffect(() => {
    let cancelled = false;
    setLoadState('loading');
    setErrorText(null);

    void loadRustCanaryWasm().then((loaded) => {
      if (cancelled) return;
      if (!loaded) {
        setLoadState('error');
        setErrorText('Не удалось загрузить public/wasm/mc_canary.wasm.');
        return;
      }
      loaded.initEngine(appliedSeed, true, renderDistance);
      loaded.setScreen(0);
      setKernel(loaded);
      setLoadState('ready');
    });

    return () => {
      cancelled = true;
    };
  }, []);

  // Mount Pure-Rust Direct-GPU WebGL2 Renderer once kernel + canvas are ready
  useEffect(() => {
    if (!kernel || !webglCanvasRef.current) return;
    let renderer: RustUltraCanaryRenderer | null = null;
    try {
      renderer = new RustUltraCanaryRenderer(webglCanvasRef.current, kernel, (stats) => {
        setFrameStats(stats);
      });
      rendererRef.current = renderer;
      renderer.start();
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Ошибка инициализации WebGL2');
    }

    return () => {
      if (document.pointerLockElement === webglCanvasRef.current) {
        document.exitPointerLock();
      }
      renderer?.dispose();
      rendererRef.current = null;
      try {
        kernel.setMove(0, 0, false, false, false);
        kernel.setScreen(0);
      } catch {
        // ignore teardown errors
      }
    };
  }, [kernel]);

  // Run initial benchmark & scan when kernel loads
  const executeStress = useCallback(
    (activeKernel: RustCanaryKernel, profile: RustCanaryStressProfile) => {
      setRunningProfile(profile);
      window.setTimeout(() => {
        try {
          const cleanSeed = seed.trim() || 'ultra-canary-11';
          const nextReport = runRustCanaryBenchmarkSuite(
            activeKernel,
            cleanSeed,
            chunkX,
            chunkZ,
            profile,
          );
          setReport(nextReport);
          setLiveHybridStats(getRustLiveLogicStats());
        } catch (err) {
          setErrorText(err instanceof Error ? err.message : 'Ошибка стресс-теста WASM');
        } finally {
          setRunningProfile(null);
        }
      }, 24);
    },
    [seed, chunkX, chunkZ],
  );

  useEffect(() => {
    if (!kernel || report) return;
    executeStress(kernel, 'standard');
  }, [kernel, report, executeStress]);

  // Update 64x64 WASM Scanner whenever parameters change
  useEffect(() => {
    if (!kernel) return;
    const grid = sampleRustCanaryTerrainGrid(
      kernel,
      appliedSeed,
      chunkX,
      chunkZ,
      64,
      scannerMode,
      ySlice,
    );
    setTerrainGrid(grid);
  }, [kernel, appliedSeed, chunkX, chunkZ, scannerMode, ySlice]);

  // Paint scanner canvas
  useEffect(() => {
    if (activeTab !== 'scanner' || !terrainGrid || !scannerCanvasRef.current) return;
    const canvas = scannerCanvasRef.current;
    const { size, values, min, max, mode } = terrainGrid;
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const img = ctx.createImageData(size, size);
    for (let i = 0; i < values.length; i += 1) {
      const [r, g, b] = colorForScannerValue(mode, values[i], min, max);
      const off = i * 4;
      img.data[off] = r;
      img.data[off + 1] = g;
      img.data[off + 2] = b;
      img.data[off + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }, [activeTab, terrainGrid]);

  // Sync WASD / Space / Shift / Ctrl / F / 1-9 input directly to Rust kernel
  const pushMovementKeys = useCallback(() => {
    if (!kernel) return;
    const keys = keysRef.current;
    if (!firstPerson) {
      kernel.setMove(0, 0, false, false, false);
      return;
    }
    const forward = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
    const strafe = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    const sprint = keys.has('ShiftLeft') || keys.has('ShiftRight');
    const jump = keys.has('Space');
    const crouch = keys.has('ControlLeft') || keys.has('KeyC');
    kernel.setMove(forward, strafe, sprint, jump, crouch);
  }, [kernel, firstPerson]);

  useEffect(() => {
    pushMovementKeys();
  }, [firstPerson, pushMovementKeys]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA');

      if (e.key === 'Escape') {
        if (document.pointerLockElement) {
          document.exitPointerLock();
        } else {
          onClose();
        }
        return;
      }

      if (inInput || !kernel) return;

      if (e.code >= 'Digit1' && e.code <= 'Digit9') {
        const slot = Number(e.code.slice(5)) - 1;
        kernel.raw.canary_select_slot(slot);
        return;
      }

      if (e.code === 'KeyF' && firstPerson) {
        e.preventDefault();
        const flying = kernel.raw.canary_toggle_fly() === 1;
        rendererRef.current?.setFlyingTracked(flying);
        flashNotice(flying ? 'Полёт Rust-ядра: ВКЛ' : 'Полёт Rust-ядра: ВЫКЛ');
        return;
      }

      if (
        firstPerson &&
        ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft', 'ShiftRight', 'ControlLeft', 'KeyC', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)
      ) {
        e.preventDefault();
        keysRef.current.add(e.code);
        pushMovementKeys();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (keysRef.current.has(e.code)) {
        keysRef.current.delete(e.code);
        pushMovementKeys();
      }
    };

    const onBlur = () => {
      keysRef.current.clear();
      pushMovementKeys();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [kernel, firstPerson, onClose, pushMovementKeys, flashNotice]);

  // Direct world manipulation handlers
  const handleApplySeed = () => {
    const clean = seed.trim() || 'ultra-canary-11';
    setAppliedSeed(clean);
    if (kernel) {
      kernel.initEngine(clean, frameStats.creative, renderDistance);
      kernel.setScreen(firstPerson ? 1 : 0);
      flashNotice(`Сид Rust-ядра обновлён: ${clean}`);
    }
  };

  const handleToggleFirstPerson = (enable: boolean) => {
    setFirstPerson(enable);
    if (!kernel) return;
    kernel.setScreen(enable ? 1 : 0);
    if (!enable && document.pointerLockElement === webglCanvasRef.current) {
      document.exitPointerLock();
    }
    flashNotice(enable ? 'От 1-го лица: WASD + мышь + ЛКМ/ПКМ' : 'Режим 3D-облёта мира');
  };

  const handleRenderDistance = (chunks: number) => {
    setRenderDistance(chunks);
    if (kernel) {
      kernel.setRenderDistance(chunks);
      flashNotice(`Чистая дальность Rust: ${chunks} чанков (0 LOD)`);
    }
  };

  const handleTimePreset = (value: number, label: string) => {
    if (!kernel) return;
    kernel.raw.canary_set_time_of_day(value);
    flashNotice(`Время неба Rust: ${label}`);
  };

  const handleWeatherPreset = (code: 0 | 1 | 2, label: string) => {
    setWeatherCode(code);
    if (!kernel) return;
    kernel.raw.canary_set_weather(code);
    flashNotice(`Погода Rust: ${label}`);
  };

  const handleToggleCreative = () => {
    if (!kernel) return;
    const next = !frameStats.creative;
    kernel.raw.canary_set_creative(next ? 1 : 0);
    flashNotice(next ? 'Режим Rust: Творческий' : 'Режим Rust: Выживание');
  };

  const handleToggleFly = () => {
    if (!kernel) return;
    const flying = kernel.raw.canary_toggle_fly() === 1;
    rendererRef.current?.setFlyingTracked(flying);
    flashNotice(flying ? 'Полёт Rust: ВКЛ' : 'Полёт Rust: ВЫКЛ');
  };

  const handleToggleAudio = () => {
    if (!rendererRef.current) return;
    const enabled = rendererRef.current.toggleRustAudio();
    setAudioOn(enabled);
    flashNotice(enabled ? 'Rust 32-bit Float DSP Аудио: ВКЛ' : 'Rust DSP Аудио: ВЫКЛ');
  };

  const handleSpawnMob = (kindCode: number, label: string) => {
    if (!kernel) return;
    const count = kernel.raw.canary_spawn_director_mob(kindCode) >>> 0;
    flashNotice(`Призван ${label} · Всего мобов SoA: ${count}`);
  };

  const handleBreakBlock = () => {
    if (!kernel) return;
    const ok = kernel.raw.canary_break_target_block() === 1;
    if (ok) flashNotice('Блок разрушен в Rust-ядре');
  };

  const handlePlaceBlock = () => {
    if (!kernel) return;
    const ok = kernel.raw.canary_place_target_block() === 1;
    if (ok) flashNotice('Блок установлен в Rust-ядре');
  };

  // WebGL2 Canvas Pointer / Mouse Look & Block Interaction
  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!kernel) return;
    if (!firstPerson) {
      handleToggleFirstPerson(true);
    }
    if (e.button === 2) {
      e.preventDefault();
      handlePlaceBlock();
      return;
    }
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      moved: false,
    };
  };

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!kernel) return;
    if (document.pointerLockElement === webglCanvasRef.current) {
      kernel.addLookDelta(e.movementX * 0.0026, -e.movementY * 0.0026);
      return;
    }
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.lastX;
    const dy = e.clientY - dragRef.current.lastY;
    dragRef.current.lastX = e.clientX;
    dragRef.current.lastY = e.clientY;
    if (Math.hypot(e.clientX - dragRef.current.startX, e.clientY - dragRef.current.startY) > 5) {
      dragRef.current.moved = true;
    }
    kernel.addLookDelta(dx * 0.0045, -dy * 0.0045);
  };

  const handleCanvasMouseUp = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (e.button === 0 && dragRef.current.active && !dragRef.current.moved && firstPerson) {
      handleBreakBlock();
    }
    dragRef.current.active = false;
  };

  const handleScannerCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / Math.max(1, rect.width) - 0.5;
    const nz = (e.clientY - rect.top) / Math.max(1, rect.height) - 0.5;
    const stepX = Math.round(nx * 6);
    const stepZ = Math.round(nz * 6);
    if (stepX !== 0 || stepZ !== 0) {
      setChunkX((v) => v + stepX);
      setChunkZ((v) => v + stepZ);
    }
  };

  // Embedded Live Gemini Decision 2 Director on Pure-Rust WebGL2 Frame
  const handleRunRustDecision = async (mode: DecisionMode) => {
    if (!kernel || decisionBusy) return;
    setDecisionBusy(true);
    setDecisionError(null);
    setDecisionAppliedText(null);

    try {
      const snap = rendererRef.current?.captureSnapshotDataUrl() ?? null;
      setDecisionSnapshot(snap);

      const weatherStr = weatherCode === 1 ? 'rain' : weatherCode === 2 ? 'snow' : 'clear';
      const slotInfo = RUST_HOTBAR_SLOTS[frameStats.selectedSlot] ?? RUST_HOTBAR_SLOTS[0];
      const res = await evaluateGeminiDecision({
        mode,
        screenshotDataUrl: snap,
        imageResolution: mode === 'scene_critic' ? 'medium' : 'low',
        telemetry: {
          seed: appliedSeed,
          creative: frameStats.creative,
          pos: {
            x: Math.round(frameStats.pos.x * 10) / 10,
            y: Math.round(frameStats.pos.y * 10) / 10,
            z: Math.round(frameStats.pos.z * 10) / 10,
          },
          health: Math.round(kernel.playerHealth()),
          hunger: Math.round(kernel.playerHunger()),
          blocksMined: frameStats.blocksMined,
          blocksPlaced: frameStats.blocksPlaced,
          renderedChunks: frameStats.chunksLoaded,
          mobCount: frameStats.mobsActive,
          timeOfDay: frameStats.timeOfDay,
          selectedBlock: slotInfo.label,
          weather: weatherStr,
          dimension: 'overworld',
          shaderMode: 'rust_webgl2_direct',
        },
      });
      setDecisionResult(res);
    } catch (err) {
      setDecisionError(err instanceof Error ? err.message : 'Ошибка запроса к Gemini Decision 2');
    } finally {
      setDecisionBusy(false);
    }
  };

  const handleApplyDecisionToRust = (action: DirectorActionRecommendation) => {
    if (!kernel) return;
    const applied: string[] = [];
    if (typeof action.timeOfDay === 'number') {
      kernel.raw.canary_set_time_of_day(action.timeOfDay);
      applied.push(`время ${formatDayPhase(action.timeOfDay)}`);
    }
    if (typeof action.weatherCode === 'number') {
      kernel.raw.canary_set_weather(action.weatherCode);
      setWeatherCode(action.weatherCode);
      applied.push(
        action.weatherCode === 1 ? 'дождь' : action.weatherCode === 2 ? 'снег' : 'ясно',
      );
    }
    if (typeof action.spawnMobCode === 'number') {
      const count = Math.max(1, Math.min(3, action.spawnCount ?? 1));
      let total = 0;
      for (let i = 0; i < count; i += 1) {
        total = kernel.raw.canary_spawn_director_mob(action.spawnMobCode) >>> 0;
      }
      applied.push(`призвано +${count} (мобов: ${total})`);
    } else if (action.spawnMobKind) {
      const code =
        action.spawnMobKind === 'zombie' || action.spawnMobKind === 'skeleton'
          ? 4
          : action.spawnMobKind === 'villager'
            ? 2
            : 0;
      const total = kernel.raw.canary_spawn_director_mob(code) >>> 0;
      applied.push(`моб SoA призван (всего ${total})`);
    }
    if (applied.length === 0) {
      kernel.raw.canary_set_time_of_day(0.72);
      applied.push('закат активирован');
    }
    const text = `Исполнено в Rust-ядре: ${applied.join(' · ')}`;
    setDecisionAppliedText(text);
    flashNotice(text);
  };

  return (
    <div
      className="fixed inset-0 z-50 mc-brutal-bg flex flex-col overflow-hidden text-[#f2f2f0]"
      role="dialog"
      aria-modal="true"
      aria-label="Rust V1.5 Stable Studio"
      data-testid="rust-canary-modal"
    >
      {/* Top Forged Industrial Header */}
      <header className="shrink-0 bg-[#121214] border-b-4 border-[#050506] px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="bg-[#8f1d1d] border-2 border-[#050506] shadow-[inset_2px_2px_0_#c93b3b] px-2 py-0.5 font-pixel text-xs text-[#fff4f4] shrink-0">
            V2.0
          </div>
          <div className="min-w-0">
            <h2 className="font-pixel text-sm sm:text-base tracking-wider text-[#f5f5f2] truncate">
              RUST V2.0 COMPUTE &amp; V1.5 STABLE
            </h2>
            <p className="font-mono text-[10px] sm:text-[11px] font-bold text-[#a2a2aa] truncate">
              mc_canary.wasm · V2.0 ABI 20000 (FLUID + A*) · V1.5 ABI {kernel ? kernel.version() : 15000} · 10 КРЕЙТОВ
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex items-stretch bg-[#09090b] border-2 border-[#2a2a30]">
            <span className="px-2 py-1 font-mono text-[10px] font-bold text-[#8c8c96] border-r border-[#2a2a30] flex items-center">
              СИД
            </span>
            <input
              type="text"
              value={seed}
              onChange={(e) => setSeed(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleApplySeed();
              }}
              data-testid="rust-canary-seed-input"
              aria-label="Сид мира Rust Ultra Canary"
              className="w-28 sm:w-36 px-2 py-1 bg-transparent font-mono text-xs font-bold text-white outline-none"
            />
            <button
              type="button"
              onClick={handleApplySeed}
              className="px-2.5 py-1 bg-[#26262b] hover:bg-[#383840] border-l border-[#2a2a30] font-mono text-[11px] font-bold text-[#f2f2f0] cursor-pointer"
            >
              Пересобрать
            </button>
          </div>

          <button
            type="button"
            data-testid="rust-canary-play-btn"
            onClick={() => {
              onClose();
              onLaunchWithSeed(seed.trim() || 'ultra-canary-11');
            }}
            className="mc-btn-primary px-3 py-1.5 font-mono text-xs font-bold cursor-pointer whitespace-nowrap"
          >
            {isPlaying ? 'Запустить мир с сидом' : 'В основной мир'}
          </button>

          <button
            type="button"
            data-testid="rust-canary-close-btn"
            onClick={onClose}
            className="mc-btn px-3 py-1.5 font-mono text-xs font-bold cursor-pointer whitespace-nowrap"
          >
            Закрыть [ESC]
          </button>
        </div>
      </header>

      {/* Main 2-Column Studio Workspace */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[1fr_440px] gap-3 p-3 overflow-y-auto lg:overflow-hidden">
        {/* LEFT COLUMN: Live Pure-Rust Direct-GPU WebGL2 3D Viewport + Direct World Forge */}
        <section className="flex flex-col gap-2.5 min-h-[420px] lg:min-h-0">
          {/* Live 3D WebGL2 Viewport */}
          <div className="relative flex-1 min-h-[300px] bg-[#070709] border-4 border-[#050506] shadow-[6px_6px_0_#040405] overflow-hidden">
            <canvas
              ref={webglCanvasRef}
              data-testid="rust-canary-webgl-canvas"
              onMouseDown={handleCanvasMouseDown}
              onMouseMove={handleCanvasMouseMove}
              onMouseUp={handleCanvasMouseUp}
              onMouseLeave={() => {
                dragRef.current.active = false;
              }}
              onContextMenu={(e) => e.preventDefault()}
              className="w-full h-full block cursor-crosshair select-none"
            />

            {/* Loading / Error State */}
            {loadState === 'loading' && (
              <div className="absolute inset-0 flex items-center justify-center bg-[#09090b]/90">
                <div className="mc-brutal-slab px-5 py-3 font-mono text-xs font-bold text-[#f2f2f0]">
                  ИНИЦИАЛИЗАЦИЯ MC_CANARY.WASM + DIRECT WEBGL2…
                </div>
              </div>
            )}

            {errorText && (
              <div className="absolute inset-x-3 top-12 bg-[#5a1212] border-2 border-[#c93b3b] px-3 py-2 font-mono text-xs font-bold text-[#ffecec]">
                {errorText}
              </div>
            )}

            {/* Top-Left Compact Live Pure-Rust Telemetry Strip */}
            <div className="pointer-events-none absolute top-2 left-2 flex flex-wrap items-center gap-1 font-mono text-[10px] sm:text-[11px] font-bold">
              <span className="bg-[#0c0c0e]/90 border border-[#3a3a42] px-2 py-0.5 text-[#7fe066]">
                {frameStats.fps} FPS
              </span>
              <span className="bg-[#0c0c0e]/90 border border-[#3a3a42] px-2 py-0.5 text-[#f2f2f0]">
                {frameStats.totalTriangles.toLocaleString('ru-RU')} тр.
              </span>
              <span className="bg-[#0c0c0e]/90 border border-[#3a3a42] px-2 py-0.5 text-[#f0c056]">
                {frameStats.chunksLoaded} ч.
              </span>
              <span className="bg-[#0c0c0e]/90 border border-[#3a3a42] px-2 py-0.5 text-[#d4d4dc]">
                {frameStats.mobsActive} моб.
              </span>
              <span className="bg-[#0c0c0e]/90 border border-[#3a3a42] px-2 py-0.5 text-[#a9a9b5]">
                {frameStats.wasmMemoryMb.toFixed(1)} МБ WASM
              </span>
              <span className="hidden sm:inline bg-[#0c0c0e]/90 border border-[#3a3a42] px-2 py-0.5 text-[#c0c0ca]">
                XYZ {Math.round(frameStats.pos.x)} / {Math.round(frameStats.pos.y)} / {Math.round(frameStats.pos.z)}
              </span>
            </div>

            {/* Top-Right Camera Mode Switch */}
            <div className="absolute top-2 right-2 flex items-center gap-1">
              <button
                type="button"
                onClick={() => handleToggleFirstPerson(false)}
                className={`${!firstPerson ? 'mc-btn-primary' : 'mc-btn'} px-2.5 py-1 font-mono text-[11px] font-bold cursor-pointer`}
              >
                3D-облёт
              </button>
              <button
                type="button"
                data-testid="rust-canary-fps-mode-btn"
                onClick={() => handleToggleFirstPerson(true)}
                className={`${firstPerson ? 'mc-brutal-btn-crimson' : 'mc-btn'} px-2.5 py-1 font-mono text-[11px] font-bold cursor-pointer`}
              >
                От 1-го лица
              </button>
            </div>

            {/* Crisp Voxel Crosshair in 1st-Person Mode */}
            {firstPerson && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="relative w-5 h-5">
                  <div className="absolute left-1/2 top-0 bottom-0 w-[2px] -translate-x-1/2 bg-white/90 shadow-[0_0_2px_#000]" />
                  <div className="absolute top-1/2 left-0 right-0 h-[2px] -translate-y-1/2 bg-white/90 shadow-[0_0_2px_#000]" />
                </div>
              </div>
            )}

            {/* Transient Action Toast inside Viewport */}
            {statusNotice && (
              <div className="pointer-events-none absolute left-1/2 top-11 -translate-x-1/2 bg-[#111114]/95 border-2 border-[#8f1d1d] px-3 py-1 font-mono text-[11px] font-bold text-[#fff0f0] whitespace-nowrap">
                {statusNotice}
              </div>
            )}

            {/* Bottom Controls Hint + 9-Slot Pure-Rust Hotbar */}
            <div className="absolute inset-x-2 bottom-2 flex flex-wrap items-end justify-between gap-2 pointer-events-none">
              <div className="pointer-events-auto flex items-center gap-0.5 bg-[#0c0c0e]/92 border-2 border-[#2a2a30] p-1">
                {RUST_HOTBAR_SLOTS.map((item) => {
                  const active = frameStats.selectedSlot === item.slot;
                  return (
                    <button
                      key={item.slot}
                      type="button"
                      onClick={() => kernel?.raw.canary_select_slot(item.slot)}
                      title={`${item.slot + 1}: ${item.label}`}
                      className={`px-1.5 py-1 border font-mono text-[10px] font-bold cursor-pointer flex items-center gap-1 ${
                        active
                          ? 'bg-[#2c2c34] border-[#f0c056] text-[#fff6d0]'
                          : 'bg-[#141418] border-[#2c2c32] text-[#b4b4be] hover:bg-[#202026]'
                      }`}
                    >
                      <span
                        className="inline-block w-2.5 h-2.5 border border-black shrink-0"
                        style={{ backgroundColor: item.color }}
                      />
                      <span className="hidden xl:inline">{item.label}</span>
                      <span className="xl:hidden">{item.slot + 1}</span>
                    </button>
                  );
                })}
              </div>

              <div className="pointer-events-auto flex items-center gap-1">
                {firstPerson && (
                  <>
                    <button
                      type="button"
                      onClick={handleBreakBlock}
                      className="mc-btn px-2 py-1 font-mono text-[10px] font-bold cursor-pointer"
                    >
                      Сломать [ЛКМ]
                    </button>
                    <button
                      type="button"
                      onClick={handlePlaceBlock}
                      className="mc-btn px-2 py-1 font-mono text-[10px] font-bold cursor-pointer"
                    >
                      Поставить [ПКМ]
                    </button>
                  </>
                )}
                <span className="bg-[#0c0c0e]/90 border border-[#3a3a42] px-2 py-1 font-mono text-[10px] font-bold text-[#d4d4dc]">
                  Добыто: {frameStats.blocksMined} · Постр.: {frameStats.blocksPlaced}
                </span>
              </div>
            </div>
          </div>

          {/* Direct Pure-Rust World Forge Control Bar */}
          <div className="mc-brutal-slab p-2.5 flex flex-col gap-2 shrink-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              {/* Time presets */}
              <div className="flex items-center gap-1 flex-wrap">
                <span className="font-mono text-[10px] font-bold text-[#9c9ca6] mr-1">
                  НЕБО ({formatDayPhase(frameStats.timeOfDay)}):
                </span>
                {TIME_PRESETS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => handleTimePreset(t.value, t.label)}
                    className="mc-btn px-2 py-1 font-mono text-[10px] font-bold cursor-pointer"
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {/* Weather presets */}
              <div className="flex items-center gap-1 flex-wrap">
                <span className="font-mono text-[10px] font-bold text-[#9c9ca6] mr-1">ПОГОДА:</span>
                {WEATHER_PRESETS.map((w) => (
                  <button
                    key={w.code}
                    type="button"
                    onClick={() => handleWeatherPreset(w.code, w.label)}
                    className={`${weatherCode === w.code ? 'mc-btn-primary' : 'mc-btn'} px-2 py-1 font-mono text-[10px] font-bold cursor-pointer`}
                  >
                    {w.label}
                  </button>
                ))}
              </div>

              {/* Mode / Fly / Rust DSP Audio */}
              <div className="flex items-center gap-1 flex-wrap">
                <button
                  type="button"
                  onClick={handleToggleCreative}
                  className={`${frameStats.creative ? 'mc-btn-primary' : 'mc-btn'} px-2 py-1 font-mono text-[10px] font-bold cursor-pointer`}
                >
                  {frameStats.creative ? 'Творческий' : 'Выживание'}
                </button>
                <button
                  type="button"
                  onClick={handleToggleFly}
                  className={`${frameStats.flying ? 'mc-btn-primary' : 'mc-btn'} px-2 py-1 font-mono text-[10px] font-bold cursor-pointer`}
                >
                  Полёт [F]
                </button>
                <button
                  type="button"
                  onClick={handleToggleAudio}
                  className={`${audioOn ? 'mc-brutal-btn-crimson' : 'mc-btn'} px-2 py-1 font-mono text-[10px] font-bold cursor-pointer`}
                >
                  {audioOn ? 'Rust DSP: ВКЛ' : 'Rust DSP: ВЫКЛ'}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[#2a2a30]">
              {/* Pure-Rust Render Distance */}
              <div className="flex items-center gap-1 flex-wrap">
                <span className="font-mono text-[10px] font-bold text-[#9c9ca6] mr-1">
                  ЧИСТЫЕ ЧАНКИ (0 LOD):
                </span>
                {RENDER_DISTANCE_OPTIONS.map((chunks) => (
                  <button
                    key={chunks}
                    type="button"
                    onClick={() => handleRenderDistance(chunks)}
                    className={`${renderDistance === chunks ? 'mc-btn-primary' : 'mc-btn'} px-2 py-1 font-mono text-[10px] font-bold cursor-pointer`}
                  >
                    {chunks} ч.
                  </button>
                ))}
              </div>

              {/* Direct Rust SoA Mob Spawner */}
              <div className="flex items-center gap-1 flex-wrap">
                <span className="font-mono text-[10px] font-bold text-[#9c9ca6] mr-1">
                  СПАВН SoA:
                </span>
                <button
                  type="button"
                  onClick={() => handleSpawnMob(0, 'Овца')}
                  className="mc-btn px-2 py-1 font-mono text-[10px] font-bold cursor-pointer"
                >
                  +Овца
                </button>
                <button
                  type="button"
                  onClick={() => handleSpawnMob(2, 'Житель')}
                  className="mc-btn px-2 py-1 font-mono text-[10px] font-bold cursor-pointer"
                >
                  +Житель
                </button>
                <button
                  type="button"
                  onClick={() => handleSpawnMob(4, 'Зомби')}
                  className="mc-brutal-btn-crimson px-2 py-1 font-mono text-[10px] font-bold cursor-pointer"
                >
                  +Зомби
                </button>
              </div>
            </div>
          </div>
        </section>

        <CanaryTabs
          activeTab={activeTab} setActiveTab={setActiveTab} kernel={kernel} runningProfile={runningProfile}
          executeStress={executeStress} report={report} frameStats={frameStats} liveHybridStats={liveHybridStats}
          scannerMode={scannerMode} setScannerMode={setScannerMode} chunkX={chunkX} setChunkX={setChunkX}
          chunkZ={chunkZ} setChunkZ={setChunkZ} ySlice={ySlice} setYSlice={setYSlice}
          scannerCanvasRef={scannerCanvasRef} handleScannerCanvasClick={handleScannerCanvasClick}
          terrainGrid={terrainGrid} decisionBusy={decisionBusy} handleRunRustDecision={handleRunRustDecision}
          decisionError={decisionError} decisionSnapshot={decisionSnapshot} decisionResult={decisionResult}
          handleApplyDecisionToRust={handleApplyDecisionToRust} decisionAppliedText={decisionAppliedText}
        />
      </div>
    </div>
  );
}
