import { worldToLocal, worldToChunk } from '../world';
import { END_ARRIVAL_Z, END_ISLAND_BASE_Y, END_ISLAND_RADIUS, STRONGHOLD_PORTAL_X, STRONGHOLD_PORTAL_Z, computeEndPillarPositions } from '../endDimension';
import { carveUndergroundCryptInChunk } from '../dungeons';
import { placeStructuresInChunk, placeUndergroundDungeonsInChunk } from '../worldStructures';
import { placeGeoWorldFeaturesInChunk } from '../worldGeoStructures';
import {
  BFLAG_MINIMAP_SKIP,
  BLOCK_EMISSION_LUT,
  BLOCK_FLAGS_LUT,
  BLOCK_SOLID_LUT,
  BlockId,
  isBlockSolid,
} from '../blocks';
import type { DimensionId } from '../dimensions';
import { CHUNK_SIZE, CHUNK_HEIGHT, SEA_LEVEL, NETHER_LAVA_LEVEL, blockIndex, type BiomeType, type ChunkData } from '../world';

// Fixed 16x16 footprint to avoid circular-import TDZ when world.ts loads worldGenerators.ts
const GEN_HEIGHTS = new Int16Array(256);
const GEN_BIOMES: BiomeType[] = new Array(256);
const CAVE_LATTICE = new Float32Array(9 * 11 * 9);

