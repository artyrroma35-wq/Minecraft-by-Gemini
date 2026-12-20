import { packHexToAbgr32 } from './perfOptimizer';
export * from './blocksParts/blockTypes';
import { BlockId, type ItemDef } from './blocksParts/blockTypes';
import { ITEMS_PART_1 } from './blocksParts/itemsPart1';
import { ITEMS_PART_2 } from './blocksParts/itemsPart2';
import { ITEMS_PART_3 } from './blocksParts/itemsPart3';
import { ITEMS_PART_4 } from './blocksParts/itemsPart4';
import { ITEMS_PART_5 } from './blocksParts/itemsPart5';
import { ITEMS_PART_6 } from './blocksParts/itemsPart6';

export const ITEMS: Record<BlockId, ItemDef> = {
  ...ITEMS_PART_1,
  ...ITEMS_PART_2,
  ...ITEMS_PART_3,
  ...ITEMS_PART_4,
  ...ITEMS_PART_5,
  ...ITEMS_PART_6,
} as Record<BlockId, ItemDef>;

export const CREATIVE_CATALOG: BlockId[] = [
  BlockId.Grass,
  BlockId.Dirt,
  BlockId.Farmland,
  BlockId.Stone,
  BlockId.Cobblestone,
  BlockId.OakLog,
  BlockId.OakPlanks,
  BlockId.OakSlab,
  BlockId.OakStairs,
  BlockId.OakFence,
  BlockId.CobbleSlab,
  BlockId.CobbleStairs,
  BlockId.Ladder,
  BlockId.OakLeaves,
  BlockId.BirchLog,
  BlockId.BirchLeaves,
  BlockId.SpruceLog,
  BlockId.SpruceLeaves,
  BlockId.HayBale,
  BlockId.MossyCobble,
  BlockId.Sand,
  BlockId.Sandstone,
  BlockId.Gravel,
  BlockId.Bricks,
  BlockId.Netherrack,
  BlockId.SoulSand,
  BlockId.NetherBricks,
  BlockId.QuartzOre,
  BlockId.EndStone,
  BlockId.PurpurBlock,
  BlockId.EmeraldBlock,
  BlockId.IronBlock,
  BlockId.GoldBlock,
  BlockId.DiamondBlock,
  BlockId.ChiseledSandstone,
  BlockId.MossBlock,
  BlockId.GlowVines,
  BlockId.Cobweb,
  BlockId.Glass,
  BlockId.Bookshelf,
  BlockId.CraftingTable,
  BlockId.Furnace,
  BlockId.Anvil,
  BlockId.Beacon,
  BlockId.Campfire,
  BlockId.Jukebox,
  BlockId.Rail,
  BlockId.PoweredRail,
  BlockId.PressurePlate,
  BlockId.RedstoneDust,
  BlockId.RedstoneTorch,
  BlockId.StoneButton,
  BlockId.Piston,
  BlockId.StickyPiston,
  BlockId.EnchantingTable,
  BlockId.Chest,
  BlockId.DoorClosed,
  BlockId.LeverOff,
  BlockId.RedstoneLampOff,
  BlockId.Bed,
  BlockId.Torch,
  BlockId.Lantern,
  BlockId.Glowstone,
  BlockId.TNT,
  BlockId.Obsidian,
  BlockId.EndPortalFrame,
  BlockId.DragonEgg,
  BlockId.Snow,
  BlockId.Ice,
  BlockId.Cactus,
  BlockId.WoolWhite,
  BlockId.WoolRed,
  BlockId.WoolBlue,
  BlockId.CoalOre,
  BlockId.IronOre,
  BlockId.GoldOre,
  BlockId.RedstoneOre,
  BlockId.DiamondOre,
  BlockId.EmeraldOre,
  BlockId.FlowerRed,
  BlockId.FlowerYellow,
  BlockId.TallGrass,
  BlockId.DiamondPickaxe,
  BlockId.DiamondAxe,
  BlockId.DiamondShovel,
  BlockId.DiamondSword,
  BlockId.IronPickaxe,
  BlockId.IronAxe,
  BlockId.IronShovel,
  BlockId.IronHoe,
  BlockId.FlintAndSteel,
  BlockId.Spyglass,
  BlockId.Minecart,
  BlockId.Saddle,
  BlockId.Boat,
  BlockId.EnderPearl,
  BlockId.EyeOfEnder,
  BlockId.FireworkRocket,
  BlockId.Shield,
  BlockId.Bow,
  BlockId.Arrow,
  BlockId.FishingRod,
  BlockId.BucketEmpty,
  BlockId.WaterBucket,
  BlockId.LavaBucket,
  BlockId.Elytra,
  BlockId.LeatherHelmet,
  BlockId.LeatherChestplate,
  BlockId.LeatherLeggings,
  BlockId.LeatherBoots,
  BlockId.IronHelmet,
  BlockId.IronChestplate,
  BlockId.IronLeggings,
  BlockId.IronBoots,
  BlockId.GoldHelmet,
  BlockId.GoldChestplate,
  BlockId.GoldLeggings,
  BlockId.GoldBoots,
  BlockId.DiamondHelmet,
  BlockId.DiamondChestplate,
  BlockId.DiamondLeggings,
  BlockId.DiamondBoots,
  BlockId.GoldenApple,
  BlockId.PotionHealing,
  BlockId.PotionSwiftness,
  BlockId.PotionRegen,
  BlockId.PotionFireRes,
  BlockId.Emerald,
  BlockId.Quartz,
  BlockId.BlazeRod,
  BlockId.NetherStar,
  BlockId.DiscCat,
  BlockId.DiscStal,
  BlockId.DiscPigstep,
  BlockId.WheatSeeds,
  BlockId.Wheat,
  BlockId.Bread,
  BlockId.Apple,
  BlockId.RawFish,
  BlockId.CookedFish,
  BlockId.RawChicken,
  BlockId.CookedChicken,
  BlockId.RawPorkchop,
  BlockId.CookedPorkchop,
  BlockId.RawBeef,
  BlockId.CookedBeef,
  BlockId.Leather,
  BlockId.Feather,
  BlockId.SpiderString,
  BlockId.Bone,
  BlockId.Gunpowder,
  BlockId.Slimeball,
  BlockId.RottenFlesh,
  // Expansions 1-5 catalog entries
  BlockId.Deepslate,
  BlockId.AmethystBlock,
  BlockId.AmethystCluster,
  BlockId.AmethystShard,
  BlockId.SculkBlock,
  BlockId.SculkSensor,
  BlockId.SculkEchoShard,
  BlockId.GlowBerries,
  BlockId.Prismarine,
  BlockId.SeaLantern,
  BlockId.CoralRed,
  BlockId.CoralBlue,
  BlockId.Kelp,
  BlockId.Conduit,
  BlockId.HeartOfTheSea,
  BlockId.Trident,
  BlockId.AncientDebris,
  BlockId.Blackstone,
  BlockId.GildedBlackstone,
  BlockId.SmithingTable,
  BlockId.NetheriteBlock,
  BlockId.NetheriteScrap,
  BlockId.NetheriteIngot,
  BlockId.NetheritePickaxe,
  BlockId.NetheriteSword,
  BlockId.NetheriteAxe,
  BlockId.NetheriteShovel,
  BlockId.NetheriteHelmet,
  BlockId.NetheriteChestplate,
  BlockId.NetheriteLeggings,
  BlockId.NetheriteBoots,
  BlockId.RedstoneRepeater,
  BlockId.RedstoneObserver,
  BlockId.Hopper,
  BlockId.Dispenser,
  BlockId.NoteBlock,
  BlockId.SlimeBlock,
  BlockId.Crossbow,
  BlockId.TotemOfUndying,
  BlockId.OminousBanner,
  // v4.1 Dungeons, Alchemy & Wither
  BlockId.BrewingStand,
  BlockId.DungeonAltar,
  BlockId.WitherSkeletonSkull,
  BlockId.BlazePowder,
  BlockId.WaterBottle,
  BlockId.PotionNightVision,
  BlockId.PotionJumpBoost,
  BlockId.PotionStrength,
  BlockId.SplashPotionHarming,
  BlockId.SplashPotionHealing,
];

