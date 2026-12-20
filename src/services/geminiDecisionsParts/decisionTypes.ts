/**
 * Shared Gemini Decisions API (`gemini-decision-2`) request/response contracts,
 * question builders, runtime validators, and calibrated gameplay action mappers.
 *
 * Pure TypeScript (no DOM or Node APIs) so both Express (`server.ts`) and
 * React / Rust WebGL2 UI can import it directly and test it with `node:test`.
 */

import type { BlueprintId } from '../../game/builderTools';

export const GEMINI_DECISION_MODEL = 'gemini-decision-2' as const;

export type DecisionMode =
  | 'scene_critic'
  | 'world_director'
  | 'combat_tactics'
  | 'world_architect'
  | 'seed_triage'
  | 'chat_moderation';

export interface RustWorldTelemetry {
  seed: string;
  creative: boolean;
  pos: { x: number; y: number; z: number };
  health: number;
  hunger: number;
  blocksMined: number;
  blocksPlaced: number;
  renderedChunks: number;
  mobCount: number;
  timeOfDay: number;
  selectedBlock: string;
  biome?: string;
  dimension?: string;
  weather?: string;
  mobsDefeated?: number;
  xpLevel?: number;
  armorDefense?: number;
  dayCount?: number;
  shaderMode?: string;
  colorGrade?: string;
  difficulty?: string;
}

export interface DecisionEvaluateRequest {
  mode: DecisionMode;
  telemetry?: Partial<RustWorldTelemetry>;
  screenshotDataUrl?: string | null;
  textInput?: string;
  imageResolution?: 'low' | 'medium';
}

export interface ValidatedDecisionEvaluateRequest {
  mode: DecisionMode;
  telemetry: RustWorldTelemetry;
  image?: {
    mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
    base64Data: string;
    resolution: 'low' | 'medium';
  };
  textInput: string;
}

export type DecisionInputBlock =
  | { type: 'text'; text: string }
  | {
      type: 'image';
      data: string;
      mime_type: 'image/jpeg' | 'image/png' | 'image/webp';
      resolution: 'low' | 'medium';
    };

export type DecisionQuestionSpec =
  | {
      type: 'noul';
      instructions: string;
      criteria?: {
        true_description?: string;
        false_description?: string;
      };
    }
  | {
      type: 'choice';
      instructions: string;
      criteria: Record<string, string>;
    }
  | {
      type: 'score';
      instructions: string;
      criteria: string[];
    };

export interface BuiltDecisionSpec {
  model: typeof GEMINI_DECISION_MODEL;
  input: DecisionInputBlock[];
  questions: Record<string, DecisionQuestionSpec>;
  questionLabels: Record<string, string>;
  optionLabels: Record<string, Record<string, string>>;
  scoreLabels: Record<string, string[]>;
}

export type NormalizedDecisionAnswer =
  | {
      key: string;
      label: string;
      type: 'noul';
      noul: number;
      verdict: boolean;
      confidence: number;
    }
  | {
      key: string;
      label: string;
      type: 'choice';
      choice: string;
      choiceLabel: string;
      confidence: number;
      probabilities: Array<{ id: string; label: string; probability: number }>;
    }
  | {
      key: string;
      label: string;
      type: 'score';
      score: number;
      maxScore: number;
      normalized: number;
      confidence: number;
      topLevelIndex: number;
      topLevelLabel: string;
      topLevelProbability: number;
    };

export type DecisionMobKind = 'sheep' | 'villager' | 'zombie' | 'iron_golem' | 'wolf' | 'skeleton';

export interface DirectorActionRecommendation {
  actionId: string;
  label: string;
  summary: string;
  confidence: number;
  weatherCode?: 0 | 1 | 2;
  timeOfDay?: number;
  spawnMobCode?: number;
  spawnMobKind?: DecisionMobKind;
  spawnCount?: number;
  blueprintId?: BlueprintId;
  shaderMode?: 'off' | 'standard' | 'vibrant' | 'neo';
  colorGrade?: 'neo' | 'golden' | 'nordic' | 'retro';
  grantSupplyKit?: 'emergency_survival' | 'knight' | 'builder';
  healPlayer?: boolean;
  triggerRaid?: boolean;
}

export interface DecisionEvaluateResponse {
  model: string;
  mode: DecisionMode;
  elapsedMs: number;
  totalOutputTokens: number;
  answers: NormalizedDecisionAnswer[];
  directorAction?: DirectorActionRecommendation;
}

