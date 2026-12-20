import {
  type AppliedAtlasPbrResult,
  type AtlasBundle,
  type AtlasPbrOptions,
  type BakedUltraPbrCanvases,
  type DecodedAtlasImage,
  decodeAtlasSource,
  getCachedUltraPbrKey,
  getCachedUltraPbrPromise,
  setCachedUltraPbr,
  yieldFrame,
} from '../textures';
import * as THREE from 'three/webgpu';
import { BlockId, getItemDef, TILE } from '../../game/blocks';
import {
  ATLAS_GRID,
  ATLAS_PX,
  computeTileUVRect,
  getTileBaseMetalness,
  getTileBaseRoughness,
  TILE_PX,
  TileUVRect,
} from '../../game/textureSpec';
import {
  buildZeroBleedMipChain,
  computeScharrNormal3x3,
  MipFilterKind,
  ridgeNoise2D,
  synthesizeTilePbrPass,
  worleyNoise2D,
} from '../../game/texturePipeline';
import {
  resolveAssetUrl,
  resolvePbrAtlasMapUrl,
  resolvePbrQuadrantUrls,
  resolveTargetPbrAtlasSize,
  ULTRA_16K_ATLAS_URLS,
  ULTRA_8K_ATLAS_URLS,
  type AtlasManifestMaps,
  type PbrAtlasTier,
  type PbrChannelKey,
} from '../../game/ultraAssets';
import { type TileCanvasApi, type TilePainter, clampByte, fillLayeredNoise, hash2, paintCobblestone, paintLeafCanopy, paintLogSide32, paintLogTop32, paintMineralBlock32, paintOakPlanks, paintOreTile, paintStoneBase, paintWoolWeave, parseHex, shiftRgb, valueNoise2D } from './texPaintHelpers';
export const FALLBACK_ULTRA_TILE_INDICES: readonly number[] = [
  0, 1, 2, 3, 4, 5, 8, 9, 11, 17, 21, 22, 23, 24, 25, 26, 38, 39, 40, 42, 43,
  44, 45, 53, 64, 65, 66, 70, 74, 75, 76, 77, 78, 79, 80, 83, 89, 91, 92, 104,
  105,
];

export function compositeUltraPbrCanvas(
  baseCanvas: HTMLCanvasElement,
  overlay: DecodedAtlasImage,
  size: number,
  tileIndices: readonly number[],
): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = size;
  out.height = size;
  const ctx = out.getContext('2d')!;
  // 1. Preserve crisp alpha-tested cutouts (tall grass, flowers, leaves, glass, torches) & specialty tiles
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(baseCanvas, 0, 0, size, size);
  // 2. Blit ONLY the solid 8K (8192x8192, 512px/tile) Poly Haven PBR scan tiles listed in manifest.json
  //    (prevents opaque WebP background from overwriting transparent cutout slots!)
  const srcW = overlay.width || size;
  const srcH = overlay.height || size;
  ctx.imageSmoothingEnabled = srcW !== size || srcH !== size;
  if (ctx.imageSmoothingEnabled && 'imageSmoothingQuality' in ctx) {
    ctx.imageSmoothingQuality = 'high';
  }
  const srcTileW = srcW / ATLAS_GRID;
  const srcTileH = srcH / ATLAS_GRID;
  const dstTile = size / ATLAS_GRID;
  for (let i = 0; i < tileIndices.length; i++) {
    const tileIdx = tileIndices[i];
    if (!Number.isInteger(tileIdx) || tileIdx < 0 || tileIdx >= ATLAS_GRID * ATLAS_GRID) continue;
    const col = tileIdx % ATLAS_GRID;
    const row = Math.floor(tileIdx / ATLAS_GRID);
    ctx.drawImage(
      overlay.source,
      col * srcTileW,
      row * srcTileH,
      srcTileW,
      srcTileH,
      col * dstTile,
      row * dstTile,
      dstTile,
      dstTile,
    );
  }
  return out;
}

export function probeMaxCanvasSize(desired: number): number {
  if (desired <= 8192 || typeof document === 'undefined') return desired;
  try {
    const testCanvas = document.createElement('canvas');
    testCanvas.width = 16384;
    testCanvas.height = 16384;
    const ctx = testCanvas.getContext('2d');
    const ok = Boolean(ctx && testCanvas.width === 16384 && testCanvas.height === 16384);
    testCanvas.width = 1;
    testCanvas.height = 1;
    return ok ? 16384 : 8192;
  } catch {
    return 8192;
  }
}