export function generateChunkImpl(this: any, cx: number, cz: number): ChunkData {
    if (this.dimension === 'nether') {
      return this.generateNetherChunk(cx, cz);
    }
    if (this.dimension === 'end') {
      return this.generateEndChunk(cx, cz);
    }
    if (this.worldPreset === 'superflat') {
      return this.generateSuperflatChunk(cx, cz);
    }
    if (this.worldPreset === 'skyblock') {
      return this.generateSkyblockChunk(cx, cz);
    }

    const blocks = new Uint8Array(CHUNK_SIZE * CHUNK_HEIGHT * CHUNK_SIZE);
    const startX = cx * CHUNK_SIZE;
    const startZ = cz * CHUNK_SIZE;

    const heights = GEN_HEIGHTS;
    const biomes = GEN_BIOMES;
    const detailNoise = this.detailNoise;
    const caveNoise = this.caveNoise;
    const airId = BlockId.Air;
    const bedrockId = BlockId.Bedrock;
    const sandId = BlockId.Sand;
    const sandstoneId = BlockId.Sandstone;
    const snowId = BlockId.Snow;
    const mossyCobbleId = BlockId.MossyCobble;
    const dirtId = BlockId.Dirt;
    const stoneId = BlockId.Stone;
    const grassId = BlockId.Grass;
    const lavaId = BlockId.Lava;
    const iceId = BlockId.Ice;
    const waterId = BlockId.Water;
    const gravelId = BlockId.Gravel;
    const deepslateId = BlockId.Deepslate;
    const diamondOreId = BlockId.DiamondOre;
    const emeraldOreId = BlockId.EmeraldOre;
    const goldOreId = BlockId.GoldOre;
    const redstoneOreId = BlockId.RedstoneOre;
    const ironOreId = BlockId.IronOre;
    const coalOreId = BlockId.CoalOre;

    // Pre-sample 3D cave noise on a seamless 2x2x2 lattice (891 samples instead of ~4,608)
    const caveLat = CAVE_LATTICE;
    let latIdx = 0;
    for (let gy = 0; gy <= 10; gy++) {
      const ny = (2 + (gy << 1)) * 0.095;
      for (let gz = 0; gz <= 8; gz++) {
        const nz = (startZ + (gz << 1)) * 0.075;
        for (let gx = 0; gx <= 8; gx++) {
          caveLat[latIdx++] = caveNoise.noise3D((startX + (gx << 1)) * 0.075, ny, nz);
        }
      }
    }

    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      const gz = lz >> 1;
      const fz = lz & 1;
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const gx = lx >> 1;
        const fx = lx & 1;
        const caveXZBase = gz * 9 + gx;
        const wx = startX + lx;
        const wz = startZ + lz;
        const biome = this.getBiomeAt(wx, wz);
        // Pass already-computed biome to avoid redundant triple-FBM getBiomeAt() call per column!
        const surfaceY = this.getSurfaceHeightAt(wx, wz, biome);
        const colOffset = (lz << 4) | lx;
        heights[colOffset] = surfaceY;
        biomes[colOffset] = biome;

        const fillTop = surfaceY > SEA_LEVEL ? surfaceY : SEA_LEVEL;
        const isDesert = biome === 'Desert';
        const isSnowy = biome === 'Snowy Peaks';
        const isSwamp = biome === 'Swamp';

        for (let y = 0; y <= fillTop; y++) {
          let id: BlockId = airId;

          if (y === 0) {
            id = bedrockId;
          } else if (y === 1 && detailNoise.coordHash(wx, y, wz) < 0.5) {
            id = bedrockId;
          } else if (y <= surfaceY) {
            const depth = surfaceY - y;
            if (depth === 0) {
              if (surfaceY <= SEA_LEVEL + 1 && !isSnowy && !isSwamp) {
                id = sandId;
              } else if (isDesert) {
                id = sandId;
              } else if (isSnowy && surfaceY >= SEA_LEVEL + 13) {
                id = snowId;
              } else if (isSwamp && surfaceY <= SEA_LEVEL) {
                id = detailNoise.coordHash(wx, 4, wz) > 0.72 ? mossyCobbleId : dirtId;
              } else if (surfaceY >= SEA_LEVEL + 18) {
                id = stoneId;
              } else {
                id = grassId;
              }
            } else if (depth <= 3) {
              if (isDesert) {
                id = depth <= 2 ? sandId : sandstoneId;
              } else if (surfaceY <= SEA_LEVEL + 1 && !isSwamp) {
                id = sandId;
              } else if (surfaceY >= SEA_LEVEL + 18) {
                id = stoneId;
              } else {
                id = dirtId;
              }
            } else {
              // Check cave carving using seamless 2x2x2 trilinearly interpolated lattice before ore hashing
              let isCave = false;
              if (y > 2 && y < SEA_LEVEL - 1) {
                const gy = (y - 2) >> 1;
                const fy = (y - 2) & 1;
                const b0 = gy * 81 + caveXZBase;
                const v00 = fx ? 0.5 * (caveLat[b0] + caveLat[b0 + 1]) : caveLat[b0];
                const c0 = fz
                  ? 0.5 * (v00 + (fx ? 0.5 * (caveLat[b0 + 9] + caveLat[b0 + 10]) : caveLat[b0 + 9]))
                  : v00;
                let caveVal = c0;
                if (fy) {
                  const b1 = b0 + 81;
                  const v10 = fx ? 0.5 * (caveLat[b1] + caveLat[b1 + 1]) : caveLat[b1];
                  const c1 = fz
                    ? 0.5 * (v10 + (fx ? 0.5 * (caveLat[b1 + 9] + caveLat[b1 + 10]) : caveLat[b1 + 9]))
                    : v10;
                  caveVal = 0.5 * (c0 + c1);
                }
                isCave = caveVal > 0.36;
              }
              if (isCave) {
                id = y <= 5 ? lavaId : airId;
              } else if (y > 34) {
                id = stoneId;
              } else {
                const oreVal = detailNoise.coordHash(wx * 3 + 7, y * 5 + 11, wz * 3 - 13);
                if (oreVal <= 0.916) {
                  id = y <= 18 && oreVal < 0.03 ? gravelId : y <= 14 ? deepslateId : stoneId;
                } else if (y <= 10 && oreVal > 0.988) {
                  id = diamondOreId;
                } else if (y <= 14 && oreVal > 0.982 && oreVal <= 0.988) {
                  id = emeraldOreId;
                } else if (y <= 15 && oreVal > 0.972 && oreVal <= 0.982) {
                  id = goldOreId;
                } else if (y <= 16 && oreVal > 0.960 && oreVal <= 0.972) {
                  id = redstoneOreId;
                } else if (y <= 24 && oreVal > 0.942 && oreVal <= 0.960) {
                  id = ironOreId;
                } else {
                  id = coalOreId;
                }
              }
            }
          } else {
            id = isSnowy && y === SEA_LEVEL ? iceId : waterId;
          }

          if (id !== 0) {
            blocks[(y << 8) | colOffset] = id;
          }
        }
      }
    }

    // Underwater Aquatic Flora: Coral Reefs & Swaying Kelp in lakes/oceans
    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const surfaceY = heights[(lz << 4) | lx];
        if (surfaceY >= SEA_LEVEL - 1) continue;
        const wx = startX + lx;
        const wz = startZ + lz;
        const aqH = this.detailNoise.coordHash(wx, 41, wz);
        const aboveY = surfaceY + 1;
        if (aboveY < SEA_LEVEL && blocks[blockIndex(lx, aboveY, lz)] === BlockId.Water) {
          if (aqH > 0.87) {
            const kelpH = Math.min(SEA_LEVEL - surfaceY - 1, 2 + Math.floor((aqH - 0.87) * 32));
            for (let ky = 1; ky <= kelpH; ky++) {
              blocks[blockIndex(lx, surfaceY + ky, lz)] = BlockId.Kelp;
            }
          } else if (aqH > 0.78 && aqH <= 0.83) {
            blocks[blockIndex(lx, aboveY, lz)] = aqH > 0.805 ? BlockId.CoralRed : BlockId.CoralBlue;
          }
        }
      }
    }

    // Place flora: trees (Oak, Birch, Spruce), cacti, flowers, tall grass
    const isLandmarkChunk =
      (cx === -1 && cz === -1) ||
      (cx === 1 && cz === -1) ||
      (cx === 0 && cz === -2) ||
      (cx === 2 && cz === 2) ||
      (cx === 2 && cz === -3) ||
      (cx === worldToChunk(STRONGHOLD_PORTAL_X) && cz === worldToChunk(STRONGHOLD_PORTAL_Z));

    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const wx = startX + lx;
        const wz = startZ + lz;
        const colIdx = (lz << 4) | lx;
        const surfaceY = heights[colIdx];
        const biome = biomes[colIdx];

        if (surfaceY <= SEA_LEVEL + 1 || surfaceY >= CHUNK_HEIGHT - 10) continue;

        // Keep immediate spawn clearing open (radius 5.5 around 0,0) so player never spawns in a tree
        const distOriginSq = wx * wx + wz * wz;
        const topBlock = blocks[blockIndex(lx, surfaceY, lz)] as BlockId;
        const h = this.detailNoise.coordHash(wx, 77, wz);

        if (biome === 'Desert' && topBlock === BlockId.Sand) {
          if (lx >= 1 && lx <= CHUNK_SIZE - 2 && lz >= 1 && lz <= CHUNK_SIZE - 2 && h > 0.985) {
            const cHeight = 2 + Math.floor(this.detailNoise.coordHash(wx, 19, wz) * 3);
            for (let cy = 1; cy <= cHeight; cy++) {
              if (surfaceY + cy < CHUNK_HEIGHT) {
                blocks[blockIndex(lx, surfaceY + cy, lz)] = BlockId.Cactus;
              }
            }
          }
          continue;
        }

        if (topBlock !== BlockId.Grass) continue;

        const canTree =
          !isLandmarkChunk &&
          distOriginSq > 30.25 &&
          lx >= 2 &&
          lx <= CHUNK_SIZE - 3 &&
          lz >= 2 &&
          lz <= CHUNK_SIZE - 3;

        const treeThreshold =
          biome === 'Taiga'
            ? 0.964
            : biome === 'Oak Forest'
              ? 0.968
              : biome === 'Birch Forest'
                ? 0.972
                : biome === 'Swamp'
                  ? 0.978
                  : biome === 'Plains'
                    ? 0.991
                    : 0.996;

        if (canTree && h > treeThreshold) {
          if (biome === 'Taiga') {
            this.placeSpruceTreeInChunk(blocks, lx, surfaceY + 1, lz, wx, wz);
          } else {
            const isBirch = biome === 'Birch Forest' || (biome === 'Oak Forest' && h > 0.99);
            this.placeTreeInChunk(blocks, lx, surfaceY + 1, lz, wx, wz, isBirch);
          }
        } else if (distOriginSq > 6.25 && blocks[blockIndex(lx, surfaceY + 1, lz)] === BlockId.Air) {
          if (h < 0.085) {
            blocks[blockIndex(lx, surfaceY + 1, lz)] = BlockId.TallGrass;
          } else if (h >= 0.085 && h < 0.102) {
            blocks[blockIndex(lx, surfaceY + 1, lz)] = BlockId.FlowerRed;
          } else if (h >= 0.102 && h < 0.12) {
            blocks[blockIndex(lx, surfaceY + 1, lz)] = BlockId.FlowerYellow;
          }
        }
      }
    }

    // Carve underground Lush Caves, Abandoned Mineshafts, Amethyst Geodes & Deep Dark
    placeUndergroundDungeonsInChunk(blocks, cx, cz, heights, this.detailNoise);

    if (this.geoProfile) {
      // Build real-world Google Maps features: Arrival Plaza, Routes API roads/bridges, and Places API 3D buildings
      placeGeoWorldFeaturesInChunk(blocks, cx, cz, {
        profile: this.geoProfile,
        geoRoadSet: this.geoRoadSet,
        geoLampSet: this.geoLampSet,
        getSurfaceHeightAt: (x, z) => this.getSurfaceHeightAt(x, z),
      });
    } else {
      // Place procedural landmarks (Explorer Cabin, Village Trading Post, Ruined Portal, Desert Pyramid, Stronghold, Outpost)
      placeStructuresInChunk(blocks, cx, cz, heights, biomes, this.detailNoise);
      // Carve v4.1 Underground Crypts & Boss Sanctuaries (with surface entrance shaft, Alchemy Stand & Dungeon Altar)
      carveUndergroundCryptInChunk(blocks, cx, cz, heights, this.seed);
    }

    // Apply any persisted player modifications inside this chunk in O(k)
    const hasMods = this.applyChunkModifications(cx, cz, blocks);
    return this.finalizeChunk(cx, cz, blocks, hasMods);
  }

