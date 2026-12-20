import { clampByte } from '../texturePipeline';
import { TILE } from '../blocks';
import { ATLAS_GRID, ATLAS_PX, TILE_PX } from '../textureSpec';

export type MipFilterKind = 'albedo' | 'normal' | 'orm' | 'emissive';

export interface MipLevelData {
  data: Uint8Array;
  width: number;
  height: number;
}

/**
 * Downsamples an entire 16x16 texture atlas strictly within each individual tile boundary
 * (ZERO cross-tile bleeding across mip levels!).
 * - 'albedo': alpha-weighted RGB average + cutout alpha-coverage preservation (prevents distant leaves disappearing!)
 * - 'normal': averages tangent vectors and renormalizes to unit length
 * - 'orm': accurate box filter preserving Cavity AO (R), Roughness (G), Porosity (B)
 * - 'emissive': energy-preserving peak+mean blend so distant torches & lanterns remain vivid
 */
export function downsampleAtlasPerTile(
  src: Uint8Array | Uint8ClampedArray,
  srcSize: number,
  gridSize: number,
  kind: MipFilterKind,
): MipLevelData {
  const dstSize = srcSize >> 1;
  const srcTile = srcSize / gridSize;
  const dstTile = dstSize / gridSize;
  const dst = new Uint8Array(dstSize * dstSize * 4);

  for (let row = 0; row < gridSize; row++) {
    for (let col = 0; col < gridSize; col++) {
      const sOx = col * srcTile;
      const sOy = row * srcTile;
      const dOx = col * dstTile;
      const dOy = row * dstTile;

      for (let dy = 0; dy < dstTile; dy++) {
        const sy0 = sOy + dy * 2;
        const sy1 = Math.min(sOy + srcTile - 1, sy0 + 1);
        for (let dx = 0; dx < dstTile; dx++) {
          const sx0 = sOx + dx * 2;
          const sx1 = Math.min(sOx + srcTile - 1, sx0 + 1);

          const i00 = (sy0 * srcSize + sx0) * 4;
          const i10 = (sy0 * srcSize + sx1) * 4;
          const i01 = (sy1 * srcSize + sx0) * 4;
          const i11 = (sy1 * srcSize + sx1) * 4;
          const di = ((dOy + dy) * dstSize + (dOx + dx)) * 4;

          if (kind === 'normal') {
            const nx =
              (src[i00] + src[i10] + src[i01] + src[i11]) * 0.25 / 127.5 - 1.0;
            const ny =
              (src[i00 + 1] + src[i10 + 1] + src[i01 + 1] + src[i11 + 1]) * 0.25 / 127.5 - 1.0;
            const nz =
              (src[i00 + 2] + src[i10 + 2] + src[i01 + 2] + src[i11 + 2]) * 0.25 / 127.5 - 1.0;
            const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
            dst[di] = clampByte(((nx / len) * 0.5 + 0.5) * 255);
            dst[di + 1] = clampByte(((ny / len) * 0.5 + 0.5) * 255);
            dst[di + 2] = clampByte(((nz / len) * 0.5 + 0.5) * 255);
            dst[di + 3] = 255;
          } else if (kind === 'albedo') {
            const a00 = src[i00 + 3];
            const a10 = src[i10 + 3];
            const a01 = src[i01 + 3];
            const a11 = src[i11 + 3];
            const aSum = a00 + a10 + a01 + a11;
            if (aSum === 0) {
              dst[di] = 0;
              dst[di + 1] = 0;
              dst[di + 2] = 0;
              dst[di + 3] = 0;
            } else {
              // Alpha-weighted RGB prevents dark halos around cutout leaves/grass
              dst[di] = clampByte(
                (src[i00] * a00 + src[i10] * a10 + src[i01] * a01 + src[i11] * a11) / aSum,
              );
              dst[di + 1] = clampByte(
                (src[i00 + 1] * a00 + src[i10 + 1] * a10 + src[i01 + 1] * a01 + src[i11 + 1] * a11) /
                  aSum,
              );
              dst[di + 2] = clampByte(
                (src[i00 + 2] * a00 + src[i10 + 2] * a10 + src[i01 + 2] * a01 + src[i11 + 2] * a11) /
                  aSum,
              );
              const avgA = aSum * 0.25;
              // Alpha-coverage preservation for cutout foliage (leaves/flowers stay lush at distance)
              dst[di + 3] =
                avgA > 60 && avgA < 250 ? clampByte(Math.min(255, avgA * 1.18)) : clampByte(avgA);
            }
          } else if (kind === 'emissive') {
            for (let c = 0; c < 3; c++) {
              const v00 = src[i00 + c];
              const v10 = src[i10 + c];
              const v01 = src[i01 + c];
              const v11 = src[i11 + c];
              const mean = (v00 + v10 + v01 + v11) * 0.25;
              const peak = Math.max(v00, v10, v01, v11);
              dst[di + c] = clampByte(mean * 0.65 + peak * 0.35);
            }
            dst[di + 3] = 255;
          } else {
            // 'orm' / packed material channels: clean 2x2 box filter
            dst[di] = (src[i00] + src[i10] + src[i01] + src[i11] + 2) >> 2;
            dst[di + 1] = (src[i00 + 1] + src[i10 + 1] + src[i01 + 1] + src[i11 + 1] + 2) >> 2;
            dst[di + 2] = (src[i00 + 2] + src[i10 + 2] + src[i01 + 2] + src[i11 + 2] + 2) >> 2;
            dst[di + 3] = 255;
          }
        }
      }
    }
  }

  return { data: dst, width: dstSize, height: dstSize };
}