async function compositeUltra16KQuadrantsCanvas(
  baseCanvas: HTMLCanvasElement,
  channel: PbrChannelKey,
  manifest: AtlasManifestMaps | null | undefined,
  size: number,
  tileIndices: readonly number[],
): Promise<HTMLCanvasElement> {
  const out = document.createElement('canvas');
  out.width = size;
  out.height = size;
  const ctx = out.getContext('2d');
  if (!ctx) {
    throw new Error(`Failed to allocate ${size}×${size} 2D context for 16K PBR ${channel}`);
  }
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(baseCanvas, 0, 0, size, size);

  const quadrants = resolvePbrQuadrantUrls(channel, manifest);
  const dstTile = size / ATLAS_GRID;
  let loadedQuadrants = 0;
  for (const quad of quadrants) {
    let img: DecodedAtlasImage;
    try {
      img = await decodeAtlasSource(resolveAssetUrl(quad.url));
    } catch {
      continue;
    }
    try {
      const srcW = img.width || 8192;
      const srcH = img.height || 8192;
      const srcTileW = srcW / 8;
      const srcTileH = srcH / 8;
      ctx.imageSmoothingEnabled = srcTileW !== dstTile || srcTileH !== dstTile;
      if (ctx.imageSmoothingEnabled && 'imageSmoothingQuality' in ctx) {
        ctx.imageSmoothingQuality = 'high';
      }
      for (let i = 0; i < tileIndices.length; i++) {
        const tileIdx = tileIndices[i];
        if (!Number.isInteger(tileIdx) || tileIdx < 0 || tileIdx >= ATLAS_GRID * ATLAS_GRID) continue;
        const col = tileIdx % ATLAS_GRID;
        const row = Math.floor(tileIdx / ATLAS_GRID);
        if (col < quad.colOffset || col >= quad.colOffset + 8) continue;
        if (row < quad.rowOffset || row >= quad.rowOffset + 8) continue;
        const qCol = col - quad.colOffset;
        const qRow = row - quad.rowOffset;
        ctx.drawImage(
          img.source,
          qCol * srcTileW,
          qRow * srcTileH,
          srcTileW,
          srcTileH,
          col * dstTile,
          row * dstTile,
          dstTile,
          dstTile,
        );
      }
      loadedQuadrants++;
    } finally {
      img.close();
    }
  }
  if (loadedQuadrants === 0) {
    throw new Error(`No 16K PBR quadrants could be loaded for ${channel}`);
  }
  return out;
}

