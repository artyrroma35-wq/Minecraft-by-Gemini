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


test('crafting matches 2x2 and 3x3 recipes and updates inventory stacks properly', () => {
  const planksRecipe = findMatchingRecipe([BlockId.OakLog, null, null, null], 2);
  assert.ok(planksRecipe);
  assert.equal(planksRecipe.output.id, BlockId.OakPlanks);
  assert.equal(planksRecipe.output.count, 4);

  const pickaxeGrid: (BlockId | null)[] = [
    BlockId.Cobblestone, BlockId.Cobblestone, BlockId.Cobblestone,
    null, BlockId.Stick, null,
    null, BlockId.Stick, null,
  ];
  const stonePick = findMatchingRecipe(pickaxeGrid, 3);
  assert.ok(stonePick);
  assert.equal(stonePick.output.id, BlockId.StonePickaxe);

  // Quick-craft planks from logs
  const inv = createStarterInventory(false);
  addItemToInventory(inv, BlockId.OakLog, 2);
  const recipe = RECIPES.find((r) => r.id === 'planks_from_oak')!;
  assert.equal(canQuickCraft(inv, recipe, false), true);
  assert.equal(quickCraftRecipe(inv, recipe, false), true);

  // Consume slot item
  const before = inv[4]?.count ?? 0;
  assert.equal(consumeSlotItem(inv, 4, 1), true);
  assert.equal((inv[4]?.count ?? 0), before - 1);

  // Tool speed beats bare hand on stone
  const handTime = getMiningDuration(BlockId.Stone, null, false);
  const pickTime = getMiningDuration(BlockId.Stone, BlockId.DiamondPickaxe, false);
  assert.ok(pickTime < handTime * 0.25);
});

test('weather system resolves rain/snow per state & biome, occludes under roofs, and emits ground splashes', () => {
  // 1. State + biome + underwater resolution
  assert.equal(resolveEffectivePrecipitation('clear', 'Plains', false), 'none');
  assert.equal(resolveEffectivePrecipitation('rain', 'Plains', false), 'rain');
  assert.equal(resolveEffectivePrecipitation('rain', 'Snowy Peaks', false), 'snow');
  assert.equal(resolveEffectivePrecipitation('rain', 'Desert', false), 'none');
  assert.equal(resolveEffectivePrecipitation('snow', 'Plains', false), 'snow');
  assert.equal(resolveEffectivePrecipitation('snow', 'Desert', false), 'snow');
  assert.equal(resolveEffectivePrecipitation('rain', 'Plains', true), 'none');
  assert.equal(resolveEffectivePrecipitation('snow', 'Snowy Peaks', true), 'none');

  // Deterministic RNG
  let seed = 4242;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const weather = new WeatherParticlePool(200, 64, rng);

  // 2. Clear weather produces zero visible particles
  const clearStep = weather.step(0.03, 'none', 0, 0, 26, 0, () => 25);
  assert.equal(clearStep.visibleParticles, 0);
  assert.equal(clearStep.activeSplashes, 0);

  // 3. Rain activates fast downward streaks and spawns ground splashes on solid surface y=25
  let sawSplashes = false;
  let rainVisible = 0;
  for (let i = 0; i < 40; i++) {
    const res = weather.step(0.03, 'rain', 1.0, 0, 26, 0, () => 25);
    rainVisible = res.visibleParticles;
    if (res.activeSplashes > 0) sawSplashes = true;
  }
  assert.ok(rainVisible > 50, `expected > 50 visible rain streaks, got ${rainVisible}`);
  assert.equal(sawSplashes, true, 'Rain hitting ground surface should emit splash droplets');
  const sampleRain = weather.particles.find((p) => p.visible)!;
  assert.ok(sampleRain.vy < -18, `expected fast downward rain vy < -18, got ${sampleRain.vy}`);

  // 4. Roof/cave shelter (high ceiling at y=60) occludes all precipitation beneath it
  const shelteredStep = weather.step(0.03, 'rain', 1.0, 0, 26, 0, () => 60);
  assert.equal(shelteredStep.visibleParticles, 0, 'Solid roof above weather volume should occlude all rain');

  // 5. Snow uses gentle falling velocities with lateral swirl and decays splashes cleanly
  let snowVisible = 0;
  for (let i = 0; i < 25; i++) {
    const res = weather.step(0.03, 'snow', 1.0, 0, 26, 0, () => 25);
    snowVisible = res.visibleParticles;
  }
  assert.ok(snowVisible > 50, `expected > 50 visible snow flakes, got ${snowVisible}`);
  const sampleSnow = weather.particles.find((p) => p.visible)!;
  assert.ok(sampleSnow.vy < -1.5 && sampleSnow.vy > -5.0, `expected gentle snow vy, got ${sampleSnow.vy}`);
  assert.ok(
    weather.particles.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z)),
    'All weather particle coordinates must remain finite',
  );
});

