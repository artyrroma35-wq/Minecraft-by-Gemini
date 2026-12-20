import * as THREE from 'three/webgpu';
import { BlockId, getItemDef, TILE } from '../game/blocks';
import {
  ATLAS_GRID,
  ATLAS_PX,
  computeTileUVRect,
  getTileBaseMetalness,
  getTileBaseRoughness,
  TILE_PX,
  TileUVRect,
} from '../game/textureSpec';
import {
  buildZeroBleedMipChain,
  computeScharrNormal3x3,
  MipFilterKind,
  ridgeNoise2D,
  synthesizeTilePbrPass,
  worleyNoise2D,
} from '../game/texturePipeline';
import {
  resolvePbrAtlasMapUrl,
  resolvePbrQuadrantUrls,
  resolveTargetPbrAtlasSize,
  ULTRA_16K_ATLAS_URLS,
  ULTRA_8K_ATLAS_URLS,
  type AtlasManifestMaps,
  type PbrAtlasTier,
  type PbrChannelKey,
} from '../game/ultraAssets';
import { type TileCanvasApi, type TilePainter, clampByte, fillLayeredNoise, hash2, paintCobblestone, paintLeafCanopy, paintLogSide32, paintLogTop32, paintMineralBlock32, paintOakPlanks, paintOreTile, paintStoneBase, paintWoolWeave, parseHex, shiftRgb, valueNoise2D } from './texturesParts/texPaintHelpers';
import { TILE_PAINTERS } from './texturesParts/tilePainters';
export * from './texturesParts/texPbrLoader';
export * from './texturesParts/texIcons';
export { TILE_PAINTERS };

export interface AtlasCanvases {
  colorCanvas: HTMLCanvasElement;
  bumpCanvas: HTMLCanvasElement;
  normalCanvas: HTMLCanvasElement;
  roughnessCanvas: HTMLCanvasElement;
  metalnessCanvas: HTMLCanvasElement;
  emissiveCanvas: HTMLCanvasElement;
  colorBuf: Uint8ClampedArray;
  normalBuf: Uint8ClampedArray;
  roughBuf: Uint8ClampedArray;
  metalBuf: Uint8ClampedArray;
  emissiveBuf: Uint8ClampedArray;
}

export interface AtlasBundle {
  colorTexture: THREE.CanvasTexture;
  bumpTexture: THREE.CanvasTexture;
  normalTexture: THREE.CanvasTexture;
  roughnessTexture: THREE.CanvasTexture;
  metalnessTexture: THREE.CanvasTexture;
  emissiveTexture: THREE.CanvasTexture;
  atlasCanvas: HTMLCanvasElement;
  classicBackups?: {
    colorCanvas: HTMLCanvasElement;
    bumpCanvas: HTMLCanvasElement;
    normalCanvas: HTMLCanvasElement;
    roughnessCanvas: HTMLCanvasElement;
    colorMips: THREE.Texture['mipmaps'];
    bumpMips: THREE.Texture['mipmaps'];
    normalMips: THREE.Texture['mipmaps'];
    roughnessMips: THREE.Texture['mipmaps'];
  };
  is4kActive: boolean;
}

let cachedAtlasCanvases: AtlasCanvases | null = null;

function parseCssColor(css: string): [number, number, number, number] {
  if (css.startsWith('#')) {
    const clean = css.slice(1);
    if (clean.length === 3) {
      return [
        parseInt(clean[0] + clean[0], 16),
        parseInt(clean[1] + clean[1], 16),
        parseInt(clean[2] + clean[2], 16),
        255,
      ];
    }
    const n = parseInt(clean.slice(0, 6), 16);
    const a = clean.length >= 8 ? parseInt(clean.slice(6, 8), 16) : 255;
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, a];
  }
  const m = css.match(/rgba?\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)(?:\s*,\s*([0-9.]+))?\s*\)/i);
  if (m) {
    return [
      clampByte(Number(m[1])),
      clampByte(Number(m[2])),
      clampByte(Number(m[3])),
      m[4] !== undefined ? clampByte(Number(m[4]) * 255) : 255,
    ];
  }
  return [255, 255, 255, 255];
}