export interface DecisionHistoryEntry {
  id: string;
  timestamp: number;
  mode: DecisionMode;
  source: 'manual' | 'auto' | 'hotkey' | 'chat';
  elapsedMs: number;
  headline: string;
  confidence: number;
  appliedMessage?: string;
  response: DecisionEvaluateResponse;
}

export const VALID_MODES = new Set<DecisionMode>([
  'scene_critic',
  'world_director',
  'combat_tactics',
  'world_architect',
  'seed_triage',
  'chat_moderation',
]);
export const ALLOWED_IMAGE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);
export const MAX_IMAGE_BASE64_CHARS = 750_000;
export const MAX_TEXT_INPUT_CHARS = 600;

export function clampNumber(value: unknown, fallback: number, min: number, max: number): number {
  const num = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return Math.max(min, Math.min(max, num));
}

export function sanitizeShortText(value: unknown, fallback: string, maxLen: number): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.replace(/[\r\n\t]+/g, ' ').trim();
  return trimmed ? trimmed.slice(0, maxLen) : fallback;
}

export function sanitizeTelemetry(raw?: Partial<RustWorldTelemetry>): RustWorldTelemetry {
  const pos = raw?.pos;
  return {
    seed: sanitizeShortText(raw?.seed, '42', 48),
    creative: Boolean(raw?.creative),
    pos: {
      x: Math.round(clampNumber(pos?.x, 0, -100_000, 100_000) * 10) / 10,
      y: Math.round(clampNumber(pos?.y, 64, -64, 512) * 10) / 10,
      z: Math.round(clampNumber(pos?.z, 0, -100_000, 100_000) * 10) / 10,
    },
    health: Math.round(clampNumber(raw?.health, 20, 0, 20)),
    hunger: Math.round(clampNumber(raw?.hunger, 20, 0, 20)),
    blocksMined: Math.round(clampNumber(raw?.blocksMined, 0, 0, 1_000_000)),
    blocksPlaced: Math.round(clampNumber(raw?.blocksPlaced, 0, 0, 1_000_000)),
    renderedChunks: Math.round(clampNumber(raw?.renderedChunks, 25, 0, 4096)),
    mobCount: Math.round(clampNumber(raw?.mobCount, 0, 0, 500)),
    timeOfDay: Math.round(clampNumber(raw?.timeOfDay, 0.25, 0, 1) * 1000) / 1000,
    selectedBlock: sanitizeShortText(raw?.selectedBlock, 'Трава', 48),
    biome: raw?.biome ? sanitizeShortText(raw.biome, 'Равнина', 48) : undefined,
    dimension: raw?.dimension ? sanitizeShortText(raw.dimension, 'overworld', 24) : undefined,
    weather: raw?.weather ? sanitizeShortText(raw.weather, 'clear', 24) : undefined,
    mobsDefeated:
      typeof raw?.mobsDefeated === 'number'
        ? Math.round(clampNumber(raw.mobsDefeated, 0, 0, 100_000))
        : undefined,
    xpLevel:
      typeof raw?.xpLevel === 'number'
        ? Math.round(clampNumber(raw.xpLevel, 0, 0, 1000))
        : undefined,
    armorDefense:
      typeof raw?.armorDefense === 'number'
        ? Math.round(clampNumber(raw.armorDefense, 0, 0, 20))
        : undefined,
    dayCount:
      typeof raw?.dayCount === 'number'
        ? Math.round(clampNumber(raw.dayCount, 1, 1, 100_000))
        : undefined,
    shaderMode: raw?.shaderMode ? sanitizeShortText(raw.shaderMode, 'standard', 24) : undefined,
    colorGrade: raw?.colorGrade ? sanitizeShortText(raw.colorGrade, 'neo', 24) : undefined,
    difficulty: raw?.difficulty ? sanitizeShortText(raw.difficulty, 'normal', 24) : undefined,
  };
}

