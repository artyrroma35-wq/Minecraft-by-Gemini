import type { MouseEvent, RefObject } from 'react';
import type { DecisionEvaluateResponse, DecisionMode, DirectorActionRecommendation } from '../../services/geminiDecisions';
import type { RustCanaryBenchmarkReport, RustCanaryScannerMode, RustCanaryStressProfile, RustCanaryTerrainGrid } from '../../services/rustCanaryBenchmark';
import type { RustCanaryKernel } from '../../services/rustCanaryWasm';
import type { RustLiveLogicStats } from '../../services/rustLiveLogic';
import type { RustWebGlFrameStats } from '../../services/rustUltraCanaryRenderer';
import type { StudioTab } from './canaryHelpers';

export interface CanaryTabsProps {
  activeTab: StudioTab;
  setActiveTab: (t: StudioTab) => void;
  kernel: RustCanaryKernel | null;
  runningProfile: RustCanaryStressProfile | null;
  executeStress: (k: RustCanaryKernel, profile: RustCanaryStressProfile) => void;
  report: RustCanaryBenchmarkReport | null;
  frameStats: RustWebGlFrameStats;
  liveHybridStats: RustLiveLogicStats;
  scannerMode: RustCanaryScannerMode;
  setScannerMode: (m: RustCanaryScannerMode) => void;
  chunkX: number;
  setChunkX: (v: number) => void;
  chunkZ: number;
  setChunkZ: (v: number) => void;
  ySlice: number;
  setYSlice: (v: number) => void;
  scannerCanvasRef: RefObject<HTMLCanvasElement | null>;
  handleScannerCanvasClick: (e: MouseEvent<HTMLCanvasElement>) => void;
  terrainGrid: RustCanaryTerrainGrid | null;
  decisionBusy: boolean;
  handleRunRustDecision: (mode: DecisionMode) => Promise<void>;
  decisionError: string | null;
  decisionSnapshot: string | null;
  decisionResult: DecisionEvaluateResponse | null;
  handleApplyDecisionToRust: (action: DirectorActionRecommendation) => void;
  decisionAppliedText: string | null;
}