export function buildAtlasCanvases(): AtlasCanvases {
  if (cachedAtlasCanvases) return cachedAtlasCanvases;

  const pixelCount = ATLAS_PX * ATLAS_PX;
  const colorBuf = new Uint8ClampedArray(pixelCount * 4);
  const heightVals = new Uint8Array(pixelCount);
  heightVals.fill(128);
  const bumpBuf = new Uint8ClampedArray(pixelCount * 4);
  const normalBuf = new Uint8ClampedArray(pixelCount * 4);
  const roughBuf = new Uint8ClampedArray(pixelCount * 4);
  const metalBuf = new Uint8ClampedArray(pixelCount * 4);
  const emissiveBuf = new Uint8ClampedArray(pixelCount * 4);

  // Initialize default flat bump, matte roughness, dielectric metalness, neutral normal, black emissive
  for (let i = 0; i < pixelCount; i++) {
    const o = i * 4;
    bumpBuf[o] = 128;
    bumpBuf[o + 1] = 128;
    bumpBuf[o + 2] = 128;
    bumpBuf[o + 3] = 255;

    normalBuf[o] = 128;
    normalBuf[o + 1] = 128;
    normalBuf[o + 2] = 255;
    normalBuf[o + 3] = 255;

    roughBuf[o] = 230;
    roughBuf[o + 1] = 230;
    roughBuf[o + 2] = 230;
    roughBuf[o + 3] = 255;

    metalBuf[o] = 8;
    metalBuf[o + 1] = 8;
    metalBuf[o + 2] = 8;
    metalBuf[o + 3] = 255;

    emissiveBuf[o] = 0;
    emissiveBuf[o + 1] = 0;
    emissiveBuf[o + 2] = 0;
    emissiveBuf[o + 3] = 255;
  }

  const blendColorPx = (idx4: number, r: number, g: number, b: number, a: number) => {
    if (a >= 255 || colorBuf[idx4 + 3] === 0) {
      colorBuf[idx4] = r;
      colorBuf[idx4 + 1] = g;
      colorBuf[idx4 + 2] = b;
      colorBuf[idx4 + 3] = a;
      return;
    }
    if (a <= 0) return;
    const sa = a / 255;
    const da = colorBuf[idx4 + 3] / 255;
    const outA = sa + da * (1 - sa);
    if (outA <= 0) return;
    colorBuf[idx4] = Math.round((r * sa + colorBuf[idx4] * da * (1 - sa)) / outA);
    colorBuf[idx4 + 1] = Math.round((g * sa + colorBuf[idx4 + 1] * da * (1 - sa)) / outA);
    colorBuf[idx4 + 2] = Math.round((b * sa + colorBuf[idx4 + 2] * da * (1 - sa)) / outA);
    colorBuf[idx4 + 3] = Math.round(outA * 255);
  };

  for (const [tileStr, painter] of Object.entries(TILE_PAINTERS)) {
    const tileIdx = Number(tileStr);
    const col = tileIdx % ATLAS_GRID;
    const row = Math.floor(tileIdx / ATLAS_GRID);
    const ox = col * TILE_PX;
    const oy = row * TILE_PX;

    // Seed tile's PBR roughness & metalness base from calibrated pure textureSpec
    const baseRoughByte = clampByte(getTileBaseRoughness(tileIdx) * 255);
    const baseMetalByte = clampByte(getTileBaseMetalness(tileIdx) * 255);
    for (let dy = 0; dy < TILE_PX; dy++) {
      const rowBase = (oy + dy) * ATLAS_PX + ox;
      for (let dx = 0; dx < TILE_PX; dx++) {
        const o = (rowBase + dx) * 4;
        roughBuf[o] = baseRoughByte;
        roughBuf[o + 1] = baseRoughByte;
        roughBuf[o + 2] = baseRoughByte;
        metalBuf[o] = baseMetalByte;
        metalBuf[o + 1] = baseMetalByte;
        metalBuf[o + 2] = baseMetalByte;
      }
    }

    const setBump = (x: number, y: number, h: number) => {
      const b = clampByte(h);
      const pi = (oy + y) * ATLAS_PX + (ox + x);
      heightVals[pi] = b;
      const o = pi * 4;
      bumpBuf[o] = b;
      bumpBuf[o + 1] = b;
      bumpBuf[o + 2] = b;
    };

    const setRough = (x: number, y: number, rough01: number) => {
      const rv = clampByte(rough01 * 255);
      const o = ((oy + y) * ATLAS_PX + (ox + x)) * 4;
      roughBuf[o] = rv;
      roughBuf[o + 1] = rv;
      roughBuf[o + 2] = rv;
    };

    const setMetal = (x: number, y: number, metal01: number) => {
      const mv = clampByte(metal01 * 255);
      const o = ((oy + y) * ATLAS_PX + (ox + x)) * 4;
      metalBuf[o] = mv;
      metalBuf[o + 1] = mv;
      metalBuf[o + 2] = mv;
    };

    const setEmissive = (x: number, y: number, color: string) => {
      const [r, g, b] = parseCssColor(color);
      const o = ((oy + y) * ATLAS_PX + (ox + x)) * 4;
      emissiveBuf[o] = r;
      emissiveBuf[o + 1] = g;
      emissiveBuf[o + 2] = b;
      emissiveBuf[o + 3] = 255;
    };

    const api: TileCanvasApi = {
      px: (x, y, color, height, rough, metal) => {
        if (x < 0 || x >= TILE_PX || y < 0 || y >= TILE_PX) return;
        const [r, g, b, a] = parseCssColor(color);
        const o = ((oy + y) * ATLAS_PX + (ox + x)) * 4;
        blendColorPx(o, r, g, b, a);
        if (height !== undefined) setBump(x, y, height);
        if (rough !== undefined) setRough(x, y, rough);
        if (metal !== undefined) setMetal(x, y, metal);
      },
      rect: (x, y, w, h, color, height, rough, metal) => {
        const x0 = Math.max(0, x);
        const y0 = Math.max(0, y);
        const x1 = Math.min(TILE_PX, x + w);
        const y1 = Math.min(TILE_PX, y + h);
        if (x1 <= x0 || y1 <= y0) return;
        const [r, g, b, a] = parseCssColor(color);
        const bh = height !== undefined ? clampByte(height) : -1;
        const rv = rough !== undefined ? clampByte(rough * 255) : -1;
        const mv = metal !== undefined ? clampByte(metal * 255) : -1;
        for (let py = y0; py < y1; py++) {
          const rowBase = (oy + py) * ATLAS_PX + ox;
          for (let px = x0; px < x1; px++) {
            const pi = rowBase + px;
            const o = pi * 4;
            blendColorPx(o, r, g, b, a);
            if (bh >= 0) {
              heightVals[pi] = bh;
              bumpBuf[o] = bh;
              bumpBuf[o + 1] = bh;
              bumpBuf[o + 2] = bh;
            }
            if (rv >= 0) {
              roughBuf[o] = rv;
              roughBuf[o + 1] = rv;
              roughBuf[o + 2] = rv;
            }
            if (mv >= 0) {
              metalBuf[o] = mv;
              metalBuf[o + 1] = mv;
              metalBuf[o + 2] = mv;
            }
          }
        }
      },
      emit: (x, y, color) => {
        if (x < 0 || x >= TILE_PX || y < 0 || y >= TILE_PX) return;
        setEmissive(x, y, color);
      },
      emitRect: (x, y, w, h, color) => {
        const x0 = Math.max(0, x);
        const y0 = Math.max(0, y);
        const x1 = Math.min(TILE_PX, x + w);
        const y1 = Math.min(TILE_PX, y + h);
        if (x1 <= x0 || y1 <= y0) return;
        const [r, g, b] = parseCssColor(color);
        for (let py = y0; py < y1; py++) {
          const rowBase = (oy + py) * ATLAS_PX + ox;
          for (let px = x0; px < x1; px++) {
            const o = (rowBase + px) * 4;
            emissiveBuf[o] = r;
            emissiveBuf[o + 1] = g;
            emissiveBuf[o + 2] = b;
            emissiveBuf[o + 3] = 255;
          }
        }
      },
      clearRect: (x, y, w, h) => {
        const x0 = Math.max(0, x);
        const y0 = Math.max(0, y);
        const x1 = Math.min(TILE_PX, x + w);
        const y1 = Math.min(TILE_PX, y + h);
        for (let py = y0; py < y1; py++) {
          const rowBase = (oy + py) * ATLAS_PX + ox;
          for (let px = x0; px < x1; px++) {
            const o = (rowBase + px) * 4;
            colorBuf[o] = 0;
            colorBuf[o + 1] = 0;
            colorBuf[o + 2] = 0;
            colorBuf[o + 3] = 0;
          }
        }
      },
      bump: (x, y, height) => {
        if (x < 0 || x >= TILE_PX || y < 0 || y >= TILE_PX) return;
        setBump(x, y, height);
      },
      rough: (x, y, roughness01) => {
        if (x < 0 || x >= TILE_PX || y < 0 || y >= TILE_PX) return;
        setRough(x, y, roughness01);
      },
      metal: (x, y, metalness01) => {
        if (x < 0 || x >= TILE_PX || y < 0 || y >= TILE_PX) return;
        setMetal(x, y, metalness01);
      },
      rnd: (x, y, s = tileIdx) => hash2(x, y, s),
      fbm: (x, y, scale, seed) => {
        const p = Math.max(2, Math.round(TILE_PX / scale));
        const n1 = valueNoise2D(x / scale, y / scale, p, seed);
        const n2 = valueNoise2D((x * 2) / scale, (y * 2) / scale, p * 2, seed + 13);
        return n1 * 0.68 + n2 * 0.32;
      },
    };

    painter(api);

    // Full 3-pass LabPBR synthesis: architectural bevels, 3x3 Scharr normals, micro-cavity AO,
    // edge curvature, ORM channel packing (R=CavityAO, G=Roughness, B=Porosity), Material packing
    // (R=Subsurface, G=AnimMode, B=Metalness), and warm emissive halo pre-filtering!
    synthesizeTilePbrPass(tileIdx, {
      colorBuf,
      heightVals,
      bumpBuf,
      normalBuf,
      roughBuf,
      metalBuf,
      emissiveBuf,
    });
  }

  const flushCanvas = (buf: Uint8ClampedArray): HTMLCanvasElement => {
    const canvas = document.createElement('canvas');
    canvas.width = ATLAS_PX;
    canvas.height = ATLAS_PX;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(ATLAS_PX, ATLAS_PX);
    img.data.set(buf);
    ctx.putImageData(img, 0, 0);
    return canvas;
  };

  cachedAtlasCanvases = {
    colorCanvas: flushCanvas(colorBuf),
    bumpCanvas: flushCanvas(bumpBuf),
    normalCanvas: flushCanvas(normalBuf),
    roughnessCanvas: flushCanvas(roughBuf),
    metalnessCanvas: flushCanvas(metalBuf),
    emissiveCanvas: flushCanvas(emissiveBuf),
    colorBuf,
    normalBuf,
    roughBuf,
    metalBuf,
    emissiveBuf,
  };
  return cachedAtlasCanvases;
}

