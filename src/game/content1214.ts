/**
 * Minecraft 1.21.4+ Content Core (v5.0.0)
 *
 * Pure, deterministic TypeScript gameplay rules (zero DOM / Three.js dependencies):
 * 1. Pale Garden biome mood & Creaking Heart ↔ Creaking freeze-when-observed AI
 * 2. Trial Chambers copper spawner wave machine & Vault loot (including Heavy Core)
 * 3. Mace smash attack damage curve, fall-damage negation & wind shockwave radius
 * 4. Crafter (Автокрафтер) 3×3 grid, 9-bit disabled-slot mask & rising-edge redstone craft
 */

export const CONTENT_1214_VERSION = '1.21.4-v5.0' as const;

// ---------------------------------------------------------------------------
// 1. Pale Garden & Creaking (Бледный сад и Скрипун)
// ---------------------------------------------------------------------------

export interface PaleGardenAtmosphere {
  fogColorHex: string;
  fogDensityMultiplier: number;
  ambientTintHex: string;
  lightReductionFactor: number;
  particleColorHex: string;
}

export const PALE_GARDEN_ATMOSPHERE: Readonly<PaleGardenAtmosphere> = {
  fogColorHex: '#7d8388',
  fogDensityMultiplier: 1.85,
  ambientTintHex: '#aeb5bc',
  lightReductionFactor: 0.72,
  particleColorHex: '#f59e0b',
};

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface CreakingState {
  id: string;
  position: Vec3;
  heartPos: Vec3;
  heartAlive: boolean;
  frozenByGaze: boolean;
  speedMultiplier: number;
  chaseVector: Vec3;
  trailToHeart: Vec3;
}

/**
 * Returns true if the player's look cone observes the Creaking entity within range.
 * Mirrors Minecraft 1.21.4's freeze-when-watched mechanic.
 */
export function isEntityObservedByPlayer(
  playerPos: Vec3,
  playerForward: Vec3,
  entityPos: Vec3,
  maxRange = 28,
  cosHalfFov = Math.cos((55 * Math.PI) / 180),
): boolean {
  const dx = entityPos.x - playerPos.x;
  const dy = entityPos.y - playerPos.y;
  const dz = entityPos.z - playerPos.z;
  const distSq = dx * dx + dy * dy + dz * dz;
  if (distSq > maxRange * maxRange || distSq < 1e-6) return false;

  const invDist = 1 / Math.sqrt(distSq);
  const fLen = Math.hypot(playerForward.x, playerForward.y, playerForward.z);
  if (fLen < 1e-6) return false;

  const dot =
    (dx * invDist * playerForward.x +
      dy * invDist * playerForward.y +
      dz * invDist * playerForward.z) /
    fLen;
  return dot >= cosHalfFov;
}

/**
 * Advances a Creaking's logical gaze-lock state and returns a normalized trail vector
 * pointing toward its bound Creaking Heart when struck.
 */
export function stepCreakingState(
  state: CreakingState,
  playerPos: Vec3,
  playerForward: Vec3,
): CreakingState {
  if (!state.heartAlive) {
    return {
      ...state,
      frozenByGaze: false,
      speedMultiplier: 0,
      chaseVector: { x: 0, y: 0, z: 0 },
      trailToHeart: { x: 0, y: 0, z: 0 },
    };
  }

  const frozen = isEntityObservedByPlayer(playerPos, playerForward, state.position);
  const tx = playerPos.x - state.position.x;
  const tz = playerPos.z - state.position.z;
  const tLen = Math.hypot(tx, tz) || 1;

  const hx = state.heartPos.x - state.position.x;
  const hy = state.heartPos.y - state.position.y;
  const hz = state.heartPos.z - state.position.z;
  const hLen = Math.hypot(hx, hy, hz) || 1;

  return {
    ...state,
    frozenByGaze: frozen,
    speedMultiplier: frozen ? 0 : 1.35,
    chaseVector: frozen ? { x: 0, y: 0, z: 0 } : { x: tx / tLen, y: 0, z: tz / tLen },
    trailToHeart: { x: hx / hLen, y: hy / hLen, z: hz / hLen },
  };
}

/**
 * Striking a Creaking only damages its bound Creaking Heart; returns true when shattered.
 */
export function strikeCreakingHeart(heartHp: number, damage = 1): {
  nextHp: number;
  destroyed: boolean;
  dropResinClumps: number;
} {
  const nextHp = Math.max(0, heartHp - Math.max(1, damage));
  const destroyed = nextHp <= 0;
  return {
    nextHp,
    destroyed,
    dropResinClumps: destroyed ? 2 : 1,
  };
}

