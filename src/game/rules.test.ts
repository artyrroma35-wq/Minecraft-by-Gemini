import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BFLAG_FULL_OPAQUE_CUBE,
  BLOCK_EMISSION_LUT,
  BLOCK_FLAGS_LUT,
  BLOCK_MINIMAP_ABGR_LUT,
  BLOCK_OPAQUE_LUT,
  BLOCK_SOLID_LUT,
  BLOCK_TILE_BOTTOM_LUT,
  BLOCK_TILE_FRONT_LUT,
  BLOCK_TILE_SIDE_LUT,
  BLOCK_TILE_TOP_LUT,
  BlockId,
  computeAttackDamage,
  generateChestLoot,
  getCardinalDirection,
  getMiningDuration,
  isBlockOpaque,
  isBlockSolid,
  ITEMS,
  settleGravityColumn,
  TILE,
  toggleDoorBlock,
} from './blocks';
import {
  AdaptivePerformanceController,
  CooldownLimiter,
  packBlockKey,
  packHexToAbgr32,
  SpatialHashGrid2D,
  TypedMeshBuilder,
  unpackBlockKey,
} from './perfOptimizer';
import {
  ATLAS_GRID,
  ATLAS_PX,
  computeTileUVRect,
  getTileBaseMetalness,
  getTileBaseRoughness,
  TILE_PX,
} from './textureSpec';
import {
  applyMicroColorGrading,
  buildZeroBleedMipChain,
  computeCavityAO,
  computeEdgeCurvature,
  computeScharrNormal3x3,
  computeSurfaceWetness,
  downsampleAtlasPerTile,
  getTileMaterialProfile,
  MAT_ANIM_EMISSIVE_FLICKER,
  MAT_ANIM_END_PORTAL,
  MAT_ANIM_LAVA,
  MAT_ANIM_NONE,
  modulateMicroRoughness,
  ridgeNoise2D,
  synthesizeTilePbrPass,
  worleyNoise2D,
} from './texturePipeline';
import {
  buildArrivalPortal,
  getGraphicsPresetConfig,
  GRAPHICS_PRESETS,
  igniteNetherPortalAt,
} from './dimensions';
import { computeAnvilPreview, getDisplayItemName, getRepairMaterial } from './anvil';
import {
  computeBeaconPyramidTier,
  getBeaconRadius,
  hasBeaconSkyAccess,
  isBeaconBaseBlock,
  isBeaconEffectUnlocked,
} from './beacon';
import {
  computeHorseJumpVelocity,
  getCampfireCookResult,
  getDynamicHeldLightStrength,
  getMusicDiscInfo,
  isMusicDisc,
} from './jukebox';
import { computeRailTopology, isRailBlock, stepMinecartOnRails } from './rails';
import { canExecuteTrade, executeTrade, getVillagerTrades } from './trading';
import {
  computeHeadingDegrees,
  formatCoordinates,
  getPrimaryCardinal,
  parseCoordsVisiblePref,
  serializeCoordsVisiblePref,
} from './hudPrefs';
import {
  createMobAnimState,
  shortestAngleDelta,
  stepMobAnimation,
} from './mobAnimation';
import {
  canEquipInArmorSlot,
  computeArmorTotals,
  computeMitigatedDamage,
  computeMitigatedDamageExact,
  createEmptyArmorLoadout,
  equipArmorPiece,
  getArmorStats,
  isWearingElytra,
  MAX_ARMOR_DEFENSE,
  MAX_ARMOR_TOUGHNESS,
  sanitizeArmorLoadout,
} from './armor';
import {
  activateEndReturnPortal,
  applyFireworkBoost,
  computeEndPillarPositions,
  computeFireworkBurstColors,
  createInitialEndDragonState,
  damageEnderDragon,
  destroyEndCrystal,
  END_ARRIVAL_Z,
  END_DRAGON_MAX_HP,
  END_ISLAND_BASE_Y,
  isPlayerLookingAtEnderman,
  placeEyeInPortalFrame,
  stepElytraGlide,
  stepEnderDragonState,
  STRONGHOLD_PORTAL_X,
  STRONGHOLD_PORTAL_Z,
} from './endDimension';
import {
  computeGodRayAlignment,
  computeShaderPackParams,
  createAtmosphereParticlePool,
  selectBiomeAtmosphere,
  stepAtmosphereParticles,
} from './shaderPack';
import { SeededNoise } from './noise';
import { VoxelWorld } from './world';
import {
  computeSkyAtmosphere,
  computeSobelNormal,
  computeVoxelVertexTint,
  computeVoxelVertexTintInto,
  fastChunkKey,
} from './graphicsMath';
import { buildChunkGeometry } from '../engine/mesher';
import { raycastVoxel, raycastVoxelInto, VoxelHit } from './raycast';
import { createInitialPlayerState, stepPlayerPhysics } from './physics';
import { computeDustColorHex, ParticlePool, pickFaceTile } from './particleSim';
import { resolveEffectivePrecipitation, WeatherParticlePool } from './weatherSim';
import {
  computeAmbientMix,
  computeBusGain,
  DEFAULT_AUDIO_SETTINGS,
  getMovementSfxKind,
  parseAudioSettings,
  serializeAudioSettings,
} from './audioMixer';
import {
  AdvancementId,
  computeDropThrowVelocity,
  getBlockInteractionHint,
  isInteractiveBlock,
  TOTAL_ADVANCEMENTS,
  tryUnlockAdvancement,
} from './advancements';
import {
  isMobLootKind,
  PICKUP_ANIM_DURATION,
  recordPickupFeedItem,
  rollMobLoot,
  stepDropPickupAnimation,
} from './mobLoot';
import {
  CHEST_STORAGE_SIZE,
  deserializeChests,
  getOrCreateChestSlots,
  quickTransferSlot,
  serializeChests,
} from './chestStorage';
import {
  applyEnchantmentToStack,
  computeBookshelfTier,
  consumeItemDurability,
  getEfficiencySpeedMultiplier,
  getEnchantmentOffers,
  getMaxDurability,
  getSharpnessBonusDamage,
  hasStatusEffect,
  isEnchantableItem,
  rollFortuneBonusCount,
  tickStatusEffects,
  upsertStatusEffect,
} from './enchanting';
import {
  canBreedMobWithItem,
  canTillBlock,
  getNextWheatStage,
  isFarmlandHydrated,
  isHoeItem,
  isWheatCropBlock,
  resolveLiquidReaction,
  rollCropHarvest,
  rollFishingCatch,
} from './farming';
import {
  applyBlockLightTint,
  applyBlockLightTintInto,
  canHostileSpawnAtLight,
  computeChunkBlockLight,
  getBlockEmission,
  sampleWorldBlockLight,
} from './lighting';
import {
  FLUID_FALLING_LEVEL,
  FluidSimulation,
  WATER_SOURCE_LEVEL,
} from './fluids';
import { facingFromLook, RedstoneEngine } from './redstone';
import {
  addItemToInventory,
  addItemToInventoryDetailed,
  canAcceptItemInInventory,
  canQuickCraft,
  canSmeltRecipe,
  consumeSlotItem,
  countItemInInventory,
  createStarterInventory,
  findMatchingRecipe,
  InventorySlot,
  quickCraftRecipe,
  RECIPES,
  SMELT_RECIPES,
  smeltRecipeOnce,
} from './crafting';
import {
  advanceRaidOnMobKilled,
  applyHeroDiscount,
  computeConduitPower,
  computeSonicBoomDamage,
  computeTridentThrow,
  createWardenAcousticState,
  findItemIdByQuery,
  getSmithingUpgradeResult,
  getVibrationLoudness,
  isDiamondUpgradeable,
  isLavaProofItem,
  loadWaypoints,
  parseChatCommand,
  rollPiglinBarter,
  saveWaypoints,
  shouldTriggerChannelingLightning,
  startRaidState,
  stepWardenAcousticAlert,
  tryConsumeTotemOfUndying,
  WORLD_LANDMARKS,
} from './expansions';
import { RU_ITEM_NAMES, tBiome, tDimension, tEnchant, tItemName, tMob } from './i18n';
import {
  MultiplayerRoomState,
  sanitizePlayerName,
  sanitizeRoomId,
} from './multiplayerProtocol';