// ── Precomputed Flat Typed-Array Block Property LUTs (Zero object-lookup overhead in hot loops) ──
export const BFLAG_IS_BLOCK = 1 << 0;
export const BFLAG_SOLID = 1 << 1;
export const BFLAG_OPAQUE = 1 << 2;
export const BFLAG_TRANSPARENT = 1 << 3;
export const BFLAG_CUTOUT = 1 << 4;
export const BFLAG_LIQUID = 1 << 5;
export const BFLAG_CROSS = 1 << 6;
export const BFLAG_TORCH = 1 << 7;
export const BFLAG_GRAVITY = 1 << 8;
export const BFLAG_CUSTOM_SHAPE = 1 << 9;
export const BFLAG_FULL_OPAQUE_CUBE = 1 << 10;
export const BFLAG_FOLIAGE = 1 << 11;
export const BFLAG_MINIMAP_SKIP = 1 << 12;

export const BLOCK_LUT_SIZE = 256;
export const BLOCK_SOLID_LUT = new Uint8Array(BLOCK_LUT_SIZE);
export const BLOCK_OPAQUE_LUT = new Uint8Array(BLOCK_LUT_SIZE);
export const BLOCK_EMISSION_LUT = new Uint8Array(BLOCK_LUT_SIZE);
export const BLOCK_FLAGS_LUT = new Uint16Array(BLOCK_LUT_SIZE);
export const BLOCK_TILE_TOP_LUT = new Int16Array(BLOCK_LUT_SIZE).fill(-1);
export const BLOCK_TILE_BOTTOM_LUT = new Int16Array(BLOCK_LUT_SIZE).fill(-1);
export const BLOCK_TILE_SIDE_LUT = new Int16Array(BLOCK_LUT_SIZE).fill(-1);
export const BLOCK_TILE_FRONT_LUT = new Int16Array(BLOCK_LUT_SIZE).fill(-1);
export const BLOCK_MINIMAP_ABGR_LUT = new Uint32Array(BLOCK_LUT_SIZE);
export const BLOCK_MINIMAP_HEX_LUT: string[] = new Array(BLOCK_LUT_SIZE).fill('#1d2733');

