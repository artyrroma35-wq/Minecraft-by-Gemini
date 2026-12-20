import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  computeMineAiPlaystyle,
  createInitialMineAiMemory,
  evaluateMineAiProactiveSignals,
  MINEAI_AUTONOMY_META,
  MINEAI_FOUNDATION_PILLARS,
  MINEAI_SCENARIO_PRESETS,
  type MineAiAutonomyLevel,
  type MineAiPerceptionSnapshot,
  type MineAiProactiveSignal,
} from '../game/mineAi';
import {
  MINEAI_AGI_VERSION,
  type CompanionMode,
  type MineAiPlanStep,
  type SemanticMemoryEntry,
} from '../game/mineAiCompanion';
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
  onCompanionAction: (action: 'spawn' | 'dismiss' | CompanionMode) => string;
  onExecutePlanStep: (step: MineAiPlanStep) => string;
  onOpenGeminiDecisions: () => void;
  onClose: () => void;
}

type MineAiTab = 'companion' | 'voice' | 'memory' | 'sandbox';
type VoiceStatus = 'idle' | 'connecting' | 'ready' | 'error';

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

const COMPANION_MODE_LABELS: Record<CompanionMode, string> = {
  idle: 'Ожидание',
  follow: 'Следование',
  gather: 'Добыча',
  build: 'Строительство',
  combat: 'Защита',
  explore: 'Разведка',
};

const PLAN_STEP_STYLES: Record<MineAiPlanStep['status'], { label: string; color: string }> = {
  pending: { label: 'ОЖИДАЕТ', color: 'text-[#a8a8b4]' },
  running: { label: 'ВЫПОЛНЯЕТСЯ', color: 'text-[#f0c056]' },
  done: { label: 'ГОТОВО', color: 'text-[#7fe066]' },
  failed: { label: 'ОШИБКА', color: 'text-[#ff8f7a]' },
  cancelled: { label: 'ОТМЕНЁН', color: 'text-[#8e8e98]' },
};