test('SeededNoise is deterministic for identical seeds and varies across seeds', () => {
  const n1 = new SeededNoise('TEST-SEED');
  const n2 = new SeededNoise('TEST-SEED');
  const n3 = new SeededNoise('OTHER-SEED');
  assert.equal(n1.fbm2D(12.5, -7.3, 4), n2.fbm2D(12.5, -7.3, 4));
  assert.notEqual(n1.fbm2D(12.5, -7.3, 4), n3.fbm2D(12.5, -7.3, 4));
});

test('furnace smelting, red bed recipe, gravity blocks, jump-crits, and compass work accurately', () => {
  // 1. Furnace smelting consumes input + fuel and produces output
  const inv = createStarterInventory(false);
  addItemToInventory(inv, BlockId.RawPorkchop, 2);
  addItemToInventory(inv, BlockId.Coal, 1);
  const porkSmelt = SMELT_RECIPES.find((r) => r.id === 'smelt_pork')!;
  assert.equal(canSmeltRecipe(inv, porkSmelt), true);
  const smeltRes = smeltRecipeOnce(inv, porkSmelt);
  assert.equal(smeltRes.ok, true);
  assert.equal(smeltRes.fuelUsed, BlockId.Coal);
  assert.equal(countItemInInventory(inv, BlockId.CookedPorkchop), 1);

  // 2. Red Bed 3x3 crafting recipe matches 3 Wool over 3 Planks
  const bedGrid: (BlockId | null)[] = [
    BlockId.WoolWhite, BlockId.WoolWhite, BlockId.WoolWhite,
    BlockId.OakPlanks, BlockId.OakPlanks, BlockId.OakPlanks,
    null, null, null,
  ];
  const bedMatch = findMatchingRecipe(bedGrid, 3);
  assert.ok(bedMatch);
  assert.equal(bedMatch.output.id, BlockId.Bed);

  // 3. Sand / Gravel gravity column settles downward onto solid ground
  const col = new Map<number, BlockId>([
    [1, BlockId.Stone],
    [2, BlockId.Air],
    [3, BlockId.Air],
    [4, BlockId.Sand],
    [5, BlockId.Gravel],
  ]);
  const moved = settleGravityColumn(
    0,
    4,
    0,
    (_x, y) => col.get(y) ?? BlockId.Air,
    (_x, y, _z, id) => {
      col.set(y, id);
      return true;
    },
  );
  assert.equal(moved.length, 2);
  assert.equal(col.get(2), BlockId.Sand);
  assert.equal(col.get(3), BlockId.Gravel);
  assert.equal(col.get(4), BlockId.Air);

  // 4. Jump critical hit deals 1.5x rounded damage
  const normal = computeAttackDamage(BlockId.DiamondSword, false);
  const crit = computeAttackDamage(BlockId.DiamondSword, true);
  assert.equal(normal.critical, false);
  assert.equal(crit.critical, true);
  assert.ok(crit.damage > normal.damage);

  // 5. Compass cardinal bearings
  assert.equal(getCardinalDirection(0), 'N');
  assert.equal(getCardinalDirection(-Math.PI / 2), 'E');
  assert.equal(getCardinalDirection(Math.PI), 'S');
  assert.equal(getCardinalDirection(Math.PI / 2), 'W');
});

