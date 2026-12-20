import type { SerializableGeometryBuffers } from '../chunkMesherCore';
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

export const PADDED_W = CHUNK_SIZE + 2; // 18
export const PADDED_SLICE = PADDED_W * PADDED_W; // 324
export const PADDED_H = CHUNK_HEIGHT + 2; // 66
export const PADDED_TOTAL = PADDED_H * PADDED_SLICE; // 21384
export const PADDED_BLOCKS = new Uint8Array(PADDED_TOTAL);
export const PADDED_OPAQUE = new Uint8Array(PADDED_TOTAL);
let lastPaddedDirtyEnd = PADDED_TOTAL;

export function fillPaddedHalo(neighbors: Array<Uint8Array | undefined>, haloMaxY: number): void {
  const chunkSize = CHUNK_SIZE;
  const chunkHeight = CHUNK_HEIGHT;
  const opaqueLut = BLOCK_OPAQUE_LUT;
  const padBlocks = PADDED_BLOCKS;
  const padOpaque = PADDED_OPAQUE;

  const clampedMaxY = haloMaxY >= chunkHeight ? chunkHeight - 1 : haloMaxY < 0 ? 0 : haloMaxY;
  const activeEnd = (clampedMaxY + 2) * PADDED_SLICE;
  const clearEnd = activeEnd > lastPaddedDirtyEnd ? activeEnd : lastPaddedDirtyEnd;
  // Slice 0 (y = -1) is permanently zero; clear from slice 1 through clearEnd
  padBlocks.fill(0, PADDED_SLICE, clearEnd);
  padOpaque.fill(0, PADDED_SLICE, clearEnd);
  lastPaddedDirtyEnd = activeEnd;

  const center = neighbors[4];
  const nNorth = neighbors[1]; // dz = -1, dx = 0  -> writes pz = 0, reads nz = 15
  const nSouth = neighbors[7]; // dz = +1, dx = 0  -> writes pz = 17, reads nz = 0
  const nWest = neighbors[3]; // dz = 0,  dx = -1 -> writes px = 0, reads nx = 15
  const nEast = neighbors[5]; // dz = 0,  dx = +1 -> writes px = 17, reads nx = 0
  const nNW = neighbors[0];
  const nNE = neighbors[2];
  const nSW = neighbors[6];
  const nSE = neighbors[8];

  for (let y = 0; y <= clampedMaxY; y++) {
    const yOff = y << 8;
    const pY = (y + 1) * PADDED_SLICE;

    if (center) {
      for (let lz = 0; lz < chunkSize; lz++) {
        const zOff = yOff | (lz << 4);
        const pRow = pY + (lz + 1) * PADDED_W + 1;
        for (let lx = 0; lx < chunkSize; lx++) {
          const id = center[zOff | lx];
          if (id !== 0) {
            padBlocks[pRow + lx] = id;
            padOpaque[pRow + lx] = opaqueLut[id];
          }
        }
      }
    }

    if (nNorth) {
      const zOff = yOff | (15 << 4);
      const pRow = pY + 1;
      for (let lx = 0; lx < chunkSize; lx++) {
        const id = nNorth[zOff | lx];
        if (id !== 0) {
          padBlocks[pRow + lx] = id;
          padOpaque[pRow + lx] = opaqueLut[id];
        }
      }
    }

    if (nSouth) {
      const pRow = pY + 17 * PADDED_W + 1;
      for (let lx = 0; lx < chunkSize; lx++) {
        const id = nSouth[yOff | lx];
        if (id !== 0) {
          padBlocks[pRow + lx] = id;
          padOpaque[pRow + lx] = opaqueLut[id];
        }
      }
    }

    if (nWest) {
      for (let lz = 0; lz < chunkSize; lz++) {
        const id = nWest[yOff | (lz << 4) | 15];
        if (id !== 0) {
          const pIdx = pY + (lz + 1) * PADDED_W;
          padBlocks[pIdx] = id;
          padOpaque[pIdx] = opaqueLut[id];
        }
      }
    }

    if (nEast) {
      for (let lz = 0; lz < chunkSize; lz++) {
        const id = nEast[yOff | (lz << 4)];
        if (id !== 0) {
          const pIdx = pY + (lz + 1) * PADDED_W + 17;
          padBlocks[pIdx] = id;
          padOpaque[pIdx] = opaqueLut[id];
        }
      }
    }

    if (nNW) {
      const id = nNW[yOff | (15 << 4) | 15];
      if (id !== 0) {
        padBlocks[pY] = id;
        padOpaque[pY] = opaqueLut[id];
      }
    }
    if (nNE) {
      const id = nNE[yOff | (15 << 4)];
      if (id !== 0) {
        padBlocks[pY + 17] = id;
        padOpaque[pY + 17] = opaqueLut[id];
      }
    }
    if (nSW) {
      const id = nSW[yOff | 15];
      if (id !== 0) {
        padBlocks[pY + 17 * PADDED_W] = id;
        padOpaque[pY + 17 * PADDED_W] = opaqueLut[id];
      }
    }
    if (nSE) {
      const id = nSE[yOff];
      if (id !== 0) {
        padBlocks[pY + 17 * PADDED_W + 17] = id;
        padOpaque[pY + 17 * PADDED_W + 17] = opaqueLut[id];
      }
    }
  }
}