async function ensureUltraPbrCanvases(
  backups: NonNullable<AtlasBundle['classicBackups']>,
  options: AtlasPbrOptions = {},
): Promise<BakedUltraPbrCanvases | null> {
  const gpuCap = options.maxTextureSize ?? 16384;
  const isSw = Boolean(options.isSoftwareGl);
  const canvasCap = isSw ? 4096 : probeMaxCanvasSize(gpuCap >= 16384 ? 16384 : 8192);
  const cacheKey = `${gpuCap}:${canvasCap}:${isSw ? 1 : 0}`;
  const prevPromise = getCachedUltraPbrPromise();
  if (prevPromise && getCachedUltraPbrKey() === cacheKey) {
    const existing = await prevPromise;
    options.onProgress?.(
      1,
      existing ? `${existing.tierLabel} PBR атласы (${existing.resolution}) готовы` : 'PBR текстуры готовы',
    );
    return existing;
  }
  const nextPromise = (async (): Promise<BakedUltraPbrCanvases | null> => {
    try {
      const report = options.onProgress;
      const negotiated = resolveTargetPbrAtlasSize({
        sourceWidth: 16384,
        gpuMaxTextureSize: gpuCap,
        isSoftwareGl: isSw,
        maxCanvasSize: canvasCap,
      });
      const use16KQuadrants = negotiated.targetSize >= 16384;

      report?.(0.05, `Загрузка манифеста ${negotiated.tierLabel} PBR...`);
      const manifestUrl = resolveAssetUrl(
        use16KQuadrants ? ULTRA_16K_ATLAS_URLS.manifest : ULTRA_8K_ATLAS_URLS.manifest,
      );
      const manifestData = (await fetch(manifestUrl)
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null)) as (AtlasManifestMaps & { tileIndices?: number[] }) | null;
      const tileIndices: readonly number[] =
        manifestData && Array.isArray(manifestData.tileIndices) && manifestData.tileIndices.length > 0
          ? manifestData.tileIndices
          : FALLBACK_ULTRA_TILE_INDICES;

      if (use16KQuadrants) {
        const size = negotiated.targetSize;
        report?.(0.15, '16K PBR Diffuse альбедо (1/4 · 1024px/тайл)...');
        const colorCanvas = await compositeUltra16KQuadrantsCanvas(
          backups.colorCanvas,
          'diffuse',
          manifestData,
          size,
          tileIndices,
        );
        report?.(0.38, '16K OpenGL Normal карта (2/4)...');
        await yieldFrame();

        const normalCanvas = await compositeUltra16KQuadrantsCanvas(
          backups.normalCanvas,
          'normal',
          manifestData,
          size,
          tileIndices,
        );
        report?.(0.6, '16K Height / POM рельеф (3/4)...');
        await yieldFrame();

        const bumpCanvas = await compositeUltra16KQuadrantsCanvas(
          backups.bumpCanvas,
          'height',
          manifestData,
          size,
          tileIndices,
        );
        report?.(0.8, '16K ARM Roughness/AO (4/4)...');
        await yieldFrame();

        const roughnessCanvas = await compositeUltra16KQuadrantsCanvas(
          backups.roughnessCanvas,
          'arm',
          manifestData,
          size,
          tileIndices,
        );
        report?.(1.0, `16K PBR атласы (${negotiated.resolutionLabel}) готовы`);
        await yieldFrame();

        return {
          colorCanvas,
          bumpCanvas,
          normalCanvas,
          roughnessCanvas,
          resolution: negotiated.resolutionLabel,
          tierLabel: negotiated.tierLabel,
          cappedByGpu: negotiated.cappedByGpu,
          targetSize: size,
        };
      }

      const diffUrl = resolveAssetUrl(resolvePbrAtlasMapUrl('diffuse', manifestData, false).url);
      const normUrl = resolveAssetUrl(resolvePbrAtlasMapUrl('normal', manifestData, false).url);
      const heightUrl = resolveAssetUrl(resolvePbrAtlasMapUrl('height', manifestData, false).url);
      const armUrl = resolveAssetUrl(resolvePbrAtlasMapUrl('arm', manifestData, false).url);

      // Kick off parallel HTTP fetches immediately while decoding & compositing one map per frame.
      // Guard each promise so an early error never causes an unhandled rejection or leaked ImageBitmap.
      const safeDecode = (url: string) =>
        decodeAtlasSource(url).catch(() => null);
      const diffPromise = safeDecode(diffUrl);
      const normPromise = safeDecode(normUrl);
      const heightPromise = safeDecode(heightUrl);
      const armPromise = safeDecode(armUrl);

      let diffImg: DecodedAtlasImage | null = null;
      let normImg: DecodedAtlasImage | null = null;
      let heightImg: DecodedAtlasImage | null = null;
      let armImg: DecodedAtlasImage | null = null;
      try {
        report?.(0.15, `${negotiated.tierLabel} PBR Diffuse альбедо (1/4)...`);
        diffImg = await diffPromise;
        if (!diffImg) throw new Error('Failed to decode PBR diffuse atlas');
        const resolved8k = resolveTargetPbrAtlasSize({
          sourceWidth: diffImg.width || 8192,
          gpuMaxTextureSize: gpuCap,
          isSoftwareGl: isSw,
          maxCanvasSize: canvasCap,
        });
        const size = resolved8k.targetSize;
        const colorCanvas = compositeUltraPbrCanvas(backups.colorCanvas, diffImg, size, tileIndices);
        diffImg.close();
        diffImg = null;
        report?.(0.38, `${resolved8k.tierLabel} OpenGL Normal (2/4)...`);
        await yieldFrame();

        normImg = await normPromise;
        if (!normImg) throw new Error('Failed to decode PBR normal atlas');
        const normalCanvas = compositeUltraPbrCanvas(backups.normalCanvas, normImg, size, tileIndices);
        normImg.close();
        normImg = null;
        report?.(0.6, `${resolved8k.tierLabel} Height / POM карта (3/4)...`);
        await yieldFrame();

        heightImg = await heightPromise;
        if (!heightImg) throw new Error('Failed to decode PBR height atlas');
        const bumpCanvas = compositeUltraPbrCanvas(backups.bumpCanvas, heightImg, size, tileIndices);
        heightImg.close();
        heightImg = null;
        report?.(0.8, `${resolved8k.tierLabel} ARM Roughness/AO (4/4)...`);
        await yieldFrame();

        armImg = await armPromise;
        if (!armImg) throw new Error('Failed to decode PBR ARM atlas');
        const roughnessCanvas = compositeUltraPbrCanvas(backups.roughnessCanvas, armImg, size, tileIndices);
        armImg.close();
        armImg = null;
        report?.(1.0, `${resolved8k.tierLabel} PBR атласы (${resolved8k.resolutionLabel}) готовы`);
        await yieldFrame();

        return {
          colorCanvas,
          bumpCanvas,
          normalCanvas,
          roughnessCanvas,
          resolution: resolved8k.resolutionLabel,
          tierLabel: resolved8k.tierLabel,
          cappedByGpu: resolved8k.cappedByGpu,
          targetSize: size,
        };
      } finally {
        diffImg?.close();
        normImg?.close();
        heightImg?.close();
        armImg?.close();
      }
    } catch {
      setCachedUltraPbr('', null);
      return null;
    }
  })();
  setCachedUltraPbr(cacheKey, nextPromise);
  return nextPromise;
}

