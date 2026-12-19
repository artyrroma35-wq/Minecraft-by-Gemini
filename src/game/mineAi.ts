/**
 * MineAI v0.1 Foundation — Proactive World Intelligence Core
 *
 * Pure TypeScript domain kernel (zero DOM / Three.js / Node dependencies) providing:
 * 1. Perception Bus schema (`MineAiPerceptionSnapshot`)
 * 2. Zero-latency Proactive Utility Scorer (`evaluateMineAiProactiveSignals`)
 * 3. Episodic Memory Ring Buffer & Playstyle Profiler (`computeMineAiPlaystyle`)
 * 4. Autonomy Policy & Anti-Spam Guardrails (`observer` / `copilot` / `proactive_preview`)
 * 5. Executable Action Intents bridged into MinecraftEngine & Gemini Decision 2
 */

import type { BlueprintId } from './builderTools';
import type { PbrAtlasTier } from './ultraAssets';

export const MINEAI_VERSION = '0.1.0-foundation' as const;
export const MINEAI_PREFS_STORAGE_KEY = 'blockcraft_mineai_prefs_v1' as const;
export const MINEAI_MAX_MEMORY_EVENTS = 32;

export type MineAiAutonomyLevel = 'observer' | 'copilot' | 'proactive_preview';
export type MineAiPlaystyleId = 'architect' | 'survivor' | 'explorer' | 'warrior' | 'alchemist';
export type MineAiSignalCategory =
  | 'survival'
  | 'architecture'
  | 'exploration'
  | 'combat'
  | 'alchemy'
  | 'quest'
  | 'atmosphere';
export type MineAiUrgency = 'low' | 'medium' | 'high' | 'critical';

export interface MineAiPerceptionSnapshot {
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
  timeOfDay: number; // 0..1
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
  nearDungeonDistance?: number | null;
  pbrTier: PbrAtlasTier;
  modelTriangles: number;
  hasFood: boolean;
  hasTorches: boolean;
  hasPotion: boolean;
  hasWeapon: boolean;
}

export type MineAiActionIntent =
  | { type: 'build_blueprint'; blueprintId: BlueprintId }
  | { type: 'grant_supply_kit'; kit: 'emergency_survival' | 'knight' | 'builder' | 'miner' }
  | { type: 'set_weather'; weather: 'clear' | 'rain' | 'snow' }
  | { type: 'set_time'; preset: 'dawn' | 'day' | 'sunset' | 'night' }
  | { type: 'open_brewing' }
  | { type: 'open_quests' }
  | { type: 'locate_dungeon' }
  | { type: 'spawn_ally'; mob: 'iron_golem' | 'wolf' | 'villager' }
  | { type: 'run_gemini_pulse'; mode: 'world_director' | 'combat_tactics' | 'world_architect' };

export interface MineAiProactiveSignal {
  id: string;
  cooldownKey: string;
  category: MineAiSignalCategory;
  urgency: MineAiUrgency;
  priority: number; // 0..100
  title: string;
  reason: string;
  actionLabel: string;
  intent: MineAiActionIntent;
  createdAtMs: number;
}

export type MineAiMemoryKind =
  | 'session_start'
  | 'mining'
  | 'building'
  | 'combat'
  | 'exploration'
  | 'boss'
  | 'alchemy'
  | 'action_executed';

export interface MineAiMemoryEvent {
  id: string;
  timestampMs: number;
  kind: MineAiMemoryKind;
  summary: string;
  biome?: string;
}

export interface MineAiMemoryState {
  events: MineAiMemoryEvent[];
  cooldownUntilMs: Record<string, number>;
  impulsesEvaluated: number;
  impulsesExecuted: number;
  lastToastAtMs: number;
}

export interface MineAiPlaystyleScore {
  id: MineAiPlaystyleId;
  label: string;
  percent: number;
}

export interface MineAiPlaystyleProfile {
  dominant: MineAiPlaystyleId;
  dominantLabel: string;
  summary: string;
  breakdown: MineAiPlaystyleScore[];
}

