/**
 * MineAI v1.0 AGI — Companion State Machine, GoalPlan Queue & Semantic Memory Core
 *
 * Pure TypeScript domain module (zero DOM / Three.js / Node dependencies):
 * 1. 3D Companion behavior states (`idle`, `follow`, `gather`, `build`, `combat`, `explore`)
 * 2. Multi-step `GoalPlan` execution queue with safe validation & cancellation
 * 3. Vector semantic episodic memory (cosine similarity over embeddings or transparent lexical fallback)
 * 4. Tool-call intent validator matching server-side Gemini Interactions API function declarations
 */

import type { BlueprintId } from './builderTools.ts';

export const MINEAI_AGI_VERSION = '1.0.0-agi' as const;
export const MINEAI_MAX_PLAN_STEPS = 8;
export const MINEAI_MAX_SEMANTIC_MEMORIES = 64;

export type CompanionMode = 'idle' | 'follow' | 'gather' | 'build' | 'combat' | 'explore';

export type CompanionToolName =
  | 'move_companion'
  | 'build_blueprint'
  | 'gather_resource'
  | 'combat_protect'
  | 'set_weather'
  | 'set_time'
  | 'locate_dungeon'
  | 'spawn_ally'
  | 'remember_event';

export interface MineAiPlanStep {
  id: string;
  tool: CompanionToolName;
  label: string;
  args: Record<string, unknown>;
  status: 'pending' | 'running' | 'done' | 'failed' | 'cancelled';
  result?: string;
}

export interface MineAiGoalPlan {
  id: string;
  goal: string;
  source: 'gemini_helium' | 'local_command';
  createdAtMs: number;
  steps: MineAiPlanStep[];
  thoughts: string[];
  replyText: string;
}

export interface SemanticMemoryEntry {
  id: string;
  text: string;
  biome?: string;
  coords?: { x: number; y: number; z: number };
  importance: number; // 0..1
  timestampMs: number;
  vectorSource: 'gemini_embedding_2' | 'local_lexical';
  vector: number[];
}

export interface CompanionRuntimeState {
  spawned: boolean;
  mode: CompanionMode;
  position: { x: number; y: number; z: number };
  targetPosition: { x: number; y: number; z: number } | null;
  activePlan: MineAiGoalPlan | null;
  lastActionLabel: string;
  voiceActive: boolean;
}

const VALID_BLUEPRINTS = new Set<string>([
  'house',
  'tower',
  'bridge',
  'portal',
  'farm',
  'castle',
  'lighthouse',
  'mansion',
  'pagoda',
  'observatory',
] satisfies BlueprintId[]);
const VALID_WEATHERS = new Set<string>(['clear', 'rain', 'snow']);
const VALID_TIMES = new Set<string>(['dawn', 'day', 'sunset', 'night']);
const VALID_ALLIES = new Set<string>(['iron_golem', 'wolf', 'villager']);
const VALID_MODES = new Set<string>(['idle', 'follow', 'gather', 'build', 'combat', 'explore']);
const VALID_TOOLS = new Set<string>([
  'move_companion',
  'build_blueprint',
  'gather_resource',
  'combat_protect',
  'set_weather',
  'set_time',
  'locate_dungeon',
  'spawn_ally',
  'remember_event',
]);

export function createInitialCompanionState(): CompanionRuntimeState {
  return {
    spawned: false,
    mode: 'idle',
    position: { x: 0, y: 20, z: 0 },
    targetPosition: null,
    activePlan: null,
    lastActionLabel: 'Ожидает вызова',
    voiceActive: false,
  };
}

/**
 * Validates and sanitizes an untrusted tool call emitted by Gemini Interactions API
 * before allowing it into the player's world execution queue.
 */
export function validateCompanionToolCall(
  toolRaw: unknown,
  argsRaw: unknown,
  stepIndex: number,
): MineAiPlanStep | null {
  if (typeof toolRaw !== 'string' || !VALID_TOOLS.has(toolRaw)) return null;
  const tool = toolRaw as CompanionToolName;
  const raw = argsRaw && typeof argsRaw === 'object' ? (argsRaw as Record<string, unknown>) : {};
  const id = `step_${Date.now().toString(36)}_${stepIndex}`;

  switch (tool) {
    case 'move_companion': {
      const mode = typeof raw.mode === 'string' && VALID_MODES.has(raw.mode) ? raw.mode : 'follow';
      return {
        id,
        tool,
        label: mode === 'idle' ? 'Остановиться на месте' : `Режим напарника: ${mode}`,
        args: { mode },
        status: 'pending',
      };
    }
    case 'build_blueprint': {
      const bp = typeof raw.blueprintId === 'string' ? raw.blueprintId : 'watchtower';
      const normalized = bp === 'watchtower' ? 'tower' : bp;
      const safeBp: BlueprintId = VALID_BLUEPRINTS.has(normalized)
        ? (normalized as BlueprintId)
        : 'tower';
      return {
        id,
        tool,
        label: `Построить: ${safeBp}`,
        args: { blueprintId: safeBp },
        status: 'pending',
      };
    }
    case 'gather_resource': {
      const resource = String(raw.resource ?? 'coal').slice(0, 24).replace(/[^a-zA-Z0-9_ -]/g, '');
      const count = Math.max(1, Math.min(32, Math.round(Number(raw.count ?? 8) || 8)));
      return {
        id,
        tool,
        label: `Добыть: ${resource || 'coal'} ×${count}`,
        args: { resource: resource || 'coal', count },
        status: 'pending',
      };
    }
    case 'combat_protect': {
      return {
        id,
        tool,
        label: 'Защитить игрока и прикрыть фланг',
        args: { radius: Math.max(4, Math.min(24, Number(raw.radius ?? 12) || 12)) },
        status: 'pending',
      };
    }
    case 'set_weather': {
      const weather = typeof raw.weather === 'string' && VALID_WEATHERS.has(raw.weather)
        ? raw.weather
        : 'clear';
      return {
        id,
        tool,
        label: `Погода: ${weather}`,
        args: { weather },
        status: 'pending',
      };
    }
    case 'set_time': {
      const preset = typeof raw.preset === 'string' && VALID_TIMES.has(raw.preset)
        ? raw.preset
        : 'day';
      return {
        id,
        tool,
        label: `Время: ${preset}`,
        args: { preset },
        status: 'pending',
      };
    }
    case 'locate_dungeon':
      return {
        id,
        tool,
        label: 'Найти ближайший склеп / зал испытаний',
        args: {},
        status: 'pending',
      };
    case 'spawn_ally': {
      const mob = typeof raw.mob === 'string' && VALID_ALLIES.has(raw.mob) ? raw.mob : 'wolf';
      return {
        id,
        tool,
        label: `Призвать союзника: ${mob}`,
        args: { mob },
        status: 'pending',
      };
    }
    case 'remember_event': {
      const note = String(raw.note ?? '').trim().slice(0, 180);
      if (!note) return null;
      return {
        id,
        tool,
        label: `Запомнить: ${note.slice(0, 48)}`,
        args: { note },
        status: 'pending',
      };
    }
  }
}

