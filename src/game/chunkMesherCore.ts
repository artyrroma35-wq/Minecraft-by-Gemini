import {
  BFLAG_FULL_OPAQUE_CUBE,
  BLOCK_EMISSION_LUT,
  BLOCK_FLAGS_LUT,
  BLOCK_OPAQUE_LUT,
  BlockId,
  getItemDef,
  TILE,
} from './blocks';
import { computeVoxelVertexTintInto } from './graphicsMath';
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
} from './lighting';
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
} from './mesher/mesherConstants';
import { emitSpecialBlockGeometry } from './mesher/specialBlocks';
import { TypedMeshBuilder } from './perfOptimizer';
import { type FacingDir } from './redstone';
import { CHUNK_HEIGHT, CHUNK_SIZE, VoxelWorld } from './world';
import { buildChunkMeshBuffersInRust } from '../services/rustLiveMesher';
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
} from './chunkMesherParts/mesherScratch';
import { runOpaqueGreedyPass } from './chunkMesherParts/mesherOpaquePass';
import { runFlatWaterGreedyPass } from './chunkMesherParts/mesherWaterPass';

export interface SerializableBounds {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
  centerX: number;
  centerY: number;
  centerZ: number;
  radius: number;
}

export interface SerializableGeometryBuffers {
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  tileRects: Float32Array | null;
  colors: Float32Array;
  sways: Float32Array | null;
  indices: Uint16Array | Uint32Array;
  bounds: SerializableBounds | null;
}

export interface SerializableChunkMeshes {
  opaque: SerializableGeometryBuffers | null;
  cutout: SerializableGeometryBuffers | null;
  water: SerializableGeometryBuffers | null;
}

export interface ChunkMeshSnapshot {
  cx: number;
  cz: number;
  isNether: boolean;
  maxNonAirY: number;
  nonEmptySliceLo: number;
  nonEmptySliceHi: number;
  neighbors: Array<Uint8Array | null>;
  neighborMeta: Array<ChunkLightNeighborMeta | null>;
}

export interface ChunkMeshExtraContext {
  getFluidHeight?: (x: number, y: number, z: number) => number;
  getRedstonePower?: (x: number, y: number, z: number) => number;
  getPistonFacing?: (x: number, y: number, z: number) => FacingDir;
  isPistonExtended?: (x: number, y: number, z: number) => boolean;
  isPistonHeadSticky?: (x: number, y: number, z: number) => boolean;
  isSculkSensorActive?: (x: number, y: number, z: number) => boolean;
  getRepeaterState?: (x: number, y: number, z: number) => { facing: FacingDir; delayTicks: 1 | 2 | 3 | 4; outputOn: boolean };
}

/**
 * Extracts a detached 3x3 chunk neighborhood snapshot suitable for zero-copy Transferable dispatch to a Web Worker.
 */
export function extractChunkMeshSnapshot(world: VoxelWorld, cx: number, cz: number): ChunkMeshSnapshot {
  const centerChunk = world.getChunk(cx, cz);
  const neighbors: Array<Uint8Array | null> = new Array(9);
  const neighborMeta: Array<ChunkLightNeighborMeta | null> = new Array(9);
  let slot = 0;
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const ch = dx === 0 && dz === 0 ? centerChunk : world.getChunkIfLoaded(cx + dx, cz + dz);
      if (ch) {
        neighbors[slot] = ch.blocks.slice();
        neighborMeta[slot] = {
          maxNonAirY: ch.maxNonAirY,
          minEmissiveY: ch.minEmissiveY,
          maxEmissiveY: ch.maxEmissiveY,
        };
      } else {
        neighbors[slot] = null;
        neighborMeta[slot] = null;
      }
      slot++;
    }
  }
  return {
    cx,
    cz,
    isNether: world.dimension === 'nether',
    maxNonAirY: centerChunk.maxNonAirY,
    nonEmptySliceLo: centerChunk.nonEmptySliceLo,
    nonEmptySliceHi: centerChunk.nonEmptySliceHi,
    neighbors,
    neighborMeta,
  };
}

