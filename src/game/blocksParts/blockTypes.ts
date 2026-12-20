import { packHexToAbgr32 } from '../perfOptimizer';

export enum BlockId {
  Air = 0,
  Grass = 1,
  Dirt = 2,
  Stone = 3,
  Cobblestone = 4,
  OakLog = 5,
  OakLeaves = 6,
  OakPlanks = 7,
  Sand = 8,
  Water = 9,
  Bedrock = 10,
  CoalOre = 11,
  IronOre = 12,
  GoldOre = 13,
  DiamondOre = 14,
  Glass = 15,
  Bricks = 16,
  CraftingTable = 17,
  Furnace = 18,
  Snow = 19,
  Ice = 20,
  BirchLog = 21,
  BirchLeaves = 22,
  Cactus = 23,
  TallGrass = 24,
  FlowerRed = 25,
  FlowerYellow = 26,
  Bookshelf = 27,
  TNT = 28,
  Glowstone = 29,
  Obsidian = 30,
  Sandstone = 31,
  Torch = 32,
  Gravel = 33,
  WoolWhite = 34,
  WoolRed = 35,
  WoolBlue = 36,
  Bed = 37,
  Chest = 38,
  DoorClosed = 39,
  DoorOpen = 40,
  // Farming, liquids, custom shapes & redstone/magic blocks (IDs 41..56)
  Farmland = 41,
  WheatStage0 = 42,
  WheatStage1 = 43,
  WheatStage2 = 44,
  Lava = 45,
  OakSlab = 46,
  CobbleSlab = 47,
  OakStairs = 48,
  CobbleStairs = 49,
  OakFence = 50,
  Ladder = 51,
  RedstoneLampOff = 52,
  RedstoneLampOn = 53,
  EnchantingTable = 54,
  LeverOff = 55,
  LeverOn = 56,
  // Nether, Taiga, Swamp & Village blocks (IDs 57..68)
  Netherrack = 57,
  SoulSand = 58,
  NetherBricks = 59,
  QuartzOre = 60,
  NetherPortal = 61,
  EmeraldOre = 62,
  SpruceLog = 63,
  SpruceLeaves = 64,
  Lantern = 65,
  HayBale = 66,
  MossyCobble = 67,
  EmeraldBlock = 68,
  // Packs 3, 5, 6: Beacon, Campfire, Anvil, Rails, Jukebox & Dungeons (IDs 69..82)
  IronBlock = 69,
  GoldBlock = 70,
  DiamondBlock = 71,
  Beacon = 72,
  Campfire = 73,
  Anvil = 74,
  Rail = 75,
  PoweredRail = 76,
  Jukebox = 77,
  Cobweb = 78,
  MossBlock = 79,
  GlowVines = 80,
  ChiseledSandstone = 81,
  PressurePlate = 82,
  // Pack 4: Redstone Engineering & Pistons (IDs 83..91)
  RedstoneOre = 83,
  RedstoneDust = 84,
  StoneButton = 85,
  StoneButtonPressed = 86,
  PressurePlatePressed = 87,
  Piston = 88,
  StickyPiston = 89,
  PistonHead = 90,
  RedstoneTorch = 91,
  // Pack 2: The End Dimension, Ender Dragon & Elytra (IDs 92..97)
  EndStone = 92,
  EndPortalFrame = 93,
  EndPortalFrameEye = 94,
  EndPortal = 95,
  DragonEgg = 96,
  PurpurBlock = 97,
  // Non-block items (IDs >= 100)
  Stick = 100,
  Coal = 101,
  IronIngot = 102,
  GoldIngot = 103,
  Diamond = 104,
  Apple = 105,
  RawPorkchop = 106,
  CookedPorkchop = 107,
  Arrow = 108,
  WoodPickaxe = 110,
  StonePickaxe = 111,
  IronPickaxe = 112,
  DiamondPickaxe = 113,
  WoodAxe = 114,
  StoneAxe = 115,
  WoodShovel = 116,
  StoneShovel = 117,
  WoodSword = 118,
  StoneSword = 119,
  IronSword = 120,
  DiamondSword = 121,
  Bow = 122,
  // Armor items (IDs 130..145)
  LeatherHelmet = 130,
  LeatherChestplate = 131,
  LeatherLeggings = 132,
  LeatherBoots = 133,
  IronHelmet = 134,
  IronChestplate = 135,
  IronLeggings = 136,
  IronBoots = 137,
  GoldHelmet = 138,
  GoldChestplate = 139,
  GoldLeggings = 140,
  GoldBoots = 141,
  DiamondHelmet = 142,
  DiamondChestplate = 143,
  DiamondLeggings = 144,
  DiamondBoots = 145,
  // Mob loot items (IDs 150..155)
  Leather = 150,
  RawBeef = 151,
  RottenFlesh = 152,
  Bone = 153,
  Gunpowder = 154,
  CookedBeef = 155,
  // Extended tools, farming, fishing, buckets & potions (IDs 160..185)
  WoodHoe = 160,
  StoneHoe = 161,
  IronHoe = 162,
  IronAxe = 163,
  IronShovel = 164,
  DiamondAxe = 165,
  DiamondShovel = 166,
  Shield = 167,
  FishingRod = 168,
  WheatSeeds = 169,
  Wheat = 170,
  Bread = 171,
  RawFish = 172,
  CookedFish = 173,
  RawChicken = 174,
  CookedChicken = 175,
  Feather = 176,
  SpiderString = 177,
  BucketEmpty = 178,
  WaterBucket = 179,
  LavaBucket = 180,
  PotionHealing = 181,
  PotionSwiftness = 182,
  PotionRegen = 183,
  PotionFireRes = 184,
  // Endgame, Nether, Trading & Vehicle items (IDs 185..192)
  Emerald = 185,
  Quartz = 186,
  FlintAndSteel = 187,
  EnderPearl = 188,
  GoldenApple = 189,
  BlazeRod = 190,
  Boat = 191,
  NetherStar = 192,
  // Packs 5 & 6: Minecart, Spyglass, Saddle & Music Discs (IDs 193..198)
  Minecart = 193,
  Spyglass = 194,
  Saddle = 195,
  DiscCat = 196,
  DiscStal = 197,
  DiscPigstep = 198,
  Slimeball = 199,
  // Pack 2: End & Flight Items (IDs 200..202)
  EyeOfEnder = 200,
  Elytra = 201,
  FireworkRocket = 202,
  // Expansions 1-5: Deep Caves, Aquatic, Netherite, Advanced Redstone & Raids (IDs 203..242)
  Deepslate = 203,
  AmethystBlock = 204,
  AmethystCluster = 205,
  SculkBlock = 206,
  SculkSensor = 207,
  GlowBerries = 208,
  Prismarine = 209,
  SeaLantern = 210,
  CoralRed = 211,
  CoralBlue = 212,
  Kelp = 213,
  Conduit = 214,
  AncientDebris = 215,
  Blackstone = 216,
  GildedBlackstone = 217,
  SmithingTable = 218,
  NetheriteBlock = 219,
  RedstoneRepeater = 220,
  RedstoneObserver = 221,
  Hopper = 222,
  Dispenser = 223,
  NoteBlock = 224,
  SlimeBlock = 225,
  AmethystShard = 226,
  Trident = 227,
  HeartOfTheSea = 228,
  NetheriteScrap = 229,
  NetheriteIngot = 230,
  NetheritePickaxe = 231,
  NetheriteSword = 232,
  NetheriteAxe = 233,
  NetheriteShovel = 234,
  NetheriteHelmet = 235,
  NetheriteChestplate = 236,
  NetheriteLeggings = 237,
  NetheriteBoots = 238,
  Crossbow = 239,
  TotemOfUndying = 240,
  OminousBanner = 241,
  SculkEchoShard = 242,
  // v4.1 Dungeons, Alchemy & Wither Update (IDs 243..252)
  BrewingStand = 243,
  WitherSkeletonSkull = 244,
  BlazePowder = 245,
  WaterBottle = 246,
  PotionNightVision = 247,
  PotionJumpBoost = 248,
  PotionStrength = 249,
  SplashPotionHarming = 250,
  SplashPotionHealing = 251,
  DungeonAltar = 252,
}

