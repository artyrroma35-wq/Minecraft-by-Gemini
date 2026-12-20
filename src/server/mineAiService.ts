/**
 * MineAI v1.0 AGI — Server-Side Gemini API Gateway
 *
 * Uses @google/genai exclusively on the server (`process.env.GEMINI_API_KEY`):
 * - `POST /api/mineai/plan`: Interactions API (`gemini-helium`) with typed function-calling tools
 * - `POST /api/mineai/embed`: Embeddings (`gemini-embedding-2`) for semantic episodic memory
 * - `WS /ws/mineai-live`: Bidirectional 16kHz -> 24kHz PCM voice bridge (`gemini-4-live`, `apiVersion: 'v1beta'`)
 *
 * Errors (missing key, quota, network) are always propagated honestly to the caller —
 * never masked with simulated or hardcoded LLM outputs.
 */

import { GoogleGenAI, Modality, type LiveServerMessage } from '@google/genai';
import type { WebSocket } from 'ws';
import {
  MINEAI_MAX_PLAN_STEPS,
  validateCompanionToolCall,
  type MineAiGoalPlan,
  type MineAiPlanStep,
} from '../game/mineAiCompanion.ts';

export class MineAiApiError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.name = 'MineAiApiError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

let cachedKey = '';
let cachedAi: GoogleGenAI | null = null;
let cachedLiveAi: GoogleGenAI | null = null;

function requireApiKey(): string {
  const key = process.env.GEMINI_API_KEY?.trim() ?? '';
  if (!key) {
    throw new MineAiApiError(
      503,
      'GEMINI_API_KEY_MISSING',
      'GEMINI_API_KEY не задан на сервере. Укажите ключ в Secrets, чтобы использовать облачный интеллект и голос MineAI.',
    );
  }
  return key;
}