test('HUD coordinate formatter and pause-menu visibility preference helpers handle rounding, -0, and persistence', () => {
  assert.equal(formatCoordinates(12.4, 26.7, -8.6), 'X: 12  Y: 27  Z: -9');
  assert.equal(formatCoordinates(-0.1, 0, -0), 'X: 0  Y: 0  Z: 0');

  assert.equal(parseCoordsVisiblePref(serializeCoordsVisiblePref(true), false), true);
  assert.equal(parseCoordsVisiblePref(serializeCoordsVisiblePref(false), true), false);
  assert.equal(parseCoordsVisiblePref(null, true), true);
  assert.equal(parseCoordsVisiblePref('invalid', false), false);
});

test('mob animation solver drives diagonal walking trot, smooth idle damping, breathing, grazing, and shortest-arc turning', () => {
  // 1. Shortest-arc yaw delta wraps properly across +-PI
  assert.ok(Math.abs(shortestAngleDelta(Math.PI - 0.1, -Math.PI + 0.1) - 0.2) < 1e-6);
  assert.ok(Math.abs(shortestAngleDelta(-Math.PI + 0.1, Math.PI - 0.1) + 0.2) < 1e-6);

  // 2. Walking sheep produces diagonal quadruped trot (FL == BR == -FR == -BL) + positive vertical bounce
  const sheepState = createMobAnimState(0, () => 0.1);
  let walkPose = stepMobAnimation(
    sheepState,
    'sheep',
    { horizSpeed: 1.3, targetYaw: 0.5, distToPlayer: 12, angleToPlayer: 0, telegraphTimer: 0 },
    0.05,
    () => 0.5,
  );
  for (let i = 0; i < 12; i++) {
    walkPose = stepMobAnimation(
      sheepState,
      'sheep',
      { horizSpeed: 1.3, targetYaw: 0.5, distToPlayer: 12, angleToPlayer: 0, telegraphTimer: 0 },
      0.04,
      () => 0.5,
    );
  }
  assert.ok(Math.abs(walkPose.legAngles[0] - walkPose.legAngles[3]) < 1e-6, 'Front-left and back-right trot together');
  assert.ok(Math.abs(walkPose.legAngles[0] + walkPose.legAngles[1]) < 1e-6, 'Left and right legs oppose each other');
  assert.ok(walkPose.bodyBobY > 0.005, 'Walking produces lively vertical bounce');
  assert.ok(walkPose.visualYaw > 0.2 && walkPose.visualYaw <= 0.501, 'Body yaw turns smoothly toward target');

  // 3. Stopping transitions smoothly to idle: legs damp near zero, breathing stays active, grazing dips head
  let idlePose = walkPose;
  for (let i = 0; i < 60; i++) {
    idlePose = stepMobAnimation(
      sheepState,
      'sheep',
      { horizSpeed: 0, targetYaw: 0.5, distToPlayer: 12, angleToPlayer: 0, telegraphTimer: 0 },
      0.05,
      () => 0.1, // < 0.36 triggers grazing dip when glanceTimer expires
    );
  }
  assert.ok(Math.abs(idlePose.legAngles[0]) < 0.02, 'Idle legs smoothly damp back to neutral');
  assert.ok(sheepState.grazing, 'Idle passive sheep enters grazing pose');
  assert.ok(idlePose.headPitch > 0.3, 'Grazing sheep dips head downward toward grass');
  assert.ok(idlePose.bodyBreathScaleY !== 1, 'Idle mob exhibits gentle breathing motion');

  // 4. Zombie arms swing oppositely while walking and lift during attack telegraph
  const zombieState = createMobAnimState(0, () => 0.2);
  const idleZombie = stepMobAnimation(
    zombieState,
    'zombie',
    { horizSpeed: 0, targetYaw: 0, distToPlayer: 10, angleToPlayer: 0, telegraphTimer: 0 },
    0.05,
    () => 0.5,
  );
  const lungeZombie = stepMobAnimation(
    zombieState,
    'zombie',
    { horizSpeed: 2.5, targetYaw: 0, distToPlayer: 1.5, angleToPlayer: 0, telegraphTimer: 0.3 },
    0.05,
    () => 0.5,
  );
  assert.ok(lungeZombie.armAngles[0] < idleZombie.armAngles[0] - 0.15, 'Attack telegraph raises zombie arms');
});

