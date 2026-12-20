/**
 * MineAI v1.0 AGI — Live Runtime Bridge, Companion State & Semantic Memory Bus
 *
 * Connects the pure proactive intelligence core (`src/game/mineAi.ts`) and the
 * v1.0 AGI companion/planning/memory core (`src/game/mineAiCompanion.ts`) to the
 * live MinecraftEngine HUD stream (~1 Hz observation, zero render-loop allocation)
 * and server-side Gemini endpoints (`/api/mineai/plan`, `/api/mineai/embed`).
 */

import {
  computeMineAiPlaystyle,
  createDefaultMineAiPerception,
  createInitialMineAiMemory,
  evaluateMineAiProactiveSignals,
  MINEAI_PREFS_STORAGE_KEY,
  MINEAI_VERSION,
  parseMineAiAutonomy,
  recordMineAiMemoryEvent,
  shouldSurfaceProactiveToast,
  type MineAiAutonomyLevel,
  type MineAiMemoryState,
  type MineAiPerceptionSnapshot,
  type MineAiPlaystyleProfile,
  type MineAiProactiveSignal,
} from '../game/mineAi';
import {
  addSemanticMemory,
  cancelGoalPlan,
  computeLocalLexicalVector,
  createInitialCompanionState,
  MINEAI_AGI_VERSION,
  searchSemanticMemories,
  type CompanionMode,
  type CompanionRuntimeState,
  type MineAiGoalPlan,
  type MineAiPlanStep,
  type SemanticMemoryEntry,
} from '../game/mineAiCompanion';

const SEMANTIC_MEMORY_STORAGE_KEY = 'blockcraft_mineai_semantic_v1';

export interface MineAiRuntimeSnapshot {
  version: string;
  agiVersion: string;
  autonomy: MineAiAutonomyLevel;
  perception: MineAiPerceptionSnapshot;
  memory: MineAiMemoryState;
  playstyle: MineAiPlaystyleProfile;
  signals: MineAiProactiveSignal[];
  activeBannerSignal: MineAiProactiveSignal | null;
  companion: CompanionRuntimeState;
  semanticMemories: SemanticMemoryEntry[];
}

export interface MineAiGlobalStatus {
  version: string;
  agiVersion: string;
  autonomy: MineAiAutonomyLevel;
  dominantPlaystyle: string;
  signalCount: number;
  topSignalTitle: string | null;
  memoryEvents: number;
  semanticMemoryCount: number;
  impulsesEvaluated: number;
  impulsesExecuted: number;
  companionSpawned: boolean;
  companionMode: CompanionMode;
}

export interface MineAiGlobalHandle {
  getStatus: () => MineAiGlobalStatus;
  setAutonomy: (level: MineAiAutonomyLevel) => void;
}

declare global {
  interface Window {
    __MINE_AI__?: MineAiGlobalHandle;
  }
}

type MineAiListener = (snapshot: MineAiRuntimeSnapshot) => void;

export interface MineAiHudObservation {
  seed: string;
  mode: 'survival' | 'creative';
  difficulty: string;
  dimension: 'overworld' | 'nether' | 'end';
  biome: string;
  x: number;
  y: number;
  z: number;
  hp: number;
  maxHp: number;
  hunger: number;
  armorDefense: number;
  timeOfDay: number;
  dayCount: number;
  weather: 'clear' | 'rain' | 'snow';
  blocksMined: number;
  blocksPlaced: number;
  mobsDefeated: number;
  xpLevel: number;
  activeQuestsCount: number;
  completedQuestsCount: number;
  bossActive: boolean;
  bossName?: string;
  pbrTier: MineAiPerceptionSnapshot['pbrTier'];
  modelTriangles: number;
  hasFood: boolean;
  hasTorches: boolean;
  hasPotion: boolean;
  hasWeapon: boolean;
}

function loadSemanticMemories(): SemanticMemoryEntry[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(SEMANTIC_MEMORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is SemanticMemoryEntry =>
          item &&
          typeof item.id === 'string' &&
          typeof item.text === 'string' &&
          Array.isArray(item.vector) &&
          (item.vectorSource === 'gemini_embedding_2' || item.vectorSource === 'local_lexical'),
      )
      .slice(0, 64);
  } catch {
    return [];
  }
}