/**
 * Collects every underlying ArrayBuffer from a SerializableChunkMeshes payload for zero-copy postMessage transfer.
 */
export function collectMeshTransferables(meshes: SerializableChunkMeshes): Transferable[] {
  const list: Transferable[] = [];
  const pushGeo = (g: SerializableGeometryBuffers | null) => {
    if (!g) return;
    list.push(g.positions.buffer, g.normals.buffer, g.uvs.buffer, g.colors.buffer, g.indices.buffer);
    if (g.tileRects) list.push(g.tileRects.buffer);
    if (g.sways) list.push(g.sways.buffer);
  };
  pushGeo(meshes.opaque);
  pushGeo(meshes.cutout);
  pushGeo(meshes.water);
  return list;
}

// Flat 18 x 66 x 18 padded chunk halo (1-voxel border on X/Z/Y) for branchless O(1) neighbor & AO lookups!
// Index layout: (y + 1) * 324 + (lz + 1) * 18 + (lx + 1), so y = -1 is slice 0 (always Air) and y = 64 is slice 65 (always Air).
export function buildChunkMeshBuffersFromWorld(
  world: VoxelWorld,
  cx: number,
  cz: number,
  extra?: ChunkMeshExtraContext,
): SerializableChunkMeshes {
  const centerChunk = world.getChunk(cx, cz);
  const centerBlocks = centerChunk.blocks;
  const isNether = world.dimension === 'nether';

  const neighbors = MESH_NEIGHBORS;
  let haloMaxY = centerChunk.maxNonAirY;
  let haloMinEmY = CHUNK_HEIGHT;
  let haloMaxEmY = -1;
  let nSlot = 0;
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const ch = dx === 0 && dz === 0 ? centerChunk : world.getChunkIfLoaded(cx + dx, cz + dz);
      neighbors[nSlot++] = ch?.blocks;
      if (ch) {
        if (ch.maxNonAirY > haloMaxY) haloMaxY = ch.maxNonAirY;
        if (ch.maxEmissiveY >= ch.minEmissiveY) {
          if (ch.minEmissiveY < haloMinEmY) haloMinEmY = ch.minEmissiveY;
          if (ch.maxEmissiveY > haloMaxEmY) haloMaxEmY = ch.maxEmissiveY;
        }
      }
    }
  }

  // Primary path: Rust WASM builds 3D RGB/skylight + greedy opaque/cutout/water geometry buffers
  const rustBuilt = buildChunkMeshBuffersInRust(
    cx,
    cz,
    neighbors,
    isNether,
    centerChunk.maxNonAirY,
    haloMaxY,
    haloMinEmY,
    haloMaxEmY,
    centerChunk.nonEmptySliceLo,
    centerChunk.nonEmptySliceHi,
    extra,
  );
  if (rustBuilt) {
    return rustBuilt;
  }

  const lightGrid = computeChunkBlockLight(world, cx, cz);

  return buildChunkMeshBuffersInternal(
    cx,
    cz,
    centerBlocks,
    neighbors,
    lightGrid,
    isNether,
    centerChunk.maxNonAirY,
    haloMaxY,
    centerChunk.nonEmptySliceLo,
    centerChunk.nonEmptySliceHi,
    extra,
  );
}

/**
 * Pure Web Worker entry point: meshes a detached 3x3 chunk snapshot into Transferable typed arrays
 * with zero Three.js or VoxelWorld dependency.
 */