test('Pillar 3: non-full shapes physics, liquid chemistry, redstone/slab/ladder recipes, and persistent 27-slot chest storage', () => {
  // 1. Liquid chemistry: Water + Lava -> Obsidian; Lava + Water -> Cobblestone
  assert.equal(resolveLiquidReaction(BlockId.Water, BlockId.Lava), BlockId.Obsidian);
  assert.equal(resolveLiquidReaction(BlockId.Lava, BlockId.Water), BlockId.Cobblestone);
  assert.equal(resolveLiquidReaction(BlockId.Water, BlockId.Water), null);

  // 2. Ladder climbing & Lava detection in player physics
  const ladderWorld = (x: number, y: number, z: number): BlockId => {
    if (y <= 10) return BlockId.Stone;
    if (x === 0 && z === 0 && y >= 11 && y <= 14) return BlockId.Ladder;
    return BlockId.Air;
  };
  const climber = createInitialPlayerState(0.5, 11.0, 0.5, 0);
  stepPlayerPhysics(
    climber,
    { forward: 1, strafe: 0, jumpHeld: true, jumpJustPressed: false, sprint: false, sneak: false, creative: false },
    0.05,
    ladderWorld,
  );
  assert.equal(climber.onLadder, true);
  assert.ok(climber.vy > 2.5, 'Climbing a ladder lifts the player smoothly');

  const lavaWorld = (_x: number, y: number, _z: number): BlockId => (y <= 11 ? BlockId.Lava : BlockId.Air);
  const swimmer = createInitialPlayerState(0.5, 11.2, 0.5, 0);
  stepPlayerPhysics(
    swimmer,
    { forward: 0, strafe: 0, jumpHeld: false, jumpJustPressed: false, sprint: false, sneak: false, creative: false },
    0.02,
    lavaWorld,
  );
  assert.equal(swimmer.inLava, true);

  // 3. Persistent 27-slot chest storage, quickTransferSlot, and serialize/deserialize roundtrip
  const chests = new Map<string, InventorySlot[]>();
  const slots = getOrCreateChestSlots(chests, 4, 24, -6, true);
  assert.equal(slots.length, CHEST_STORAGE_SIZE);
  assert.ok(slots.some((s) => s?.id === BlockId.WheatSeeds), 'Seeded explorer chest includes farming seeds');

  const inv = createStarterInventory(false);
  const firstOccupied = slots.findIndex((s) => s !== null);
  assert.ok(firstOccupied >= 0);
  const movedId = slots[firstOccupied]!.id;
  assert.equal(quickTransferSlot(slots, firstOccupied, inv), true);
  assert.ok(countItemInInventory(inv, movedId) > 0);

  const restoredChests = deserializeChests(serializeChests(chests));
  assert.equal(restoredChests.size, 1);
  assert.equal(restoredChests.get('4,24,-6')?.length, CHEST_STORAGE_SIZE);

  // 4. Custom block geometry builds cleanly for slabs, stairs, fences, ladders, levers, enchanting table, lava
  const world = new VoxelWorld('shape-seed');
  world.getChunk(0, 0);
  world.setBlock(3, 50, 3, BlockId.OakSlab);
  world.setBlock(4, 50, 3, BlockId.CobbleStairs);
  world.setBlock(5, 50, 3, BlockId.OakFence);
  world.setBlock(6, 50, 3, BlockId.OakFence);
  world.setBlock(7, 50, 3, BlockId.Ladder);
  world.setBlock(8, 50, 3, BlockId.LeverOn);
  world.setBlock(9, 50, 3, BlockId.EnchantingTable);
  world.setBlock(10, 50, 3, BlockId.Lava);
  const mesh = buildChunkGeometry(world, 0, 0);
  assert.ok(mesh.opaque && mesh.opaque.getAttribute('position').count > 0);
});