/**
 * Seamlessly swaps the active terrain atlas between the 16K (16384×16384, 1024px/tile) / 8K Poly Haven
 * PBR + POM texture pack (Diffuse + OpenGL Normal + ARM + Height) and the classic 32px procedural pack,
 * safely respecting GPU maxTextureSize & browser canvas limits.
 */
export async function applyAtlas16KPbrMode(
  atlas: AtlasBundle,
  enabled: boolean,
  options: AtlasPbrOptions = {},
): Promise<AppliedAtlasPbrResult> {
  const backups = atlas.classicBackups;
  if (!backups) {
    return { active: false, resolution: `${ATLAS_PX}×${ATLAS_PX}`, tierLabel: '512', cappedByGpu: false };
  }

  const targetAnisotropy = options.isSoftwareGl ? 2 : 16;

  const swapTex = (
    tex: THREE.CanvasTexture,
    img: HTMLCanvasElement,
    useUltraPbr: boolean,
    isColorMap: boolean,
    classicMips: THREE.Texture['mipmaps'],
    magForClassic: THREE.MagnificationTextureFilter,
    minForClassic: THREE.MinificationTextureFilter,
  ) => {
    // Reallocate GPU texture cleanly when dimensions change (512 <-> 8192/4096)
    tex.dispose();
    tex.image = img;
    tex.colorSpace = isColorMap ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = useUltraPbr ? targetAnisotropy : Math.min(8, targetAnisotropy);
    if (useUltraPbr) {
      tex.mipmaps = [];
      tex.generateMipmaps = true;
      tex.magFilter = THREE.LinearFilter;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
    } else {
      tex.generateMipmaps = false;
      tex.mipmaps = classicMips;
      tex.magFilter = magForClassic;
      tex.minFilter = minForClassic;
    }
    tex.needsUpdate = true;
  };

  if (!enabled) {
    if (atlas.is4kActive) {
      swapTex(
        atlas.colorTexture,
        backups.colorCanvas,
        false,
        true,
        backups.colorMips,
        THREE.NearestFilter,
        THREE.NearestMipmapLinearFilter,
      );
      swapTex(
        atlas.normalTexture,
        backups.normalCanvas,
        false,
        false,
        backups.normalMips,
        THREE.NearestFilter,
        THREE.LinearMipmapLinearFilter,
      );
      swapTex(
        atlas.bumpTexture,
        backups.bumpCanvas,
        false,
        false,
        backups.bumpMips,
        THREE.NearestFilter,
        THREE.LinearMipmapLinearFilter,
      );
      swapTex(
        atlas.roughnessTexture,
        backups.roughnessCanvas,
        false,
        false,
        backups.roughnessMips,
        THREE.NearestFilter,
        THREE.LinearMipmapLinearFilter,
      );
      atlas.is4kActive = false;
    }
    return { active: false, resolution: `${ATLAS_PX}×${ATLAS_PX}`, tierLabel: '512', cappedByGpu: false };
  }

  const baked = await ensureUltraPbrCanvases(backups, options);
  if (!baked) {
    return { active: false, resolution: `${ATLAS_PX}×${ATLAS_PX}`, tierLabel: '512', cappedByGpu: false };
  }

  swapTex(
    atlas.colorTexture,
    baked.colorCanvas,
    true,
    true,
    backups.colorMips,
    THREE.NearestFilter,
    THREE.NearestMipmapLinearFilter,
  );
  swapTex(
    atlas.normalTexture,
    baked.normalCanvas,
    true,
    false,
    backups.normalMips,
    THREE.NearestFilter,
    THREE.LinearMipmapLinearFilter,
  );
  swapTex(
    atlas.bumpTexture,
    baked.bumpCanvas,
    true,
    false,
    backups.bumpMips,
    THREE.NearestFilter,
    THREE.LinearMipmapLinearFilter,
  );
  swapTex(
    atlas.roughnessTexture,
    baked.roughnessCanvas,
    true,
    false,
    backups.roughnessMips,
    THREE.NearestFilter,
    THREE.LinearMipmapLinearFilter,
  );
  atlas.is4kActive = true;
  return {
    active: true,
    resolution: baked.resolution,
    tierLabel: baked.tierLabel,
    cappedByGpu: baked.cappedByGpu,
  };
}

