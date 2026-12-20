import { generateChunkImpl, generateNetherChunkImpl, generateEndChunkImpl, placeSpruceTreeInChunkImpl, placeTreeInChunkImpl } from './worldParts/worldGenerators';
import {
  BFLAG_MINIMAP_SKIP,
  BLOCK_EMISSION_LUT,
  BLOCK_FLAGS_LUT,
  BLOCK_SOLID_LUT,
  BlockId,
  isBlockSolid,
} from './blocks';
import type { DimensionId } from './dimensions';
export type { DimensionId } from './dimensions';
import {
  computeEndPillarPositions,
  END_ARRIVAL_Z,
  END_ISLAND_BASE_Y,
  END_ISLAND_RADIUS,
  STRONGHOLD_PORTAL_X,
  STRONGHOLD_PORTAL_Z,
} from './endDimension';
import {
  computeGeoSurfaceHeight,
  rasterizeRouteBlocks,
  sampleGeoElevationMeters,
  type GeoWorldProfile,
} from './geoWorld';
import { placeGeoWorldFeaturesInChunk } from './worldGeoStructures';
import { placeStructuresInChunk, placeUndergroundDungeonsInChunk } from './worldStructures';
import { carveUndergroundCryptInChunk } from './dungeons';
import { fastChunkKey } from './graphicsMath';
import { SeededNoise } from './noise';
import { packBlockKey, unpackBlockKey, type UnpackedCoord } from './perfOptimizer';
import {
  applyAmplifiedRelief,
  computeNeoArchipelagoHeight,
  computeSkyblockColumnBounds,
  getSkyblockIslandForColumn,
  getSuperflatBlockAtY,
  normalizeWorldPreset,
  SKYBLOCK_SPAWN_ISLAND_Y,
  SUPERFLAT_SURFACE_Y,
  type WorldPresetId,
} from './worldPresets';
import {
  clearRustLiveWorld,
  evictChunkFromRustLive,
  syncBlockEditToRustLive,
  syncChunkToRustLive,
} from '../services/rustLiveLogic';

export const CHUNK_SIZE = 16;
export const CHUNK_HEIGHT = 64;
export const SEA_LEVEL = 22;
export const NETHER_LAVA_LEVEL = 15;

export type BiomeType =
  | 'Plains'
  | 'Oak Forest'
  | 'Birch Forest'
  | 'Taiga'
  | 'Swamp'
  | 'Desert'
  | 'Snowy Peaks'
  | 'Nether Wastes'
  | 'Soul Valley'
  | 'Nether Fortress'
  | 'The End';

export interface ChunkData {
  cx: number;
  cz: number;
  blocks: Uint8Array;
  dirty: boolean;
  /** Highest Y slice containing any non-air block (lets mesher skip empty sky layers). */
  maxNonAirY: number;
  /** O(1) per-column (lz*16 + lx) highest solid block Y for fast spawn, rain roof, & physics. */
  heightMap: Uint8Array;
  /** O(1) per-column (lz*16 + lx) top visible block ID for instant zero-scan minimap blitting. */
  minimapBlockId: Uint8Array;
  /** 64-bit Y-layer occupancy bitmask (lo = Y 0..31, hi = Y 32..63) so mesher skips empty slices. */
  nonEmptySliceLo: number;
  nonEmptySliceHi: number;
  /** True when the player or simulation has modified blocks inside this chunk (protects from LRU eviction). */
  hasPlayerMods: boolean;
  /** Monotonic access stamp for distant-chunk LRU eviction. */
  lastAccessTick: number;
  /** Lowest & highest Y layer containing any light-emitting block (CHUNK_HEIGHT / -1 when none). */
  minEmissiveY: number;
  maxEmissiveY: number;
}

export interface WorldModification {
  x: number;
  y: number;
  z: number;
  id: BlockId;
}

export interface WorldWorkerConfig {
  seed: string;
  dimension: DimensionId;
  worldPreset: WorldPresetId;
  geoProfile?: GeoWorldProfile;
}

export interface SerializableWorkerChunkData {
  cx: number;
  cz: number;
  blocks: Uint8Array;
  heightMap: Uint8Array;
  minimapBlockId: Uint8Array;
  maxNonAirY: number;
  nonEmptySliceLo: number;
  nonEmptySliceHi: number;
  minEmissiveY: number;
  maxEmissiveY: number;
  hasPlayerMods: boolean;
}

// Reusable zero-GC scratch buffers for Overworld chunk generation & key unpacking
const GEN_HEIGHTS = new Int16Array(CHUNK_SIZE * CHUNK_SIZE);
const GEN_BIOMES: BiomeType[] = new Array(CHUNK_SIZE * CHUNK_SIZE);
// 2x2x2 seamless cave-noise lattice: gx=0..8 (lx=0..16), gy=0..10 (y=2..22), gz=0..8 (lz=0..16)
const CAVE_LATTICE = new Float32Array(9 * 11 * 9);
const UNPACK_SCRATCH: UnpackedCoord = { x: 0, y: 0, z: 0 };