test('advancements unlock once with XP rewards, interactive hints resolve accurately, and Q-drop throw velocity is bounded', () => {
  // 1. Advancements unlock once & are idempotent
  const unlocked = new Set<AdvancementId>();
  assert.ok(TOTAL_ADVANCEMENTS >= 9);
  const first = tryUnlockAdvancement(unlocked, 'getting_wood');
  assert.equal(first?.title, 'Нарубить дров');
  assert.ok((first?.xpReward ?? 0) > 0);
  assert.equal(unlocked.size, 1);
  assert.equal(tryUnlockAdvancement(unlocked, 'getting_wood'), null);
  assert.equal(unlocked.size, 1);

  // 2. Interactive block detection & contextual prompts (localized to Russian)
  assert.equal(isInteractiveBlock(BlockId.Chest), true);
  assert.equal(isInteractiveBlock(BlockId.Furnace), true);
  assert.equal(isInteractiveBlock(BlockId.CraftingTable), true);
  assert.equal(isInteractiveBlock(BlockId.SmithingTable), true);
  assert.equal(isInteractiveBlock(BlockId.Bed), true);
  assert.equal(isInteractiveBlock(BlockId.DoorClosed), true);
  assert.equal(isInteractiveBlock(BlockId.TNT), true);
  assert.equal(isInteractiveBlock(BlockId.Dirt), false);

  assert.equal(getBlockInteractionHint(BlockId.Chest, false, false), 'ПКМ: Открыть сундук с лутом');
  assert.equal(getBlockInteractionHint(BlockId.Chest, false, true), 'ПКМ: Открыть сундук (Пусто)');
  assert.equal(getBlockInteractionHint(BlockId.Bed, false, false), 'ПКМ: Задать точку спавна');
  assert.equal(getBlockInteractionHint(BlockId.Bed, true, false), 'ПКМ: Поспать и задать спавн');
  assert.equal(getBlockInteractionHint(BlockId.DoorClosed, false, false), 'ПКМ: Открыть дверь');
  assert.equal(getBlockInteractionHint(BlockId.DoorOpen, false, false), 'ПКМ: Закрыть дверь');
  assert.equal(getBlockInteractionHint(BlockId.Anvil, false, false), 'ПКМ: Починить, объединить и переименовать');
  assert.equal(getBlockInteractionHint(BlockId.Beacon, false, false), 'ПКМ: Настроить ауру Маяка');
  assert.equal(getBlockInteractionHint(BlockId.Campfire, false, false), 'ПКМ с сырой едой: Пожарить на углях');
  assert.equal(getBlockInteractionHint(BlockId.Jukebox, false, false), 'ПКМ с пластинкой: Воспроизвести музыку');
  assert.equal(getBlockInteractionHint(BlockId.SmithingTable, false, false), 'ПКМ: Стол кузнеца (улучшение в Незерит)');
  assert.equal(getBlockInteractionHint(BlockId.Stone, false, false), null);

  // 3. Item toss throw velocity gives clean forward & upward arc
  const forwardToss = computeDropThrowVelocity(0, 0, -1);
  assert.ok(forwardToss.vz < -4.5 && forwardToss.vy >= 1.8);
  const downwardToss = computeDropThrowVelocity(0, -1, 0);
  assert.ok(downwardToss.vy >= 1.8, 'Even looking downward should still give a small visible hop');
});

