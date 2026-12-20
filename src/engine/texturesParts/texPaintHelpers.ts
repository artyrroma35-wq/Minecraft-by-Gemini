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

export { ATLAS_GRID, ATLAS_PX, TILE_PX };
export type { TileUVRect };

export function hash2(x: number, y: number, seed: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/** Smooth tileable 2D value noise in [0, 1] for organic clumping & stone strata. */
export function valueNoise2D(x: number, y: number, period: number, seed: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const wrap = (n: number) => ((n % period) + period) % period;
  const a = hash2(wrap(x0), wrap(y0), seed);
  const b = hash2(wrap(x0 + 1), wrap(y0), seed);
  const c = hash2(wrap(x0), wrap(y0 + 1), seed);
  const d = hash2(wrap(x0 + 1), wrap(y0 + 1), seed);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

export function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

export function parseHex(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function shiftRgb(hex: string, delta: number, warmShift = 0): string {
  const [br, bg, bb] = parseHex(hex);
  const r = clampByte(br + delta + warmShift);
  const g = clampByte(bg + delta + warmShift * 0.35);
  const b = clampByte(bb + delta - warmShift * 0.5);
  return `rgb(${r},${g},${b})`;
}

export interface TileCanvasApi {
  px: (x: number, y: number, color: string, height?: number, rough?: number, metal?: number) => void;
  rect: (x: number, y: number, w: number, h: number, color: string, height?: number, rough?: number, metal?: number) => void;
  emit: (x: number, y: number, color: string) => void;
  emitRect: (x: number, y: number, w: number, h: number, color: string) => void;
  clearRect: (x: number, y: number, w: number, h: number) => void;
  bump: (x: number, y: number, height: number) => void;
  rough: (x: number, y: number, roughness01: number) => void;
  metal: (x: number, y: number, metalness01: number) => void;
  rnd: (x: number, y: number, s?: number) => number;
  fbm: (x: number, y: number, scale: number, seed: number) => number;
}

export type TilePainter = (api: TileCanvasApi) => void;

export function fillLayeredNoise(
  api: TileCanvasApi,
  baseHex: string,
  coarseAmp: number,
  fineAmp: number,
  seed: number,
  heightBase = 128,
  heightAmp = 24,
  alpha = 1,
): void {
  const [br, bg, bb] = parseHex(baseHex);
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      const coarse = (api.fbm(x, y, 6, seed) - 0.5) * 2;
      const fine = (api.rnd(x, y, seed + 17) - 0.5) * 2;
      const delta = coarse * coarseAmp + fine * fineAmp;
      const warm = (api.fbm(x, y, 10, seed + 31) - 0.5) * 6;
      const r = clampByte(br + delta + warm);
      const g = clampByte(bg + delta + warm * 0.3);
      const b = clampByte(bb + delta - warm * 0.4);
      const col = alpha < 1 ? `rgba(${r},${g},${b},${alpha})` : `rgb(${r},${g},${b})`;
      const h = clampByte(heightBase + coarse * heightAmp + fine * (heightAmp * 0.35));
      api.px(x, y, col, h);
    }
  }
}

/**
 * Faithful-32+ Minecraft stone strata: smooth medium gray rock with iconic
 * horizontal Minecraft rock smears, subtle interlocking fissures, and crisp 32x32 grain.
 */
export function paintStoneBase(api: TileCanvasApi, seed: number): void {
  const [br, bg, bb] = parseHex('#7e7e7e');
  for (let y = 0; y < TILE_PX; y++) {
    const rowShift = Math.floor(api.rnd(0, y >> 1, seed + 5) * 6);
    for (let x = 0; x < TILE_PX; x++) {
      // Iconic horizontal Minecraft stone stratification (stretched 2.4x horizontally)
      const strata = valueNoise2D((x + rowShift) / 6.5, y / 2.6, 8, seed);
      const broad = api.fbm(x, y, 7, seed + 11);
      const crack = worleyNoise2D(x / 10, y / 10, 4, seed + 23);
      const fine = (api.rnd(x, y, seed + 37) - 0.5) * 9;
      let delta = (strata - 0.5) * 24 + (broad - 0.5) * 14 + fine;
      let h = 132 + (strata - 0.5) * 34 + (broad - 0.5) * 18;
      if (crack < 0.085) {
        delta -= 16;
        h -= 24;
      } else if (strata > 0.76) {
        delta += 7;
        h += 10;
      }
      const r = clampByte(br + delta);
      const g = clampByte(bg + delta);
      const b = clampByte(bb + delta);
      api.px(x, y, `rgb(${r},${g},${b})`, clampByte(h), 0.85);
    }
  }
}

/**
 * Faithful-32+ Minecraft Ore painter: distinctive faceted mineral clusters embedded in
 * recessed stone pockets with authentic shadow rims, specular catchlights & calibrated metalness.
 */
export function paintOreTile(
  api: TileCanvasApi,
  darkHex: string,
  midHex: string,
  brightHex: string,
  specHex: string,
  crystalRough: number,
  seed: number,
  emissiveHex?: string,
): void {
  paintStoneBase(api, 404);
  const clusters: Array<[number, number, number, number]> = [
    [4, 4, 6, 4],
    [19, 3, 7, 5],
    [11, 13, 7, 5],
    [3, 21, 6, 5],
    [21, 18, 6, 5],
    [13, 25, 6, 4],
  ];
  const metal = crystalRough < 0.34 ? 0.62 : 0.16;
  for (let i = 0; i < clusters.length; i++) {
    const [bx, by, bw, bh] = clusters[i];
    const jx = Math.round((api.rnd(i, 1, seed) - 0.5) * 3);
    const jy = Math.round((api.rnd(1, i, seed) - 0.5) * 3);
    const ox = Math.max(1, Math.min(TILE_PX - bw - 2, bx + jx));
    const oy = Math.max(1, Math.min(TILE_PX - bh - 2, by + jy));

    // Recessed dark stone socket underneath the mineral chunk
    for (let dy = 0; dy <= bh; dy++) {
      for (let dx = 0; dx <= bw; dx++) {
        if ((dx === 0 || dx === bw) && (dy === 0 || dy === bh)) continue;
        const px = ox + dx;
        const py = oy + dy;
        if (dy === bh || dx === bw) {
          api.px(px, py, '#565656', 102, 0.9);
        }
      }
    }
    // Faceted ore body (classic angled Minecraft crystal nugget)
    for (let dy = 0; dy < bh; dy++) {
      for (let dx = 0; dx < bw; dx++) {
        const cornerCut =
          (dx === 0 && dy === 0) ||
          (dx === bw - 1 && dy === bh - 1) ||
          (dx === bw - 1 && dy === 0 && api.rnd(i, dx, seed + 7) > 0.45) ||
          (dx === 0 && dy === bh - 1 && api.rnd(i, dy, seed + 13) > 0.45);
        if (cornerCut) continue;
        const px = ox + dx;
        const py = oy + dy;
        const isSpec = dx <= 1 && dy <= 1 && (dx + dy === 1);
        const isBright = dy === 0 || (dx === 1 && dy <= 1);
        const isDark = dy === bh - 1 || dx === bw - 1;
        const col = isSpec ? specHex : isBright ? brightHex : isDark ? darkHex : midHex;
        const h = isSpec ? 228 : isBright ? 204 : isDark ? 156 : 184;
        api.px(px, py, col, h, isSpec ? Math.max(0.12, crystalRough - 0.1) : crystalRough, metal);
        if (emissiveHex && !isDark) {
          api.emit(px, py, isSpec ? brightHex : emissiveHex);
        }
      }
    }
  }
}

/**
 * Faithful-32+ Minecraft Oak Planks: 4 crisp 8px horizontal honey-oak boards with
 * 1px recessed board seams, staggered vertical end-joints, subtle top catchlight & smooth wood grain.
 */
export function paintOakPlanks(api: TileCanvasApi, seed: number): void {
  const boardTones = ['#b6915a', '#ae8953', '#bc9760', '#a8834d'];
  const joints = [10, 24, 6, 19];
  for (let row = 0; row < 4; row++) {
    const y0 = row * 8;
    const joint = joints[row];
    const [br, bg, bb] = parseHex(boardTones[row]);
    for (let ly = 0; ly < 8; ly++) {
      const y = y0 + ly;
      for (let x = 0; x < TILE_PX; x++) {
        // 1px recessed horizontal & staggered vertical plank seams
        if (ly === 7 || x === joint) {
          const seamJ = (api.rnd(x, y, seed + 3) - 0.5) * 10;
          api.px(x, y, shiftRgb('#6f5129', seamJ), 88, 0.88);
          continue;
        }
        // Subtle 1px shaded edge right above seam / beside joint
        const nearDark = ly === 6 || x === (joint + TILE_PX - 1) % TILE_PX;
        // Soft 1px top-bevel highlight on each plank
        const topBevel = ly === 0 || x === (joint + 1) % TILE_PX;
        // Flowing horizontal 32x32 wood-grain streaks
        const grain =
          (valueNoise2D((x + row * 7) / 8, y / 1.8, 8, seed + 17) - 0.5) * 20 +
          (ridgeNoise2D((x + row * 11) / 10, y / 2.2, 8, seed + 29) - 0.5) * 10;
        const fine = (api.rnd(x, y, seed + 41) - 0.5) * 6;
        let delta = grain + fine;
        let h = 136 + grain * 0.8;
        if (topBevel) {
          delta += 12;
          h += 18;
        } else if (nearDark) {
          delta -= 10;
          h -= 14;
        }
        const r = clampByte(br + delta);
        const g = clampByte(bg + delta * 0.92);
        const b = clampByte(bb + delta * 0.78);
        api.px(x, y, `rgb(${r},${g},${b})`, clampByte(h), 0.79);
      }
    }
  }
}

/**
 * Faithful-32+ Minecraft Interlocking Cobblestone (and Mossy Cobblestone):
 * 16 organically rounded interlocking cobbles matching classic Minecraft's iconic stone rhythm,
 * shaded with sunlit top-left bevels, micro-textured faces, and recessed dark mortar crevices.
 */
export function paintCobblestone(api: TileCanvasApi, seed: number, mossy = false): void {
  // Deterministic stone cells on a 32x32 toroidal grid matching Minecraft cobblestone proportions
  const stones: Array<[number, number, number, number, number]> = [
    // [cx, cy, rx, ry, toneOffset]
    [4, 3, 5.2, 3.6, 6],
    [14, 3, 6.0, 3.6, -4],
    [25, 3, 6.2, 3.8, 9],
    [9, 10, 5.8, 3.8, 3],
    [20, 10, 5.6, 3.6, -6],
    [30, 10, 5.4, 3.7, 5],
    [3, 17, 5.4, 3.9, -5],
    [13, 17, 6.0, 3.8, 8],
    [24, 17, 5.8, 3.7, -2],
    [7, 24, 5.8, 3.7, 7],
    [18, 24, 5.8, 3.8, -4],
    [28, 24, 5.4, 3.7, 2],
    [2, 30, 5.2, 3.4, 4],
    [12, 30, 5.6, 3.4, -5],
    [22, 30, 5.8, 3.4, 6],
  ];

  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      // Find closest & second-closest stone center toroidally (weighted elliptical Voronoi)
      let d1 = 99;
      let d2 = 99;
      let bestTone = 0;
      let bestDx = 0;
      let bestDy = 0;
      const warpX = (valueNoise2D(x / 5, y / 5, 8, seed + 13) - 0.5) * 1.35;
      const warpY = (valueNoise2D(x / 5, y / 5, 8, seed + 27) - 0.5) * 1.15;

      for (let i = 0; i < stones.length; i++) {
        const [sx, sy, rx, ry, tone] = stones[i];
        let dx = x + warpX - sx;
        let dy = y + warpY - sy;
        if (dx > 16) dx -= 32;
        if (dx < -16) dx += 32;
        if (dy > 16) dy -= 32;
        if (dy < -16) dy += 32;
        const d = Math.hypot(dx / rx, dy / ry);
        if (d < d1) {
          d2 = d1;
          d1 = d;
          bestTone = tone;
          bestDx = dx / rx;
          bestDy = dy / ry;
        } else if (d < d2) {
          d2 = d;
        }
      }

      const seamDist = d2 - d1;
      const grain = (api.rnd(x, y, seed + 51) - 0.5) * 11 + (api.fbm(x, y, 6, seed + 61) - 0.5) * 12;

      if (seamDist < 0.13) {
        // Recessed cobblestone mortar crack (natural dark gray, not black)
        const mortar = clampByte(92 + grain * 0.55);
        api.px(x, y, `rgb(${mortar},${mortar},${mortar})`, 92, 0.93);
      } else {
        // Raised sculpted cobble face with top-left catchlight & bottom-right bevel shadow
        const bevel = (-bestDx * 0.42 - bestDy * 0.68) * 16;
        const rimBoost = seamDist < 0.25 ? (bevel > 0 ? 9 : -10) : 0;
        const lum = clampByte(132 + bestTone + bevel + rimBoost + grain);
        const h = clampByte(142 + Math.min(1, seamDist * 2.2) * 30 + bevel * 0.6);
        api.px(x, y, `rgb(${lum},${lum},${lum})`, h, 0.85);
      }

      if (mossy) {
        const mossPatch = api.fbm(x, y, 5, seed + 91);
        const fineM = api.rnd(x, y, seed + 97);
        const inMortar = seamDist < 0.24;
        if ((inMortar && mossPatch > 0.36 && fineM > 0.25) || (mossPatch > 0.59 && fineM > 0.28)) {
          const mCol =
            fineM > 0.72 ? '#6ca148' : fineM > 0.38 ? '#528336' : '#3c6626';
          api.px(x, y, shiftRgb(mCol, (fineM - 0.5) * 12), inMortar ? 124 : 158, 0.93);
        }
      }
    }
  }
}