export function chunkKey(cx: number, cz: number): string {
  return `${cx},${cz}`;
}

export function blockIndex(lx: number, y: number, lz: number): number {
  return (y << 8) | (lz << 4) | lx;
}

export function worldToChunk(v: number): number {
  return Math.floor(v) >> 4;
}

export function worldToLocal(v: number): number {
  return Math.floor(v) & 15;
}

export class VoxelWorld {
  readonly seed: string;
  readonly dimension: DimensionId;
  readonly worldPreset: WorldPresetId;
  readonly geoProfile?: GeoWorldProfile;
  private readonly geoRoadSet: Set<number>;
  private readonly geoLampSet: Set<number>;
  private readonly noise: SeededNoise;
  private readonly biomeNoise: SeededNoise;
  private readonly caveNoise: SeededNoise;
  private readonly detailNoise: SeededNoise;
  private readonly chunks = new Map<number, ChunkData>();
  private readonly modifications = new Map<number, BlockId>();
  /** Per-chunk index of modifications so generateChunk applies mods in O(k) instead of O(all mods). */
  private readonly modsByChunk = new Map<number, Map<number, BlockId>>();

  // 16-slot direct-mapped L1 chunk lookup cache (4x4 spatial hash) eliminates Map.get across chunk borders
  private readonly cacheKeys = new Int32Array(16).fill(-1);
  private readonly cacheChunks: Array<ChunkData | undefined> = new Array(16);
  private accessClock = 0;
  /** Monotonic version incremented on every block mutation so minimap terrain cache invalidates cleanly. */
  terrainVersion = 0;
  /** True only for the currently active dimension so Rust WASM LiveVoxelStore mirrors it in O(1). */
  private activeRustWorld = false;

  setActiveRustWorld(active: boolean): void {
    this.activeRustWorld = active;
    if (active) {
      this.syncAllChunksToRust();
    }
  }

  syncAllChunksToRust(): void {
    if (!this.activeRustWorld) return;
    clearRustLiveWorld();
    for (const chunk of this.chunks.values()) {
      syncChunkToRustLive(chunk.cx, chunk.cz, chunk.blocks);
    }
  }

  constructor(
    seed = 'BLOCKCRAFT-42',
    dimension: DimensionId = 'overworld',
    geoProfile?: GeoWorldProfile,
    worldPreset: WorldPresetId = 'default',
  ) {
    this.seed = seed;
    this.dimension = dimension;
    this.worldPreset = dimension === 'overworld' && !geoProfile ? normalizeWorldPreset(worldPreset) : 'default';
    this.geoProfile = dimension === 'overworld' ? geoProfile : undefined;
    if (this.geoProfile) {
      const roadCells = new Set<number>();
      const lampCells = new Set<number>();
      const addPackedCoordKey = (set: Set<number>, coordStr: string) => {
        const comma = coordStr.indexOf(',');
        if (comma > 0) {
          const rx = Number(coordStr.slice(0, comma));
          const rz = Number(coordStr.slice(comma + 1));
          if (Number.isFinite(rx) && Number.isFinite(rz)) {
            set.add(fastChunkKey(rx, rz));
          }
        }
      };
      if (this.geoProfile.routePoints.length >= 2) {
        const raster = rasterizeRouteBlocks(this.geoProfile.routePoints, 1);
        for (const k of raster.roadSet) addPackedCoordKey(roadCells, k);
        for (const k of raster.lampSet) addPackedCoordKey(lampCells, k);
      }
      // Pave walkable cobblestone footpaths connecting Arrival Plaza (0,0) to nearby real-world places
      for (const place of this.geoProfile.places.slice(0, 8)) {
        const pathRaster = rasterizeRouteBlocks(
          [
            { x: 0, z: 0 },
            { x: place.x, z: place.z },
          ],
          0,
        );
        for (const k of pathRaster.roadSet) addPackedCoordKey(roadCells, k);
      }
      this.geoRoadSet = roadCells;
      this.geoLampSet = lampCells;
    } else {
      this.geoRoadSet = new Set();
      this.geoLampSet = new Set();
    }
    const dimTag = dimension === 'nether' ? ':nether' : dimension === 'end' ? ':end' : '';
    this.noise = new SeededNoise(`${seed}${dimTag}:terrain`);
    this.biomeNoise = new SeededNoise(`${seed}${dimTag}:biome`);
    this.caveNoise = new SeededNoise(`${seed}${dimTag}:cave`);
    this.detailNoise = new SeededNoise(`${seed}${dimTag}:detail`);
  }