/** Backwards-compatible export aliases for existing callers. */
export const applyAtlas8KPbrMode = applyAtlas16KPbrMode;
export const applyAtlas4KPbrMode = applyAtlas16KPbrMode;

/**
 * High-detail 32x32 branching shatter fracture webs with chipped light bevels & dark core depth.
 */
export function createCrackTextures(): THREE.CanvasTexture[] {
  const stages: THREE.CanvasTexture[] = [];
  for (let stage = 0; stage < 8; stage++) {
    const c = document.createElement('canvas');
    c.width = TILE_PX;
    c.height = TILE_PX;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, TILE_PX, TILE_PX);

    const alpha = Math.min(0.92, 0.44 + stage * 0.068);
    // Central impact crater at higher mining stages
    if (stage >= 2) {
      const craterR = Math.min(4, stage - 1);
      ctx.fillStyle = `rgba(8,8,10,${alpha * 0.85})`;
      ctx.fillRect(15 - craterR, 15 - craterR, craterR * 2 + 1, craterR * 2 + 1);
      ctx.fillStyle = `rgba(255,255,255,${alpha * 0.24})`;
      ctx.fillRect(15 - craterR, 15 - craterR - 1, craterR * 2 + 1, 1);
    }

    const branches = 4 + stage * 2;
    for (let i = 0; i < branches; i++) {
      let x = 15 + Math.floor((hash2(i, stage, 901) - 0.5) * 6);
      let y = 15 + Math.floor((hash2(i, stage, 902) - 0.5) * 6);
      const angle = (i / branches) * Math.PI * 2 + hash2(i, stage, 905) * 0.65;
      const dxBase = Math.cos(angle);
      const dyBase = Math.sin(angle);
      const steps = 4 + Math.floor(stage * 2.3);

      for (let s = 0; s < steps; s++) {
        const px = Math.max(0, Math.min(TILE_PX - 1, Math.round(x)));
        const py = Math.max(0, Math.min(TILE_PX - 1, Math.round(y)));
        // Crisp sunlit chipped stone rim alongside dark fracture
        if (py > 0) {
          ctx.fillStyle = `rgba(255,255,255,${alpha * 0.22})`;
          ctx.fillRect(px, py - 1, 1, 1);
        }
        if (px > 0) {
          ctx.fillStyle = `rgba(255,255,255,${alpha * 0.14})`;
          ctx.fillRect(px - 1, py, 1, 1);
        }
        ctx.fillStyle = `rgba(8,9,12,${alpha})`;
        const thick = stage >= 5 && s < 5 ? 2 : 1;
        ctx.fillRect(px, py, thick, thick);

        // Secondary forked hairline splinter on mature cracks
        if (stage >= 3 && s === Math.floor(steps * 0.5) && hash2(i, s, 912) > 0.45) {
          const fx = Math.max(0, Math.min(TILE_PX - 1, px + (dxBase >= 0 ? 1 : -1)));
          const fy = Math.max(0, Math.min(TILE_PX - 1, py + (dyBase >= 0 ? -1 : 1)));
          ctx.fillStyle = `rgba(12,13,18,${alpha * 0.78})`;
          ctx.fillRect(fx, fy, 1, 1);
          ctx.fillRect(Math.max(0, Math.min(TILE_PX - 1, fx + (dxBase >= 0 ? 1 : -1))), fy, 1, 1);
        }

        x += dxBase + (hash2(i, s, 903 + stage) - 0.5) * 1.25;
        y += dyBase + (hash2(i, s, 904 + stage) - 0.5) * 1.25;
      }
    }

    const tex = new THREE.CanvasTexture(c);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    stages.push(tex);
  }
  return stages;
}