// ---------------------------------------------------------------------------
// 2. Trial Chambers (Залы испытаний, Вихрь, Хранилище)
// ---------------------------------------------------------------------------

export type TrialSpawnerMode = 'normal' | 'ominous';
export type TrialSpawnerPhase = 'idle' | 'active' | 'reward' | 'cooldown';

export interface TrialSpawnerState {
  id: string;
  mode: TrialSpawnerMode;
  phase: TrialSpawnerPhase;
  playerCount: number;
  totalToSpawn: number;
  spawnedCount: number;
  defeatedCount: number;
  cooldownSec: number;
  keyIssued: boolean;
}

export interface TrialRewardItem {
  id: 'trial_key' | 'ominous_trial_key' | 'wind_charge' | 'heavy_core' | 'breeze_rod' | 'emerald';
  label: string;
  count: number;
}

export function createTrialSpawner(id: string, mode: TrialSpawnerMode, playerCount = 1): TrialSpawnerState {
  const clampedPlayers = Math.max(1, Math.min(8, Math.floor(playerCount)));
  const baseMobs = mode === 'ominous' ? 8 : 6;
  const totalToSpawn = baseMobs + (clampedPlayers - 1) * 2;
  return {
    id,
    mode,
    phase: 'active',
    playerCount: clampedPlayers,
    totalToSpawn,
    spawnedCount: Math.min(2 + clampedPlayers, totalToSpawn),
    defeatedCount: 0,
    cooldownSec: 0,
    keyIssued: false,
  };
}

export function recordTrialMobDefeat(state: TrialSpawnerState, defeated = 1): TrialSpawnerState {
  if (state.phase !== 'active') return state;
  const nextDefeated = Math.min(state.totalToSpawn, state.defeatedCount + Math.max(1, defeated));
  const nextSpawned = Math.min(
    state.totalToSpawn,
    Math.max(state.spawnedCount, nextDefeated + 2),
  );
  if (nextDefeated >= state.totalToSpawn) {
    return {
      ...state,
      defeatedCount: nextDefeated,
      spawnedCount: state.totalToSpawn,
      phase: 'reward',
      keyIssued: true,
    };
  }
  return {
    ...state,
    defeatedCount: nextDefeated,
    spawnedCount: nextSpawned,
  };
}

export function claimTrialVaultRewards(
  mode: TrialSpawnerMode,
  rngRoll: number, // deterministic 0..1
): TrialRewardItem[] {
  const roll = Math.max(0, Math.min(0.9999, rngRoll));
  const rewards: TrialRewardItem[] = [
    { id: 'emerald', label: 'Изумруд', count: mode === 'ominous' ? 6 : 3 },
    { id: 'wind_charge', label: 'Заряд ветра', count: mode === 'ominous' ? 8 : 4 },
    { id: 'breeze_rod', label: 'Стержень вихря', count: mode === 'ominous' ? 2 : 1 },
  ];
  if (mode === 'ominous' && roll >= 0.65) {
    rewards.push({ id: 'heavy_core', label: 'Тяжёлое ядро', count: 1 });
  } else if (mode === 'normal' && roll >= 0.92) {
    rewards.push({ id: 'heavy_core', label: 'Тяжёлое ядро', count: 1 });
  } else {
    rewards.push({
      id: mode === 'ominous' ? 'ominous_trial_key' : 'trial_key',
      label: mode === 'ominous' ? 'Зловещий ключ испытаний' : 'Ключ испытаний',
      count: 1,
    });
  }
  return rewards;
}

// ---------------------------------------------------------------------------
// 3. Mace Smash Attack (Булава)
// ---------------------------------------------------------------------------

export interface MaceAttackResult {
  totalDamage: number;
  bonusDamage: number;
  isSmash: boolean;
  negateFallDamage: boolean;
  shockwaveRadius: number;
  knockbackImpulse: number;
}

/**
 * Computes Minecraft 1.21+ Mace damage scaling from fall distance.
 * First 3 blocks: +4/block, next 5 blocks: +2/block, beyond 8 blocks: +1/block.
 */
