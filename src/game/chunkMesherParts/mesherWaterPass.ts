import type { ChunkMeshExtraContext } from '../chunkMesherCore';
import {
  BFLAG_FULL_OPAQUE_CUBE,
  BLOCK_EMISSION_LUT,
  BLOCK_FLAGS_LUT,
  BLOCK_OPAQUE_LUT,
  BlockId,
  getItemDef,
  TILE,
} from '../blocks';
import { computeVoxelVertexTintInto } from '../graphicsMath';
import {
  applyBlockLightTintInto,
  applyColoredBlockLightTintInto,
  type ChunkLightGrid,
  type ChunkLightNeighborMeta,
  computeChunkBlockLight,
  computeChunkBlockLightFromNeighbors,
  computeSmoothCornerLight,
  LIGHT_GRID_SLICE,
  LIGHT_GRID_W,
  LIGHT_HALO,
  shouldFlipQuadDiagonal,
} from '../lighting';
import {
  AO_CURVE,
  CORNER_UV_SIGNS,
  FACE_TILE_LUT,
  FACES,
  isFoliageTintedBlock,
  TILE_U0,
  TILE_U1,
  TILE_USPAN,
  TILE_V0,
  TILE_V1,
  TILE_VSPAN,
  TINT_RGB,
  vertexAOIndex,
} from '../mesher/mesherConstants';
import { emitSpecialBlockGeometry } from '../mesher/specialBlocks';
import { TypedMeshBuilder } from '../perfOptimizer';
import { type FacingDir } from '../redstone';
import { CHUNK_HEIGHT, CHUNK_SIZE, VoxelWorld } from '../world';
import { buildChunkMeshBuffersInRust } from '../../services/rustLiveMesher';
import {
  AO_SCRATCH,
  CUTOUT_BUILDER,
  GREEDY_AO,
  GREEDY_EMISSIVE,
  GREEDY_FOLIAGE,
  GREEDY_LIGHT,
  GREEDY_MASK,
  GREEDY_SKY,
  GREEDY_TILE,
  MESH_NEIGHBORS,
  OPAQUE_BUILDER,
  PADDED_BLOCKS,
  PADDED_H,
  PADDED_OPAQUE,
  PADDED_SLICE,
  PADDED_TOTAL,
  PADDED_W,
  WATER_BUILDER,
  emitSingleFace,
  fillPaddedHalo,
  toSerializableBuffers
} from './mesherScratch';

