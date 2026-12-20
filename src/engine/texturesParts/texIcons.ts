import { buildAtlasCanvas } from '../textures';
const iconUrlCache = new Map<number, string>();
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
import { drawToolOrMaterialIcon } from './texToolIcons1';
export function getTileUVRect(tileIndex: number): TileUVRect {
  return computeTileUVRect(tileIndex);
}

export type PixelSkinStyle = 'mottled' | 'wool' | 'hide' | 'cloth' | 'bone' | 'hair' | 'leather' | 'scales';

export const pixelSkinTextureCache = new Map<string, THREE.CanvasTexture>();
export const pixelSkinNormalCache = new Map<string, THREE.CanvasTexture>();

export function computeSkinHeightAndDelta(
  x: number,
  y: number,
  size: number,
  style: PixelSkinStyle,
  seed: number,
): [number, number] {
  const n = hash2(x, y, seed * 31 + 7) - 0.5;
  const coarse = valueNoise2D(x / 5, y / 5, 8, seed * 17 + 3) - 0.5;
  let delta = 0;
  let height = 128;

  switch (style) {
    case 'wool': {
      // Soft knitted curl clusters at 32x32 resolution
      const cx = x % 4;
      const cy = y % 4;
      const curl =
        ((Math.floor(x / 4) + Math.floor(y / 4)) % 2 === 0
          ? cx === 0 || cy === 3
          : cy === 0 || cx === 3)
          ? -15
          : cx === 1 && cy === 1
            ? 12
            : 2;
      delta = curl + coarse * 20 + n * 9;
      height = 132 + curl * 2.6 + coarse * 28;
      break;
    }
    case 'hide': {
      // Directional fur brush strokes + natural hide mottling
      const fur = (hash2(x, Math.floor(y / 2), seed * 13 + 5) - 0.5) * 14;
      const patch = coarse * 28 + (y % 6 === 0 ? -4 : 2);
      delta = patch + fur * 0.65 + n * 8;
      height = 128 + fur * 1.9 + coarse * 24;
      break;
    }
    case 'cloth': {
      // Crisp linen weave + double-stitched tunic hems
      const weave = (x + y) % 2 === 0 ? 6 : -6;
      const hem = y <= 1 || y >= size - 2 ? -16 : y === 2 || y === size - 3 ? 9 : 0;
      delta = weave + hem + coarse * 14 + n * 6;
      height = 130 + weave * 2.2 + (hem < 0 ? -24 : hem > 0 ? 18 : 0);
      break;
    }
    case 'bone': {
      // Articulated rib & cartilage ridges with porous marrow speckles
      const rib = y % 5 === 0 ? -22 : y % 5 === 1 ? 11 : y % 5 === 4 ? -8 : 2;
      delta = rib + n * 10 + coarse * 12;
      height = 132 + rib * 2.8 + n * 12;
      break;
    }
    case 'hair': {
      const strand = x % 2 === 0 ? 9 : -9;
      const wave = (hash2(x, Math.floor(y / 4), seed + 5) - 0.5) * 20;
      delta = strand + wave;
      height = 132 + strand * 2.5 + wave * 1.2;
      break;
    }
    case 'leather': {
      // Saddlery leather grain + saddle-stitch border seam
      const stitch = (y === 2 || y === size - 3) && x % 3 !== 0 ? -18 : 0;
      const grain = (worleyNoise2D(x / 6, y / 6, 6, seed + 19) - 0.5) * 18;
      delta = stitch + grain + coarse * 16 + n * 8;
      height = 132 + stitch * 2.0 + grain * 1.8;
      break;
    }
    case 'scales': {
      // Overlapping dragon/ender armor scale plates
      const row = Math.floor(y / 4);
      const sx = (x + (row % 2) * 2) % 4;
      const sy = y % 4;
      const scaleEdge = sy === 3 || sx === 3 ? -20 : sy === 0 && sx === 1 ? 16 : 2;
      delta = scaleEdge + coarse * 16 + n * 8;
      height = 136 + scaleEdge * 3.1;
      break;
    }
    case 'mottled':
    default: {
      // High-definition Faithful-32+ blocky mob pixel mottling
      delta = coarse * 26 + n * 14;
      height = 128 + coarse * 30 + n * 16;
      break;
    }
  }
  return [delta, clampByte(height)];
}

/**
 * Generates and caches crisp 32x32 ultra-detailed pixel-art albedo textures for mobs and the
 * 3rd-person player avatar so characters match the handcrafted 32x32 PBR voxel world
 * without leaking GPU textures on entity spawn/despawn.
 */
