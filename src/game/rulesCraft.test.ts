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


test('VoxelWorld generates deterministic terrain, safe open spawn, and persists block modifications', () => {
  const world = new VoxelWorld('BLOCKCRAFT-42');
  const spawn = world.findSafeSpawn();

  const bx = Math.floor(spawn.x);
  const by = Math.floor(spawn.y);
  const bz = Math.floor(spawn.z);

  // Standing on solid block with 2 air/non-solid blocks above
  assert.equal(isBlockSolid(world.getBlockOrGenerate(bx, by - 1, bz)), true);
  assert.equal(isBlockSolid(world.getBlockOrGenerate(bx, by, bz)), false);
  assert.equal(isBlockSolid(world.getBlockOrGenerate(bx, by + 1, bz)), false);

  // Place and retrieve a block + export/import persistence
  world.setBlock(bx + 2, by, bz, BlockId.Bricks);
  assert.equal(world.getBlock(bx + 2, by, bz), BlockId.Bricks);

  const mods = world.exportModifications();
  assert.equal(mods.length, 1);

  const restored = new VoxelWorld('BLOCKCRAFT-42');
  restored.importModifications(mods);
  assert.equal(restored.getBlockOrGenerate(bx + 2, by, bz), BlockId.Bricks);
});

test('particle system emits face-directed mining chips, 3x3x3 break debris, dust puffs, and resolves floor bounces', () => {
  // Deterministic RNG so particle math is repeatable
  let seed = 1337;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const pool = new ParticlePool(120, 64, rng);

  // 1. Face-directed mining hit emits chips + dust outside the struck +X face using the side tile
  pool.emitMiningHit(4, 10, 4, 1, 0, 0, BlockId.Grass, 0.4);
  const hitDebris = pool.debris.filter((p) => p.active);
  const hitDust = pool.dust.filter((d) => d.active);
  assert.ok(hitDebris.length >= 4, 'Mining hit should spawn textured debris chips');
  assert.ok(hitDust.length >= 2, 'Mining hit should spawn soft dust puffs');
  assert.ok(
    hitDebris.every((p) => p.x >= 4.95 && p.tileIndex === pickFaceTile(BlockId.Grass, 0)),
    'Mining chips should spawn on the struck +X face with the matching side tile',
  );
  assert.ok(computeDustColorHex('#5d9e3c').startsWith('#'));

  // 2. Full block break emits 3x3x3 (27) stratified debris chunks + 9 dust clouds
  pool.clear();
  pool.emitBlockBreak(0, 12, 0, BlockId.Grass);
  const breakDebris = pool.debris.filter((p) => p.active);
  const breakDust = pool.dust.filter((d) => d.active);
  assert.equal(breakDebris.length, 27);
  assert.equal(breakDust.length, 9);
  assert.ok(breakDebris.some((p) => p.tileIndex === pickFaceTile(BlockId.Grass, 1)), 'Upper chips use Grass top tile');
  assert.ok(breakDebris.some((p) => p.tileIndex === pickFaceTile(BlockId.Grass, -1)), 'Lower chips use Dirt bottom tile');

  // 3. Stepping physics bounces falling debris off solid floor (y <= 10) and eventually expires all particles
  const solidFloor = (_x: number, y: number, _z: number) => y <= 10;
  let bouncedOrGrounded = false;
  for (let i = 0; i < 45; i++) {
    pool.step(0.02, solidFloor);
    if (pool.debris.some((p) => p.active && (p.onGround || p.y >= 11.0))) {
      bouncedOrGrounded = true;
    }
  }
  assert.equal(bouncedOrGrounded, true, 'Debris should collide/bounce on solid floor without falling through');

  // Advance past max lifetime -> all slots return to inactive pool
  for (let i = 0; i < 80; i++) {
    pool.step(0.03, solidFloor);
  }
  const finalCounts = pool.step(0.02, solidFloor);
  assert.equal(finalCounts.activeDebris, 0);
  assert.equal(finalCounts.activeDust, 0);
});

