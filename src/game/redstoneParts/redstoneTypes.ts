import { BlockId, isBlockSolid } from '../blocks';
import { packBlockKey, unpackBlockKey, type UnpackedCoord } from '../perfOptimizer';

export type FacingDir = 'up' | 'down' | 'north' | 'south' | 'east' | 'west';

export const FACING_VECTORS: Record<FacingDir, { dx: number; dy: number; dz: number }> = {
  up: { dx: 0, dy: 1, dz: 0 },
  down: { dx: 0, dy: -1, dz: 0 },
  north: { dx: 0, dy: 0, dz: -1 },
  south: { dx: 0, dy: 0, dz: 1 },
  east: { dx: 1, dy: 0, dz: 0 },
  west: { dx: -1, dy: 0, dz: 0 },
};

export const MAX_PISTON_PUSH = 12;
export const MAX_REDSTONE_POWER = 15;

export interface RedstoneWorldAdapter {
  getBlock(x: number, y: number, z: number): BlockId;
  setBlock(x: number, y: number, z: number, id: BlockId): boolean;
}

export interface RedstoneEvalResult {
  changedBlocks: Array<{ x: number; y: number; z: number; id: BlockId }>;
  ignitedTnt: Array<{ x: number; y: number; z: number }>;
  pistonEvents: Array<{ x: number; y: number; z: number; extended: boolean; sticky: boolean }>;
  noteEvents?: Array<{ x: number; y: number; z: number; pitch: number; instrument: 'harp' | 'bass' | 'bell' | 'snare' }>;
  dispensedEvents?: Array<{ x: number; y: number; z: number; facing: FacingDir }>;
  doorToggled: boolean;
  lampToggled: boolean;
}

export const NEIGHBORS_6: ReadonlyArray<readonly [number, number, number]> = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];

export const HORIZONTAL_4: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

export function redstoneKey(x: number, y: number, z: number): string {
  return `${x},${y},${z}`;
}

export function parseRedstoneKey(key: string): [number, number, number] {
  const parts = key.split(',');
  return [Number(parts[0]), Number(parts[1]), Number(parts[2])];
}

/**
 * Computes piston push facing so a newly placed piston faces TOWARD the player (classic Minecraft UX).
 */
export function facingFromLook(lookX: number, lookY: number, lookZ: number): FacingDir {
  if (lookY < -0.68) return 'up';
  if (lookY > 0.68) return 'down';
  if (Math.abs(lookX) > Math.abs(lookZ)) {
    return lookX > 0 ? 'west' : 'east';
  }
  return lookZ > 0 ? 'north' : 'south';
}

export function isRedstoneSource(id: BlockId): boolean {
  return (
    id === BlockId.LeverOn ||
    id === BlockId.StoneButtonPressed ||
    id === BlockId.PressurePlatePressed ||
    id === BlockId.RedstoneTorch
  );
}

export function isRedstoneDust(id: BlockId): boolean {
  return id === BlockId.RedstoneDust;
}

export function isPistonBlock(id: BlockId): boolean {
  return id === BlockId.Piston || id === BlockId.StickyPiston;
}

export function isRedstoneActuator(id: BlockId): boolean {
  return (
    id === BlockId.RedstoneLampOff ||
    id === BlockId.RedstoneLampOn ||
    id === BlockId.DoorClosed ||
    id === BlockId.DoorOpen ||
    id === BlockId.TNT ||
    id === BlockId.Piston ||
    id === BlockId.StickyPiston ||
    id === BlockId.PoweredRail ||
    id === BlockId.NoteBlock ||
    id === BlockId.Dispenser
  );
}

export function isRedstoneConnectable(id: BlockId): boolean {
  return (
    id === BlockId.RedstoneDust ||
    id === BlockId.RedstoneTorch ||
    id === BlockId.RedstoneRepeater ||
    id === BlockId.RedstoneObserver ||
    id === BlockId.SculkSensor ||
    id === BlockId.LeverOff ||
    id === BlockId.LeverOn ||
    id === BlockId.StoneButton ||
    id === BlockId.StoneButtonPressed ||
    id === BlockId.PressurePlate ||
    id === BlockId.PressurePlatePressed ||
    isRedstoneActuator(id)
  );
}

export function isPushableByPiston(id: BlockId): boolean {
  if (id === BlockId.Air) return false;
  switch (id) {
    case BlockId.Bedrock:
    case BlockId.Obsidian:
    case BlockId.Chest:
    case BlockId.Furnace:
    case BlockId.Anvil:
    case BlockId.Beacon:
    case BlockId.EnchantingTable:
    case BlockId.NetherPortal:
    case BlockId.PistonHead:
    case BlockId.Water:
    case BlockId.Lava:
      return false;
    default:
      return true;
  }
}

export function isPistonHeadReplaceable(id: BlockId): boolean {
  return (
    id === BlockId.Air ||
    id === BlockId.Water ||
    id === BlockId.Lava ||
    id === BlockId.TallGrass ||
    id === BlockId.FlowerRed ||
    id === BlockId.FlowerYellow
  );
}

/**
 * Full Redstone signal propagation & mechanical actuator solver:
 * - 0..15 BFS signal propagation across RedstoneDust (including 1-block vertical step-up/step-down)
 * - Power sources: Lever (ON), Stone Button (1.2s pulse), Pressure Plate (entity-activated), Redstone Torch
 * - Actuators: Redstone Lamps, Automatic Doors, TNT ignition, Pistons & Sticky Pistons (push/pull up to 12 blocks!)
 */