const DEFAULT_MINIMAP_ABGR = packHexToAbgr32('#1d2733');
BLOCK_MINIMAP_ABGR_LUT.fill(DEFAULT_MINIMAP_ABGR);

// Populate all typed-array LUTs once at module startup
for (let id = 0; id < BLOCK_LUT_SIZE; id++) {
  const def = ITEMS[id as BlockId];
  if (!def) continue;

  let flags = 0;
  if (def.isBlock) flags |= BFLAG_IS_BLOCK;
  if (def.solid) {
    flags |= BFLAG_SOLID;
    BLOCK_SOLID_LUT[id] = 1;
  }
  if (def.transparent) flags |= BFLAG_TRANSPARENT;
  if (def.isBlock && !def.transparent) {
    flags |= BFLAG_OPAQUE;
    BLOCK_OPAQUE_LUT[id] = 1;
  }
  if (def.cutout) flags |= BFLAG_CUTOUT;
  if (def.liquid) flags |= BFLAG_LIQUID;
  if (def.cross) flags |= BFLAG_CROSS;
  if (def.torch) flags |= BFLAG_TORCH;
  if (def.gravity) flags |= BFLAG_GRAVITY;
  if (def.shape && def.shape !== 'cube') flags |= BFLAG_CUSTOM_SHAPE;

  if (
    def.isBlock &&
    def.faces &&
    !def.transparent &&
    !def.cross &&
    !def.torch &&
    !def.shape &&
    !def.liquid
  ) {
    flags |= BFLAG_FULL_OPAQUE_CUBE;
  }

  if (
    id === BlockId.Grass ||
    id === BlockId.OakLeaves ||
    id === BlockId.BirchLeaves ||
    id === BlockId.SpruceLeaves ||
    id === BlockId.TallGrass ||
    id === BlockId.MossBlock ||
    id === BlockId.GlowVines ||
    id === BlockId.GlowBerries ||
    id === BlockId.Kelp ||
    id === BlockId.CoralRed ||
    id === BlockId.CoralBlue
  ) {
    flags |= BFLAG_FOLIAGE;
  }

  if (
    id === BlockId.Air ||
    id === BlockId.TallGrass ||
    id === BlockId.FlowerRed ||
    id === BlockId.FlowerYellow
  ) {
    flags |= BFLAG_MINIMAP_SKIP;
  }

  BLOCK_FLAGS_LUT[id] = flags;
  BLOCK_EMISSION_LUT[id] = def.lightLevel ? Math.min(15, Math.max(0, def.lightLevel)) : 0;

  if (def.faces) {
    BLOCK_TILE_TOP_LUT[id] = def.faces.top;
    BLOCK_TILE_BOTTOM_LUT[id] = def.faces.bottom;
    BLOCK_TILE_SIDE_LUT[id] = def.faces.side;
    BLOCK_TILE_FRONT_LUT[id] = def.faces.front ?? def.faces.side;
  }

  const mapHex = id === BlockId.Chest ? '#f5c542' : def.particleColor || '#1d2733';
  BLOCK_MINIMAP_HEX_LUT[id] = mapHex;
  BLOCK_MINIMAP_ABGR_LUT[id] = packHexToAbgr32(mapHex);
}

export function getItemDef(id: BlockId): ItemDef {
  return ITEMS[id] ?? ITEMS[BlockId.Air];
}

export function isBlockSolid(id: BlockId): boolean {
  return BLOCK_SOLID_LUT[id & 255] === 1;
}