export interface MineAiFoundationPillar {
  id: string;
  phase: string;
  title: string;
  status: 'active' | 'preview' | 'planned';
  statusLabel: string;
  description: string;
}

export interface MineAiScenarioPreset {
  id: string;
  label: string;
  description: string;
  patch: Partial<MineAiPerceptionSnapshot>;
}

export const MINEAI_AUTONOMY_META: Record<
  MineAiAutonomyLevel,
  { label: string; shortLabel: string; description: string }
> = {
  observer: {
    label: 'Наблюдатель',
    shortLabel: 'Наблюд.',
    description: 'Тихо анализирует мир и заполняет память, не выводя подсказок поверх экрана.',
  },
  copilot: {
    label: 'Советник (1 клик)',
    shortLabel: 'Советник',
    description: 'Выводит компактный проактивный импульс при критических или интересных событиях.',
  },
  proactive_preview: {
    label: 'Проактивный превью',
    shortLabel: 'Проактив',
    description: 'Максимальная чувствительность сенсоров + приоритетные тактические предложения.',
  },
};

export const MINEAI_FOUNDATION_PILLARS: readonly MineAiFoundationPillar[] = [
  {
    id: 'perception_bus',
    phase: 'Этап 1 · v0.1',
    title: 'Слой восприятия мира (Perception Bus)',
    status: 'active',
    statusLabel: 'АКТИВЕН',
    description:
      'Живой поток телеметрии 1 Гц: здоровье, голод, биом, глубина, погода, боссы, инвентарь, 16K PBR и 500K+ 3D-сцена.',
  },
  {
    id: 'episodic_memory',
    phase: 'Этап 2 · v0.1',
    title: 'Эпизодическая память и стиль игрока',
    status: 'active',
    statusLabel: 'АКТИВЕН',
    description:
      'Кольцевой буфер последних 32 событий мира и расчёт архетипа игрока (Архитектор, Выживальщик, Воин, Алхимик, Исследователь).',
  },
  {
    id: 'proactive_planner',
    phase: 'Этап 3 · v0.1',
    title: 'Проактивный планировщик + Gemini Decision 2',
    status: 'preview',
    statusLabel: 'ПРЕВЬЮ',
    description:
      'Локальный zero-latency оценщик 8 ситуаций с антиспам-квотами и эскалацией к Gemini Decision 2 для сложных решений.',
  },
  {
    id: 'autonomous_companion',
    phase: 'Этап 4 · v1.0',
    title: 'Автономный 3D-компаньон MineAI',
    status: 'planned',
    statusLabel: 'В РАЗРАБОТКЕ',
    description:
      'Физический спутник в воксельном мире: совместная стройка, добыча ресурсов, охрана базы и голосовое общение в реальном времени.',
  },
] as const;

export const MINEAI_SCENARIO_PRESETS: readonly MineAiScenarioPreset[] = [
  {
    id: 'critical_hp',
    label: 'Критическое HP',
    description: 'Выживание: 4 HP, голод 3, ночь и дождь без еды.',
    patch: {
      mode: 'survival',
      hp: 4,
      maxHp: 20,
      hunger: 3,
      timeOfDay: 0.91,
      weather: 'rain',
      hasFood: false,
      bossActive: false,
    },
  },
  {
    id: 'wither_siege',
    label: 'Осада Иссушителя',
    description: 'Активный бой с боссом (300 HP), без боевых зелий.',
    patch: {
      mode: 'survival',
      hp: 13,
      maxHp: 20,
      hunger: 16,
      bossActive: true,
      bossName: 'Иссушитель',
      hasPotion: false,
      mobsDefeated: 12,
    },
  },
  {
    id: 'night_ambush',
    label: 'Ночь без факелов',
    description: 'Сумерки в тайге без факелов и укрытия.',
    patch: {
      mode: 'survival',
      biome: 'taiga',
      hp: 17,
      hunger: 15,
      timeOfDay: 0.78,
      weather: 'clear',
      hasTorches: false,
      blocksPlaced: 2,
      bossActive: false,
    },
  },
  {
    id: 'deep_cave',
    label: 'Глубокая шахта',
    description: 'Спуск на Y=12 ниже уровня моря, активная добыча руды в темноте.',
    patch: {
      mode: 'survival',
      y: 12,
      hp: 16,
      hunger: 14,
      blocksMined: 48,
      hasTorches: false,
      nearDungeonDistance: 28,
      bossActive: false,
    },
  },
  {
    id: 'lake_architect',
    label: 'Стройка у берега',
    description: 'Активный строитель: 42 блока поставлено днём на равнине.',
    patch: {
      mode: 'creative',
      biome: 'plains',
      hp: 20,
      hunger: 20,
      timeOfDay: 0.32,
      blocksPlaced: 42,
      blocksMined: 10,
      bossActive: false,
      nearDungeonDistance: null,
    },
  },
] as const;