export function computeMaceAttack(
  baseDamage: number,
  fallDistance: number,
  densityLevel = 0,
): MaceAttackResult {
  const fall = Math.max(0, fallDistance);
  const isSmash = fall >= 1.5;
  if (!isSmash) {
    return {
      totalDamage: Math.max(1, baseDamage),
      bonusDamage: 0,
      isSmash: false,
      negateFallDamage: false,
      shockwaveRadius: 0,
      knockbackImpulse: 0.45,
    };
  }

  let bonus = 0;
  if (fall <= 3) {
    bonus = fall * 4;
  } else if (fall <= 8) {
    bonus = 12 + (fall - 3) * 2;
  } else {
    bonus = 22 + (fall - 8);
  }
  bonus += Math.max(0, densityLevel) * 0.5 * fall;

  return {
    totalDamage: Math.round((baseDamage + bonus) * 10) / 10,
    bonusDamage: Math.round(bonus * 10) / 10,
    isSmash: true,
    negateFallDamage: true,
    shockwaveRadius: Math.min(5.5, 2.5 + fall * 0.15),
    knockbackImpulse: Math.min(1.8, 0.75 + fall * 0.08),
  };
}

// ---------------------------------------------------------------------------
// 4. Crafter (Автокрафтер)
// ---------------------------------------------------------------------------

export interface CrafterSlot {
  itemId: string;
  count: number;
}

export interface CrafterState {
  slots: Array<CrafterSlot | null>; // length 9
  disabledMask: number; // 9-bit mask (bit i = 1 means slot i is disabled)
  poweredPrev: boolean;
}

export interface CrafterRecipe {
  id: string;
  pattern: ReadonlyArray<string | null>; // length 9
  outputId: string;
  outputCount: number;
}

export const CRAFTER_BUILT_IN_RECIPES: ReadonlyArray<CrafterRecipe> = [
  {
    id: 'mace',
    pattern: [null, 'heavy_core', null, null, 'breeze_rod', null, null, null, null],
    outputId: 'mace',
    outputCount: 1,
  },
  {
    id: 'wind_charge',
    pattern: [null, null, null, null, 'breeze_rod', null, null, null, null],
    outputId: 'wind_charge',
    outputCount: 4,
  },
  {
    id: 'resin_block',
    pattern: [
      'resin_clump', 'resin_clump', 'resin_clump',
      'resin_clump', 'resin_clump', 'resin_clump',
      'resin_clump', 'resin_clump', 'resin_clump',
    ],
    outputId: 'resin_block',
    outputCount: 1,
  },
];

export function createCrafterState(): CrafterState {
  return {
    slots: Array.from({ length: 9 }, () => null),
    disabledMask: 0,
    poweredPrev: false,
  };
}

export function toggleCrafterSlotDisabled(state: CrafterState, slotIndex: number): CrafterState {
  if (slotIndex < 0 || slotIndex >= 9) return state;
  const bit = 1 << slotIndex;
  return {
    ...state,
    disabledMask: state.disabledMask ^ bit,
  };
}

export function evaluateCrafterRedstoneTick(
  state: CrafterState,
  poweredNow: boolean,
  recipes: ReadonlyArray<CrafterRecipe> = CRAFTER_BUILT_IN_RECIPES,
): {
  nextState: CrafterState;
  crafted: { outputId: string; outputCount: number; recipeId: string } | null;
} {
  const risingEdge = poweredNow && !state.poweredPrev;
  if (!risingEdge) {
    return {
      nextState: { ...state, poweredPrev: poweredNow },
      crafted: null,
    };
  }

  for (const recipe of recipes) {
    let matched = true;
    for (let i = 0; i < 9; i++) {
      const want = recipe.pattern[i];
      const slot = state.slots[i];
      const isDisabled = (state.disabledMask & (1 << i)) !== 0;
      if (want === null) {
        if (slot !== null && slot.count > 0) {
          matched = false;
          break;
        }
      } else if (isDisabled || !slot || slot.itemId !== want || slot.count < 1) {
        matched = false;
        break;
      }
    }
    if (matched) {
      const nextSlots = state.slots.map((s, i) => {
        if (!recipe.pattern[i] || !s) return s;
        const left = s.count - 1;
        return left > 0 ? { ...s, count: left } : null;
      });
      return {
        nextState: {
          ...state,
          slots: nextSlots,
          poweredPrev: poweredNow,
        },
        crafted: {
          recipeId: recipe.id,
          outputId: recipe.outputId,
          outputCount: recipe.outputCount,
        },
      };
    }
  }

  return {
    nextState: { ...state, poweredPrev: poweredNow },
    crafted: null,
  };
}
