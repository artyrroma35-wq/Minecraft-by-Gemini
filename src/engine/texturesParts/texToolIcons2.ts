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
export function drawToolOrMaterialIconPart2(ctx: CanvasRenderingContext2D, id: BlockId): void {

  const px = (x: number, y: number, color: string) => {
    if (x < 0 || x >= 16 || y < 0 || y >= 16) return;
  switch (id) {
    case BlockId.CookedChicken: {
      const cooked = id === BlockId.CookedChicken;
      const rows = [
        '................',
        '................',
        '................',
        '.....TTTTTT.....',
        '....THHSSHHT....',
        '...THHMMMMMLT...',
        '...TMMMMMMLLT...',
        '....TMMMMLLT....',
        '....TTTLLLLT....',
        '...TBBTTTTT.....',
        '..TBBT..........',
        '...TT...........',
        '................',
        '................',
        '................',
        '................',
      ];
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const ch = rows[y][x];
          if (ch === 'S') px(x, y, cooked ? '#f0ba73' : '#fce4de');
          else if (ch === 'H') px(x, y, cooked ? '#cc8139' : '#ebb8ad');
          else if (ch === 'M') px(x, y, cooked ? '#a35d22' : '#d49487');
          else if (ch === 'L') px(x, y, cooked ? '#6e3a12' : '#a86c60');
          else if (ch === 'B') px(x, y, '#f5f2e8');
          else if (ch === 'T') px(x, y, cooked ? '#3d1e08' : '#6b3d34');
        }
      }
      break;
    }
    case BlockId.Feather: {
      for (let i = 3; i <= 12; i++) {
        px(i, 15 - i, '#d4d8de');
        if (i >= 5) {
          px(i - 1, 14 - i, '#ffffff');
          px(i, 14 - i, '#f1f5f9');
          px(i + 1, 15 - i, '#e2e8f0');
        }
      }
      break;
    }
    case BlockId.SpiderString: {
      const pts: Array<[number, number]> = [
        [4, 12], [5, 11], [6, 10], [6, 9], [7, 8], [8, 8], [9, 7], [10, 6], [10, 5], [11, 4], [12, 4],
      ];
      for (const [x, y] of pts) {
        px(x, y, '#f8fafc');
        px(x, y + 1, '#94a3b8');
      }
      break;
    }
    case BlockId.BucketEmpty:
    case BlockId.WaterBucket:
    case BlockId.LavaBucket: {
      const fillCol =
        id === BlockId.WaterBucket
          ? '#3887e8'
          : id === BlockId.LavaBucket
            ? '#ff6b14'
            : '#475569';
      const fillHi =
        id === BlockId.WaterBucket
          ? '#7cc4ff'
          : id === BlockId.LavaBucket
            ? '#ffe052'
            : '#64748b';
      const rows = [
        '................',
        '................',
        '.....TTTTTT.....',
        '...TTHSSSSHTT...',
        '..THFFFFFFFFHT..',
        '..THFFGGGGFFHT..',
        '..TTHHHHHHHHTT..',
        '...THSSMMMMHT...',
        '...THHMMMMMLT...',
        '...THMMMMMLLT...',
        '....TMMMMLLT....',
        '....TMLLLLLT....',
        '.....TLLLLT.....',
        '......TTTT......',
        '................',
        '................',
      ];
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const ch = rows[y][x];
          if (ch === 'S') px(x, y, '#ffffff');
          else if (ch === 'H') px(x, y, '#d5dde6');
          else if (ch === 'M') px(x, y, '#99a3ad');
          else if (ch === 'L') px(x, y, '#636d78');
          else if (ch === 'F') px(x, y, fillCol);
          else if (ch === 'G') px(x, y, fillHi);
          else if (ch === 'T') px(x, y, '#333a42');
        }
      }
      break;
    }
    case BlockId.WaterBottle:
    case BlockId.PotionHealing:
    case BlockId.PotionSwiftness:
    case BlockId.PotionRegen:
    case BlockId.PotionFireRes:
    case BlockId.PotionNightVision:
    case BlockId.PotionJumpBoost:
    case BlockId.PotionStrength:
    case BlockId.SplashPotionHarming:
    case BlockId.SplashPotionHealing: {
      const [liqHi, liqMid, liqLo] =
        id === BlockId.WaterBottle
          ? ['#e0f2fe', '#60a5fa', '#2563eb']
          : id === BlockId.PotionHealing || id === BlockId.SplashPotionHealing
            ? ['#ff8fa3', '#f43f5e', '#9f1239']
            : id === BlockId.PotionSwiftness
              ? ['#bae6fd', '#38bdf8', '#0369a1']
              : id === BlockId.PotionRegen
                ? ['#fbcfe8', '#ec4899', '#9d174d']
                : id === BlockId.PotionFireRes
                  ? ['#fed7aa', '#f97316', '#9a3412']
                  : id === BlockId.PotionNightVision
                    ? ['#c7d2fe', '#6366f1', '#312e81']
                    : id === BlockId.PotionJumpBoost
                      ? ['#bbf7d0', '#22c55e', '#15803d']
                      : id === BlockId.PotionStrength
                        ? ['#fca5a5', '#dc2626', '#7f1d1d']
                        : ['#e9d5ff', '#9333ea', '#581c87'];
      const isSplash = id === BlockId.SplashPotionHarming || id === BlockId.SplashPotionHealing;
      const rows = isSplash
        ? [
            '................',
            '.......CC.......',
            '......TTTT......',
            '.....TGGGGT.....',
            '....TGHHHHGT....',
            '...TGHHMMMLGT...',
            '..TGHHMMMMMLLT..',
            '..TGHMMMMMMLLT..',
            '..TGMMMMMMMLLT..',
            '..TGMMMMMMLLLT..',
            '...TGMMMMLLLT...',
            '....TGLLLLGT....',
            '.....TTTTTT.....',
            '................',
            '................',
            '................',
          ]
        : [
            '................',
            '......CCCC......',
            '......CCCC......',
            '.....TTTTTT.....',
            '......TGGT......',
            '.....TGGGGT.....',
            '....TGHHHHGT....',
            '...TGHHMMMLGT...',
            '...TGHMMMMLLT...',
            '...TGMMMMMLLT...',
            '...TGMMMMLLLT...',
            '....TGLLLLGT....',
            '.....TTTTTT.....',
            '................',
            '................',
            '................',
          ];
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const ch = rows[y][x];
          if (ch === 'C') px(x, y, isSplash ? '#facc15' : '#9c6838');
          else if (ch === 'G') px(x, y, '#d8ecfa');
          else if (ch === 'H') px(x, y, liqHi);
          else if (ch === 'M') px(x, y, liqMid);
          else if (ch === 'L') px(x, y, liqLo);
          else if (ch === 'T') px(x, y, '#3b4a5e');
        }
      }
      break;
    }
    case BlockId.BlazePowder: {
      const rows = [
        '................',
        '................',
        '.......HH.......',
        '.....HHMMH......',
        '....HMMMMML.....',
        '...HMMHHMMML....',
        '...HMMMMMMLL....',
        '..LMMHHMMMLLL...',
        '...LMMMMMLLL....',
        '....LLMMLLL.....',
        '.....LLLLL......',
        '......LLL.......',
        '................',
        '................',
        '................',
        '................',
      ];
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const ch = rows[y][x];
          if (ch === 'H') px(x, y, '#fef08a');
          else if (ch === 'M') px(x, y, '#f59e0b');
          else if (ch === 'L') px(x, y, '#c2410c');
        }
      }
      break;
    }
    case BlockId.Emerald: {
      const rows = [
        '................',
        '......TTTT......',
        '.....THSSHT.....',
        '....THHSSMMT....',
        '...THHMMMMMLT...',
        '...THHMMMMMLT...',
        '...THMMMMMLLT...',
        '...THMMMMMLLT...',
        '...TMMMMMMLLT...',
        '...TMMMMMLLLT...',
        '....TMMMLLLT....',
        '.....TLLLLT.....',
        '......TTTT......',
        '................',
        '................',
        '................',
      ];
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const ch = rows[y][x];
          if (ch === 'S') px(x, y, '#d1ffe6');
          else if (ch === 'H') px(x, y, '#4ef292');
          else if (ch === 'M') px(x, y, '#17c762');
          else if (ch === 'L') px(x, y, '#0d823e');
          else if (ch === 'T') px(x, y, '#064721');
        }
      }
      break;
    }
    case BlockId.Quartz: {
      for (let y = 4; y <= 11; y++) {
        for (let x = 3; x <= 12; x++) {
          const d = Math.abs(x - 7.5) * 0.8 + Math.abs(y - 7.5);
          if (d < 4.4) {
            px(x, y, d > 3.6 ? '#8c8376' : y < 7 ? '#ffffff' : y < 9 ? '#ede6d8' : '#cfc5b4');
          }
        }
      }
      break;
    }
    case BlockId.FlintAndSteel: {
      // Curved steel striker + dark flint chip + bright orange spark
      const steel: Array<[number, number, string]> = [
        [8, 3, '#cbd5e1'], [9, 3, '#f8fafc'], [10, 4, '#ffffff'], [11, 5, '#e2e8f0'],
        [11, 6, '#94a3b8'], [11, 7, '#64748b'], [10, 8, '#94a3b8'], [9, 9, '#cbd5e1'],
        [8, 9, '#64748b'], [7, 4, '#64748b'], [7, 5, '#94a3b8'],
      ];
      for (const [x, y, c] of steel) px(x, y, c);
      // Dark flint shard
      for (let y = 8; y <= 12; y++) {
        for (let x = 3; x <= 7; x++) {
          if (x + y >= 12 && x + y <= 18) {
            px(x, y, y === 8 ? '#64748b' : y <= 10 ? '#334155' : '#1e293b');
          }
        }
      }
      // Hot ignition sparks
      px(6, 6, '#fb923c');
      px(7, 7, '#fef08a');
      px(5, 7, '#f97316');
      break;
    }
    case BlockId.EnderPearl: {
      for (let y = 3; y <= 12; y++) {
        for (let x = 3; x <= 12; x++) {
          const d = Math.hypot(x - 7.5, y - 7.5);
          if (d < 4.8) {
            const col =
              d > 4.0
                ? '#042f2e'
                : d < 1.9
                  ? '#5eead4'
                  : x < 7 && y < 7
                    ? '#2dd4bf'
                    : '#0f766e';
            px(x, y, col);
          }
        }
      }
      px(6, 5, '#ccfbf1');
      break;
    }
    case BlockId.GoldenApple: {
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
                ? '#92400e'
                : x <= 6 && y <= 7
                  ? '#fef9c3'
                  : x <= 7 && y <= 8
                    ? '#fde047'
                    : '#eab308';
            px(x, y, col);
          }
        }
      }
      break;
    }
    case BlockId.BlazeRod: {
      for (let i = 3; i <= 12; i++) {
        px(i, 15 - i, i >= 9 ? '#fef08a' : '#f59e0b');
        px(i - 1, 15 - i, '#ea580c');
        px(i, 14 - i, '#fde047');
      }
      px(12, 3, '#ffffff');
      break;
    }
    case BlockId.Boat: {
      const rows = [
        '................',
        '................',
        '................',
        '................',
        '................',
        '..TT........TT..',
        '..THHTTTTTTHHT..',
        '..THMMMMMMMMHT..',
        '..THMLLLLLLMHT..',
        '...THMMMMMMHT...',
        '....TLLLLLLT....',
        '.....TTTTTT.....',
        '................',
        '................',
        '................',
        '................',
      ];
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const ch = rows[y][x];
          if (ch === 'H') px(x, y, '#d4a66a');
          else if (ch === 'M') px(x, y, '#a87942');
          else if (ch === 'L') px(x, y, '#7a5226');
          else if (ch === 'T') px(x, y, '#4a2e12');
        }
      }
      break;
    }
    case BlockId.NetherStar: {
      for (let i = 2; i <= 13; i++) {
        px(7, i, i > 4 && i < 11 ? '#ffffff' : '#c4b5fd');
        px(8, i, i > 4 && i < 11 ? '#ffffff' : '#a78bfa');
        px(i, 7, i > 4 && i < 11 ? '#ffffff' : '#c4b5fd');
        px(i, 8, i > 4 && i < 11 ? '#ffffff' : '#a78bfa');
      }
      for (let d = -3; d <= 3; d++) {
        px(7 + d, 7 + d, '#ede9fe');
        px(8 - d, 7 + d, '#ede9fe');
      }
      px(7, 7, '#ffffff');
      px(8, 8, '#ffffff');
      break;
    }
    case BlockId.Minecart: {
      const rows = [
        '................',
        '................',
        '................',
        '................',
        '..TTTTTTTTTTTT..',
        '..THHHHHHHHHHT..',
        '..THMDDDDDDMHT..',
        '..THMDDDDDDMHT..',
        '..THMMMMMMMMHT..',
        '...THLLLLLLHT...',
        '....TTTTTTTT....',
        '....TT....TT....',
        '................',
        '................',
        '................',
        '................',
      ];
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const ch = rows[y][x];
          if (ch === 'H') px(x, y, '#e2e8f0');
          else if (ch === 'M') px(x, y, '#94a3b8');
          else if (ch === 'L') px(x, y, '#64748b');
          else if (ch === 'D') px(x, y, '#334155');
          else if (ch === 'T') px(x, y, '#1e293b');
        }
      }
      break;
    }
    case BlockId.Spyglass: {
      // Diagonal polished copper & amethyst-lens brass spyglass
      for (let i = 3; i <= 12; i++) {
        const x = i;
        const y = 15 - i;
        const isLens = i >= 11;
        const isRing = i === 6 || i === 9;
        px(x, y, isLens ? '#a855f7' : isRing ? '#facc15' : '#d97706');
        px(x - 1, y, isLens ? '#d8b4fe' : isRing ? '#fef08a' : '#f59e0b');
        px(x, y + 1, isLens ? '#6b21a8' : isRing ? '#ca8a04' : '#92400e');
      }
      px(12, 3, '#f3e8ff');
      break;
    }
    case BlockId.Saddle: {
      const rows = [
        '................',
        '................',
        '................',
        '....TTTTTTTT....',
        '...THHHHHHHHT...',
        '..THHMMMMMMHHT..',
        '..THMMMMMMMMHT..',
        '..TMMLLLLLLMMT..',
        '...TMLL..LLMT...',
        '...TML....LMT...',
        '...TII....IIT...',
        '...TII....IIT...',
        '....TT....TT....',
        '................',
        '................',
        '................',
      ];
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const ch = rows[y][x];
          if (ch === 'H') px(x, y, '#b45309');
          else if (ch === 'M') px(x, y, '#92400e');
          else if (ch === 'L') px(x, y, '#78350f');
          else if (ch === 'I') px(x, y, '#cbd5e1');
          else if (ch === 'T') px(x, y, '#451a03');
        }
      }
      break;
    }
    case BlockId.DiscCat:
    case BlockId.DiscStal:
    case BlockId.DiscPigstep: {
      const [lblHi, lblLo] =
        id === BlockId.DiscCat
          ? ['#4ade80', '#16a34a']
          : id === BlockId.DiscStal
            ? ['#e2e8f0', '#94a3b8']
            : ['#fbbf24', '#dc2626'];
      for (let y = 3; y <= 12; y++) {
        for (let x = 2; x <= 13; x++) {
          const d = Math.hypot((x - 7.5) * 0.85, (y - 7.5) * 1.15);
          if (d <= 5.1) {
            if (d <= 1.2) px(x, y, '#0f172a');
            else if (d <= 2.3) px(x, y, y < 8 ? lblHi : lblLo);
            else if (d > 4.4) px(x, y, '#090d14');
            else px(x, y, (x + y) % 3 === 0 ? '#334155' : '#1e293b');
          }
        }
      }
      break;
    }
    case BlockId.Slimeball: {
      for (let y = 3; y <= 12; y++) {
        for (let x = 3; x <= 12; x++) {
          const d = Math.hypot(x - 7.5, y - 7.5);
          if (d <= 4.6) {
            if (d > 3.7) px(x, y, '#15803d');
            else if (x < 7 && y < 7 && d > 1.3 && d < 3.1) px(x, y, '#dcfce7');
            else if (d < 2.2) px(x, y, '#86efac');
            else px(x, y, '#4ade80');
          }
        }
      }
      break;
    }
    case BlockId.EyeOfEnder: {
      // Radiant emerald-teal Eye of Ender with vertical obsidian slit pupil!
      for (let y = 2; y <= 13; y++) {
        for (let x = 2; x <= 13; x++) {
          const d = Math.hypot(x - 7.5, y - 7.5);
          if (d <= 5.4) {
            if (d > 4.5) px(x, y, '#064e3b');
            else if (Math.abs(x - 7.5) <= 1.0 && Math.abs(y - 7.5) <= 3.1) px(x, y, '#09090b');
            else if (x < 7 && y < 7 && d > 1.8 && d < 3.4) px(x, y, '#ecfdf5');
            else if (d < 3.0) px(x, y, '#6ee7b7');
            else px(x, y, '#10b981');
          }
        }
      }
      break;
    }
    case BlockId.Elytra: {
      // Iconic Minecraft twin folded silver-lavender Elytra glider wings
      const rows = [
        '................',
        '....KK....KK....',
        '...KHHK..KHHK...',
        '..KHLLHKKHLLHK..',
        '..KLLLLKKLLLLK..',
        '.KLLMMLLLLMMLK..',
        '.KLMMMMKKMMMMLK.',
        '.KLMMMDKKDMMMLK.',
        '.KMMMDDKKDDMMMK.',
        '.KMMDDK..KDDMMK.',
        '..KDDDK..KDDDK..',
        '..KDDK....KDDK..',
        '...KK......KK...',
        '................',
        '................',
        '................',
      ];
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const ch = rows[y][x];
          if (ch === 'K') px(x, y, '#272736');
          else if (ch === 'H') px(x, y, '#e2e8f0');
          else if (ch === 'L') px(x, y, '#cbd5e1');
          else if (ch === 'M') px(x, y, '#94a3b8');
          else if (ch === 'D') px(x, y, '#64748b');
        }
      }
      break;
    }
    case BlockId.FireworkRocket: {
      // Red & white striped Firework Rocket with golden spark tip!
      const rows = [
        '................',
        '..........YY....',
        '.........YRR....',
        '........RRWR....',
        '.......RRWWR....',
        '......RWWRR.....',
        '.....RWWWR......',
        '....RRWRR.......',
        '...RRWWR........',
        '...RWRR.........',
        '..KRR...........',
        '.K.K............',
        'K...............',
        '................',
        '................',
        '................',
      ];
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const ch = rows[y][x];
          if (ch === 'R') px(x, y, '#e11d48');
          else if (ch === 'W') px(x, y, '#f8fafc');
          else if (ch === 'Y') px(x, y, '#facc15');
          else if (ch === 'K') px(x, y, '#92400e');
        }
      }
      break;
    }
    // --- Expansions 1-5: 2D Item Icons (226..242) ---
    case BlockId.AmethystShard: {
      for (let i = 0; i < 9; i++) {
        px(5 + Math.floor(i * 0.7), 12 - i, i > 5 ? '#f3e8ff' : '#c084fc');
        px(6 + Math.floor(i * 0.7), 12 - i, i > 6 ? '#e9d5ff' : '#9333ea');
        px(7 + Math.floor(i * 0.7), 12 - i, '#6b21a8');
      }
      break;
    }
    case BlockId.Trident: {
      for (let i = 2; i <= 11; i++) {
        px(i, 15 - i, i % 2 === 0 ? '#0d9488' : '#2dd4bf');
      }
      // Three gleaming aquamarine prongs at top-right
      px(10, 3, '#99f6e4'); px(11, 2, '#ccfbf1');
      px(12, 3, '#5eead4'); px(13, 2, '#ffffff');
      px(13, 5, '#5eead4'); px(14, 4, '#ccfbf1');
      px(11, 4, '#14b8a6'); px(12, 5, '#14b8a6');
      break;
    }
    case BlockId.HeartOfTheSea: {
      for (let y = 3; y <= 12; y++) {
        for (let x = 3; x <= 12; x++) {
          const d = Math.hypot(x - 7.5, y - 7.5);
          if (d <= 4.7) {
            px(x, y, d < 1.8 ? '#f0f9ff' : d < 3.2 ? '#38bdf8' : '#0369a1');
          }
        }
      }
      break;
    }
    case BlockId.NetheriteScrap: {
      for (let y = 4; y <= 12; y++) {
        for (let x = 3; x <= 12; x++) {
          if (Math.abs(x - 7.5) + Math.abs(y - 8) <= 5.5) {
            px(x, y, y < 7 ? '#8d6e63' : y > 10 ? '#3e2723' : '#5d4037');
          }
        }
      }
      break;
    }
    case BlockId.NetheriteIngot: {
      for (let y = 5; y <= 11; y++) {
        for (let x = 2; x <= 13; x++) {
          if ((y === 5 || y === 11) && (x < 4 || x > 11)) continue;
          px(x, y, y <= 6 ? '#78717c' : y >= 10 ? '#272329' : '#4a434d');
        }
      }
      px(5, 6, '#a8a2ad'); px(6, 6, '#a8a2ad');
      break;
    }
    case BlockId.NetheritePickaxe: {
      for (let i = 3; i <= 11; i++) px(i, 15 - i, i % 2 === 0 ? '#5c3c1e' : '#85582e');
      for (let x = 6; x <= 12; x++) px(x, 3, x < 9 ? '#8b8391' : '#524b57');
      for (let y = 4; y <= 9; y++) px(12, y, y < 7 ? '#524b57' : '#2e2933');
      px(11, 4, '#6b6370');
      break;
    }
    case BlockId.NetheriteSword: {
      for (let i = 3; i <= 5; i++) px(i, 15 - i, '#6d4c2c');
      px(5, 9, '#a16207'); px(6, 10, '#a16207'); px(7, 11, '#a16207');
      for (let i = 6; i <= 13; i++) {
        px(i, 15 - i, '#6e6573');
        px(i - 1, 15 - i, '#9c92a3');
        px(i, 16 - i, '#2f2a33');
      }
      break;
    }
    case BlockId.NetheriteAxe: {
      for (let i = 3; i <= 11; i++) px(i, 15 - i, i % 2 === 0 ? '#5c3c1e' : '#85582e');
      for (let y = 2; y <= 6; y++) {
        for (let x = 8; x <= 13; x++) {
          if (x + y >= 11 && x + y <= 17) px(x, y, y <= 3 ? '#9c92a3' : x >= 12 ? '#2f2a33' : '#524b57');
        }
      }
      break;
    }
    case BlockId.NetheriteShovel: {
      for (let i = 3; i <= 10; i++) px(i, 15 - i, i % 2 === 0 ? '#5c3c1e' : '#85582e');
      for (let y = 2; y <= 6; y++) {
        for (let x = 10; x <= 14; x++) {
          if (Math.abs(x - 12) + Math.abs(y - 4) <= 2) px(x, y, y <= 3 ? '#9c92a3' : x >= 13 ? '#2f2a33' : '#524b57');
        }
      }
      break;
    }
    case BlockId.NetheriteHelmet: {
      for (let y = 3; y <= 11; y++) {
        for (let x = 3; x <= 12; x++) {
          if (y >= 8 && x >= 5 && x <= 10) continue;
          px(x, y, y <= 4 ? '#8a8291' : y >= 10 ? '#2b262e' : '#4f4854');
        }
      }
      break;
    }
    case BlockId.NetheriteChestplate: {
      for (let y = 2; y <= 13; y++) {
        for (let x = 2; x <= 13; x++) {
          if (y <= 4 && x >= 6 && x <= 9) continue;
          if (y >= 7 && (x <= 3 || x >= 12)) continue;
          px(x, y, y <= 4 ? '#8a8291' : y >= 11 ? '#2b262e' : '#4f4854');
        }
      }
      break;
    }
    case BlockId.NetheriteLeggings: {
      for (let y = 2; y <= 13; y++) {
        for (let x = 4; x <= 11; x++) {
          if (y >= 6 && x >= 7 && x <= 8) continue;
          px(x, y, y <= 4 ? '#8a8291' : y >= 11 ? '#2b262e' : '#4f4854');
        }
      }
      break;
    }
    case BlockId.NetheriteBoots: {
      for (let y = 6; y <= 13; y++) {
        for (const bx of [3, 9]) {
          for (let dx = 0; dx < 4; dx++) {
            px(bx + dx, y, y <= 7 ? '#8a8291' : y >= 12 ? '#2b262e' : '#4f4854');
          }
        }
      }
      break;
    }
    case BlockId.Crossbow: {
      for (let i = 3; i <= 12; i++) px(i, 15 - i, '#7c522b');
      for (let d = -3; d <= 3; d++) {
        px(9 + d, 6 + d, '#64748b');
        px(8 + d, 7 + d, '#cbd5e1');
      }
      px(12, 3, '#e2e8f0');
      break;
    }
    case BlockId.TotemOfUndying: {
      const rows = [
        '................',
        '.....YYYYYY.....',
        '....YHHHHHHY....',
        '....YHGGHGHY....',
        '....YHHHHHHY....',
        '..YYYHMMMMHYYY..',
        '.YHHHMMMMMMHHHY.',
        '..YYYMMMMMMYYY..',
        '....YMMMMMMY....',
        '....YMMLLMMY....',
        '.....YMLLMY.....',
        '.....YLLLLy.....',
        '......YYYY......',
        '................',
        '................',
        '................',
      ];
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const ch = rows[y][x];
          if (ch === 'H') px(x, y, '#fef08a');
          else if (ch === 'Y') px(x, y, '#ca8a04');
          else if (ch === 'M') px(x, y, '#facc15');
          else if (ch === 'L' || ch === 'y') px(x, y, '#a16207');
          else if (ch === 'G') px(x, y, '#10b981');
        }
      }
      break;
    }
    case BlockId.OminousBanner: {
      for (let y = 2; y <= 14; y++) px(7, y, '#7c522b');
      for (let y = 2; y <= 11; y++) {
        for (let x = 5; x <= 10; x++) {
          const isEye = y === 5 && (x === 6 || x === 9);
          px(x, y, isEye ? '#38bdf8' : y % 3 === 0 ? '#1e293b' : '#64748b');
        }
      }
      break;
    }
    case BlockId.SculkEchoShard: {
      for (let i = 0; i < 9; i++) {
        px(5 + Math.floor(i * 0.7), 12 - i, i > 5 ? '#99f6e4' : '#14b8a6');
        px(6 + Math.floor(i * 0.7), 12 - i, '#0f766e');
        px(7 + Math.floor(i * 0.7), 12 - i, '#042f2e');
      }
      break;
    }
    default:
      px(7, 7, '#ffffff');
  }
}
}