test('Faithful-32+ texture atlas spec computes non-overlapping padded UVs and calibrated PBR roughness & metalness', () => {
  assert.equal(ATLAS_GRID, 16);
  assert.equal(TILE_PX, 32);
  assert.equal(ATLAS_PX, 512);

  // Every defined tile (140 tiles inside 16x16=256 atlas) has valid strictly positive inset UV bounds inside [0, 1]
  const tileIndices = Object.values(TILE);
  assert.equal(tileIndices.length, 140);
  for (const idx of tileIndices) {
    const uv = computeTileUVRect(idx);
    assert.ok(uv.u0 > 0 && uv.u0 < uv.u1 && uv.u1 < 1, `Tile ${idx} U bounds invalid`);
    assert.ok(uv.v0 > 0 && uv.v0 < uv.v1 && uv.v1 < 1, `Tile ${idx} V bounds invalid`);
  }

  // Adjacent tiles (0 and 1 horizontally, 0 and 16 vertically) never overlap across seams
  const t0 = computeTileUVRect(0);
  const t1 = computeTileUVRect(1);
  const t16 = computeTileUVRect(16);
  assert.ok(t0.u1 < t1.u0, 'Horizontally adjacent tiles must have half-texel seam separation');
  assert.ok(t16.v1 < t0.v0, 'Vertically adjacent tiles must have half-texel seam separation');

  // Calibrated PBR roughness ordering: glossy liquids/glass/obsidian < ores < wood/stone < matte wool/snow
  assert.ok(getTileBaseRoughness(TILE.WATER) < getTileBaseRoughness(TILE.ICE));
  assert.ok(getTileBaseRoughness(TILE.ICE) < getTileBaseRoughness(TILE.OBSIDIAN));
  assert.ok(getTileBaseRoughness(TILE.OBSIDIAN) < getTileBaseRoughness(TILE.DIAMOND_ORE));
  assert.ok(getTileBaseRoughness(TILE.DIAMOND_ORE) < getTileBaseRoughness(TILE.OAK_PLANKS));
  assert.ok(getTileBaseRoughness(TILE.OAK_PLANKS) < getTileBaseRoughness(TILE.STONE));
  assert.ok(getTileBaseRoughness(TILE.STONE) < getTileBaseRoughness(TILE.WOOL_WHITE));

  // Calibrated PBR metalness: metals/gems/lantern > matte dirt/grass
  assert.ok(getTileBaseMetalness(TILE.GOLD_ORE) > getTileBaseMetalness(TILE.DIRT));
  assert.ok(getTileBaseMetalness(TILE.EMERALD_BLOCK) > getTileBaseMetalness(TILE.GRASS_TOP));
  assert.ok(getTileBaseMetalness(TILE.LANTERN) > getTileBaseMetalness(TILE.STONE));
});