export function CanaryTabs({
  activeTab, setActiveTab, kernel, runningProfile, executeStress, report, frameStats, liveHybridStats,
  scannerMode, setScannerMode, chunkX, setChunkX, chunkZ, setChunkZ, ySlice, setYSlice,
  scannerCanvasRef, handleScannerCanvasClick, terrainGrid,
  decisionBusy, handleRunRustDecision, decisionError, decisionSnapshot, decisionResult,
  handleApplyDecisionToRust, decisionAppliedText,
}: CanaryTabsProps) {
  return (
        <aside className="mc-brutal-slab flex flex-col min-h-[420px] lg:min-h-0 overflow-hidden">
          {/* 3 Brutal Tabs */}
          <div className="grid grid-cols-3 border-b-4 border-[#050506] bg-[#0e0e11] shrink-0">
            {(
              [
                ['stress', 'Стресс-лаб V1.5'],
                ['scanner', 'Сканер мира'],
                ['decision', 'Decision 2'],
              ] as const
            ).map(([id, label]) => {
              const selected = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  data-testid={`rust-canary-tab-${id}`}
                  onClick={() => setActiveTab(id)}
                  className={`py-2.5 px-2 font-mono text-[11px] font-bold cursor-pointer border-r border-[#050506] last:border-r-0 transition-colors ${
                    selected
                      ? 'bg-[#8f1d1d] text-[#fff4f4] shadow-[inset_0_2px_0_#c93b3b]'
                      : 'bg-[#18181c] text-[#a8a8b2] hover:bg-[#232329] hover:text-white'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {/* Tab Content Area */}
          <div className="flex-1 min-h-0 overflow-y-auto p-3 flex flex-col gap-3">
            {/* TAB 1: ULTRA-SCALE STRESS LAB V1.5 */}
            {activeTab === 'stress' && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    data-testid="rust-canary-run-btn"
                    disabled={!kernel || runningProfile !== null}
                    onClick={() => kernel && executeStress(kernel, 'standard')}
                    className="mc-btn-primary py-2 px-2 font-mono text-[11px] font-bold cursor-pointer"
                  >
                    {runningProfile === 'standard' ? 'Прогон…' : 'Экспресс V1.5'}
                  </button>
                  <button
                    type="button"
                    data-testid="rust-canary-ultra-btn"
                    disabled={!kernel || runningProfile !== null}
                    onClick={() => kernel && executeStress(kernel, 'ultra_marathon')}
                    className="mc-brutal-btn-crimson py-2 px-2 font-mono text-[11px] font-bold cursor-pointer"
                  >
                    {runningProfile === 'ultra_marathon' ? 'Марафон…' : 'УЛЬТРА-МАРАФОН'}
                  </button>
                </div>

                {/* 4 Forged KPI Tiles */}
                <div className="grid grid-cols-2 gap-2">
                  <div className="bg-[#0e0e11] border-2 border-[#2a2a30] p-2">
                    <div className="font-mono text-[10px] font-bold text-[#8e8e98]">ПРОПУСКНАЯ СПОС.</div>
                    <div className="font-mono-num text-sm font-bold text-[#7fe066]">
                      {report ? `${report.megaVoxelsPerSec.toFixed(1)} Mвокс/с` : '—'}
                    </div>
                  </div>
                  <div className="bg-[#0e0e11] border-2 border-[#2a2a30] p-2">
                    <div className="font-mono text-[10px] font-bold text-[#8e8e98]">СЖАТИЕ GREEDY</div>
                    <div className="font-mono-num text-sm font-bold text-[#f0c056]">
                      {report ? `${report.mesh.reductionRatio.toFixed(2)}× (${report.chunksMeshedCount} ч.)` : '—'}
                    </div>
                  </div>
                  <div className="bg-[#0e0e11] border-2 border-[#2a2a30] p-2">
                    <div className="font-mono text-[10px] font-bold text-[#8e8e98]">ДИСК 512 ЧАНКОВ</div>
                    <div className="font-mono-num text-sm font-bold text-[#f2f2f0]">
                      {report ? report.disk512Count.toLocaleString('ru-RU') : '—'}
                    </div>
                  </div>
                  <div className="bg-[#0e0e11] border-2 border-[#2a2a30] p-2">
                    <div className="font-mono text-[10px] font-bold text-[#8e8e98]">WASM ЛИНЕЙНАЯ RAM</div>
                    <div className="font-mono-num text-sm font-bold text-[#ff8f7a]">
                      {report ? `${report.wasmMemoryMb.toFixed(1)} МБ` : `${frameStats.wasmMemoryMb.toFixed(1)} МБ`}
                    </div>
                  </div>
                </div>

                {/* Benchmark Rows Table */}
                <div className="bg-[#0d0d10] border-2 border-[#2a2a30]">
                  <div className="px-2.5 py-1.5 bg-[#1b1b20] border-b border-[#2a2a30] flex items-center justify-between gap-2 font-mono text-[11px] font-bold">
                    <span className="text-[#e4e4ec]">
                      {report?.profile === 'ultra_marathon'
                        ? 'УЛЬТРА-МАРАФОН (25 ч · 512 моб · 240 т)'
                        : 'ПРОГОН 6 ПОДСИСТЕМ RUST'}
                    </span>
                    <span className="font-mono-num text-[#7fe066]" data-testid="rust-canary-total-ms">
                      {report ? `${report.totalMs.toFixed(1)} мс` : '…'}
                    </span>
                  </div>

                  <div className="divide-y divide-[#232329]" data-testid="rust-canary-benchmark-rows">
                    {report?.rows.map((row) => (
                      <div key={row.id} className="px-2.5 py-2 flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-mono text-[11px] font-bold text-[#f2f2f0] leading-tight">
                            {row.label}
                          </div>
                          <div className="font-mono text-[10px] text-[#a0a0aa] mt-0.5">
                            {row.resultText}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="font-mono-num text-[11px] font-bold text-[#f0c056]">
                            {row.durationMs.toFixed(2)} мс
                          </div>
                          {row.throughputLabel && (
                            <div className="font-mono text-[9px] font-bold text-[#7fe066]">
                              {row.throughputLabel}
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Live Hybrid Rust Kernel Telemetry (Main World Engine Counters) */}
                <div className="bg-[#0d0d10] border-2 border-[#2a2a30] p-2.5 flex flex-col gap-1.5">
                  <div className="flex items-center justify-between font-mono text-[10px] font-bold text-[#b8b8c2]">
                    <span>ЖИВОЕ ЯДРО ОСНОВНОГО МИРА (HYBRID RUST)</span>
                    <span className={liveHybridStats.active ? 'text-[#7fe066]' : 'text-[#888892]'}>
                      {liveHybridStats.active ? 'АКТИВНО' : 'ОЖИДАНИЕ'}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 font-mono text-[10px]">
                    <div className="bg-[#151519] border border-[#26262e] px-2 py-1">
                      <div className="text-[#8a8a94]">Чанки синхр.</div>
                      <div className="font-bold text-white font-mono-num">
                        {liveHybridStats.chunksSynced.toLocaleString('ru-RU')}
                      </div>
                    </div>
                    <div className="bg-[#151519] border border-[#26262e] px-2 py-1">
                      <div className="text-[#8a8a94]">Мешер Rust</div>
                      <div className="font-bold text-white font-mono-num">
                        {liveHybridStats.chunksMeshed.toLocaleString('ru-RU')}
                      </div>
                    </div>
                    <div className="bg-[#151519] border border-[#26262e] px-2 py-1">
                      <div className="text-[#8a8a94]">Светосетки</div>
                      <div className="font-bold text-white font-mono-num">
                        {liveHybridStats.lightGridsComputed.toLocaleString('ru-RU')}
                      </div>
                    </div>
                    <div className="bg-[#151519] border border-[#26262e] px-2 py-1">
                      <div className="text-[#8a8a94]">Физика (шаги)</div>
                      <div className="font-bold text-white font-mono-num">
                        {liveHybridStats.physicsSteps.toLocaleString('ru-RU')}
                      </div>
                    </div>
                    <div className="bg-[#151519] border border-[#26262e] px-2 py-1">
                      <div className="text-[#8a8a94]">Рейкаст DDA</div>
                      <div className="font-bold text-white font-mono-num">
                        {liveHybridStats.raycastCalls.toLocaleString('ru-RU')}
                      </div>
                    </div>
                    <div className="bg-[#151519] border border-[#26262e] px-2 py-1">
                      <div className="text-[#8a8a94]">Вершины</div>
                      <div className="font-bold text-white font-mono-num">
                        {liveHybridStats.verticesBuilt.toLocaleString('ru-RU')}
                      </div>
                    </div>
                  </div>
                </div>
              </>
            )}

            {/* TAB 2: 3-MODE INTERACTIVE WASM WORLD SCANNER */}
            {activeTab === 'scanner' && (
              <>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      ['terrain', 'Рельеф FBM'],
                      ['caves_3d', 'Пещеры 3D'],
                      ['mesh_heat', 'Мешер 5×5'],
                    ] as const
                  ).map(([m, label]) => (
                    <button
                      key={m}
                      type="button"
                      aria-pressed={scannerMode === m}
                      data-testid={`rust-scanner-mode-${m}`}
                      onClick={() => setScannerMode(m)}
                      className={`${scannerMode === m ? 'mc-brutal-btn-crimson' : 'mc-btn'} py-1.5 px-1 font-mono text-[10px] font-bold cursor-pointer whitespace-nowrap`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {/* Chunk Coordinates & Random Jump */}
                <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-1.5 items-end">
                  <label className="min-w-0 flex flex-col gap-0.5 font-mono text-[10px] font-bold text-[#a4a4ae]">
                    Чанк X
                    <input
                      type="number"
                      value={chunkX}
                      onChange={(e) => setChunkX(Number(e.target.value) || 0)}
                      className="w-full min-w-0 px-2 py-1 bg-[#0b0b0e] border-2 border-[#2a2a30] font-mono text-xs font-bold text-white outline-none"
                    />
                  </label>
                  <label className="min-w-0 flex flex-col gap-0.5 font-mono text-[10px] font-bold text-[#a4a4ae]">
                    Чанк Z
                    <input
                      type="number"
                      value={chunkZ}
                      onChange={(e) => setChunkZ(Number(e.target.value) || 0)}
                      className="w-full min-w-0 px-2 py-1 bg-[#0b0b0e] border-2 border-[#2a2a30] font-mono text-xs font-bold text-white outline-none"
                    />
                  </label>
                  <button
                    type="button"
                    data-testid="rust-canary-random-chunk-btn"
                    onClick={() => {
                      setChunkX(Math.floor(Math.random() * 64) - 32);
                      setChunkZ(Math.floor(Math.random() * 64) - 32);
                    }}
                    className="mc-btn px-2.5 py-1.5 font-mono text-[10px] font-bold cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Случ. чанк
                  </button>
                </div>

                {/* Interactive Y-Depth Slice Slider for 3D Caves */}
                {scannerMode === 'caves_3d' && (
                  <div className="bg-[#0e0e11] border-2 border-[#2a2a30] px-2.5 py-2 flex flex-col gap-1">
                    <div className="flex items-center justify-between font-mono text-[11px] font-bold">
                      <span className="text-[#c6c6d0]">Глубина 3D-среза пещер</span>
                      <span className="text-[#f0c056]">Y = {ySlice}</span>
                    </div>
                    <input
                      type="range"
                      min={-48}
                      max={96}
                      step={2}
                      value={ySlice}
                      onChange={(e) => setYSlice(Number(e.target.value))}
                      className="w-full accent-[#c93b3b] cursor-pointer"
                    />
                  </div>
                )}

                {/* Crisp Pixelated 64x64 WASM Scanner Canvas */}
                <div className="bg-[#08080a] border-4 border-[#050506] p-2 flex flex-col items-center gap-2">
                  <canvas
                    ref={scannerCanvasRef}
                    data-testid="rust-canary-terrain-canvas"
                    onClick={handleScannerCanvasClick}
                    title="Кликните по карте, чтобы сместить координаты чанка"
                    className="w-full max-w-[340px] aspect-square pixelated border-2 border-[#2c2c34] cursor-pointer"
                  />
                  <div className="w-full flex items-center justify-between font-mono text-[10px] font-bold text-[#a4a4ae]">
                    <span>
                      Сетка 64×64 · Чанк ({chunkX}, {chunkZ})
                    </span>
                    <span className="text-[#7fe066]">
                      {terrainGrid ? `${terrainGrid.durationMs.toFixed(1)} мс` : '…'}
                    </span>
                  </div>
                  <p className="w-full font-mono text-[10px] text-[#8e8e98] leading-snug">
                    {scannerMode === 'terrain'
                      ? 'FBM 2D рельеф (canary_noise_fbm2d): синий — океан, зелёный — равнины/лес, белый — снежные пики. Клик по карте сдвигает чанк.'
                      : scannerMode === 'caves_3d'
                        ? 'Объёмный 3D-шум (canary_noise_3d): оранжевые области — открытые пещерные залы на высоте Y=' + ySlice + '.'
                        : 'Тепловая карта u64 Binary Greedy Mesher по сетке 5×5 чанков: зелёный — малая плотность, красный — сложный рельеф.'}
                  </p>
                </div>
              </>
            )}

            {/* TAB 3: EMBEDDED GEMINI DECISION 2 DIRECTOR FOR PURE-RUST 3D ENGINE */}
            {activeTab === 'decision' && (
              <>
                <div className="bg-[#0e0e11] border-2 border-[#2a2a30] p-2.5 font-mono text-[11px] text-[#c8c8d2] leading-snug">
                  Прямой мост: снимает живой 3D-кадр с Pure-Rust WebGL2 канваса, отправляет в{' '}
                  <span className="font-bold text-[#f0c056]">gemini-decision-2</span> (0 выходных токенов) и
                  применяет вердикт прямо в <span className="font-bold text-white">mc_canary.wasm</span>.
                </div>

                <div className="grid grid-cols-1 gap-2">
                  <button
                    type="button"
                    data-testid="rust-decision-director-btn"
                    disabled={!kernel || decisionBusy}
                    onClick={() => void handleRunRustDecision('world_director')}
                    className="mc-brutal-btn-crimson py-2.5 px-3 font-mono text-xs font-bold cursor-pointer"
                  >
                    {decisionBusy ? 'Оценка 3D-кадра Rust…' : 'ИИ-директор по 3D-кадру Rust'}
                  </button>
                  <button
                    type="button"
                    data-testid="rust-decision-critic-btn"
                    disabled={!kernel || decisionBusy}
                    onClick={() => void handleRunRustDecision('scene_critic')}
                    className="mc-btn py-2 px-3 font-mono text-xs font-bold cursor-pointer"
                  >
                    Критик 3D-сцены Rust (композиция и свет)
                  </button>
                </div>

                {decisionError && (
                  <div className="bg-[#4b1212] border-2 border-[#c93b3b] p-2.5 font-mono text-[11px] font-bold text-[#ffecec]">
                    {decisionError}
                  </div>
                )}

                {decisionSnapshot && (
                  <div className="bg-[#0a0a0d] border-2 border-[#2a2a30] p-1.5 flex items-center gap-2">
                    <img
                      src={decisionSnapshot}
                      alt="Снимок 3D-кадра Rust WebGL2"
                      className="w-24 h-14 object-cover border border-[#3a3a44] shrink-0"
                    />
                    <div className="min-w-0 font-mono text-[10px]">
                      <div className="font-bold text-[#f2f2f0]">Снимок Rust WebGL2</div>
                      {decisionResult && (
                        <div className="text-[#7fe066] font-bold mt-0.5">
                          {decisionResult.elapsedMs} мс · {decisionResult.totalOutputTokens} токенов ·{' '}
                          {decisionResult.model}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {decisionResult?.directorAction && (
                  <div className="bg-[#1b1212] border-2 border-[#8f1d1d] p-2.5 flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2 font-mono">
                      <span className="text-xs font-bold text-[#fff0f0]">
                        {decisionResult.directorAction.label}
                      </span>
                      <span className="text-[11px] font-bold text-[#f0c056]">
                        {Math.round(decisionResult.directorAction.confidence * 100)}%
                      </span>
                    </div>
                    <p className="font-mono text-[10px] text-[#d6bebe] leading-snug">
                      {decisionResult.directorAction.summary}
                    </p>
                    <button
                      type="button"
                      data-testid="rust-decision-apply-btn"
                      onClick={() =>
                        decisionResult.directorAction &&
                        handleApplyDecisionToRust(decisionResult.directorAction)
                      }
                      className="mc-btn-primary py-2 px-3 font-mono text-xs font-bold cursor-pointer"
                    >
                      Исполнить в Rust-ядре
                    </button>
                    {decisionAppliedText && (
                      <div className="font-mono text-[10px] font-bold text-[#7fe066]">
                        {decisionAppliedText}
                      </div>
                    )}
                  </div>
                )}

                {decisionResult && (
                  <div className="flex flex-col gap-2" data-testid="rust-decision-answers">
                    {decisionResult.answers.map((ans) => (
                      <div
                        key={ans.key}
                        className="bg-[#0d0d10] border border-[#2a2a30] p-2 font-mono text-[11px]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-[#e6e6ee]">{ans.label}</span>
                          <span className="font-bold text-[#f0c056] shrink-0">
                            {ans.type === 'noul'
                              ? `${ans.verdict ? 'ДА' : 'НЕТ'} · ${Math.round(ans.noul * 100)}%`
                              : ans.type === 'choice'
                                ? `${ans.choiceLabel} · ${Math.round(ans.confidence * 100)}%`
                                : `${ans.score.toFixed(1)}/${ans.maxScore}`}
                          </span>
                        </div>
                        <div className="mt-1.5 h-2 bg-[#1c1c22] border border-[#2e2e36]">
                          <div
                            className="h-full bg-[#8f1d1d]"
                            style={{
                              width: `${Math.round(
                                (ans.type === 'noul'
                                  ? ans.noul
                                  : ans.type === 'choice'
                                    ? ans.confidence
                                    : ans.normalized) * 100,
                              )}%`,
                            }}
                          />
                        </div>
                        {ans.type === 'score' && (
                          <div className="mt-1 text-[10px] text-[#9e9ea8]">{ans.topLevelLabel}</div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </aside>
  );
}