export function createPixelSkinTexture(
  hexColor: number,
  style: PixelSkinStyle = 'mottled',
  seed = 1,
): THREE.CanvasTexture {
  const key = `${hexColor.toString(16)}_${style}_${seed}`;
  const existing = pixelSkinTextureCache.get(key);
  if (existing) return existing;

  const size = 32;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;

  const br = (hexColor >> 16) & 255;
  const bg = (hexColor >> 8) & 255;
  const bb = hexColor & 255;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [delta] = computeSkinHeightAndDelta(x, y, size, style, seed);
      const warm = delta > 0 ? 3 : -2;
      const o = (y * size + x) * 4;
      data[o] = clampByte(br + delta + warm);
      data[o + 1] = clampByte(bg + delta + warm * 0.4);
      data[o + 2] = clampByte(bb + delta - warm * 0.5);
      data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;

  pixelSkinTextureCache.set(key, tex);
  return tex;
}

/**
 * Generates and caches a matching 32x32 3x3-Scharr tangent-space normal map for mob & avatar
 * skins so wool curls, cloth weave, bone ribs, fur strokes, and dragon scales catch 3D light!
 */
export function createPixelSkinNormalTexture(
  style: PixelSkinStyle = 'mottled',
  seed = 1,
): THREE.CanvasTexture {
  const key = `${style}_${seed}`;
  const existing = pixelSkinNormalCache.get(key);
  if (existing) return existing;

  const size = 32;
  const heights = new Uint8Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [, h] = computeSkinHeightAndDelta(x, y, size, style, seed);
      heights[y * size + x] = h;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;
  const sample = (sx: number, sy: number) => heights[(((sy % size) + size) % size) * size + (((sx % size) + size) % size)];
  const strength = style === 'scales' || style === 'bone' ? 2.8 : style === 'wool' || style === 'leather' ? 2.4 : 1.9;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [nr, ng, nb] = computeScharrNormal3x3(
        sample(x - 1, y - 1),
        sample(x, y - 1),
        sample(x + 1, y - 1),
        sample(x - 1, y),
        sample(x + 1, y),
        sample(x - 1, y + 1),
        sample(x, y + 1),
        sample(x + 1, y + 1),
        strength,
      );
      const o = (y * size + x) * 4;
      data[o] = nr;
      data[o + 1] = ng;
      data[o + 2] = nb;
      data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;

  pixelSkinNormalCache.set(key, tex);
  return tex;
}

/**
 * Generates crisp pixel-art 2D data URLs for blocks (isometric mini-cube or flat sprite)
 * and shaded tools/items for HUD hotbar, inventory slots, and crafting UI.
 */
export function getItemIconUrl(id: BlockId): string {
  const cached = iconUrlCache.get(id);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 32;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  const def = getItemDef(id);

  if (def.isBlock && def.faces) {
    const atlas = buildAtlasCanvas();
    if (def.cross || def.torch || def.shape === 'lantern' || def.shape === 'ladder') {
      const tile = def.faces.side;
      const sx = (tile % ATLAS_GRID) * TILE_PX;
      const sy = Math.floor(tile / ATLAS_GRID) * TILE_PX;
      ctx.drawImage(atlas, sx, sy, TILE_PX, TILE_PX, 2, 2, 28, 28);
    } else if (def.shape === 'dust') {
      // Crisp glowing Minecraft-style Redstone Dust powder pile
      const p = (x: number, y: number, col: string) => {
        ctx.fillStyle = col;
        ctx.fillRect(x * 2, y * 2, 2, 2);
      };
      const dustPixels: Array<[number, number, string]> = [
        [7, 4, '#990b0b'], [8, 4, '#cc1414'],
        [6, 5, '#b81010'], [7, 5, '#ff3333'], [8, 5, '#e81c1c'], [9, 5, '#8f0a0a'],
        [5, 6, '#990b0b'], [6, 6, '#ff4d4d'], [7, 6, '#ff1a1a'], [8, 6, '#ff6666'], [9, 6, '#cc1414'], [10, 6, '#7a0808'],
        [4, 7, '#8f0a0a'], [5, 7, '#e81c1c'], [6, 7, '#ff2626'], [7, 7, '#ff8080'], [8, 7, '#ff2626'], [9, 7, '#e81c1c'], [10, 7, '#b81010'], [11, 7, '#700606'],
        [3, 8, '#7a0808'], [4, 8, '#cc1414'], [5, 8, '#ff4d4d'], [6, 8, '#ff1a1a'], [7, 8, '#e81c1c'], [8, 8, '#ff4d4d'], [9, 8, '#ff1a1a'], [10, 8, '#cc1414'], [11, 8, '#990b0b'], [12, 8, '#660505'],
        [3, 9, '#660505'], [4, 9, '#b81010'], [5, 9, '#e81c1c'], [6, 9, '#ff6666'], [7, 9, '#cc1414'], [8, 9, '#e81c1c'], [9, 9, '#b81010'], [10, 9, '#ff3333'], [11, 9, '#8f0a0a'], [12, 9, '#550404'],
        [4, 10, '#700606'], [5, 10, '#990b0b'], [6, 10, '#cc1414'], [7, 10, '#b81010'], [8, 10, '#990b0b'], [9, 10, '#cc1414'], [10, 10, '#8f0a0a'], [11, 10, '#550404'],
        [5, 11, '#550404'], [6, 11, '#7a0808'], [7, 11, '#8f0a0a'], [8, 11, '#7a0808'], [9, 11, '#700606'], [10, 11, '#4d0303'],
        [3, 5, '#ff4d4d'], [12, 6, '#e81c1c'], [13, 10, '#b81010'], [2, 10, '#cc1414'],
      ];
      dustPixels.forEach(([x, y, col]) => p(x, y, col));
    } else if (def.shape === 'plate') {
      // Thin isometric stone Pressure Plate
      drawIsometricMiniBlockIcon(ctx, atlas, def.faces.top, def.faces.side, def.faces.side, 0.92, 0.22, 16, 15.5);
    } else if (def.shape === 'button') {
      // Compact raised isometric Stone Button
      drawIsometricMiniBlockIcon(ctx, atlas, def.faces.top, def.faces.side, def.faces.side, 0.54, 0.34, 16, 13.5);
    } else if (def.shape === 'dragon_egg') {
      // Iconic tapered obsidian & purple speckled Dragon Egg icon
      const p = (x: number, y: number, col: string) => {
        ctx.fillStyle = col;
        ctx.fillRect(x * 2, y * 2, 2, 2);
      };
      const rows = [
        '................',
        '.......DD.......',
        '......DPPD......',
        '.....DDPPDD.....',
        '....DDMDDDDD....',
        '....DDDDPPDD....',
        '...DDPDDDDMDD...',
        '...DDDDDDPDDD...',
        '...DDMDDDDDDD...',
        '...DDDDPPDDDD...',
        '...DDPDDDDMDD...',
        '....DDDDDDDD....',
        '....DDPDDPDD....',
        '.....DDDDDD.....',
        '......DDDD......',
        '................',
      ];
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const ch = rows[y][x];
          if (ch === 'D') p(x, y, '#171122');
          else if (ch === 'P') p(x, y, '#7e22ce');
          else if (ch === 'M') p(x, y, '#d946ef');
        }
      }
    } else {
      drawIsometricBlockIcon(ctx, atlas, def.faces.top, def.faces.side, def.faces.front ?? def.faces.side);
    }
  } else {
    drawToolOrMaterialIcon(ctx, id);
  }

  const url = canvas.toDataURL('image/png');
  iconUrlCache.set(id, url);
  return url;
}

