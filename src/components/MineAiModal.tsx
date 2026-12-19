import { useEffect, useMemo, useState } from 'react';
import {
  computeMineAiPlaystyle,
  createInitialMineAiMemory,
  evaluateMineAiProactiveSignals,
  MINEAI_AUTONOMY_META,
  MINEAI_FOUNDATION_PILLARS,
  MINEAI_SCENARIO_PRESETS,
  MINEAI_VERSION,
  type MineAiAutonomyLevel,
  type MineAiPerceptionSnapshot,
  type MineAiProactiveSignal,
} from '../game/mineAi';
import { tBiome, tDimension } from '../game/i18n';
import type { BiomeType } from '../game/world';
import {
  evaluateGeminiDecision,
  type DecisionEvaluateResponse,
  type RustWorldTelemetry,
} from '../services/geminiDecisions';
import { mineAiRuntime, type MineAiRuntimeSnapshot } from '../services/mineAiEngine';

interface MineAiModalProps {
  isPlaying: boolean;
  telemetry: RustWorldTelemetry;
  onExecuteSignal: (signal: MineAiProactiveSignal) => string;
  onOpenGeminiDecisions: () => void;
  onClose: () => void;
}

type MineAiTab = 'foundation' | 'sensors' | 'sandbox';

const URGENCY_LABELS: Record<MineAiProactiveSignal['urgency'], { label: string; color: string }> = {
  critical: { label: 'КРИТИЧНО', color: 'text-[#ff8f7a]' },
  high: { label: 'ВЫСОКИЙ', color: 'text-[#f0c056]' },
  medium: { label: 'СРЕДНИЙ', color: 'text-[#7fe066]' },
  low: { label: 'ФОНОВЫЙ', color: 'text-[#a8a8b4]' },
};

const PILLAR_STATUS_STYLES: Record<'active' | 'preview' | 'planned', string> = {
  active: 'text-[#7fe066]',
  preview: 'text-[#f0c056]',
  planned: 'text-[#9a9aa6]',
};