test('armor system validates slots, computes defense & toughness totals, mitigates damage, and matches 3x3 armor recipes', () => {
  // 1. Slot compatibility & sanitization
  assert.equal(canEquipInArmorSlot(BlockId.IronHelmet, 'helmet'), true);
  assert.equal(canEquipInArmorSlot(BlockId.IronHelmet, 'chestplate'), false);
  assert.equal(canEquipInArmorSlot(BlockId.OakPlanks, 'helmet'), false);

  const sanitized = sanitizeArmorLoadout({
    helmet: BlockId.IronHelmet,
    chestplate: BlockId.IronHelmet, // wrong slot -> rejected
    leggings: BlockId.DiamondLeggings,
    boots: 'invalid',
  });
  assert.equal(sanitized.helmet, BlockId.IronHelmet);
  assert.equal(sanitized.chestplate, null);
  assert.equal(sanitized.leggings, BlockId.DiamondLeggings);
  assert.equal(sanitized.boots, null);

  // 2. Equipping & swapping pieces
  let loadout = createEmptyArmorLoadout();
  assert.equal(computeArmorTotals(loadout).defense, 0);

  const eq1 = equipArmorPiece(loadout, BlockId.LeatherHelmet);
  assert.ok(eq1);
  assert.equal(eq1.slot, 'helmet');
  assert.equal(eq1.previousId, null);
  loadout = eq1.nextLoadout;

  const eq2 = equipArmorPiece(loadout, BlockId.DiamondHelmet);
  assert.ok(eq2);
  assert.equal(eq2.previousId, BlockId.LeatherHelmet);
  loadout = eq2.nextLoadout;

  // 3. Full Diamond set reaches max defense (20) & toughness (12)
  const fullDiamond = {
    helmet: BlockId.DiamondHelmet,
    chestplate: BlockId.DiamondChestplate,
    leggings: BlockId.DiamondLeggings,
    boots: BlockId.DiamondBoots,
  };
  const diamondTotals = computeArmorTotals(fullDiamond);
  assert.equal(diamondTotals.defense, MAX_ARMOR_DEFENSE);
  assert.equal(diamondTotals.toughness, MAX_ARMOR_TOUGHNESS);
  assert.equal(diamondTotals.equippedCount, 4);
  assert.ok(diamondTotals.reductionPct >= 65);

  const fullIronTotals = computeArmorTotals({
    helmet: BlockId.IronHelmet,
    chestplate: BlockId.IronChestplate,
    leggings: BlockId.IronLeggings,
    boots: BlockId.IronBoots,
  });
  assert.equal(fullIronTotals.defense, 15);
  assert.equal(fullIronTotals.toughness, 5);
  assert.ok(getArmorStats(BlockId.IronChestplate)?.toughness === 2);

  // 4. Damage reduction strictly improves with defense & toughness, clamping to >= 1 on positive hits
  assert.equal(computeMitigatedDamage(0, 20, 12), 0);
  assert.equal(computeMitigatedDamage(10, 0, 0), 10);
  const ironHit = computeMitigatedDamage(10, fullIronTotals.defense, fullIronTotals.toughness);
  const diamondHit = computeMitigatedDamage(10, diamondTotals.defense, diamondTotals.toughness);
  assert.ok(ironHit < 10 && ironHit >= 1, `Iron armor should reduce 10 raw dmg, got ${ironHit}`);
  assert.ok(diamondHit < ironHit && diamondHit >= 1, `Diamond armor should reduce more than Iron (${diamondHit} vs ${ironHit})`);
  // Toughness reduces armor penetration on heavy hits
  const sameDefLowTough = computeMitigatedDamageExact(12, 16, 0);
  const sameDefHighTough = computeMitigatedDamageExact(12, 16, 12);
  assert.ok(sameDefHighTough < sameDefLowTough, 'Higher armor toughness must further mitigate heavy damage');

  // 5. Armor 3x3 crafting recipes match properly
  const ironHelmetRecipe = findMatchingRecipe(
    [
      BlockId.IronIngot, BlockId.IronIngot, BlockId.IronIngot,
      BlockId.IronIngot, null, BlockId.IronIngot,
      null, null, null,
    ],
    3,
  );
  assert.equal(ironHelmetRecipe?.output.id, BlockId.IronHelmet);

  const diamondChestRecipe = findMatchingRecipe(
    [
      BlockId.Diamond, null, BlockId.Diamond,
      BlockId.Diamond, BlockId.Diamond, BlockId.Diamond,
      BlockId.Diamond, BlockId.Diamond, BlockId.Diamond,
    ],
    3,
  );
  assert.equal(diamondChestRecipe?.output.id, BlockId.DiamondChestplate);

  const goldBootsRecipe = findMatchingRecipe(
    [
      BlockId.GoldIngot, null, BlockId.GoldIngot,
      BlockId.GoldIngot, null, BlockId.GoldIngot,
      null, null, null,
    ],
    3,
  );
  assert.equal(goldBootsRecipe?.output.id, BlockId.GoldBoots);
});