/**
 * Faithful-32+ Minecraft Leaf Canopy: overlapping crisp 32x32 miniature foliage tufts
 * with sunlit upper leaf clusters, shaded inner clusters, and organic cutout breathing holes.
 */
export function paintLeafCanopy(
  api: TileCanvasApi,
  darkHex: string,
  midHex: string,
  brightHex: string,
  tipHex: string,
  seed: number,
): void {
  // Base sparse leafy clusters with crisp alpha=0 Minecraft canopy holes
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      const f = api.fbm(x, y, 5, seed);
      const cell = worleyNoise2D(x / 5.5, y / 5.5, 6, seed + 13);
      const fine = api.rnd(x, y, seed + 29);
      // Organic cutout gaps (~18% transparent holes so sunlight filters through trees)
      if (f < 0.27 && cell > 0.34 && fine < 0.76) continue;
      // Layered 32x32 leaf cluster shading
      const leafVal = f * 0.52 + (1 - cell) * 0.28 + fine * 0.2;
      const jitter = (fine - 0.5) * 10;
      if (leafVal > 0.72) {
        api.px(x, y, shiftRgb(tipHex, jitter, 3), 178, 0.84);
      } else if (leafVal > 0.54) {
        api.px(x, y, shiftRgb(brightHex, jitter, 2), 156, 0.86);
      } else if (leafVal > 0.36) {
        api.px(x, y, shiftRgb(midHex, jitter), 134, 0.89);
      } else {
        api.px(x, y, shiftRgb(darkHex, jitter), 108, 0.92);
      }
    }
  }
  // Crisp individual overlapping 3x3 leaf Sprigs for unmistakable Faithful-32 Minecraft texture
  for (let i = 0; i < 26; i++) {
    const lx = Math.floor(api.rnd(i, 0, seed + 71) * TILE_PX);
    const ly = Math.floor(api.rnd(0, i, seed + 73) * TILE_PX);
    const lit = api.rnd(i, i, seed + 79) > 0.45;
    const put = (dx: number, dy: number, col: string, h: number) => {
      const px = (lx + dx + TILE_PX) % TILE_PX;
      const py = (ly + dy + TILE_PX) % TILE_PX;
      api.px(px, py, col, h, 0.85);
    };
    put(0, 0, lit ? tipHex : brightHex, 184);
    put(1, 0, lit ? brightHex : midHex, 168);
    put(0, 1, lit ? brightHex : midHex, 164);
    put(1, 1, midHex, 146);
    put(2, 1, darkHex, 122);
    put(1, 2, darkHex, 118);
  }
}