export function parseDecisionEvaluateBody(
  body: unknown,
): { ok: true; value: ValidatedDecisionEvaluateRequest } | { ok: false; error: string } {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }
  const raw = body as Record<string, unknown>;
  const mode = raw.mode;
  if (typeof mode !== 'string' || !VALID_MODES.has(mode as DecisionMode)) {
    return {
      ok: false,
      error:
        'Invalid mode. Expected one of: scene_critic, world_director, combat_tactics, world_architect, seed_triage, chat_moderation.',
    };
  }

  const telemetry = sanitizeTelemetry(
    raw.telemetry && typeof raw.telemetry === 'object'
      ? (raw.telemetry as Partial<RustWorldTelemetry>)
      : undefined,
  );
  const textInput = sanitizeShortText(raw.textInput, '', MAX_TEXT_INPUT_CHARS);

  if ((mode === 'seed_triage' || mode === 'chat_moderation') && textInput.length === 0) {
    return { ok: false, error: `Mode "${mode}" requires non-empty textInput.` };
  }

  const defaultRes: 'low' | 'medium' =
    mode === 'scene_critic' || mode === 'world_architect' ? 'medium' : 'low';
  const requestedResolution: 'low' | 'medium' =
    raw.imageResolution === 'medium' ? 'medium' : raw.imageResolution === 'low' ? 'low' : defaultRes;

  let image: ValidatedDecisionEvaluateRequest['image'];
  if (typeof raw.screenshotDataUrl === 'string' && raw.screenshotDataUrl.trim().length > 0) {
    const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(
      raw.screenshotDataUrl.trim(),
    );
    if (!match) {
      return {
        ok: false,
        error: 'screenshotDataUrl must be a valid base64 data URL (image/jpeg, image/png, or image/webp).',
      };
    }
    const mimeType = match[1] as 'image/jpeg' | 'image/png' | 'image/webp';
    const base64Data = match[2];
    if (!ALLOWED_IMAGE_MIME.has(mimeType) || base64Data.length > MAX_IMAGE_BASE64_CHARS) {
      return { ok: false, error: 'Screenshot exceeds allowed size (~550 KB) or unsupported image MIME type.' };
    }
    image = { mimeType, base64Data, resolution: requestedResolution };
  }

  return {
    ok: true,
    value: {
      mode: mode as DecisionMode,
      telemetry,
      image,
      textInput,
    },
  };
}

export const DIRECTOR_ACTIONS: Record<string, Omit<DirectorActionRecommendation, 'confidence'>> = {
  spawn_friendly_herd: {
    actionId: 'spawn_friendly_herd',
    label: 'Призвать мирное стадо овец',
    summary: 'Оживляет поляну 2 овцами и проясняет погоду.',
    weatherCode: 0,
    spawnMobCode: 0,
    spawnMobKind: 'sheep',
    spawnCount: 2,
  },
  spawn_villager_trader: {
    actionId: 'spawn_villager_trader',
    label: 'Привести жителя-торговца',
    summary: 'Рядом с игроком появляется житель для торговли и оживления лагеря.',
    spawnMobCode: 2,
    spawnMobKind: 'villager',
    spawnCount: 1,
  },
  spawn_iron_golem_guard: {
    actionId: 'spawn_iron_golem_guard',
    label: 'Призвать Железного голема',
    summary: 'Тяжёлый союзный страж встаёт на защиту вашей позиции.',
    spawnMobKind: 'iron_golem',
    spawnCount: 1,
  },
  sunset_atmosphere: {
    actionId: 'sunset_atmosphere',
    label: 'Включить кинематографичный закат',
    summary: 'Переводит солнце на золотой закат, ставит ясную погоду и тёплый LUT.',
    weatherCode: 0,
    timeOfDay: 0.72,
    colorGrade: 'golden',
  },
  rain_storm: {
    actionId: 'rain_storm',
    label: 'Запустить атмосферный ливень',
    summary: 'Включает дождь и северную палитру для контрастного выживания.',
    weatherCode: 1,
    colorGrade: 'nordic',
  },
  hostile_night_patrol: {
    actionId: 'hostile_night_patrol',
    label: 'Выслать ночной патруль',
    summary: 'Проверяет боеготовность игрока отрядом зомби и скелета.',
    spawnMobCode: 4,
    spawnMobKind: 'zombie',
    spawnCount: 2,
  },
  golden_morning: {
    actionId: 'golden_morning',
    label: 'Ясный рассвет для стройки',
    summary: 'Снимает осадки, переводит время на рассвет и включает чистый Neo-свет.',
    weatherCode: 0,
    timeOfDay: 0.14,
    colorGrade: 'neo',
  },
  build_waystation_tower: {
    actionId: 'build_waystation_tower',
    label: 'Возвести аванпост-башню',
    summary: 'Строит укреплённую сторожевую башню с факелами прямо перед игроком.',
    blueprintId: 'tower',
  },
  trigger_pillager_raid: {
    actionId: 'trigger_pillager_raid',
    label: 'Запустить рейд разбойников',
    summary: 'Активирует боевое испытание: 3 волны разбойников вокруг текущей точки.',
    triggerRaid: true,
  },
};