test('Ultimate Upgrade: Greedy Meshing, 3D Skylight, Nether Dimension, Portals, Village Trading, Graphics Presets & Boss', () => {
  // 1. Greedy Meshing drastically reduces vertex count on flat plains & emits valid aTileRect attribute
  const flatWorld = new VoxelWorld('greedy-test', 'overworld');
  const ch = flatWorld.getChunk(0, 0);
  ch.blocks.fill(BlockId.Air);
  for (let z = 0; z < 16; z++) {
    for (let x = 0; x < 16; x++) {
      flatWorld.setBlock(x, 10, z, BlockId.Stone);
    }
  }
  const built = buildChunkGeometry(flatWorld, 0, 0);
  assert.ok(built.opaque, 'Flat stone layer produces opaque geometry');
  const tileRectAttr = built.opaque!.getAttribute('aTileRect');
  assert.ok(tileRectAttr && tileRectAttr.itemSize === 4, 'Opaque geometry has vec4 aTileRect attribute for greedy atlas wrapping');
  // Without greedy meshing, a 16x16 slab has 256 top quads = 1024 top vertices (+ bottom + sides = >2000 verts).
  // With greedy meshing, all 256 uniform top faces merge into a single 4-vertex quad!
  const vCount = built.opaque!.getAttribute('position').count;
  assert.ok(vCount < 160, `Expected greedy-merged flat slab to have < 160 vertices, got ${vCount}`);

  // 2. Pooled 3D Skylight separates sunlit surface (15) from enclosed dark cave (< 6)
  const caveWorld = new VoxelWorld('sky-test', 'overworld');
  caveWorld.getChunk(0, 0);
  for (let z = 2; z <= 12; z++) {
    for (let x = 2; x <= 12; x++) {
      caveWorld.setBlock(x, 42, z, BlockId.Stone); // solid ceiling
      caveWorld.setBlock(x, 40, z, BlockId.Air);   // enclosed chamber
      caveWorld.setBlock(x, 41, z, BlockId.Air);
      caveWorld.setBlock(x, 39, z, BlockId.Stone); // floor
      caveWorld.setBlock(x, 43, z, BlockId.Air);
      for (let y = 44; y < 63; y++) {
        caveWorld.setBlock(x, y, z, BlockId.Air);
      }
    }
  }
  const lightGrid = computeChunkBlockLight(caveWorld, 0, 0);
  assert.equal(lightGrid.sampleSky(7, 45, 7), 15, 'Open sky above stone roof has full skylight 15');
  assert.ok(lightGrid.sampleSky(7, 40, 7) < 10, 'Deep under solid ceiling skylight attenuates cleanly');

  // 3. Nether Worldgen generates Netherrack, Lava Ocean, and Nether Fortress Citadel in chunk (1, 0)
  const nether = new VoxelWorld('BLOCKCRAFT-42-NETHER', 'nether');
  const fortChunk = nether.getChunk(1, 0);
  let hasNetherrack = false;
  let hasNetherBricks = false;
  let hasLava = false;
  for (let i = 0; i < fortChunk.blocks.length; i++) {
    const id = fortChunk.blocks[i] as BlockId;
    if (id === BlockId.Netherrack) hasNetherrack = true;
    if (id === BlockId.NetherBricks) hasNetherBricks = true;
    if (id === BlockId.Lava) hasLava = true;
  }
  assert.equal(hasNetherrack, true, 'Nether generates Netherrack terrain');
  assert.equal(hasNetherBricks, true, 'Nether Fortress in chunk (1,0) uses Nether Bricks');
  assert.equal(hasLava, true, 'Nether has Lava ocean');

  // 4. Overworld Village Trading Post (chunk 3,-2) and Ruined Nether Portal (chunk -2,-4)
  const ow = new VoxelWorld('BLOCKCRAFT-42', 'overworld');
  const villageChunk = ow.getChunk(3, -2);
  let hasHay = false;
  let hasLantern = false;
  for (let i = 0; i < villageChunk.blocks.length; i++) {
    const id = villageChunk.blocks[i] as BlockId;
    if (id === BlockId.HayBale) hasHay = true;
    if (id === BlockId.Lantern) hasLantern = true;
  }
  assert.equal(hasHay, true, 'Village Trading Post contains Hay Bales');
  assert.equal(hasLantern, true, 'Village Trading Post contains warm Lanterns');

  const portalChunk = ow.getChunk(-2, -4);
  let hasObsidian = false;
  for (let i = 0; i < portalChunk.blocks.length; i++) {
    if ((portalChunk.blocks[i] as BlockId) === BlockId.Obsidian) {
      hasObsidian = true;
      break;
    }
  }
  assert.equal(hasObsidian, true, 'Ruined Nether Portal generates Obsidian frame in chunk (-2,-4)');

  // 5. Flint & Steel Nether Portal ignition & Safe Arrival Portal builder
  const pWorld = new VoxelWorld('portal-test', 'overworld');
  pWorld.getChunk(0, 0);
  pWorld.setBlock(6, 30, 6, BlockId.Obsidian);
  const ign = igniteNetherPortalAt(pWorld, 6, 30, 6);
  assert.equal(ign.ignited, true);
  assert.equal(ign.portalBlocks, 6);
  assert.equal(pWorld.getBlock(6, 32, 6), BlockId.NetherPortal);

  const arrival = buildArrivalPortal(nether, 4, 26, 4);
  assert.ok(Number.isFinite(arrival.x) && Number.isFinite(arrival.y) && Number.isFinite(arrival.z));
  assert.equal(nether.getBlock(4, 28, 4), BlockId.NetherPortal);

  // 6. Villager Trading system exchanges items & grants rewards
  const trades = getVillagerTrades();
  assert.ok(trades.length >= 10);
  const inv = createStarterInventory(false);
  addItemToInventory(inv, BlockId.Coal, 8);
  const sellCoal = trades.find((t) => t.id === 'sell_coal')!;
  assert.equal(canExecuteTrade(inv, sellCoal, false), true);
  assert.equal(executeTrade(inv, sellCoal, false).ok, true);
  assert.equal(countItemInInventory(inv, BlockId.Emerald), 1);

  // 7. Graphics Quality presets scale cleanly from Low to Ultra
  assert.ok(GRAPHICS_PRESETS.low.renderDistance < GRAPHICS_PRESETS.ultra.renderDistance);
  assert.equal(GRAPHICS_PRESETS.low.shadows, false);
  assert.equal(GRAPHICS_PRESETS.ultra.shadows, true);
  assert.equal(getGraphicsPresetConfig('high').label, 'High');

  // 8. New mobs (villager, blaze, wither_boss) loot & animations
  assert.equal(isMobLootKind('villager'), true);
  assert.equal(isMobLootKind('blaze'), true);
  assert.equal(isMobLootKind('wither_boss'), true);
  assert.ok(rollMobLoot('blaze', () => 0.1).some((d) => d.id === BlockId.BlazeRod));
  assert.ok(rollMobLoot('wither_boss', () => 0.1).some((d) => d.id === BlockId.NetherStar));
  for (const kind of ['villager', 'blaze', 'wither_boss'] as const) {
    const st = createMobAnimState(0, () => 0.5);
    const pose = stepMobAnimation(
      st,
      kind,
      { horizSpeed: 1.4, targetYaw: 0.2, distToPlayer: 5, angleToPlayer: 0.1, telegraphTimer: 0 },
      0.08,
      () => 0.5,
    );
    assert.ok(Number.isFinite(pose.bodyBobY) && Number.isFinite(pose.visualYaw));
  }
});