test('Pack 5 & 6: Rails topology & Minecart physics, Major Dungeons, Horses, Spyglass & Jukebox music discs', () => {
  // 1. Rail straight / curve / slope topology & Minecart track physics
  assert.equal(isRailBlock(BlockId.Rail), true);
  assert.equal(isRailBlock(BlockId.PoweredRail), true);
  assert.equal(isRailBlock(BlockId.Stone), false);

  const rWorld = new VoxelWorld('rail-test', 'overworld');
  const ch = rWorld.getChunk(0, 0);
  ch.blocks.fill(BlockId.Air);
  for (let x = 2; x <= 10; x++) {
    rWorld.setBlock(x, 10, 5, BlockId.Stone);
    rWorld.setBlock(x, 11, 5, x === 5 ? BlockId.PoweredRail : BlockId.Rail);
  }
  rWorld.setBlock(10, 10, 4, BlockId.Stone);
  rWorld.setBlock(10, 11, 4, BlockId.Rail); // curve_nw at (10,11,5)? connects W (9,11,5) and N (10,11,4) -> curve_nw
  rWorld.setBlock(11, 11, 5, BlockId.Stone);
  rWorld.setBlock(11, 12, 5, BlockId.Rail); // slope_e at (10,11,5) if east is up

  const getR = (x: number, y: number, z: number) => rWorld.getBlock(x, y, z);
  assert.equal(computeRailTopology(getR, 5, 11, 5), 'ew');
  assert.equal(computeRailTopology(getR, 10, 11, 5), 'slope_e');
  rWorld.setBlock(11, 12, 5, BlockId.Air);
  assert.equal(computeRailTopology(getR, 10, 11, 5), 'curve_nw');

  // Minecart accelerates cleanly on PoweredRail
  const cart = { x: 5.5, y: 11.08, z: 5.5, vx: 1.5, vz: 0, yaw: 0 };
  const step1 = stepMinecartOnRails(cart, getR, 1, -Math.PI / 2, 0.05);
  assert.equal(step1.onRail, true);
  assert.equal(step1.onPoweredRail, true);
  assert.ok(step1.speed > 1.5, 'PoweredRail boosts Minecart speed');

  // Custom 3D geometry builds cleanly for Beacon, Campfire, Anvil, Rail, PoweredRail, PressurePlate
  rWorld.setBlock(3, 20, 3, BlockId.Beacon);
  rWorld.setBlock(4, 20, 3, BlockId.Campfire);
  rWorld.setBlock(5, 20, 3, BlockId.Anvil);
  rWorld.setBlock(6, 20, 3, BlockId.PressurePlate);
  const built = buildChunkGeometry(rWorld, 0, 0);
  assert.ok(built.opaque && built.opaque.getAttribute('position').count > 0);

  // 2. Major Dungeons exist deterministically in Overworld chunks:
  //    Desert Pyramid at (2, 2), Abandoned Mineshaft at (0, 1), Lush Caves at (-1, 1)
  const ow = new VoxelWorld('BLOCKCRAFT-42', 'overworld');
  const pyrChunk = ow.getChunk(2, 2);
  let hasChiseled = false;
  let hasPlate = false;
  let hasTnt = false;
  let chestCount = 0;
  for (let i = 0; i < pyrChunk.blocks.length; i++) {
    const id = pyrChunk.blocks[i] as BlockId;
    if (id === BlockId.ChiseledSandstone) hasChiseled = true;
    if (id === BlockId.PressurePlate) hasPlate = true;
    if (id === BlockId.TNT) hasTnt = true;
    if (id === BlockId.Chest) chestCount++;
  }
  assert.equal(hasChiseled, true, 'Desert Pyramid uses Chiseled Sandstone');
  assert.equal(hasPlate, true, 'Desert Pyramid contains Stone Pressure Plate trap');
  assert.equal(hasTnt, true, 'Desert Pyramid hides TNT trap beneath treasure chamber');
  assert.ok(chestCount >= 4, `Desert Pyramid includes 4 treasure chests, found ${chestCount}`);

  const mineChunk = ow.getChunk(0, 1);
  let hasMineRail = false;
  let hasCobweb = false;
  for (let i = 0; i < mineChunk.blocks.length; i++) {
    const id = mineChunk.blocks[i] as BlockId;
    if (id === BlockId.Rail || id === BlockId.PoweredRail) hasMineRail = true;
    if (id === BlockId.Cobweb) hasCobweb = true;
  }
  assert.equal(hasMineRail, true, 'Abandoned Mineshaft includes Rails');
  assert.equal(hasCobweb, true, 'Abandoned Mineshaft includes Cobwebs');

  const lushChunk = ow.getChunk(-1, 1);
  let hasMoss = false;
  let hasGlowVines = false;
  for (let i = 0; i < lushChunk.blocks.length; i++) {
    const id = lushChunk.blocks[i] as BlockId;
    if (id === BlockId.MossBlock) hasMoss = true;
    if (id === BlockId.GlowVines) hasGlowVines = true;
  }
  assert.equal(hasMoss, true, 'Lush Cave generates Moss carpets');
  assert.equal(hasGlowVines, true, 'Lush Cave generates bioluminescent Glow Vines');

  // 3. Horses, Spyglass & Jukebox Music Discs
  assert.equal(isMobLootKind('horse'), true);
  assert.ok(rollMobLoot('horse', () => 0.1).some((d) => d.id === BlockId.Leather));
  const horseSt = createMobAnimState(0, () => 0.5);
  const horsePose = stepMobAnimation(
    horseSt,
    'horse',
    { horizSpeed: 6.5, targetYaw: 0.3, distToPlayer: 2, angleToPlayer: 0, telegraphTimer: 0 },
    0.05,
    () => 0.5,
  );
  assert.ok(
    Number.isFinite(horsePose.bodyBobY) &&
      horsePose.legAngles.length === 4 &&
      horsePose.legAngles.every((a) => Number.isFinite(a)),
  );
  assert.ok(computeHorseJumpVelocity(1) > computeHorseJumpVelocity(0));

  assert.equal(isMusicDisc(BlockId.DiscCat), true);
  assert.equal(isMusicDisc(BlockId.DiscPigstep), true);
  assert.equal(isMusicDisc(BlockId.Apple), false);
  assert.equal(getMusicDiscInfo(BlockId.DiscStal)?.title, 'Midnight Lounge');

  const spyglassRecipe = findMatchingRecipe(
    [
      null, BlockId.Glass, null,
      null, BlockId.GoldIngot, null,
      null, BlockId.GoldIngot, null,
    ],
    3,
  );
  assert.equal(spyglassRecipe?.output.id, BlockId.Spyglass);
});