test('mob loot tables drop type-specific items and pickup animation solver arcs drops into tracked inventory slots', () => {
  // 1. Every mob type drops distinct authentic items
  assert.equal(isMobLootKind('creeper'), true);
  assert.equal(isMobLootKind('unknown_mob'), false);

  const lowRng = () => 0.05; // triggers guaranteed + rare rolls
  const highRng = () => 0.95; // triggers guaranteed max counts, skips rare drops

  const pigLoot = rollMobLoot('pig', highRng);
  assert.equal(pigLoot.length, 1);
  assert.equal(pigLoot[0].id, BlockId.RawPorkchop);
  assert.equal(pigLoot[0].count, 3);

  const cowLoot = rollMobLoot('cow', lowRng);
  assert.ok(cowLoot.some((d) => d.id === BlockId.RawBeef && d.count >= 1));
  assert.ok(cowLoot.some((d) => d.id === BlockId.Leather && d.count >= 1));

  const sheepLoot = rollMobLoot('sheep', lowRng);
  assert.ok(sheepLoot.some((d) => d.id === BlockId.WoolWhite && d.count >= 1));

  const zombieLootRare = rollMobLoot('zombie', lowRng);
  assert.ok(zombieLootRare.some((d) => d.id === BlockId.RottenFlesh));
  assert.ok(zombieLootRare.some((d) => d.id === BlockId.IronIngot));
  const zombieLootCommon = rollMobLoot('zombie', highRng);
  assert.ok(zombieLootCommon.some((d) => d.id === BlockId.RottenFlesh));
  assert.equal(zombieLootCommon.some((d) => d.id === BlockId.IronIngot), false);

  const skeletonLoot = rollMobLoot('skeleton', lowRng);
  assert.ok(skeletonLoot.some((d) => d.id === BlockId.Bone));
  assert.ok(skeletonLoot.some((d) => d.id === BlockId.Arrow));
  assert.ok(skeletonLoot.some((d) => d.id === BlockId.Bow));

  const creeperLoot = rollMobLoot('creeper', lowRng);
  assert.ok(creeperLoot.some((d) => d.id === BlockId.Gunpowder));
  assert.ok(creeperLoot.some((d) => d.id === BlockId.Coal));

  // 2. Parabolic 3D pickup arc lifts, shrinks, speeds spin, and arrives cleanly at player chest
  let arc = stepDropPickupAnimation(
    { startX: 2, startY: 10, startZ: 0, progress: 0 },
    0,
    10,
    0,
    PICKUP_ANIM_DURATION * 0.5,
  );
  assert.equal(arc.completed, false);
  assert.ok(arc.y > 10.4, 'Mid-flight pickup should lift in an upward parabolic arc');
  assert.ok(arc.scale < 0.85 && arc.scale > 0.22);
  assert.ok(arc.shadowScale < 0.5);

  arc = stepDropPickupAnimation(
    { startX: 2, startY: 10, startZ: 0, progress: arc.progress },
    0,
    10,
    0,
    PICKUP_ANIM_DURATION * 0.6,
  );
  assert.equal(arc.completed, true);
  assert.ok(Math.abs(arc.x - 0) < 1e-4 && Math.abs(arc.y - 10.92) < 1e-4);

  // 3. Detailed inventory pickup tracks exact affected slots & checks capacity
  const inv = createStarterInventory(false);
  assert.equal(canAcceptItemInInventory(inv, BlockId.Gunpowder), true);
  const resApple = addItemToInventoryDetailed(inv, BlockId.Apple, 2);
  assert.equal(resApple.added, 2);
  assert.deepEqual(resApple.affectedSlots, [8], 'Apples stack into existing hotbar slot 8');

  const resGunpowder = addItemToInventoryDetailed(inv, BlockId.Gunpowder, 3);
  assert.equal(resGunpowder.added, 3);
  assert.ok(resGunpowder.affectedSlots[0] >= 9, 'New mob loot lands in first empty backpack slot');

  // 4. Pickup feed coalesces rapid pickups of the same item & flags backpack destinations
  let feed = recordPickupFeedItem([], BlockId.Gunpowder, 2, [11], 1);
  assert.equal(feed.length, 1);
  assert.equal(feed[0].toBackpack, true);
  feed = recordPickupFeedItem(feed, BlockId.Gunpowder, 1, [11], 2);
  assert.equal(feed.length, 1, 'Consecutive pickups of same item coalesce cleanly');
  assert.equal(feed[0].count, 3);

  // 5. Mob loot integrates with crafting (Leather armor, Gunpowder TNT) and smelting (Steak)
  const leatherCapRecipe = findMatchingRecipe(
    [
      BlockId.Leather, BlockId.Leather, BlockId.Leather,
      BlockId.Leather, null, BlockId.Leather,
      null, null, null,
    ],
    3,
  );
  assert.equal(leatherCapRecipe?.output.id, BlockId.LeatherHelmet);

  const tntGunpowderRecipe = findMatchingRecipe(
    [
      BlockId.Gunpowder, BlockId.Sand, BlockId.Gunpowder,
      BlockId.Sand, BlockId.Gunpowder, BlockId.Sand,
      BlockId.Gunpowder, BlockId.Sand, BlockId.Gunpowder,
    ],
    3,
  );
  assert.equal(tntGunpowderRecipe?.output.id, BlockId.TNT);
  assert.ok(SMELT_RECIPES.some((r) => r.input === BlockId.RawBeef && r.output.id === BlockId.CookedBeef));
});

