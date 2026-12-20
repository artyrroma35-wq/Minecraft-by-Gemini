import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addSemanticMemory,
  buildLocalCompanionPlan,
  cancelGoalPlan,
  computeLocalLexicalVector,
  createInitialCompanionState,
  MINEAI_AGI_VERSION,
  searchSemanticMemories,
  validateCompanionToolCall,
} from './mineAiCompanion';

test('MineAI v1.0 AGI validates tool calls safely and builds cancellable GoalPlans', () => {
  assert.equal(MINEAI_AGI_VERSION, '1.0.0-agi');
  const st = createInitialCompanionState();
  assert.equal(st.spawned, false);
  assert.equal(st.mode, 'idle');

  assert.equal(validateCompanionToolCall('drop_database', {}, 0), null);

  const build = validateCompanionToolCall('build_blueprint', { blueprintId: 'watchtower' }, 1);
  assert.ok(build);
  assert.equal(build.tool, 'build_blueprint');
  assert.equal(build.args.blueprintId, 'tower');

  const clampedGather = validateCompanionToolCall(
    'gather_resource',
    { resource: 'coal<script>', count: 999 },
    2,
  );
  assert.ok(clampedGather);
  assert.equal(clampedGather.args.count, 32);

  const plan = buildLocalCompanionPlan(
    'Построй башню и защити',
    [
      { tool: 'build_blueprint', args: { blueprintId: 'tower' } },
      { tool: 'combat_protect', args: { radius: 14 } },
    ],
    'Выполняю план.',
  );
  assert.equal(plan.steps.length, 2);
  assert.equal(plan.steps[0].status, 'pending');

  const cancelled = cancelGoalPlan(plan);
  assert.ok(cancelled);
  assert.ok(cancelled.steps.every((s) => s.status === 'cancelled'));
});

test('MineAI semantic memory retrieves closest matching events via cosine similarity', () => {
  let memories = addSemanticMemory([], {
    text: 'Нашли вход в медный зал испытаний рядом со спавном',
    biome: 'plains',
    coords: { x: 40, y: 12, z: -30 },
    importance: 0.9,
    timestampMs: 1000,
  });
  memories = addSemanticMemory(memories, {
    text: 'Построили каменную сторожевую башню у озера',
    biome: 'forest',
    coords: { x: -12, y: 24, z: 18 },
    importance: 0.8,
    timestampMs: 2000,
  });

  const qVec = computeLocalLexicalVector('где зал испытаний и вход');
  const hits = searchSemanticMemories(memories, qVec, 'local_lexical', 2);
  assert.ok(hits.length >= 1);
  assert.match(hits[0].entry.text, /зал испытаний/i);
  assert.ok(hits[0].score > 0.25);

  // Source mismatch must never mix lexical vectors with embedding vectors
  const mismatched = searchSemanticMemories(memories, qVec, 'gemini_embedding_2', 2);
  assert.equal(mismatched.length, 0);
});