function saveSemanticMemories(list: readonly SemanticMemoryEntry[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(SEMANTIC_MEMORY_STORAGE_KEY, JSON.stringify(list.slice(0, 64)));
  } catch {
    // ignore storage quota errors
  }
}

class MineAiRuntime {
  private autonomy: MineAiAutonomyLevel = 'observer';
  private perception: MineAiPerceptionSnapshot = createDefaultMineAiPerception();
  private memory: MineAiMemoryState = createInitialMineAiMemory(Date.now());
  private companion: CompanionRuntimeState = createInitialCompanionState();
  private semanticMemories: SemanticMemoryEntry[] = [];
  private signals: MineAiProactiveSignal[] = [];
  private activeBannerSignal: MineAiProactiveSignal | null = null;
  private lastObservedMs = 0;
  private prevMined = 0;
  private prevPlaced = 0;
  private prevMobs = 0;
  private prevBiome = '';
  private prevBoss = false;
  private readonly listeners = new Set<MineAiListener>();

  constructor() {
    try {
      if (typeof localStorage !== 'undefined') {
        this.autonomy = parseMineAiAutonomy(localStorage.getItem(MINEAI_PREFS_STORAGE_KEY));
      }
    } catch {
      this.autonomy = 'observer';
    }
    this.semanticMemories = loadSemanticMemories();
    this.recompute(Date.now(), false);
    this.registerWindowHandle();
  }

  private registerWindowHandle(): void {
    if (typeof window === 'undefined') return;
    (window as unknown as Record<string, unknown>).__MINE_AI__ = {
      getStatus: () => {
        const snap = this.getSnapshot();
        return {
          version: snap.version,
          agiVersion: snap.agiVersion,
          autonomy: snap.autonomy,
          dominantPlaystyle: snap.playstyle.dominantLabel,
          signalCount: snap.signals.length,
          topSignalTitle: snap.signals[0]?.title ?? null,
          memoryEvents: snap.memory.events.length,
          semanticMemoryCount: snap.semanticMemories.length,
          impulsesEvaluated: snap.memory.impulsesEvaluated,
          impulsesExecuted: snap.memory.impulsesExecuted,
          companionSpawned: snap.companion.spawned,
          companionMode: snap.companion.mode,
        };
      },
      setAutonomy: (level: MineAiAutonomyLevel) => this.setAutonomy(level),
    };
  }

  getSnapshot(): MineAiRuntimeSnapshot {
    return {
      version: MINEAI_VERSION,
      agiVersion: MINEAI_AGI_VERSION,
      autonomy: this.autonomy,
      perception: this.perception,
      memory: this.memory,
      playstyle: computeMineAiPlaystyle(this.perception, this.memory),
      signals: this.signals,
      activeBannerSignal: this.activeBannerSignal,
      companion: this.companion,
      semanticMemories: this.semanticMemories,
    };
  }

  subscribe(listener: MineAiListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }

  setCompanionState(patch: Partial<CompanionRuntimeState>): void {
    this.companion = {
      ...this.companion,
      ...patch,
    };
    this.emit();
  }

  setActivePlan(plan: MineAiGoalPlan | null): void {
    this.companion = {
      ...this.companion,
      activePlan: plan,
      lastActionLabel: plan ? `План: ${plan.goal.slice(0, 42)}` : this.companion.lastActionLabel,
    };
    this.emit();
  }

  cancelPlan(): void {
    this.companion = {
      ...this.companion,
      activePlan: cancelGoalPlan(this.companion.activePlan),
      lastActionLabel: 'План отменён',
    };
    this.emit();
  }

  markPlanStepStatus(stepId: string, status: MineAiPlanStep['status'], result?: string): void {
    const plan = this.companion.activePlan;
    if (!plan) return;
    this.companion = {
      ...this.companion,
      activePlan: {
        ...plan,
        steps: plan.steps.map((s) => (s.id === stepId ? { ...s, status, result: result ?? s.result } : s)),
      },
      lastActionLabel: result ?? this.companion.lastActionLabel,
    };
    this.emit();
  }