export function generateNetherChunkImpl(this: any, cx: number, cz: number): ChunkData {
    const blocks = new Uint8Array(CHUNK_SIZE * CHUNK_HEIGHT * CHUNK_SIZE);
    const startX = cx * CHUNK_SIZE;
    const startZ = cz * CHUNK_SIZE;

    const detailNoise = this.detailNoise;
    const caveNoise = this.caveNoise;
    const airId = BlockId.Air;
    const bedrockId = BlockId.Bedrock;
    const soulSandId = BlockId.SoulSand;
    const ancientDebrisId = BlockId.AncientDebris;
    const quartzOreId = BlockId.QuartzOre;
    const glowstoneId = BlockId.Glowstone;
    const blackstoneId = BlockId.Blackstone;
    const netherrackId = BlockId.Netherrack;
    const lavaId = BlockId.Lava;

    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const wx = startX + lx;
        const wz = startZ + lz;
        const biome = this.getBiomeAt(wx, wz);
        const floorY = this.getSurfaceHeightAt(wx, wz, biome);
        const ceilNoise = this.noise.fbm2D(wx * 0.03 + 90, wz * 0.03 - 45, 2);
        const ceilY = Math.max(44, Math.min(56, Math.floor(51 + ceilNoise * 6)));
        const colOffset = (lz << 4) | lx;

        for (let y = 0; y < CHUNK_HEIGHT; y++) {
          let id: BlockId = airId;
          if (y === 0 || y === CHUNK_HEIGHT - 1) {
            id = bedrockId;
          } else if ((y === 1 || y === CHUNK_HEIGHT - 2) && detailNoise.coordHash(wx, y, wz) < 0.55) {
            id = bedrockId;
          } else if (y <= floorY || y >= ceilY) {
            // Carve dramatic Nether cavern tunnels before ore hashing
            if (y > NETHER_LAVA_LEVEL + 1 && y < ceilY - 2 && y < floorY - 1 && caveNoise.noise3D(wx * 0.06, y * 0.08, wz * 0.06) > 0.34) {
              id = airId;
            } else {
              const oreH = detailNoise.coordHash(wx * 3 + 5, y * 5 + 13, wz * 3 - 7);
              if (y === floorY && biome === 'Soul Valley' && floorY <= NETHER_LAVA_LEVEL + 6) {
                id = soulSandId;
              } else if (y === floorY && floorY <= NETHER_LAVA_LEVEL + 2 && oreH < 0.45) {
                id = soulSandId;
              } else if (y >= 5 && y <= 18 && oreH > 0.986) {
                id = ancientDebrisId;
              } else if (oreH > 0.955) {
                id = quartzOreId;
              } else if (oreH > 0.946 && y < 38) {
                id = glowstoneId;
              } else if (y <= 14 && oreH < 0.16) {
                id = blackstoneId;
              } else {
                id = netherrackId;
              }
            }
          } else if (y <= NETHER_LAVA_LEVEL) {
            id = lavaId;
          }
          if (id !== 0) {
            blocks[(y << 8) | colOffset] = id;
          }
        }

        // Glowstone ceiling clusters hanging into caverns
        const glowH = detailNoise.coordHash(wx, 31, wz);
        if (glowH > 0.975 && ceilY > 44 && ceilY < 56) {
          const drop = 2 + Math.floor((glowH - 0.975) * 120);
          for (let dy = 1; dy <= Math.min(4, drop); dy++) {
            const gy = ceilY - dy;
            if (gy > floorY + 4) {
              blocks[(gy << 8) | colOffset] = glowstoneId;
            }
          }
        }
      }
    }

    // Nether Fortress Citadel in chunk (1, 0) — Boss Courtyard & Blaze Spires!
    if (cx === 1 && cz === 0) {
      const setLocal = (lx: number, y: number, lz: number, id: BlockId) => {
        if (lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE || y < 1 || y >= CHUNK_HEIGHT - 2) return;
        blocks[blockIndex(lx, y, lz)] = id;
      };
      const deckY = 23;
      // Carve dramatic Lava ocean beneath the Citadel deck + clear boss courtyard above
      for (let lz = 2; lz <= 13; lz++) {
        for (let lx = 2; lx <= 13; lx++) {
          for (let y = 9; y <= deckY - 1; y++) {
            setLocal(lx, y, lz, y <= NETHER_LAVA_LEVEL ? BlockId.Lava : BlockId.Air);
          }
          for (let y = deckY + 1; y <= deckY + 12; y++) {
            setLocal(lx, y, lz, BlockId.Air);
          }
          setLocal(lx, deckY, lz, BlockId.NetherBricks);
          const isCorner = (lx === 2 || lx === 13) && (lz === 2 || lz === 13);
          const isEdge = lx === 2 || lx === 13 || lz === 2 || lz === 13;
          if (isCorner) {
            for (let y = 6; y <= deckY + 5; y++) {
              setLocal(lx, y, lz, BlockId.NetherBricks);
            }
            setLocal(lx, deckY + 6, lz, BlockId.Glowstone);
          } else if (isEdge && (lx + lz) % 2 === 0 && !(lx === 2 && lz >= 6 && lz <= 9)) {
            setLocal(lx, deckY + 1, lz, BlockId.NetherBricks);
          }
        }
      }
      // Bridge walkway extending toward Nether Spawn (-X)
      for (let lx = 0; lx <= 2; lx++) {
        for (let lz = 6; lz <= 9; lz++) {
          setLocal(lx, deckY, lz, BlockId.NetherBricks);
          for (let y = deckY + 1; y <= deckY + 5; y++) {
            setLocal(lx, y, lz, BlockId.Air);
          }
        }
      }
      setLocal(8, deckY + 1, 8, BlockId.Chest);
      setLocal(6, deckY + 1, 6, BlockId.Lantern);
      setLocal(10, deckY + 1, 6, BlockId.Lantern);
      setLocal(6, deckY + 1, 10, BlockId.Lantern);
      setLocal(10, deckY + 1, 10, BlockId.Lantern);
    }

    // Nether Bastion Remnant in chunk (1, 1) — Blackstone Walls, Gilded Blackstone & Piglin Gold Vault!
    if (cx === 1 && cz === 1) {
      const setLocal = (lx: number, y: number, lz: number, id: BlockId) => {
        if (lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE || y < 1 || y >= CHUNK_HEIGHT - 2) return;
        blocks[blockIndex(lx, y, lz)] = id;
      };
      const deckY = 21;
      for (let lz = 2; lz <= 13; lz++) {
        for (let lx = 2; lx <= 13; lx++) {
          for (let y = deckY + 1; y <= deckY + 9; y++) {
            setLocal(lx, y, lz, BlockId.Air);
          }
          setLocal(lx, deckY, lz, (lx + lz) % 5 === 0 ? BlockId.GildedBlackstone : BlockId.Blackstone);
          const onWall = lx === 2 || lx === 13 || lz === 2 || lz === 13;
          if (onWall) {
            for (let dy = 1; dy <= 6; dy++) {
              const isGate = lz === 2 && lx >= 6 && lx <= 9 && dy <= 3;
              if (!isGate) {
                setLocal(lx, deckY + dy, lz, (lx + dy + lz) % 7 === 0 ? BlockId.GildedBlackstone : BlockId.Blackstone);
              }
            }
          }
        }
      }
      // Central Gold Vault + Ancient Debris trophy + Smithing Table + Bastion Chest
      setLocal(7, deckY + 1, 8, BlockId.GoldBlock);
      setLocal(8, deckY + 1, 8, BlockId.GoldBlock);
      setLocal(7, deckY + 2, 8, BlockId.AncientDebris);
      setLocal(9, deckY + 1, 8, BlockId.Chest);
      setLocal(6, deckY + 1, 8, BlockId.SmithingTable);
      setLocal(4, deckY + 2, 4, BlockId.Lantern);
      setLocal(11, deckY + 2, 11, BlockId.Lantern);
    }

    // Apply persisted Nether modifications in O(k)
    const hasMods = this.applyChunkModifications(cx, cz, blocks);
    return this.finalizeChunk(cx, cz, blocks, hasMods);
  }

  /**
   * Generates a floating End Stone island hovering above the cosmic void, ringed by
   * 6 towering Obsidian Pillars (for End Crystals), a central Bedrock Exit Fountain,
   * and a guaranteed-safe Obsidian Arrival Platform at (0, END_ISLAND_BASE_Y, 24).
   */