function getAiClient(): GoogleGenAI {
  const key = requireApiKey();
  if (!cachedAi || cachedKey !== key) {
    cachedKey = key;
    cachedAi = new GoogleGenAI({
      apiKey: key,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    cachedLiveAi = new GoogleGenAI({
      apiKey: key,
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedAi;
}

function getLiveAiClient(): GoogleGenAI {
  getAiClient();
  return cachedLiveAi!;
}

const COMPANION_TOOLS = [
  {
    type: 'function' as const,
    name: 'move_companion',
    description: 'Set the 3D companion behavior mode (idle, follow, gather, build, combat, explore).',
    parameters: {
      type: 'object',
      properties: {
        mode: { type: 'string', description: 'One of idle, follow, gather, build, combat, explore' },
      },
      required: ['mode'],
    },
  },
  {
    type: 'function' as const,
    name: 'build_blueprint',
    description: 'Build an architectural 3D structure near the player.',
    parameters: {
      type: 'object',
      properties: {
        blueprintId: {
          type: 'string',
          description: 'house, tower, bridge, portal, farm, castle, lighthouse, mansion, pagoda, or observatory',
        },
      },
      required: ['blueprintId'],
    },
  },
  {
    type: 'function' as const,
    name: 'gather_resource',
    description: 'Send the companion to gather a Minecraft resource.',
    parameters: {
      type: 'object',
      properties: {
        resource: { type: 'string', description: 'Resource name like coal, wood, iron, stone' },
        count: { type: 'integer', description: 'Desired quantity 1..32' },
      },
      required: ['resource', 'count'],
    },
  },
  {
    type: 'function' as const,
    name: 'combat_protect',
    description: 'Guard the player and intercept nearby hostile mobs.',
    parameters: {
      type: 'object',
      properties: {
        radius: { type: 'number', description: 'Protection radius in blocks (4..24)' },
      },
      required: ['radius'],
    },
  },
  {
    type: 'function' as const,
    name: 'set_weather',
    description: 'Change world weather.',
    parameters: {
      type: 'object',
      properties: {
        weather: { type: 'string', description: 'clear, rain, or snow' },
      },
      required: ['weather'],
    },
  },
  {
    type: 'function' as const,
    name: 'set_time',
    description: 'Change world time preset.',
    parameters: {
      type: 'object',
      properties: {
        preset: { type: 'string', description: 'dawn, day, sunset, or night' },
      },
      required: ['preset'],
    },
  },
  {
    type: 'function' as const,
    name: 'locate_dungeon',
    description: 'Locate the nearest Underground Crypt / Trial Chamber.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function' as const,
    name: 'spawn_ally',
    description: 'Summon an allied mob to help the player.',
    parameters: {
      type: 'object',
      properties: {
        mob: { type: 'string', description: 'iron_golem, wolf, or villager' },
      },
      required: ['mob'],
    },
  },
  {
    type: 'function' as const,
    name: 'remember_event',
    description: 'Save a concise fact into semantic episodic memory.',
    parameters: {
      type: 'object',
      properties: {
        note: { type: 'string', description: 'Short factual note to remember' },
      },
      required: ['note'],
    },
  },
];

export interface MineAiPlanRequestBody {
  prompt: string;
  context?: {
    biome?: string;
    dimension?: string;
    hp?: number;
    maxHp?: number;
    hunger?: number;
    x?: number;
    y?: number;
    z?: number;
    weather?: string;
    timeOfDay?: number;
    mode?: string;
  };
  memories?: string[];
}

export function parseMineAiPlanBody(raw: unknown): MineAiPlanRequestBody {
  if (!raw || typeof raw !== 'object') {
    throw new MineAiApiError(400, 'INVALID_BODY', 'Ожидается JSON-объект запроса.');
  }
  const obj = raw as Record<string, unknown>;
  const prompt = typeof obj.prompt === 'string' ? obj.prompt.trim().slice(0, 600) : '';
  if (!prompt) {
    throw new MineAiApiError(400, 'EMPTY_PROMPT', 'Введите задачу или вопрос для MineAI.');
  }
  const ctxRaw = obj.context && typeof obj.context === 'object' ? (obj.context as Record<string, unknown>) : {};
  const memories = Array.isArray(obj.memories)
    ? obj.memories.filter((m): m is string => typeof m === 'string').map((m) => m.slice(0, 180)).slice(0, 8)
    : [];
  return {
    prompt,
    context: {
      biome: typeof ctxRaw.biome === 'string' ? ctxRaw.biome.slice(0, 32) : undefined,
      dimension: typeof ctxRaw.dimension === 'string' ? ctxRaw.dimension.slice(0, 16) : undefined,
      hp: typeof ctxRaw.hp === 'number' && Number.isFinite(ctxRaw.hp) ? ctxRaw.hp : undefined,
      maxHp: typeof ctxRaw.maxHp === 'number' && Number.isFinite(ctxRaw.maxHp) ? ctxRaw.maxHp : undefined,
      hunger: typeof ctxRaw.hunger === 'number' && Number.isFinite(ctxRaw.hunger) ? ctxRaw.hunger : undefined,
      x: typeof ctxRaw.x === 'number' && Number.isFinite(ctxRaw.x) ? Math.round(ctxRaw.x) : undefined,
      y: typeof ctxRaw.y === 'number' && Number.isFinite(ctxRaw.y) ? Math.round(ctxRaw.y) : undefined,
      z: typeof ctxRaw.z === 'number' && Number.isFinite(ctxRaw.z) ? Math.round(ctxRaw.z) : undefined,
      weather: typeof ctxRaw.weather === 'string' ? ctxRaw.weather.slice(0, 16) : undefined,
      timeOfDay: typeof ctxRaw.timeOfDay === 'number' && Number.isFinite(ctxRaw.timeOfDay) ? ctxRaw.timeOfDay : undefined,
      mode: typeof ctxRaw.mode === 'string' ? ctxRaw.mode.slice(0, 16) : undefined,
    },
    memories,
  };
}

function mapSdkError(err: unknown): MineAiApiError {
  if (err instanceof MineAiApiError) return err;
  const status =
    err && typeof err === 'object' && 'status' in err && typeof (err as { status?: unknown }).status === 'number'
      ? (err as { status: number }).status
      : 502;
  const msg = err instanceof Error ? err.message : String(err);
  return new MineAiApiError(status >= 400 && status < 600 ? status : 502, 'GEMINI_API_ERROR', msg.slice(0, 300));
}

export async function executeMineAiPlan(req: MineAiPlanRequestBody): Promise<MineAiGoalPlan> {
  const ai = getAiClient();
  const ctxLines = [
    req.context?.dimension ? `Измерение: ${req.context.dimension}` : '',
    req.context?.biome ? `Биом: ${req.context.biome}` : '',
    req.context?.x !== undefined ? `Позиция: ${req.context.x}, ${req.context.y ?? 0}, ${req.context.z ?? 0}` : '',
    req.context?.hp !== undefined ? `HP: ${req.context.hp}/${req.context.maxHp ?? 20}, Голод: ${req.context.hunger ?? 20}` : '',
    req.context?.weather ? `Погода: ${req.context.weather}` : '',
    req.context?.mode ? `Режим: ${req.context.mode}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const memText =
    req.memories && req.memories.length > 0
      ? `\nРелевантная память:\n- ${req.memories.join('\n- ')}`
      : '';

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'Ты — MineAI v1.0, умный 3D-напарник и режиссёр мира в Minecraft. Отвечай кратко и по-русски. Если игрок просит действие в мире (строить, добывать, защищать, менять погоду/время, искать склеп, призвать союзника, запомнить событие), обязательно вызывай соответствующие инструменты (до 4 шагов).',
      input: `Контекст мира: ${ctxLines || 'обычный мир'}${memText}\nЗапрос игрока: ${req.prompt}`,
      tools: COMPANION_TOOLS,
      generation_config: { thinking_level: 'low' },
      store: false,
    });

    const steps: MineAiPlanStep[] = [];
    const thoughts: string[] = [];
    for (const step of interaction.steps ?? []) {
      if (step.type === 'function_call' && steps.length < MINEAI_MAX_PLAN_STEPS) {
        const validated = validateCompanionToolCall(step.name, step.arguments, steps.length);
        if (validated) steps.push(validated);
      } else if (step.type === 'thought' && Array.isArray(step.summary)) {
        const text = step.summary
          .filter((c) => c.type === 'text')
          .map((c) => c.text)
          .join('')
          .trim();
        if (text) thoughts.push(text.slice(0, 220));
      }
    }

    const replyText =
      interaction.output_text?.trim() ||
      (steps.length > 0
        ? `План сформирован (${steps.length} шагов). Приступаю к выполнению.`
        : 'Готов к следующей задаче.');

    return {
      id: `plan_${Date.now().toString(36)}`,
      goal: req.prompt.slice(0, 160),
      source: 'gemini_helium',
      createdAtMs: Date.now(),
      steps,
      thoughts,
      replyText: replyText.slice(0, 500),
    };
  } catch (err) {
    throw mapSdkError(err);
  }
}

export async function executeMineAiEmbed(textRaw: unknown): Promise<{ vector: number[]; model: string }> {
  const text = typeof textRaw === 'string' ? textRaw.trim().slice(0, 500) : '';
  if (!text) {
    throw new MineAiApiError(400, 'EMPTY_TEXT', 'Укажите текст для векторизации памяти.');
  }
  const ai = getAiClient();
  try {
    const res = await ai.models.embedContent({
      model: 'gemini-embedding-2',
      contents: text,
    });
    const values = res.embeddings?.[0]?.values;
    if (!values || values.length === 0) {
      throw new MineAiApiError(502, 'EMPTY_EMBEDDING', 'Сервис эмбеддингов вернул пустой вектор.');
    }
    return { vector: values, model: 'gemini-embedding-2' };
  } catch (err) {
    throw mapSdkError(err);
  }
}

export async function attachMineAiLiveBridge(clientWs: WebSocket): Promise<void> {
  let liveAi: GoogleGenAI;
  try {
    liveAi = getLiveAiClient();
  } catch (err) {
    const mapped = mapSdkError(err);
    clientWs.send(JSON.stringify({ type: 'error', code: mapped.code, message: mapped.message }));
    clientWs.close(1011, mapped.code);
    return;
  }

  let closed = false;
  try {
    const session = await liveAi.live.connect({
      model: 'gemini-4-live',
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Zephyr' } },
        },
        systemInstruction:
          'Ты — MineAI, живой голосовой 3D-напарник в Minecraft. Говори кратко, тепло и по-русски. Помогай игроку с выживанием, строительством, Бледным садом, Залами испытаний и боссами.',
      },
      callbacks: {
        onmessage: (message: LiveServerMessage) => {
          if (closed || clientWs.readyState !== 1) return;
          for (const part of message.serverContent?.modelTurn?.parts ?? []) {
            if (part.inlineData?.data) {
              clientWs.send(JSON.stringify({ type: 'audio', data: part.inlineData.data }));
            }
            if (part.text) {
              clientWs.send(JSON.stringify({ type: 'transcript', text: part.text }));
            }
          }
          if (message.serverContent?.interrupted) {
            clientWs.send(JSON.stringify({ type: 'interrupted' }));
          }
        },
        onerror: (err: unknown) => {
          if (closed || clientWs.readyState !== 1) return;
          const mapped = mapSdkError(err);
          clientWs.send(JSON.stringify({ type: 'error', code: mapped.code, message: mapped.message }));
        },
        onclose: () => {
          closed = true;
          if (clientWs.readyState === 1) clientWs.close();
        },
      },
    });

    if (clientWs.readyState === 1) {
      clientWs.send(JSON.stringify({ type: 'ready', model: 'gemini-4-live', sampleRateOut: 24000 }));
    }

    clientWs.on('message', (raw) => {
      if (closed) return;
      try {
        const msg = JSON.parse(String(raw)) as { type?: string; data?: string; text?: string };
        if (msg.type === 'audio' && typeof msg.data === 'string' && msg.data.length > 0 && msg.data.length < 256_000) {
          session.sendRealtimeInput({
            audio: { data: msg.data, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (msg.type === 'text' && typeof msg.text === 'string' && msg.text.trim()) {
          session.sendRealtimeInput({ text: msg.text.trim().slice(0, 400) });
        }
      } catch {
        // Ignore malformed client audio frame
      }
    });

    clientWs.on('close', () => {
      closed = true;
      try {
        session.close();
      } catch {
        // Already closed
      }
    });
  } catch (err) {
    const mapped = mapSdkError(err);
    if (clientWs.readyState === 1) {
      clientWs.send(JSON.stringify({ type: 'error', code: mapped.code, message: mapped.message }));
      clientWs.close(1011, mapped.code);
    }
  }
}