export function createDefaultMineAiPerception(): MineAiPerceptionSnapshot {
  return {
    seed: '482917304',
    mode: 'survival',
    difficulty: 'normal',
    dimension: 'overworld',
    biome: 'plains',
    x: 0,
    y: 66,
    z: 0,
    hp: 20,
    maxHp: 20,
    hunger: 20,
    armorDefense: 0,
    timeOfDay: 0.28,
    dayCount: 1,
    weather: 'clear',
    blocksMined: 0,
    blocksPlaced: 0,
    mobsDefeated: 0,
    xpLevel: 0,
    activeQuestsCount: 2,
    completedQuestsCount: 0,
    bossActive: false,
    nearDungeonDistance: null,
    pbrTier: '16K',
    modelTriangles: 547752,
    hasFood: true,
    hasTorches: true,
    hasPotion: false,
    hasWeapon: true,
  };
}

export function createInitialMineAiMemory(nowMs = 0): MineAiMemoryState {
  return {
    events: [
      {
        id: 'boot-0',
        timestampMs: nowMs,
        kind: 'session_start',
        summary: 'Ядро MineAI v0.1 Foundation подключено к шине телеметрии мира.',
      },
    ],
    cooldownUntilMs: {},
    impulsesEvaluated: 0,
    impulsesExecuted: 0,
    lastToastAtMs: 0,
  };
}

export function recordMineAiMemoryEvent(
  memory: MineAiMemoryState,
  event: Omit<MineAiMemoryEvent, 'id'>,
): MineAiMemoryState {
  const id = `mem-${event.timestampMs}-${memory.events.length}`;
  const nextEvents = [{ ...event, id }, ...memory.events].slice(0, MINEAI_MAX_MEMORY_EVENTS);
  return {
    ...memory,
    events: nextEvents,
  };
}

export function parseMineAiAutonomy(raw: string | null): MineAiAutonomyLevel {
  if (raw === 'copilot' || raw === 'proactive_preview' || raw === 'observer') {
    return raw;
  }
  return 'observer';
}

function chooseBiomeBlueprint(biome: string): BlueprintId {
  const lower = biome.toLowerCase();
  if (lower.includes('ocean') || lower.includes('beach') || lower.includes('coast')) return 'lighthouse';
  if (lower.includes('river') || lower.includes('swamp')) return 'bridge';
  if (lower.includes('mountain') || lower.includes('taiga') || lower.includes('snow')) return 'observatory';
  if (lower.includes('cherry') || lower.includes('bamboo') || lower.includes('forest')) return 'pagoda';
  return 'tower';
}

const BLUEPRINT_NAMES_RU: Record<BlueprintId, string> = {
  house: 'Дом исследователя',
  tower: 'Сторожевую башню',
  bridge: 'Дубовый мост',
  portal: 'Портал в Незер',
  farm: 'Ферму пшеницы',
  castle: 'Каменную крепость',
  lighthouse: 'Морской маяк',
  mansion: 'Двухэтажный особняк',
  pagoda: 'Нео-Пагоду',
  observatory: 'Обсерваторию Neo',
};