export function isBlockOpaque(id: BlockId): boolean {
  return BLOCK_OPAQUE_LUT[id & 255] === 1;
}

export function isGravityBlock(id: BlockId): boolean {
  return (BLOCK_FLAGS_LUT[id & 255] & BFLAG_GRAVITY) !== 0;
}

/**
 * Settles a vertical column of gravity blocks (Sand / Gravel) starting at (x, startY, z) upward.
 * Returns the list of moved blocks so the engine can emit dust particles and sounds.
 */
export function settleGravityColumn(
  x: number,
  startY: number,
  z: number,
  getBlock: (x: number, y: number, z: number) => BlockId,
  setBlock: (x: number, y: number, z: number, id: BlockId) => boolean,
  maxHeight = 62,
): Array<{ id: BlockId; fromY: number; toY: number }> {
  const moved: Array<{ id: BlockId; fromY: number; toY: number }> = [];
  for (let y = Math.max(2, startY); y < maxHeight; y++) {
    const id = getBlock(x, y, z);
    if (!isGravityBlock(id)) {
      if (y > startY) break;
      continue;
    }
    let destY = y;
    while (destY > 1) {
      const below = getBlock(x, destY - 1, z);
      if (below === BlockId.Air || below === BlockId.Water || below === BlockId.TallGrass) {
        destY--;
      } else {
        break;
      }
    }
    if (destY < y) {
      setBlock(x, y, z, BlockId.Air);
      setBlock(x, destY, z, id);
      moved.push({ id, fromY: y, toY: destY });
    }
  }
  return moved;
}

export function computeAttackDamage(
  heldItemId: BlockId | null,
  isFallingCrit: boolean,
  sharpnessBonus = 0,
): { damage: number; critical: boolean } {
  const base = ((heldItemId !== null ? getItemDef(heldItemId).attackDamage : undefined) ?? 2) + sharpnessBonus;
  if (isFallingCrit) {
    return { damage: Math.round(base * 1.5), critical: true };
  }
  return { damage: base, critical: false };
}

export function getCardinalDirection(yaw: number): 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW' {
  // Camera looks along (-sin(yaw), 0, -cos(yaw)); yaw=0 faces North (-Z)
  const fx = -Math.sin(yaw);
  const fz = -Math.cos(yaw);
  // Compass bearing: 0 = North (-Z), 90 = East (+X), 180 = South (+Z), 270 = West (-X)
  const deg = ((Math.atan2(fx, -fz) * 180) / Math.PI + 360) % 360;
  const dirs: Array<'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW'> = [
    'N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW',
  ];
  return dirs[Math.round(deg / 45) % 8];
}

export function toggleDoorBlock(id: BlockId): BlockId | null {
  if (id === BlockId.DoorClosed) return BlockId.DoorOpen;
  if (id === BlockId.DoorOpen) return BlockId.DoorClosed;
  return null;
}