export type ToolKind = 'none' | 'pickaxe' | 'axe' | 'shovel' | 'sword' | 'hoe';
export type ItemCategory = 'building' | 'nature' | 'ores' | 'functional' | 'tools' | 'armor' | 'materials';
export type BlockShape =
  | 'cube'
  | 'slab'
  | 'stairs'
  | 'fence'
  | 'ladder'
  | 'lever'
  | 'enchant'
  | 'lantern'
  | 'portal'
  | 'beacon'
  | 'campfire'
  | 'anvil'
  | 'rail'
  | 'plate'
  | 'dust'
  | 'button'
  | 'piston'
  | 'piston_head'
  | 'end_portal_frame'
  | 'end_portal'
  | 'dragon_egg'
  | 'sculk_sensor'
  | 'repeater'
  | 'hopper'
  | 'conduit';
export type PotionEffectKind =
  | 'healing'
  | 'swiftness'
  | 'regeneration'
  | 'fire_resistance'
  | 'night_vision'
  | 'jump_boost'
  | 'strength'
  | 'splash_harming'
  | 'splash_healing';

export type SoundMaterial = 'grass' | 'stone' | 'wood' | 'sand' | 'glass' | 'leaves' | 'water' | 'snow';

export interface BlockFaceTiles {
  top: number;
  bottom: number;
  side: number;
  front?: number;
}