test('Pack 3: Beacon pyramid tiers & sky access, Anvil repair/merge/rename, Campfire cooking & dual-hand dynamic light', () => {
  // 1. Beacon pyramid tiers (0..4), sky access, radius, and effect unlocks
  assert.equal(isBeaconBaseBlock(BlockId.IronBlock), true);
  assert.equal(isBeaconBaseBlock(BlockId.GoldBlock), true);
  assert.equal(isBeaconBaseBlock(BlockId.DiamondBlock), true);
  assert.equal(isBeaconBaseBlock(BlockId.EmeraldBlock), true);
  assert.equal(isBeaconBaseBlock(BlockId.Stone), false);

  const bWorld = new VoxelWorld('beacon-test', 'overworld');
  const ch = bWorld.getChunk(0, 0);
  ch.blocks.fill(BlockId.Air);
  const bx = 8;
  const by = 20;
  const bz = 8;
  bWorld.setBlock(bx, by, bz, BlockId.Beacon);
  const getB = (x: number, y: number, z: number) => bWorld.getBlock(x, y, z);

  assert.equal(hasBeaconSkyAccess(getB, bx, by, bz), true);
  assert.equal(computeBeaconPyramidTier(getB, bx, by, bz), 0);

  // Place single iron block directly beneath -> Tier 1
  bWorld.setBlock(bx, by - 1, bz, BlockId.IronBlock);
  assert.equal(computeBeaconPyramidTier(getB, bx, by, bz), 1);
  assert.equal(getBeaconRadius(1), 26);
  assert.equal(isBeaconEffectUnlocked('speed', 1), true);
  assert.equal(isBeaconEffectUnlocked('jump_boost', 1), false);

  // Full 3x3 layer at y - 1 -> Tier 2
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      bWorld.setBlock(bx + dx, by - 1, bz + dz, BlockId.GoldBlock);
    }
  }
  assert.equal(computeBeaconPyramidTier(getB, bx, by, bz), 2);
  assert.equal(isBeaconEffectUnlocked('jump_boost', 2), true);
  assert.equal(isBeaconEffectUnlocked('regeneration', 2), false);

  // Full 5x5 layer at y - 2 -> Tier 3 (unlocks Regeneration)
  for (let dz = -2; dz <= 2; dz++) {
    for (let dx = -2; dx <= 2; dx++) {
      bWorld.setBlock(bx + dx, by - 2, bz + dz, BlockId.DiamondBlock);
    }
  }
  assert.equal(computeBeaconPyramidTier(getB, bx, by, bz), 3);
  assert.equal(isBeaconEffectUnlocked('regeneration', 3), true);

  // Glass above keeps sky access open; Stone above blocks sky access
  bWorld.setBlock(bx, by + 4, bz, BlockId.Glass);
  assert.equal(hasBeaconSkyAccess(getB, bx, by, bz), true);
  bWorld.setBlock(bx, by + 5, bz, BlockId.Stone);
  assert.equal(hasBeaconSkyAccess(getB, bx, by, bz), false);

  // 2. Anvil repair with material, identical-item enchant merge (I+I -> II, capped IV), and custom rename
  assert.equal(getRepairMaterial(BlockId.DiamondSword), BlockId.Diamond);
  assert.equal(getRepairMaterial(BlockId.IronPickaxe), BlockId.IronIngot);

  const wornSword = { id: BlockId.IronSword, count: 1, durability: 20 };
  const repairPrev = computeAnvilPreview(wornSword, { id: BlockId.IronIngot, count: 3 }, '');
  assert.equal(repairPrev.valid, true);
  assert.ok((repairPrev.result?.durability ?? 0) > 20);
  assert.ok(repairPrev.consumeSecondaryCount >= 1);

  const swordA = { id: BlockId.DiamondSword, count: 1, durability: 100, enchants: { sharpness: 2 } };
  const swordB = { id: BlockId.DiamondSword, count: 1, durability: 100, enchants: { sharpness: 2, unbreaking: 1 } };
  const mergePrev = computeAnvilPreview(swordA, swordB, 'Excalibur');
  assert.equal(mergePrev.valid, true);
  assert.equal(mergePrev.result?.enchants?.sharpness, 3);
  assert.equal(mergePrev.result?.enchants?.unbreaking, 1);
  assert.equal(mergePrev.result?.customName, 'Excalibur');
  assert.equal(getDisplayItemName(mergePrev.result), 'Excalibur');

  // Cap enchant upgrade at IV
  const maxA = { id: BlockId.DiamondPickaxe, count: 1, enchants: { efficiency: 4 } };
  const maxB = { id: BlockId.DiamondPickaxe, count: 1, enchants: { efficiency: 4 } };
  const capped = computeAnvilPreview(maxA, maxB, 'World Breaker');
  assert.equal(capped.valid, true);
  assert.equal(capped.result?.enchants?.efficiency, 4);

  // 3. Campfire cooking & dual-hand dynamic light strength
  assert.equal(getCampfireCookResult(BlockId.RawBeef), BlockId.CookedBeef);
  assert.equal(getCampfireCookResult(BlockId.RawFish), BlockId.CookedFish);
  assert.equal(getCampfireCookResult(BlockId.Stone), null);
  assert.ok(getDynamicHeldLightStrength(BlockId.Torch) > 0.7);
  assert.equal(getDynamicHeldLightStrength(BlockId.Lantern), 1.0);
  assert.equal(getDynamicHeldLightStrength(BlockId.Cobblestone), 0);

  // 4. Crafting recipes for Beacon, Campfire, Anvil, Rail, PoweredRail, Minecart, Spyglass, Jukebox
  const anvilRecipe = findMatchingRecipe(
    [
      BlockId.IronBlock, BlockId.IronBlock, BlockId.IronBlock,
      null, BlockId.IronIngot, null,
      BlockId.IronIngot, BlockId.IronIngot, BlockId.IronIngot,
    ],
    3,
  );
  assert.equal(anvilRecipe?.output.id, BlockId.Anvil);

  const beaconRecipe = findMatchingRecipe(
    [
      BlockId.Glass, BlockId.Glass, BlockId.Glass,
      BlockId.Glass, BlockId.NetherStar, BlockId.Glass,
      BlockId.Obsidian, BlockId.Obsidian, BlockId.Obsidian,
    ],
    3,
  );
  assert.equal(beaconRecipe?.output.id, BlockId.Beacon);
});

