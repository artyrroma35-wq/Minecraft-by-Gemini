import { TILE_PAINTERS } from './tilePainters';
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

export const TILE_PAINTERS_PART_1: Record<number, TilePainter> = {
  [TILE.GRASS_TOP]: (api) => {
    // Faithful-32+ Minecraft Plains Meadow Grass: natural calm greens with crisp 32x32 turf micro-blades
    const [br, bg, bb] = parseHex('#5c8f3c');
    for (let y = 0; y < TILE_PX; y++) {
      for (let x = 0; x < TILE_PX; x++) {
        const clump = api.fbm(x, y, 5, 202);
        const blades = ridgeNoise2D(x / 3.2, y / 3.2, 10, 207);
        const fine = (api.rnd(x, y, 211) - 0.5) * 14;
        const delta = (clump - 0.5) * 24 + (blades - 0.5) * 18 + fine;
        const warm = (api.fbm(x, y, 8, 219) - 0.5) * 7;
        const r = clampByte(br + delta * 0.84 + warm);
        const g = clampByte(bg + delta * 1.04 + warm * 0.45);
        const b = clampByte(bb + delta * 0.62 - warm * 0.35);
        const h = clampByte(122 + clump * 24 + blades * 20);
        api.px(x, y, `rgb(${r},${g},${b})`, h, 0.9);
      }
    }
  },

  [TILE.GRASS_SIDE]: (api) => {
    // Faithful-32+ Minecraft Grass Side: authentic earthy dirt + lush 32x32 hanging grass fringe
    TILE_PAINTERS[TILE.DIRT](api);
    const [gr, gg, gb] = parseHex('#5d923d');
    for (let x = 0; x < TILE_PX; x++) {
      // Iconic organic stepped Minecraft grass overhang (5..11px at 32x32 resolution)
      const wave = valueNoise2D(x / 3.2, 0.5, 10, 303);
      const blade = api.rnd(x, 0, 307);
      const depth = 5 + Math.floor(wave * 5 + blade * 2.2);
      for (let y = 0; y < depth; y++) {
        const fine = (api.rnd(x, y, 311) - 0.5) * 12;
        const topRim = y <= 1 ? 10 : 0;
        const tipShade = y === depth - 1 ? -14 : y === depth - 2 ? -5 : 0;
        const d = topRim + tipShade + fine;
        api.px(
          x,
          y,
          `rgb(${clampByte(gr + d * 0.85)},${clampByte(gg + d * 1.05)},${clampByte(gb + d * 0.65)})`,
          clampByte(158 - y * 2 + (y === depth - 1 ? -10 : 6)),
          0.88,
        );
      }
      // Subtle 1-2px dark contact shadow cast by overhanging grass onto the soil below
      if (depth < TILE_PX) {
        api.px(x, depth, '#5b3f29', 102, 0.94);
      }
      if (depth + 1 < TILE_PX && api.rnd(x, 2, 317) > 0.45) {
        api.px(x, depth + 1, '#6d4d34', 112, 0.92);
      }
    }
  },

  [TILE.DIRT]: (api) => {
    // Faithful-32+ Minecraft Earthy Soil: layered warm loam clumps + classic subtle Minecraft pebbles
    const [br, bg, bb] = parseHex('#855f42');
    for (let y = 0; y < TILE_PX; y++) {
      for (let x = 0; x < TILE_PX; x++) {
        const clod = api.fbm(x, y, 5, 101);
        const fine = (api.rnd(x, y, 107) - 0.5) * 14;
        const delta = (clod - 0.5) * 32 + fine;
        const r = clampByte(br + delta);
        const g = clampByte(bg + delta * 0.86);
        const b = clampByte(bb + delta * 0.72);
        const h = clampByte(118 + clod * 36 + fine * 0.5);
        api.px(x, y, `rgb(${r},${g},${b})`, h, 0.92);
      }
    }
    // Iconic tiny Minecraft dirt pebbles & dark root flecks (2x2 shaded stones)
    const pebbles: Array<[number, number]> = [
      [4, 6], [19, 4], [26, 12], [11, 16], [22, 23], [6, 26], [15, 28],
    ];
    for (const [px, py] of pebbles) {
      api.px(px, py, '#a09990', 158, 0.86);
      api.px(px + 1, py, '#888078', 148, 0.88);
      api.px(px, py + 1, '#7c746c', 142, 0.88);
      api.px(px + 1, py + 1, '#5c422c', 112, 0.92);
    }
  },

  [TILE.STONE]: (api) => {
    paintStoneBase(api, 404);
  },

  [TILE.COBBLESTONE]: (api) => {
    paintCobblestone(api, 500, false);
  },

  [TILE.OAK_LOG_SIDE]: (api) => {
    paintLogSide32(
      api,
      { base: '#755c3e', light: '#8b704e', dark: '#634d33', crevice: '#4f3c26' },
      802,
    );
  },

  [TILE.OAK_LOG_TOP]: (api) => {
    paintLogTop32(
      api,
      { base: '#755c3e', light: '#8a6f4d', dark: '#5e4930', innerEdge: '#4b3822' },
      { base: '#b99660', light: '#caa873', dark: '#967546' },
      801,
    );
  },

  [TILE.OAK_LEAVES]: (api) => {
    paintLeafCanopy(api, '#315c1e', '#43772a', '#558e38', '#68a247', 820);
  },

  [TILE.OAK_PLANKS]: (api) => {
    paintOakPlanks(api, 810);
  },

  [TILE.SAND]: (api) => {
    // Faithful-32+ Minecraft Desert Sand: warm golden cream with delicate wind-swept dune ripples
    const [br, bg, bb] = parseHex('#ded29c');
    for (let y = 0; y < TILE_PX; y++) {
      for (let x = 0; x < TILE_PX; x++) {
        const ripple = ridgeNoise2D(x / 9, y / 5.5, 8, 701);
        const f = api.fbm(x, y, 6, 703);
        const grain = (api.rnd(x, y, 709) - 0.5) * 12;
        const delta = (ripple - 0.5) * 14 + (f - 0.5) * 14 + grain;
        const r = clampByte(br + delta);
        const g = clampByte(bg + delta * 0.94);
        const b = clampByte(bb + delta * 0.78);
        api.px(x, y, `rgb(${r},${g},${b})`, clampByte(122 + ripple * 22 + f * 12), 0.9);
      }
    }
  },

  [TILE.WATER]: (api) => {
    // Smooth 32x32 layered Minecraft rippling water caustics
    for (let y = 0; y < TILE_PX; y++) {
      for (let x = 0; x < TILE_PX; x++) {
        const w1 = valueNoise2D(x / 5.5, y / 4.2, 8, 850);
        const w2 = ridgeNoise2D(x / 6.5, y / 6.5, 8, 853);
        const v = w1 * 0.55 + w2 * 0.45;
        const r = clampByte(38 + v * 42);
        const g = clampByte(106 + v * 58);
        const b = clampByte(208 + v * 44);
        const a = v > 0.74 ? 0.86 : 0.8;
        api.px(x, y, `rgba(${r},${g},${b},${a})`, clampByte(118 + v * 34), 0.12);
      }
    }
  },

  [TILE.BEDROCK]: (api) => {
    // Iconic dark high-contrast fractured Minecraft Bedrock
    for (let y = 0; y < TILE_PX; y++) {
      for (let x = 0; x < TILE_PX; x++) {
        const cell = worleyNoise2D(x / 5, y / 5, 6, 610);
        const f = api.fbm(x, y, 4, 611);
        const fine = (api.rnd(x, y, 613) - 0.5) * 20;
        const lum = clampByte(26 + (cell > 0.46 ? 56 : 0) + f * 48 + fine);
        api.px(x, y, `rgb(${lum},${lum},${lum})`, clampByte(96 + lum * 0.8), 0.92);
      }
    }
  },

  [TILE.COAL_ORE]: (api) => paintOreTile(api, '#121212', '#242424', '#383838', '#4d4d4d', 0.52, 830),
  [TILE.IRON_ORE]: (api) => paintOreTile(api, '#9b7054', '#cfa78a', '#ebc9b0', '#fff0df', 0.34, 831),
  [TILE.GOLD_ORE]: (api) => paintOreTile(api, '#b58412', '#f2cb32', '#ffef85', '#fff9c4', 0.22, 832, '#5a410b'),
  [TILE.DIAMOND_ORE]: (api) => paintOreTile(api, '#149a90', '#3ee4d6', '#9efff7', '#e8ffff', 0.18, 833, '#177c85'),

  [TILE.GLASS]: (api) => {
    // Ultra-clean 32x32 Faithful Minecraft Glass: crisp framed cyan-white border & diagonal glints
    api.rect(2, 2, 28, 28, 'rgba(205,242,252,0.12)', 128, 0.12);
    // Outer 1px rim & 1px inner bevel
    api.rect(0, 0, TILE_PX, 1, '#c8edf5', 164, 0.16);
    api.rect(0, 0, 1, TILE_PX, '#c8edf5', 164, 0.16);
    api.rect(0, 31, TILE_PX, 1, '#93c9d8', 132, 0.18);
    api.rect(31, 0, 1, TILE_PX, '#93c9d8', 132, 0.18);
    api.rect(1, 1, 30, 1, '#a7d8e5', 148, 0.16);
    api.rect(1, 1, 1, 30, '#a7d8e5', 148, 0.16);
    api.rect(1, 30, 30, 1, '#7fb8c8', 126, 0.18);
    api.rect(30, 1, 1, 30, '#7fb8c8', 126, 0.18);
    // Crisp Minecraft diagonal specular sheen streaks
    const streaks: Array<[number, number, number]> = [
      [4, 7, 4], [5, 10, 5], [22, 24, 4], [24, 26, 3],
    ];
    for (const [sx, sy, len] of streaks) {
      for (let i = 0; i < len; i++) {
        api.px(sx + i, sy - i, 'rgba(242,252,255,0.88)', 160, 0.08);
      }
    }
  },

  [TILE.BRICKS]: (api) => {
    // Faithful-32+ Minecraft Running-Bond Terracotta Bricks with 1px recessed mortar
    fillLayeredNoise(api, '#c2bbb1', 6, 4, 929, 92, 8);
    const brickTones = ['#a34d3d', '#964435', '#ad5544', '#8b3d30'];
    for (let row = 0; row < 4; row++) {
      const y0 = row * 8;
      const offset = (row % 2) * 8;
      for (let ly = 0; ly < 7; ly++) {
        const y = y0 + ly;
        for (let x = 0; x < TILE_PX; x++) {
          const bx = (x + offset) % 16;
          if (bx === 0) continue; // 1px vertical mortar seam
          const brickId = Math.floor(((x + offset) % 32) / 16) + row * 2;
          const base = brickTones[brickId % brickTones.length];
          const n = (api.rnd(x, y, 931 + row) - 0.5) * 14 + (api.fbm(x, y, 5, 933) - 0.5) * 12;
          const topEdge = ly === 0 || bx === 1 ? 11 : 0;
          const botEdge = ly === 6 || bx === 15 ? -13 : 0;
          const h = ly === 0 ? 164 : ly === 6 ? 128 : 148;
          api.px(x, y, shiftRgb(base, n + topEdge + botEdge, 3), h, 0.84);
        }
      }
    }
  },

  [TILE.CRAFTING_TOP]: (api) => {
    // Faithful-32+ Minecraft Crafting Table Top: warm oak border + beveled 3x3 crafting grid
    fillLayeredNoise(api, '#a97a44', 10, 5, 870, 140, 10);
    // 2px dark oak outer frame
    api.rect(0, 0, TILE_PX, 2, '#694722', 164);
    api.rect(0, 30, TILE_PX, 2, '#5c3d1c', 132);
    api.rect(0, 0, 2, TILE_PX, '#694722', 164);
    api.rect(30, 0, 2, TILE_PX, '#5c3d1c', 132);
    api.rect(2, 2, 28, 1, '#c7995e', 168);
    api.rect(2, 2, 1, 28, '#c7995e', 168);
    // Crisp 3x3 recessed crafting grid slots (at x/y = 11 and 20)
    for (const g of [11, 20]) {
      api.rect(g, 2, 1, 28, '#4f3316', 92);
      api.rect(g + 1, 2, 1, 28, '#c7985e', 152);
      api.rect(2, g, 28, 1, '#4f3316', 92);
      api.rect(2, g + 1, 28, 1, '#c7985e', 152);
    }
  },

  [TILE.CRAFTING_SIDE]: (api) => {
    // Faithful-32+ Minecraft Crafting Table Side: 32x32 oak planks + wooden lip + saw & hammer
    paintOakPlanks(api, 871);
    // Darker oak workbench tabletop overhang (y = 0..6)
    api.rect(0, 0, TILE_PX, 5, '#734e26', 166);
    api.rect(0, 0, TILE_PX, 1, '#946836', 176);
    api.rect(0, 5, TILE_PX, 2, '#4d3216', 102);
    // Hanging iron saw on left (x 5..11, y 9..22)
    api.rect(6, 9, 4, 2, '#5c3b1c', 166);
    api.rect(5, 11, 2, 3, '#784f27', 164);
    api.rect(9, 11, 2, 3, '#784f27', 164);
    api.rect(6, 13, 4, 9, '#b8c2cc', 176, 0.34, 0.72);
    api.rect(6, 13, 1, 9, '#e2eaf2', 186, 0.24, 0.8);
    for (let ty = 14; ty < 22; ty += 2) {
      api.px(10, ty, '#dce4ec', 172, 0.3, 0.75);
    }
    // Hanging blacksmith hammer on right (x 19..26, y 10..23)
    api.rect(19, 10, 8, 4, '#5e656e', 178, 0.36, 0.74);
    api.rect(19, 10, 8, 1, '#9aa3ad', 188, 0.28, 0.8);
    api.rect(22, 14, 2, 10, '#6e4720', 164, 0.8);
    api.rect(22, 14, 1, 10, '#8f6030', 170, 0.78);
  },

  [TILE.FURNACE_FRONT]: (api) => {
    // Faithful-32+ Minecraft Furnace Front: chiseled stone masonry + arched firebox + glowing embers
    TILE_PAINTERS[TILE.FURNACE_SIDE](api);
    // Upper smelting chamber recess
    api.rect(7, 4, 18, 10, '#363636', 102);
    api.rect(8, 5, 16, 8, '#1e1e1e', 78);
    api.rect(9, 5, 14, 2, '#141414', 68);
    // Stone shelf divider
    api.rect(5, 14, 22, 4, '#8f8f8f', 162);
    api.rect(5, 14, 22, 1, '#adadad', 174);
    api.rect(5, 17, 22, 1, '#595959', 112);
    // Lower fuel firebox with glowing embers & flickering flames
    api.rect(7, 20, 18, 10, '#303030', 100);
    api.rect(8, 21, 16, 8, '#1a1514', 76);
    api.rect(9, 25, 14, 4, '#d94e0c', 132, 0.32);
    api.emitRect(9, 25, 14, 4, '#cf4408');
    api.rect(10, 23, 12, 4, '#ff8c1a', 152, 0.26);
    api.emitRect(10, 23, 12, 4, '#f57e12');
    api.rect(12, 24, 8, 3, '#ffe159', 168, 0.2);
    api.emitRect(12, 24, 8, 3, '#ffd540');
    api.rect(14, 25, 4, 2, '#fff9c4', 180, 0.16);
    api.emitRect(14, 25, 4, 2, '#fff4ad');
  },

  [TILE.FURNACE_SIDE]: (api) => {
    paintStoneBase(api, 881);
    // Chiseled horizontal furnace stone masonry bands
    for (const sy of [0, 10, 20, 31]) {
      api.rect(0, sy, TILE_PX, 1, '#545454', 96);
      if (sy < 31) api.rect(0, sy + 1, TILE_PX, 1, '#9c9c9c', 156);
    }
    api.rect(15, 0, 1, 10, '#5a5a5a', 100);
    api.rect(7, 10, 1, 10, '#5a5a5a', 100);
    api.rect(23, 10, 1, 10, '#5a5a5a', 100);
    api.rect(15, 20, 1, 11, '#5a5a5a', 100);
  },

  [TILE.FURNACE_TOP]: (api) => {
    paintStoneBase(api, 880);
    // Iconic smooth Minecraft furnace top stone slab with mitered inner border
    api.rect(0, 0, TILE_PX, 2, '#5a5a5a', 104);
    api.rect(0, 30, TILE_PX, 2, '#5a5a5a', 104);
    api.rect(0, 0, 2, TILE_PX, '#5a5a5a', 104);
    api.rect(30, 0, 2, TILE_PX, '#5a5a5a', 104);
    api.rect(3, 3, 26, 1, '#a6a6a6', 162);
    api.rect(3, 3, 1, 26, '#a6a6a6', 162);
    api.rect(3, 28, 26, 1, '#666666', 118);
    api.rect(28, 3, 1, 26, '#666666', 118);
  },

  [TILE.SNOW]: (api) => {
    // Crisp winter Minecraft snow with delicate cool blue-white powder contours
    const [br, bg, bb] = parseHex('#f0f6fc');
    for (let y = 0; y < TILE_PX; y++) {
      for (let x = 0; x < TILE_PX; x++) {
        const f = api.fbm(x, y, 6, 980);
        const sparkle = api.rnd(x, y, 981) > 0.94 ? 10 : 0;
        const delta = (f - 0.5) * 16 + sparkle;
        api.px(
          x,
          y,
          `rgb(${clampByte(br + delta * 0.85)},${clampByte(bg + delta * 0.95)},${clampByte(bb + delta)})`,
          clampByte(126 + f * 26 + sparkle),
          sparkle > 0 ? 0.52 : 0.94,
        );
      }
    }
  },

  [TILE.SNOW_SIDE]: (api) => {
    TILE_PAINTERS[TILE.DIRT](api);
    for (let x = 0; x < TILE_PX; x++) {
      const wave = valueNoise2D(x / 3.4, 0.5, 10, 333);
      const depth = 6 + Math.floor(wave * 5 + api.rnd(x, 0, 335) * 2);
      for (let y = 0; y < depth; y++) {
        const cool = y === depth - 1 ? -18 : y === depth - 2 ? -8 : 0;
        const n = (api.rnd(x, y, 337) - 0.5) * 8;
        api.px(
          x,
          y,
          `rgb(${clampByte(242 + cool + n)},${clampByte(248 + cool * 0.7 + n)},${clampByte(255 + cool * 0.4 + n)})`,
          clampByte(162 - y * 2),
          0.93,
        );
      }
      if (depth < TILE_PX) api.px(x, depth, '#5b4331', 102, 0.94);
    }
  },

  [TILE.ICE]: (api) => {
    // Translucent Minecraft Glacial Ice with delicate diagonal crystal fractures
    for (let y = 0; y < TILE_PX; y++) {
      for (let x = 0; x < TILE_PX; x++) {
        const f = api.fbm(x, y, 6, 985);
        const crack = worleyNoise2D(x / 9, y / 9, 4, 987);
        const diag = Math.abs((x - y + 32) % 16 - 5) <= 0.6 && y > 3 && y < 27;
        const bright = crack < 0.09 || diag;
        const r = clampByte((bright ? 220 : 146) + (f - 0.5) * 22);
        const g = clampByte((bright ? 242 : 198) + (f - 0.5) * 18);
        const b = clampByte((bright ? 255 : 248) + (f - 0.5) * 12);
        api.px(x, y, `rgba(${r},${g},${b},${bright ? 0.9 : 0.8})`, bright ? 168 : 132, bright ? 0.1 : 0.18);
      }
    }
  },

  [TILE.BIRCH_LOG_SIDE]: (api) => {
    // Faithful-32+ Minecraft Birch Bark: creamy papery white bark with dark horizontal lenticel scars
    fillLayeredNoise(api, '#e7e5de', 9, 5, 804, 138, 12);
    const scars: Array<[number, number, number, number]> = [
      [2, 3, 9, 2], [19, 5, 8, 2], [7, 11, 11, 2], [23, 14, 7, 2],
      [1, 19, 8, 2], [14, 21, 10, 2], [5, 27, 11, 2], [22, 28, 7, 2],
    ];
    for (const [sx, sy, sw, sh] of scars) {
      for (let dy = 0; dy < sh; dy++) {
        for (let dx = 0; dx < sw; dx++) {
          const px = (sx + dx) % TILE_PX;
          const py = (sy + dy) % TILE_PX;
          const edge = dx === 0 || dx === sw - 1;
          const col = edge ? '#6e6a62' : dy === 0 ? '#2b2a27' : '#43413c';
          api.px(px, py, col, edge ? 116 : 96, 0.9);
        }
      }
    }
  },

  [TILE.BIRCH_LOG_TOP]: (api) => {
    paintLogTop32(
      api,
      { base: '#e6e5de', light: '#f4f3ee', dark: '#363532', innerEdge: '#807966' },
      { base: '#d9c896', light: '#e8d8aa', dark: '#b5a170' },
      803,
    );
  },

  [TILE.BIRCH_LEAVES]: (api) => {
    paintLeafCanopy(api, '#4b782b', '#669d3f', '#7eb651', '#95ca66', 821);
  },

  [TILE.CACTUS_SIDE]: (api) => {
    // Faithful-32+ Minecraft Fluted Cactus with 32x32 vertical ribs & crisp spines
    for (let x = 0; x < TILE_PX; x++) {
      const rib = Math.sin((x / 8) * Math.PI * 2);
      for (let y = 0; y < TILE_PX; y++) {
        const fine = (api.rnd(x, y, 730) - 0.5) * 10;
        const base = rib > 0.45 ? '#619d3e' : rib < -0.45 ? '#315b1b' : '#4a802d';
        api.px(x, y, shiftRgb(base, fine), clampByte(132 + rib * 28), 0.86);
      }
    }
    // Classic Minecraft black-base cactus spines on rib crests
    for (let rx = 2; rx < TILE_PX; rx += 8) {
      for (let ry = 3; ry < TILE_PX; ry += 7) {
        api.px(rx, ry, '#1c3310', 152);
        api.px(rx + 1, ry, '#dfd7ab', 176);
        api.px(rx, ry + 1, '#254216', 148);
      }
    }
  },

  [TILE.CACTUS_TOP]: (api) => {
    fillLayeredNoise(api, '#4d832f', 9, 4, 732, 134, 12);
    api.rect(0, 0, TILE_PX, 2, '#2d5319', 154);
    api.rect(0, 30, TILE_PX, 2, '#2d5319', 154);
    api.rect(0, 0, 2, TILE_PX, '#2d5319', 154);
    api.rect(30, 0, 2, TILE_PX, '#2d5319', 154);
    api.rect(5, 5, 22, 1, '#68a644', 158);
    api.rect(5, 26, 22, 1, '#68a644', 158);
    api.rect(5, 5, 1, 22, '#68a644', 158);
    api.rect(26, 5, 1, 22, '#68a644', 158);
    api.rect(12, 12, 8, 8, '#376320', 112);
    api.rect(14, 14, 4, 4, '#79ba52', 162);
  },

  [TILE.TALL_GRASS]: (api) => {
    // Graceful 32x32 Minecraft meadow grass blades curving naturally from the soil
    const blades: Array<[number, number, number]> = [
      [5, 16, -2], [9, 24, -1], [13, 21, 0], [16, 26, 1],
      [20, 22, 1], [24, 24, 2], [27, 15, 2], [11, 14, -1], [22, 16, 1],
    ];
    for (const [bx, bh, lean] of blades) {
      for (let i = 0; i < bh; i++) {
        const t = i / bh;
        const y = 31 - i;
        const x = Math.max(1, Math.min(30, Math.round(bx + lean * t * t * 2.2)));
        const col = t > 0.72 ? '#78be4b' : t > 0.35 ? '#569b33' : '#396d20';
        api.px(x, y, col, clampByte(132 + t * 34), 0.86);
        if (t < 0.68 && x + 1 < TILE_PX) {
          api.px(x + 1, y, t > 0.35 ? '#4c8c2c' : '#2f5c1a', clampByte(124 + t * 24), 0.88);
        }
      }
    }
  },

  [TILE.FLOWER_RED]: (api) => {
    // Classic 32x32 Minecraft Poppy: crisp stem, two side leaves, scarlet cup petals & dark stamen
    for (let y = 12; y < 32; y++) {
      const x = 15 + (y > 22 ? 0 : y > 17 ? 1 : 0);
      api.px(x, y, '#4a8c28', 142);
      api.px(x + 1, y, '#386d1d', 132);
    }
    // Side leaves
    api.rect(11, 20, 4, 2, '#5ca334', 148);
    api.rect(10, 19, 3, 2, '#4a8c28', 144);
    api.rect(17, 23, 4, 2, '#5ca334', 148);
    api.rect(19, 22, 3, 2, '#4a8c28', 144);
    // Scarlet poppy blossom (y 4..13, x 10..21)
    api.rect(11, 5, 10, 7, '#c7221a', 158);
    api.rect(12, 4, 8, 9, '#e33126', 166);
    api.rect(10, 6, 12, 5, '#d6281e', 162);
    api.rect(13, 5, 6, 2, '#ff594d', 176);
    // Iconic dark poppy center
    api.rect(14, 7, 4, 3, '#241a1a', 136);
    api.px(15, 8, '#4a3535', 146);
  },

  [TILE.FLOWER_YELLOW]: (api) => {
    // Classic 32x32 Minecraft Dandelion: sunny golden blossom on a tender green stem
    for (let y = 14; y < 32; y++) {
      const x = 15 + (y < 20 ? 1 : 0);
      api.px(x, y, '#4e932a', 142);
      api.px(x + 1, y, '#3b731e', 132);
    }
    api.rect(11, 22, 4, 2, '#5fa636', 148);
    api.rect(17, 25, 4, 2, '#5fa636', 148);
    // Dandelion golden crown
    api.rect(11, 7, 10, 7, '#e6ba1e', 162);
    api.rect(12, 6, 8, 9, '#f7dd36', 170);
    api.rect(10, 8, 12, 5, '#f0ce29', 166);
    api.rect(13, 7, 6, 3, '#fff47d', 180);
    api.rect(14, 10, 4, 2, '#c99312', 148);
  },

  [TILE.BOOKSHELF_SIDE]: (api) => {
    // Faithful-32+ Minecraft Bookshelf: 32x32 oak plank shelves filled with leather-bound tomes
    paintOakPlanks(api, 895);
    const spineColors = ['#a82e26', '#2b589e', '#387d2f', '#c99a26', '#7d4925', '#d9d0b4', '#26807a', '#6c3483'];
    for (const shelfY of [5, 19]) {
      api.rect(0, shelfY, TILE_PX, 10, '#2e1e0e', 88, 0.9);
      let bx = 1;
      while (bx < 30) {
        const bw = 3 + Math.floor(api.rnd(bx, shelfY, 898) * 2);
        if (bx + bw > 31) break;
        const skip = api.rnd(bx, shelfY + 1, 899) < 0.08;
        if (!skip) {
          const col = spineColors[Math.floor(api.rnd(bx, shelfY + 2, 900) * spineColors.length)];
          const topOff = api.rnd(bx, shelfY + 3, 901) > 0.62 ? 1 : 0;
          const bh = 10 - topOff;
          api.rect(bx, shelfY + topOff, bw, bh, col, 154, 0.78);
          api.rect(bx, shelfY + topOff, 1, bh, shiftRgb(col, 16), 162, 0.76);
          api.rect(bx + bw - 1, shelfY + topOff, 1, bh, shiftRgb(col, -20), 134, 0.84);
          // Gold spine band
          api.rect(bx, shelfY + topOff + 2, bw, 1, '#e6d391', 164, 0.5);
          api.rect(bx, shelfY + 8, bw, 1, '#d4c17d', 158, 0.55);
        }
        bx += bw;
      }
      // Shelf divider lip
      api.rect(0, shelfY + 10, TILE_PX, 1, '#c9a36b', 156);
    }
  },

  [TILE.TNT_SIDE]: (api) => {
    // Faithful-32+ Minecraft TNT: crimson dynamite sticks wrapped in crisp white TNT band
    for (let y = 0; y < TILE_PX; y++) {
      for (let x = 0; x < TILE_PX; x++) {
        if (y >= 10 && y <= 21) {
          const bandCol = y === 10 || y === 21 ? '#d4d4ce' : y === 11 || y === 20 ? '#e6e6e0' : '#f4f4ee';
          api.px(x, y, shiftRgb(bandCol, (api.rnd(x, y, 912) - 0.5) * 6), 156, 0.86);
        } else {
          const stickX = x % 6;
          const seam = stickX === 0;
          const highlight = stickX === 2;
          const col = seam ? '#7a1c14' : highlight ? '#e0473a' : '#c43225';
          api.px(x, y, shiftRgb(col, (api.rnd(x, y, 913) - 0.5) * 10), seam ? 96 : highlight ? 166 : 144, 0.82);
        }
      }
    }
    // Crisp 32x32 "TNT" lettering centered on white band
    const drawLetter = (ox: number, rows: string[]) => {
      for (let r = 0; r < rows.length; r++) {
        for (let c = 0; c < rows[r].length; c++) {
          if (rows[r][c] === '#') api.px(ox + c, 12 + r, '#1a1a1a', 162, 0.8);
        }
      }
    };
    const T = ['######', '######', '..##..', '..##..', '..##..', '..##..', '..##..', '..##..'];
    const N = ['##..##', '###.##', '######', '##.###', '##..##', '##..##', '##..##', '##..##'];
    drawLetter(4, T);
    drawLetter(13, N);
    drawLetter(22, T);
  },

  [TILE.TNT_TOP]: (api) => {
    fillLayeredNoise(api, '#852017', 8, 4, 915, 118, 10);
    for (let gy = 2; gy < 30; gy += 6) {
      for (let gx = 2; gx < 30; gx += 6) {
        api.rect(gx, gy, 5, 5, '#c9382a', 154, 0.82);
        api.rect(gx + 1, gy + 1, 3, 3, '#df4b3d', 164, 0.8);
        api.px(gx + 2, gy + 2, '#f2e8c9', 172, 0.85);
      }
    }
    api.rect(12, 12, 8, 8, '#dedede', 162);
    api.rect(14, 14, 4, 4, '#3a3a3a', 124);
  },

  [TILE.GLOWSTONE]: (api) => {
    // Faithful-32+ Minecraft Glowstone: crystalline amber-gold mineral clusters with dark veins & warm bloom
    for (let y = 0; y < TILE_PX; y++) {
      for (let x = 0; x < TILE_PX; x++) {
        const cell = worleyNoise2D(x / 6.2, y / 6.2, 5, 920);
        const f = api.fbm(x, y, 5, 921);
        const fine = (api.rnd(x, y, 923) - 0.5) * 14;
        if (cell < 0.14) {
          api.px(x, y, shiftRgb('#6b4110', fine), 96, 0.72);
          api.emit(x, y, '#3b2106');
        } else if (cell > 0.56 || f > 0.68) {
          api.px(x, y, shiftRgb('#fff29c', fine * 0.5), 212, 0.24);
          api.emit(x, y, '#ffe57a');
        } else if (cell > 0.34) {
          api.px(x, y, shiftRgb('#f2c849', fine * 0.7), 178, 0.32);
          api.emit(x, y, '#e0ac30');
        } else {
          api.px(x, y, shiftRgb('#ba7f1e', fine * 0.8), 144, 0.42);
          api.emit(x, y, '#8f5b12');
        }
      }
    }
  },

  [TILE.OBSIDIAN]: (api) => {
    // Faithful-32+ Minecraft Obsidian: volcanic purple-black glass with conchoidal fracture sheen
    for (let y = 0; y < TILE_PX; y++) {
      for (let x = 0; x < TILE_PX; x++) {
        const cell = worleyNoise2D(x / 6.5, y / 6.5, 5, 910);
        const f = api.fbm(x, y, 5, 911);
        const fine = (api.rnd(x, y, 913) - 0.5) * 10;
        const base =
          cell < 0.14
            ? '#0a0612'
            : cell > 0.62 && f > 0.5
              ? '#3d2863'
              : f > 0.56
                ? '#261840'
                : '#150d24';
        api.px(x, y, shiftRgb(base, fine), clampByte(112 + cell * 82), 0.32, 0.2);
      }
    }
  },
};