  getBiomeAt(x: number, z: number): BiomeType {
    if (this.dimension === 'end') {
      return 'The End';
    }
    if (this.dimension === 'nether') {
      if (x >= 14 && x <= 34 && z >= -2 && z <= 18) return 'Nether Fortress';
      const soul = this.biomeNoise.fbm2D(x * 0.012, z * 0.012, 3);
      return soul > 0.14 ? 'Soul Valley' : 'Nether Wastes';
    }

    if (this.geoProfile) {
      const distGeo = Math.hypot(x, z);
      if (distGeo <= this.geoProfile.radiusBlocks + 16) {
        const elevM = sampleGeoElevationMeters(this.geoProfile, x, z);
        if (elevM >= 1900 || (this.geoProfile.baseBiome === 'Snowy Peaks' && elevM >= this.geoProfile.minElevationM + 200)) {
          return 'Snowy Peaks';
        }
        return this.geoProfile.baseBiome;
      }
    }

    // Keep the immediate spawn valley lush and welcoming (Plains / Oak Forest)
    const distOriginSq = x * x + z * z;
    const humid = this.biomeNoise.fbm2D(x * 0.0085 + 113.7, z * 0.0085 - 71.3, 3);
    if (distOriginSq < 484) {
      return humid > 0.08 ? 'Oak Forest' : 'Plains';
    }

    const ridge = this.noise.fbm2D(x * 0.012 + 40, z * 0.012 - 20, 3);
    if (ridge > 0.27) return 'Snowy Peaks';
    const temp = this.biomeNoise.fbm2D(x * 0.0085, z * 0.0085, 3);
    if (temp < -0.14) return 'Taiga';
    if (temp > 0.16 && humid < -0.02) return 'Desert';
    if (humid > 0.22 && ridge < 0.05) return 'Swamp';
    if (humid > 0.12) return 'Birch Forest';
    if (humid > -0.03) return 'Oak Forest';
    return 'Plains';
  }

  getSurfaceHeightAt(x: number, z: number, knownBiome?: BiomeType): number {
    if (this.dimension === 'end') {
      const distSq = x * x + z * z;
      if (distSq > (END_ISLAND_RADIUS + 6) * (END_ISLAND_RADIUS + 6)) return 0;
      const dist = Math.sqrt(distSq);
      const edgeWarp = this.noise.fbm2D(x * 0.05, z * 0.05, 2) * 4.5;
      if (dist > END_ISLAND_RADIUS + edgeWarp) return 0;
      const dome = Math.cos((dist / (END_ISLAND_RADIUS + 5)) * (Math.PI * 0.5));
      const detail = this.noise.fbm2D(x * 0.04 + 19, z * 0.04 - 13, 2) * 2.2;
      return Math.max(END_ISLAND_BASE_Y - 2, Math.floor(END_ISLAND_BASE_Y + dome * 2.6 + detail));
    }
    if (this.dimension === 'nether') {
      const n1 = this.noise.fbm2D(x * 0.024, z * 0.024, 3);
      const n2 = this.noise.fbm2D(x * 0.05 + 17, z * 0.05 - 11, 2);
      let h = NETHER_LAVA_LEVEL + 5 + n1 * 12 + n2 * 4;
      // Keep a safe solid ledge near Nether origin (0, 0) and Nether Fortress (24, 8)
      const distOriginSq = x * x + z * z;
      if (distOriginSq < 100) {
        const blend = 1 - Math.sqrt(distOriginSq) * 0.1;
        h = h * (1 - blend * 0.85) + 21 * (blend * 0.85);
      }
      const dfx = x - 24;
      const dfz = z - 8;
      const distFortressSq = dfx * dfx + dfz * dfz;
      if (distFortressSq < 144) {
        const blend = 1 - Math.sqrt(distFortressSq) * (1 / 12);
        h = h * (1 - blend * 0.8) + 21 * (blend * 0.8);
      }
      return Math.max(8, Math.min(40, Math.floor(h)));
    }

    if (this.worldPreset === 'superflat') {
      return SUPERFLAT_SURFACE_Y;
    }
    if (this.worldPreset === 'skyblock') {
      const island = getSkyblockIslandForColumn(x, z);
      return island ? island.topY : 0;
    }
    if (this.worldPreset === 'neo_archipelago') {
      const islandNoise = this.noise.fbm2D(x * 0.021 + 14.3, z * 0.021 - 8.7, 4);
      const ridgeNoise = this.noise.fbm2D(x * 0.045 - 31.2, z * 0.045 + 19.6, 3);
      return computeNeoArchipelagoHeight(x, z, islandNoise, ridgeNoise, SEA_LEVEL, CHUNK_HEIGHT);
    }

    const continent = this.noise.fbm2D(x * 0.012, z * 0.012, 4);
    const hills = this.noise.fbm2D(x * 0.032 + 52.1, z * 0.032 - 31.4, 3);
    const biome = knownBiome ?? this.getBiomeAt(x, z);

    if (this.geoProfile) {
      const geoH = computeGeoSurfaceHeight(this.geoProfile, x, z);
      const dist = Math.hypot(x, z);
      const r = this.geoProfile.radiusBlocks;
      if (dist <= r - 6) {
        // Subtle organic micro-detail (except underwater or directly on flat urban plazas)
        const micro = this.geoProfile.isUrban || geoH <= SEA_LEVEL ? 0 : hills * 0.7;
        return Math.max(5, Math.min(CHUNK_HEIGHT - 8, Math.round(geoH + micro)));
      }
      if (dist < r + 24) {
        const blend = (dist - (r - 6)) / 30;
        const procH = SEA_LEVEL + 3 + continent * 11 + hills * 3.5;
        return Math.max(5, Math.min(CHUNK_HEIGHT - 8, Math.round(geoH * (1 - blend) + procH * blend)));
      }
    }

    let height = SEA_LEVEL + 3 + continent * 14 + hills * 4.5;

    if (biome === 'Snowy Peaks') {
      const peak = Math.max(0, this.noise.fbm2D(x * 0.018 + 10, z * 0.018 + 10, 3) + 0.35);
      height += peak * 22;
    } else if (biome === 'Desert') {
      height = SEA_LEVEL + 2 + continent * 7 + hills * 2.2;
    } else if (biome === 'Swamp') {
      height = SEA_LEVEL + 0.8 + continent * 3.5 + hills * 1.4;
    } else if (biome === 'Taiga') {
      height = SEA_LEVEL + 4 + continent * 12 + hills * 3.8;
    } else if (biome === 'Plains') {
      height = SEA_LEVEL + 2.5 + continent * 8.5 + hills * 2.0;
    }

    // Gentle scenic spawn meadow near (0, 0) with a lake carved nearby at (+18, -14)
    const distOriginSq = x * x + z * z;
    if (distOriginSq < 144) {
      const blend = 1 - Math.sqrt(distOriginSq) * (1 / 12);
      const meadowH = SEA_LEVEL + 4;
      height = height * (1 - blend * 0.72) + meadowH * (blend * 0.72);
    }

    const dlx = x - 16;
    const dlz = z + 14;
    const distLakeSq = dlx * dlx + dlz * dlz;
    if (distLakeSq < 121) {
      const lakeFactor = Math.cos((Math.sqrt(distLakeSq) / 11) * (Math.PI / 2));
      height -= lakeFactor * lakeFactor * 7.5;
    }

    // Scenic mountain landmark north-west of spawn (-28, -32) so spawn vista has strong silhouette
    const dmx = x + 26;
    const dmz = z + 34;
    const distMountainSq = dmx * dmx + dmz * dmz;
    if (distMountainSq < 484) {
      const mFactor = Math.cos((Math.sqrt(distMountainSq) / 22) * (Math.PI / 2));
      height += mFactor * mFactor * 19;
    }

    if (this.worldPreset === 'amplified') {
      return applyAmplifiedRelief(height, SEA_LEVEL, CHUNK_HEIGHT);
    }

    return Math.max(5, Math.min(CHUNK_HEIGHT - 8, Math.floor(height)));
  }

