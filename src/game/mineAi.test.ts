import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeMineAiPlaystyle,
  createDefaultMineAiPerception,
  createInitialMineAiMemory,
  evaluateMineAiProactiveSignals,
  MINEAI_FOUNDATION_PILLARS,
  MINEAI_MAX_MEMORY_EVENTS,
  MINEAI_SCENARIO_PRESETS,
  MINEAI_VERSION,
  parseMineAiAutonomy,
  recordMineAiMemoryEvent,
  shouldSurfaceProactiveToast,
} from './mineAi';

test('MineAI v0.1 foundation evaluates critical survival & boss signals with top priority', () => {
  assert.equal(MINEAI_VERSION, '0.1.0-foundation');
  assert.equal(MINEAI_FOUNDATION_PILLARS.length, 4);
  assert.ok(MINEAI_SCENARIO_PRESETS.length >= 5);

  const mem = createInitialMineAiMemory(1000);
  const lowHp = {
    ...createDefaultMineAiPerception(),
    mode: 'survival' as const,
    hp: 5,
    hunger: 4,
    bossActive: true,
    bossName: 'Иссушитель',
    hasPotion: false,
  };
  const signals = evaluateMineAiProactiveSignals(lowHp, mem, 2000);
  assert.ok(signals.length >= 2);
  assert.equal(signals[0].cooldownKey, 'critical_survival');
  assert.equal(signals[0].urgency, 'critical');
  assert.deepEqual(signals[0].intent, { type: 'grant_supply_kit', kit: 'emergency_survival' });
  assert.equal(signals[1].cooldownKey, 'boss_tactical_assist');
  assert.deepEqual(signals[1].intent, { type: 'open_brewing' });
});

test('MineAI respects per-signal cooldowns and autonomy anti-spam guardrails', () => {
  const baseMem = createInitialMineAiMemory(1000);
  const cooledMem = {
    ...baseMem,
    cooldownUntilMs: { critical_survival: 60_000 },
  };
  const lowHp = {
    ...createDefaultMineAiPerception(),
    mode: 'survival' as const,
    hp: 3,
  };
  const signals = evaluateMineAiProactiveSignals(lowHp, cooledMem, 10_000);
  assert.ok(!signals.some((s) => s.cooldownKey === 'critical_survival'));

  const freshSignals = evaluateMineAiProactiveSignals(lowHp, baseMem, 10_000);
  const top = freshSignals[0];
  assert.equal(shouldSurfaceProactiveToast(top, 'observer', 10_000, 0), false);
  assert.equal(shouldSurfaceProactiveToast(top, 'copilot', 10_000, 0), true);
  assert.equal(shouldSurfaceProactiveToast(top, 'copilot', 20_000, 10_000), false);
  assert.equal(shouldSurfaceProactiveToast(top, 'proactive_preview', 35_000, 10_000), true);
  assert.equal(parseMineAiAutonomy('invalid'), 'observer');
  assert.equal(parseMineAiAutonomy('copilot'), 'copilot');
});

test('MineAI detects underground mining, dungeon proximity, nightfall, and biome architecture', () => {
  const mem = createInitialMineAiMemory(1000);

  const caveState = {
    ...createDefaultMineAiPerception(),
    y: 12,
    hasTorches: false,
    nearDungeonDistance: 24,
  };
  const caveSignals = evaluateMineAiProactiveSignals(caveState, mem, 5000);
  assert.ok(caveSignals.some((s) => s.cooldownKey === 'mining_expedition'));
  assert.ok(caveSignals.some((s) => s.cooldownKey === 'dungeon_proximity'));

  const surfaceState = {
    ...createDefaultMineAiPerception(),
    y: 26,
  };
  const surfaceSignals = evaluateMineAiProactiveSignals(surfaceState, mem, 5000);
  assert.ok(!surfaceSignals.some((s) => s.cooldownKey === 'mining_expedition'));

  const archState = {
    ...createDefaultMineAiPerception(),
    mode: 'creative' as const,
    biome: 'ocean',
    blocksPlaced: 35,
  };
  const archSignals = evaluateMineAiProactiveSignals(archState, mem, 5000);
  const arch = archSignals.find((s) => s.cooldownKey === 'architect_inspiration');
  assert.ok(arch);
  assert.deepEqual(arch.intent, { type: 'build_blueprint', blueprintId: 'lighthouse' });
});

test('MineAI episodic memory ring buffer caps cleanly and profiles player archetype', () => {
  let mem = createInitialMineAiMemory(1000);
  for (let i = 0; i < 45; i++) {
    mem = recordMineAiMemoryEvent(mem, {
      timestampMs: 2000 + i * 100,
      kind: 'building',
      summary: `Build step ${i}`,
    });
  }
  assert.equal(mem.events.length, MINEAI_MAX_MEMORY_EVENTS);

  const profile = computeMineAiPlaystyle(
    { ...createDefaultMineAiPerception(), blocksPlaced: 80, mode: 'creative' },
    mem,
  );
  assert.equal(profile.dominant, 'architect');
  assert.equal(profile.dominantLabel, 'Архитектор');
  assert.equal(profile.breakdown.length, 5);
  assert.ok(profile.breakdown[0].percent >= profile.breakdown[1].percent);
});