export function buildChunkMeshBuffersFromSnapshot(
  snapshot: ChunkMeshSnapshot,
  extra?: ChunkMeshExtraContext,
): SerializableChunkMeshes {
  const centerBlocks = snapshot.neighbors[4];
  if (!centerBlocks) {
    return { opaque: null, cutout: null, water: null };
  }

  const neighbors = MESH_NEIGHBORS;
  let haloMaxY = snapshot.maxNonAirY;
  let haloMinEmY = CHUNK_HEIGHT;
  let haloMaxEmY = -1;
  for (let i = 0; i < 9; i++) {
    neighbors[i] = snapshot.neighbors[i] ?? undefined;
    const m = snapshot.neighborMeta[i];
    if (m) {
      if (m.maxNonAirY > haloMaxY) haloMaxY = m.maxNonAirY;
      if (m.maxEmissiveY >= m.minEmissiveY) {
        if (m.minEmissiveY < haloMinEmY) haloMinEmY = m.minEmissiveY;
        if (m.maxEmissiveY > haloMaxEmY) haloMaxEmY = m.maxEmissiveY;
      }
    }
  }

  // Primary path: Rust WASM builds 3D RGB/skylight + greedy opaque/cutout/water geometry buffers
  const rustBuilt = buildChunkMeshBuffersInRust(
    snapshot.cx,
    snapshot.cz,
    neighbors,
    snapshot.isNether,
    snapshot.maxNonAirY,
    haloMaxY,
    haloMinEmY,
    haloMaxEmY,
    snapshot.nonEmptySliceLo,
    snapshot.nonEmptySliceHi,
    extra,
  );
  if (rustBuilt) {
    return rustBuilt;
  }

  const lightGrid = computeChunkBlockLightFromNeighbors(
    snapshot.neighbors,
    snapshot.neighborMeta,
    snapshot.isNether,
  );

  return buildChunkMeshBuffersInternal(
    snapshot.cx,
    snapshot.cz,
    centerBlocks,
    neighbors,
    lightGrid,
    snapshot.isNether,
    snapshot.maxNonAirY,
    haloMaxY,
    snapshot.nonEmptySliceLo,
    snapshot.nonEmptySliceHi,
    extra,
  );
}

// Module-level Pass 1 flat-water summary outputs (zero per-chunk result object allocation)
let pass1HasFlatWater = false;
let pass1FlatWaterMinY = 64;
let pass1FlatWaterMaxY = -1;

/**
 * Module-level single-face emitter for Pass 1 cutouts and liquids (zero per-chunk closure allocation).
 */