export function drawIsometricMiniBlockIcon(
  ctx: CanvasRenderingContext2D,
  atlas: HTMLCanvasElement,
  topTile: number,
  leftTile: number,
  rightTile: number,
  xzScale: number,
  yScale: number,
  cx: number,
  topY: number,
): void {
  const drawFace = (tile: number, a: number, b: number, c: number, d: number, e: number, f: number, shade: number) => {
    const sx = (tile % ATLAS_GRID) * TILE_PX;
    const sy = Math.floor(tile / ATLAS_GRID) * TILE_PX;
    ctx.save();
    ctx.transform(a, b, c, d, e, f);
    ctx.drawImage(atlas, sx, sy, TILE_PX, TILE_PX, 0, 0, 16, 16);
    if (shade < 1) {
      ctx.fillStyle = `rgba(0,0,0,${1 - shade})`;
      ctx.fillRect(0, 0, 16, 16);
    }
    ctx.restore();
  };
  const h = 0.78 * xzScale;
  const v = 0.39 * xzScale;
  const dy = 0.88 * yScale;
  drawFace(topTile, h, v, -h, v, cx, topY, 1.0);
  drawFace(leftTile, h, v, 0, dy, cx - h * 16, topY + v * 16, 0.80);
  drawFace(rightTile, h, -v, 0, dy, cx, topY + v * 32, 0.62);
}

export function drawIsometricBlockIcon(
  ctx: CanvasRenderingContext2D,
  atlas: HTMLCanvasElement,
  topTile: number,
  leftTile: number,
  rightTile: number,
): void {
  const drawTileFace = (tile: number, a: number, b: number, c: number, d: number, e: number, f: number, shade: number) => {
    const sx = (tile % ATLAS_GRID) * TILE_PX;
    const sy = Math.floor(tile / ATLAS_GRID) * TILE_PX;
    ctx.save();
    ctx.transform(a, b, c, d, e, f);
    ctx.drawImage(atlas, sx, sy, TILE_PX, TILE_PX, 0, 0, 16, 16);
    if (shade < 1) {
      ctx.fillStyle = `rgba(0,0,0,${1 - shade})`;
      ctx.fillRect(0, 0, 16, 16);
    }
    ctx.restore();
  };

  // Isometric projection centered in 32x32
  drawTileFace(topTile, 0.78, 0.39, -0.78, 0.39, 16, 3.5, 1.0);
  drawTileFace(leftTile, 0.78, 0.39, 0, 0.88, 3.52, 9.74, 0.82);
  drawTileFace(rightTile, 0.78, -0.39, 0, 0.88, 16, 16, 0.66);
}