/**
 * Faithful-32+ Minecraft Woven Wool: soft 32x32 cross-woven knitted yarn fibers.
 */
export function paintWoolWeave(api: TileCanvasApi, baseHex: string, seed: number): void {
  const [br, bg, bb] = parseHex(baseHex);
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      const cellX = x % 4;
      const cellY = y % 4;
      const warpOver = ((x >> 2) + (y >> 2)) % 2 === 0;
      const threadProfile = warpOver
        ? Math.sin(((cellX + 0.5) / 4) * Math.PI)
        : Math.sin(((cellY + 0.5) / 4) * Math.PI);
      const fuzz = (api.rnd(x, y, seed) - 0.5) * 14 + (api.fbm(x, y, 6, seed + 17) - 0.5) * 10;
      const delta = (threadProfile - 0.55) * 24 + fuzz;
      const h = clampByte(116 + threadProfile * 46 + (api.rnd(x, y, seed + 5) - 0.5) * 10);
      api.px(
        x,
        y,
        `rgb(${clampByte(br + delta)},${clampByte(bg + delta)},${clampByte(bb + delta)})`,
        h,
        0.95,
      );
    }
  }
}

/**
 * Faithful-32+ Minecraft Log End-Grain (Top/Bottom): bark rim + dark cambium + concentric growth rings.
 */