export function generateEndChunkImpl(this: any, cx: number, cz: number): ChunkData {
    const blocks = new Uint8Array(CHUNK_SIZE * CHUNK_HEIGHT * CHUNK_SIZE);
    const startX = cx * CHUNK_SIZE;
    const startZ = cz * CHUNK_SIZE;
    const setLocal = (lx: number, y: number, lz: number, id: BlockId) => {
      if (lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE || y < 0 || y >= CHUNK_HEIGHT) return;
      blocks[blockIndex(lx, y, lz)] = id;
    };

    let maxNonAirY = 1;
    const pillars = computeEndPillarPositions(END_ISLAND_BASE_Y);

    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const wx = startX + lx;
        const wz = startZ + lz;
        const dist = Math.hypot(wx, wz);
        const edgeWarp = this.noise.fbm2D(wx * 0.05, wz * 0.05, 2) * 4.5;
        const effectiveRadius = END_ISLAND_RADIUS + edgeWarp;

        if (dist <= effectiveRadius) {
          const topY = this.getSurfaceHeightAt(wx, wz);
          const norm = Math.max(0, 1 - dist / Math.max(1, effectiveRadius));
          const underNoise = this.detailNoise.fbm2D(wx * 0.09, wz * 0.09, 2) * 3.5;
          const thickness = Math.max(2, Math.floor(3 + Math.pow(norm, 0.72) * 14 + underNoise));
          const bottomY = Math.max(4, topY - thickness);

          for (let y = bottomY; y <= topY; y++) {
            setLocal(lx, y, lz, BlockId.EndStone);
          }
          if (topY > maxNonAirY) maxNonAirY = topY;
        }

        // Outer Purpur chorus-ruin stepping stones in distance
        if (dist > END_ISLAND_RADIUS + 14 && dist < END_ISLAND_RADIUS + 26) {
          const islandH = this.detailNoise.fbm2D(wx * 0.06 + 41, wz * 0.06 - 29, 2);
          if (islandH > 0.34) {
            const topY = END_ISLAND_BASE_Y + Math.floor((islandH - 0.34) * 18);
            for (let y = Math.max(14, topY - 4); y <= topY; y++) {
              setLocal(lx, y, lz, y === topY && (wx + wz) % 3 === 0 ? BlockId.PurpurBlock : BlockId.EndStone);
            }
            if (topY > maxNonAirY) maxNonAirY = topY;
          }
        }
      }
    }

    // Stamp the 6 towering Obsidian Pillars + Bedrock Crystal pedestals
    for (const p of pillars) {
      const r = p.radius;
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (r >= 2 && Math.abs(dx) === r && Math.abs(dz) === r) continue;
          const wx = p.x + dx;
          const wz = p.z + dz;
          if (worldToChunk(wx) !== cx || worldToChunk(wz) !== cz) continue;
          const lx = worldToLocal(wx);
          const lz = worldToLocal(wz);
          const floorY = Math.max(12, this.getSurfaceHeightAt(wx, wz) - 2);
          for (let y = floorY; y <= p.topY; y++) {
            setLocal(lx, y, lz, BlockId.Obsidian);
          }
          if (dx === 0 && dz === 0) {
            setLocal(lx, p.topY + 1, lz, BlockId.Bedrock);
          }
          // Subtle Purpur crown corners on caged spires
          if (p.caged && Math.abs(dx) === r && Math.abs(dz) === 0) {
            setLocal(lx, p.topY + 1, lz, BlockId.PurpurBlock);
            setLocal(lx, p.topY + 2, lz, BlockId.PurpurBlock);
          }
          if (p.topY + 3 > maxNonAirY) maxNonAirY = Math.min(CHUNK_HEIGHT - 1, p.topY + 3);
        }
      }
    }

    // Central Bedrock Exit Fountain at (0, END_ISLAND_BASE_Y, 0)
    for (let dz = -2; dz <= 2; dz++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (Math.abs(dx) === 2 && Math.abs(dz) === 2) continue;
        if (worldToChunk(dx) !== cx || worldToChunk(dz) !== cz) continue;
        const lx = worldToLocal(dx);
        const lz = worldToLocal(dz);
        const isRim = Math.abs(dx) === 2 || Math.abs(dz) === 2;
        setLocal(lx, END_ISLAND_BASE_Y, lz, BlockId.Bedrock);
        setLocal(lx, END_ISLAND_BASE_Y + 1, lz, isRim ? BlockId.Bedrock : BlockId.Air);
        for (let y = END_ISLAND_BASE_Y + 2; y <= END_ISLAND_BASE_Y + 6; y++) {
          setLocal(lx, y, lz, BlockId.Air);
        }
        if (dx === 0 && dz === 0) {
          for (let dy = 1; dy <= 3; dy++) {
            setLocal(lx, END_ISLAND_BASE_Y + dy, lz, BlockId.Bedrock);
          }
        }
        if ((Math.abs(dx) === 1 && dz === 0) || (dx === 0 && Math.abs(dz) === 1)) {
          setLocal(lx, END_ISLAND_BASE_Y + 3, lz, BlockId.Torch);
        }
        if (END_ISLAND_BASE_Y + 6 > maxNonAirY) maxNonAirY = END_ISLAND_BASE_Y + 6;
      }
    }

    // Guaranteed-safe Obsidian Arrival Platform at (0, END_ISLAND_BASE_Y, END_ARRIVAL_Z)
    for (let dz = -2; dz <= 2; dz++) {
      for (let dx = -2; dx <= 2; dx++) {
        const wx = dx;
        const wz = END_ARRIVAL_Z + dz;
        if (worldToChunk(wx) !== cx || worldToChunk(wz) !== cz) continue;
        const lx = worldToLocal(wx);
        const lz = worldToLocal(wz);
        setLocal(lx, END_ISLAND_BASE_Y, lz, BlockId.Obsidian);
        for (let dy = 1; dy <= 4; dy++) {
          setLocal(lx, END_ISLAND_BASE_Y + dy, lz, BlockId.Air);
        }
        if (Math.abs(dx) === 2 && Math.abs(dz) === 2) {
          setLocal(lx, END_ISLAND_BASE_Y + 1, lz, BlockId.PurpurBlock);
          setLocal(lx, END_ISLAND_BASE_Y + 2, lz, BlockId.Lantern);
        }
        if (END_ISLAND_BASE_Y + 4 > maxNonAirY) maxNonAirY = END_ISLAND_BASE_Y + 4;
      }
    }

    // Apply persisted End modifications in O(k)
    const hasMods = this.applyChunkModifications(cx, cz, blocks);
    return this.finalizeChunk(cx, cz, blocks, hasMods);
  }

