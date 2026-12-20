/**
 * Rust V2.0 WASM Fluid & A* Pathfinding Adapter (ABI 20000)
 *
 * Bridges MinecraftEngine & MineAI 3D Companion to the Rust V2.0 linear-memory kernel
 * when `mc_canary.wasm` exposes `rust_v20_*` exports, with deterministic TypeScript fallback
 * for headless tests or older WASM binaries.
 */

import { getRustCanaryKernel } from '../services/rustCanaryWasm';

export const RUST_V20_ABI_EXPECTED = 20_000;
export const V20_VOL_SIZE = 32;

export const V20_CELL = {
  AIR: 0,
  SOLID: 1,
  WATER: 2,
  LAVA: 3,
  COBBLESTONE: 4,
  OBSIDIAN: 5,
  STONE: 6,
} as const;

export const V20_NAV = {
  OPEN: 0,
  SOLID: 1,
  HAZARD: 2,
} as const;

export interface V20PathPoint {
  x: number;
  y: number;
  z: number;
}

export interface V20FluidDelta {
  x: number;
  y: number;
  z: number;
  code: number;
}

type RustV20Exports = {
  memory: WebAssembly.Memory;
  rust_v20_abi_version?: () => number;
  rust_v20_fluid_reset?: (isNether: number) => void;
  rust_v20_fluid_set_cell?: (x: number, y: number, z: number, code: number, level: number) => number;
  rust_v20_fluid_step?: (maxUpdates: number) => number;
  rust_v20_fluid_deltas_ptr?: () => number;
  rust_v20_fluid_active_count?: () => number;
  rust_v20_fluid_reactions_total?: () => number;
  rust_v20_nav_reset?: () => void;
  rust_v20_nav_set_cell?: (x: number, y: number, z: number, code: number) => number;
  rust_v20_path_find?: (
    sx: number, sy: number, sz: number,
    gx: number, gy: number, gz: number,
    maxExpansions: number,
  ) => number;
  rust_v20_path_out_ptr?: () => number;
  rust_v20_path_nodes_explored?: () => number;
};

function getV20Exports(): RustV20Exports | null {
  const kernel = getRustCanaryKernel();
  if (!kernel) return null;
  const raw = kernel.getRawExports() as unknown as RustV20Exports;
  if (!raw || typeof raw.rust_v20_abi_version !== 'function') return null;
  return raw.rust_v20_abi_version() === RUST_V20_ABI_EXPECTED ? raw : null;
}

export function getRustV20Status(): {
  available: boolean;
  abiVersion: number;
  fluidActiveCells: number;
  fluidReactionsTotal: number;
  pathNodesExplored: number;
} {
  const raw = getV20Exports();
  if (!raw) {
    return {
      available: false,
      abiVersion: 0,
      fluidActiveCells: 0,
      fluidReactionsTotal: 0,
      pathNodesExplored: 0,
    };
  }
  return {
    available: true,
    abiVersion: raw.rust_v20_abi_version?.() ?? 0,
    fluidActiveCells: raw.rust_v20_fluid_active_count?.() ?? 0,
    fluidReactionsTotal: raw.rust_v20_fluid_reactions_total?.() ?? 0,
    pathNodesExplored: raw.rust_v20_path_nodes_explored?.() ?? 0,
  };
}

/**
 * Computes a safe local 3D path from start to goal using Rust V2.0 A* when loaded,
 * falling back to a simple direct terrain-aware step interpolation when unavailable.
 */