  getChunk(cx: number, cz: number): ChunkData {
    const slot = ((cx & 3) << 2) | (cz & 3);
    const key = fastChunkKey(cx, cz);
    if (this.cacheKeys[slot] === key) {
      const hit = this.cacheChunks[slot];
      if (hit) {
        hit.lastAccessTick = ++this.accessClock;
        return hit;
      }
    }
    let chunk = this.chunks.get(key);
    if (!chunk) {
      chunk = this.generateChunk(cx, cz);
      this.chunks.set(key, chunk);
      if (this.activeRustWorld) {
        syncChunkToRustLive(cx, cz, chunk.blocks);
      }
    }
    chunk.lastAccessTick = ++this.accessClock;
    this.cacheKeys[slot] = key;
    this.cacheChunks[slot] = chunk;
    return chunk;
  }

  getChunkIfLoaded(cx: number, cz: number): ChunkData | undefined {
    const slot = ((cx & 3) << 2) | (cz & 3);
    const key = fastChunkKey(cx, cz);
    if (this.cacheKeys[slot] === key) {
      return this.cacheChunks[slot];
    }
    const chunk = this.chunks.get(key);
    if (chunk) {
      chunk.lastAccessTick = ++this.accessClock;
      this.cacheKeys[slot] = key;
      this.cacheChunks[slot] = chunk;
    }
    return chunk;
  }

  hasChunk(cx: number, cz: number): boolean {
    return this.chunks.has(fastChunkKey(cx, cz));
  }

  getLoadedChunkCount(): number {
    return this.chunks.size;
  }

  getLoadedChunks(): ChunkData[] {
    return Array.from(this.chunks.values());
  }

  /**
   * Returns a lightweight serializable descriptor so Web Workers can reconstruct the identical
   * deterministic generator off the main thread without blocking frame rendering.
   */
  getWorkerConfig(): WorldWorkerConfig {
    return {
      seed: this.seed,
      dimension: this.dimension,
      worldPreset: this.worldPreset,
      geoProfile: this.geoProfile,
    };
  }