/**
 * Builds a complete zero-bleed mipmap pyramid (from 512 down to 16x16 = 1px per tile)
 * strictly within tile boundaries, ready for WebGL2 `DataTexture.mipmaps`.
 */
export function buildZeroBleedMipChain(
  baseRgba: Uint8Array | Uint8ClampedArray,
  atlasPx = ATLAS_PX,
  gridSize = ATLAS_GRID,
  kind: MipFilterKind = 'albedo',
): MipLevelData[] {
  const levels: MipLevelData[] = [
    { data: new Uint8Array(baseRgba), width: atlasPx, height: atlasPx },
  ];
  let curData: Uint8Array = levels[0].data;
  let curSize = atlasPx;
  // Stop at gridSize (1 texel per tile) so adjacent tiles NEVER mix in hardware!
  while (curSize > gridSize) {
    const next = downsampleAtlasPerTile(curData, curSize, gridSize, kind);
    levels.push(next);
    curData = next.data;
    curSize = next.width;
  }
  // Finish remaining tail down to 1x1 required by WebGL2 complete mipmap pyramid spec
  while (curSize > 1) {
    const nextSize = curSize >> 1;
    const dst = new Uint8Array(nextSize * nextSize * 4);
    for (let y = 0; y < nextSize; y++) {
      for (let x = 0; x < nextSize; x++) {
        const i00 = (y * 2 * curSize + x * 2) * 4;
        const i10 = (y * 2 * curSize + x * 2 + 1) * 4;
        const i01 = ((y * 2 + 1) * curSize + x * 2) * 4;
        const i11 = ((y * 2 + 1) * curSize + x * 2 + 1) * 4;
        const di = (y * nextSize + x) * 4;
        dst[di] = (curData[i00] + curData[i10] + curData[i01] + curData[i11] + 2) >> 2;
        dst[di + 1] = (curData[i00 + 1] + curData[i10 + 1] + curData[i01 + 1] + curData[i11 + 1] + 2) >> 2;
        dst[di + 2] = (curData[i00 + 2] + curData[i10 + 2] + curData[i01 + 2] + curData[i11 + 2] + 2) >> 2;
        dst[di + 3] = kind === 'albedo' ? (curData[i00 + 3] + curData[i10 + 3] + curData[i01 + 3] + curData[i11 + 3] + 2) >> 2 : 255;
      }
    }
    levels.push({ data: dst, width: nextSize, height: nextSize });
    curData = dst;
    curSize = nextSize;
  }
  return levels;
}