  addSemanticNote(
    text: string,
    opts?: {
      biome?: string;
      coords?: { x: number; y: number; z: number };
      importance?: number;
      vector?: number[];
      vectorSource?: SemanticMemoryEntry['vectorSource'];
    },
  ): SemanticMemoryEntry | null {
    const clean = text.trim();
    if (!clean) return null;
    const next = addSemanticMemory(this.semanticMemories, {
      text: clean,
      biome: opts?.biome ?? this.perception.biome,
      coords: opts?.coords ?? {
        x: Math.round(this.perception.x),
        y: Math.round(this.perception.y),
        z: Math.round(this.perception.z),
      },
      importance: opts?.importance ?? 0.7,
      timestampMs: Date.now(),
      vector: opts?.vector,
      vectorSource: opts?.vectorSource,
    });
    this.semanticMemories = next;
    saveSemanticMemories(next);
    this.emit();
    return next[0] ?? null;
  }

  async embedSemanticNote(text: string): Promise<SemanticMemoryEntry> {
    const clean = text.trim();
    if (!clean) {
      throw new Error('Введите текст факта для сохранения в память.');
    }
    const resp = await fetch('/api/mineai/embed', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: clean }),
    });
    const data = (await resp.json().catch(() => ({}))) as { vector?: number[]; error?: string };
    if (!resp.ok || !Array.isArray(data.vector) || data.vector.length === 0) {
      throw new Error(data.error || `Ошибка эмбеддинга (${resp.status})`);
    }
    const created = this.addSemanticNote(clean, {
      importance: 0.85,
      vector: data.vector,
      vectorSource: 'gemini_embedding_2',
    });
    if (!created) throw new Error('Не удалось сохранить запись памяти.');
    return created;
  }

  searchLocalMemories(query: string, limit = 6): Array<{ entry: SemanticMemoryEntry; score: number }> {
    const clean = query.trim();
    if (!clean) return [];
    const vec = computeLocalLexicalVector(clean);
    return searchSemanticMemories(this.semanticMemories, vec, 'local_lexical', limit);
  }

  async searchCloudMemories(
    query: string,
    limit = 6,
  ): Promise<Array<{ entry: SemanticMemoryEntry; score: number }>> {
    const clean = query.trim();
    if (!clean) return [];
    const resp = await fetch('/api/mineai/embed', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: clean }),
    });
    const data = (await resp.json().catch(() => ({}))) as { vector?: number[]; error?: string };
    if (!resp.ok || !Array.isArray(data.vector) || data.vector.length === 0) {
      throw new Error(data.error || `Ошибка поиска Gemini Embedding (${resp.status})`);
    }
    return searchSemanticMemories(this.semanticMemories, data.vector, 'gemini_embedding_2', limit);
  }

  async requestCloudPlan(prompt: string): Promise<MineAiGoalPlan> {
    const clean = prompt.trim();
    if (!clean) {
      throw new Error('Введите задачу для планировщика MineAI.');
    }
    const relevant = this.searchLocalMemories(clean, 4).map((r) => r.entry.text);
    const resp = await fetch('/api/mineai/plan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt: clean,
        context: {
          biome: this.perception.biome,
          dimension: this.perception.dimension,
          hp: Math.round(this.perception.hp),
          maxHp: this.perception.maxHp,
          hunger: Math.round(this.perception.hunger),
          x: Math.round(this.perception.x),
          y: Math.round(this.perception.y),
          z: Math.round(this.perception.z),
          weather: this.perception.weather,
          timeOfDay: this.perception.timeOfDay,
          mode: this.perception.mode,
        },
        memories: relevant,
      }),
    });
    const data = (await resp.json().catch(() => ({}))) as MineAiGoalPlan & { error?: string };
    if (!resp.ok || !data.id || !Array.isArray(data.steps)) {
      throw new Error(data.error || `Планировщик MineAI недоступен (${resp.status}).`);
    }
    this.setActivePlan(data);
    this.memory = recordMineAiMemoryEvent(this.memory, {
      timestampMs: Date.now(),
      kind: 'action_executed',
      summary: `GoalPlan (${data.source}): ${data.goal}`,
      biome: this.perception.biome,
    });
    this.emit();
    return data;
  }

  setAutonomy(level: MineAiAutonomyLevel): void {
    this.autonomy = level;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(MINEAI_PREFS_STORAGE_KEY, level);
      }
    } catch {
      // ignore storage quota errors
    }
    if (level === 'observer') {
      this.activeBannerSignal = null;
    }
    this.memory = recordMineAiMemoryEvent(this.memory, {
      timestampMs: Date.now(),
      kind: 'session_start',
      summary: `Режим автономности MineAI переключён: ${level}.`,
      biome: this.perception.biome,
    });
    this.recompute(Date.now(), true);
    this.emit();
  }

  observeHud(obs: MineAiHudObservation, nowMs = Date.now()): void {
    // Throttle live perception updates to ~1 Hz so React HUD stays fast
    if (nowMs - this.lastObservedMs < 950) return;
    this.lastObservedMs = nowMs;

    this.perception = {
      ...this.perception,
      ...obs,
    };

    if (obs.blocksMined >= this.prevMined + 5) {
      this.memory = recordMineAiMemoryEvent(this.memory, {
        timestampMs: nowMs,
        kind: 'mining',
        summary: `Добыто блоков: ${obs.blocksMined} (высота Y=${Math.round(obs.y)}).`,
        biome: obs.biome,
      });
      this.prevMined = obs.blocksMined;
    }
    if (obs.blocksPlaced >= this.prevPlaced + 5) {
      this.memory = recordMineAiMemoryEvent(this.memory, {
        timestampMs: nowMs,
        kind: 'building',
        summary: `Построено блоков: ${obs.blocksPlaced} в биоме ${obs.biome}.`,
        biome: obs.biome,
      });
      this.prevPlaced = obs.blocksPlaced;
    }
    if (obs.mobsDefeated > this.prevMobs) {
      this.memory = recordMineAiMemoryEvent(this.memory, {
        timestampMs: nowMs,
        kind: 'combat',
        summary: `Побеждено существ: ${obs.mobsDefeated}.`,
        biome: obs.biome,
      });
      this.prevMobs = obs.mobsDefeated;
    }
    if (this.prevBiome && obs.biome !== this.prevBiome) {
      this.memory = recordMineAiMemoryEvent(this.memory, {
        timestampMs: nowMs,
        kind: 'exploration',
        summary: `Переход в новый биом: ${obs.biome}.`,
        biome: obs.biome,
      });
    }
    this.prevBiome = obs.biome;

    if (obs.bossActive && !this.prevBoss) {
      this.memory = recordMineAiMemoryEvent(this.memory, {
        timestampMs: nowMs,
        kind: 'boss',
        summary: `Обнаружен босс: ${obs.bossName || 'Древняя угроза'}!`,
        biome: obs.biome,
      });
    }
    this.prevBoss = obs.bossActive;

    this.recompute(nowMs, true);
    this.emit();
  }

  private recompute(nowMs: number, allowBanner: boolean): void {
    const nextSignals = evaluateMineAiProactiveSignals(this.perception, this.memory, nowMs);
    this.signals = nextSignals;
    this.memory = {
      ...this.memory,
      impulsesEvaluated: this.memory.impulsesEvaluated + 1,
    };

    if (allowBanner && !this.activeBannerSignal) {
      const top = nextSignals[0];
      if (shouldSurfaceProactiveToast(top, this.autonomy, nowMs, this.memory.lastToastAtMs)) {
        this.activeBannerSignal = top;
        this.memory = {
          ...this.memory,
          lastToastAtMs: nowMs,
        };
      }
    }
  }

  markSignalExecuted(signal: MineAiProactiveSignal, outcomeText: string): void {
    const nowMs = Date.now();
    this.memory = {
      ...recordMineAiMemoryEvent(this.memory, {
        timestampMs: nowMs,
        kind: 'action_executed',
        summary: `${signal.actionLabel}: ${outcomeText}`,
        biome: this.perception.biome,
      }),
      cooldownUntilMs: {
        ...this.memory.cooldownUntilMs,
        [signal.cooldownKey]: nowMs + 45_000,
      },
      impulsesExecuted: this.memory.impulsesExecuted + 1,
    };
    if (this.activeBannerSignal?.id === signal.id) {
      this.activeBannerSignal = null;
    }
    this.recompute(nowMs, false);
    this.emit();
  }

  dismissActiveBanner(): void {
    const nowMs = Date.now();
    if (this.activeBannerSignal) {
      this.memory = {
        ...this.memory,
        cooldownUntilMs: {
          ...this.memory.cooldownUntilMs,
          [this.activeBannerSignal.cooldownKey]: nowMs + 60_000,
        },
      };
      this.activeBannerSignal = null;
      this.recompute(nowMs, false);
      this.emit();
    }
  }
}

export const mineAiRuntime = new MineAiRuntime();