export function buildMipCanvases(
  baseBuf: Uint8ClampedArray,
  kind: MipFilterKind,
): HTMLCanvasElement[] {
  const levels = buildZeroBleedMipChain(baseBuf, ATLAS_PX, ATLAS_GRID, kind);
  return levels.map((lvl) => {
    const c = document.createElement('canvas');
    c.width = lvl.width;
    c.height = lvl.height;
    const ctx = c.getContext('2d')!;
    const img = ctx.createImageData(lvl.width, lvl.height);
    img.data.set(lvl.data);
    ctx.putImageData(img, 0, 0);
    return c;
  });
}

export function buildAtlasCanvas(): HTMLCanvasElement {
  return buildAtlasCanvases().colorCanvas;
}

export function createBlockAtlasTextures(
  rendererOrAniso:
    | number
    | {
        getMaxAnisotropy?: () => number;
        capabilities?: { getMaxAnisotropy?: () => number };
      },
): AtlasBundle {
  const {
    colorCanvas,
    bumpCanvas,
    normalCanvas,
    roughnessCanvas,
    metalnessCanvas,
    emissiveCanvas,
    colorBuf,
    normalBuf,
    roughBuf,
    metalBuf,
    emissiveBuf,
  } = buildAtlasCanvases();

  const rawAniso =
    typeof rendererOrAniso === 'number'
      ? rendererOrAniso
      : typeof rendererOrAniso.getMaxAnisotropy === 'function'
        ? rendererOrAniso.getMaxAnisotropy()
        : typeof rendererOrAniso.capabilities?.getMaxAnisotropy === 'function'
          ? rendererOrAniso.capabilities.getMaxAnisotropy()
          : 4;
  const maxAniso = Math.max(1, Math.min(8, rawAniso || 4));

  // Albedo atlas with ZERO-BLEED per-tile mipmap pyramid: authentic Minecraft crisp pixel art
  // (NearestFilter mag + NearestMipmapLinearFilter min + 8x Aniso — sharp up close, zero shimmer far away)
  const colorTexture = new THREE.CanvasTexture(colorCanvas);
  colorTexture.colorSpace = THREE.SRGBColorSpace;
  colorTexture.magFilter = THREE.NearestFilter;
  colorTexture.minFilter = THREE.NearestMipmapLinearFilter;
  colorTexture.generateMipmaps = false;
  colorTexture.mipmaps = buildMipCanvases(colorBuf, 'albedo') as unknown as THREE.Texture['mipmaps'];
  colorTexture.anisotropy = maxAniso;
  colorTexture.needsUpdate = true;

  // Linear structural height/bump map (NoColorSpace)
  const bumpTexture = new THREE.CanvasTexture(bumpCanvas);
  bumpTexture.colorSpace = THREE.NoColorSpace;
  bumpTexture.magFilter = THREE.NearestFilter;
  bumpTexture.minFilter = THREE.NearestFilter;
  bumpTexture.generateMipmaps = false;
  bumpTexture.needsUpdate = true;

  // Linear 3x3 Scharr tangent-space normal map with unit-renormalized per-tile mipmap chain!
  const normalTexture = new THREE.CanvasTexture(normalCanvas);
  normalTexture.colorSpace = THREE.NoColorSpace;
  normalTexture.magFilter = THREE.NearestFilter;
  normalTexture.minFilter = THREE.LinearMipmapLinearFilter;
  normalTexture.generateMipmaps = false;
  normalTexture.mipmaps = buildMipCanvases(normalBuf, 'normal') as unknown as THREE.Texture['mipmaps'];
  normalTexture.anisotropy = maxAniso;
  normalTexture.needsUpdate = true;

  // Packed ORM map (R=CavityAO, G=Modulated Roughness, B=Rain Porosity) with zero-bleed mipmaps!
  const roughnessTexture = new THREE.CanvasTexture(roughnessCanvas);
  roughnessTexture.colorSpace = THREE.NoColorSpace;
  roughnessTexture.magFilter = THREE.NearestFilter;
  roughnessTexture.minFilter = THREE.LinearMipmapLinearFilter;
  roughnessTexture.generateMipmaps = false;
  roughnessTexture.mipmaps = buildMipCanvases(roughBuf, 'orm') as unknown as THREE.Texture['mipmaps'];
  roughnessTexture.anisotropy = maxAniso;
  roughnessTexture.needsUpdate = true;

  // Packed Material map (R=Subsurface, G=AnimMode, B=Metalness) with zero-bleed mipmaps!
  const metalnessTexture = new THREE.CanvasTexture(metalnessCanvas);
  metalnessTexture.colorSpace = THREE.NoColorSpace;
  metalnessTexture.magFilter = THREE.NearestFilter;
  metalnessTexture.minFilter = THREE.LinearMipmapLinearFilter;
  metalnessTexture.generateMipmaps = false;
  metalnessTexture.mipmaps = buildMipCanvases(metalBuf, 'orm') as unknown as THREE.Texture['mipmaps'];
  metalnessTexture.anisotropy = maxAniso;
  metalnessTexture.needsUpdate = true;

  // Self-illuminated emissive glow map with energy-preserving per-tile mipmaps + warm halo!
  const emissiveTexture = new THREE.CanvasTexture(emissiveCanvas);
  emissiveTexture.colorSpace = THREE.SRGBColorSpace;
  emissiveTexture.magFilter = THREE.NearestFilter;
  emissiveTexture.minFilter = THREE.LinearMipmapLinearFilter;
  emissiveTexture.generateMipmaps = false;
  emissiveTexture.mipmaps = buildMipCanvases(emissiveBuf, 'emissive') as unknown as THREE.Texture['mipmaps'];
  emissiveTexture.anisotropy = maxAniso;
  emissiveTexture.needsUpdate = true;

  return {
    colorTexture,
    bumpTexture,
    normalTexture,
    roughnessTexture,
    metalnessTexture,
    emissiveTexture,
    atlasCanvas: colorCanvas,
    classicBackups: {
      colorCanvas,
      bumpCanvas,
      normalCanvas,
      roughnessCanvas,
      colorMips: colorTexture.mipmaps,
      bumpMips: bumpTexture.mipmaps,
      normalMips: normalTexture.mipmaps,
      roughnessMips: roughnessTexture.mipmaps,
    },
    is4kActive: false,
  };
}