export const COMBAT_ACTIONS: Record<string, Omit<DirectorActionRecommendation, 'confidence'>> = {
  summon_golem_ally: {
    actionId: 'summon_golem_ally',
    label: 'Призвать Железного голема-защитника',
    summary: 'Немедленно ставит союзного Железного голема между вами и угрозой.',
    spawnMobKind: 'iron_golem',
    spawnCount: 1,
  },
  summon_wolf_pack: {
    actionId: 'summon_wolf_pack',
    label: 'Призвать стаю боевых волков',
    summary: '2 союзных волка прикрывают фланги в ближнем бою.',
    spawnMobKind: 'wolf',
    spawnCount: 2,
  },
  emergency_supply_drop: {
    actionId: 'emergency_supply_drop',
    label: 'Экстренный сброс и лечение',
    summary: 'Восстанавливает здоровье/сытость и выдаёт экстренный боевой паёк.',
    grantSupplyKit: 'emergency_survival',
    healPlayer: true,
  },
  fortify_watchtower: {
    actionId: 'fortify_watchtower',
    label: 'Возвести боевую башню-укрытие',
    summary: 'Мгновенно возводит каменную башню с лестницей и факелами перед вами.',
    blueprintId: 'tower',
  },
  clear_storm_dawn: {
    actionId: 'clear_storm_dawn',
    label: 'Разогнать ночь и бурю',
    summary: 'Сбрасывает бурю и переводит мир на рассвет, ослабляя ночных мобов.',
    weatherCode: 0,
    timeOfDay: 0.12,
  },
  launch_counter_raid: {
    actionId: 'launch_counter_raid',
    label: 'Вызвать рейд и выдать снаряжение рыцаря',
    summary: 'Снаряжает игрока и запускает волну разбойников для хардкорного боя.',
    grantSupplyKit: 'knight',
    triggerRaid: true,
  },
};

export const SCENE_BUILD_BLUEPRINT_MAP: Record<
  string,
  { blueprintId: BlueprintId; label: string; summary: string }
> = {
  watchtower: {
    blueprintId: 'tower',
    label: 'Построить сторожевую башню',
    summary: 'Возводит рекомендованную Decision 2 каменную башню 3×8 с факелами прямо перед вами.',
  },
  bridge: {
    blueprintId: 'bridge',
    label: 'Построить дубовый мост',
    summary: 'Возводит освещённый 9-блочный мост в направлении взгляда.',
  },
  village_cottage: {
    blueprintId: 'house',
    label: 'Построить дом исследователя',
    summary: 'Возводит уютный дом 5×5 с верстаком, печью и фонарём.',
  },
  fortress: {
    blueprintId: 'castle',
    label: 'Построить каменную крепость',
    summary: 'Возводит крепость 9×9 с 4 угловыми башнями и двором.',
  },
  dock_lighthouse: {
    blueprintId: 'lighthouse',
    label: 'Построить морской маяк',
    summary: 'Возводит 12-блочный полосатый маяк со светокамнем и куполом.',
  },
  garden_farm: {
    blueprintId: 'farm',
    label: 'Построить орошаемую ферму',
    summary: 'Возводит огороженную грядку пшеницы 5×5 с водой и факелами.',
  },
};

export const ARCHITECT_BLUEPRINT_META: Record<BlueprintId, { label: string; summary: string }> = {
  house: { label: 'Дом исследователя', summary: 'Уютный дом 5×5 с верстаком, печью и фонарём.' },
  tower: { label: 'Сторожевая башня', summary: 'Каменная башня 3×8 с лестницей и бойницами.' },
  bridge: { label: 'Дубовый мост', summary: 'Освещённый мост длиной 9 блоков с перилами.' },
  portal: { label: 'Обсидиановый портал в Незер', summary: 'Активный портал 4×5 для перехода в Нижний мир.' },
  farm: { label: 'Ферма пшеницы', summary: 'Орошаемая грядка 5×5 с забором и факелами.' },
  castle: { label: 'Замок-крепость', summary: 'Каменная крепость 9×9 с 4 башнями и бойницами.' },
  lighthouse: { label: 'Морской маяк', summary: 'Высокий полосатый маяк со стеклянным фонарём.' },
  mansion: { label: 'Двухэтажный особняк', summary: 'Просторный особняк с библиотекой и панорамными окнами.' },
  pagoda: { label: 'Трёхъярусная Нео-Пагода', summary: 'Пагода с изогнутыми карнизами, золотым шпилем и фонарями.' },
  observatory: { label: 'Обсерватория Neo', summary: 'Каменный купол со стеклянным телескопом и маяком.' },
};