test('BSL Shaderpack mode calibrates bloom, dawn/sunset god rays, underwater caustics, and living biome atmosphere particles', () => {
  // 1. Disabled shaderpack cleanly zeroes bloom, god rays, and caustics
  const disabled = computeShaderPackParams({
    enabled: false,
    quality: 'high',
    dimension: 'overworld',
    daylight: 0.5,
    twilight: 0.9,
    weatherBlend: 0,
    underwater: false,
  });
  assert.equal(disabled.enabled, false);
  assert.equal(disabled.bloomStrength, 0);
  assert.equal(disabled.godRaysBaseStrength, 0);
  assert.equal(disabled.causticsIntensity, 0);

  // 2. Dawn/Sunset maximizes volumetric God Rays compared to noon & rain; Night boosts selective emissive bloom
  const sunset = computeShaderPackParams({
    enabled: true,
    quality: 'high',
    dimension: 'overworld',
    daylight: 0.42,
    twilight: 0.95,
    weatherBlend: 0,
    underwater: false,
  });
  const noon = computeShaderPackParams({
    enabled: true,
    quality: 'high',
    dimension: 'overworld',
    daylight: 1.0,
    twilight: 0.0,
    weatherBlend: 0,
    underwater: false,
  });
  const storm = computeShaderPackParams({
    enabled: true,
    quality: 'high',
    dimension: 'overworld',
    daylight: 0.42,
    twilight: 0.95,
    weatherBlend: 1.0,
    underwater: false,
  });
  const night = computeShaderPackParams({
    enabled: true,
    quality: 'high',
    dimension: 'overworld',
    daylight: 0.0,
    twilight: 0.0,
    weatherBlend: 0,
    underwater: false,
  });
  assert.ok(sunset.godRaysBaseStrength > noon.godRaysBaseStrength * 2, 'God rays peak strongly at dawn/sunset');
  assert.ok(sunset.godRaysBaseStrength > storm.godRaysBaseStrength * 3, 'Heavy weather dampens god rays');
  assert.ok(night.bloomStrength > noon.bloomStrength, 'Night boosts cozy selective lantern/lava/firefly bloom');
  assert.ok(sunset.sunDiskHdrScale > 2.5, 'Sun disk uses HDR luminance > 2.5 for selective bloom');
  assert.ok(sunset.godRaysColor[0] > sunset.godRaysColor[2], 'Sunset god rays glow warm golden-amber');

  // 3. Underwater boosts caustic projection & activates turquoise grading while suppressing sky god rays
  const underwater = computeShaderPackParams({
    enabled: true,
    quality: 'high',
    dimension: 'overworld',
    daylight: 0.9,
    twilight: 0,
    weatherBlend: 0,
    underwater: true,
  });
  assert.equal(underwater.godRaysBaseStrength, 0);
  assert.equal(underwater.underwaterGrade, 1.0);
  assert.ok(underwater.causticsIntensity > noon.causticsIntensity, 'Diving amplifies underwater caustic visibility');

  // 4. Nether & End suppress caustics & sky god rays while delivering rich emissive bloom
  const nether = computeShaderPackParams({
    enabled: true,
    quality: 'high',
    dimension: 'nether',
    daylight: 0.65,
    twilight: 0,
    weatherBlend: 0,
    underwater: false,
  });
  const theEnd = computeShaderPackParams({
    enabled: true,
    quality: 'high',
    dimension: 'end',
    daylight: 0.72,
    twilight: 0,
    weatherBlend: 0,
    underwater: false,
  });
  assert.equal(nether.causticsIntensity, 0);
  assert.equal(nether.godRaysBaseStrength, 0);
  assert.ok(nether.bloomStrength > 0.5 && nether.emissiveBoost >= 2.0);
  assert.equal(theEnd.causticsIntensity, 0);
  assert.ok(theEnd.bloomStrength > 0.5 && theEnd.emissiveBoost >= 2.0);

  // 5. Directional God Ray alignment responds to camera look vector relative to Sun
  const towardSun = computeGodRayAlignment({ x: 1, y: 0.2, z: 0 }, { x: 1, y: 0.2, z: 0 }, sunset.godRaysBaseStrength);
  const awayFromSun = computeGodRayAlignment({ x: -1, y: 0, z: 0 }, { x: 1, y: 0.2, z: 0 }, sunset.godRaysBaseStrength);
  assert.ok(towardSun.alignment > 0.95 && towardSun.strength > 0.65);
  assert.equal(awayFromSun.strength, 0);

  // 6. Living biome atmosphere selector picks exact particle mood per biome & dimension
  assert.equal(selectBiomeAtmosphere('overworld', 'Oak Forest', 0.1, 0, false), 'fireflies');
  assert.equal(selectBiomeAtmosphere('overworld', 'Swamp', 0.2, 0, false), 'fireflies');
  assert.equal(selectBiomeAtmosphere('overworld', 'Desert', 0.1, 0, false), 'none');
  assert.equal(selectBiomeAtmosphere('overworld', 'Plains', 0.85, 0, false), 'none');
  assert.equal(selectBiomeAtmosphere('overworld', 'Plains', 0.85, 0.85, false), 'none');
  assert.equal(selectBiomeAtmosphere('overworld', 'Plains', 0.85, 0, true), 'underwater_motes');
  assert.equal(selectBiomeAtmosphere('nether', 'Nether Wastes', 0.65, 0, false), 'nether_ash');
  assert.equal(selectBiomeAtmosphere('end', 'The End', 0.72, 0, false), 'end_spores');

  // 7. Particle simulation wraps around anchor, pulses fireflies, and lifts Nether embers upward
  let seed = 1337;
  const rng = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  const pool = createAtmosphereParticlePool(24, 10, 26, -5, rng);
  stepAtmosphereParticles(pool, 0.05, 10, 26, -5, 'fireflies', 0);
  assert.ok(pool.every((p) => p.g > 1.2 && p.alpha > 0), 'Fireflies emit warm HDR glow for bloom');

  const yBefore = pool.map((p) => p.y);
  stepAtmosphereParticles(pool, 0.05, 10, 26, -5, 'nether_ash', 0);
  const risingCount = pool.filter((p, idx) => p.vy > 0 && (p.y > yBefore[idx] || p.y < yBefore[idx] - 10)).length;
  assert.equal(risingCount, pool.length, 'All Nether ash and ember particles drift upward');
  assert.ok(pool.some((p) => p.r > 1.2), 'Nether embers carry HDR brightness for bloom');

  // Moving anchor far away cleanly wraps all particles into the new player volume
  stepAtmosphereParticles(pool, 0.05, 200, 40, -150, 'sun_motes', 0.8);
  for (const p of pool) {
    assert.ok(Math.abs(p.x - 200) <= 15.01, `Particle X wrapped around anchor: ${p.x}`);
    assert.ok(Math.abs(p.z - -150) <= 15.01, `Particle Z wrapped around anchor: ${p.z}`);
  }
});