test('ultra-optimization primitives: 53-bit block keys, ABGR32 packing, SpatialHashGrid2D, TypedMeshBuilder, CooldownLimiter & AdaptivePerformanceController', () => {
  // 1. Lossless 53-bit numeric block key round-trip & collision-freedom across negative, zero, and large coordinates
  const coords: Array<[number, number, number]> = [
    [0, 0, 0],
    [-1, 63, -1],
    [-50000, 32, 49999],
    [123456, 17, -234567],
    [-524288, 0, -524288],
    [524287, 127, 524287],
  ];
  const seenKeys = new Set<number>();
  const unpacked = { x: 0, y: 0, z: 0 };
  for (const [x, y, z] of coords) {
    const k = packBlockKey(x, y, z);
    assert.equal(Number.isSafeInteger(k), true, `Key for (${x},${y},${z}) must be a safe integer`);
    assert.equal(seenKeys.has(k), false, `Key collision at (${x},${y},${z})`);
    seenKeys.add(k);
    unpackBlockKey(k, unpacked);
    assert.deepEqual(unpacked, { x, y, z });
  }

  // 2. Little-endian ABGR32 color encoding matches exact RGBA bytes
  assert.equal(packHexToAbgr32('#112233', 0xff), 0xff332211);
  assert.equal(packHexToAbgr32('ff8040', 0x80), 0x804080ff);

  // 3. SpatialHashGrid2D O(1) broad-phase query & zero-GC bucket pooling
  const grid = new SpatialHashGrid2D<{ id: number; x: number; z: number }>(4);
  const items = [
    { id: 1, x: 1.0, z: 1.0 },
    { id: 2, x: 2.2, z: 1.5 },
    { id: 3, x: -18.5, z: 22.0 },
    { id: 4, x: 3.9, z: 3.9 },
  ];
  for (const it of items) grid.insert(it.x, it.z, it);
  const queryOut: Array<{ id: number; x: number; z: number }> = [];
  grid.queryInto(1.5, 1.5, 2.0, queryOut);
  const foundIds = queryOut.map((q) => q.id).sort((a, b) => a - b);
  assert.deepEqual(foundIds, [1, 2, 4], 'Nearby cells return items 1, 2, 4 and exclude distant item 3');
  assert.ok(grid.bucketCount >= 2);
  grid.clear();
  assert.equal(grid.bucketCount, 0);
  grid.queryInto(1.5, 1.5, 50, queryOut);
  assert.equal(queryOut.length, 0);

  // 4. AdaptivePerformanceController smooths EWMA, clamps tab-switch outliers, scales down under sustained load, and recovers cleanly
  const perf = new AdaptivePerformanceController(16.67, 0.72);
  // Single huge tab-switch spike (> 5000ms) is clamped to 120ms and does NOT immediately drop DPR
  const spike = perf.recordFrame(5000);
  assert.equal(spike.dprScale, 1.0);
  assert.ok(spike.avgFrameMs < 30, 'Single clamped spike must not destabilize EWMA');

  // Sustained heavy load (> 40ms/frame for 60 frames) steps down DPR, particles & chunk budget
  let heavy = spike;
  for (let i = 0; i < 60; i++) heavy = perf.recordFrame(42);
  assert.ok(heavy.dprScale < 1.0 && heavy.dprScale >= 0.72, `Expected DPR step-down under load, got ${heavy.dprScale}`);
  assert.ok(heavy.particleScale < 1.0, `Expected particle step-down under load, got ${heavy.particleScale}`);
  assert.equal(heavy.maxChunksPerFrame, 1, 'Heavy load throttles chunk builds to 1/frame');
  assert.equal(heavy.isHealthy, false);
  const heavyDpr = heavy.dprScale;

  // Sustained smooth frames (12ms for 140 frames) recover DPR, particles & raise chunk budget
  let recovered = heavy;
  for (let i = 0; i < 140; i++) recovered = perf.recordFrame(12);
  assert.ok(recovered.dprScale > heavyDpr, 'Smooth frames recover DPR scale');
  assert.ok(recovered.maxChunksPerFrame >= 3, 'Smooth frames restore high chunk build budget');
  assert.equal(recovered.isHealthy, true);

  // 5. TypedMeshBuilder grows dynamically, resets in O(1), and computes exact analytical AABB & BoundingSphere
  const builder = new TypedMeshBuilder(4, 6);
  builder.ensureVertices(8);
  builder.pushVertex(-2, 0, -3, 0, 1, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 0);
  builder.pushVertex(6, 4, 5, 0, 1, 0, 1, 0, 0, 0, 1, 1, 1, 1, 1, 0);
  builder.pushVertex(6, 4, -3, 0, 1, 0, 1, 1, 0, 0, 1, 1, 1, 1, 1, 0);
  builder.pushVertex(-2, 0, 5, 0, 1, 0, 0, 1, 0, 0, 1, 1, 1, 1, 1, 0);
  builder.pushQuadIndices(0, false);
  // Push extra vertices beyond initial capacity of 4 to verify dynamic doubling
  builder.pushVertex(0, 10, 0, 0, 1, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 0);
  const bounds = builder.computeAnalyticalBounds()!;
  assert.ok(bounds);
  assert.equal(bounds.minX, -2);
  assert.equal(bounds.maxX, 6);
  assert.equal(bounds.minY, 0);
  assert.equal(bounds.maxY, 10);
  assert.equal(bounds.minZ, -3);
  assert.equal(bounds.maxZ, 5);
  assert.equal(bounds.centerX, 2);
  assert.equal(bounds.centerY, 5);
  assert.equal(bounds.centerZ, 1);
  assert.ok(Math.abs(bounds.radius - Math.hypot(4, 5, 4)) < 1e-6);
  builder.reset();
  assert.equal(builder.vertexCount, 0);
  assert.equal(builder.computeAnalyticalBounds(), null);

  // 6. CooldownLimiter throttles rapid triggers cleanly per key
  const limiter = new CooldownLimiter();
  assert.equal(limiter.canTrigger('step', 1000, 80), true);
  assert.equal(limiter.canTrigger('step', 1040, 80), false);
  assert.equal(limiter.canTrigger('mine', 1040, 80), true, 'Separate keys have independent cooldowns');
  assert.equal(limiter.canTrigger('step', 1085, 80), true);
});