function runNonOpaquePass(
  startX: number,
  startZ: number,
  centerBlocks: Uint8Array,
  neighbors: Array<Uint8Array | undefined>,
  lightGrid: ChunkLightGrid,
  isNether: boolean,
  maxY: number,
  sliceLo: number,
  sliceHi: number,
  opaque: TypedMeshBuilder,
  cutout: TypedMeshBuilder,
  water: TypedMeshBuilder,
  extra?: ChunkMeshExtraContext,
): void {
  const chunkSize = CHUNK_SIZE;
  const chunkHeight = CHUNK_HEIGHT;
  const flagsLut = BLOCK_FLAGS_LUT;
  const fullOpaqueBit = BFLAG_FULL_OPAQUE_CUBE;
  const emissionLut = BLOCK_EMISSION_LUT;
  const faceTileLut = FACE_TILE_LUT;
  const faces = FACES;
  const lightHalo = LIGHT_HALO;
  const lightGridW = LIGHT_GRID_W;
  const lightGridSlice = LIGHT_GRID_SLICE;
  const padBlocks = PADDED_BLOCKS;
  const padOpaque = PADDED_OPAQUE;
  const waterId = BlockId.Water;
  const lavaId = BlockId.Lava;
  const glassId = BlockId.Glass;
  const iceId = BlockId.Ice;

  const skyLevels = lightGrid.skyLevels;
  const blockLevels = lightGrid.levels;
  const hasBlockLight = lightGrid.hasBlockLight;
  const topSkyValue = isNether ? 5 : 15;

  const sampleLocal = (lx: number, y: number, lz: number): BlockId => {
    if (y < 0 || y >= chunkHeight) return 0 as BlockId;
    if (lx >= -1 && lx <= chunkSize && lz >= -1 && lz <= chunkSize) {
      return padBlocks[(y + 1) * PADDED_SLICE + (lz + 1) * PADDED_W + (lx + 1)] as BlockId;
    }
    let ox = 1;
    let oz = 1;
    let bx = lx;
    let bz = lz;
    if (bx < 0) {
      ox = 0;
      bx += chunkSize;
    } else if (bx >= chunkSize) {
      ox = 2;
      bx -= chunkSize;
    }
    if (bz < 0) {
      oz = 0;
      bz += chunkSize;
    } else if (bz >= chunkSize) {
      oz = 2;
      bz -= chunkSize;
    }
    const arr = neighbors[oz * 3 + ox];
    if (!arr) return 0 as BlockId;
    return arr[(y << 8) | (bz << 4) | bx] as BlockId;
  };

  let hasFlatWater = false;
  let flatWaterMinY = chunkHeight;
  let flatWaterMaxY = -1;

  for (let y = 0; y <= maxY; y++) {
    const sliceBit = y < 32 ? sliceLo & (1 << y) : sliceHi & (1 << (y - 32));
    if (sliceBit === 0) continue;

    const yOffset = y << 8;
    const pY = (y + 1) * PADDED_SLICE;
    const lY = y * lightGridSlice;
    for (let lz = 0; lz < chunkSize; lz++) {
      const wz = startZ + lz;
      const zOffset = yOffset | (lz << 4);
      const pRow = pY + (lz + 1) * PADDED_W + 1;
      const lRow = lY + (lz + lightHalo) * lightGridW + lightHalo;
      for (let lx = 0; lx < chunkSize; lx++) {
        const id = centerBlocks[zOffset | lx] as BlockId;
        if (id === 0) continue;

        // O(1) bitmask skip: full opaque cubes are greedy-meshed in Pass 2!
        if ((flagsLut[id] & fullOpaqueBit) !== 0) continue;

        const def = getItemDef(id);
        if (!def.faces) continue;

        const wx = startX + lx;
        const lIdx = lRow + lx;
        const centerLight = hasBlockLight ? blockLevels[lIdx] : 0;
        const centerSky = skyLevels[lIdx];

        if (
          emitSpecialBlockGeometry(
            opaque,
            cutout,
            water,
            id,
            def,
            wx,
            y,
            wz,
            lx,
            lz,
            startX,
            startZ,
            centerLight,
            centerSky,
            isNether,
            sampleLocal,
            extra,
          )
        ) {
          continue;
        }

        const isWater = id === waterId;
        const isLava = id === lavaId;
        const isLiquid = def.liquid === true;
        const isEmissive = emissionLut[id] > 0;
        const target = isWater ? water : isLava ? opaque : cutout;
        const targetUseTileRect = isLava;
        const targetUseSway = !isWater && !isLava;
        const pCenter = pRow + lx;
        const aboveSameLiquid = isLiquid && padBlocks[pCenter + PADDED_SLICE] === id;
        const liquidTopY = isLiquid
          ? aboveSameLiquid
            ? 1.0
            : extra?.getFluidHeight?.(wx, y, wz) ?? 0.88
          : 1.0;

        for (let fi = 0; fi < 6; fi++) {
          const face = faces[fi];
          const nlx = lx + face.dir[0];
          const nly = y + face.dir[1];
          const nlz = lz + face.dir[2];
          const pN = pCenter + face.dir[0] + face.dir[2] * PADDED_W + face.dir[1] * PADDED_SLICE;
          const neighbor = padBlocks[pN] as BlockId;

          if (isLiquid) {
            if (padOpaque[pN] === 1) continue;
            if (neighbor === id) {
              if (fi === 0 || fi === 1) continue;
              const nwx = startX + nlx;
              const nwz = startZ + nlz;
              const nAboveSame = padBlocks[pN + PADDED_SLICE] === id;
              const nTopY = nAboveSame ? 1.0 : extra?.getFluidHeight?.(nwx, nly, nwz) ?? 0.88;
              if (liquidTopY <= nTopY + 0.02) continue;
            }
            if (isWater && fi === 0 && !aboveSameLiquid && Math.abs(liquidTopY - 0.88) < 0.005) {
              hasFlatWater = true;
              if (y < flatWaterMinY) flatWaterMinY = y;
              if (y > flatWaterMaxY) flatWaterMaxY = y;
              continue;
            }
          } else {
            if (id === glassId && neighbor === glassId) continue;
            if (id === iceId && neighbor === iceId) continue;
            if (padOpaque[pN] === 1) continue;
          }

          const tile = faceTileLut[(id << 3) | fi];
          let faceLight = 0;
          let faceSky = topSkyValue;
          if (isEmissive) {
            faceLight = 15;
            faceSky = 15;
          } else if (nly < 0) {
            faceSky = 0;
          } else if (nly < chunkHeight) {
            const nlIdx = nly * lightGridSlice + (nlz + lightHalo) * lightGridW + (nlx + lightHalo);
            faceLight = hasBlockLight ? blockLevels[nlIdx] : 0;
            faceSky = skyLevels[nlIdx];
          }
          const foliageTint = isFoliageTintedBlock(id, face.sideType);

          emitSingleFace(
            target,
            targetUseTileRect,
            targetUseSway,
            fi,
            id,
            tile,
            wx,
            y,
            wz,
            nlx,
            nly,
            nlz,
            isLiquid,
            isEmissive,
            foliageTint,
            liquidTopY,
            faceLight,
            faceSky,
            lightGrid,
            isNether,
            topSkyValue,
          );
        }
      }
    }
  }

  pass1HasFlatWater = hasFlatWater;
  pass1FlatWaterMinY = flatWaterMinY;
  pass1FlatWaterMaxY = flatWaterMaxY;
}