test('Expansion 6: Complete Russian Localization, Slash Command Console & Waypoints Persistence', () => {
  // 1. Every numeric BlockId has an authentic Russian name in RU_ITEM_NAMES
  const missingRu: string[] = [];
  for (const [key, val] of Object.entries(BlockId)) {
    if (typeof val !== 'number') continue;
    if (!RU_ITEM_NAMES[val as BlockId]) {
      missingRu.push(`${key}(${val})`);
    }
  }
  assert.deepEqual(missingRu, [], `Missing Russian translations for BlockIds: ${missingRu.join(', ')}`);
  assert.equal(tItemName(BlockId.NetheriteSword), 'Незеритовый меч');
  assert.equal(tBiome('Oak Forest'), 'Дубовый лес');
  assert.equal(tDimension('nether'), 'Незер');
  assert.equal(tMob('warden'), 'Хранитель (Warden)');
  assert.equal(tEnchant('sharpness'), 'Острота');

  // 2. findItemIdByQuery matches English slug, Russian name, and numeric ID
  assert.equal(findItemIdByQuery('netherite_sword'), BlockId.NetheriteSword);
  assert.equal(findItemIdByQuery('трезубец'), BlockId.Trident);
  assert.equal(findItemIdByQuery(String(BlockId.TotemOfUndying)), BlockId.TotemOfUndying);

  // 3. Slash command parser handles all commands & error hints
  assert.equal(parseChatCommand('обычное сообщение'), null);
  assert.deepEqual(parseChatCommand('/help'), { type: 'help' });
  assert.deepEqual(parseChatCommand('/give netherite_sword 2'), {
    type: 'give',
    itemId: BlockId.NetheriteSword,
    count: 2,
  });
  assert.deepEqual(parseChatCommand('/tp 10 30 -5'), { type: 'tp', x: 10, y: 30, z: -5 });
  assert.deepEqual(parseChatCommand('/time закат'), { type: 'time', preset: 'sunset' });
  assert.deepEqual(parseChatCommand('/weather дождь'), { type: 'weather', weather: 'rain' });
  assert.deepEqual(parseChatCommand('/gm creative'), { type: 'gamemode', mode: 'creative' });
  assert.deepEqual(parseChatCommand('/raid'), { type: 'raid' });
  assert.deepEqual(parseChatCommand('/dim end'), { type: 'dim', dimension: 'end' });
  assert.deepEqual(parseChatCommand('/waypoint Мой Дом'), { type: 'waypoint', name: 'Мой Дом' });
  assert.equal(parseChatCommand('/unknowncmd')?.type, 'error');

  // 4. Landmarks & Waypoints storage roundtrip
  assert.ok(WORLD_LANDMARKS.length >= 8);
  const mem = new Map<string, string>();
  const mockStore = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => {
      mem.set(k, v);
    },
  };
  saveWaypoints(
    [{ id: 'wp1', name: 'База', x: 12, y: 24, z: -8, dimension: 'overworld', color: '#22c55e' }],
    mockStore,
  );
  const loaded = loadWaypoints(mockStore);
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].name, 'База');
});