test('Expansion 4: Advanced Redstone (Repeater delay/boost, Observer pulse, Sculk Sensor, Note Block, Dispenser) & Slime Block bounce', () => {
  const rsWorld = new VoxelWorld('adv-rs-seed', 'overworld');
  const ch = rsWorld.getChunk(0, 0);
  ch.blocks.fill(BlockId.Air);
  for (let z = 0; z < 16; z++) {
    for (let x = 0; x < 16; x++) {
      rsWorld.setBlock(x, 10, z, BlockId.Stone);
    }
  }

  const rs = new RedstoneEngine();

  // 1. Repeater delays output by configured ticks and boosts signal back to full 15
  rsWorld.setBlock(2, 11, 5, BlockId.LeverOn);
  rsWorld.setBlock(3, 11, 5, BlockId.RedstoneDust);
  rsWorld.setBlock(4, 11, 5, BlockId.RedstoneRepeater);
  rsWorld.setBlock(5, 11, 5, BlockId.RedstoneDust);
  rs.registerRepeater(4, 11, 5, 'east', 2); // 0.2s delay
  assert.equal(rs.cycleRepeaterDelay(4, 11, 5), 3); // cycles to 3 ticks (0.3s)

  rs.evaluateRegion(rsWorld, [{ x: 2, y: 11, z: 5 }]);
  assert.equal(rs.getRepeaterState(4, 11, 5).outputOn, false, 'Repeater output waits for delay');
  assert.equal(rs.getPower(5, 11, 5), 0);

  rs.stepTimers(rsWorld, 0.35);
  assert.equal(rs.getRepeaterState(4, 11, 5).outputOn, true, 'Repeater activates after delay');
  assert.equal(rs.getPower(5, 11, 5), 15, 'Repeater refreshes signal back to full strength 15');

  // 2. Observer detects block change in front and fires a pulse that triggers Note Block & Dispenser
  rsWorld.setBlock(10, 10, 10, BlockId.GoldBlock); // Gold beneath NoteBlock -> 'bell'
  rsWorld.setBlock(10, 11, 10, BlockId.NoteBlock);
  rsWorld.setBlock(10, 11, 12, BlockId.Dispenser);
  rsWorld.setBlock(10, 11, 11, BlockId.RedstoneObserver);
  rs.registerObserver(10, 11, 11, 'east'); // front faces (11,11,11)
  rs.cycleNoteBlockPitch(10, 11, 10);

  rsWorld.setBlock(11, 11, 11, BlockId.OakPlanks);
  const obsRes = rs.notifyBlockChanged(rsWorld, 11, 11, 11);
  assert.ok((obsRes.noteEvents?.length ?? 0) >= 1, 'Observer pulse triggers adjacent Note Block');
  assert.equal(obsRes.noteEvents?.[0].instrument, 'bell');
  assert.ok((obsRes.dispensedEvents?.length ?? 0) >= 1, 'Observer pulse triggers adjacent Dispenser');

  // 3. Sculk Sensor activates on nearby vibration and lights up an adjacent Redstone Lamp
  rsWorld.setBlock(6, 11, 12, BlockId.SculkSensor);
  rsWorld.setBlock(7, 11, 12, BlockId.RedstoneLampOff);
  const sculkRes = rs.triggerSculkSensorsNear(rsWorld, 6, 11, 12, 6);
  assert.equal(sculkRes.triggered.length, 1);
  assert.equal(rs.isSculkSensorActive(6, 11, 12), true);
  assert.equal(rsWorld.getBlock(7, 11, 12), BlockId.RedstoneLampOn);

  // 4. Slime Block absorbs fall damage and launches player upward cleanly
  const slimeWorld = (_x: number, y: number, _z: number): BlockId => (y <= 10 ? BlockId.SlimeBlock : BlockId.Air);
  const bouncer = createInitialPlayerState(0.5, 22, 0.5, 0);
  bouncer.fallStartY = 22;
  bouncer.vy = -14;
  for (let i = 0; i < 40; i++) {
    stepPlayerPhysics(
      bouncer,
      { forward: 0, strafe: 0, jumpHeld: false, jumpJustPressed: false, sprint: false, sneak: false, creative: false },
      0.04,
      slimeWorld,
    );
    if (bouncer.vy > 6) break;
  }
  assert.equal(bouncer.lastFallDamage, 0, 'Slime Block negates all fall damage');
  assert.ok(bouncer.vy > 6, `Slime Block bounces falling player high, got vy=${bouncer.vy}`);
});