function formatClock(timeOfDay: number): string {
  const totalMinutes = Math.round(((timeOfDay + 0.25) % 1) * 24 * 60);
  const hh = String(Math.floor(totalMinutes / 60) % 24).padStart(2, '0');
  const mm = String(totalMinutes % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function MineAiModal({
  isPlaying,
  telemetry,
  onExecuteSignal,
  onOpenGeminiDecisions,
  onClose,
}: MineAiModalProps) {
  const [runtimeSnap, setRuntimeSnap] = useState<MineAiRuntimeSnapshot>(() =>
    mineAiRuntime.getSnapshot(),
  );
  const [activeTab, setActiveTab] = useState<MineAiTab>('foundation');
  const [selectedScenarioId, setSelectedScenarioId] = useState<string>(
    MINEAI_SCENARIO_PRESETS[0].id,
  );
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);
  const [geminiBusy, setGeminiBusy] = useState(false);
  const [geminiResult, setGeminiResult] = useState<DecisionEvaluateResponse | null>(null);
  const [geminiError, setGeminiError] = useState<string | null>(null);

  useEffect(() => {
    const unsub = mineAiRuntime.subscribe((next) => setRuntimeSnap(next));
    return unsub;
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  useEffect(() => {
    if (!actionFeedback) return;
    const id = window.setTimeout(() => setActionFeedback(null), 4000);
    return () => window.clearTimeout(id);
  }, [actionFeedback]);

  const scenarioPreset = useMemo(
    () =>
      MINEAI_SCENARIO_PRESETS.find((s) => s.id === selectedScenarioId) ??
      MINEAI_SCENARIO_PRESETS[0],
    [selectedScenarioId],
  );

  const simulatedPerception = useMemo<MineAiPerceptionSnapshot>(
    () => ({
      ...runtimeSnap.perception,
      ...scenarioPreset.patch,
    }),
    [runtimeSnap.perception, scenarioPreset],
  );

  const simulatedSignals = useMemo(
    () =>
      evaluateMineAiProactiveSignals(
        simulatedPerception,
        createInitialMineAiMemory(0),
        10_000,
      ),
    [simulatedPerception],
  );

  const simulatedPlaystyle = useMemo(
    () => computeMineAiPlaystyle(simulatedPerception, createInitialMineAiMemory(0)),
    [simulatedPerception],
  );

  const handleAutonomyChange = (level: MineAiAutonomyLevel) => {
    mineAiRuntime.setAutonomy(level);
    setActionFeedback(`Режим MineAI: ${MINEAI_AUTONOMY_META[level].label}`);
  };

  const handleExecute = (signal: MineAiProactiveSignal) => {
    if (!isPlaying) {
      setActionFeedback(
        `Симуляция: «${signal.actionLabel}» — запустите мир, чтобы применить действие в 3D.`,
      );
      return;
    }
    const outcome = onExecuteSignal(signal);
    mineAiRuntime.markSignalExecuted(signal, outcome);
    setActionFeedback(outcome);
  };

  const handleGeminiEscalation = async () => {
    if (geminiBusy) return;
    setGeminiBusy(true);
    setGeminiError(null);
    try {
      const res = await evaluateGeminiDecision({
        mode: 'world_director',
        telemetry,
      });
      setGeminiResult(res);
    } catch (err) {
      setGeminiError(
        err instanceof Error
          ? err.message
          : 'Gemini Decision 2 недоступен — локальный планировщик MineAI продолжает работать.',
      );
    } finally {
      setGeminiBusy(false);
    }
  };

  const p = runtimeSnap.perception;

  return (
    <div
      className="fixed inset-0 z-50 mc-brutal-bg flex flex-col overflow-hidden text-[#f2f2f0]"
      role="dialog"
      aria-modal="true"
      aria-label="MineAI — Тизер и фундамент проактивного ИИ"
      data-testid="mineai-modal"
    >
      {/* Top Forged Industrial Header (matching Rust Ultra Canary Studio) */}
      <header className="shrink-0 bg-[#121214] border-b-4 border-[#050506] px-3 sm:px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="bg-[#235c2e] border-2 border-[#050506] shadow-[inset_2px_2px_0_#4ca65a] px-2 py-0.5 font-pixel text-xs text-[#f0fff2] shrink-0">
            v0.1
          </div>
          <div className="min-w-0">
            <h2 className="font-pixel text-sm sm:text-base tracking-wider text-[#f5f5f2] truncate">
              MINEAI · ПРОАКТИВНЫЙ ИИ (ТИЗЕР)
            </h2>
            <p className="font-mono text-[10px] sm:text-[11px] font-bold text-[#a2a2aa] truncate">
              {MINEAI_VERSION} · PERCEPTION BUS · EPISODIC MEMORY · ZERO-LATENCY PLANNER · GEMINI BRIDGE
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <button
            type="button"
            data-testid="mineai-open-decisions-btn"
            onClick={() => {
              onClose();
              onOpenGeminiDecisions();
            }}
            className="mc-btn px-3 py-1.5 font-mono text-xs font-bold cursor-pointer whitespace-nowrap"
          >
            Gemini Decision 2
          </button>
          <button
            type="button"
            data-testid="mineai-close-btn"
            onClick={onClose}
            className="mc-btn-primary px-3 py-1.5 font-mono text-xs font-bold cursor-pointer whitespace-nowrap"
          >
            Закрыть [ESC]
          </button>
        </div>
      </header>

      {/* Autonomy Bar & Tabs */}
      <div className="shrink-0 bg-[#16161a] border-b-2 border-[#050506] px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Разделы MineAI"
          className="flex items-center gap-1.5"
        >
          {(
            [
              ['foundation', 'Фундамент и Тизер'],
              ['sensors', 'Сенсоры и Память'],
              ['sandbox', 'Симулятор импульсов'],
            ] as const
          ).map(([id, label]) => {
            const selected = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={selected}
                data-testid={`mineai-tab-${id}`}
                onClick={() => setActiveTab(id)}
                className={`${selected ? 'mc-btn-primary' : 'mc-btn'} px-3 py-1.5 font-mono text-xs font-bold cursor-pointer whitespace-nowrap`}
              >
                {label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-mono text-[11px] font-bold text-[#9c9ca6] whitespace-nowrap">
            Автономность:
          </span>
          {(['observer', 'copilot', 'proactive_preview'] as const).map((level) => {
            const active = runtimeSnap.autonomy === level;
            return (
              <button
                key={level}
                type="button"
                aria-pressed={active}
                data-testid={`mineai-autonomy-${level}`}
                onClick={() => handleAutonomyChange(level)}
                className={`${active ? 'mc-btn-primary' : 'mc-btn'} px-2.5 py-1 font-mono text-[11px] font-bold cursor-pointer whitespace-nowrap`}
                title={MINEAI_AUTONOMY_META[level].description}
              >
                {MINEAI_AUTONOMY_META[level].shortLabel}
              </button>
            );
          })}
        </div>
      </div>

      {actionFeedback && (
        <div
          data-testid="mineai-feedback"
          className="shrink-0 bg-[#183320] border-b-2 border-[#357a43] px-4 py-1.5 font-mono text-xs font-bold text-[#dfffe5]"
        >
          {actionFeedback}
        </div>
      )}

      {/* Main Content Workspace */}
      <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4">
        <div className="max-w-[1180px] mx-auto flex flex-col gap-4">
          {activeTab === 'foundation' && (
            <div className="grid grid-cols-1 lg:grid-cols-[1.15fr_1fr] gap-4">
              {/* Left: Live Proactive Impulse Radar */}
              <section className="mc-brutal-slab p-4 flex flex-col gap-3">
                <div className="flex items-baseline justify-between gap-2 border-b border-[#2a2a30] pb-2">
                  <div>
                    <h3 className="font-pixel text-sm text-[#f5f5f2]">
                      Живой радар импульсов MineAI
                    </h3>
                    <p className="font-mono text-[11px] text-[#9c9ca8] mt-0.5">
                      {MINEAI_AUTONOMY_META[runtimeSnap.autonomy].description}
                    </p>
                  </div>
                  <span className="font-mono text-xs font-bold text-[#7fe066] tabular-nums shrink-0">
                    {runtimeSnap.signals.length} актив.
                  </span>
                </div>

                {/* Live KPI Row */}
                <div className="grid grid-cols-3 gap-2 font-mono">
                  <div className="bg-[#0e0e11] border border-[#2a2a30] px-2.5 py-2">
                    <div className="text-[10px] text-[#8e8e98]">Стиль игрока</div>
                    <div className="text-xs font-bold text-[#f2f2f0] mt-0.5 truncate">
                      {runtimeSnap.playstyle.dominantLabel}
                    </div>
                  </div>
                  <div className="bg-[#0e0e11] border border-[#2a2a30] px-2.5 py-2">
                    <div className="text-[10px] text-[#8e8e98]">Оценок шины</div>
                    <div className="text-xs font-bold text-[#f0c056] tabular-nums mt-0.5">
                      {runtimeSnap.memory.impulsesEvaluated}
                    </div>
                  </div>
                  <div className="bg-[#0e0e11] border border-[#2a2a30] px-2.5 py-2">
                    <div className="text-[10px] text-[#8e8e98]">Исполнено</div>
                    <div className="text-xs font-bold text-[#7fe066] tabular-nums mt-0.5">
                      {runtimeSnap.memory.impulsesExecuted}
                    </div>
                  </div>
                </div>

                {/* Signals List */}
                <div className="flex flex-col gap-2.5" data-testid="mineai-live-signals">
                  {runtimeSnap.signals.map((sig) => {
                    const urg = URGENCY_LABELS[sig.urgency];
                    return (
                      <div
                        key={sig.id}
                        className="bg-[#0e0e11] border border-[#2a2a30] p-3 flex flex-col gap-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-mono text-xs font-bold text-[#f5f5f2]">
                              {sig.title}
                            </div>
                            <div className="font-mono text-[10px] text-[#8e8e98] mt-0.5">
                              <span className={urg.color}>{urg.label}</span>
                              <span aria-hidden="true"> · </span>
                              <span className="tabular-nums">Приоритет {sig.priority}/100</span>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleExecute(sig)}
                            className="mc-btn-primary px-2.5 py-1.5 font-mono text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0"
                          >
                            {sig.actionLabel}
                          </button>
                        </div>
                        <p className="font-mono text-[11px] text-[#c2c2cc] leading-relaxed">
                          {sig.reason}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Right: 4-Stage Architecture Teaser Roadmap */}
              <section className="mc-brutal-slab p-4 flex flex-col gap-3">
                <div className="border-b border-[#2a2a30] pb-2">
                  <h3 className="font-pixel text-sm text-[#f5f5f2]">
                    Архитектура и дорожная карта MineAI
                  </h3>
                  <p className="font-mono text-[11px] text-[#9c9ca8] mt-0.5">
                    Как и Rust Ultra Canary, MineAI закладывает фундамент поэтапно — от локальной шины сенсоров к живому автономному компаньону.
                  </p>
                </div>

                <div className="flex flex-col gap-2.5" data-testid="mineai-roadmap">
                  {MINEAI_FOUNDATION_PILLARS.map((pillar) => (
                    <div
                      key={pillar.id}
                      className="bg-[#0e0e11] border border-[#2a2a30] p-3 flex flex-col gap-1"
                    >
                      <div className="flex items-center justify-between gap-2 font-mono text-[10px] font-bold">
                        <span className="text-[#8e8e98]">{pillar.phase}</span>
                        <span className={PILLAR_STATUS_STYLES[pillar.status]}>
                          {pillar.statusLabel}
                        </span>
                      </div>
                      <div className="font-mono text-xs font-bold text-[#f5f5f2]">
                        {pillar.title}
                      </div>
                      <p className="font-mono text-[11px] text-[#b4b4be] leading-relaxed">
                        {pillar.description}
                      </p>
                    </div>
                  ))}
                </div>

                <div className="bg-[#141418] border border-[#2a2a30] p-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="font-mono text-[11px] text-[#c4c4ce]">
                    Визуальная база MineAI:{' '}
                    <strong className="text-[#7fe066] whitespace-nowrap">{p.pbrTier} PBR</strong> ·{' '}
                    <strong className="text-[#f0c056] tabular-nums whitespace-nowrap">
                      {(p.modelTriangles / 1000).toFixed(1)}K tris
                    </strong>
                  </div>
                  <span className="font-mono text-[10px] text-[#8e8e98] whitespace-nowrap">Команда: /mineai</span>
                </div>
              </section>
            </div>
          )}

          {activeTab === 'sensors' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Live Perception Bus State */}
              <section className="mc-brutal-slab p-4 flex flex-col gap-3">
                <div className="border-b border-[#2a2a30] pb-2">
                  <h3 className="font-pixel text-sm text-[#f5f5f2]">
                    Шина восприятия (Perception Bus)
                  </h3>
                  <p className="font-mono text-[11px] text-[#9c9ca8] mt-0.5">
                    Снимок параметров мира, поступающих в планировщик MineAI каждую секунду.
                  </p>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 font-mono text-xs">
                  <div className="bg-[#0e0e11] border border-[#2a2a30] p-2.5">
                    <div className="text-[10px] text-[#8e8e98]">Здоровье / Голод</div>
                    <div className="font-bold tabular-nums mt-0.5">
                      {Math.ceil(p.hp)}/{p.maxHp} HP · {Math.ceil(p.hunger)}/20
                    </div>
                  </div>
                  <div className="bg-[#0e0e11] border border-[#2a2a30] p-2.5">
                    <div className="text-[10px] text-[#8e8e98]">Измерение / Биом</div>
                    <div className="font-bold mt-0.5 truncate">
                      {tDimension(p.dimension)} · {tBiome(p.biome as BiomeType)}
                    </div>
                  </div>
                  <div className="bg-[#0e0e11] border border-[#2a2a30] p-2.5">
                    <div className="text-[10px] text-[#8e8e98]">Координаты</div>
                    <div className="font-bold tabular-nums mt-0.5">
                      {Math.round(p.x)} / {Math.round(p.y)} / {Math.round(p.z)}
                    </div>
                  </div>
                  <div className="bg-[#0e0e11] border border-[#2a2a30] p-2.5">
                    <div className="text-[10px] text-[#8e8e98]">Время / Погода</div>
                    <div className="font-bold tabular-nums mt-0.5">
                      День {p.dayCount} · {formatClock(p.timeOfDay)} · {p.weather}
                    </div>
                  </div>
                  <div className="bg-[#0e0e11] border border-[#2a2a30] p-2.5">
                    <div className="text-[10px] text-[#8e8e98]">Активность</div>
                    <div className="font-bold tabular-nums mt-0.5">
                      -{p.blocksMined} / +{p.blocksPlaced} · {p.mobsDefeated} моб.
                    </div>
                  </div>
                  <div className="bg-[#0e0e11] border border-[#2a2a30] p-2.5">
                    <div className="text-[10px] text-[#8e8e98]">Рендер-контекст</div>
                    <div className="font-bold tabular-nums mt-0.5 text-[#7fe066]">
                      {p.pbrTier} PBR · {(p.modelTriangles / 1000).toFixed(1)}K tris
                    </div>
                  </div>
                </div>

                {/* Playstyle Distribution */}
                <div className="border-t border-[#2a2a30] pt-3 flex flex-col gap-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <h4 className="font-pixel text-xs text-[#f2f2f0]">
                      Профиль игрока: {runtimeSnap.playstyle.dominantLabel}
                    </h4>
                  </div>
                  <p className="font-mono text-[11px] text-[#a8a8b2]">
                    {runtimeSnap.playstyle.summary}
                  </p>
                  <div className="flex flex-col gap-1.5 mt-1">
                    {runtimeSnap.playstyle.breakdown.map((item) => (
                      <div key={item.id} className="flex items-center gap-2 font-mono text-[11px]">
                        <span className="w-28 text-[#d4d4dc] truncate">{item.label}</span>
                        <div className="flex-1 h-2.5 bg-[#0a0a0d] border border-[#2a2a30]">
                          <div
                            className="h-full bg-[#4ca65a]"
                            style={{ width: `${Math.max(4, item.percent)}%` }}
                          />
                        </div>
                        <span className="w-9 text-right tabular-nums text-[#f0c056] font-bold">
                          {item.percent}%
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </section>

              {/* Episodic Memory Ring Buffer */}
              <section className="mc-brutal-slab p-4 flex flex-col gap-3">
                <div className="flex items-baseline justify-between gap-2 border-b border-[#2a2a30] pb-2">
                  <div>
                    <h3 className="font-pixel text-sm text-[#f5f5f2]">
                      Эпизодическая память (буфер 32)
                    </h3>
                    <p className="font-mono text-[11px] text-[#9c9ca8] mt-0.5">
                      Хронология событий, на основе которой MineAI адаптирует подсказки.
                    </p>
                  </div>
                  <span className="font-mono text-xs text-[#a8a8b4] tabular-nums">
                    {runtimeSnap.memory.events.length}/32
                  </span>
                </div>

                <div
                  className="flex flex-col gap-1.5 max-h-[380px] overflow-y-auto pr-1"
                  data-testid="mineai-memory-log"
                >
                  {runtimeSnap.memory.events.map((ev) => (
                    <div
                      key={ev.id}
                      className="bg-[#0e0e11] border border-[#24242b] px-2.5 py-2 font-mono text-[11px] flex flex-col gap-0.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-[10px] text-[#8e8e98]">
                        <span>{ev.kind}</span>
                        <span>{ev.biome ? tBiome(ev.biome as BiomeType) : 'система'}</span>
                      </div>
                      <div className="text-[#e6e6ee]">{ev.summary}</div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}

          {activeTab === 'sandbox' && (
            <div className="grid grid-cols-1 lg:grid-cols-[1.15fr_1fr] gap-4">
              {/* Local Zero-Latency Scenario Simulator */}
              <section className="mc-brutal-slab p-4 flex flex-col gap-3">
                <div className="border-b border-[#2a2a30] pb-2">
                  <h3 className="font-pixel text-sm text-[#f5f5f2]">
                    Симулятор проактивных сценариев (0 мс)
                  </h3>
                  <p className="font-mono text-[11px] text-[#9c9ca8] mt-0.5">
                    Проверьте, как планировщик MineAI реагирует на кризисные и творческие ситуации в мире.
                  </p>
                </div>

                <div className="flex flex-wrap gap-1.5" data-testid="mineai-scenario-buttons">
                  {MINEAI_SCENARIO_PRESETS.map((preset) => {
                    const selected = preset.id === selectedScenarioId;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        data-testid={`mineai-scenario-${preset.id}`}
                        onClick={() => setSelectedScenarioId(preset.id)}
                        className={`${selected ? 'mc-btn-primary' : 'mc-btn'} px-2.5 py-1.5 font-mono text-[11px] font-bold cursor-pointer whitespace-nowrap`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>

                <div className="bg-[#0e0e11] border border-[#2a2a30] px-3 py-2 font-mono text-[11px] text-[#d4d4dc]">
                  <strong>Сценарий:</strong> {scenarioPreset.description} · Профиль:{' '}
                  <span className="text-[#7fe066] font-bold">{simulatedPlaystyle.dominantLabel}</span>
                </div>

                <div className="flex flex-col gap-2" data-testid="mineai-simulated-signals">
                  {simulatedSignals.slice(0, 3).map((sig) => {
                    const urg = URGENCY_LABELS[sig.urgency];
                    return (
                      <div
                        key={sig.id}
                        className="bg-[#0e0e11] border border-[#2a2a30] p-3 flex flex-col gap-1.5"
                      >
                        <div className="flex items-center justify-between gap-2 font-mono text-xs font-bold">
                          <span className="text-[#f5f5f2]">{sig.title}</span>
                          <span className={`text-[10px] tabular-nums ${urg.color}`}>
                            {urg.label} · {sig.priority}
                          </span>
                        </div>
                        <p className="font-mono text-[11px] text-[#b8b8c4]">{sig.reason}</p>
                        <div className="font-mono text-[10px] text-[#7fe066]">
                          Предлагаемое действие: {sig.actionLabel}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Gemini Decision 2 Escalation Bridge */}
              <section className="mc-brutal-slab p-4 flex flex-col gap-3">
                <div className="border-b border-[#2a2a30] pb-2">
                  <h3 className="font-pixel text-sm text-[#f5f5f2]">
                    Мост эскалации: Gemini Decision 2
                  </h3>
                  <p className="font-mono text-[11px] text-[#9c9ca8] mt-0.5">
                    Когда локальному скореру требуется глубокое суждение о сцене, MineAI передаёт снимок телеметрии в Gemini Decision 2.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={geminiBusy}
                  data-testid="mineai-gemini-pulse-btn"
                  onClick={handleGeminiEscalation}
                  className="mc-btn-primary py-2.5 px-4 font-mono text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  {geminiBusy
                    ? 'Запрос к Gemini Decision 2…'
                    : 'Запустить глубокий импульс Gemini'}
                </button>

                {geminiError && (
                  <div className="bg-[#3a1616] border border-[#8f2d2d] p-3 font-mono text-[11px] text-[#ffd6d6]">
                    {geminiError}
                  </div>
                )}

                {geminiResult && (
                  <div className="bg-[#0e0e11] border border-[#2a2a30] p-3 flex flex-col gap-2 font-mono text-[11px]">
                    <div className="flex items-center justify-between text-[10px] text-[#8e8e98]">
                      <span>{geminiResult.model}</span>
                      <span className="tabular-nums">{geminiResult.elapsedMs} мс</span>
                    </div>
                    {geminiResult.directorAction && (
                      <div className="text-xs font-bold text-[#7fe066]">
                        Вердикт: {geminiResult.directorAction.label}
                      </div>
                    )}
                    {geminiResult.directorAction?.summary && (
                      <p className="text-[#c6c6d0]">{geminiResult.directorAction.summary}</p>
                    )}
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