/**
 * Pure zero-latency proactive utility scorer.
 * Evaluates live world perception against 8 gameplay heuristics while honoring per-signal cooldowns.
 */
export function evaluateMineAiProactiveSignals(
  p: MineAiPerceptionSnapshot,
  memory: MineAiMemoryState,
  nowMs: number,
): MineAiProactiveSignal[] {
  const signals: MineAiProactiveSignal[] = [];

  const isCoolingDown = (key: string): boolean => {
    const until = memory.cooldownUntilMs[key];
    return typeof until === 'number' && nowMs < until;
  };

  // 1. Critical survival emergency (Survival mode only)
  if (p.mode === 'survival' && (p.hp <= 7 || p.hunger <= 5)) {
    const key = 'critical_survival';
    if (!isCoolingDown(key)) {
      const lowHp = p.hp <= 7;
      signals.push({
        id: `${key}-${nowMs}`,
        cooldownKey: key,
        category: 'survival',
        urgency: 'critical',
        priority: 98,
        title: lowHp ? 'Критически низкое здоровье!' : 'Сильный голод угрожает выживанию',
        reason: lowHp
          ? `Осталось ${Math.ceil(p.hp)}/${p.maxHp} HP. MineAI подготовил экстренный паёк и восстановление.`
          : `Сытость упала до ${Math.ceil(p.hunger)}/20. Выдайте экстренный набор выживания до начала боя.`,
        actionLabel: 'Выдать экстренный паёк',
        intent: { type: 'grant_supply_kit', kit: 'emergency_survival' },
        createdAtMs: nowMs,
      });
    }
  }

  // 2. Boss tactical assistance (Wither / Ender Dragon)
  if (p.bossActive) {
    const key = 'boss_tactical_assist';
    if (!isCoolingDown(key)) {
      signals.push({
        id: `${key}-${nowMs}`,
        cooldownKey: key,
        category: 'combat',
        urgency: 'critical',
        priority: 93,
        title: `Бой с боссом: ${p.bossName || 'Древняя угроза'}`,
        reason: p.hasPotion
          ? 'Рекомендую призвать Железного голема-защитника, чтобы отвлечь атаки босса.'
          : 'У вас нет боевых зелий — откройте Варочную стойку для зелья Силы/Регенерации или призовите стража.',
        actionLabel: p.hasPotion ? 'Призвать Железного голема' : 'Открыть Варочную стойку',
        intent: p.hasPotion ? { type: 'spawn_ally', mob: 'iron_golem' } : { type: 'open_brewing' },
        createdAtMs: nowMs,
      });
    }
  }

  // 3. Nightfall without torches or shelter
  const isNightOrDusk = p.timeOfDay >= 0.72 || p.timeOfDay <= 0.08;
  if (p.mode === 'survival' && p.dimension === 'overworld' && isNightOrDusk && (!p.hasTorches || p.blocksPlaced < 8)) {
    const key = 'nightfall_unprepared';
    if (!isCoolingDown(key)) {
      signals.push({
        id: `${key}-${nowMs}`,
        cooldownKey: key,
        category: 'survival',
        urgency: 'high',
        priority: 82,
        title: 'Наступает ночь без укрепления',
        reason: !p.hasTorches
          ? 'В инвентаре нет факелов. Можно мгновенно возвести освещённую башню-укрытие.'
          : 'Вокруг мало укрытий — MineAI предлагает поставить сторожевую башню с факелами.',
        actionLabel: 'Возвести башню-укрытие',
        intent: { type: 'build_blueprint', blueprintId: 'tower' },
        createdAtMs: nowMs,
      });
    }
  }

  // 4. Deep underground mining expedition (below SEA_LEVEL=22)
  if (p.dimension === 'overworld' && p.y <= 15) {
    const key = 'mining_expedition';
    if (!isCoolingDown(key)) {
      signals.push({
        id: `${key}-${nowMs}`,
        cooldownKey: key,
        category: 'exploration',
        urgency: 'high',
        priority: 76,
        title: `Глубокая пещера (высота Y=${Math.round(p.y)})`,
        reason: !p.hasTorches
          ? 'На глубине без факелов легко пропустить алмазы и склепы. Выдать набор шахтёра?'
          : 'Вы на рудном горизонте — можно проверить ближайший подземный склеп с лутом.',
        actionLabel: !p.hasTorches ? 'Набор шахтёра' : 'Найти подземный склеп',
        intent: !p.hasTorches ? { type: 'grant_supply_kit', kit: 'miner' } : { type: 'locate_dungeon' },
        createdAtMs: nowMs,
      });
    }
  }

  // 5. Dungeon proximity alert
  if (typeof p.nearDungeonDistance === 'number' && p.nearDungeonDistance <= 42) {
    const key = 'dungeon_proximity';
    if (!isCoolingDown(key)) {
      signals.push({
        id: `${key}-${nowMs}`,
        cooldownKey: key,
        category: 'alchemy',
        urgency: 'medium',
        priority: 72,
        title: `Рядом подземный склеп (~${Math.round(p.nearDungeonDistance)} м)`,
        reason: 'Перед штурмом сокровищницы MineAI советует сварить зелье Регенерации или Огнестойкости.',
        actionLabel: 'Открыть Алхимию (/brew)',
        intent: { type: 'open_brewing' },
        createdAtMs: nowMs,
      });
    }
  }

  // 6. Architect creative momentum
  if (p.blocksPlaced >= 15 || (p.mode === 'creative' && p.blocksPlaced >= 5)) {
    const key = 'architect_inspiration';
    if (!isCoolingDown(key)) {
      const bp = chooseBiomeBlueprint(p.biome);
      signals.push({
        id: `${key}-${nowMs}`,
        cooldownKey: key,
        category: 'architecture',
        urgency: 'medium',
        priority: 66,
        title: 'Архитектурная идея для текущего биома',
        reason: `Вы уже поставили ${p.blocksPlaced} блоков. В этом ландшафте органично встанет постройка «${BLUEPRINT_NAMES_RU[bp]}».`,
        actionLabel: `Построить: ${BLUEPRINT_NAMES_RU[bp]}`,
        intent: { type: 'build_blueprint', blueprintId: bp },
        createdAtMs: nowMs,
      });
    }
  }

  // 7. Quest progression nudge
  if (p.activeQuestsCount > 0 && p.blocksMined + p.blocksPlaced >= 6) {
    const key = 'quest_momentum';
    if (!isCoolingDown(key)) {
      signals.push({
        id: `${key}-${nowMs}`,
        cooldownKey: key,
        category: 'quest',
        urgency: 'low',
        priority: 54,
        title: `Активных заданий: ${p.activeQuestsCount}`,
        reason: 'Откройте Кодекс квестов (Q), чтобы забрать награды и наметить следующую цель экспедиции.',
        actionLabel: 'Открыть Кодекс квестов',
        intent: { type: 'open_quests' },
        createdAtMs: nowMs,
      });
    }
  }

  // 8. Atmospheric / living world beat (always gives at least 1 calm world proposal)
  const atmosKey = 'world_alive_beat';
  if (!isCoolingDown(atmosKey)) {
    const wantsSunset = p.timeOfDay > 0.18 && p.timeOfDay < 0.62 && p.weather === 'clear';
    signals.push({
      id: `${atmosKey}-${nowMs}`,
      cooldownKey: atmosKey,
      category: 'atmosphere',
      urgency: 'low',
      priority: 44,
      title: wantsSunset ? 'Кинематографичный золотой час' : 'Оживить лагерь спутником',
      reason: wantsSunset
        ? `Текущий ${p.pbrTier} PBR-атлас и ${(p.modelTriangles / 1000).toFixed(0)}K 3D-моделей особенно выразительны на закате.`
        : 'Рядом тихо — MineAI может пригласить жителя-торговца для обмена ресурсами.',
      actionLabel: wantsSunset ? 'Включить золотой закат' : 'Призвать торговца',
      intent: wantsSunset ? { type: 'set_time', preset: 'sunset' } : { type: 'spawn_ally', mob: 'villager' },
      createdAtMs: nowMs,
    });
  }

  signals.sort((a, b) => b.priority - a.priority);
  return signals;
}