export function runFlatWaterGreedyPass(
  startX: number,
  startZ: number,
  centerBlocks: Uint8Array,
  lightGrid: ChunkLightGrid,
  isNether: boolean,
  flatWaterMinY: number,
  flatWaterMaxY: number,
  sliceLo: number,
  sliceHi: number,
  water: TypedMeshBuilder,
  extra?: ChunkMeshExtraContext,
): void {
  const chunkSize = CHUNK_SIZE;
  const chunkHeight = CHUNK_HEIGHT;
  const lightHalo = LIGHT_HALO;
  const lightGridW = LIGHT_GRID_W;
  const lightGridSlice = LIGHT_GRID_SLICE;
  const padBlocks = PADDED_BLOCKS;
  const padOpaque = PADDED_OPAQUE;
  const greedyMask = GREEDY_MASK;
  const greedyLight = GREEDY_LIGHT;
  const greedySky = GREEDY_SKY;
  const tintRgb = TINT_RGB;
  const waterId = BlockId.Water;
  const skyLevels = lightGrid.skyLevels;
  const blockLevels = lightGrid.levels;
  const lightR = lightGrid.lightR;
  const lightG = lightGrid.lightG;
  const lightB = lightGrid.lightB;
  const hasBlockLight = lightGrid.hasBlockLight;
  const topSkyValue = isNether ? 5 : 15;

  const MAX_WATER_MERGE = 4;
  const waterTile = TILE.WATER & 255;
  const wu0 = TILE_U0[waterTile];
  const wv0 = TILE_V0[waterTile];
  const wu1 = TILE_U1[waterTile];
  const wv1 = TILE_V1[waterTile];
  const wuSpan = TILE_USPAN[waterTile];
  const wvSpan = TILE_VSPAN[waterTile];
  const topShade = FACES[0].shade;

  for (let y = flatWaterMinY; y <= flatWaterMaxY; y++) {
    const yBit = y < 32 ? sliceLo & (1 << y) : sliceHi & (1 << (y - 32));
    if (yBit === 0) continue;

    let anyWaterInSlice = false;
    const yOffset = y << 8;
    const pAboveY = (y + 2) * PADDED_SLICE;
    const lAboveY = y + 1 < chunkHeight ? (y + 1) * lightGridSlice : -1;

    for (let lz = 0; lz < chunkSize; lz++) {
      const zOffset = yOffset | (lz << 4);
      const rowOff = lz << 4;
      const pRow = pAboveY + (lz + 1) * PADDED_W + 1;
      const lRow = lAboveY >= 0 ? lAboveY + (lz + lightHalo) * lightGridW + lightHalo : -1;
      for (let lx = 0; lx < chunkSize; lx++) {
        if (centerBlocks[zOffset | lx] !== waterId) continue;
        const above = padBlocks[pRow + lx];
        if (above === waterId || padOpaque[pRow + lx] === 1) continue;
        if (extra?.getFluidHeight) {
          const lh = extra.getFluidHeight(startX + lx, y, startZ + lz);
          if (Math.abs(lh - 0.88) >= 0.005) continue;
        }
        const faceLight = lRow >= 0 && hasBlockLight ? blockLevels[lRow + lx] : 0;
        const faceSky = lRow >= 0 ? skyLevels[lRow + lx] : topSkyValue;
        const cell = rowOff + lx;
        greedyMask[cell] = ((faceLight & 0xf) << 5) | ((faceSky & 0xf) << 1) | 1;
        greedyLight[cell] = faceLight;
        greedySky[cell] = faceSky;
        anyWaterInSlice = true;
      }
    }

    if (!anyWaterInSlice) continue;

    const py = y + 0.88;
    for (let lz = 0; lz < chunkSize; lz++) {
      const vRow = lz << 4;
      for (let lx = 0; lx < chunkSize; ) {
        const cell = vRow + lx;
        const key = greedyMask[cell];
        if (key === 0) {
          lx++;
          continue;
        }

        let w = 1;
        while (w < MAX_WATER_MERGE && lx + w < chunkSize && greedyMask[cell + w] === key) {
          w++;
        }

        let h = 1;
        outerWaterH: while (h < MAX_WATER_MERGE && lz + h < chunkSize) {
          const nextRow = ((lz + h) << 4) + lx;
          for (let k = 0; k < w; k++) {
            if (greedyMask[nextRow + k] !== key) {
              break outerWaterH;
            }
          }
          h++;
        }

        for (let dz = 0; dz < h; dz++) {
          const clearRow = ((lz + dz) << 4) + lx;
          for (let dx = 0; dx < w; dx++) {
            greedyMask[clearRow + dx] = 0;
          }
        }

        const faceLight = greedyLight[cell];
        const faceSky = greedySky[cell];
        const baseX = startX + lx;
        const baseZ = startZ + lz;

        computeVoxelVertexTintInto(
          tintRgb,
          topShade,
          1.0,
          true,
          false,
          baseX,
          baseZ,
          false,
          false,
          faceSky,
          isNether,
        );
        if (faceLight > 0 && lAboveY >= 0) {
          const wlIdx = lAboveY + (lz + lightHalo) * lightGridW + (lx + lightHalo);
          applyColoredBlockLightTintInto(tintRgb, lightR[wlIdx], lightG[wlIdx], lightB[wlIdx]);
        }
        const cr = tintRgb[0];
        const cg = tintRgb[1];
        const cb = tintRgb[2];

        water.ensureVertices(4);
        const baseVertex = water.vertexCount;
        water.pushVertex(baseX, py, baseZ + h, 0, 1, 0, wu0, wv0, wu0, wv0, wuSpan, wvSpan, cr, cg, cb, 0);
        water.pushVertex(baseX + w, py, baseZ + h, 0, 1, 0, wu1, wv0, wu0, wv0, wuSpan, wvSpan, cr, cg, cb, 0);
        water.pushVertex(baseX + w, py, baseZ, 0, 1, 0, wu1, wv1, wu0, wv0, wuSpan, wvSpan, cr, cg, cb, 0);
        water.pushVertex(baseX, py, baseZ, 0, 1, 0, wu0, wv1, wu0, wv0, wuSpan, wvSpan, cr, cg, cb, 0);
        water.pushQuadIndices(baseVertex, false);

        lx += w;
      }
    }
  }
}

