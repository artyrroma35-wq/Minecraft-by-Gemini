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

export const TILE_PAINTERS_PART_2: Record<number, TilePainter> = {

  [TILE.SANDSTONE_SIDE]: (api) => {
    // Faithful-32+ Minecraft Sandstone: smooth sculpted top cornice + stratified sandy stone base
    TILE_PAINTERS[TILE.SAND](api);
    // Smooth cut upper frieze (y = 0..7)
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < TILE_PX; x++) {
        const fine = (api.rnd(x, y, 708) - 0.5) * 8;
        const notch = y >= 2 && y <= 5 && x % 8 === 0;
        const base = y === 0 ? '#eee2ae' : y === 7 ? '#b8a363' : notch ? '#c2ae6d' : '#e3d7a1';
        api.px(x, y, shiftRgb(base, fine), y === 7 ? 104 : notch ? 116 : 154, 0.84);
      }
    }
    // Lower masonry stratum seam
    api.rect(0, 21, TILE_PX, 1, '#b8a364', 108, 0.88);
    api.rect(0, 22, TILE_PX, 1, '#ebe0ad', 148, 0.85);
  },

  [TILE.SANDSTONE_TOP]: (api) => {
    TILE_PAINTERS[TILE.SAND](api);
    api.rect(0, 0, TILE_PX, 1, '#c7b575', 118);
    api.rect(0, 31, TILE_PX, 1, '#b8a566', 114);
    api.rect(0, 0, 1, TILE_PX, '#c7b575', 118);
    api.rect(31, 0, 1, TILE_PX, '#b8a566', 114);
  },

  [TILE.TORCH]: (api) => {
    // Crisp 32x32 Minecraft Torch: carved wooden shaft + blazing ember crown
    api.rect(14, 12, 4, 20, '#7d562d', 152, 0.84);
    api.rect(14, 12, 1, 20, '#a17340', 164, 0.82);
    api.rect(17, 12, 1, 20, '#593b1c', 136, 0.88);
    // Flame core
    api.rect(13, 6, 6, 6, '#ff7714', 184, 0.25);
    api.emitRect(13, 6, 6, 6, '#f26a0c');
    api.rect(14, 4, 4, 7, '#ffd638', 214, 0.18);
    api.emitRect(14, 4, 4, 7, '#ffcc29');
    api.rect(15, 5, 2, 4, '#fffce0', 238, 0.1);
    api.emitRect(15, 5, 2, 4, '#fff6bd');
  },

  [TILE.GRAVEL]: (api) => {
    // Faithful-32+ Minecraft Gravel: dense rounded multi-tone river pebbles
    for (let y = 0; y < TILE_PX; y++) {
      for (let x = 0; x < TILE_PX; x++) {
        const cell = worleyNoise2D(x / 4.2, y / 4.2, 8, 720);
        const tone = api.fbm(x, y, 4, 721);
        const fine = (api.rnd(x, y, 723) - 0.5) * 14;
        const base =
          cell < 0.14
            ? '#595452'
            : tone > 0.64
              ? '#a19b97'
              : tone < 0.34
                ? '#706a68'
                : '#87817e';
        api.px(x, y, shiftRgb(base, fine), clampByte(102 + cell * 86), 0.92);
      }
    }
  },

  [TILE.WOOL_WHITE]: (api) => paintWoolWeave(api, '#e6e6e3', 990),
  [TILE.WOOL_RED]: (api) => paintWoolWeave(api, '#b02d26', 991),
  [TILE.WOOL_BLUE]: (api) => paintWoolWeave(api, '#365aa8', 992),

  [TILE.BED_TOP]: (api) => {
    paintWoolWeave(api, '#b82e27', 460);
    // Crisp folded white linen sheet + plump stitched pillow
    api.rect(0, 10, TILE_PX, 4, '#ece9e1', 162, 0.92);
    api.rect(0, 13, TILE_PX, 1, '#c9c4b8', 132, 0.94);
    api.rect(0, 0, TILE_PX, 10, '#dedad0', 148, 0.94);
    api.rect(2, 2, 28, 7, '#f7f5f0', 176, 0.92);
    api.rect(2, 8, 28, 1, '#d6d1c5', 144, 0.94);
  },

  [TILE.BED_SIDE]: (api) => {
    paintOakPlanks(api, 470);
    api.rect(0, 0, 10, 10, '#ece9e1', 164, 0.92);
    api.rect(10, 0, 22, 10, '#b82e27', 158, 0.92);
    api.rect(0, 10, TILE_PX, 2, '#91221c', 124, 0.94);
    api.rect(0, 12, TILE_PX, 10, '#a87d46', 148, 0.82);
    api.rect(4, 22, 24, 10, '#3e2712', 92, 0.9);
    api.rect(0, 22, 4, 10, '#785027', 162, 0.84);
    api.rect(28, 22, 4, 10, '#785027', 162, 0.84);
  },

  [TILE.CHEST_TOP]: (api) => {
    // Faithful-32+ Minecraft Oak Chest Top with dark framed timber banding & recessed wood slats
    fillLayeredNoise(api, '#a37534', 9, 4, 890, 142, 10);
    for (const sy of [8, 16, 24]) api.rect(3, sy, 26, 1, '#78521e', 112);
    api.rect(0, 0, TILE_PX, 3, '#543712', 168);
    api.rect(0, 29, TILE_PX, 3, '#472e0e', 152);
    api.rect(0, 0, 3, TILE_PX, '#543712', 168);
    api.rect(29, 0, 3, TILE_PX, '#472e0e', 152);
    api.rect(3, 3, 26, 1, '#c7964c', 166);
    api.rect(3, 3, 1, 26, '#c7964c', 166);
  },

  [TILE.CHEST_SIDE]: (api) => {
    fillLayeredNoise(api, '#a17332', 9, 4, 891, 142, 10);
    for (const sx of [8, 16, 24]) api.rect(sx, 3, 1, 26, '#7a5420', 114);
    api.rect(0, 0, TILE_PX, 3, '#543712', 168);
    api.rect(0, 29, TILE_PX, 3, '#472e0e', 152);
    api.rect(0, 0, 3, TILE_PX, '#543712', 168);
    api.rect(29, 0, 3, TILE_PX, '#472e0e', 152);
    // Chest lid parting seam
    api.rect(0, 10, TILE_PX, 2, '#3b250a', 86);
    api.rect(3, 12, 26, 1, '#c7964c', 162);
  },

  [TILE.CHEST_FRONT]: (api) => {
    TILE_PAINTERS[TILE.CHEST_SIDE](api);
    // Beveled 3D iron/silver chest clasp centered across lid seam
    api.rect(12, 8, 8, 9, '#4c5259', 184, 0.34, 0.72);
    api.rect(13, 9, 6, 7, '#d8dde3', 208, 0.22, 0.84);
    api.rect(13, 9, 6, 2, '#ffffff', 226, 0.14, 0.9);
    api.rect(15, 13, 2, 2, '#3c4045', 152, 0.4, 0.65);
  },

  [TILE.DOOR_CLOSED]: (api) => {
    // Faithful-32+ Minecraft Oak Door: solid carved panels + 6 crisp transparent upper window panes + iron handle
    paintOakPlanks(api, 876);
    // Heavy outer oak stiles & rails
    api.rect(0, 0, TILE_PX, 3, '#6b4a24', 166);
    api.rect(0, 29, TILE_PX, 3, '#5c3e1d', 154);
    api.rect(0, 0, 3, TILE_PX, '#6b4a24', 166);
    api.rect(29, 0, 3, TILE_PX, '#5c3e1d', 154);
    api.rect(3, 17, 26, 3, '#6b4a24', 162);
    // Recessed lower timber panel
    api.rect(5, 21, 22, 7, '#8c6334', 118);
    api.rect(6, 22, 20, 5, '#a37640', 132);
    // Iron handle & escutcheon
    api.rect(23, 18, 4, 4, '#3a3f45', 186, 0.34, 0.74);
    api.rect(24, 19, 2, 2, '#7d858f', 198, 0.26, 0.82);
    // 6 crisp transparent window cutouts in upper door half
    for (const wy of [5, 11]) {
      for (const wx of [5, 12, 22]) {
        const ww = wx === 12 ? 8 : 5;
        api.clearRect(wx, wy, ww, 4);
      }
    }
  },

  [TILE.DOOR_OPEN]: (api) => {
    api.rect(0, 0, TILE_PX, 3, '#6b4a24', 164);
    api.rect(0, 0, 3, TILE_PX, '#8c6334', 164);
    api.rect(29, 0, 3, TILE_PX, '#745028', 164);
    api.rect(1, 18, 2, 4, '#3a3f45', 182, 0.34, 0.72);
  },

  [TILE.FARMLAND]: (api) => {
    // Rich 32x32 tilled moist Minecraft farmland furrows
    for (let y = 0; y < TILE_PX; y++) {
      const furrowPhase = Math.sin(((y % 8) / 8) * Math.PI * 2);
      for (let x = 0; x < TILE_PX; x++) {
        const f = api.fbm(x, y, 5, 808);
        const fine = (api.rnd(x, y, 809) - 0.5) * 14;
        const base = furrowPhase > 0.35 ? '#5c3c22' : furrowPhase < -0.45 ? '#261509' : '#432915';
        api.px(x, y, shiftRgb(base, (f - 0.5) * 16 + fine), clampByte(126 + furrowPhase * 42), 0.9);
      }
    }
  },

  [TILE.WHEAT_0]: (api) => {
    const xs = [4, 9, 14, 19, 24, 28];
    for (let i = 0; i < xs.length; i++) {
      const h = 6 + (i % 3) * 2;
      api.rect(xs[i], 32 - h, 2, h, '#48992e', 148);
      api.rect(xs[i], 32 - h, 2, 2, '#7ed64d', 164);
    }
  },

  [TILE.WHEAT_1]: (api) => {
    const xs = [3, 8, 13, 18, 23, 28];
    for (let i = 0; i < xs.length; i++) {
      const h = 14 + (i % 2) * 4;
      api.rect(xs[i], 32 - h, 2, h, '#679c32', 148);
      api.rect(xs[i], 32 - h, 2, 5, '#c9d44c', 166);
    }
  },

  [TILE.WHEAT_2]: (api) => {
    const xs = [3, 8, 13, 18, 23, 28];
    for (let i = 0; i < xs.length; i++) {
      const h = 22 + (i % 3) * 3;
      api.rect(xs[i], 32 - h, 2, h, '#a6812a', 148);
      api.rect(xs[i] - 1, 32 - h, 4, 8, '#deb33e', 166);
      api.rect(xs[i], 32 - h, 2, 3, '#fae06b', 178);
    }
  },

  [TILE.LAVA]: (api) => {
    // Rich 32x32 molten Minecraft lava cells with glowing golden veins & dark basalt crusts
    for (let y = 0; y < TILE_PX; y++) {
      for (let x = 0; x < TILE_PX; x++) {
        const cell = worleyNoise2D(x / 6.5, y / 6.5, 5, 860);
        const flow = api.fbm(x, y, 5, 861);
        const v = (1 - cell) * 0.58 + flow * 0.42;
        let col: string;
        let em: string;
        if (v > 0.76) {
          col = '#ffeb5c';
          em = '#ffe347';
        } else if (v > 0.6) {
          col = '#ffa324';
          em = '#f59218';
        } else if (v > 0.44) {
          col = '#eb6210';
          em = '#db540b';
        } else if (v > 0.3) {
          col = '#c43608';
          em = '#a82a06';
        } else {
          col = '#7a1904';
          em = '#5c1002';
        }
        api.px(x, y, col, clampByte(116 + v * 72), 0.28);
        api.emit(x, y, em);
      }
    }
  },

  [TILE.LADDER]: (api) => {
    // Crisp 32x32 oak ladder side rails + 4 beveled rungs
    api.rect(4, 0, 4, TILE_PX, '#9c733e', 158);
    api.rect(4, 0, 1, TILE_PX, '#c4985a', 168);
    api.rect(7, 0, 1, TILE_PX, '#6e4d23', 132);
    api.rect(24, 0, 4, TILE_PX, '#9c733e', 158);
    api.rect(24, 0, 1, TILE_PX, '#c4985a', 168);
    api.rect(27, 0, 1, TILE_PX, '#6e4d23', 132);
    for (const ry of [4, 12, 20, 28]) {
      api.rect(4, ry, 24, 3, '#a67b44', 164);
      api.rect(4, ry, 24, 1, '#cca164', 174);
      api.rect(4, ry + 2, 24, 1, '#6b4a21', 124);
    }
  },

  [TILE.REDSTONE_LAMP_OFF]: (api) => {
    // Unlit bronze-framed redstone lamp with recessed amber-brown glass cells
    fillLayeredNoise(api, '#54341e', 10, 5, 590, 128, 14);
    api.rect(0, 0, TILE_PX, 3, '#331d10', 180, 0.65);
    api.rect(0, 29, TILE_PX, 3, '#331d10', 180, 0.65);
    api.rect(0, 0, 3, TILE_PX, '#331d10', 180, 0.65);
    api.rect(29, 0, 3, TILE_PX, '#331d10', 180, 0.65);
    api.rect(14, 3, 4, 26, '#3a2212', 175);
    api.rect(3, 14, 26, 4, '#3a2212', 175);
    for (const [qx, qy] of [[4, 4], [19, 4], [4, 19], [19, 19]]) {
      api.rect(qx, qy, 9, 9, '#734b2b', 142, 0.45);
      api.rect(qx + 1, qy + 1, 7, 7, '#875c36', 152, 0.4);
    }
  },

  [TILE.REDSTONE_LAMP_ON]: (api) => {
    // Warmly illuminated redstone lamp with bright golden-amber glass & full emissive glow
    api.rect(0, 0, TILE_PX, TILE_PX, '#8c5a22', 165, 0.35);
    api.emitRect(0, 0, TILE_PX, TILE_PX, '#6e4210');
    api.rect(0, 0, TILE_PX, 3, '#5c3816', 184, 0.5);
    api.rect(0, 29, TILE_PX, 3, '#5c3816', 184, 0.5);
    api.rect(0, 0, 3, TILE_PX, '#5c3816', 184, 0.5);
    api.rect(29, 0, 3, TILE_PX, '#5c3816', 184, 0.5);
    api.rect(14, 3, 4, 26, '#6e441a', 178);
    api.rect(3, 14, 26, 4, '#6e441a', 178);
    for (const [qx, qy] of [[4, 4], [19, 4], [4, 19], [19, 19]]) {
      api.rect(qx, qy, 9, 9, '#ffd666', 208, 0.2);
      api.emitRect(qx, qy, 9, 9, '#f5c044');
      api.rect(qx + 2, qy + 2, 5, 5, '#fff8c7', 224, 0.14);
      api.emitRect(qx + 2, qy + 2, 5, 5, '#fff3b0');
    }
  },

  [TILE.ENCHANT_TOP]: (api) => {
    // Obsidian border + royal crimson velvet drape + glowing cyan diamond corner inlays
    TILE_PAINTERS[TILE.OBSIDIAN](api);
    api.rect(3, 3, 26, 26, '#8f1d28', 168, 0.72);
    api.rect(5, 5, 22, 22, '#b82534', 178, 0.68);
    // Gold embroidered trim
    api.rect(4, 4, 24, 1, '#e6bd4e', 196, 0.32);
    api.rect(4, 27, 24, 1, '#e6bd4e', 196, 0.32);
    api.rect(4, 4, 1, 24, '#e6bd4e', 196, 0.32);
    api.rect(27, 4, 1, 24, '#e6bd4e', 196, 0.32);
    // Glowing arcane cyan diamond corners + center rune
    for (const [dx, dy] of [[1, 1], [28, 1], [1, 28], [28, 28]]) {
      api.rect(dx, dy, 3, 3, '#52f5f5', 224, 0.18);
      api.emitRect(dx, dy, 3, 3, '#2ed8e6');
    }
    api.rect(13, 13, 6, 6, '#38e8ff', 216, 0.22);
    api.emitRect(13, 13, 6, 6, '#5c6cff');
    api.rect(14, 14, 4, 4, '#d9faff', 228, 0.16);
    api.emitRect(14, 14, 4, 4, '#9ceeff');
  },

  [TILE.ENCHANT_SIDE]: (api) => {
    // Carved obsidian base + overhanging crimson altar cloth & diamond corners
    TILE_PAINTERS[TILE.OBSIDIAN](api);
    api.rect(0, 0, TILE_PX, 7, '#a82230', 176, 0.68);
    api.rect(0, 7, TILE_PX, 2, '#d9ad3f', 194, 0.32);
    api.rect(11, 7, 10, 8, '#961e2b', 170, 0.7);
    api.rect(12, 14, 8, 2, '#e6bd4e', 192, 0.32);
    // Corner glowing diamonds
    api.rect(1, 2, 3, 4, '#4cf2f2', 224, 0.18);
    api.emitRect(1, 2, 3, 4, '#2ed8e6');
    api.rect(28, 2, 3, 4, '#4cf2f2', 224, 0.18);
    api.emitRect(28, 2, 3, 4, '#2ed8e6');
  },

  [TILE.LEVER]: (api) => {
    // Cobblestone base plate + wooden handle + redstone tip
    TILE_PAINTERS[TILE.COBBLESTONE](api);
    api.rect(12, 4, 8, 24, '#8f6234', 172);
    api.rect(13, 4, 2, 24, '#b8864c', 184);
    api.rect(12, 2, 8, 4, '#e03b2f', 206, 0.3);
    api.emitRect(13, 2, 6, 3, '#ff4d3d');
  },

  [TILE.NETHERRACK]: (api) => {
    // Faithful-32+ Minecraft Netherrack: bumpy deep crimson volcanic rock
    for (let y = 0; y < TILE_PX; y++) {
      for (let x = 0; x < TILE_PX; x++) {
        const cell = worleyNoise2D(x / 5.5, y / 5.5, 6, 940);
        const f = api.fbm(x, y, 5, 941);
        const fine = (api.rnd(x, y, 943) - 0.5) * 16;
        const base =
          cell < 0.14
            ? '#471919'
            : f > 0.66
              ? '#8c3c3c'
              : f < 0.34
                ? '#5c2222'
                : '#732e2e';
        api.px(x, y, shiftRgb(base, fine, 4), clampByte(104 + cell * 74), 0.88);
      }
    }
  },

  [TILE.SOUL_SAND]: (api) => {
    fillLayeredNoise(api, '#4f3b2f', 12, 6, 650, 128, 18);
    // Iconic hollow soul faces sculpted into the 32x32 soil
    const faces: Array<[number, number]> = [[4, 4], [19, 6], [9, 18], [22, 20]];
    for (const [fx, fy] of faces) {
      api.rect(fx, fy + 2, 2, 2, '#241811', 86);
      api.rect(fx + 4, fy + 2, 2, 2, '#241811', 86);
      api.rect(fx + 1, fy + 5, 4, 3, '#1c120c', 78);
    }
  },

  [TILE.NETHER_BRICKS]: (api) => {
    fillLayeredNoise(api, '#1c0c12', 5, 3, 660, 88, 6);
    for (let row = 0; row < 4; row++) {
      const y0 = row * 8;
      const offset = (row % 2) * 8;
      for (let ly = 0; ly < 7; ly++) {
        const y = y0 + ly;
        for (let x = 0; x < TILE_PX; x++) {
          const bx = (x + offset) % 16;
          if (bx === 0) continue;
          const n = (api.rnd(x, y, 661 + row) - 0.5) * 14;
          const edge = ly === 0 ? 10 : ly === 6 ? -10 : 0;
          api.px(x, y, shiftRgb('#3d1e27', n + edge, 2), ly === 0 ? 160 : 144, 0.72);
        }
      }
    }
  },

  [TILE.QUARTZ_ORE]: (api) => {
    TILE_PAINTERS[TILE.NETHERRACK](api);
    const veins: Array<[number, number]> = [[5, 5], [20, 4], [12, 15], [23, 19], [6, 24]];
    for (const [ox, oy] of veins) {
      api.rect(ox, oy, 5, 4, '#d9cfc0', 178, 0.34, 0.16);
      api.rect(ox, oy, 4, 3, '#f2ece1', 198, 0.26, 0.2);
      api.rect(ox + 1, oy, 2, 2, '#ffffff', 222, 0.18, 0.22);
    }
  },

  [TILE.NETHER_PORTAL]: (api) => {
    for (let y = 0; y < TILE_PX; y++) {
      for (let x = 0; x < TILE_PX; x++) {
        const dx = (x - 15.5) / 15.5;
        const dy = (y - 15.5) / 15.5;
        const dist = Math.hypot(dx, dy);
        const angle = Math.atan2(dy, dx) + dist * 4.2;
        const v = (Math.sin(angle * 3.0) * 0.5 + 0.5) * 0.65 + (Math.sin(dist * 10.0) * 0.5 + 0.5) * 0.35;
        const r = clampByte(118 + v * 112);
        const g = clampByte(26 + v * 74);
        const b = clampByte(192 + v * 63);
        api.px(x, y, `rgba(${r},${g},${b},0.84)`, clampByte(132 + v * 48), 0.16);
        api.emit(x, y, `rgb(${clampByte(r * 0.92)},${clampByte(g * 0.85)},${b})`);
      }
    }
  },

  [TILE.EMERALD_ORE]: (api) =>
    paintOreTile(api, '#0c8a3a', '#1be066', '#8cffb5', '#d6ffea', 0.18, 834, '#128a46'),

  [TILE.SPRUCE_LOG_SIDE]: (api) => {
    paintLogSide32(
      api,
      { base: '#3d2716', light: '#523620', dark: '#2e1d10', crevice: '#1f130a' },
      806,
    );
  },

  [TILE.SPRUCE_LOG_TOP]: (api) => {
    paintLogTop32(
      api,
      { base: '#3d2817', light: '#4e351f', dark: '#2b1b0e', innerEdge: '#24160b' },
      { base: '#8e6940', light: '#a17a4f', dark: '#6d4e2d' },
      805,
    );
  },

  [TILE.SPRUCE_LEAVES]: (api) => {
    paintLeafCanopy(api, '#23442a', '#345e3d', '#46744f', '#588a61', 822);
  },

  [TILE.LANTERN]: (api) => {
    // Crisp 32x32 wrought-iron Minecraft Lantern with warm glowing glass core
    api.rect(12, 2, 8, 3, '#3c424a', 176, 0.34, 0.8);
    api.rect(14, 0, 4, 3, '#5c6570', 186, 0.28, 0.85);
    api.rect(8, 5, 16, 4, '#2f343b', 184, 0.34, 0.82);
    api.rect(8, 5, 16, 1, '#555d68', 194, 0.28, 0.86);
    api.rect(8, 25, 16, 6, '#2b3036', 182, 0.36, 0.82);
    api.rect(8, 9, 2, 16, '#363c44', 176, 0.34, 0.82);
    api.rect(22, 9, 2, 16, '#363c44', 176, 0.34, 0.82);
    api.rect(10, 9, 12, 16, '#ff9c24', 164, 0.2, 0.05);
    api.emitRect(10, 9, 12, 16, '#f28718');
    api.rect(12, 11, 8, 12, '#ffd659', 194, 0.14, 0.02);
    api.emitRect(12, 11, 8, 12, '#ffc942');
    api.rect(14, 13, 4, 8, '#fff8c9', 222, 0.1, 0.0);
    api.emitRect(14, 13, 4, 8, '#fff2b0');
  },

  [TILE.HAY_SIDE]: (api) => {
    for (let y = 0; y < TILE_PX; y++) {
      for (let x = 0; x < TILE_PX; x++) {
        const stalk = ridgeNoise2D(x / 2.2, y / 9.0, 16, 740);
        const fine = (api.rnd(x, y, 741) - 0.5) * 14;
        const base = stalk > 0.62 ? '#deb740' : stalk < 0.32 ? '#ad8721' : '#c99f2c';
        api.px(x, y, shiftRgb(base, fine), clampByte(116 + stalk * 48), 0.9);
      }
    }
    api.rect(0, 6, TILE_PX, 4, '#a62a24', 168, 0.84);
    api.rect(0, 6, TILE_PX, 1, '#c94038', 176, 0.82);
    api.rect(0, 22, TILE_PX, 4, '#a62a24', 168, 0.84);
    api.rect(0, 22, TILE_PX, 1, '#c94038', 176, 0.82);
  },

  [TILE.HAY_TOP]: (api) => {
    fillLayeredNoise(api, '#cca22f', 12, 8, 750, 132, 18);
  },

  [TILE.MOSSY_COBBLE]: (api) => {
    paintCobblestone(api, 500, true);
  },

  [TILE.EMERALD_BLOCK]: (api) => {
    paintMineralBlock32(
      api,
      { highlight: '#9effc8', light: '#4bf08d', base: '#1fd168', bevel: '#16b355', midDark: '#109446', dark: '#0a6e32' },
      843,
      0.2,
      0.72,
      true,
    );
  },

  [TILE.IRON_BLOCK]: (api) => {
    paintMineralBlock32(
      api,
      { highlight: '#ffffff', light: '#ebebeb', base: '#d9d9d9', bevel: '#c4c4c4', midDark: '#ababab', dark: '#8c8c8c' },
      841,
      0.24,
      0.86,
    );
  },

  [TILE.GOLD_BLOCK]: (api) => {
    paintMineralBlock32(
      api,
      { highlight: '#fff89e', light: '#ffe854', base: '#f5cb2f', bevel: '#dfb01d', midDark: '#c49212', dark: '#9e6f0a' },
      842,
      0.2,
      0.9,
    );
  },

  [TILE.DIAMOND_BLOCK]: (api) => {
    paintMineralBlock32(
      api,
      { highlight: '#a6fff8', light: '#6bf2e8', base: '#45dbcf', bevel: '#2bb8ad', midDark: '#239e94', dark: '#187870' },
      840,
      0.18,
      0.74,
    );
  },

  [TILE.BEACON_CORE]: (api) => {
    for (let y = 0; y < TILE_PX; y++) {
      for (let x = 0; x < TILE_PX; x++) {
        const d = Math.hypot(x - 15.5, y - 15.5);
        const col = d < 6 ? '#ffffff' : d < 11 ? '#9efcff' : d < 15 ? '#3be4f5' : '#1b9eb8';
        api.px(x, y, col, clampByte(245 - d * 6), 0.1, 0.25);
        api.emit(x, y, d < 8 ? '#e6ffff' : '#35e8ff');
      }
    }
  },

  [TILE.CAMPFIRE_LOG]: (api) => {
    for (let y = 0; y < TILE_PX; y++) {
      for (let x = 0; x < TILE_PX; x++) {
        const bark = ((x + Math.sin(y * 0.4)) % 5 + 5) % 5 < 1.3;
        const n = (api.rnd(x, y, 810) - 0.5) * 16;
        if (y > 20 && api.rnd(x, y, 811) > 0.72) {
          api.px(x, y, '#ff7314', 178, 0.4);
          api.emit(x, y, '#ff5e08');
        } else {
          api.px(x, y, shiftRgb(bark ? '#291a10' : '#4a311e', n), bark ? 72 : 148, 0.9);
        }
      }
    }
  },

  [TILE.CAMPFIRE_FIRE]: (api) => {
    // Vivid roaring campfire tongues (transparent cutout background)
    const flames: Array<[number, number, number]> = [
      [8, 17, 5], [15, 25, 7], [22, 19, 5], [12, 20, 4], [19, 22, 4],
    ];
    for (const [fx, fh, fw] of flames) {
      for (let s = 0; s < fh; s++) {
        const y = 31 - s;
        const half = Math.max(1, Math.round(fw * (1 - s / (fh + 2))));
        const sway = Math.round(Math.sin(s * 0.45 + fx) * 1.2);
        for (let dx = -half; dx <= half; dx++) {
          const x = Math.max(0, Math.min(31, fx + dx + sway));
          const core = Math.abs(dx) <= Math.max(0, half - 2) && s < fh * 0.65;
          const mid = s < fh * 0.78;
          const col = core ? '#fff7a8' : mid ? '#ffb324' : '#f24e0c';
          api.px(x, y, col, core ? 225 : 190, 0.2);
          api.emit(x, y, col);
        }
      }
    }
  },

  [TILE.ANVIL]: (api) => {
    for (let y = 0; y < TILE_PX; y++) {
      for (let x = 0; x < TILE_PX; x++) {
        const f = api.fbm(x, y, 5, 830);
        const edge = x < 2 || y < 2 ? 22 : x >= 30 || y >= 30 ? -18 : 0;
        const wear = (api.rnd(x, y, 831) - 0.5) * 16;
        api.px(x, y, shiftRgb('#3e434a', (f - 0.5) * 24 + edge + wear), clampByte(142 + edge * 2), 0.36, 0.82);
      }
    }
  },

  [TILE.RAIL]: (api) => {
    // Oak wooden railway ties across X + twin gleaming steel rails along Z
    for (const sy of [3, 11, 19, 27]) {
      api.rect(2, sy, 28, 4, '#7d542b', 132, 0.88);
      api.rect(2, sy, 28, 1, '#a67441', 152, 0.84);
      api.rect(2, sy + 3, 28, 1, '#4f3216', 92, 0.9);
    }
    for (const rx of [6, 22]) {
      api.rect(rx, 0, 4, TILE_PX, '#9aa5b1', 212, 0.26, 0.86);
      api.rect(rx + 1, 0, 2, TILE_PX, '#e2e8f0', 232, 0.18, 0.92);
    }
  },

  [TILE.POWERED_RAIL]: (api) => {
    // Dark oak ties + gleaming gold-copper rails + glowing redstone power core!
    for (const sy of [3, 11, 19, 27]) {
      api.rect(2, sy, 28, 4, '#6b4420', 132, 0.88);
      api.rect(2, sy, 28, 1, '#946234', 150, 0.84);
    }
    for (const rx of [6, 22]) {
      api.rect(rx, 0, 4, TILE_PX, '#d99a1e', 212, 0.22, 0.9);
      api.rect(rx + 1, 0, 2, TILE_PX, '#ffe678', 236, 0.14, 0.95);
    }
    // Glowing crimson redstone strip in the center
    api.rect(14, 0, 4, TILE_PX, '#ef233c', 216, 0.22, 0.35);
    api.emitRect(14, 0, 4, TILE_PX, '#ff2e43');
    api.rect(15, 0, 2, TILE_PX, '#ff99a8', 232, 0.16, 0.2);
    api.emitRect(15, 0, 2, TILE_PX, '#ff7588');
  },

  [TILE.JUKEBOX_TOP]: (api) => {
    fillLayeredNoise(api, '#6e3d20', 10, 5, 860, 148, 14);
    api.rect(0, 0, TILE_PX, 3, '#472512', 180, 0.72);
    api.rect(0, 29, TILE_PX, 3, '#472512', 180, 0.72);
    api.rect(0, 0, 3, TILE_PX, '#472512', 180, 0.72);
    api.rect(29, 0, 3, TILE_PX, '#472512', 180, 0.72);
    // Brass corner studs + dark vinyl disc slot across center
    for (const [bx, by] of [[3, 3], [27, 3], [3, 27], [27, 27]]) {
      api.rect(bx, by, 2, 2, '#e6bd4e', 210, 0.28, 0.82);
    }
    api.rect(8, 14, 16, 4, '#141218', 36, 0.85);
    api.rect(9, 15, 14, 2, '#2d2638', 48, 0.7);
  },
};