// Pooled module-level TypedMeshBuilders reused across every chunk build (ZERO JS array boxing / GC!)
export const OPAQUE_BUILDER = new TypedMeshBuilder(4096, 6144);
export const CUTOUT_BUILDER = new TypedMeshBuilder(1024, 1536);
export const WATER_BUILDER = new TypedMeshBuilder(512, 768);
export const MESH_NEIGHBORS: Array<Uint8Array | undefined> = new Array(9);
export const AO_SCRATCH = new Float32Array(4);

// Reusable scratch buffers for 2D Greedy Meshing slices (max 16x64 = 1024 cells)
export const GREEDY_MASK = new Int32Array(CHUNK_SIZE * CHUNK_HEIGHT);
export const GREEDY_TILE = new Uint16Array(CHUNK_SIZE * CHUNK_HEIGHT);
export const GREEDY_LIGHT = new Uint8Array(CHUNK_SIZE * CHUNK_HEIGHT);
export const GREEDY_SKY = new Uint8Array(CHUNK_SIZE * CHUNK_HEIGHT);
export const GREEDY_AO = new Uint8Array(CHUNK_SIZE * CHUNK_HEIGHT);
export const GREEDY_EMISSIVE = new Uint8Array(CHUNK_SIZE * CHUNK_HEIGHT);
export const GREEDY_FOLIAGE = new Uint8Array(CHUNK_SIZE * CHUNK_HEIGHT);

export function toSerializableBuffers(
  builder: TypedMeshBuilder,
  withTileRect: boolean,
  withSway: boolean,
): SerializableGeometryBuffers | null {
  const ic = builder.indexCount;
  const vc = builder.vertexCount;
  if (ic === 0 || vc === 0) return null;

  let indices: Uint16Array | Uint32Array;
  if (vc <= 65535) {
    const idx16 = new Uint16Array(ic);
    idx16.set(builder.indices.subarray(0, ic));
    indices = idx16;
  } else {
    indices = builder.indices.slice(0, ic);
  }

  return {
    positions: builder.positions.slice(0, vc * 3),
    normals: builder.normals.slice(0, vc * 3),
    uvs: builder.uvs.slice(0, vc * 2),
    tileRects: withTileRect ? builder.tileRects.slice(0, vc * 4) : null,
    colors: builder.colors.slice(0, vc * 3),
    sways: withSway ? builder.sways.slice(0, vc) : null,
    indices,
    bounds: builder.computeAnalyticalBounds(),
  };
}