export function paintLogTop32(
  api: TileCanvasApi,
  bark: { base: string; light: string; dark: string; innerEdge: string },
  wood: { base: string; light: string; dark: string },
  seed: number,
): void {
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      const dx = Math.abs(x - 15.5);
      const dy = Math.abs(y - 15.5);
      const boxDist = Math.max(dx, dy);
      const radDist = Math.hypot(dx, dy);
      const n = (api.rnd(x, y, seed) - 0.5) * 12;
      if (boxDist >= 13.0) {
        const b = api.fbm(x, y, 4, seed + 3);
        const col = b > 0.6 ? bark.light : b < 0.34 ? bark.dark : bark.base;
        api.px(x, y, shiftRgb(col, n), clampByte(142 + b * 24), 0.88);
      } else if (boxDist >= 11.8) {
        api.px(x, y, shiftRgb(bark.innerEdge, n * 0.6), 104, 0.9);
      } else {
        // Blended rounded-square Minecraft growth rings
        const ringCoord = radDist * 0.62 + boxDist * 0.38;
        const ringWave = Math.sin(ringCoord * 1.95 + api.fbm(x, y, 6, seed + 9) * 1.1);
        const col =
          ringCoord < 2.2
            ? wood.dark
            : ringWave > 0.35
              ? wood.light
              : ringWave < -0.35
                ? wood.dark
                : wood.base;
        api.px(x, y, shiftRgb(col, n * 0.8), clampByte(132 + ringWave * 16), 0.82);
      }
    }
  }
}