function formatClock(timeOfDay: number): string {
  const totalMinutes = Math.round(((timeOfDay + 0.25) % 1) * 24 * 60);
  const hh = String(Math.floor(totalMinutes / 60) % 24).padStart(2, '0');
  const mm = String(totalMinutes % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

function int16ToBase64(samples: Int16Array): string {
  const bytes = new Uint8Array(samples.buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToInt16(b64: string): Int16Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Int16Array(bytes.buffer);
}

export function MineAiModal({
  isPlaying,
  telemetry,
  onExecuteSignal,
  onCompanionAction,
  onExecutePlanStep,
  onOpenGeminiDecisions,
  onClose,
}: MineAiModalProps) {
  const [runtimeSnap, setRuntimeSnap] = useState<MineAiRuntimeSnapshot>(() =>
    mineAiRuntime.getSnapshot(),
  );
  const [activeTab, setActiveTab] = useState<MineAiTab>('companion');
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

  // Cloud GoalPlan state
  const [planPrompt, setPlanPrompt] = useState('');
  const [planBusy, setPlanBusy] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);

  // Semantic memory state
  const [memoryNote, setMemoryNote] = useState('');
  const [memoryQuery, setMemoryQuery] = useState('');
  const [memoryBusy, setMemoryBusy] = useState(false);
  const [memoryError, setMemoryError] = useState<string | null>(null);
  const [cloudSearchResults, setCloudSearchResults] = useState<Array<{
    entry: SemanticMemoryEntry;
    score: number;
  }> | null>(null);

  // Sandbox state
  const [selectedScenarioId, setSelectedScenarioId] = useState<string>(
    MINEAI_SCENARIO_PRESETS[0].id,
  );
  const [geminiBusy, setGeminiBusy] = useState(false);
  const [geminiResult, setGeminiResult] = useState<DecisionEvaluateResponse | null>(null);
  const [geminiError, setGeminiError] = useState<string | null>(null);

  // Live voice bridge state (`/ws/mineai-live`)
  const [voiceStatus, setVoiceStatus] = useState<VoiceStatus>('idle');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [voiceTranscript, setVoiceTranscript] = useState<string[]>([]);
  const [voiceTextDraft, setVoiceTextDraft] = useState('');
  const wsRef = useRef<WebSocket | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const captureCtxRef = useRef<AudioContext | null>(null);
  const playCtxRef = useRef<AudioContext | null>(null);
  const nextPlayTimeRef = useRef<number>(0);

  useEffect(() => {
    const unsub = mineAiRuntime.subscribe((next) => setRuntimeSnap(next));
    return unsub;
  }, []);

  const stopVoiceSession = useCallback(() => {
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // ignore close errors
      }
      wsRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    if (captureCtxRef.current) {
      captureCtxRef.current.close().catch(() => {});
      captureCtxRef.current = null;
    }
    if (playCtxRef.current) {
      playCtxRef.current.close().catch(() => {});
      playCtxRef.current = null;
    }
    nextPlayTimeRef.current = 0;
    mineAiRuntime.setCompanionState({ voiceActive: false });
    setVoiceStatus('idle');
  }, []);

  useEffect(() => {
    return () => {
      stopVoiceSession();
    };
  }, [stopVoiceSession]);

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

  const schedulePcmPlayback = useCallback((b64: string) => {
    try {
      const ctx = playCtxRef.current;
      if (!ctx) return;
      const pcm = base64ToInt16(b64);
      if (pcm.length === 0) return;
      const audioBuf = ctx.createBuffer(1, pcm.length, 24000);
      const ch = audioBuf.getChannelData(0);
      for (let i = 0; i < pcm.length; i++) {
        ch[i] = pcm[i] / 32768;
      }
      const src = ctx.createBufferSource();
      src.buffer = audioBuf;
      src.connect(ctx.destination);
      const now = ctx.currentTime;
      const startAt = Math.max(now, nextPlayTimeRef.current);
      src.start(startAt);
      nextPlayTimeRef.current = startAt + audioBuf.duration;
    } catch {
      // skip corrupted audio chunk
    }
  }, []);

  const startVoiceSession = async () => {
    if (voiceStatus === 'connecting' || voiceStatus === 'ready') return;
    setVoiceError(null);
    setVoiceStatus('connecting');
    try {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws/mineai-live`);
      wsRef.current = ws;

      const playCtx = new AudioContext({ sampleRate: 24000 });
      playCtxRef.current = playCtx;
      nextPlayTimeRef.current = playCtx.currentTime;

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(String(evt.data)) as {
            type?: string;
            data?: string;
            text?: string;
            message?: string;
          };
          if (msg.type === 'ready') {
            setVoiceStatus('ready');
            mineAiRuntime.setCompanionState({ voiceActive: true });
            setVoiceTranscript((prev) =>
              ['[система] Голосовой канал gemini-4-live готов (24 кГц PCM).', ...prev].slice(0, 12),
            );
          } else if (msg.type === 'audio' && msg.data) {
            schedulePcmPlayback(msg.data);
          } else if (msg.type === 'transcript' && msg.text) {
            setVoiceTranscript((prev) => [`MineAI: ${msg.text}`, ...prev].slice(0, 12));
          } else if (msg.type === 'interrupted') {
            nextPlayTimeRef.current = playCtxRef.current?.currentTime ?? 0;
          } else if (msg.type === 'error') {
            setVoiceError(msg.message || 'Ошибка голосового моста Gemini Live.');
            setVoiceStatus('error');
          }
        } catch {
          // ignore malformed packet
        }
      };

      ws.onerror = () => {
        setVoiceError('Не удалось открыть WebSocket /ws/mineai-live.');
        setVoiceStatus('error');
      };

      ws.onclose = () => {
        mineAiRuntime.setCompanionState({ voiceActive: false });
        setVoiceStatus((prev) => (prev === 'error' ? 'error' : 'idle'));
      };

      if (navigator.mediaDevices?.getUserMedia) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          mediaStreamRef.current = stream;
          const capCtx = new AudioContext({ sampleRate: 16000 });
          captureCtxRef.current = capCtx;
          const source = capCtx.createMediaStreamSource(stream);
          const proc = capCtx.createScriptProcessor(2048, 1, 1);
          proc.onaudioprocess = (ev) => {
            if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
            const input = ev.inputBuffer.getChannelData(0);
            const pcm = new Int16Array(input.length);
            for (let i = 0; i < input.length; i++) {
              const s = Math.max(-1, Math.min(1, input[i]));
              pcm[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
            }
            wsRef.current.send(JSON.stringify({ type: 'audio', data: int16ToBase64(pcm) }));
          };
          source.connect(proc);
          proc.connect(capCtx.destination);
        } catch {
          setVoiceTranscript((prev) =>
            ['[система] Микрофон недоступен — можно отправлять текстовые реплики в Live API.', ...prev].slice(0, 12),
          );
        }
      }
    } catch (err) {
      setVoiceError(err instanceof Error ? err.message : 'Сбой подключения к голосовому каналу.');
      setVoiceStatus('error');
    }
  };

  const handleSendVoiceText = () => {
    const clean = voiceTextDraft.trim();
    if (!clean || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(JSON.stringify({ type: 'text', text: clean }));
    setVoiceTranscript((prev) => [`Вы: ${clean}`, ...prev].slice(0, 12));
    setVoiceTextDraft('');
  };

  const handleCompanionClick = (action: 'spawn' | 'dismiss' | CompanionMode) => {
    const msg = onCompanionAction(action);
    setActionFeedback(msg);
  };

  const handleRequestPlan = async () => {
    const clean = planPrompt.trim();
    if (!clean || planBusy) return;
    setPlanBusy(true);
    setPlanError(null);
    try {
      const plan = await mineAiRuntime.requestCloudPlan(clean);
      setActionFeedback(`План готов: ${plan.steps.length} шагов (${plan.source}).`);
      setPlanPrompt('');
    } catch (err) {
      setPlanError(
        err instanceof Error
          ? err.message
          : 'Облачный планировщик MineAI недоступен. Локальный напарник продолжает работать.',
      );
    } finally {
      setPlanBusy(false);
    }
  };

  const handleExecuteAllSteps = () => {
    const plan = runtimeSnap.companion.activePlan;
    if (!plan) return;
    if (!isPlaying) {
      setActionFeedback('Запустите мир, чтобы выполнить шаги плана в 3D-сцене.');
      return;
    }
    let count = 0;
    for (const step of plan.steps) {
      if (step.status === 'pending') {
        onExecutePlanStep(step);
        count++;
      }
    }
    setActionFeedback(`Выполнено шагов плана: ${count}.`);
  };

  const handleAddLocalMemory = () => {
    const clean = memoryNote.trim();
    if (!clean) return;
    mineAiRuntime.addSemanticNote(clean, { importance: 0.75 });
    setMemoryNote('');
    setCloudSearchResults(null);
    setActionFeedback('Факт сохранён в локальную память (lexical-вектор).');
  };

  const handleAddCloudMemory = async () => {
    const clean = memoryNote.trim();
    if (!clean || memoryBusy) return;
    setMemoryBusy(true);
    setMemoryError(null);
    try {
      await mineAiRuntime.embedSemanticNote(clean);
      setMemoryNote('');
      setActionFeedback('Факт векторизован через gemini-embedding-2.');
    } catch (err) {
      setMemoryError(err instanceof Error ? err.message : 'Ошибка gemini-embedding-2.');
    } finally {
      setMemoryBusy(false);
    }
  };

  const handleCloudMemorySearch = async () => {
    const clean = memoryQuery.trim();
    if (!clean || memoryBusy) return;
    setMemoryBusy(true);
    setMemoryError(null);
    try {
      const results = await mineAiRuntime.searchCloudMemories(clean, 6);
      setCloudSearchResults(results);
    } catch (err) {
      setMemoryError(err instanceof Error ? err.message : 'Ошибка облачного поиска памяти.');
    } finally {
      setMemoryBusy(false);
    }
  };

  const localMemoryResults = useMemo(() => {
    if (!memoryQuery.trim()) return [];
    return mineAiRuntime.searchLocalMemories(memoryQuery, 6);
  }, [memoryQuery, runtimeSnap.semanticMemories]);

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
  const comp = runtimeSnap.companion;
  const activePlan = comp.activePlan;

  return (
    <div
      className="fixed inset-0 z-50 mc-brutal-bg flex flex-col overflow-hidden text-[#f2f2f0]"
      role="dialog"
      aria-modal="true"
      aria-label="MineAI v1.0 AGI — Напарник, Планировщик, Голос и Память"
      data-testid="mineai-modal"
    >
      {/* Top Forged Industrial Header */}
      <header className="shrink-0 bg-[#121214] border-b-4 border-[#050506] px-3 sm:px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="bg-[#235c2e] border-2 border-[#050506] shadow-[inset_2px_2px_0_#4ca65a] px-2 py-0.5 font-pixel text-xs text-[#f0fff2] shrink-0">
            v1.0
          </div>
          <div className="min-w-0">
            <h2 className="font-pixel text-sm sm:text-base tracking-wider text-[#f5f5f2] truncate">
              MINEAI · AGI НАПАРНИК И РЕЖИССЁР МИРА
            </h2>
            <p className="font-mono text-[10px] sm:text-[11px] font-bold text-[#a2a2aa] truncate">
              {MINEAI_AGI_VERSION} · 3D A* RUST V2.0 · GEMINI HELIUM PLANNER · LIVE VOICE · SEMANTIC MEMORY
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

      {/* Tabs & Autonomy Bar */}
      <div className="shrink-0 bg-[#16161a] border-b-2 border-[#050506] px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2">
        <div role="tablist" aria-label="Разделы MineAI" className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['companion', 'Напарник и План'],
              ['voice', 'Живой голос'],
              ['memory', 'Память и AGI'],
              ['sandbox', 'Симулятор'],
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
          {activeTab === 'companion' && (
            <div className="grid grid-cols-1 lg:grid-cols-[1.15fr_1fr] gap-4">
              {/* Left: 3D Companion Controls + Multi-Step Cloud GoalPlan */}
              <div className="flex flex-col gap-4">
                <section className="mc-brutal-slab p-4 flex flex-col gap-3">
                  <div className="flex items-baseline justify-between gap-2 border-b border-[#2a2a30] pb-2">
                    <div>
                      <h3 className="font-pixel text-sm text-[#f5f5f2]">
                        3D-напарник MineAI (Rust V2.0 A*)
                      </h3>
                      <p className="font-mono text-[11px] text-[#9c9ca8] mt-0.5">
                        Локальное управление без облачных ключей · обход лавы и обрывов · команда /companion
                      </p>
                    </div>
                    <span
                      data-testid="mineai-companion-status"
                      className={`font-mono text-xs font-bold shrink-0 ${comp.spawned ? 'text-[#7fe066]' : 'text-[#9c9ca8]'}`}
                    >
                      {comp.spawned ? COMPANION_MODE_LABELS[comp.mode] : 'Скрыт'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    <button
                      type="button"
                      data-testid="companion-btn-spawn"
                      onClick={() => handleCompanionClick('spawn')}
                      className="mc-btn-primary py-1.5 px-2 font-mono text-[11px] font-bold cursor-pointer"
                    >
                      Позвать
                    </button>
                    <button
                      type="button"
                      data-testid="companion-btn-follow"
                      onClick={() => handleCompanionClick('follow')}
                      className={`${comp.mode === 'follow' && comp.spawned ? 'mc-btn-primary' : 'mc-btn'} py-1.5 px-2 font-mono text-[11px] font-bold cursor-pointer`}
                    >
                      Следовать
                    </button>
                    <button
                      type="button"
                      data-testid="companion-btn-combat"
                      onClick={() => handleCompanionClick('combat')}
                      className={`${comp.mode === 'combat' && comp.spawned ? 'mc-btn-primary' : 'mc-btn'} py-1.5 px-2 font-mono text-[11px] font-bold cursor-pointer`}
                    >
                      Защищать
                    </button>
                    <button
                      type="button"
                      data-testid="companion-btn-build"
                      onClick={() => handleCompanionClick('build')}
                      className={`${comp.mode === 'build' && comp.spawned ? 'mc-btn-primary' : 'mc-btn'} py-1.5 px-2 font-mono text-[11px] font-bold cursor-pointer`}
                    >
                      Строить
                    </button>
                    <button
                      type="button"
                      data-testid="companion-btn-gather"
                      onClick={() => handleCompanionClick('gather')}
                      className={`${comp.mode === 'gather' && comp.spawned ? 'mc-btn-primary' : 'mc-btn'} py-1.5 px-2 font-mono text-[11px] font-bold cursor-pointer`}
                    >
                      Добывать
                    </button>
                    <button
                      type="button"
                      data-testid="companion-btn-explore"
                      onClick={() => handleCompanionClick('explore')}
                      className={`${comp.mode === 'explore' && comp.spawned ? 'mc-btn-primary' : 'mc-btn'} py-1.5 px-2 font-mono text-[11px] font-bold cursor-pointer`}
                    >
                      Разведка
                    </button>
                    <button
                      type="button"
                      data-testid="companion-btn-idle"
                      onClick={() => handleCompanionClick('idle')}
                      className={`${comp.mode === 'idle' && comp.spawned ? 'mc-btn-primary' : 'mc-btn'} py-1.5 px-2 font-mono text-[11px] font-bold cursor-pointer`}
                    >
                      Стоп
                    </button>
                    <button
                      type="button"
                      data-testid="companion-btn-dismiss"
                      onClick={() => handleCompanionClick('dismiss')}
                      className="mc-btn py-1.5 px-2 font-mono text-[11px] font-bold cursor-pointer text-[#ff9f8f]"
                    >
                      Убрать
                    </button>
                  </div>

                  <div className="font-mono text-[11px] text-[#b4b4c0] bg-[#0e0e11] border border-[#2a2a30] px-2.5 py-2 flex flex-wrap justify-between gap-2">
                    <span>Последнее действие: {comp.lastActionLabel}</span>
                    {comp.spawned && (
                      <span className="tabular-nums text-[#7fe066]">
                        XYZ {Math.round(comp.position.x)} / {Math.round(comp.position.y)} / {Math.round(comp.position.z)}
                      </span>
                    )}
                  </div>
                </section>

                {/* Cloud AGI GoalPlan Generator */}
                <section className="mc-brutal-slab p-4 flex flex-col gap-3">
                  <div className="border-b border-[#2a2a30] pb-2">
                    <h3 className="font-pixel text-sm text-[#f5f5f2]">
                      Планировщик задач (Gemini Helium · Tool Calling)
                    </h3>
                    <p className="font-mono text-[11px] text-[#9c9ca8] mt-0.5">
                      Опишите цель — серверный /api/mineai/plan построит пошаговый GoalPlan для мира (требуется GEMINI_API_KEY).
                    </p>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={planPrompt}
                      onChange={(e) => setPlanPrompt(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void handleRequestPlan();
                      }}
                      placeholder="Напр.: построй сторожевую башню, поставь рассвет и призови волка"
                      data-testid="mineai-plan-input"
                      className="flex-1 bg-[#0b0b0e] border-2 border-[#2a2a30] px-3 py-2 font-mono text-xs text-[#f2f2f0] placeholder:text-[#6f6f7b] focus:border-[#4ca65a] focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={planBusy || !planPrompt.trim()}
                      data-testid="mineai-plan-submit-btn"
                      onClick={() => void handleRequestPlan()}
                      className="mc-btn-primary px-4 py-2 font-mono text-xs font-bold cursor-pointer whitespace-nowrap disabled:opacity-50"
                    >
                      {planBusy ? 'Планирование…' : 'Составить план'}
                    </button>
                  </div>

                  {planError && (
                    <div
                      data-testid="mineai-plan-error"
                      className="bg-[#3a1616] border border-[#8f2d2d] p-2.5 font-mono text-[11px] text-[#ffd6d6]"
                    >
                      {planError}
                    </div>
                  )}

                  {activePlan && (
                    <div
                      data-testid="mineai-active-plan"
                      className="bg-[#0e0e11] border border-[#2a2a30] p-3 flex flex-col gap-2.5 font-mono"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-bold text-[#f5f5f2] truncate">
                          {activePlan.goal}
                        </div>
                        <span className="text-[10px] text-[#f0c056]">{activePlan.source}</span>
                      </div>
                      <p className="text-[11px] text-[#c8c8d4]">{activePlan.replyText}</p>
                      {activePlan.thoughts.length > 0 && (
                        <div className="text-[10px] text-[#8f8f9b] border-l-2 border-[#3a3a45] pl-2">
                          Ход мысли: {activePlan.thoughts.join(' → ')}
                        </div>
                      )}
                      <div className="flex flex-col gap-1.5">
                        {activePlan.steps.map((st, idx) => {
                          const meta = PLAN_STEP_STYLES[st.status];
                          return (
                            <div
                              key={st.id}
                              className="bg-[#15151a] border border-[#24242b] px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]"
                            >
                              <span className="truncate">
                                {idx + 1}. {st.label}
                                {st.result ? ` — ${st.result}` : ''}
                              </span>
                              <span className={`text-[10px] font-bold shrink-0 ${meta.color}`}>
                                {meta.label}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          onClick={handleExecuteAllSteps}
                          className="mc-btn-primary px-3 py-1.5 text-[11px] font-bold cursor-pointer"
                        >
                          Выполнить план в мире
                        </button>
                        <button
                          type="button"
                          onClick={() => mineAiRuntime.cancelPlan()}
                          className="mc-btn px-3 py-1.5 text-[11px] font-bold cursor-pointer"
                        >
                          Отменить
                        </button>
                      </div>
                    </div>
                  )}
                </section>
              </div>

              {/* Right: Live Proactive Impulse Radar & Roadmap */}
              <div className="flex flex-col gap-4">
                <section className="mc-brutal-slab p-4 flex flex-col gap-3">
                  <div className="flex items-baseline justify-between gap-2 border-b border-[#2a2a30] pb-2">
                    <div>
                      <h3 className="font-pixel text-sm text-[#f5f5f2]">
                        Живой радар импульсов
                      </h3>
                      <p className="font-mono text-[11px] text-[#9c9ca8] mt-0.5">
                        {MINEAI_AUTONOMY_META[runtimeSnap.autonomy].description}
                      </p>
                    </div>
                    <span className="font-mono text-xs font-bold text-[#7fe066] tabular-nums shrink-0">
                      {runtimeSnap.signals.length} актив.
                    </span>
                  </div>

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
                      <div className="text-[10px] text-[#8e8e98]">Память AGI</div>
                      <div className="text-xs font-bold text-[#7fe066] tabular-nums mt-0.5">
                        {runtimeSnap.semanticMemories.length}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col gap-2" data-testid="mineai-live-signals">
                    {runtimeSnap.signals.slice(0, 4).map((sig) => {
                      const urg = URGENCY_LABELS[sig.urgency];
                      return (
                        <div
                          key={sig.id}
                          className="bg-[#0e0e11] border border-[#2a2a30] p-2.5 flex flex-col gap-1.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-mono text-xs font-bold text-[#f5f5f2]">
                                {sig.title}
                              </div>
                              <div className="font-mono text-[10px] text-[#8e8e98]">
                                <span className={urg.color}>{urg.label}</span> · Приоритет {sig.priority}/100
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleExecute(sig)}
                              className="mc-btn-primary px-2.5 py-1 font-mono text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0"
                            >
                              {sig.actionLabel}
                            </button>
                          </div>
                          <p className="font-mono text-[11px] text-[#c2c2cc]">{sig.reason}</p>
                        </div>
                      );
                    })}
                  </div>
                </section>

                <section className="mc-brutal-slab p-4 flex flex-col gap-2.5">
                  <div className="border-b border-[#2a2a30] pb-2 font-pixel text-xs text-[#f5f5f2]">
                    Этапы развития MineAI
                  </div>
                  {MINEAI_FOUNDATION_PILLARS.map((pillar) => (
                    <div
                      key={pillar.id}
                      className="bg-[#0e0e11] border border-[#24242b] p-2.5 flex flex-col gap-0.5 font-mono"
                    >
                      <div className="flex items-center justify-between text-[10px] font-bold">
                        <span className="text-[#8e8e98]">{pillar.phase}</span>
                        <span className={PILLAR_STATUS_STYLES[pillar.status]}>
                          {pillar.statusLabel}
                        </span>
                      </div>
                      <div className="text-xs font-bold text-[#f5f5f2]">{pillar.title}</div>
                    </div>
                  ))}
                </section>
              </div>
            </div>
          )}

          {activeTab === 'voice' && (
            <section className="mc-brutal-slab p-4 flex flex-col gap-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#2a2a30] pb-2">
                <div>
                  <h3 className="font-pixel text-sm text-[#f5f5f2]">
                    Живой голосовой мост (Gemini 4 Live · 16→24 кГц PCM)
                  </h3>
                  <p className="font-mono text-[11px] text-[#9c9ca8] mt-0.5">
                    Двусторонний WebSocket /ws/mineai-live с голосом Zephyr и мгновенным прерыванием (требуется GEMINI_API_KEY).
                  </p>
                </div>
                <span
                  className={`font-mono text-xs font-bold ${
                    voiceStatus === 'ready'
                      ? 'text-[#7fe066]'
                      : voiceStatus === 'error'
                        ? 'text-[#ff8f7a]'
                        : 'text-[#f0c056]'
                  }`}
                >
                  {voiceStatus === 'ready'
                    ? 'В эфире'
                    : voiceStatus === 'connecting'
                      ? 'Подключение…'
                      : voiceStatus === 'error'
                        ? 'Ошибка канала'
                        : 'Отключён'}
                </span>
              </div>

              <div className="flex flex-wrap gap-2">
                {voiceStatus !== 'ready' && voiceStatus !== 'connecting' ? (
                  <button
                    type="button"
                    data-testid="mineai-voice-start-btn"
                    onClick={() => void startVoiceSession()}
                    className="mc-btn-primary px-4 py-2 font-mono text-xs font-bold cursor-pointer"
                  >
                    Включить микрофон и Live API
                  </button>
                ) : (
                  <button
                    type="button"
                    data-testid="mineai-voice-stop-btn"
                    onClick={stopVoiceSession}
                    className="mc-btn px-4 py-2 font-mono text-xs font-bold cursor-pointer text-[#ff9f8f]"
                  >
                    Остановить голосовой канал
                  </button>
                )}
              </div>

              {voiceError && (
                <div
                  data-testid="mineai-voice-error"
                  className="bg-[#3a1616] border border-[#8f2d2d] p-3 font-mono text-[11px] text-[#ffd6d6]"
                >
                  {voiceError}
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={voiceTextDraft}
                  onChange={(e) => setVoiceTextDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSendVoiceText();
                  }}
                  disabled={voiceStatus !== 'ready'}
                  placeholder="Напишите реплику в голосовой канал…"
                  className="flex-1 bg-[#0b0b0e] border-2 border-[#2a2a30] px-3 py-2 font-mono text-xs text-[#f2f2f0] disabled:opacity-50"
                />
                <button
                  type="button"
                  disabled={voiceStatus !== 'ready' || !voiceTextDraft.trim()}
                  onClick={handleSendVoiceText}
                  className="mc-btn px-4 py-2 font-mono text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  Отправить
                </button>
              </div>

              <div className="bg-[#0e0e11] border border-[#2a2a30] p-3 min-h-[160px] max-h-[300px] overflow-y-auto flex flex-col gap-1.5 font-mono text-[11px]">
                {voiceTranscript.length === 0 ? (
                  <div className="text-[#787886]">
                    Нажмите «Включить микрофон и Live API», чтобы начать голосовой диалог с напарником.
                  </div>
                ) : (
                  voiceTranscript.map((line, idx) => (
                    <div key={`${idx}-${line.slice(0, 8)}`} className="text-[#e4e4ee]">
                      {line}
                    </div>
                  ))
                )}
              </div>
            </section>
          )}

          {activeTab === 'memory' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Semantic Episodic Memory */}
              <section className="mc-brutal-slab p-4 flex flex-col gap-3">
                <div className="flex items-baseline justify-between gap-2 border-b border-[#2a2a30] pb-2">
                  <div>
                    <h3 className="font-pixel text-sm text-[#f5f5f2]">
                      Семантическая память (векторный поиск)
                    </h3>
                    <p className="font-mono text-[11px] text-[#9c9ca8] mt-0.5">
                      Раздельное хранение локальных lexical-векторов и облачных gemini-embedding-2.
                    </p>
                  </div>
                  <span className="font-mono text-xs text-[#7fe066] tabular-nums">
                    {runtimeSnap.semanticMemories.length}/64
                  </span>
                </div>

                <div className="flex flex-col gap-2">
                  <input
                    type="text"
                    value={memoryNote}
                    onChange={(e) => setMemoryNote(e.target.value)}
                    placeholder="Факт о мире (напр.: База с алмазами у озера на X=40 Z=-12)"
                    data-testid="mineai-memory-note-input"
                    className="bg-[#0b0b0e] border-2 border-[#2a2a30] px-3 py-2 font-mono text-xs text-[#f2f2f0]"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={!memoryNote.trim()}
                      data-testid="mineai-memory-add-local-btn"
                      onClick={handleAddLocalMemory}
                      className="mc-btn-primary px-3 py-1.5 font-mono text-[11px] font-bold cursor-pointer disabled:opacity-50"
                    >
                      Сохранить локально
                    </button>
                    <button
                      type="button"
                      disabled={memoryBusy || !memoryNote.trim()}
                      onClick={() => void handleAddCloudMemory()}
                      className="mc-btn px-3 py-1.5 font-mono text-[11px] font-bold cursor-pointer disabled:opacity-50"
                    >
                      Индексировать (Gemini Embedding 2)
                    </button>
                  </div>
                </div>

                <div className="border-t border-[#2a2a30] pt-3 flex flex-col gap-2">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={memoryQuery}
                      onChange={(e) => {
                        setMemoryQuery(e.target.value);
                        setCloudSearchResults(null);
                      }}
                      placeholder="Поиск по памяти…"
                      data-testid="mineai-memory-search-input"
                      className="flex-1 bg-[#0b0b0e] border-2 border-[#2a2a30] px-3 py-1.5 font-mono text-xs text-[#f2f2f0]"
                    />
                    <button
                      type="button"
                      disabled={memoryBusy || !memoryQuery.trim()}
                      onClick={() => void handleCloudMemorySearch()}
                      className="mc-btn px-3 py-1.5 font-mono text-[11px] font-bold cursor-pointer whitespace-nowrap disabled:opacity-50"
                    >
                      Cloud поиск
                    </button>
                  </div>

                  {memoryError && (
                    <div className="bg-[#3a1616] border border-[#8f2d2d] p-2 font-mono text-[11px] text-[#ffd6d6]">
                      {memoryError}
                    </div>
                  )}

                  {memoryQuery.trim() && (
                    <div className="flex flex-col gap-1.5" data-testid="mineai-memory-search-results">
                      {(cloudSearchResults ?? localMemoryResults).length === 0 ? (
                        <div className="font-mono text-[11px] text-[#888894]">
                          Совпадений не найдено ({cloudSearchResults ? 'gemini_embedding_2' : 'local_lexical'}).
                        </div>
                      ) : (
                        (cloudSearchResults ?? localMemoryResults).map((r) => (
                          <div
                            key={r.entry.id}
                            className="bg-[#121f17] border border-[#2c5c39] px-2.5 py-2 font-mono text-[11px]"
                          >
                            <div className="flex justify-between text-[10px] text-[#7fe066]">
                              <span>{r.entry.vectorSource}</span>
                              <span className="tabular-nums">{(r.score * 100).toFixed(0)}%</span>
                            </div>
                            <div className="text-[#e8e8f0] mt-0.5">{r.entry.text}</div>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>

                <div className="flex flex-col gap-1.5 max-h-[240px] overflow-y-auto pr-1">
                  {runtimeSnap.semanticMemories.length === 0 ? (
                    <div className="font-mono text-[11px] text-[#787886]">
                      Семантическая память пока пуста. Добавьте заметку о базе, портале или ресурсах.
                    </div>
                  ) : (
                    runtimeSnap.semanticMemories.map((m) => (
                      <div
                        key={m.id}
                        className="bg-[#0e0e11] border border-[#24242b] px-2.5 py-1.5 font-mono text-[11px]"
                      >
                        <div className="flex justify-between text-[10px] text-[#8e8e98]">
                          <span>{m.vectorSource}</span>
                          <span>{m.biome ? tBiome(m.biome as BiomeType) : 'мир'}</span>
                        </div>
                        <div className="text-[#e6e6ee]">{m.text}</div>
                      </div>
                    ))
                  )}
                </div>
              </section>

              {/* Right: Perception Bus & Episodic Buffer */}
              <div className="flex flex-col gap-4">
                <section className="mc-brutal-slab p-4 flex flex-col gap-3">
                  <div className="border-b border-[#2a2a30] pb-2">
                    <h3 className="font-pixel text-sm text-[#f5f5f2]">
                      Шина восприятия (Perception Bus)
                    </h3>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 font-mono text-xs">
                    <div className="bg-[#0e0e11] border border-[#2a2a30] p-2">
                      <div className="text-[10px] text-[#8e8e98]">HP / Голод</div>
                      <div className="font-bold tabular-nums mt-0.5">
                        {Math.ceil(p.hp)}/{p.maxHp} · {Math.ceil(p.hunger)}/20
                      </div>
                    </div>
                    <div className="bg-[#0e0e11] border border-[#2a2a30] p-2">
                      <div className="text-[10px] text-[#8e8e98]">Биом</div>
                      <div className="font-bold mt-0.5 truncate">
                        {tDimension(p.dimension)} · {tBiome(p.biome as BiomeType)}
                      </div>
                    </div>
                    <div className="bg-[#0e0e11] border border-[#2a2a30] p-2">
                      <div className="text-[10px] text-[#8e8e98]">Время / День</div>
                      <div className="font-bold tabular-nums mt-0.5">
                        Д.{p.dayCount} · {formatClock(p.timeOfDay)}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    {runtimeSnap.playstyle.breakdown.map((item) => (
                      <div key={item.id} className="flex items-center gap-2 font-mono text-[11px]">
                        <span className="w-28 text-[#d4d4dc] truncate">{item.label}</span>
                        <div className="flex-1 h-2 bg-[#0a0a0d] border border-[#2a2a30]">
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
                </section>

                <section className="mc-brutal-slab p-4 flex flex-col gap-2">
                  <div className="flex items-baseline justify-between border-b border-[#2a2a30] pb-2">
                    <h3 className="font-pixel text-xs text-[#f5f5f2]">
                      Эпизодический журнал ({runtimeSnap.memory.events.length}/32)
                    </h3>
                  </div>
                  <div className="flex flex-col gap-1.5 max-h-[210px] overflow-y-auto pr-1">
                    {runtimeSnap.memory.events.map((ev) => (
                      <div
                        key={ev.id}
                        className="bg-[#0e0e11] border border-[#24242b] px-2.5 py-1.5 font-mono text-[11px]"
                      >
                        <div className="text-[10px] text-[#8e8e98]">{ev.kind}</div>
                        <div className="text-[#e6e6ee]">{ev.summary}</div>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            </div>
          )}

          {activeTab === 'sandbox' && (
            <div className="grid grid-cols-1 lg:grid-cols-[1.15fr_1fr] gap-4">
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

              <section className="mc-brutal-slab p-4 flex flex-col gap-3">
                <div className="border-b border-[#2a2a30] pb-2">
                  <h3 className="font-pixel text-sm text-[#f5f5f2]">
                    Мост эскалации: Gemini Decision 2
                  </h3>
                  <p className="font-mono text-[11px] text-[#9c9ca8] mt-0.5">
                    Передача снимка телеметрии в калиброванный оценщик Gemini Decision 2.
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