test('ultra-optimization parity: flat block LUTs, O(1) chunk heightmap & pruning, zero-GC raycast/tint/light helpers', () => {
  // 1. Flat typed-array block LUTs match ITEMS definitions with 100% parity
  for (const key of Object.keys(ITEMS)) {
    const id = Number(key) as BlockId;
    const def = ITEMS[id];
    if (!def || id < 0 || id >= 256) continue;
    assert.equal(BLOCK_SOLID_LUT[id] === 1, def.solid, `BLOCK_SOLID_LUT mismatch for ${def.name}`);
    assert.equal(isBlockSolid(id), def.solid);
    assert.equal(BLOCK_OPAQUE_LUT[id] === 1, Boolean(def.isBlock && !def.transparent), `BLOCK_OPAQUE_LUT mismatch for ${def.name}`);
    assert.equal(isBlockOpaque(id), Boolean(def.isBlock && !def.transparent));
    assert.equal(BLOCK_EMISSION_LUT[id], def.lightLevel ? Math.min(15, Math.max(0, def.lightLevel)) : 0);
    if (def.faces) {
      assert.equal(BLOCK_TILE_TOP_LUT[id], def.faces.top);
      assert.equal(BLOCK_TILE_BOTTOM_LUT[id], def.faces.bottom);
      assert.equal(BLOCK_TILE_SIDE_LUT[id], def.faces.side);
      assert.equal(BLOCK_TILE_FRONT_LUT[id], def.faces.front ?? def.faces.side);
    }
    assert.ok(BLOCK_MINIMAP_ABGR_LUT[id] > 0, `Minimap ABGR LUT populated for ${def.name}`);
  }
  assert.notEqual(BLOCK_FLAGS_LUT[BlockId.Stone] & BFLAG_FULL_OPAQUE_CUBE, 0);
  assert.equal(BLOCK_FLAGS_LUT[BlockId.Glass] & BFLAG_FULL_OPAQUE_CUBE, 0);
  assert.equal(BLOCK_FLAGS_LUT[BlockId.Water] & BFLAG_FULL_OPAQUE_CUBE, 0);

  // 2. VoxelWorld O(1) heightMap, minimap top-block cache, incremental setBlock updates, and safe chunk pruning
  const world = new VoxelWorld('OPT-WORLD-PARITY');
  world.getChunk(0, 0);
  const beforeTopY = world.findHighestSolidY(4, 4);
  assert.ok(beforeTopY > 0 && beforeTopY < 60);
  const v0 = world.terrainVersion;

  // Placing a high GoldBlock updates O(1) heightMap, minimap cache, and terrainVersion
  world.setBlock(4, 58, 4, BlockId.GoldBlock);
  assert.equal(world.findHighestSolidY(4, 4), 58);
  assert.equal(world.findHighestSolidYIfLoaded(4, 4), 58);
  assert.equal(world.getMinimapTopBlock(4, 4), BlockId.GoldBlock);
  assert.ok(world.terrainVersion > v0);

  // Removing it restores previous surface height
  world.setBlock(4, 58, 4, BlockId.Air);
  assert.equal(world.findHighestSolidY(4, 4), beforeTopY);

  // Load several distant chunks; modify one of them; verify pruneDistantChunks evicts unmodified chunks but preserves player-modified ones
  for (let cx = 6; cx <= 10; cx++) {
    world.getChunk(cx, 0);
  }
  world.setBlock(8 * 16 + 2, 40, 2, BlockId.Bricks); // marks chunk (8, 0) hasPlayerMods = true
  const evicted = world.pruneDistantChunks(0, 0, 2, 2);
  assert.ok(evicted >= 3, `Expected at least 3 distant unmodified chunks evicted, got ${evicted}`);
  assert.ok(world.getChunkIfLoaded(8, 0) !== undefined, 'Player-modified distant chunk must never be evicted');
  assert.equal(world.getChunkIfLoaded(10, 0), undefined, 'Unmodified distant chunk should be evicted cleanly');

  // 3. Zero-GC computeVoxelVertexTintInto & applyBlockLightTintInto match tuple versions bit-for-bit
  const rgbScratch = new Float32Array(3);
  computeVoxelVertexTintInto(rgbScratch, 0.92, 0.72, false, false, 7, -11, true, false);
  const tintTuple = computeVoxelVertexTint(0.92, 0.72, false, false, 7, -11, true, false);
  assert.ok(Math.abs(rgbScratch[0] - tintTuple[0]) < 1e-6);
  assert.ok(Math.abs(rgbScratch[1] - tintTuple[1]) < 1e-6);
  assert.ok(Math.abs(rgbScratch[2] - tintTuple[2]) < 1e-6);

  const lightTuple = applyBlockLightTint(tintTuple[0], tintTuple[1], tintTuple[2], 12);
  applyBlockLightTintInto(rgbScratch, 12);
  assert.ok(Math.abs(rgbScratch[0] - lightTuple[0]) < 1e-6);
  assert.ok(Math.abs(rgbScratch[1] - lightTuple[1]) < 1e-6);
  assert.ok(Math.abs(rgbScratch[2] - lightTuple[2]) < 1e-6);

  // 4. Zero-GC raycastVoxelInto matches raycastVoxel identically and short-circuits outside [0..63]
  const getTestBlock = (x: number, y: number, z: number): BlockId =>
    x === 2 && y === 12 && z === 0 ? BlockId.DiamondBlock : BlockId.Air;
  const hitScratch: VoxelHit = { x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0, blockId: BlockId.Air, distance: 0 };
  const hitOk = raycastVoxelInto(hitScratch, 0.5, 12.5, 0.5, 1, 0, 0, 6, getTestBlock);
  const hitAlloc = raycastVoxel(0.5, 12.5, 0.5, 1, 0, 0, 6, getTestBlock);
  assert.equal(hitOk, true);
  assert.deepEqual(hitScratch, hitAlloc);
  // Looking straight up above y=64 immediately returns false without unnecessary sampling
  let outOfBoundsCalls = 0;
  const missAbove = raycastVoxelInto(hitScratch, 0.5, 66, 0.5, 0, 1, 0, 10, () => {
    outOfBoundsCalls++;
    return BlockId.Stone;
  });
  assert.equal(missAbove, false);
  assert.equal(outOfBoundsCalls, 0);
});