export interface BakedUltraPbrCanvases {
  colorCanvas: HTMLCanvasElement;
  bumpCanvas: HTMLCanvasElement;
  normalCanvas: HTMLCanvasElement;
  roughnessCanvas: HTMLCanvasElement;
  resolution: string;
  tierLabel: PbrAtlasTier;
  cappedByGpu: boolean;
  targetSize: number;
}

export interface AtlasPbrOptions {
  maxTextureSize?: number;
  isSoftwareGl?: boolean;
  ktx2Ready?: boolean;
  onProgress?: (fraction: number, detail: string) => void;
}

export interface AppliedAtlasPbrResult {
  active: boolean;
  resolution: string;
  tierLabel: PbrAtlasTier;
  cappedByGpu: boolean;
}

let cachedUltraPbrKey = '';
let cachedUltraPbrPromise: Promise<BakedUltraPbrCanvases | null> | null = null;

export function getCachedUltraPbrKey(): string {
  return cachedUltraPbrKey;
}

export function getCachedUltraPbrPromise(): Promise<BakedUltraPbrCanvases | null> | null {
  return cachedUltraPbrPromise;
}

export function setCachedUltraPbr(
  key: string,
  promise: Promise<BakedUltraPbrCanvases | null> | null,
): void {
  cachedUltraPbrKey = key;
  cachedUltraPbrPromise = promise;
}

export function yieldFrame(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => resolve());
    } else {
      setTimeout(resolve, 0);
    }
  });
}

export function loadImageElement(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = url;
  });
}

export interface DecodedAtlasImage {
  source: ImageBitmap | HTMLImageElement;
  width: number;
  height: number;
  close: () => void;
}

export async function decodeAtlasSource(url: string): Promise<DecodedAtlasImage> {
  if (typeof createImageBitmap === 'function' && typeof fetch === 'function') {
    try {
      const resp = await fetch(url);
      if (resp.ok) {
        const blob = await resp.blob();
        const bitmap = await createImageBitmap(blob);
        return {
          source: bitmap,
          width: bitmap.width,
          height: bitmap.height,
          close: () => {
            try {
              bitmap.close();
            } catch {
              // Ignore already-closed bitmap
            }
          },
        };
      }
    } catch {
      // Fall back to HTMLImageElement below
    }
  }
  const img = await loadImageElement(url);
  return {
    source: img,
    width: img.naturalWidth || 8192,
    height: img.naturalHeight || 8192,
    close: () => {},
  };
}

