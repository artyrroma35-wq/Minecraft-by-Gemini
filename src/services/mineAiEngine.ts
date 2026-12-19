/**
 * MineAI v0.1 Foundation — Live Runtime Bridge & Telemetry Bus
 *
 * Connects the pure proactive intelligence core (`src/game/mineAi.ts`) to the live
 * MinecraftEngine HUD stream (~1 Hz observation, zero render-loop allocation) and exposes
 * `window.__MINE_AI__` for F3 Debug Overlay, MineAI Preview Studio, and automated checks.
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

export interface MineAiRuntimeSnapshot {
  version: string;
  autonomy: MineAiAutonomyLevel;
  perception: MineAiPerceptionSnapshot;
  memory: MineAiMemoryState;
  playstyle: MineAiPlaystyleProfile;
  signals: MineAiProactiveSignal[];
  activeBannerSignal: MineAiProactiveSignal | null;
}

export interface MineAiGlobalStatus {
  version: string;
  autonomy: MineAiAutonomyLevel;
  dominantPlaystyle: string;
  signalCount: number;
  topSignalTitle: string | null;
  memoryEvents: number;
  impulsesEvaluated: number;
  impulsesExecuted: number;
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

class MineAiRuntime {
  private autonomy: MineAiAutonomyLevel = 'observer';
  private perception: MineAiPerceptionSnapshot = createDefaultMineAiPerception();
  private memory: MineAiMemoryState = createInitialMineAiMemory(Date.now());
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
          autonomy: snap.autonomy,
          dominantPlaystyle: snap.playstyle.dominantLabel,
          signalCount: snap.signals.length,
          topSignalTitle: snap.signals[0]?.title ?? null,
          memoryEvents: snap.memory.events.length,
          impulsesEvaluated: snap.memory.impulsesEvaluated,
          impulsesExecuted: snap.memory.impulsesExecuted,
        };
      },
      setAutonomy: (level: MineAiAutonomyLevel) => this.setAutonomy(level),
    };
  }

  getSnapshot(): MineAiRuntimeSnapshot {
    return {
      version: MINEAI_VERSION,
      autonomy: this.autonomy,
      perception: this.perception,
      memory: this.memory,
      playstyle: computeMineAiPlaystyle(this.perception, this.memory),
      signals: this.signals,
      activeBannerSignal: this.activeBannerSignal,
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