export function buildLocalCompanionPlan(
  goal: string,
  steps: Array<{ tool: CompanionToolName; args?: Record<string, unknown> }>,
  replyText: string,
): MineAiGoalPlan {
  const validSteps: MineAiPlanStep[] = [];
  for (let i = 0; i < Math.min(MINEAI_MAX_PLAN_STEPS, steps.length); i++) {
    const validated = validateCompanionToolCall(steps[i].tool, steps[i].args ?? {}, i);
    if (validated) validSteps.push(validated);
  }
  return {
    id: `plan_${Date.now().toString(36)}`,
    goal: goal.slice(0, 160),
    source: 'local_command',
    createdAtMs: Date.now(),
    steps: validSteps,
    thoughts: [],
    replyText,
  };
}

export function cancelGoalPlan(plan: MineAiGoalPlan | null): MineAiGoalPlan | null {
  if (!plan) return null;
  return {
    ...plan,
    steps: plan.steps.map((s) =>
      s.status === 'pending' || s.status === 'running' ? { ...s, status: 'cancelled' } : s,
    ),
  };
}

// ---------------------------------------------------------------------------
// Semantic Episodic Memory (Cosine Similarity + Offline Lexical Vector)
// ---------------------------------------------------------------------------

/**
 * Generates a deterministic 64-dim hashed trigram bag vector for local offline search.
 * Clearly tagged as `local_lexical` so it is never confused with Gemini Embedding 2 vectors.
 */
export function computeLocalLexicalVector(text: string, dims = 64): number[] {
  const vec = new Array<number>(dims).fill(0);
  const clean = text.toLowerCase().replace(/[^a-zа-яё0-9 ]+/g, ' ').trim();
  if (!clean) return vec;
  const padded = ` ${clean} `;
  for (let i = 0; i < padded.length - 2; i++) {
    const a = padded.charCodeAt(i);
    const b = padded.charCodeAt(i + 1);
    const c = padded.charCodeAt(i + 2);
    const h = (a * 31 + b * 17 + c * 13) >>> 0;
    vec[h % dims] += 1;
  }
  let norm = 0;
  for (let i = 0; i < dims; i++) norm += vec[i] * vec[i];
  const inv = norm > 0 ? 1 / Math.sqrt(norm) : 0;
  for (let i = 0; i < dims; i++) vec[i] *= inv;
  return vec;
}

export function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom > 1e-8 ? dot / denom : 0;
}

export function addSemanticMemory(
  list: readonly SemanticMemoryEntry[],
  entry: Omit<SemanticMemoryEntry, 'id' | 'vector' | 'vectorSource'> & {
    vector?: number[];
    vectorSource?: SemanticMemoryEntry['vectorSource'];
  },
): SemanticMemoryEntry[] {
  const normalized: SemanticMemoryEntry = {
    id: `mem_${entry.timestampMs.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    text: entry.text.slice(0, 240),
    biome: entry.biome,
    coords: entry.coords,
    importance: Math.max(0, Math.min(1, entry.importance)),
    timestampMs: entry.timestampMs,
    vectorSource: entry.vector ? (entry.vectorSource ?? 'gemini_embedding_2') : 'local_lexical',
    vector: entry.vector ?? computeLocalLexicalVector(entry.text),
  };
  return [normalized, ...list].slice(0, MINEAI_MAX_SEMANTIC_MEMORIES);
}

export function searchSemanticMemories(
  list: readonly SemanticMemoryEntry[],
  queryVector: readonly number[],
  querySource: SemanticMemoryEntry['vectorSource'],
  limit = 5,
): Array<{ entry: SemanticMemoryEntry; score: number }> {
  return list
    .map((entry) => ({
      entry,
      score:
        entry.vectorSource === querySource && entry.vector.length === queryVector.length
          ? cosineSimilarity(entry.vector, queryVector)
          : 0,
    }))
    .filter((r) => r.score > 0.05)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