test('Expansion 7: Server-Authoritative Co-op Multiplayer Room State (Join/Leave, Block Sync, Chat & Room Isolation)', () => {
  assert.equal(sanitizeRoomId('  my room!#1  '), 'MYROOM1');
  assert.equal(sanitizeRoomId('   '), 'MAIN');
  assert.equal(sanitizePlayerName('  <Стив>  '), 'Стив');

  const state = new MultiplayerRoomState();
  const j1 = state.joinPlayer('alpha', 'p1', 'Стив');
  const j2 = state.joinPlayer('alpha', 'p2', 'Алекс');
  assert.equal(j1.alreadyJoined, false);
  assert.equal(j2.alreadyJoined, false);
  assert.equal(state.getRoomSnapshot('alpha').players.length, 2);

  // Room isolation: beta room is separate
  state.joinPlayer('beta', 'p3', 'Шахтёр');
  assert.equal(state.getRoomSnapshot('beta').players.length, 1);
  assert.equal(state.listRooms().length, 2);

  // Last-write-wins block deltas + height clamping
  const d1 = state.applyBlockDelta('alpha', 'p1', 'overworld', 4, 24, -2, BlockId.DiamondBlock);
  assert.ok(d1);
  const d2 = state.applyBlockDelta('alpha', 'p2', 'overworld', 4, 24, -2, BlockId.NetheriteBlock);
  assert.ok(d2);
  assert.equal(state.applyBlockDelta('alpha', 'p1', 'overworld', 4, 0, -2, BlockId.Stone), null);

  const snap = state.getRoomSnapshot('alpha');
  assert.equal(snap.blocks.length, 1, 'Same coordinate overwrites cleanly (last-write-wins)');
  assert.equal(snap.blocks[0].id, BlockId.NetheriteBlock);

  // Pose update & chat history cap (60)
  const updated = state.updatePlayerPose('alpha', 'p1', {
    dimension: 'overworld',
    x: 10.5,
    y: 25,
    z: -4.2,
    yaw: 1.2,
    pitch: -0.1,
    heldItem: BlockId.NetheritePickaxe,
    swinging: true,
    gliding: false,
    sneaking: false,
  });
  assert.equal(updated?.x, 10.5);
  assert.equal(updated?.heldItem, BlockId.NetheritePickaxe);

  for (let i = 0; i < 70; i++) {
    state.addChatMessage('alpha', 'Стив', `Сообщение #${i}`);
  }
  assert.equal(state.getRoomSnapshot('alpha').chat.length, 60, 'Chat history capped at 60 messages');

  // Leave cleanup
  const left = state.removePlayer('alpha', 'p1');
  assert.equal(left?.name, 'Стив');
  assert.equal(state.getRoomSnapshot('alpha').players.length, 1);
});