/**
 * Pass 2: Branchless 2D-Slice Greedy Meshing + Zero-Recomputation Smooth Lighting for full opaque cubes.
 * Uses constant-stride voxel/padded-halo pointers inside the inner u-loop and zero redundant mask clears.
 */
function buildChunkMeshBuffersInternal(
  cx: number,
  cz: number,
  centerBlocks: Uint8Array,
  neighbors: Array<Uint8Array | undefined>,
  lightGrid: ChunkLightGrid,
  isNether: boolean,
  maxNonAirY: number,
  haloMaxY: number,
  sliceLo: number,
  sliceHi: number,
  extra?: ChunkMeshExtraContext,
): SerializableChunkMeshes {
  OPAQUE_BUILDER.reset();
  CUTOUT_BUILDER.reset();
  WATER_BUILDER.reset();

  // Pre-pack 18x66x18 flat padded block & opacity halo once per chunk (<0.05 ms!)
  fillPaddedHalo(neighbors, haloMaxY);

  const startX = cx * CHUNK_SIZE;
  const startZ = cz * CHUNK_SIZE;
  const maxY = Math.min(CHUNK_HEIGHT - 1, maxNonAirY);

  runNonOpaquePass(
    startX,
    startZ,
    centerBlocks,
    neighbors,
    lightGrid,
    isNether,
    maxY,
    sliceLo,
    sliceHi,
    OPAQUE_BUILDER,
    CUTOUT_BUILDER,
    WATER_BUILDER,
    extra,
  );

  runOpaqueGreedyPass(
    startX,
    startZ,
    centerBlocks,
    lightGrid,
    isNether,
    maxY,
    sliceLo,
    sliceHi,
    OPAQUE_BUILDER,
  );

  if (pass1HasFlatWater) {
    runFlatWaterGreedyPass(
      startX,
      startZ,
      centerBlocks,
      lightGrid,
      isNether,
      pass1FlatWaterMinY,
      pass1FlatWaterMaxY,
      sliceLo,
      sliceHi,
      WATER_BUILDER,
      extra,
    );
  }

  return {
    opaque: toSerializableBuffers(OPAQUE_BUILDER, true, false),
    cutout: toSerializableBuffers(CUTOUT_BUILDER, false, true),
    water: toSerializableBuffers(WATER_BUILDER, false, false),
  };
}