export function placeSpruceTreeInChunkImpl(this: any, 
    blocks: Uint8Array,
    lx: number,
    baseY: number,
    lz: number,
    wx: number,
    wz: number,
  ): void {
    const trunkH = 6 + Math.floor(this.detailNoise.coordHash(wx, 129, wz) * 3);
    // Conical pine tiers
    for (let dy = 2; dy <= trunkH + 1; dy++) {
      const y = baseY + dy;
      if (y < 0 || y >= CHUNK_HEIGHT) continue;
      const radius = dy >= trunkH + 1 ? 0 : dy >= trunkH - 1 ? 1 : dy % 2 === 0 ? 2 : 1;
      for (let dz = -radius; dz <= radius; dz++) {
        for (let dx = -radius; dx <= radius; dx++) {
          if (radius === 2 && Math.abs(dx) === 2 && Math.abs(dz) === 2) continue;
          const nx = lx + dx;
          const nz = lz + dz;
          if (nx < 0 || nx >= CHUNK_SIZE || nz < 0 || nz >= CHUNK_SIZE) continue;
          if (blocks[blockIndex(nx, y, nz)] === BlockId.Air) {
            blocks[blockIndex(nx, y, nz)] = BlockId.SpruceLeaves;
          }
        }
      }
    }
    for (let dy = 0; dy < trunkH; dy++) {
      const y = baseY + dy;
      if (y < CHUNK_HEIGHT) {
        blocks[blockIndex(lx, y, lz)] = BlockId.SpruceLog;
      }
    }
  }

