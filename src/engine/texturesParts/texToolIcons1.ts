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
import { drawToolOrMaterialIconPart2 } from './texToolIcons2';

export function drawToolOrMaterialIcon(ctx: CanvasRenderingContext2D, id: BlockId): void {
  const px = (x: number, y: number, color: string) => {
    if (x < 0 || x >= 16 || y < 0 || y >= 16) return;
    ctx.fillStyle = color;
    ctx.fillRect(x * 2, y * 2, 2, 2);
  };

  const handle = () => {
    for (let i = 2; i <= 10; i++) {
      px(i, 15 - i, i % 2 === 0 ? '#7a512a' : '#a3713f');
      if (i > 2 && i < 10) px(i + 1, 15 - i, '#4f3216');
    }
    px(2, 13, '#4f3216');
  };

  // [specular, highlight, mid, shadow]
  const tierColors: Partial<Record<BlockId, [string, string, string, string]>> = {
    [BlockId.WoodPickaxe]: ['#d4ab70', '#b68c55', '#8f6736', '#5c3e1c'],
    [BlockId.StonePickaxe]: ['#c4c6ca', '#9a9ca0', '#707276', '#46484c'],
    [BlockId.IronPickaxe]: ['#ffffff', '#e3e8ee', '#b2bac4', '#6d7580'],
    [BlockId.DiamondPickaxe]: ['#c8ffff', '#52f0f0', '#20b6c4', '#0e6975'],
    [BlockId.WoodAxe]: ['#d4ab70', '#b68c55', '#8f6736', '#5c3e1c'],
    [BlockId.StoneAxe]: ['#c4c6ca', '#9a9ca0', '#707276', '#46484c'],
    [BlockId.WoodShovel]: ['#d4ab70', '#b68c55', '#8f6736', '#5c3e1c'],
    [BlockId.StoneShovel]: ['#c4c6ca', '#9a9ca0', '#707276', '#46484c'],
    [BlockId.WoodSword]: ['#d4ab70', '#b68c55', '#8f6736', '#5c3e1c'],
    [BlockId.StoneSword]: ['#c4c6ca', '#9a9ca0', '#707276', '#46484c'],
    [BlockId.IronSword]: ['#ffffff', '#e3e8ee', '#b2bac4', '#6d7580'],
    [BlockId.DiamondSword]: ['#c8ffff', '#52f0f0', '#20b6c4', '#0e6975'],
  };

  const tc = tierColors[id];

  switch (id) {
    case BlockId.WoodPickaxe:
    case BlockId.StonePickaxe:
    case BlockId.IronPickaxe:
    case BlockId.DiamondPickaxe: {
      handle();
      const [spec, hi, mid, lo] = tc!;
      const head: Array<[number, number, string]> = [
        [5, 2, lo], [6, 2, hi], [7, 2, spec], [8, 2, hi], [9, 2, mid], [10, 2, lo],
        [7, 3, lo], [8, 3, mid], [9, 3, hi], [10, 3, spec], [11, 3, lo],
        [10, 4, mid], [11, 4, hi], [12, 4, lo],
        [11, 5, mid], [12, 5, spec], [13, 5, lo],
        [12, 6, hi], [13, 6, mid], [13, 7, hi], [13, 8, mid], [13, 9, lo], [12, 7, lo],
      ];
      head.forEach(([x, y, col]) => px(x, y, col));
      break;
    }
    case BlockId.WoodAxe:
    case BlockId.StoneAxe: {
      handle();
      const [spec, hi, mid, lo] = tc!;
      for (let x = 7; x <= 13; x++) {
        for (let y = 2; y <= 7; y++) {
          const s = x + y;
          if (s >= 11 && s <= 17) {
            const col = y === 2 || x === 13 ? spec : s === 17 || y === 7 ? lo : s % 2 === 0 ? hi : mid;
            px(x, y, col);
          }
        }
      }
      break;
    }
    case BlockId.WoodShovel:
    case BlockId.StoneShovel: {
      handle();
      const [spec, hi, mid, lo] = tc!;
      for (let x = 9; x <= 13; x++) {
        for (let y = 2; y <= 6; y++) {
          if ((x === 9 && y === 2) || (x === 13 && y === 6)) continue;
          const col = x === 12 && y === 3 ? spec : x === 9 || y === 6 ? lo : (x + y) % 2 === 0 ? hi : mid;
          px(x, y, col);
        }
      }
      break;
    }
    case BlockId.WoodSword:
    case BlockId.StoneSword:
    case BlockId.IronSword:
    case BlockId.DiamondSword: {
      const [spec, hi, mid, lo] = tc!;
      // Pommel & leather-wrapped hilt
      px(2, 13, lo);
      px(3, 12, '#7a512a');
      px(4, 11, '#a3713f');
      // Crossguard
      px(3, 9, lo);
      px(4, 10, hi);
      px(5, 11, hi);
      px(6, 12, lo);
      // Tapered beveled blade
      for (let i = 5; i <= 13; i++) {
        px(i, 15 - i, i >= 11 ? spec : hi);
        if (i < 13) px(i + 1, 15 - i, mid);
        if (i > 5 && i < 13) px(i, 14 - i, lo);
      }
      px(13, 2, spec);
      break;
    }
    case BlockId.Stick: {
      for (let i = 3; i <= 12; i++) {
        px(i, 15 - i, i % 2 === 0 ? '#785029' : '#ad7c46');
        if (i < 12) px(i + 1, 15 - i, '#4f3216');
      }
      break;
    }
    case BlockId.Coal: {
      for (let y = 4; y <= 11; y++) {
        for (let x = 4; x <= 11; x++) {
          const d = Math.hypot(x - 7.5, y - 7.5);
          if (d < 4.2) {
            const col = d > 3.4 ? '#0f1012' : x < 7 && y < 7 ? '#52565e' : (x + y) % 2 === 0 ? '#2b2d32' : '#1b1d20';
            px(x, y, col);
          }
        }
      }
      break;
    }
    case BlockId.IronIngot:
    case BlockId.GoldIngot: {
      const spec = id === BlockId.GoldIngot ? '#fff8b0' : '#ffffff';
      const hi = id === BlockId.GoldIngot ? '#ffe44d' : '#e4e8ee';
      const mid = id === BlockId.GoldIngot ? '#dfa818' : '#b2bac4';
      const lo = id === BlockId.GoldIngot ? '#8f620a' : '#666e78';
      for (let y = 5; y <= 11; y++) {
        const inset = y === 5 ? 2 : y === 6 ? 1 : 0;
        for (let x = 2 + inset; x <= 13 - inset; x++) {
          const col = y === 5 || (y === 6 && x < 9) ? spec : y === 6 ? hi : y >= 10 || x === 13 - inset ? lo : mid;
          px(x, y, col);
        }
      }
      break;
    }
    case BlockId.Diamond: {
      for (let y = 3; y <= 12; y++) {
        for (let x = 3; x <= 12; x++) {
          const manh = Math.abs(x - 7.5) + Math.abs(y - 7.5);
          if (manh <= 4.7) {
            const col =
              manh > 4.0
                ? '#0d6875'
                : y < 6 && x < 8
                  ? '#dcffff'
                  : y < 7
                    ? '#7ef7fa'
                    : y < 10
                      ? '#2ed5db'
                      : '#1795a6';
            px(x, y, col);
          }
        }
      }
      break;
    }
    case BlockId.Apple: {
      px(8, 2, '#5a3a1b');
      px(8, 3, '#784e26');
      px(9, 3, '#4c9430');
      px(10, 4, '#6ec248');
      for (let y = 5; y <= 13; y++) {
        for (let x = 4; x <= 12; x++) {
          const d = Math.hypot((x - 8) * 0.95, y - 8.8);
          if (d < 4.2) {
            const col =
              d > 3.5
                ? '#7c1212'
                : x <= 6 && y <= 7
                  ? '#ff857a'
                  : x <= 7 && y <= 8
                    ? '#f03c35'
                    : '#c81e1e';
            px(x, y, col);
          }
        }
      }
      break;
    }
    case BlockId.RawPorkchop:
    case BlockId.CookedPorkchop: {
      const cooked = id === BlockId.CookedPorkchop;
      for (let y = 5; y <= 11; y++) {
        for (let x = 3; x <= 12; x++) {
          const d = Math.hypot((x - 7.5) * 0.72, y - 8);
          if (d < 3.7) {
            const isRim = d > 2.9;
            const col = cooked
              ? isRim
                ? '#5e3214'
                : y <= 6
                  ? '#e6b87d'
                  : (x + y) % 3 === 0
                    ? '#7d441e'
                    : '#b36b36'
              : isRim
                ? '#9e4640'
                : y <= 6 || x === 4
                  ? '#fbd7ce'
                  : '#db7268';
            px(x, y, col);
          }
        }
      }
      break;
    }
    case BlockId.Bow: {
      const wood: Array<[number, number]> = [
        [4, 2], [5, 2], [6, 3], [7, 4], [8, 5], [9, 6], [9, 7], [9, 8], [9, 9],
        [8, 10], [7, 11], [6, 12], [5, 13], [4, 13],
      ];
      wood.forEach(([x, y], i) => {
        px(x, y, i % 2 === 0 ? '#a87742' : '#7a5226');
        px(x + 1, y, '#4a2e12');
      });
      for (let y = 3; y <= 12; y++) {
        px(4, y, '#f2eee2');
      }
      // Leather grip wrap
      px(9, 7, '#5a3816');
      px(9, 8, '#734a20');
      break;
    }
    case BlockId.Arrow: {
      for (let i = 4; i <= 11; i++) {
        px(i, 15 - i, i % 2 === 0 ? '#8c6236' : '#b3824c');
      }
      // Steel-flint arrowhead
      px(11, 3, '#c8ced4');
      px(12, 3, '#ffffff');
      px(12, 4, '#8d949c');
      px(11, 4, '#aeb5bd');
      px(13, 2, '#ffffff');
      // Crisp white fletching
      px(3, 12, '#f5f5f5');
      px(4, 13, '#cfd4da');
      px(2, 13, '#ffffff');
      px(3, 13, '#e4e7eb');
      break;
    }
    case BlockId.LeatherHelmet:
    case BlockId.IronHelmet:
    case BlockId.GoldHelmet:
    case BlockId.DiamondHelmet:
    case BlockId.LeatherChestplate:
    case BlockId.IronChestplate:
    case BlockId.GoldChestplate:
    case BlockId.DiamondChestplate:
    case BlockId.LeatherLeggings:
    case BlockId.IronLeggings:
    case BlockId.GoldLeggings:
    case BlockId.DiamondLeggings:
    case BlockId.LeatherBoots:
    case BlockId.IronBoots:
    case BlockId.GoldBoots:
    case BlockId.DiamondBoots: {
      const isLeather =
        id === BlockId.LeatherHelmet ||
        id === BlockId.LeatherChestplate ||
        id === BlockId.LeatherLeggings ||
        id === BlockId.LeatherBoots;
      const isIron =
        id === BlockId.IronHelmet ||
        id === BlockId.IronChestplate ||
        id === BlockId.IronLeggings ||
        id === BlockId.IronBoots;
      const isGold =
        id === BlockId.GoldHelmet ||
        id === BlockId.GoldChestplate ||
        id === BlockId.GoldLeggings ||
        id === BlockId.GoldBoots;

      // [specular, highlight, mid, shadow, trim]
      const [spec, hi, mid, lo, trim] = isLeather
        ? ['#d49a68', '#b57845', '#8f562b', '#522e14', '#3b210e']
        : isIron
          ? ['#ffffff', '#e4e9ef', '#b4bcc6', '#69727d', '#3e444c']
          : isGold
            ? ['#fff8b5', '#ffe14c', '#e0a918', '#8f6308', '#5c3c04']
            : ['#d6ffff', '#66f5f5', '#22bccb', '#0d6d7a', '#074652'];

      const drawGrid = (rows: string[]) => {
        for (let y = 0; y < rows.length; y++) {
          const row = rows[y];
          for (let x = 0; x < row.length; x++) {
            const ch = row[x];
            if (ch === 'S') px(x, y, spec);
            else if (ch === 'H') px(x, y, hi);
            else if (ch === 'M') px(x, y, mid);
            else if (ch === 'L') px(x, y, lo);
            else if (ch === 'T') px(x, y, trim);
          }
        }
      };

      if (
        id === BlockId.LeatherHelmet ||
        id === BlockId.IronHelmet ||
        id === BlockId.GoldHelmet ||
        id === BlockId.DiamondHelmet
      ) {
        drawGrid([
          '................',
          '................',
          '.....TTTTTT.....',
          '...TTHSSSSHTT...',
          '..THSSHHHHMMMT..',
          '..THHMMMMMMMLT..',
          '..THMMLLLLMMMT..',
          '..TMMT....TMLT..',
          '..TMMT....TMLT..',
          '..TMLT....TLLT..',
          '..TLLT....TLLT..',
          '...TT......TT...',
          '................',
          '................',
          '................',
          '................',
        ]);
      } else if (
        id === BlockId.LeatherChestplate ||
        id === BlockId.IronChestplate ||
        id === BlockId.GoldChestplate ||
        id === BlockId.DiamondChestplate
      ) {
        drawGrid([
          '................',
          '..TTTT....TTTT..',
          '.THSHTTTTTTHMLT.',
          '.THSSHMMMHMMMLT.',
          '.THHHMMMMMMMLMT.',
          '.TMMHHSHHMMMLLT.',
          '..TTTHMMMMMLTT..',
          '....THHMMMLLT...',
          '....THMMMMLLT...',
          '....TMMMMLLLT...',
          '....TMMMLLLLT...',
          '....TMLLLLLLT...',
          '....TLLLLLLLT...',
          '.....TTTTTTT....',
          '................',
          '................',
        ]);
      } else if (
        id === BlockId.LeatherLeggings ||
        id === BlockId.IronLeggings ||
        id === BlockId.GoldLeggings ||
        id === BlockId.DiamondLeggings
      ) {
        drawGrid([
          '................',
          '................',
          '...TTTTTTTTTT...',
          '...THSSHHHMLT...',
          '...THHMMMMLLT...',
          '...THMMTTMMMT...',
          '...THMT..TMLT...',
          '...TMMT..TMLT...',
          '...TMMT..TLLT...',
          '...TMLT..TLLT...',
          '...TMLT..TLLT...',
          '...TLLT..TLLT...',
          '...TLLT..TLLT...',
          '...TTTT..TTTT...',
          '................',
          '................',
        ]);
      } else {
        drawGrid([
          '................',
          '................',
          '................',
          '................',
          '................',
          '...TTTT..TTTT...',
          '...THMT..THMT...',
          '...THMT..TMMT...',
          '...TMMT..TMLT...',
          '..THMMT..TMLLT..',
          '.THSSMT..THMLLT.',
          '.THMMLT..TMMLLT.',
          '.TLLLLT..TLLLLT.',
          '.TTTTTT..TTTTTT.',
          '................',
          '................',
        ]);
      }
      break;
    }
    case BlockId.Leather: {
      const rows = [
        '................',
        '................',
        '...TTT....TTT...',
        '..THHHTTTTHMTT..',
        '..THSHHHHHMMMT..',
        '...THHMMMMMMLT..',
        '...THMMMMMMLLT..',
        '...THHMMMMMMLT..',
        '...TMMMMMMLLLT..',
        '..THMMMMMMLLLT..',
        '..THMMLLLLLLLT..',
        '..TLLLTTTTLLLT..',
        '...TTT....TTT...',
        '................',
        '................',
        '................',
      ];
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const ch = rows[y][x];
          if (ch === 'S') px(x, y, '#dfaa77');
          else if (ch === 'H') px(x, y, '#be7e49');
          else if (ch === 'M') px(x, y, '#96592b');
          else if (ch === 'L') px(x, y, '#6b3b19');
          else if (ch === 'T') px(x, y, '#42220d');
        }
      }
      break;
    }
    case BlockId.RawBeef:
    case BlockId.CookedBeef: {
      const cooked = id === BlockId.CookedBeef;
      const rows = [
        '................',
        '................',
        '................',
        '.....TTTTTT.....',
        '...TTHHMMMMTT...',
        '..THHSSMMMMMLT..',
        '..THSMMMSSMMLLT.',
        '..TMMMMSSMMLLLT.',
        '..TMMMMMMMLLLLT.',
        '...TMMMMLLLLLT..',
        '....TLLLLLLLT...',
        '.....TTTTTTT....',
        '................',
        '................',
        '................',
        '................',
      ];
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const ch = rows[y][x];
          if (ch === 'S') px(x, y, cooked ? '#d6a472' : '#fce3dc');
          else if (ch === 'H') px(x, y, cooked ? '#a65c32' : '#e05046');
          else if (ch === 'M') px(x, y, cooked ? '#7d3f1d' : '#b82924');
          else if (ch === 'L') px(x, y, cooked ? '#542610' : '#851815');
          else if (ch === 'T') px(x, y, cooked ? '#361708' : '#570e0c');
        }
      }
      break;
    }
    case BlockId.RottenFlesh: {
      const rows = [
        '................',
        '................',
        '....TTTTTT......',
        '...THHMMMMTT....',
        '..THHGMMMMMLT...',
        '..TMMGGMMMLLLT..',
        '..TMMGMMMMMLLT..',
        '...TMMMMGGMLLT..',
        '...TMMMGGMLLLT..',
        '....TMMMLLLLT...',
        '.....TMLLLLT....',
        '......TTTTT.....',
        '................',
        '................',
        '................',
        '................',
      ];
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const ch = rows[y][x];
          if (ch === 'G') px(x, y, '#73913b');
          else if (ch === 'H') px(x, y, '#a8653c');
          else if (ch === 'M') px(x, y, '#7d4628');
          else if (ch === 'L') px(x, y, '#522c18');
          else if (ch === 'T') px(x, y, '#301b0e');
        }
      }
      break;
    }
    case BlockId.Bone: {
      const rows = [
        '................',
        '................',
        '..........TTT...',
        '.........THSHT..',
        '........THSSHTT.',
        '.........TMMHHT.',
        '........THHMLT..',
        '.......THHMLT...',
        '......THHMLT....',
        '.....THHMLT.....',
        '...TTHHMLT......',
        '..THSHMLT.......',
        '..THSMLT........',
        '...TTTT.........',
        '................',
        '................',
      ];
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const ch = rows[y][x];
          if (ch === 'S') px(x, y, '#ffffff');
          else if (ch === 'H') px(x, y, '#efeadd');
          else if (ch === 'M') px(x, y, '#ccc5b4');
          else if (ch === 'L') px(x, y, '#968f80');
          else if (ch === 'T') px(x, y, '#524e45');
        }
      }
      break;
    }
    case BlockId.Gunpowder: {
      const rows = [
        '................',
        '................',
        '................',
        '................',
        '......TTTT......',
        '.....THMSHT.....',
        '....THMMMMMT....',
        '...THSMMMLLMT...',
        '..THMMMSMMLLLT..',
        '..TMMMLMMLLMLT..',
        '..TMLMLLLMLLLT..',
        '...TLLLLLLLLT...',
        '....TTTTTTTT....',
        '................',
        '................',
        '................',
      ];
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const ch = rows[y][x];
          if (ch === 'S') px(x, y, '#c7ccd4');
          else if (ch === 'H') px(x, y, '#8f959e');
          else if (ch === 'M') px(x, y, '#636870');
          else if (ch === 'L') px(x, y, '#3c4046');
          else if (ch === 'T') px(x, y, '#1f2124');
        }
      }
      break;
    }
    case BlockId.WoodHoe:
    case BlockId.StoneHoe:
    case BlockId.IronHoe: {
      const [hi, mid, lo] =
        id === BlockId.WoodHoe
          ? ['#d4a46a', '#a87842', '#6b4720']
          : id === BlockId.StoneHoe
            ? ['#b8bcc2', '#868b91', '#54585e']
            : ['#ffffff', '#cfd6de', '#7c858f'];
      // Diagonal stick handle
      for (let i = 3; i <= 11; i++) {
        px(i, 15 - i, i % 2 === 0 ? '#7a5228' : '#a87742');
      }
      // Curved hoe blade at top-right
      px(8, 3, hi);
      px(9, 3, hi);
      px(10, 3, mid);
      px(11, 3, mid);
      px(12, 4, lo);
      px(12, 5, lo);
      px(11, 4, hi);
      break;
    }
    case BlockId.IronAxe:
    case BlockId.DiamondAxe: {
      const [hi, mid, lo] =
        id === BlockId.IronAxe
          ? ['#ffffff', '#cfd6de', '#757e87']
          : ['#b5ffff', '#3fe0e8', '#15828c'];
      for (let i = 3; i <= 11; i++) {
        px(i, 15 - i, i % 2 === 0 ? '#7a5228' : '#a87742');
      }
      for (let y = 2; y <= 6; y++) {
        for (let x = 8; x <= 13; x++) {
          if (x + y >= 11 && x + y <= 17) {
            px(x, y, y <= 3 ? hi : x >= 12 ? lo : mid);
          }
        }
      }
      break;
    }
    case BlockId.IronShovel:
    case BlockId.DiamondShovel: {
      const [hi, mid, lo] =
        id === BlockId.IronShovel
          ? ['#ffffff', '#cfd6de', '#757e87']
          : ['#b5ffff', '#3fe0e8', '#15828c'];
      for (let i = 3; i <= 10; i++) {
        px(i, 15 - i, i % 2 === 0 ? '#7a5228' : '#a87742');
      }
      for (let y = 2; y <= 6; y++) {
        for (let x = 10; x <= 14; x++) {
          if (Math.abs(x - 12) + Math.abs(y - 4) <= 2) {
            px(x, y, y <= 3 ? hi : x >= 13 ? lo : mid);
          }
        }
      }
      break;
    }
    case BlockId.Shield: {
      const rows = [
        '................',
        '...TTTTTTTTTT...',
        '..THSSSSSSSSHT..',
        '..THMWWWWWWMHT..',
        '..THMWWWWWWMHT..',
        '..THMWWSSWWMHT..',
        '..THMWWWWWWMHT..',
        '..THMWWWWWWMHT..',
        '...THMWWWWMHT...',
        '...THMWWWWMHT...',
        '....THMWWMHT....',
        '.....THMMHT.....',
        '......THHT......',
        '.......TT.......',
        '................',
        '................',
      ];
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const ch = rows[y][x];
          if (ch === 'S') px(x, y, '#eef2f6');
          else if (ch === 'H') px(x, y, '#b0b8c2');
          else if (ch === 'M') px(x, y, '#6d757e');
          else if (ch === 'W') px(x, y, (x + y) % 2 === 0 ? '#b88549' : '#966934');
          else if (ch === 'T') px(x, y, '#3b2410');
        }
      }
      break;
    }
    case BlockId.FishingRod: {
      for (let i = 3; i <= 11; i++) {
        px(i, 15 - i, i % 2 === 0 ? '#7a5228' : '#ad7d46');
      }
      // Fishing line & bobber
      for (let y = 5; y <= 11; y++) px(12, y, '#dfe6ed');
      px(12, 11, '#ef4444');
      px(12, 12, '#ffffff');
      px(11, 12, '#cbd5e1');
      break;
    }
    case BlockId.WheatSeeds: {
      const coords: Array<[number, number, string]> = [
        [5, 9, '#76b538'], [6, 8, '#a1de54'], [6, 10, '#4f8522'],
        [9, 6, '#76b538'], [10, 5, '#a1de54'], [10, 7, '#4f8522'],
        [8, 11, '#85c441'], [9, 10, '#b5eb67'], [9, 12, '#538a24'],
        [11, 9, '#76b538'], [12, 8, '#a1de54'],
      ];
      for (const [x, y, c] of coords) px(x, y, c);
      break;
    }
    case BlockId.Wheat: {
      for (let i = 3; i <= 12; i++) {
        px(i, 15 - i, '#c4982b');
        px(i, 14 - i, '#f0cc54');
        if (i >= 7) {
          px(i - 1, 14 - i, '#ffe680');
          px(i + 1, 15 - i, '#b08220');
        }
      }
      // Twine tie
      px(6, 10, '#854d27');
      px(7, 9, '#854d27');
      break;
    }
    case BlockId.Bread: {
      const rows = [
        '................',
        '................',
        '................',
        '................',
        '.....TTTTTT.....',
        '...TTHSSSSHTT...',
        '..THSHHHHHMMMT..',
        '..THHMLHMLMMMLT.',
        '..TMMMMMMMMLLLT.',
        '..TLLLLLLLLLLT..',
        '...TTTTTTTTTT...',
        '................',
        '................',
        '................',
        '................',
        '................',
      ];
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const ch = rows[y][x];
          if (ch === 'S') px(x, y, '#fae29c');
          else if (ch === 'H') px(x, y, '#e0ac4c');
          else if (ch === 'M') px(x, y, '#ba7c2c');
          else if (ch === 'L') px(x, y, '#7d4d18');
          else if (ch === 'T') px(x, y, '#4a2b0b');
        }
      }
      break;
    }
    case BlockId.RawFish:
    case BlockId.CookedFish: {
      const cooked = id === BlockId.CookedFish;
      const rows = [
        '................',
        '................',
        '................',
        '.........TTTT...',
        '.......TTHHHHT..',
        '......THSSHHMLT.',
        '..TT.THHHMMMLMT.',
        '..THTTHMMMMLLT..',
        '..TMMTMMMMLLT...',
        '..TT..TLLLLT....',
        '.......TTTT.....',
        '................',
        '................',
        '................',
        '................',
        '................',
      ];
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const ch = rows[y][x];
          if (ch === 'S') px(x, y, cooked ? '#f7d5a1' : '#d2f5f2');
          else if (ch === 'H') px(x, y, cooked ? '#d69754' : '#7ac2bc');
          else if (ch === 'M') px(x, y, cooked ? '#a66830' : '#4d9691');
          else if (ch === 'L') px(x, y, cooked ? '#6b3e18' : '#2d6360');
          else if (ch === 'T') px(x, y, cooked ? '#3d220c' : '#1b3d3b');
        }
      }
      px(11, 5, '#111827');
      break;
    }
    case BlockId.RawChicken:
    default:
      return drawToolOrMaterialIconPart2(ctx, id);
  }
}