/**
 * Classifies the player's emerging playstyle from live stats and episodic memory.
 */
export function computeMineAiPlaystyle(
  p: MineAiPerceptionSnapshot,
  memory: MineAiMemoryState,
): MineAiPlaystyleProfile {
  const raw: Record<MineAiPlaystyleId, number> = {
    architect: 12 + p.blocksPlaced * 2.2 + (p.mode === 'creative' ? 28 : 0),
    survivor: 14 + p.blocksMined * 1.6 + (p.mode === 'survival' ? 16 : 0) + (p.y < 42 ? 12 : 0),
    explorer:
      15 +
      Math.min(40, Math.hypot(p.x, p.z) * 0.12) +
      (p.dimension !== 'overworld' ? 25 : 0) +
      p.completedQuestsCount * 10,
    warrior: 10 + p.mobsDefeated * 6 + (p.bossActive ? 24 : 0) + p.armorDefense * 1.4,
    alchemist: 8 + (p.hasPotion ? 20 : 0) + p.xpLevel * 2.5,
  };

  for (const ev of memory.events) {
    if (ev.kind === 'building') raw.architect += 6;
    else if (ev.kind === 'mining') raw.survivor += 6;
    else if (ev.kind === 'combat' || ev.kind === 'boss') raw.warrior += 8;
    else if (ev.kind === 'alchemy') raw.alchemist += 10;
    else if (ev.kind === 'exploration') raw.explorer += 6;
  }

  const total = Object.values(raw).reduce((acc, v) => acc + v, 0) || 1;
  const labels: Record<MineAiPlaystyleId, string> = {
    architect: 'Архитектор',
    survivor: 'Выживальщик',
    explorer: 'Исследователь',
    warrior: 'Воин',
    alchemist: 'Алхимик',
  };
  const summaries: Record<MineAiPlaystyleId, string> = {
    architect: 'MineAI подбирает 3D-чертежи, свет и материалы под стиль ваших построек.',
    survivor: 'MineAI следит за ресурсами, факелами, едой и безопасностью укрытий.',
    explorer: 'MineAI ищет редкие биомы, подземные склепы и маршруты квестов.',
    warrior: 'MineAI готовит боевые усиления, союзных стражей и тактику против боссов.',
    alchemist: 'MineAI подсказывает рецепты зелий и оптимальные баффы перед вылазками.',
  };

  const breakdown: MineAiPlaystyleScore[] = (Object.keys(raw) as MineAiPlaystyleId[])
    .map((id) => ({
      id,
      label: labels[id],
      percent: Math.round((raw[id] / total) * 100),
    }))
    .sort((a, b) => b.percent - a.percent);

  const dominant = breakdown[0]?.id ?? 'explorer';
  return {
    dominant,
    dominantLabel: labels[dominant],
    summary: summaries[dominant],
    breakdown,
  };
}

/**
 * Policy guardrail preventing HUD toast spam while letting Copilot & Proactive Preview surface timely nudges.
 */
export function shouldSurfaceProactiveToast(
  signal: MineAiProactiveSignal | null | undefined,
  autonomy: MineAiAutonomyLevel,
  nowMs: number,
  lastToastAtMs: number,
): boolean {
  if (!signal || autonomy === 'observer') return false;
  const minPriority = autonomy === 'proactive_preview' ? 58 : 72;
  const minCooldownMs = autonomy === 'proactive_preview' ? 22_000 : 38_000;
  if (signal.priority < minPriority) return false;
  if (lastToastAtMs > 0 && nowMs - lastToastAtMs < minCooldownMs) return false;
  return true;
}