/**
 * Faithful-32+ Minecraft Vertical Bark (Oak / Spruce): natural undulating fibrous vertical
 * bark ridges & crevices at full 32x32 detail — zero harsh zebra stripes!
 */
export function paintLogSide32(
  api: TileCanvasApi,
  bark: { base: string; light: string; dark: string; crevice: string },
  seed: number,
): void {
  const [br, bg, bb] = parseHex(bark.base);
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      // Vertically elongated interlocking bark ridges + subtle horizontal bark breaks
      const ridge = ridgeNoise2D(x / 3.4, y / 10.5, 16, seed);
      const furrow = valueNoise2D(x / 4.2, y / 12.0, 8, seed + 19);
      const knot = api.fbm(x, y, 6, seed + 31);
      const fine = (api.rnd(x, y, seed + 47) - 0.5) * 10;
      const v = ridge * 0.58 + furrow * 0.27 + knot * 0.15;

      let col: string;
      let h: number;
      if (v < 0.24) {
        col = shiftRgb(bark.crevice, fine * 0.6);
        h = 104;
      } else if (v < 0.46) {
        col = shiftRgb(bark.dark, fine * 0.8);
        h = 122;
      } else if (v > 0.7) {
        col = shiftRgb(bark.light, fine * 0.9);
        h = 160;
      } else {
        const d = (v - 0.55) * 20 + fine;
        col = `rgb(${clampByte(br + d)},${clampByte(bg + d * 0.92)},${clampByte(bb + d * 0.84)})`;
        h = clampByte(136 + (v - 0.5) * 36);
      }
      api.px(x, y, col, h, 0.89);
    }
  }
}

