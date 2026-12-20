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

export function runOpaqueGreedyPass(
  startX: number,
  startZ: number,
  centerBlocks: Uint8Array,
  lightGrid: ChunkLightGrid,
  isNether: boolean,
  maxY: number,
  sliceLo: number,
  sliceHi: number,
  opaque: TypedMeshBuilder,
): void {
  const chunkSize = CHUNK_SIZE;
  const chunkHeight = CHUNK_HEIGHT;
  const flagsLut = BLOCK_FLAGS_LUT;
  const fullOpaqueBit = BFLAG_FULL_OPAQUE_CUBE;
  const emissionLut = BLOCK_EMISSION_LUT;
  const faceTileLut = FACE_TILE_LUT;
  const faces = FACES;
  const aoCurve = AO_CURVE;
  const tileU0 = TILE_U0;
  const tileV0 = TILE_V0;
  const tileUSpan = TILE_USPAN;
  const tileVSpan = TILE_VSPAN;
  const tintRgb = TINT_RGB;
  const lightHalo = LIGHT_HALO;
  const lightGridW = LIGHT_GRID_W;
  const lightGridSlice = LIGHT_GRID_SLICE;
  const padOpaque = PADDED_OPAQUE;
  const greedyMask = GREEDY_MASK;
  const greedyTile = GREEDY_TILE;
  const greedyLight = GREEDY_LIGHT;
  const greedySky = GREEDY_SKY;
  const greedyAo = GREEDY_AO;
  const greedyEmissive = GREEDY_EMISSIVE;
  const greedyFoliage = GREEDY_FOLIAGE;
  const grassId = BlockId.Grass;

  const skyLevels = lightGrid.skyLevels;
  const blockLevels = lightGrid.levels;
  const lightR = lightGrid.lightR;
  const lightG = lightGrid.lightG;
  const lightB = lightGrid.lightB;
  const hasBlockLight = lightGrid.hasBlockLight;
  const topSkyValue = isNether ? 5 : 15;
  const sliceCountH = maxY + 1;

  for (let fi = 0; fi < 6; fi++) {
    const face = faces[fi];
    const isYFace = fi === 0 || fi === 1;
    const isXFace = fi === 2 || fi === 3;
    const isTop = fi === 0;
    const isBottom = fi === 1;
    const checkSkyGrad = !isBottom;
    const dirX = face.dir[0];
    const dirY = face.dir[1];
    const dirZ = face.dir[2];
    const faceShade = face.shade;

    // Precomputed flat strides inside PADDED_OPAQUE (18x66x18) and lightGrid (24x64x24)
    const pDir = dirX + dirZ * PADDED_W + dirY * PADDED_SLICE;
    const pU = face.uAxis[0] + face.uAxis[2] * PADDED_W + face.uAxis[1] * PADDED_SLICE;
    const pV = face.vAxis[0] + face.vAxis[2] * PADDED_W + face.vAxis[1] * PADDED_SLICE;
    const pNegU = -pU;
    const pNegV = -pV;
    const pD0 = pNegU + pNegV;
    const pD1 = pU + pNegV;
    const pD2 = pU + pV;
    const pD3 = pNegU + pV;

    const lU = face.uAxis[0] + face.uAxis[2] * lightGridW + face.uAxis[1] * lightGridSlice;
    const lV = face.vAxis[0] + face.vAxis[2] * lightGridW + face.vAxis[1] * lightGridSlice;
    const lNegU = -lU;
    const lNegV = -lV;
    const lD0 = lNegU + lNegV;
    const lD1 = lU + lNegV;
    const lD2 = lU + lV;
    const lD3 = lNegU + lV;

    // Corner offsets for direct non-uniform emission without array indexing
    const c0x = face.corners[0][0], c0y = face.corners[0][1], c0z = face.corners[0][2];
    const c1x = face.corners[1][0], c1y = face.corners[1][1], c1z = face.corners[1][2];
    const c2x = face.corners[2][0], c2y = face.corners[2][1], c2z = face.corners[2][2];
    const c3x = face.corners[3][0], c3y = face.corners[3][1], c3z = face.corners[3][2];

    const dLimit = isYFace ? sliceCountH : chunkSize;
    const uLimit = chunkSize;
    const vLimit = isYFace ? chunkSize : sliceCountH;

    // Constant per-u strides in centerBlocks, PADDED_OPAQUE, and lightGrid
    const cStep = isXFace ? 16 : 1;
    const pStep = isXFace ? PADDED_W : 1;
    const lStep = isXFace ? lightGridW : 1;

    for (let d = 0; d < dLimit; d++) {
      if (isYFace) {
        const yBit = d < 32 ? sliceLo & (1 << d) : sliceHi & (1 << (d - 32));
        if (yBit === 0) continue;
      }

      // Note: greedyMask is guaranteed all-zeros entering every slice because the greedy sweep clears every written cell!
      let anyFaceInSlice = false;

      for (let v = 0; v < vLimit; v++) {
        if (!isYFace) {
          const yBit = v < 32 ? sliceLo & (1 << v) : sliceHi & (1 << (v - 32));
          if (yBit === 0) continue;
        }
        const rowOff = v * uLimit;
        const y = isYFace ? d : v;
        const nly = y + dirY;
        const yInLightBounds = nly >= 0 && nly < chunkHeight;
        const outOfBoundsSky = nly >= chunkHeight ? topSkyValue : 0;
        const hasVBelow = isYFace ? yInLightBounds : y > 0;
        const hasVAbove = isYFace ? yInLightBounds : y < chunkHeight - 1;
        const yOff = y << 8;
        const pY = (y + 1) * PADDED_SLICE;
        const lNY = yInLightBounds ? nly * lightGridSlice : 0;

        let cIdx: number;
        let pN: number;
        let lN: number;
        if (isYFace) {
          cIdx = yOff | (v << 4);
          pN = pY + (v + 1) * PADDED_W + 1 + pDir;
          lN = yInLightBounds ? lNY + (v + dirZ + lightHalo) * lightGridW + (dirX + lightHalo) : -1;
        } else if (isXFace) {
          cIdx = yOff | d;
          pN = pY + PADDED_W + (d + 1) + pDir;
          lN = yInLightBounds ? lNY + (dirZ + lightHalo) * lightGridW + (d + dirX + lightHalo) : -1;
        } else {
          cIdx = yOff | (d << 4);
          pN = pY + (d + 1) * PADDED_W + 1 + pDir;
          lN = yInLightBounds ? lNY + (d + dirZ + lightHalo) * lightGridW + (dirX + lightHalo) : -1;
        }

        for (let u = 0; u < uLimit; u++, cIdx += cStep, pN += pStep, lN += lStep) {
          const id = centerBlocks[cIdx];
          if ((flagsLut[id] & fullOpaqueBit) === 0) continue;

          // Branchless padded-halo occlusion check
          if (padOpaque[pN] === 1) continue;

          const tile = faceTileLut[(id << 3) | fi];
          const isEmissive = emissionLut[id] > 0;

          if (isEmissive) {
            const cell = rowOff + u;
            greedyMask[cell] = ((tile & 0xff) << 12) | (15 << 8) | (15 << 4) | (3 << 2) | 2 | 1;
            greedyTile[cell] = tile;
            greedyLight[cell] = 15;
            greedySky[cell] = 15;
            greedyAo[cell] = 3;
            greedyEmissive[cell] = 1;
            greedyFoliage[cell] = 0;
            anyFaceInSlice = true;
            continue;
          }

          const foliageTint = isTop && id === grassId;

          // Sample the 8 shared surrounding opaque neighbors ONCE (4 sides + 4 diagonals, zero branches!)
          const sU0 = padOpaque[pN + pNegU];
          const sU1 = padOpaque[pN + pU];
          const sV0 = padOpaque[pN + pNegV];
          const sV1 = padOpaque[pN + pV];
          const d0 = padOpaque[pN + pD0];
          const d1 = padOpaque[pN + pD1];
          const d2 = padOpaque[pN + pD2];
          const d3 = padOpaque[pN + pD3];

          const ao0 = sU0 & sV0 ? 0 : 3 - sU0 - sV0 - d0;
          const ao1 = sU1 & sV0 ? 0 : 3 - sU1 - sV0 - d1;
          const ao2 = sU1 & sV1 ? 0 : 3 - sU1 - sV1 - d2;
          const ao3 = sU0 & sV1 ? 0 : 3 - sU0 - sV1 - d3;

          const faceSky = yInLightBounds ? skyLevels[lN] : outOfBoundsSky;
          const faceLight = hasBlockLight && yInLightBounds ? blockLevels[lN] : 0;

          // Read the 8 neighbor skylight values once from flat skyLevels
          let skyU0 = 0, skyU1 = 0, skyV0 = 0, skyV1 = 0;
          let skyD0 = 0, skyD1 = 0, skyD2 = 0, skyD3 = 0;
          if (yInLightBounds) {
            if (sU0 === 0) skyU0 = skyLevels[lN + lNegU];
            if (sU1 === 0) skyU1 = skyLevels[lN + lU];
            if (hasVBelow) {
              if (sV0 === 0) skyV0 = skyLevels[lN + lNegV];
              if (d0 === 0) skyD0 = skyLevels[lN + lD0];
              if (d1 === 0) skyD1 = skyLevels[lN + lD1];
            }
            if (hasVAbove) {
              if (sV1 === 0) skyV1 = skyLevels[lN + lV];
              if (d2 === 0) skyD2 = skyLevels[lN + lD2];
              if (d3 === 0) skyD3 = skyLevels[lN + lD3];
            } else if (!isYFace) {
              if (sV1 === 0) skyV1 = topSkyValue;
              if (d2 === 0) skyD2 = topSkyValue;
              if (d3 === 0) skyD3 = topSkyValue;
            }
          } else if (outOfBoundsSky > 0) {
            if (sU0 === 0) skyU0 = outOfBoundsSky;
            if (sU1 === 0) skyU1 = outOfBoundsSky;
            if (sV0 === 0) skyV0 = outOfBoundsSky;
            if (sV1 === 0) skyV1 = outOfBoundsSky;
            if (d0 === 0) skyD0 = outOfBoundsSky;
            if (d1 === 0) skyD1 = outOfBoundsSky;
            if (d2 === 0) skyD2 = outOfBoundsSky;
            if (d3 === 0) skyD3 = outOfBoundsSky;
          }

          // Check block light neighbors ONLY if this chunk has any emissives!
          let blU0 = 0, blU1 = 0, blV0 = 0, blV1 = 0;
          let blD0 = 0, blD1 = 0, blD2 = 0, blD3 = 0;
          let anyBl = faceLight > 0;
          if (hasBlockLight && yInLightBounds) {
            if (sU0 === 0) { blU0 = blockLevels[lN + lNegU]; if (blU0 > 0) anyBl = true; }
            if (sU1 === 0) { blU1 = blockLevels[lN + lU]; if (blU1 > 0) anyBl = true; }
            if (hasVBelow) {
              if (sV0 === 0) { blV0 = blockLevels[lN + lNegV]; if (blV0 > 0) anyBl = true; }
              if (d0 === 0) { blD0 = blockLevels[lN + lD0]; if (blD0 > 0) anyBl = true; }
              if (d1 === 0) { blD1 = blockLevels[lN + lD1]; if (blD1 > 0) anyBl = true; }
            }
            if (hasVAbove) {
              if (sV1 === 0) { blV1 = blockLevels[lN + lV]; if (blV1 > 0) anyBl = true; }
              if (d2 === 0) { blD2 = blockLevels[lN + lD2]; if (blD2 > 0) anyBl = true; }
              if (d3 === 0) { blD3 = blockLevels[lN + lD3]; if (blD3 > 0) anyBl = true; }
            }
          }

          // Determine if all 4 corners are identical -> eligible for 2D greedy rectangle merging!
          let isUniformSurface = !anyBl && ao0 === ao1 && ao0 === ao2 && ao0 === ao3;
          if (isUniformSurface && checkSkyGrad) {
            if (
              (sU0 === 0 && skyU0 !== faceSky) ||
              (sU1 === 0 && skyU1 !== faceSky) ||
              (sV0 === 0 && skyV0 !== faceSky) ||
              (sV1 === 0 && skyV1 !== faceSky) ||
              (d0 === 0 && skyD0 !== faceSky) ||
              (d1 === 0 && skyD1 !== faceSky) ||
              (d2 === 0 && skyD2 !== faceSky) ||
              (d3 === 0 && skyD3 !== faceSky)
            ) {
              isUniformSurface = false;
            }
          }

          const lx = isXFace ? d : u;
          const lz = isYFace ? v : isXFace ? u : d;

          if (isUniformSurface) {
            // Grass tops merge cleanly inside each 4x4 organic foliage patch (16x fewer meadow triangles)
            const foliagePatchBits = foliageTint
              ? (1 << 20) | ((((lx >> 2) & 3) | (((lz >> 2) & 3) << 2)) << 21)
              : 0;
            const cell = rowOff + u;
            greedyMask[cell] =
              foliagePatchBits |
              ((tile & 0xff) << 12) |
              ((faceSky & 0xf) << 4) |
              ((ao0 & 0x3) << 2) |
              1;
            greedyTile[cell] = tile;
            greedyLight[cell] = 0;
            greedySky[cell] = faceSky;
            greedyAo[cell] = ao0;
            greedyEmissive[cell] = 0;
            greedyFoliage[cell] = foliageTint ? 1 : 0;
            anyFaceInSlice = true;
            continue;
          }

          // NON-UNIFORM FACE: Emit directly using ALREADY-LOADED AO + Sky + BlockLight registers (ZERO recomputation!)
          const wx = startX + lx;
          const wz = startZ + lz;
          const t = tile & 255;
          const u0 = tileU0[t];
          const v0 = tileV0[t];
          const uSpan = tileUSpan[t];
          const vSpan = tileVSpan[t];

          const o0u = sU0 === 0, o0v = sV0 === 0, o0d = (o0u || o0v) && d0 === 0;
          const c0Inv = 1 / (1 + (o0u ? 1 : 0) + (o0v ? 1 : 0) + (o0d ? 1 : 0));
          const cSky0 = (faceSky + (o0u ? skyU0 : 0) + (o0v ? skyV0 : 0) + (o0d ? skyD0 : 0)) * c0Inv;

          const o1u = sU1 === 0, o1v = o0v, o1d = (o1u || o1v) && d1 === 0;
          const c1Inv = 1 / (1 + (o1u ? 1 : 0) + (o1v ? 1 : 0) + (o1d ? 1 : 0));
          const cSky1 = (faceSky + (o1u ? skyU1 : 0) + (o1v ? skyV0 : 0) + (o1d ? skyD1 : 0)) * c1Inv;

          const o2u = o1u, o2v = sV1 === 0, o2d = (o2u || o2v) && d2 === 0;
          const c2Inv = 1 / (1 + (o2u ? 1 : 0) + (o2v ? 1 : 0) + (o2d ? 1 : 0));
          const cSky2 = (faceSky + (o2u ? skyU1 : 0) + (o2v ? skyV1 : 0) + (o2d ? skyD2 : 0)) * c2Inv;

          const o3u = o0u, o3v = o2v, o3d = (o3u || o3v) && d3 === 0;
          const c3Inv = 1 / (1 + (o3u ? 1 : 0) + (o3v ? 1 : 0) + (o3d ? 1 : 0));
          const cSky3 = (faceSky + (o3u ? skyU0 : 0) + (o3v ? skyV1 : 0) + (o3d ? skyD3 : 0)) * c3Inv;

          const fAo0 = aoCurve[ao0];
          const fAo1 = aoCurve[ao1];
          const fAo2 = aoCurve[ao2];
          const fAo3 = aoCurve[ao3];

          let cBl0 = 0, cBl1 = 0, cBl2 = 0, cBl3 = 0;
          let r0 = 0, g0 = 0, b0 = 0;
          let r1 = 0, g1 = 0, b1 = 0;
          let r2 = 0, g2 = 0, b2 = 0;
          let r3 = 0, g3 = 0, b3 = 0;

          if (anyBl && yInLightBounds) {
            cBl0 = (faceLight + (o0u ? blU0 : 0) + (o0v ? blV0 : 0) + (o0d ? blD0 : 0)) * c0Inv;
            cBl1 = (faceLight + (o1u ? blU1 : 0) + (o1v ? blV0 : 0) + (o1d ? blD1 : 0)) * c1Inv;
            cBl2 = (faceLight + (o2u ? blU1 : 0) + (o2v ? blV1 : 0) + (o2d ? blD2 : 0)) * c2Inv;
            cBl3 = (faceLight + (o3u ? blU0 : 0) + (o3v ? blV1 : 0) + (o3d ? blD3 : 0)) * c3Inv;

            const fR = lightR[lN], fG = lightG[lN], fB = lightB[lN];
            const rU0 = o0u ? lightR[lN + lNegU] : 0, gU0 = o0u ? lightG[lN + lNegU] : 0, bU0 = o0u ? lightB[lN + lNegU] : 0;
            const rU1 = o1u ? lightR[lN + lU] : 0, gU1 = o1u ? lightG[lN + lU] : 0, bU1 = o1u ? lightB[lN + lU] : 0;
            const rV0 = hasVBelow && o0v ? lightR[lN + lNegV] : 0, gV0 = hasVBelow && o0v ? lightG[lN + lNegV] : 0, bV0 = hasVBelow && o0v ? lightB[lN + lNegV] : 0;
            const rV1 = hasVAbove && o2v ? lightR[lN + lV] : 0, gV1 = hasVAbove && o2v ? lightG[lN + lV] : 0, bV1 = hasVAbove && o2v ? lightB[lN + lV] : 0;

            if (cBl0 > 0.01) {
              const rd = hasVBelow && o0d ? lightR[lN + lD0] : 0;
              const gd = hasVBelow && o0d ? lightG[lN + lD0] : 0;
              const bd = hasVBelow && o0d ? lightB[lN + lD0] : 0;
              r0 = (fR + rU0 + rV0 + rd) * c0Inv;
              g0 = (fG + gU0 + gV0 + gd) * c0Inv;
              b0 = (fB + bU0 + bV0 + bd) * c0Inv;
            }
            if (cBl1 > 0.01) {
              const rd = hasVBelow && o1d ? lightR[lN + lD1] : 0;
              const gd = hasVBelow && o1d ? lightG[lN + lD1] : 0;
              const bd = hasVBelow && o1d ? lightB[lN + lD1] : 0;
              r1 = (fR + rU1 + rV0 + rd) * c1Inv;
              g1 = (fG + gU1 + gV0 + gd) * c1Inv;
              b1 = (fB + bU1 + bV0 + bd) * c1Inv;
            }
            if (cBl2 > 0.01) {
              const rd = hasVAbove && o2d ? lightR[lN + lD2] : 0;
              const gd = hasVAbove && o2d ? lightG[lN + lD2] : 0;
              const bd = hasVAbove && o2d ? lightB[lN + lD2] : 0;
              r2 = (fR + rU1 + rV1 + rd) * c2Inv;
              g2 = (fG + gU1 + gV1 + gd) * c2Inv;
              b2 = (fB + bU1 + bV1 + bd) * c2Inv;
            }
            if (cBl3 > 0.01) {
              const rd = hasVAbove && o3d ? lightR[lN + lD3] : 0;
              const gd = hasVAbove && o3d ? lightG[lN + lD3] : 0;
              const bd = hasVAbove && o3d ? lightB[lN + lD3] : 0;
              r3 = (fR + rU0 + rV1 + rd) * c3Inv;
              g3 = (fG + gU0 + gV1 + gd) * c3Inv;
              b3 = (fB + bU0 + bV1 + bd) * c3Inv;
            }
          }

          const lMax0 = cSky0 > cBl0 ? cSky0 : cBl0;
          const lMax1 = cSky1 > cBl1 ? cSky1 : cBl1;
          const lMax2 = cSky2 > cBl2 ? cSky2 : cBl2;
          const lMax3 = cSky3 > cBl3 ? cSky3 : cBl3;
          const lum0 = fAo0 * (0.52 + 0.48 * (lMax0 * (1 / 15)));
          const lum1 = fAo1 * (0.52 + 0.48 * (lMax1 * (1 / 15)));
          const lum2 = fAo2 * (0.52 + 0.48 * (lMax2 * (1 / 15)));
          const lum3 = fAo3 * (0.52 + 0.48 * (lMax3 * (1 / 15)));

          opaque.ensureVertices(4);
          const baseVertex = opaque.vertexCount;

          computeVoxelVertexTintInto(tintRgb, faceShade, fAo0, isTop, isBottom, wx, wz, foliageTint, false, cSky0, isNether);
          if (cBl0 > 0.01) applyColoredBlockLightTintInto(tintRgb, r0, g0, b0);
          opaque.pushVertex(wx + c0x, y + c0y, wz + c0z, dirX, dirY, dirZ, 0, 0, u0, v0, uSpan, vSpan, tintRgb[0], tintRgb[1], tintRgb[2], 0);

          computeVoxelVertexTintInto(tintRgb, faceShade, fAo1, isTop, isBottom, wx, wz, foliageTint, false, cSky1, isNether);
          if (cBl1 > 0.01) applyColoredBlockLightTintInto(tintRgb, r1, g1, b1);
          opaque.pushVertex(wx + c1x, y + c1y, wz + c1z, dirX, dirY, dirZ, 1, 0, u0, v0, uSpan, vSpan, tintRgb[0], tintRgb[1], tintRgb[2], 0);

          computeVoxelVertexTintInto(tintRgb, faceShade, fAo2, isTop, isBottom, wx, wz, foliageTint, false, cSky2, isNether);
          if (cBl2 > 0.01) applyColoredBlockLightTintInto(tintRgb, r2, g2, b2);
          opaque.pushVertex(wx + c2x, y + c2y, wz + c2z, dirX, dirY, dirZ, 1, 1, u0, v0, uSpan, vSpan, tintRgb[0], tintRgb[1], tintRgb[2], 0);

          computeVoxelVertexTintInto(tintRgb, faceShade, fAo3, isTop, isBottom, wx, wz, foliageTint, false, cSky3, isNether);
          if (cBl3 > 0.01) applyColoredBlockLightTintInto(tintRgb, r3, g3, b3);
          opaque.pushVertex(wx + c3x, y + c3y, wz + c3z, dirX, dirY, dirZ, 0, 1, u0, v0, uSpan, vSpan, tintRgb[0], tintRgb[1], tintRgb[2], 0);

          opaque.pushQuadIndices(baseVertex, lum0 + lum2 < lum1 + lum3);
        }
      }

      if (!anyFaceInSlice) continue;

      // Greedy 2D rectangle sweep across the populated mask (clears every written cell back to 0!)
      for (let v = 0; v < vLimit; v++) {
        const vRow = v * uLimit;
        for (let u = 0; u < uLimit; ) {
          const cell = vRow + u;
          const key = greedyMask[cell];
          if (key === 0) {
            u++;
            continue;
          }

          let w = 1;
          while (u + w < uLimit && greedyMask[cell + w] === key) {
            w++;
          }

          let h = 1;
          outerH: while (v + h < vLimit) {
            const nextRow = (v + h) * uLimit + u;
            for (let k = 0; k < w; k++) {
              if (greedyMask[nextRow + k] !== key) {
                break outerH;
              }
            }
            h++;
          }

          for (let dv = 0; dv < h; dv++) {
            const clearRow = (v + dv) * uLimit + u;
            for (let du = 0; du < w; du++) {
              greedyMask[clearRow + du] = 0;
            }
          }

          const tile = greedyTile[cell] & 255;
          const faceLight = greedyLight[cell];
          const faceSky = greedySky[cell];
          const ao = aoCurve[greedyAo[cell]];
          const isEmissive = greedyEmissive[cell] === 1;
          const isFoliage = greedyFoliage[cell] === 1;
          const u0 = tileU0[tile];
          const v0 = tileV0[tile];
          const uSpan = tileUSpan[tile];
          const vSpan = tileVSpan[tile];

          const baseX = startX + (isXFace ? d : u);
          const baseY = isYFace ? d : v;
          const baseZ = startZ + (isYFace ? v : isXFace ? u : d);

          computeVoxelVertexTintInto(
            tintRgb,
            faceShade,
            ao,
            isTop,
            isBottom,
            baseX,
            baseZ,
            isFoliage,
            isEmissive,
            faceSky,
            isNether,
          );
          if (!isEmissive && faceLight > 0) {
            applyBlockLightTintInto(tintRgb, faceLight);
          }
          const cr = tintRgb[0];
          const cg = tintRgb[1];
          const cb = tintRgb[2];

          opaque.ensureVertices(4);
          const baseVertex = opaque.vertexCount;

          let x0: number, y0: number, z0: number;
          let x1: number, y1: number, z1: number;
          let x2: number, y2: number, z2: number;
          let x3: number, y3: number, z3: number;

          if (fi === 0) {
            x0 = baseX; y0 = baseY + 1; z0 = baseZ + h;
            x1 = baseX + w; y1 = baseY + 1; z1 = baseZ + h;
            x2 = baseX + w; y2 = baseY + 1; z2 = baseZ;
            x3 = baseX; y3 = baseY + 1; z3 = baseZ;
          } else if (fi === 1) {
            x0 = baseX; y0 = baseY; z0 = baseZ;
            x1 = baseX + w; y1 = baseY; z1 = baseZ;
            x2 = baseX + w; y2 = baseY; z2 = baseZ + h;
            x3 = baseX; y3 = baseY; z3 = baseZ + h;
          } else if (fi === 2) {
            x0 = baseX + 1; y0 = baseY; z0 = baseZ + w;
            x1 = baseX + 1; y1 = baseY; z1 = baseZ;
            x2 = baseX + 1; y2 = baseY + h; z2 = baseZ;
            x3 = baseX + 1; y3 = baseY + h; z3 = baseZ + w;
          } else if (fi === 3) {
            x0 = baseX; y0 = baseY; z0 = baseZ;
            x1 = baseX; y1 = baseY; z1 = baseZ + w;
            x2 = baseX; y2 = baseY + h; z2 = baseZ + w;
            x3 = baseX; y3 = baseY + h; z3 = baseZ;
          } else if (fi === 4) {
            x0 = baseX; y0 = baseY; z0 = baseZ + 1;
            x1 = baseX + w; y1 = baseY; z1 = baseZ + 1;
            x2 = baseX + w; y2 = baseY + h; z2 = baseZ + 1;
            x3 = baseX; y3 = baseY + h; z3 = baseZ + 1;
          } else {
            x0 = baseX + w; y0 = baseY; z0 = baseZ;
            x1 = baseX; y1 = baseY; z1 = baseZ;
            x2 = baseX; y2 = baseY + h; z2 = baseZ;
            x3 = baseX + w; y3 = baseY + h; z3 = baseZ;
          }

          opaque.pushVertex(x0, y0, z0, dirX, dirY, dirZ, 0, 0, u0, v0, uSpan, vSpan, cr, cg, cb, 0);
          opaque.pushVertex(x1, y1, z1, dirX, dirY, dirZ, w, 0, u0, v0, uSpan, vSpan, cr, cg, cb, 0);
          opaque.pushVertex(x2, y2, z2, dirX, dirY, dirZ, w, h, u0, v0, uSpan, vSpan, cr, cg, cb, 0);
          opaque.pushVertex(x3, y3, z3, dirX, dirY, dirZ, 0, h, u0, v0, uSpan, vSpan, cr, cg, cb, 0);
          opaque.pushQuadIndices(baseVertex, false);

          u += w;
        }
      }
    }
  }
}

/**
 * Pass 2B: Capped 4x4 Greedy Meshing for flat water surfaces (preserves vertex wave ripples while slashing ocean triangles ~93%).
 */
