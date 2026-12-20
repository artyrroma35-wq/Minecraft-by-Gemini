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

export const TILE_PAINTERS_PART_3: Record<number, TilePainter> = {

  [TILE.JUKEBOX_SIDE]: (api) => {
    fillLayeredNoise(api, '#693a1e', 10, 5, 870, 146, 14);
    api.rect(0, 0, TILE_PX, 3, '#422210', 184, 0.72);
    api.rect(0, 29, TILE_PX, 3, '#422210', 184, 0.72);
    api.rect(0, 0, 3, TILE_PX, '#422210', 184, 0.72);
    api.rect(29, 0, 3, TILE_PX, '#422210', 184, 0.72);
    // Recessed acoustic speaker grille + golden diamond inlay
    api.rect(6, 7, 20, 18, '#381e0f', 92, 0.84);
    for (let y = 9; y < 24; y += 3) {
      api.rect(8, y, 16, 1, '#1e1008', 48, 0.9);
      api.rect(8, y + 1, 16, 1, '#874f2b', 154, 0.78);
    }
    api.rect(14, 14, 4, 4, '#3be8f5', 220, 0.18, 0.45);
    api.emitRect(15, 15, 2, 2, '#38e8ff');
  },

  [TILE.COBWEB]: (api) => {
    // Crisp radial + concentric dusty white cobweb strands on transparent cutout
    for (let i = 0; i < TILE_PX; i++) {
      api.px(i, i, '#e6e8ec', 150, 0.92);
      api.px(31 - i, i, '#e6e8ec', 150, 0.92);
      api.px(15, i, '#d8dce3', 142, 0.94);
      api.px(i, 15, '#d8dce3', 142, 0.94);
    }
    for (const r of [5, 10, 14]) {
      for (let a = 0; a < 48; a++) {
        const ang = (a / 48) * Math.PI * 2;
        const x = Math.round(15.5 + Math.cos(ang) * r);
        const y = Math.round(15.5 + Math.sin(ang) * r);
        if (x >= 0 && x < TILE_PX && y >= 0 && y < TILE_PX) {
          api.px(x, y, '#f1f5f9', 158, 0.92);
        }
      }
    }
  },

  [TILE.MOSS_BLOCK]: (api) => {
    for (let y = 0; y < TILE_PX; y++) {
      for (let x = 0; x < TILE_PX; x++) {
        const f = api.fbm(x, y, 5, 890);
        const tuft = (api.rnd(x, y, 891) - 0.5) * 22;
        const base = f > 0.62 ? '#78b83d' : f > 0.36 ? '#57962c' : '#3d701e';
        api.px(x, y, shiftRgb(base, tuft, 4), clampByte(120 + f * 75), 0.95);
      }
    }
  },

  [TILE.GLOW_VINES]: (api) => {
    // Hanging emerald cave vines studded with radiant golden glow berries!
    const stalks = [7, 15, 23];
    for (const sx of stalks) {
      const len = sx === 15 ? 30 : 24;
      for (let y = 0; y < len; y++) {
        const wave = Math.round(Math.sin(y * 0.45 + sx) * 1.2);
        const x = Math.max(1, Math.min(30, sx + wave));
        api.px(x, y, '#2f7a32', 148, 0.82);
        api.px(x + 1, y, '#4ea344', 162, 0.8);
        if (y % 5 === 2) {
          api.rect(x - 2, y, 2, 2, '#5cb84d', 166, 0.82);
          api.rect(x + 2, y + 1, 2, 2, '#3d8f3b', 154, 0.82);
        }
      }
    }
    const berries: Array<[number, number]> = [[6, 8], [15, 13], [22, 10], [14, 24], [8, 19], [23, 20]];
    for (const [bx, by] of berries) {
      api.rect(bx, by, 3, 3, '#ffaa1d', 208, 0.22);
      api.emitRect(bx, by, 3, 3, '#ff9c14');
      api.px(bx + 1, by + 1, '#fff6b0', 236, 0.12);
      api.emit(bx + 1, by + 1, '#fff299');
    }
  },

  [TILE.CHISELED_SANDSTONE]: (api) => {
    TILE_PAINTERS[TILE.SANDSTONE_TOP](api);
    // Double carved temple border + iconic geometric glyph in center
    api.rect(2, 2, 28, 2, '#b8a269', 92);
    api.rect(2, 28, 28, 2, '#b8a269', 92);
    api.rect(2, 2, 2, 28, '#b8a269', 92);
    api.rect(28, 2, 2, 28, '#b8a269', 92);
    // Temple creeper/sun face glyph relief
    api.rect(8, 8, 5, 5, '#9e874e', 74);
    api.rect(19, 8, 5, 5, '#9e874e', 74);
    api.rect(13, 13, 6, 5, '#9e874e', 74);
    api.rect(10, 17, 12, 4, '#9e874e', 74);
    api.rect(10, 21, 3, 4, '#9e874e', 74);
    api.rect(19, 21, 3, 4, '#9e874e', 74);
  },

  [TILE.PRESSURE_PLATE]: (api) => {
    fillLayeredNoise(api, '#8d9299', 9, 4, 920, 148, 14);
    api.rect(0, 0, TILE_PX, 2, '#b5bcc4', 178, 0.78);
    api.rect(0, 0, 2, TILE_PX, '#b5bcc4', 178, 0.78);
    api.rect(0, 30, TILE_PX, 2, '#5c6066', 102, 0.86);
    api.rect(30, 0, 2, TILE_PX, '#5c6066', 102, 0.86);
  },

  [TILE.REDSTONE_ORE]: (api) => {
    TILE_PAINTERS[TILE.STONE](api);
    const specks: Array<[number, number, number, number]> = [
      [4, 5, 4, 3], [14, 3, 5, 3], [22, 8, 4, 4], [7, 15, 5, 3],
      [18, 16, 4, 4], [4, 24, 5, 3], [15, 25, 4, 3], [24, 22, 4, 4],
    ];
    for (const [sx, sy, sw, sh] of specks) {
      api.rect(sx, sy, sw, sh, '#991b1b', 180, 0.42, 0.2);
      api.rect(sx + 1, sy, Math.max(1, sw - 2), Math.max(1, sh - 1), '#ef4444', 216, 0.28, 0.25);
      api.px(sx + 1, sy, '#fca5a5', 238, 0.16, 0.3);
      api.emitRect(sx, sy, sw, sh, '#dc2626');
    }
  },

  [TILE.REDSTONE_DUST]: (api) => {
    // Deep unpowered crimson mineral powder
    for (let y = 0; y < TILE_PX; y++) {
      for (let x = 0; x < TILE_PX; x++) {
        const n = (api.rnd(x, y, 930) - 0.5) * 28;
        api.px(x, y, shiftRgb('#5c0e0e', n), clampByte(112 + n), 0.72, 0.12);
      }
    }
  },

  [TILE.REDSTONE_DUST_ON]: (api) => {
    // Vibrant glowing ruby-red active redstone energy trace
    for (let y = 0; y < TILE_PX; y++) {
      for (let x = 0; x < TILE_PX; x++) {
        const n = (api.rnd(x, y, 935) - 0.5) * 32;
        const hot = api.rnd(x, y, 936) > 0.78;
        api.px(x, y, hot ? '#ff9999' : shiftRgb('#ff2424', n), hot ? 240 : 196, 0.22, 0.2);
        api.emit(x, y, hot ? '#ff6b6b' : '#ee1a1a');
      }
    }
  },

  [TILE.REDSTONE_TORCH]: (api) => {
    // Wooden stem with glowing ruby-red crystal head
    api.rect(14, 12, 4, 20, '#7c552e', 135, 0.84);
    api.rect(15, 12, 2, 20, '#966939', 155, 0.82);
    api.rect(12, 4, 8, 8, '#b91c1c', 185, 0.34, 0.18);
    api.rect(13, 5, 6, 6, '#ef4444', 225, 0.22, 0.22);
    api.rect(14, 6, 4, 4, '#fecaca', 248, 0.12, 0.25);
    api.emitRect(12, 4, 8, 8, '#ff2e2e');
  },

  [TILE.PISTON_TOP]: (api) => {
    // Warm reinforced oak plank pusher plate with iron bolt rivets
    TILE_PAINTERS[TILE.OAK_PLANKS](api);
    api.rect(0, 0, TILE_PX, 2, '#d1a86a', 176, 0.72);
    api.rect(0, 30, TILE_PX, 2, '#6b4a24', 96, 0.84);
    api.rect(0, 0, 2, TILE_PX, '#d1a86a', 176, 0.72);
    api.rect(30, 0, 2, TILE_PX, '#6b4a24', 96, 0.84);
    for (const [bx, by] of [[4, 4], [25, 4], [4, 25], [25, 25]]) {
      api.rect(bx, by, 3, 3, '#64748b', 190, 0.34, 0.65);
      api.px(bx, by, '#cbd5e1', 216, 0.24, 0.75);
    }
  },

  [TILE.PISTON_TOP_STICKY]: (api) => {
    TILE_PAINTERS[TILE.PISTON_TOP](api);
    // Glossy emerald-lime slime adhesive layer across piston face
    for (let y = 3; y < 29; y++) {
      for (let x = 3; x < 29; x++) {
        const blob = api.fbm(x, y, 4, 945);
        if (blob > 0.32) {
          const gloss = blob > 0.68;
          api.px(x, y, gloss ? '#bbf7d0' : blob > 0.5 ? '#86efac' : '#4ade80', gloss ? 215 : 172, 0.2, 0.08);
        }
      }
    }
  },

  [TILE.PISTON_SIDE]: (api) => {
    // Upper oak rim + heavy forged iron band + cobblestone mechanical housing
    TILE_PAINTERS[TILE.COBBLESTONE](api);
    // Top oak piston head collar (y 0..7)
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < TILE_PX; x++) {
        const grain = ((x + y * 3) % 7 === 0 ? -12 : 0) + (api.rnd(x, y, 950) - 0.5) * 10;
        api.px(x, y, shiftRgb('#b38850', grain), 166, 0.78);
      }
    }
    // Iron reinforcement collar (y 8..13) with vertical brackets
    api.rect(0, 8, TILE_PX, 5, '#6b7280', 184, 0.36, 0.62);
    api.rect(0, 8, TILE_PX, 1, '#cbd5e1', 212, 0.26, 0.72);
    api.rect(0, 12, TILE_PX, 1, '#374151', 96, 0.48, 0.52);
    api.rect(12, 8, 8, 22, '#525b66', 175, 0.38, 0.62);
    api.rect(14, 14, 4, 12, '#3b424c', 110, 0.5, 0.45);
  },

  [TILE.PISTON_BOTTOM]: (api) => {
    TILE_PAINTERS[TILE.COBBLESTONE](api);
    api.rect(6, 6, 20, 20, '#4b5563', 132, 0.44, 0.48);
    api.rect(10, 10, 12, 12, '#374151', 92, 0.52, 0.42);
    api.rect(13, 13, 6, 6, '#991b1b', 160, 0.35, 0.2);
  },

  [TILE.STONE_BUTTON]: (api) => {
    fillLayeredNoise(api, '#898e96', 10, 4, 960, 152, 14);
    api.rect(0, 0, TILE_PX, 3, '#c4cad2', 186, 0.76);
    api.rect(0, 0, 3, TILE_PX, '#c4cad2', 186, 0.76);
    api.rect(0, 29, TILE_PX, 3, '#4b5058', 94, 0.86);
    api.rect(29, 0, 3, TILE_PX, '#4b5058', 94, 0.86);
  },

  [TILE.END_STONE]: (api) => {
    // Cratered lunar stone with Worley porous dimples & calibrated parchment rim highlights (no HDR blowout)
    for (let y = 0; y < TILE_PX; y++) {
      for (let x = 0; x < TILE_PX; x++) {
        const cell = worleyNoise2D(x / 8, y / 8, 4, 973);
        const f = api.fbm(x, y, 5, 970);
        const grain = (api.rnd(x, y, 972) - 0.5) * 14;
        const isCrater = cell > 0.68;
        const isRim = cell > 0.56 && cell <= 0.68;
        const base = isCrater ? '#9c9e64' : isRim ? '#dcdea8' : f > 0.58 ? '#d1d39a' : '#c4c788';
        const h = isCrater ? 84 : isRim ? 186 : clampByte(138 + f * 34);
        api.px(x, y, shiftRgb(base, grain, 4), h, isCrater ? 0.94 : 0.84);
      }
    }
  },

  [TILE.PURPUR]: (api) => {
    // Chiseled End-City lavender purpur tiles
    fillLayeredNoise(api, '#a979a9', 9, 4, 980, 148, 12);
    api.rect(0, 0, TILE_PX, 2, '#c89bc8', 176, 0.78);
    api.rect(0, 15, TILE_PX, 2, '#7d507d', 98, 0.88);
    api.rect(0, 30, TILE_PX, 2, '#7d507d', 98, 0.88);
    api.rect(15, 0, 2, 16, '#7d507d', 98, 0.88);
    api.rect(7, 16, 2, 16, '#7d507d', 98, 0.88);
    api.rect(23, 16, 2, 16, '#7d507d', 98, 0.88);
    api.rect(2, 2, 12, 12, '#b98ab9', 162, 0.8);
    api.rect(18, 2, 12, 12, '#b282b2', 158, 0.8);
  },

  [TILE.END_PORTAL_FRAME_TOP]: (api) => {
    // Ornate teal stone border framing pale End Stone Eye socket
    fillLayeredNoise(api, '#477c6e', 10, 4, 985, 166, 12);
    api.rect(0, 0, TILE_PX, 3, '#6ca898', 194, 0.74);
    api.rect(0, 29, TILE_PX, 3, '#2d5348', 112, 0.86);
    api.rect(0, 0, 3, TILE_PX, '#6ca898', 194, 0.74);
    api.rect(29, 0, 3, TILE_PX, '#2d5348', 112, 0.86);
    api.rect(7, 7, 18, 18, '#dcdf9f', 132, 0.84);
    api.rect(10, 10, 12, 12, '#213f37', 74, 0.9);
  },

  [TILE.END_PORTAL_FRAME_SIDE]: (api) => {
    // Teal upper cornice + End Stone base
    for (let y = 0; y < TILE_PX; y++) {
      for (let x = 0; x < TILE_PX; x++) {
        const g = (api.rnd(x, y, 986) - 0.5) * 14;
        if (y < 9) {
          const c = y < 2 ? '#6ca898' : y > 7 ? '#2c5247' : '#477c6e';
          api.px(x, y, shiftRgb(c, g, 3), 170, 0.78);
        } else {
          const base = api.fbm(x, y, 4, 987) < 0.3 ? '#b8ba7c' : '#dcdf9f';
          api.px(x, y, shiftRgb(base, g, 3), 140, 0.86);
        }
      }
    }
    // Carved cyan-gold filigree tabs
    api.rect(4, 9, 5, 6, '#38685c', 152, 0.8);
    api.rect(23, 9, 5, 6, '#38685c', 152, 0.8);
  },

  [TILE.END_PORTAL_EYE]: (api) => {
    fillLayeredNoise(api, '#10b981', 12, 4, 990, 188, 12);
    api.rect(0, 0, TILE_PX, 3, '#047857', 142, 0.35);
    api.rect(0, 29, TILE_PX, 3, '#047857', 142, 0.35);
    api.rect(12, 6, 8, 20, '#022c22', 110, 0.2);
    api.rect(14, 10, 4, 12, '#000000', 95, 0.15);
    api.rect(7, 7, 5, 5, '#a7f3d0', 224, 0.12);
    api.emitRect(4, 4, 24, 24, '#22c55e');
  },

  [TILE.END_PORTAL]: (api) => {
    // Deep cosmic starry void plane with glowing cyan/violet nebula stars!
    for (let y = 0; y < TILE_PX; y++) {
      for (let x = 0; x < TILE_PX; x++) {
        const neb = api.fbm(x, y, 5, 992);
        const r = api.rnd(x, y, 993);
        let col = neb > 0.56 ? '#1c1038' : '#090714';
        if (r > 0.968) col = '#67e8f9';
        else if (r > 0.945) col = '#e879f9';
        else if (r > 0.922) col = '#818cf8';
        api.px(x, y, col, 180, 0.18);
        if (r > 0.922) {
          api.emit(x, y, col);
        }
      }
    }
  },

  [TILE.DRAGON_EGG]: (api) => {
    // Glossy obsidian eggshell speckled with royal magenta-purple runes
    for (let y = 0; y < TILE_PX; y++) {
      for (let x = 0; x < TILE_PX; x++) {
        const r = api.rnd(x, y, 995);
        const col = r > 0.91 ? '#a855f7' : r > 0.83 ? '#581c87' : r > 0.45 ? '#15101e' : '#0b0812';
        api.px(x, y, col, r > 0.91 ? 196 : 144, 0.34, 0.25);
        if (r > 0.93) api.emit(x, y, '#c026d3');
      }
    }
  },

  // --- Expansions 1-5: 28 Ultra-Detail 32x32 Block Tiles (112..139) ---
  [TILE.DEEPSLATE]: (api) => {
    for (let y = 0; y < TILE_PX; y++) {
      for (let x = 0; x < TILE_PX; x++) {
        const band = Math.sin(y * 0.52 + api.fbm(x, y, 6, 1120) * 3.5);
        const grain = (api.rnd(x, y, 1121) - 0.5) * 16;
        const base = band > 0.35 ? '#555863' : band < -0.35 ? '#353740' : '#454752';
        api.px(x, y, shiftRgb(base, grain, 3), clampByte(132 + band * 34), 0.86);
      }
    }
  },

  [TILE.AMETHYST_BLOCK]: (api) => {
    for (let y = 0; y < TILE_PX; y++) {
      for (let x = 0; x < TILE_PX; x++) {
        const cell = worleyNoise2D(x / 8, y / 8, 4, 1130);
        const facet = (x + y * 2) % 9 < 2 ? 22 : 0;
        const base = cell < 0.28 ? '#d8b4fe' : cell < 0.58 ? '#9333ea' : '#581c87';
        api.px(x, y, shiftRgb(base, facet, 6), clampByte(195 - cell * 95), 0.18, 0.42);
        if (cell < 0.18) api.emit(x, y, '#c084fc');
      }
    }
  },

  [TILE.AMETHYST_CLUSTER]: (api) => {
    // Faceted glowing crystal shards radiating upward on transparent cutout
    const shards: Array<[number, number, number, number]> = [
      [13, 4, 6, 26], [7, 10, 5, 20], [20, 9, 5, 21], [4, 17, 4, 13], [24, 16, 4, 14],
    ];
    for (const [sx, sy, sw, sh] of shards) {
      api.rect(sx, sy, sw, sh, '#7e22ce', 175, 0.18, 0.4);
      api.rect(sx + 1, sy + 1, Math.max(1, sw - 2), Math.max(1, sh - 3), '#c084fc', 218, 0.14, 0.46);
      api.rect(sx + 1, sy, Math.max(1, sw - 3), 4, '#f3e8ff', 246, 0.1, 0.5);
      api.emitRect(sx + 1, sy + 1, Math.max(1, sw - 2), Math.max(1, sh - 4), '#a855f7');
    }
  },

  [TILE.SCULK_BLOCK]: (api) => {
    for (let y = 0; y < TILE_PX; y++) {
      for (let x = 0; x < TILE_PX; x++) {
        const vein = api.fbm(x, y, 4, 1150);
        const star = api.rnd(x, y, 1151);
        const glow = star > 0.91 || (vein > 0.66 && star > 0.55);
        const col = glow ? '#2dd4bf' : vein > 0.52 ? '#115e59' : '#081c24';
        api.px(x, y, col, glow ? 196 : 122, glow ? 0.28 : 0.72);
        if (glow) api.emit(x, y, '#14b8a6');
      }
    }
  },

  [TILE.SCULK_SENSOR]: (api) => {
    TILE_PAINTERS[TILE.SCULK_BLOCK](api);
    api.rect(0, 0, TILE_PX, 3, '#0f766e', 178, 0.35);
    api.rect(0, 29, TILE_PX, 3, '#0f766e', 178, 0.35);
    api.rect(10, 10, 12, 12, '#0d9488', 210, 0.24);
    api.rect(13, 13, 6, 6, '#5eead4', 242, 0.14);
    api.emitRect(11, 11, 10, 10, '#2dd4bf');
  },

  [TILE.GLOW_BERRIES]: (api) => {
    TILE_PAINTERS[TILE.GLOW_VINES](api);
    for (const [bx, by] of [[9, 6], [18, 9], [12, 17], [20, 21], [7, 23]]) {
      api.rect(bx, by, 4, 4, '#f59e0b', 222, 0.18);
      api.rect(bx + 1, by + 1, 2, 2, '#fef08a', 248, 0.1);
      api.emitRect(bx, by, 4, 4, '#fbbf24');
    }
  },

  [TILE.PRISMARINE]: (api) => {
    for (let y = 0; y < TILE_PX; y++) {
      for (let x = 0; x < TILE_PX; x++) {
        const cell = worleyNoise2D(x / 7, y / 7, 4, 1180);
        const isMortar = cell > 0.64;
        const base = isMortar ? '#2c6b66' : cell < 0.26 ? '#67c7b8' : '#43968c';
        api.px(x, y, shiftRgb(base, (api.rnd(x, y, 1181) - 0.5) * 14, 4), isMortar ? 88 : 162, isMortar ? 0.85 : 0.58);
      }
    }
  },

  [TILE.SEA_LANTERN]: (api) => {
    fillLayeredNoise(api, '#8ad9cf', 8, 4, 1190, 165, 10);
    api.rect(0, 0, TILE_PX, 3, '#4c9e96', 148, 0.42);
    api.rect(0, 29, TILE_PX, 3, '#4c9e96', 148, 0.42);
    api.rect(0, 0, 3, TILE_PX, '#4c9e96', 148, 0.42);
    api.rect(29, 0, 3, TILE_PX, '#4c9e96', 148, 0.42);
    api.rect(5, 5, 22, 22, '#cffafe', 214, 0.18);
    api.rect(9, 9, 14, 14, '#ffffff', 245, 0.1);
    api.emitRect(5, 5, 22, 22, '#99f6e4');
  },

  [TILE.CORAL_RED]: (api) => {
    for (let b = 0; b < 5; b++) {
      const bx = 5 + b * 5;
      const h = 16 + (b % 3) * 4;
      for (let y = 31; y >= 31 - h; y--) {
        const w = y < 31 - h + 6 ? 4 : 3;
        const sway = Math.round(Math.sin(y * 0.35 + b) * 1.4);
        api.rect(bx + sway, y, w, 1, y < 18 ? '#f87171' : '#dc2626', 165, 0.72);
      }
    }
  },

  [TILE.CORAL_BLUE]: (api) => {
    for (let b = 0; b < 5; b++) {
      const bx = 4 + b * 5;
      const h = 18 + ((b * 2) % 3) * 4;
      for (let y = 31; y >= 31 - h; y--) {
        const sway = Math.round(Math.cos(y * 0.32 + b) * 1.3);
        api.rect(bx + sway, y, 3, 1, y < 16 ? '#60a5fa' : '#2563eb', 165, 0.72);
      }
    }
  },

  [TILE.KELP]: (api) => {
    for (const sx of [9, 19]) {
      for (let y = 2; y < 32; y++) {
        const wave = Math.round(Math.sin(y * 0.35 + sx) * 2.2);
        api.rect(sx + wave, y, 4, 1, y % 4 === 0 ? '#4ade80' : '#15803d', 150, 0.78);
        if (y % 5 === 0) {
          api.rect(sx + wave - 2, y, 2, 2, '#22c55e', 158, 0.78);
          api.rect(sx + wave + 4, y + 1, 2, 2, '#166534', 142, 0.8);
        }
      }
    }
  },

  [TILE.CONDUIT]: (api) => {
    fillLayeredNoise(api, '#38bdf8', 10, 4, 1230, 185, 12);
    api.rect(0, 0, TILE_PX, 4, '#cbd5e1', 202, 0.3, 0.45);
    api.rect(0, 28, TILE_PX, 4, '#94a3b8', 152, 0.36, 0.4);
    api.rect(0, 0, 4, TILE_PX, '#cbd5e1', 202, 0.3, 0.45);
    api.rect(28, 0, 4, TILE_PX, '#94a3b8', 152, 0.36, 0.4);
    api.rect(9, 9, 14, 14, '#0284c7', 216, 0.16);
    api.rect(12, 12, 8, 8, '#e0f2fe', 248, 0.08);
    api.emitRect(8, 8, 16, 16, '#38bdf8');
  },

  [TILE.ANCIENT_DEBRIS_SIDE]: (api) => {
    fillLayeredNoise(api, '#5d4237', 12, 4, 1240, 145, 14);
    for (const y of [4, 12, 20, 27]) {
      api.rect(0, y, TILE_PX, 2, '#8b6a58', 188, 0.55, 0.32);
      api.rect(0, y + 2, TILE_PX, 2, '#3a2720', 92, 0.84, 0.15);
    }
  },

  [TILE.ANCIENT_DEBRIS_TOP]: (api) => {
    fillLayeredNoise(api, '#5d4237', 10, 4, 1250, 142, 12);
    for (const r of [12, 8, 4]) {
      api.rect(16 - r, 16 - r, r * 2, 2, '#8c6b58', 186, 0.52, 0.34);
      api.rect(16 - r, 16 + r - 2, r * 2, 2, '#3b2820', 92, 0.82);
      api.rect(16 - r, 16 - r, 2, r * 2, '#8c6b58', 186, 0.52, 0.34);
      api.rect(16 + r - 2, 16 - r, 2, r * 2, '#3b2820', 92, 0.82);
    }
  },

  [TILE.BLACKSTONE]: (api) => {
    for (let y = 0; y < TILE_PX; y++) {
      for (let x = 0; x < TILE_PX; x++) {
        const cell = worleyNoise2D(x / 7, y / 7, 4, 1260);
        const grain = (api.rnd(x, y, 1261) - 0.5) * 14;
        const base = cell > 0.62 ? '#18151d' : cell < 0.25 ? '#3d3747' : '#2a2531';
        api.px(x, y, shiftRgb(base, grain, 3), cell > 0.62 ? 84 : 154, 0.84);
      }
    }
  },

  [TILE.GILDED_BLACKSTONE]: (api) => {
    TILE_PAINTERS[TILE.BLACKSTONE](api);
    for (const [gx, gy, gw, gh] of [[4, 5, 5, 4], [17, 4, 6, 4], [9, 15, 6, 5], [22, 18, 5, 4], [5, 24, 5, 4]]) {
      api.rect(gx, gy, gw, gh, '#d97706', 185, 0.28, 0.72);
      api.rect(gx + 1, gy, Math.max(1, gw - 2), Math.max(1, gh - 1), '#facc15', 220, 0.2, 0.82);
      api.px(gx + 1, gy, '#fef9c3', 244, 0.14, 0.88);
    }
  },

  [TILE.SMITHING_TOP]: (api) => {
    fillLayeredNoise(api, '#3a3b47', 8, 4, 1280, 160, 10);
    api.rect(0, 0, TILE_PX, 2, '#64748b', 194, 0.34, 0.68);
    api.rect(0, 30, TILE_PX, 2, '#1e293b', 96, 0.52, 0.55);
    api.rect(7, 9, 18, 6, '#94a3b8', 214, 0.26, 0.76);
    api.rect(13, 15, 6, 9, '#64748b', 192, 0.32, 0.72);
  },

  [TILE.SMITHING_SIDE]: (api) => {
    TILE_PAINTERS[TILE.OAK_PLANKS](api);
    api.rect(0, 0, TILE_PX, 8, '#363847', 175, 0.36, 0.65);
    api.rect(0, 8, TILE_PX, 2, '#1e202b', 95, 0.5, 0.55);
    // Hanging hammer & tongs silhouette
    api.rect(7, 13, 5, 4, '#94a3b8', 192, 0.3, 0.72);
    api.rect(9, 17, 2, 9, '#7c5328', 156, 0.8);
    api.rect(20, 13, 4, 12, '#64748b', 186, 0.34, 0.68);
  },

  [TILE.NETHERITE_BLOCK]: (api) => {
    fillLayeredNoise(api, '#474047', 7, 4, 1300, 162, 10);
    api.rect(0, 0, TILE_PX, 3, '#6b626b', 206, 0.26, 0.78);
    api.rect(0, 0, 3, TILE_PX, '#6b626b', 206, 0.26, 0.78);
    api.rect(0, 29, TILE_PX, 3, '#262126', 86, 0.44, 0.68);
    api.rect(29, 0, 3, TILE_PX, '#262126', 86, 0.44, 0.68);
    api.rect(6, 6, 20, 20, '#383238', 132, 0.32, 0.74);
    api.rect(10, 10, 12, 12, '#544b54', 188, 0.24, 0.82);
  },

  [TILE.REPEATER_OFF]: (api) => {
    TILE_PAINTERS[TILE.STONE](api);
    api.rect(14, 4, 4, 24, '#5c1212', 142, 0.55);
    api.rect(12, 7, 8, 5, '#7f1d1d', 186, 0.36);
    api.rect(12, 20, 8, 5, '#7f1d1d', 186, 0.36);
  },

  [TILE.REPEATER_ON]: (api) => {
    TILE_PAINTERS[TILE.STONE](api);
    api.rect(14, 4, 4, 24, '#ef4444', 182, 0.24);
    api.rect(12, 7, 8, 5, '#fca5a5', 228, 0.16);
    api.rect(12, 20, 8, 5, '#fca5a5', 228, 0.16);
    api.emitRect(12, 5, 8, 22, '#ff2a2a');
  },

  [TILE.OBSERVER_FRONT]: (api) => {
    TILE_PAINTERS[TILE.COBBLESTONE](api);
    api.rect(3, 3, 26, 26, '#52525b', 148, 0.72);
    // Iconic stern Observer eyes & mouth
    api.rect(7, 9, 6, 6, '#e2e8f0', 190, 0.35);
    api.rect(19, 9, 6, 6, '#e2e8f0', 190, 0.35);
    api.rect(9, 11, 3, 3, '#18181b', 95, 0.5);
    api.rect(20, 11, 3, 3, '#18181b', 95, 0.5);
    api.rect(10, 20, 12, 4, '#18181b', 88, 0.65);
  },

  [TILE.OBSERVER_SIDE]: (api) => {
    TILE_PAINTERS[TILE.COBBLESTONE](api);
    api.rect(13, 6, 6, 20, '#3f3f46', 142, 0.65);
    api.rect(13, 13, 6, 6, '#ef4444', 196, 0.26);
    api.emitRect(14, 14, 4, 4, '#dc2626');
  },

  [TILE.HOPPER_TOP]: (api) => {
    fillLayeredNoise(api, '#52525b', 8, 4, 1350, 168, 10);
    api.rect(0, 0, TILE_PX, 4, '#71717a', 196, 0.32, 0.65);
    api.rect(0, 28, TILE_PX, 4, '#27272a', 110, 0.46, 0.55);
    api.rect(5, 5, 22, 22, '#18181b', 64, 0.62, 0.45);
    api.rect(10, 10, 12, 12, '#09090b', 32, 0.72, 0.35);
  },

  [TILE.HOPPER_SIDE]: (api) => {
    fillLayeredNoise(api, '#4b5059', 8, 4, 1360, 162, 10);
    api.rect(0, 0, TILE_PX, 3, '#94a3b8', 202, 0.28, 0.68);
    api.rect(0, 14, TILE_PX, 2, '#27272a', 96, 0.48, 0.58);
  },

  [TILE.DISPENSER_FRONT]: (api) => {
    TILE_PAINTERS[TILE.FURNACE_SIDE](api);
    api.rect(8, 8, 16, 16, '#18181b', 62, 0.82);
    api.rect(11, 11, 10, 10, '#09090b', 34, 0.9);
    api.rect(7, 7, 18, 2, '#a1a1aa', 186, 0.5);
  },

  [TILE.NOTE_BLOCK]: (api) => {
    fillLayeredNoise(api, '#7c4a2d', 10, 4, 1380, 152, 12);
    api.rect(0, 0, TILE_PX, 2, '#a1623f', 182, 0.72);
    api.rect(0, 30, TILE_PX, 2, '#4a2815', 96, 0.86);
    api.rect(0, 0, 2, TILE_PX, '#a1623f', 182, 0.72);
    api.rect(30, 0, 2, TILE_PX, '#4a2815', 96, 0.86);
    // Acoustic speaker grille & golden note emblem
    for (let y = 7; y <= 24; y += 4) {
      api.rect(7, y, 18, 2, '#3d2010', 84, 0.9);
    }
    api.rect(14, 10, 3, 10, '#facc15', 214, 0.28, 0.45);
    api.rect(17, 10, 5, 3, '#facc15', 214, 0.28, 0.45);
    api.rect(11, 18, 5, 4, '#facc15', 214, 0.28, 0.45);
  },

  [TILE.SLIME_BLOCK]: (api) => {
    for (let y = 0; y < TILE_PX; y++) {
      for (let x = 0; x < TILE_PX; x++) {
        const inner = x >= 6 && x < 26 && y >= 6 && y < 26;
        const rim = x < 2 || x >= 30 || y < 2 || y >= 30;
        const n = (api.rnd(x, y, 1390) - 0.5) * 16;
        const col = rim ? '#a3e635' : inner ? '#4d9e38' : '#73cc52';
        api.px(x, y, shiftRgb(col, n, 4), inner ? 185 : 155, 0.16);
      }
    }
  },
};