  /**
   * O(1) check (at most 9 map lookups, 0 allocations) for whether any chunk in the 3x3
   * neighborhood of (cx, cz) contains player block modifications.
   */
  hasNeighborhoodMods(cx: number, cz: number): boolean {
    if (this.modsByChunk.size === 0) return false;
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const perChunk = this.modsByChunk.get(fastChunkKey(cx + dx, cz + dz));
        if (perChunk && perChunk.size > 0) return true;
      }
    }
    return false;
  }

  /**
   * Inserts a chunk generated off-thread by a Web Worker in O(1) without running main-thread
   * terrain generation, preserving any main-thread chunk or player edits made in the meantime.
   */
  injectWorkerChunk(data: SerializableWorkerChunkData): ChunkData {
    const key = fastChunkKey(data.cx, data.cz);
    const existing = this.chunks.get(key);
    if (existing) {
      return existing;
    }

    const blocks = data.blocks;
    let chunk: ChunkData;
    const hasPendingMods = this.applyChunkModifications(data.cx, data.cz, blocks);
    if (hasPendingMods) {
      chunk = this.finalizeChunk(data.cx, data.cz, blocks, true);
    } else {
      chunk = {
        cx: data.cx,
        cz: data.cz,
        blocks,
        dirty: false,
        maxNonAirY: data.maxNonAirY,
        heightMap: data.heightMap,
        minimapBlockId: data.minimapBlockId,
        nonEmptySliceLo: data.nonEmptySliceLo,
        nonEmptySliceHi: data.nonEmptySliceHi,
        hasPlayerMods: data.hasPlayerMods,
        lastAccessTick: ++this.accessClock,
        minEmissiveY: data.minEmissiveY,
        maxEmissiveY: data.maxEmissiveY,
      };
    }

    this.chunks.set(key, chunk);
    const slot = ((data.cx & 3) << 2) | (data.cz & 3);
    this.cacheKeys[slot] = key;
    this.cacheChunks[slot] = chunk;
    if (this.activeRustWorld) {
      syncChunkToRustLive(data.cx, data.cz, chunk.blocks);
    }
    return chunk;
  }

  /**
   * Evicts unmodified distant chunks beyond `keepRadius` when loaded chunk count exceeds `maxCachedChunks`,
   * capping RAM during long Elytra/Creative flights while never discarding player edits.
   */
  pruneDistantChunks(pcx: number, pcz: number, keepRadius: number, maxCachedChunks = 160): number {
    if (this.chunks.size <= maxCachedChunks) return 0;
    const minDistSq = (keepRadius + 2) * (keepRadius + 2);
    let evicted = 0;

    for (const [key, ch] of this.chunks.entries()) {
      if (ch.hasPlayerMods) continue;
      const dx = ch.cx - pcx;
      const dz = ch.cz - pcz;
      if (dx * dx + dz * dz > minDistSq) {
        this.chunks.delete(key);
        if (this.activeRustWorld) {
          evictChunkFromRustLive(ch.cx, ch.cz);
        }
        const slot = ((ch.cx & 3) << 2) | (ch.cz & 3);
        if (this.cacheKeys[slot] === key) {
          this.cacheKeys[slot] = -1;
          this.cacheChunks[slot] = undefined;
        }
        evicted++;
        if (this.chunks.size <= maxCachedChunks) break;
      }
    }
    return evicted;
  }

  /**
   * Computes O(1) column heightmap, minimap top-block cache, maxNonAirY, and 64-bit Y-slice
   * occupancy bitmask for a newly generated chunk in one cache-friendly pass.
   */
  private finalizeChunk(cx: number, cz: number, blocks: Uint8Array, hasPlayerMods: boolean): ChunkData {
    const heightMap = new Uint8Array(CHUNK_SIZE * CHUNK_SIZE);
    const minimapBlockId = new Uint8Array(CHUNK_SIZE * CHUNK_SIZE);
    let maxNonAirY = 0;
    let sliceLo = 0;
    let sliceHi = 0;
    let minEmissiveY = CHUNK_HEIGHT;
    let maxEmissiveY = -1;

    const emissionLut = BLOCK_EMISSION_LUT;
    const solidLut = BLOCK_SOLID_LUT;
    const flagsLut = BLOCK_FLAGS_LUT;
    const minimapSkipBit = BFLAG_MINIMAP_SKIP;

    for (let y = CHUNK_HEIGHT - 1; y >= 0; y--) {
      const base = y << 8;
      let sliceHasBlock = false;
      const inMinimapY = y <= 60 && y >= 14;
      for (let col = 0; col < 256; col++) {
        const id = blocks[base | col];
        if (id === 0) continue;
        sliceHasBlock = true;
        if (emissionLut[id] > 0) {
          if (y > maxEmissiveY) maxEmissiveY = y;
          if (y < minEmissiveY) minEmissiveY = y;
        }
        if (heightMap[col] === 0 && solidLut[id] === 1) {
          heightMap[col] = y;
        }
        if (
          inMinimapY &&
          minimapBlockId[col] === 0 &&
          (flagsLut[id] & minimapSkipBit) === 0
        ) {
          minimapBlockId[col] = id;
        }
      }
      if (sliceHasBlock) {
        if (y > maxNonAirY) maxNonAirY = y;
        if (y < 32) sliceLo |= 1 << y;
        else sliceHi |= 1 << (y - 32);
      }
    }

    return {
      cx,
      cz,
      blocks,
      dirty: true,
      maxNonAirY,
      heightMap,
      minimapBlockId,
      nonEmptySliceLo: sliceLo,
      nonEmptySliceHi: sliceHi,
      hasPlayerMods,
      lastAccessTick: ++this.accessClock,
      minEmissiveY,
      maxEmissiveY,
    };
  }

  private applyChunkModifications(cx: number, cz: number, blocks: Uint8Array): boolean {
    const perChunk = this.modsByChunk.get(fastChunkKey(cx, cz));
    if (!perChunk || perChunk.size === 0) return false;
    for (const [mKey, mId] of perChunk.entries()) {
      unpackBlockKey(mKey, UNPACK_SCRATCH);
      const my = UNPACK_SCRATCH.y;
      if (my >= 0 && my < CHUNK_HEIGHT) {
        blocks[blockIndex(UNPACK_SCRATCH.x & 15, my, UNPACK_SCRATCH.z & 15)] = mId;
      }
    }
    return true;
  }

  private generateSuperflatChunk(cx: number, cz: number): ChunkData {
    const blocks = new Uint8Array(CHUNK_SIZE * CHUNK_HEIGHT * CHUNK_SIZE);
    for (let y = 0; y <= SUPERFLAT_SURFACE_Y; y++) {
      const id = getSuperflatBlockAtY(y);
      if (id === BlockId.Air) continue;
      const sliceOffset = y << 8;
      blocks.fill(id, sliceOffset, sliceOffset + 256);
    }
    const hasPlayerMods = this.applyChunkModifications(cx, cz, blocks);
    return this.finalizeChunk(cx, cz, blocks, hasPlayerMods);
  }

  private generateSkyblockChunk(cx: number, cz: number): ChunkData {
    const blocks = new Uint8Array(CHUNK_SIZE * CHUNK_HEIGHT * CHUNK_SIZE);
    const startX = cx * CHUNK_SIZE;
    const startZ = cz * CHUNK_SIZE;

    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const wx = startX + lx;
        const wz = startZ + lz;
        const island = getSkyblockIslandForColumn(wx, wz);
        if (!island) continue;
        const bounds = computeSkyblockColumnBounds(island, wx, wz);
        if (!bounds) continue;

        for (let y = bounds.bottomY; y <= bounds.topY; y++) {
          let id = island.coreBlock;
          if (y === bounds.topY) {
            id = island.topBlock;
          } else if (y >= bounds.topY - 1) {
            id = island.subBlock;
          } else if (island.cx === 0 && island.cz === 0 && wx === 0 && wz === 0 && y === bounds.bottomY) {
            id = BlockId.Bedrock;
          }
          blocks[blockIndex(lx, y, lz)] = id;
        }

        // Starter oak tree on starter island at (+2, -2) and center trees on wooded satellite islands
        const isStarterTree = island.cx === 0 && island.cz === 0 && wx === 2 && wz === -2;
        const isSatelliteTree =
          !(island.cx === 0 && island.cz === 0) && island.hasTree && wx === island.cx && wz === island.cz;
        if ((isStarterTree || isSatelliteTree) && lx >= 2 && lx <= 13 && lz >= 2 && lz <= 13) {
          const base = bounds.topY + 1;
          for (let ty = 0; ty < 4; ty++) {
            if (base + ty < CHUNK_HEIGHT) blocks[blockIndex(lx, base + ty, lz)] = BlockId.OakLog;
          }
          for (let dy = 2; dy <= 4; dy++) {
            const r = dy === 4 ? 1 : 2;
            for (let dz = -r; dz <= r; dz++) {
              for (let dx = -r; dx <= r; dx++) {
                if (dx === 0 && dz === 0 && dy < 4) continue;
                if (Math.abs(dx) === 2 && Math.abs(dz) === 2) continue;
                const nlx = lx + dx;
                const nlz = lz + dz;
                const ny = base + dy;
                if (nlx >= 0 && nlx < 16 && nlz >= 0 && nlz < 16 && ny < CHUNK_HEIGHT) {
                  if (blocks[blockIndex(nlx, ny, nlz)] === BlockId.Air) {
                    blocks[blockIndex(nlx, ny, nlz)] = BlockId.OakLeaves;
                  }
                }
              }
            }
          }
        }

        // Starter island chest & glowing lantern welcome landmark
        if (island.cx === 0 && island.cz === 0 && wx === -2 && wz === -2) {
          blocks[blockIndex(lx, SKYBLOCK_SPAWN_ISLAND_Y + 1, lz)] = BlockId.Chest;
        }
        if (island.cx === 0 && island.cz === 0 && wx === -2 && wz === 2) {
          blocks[blockIndex(lx, SKYBLOCK_SPAWN_ISLAND_Y + 1, lz)] = BlockId.Lantern;
        }
      }
    }

    const hasPlayerMods = this.applyChunkModifications(cx, cz, blocks);
    return this.finalizeChunk(cx, cz, blocks, hasPlayerMods);
  }

  private generateChunk(cx: number, cz: number): ChunkData {
    return generateChunkImpl.call(this, cx, cz);
  }

  private generateNetherChunk(cx: number, cz: number): ChunkData {
    return generateNetherChunkImpl.call(this, cx, cz);
  }

  private generateEndChunk(cx: number, cz: number): ChunkData {
    return generateEndChunkImpl.call(this, cx, cz);
  }

  private placeSpruceTreeInChunk(
    blocks: Uint8Array,
    lx: number,
    baseY: number,
    lz: number,
    wx: number,
    wz: number,
  ): void {
    placeSpruceTreeInChunkImpl.call(this, blocks, lx, baseY, lz, wx, wz);
  }

  private placeTreeInChunk(
    blocks: Uint8Array,
    lx: number,
    baseY: number,
    lz: number,
    wx: number,
    wz: number,
    isBirch: boolean,
  ): void {
    placeTreeInChunkImpl.call(this, blocks, lx, baseY, lz, wx, wz, isBirch);
  }

  getBlock(x: number, y: number, z: number): BlockId {
    if (y < 0 || y >= CHUNK_HEIGHT) return BlockId.Air;
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    const chunk = this.getChunkIfLoaded(ix >> 4, iz >> 4);
    if (!chunk) return BlockId.Air;
    return chunk.blocks[((y | 0) << 8) | ((iz & 15) << 4) | (ix & 15)] as BlockId;
  }

  /** Safe lookup that also generates the chunk if needed (used for spawn/tests) */
  getBlockOrGenerate(x: number, y: number, z: number): BlockId {
    if (y < 0 || y >= CHUNK_HEIGHT) return BlockId.Air;
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    const chunk = this.getChunk(ix >> 4, iz >> 4);
    return chunk.blocks[((y | 0) << 8) | ((iz & 15) << 4) | (ix & 15)] as BlockId;
  }

  /** O(1) top-visible minimap block lookup from per-chunk cached column table. */
  getMinimapTopBlock(wx: number, wz: number): BlockId {
    const ix = Math.floor(wx);
    const iz = Math.floor(wz);
    const chunk = this.getChunkIfLoaded(ix >> 4, iz >> 4);
    if (!chunk) return BlockId.Air;
    return chunk.minimapBlockId[((iz & 15) << 4) | (ix & 15)] as BlockId;
  }

  setBlock(x: number, y: number, z: number, id: BlockId, recordMod = true): boolean {
    if (y < 0 || y >= CHUNK_HEIGHT) return false;
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const iz = Math.floor(z);
    const cx = ix >> 4;
    const cz = iz >> 4;
    const chunk = this.getChunk(cx, cz);
    const lx = ix & 15;
    const lz = iz & 15;
    const col = (lz << 4) | lx;
    const idx = (iy << 8) | col;
    if (chunk.blocks[idx] === id) return false;

    chunk.blocks[idx] = id;
    if (id !== BlockId.Air) {
      if (iy > chunk.maxNonAirY) chunk.maxNonAirY = iy;
      if (iy < 32) chunk.nonEmptySliceLo |= 1 << iy;
      else chunk.nonEmptySliceHi |= 1 << (iy - 32);
      if (BLOCK_EMISSION_LUT[id] > 0) {
        if (iy < chunk.minEmissiveY) chunk.minEmissiveY = iy;
        if (iy > chunk.maxEmissiveY) chunk.maxEmissiveY = iy;
      }
    }

    // Incrementally update O(1) column heightMap
    const prevTop = chunk.heightMap[col];
    if (BLOCK_SOLID_LUT[id] === 1) {
      if (iy > prevTop) chunk.heightMap[col] = iy;
    } else if (iy === prevTop) {
      let newTop = 0;
      for (let sy = iy - 1; sy >= 0; sy--) {
        if (BLOCK_SOLID_LUT[chunk.blocks[(sy << 8) | col]] === 1) {
          newTop = sy;
          break;
        }
      }
      chunk.heightMap[col] = newTop;
    }

    // Incrementally update O(1) minimap column top visible block
    if (iy >= 14 && iy <= 60) {
      let topMapId = 0;
      for (let sy = 60; sy >= 14; sy--) {
        const bid = chunk.blocks[(sy << 8) | col];
        if ((BLOCK_FLAGS_LUT[bid] & BFLAG_MINIMAP_SKIP) === 0) {
          topMapId = bid;
          break;
        }
      }
      chunk.minimapBlockId[col] = topMapId;
    }

    chunk.dirty = true;
    this.terrainVersion++;
    if (this.activeRustWorld) {
      syncBlockEditToRustLive(ix, iy, iz, id);
    }

    // Mark neighbor chunks dirty when editing on a chunk boundary
    if (lx === 0) this.markDirty(cx - 1, cz);
    if (lx === CHUNK_SIZE - 1) this.markDirty(cx + 1, cz);
    if (lz === 0) this.markDirty(cx, cz - 1);
    if (lz === CHUNK_SIZE - 1) this.markDirty(cx, cz + 1);

    if (recordMod) {
      chunk.hasPlayerMods = true;
      const pKey = packBlockKey(ix, iy, iz);
      this.modifications.set(pKey, id);
      const cKey = fastChunkKey(cx, cz);
      let perChunk = this.modsByChunk.get(cKey);
      if (!perChunk) {
        perChunk = new Map();
        this.modsByChunk.set(cKey, perChunk);
      }
      perChunk.set(pKey, id);
    }
    return true;
  }

  private markDirty(cx: number, cz: number): void {
    const neighbor = this.chunks.get(fastChunkKey(cx, cz));
    if (neighbor) neighbor.dirty = true;
  }

  /**
   * Finds a guaranteed safe, open daylight spawn position on solid ground
   * facing toward the scenic valley lake and mountain landmark.
   */
  findSafeSpawn(): { x: number; y: number; z: number; yaw: number } {
    if (this.geoProfile) {
      const sx = 0;
      const sz = 0;
      const topY = Math.max(SEA_LEVEL + 1, this.findHighestSolidY(sx, sz));
      const primary = this.geoProfile.places[0];
      const yaw = primary ? Math.atan2(-(primary.x - sx), -(primary.z - sz)) : 0;
      return { x: sx + 0.5, y: topY + 1.05, z: sz + 0.5, yaw };
    }
    for (let r = 0; r <= 12; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
          const x = dx;
          const z = dz;
          const topY = this.findHighestSolidY(x, z);
          if (topY > SEA_LEVEL && topY < CHUNK_HEIGHT - 4) {
            const topBlock = this.getBlockOrGenerate(x, topY, z);
            const above1 = this.getBlockOrGenerate(x, topY + 1, z);
            const above2 = this.getBlockOrGenerate(x, topY + 2, z);
            if (
              topBlock !== BlockId.Water &&
              topBlock !== BlockId.Cactus &&
              !isBlockSolid(above1) &&
              !isBlockSolid(above2)
            ) {
              // Face toward north-west scenic ridge & lake (-Z / slightly +X)
              return { x: x + 0.5, y: topY + 1.05, z: z + 0.5, yaw: 0.38 };
            }
          }
        }
      }
    }
    const fallbackY = this.getSurfaceHeightAt(0, 0);
    return { x: 0.5, y: fallbackY + 2, z: 0.5, yaw: 0.38 };
  }

  /** O(1) highest solid Y query backed by per-chunk cached heightMap. */
  findHighestSolidY(x: number, z: number): number {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    const chunk = this.getChunk(ix >> 4, iz >> 4);
    return chunk.heightMap[((iz & 15) << 4) | (ix & 15)];
  }

  /** O(1) precipitation roof height check for loaded chunks (returns 0 if chunk unloaded). */
  findHighestSolidYIfLoaded(x: number, z: number): number {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    const chunk = this.getChunkIfLoaded(ix >> 4, iz >> 4);
    if (!chunk) return 0;
    return chunk.heightMap[((iz & 15) << 4) | (ix & 15)];
  }

  exportModifications(): WorldModification[] {
    const list: WorldModification[] = [];
    for (const [k, id] of this.modifications.entries()) {
      unpackBlockKey(k, UNPACK_SCRATCH);
      list.push({ x: UNPACK_SCRATCH.x, y: UNPACK_SCRATCH.y, z: UNPACK_SCRATCH.z, id });
    }
    return list;
  }

  importModifications(mods: WorldModification[]): void {
    for (const m of mods) {
      const pKey = packBlockKey(m.x, m.y, m.z);
      this.modifications.set(pKey, m.id);
      const cx = worldToChunk(m.x);
      const cz = worldToChunk(m.z);
      const cKey = fastChunkKey(cx, cz);
      let perChunk = this.modsByChunk.get(cKey);
      if (!perChunk) {
        perChunk = new Map();
        this.modsByChunk.set(cKey, perChunk);
      }
      perChunk.set(pKey, m.id);
      if (this.hasChunk(cx, cz)) {
        this.setBlock(m.x, m.y, m.z, m.id, false);
        const ch = this.getChunkIfLoaded(cx, cz);
        if (ch) ch.hasPlayerMods = true;
      }
    }
  }
}