test('Expansion 3 & 5: Netherite Smithing Table, Lava-Proof gear, Piglin Bartering, Pillager Raids, Hero Discount & Totem of Undying', () => {
  // 1. Smithing Table upgrades Diamond gear -> Netherite preserving enchants & custom anvil name
  assert.equal(isDiamondUpgradeable(BlockId.DiamondSword), true);
  assert.equal(isDiamondUpgradeable(BlockId.IronSword), false);

  const enchantedDiamondSword = {
    id: BlockId.DiamondSword,
    count: 1,
    durability: 120,
    enchants: { sharpness: 4, unbreaking: 3 },
    customName: 'Клинок Края',
  };
  const upgraded = getSmithingUpgradeResult(enchantedDiamondSword, BlockId.NetheriteIngot);
  assert.ok(upgraded);
  assert.equal(upgraded!.id, BlockId.NetheriteSword);
  assert.deepEqual(upgraded!.enchants, { sharpness: 4, unbreaking: 3 });
  assert.equal(upgraded!.customName, 'Клинок Края');
  assert.ok((upgraded!.durability ?? 0) > 1000);
  assert.equal(getSmithingUpgradeResult(enchantedDiamondSword, BlockId.GoldIngot), null);

  // Full Netherite armor exceeds Diamond toughness (16 vs 12) and is lava-proof
  const netheriteTotals = computeArmorTotals({
    helmet: BlockId.NetheriteHelmet,
    chestplate: BlockId.NetheriteChestplate,
    leggings: BlockId.NetheriteLeggings,
    boots: BlockId.NetheriteBoots,
  });
  assert.equal(netheriteTotals.defense, MAX_ARMOR_DEFENSE);
  assert.equal(netheriteTotals.toughness, 16);
  assert.equal(isLavaProofItem(BlockId.NetheriteSword), true);
  assert.equal(isLavaProofItem(BlockId.AncientDebris), true);
  assert.equal(isLavaProofItem(BlockId.OakPlanks), false);

  // 2. Piglin gold bartering yields valid items from loot pool
  const barterA = rollPiglinBarter(() => 0.05);
  const barterB = rollPiglinBarter(() => 0.92);
  assert.ok(barterA.count >= 1 && ITEMS[barterA.id]);
  assert.ok(barterB.count >= 1 && ITEMS[barterB.id]);

  // 3. Nether Bastion generates Blackstone / GildedBlackstone in chunk (1, 1)
  const nether = new VoxelWorld('BLOCKCRAFT-42-NETHER', 'nether');
  const bastionChunk = nether.getChunk(1, 1);
  let hasBlackstone = false;
  for (let i = 0; i < bastionChunk.blocks.length; i++) {
    const b = bastionChunk.blocks[i] as BlockId;
    if (b === BlockId.Blackstone || b === BlockId.GildedBlackstone) {
      hasBlackstone = true;
      break;
    }
  }
  assert.equal(hasBlackstone, true, 'Nether Bastion generates Blackstone structures');

  // 4. Pillager 3-wave Raid state machine progresses through Pillagers -> Evoker -> Ravager -> Victory
  const { state: raid, spawnMobs: wave1 } = startRaidState(24, -12);
  assert.equal(raid.active, true);
  assert.equal(raid.wave, 1);
  assert.equal(wave1.length, 3);

  let wave2Mobs: string[] = [];
  for (let i = 0; i < wave1.length; i++) {
    const step = advanceRaidOnMobKilled(raid);
    if (step.nextWaveMobs.length > 0) wave2Mobs = step.nextWaveMobs;
  }
  assert.equal(raid.wave, 2);
  assert.ok(wave2Mobs.includes('evoker'), 'Wave 2 introduces Evoker');

  let wave3Mobs: string[] = [];
  for (let i = 0; i < wave2Mobs.length; i++) {
    const step = advanceRaidOnMobKilled(raid);
    if (step.nextWaveMobs.length > 0) wave3Mobs = step.nextWaveMobs;
  }
  assert.equal(raid.wave, 3);
  assert.ok(wave3Mobs.includes('ravager'), 'Wave 3 introduces Ravager');

  let won = false;
  for (let i = 0; i < wave3Mobs.length; i++) {
    const step = advanceRaidOnMobKilled(raid);
    if (step.raidVictory) won = true;
  }
  assert.equal(won, true);
  assert.equal(raid.active, false);

  // Hero of the Village grants 35% trade discount (minimum 1)
  assert.equal(applyHeroDiscount(10, false), 10);
  assert.equal(applyHeroDiscount(10, true), 6);
  assert.equal(applyHeroDiscount(1, true), 1);

  // 5. Totem of Undying rescues player from lethal damage (offhand priority, then hotbar)
  const inv = createStarterInventory(false);
  const offhandTotem = { id: BlockId.TotemOfUndying, count: 1 };
  const rescue1 = tryConsumeTotemOfUndying(inv, 0, offhandTotem);
  assert.equal(rescue1.saved, true);
  assert.equal(rescue1.consumedFrom, 'offhand');
  assert.equal(rescue1.nextOffhand, null);

  inv[4] = { id: BlockId.TotemOfUndying, count: 1 };
  const rescue2 = tryConsumeTotemOfUndying(inv, 0, null);
  assert.equal(rescue2.saved, true);
  assert.equal(rescue2.consumedFrom, 'hotbar');
  assert.equal(inv[4], null);

  const noTotem = tryConsumeTotemOfUndying(inv, 0, null);
  assert.equal(noTotem.saved, false);
});

