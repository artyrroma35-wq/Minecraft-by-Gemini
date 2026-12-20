import assert from 'node:assert/strict';
import test from 'node:test';
import {
  claimTrialVaultRewards,
  computeMaceAttack,
  createCrafterState,
  createTrialSpawner,
  evaluateCrafterRedstoneTick,
  isEntityObservedByPlayer,
  PALE_GARDEN_ATMOSPHERE,
  recordTrialMobDefeat,
  stepCreakingState,
  strikeCreakingHeart,
  toggleCrafterSlotDisabled,
  type CreakingState,
} from './content1214';

test('Pale Garden Creaking freezes when watched and dashes when unseen', () => {
  assert.ok(PALE_GARDEN_ATMOSPHERE.fogDensityMultiplier > 1);
  assert.equal(isEntityObservedByPlayer({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -1 }, { x: 0, y: 0, z: -10 }), true);
  assert.equal(isEntityObservedByPlayer({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }, { x: 0, y: 0, z: -10 }), false);

  const base: CreakingState = {
    id: 'crk_1',
    position: { x: 0, y: 0, z: -10 },
    heartPos: { x: 6, y: 2, z: -10 },
    heartAlive: true,
    frozenByGaze: false,
    speedMultiplier: 1,
    chaseVector: { x: 0, y: 0, z: 0 },
    trailToHeart: { x: 0, y: 0, z: 0 },
  };

  const watched = stepCreakingState(base, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -1 });
  assert.equal(watched.frozenByGaze, true);
  assert.equal(watched.speedMultiplier, 0);
  assert.equal(watched.chaseVector.z, 0);
  assert.equal(watched.trailToHeart.x > 0.9, true);

  const unseen = stepCreakingState(base, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
  assert.equal(unseen.frozenByGaze, false);
  assert.ok(unseen.speedMultiplier > 1);
  assert.ok(unseen.chaseVector.z > 0.9);

  const hit1 = strikeCreakingHeart(3, 1);
  assert.equal(hit1.destroyed, false);
  assert.equal(hit1.nextHp, 2);
  const hit2 = strikeCreakingHeart(hit1.nextHp, 2);
  assert.equal(hit2.destroyed, true);
  assert.equal(hit2.dropResinClumps, 2);
});

test('Trial Chambers spawner advances waves and awards Heavy Core on high ominous roll', () => {
  let spawner = createTrialSpawner('tc_1', 'ominous', 2);
  assert.equal(spawner.phase, 'active');
  assert.equal(spawner.totalToSpawn, 10);

  spawner = recordTrialMobDefeat(spawner, 5);
  assert.equal(spawner.phase, 'active');
  spawner = recordTrialMobDefeat(spawner, 5);
  assert.equal(spawner.phase, 'reward');
  assert.equal(spawner.keyIssued, true);

  const rareLoot = claimTrialVaultRewards('ominous', 0.85);
  assert.ok(rareLoot.some((r) => r.id === 'heavy_core'));

  const commonLoot = claimTrialVaultRewards('normal', 0.25);
  assert.ok(commonLoot.some((r) => r.id === 'trial_key'));
  assert.ok(!commonLoot.some((r) => r.id === 'heavy_core'));
});

test('Mace smash scales steeply with fall distance and negates fall damage', () => {
  const normal = computeMaceAttack(6, 0.5);
  assert.equal(normal.isSmash, false);
  assert.equal(normal.negateFallDamage, false);
  assert.equal(normal.totalDamage, 6);

  const smash3 = computeMaceAttack(6, 3);
  assert.equal(smash3.isSmash, true);
  assert.equal(smash3.negateFallDamage, true);
  assert.equal(smash3.totalDamage, 18); // 6 + 3*4

  const smash10 = computeMaceAttack(6, 10, 2);
  // 6 + (12 + 10 + 2) + 2*0.5*10 = 6 + 24 + 10 = 40
  assert.equal(smash10.totalDamage, 40);
  assert.ok(smash10.shockwaveRadius >= 3.5);
});

test('Crafter crafts Mace strictly on rising redstone edge and honors disabled slot mask', () => {
  let crafter = createCrafterState();
  crafter.slots[1] = { itemId: 'heavy_core', count: 1 };
  crafter.slots[4] = { itemId: 'breeze_rod', count: 1 };

  // Disabled core slot blocks crafting
  crafter = toggleCrafterSlotDisabled(crafter, 1);
  const blocked = evaluateCrafterRedstoneTick(crafter, true);
  assert.equal(blocked.crafted, null);

  // Falling edge resets latch
  const reset = evaluateCrafterRedstoneTick(blocked.nextState, false);
  assert.equal(reset.crafted, null);

  // Re-enable slot 1 and pulse rising edge -> crafts Mace
  const enabled = toggleCrafterSlotDisabled(reset.nextState, 1);
  const crafted = evaluateCrafterRedstoneTick(enabled, true);
  assert.deepEqual(crafted.crafted, {
    recipeId: 'mace',
    outputId: 'mace',
    outputCount: 1,
  });
  assert.equal(crafted.nextState.slots[1], null);
  assert.equal(crafted.nextState.slots[4], null);

  // Holding high signal does NOT double-craft
  const held = evaluateCrafterRedstoneTick(crafted.nextState, true);
  assert.equal(held.crafted, null);
});