export interface ItemDef {
  id: BlockId;
  name: string;
  isBlock: boolean;
  solid: boolean;
  transparent: boolean;
  cutout?: boolean;
  liquid?: boolean;
  cross?: boolean;
  torch?: boolean;
  gravity?: boolean;
  shape?: BlockShape;
  hardness: number; // seconds to break by hand; -1 = unbreakable
  preferredTool: ToolKind;
  dropId?: BlockId;
  dropCount?: number;
  stackSize: number;
  toolKind?: ToolKind;
  toolSpeed?: number;
  attackDamage?: number;
  maxDurability?: number;
  foodRestore?: number;
  potionEffect?: PotionEffectKind;
  lightLevel?: number;
  category: ItemCategory;
  sound: SoundMaterial;
  faces?: BlockFaceTiles;
  particleColor: string;
}

// Tile indices inside our 8x8 procedural texture atlas (64 tiles, 16x16px each)
export const TILE = {
  GRASS_TOP: 0,
  GRASS_SIDE: 1,
  DIRT: 2,
  STONE: 3,
  COBBLESTONE: 4,
  OAK_LOG_SIDE: 5,
  OAK_LOG_TOP: 6,
  OAK_LEAVES: 7,
  OAK_PLANKS: 8,
  SAND: 9,
  WATER: 10,
  BEDROCK: 11,
  COAL_ORE: 12,
  IRON_ORE: 13,
  GOLD_ORE: 14,
  DIAMOND_ORE: 15,
  GLASS: 16,
  BRICKS: 17,
  CRAFTING_TOP: 18,
  CRAFTING_SIDE: 19,
  FURNACE_FRONT: 20,
  FURNACE_SIDE: 21,
  FURNACE_TOP: 22,
  SNOW: 23,
  SNOW_SIDE: 24,
  ICE: 25,
  BIRCH_LOG_SIDE: 26,
  BIRCH_LOG_TOP: 27,
  BIRCH_LEAVES: 28,
  CACTUS_SIDE: 29,
  CACTUS_TOP: 30,
  TALL_GRASS: 31,
  FLOWER_RED: 32,
  FLOWER_YELLOW: 33,
  BOOKSHELF_SIDE: 34,
  TNT_SIDE: 35,
  TNT_TOP: 36,
  GLOWSTONE: 37,
  OBSIDIAN: 38,
  SANDSTONE_SIDE: 39,
  SANDSTONE_TOP: 40,
  TORCH: 41,
  GRAVEL: 42,
  WOOL_WHITE: 43,
  WOOL_RED: 44,
  WOOL_BLUE: 45,
  BED_TOP: 46,
  BED_SIDE: 47,
  CHEST_TOP: 48,
  CHEST_SIDE: 49,
  CHEST_FRONT: 50,
  DOOR_CLOSED: 51,
  DOOR_OPEN: 52,
  FARMLAND: 53,
  WHEAT_0: 54,
  WHEAT_1: 55,
  WHEAT_2: 56,
  LAVA: 57,
  LADDER: 58,
  REDSTONE_LAMP_OFF: 59,
  REDSTONE_LAMP_ON: 60,
  ENCHANT_TOP: 61,
  ENCHANT_SIDE: 62,
  LEVER: 63,
  NETHERRACK: 64,
  SOUL_SAND: 65,
  NETHER_BRICKS: 66,
  QUARTZ_ORE: 67,
  NETHER_PORTAL: 68,
  EMERALD_ORE: 69,
  SPRUCE_LOG_SIDE: 70,
  SPRUCE_LOG_TOP: 71,
  SPRUCE_LEAVES: 72,
  LANTERN: 73,
  HAY_SIDE: 74,
  HAY_TOP: 75,
  MOSSY_COBBLE: 76,
  EMERALD_BLOCK: 77,
  IRON_BLOCK: 78,
  GOLD_BLOCK: 79,
  DIAMOND_BLOCK: 80,
  BEACON: 81,
  CAMPFIRE: 82,
  ANVIL: 83,
  RAIL: 84,
  POWERED_RAIL: 85,
  JUKEBOX_TOP: 86,
  JUKEBOX_SIDE: 87,
  COBWEB: 88,
  MOSS_BLOCK: 89,
  GLOW_VINES: 90,
  CHISELED_SANDSTONE: 91,
  PRESSURE_PLATE: 92,
  BEACON_CORE: 93,
  CAMPFIRE_LOG: 94,
  CAMPFIRE_FIRE: 95,
  REDSTONE_ORE: 96,
  REDSTONE_DUST: 97,
  REDSTONE_DUST_ON: 98,
  REDSTONE_TORCH: 99,
  PISTON_TOP: 100,
  PISTON_TOP_STICKY: 101,
  PISTON_SIDE: 102,
  PISTON_BOTTOM: 103,
  STONE_BUTTON: 104,
  END_STONE: 105,
  END_PORTAL_FRAME_TOP: 106,
  END_PORTAL_FRAME_SIDE: 107,
  END_PORTAL_EYE: 108,
  END_PORTAL: 109,
  DRAGON_EGG: 110,
  PURPUR: 111,
  DEEPSLATE: 112,
  AMETHYST_BLOCK: 113,
  AMETHYST_CLUSTER: 114,
  SCULK_BLOCK: 115,
  SCULK_SENSOR: 116,
  GLOW_BERRIES: 117,
  PRISMARINE: 118,
  SEA_LANTERN: 119,
  CORAL_RED: 120,
  CORAL_BLUE: 121,
  KELP: 122,
  CONDUIT: 123,
  ANCIENT_DEBRIS_SIDE: 124,
  ANCIENT_DEBRIS_TOP: 125,
  BLACKSTONE: 126,
  GILDED_BLACKSTONE: 127,
  SMITHING_TOP: 128,
  SMITHING_SIDE: 129,
  NETHERITE_BLOCK: 130,
  REPEATER_OFF: 131,
  REPEATER_ON: 132,
  OBSERVER_FRONT: 133,
  OBSERVER_SIDE: 134,
  HOPPER_TOP: 135,
  HOPPER_SIDE: 136,
  DISPENSER_FRONT: 137,
  NOTE_BLOCK: 138,
  SLIME_BLOCK: 139,
} as const;

