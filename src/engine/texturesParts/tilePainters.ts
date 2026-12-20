import type { TilePainter } from './texPaintHelpers';
import { TILE_PAINTERS_PART_1 } from './tilePainters1';
import { TILE_PAINTERS_PART_2 } from './tilePainters2';
import { TILE_PAINTERS_PART_3 } from './tilePainters3';

export const TILE_PAINTERS: Record<number, TilePainter> = {};

Object.assign(
  TILE_PAINTERS,
  TILE_PAINTERS_PART_1,
  TILE_PAINTERS_PART_2,
  TILE_PAINTERS_PART_3,
);