export function emitSingleFace(
  target: TypedMeshBuilder,
  useTileRect: boolean,
  useSway: boolean,
  fi: number,
  id: BlockId,
  tile: number,
  wx: number,
  y: number,
  wz: number,
  nlx: number,
  nly: number,
  nlz: number,
  isLiquid: boolean,
  isEmissive: boolean,
  foliageTint: boolean,
  liquidTopY: number,
  faceLight: number,
  faceSky: number,
  lightGrid: ChunkLightGrid,
  isNether: boolean,
  topSkyValue: number,
): void {
  const chunkHeight = CHUNK_HEIGHT;
  const lightHalo = LIGHT_HALO;
  const lightGridW = LIGHT_GRID_W;
  const lightGridSlice = LIGHT_GRID_SLICE;
  const padOpaque = PADDED_OPAQUE;
  const aoCurve = AO_CURVE;
  const cornerSigns = CORNER_UV_SIGNS;
  const tintRgb = TINT_RGB;
  const aos = AO_SCRATCH;

  const face = FACES[fi];
  const t = tile & 255;
  const u0 = TILE_U0[t];
  const v0 = TILE_V0[t];
  const u1 = TILE_U1[t];
  const v1 = TILE_V1[t];
  const uSpan = TILE_USPAN[t];
  const vSpan = TILE_VSPAN[t];

  target.ensureVertices(4);
  const baseVertex = target.vertexCount;
  const isTop = fi === 0;
  const isBottom = fi === 1;
  const dirX = face.dir[0];
  const dirY = face.dir[1];
  const dirZ = face.dir[2];
  const isLeafSway =
    useSway && (id === BlockId.OakLeaves || id === BlockId.BirchLeaves || id === BlockId.SpruceLeaves) ? 0.24 : 0;

  const skyLevels = lightGrid.skyLevels;
  const blockLevels = lightGrid.levels;
  const lightR = lightGrid.lightR;
  const lightG = lightGrid.lightG;
  const lightB = lightGrid.lightB;
  const hasBlockLight = lightGrid.hasBlockLight;

  const nInY = nly >= 0 && nly < chunkHeight;
  const nlIdx = nInY ? nly * lightGridSlice + (nlz + lightHalo) * lightGridW + (nlx + lightHalo) : -1;
  const faceR = isEmissive ? 15 : hasBlockLight && nlIdx >= 0 ? lightR[nlIdx] : 0;
  const faceG = isEmissive ? 15 : hasBlockLight && nlIdx >= 0 ? lightG[nlIdx] : 0;
  const faceB = isEmissive ? 15 : hasBlockLight && nlIdx >= 0 ? lightB[nlIdx] : 0;

  for (let ci = 0; ci < 4; ci++) {
    const c = face.corners[ci];
    const py = isLiquid && c[1] === 1 ? y + liquidTopY : y + c[1];
    const uo = face.uvOrder[ci];
    const uvU = useTileRect ? uo[0] : uo[0] === 0 ? u0 : u1;
    const uvV = useTileRect ? uo[1] : uo[1] === 0 ? v0 : v1;

    let ao = 1.0;
    let cornerSky = faceSky;
    let cornerLight = faceLight;
    let cornerR = faceR;
    let cornerG = faceG;
    let cornerB = faceB;
    if (!isLiquid && !isEmissive) {
      const sign = cornerSigns[ci];
      const su = sign[0];
      const sv = sign[1];
      const s1x = nlx + face.uAxis[0] * su;
      const s1y = nly + face.uAxis[1] * su;
      const s1z = nlz + face.uAxis[2] * su;
      const s2x = nlx + face.vAxis[0] * sv;
      const s2y = nly + face.vAxis[1] * sv;
      const s2z = nlz + face.vAxis[2] * sv;
      const crx = nlx + face.uAxis[0] * su + face.vAxis[0] * sv;
      const cry = nly + face.uAxis[1] * su + face.vAxis[1] * sv;
      const crz = nlz + face.uAxis[2] * su + face.vAxis[2] * sv;

      const s1 = padOpaque[(s1y + 1) * PADDED_SLICE + (s1z + 1) * PADDED_W + (s1x + 1)];
      const s2 = padOpaque[(s2y + 1) * PADDED_SLICE + (s2z + 1) * PADDED_W + (s2x + 1)];
      const cr = padOpaque[(cry + 1) * PADDED_SLICE + (crz + 1) * PADDED_W + (crx + 1)];
      ao = aoCurve[vertexAOIndex(s1, s2, cr)];

      const lIdx1 = s1 === 0 && s1y >= 0 && s1y < chunkHeight ? s1y * lightGridSlice + (s1z + lightHalo) * lightGridW + (s1x + lightHalo) : -1;
      const lIdx2 = s2 === 0 && s2y >= 0 && s2y < chunkHeight ? s2y * lightGridSlice + (s2z + lightHalo) * lightGridW + (s2x + lightHalo) : -1;
      const lIdxC = cr === 0 && cry >= 0 && cry < chunkHeight ? cry * lightGridSlice + (crz + lightHalo) * lightGridW + (crx + lightHalo) : -1;

      const sk1 = s1 === 0 ? (lIdx1 >= 0 ? skyLevels[lIdx1] : s1y >= chunkHeight ? topSkyValue : 0) : 0;
      const sk2 = s2 === 0 ? (lIdx2 >= 0 ? skyLevels[lIdx2] : s2y >= chunkHeight ? topSkyValue : 0) : 0;
      const skC = cr === 0 ? (lIdxC >= 0 ? skyLevels[lIdxC] : cry >= chunkHeight ? topSkyValue : 0) : 0;
      cornerSky = computeSmoothCornerLight(faceSky, sk1, sk2, skC, s1, s2, cr);

      if (hasBlockLight) {
        const l1 = lIdx1 >= 0 ? blockLevels[lIdx1] : 0;
        const l2 = lIdx2 >= 0 ? blockLevels[lIdx2] : 0;
        const lc = lIdxC >= 0 ? blockLevels[lIdxC] : 0;
        cornerLight = computeSmoothCornerLight(faceLight, l1, l2, lc, s1, s2, cr);
        if (faceLight > 0 || l1 > 0 || l2 > 0 || lc > 0) {
          cornerR = computeSmoothCornerLight(
            faceR,
            lIdx1 >= 0 ? lightR[lIdx1] : 0,
            lIdx2 >= 0 ? lightR[lIdx2] : 0,
            lIdxC >= 0 ? lightR[lIdxC] : 0,
            s1,
            s2,
            cr,
          );
          cornerG = computeSmoothCornerLight(
            faceG,
            lIdx1 >= 0 ? lightG[lIdx1] : 0,
            lIdx2 >= 0 ? lightG[lIdx2] : 0,
            lIdxC >= 0 ? lightG[lIdxC] : 0,
            s1,
            s2,
            cr,
          );
          cornerB = computeSmoothCornerLight(
            faceB,
            lIdx1 >= 0 ? lightB[lIdx1] : 0,
            lIdx2 >= 0 ? lightB[lIdx2] : 0,
            lIdxC >= 0 ? lightB[lIdxC] : 0,
            s1,
            s2,
            cr,
          );
        }
      }
    }
    const maxCornerLight = cornerSky > cornerLight ? cornerSky : cornerLight;
    aos[ci] = ao * (0.52 + 0.48 * (maxCornerLight * (1 / 15)));

    computeVoxelVertexTintInto(
      tintRgb,
      face.shade,
      ao,
      isTop,
      isBottom,
      wx,
      wz,
      foliageTint,
      isEmissive,
      cornerSky,
      isNether,
    );
    if (!isEmissive && cornerLight > 0.01) {
      applyColoredBlockLightTintInto(tintRgb, cornerR, cornerG, cornerB);
    }

    target.pushVertex(
      wx + c[0],
      py,
      wz + c[2],
      dirX,
      dirY,
      dirZ,
      uvU,
      uvV,
      u0,
      v0,
      uSpan,
      vSpan,
      tintRgb[0],
      tintRgb[1],
      tintRgb[2],
      isLeafSway,
    );
  }

  target.pushQuadIndices(baseVertex, shouldFlipQuadDiagonal(aos[0], aos[1], aos[2], aos[3]));
}

/**
 * Pass 1: Non-full shapes, cross plants, torches, lanterns, portals, cutout blocks, and liquids.
 */
