import type { BlueprintId } from '../../game/builderTools';
import { ALLOWED_IMAGE_MIME, ARCHITECT_BLUEPRINT_META, type BuiltDecisionSpec, COMBAT_ACTIONS, DIRECTOR_ACTIONS, type DecisionEvaluateRequest, type DecisionEvaluateResponse, type DecisionHistoryEntry, type DecisionInputBlock, type DecisionMobKind, type DecisionMode, type DecisionQuestionSpec, type DirectorActionRecommendation, GEMINI_DECISION_MODEL, MAX_IMAGE_BASE64_CHARS, MAX_TEXT_INPUT_CHARS, type NormalizedDecisionAnswer, type RustWorldTelemetry, SCENE_BUILD_BLUEPRINT_MAP, VALID_MODES, type ValidatedDecisionEvaluateRequest, clampNumber, parseDecisionEvaluateBody, sanitizeShortText, sanitizeTelemetry } from './decisionTypes.ts';
import { buildDecisionSpec, ARCHITECT_LIGHTING_PRESETS } from './decisionSpec.ts';

export function normalizeDecisionResponse(
  mode: DecisionMode,
  rawAnswers: Record<string, Record<string, any>>,
  spec: BuiltDecisionSpec,
  elapsedMs: number,
  totalOutputTokens: number,
): DecisionEvaluateResponse {
  const answers: NormalizedDecisionAnswer[] = [];
  let directorAction: DirectorActionRecommendation | undefined;

  for (const [key, qSpec] of Object.entries(spec.questions)) {
    const raw = rawAnswers[key];
    if (!raw) continue;
    const label = spec.questionLabels[key] ?? key;

    if (qSpec.type === 'noul' && typeof raw.noul === 'number') {
      const noul = Math.max(0, Math.min(1, raw.noul));
      const confidence =
        typeof raw.confidence === 'number'
          ? Math.max(0, Math.min(1, raw.confidence))
          : Math.max(noul, 1 - noul);
      answers.push({
        key,
        label,
        type: 'noul',
        noul,
        verdict: noul >= 0.5,
        confidence,
      });
    } else if (qSpec.type === 'choice' && typeof raw.choice === 'string') {
      const optMap = spec.optionLabels[key] ?? {};
      const probs = Object.entries(raw.probabilities ?? {})
        .map(([id, probability]) => ({
          id,
          label: optMap[id] ?? id,
          probability: typeof probability === 'number' ? Math.max(0, Math.min(1, probability)) : 0,
        }))
        .sort((a, b) => b.probability - a.probability);
      const confidence =
        typeof raw.confidence === 'number'
          ? Math.max(0, Math.min(1, raw.confidence))
          : probs[0]?.probability ?? 0;

      answers.push({
        key,
        label,
        type: 'choice',
        choice: raw.choice,
        choiceLabel: optMap[raw.choice] ?? raw.choice,
        confidence,
        probabilities: probs,
      });

      if (mode === 'world_director' && key === 'director_event') {
        const mapped = DIRECTOR_ACTIONS[raw.choice];
        if (mapped) {
          directorAction = { ...mapped, confidence };
        }
      } else if (mode === 'combat_tactics' && key === 'tactical_order') {
        const mapped = COMBAT_ACTIONS[raw.choice];
        if (mapped) {
          directorAction = { ...mapped, confidence };
        }
      } else if (mode === 'scene_critic' && key === 'recommended_build') {
        const mapped = SCENE_BUILD_BLUEPRINT_MAP[raw.choice];
        if (mapped) {
          directorAction = {
            actionId: `scene_build_${mapped.blueprintId}`,
            label: mapped.label,
            summary: mapped.summary,
            blueprintId: mapped.blueprintId,
            confidence,
          };
        }
      } else if (mode === 'world_architect' && key === 'recommended_blueprint') {
        const bpId = raw.choice as BlueprintId;
        const meta = ARCHITECT_BLUEPRINT_META[bpId];
        if (meta) {
          directorAction = {
            actionId: `architect_${bpId}`,
            label: `Построить: ${meta.label}`,
            summary: meta.summary,
            blueprintId: bpId,
            confidence,
          };
        }
      }
    } else if (qSpec.type === 'score' && typeof raw.score === 'number') {
      const maxScore = Math.max(1, qSpec.criteria.length - 1);
      const score = Math.max(0, Math.min(maxScore, raw.score));
      const normalized = score / maxScore;
      const probEntries = Object.entries(raw.probabilities ?? {}).sort(
        ([, a], [, b]) => (typeof b === 'number' ? b : 0) - (typeof a === 'number' ? a : 0),
      );
      const topIdx = Number(probEntries[0]?.[0] ?? Math.round(score));
      const topProb = typeof probEntries[0]?.[1] === 'number' ? probEntries[0][1] : 0;
      const localizedLevels = spec.scoreLabels[key] ?? [];
      const topLevelLabel =
        localizedLevels[topIdx] ??
        raw.legend?.[String(topIdx)] ??
        qSpec.criteria[topIdx] ??
        `Уровень ${topIdx}`;

      answers.push({
        key,
        label,
        type: 'score',
        score,
        maxScore,
        normalized,
        confidence: typeof raw.confidence === 'number' ? Math.max(0, Math.min(1, raw.confidence)) : topProb,
        topLevelIndex: topIdx,
        topLevelLabel,
        topLevelProbability: topProb,
      });
    }
  }

  // Enrich world_architect action with recommended lighting preset if both answers came back
  if (mode === 'world_architect' && directorAction) {
    const lightAns = answers.find((a) => a.key === 'recommended_lighting');
    if (lightAns && lightAns.type === 'choice') {
      const preset = ARCHITECT_LIGHTING_PRESETS[lightAns.choice];
      if (preset) {
        directorAction = {
          ...directorAction,
          timeOfDay: preset.timeOfDay,
          colorGrade: preset.colorGrade,
          shaderMode: preset.shaderMode,
          summary: `${directorAction.summary} Свет: ${preset.label}.`,
        };
      }
    }
  }

  return {
    model: spec.model,
    mode,
    elapsedMs: Math.round(elapsedMs),
    totalOutputTokens,
    answers,
    directorAction,
  };
}

/**
 * Shared browser-side client call to the server-side Decision 2 route.
 * Never fabricates fallback responses; throws clean Russian error messages on failure.
 */
export async function evaluateGeminiDecision(
  payload: DecisionEvaluateRequest,
  signal?: AbortSignal,
): Promise<DecisionEvaluateResponse> {
  const res = await fetch('/api/decisions/evaluate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });
  const data = (await res.json().catch(() => ({}))) as DecisionEvaluateResponse & {
    error?: string;
    code?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || `Ошибка Gemini Decisions API (HTTP ${res.status})`);
  }
  return data;
}