/**
 * Faithful-32+ Minecraft Mineral Block (Iron, Gold, Diamond, Emerald):
 * Multi-step chamfered specular border, authentic inner luster & subtle brushed/crystalline sheen.
 */
export function paintMineralBlock32(
  api: TileCanvasApi,
  palette: { highlight: string; light: string; base: string; bevel: string; midDark: string; dark: string },
  seed: number,
  rough = 0.22,
  metal = 0.78,
  emeraldCut = false,
): void {
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      const minE = Math.min(x, y);
      const maxE = Math.max(x, y);
      const fine = (api.rnd(x, y, seed) - 0.5) * 8;
      if (minE === 0) {
        api.px(x, y, palette.highlight, 196, rough * 0.78, metal);
      } else if (maxE === 31) {
        api.px(x, y, palette.dark, 96, rough * 1.15, metal * 0.9);
      } else if (minE <= 2) {
        api.px(x, y, shiftRgb(palette.light, fine * 0.5), 178, rough * 0.88, metal);
      } else if (maxE >= 29) {
        api.px(x, y, shiftRgb(palette.midDark, fine * 0.5), 112, rough * 1.08, metal * 0.92);
      } else if (minE === 3 || maxE === 28) {
        api.px(x, y, palette.bevel, 132, rough, metal);
      } else if (emeraldCut) {
        // Iconic stepped concentric Minecraft Emerald Block cut
        const ring = Math.max(Math.abs(x - 15.5), Math.abs(y - 15.5));
        const topLeft = x + y < 31;
        const col =
          ring < 4.5
            ? topLeft
              ? palette.highlight
              : palette.light
            : ring < 7.2
              ? topLeft
                ? palette.light
                : palette.midDark
              : ring < 10.2
                ? topLeft
                  ? palette.base
                  : palette.bevel
                : palette.base;
        api.px(x, y, shiftRgb(col, fine * 0.6), clampByte(192 - ring * 5), rough, metal);
      } else {
        // Classic Minecraft diagonal sheen across brushed iron / gleaming gold / faceted diamond
        const diag = Math.abs(x - y);
        const glint = diag <= 2 && x >= 7 && x <= 24;
        const secondaryGlint = Math.abs(x - y - 9) <= 1 && x >= 14 && x <= 26;
        const col = glint
          ? palette.highlight
          : secondaryGlint || api.fbm(x, y, 6, seed + 9) > 0.62
            ? palette.light
            : palette.base;
        api.px(
          x,
          y,
          shiftRgb(col, fine),
          glint ? 186 : 156,
          glint ? rough * 0.72 : rough,
          metal,
        );
      }
    }
  }
}