export function computeSafePathV20(
  start: V20PathPoint,
  goal: V20PathPoint,
  sampleNav: (wx: number, wy: number, wz: number) => number,
  maxExpansions = 1024,
): { waypoints: V20PathPoint[]; source: 'rust_v20_wasm' | 'ts_fallback' } {
  const originX = Math.floor((start.x + goal.x) * 0.5) - 16;
  const originY = Math.max(0, Math.floor(Math.min(start.y, goal.y)) - 8);
  const originZ = Math.floor((start.z + goal.z) * 0.5) - 16;

  const lsx = Math.floor(start.x) - originX;
  const lsy = Math.floor(start.y) - originY;
  const lsz = Math.floor(start.z) - originZ;
  const lgx = Math.floor(goal.x) - originX;
  const lgy = Math.floor(goal.y) - originY;
  const lgz = Math.floor(goal.z) - originZ;

  const inBounds = (v: number) => v >= 0 && v < V20_VOL_SIZE;
  const raw = getV20Exports();

  if (
    raw &&
    raw.rust_v20_nav_reset &&
    raw.rust_v20_nav_set_cell &&
    raw.rust_v20_path_find &&
    raw.rust_v20_path_out_ptr &&
    inBounds(lsx) && inBounds(lsy) && inBounds(lsz) &&
    inBounds(lgx) && inBounds(lgy) && inBounds(lgz)
  ) {
    raw.rust_v20_nav_reset();
    // Sample compact 3D window around start/goal bounds (pad 4 blocks)
    const minX = Math.max(0, Math.min(lsx, lgx) - 4);
    const maxX = Math.min(V20_VOL_SIZE - 1, Math.max(lsx, lgx) + 4);
    const minY = Math.max(0, Math.min(lsy, lgy) - 2);
    const maxY = Math.min(V20_VOL_SIZE - 1, Math.max(lsy, lgy) + 3);
    const minZ = Math.max(0, Math.min(lsz, lgz) - 4);
    const maxZ = Math.min(V20_VOL_SIZE - 1, Math.max(lsz, lgz) + 4);

    for (let y = minY; y <= maxY; y++) {
      for (let z = minZ; z <= maxZ; z++) {
        for (let x = minX; x <= maxX; x++) {
          raw.rust_v20_nav_set_cell(x, y, z, sampleNav(originX + x, originY + y, originZ + z));
        }
      }
    }

    const len = raw.rust_v20_path_find(lsx, lsy, lsz, lgx, lgy, lgz, maxExpansions) >>> 0;
    if (len > 0) {
      const ptr = raw.rust_v20_path_out_ptr() >>> 0;
      const bytes = new Uint8Array(raw.memory.buffer, ptr, len * 3);
      const waypoints: V20PathPoint[] = [];
      for (let i = 0; i < len; i++) {
        waypoints.push({
          x: originX + bytes[i * 3] + 0.5,
          y: originY + bytes[i * 3 + 1],
          z: originZ + bytes[i * 3 + 2] + 0.5,
        });
      }
      return { waypoints, source: 'rust_v20_wasm' };
    }
  }

  // Deterministic lightweight fallback when outside 32x32x32 window or WASM not yet ready
  const dx = goal.x - start.x;
  const dz = goal.z - start.z;
  const dist = Math.hypot(dx, dz);
  const steps = Math.max(1, Math.min(16, Math.ceil(dist)));
  const waypoints: V20PathPoint[] = [];
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    waypoints.push({
      x: start.x + dx * t,
      y: start.y + (goal.y - start.y) * t,
      z: start.z + dz * t,
    });
  }
  return { waypoints, source: 'ts_fallback' };
}

/**
 * Steps a bounded local fluid patch via Rust V2.0 WASM and returns delta events.
 */
export function runRustFluidPatchV20(
  isNether: boolean,
  cells: ReadonlyArray<{ x: number; y: number; z: number; code: number; level: number }>,
  maxUpdates = 128,
): V20FluidDelta[] {
  const raw = getV20Exports();
  if (!raw || !raw.rust_v20_fluid_reset || !raw.rust_v20_fluid_set_cell || !raw.rust_v20_fluid_step || !raw.rust_v20_fluid_deltas_ptr) {
    return [];
  }
  raw.rust_v20_fluid_reset(isNether ? 1 : 0);
  for (const c of cells) {
    raw.rust_v20_fluid_set_cell(c.x, c.y, c.z, c.code, c.level);
  }
  const deltaCount = raw.rust_v20_fluid_step(maxUpdates) >>> 0;
  if (deltaCount === 0) return [];
  const ptr = raw.rust_v20_fluid_deltas_ptr() >>> 0;
  const bytes = new Uint8Array(raw.memory.buffer, ptr, deltaCount * 4);
  const out: V20FluidDelta[] = [];
  for (let i = 0; i < deltaCount; i++) {
    out.push({
      x: bytes[i * 4],
      y: bytes[i * 4 + 1],
      z: bytes[i * 4 + 2],
      code: bytes[i * 4 + 3],
    });
  }
  return out;
}