export function generateChestLoot(x: number, y: number, z: number): Array<{ id: BlockId; count: number }> {
  const hash = Math.abs(Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791));
  const pool: Array<{ id: BlockId; count: number }> = [
    { id: BlockId.IronIngot, count: 3 + (hash % 4) },
    { id: BlockId.CookedPorkchop, count: 2 + (hash % 3) },
    { id: BlockId.Torch, count: 8 },
    { id: BlockId.Arrow, count: 10 },
    { id: BlockId.WheatSeeds, count: 6 },
    { id: BlockId.Emerald, count: 2 + (hash % 4) },
  ];
  // Ruined Nether Portal landmark chest (chunk 0, -2) always gives portal ignition supplies!
  if (x >= 0 && x < 16 && z >= -32 && z < -16) {
    pool.push({ id: BlockId.FlintAndSteel, count: 1 });
    pool.push({ id: BlockId.Obsidian, count: 4 });
    pool.push({ id: BlockId.GoldenApple, count: 1 });
    pool.push({ id: BlockId.EnderPearl, count: 2 });
    pool.push({ id: BlockId.DiscPigstep, count: 1 });
    return pool;
  }
  // Starter Cabin chest (chunk -1, -1) grants starter Explorer Spyglass + Disc + Saddle + Redstone kit!
  if (x >= -16 && x < 0 && z >= -16 && z < 0) {
    pool.push({ id: BlockId.Spyglass, count: 1 });
    pool.push({ id: BlockId.Saddle, count: 1 });
    pool.push({ id: BlockId.DiscCat, count: 1 });
    pool.push({ id: BlockId.RawBeef, count: 4 });
    pool.push({ id: BlockId.RedstoneDust, count: 12 });
    pool.push({ id: BlockId.Piston, count: 2 });
    pool.push({ id: BlockId.WaterBucket, count: 1 });
  }
  // Ancient City Deep Dark chest (x <= -20 && y <= 14)
  if (x <= -20 && y <= 14) {
    pool.push({ id: BlockId.SculkEchoShard, count: 3 + (hash % 3) });
    pool.push({ id: BlockId.AmethystShard, count: 6 });
    pool.push({ id: BlockId.Diamond, count: 3 + (hash % 3) });
    pool.push({ id: BlockId.GoldenApple, count: 2 });
    pool.push({ id: BlockId.SculkSensor, count: 2 });
    pool.push({ id: BlockId.DiscPigstep, count: 1 });
    return pool;
  }
  // Sunken Shipwreck & Ocean Monument treasure chest (y <= 18 && z >= 20)
  if (y <= 18 && z >= 20 && x >= 10) {
    pool.push({ id: BlockId.HeartOfTheSea, count: 1 });
    pool.push({ id: BlockId.Prismarine, count: 16 });
    pool.push({ id: BlockId.SeaLantern, count: 4 });
    pool.push({ id: BlockId.Trident, count: 1 });
    pool.push({ id: BlockId.Emerald, count: 5 });
    return pool;
  }
  // Pillager Outpost watchtower chest (x >= 30 && z <= -22)
  if (x >= 30 && z <= -22) {
    pool.push({ id: BlockId.Crossbow, count: 1 });
    pool.push({ id: BlockId.Arrow, count: 24 });
    pool.push({ id: BlockId.OminousBanner, count: 1 });
    pool.push({ id: BlockId.TotemOfUndying, count: 1 });
    pool.push({ id: BlockId.Emerald, count: 6 });
    return pool;
  }
  // Desert Pyramid & Mineshaft underground treasure chests (y <= 18 or chunk 2,2)
  if (y <= 18 || (x >= 32 && x < 48 && z >= 32 && z < 48)) {
    const discs: BlockId[] = [BlockId.DiscCat, BlockId.DiscStal, BlockId.DiscPigstep];
    pool.push({ id: BlockId.Diamond, count: 2 + (hash % 3) });
    pool.push({ id: BlockId.GoldIngot, count: 4 + (hash % 5) });
    pool.push({ id: BlockId.NetheriteScrap, count: 1 + (hash % 2) });
    pool.push({ id: BlockId.Saddle, count: 1 });
    pool.push({ id: discs[hash % discs.length], count: 1 });
    pool.push({ id: BlockId.Minecart, count: 1 });
    pool.push({ id: BlockId.PoweredRail, count: 8 });
    pool.push({ id: BlockId.GoldenApple, count: 1 });
    return pool;
  }
  if (hash % 2 === 0) {
    pool.push({ id: BlockId.Bow, count: 1 });
    pool.push({ id: BlockId.FlintAndSteel, count: 1 });
    pool.push({ id: BlockId.Saddle, count: 1 });
  } else {
    pool.push({ id: BlockId.Diamond, count: 1 + (hash % 2) });
    pool.push({ id: BlockId.EnderPearl, count: 2 });
    pool.push({ id: BlockId.DiscStal, count: 1 });
  }
  if (hash % 3 === 0) {
    pool.push({ id: BlockId.GoldIngot, count: 3 });
    pool.push({ id: BlockId.GoldenApple, count: 1 });
  } else {
    pool.push({ id: BlockId.BucketEmpty, count: 1 });
  }
  const armorDrops: BlockId[] = [
    BlockId.IronHelmet,
    BlockId.IronLeggings,
    BlockId.IronBoots,
    BlockId.GoldChestplate,
  ];
  pool.push({ id: armorDrops[hash % armorDrops.length], count: 1 });
  return pool;
}

export function getMiningDuration(
  blockId: BlockId,
  heldItemId: BlockId | null,
  creative: boolean,
  efficiencyMultiplier = 1,
): number {
  if (creative) return 0.01;
  const block = getItemDef(blockId);
  if (block.hardness < 0) return Infinity;
  if (block.hardness === 0) return 0.05;
  let speed = 1.0;
  if (heldItemId !== null) {
    const tool = getItemDef(heldItemId);
    if (tool.toolKind && tool.toolKind === block.preferredTool && tool.toolSpeed) {
      speed = tool.toolSpeed * Math.max(1, efficiencyMultiplier);
    } else if (tool.toolKind === 'sword' && block.cutout) {
      speed = 2.0 * Math.max(1, efficiencyMultiplier);
    }
  }
  return Math.max(0.06, block.hardness / speed);
}