export function placeTreeInChunkImpl(this: any, 
    blocks: Uint8Array,
    lx: number,
    baseY: number,
    lz: number,
    wx: number,
    wz: number,
    isBirch: boolean,
  ): void {
    const trunkH = 4 + Math.floor(this.detailNoise.coordHash(wx, 123, wz) * 3);
    const logId = isBirch ? BlockId.BirchLog : BlockId.OakLog;
    const leafId = isBirch ? BlockId.BirchLeaves : BlockId.OakLeaves;

    // Leaves crown
    for (let dy = trunkH - 2; dy <= trunkH + 1; dy++) {
      const radius = dy >= trunkH ? 1 : 2;
      const y = baseY + dy;
      if (y < 0 || y >= CHUNK_HEIGHT) continue;
      for (let dz = -radius; dz <= radius; dz++) {
        for (let dx = -radius; dx <= radius; dx++) {
          if (Math.abs(dx) === radius && Math.abs(dz) === radius && (dy === trunkH + 1 || (dx + dz) % 2 === 0)) {
            continue;
          }
          const nx = lx + dx;
          const nz = lz + dz;
          if (nx < 0 || nx >= CHUNK_SIZE || nz < 0 || nz >= CHUNK_SIZE) continue;
          if (blocks[blockIndex(nx, y, nz)] === BlockId.Air) {
            blocks[blockIndex(nx, y, nz)] = leafId;
          }
        }
      }
    }

    // Trunk
    for (let dy = 0; dy < trunkH; dy++) {
      const y = baseY + dy;
      if (y < CHUNK_HEIGHT) {
        blocks[blockIndex(lx, y, lz)] = logId;
      }
    }
  }

