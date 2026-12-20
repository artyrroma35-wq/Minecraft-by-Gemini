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


test('raycastVoxel accurately detects target block and placement face normal', () => {
  const getBlock = (x: number, y: number, z: number): BlockId => {
    if (x === 3 && y === 10 && z === 0) return BlockId.Stone;
    return BlockId.Air;
  };
  const hit = raycastVoxel(0.5, 10.5, 0.5, 1, 0, 0, 6, getBlock);
  assert.ok(hit);
  assert.equal(hit.x, 3);
  assert.equal(hit.y, 10);
  assert.equal(hit.z, 0);
  assert.equal(hit.nx, -1);
  assert.equal(hit.ny, 0);
  assert.equal(hit.nz, 0);
  assert.equal(hit.blockId, BlockId.Stone);
});

test('doors, loot chests, bow/arrow crafting, and starter explorer cabin structure work accurately', () => {
  // 1. Door open/close toggle
  assert.equal(toggleDoorBlock(BlockId.DoorClosed), BlockId.DoorOpen);
  assert.equal(toggleDoorBlock(BlockId.DoorOpen), BlockId.DoorClosed);
  assert.equal(toggleDoorBlock(BlockId.OakPlanks), null);

  // 2. Deterministic loot chest contents
  const lootA = generateChestLoot(-9, 25, -9);
  const lootB = generateChestLoot(-9, 25, -9);
  assert.deepEqual(lootA, lootB);
  assert.ok(lootA.length >= 4);
  assert.ok(lootA.some((item) => item.id === BlockId.Arrow && item.count > 0));

  // 3. Chest, Oak Door, Hunter Bow, and Arrows 3x3 recipes match
  const chestMatch = findMatchingRecipe(
    [
      BlockId.OakPlanks, BlockId.OakPlanks, BlockId.OakPlanks,
      BlockId.OakPlanks, null, BlockId.OakPlanks,
      BlockId.OakPlanks, BlockId.OakPlanks, BlockId.OakPlanks,
    ],
    3,
  );
  assert.equal(chestMatch?.output.id, BlockId.Chest);

  const bowMatch = findMatchingRecipe(
    [
      null, BlockId.Stick, BlockId.WoolWhite,
      BlockId.Stick, null, BlockId.WoolWhite,
      null, BlockId.Stick, BlockId.WoolWhite,
    ],
    3,
  );
  assert.equal(bowMatch?.output.id, BlockId.Bow);

  const arrowMatch = findMatchingRecipe(
    [
      BlockId.Cobblestone, null, null,
      BlockId.Stick, null, null,
      BlockId.OakLeaves, null, null,
    ],
    3,
  );
  assert.equal(arrowMatch?.output.id, BlockId.Arrow);
  assert.equal(arrowMatch?.output.count, 6);

  const doorMatch = findMatchingRecipe(
    [
      BlockId.OakPlanks, BlockId.OakPlanks, null,
      BlockId.OakPlanks, BlockId.OakPlanks, null,
      BlockId.OakPlanks, BlockId.OakPlanks, null,
    ],
    3,
  );
  assert.equal(doorMatch?.output.id, BlockId.DoorClosed);
  assert.equal(doorMatch?.output.count, 3);

  // 4. Explorer Cabin generates in chunk (-3, 2) with Chest, Door, Furnace, Bed
  const world = new VoxelWorld('BLOCKCRAFT-42');
  const chunk = world.getChunk(-3, 2);
  let hasChest = false;
  let hasDoor = false;
  let hasFurnace = false;
  let hasBed = false;
  for (let i = 0; i < chunk.blocks.length; i++) {
    const id = chunk.blocks[i] as BlockId;
    if (id === BlockId.Chest) hasChest = true;
    if (id === BlockId.DoorClosed) hasDoor = true;
    if (id === BlockId.Furnace) hasFurnace = true;
    if (id === BlockId.Bed) hasBed = true;
  }
  assert.equal(hasChest, true, 'Starter cabin should contain a Loot Chest');
  assert.equal(hasDoor, true, 'Starter cabin should contain an interactive Oak Door');
  assert.equal(hasFurnace, true, 'Starter cabin should contain a Furnace');
  assert.equal(hasBed, true, 'Starter cabin should contain a Red Bed');
});

test('compass HUD helpers compute accurate heading degrees and primary N/E/S/W orientation across wrap-around yaw', () => {
  assert.equal(computeHeadingDegrees(0), 0);
  assert.equal(computeHeadingDegrees(-Math.PI / 2), 90);
  assert.equal(computeHeadingDegrees(Math.PI), 180);
  assert.equal(computeHeadingDegrees(Math.PI / 2), 270);
  assert.equal(computeHeadingDegrees(-2 * Math.PI), 0);
  assert.equal(computeHeadingDegrees(3 * Math.PI), 180);

  assert.equal(getPrimaryCardinal(0), 'N');
  assert.equal(getPrimaryCardinal(44), 'N');
  assert.equal(getPrimaryCardinal(45), 'E');
  assert.equal(getPrimaryCardinal(134), 'E');
  assert.equal(getPrimaryCardinal(135), 'S');
  assert.equal(getPrimaryCardinal(224), 'S');
  assert.equal(getPrimaryCardinal(225), 'W');
  assert.equal(getPrimaryCardinal(314), 'W');
  assert.equal(getPrimaryCardinal(315), 'N');
  assert.equal(getPrimaryCardinal(-90), 'W');
});

test('graphicsMath, fast numeric chunk caching, sky atmosphere, and optimized mesher produce exact zero-NaN geometry', () => {
  // 1. fastChunkKey produces unique collision-free 32-bit unsigned keys across positive & negative coords
  const seen = new Set<number>();
  for (let cz = -20; cz <= 20; cz++) {
    for (let cx = -20; cx <= 20; cx++) {
      const k = fastChunkKey(cx, cz);
      assert.equal(seen.has(k), false, `Chunk key collision at (${cx}, ${cz})`);
      seen.add(k);
    }
  }
  assert.equal(seen.size, 41 * 41);

  // 2. Sobel tangent-space normal math returns neutral (128, 128, 255) on flat height and tilted unit normals on slopes
  assert.deepEqual(computeSobelNormal(128, 128, 128, 128, 2.5), [128, 128, 255]);
  const [rx, ry, rz] = computeSobelNormal(200, 80, 128, 128, 2.5);
  assert.ok(rx > 150 && ry === 128 && rz >= 128 && rz < 255, `Expected +X tilted normal, got [${rx},${ry},${rz}]`);

  // 3. Directional voxel vertex tinting warms sunlit tops, cools AO crevices, and keeps foliage variation bounded
  const sunlitTop = computeVoxelVertexTint(1.0, 1.0, true, false, 4, 4, false, false);
  assert.ok(sunlitTop[0] > sunlitTop[2], 'Sunlit top face should lean slightly warm');
  const deepCrevice = computeVoxelVertexTint(0.84, 0.44, false, false, 4, 4, false, false);
  assert.ok(deepCrevice[2] > deepCrevice[0], 'Occluded crevice should lean subtly cool (sky ambient bounce)');
  const emissive = computeVoxelVertexTint(0.7, 0.5, false, false, 0, 0, false, true);
  assert.ok(emissive[0] > 1.0 && emissive[1] > 1.0, 'Emissive blocks stay bright regardless of AO');
  for (let x = -8; x <= 8; x++) {
    const [fr, fg, fb] = computeVoxelVertexTint(1.0, 1.0, true, false, x, x * 2, true, false);
    assert.ok(fr >= 0.18 && fr <= 1.18 && fg >= 0.18 && fg <= 1.18 && fb >= 0.18 && fb <= 1.18);
  }

  // 4. Atmospheric sky palette shifts cleanly across noon, sunset, night, rain, and snow
  const noon = computeSkyAtmosphere(0.95, 0, 0);
  const sunset = computeSkyAtmosphere(0.02, 0, 0);
  const night = computeSkyAtmosphere(-0.85, 0, 0);
  const rain = computeSkyAtmosphere(0.85, 1, 0);
  const snow = computeSkyAtmosphere(0.85, 1, 1);
  assert.ok(noon.zenith.b > noon.zenith.r && noon.horizon.b > noon.horizon.r, 'Noon sky is crisp blue');
  assert.ok(sunset.horizon.r > sunset.horizon.b, 'Sunset horizon glows warm orange');
  assert.ok(night.zenith.b < 0.2 && night.glowStrength === 0, 'Night sky is deep dark with no sun halo');
  assert.ok(snow.horizon.b > rain.horizon.b, 'Snow atmosphere is brighter/frostier than rain overcast');

  // 5. VoxelWorld fast numeric cache, getChunkIfLoaded, and maxNonAirY tracking
  const world = new VoxelWorld('opt-test-seed');
  assert.equal(world.getChunkIfLoaded(5, 5), undefined);
  const chunk = world.getChunk(0, 0);
  assert.equal(world.getChunkIfLoaded(0, 0), chunk);
  assert.ok(chunk.maxNonAirY > 10 && chunk.maxNonAirY < 64);
  world.setBlock(2, 55, 2, BlockId.Glowstone);
  assert.ok(chunk.maxNonAirY >= 55, 'Placing high block updates chunk.maxNonAirY');

  // 6. Optimized mesher builds valid compact Uint16Array index buffers, aSway attribute, and finite vertices
  world.setBlock(3, 55, 3, BlockId.OakLeaves);
  world.setBlock(4, 55, 4, BlockId.TallGrass);
  world.setBlock(5, 55, 5, BlockId.Glass);
  const built = buildChunkGeometry(world, 0, 0);
  assert.ok(built.opaque, 'Chunk produces opaque geometry');
  assert.ok(built.cutout, 'Chunk produces cutout geometry');
  assert.ok(built.opaque!.index!.array instanceof Uint16Array, 'Compact 16-bit index buffer used for normal chunks');
  const posAttr = built.opaque!.getAttribute('position');
  for (let i = 0; i < Math.min(300, posAttr.count); i++) {
    assert.ok(Number.isFinite(posAttr.getX(i)) && Number.isFinite(posAttr.getY(i)) && Number.isFinite(posAttr.getZ(i)));
  }
  const swayAttr = built.cutout!.getAttribute('aSway');
  assert.ok(swayAttr, 'Cutout geometry includes per-vertex aSway attribute');
  let sawMoving = false;
  let sawStill = false;
  for (let i = 0; i < swayAttr.count; i++) {
    const v = swayAttr.getX(i);
    if (v > 0.2) sawMoving = true;
    if (v === 0) sawStill = true;
  }
  assert.equal(sawMoving, true, 'Leaves & grass tips receive positive wind sway weight');
  assert.equal(sawStill, true, 'Glass & grass roots stay anchored with zero sway');
});

test('Pillar 4: enchanting offers, bookshelf tiers, tool durability with Unbreaking, potions, and complete gear recipes', () => {
  // 1. Bookshelf tier scaling & offers
  assert.equal(computeBookshelfTier(0), 1);
  assert.equal(computeBookshelfTier(3), 2);
  assert.equal(computeBookshelfTier(6), 3);

  assert.equal(isEnchantableItem(BlockId.DiamondPickaxe), true);
  assert.equal(isEnchantableItem(BlockId.Shield), true);
  assert.equal(isEnchantableItem(BlockId.Dirt), false);

  const pickOffers = getEnchantmentOffers(BlockId.DiamondPickaxe, 6);
  assert.equal(pickOffers.length, 3);
  assert.ok(pickOffers.some((o) => o.id === 'fortune'), 'Tier 3 pickaxe offers include Fortune');

  const swordOffers = getEnchantmentOffers(BlockId.IronSword, 6);
  assert.ok(swordOffers.some((o) => o.id === 'sharpness' && o.level === 3));

  // 2. Applying enchantments boosts mining speed, attack damage, and Fortune rolls
  let pick: InventorySlot = { id: BlockId.IronPickaxe, count: 1 };
  pick = applyEnchantmentToStack(pick, 'efficiency', 2);
  pick = applyEnchantmentToStack(pick, 'fortune', 2);
  assert.ok(getEfficiencySpeedMultiplier(pick) > 1.5);
  assert.ok(
    getMiningDuration(BlockId.Stone, BlockId.IronPickaxe, false, getEfficiencySpeedMultiplier(pick)) <
      getMiningDuration(BlockId.Stone, BlockId.IronPickaxe, false, 1),
  );
  assert.ok(rollFortuneBonusCount(pick, () => 0.1) >= 1);

  let sword: InventorySlot = { id: BlockId.IronSword, count: 1 };
  sword = applyEnchantmentToStack(sword, 'sharpness', 3);
  assert.equal(getSharpnessBonusDamage(sword), 6);
  assert.ok(
    computeAttackDamage(BlockId.IronSword, false, getSharpnessBonusDamage(sword)).damage >
      computeAttackDamage(BlockId.IronSword, false, 0).damage,
  );

  // 3. Tool durability wear, shattering at 0, and Unbreaking prevention
  assert.ok(getMaxDurability(BlockId.WoodPickaxe) > 0);
  const worn = consumeItemDurability({ id: BlockId.WoodPickaxe, count: 1, durability: 2 }, 1);
  assert.equal(worn.broke, false);
  assert.equal(worn.nextStack?.durability, 1);
  const shattered = consumeItemDurability(worn.nextStack, 1);
  assert.equal(shattered.broke, true);
  assert.equal(shattered.nextStack, null);

  const unbreakingPick = applyEnchantmentToStack({ id: BlockId.IronPickaxe, count: 1, durability: 10 }, 'unbreaking', 3);
  const savedHit = consumeItemDurability(unbreakingPick, 1, () => 0.9); // >= 1/4 skips wear
  assert.equal(savedHit.nextStack?.durability, 10);

  // 4. Potion status effect timers
  let effects = upsertStatusEffect([], 'swiftness', 10);
  effects = upsertStatusEffect(effects, 'fire_resistance', 20);
  assert.equal(hasStatusEffect(effects, 'swiftness'), true);
  effects = tickStatusEffects(effects, 12);
  assert.equal(hasStatusEffect(effects, 'swiftness'), false);
  assert.equal(hasStatusEffect(effects, 'fire_resistance'), true);

  // 5. Shield & Enchanting Table recipes
  const shieldMatch = findMatchingRecipe(
    [
      BlockId.OakPlanks, BlockId.IronIngot, BlockId.OakPlanks,
      BlockId.OakPlanks, BlockId.OakPlanks, BlockId.OakPlanks,
      null, BlockId.OakPlanks, null,
    ],
    3,
  );
  assert.equal(shieldMatch?.output.id, BlockId.Shield);
});

test('Pack 4: Fluid Simulation (waterfalls, spreading, cobblestone generator, flow currents) and Redstone Engineering (dust, buttons, plates, pistons)', () => {
  // Lightweight flat voxel sandbox for deterministic fluid & redstone tests
  const grid = new Map<string, BlockId>();
  const k = (x: number, y: number, z: number) => `${x},${y},${z}`;
  const sandbox = {
    dimension: 'overworld' as const,
    getBlock(x: number, y: number, z: number): BlockId {
      if (y <= 10) return BlockId.Stone;
      return grid.get(k(x, y, z)) ?? BlockId.Air;
    },
    setBlock(x: number, y: number, z: number, id: BlockId): boolean {
      if (id === BlockId.Air) grid.delete(k(x, y, z));
      else grid.set(k(x, y, z), id);
      return true;
    },
  };

  // 1. Waterfall cascading down a cliff & spreading across flat terrain
  const fluids = new FluidSimulation();
  sandbox.setBlock(0, 14, 0, BlockId.Stone); // Cliff ledge
  fluids.placeSource(sandbox, 0, 15, 0, BlockId.Water);
  for (let step = 0; step < 12; step++) {
    fluids.stepWater(sandbox, 128);
  }
  // Water spreads horizontally across ledge and cascades down to floor y = 11
  assert.equal(sandbox.getBlock(1, 15, 0), BlockId.Water);
  assert.equal(sandbox.getBlock(1, 12, 0), BlockId.Water);
  assert.equal(fluids.getLevel(sandbox, 1, 12, 0), FLUID_FALLING_LEVEL);
  assert.equal(sandbox.getBlock(1, 11, 0), BlockId.Water);

  // Flow current pushes player downstream along horizontal gradient!
  const flowVec = fluids.computeFlowVector(sandbox, 1.5, 11.2, 0.5);
  assert.ok(Math.hypot(flowVec.vx, flowVec.vz) > 0.1 || flowVec.vy < 0, 'Flowing waterfall emits directional current');

  // Player physics drifts with water current when not flying
  const player = createInitialPlayerState(1.5, 11.2, 0.5, 0);
  stepPlayerPhysics(
    player,
    {
      forward: 0,
      strafe: 0,
      jumpHeld: false,
      jumpJustPressed: false,
      sprint: false,
      sneak: false,
      creative: false,
      fluidCurrent: { vx: 2.5, vy: 0, vz: 0 },
    },
    0.05,
    (bx, by, bz) => sandbox.getBlock(bx, by, bz),
  );
  assert.ok(player.x > 1.5, 'Water current physically carries the player downstream');

  // 2. Automatic Cobblestone Generator: Water + channel + Lava -> Cobblestone!
  grid.clear();
  fluids.clear();
  // Build stone trough along X=0..4 at Y=11 (walls at Z=-1 and Z=1, hole under X=1 so water dips down!)
  for (let x = -1; x <= 5; x++) {
    sandbox.setBlock(x, 11, -1, BlockId.Stone);
    sandbox.setBlock(x, 11, 1, BlockId.Stone);
  }
  sandbox.setBlock(-1, 11, 0, BlockId.Stone);
  sandbox.setBlock(5, 11, 0, BlockId.Stone);
  fluids.placeSource(sandbox, 0, 11, 0, BlockId.Water);
  fluids.placeSource(sandbox, 4, 11, 0, BlockId.Lava);
  let forgedCobble = false;
  for (let step = 0; step < 12; step++) {
    const rw = fluids.stepWater(sandbox, 64);
    const rl = fluids.stepLava(sandbox, 64);
    if (
      rw.reactions.some((r) => r.result === BlockId.Cobblestone) ||
      rl.reactions.some((r) => r.result === BlockId.Cobblestone)
    ) {
      forgedCobble = true;
    }
  }
  assert.equal(forgedCobble, true, 'Flowing Water meeting flowing Lava automatically forges Cobblestone');

  // 3. Infinite Water Source (2 horizontal sources form a 3rd source between them!)
  grid.clear();
  fluids.clear();
  fluids.placeSource(sandbox, 10, 11, 10, BlockId.Water);
  fluids.placeSource(sandbox, 12, 11, 10, BlockId.Water);
  for (let step = 0; step < 5; step++) fluids.stepWater(sandbox, 64);
  assert.equal(fluids.getLevel(sandbox, 11, 11, 10), WATER_SOURCE_LEVEL, 'Two adjacent Water sources create an infinite Water source');

  // 4. Redstone Engineering: Dust signal propagation, Stone Button pulse, Pressure Plate, Lamp, Door, Piston & Sticky Piston!
  grid.clear();
  const rs = new RedstoneEngine();
  assert.equal(facingFromLook(0, -0.9, 0), 'up');
  assert.equal(facingFromLook(1, 0, 0), 'west');

  // Wire: StoneButton at (0,11,0) -> RedstoneDust at (1..4,11,0) -> RedstoneLampOff at (5,11,0) & DoorClosed at (4,11,1)
  sandbox.setBlock(0, 11, 0, BlockId.StoneButton);
  for (let x = 1; x <= 4; x++) sandbox.setBlock(x, 11, 0, BlockId.RedstoneDust);
  sandbox.setBlock(5, 11, 0, BlockId.RedstoneLampOff);
  sandbox.setBlock(4, 11, 1, BlockId.DoorClosed);

  const btnRes = rs.pressButton(sandbox, 0, 11, 0, 1.0);
  assert.equal(sandbox.getBlock(0, 11, 0), BlockId.StoneButtonPressed);
  assert.equal(rs.getPower(1, 11, 0), 15);
  assert.equal(rs.getPower(4, 11, 0), 12);
  assert.equal(sandbox.getBlock(5, 11, 0), BlockId.RedstoneLampOn, 'Redstone dust powers distant Redstone Lamp');
  assert.equal(sandbox.getBlock(4, 11, 1), BlockId.DoorOpen, 'Redstone dust opens adjacent Door');
  assert.equal(btnRes.lampToggled, true);

  // After 1.1s, button releases and turns Lamp & Door back off
  rs.stepTimers(sandbox, 1.1);
  assert.equal(sandbox.getBlock(0, 11, 0), BlockId.StoneButton);
  assert.equal(sandbox.getBlock(5, 11, 0), BlockId.RedstoneLampOff);
  assert.equal(sandbox.getBlock(4, 11, 1), BlockId.DoorClosed);

  // Sticky Piston push & pull via Pressure Plate!
  sandbox.setBlock(10, 11, 0, BlockId.PressurePlate);
  sandbox.setBlock(11, 11, 0, BlockId.StickyPiston);
  rs.registerPiston(11, 11, 0, 'east');
  sandbox.setBlock(12, 11, 0, BlockId.DiamondBlock);

  // Step onto pressure plate -> Sticky Piston extends and pushes DiamondBlock to x=13!
  const plateOn = rs.updatePressurePlates(sandbox, [{ x: 10.5, y: 11.0, z: 0.5 }]);
  assert.equal(sandbox.getBlock(10, 11, 0), BlockId.PressurePlatePressed);
  assert.equal(sandbox.getBlock(12, 11, 0), BlockId.PistonHead);
  assert.equal(sandbox.getBlock(13, 11, 0), BlockId.DiamondBlock, 'Sticky Piston pushes DiamondBlock forward');
  assert.equal(plateOn.pistonEvents.length, 1);
  assert.equal(plateOn.pistonEvents[0].extended, true);

  // Step off pressure plate -> Sticky Piston retracts and pulls DiamondBlock back to x=12!
  const plateOff = rs.updatePressurePlates(sandbox, [{ x: 20, y: 11, z: 20 }]);
  assert.equal(sandbox.getBlock(10, 11, 0), BlockId.PressurePlate);
  assert.equal(sandbox.getBlock(12, 11, 0), BlockId.DiamondBlock, 'Sticky Piston pulls attached DiamondBlock back');
  assert.equal(sandbox.getBlock(13, 11, 0), BlockId.Air);
  assert.equal(plateOff.pistonEvents[0].extended, false);

  // Immovable Obsidian blocks Piston extension
  sandbox.setBlock(12, 11, 0, BlockId.Obsidian);
  rs.updatePressurePlates(sandbox, [{ x: 10.5, y: 11.0, z: 0.5 }]);
  assert.equal(sandbox.getBlock(12, 11, 0), BlockId.Obsidian, 'Piston cannot push immovable Obsidian');
  assert.equal(rs.isPistonExtended(11, 11, 0), false);

  // Piston & Sticky Piston crafting recipes
  const pistonRecipe = findMatchingRecipe(
    [
      BlockId.OakPlanks, BlockId.OakPlanks, BlockId.OakPlanks,
      BlockId.Cobblestone, BlockId.IronIngot, BlockId.Cobblestone,
      BlockId.Cobblestone, BlockId.RedstoneDust, BlockId.Cobblestone,
    ],
    3,
  );
  assert.equal(pistonRecipe?.output.id, BlockId.Piston);
  const stickyRecipe = findMatchingRecipe([BlockId.Slimeball, null, BlockId.Piston, null], 2);
  assert.equal(stickyRecipe?.output.id, BlockId.StickyPiston);
});

test('ultra-texture LabPBR pipeline: profiles, Worley/ridge tiling, 3x3 Scharr normals, ORM/Material packing, rain wetness & zero-bleed mipmaps', () => {
  // 1. Every tile in TILE has a bounded LabPBR material profile with calibrated shader flags
  const tileValues: number[] = Object.values(TILE);
  assert.ok(tileValues.length >= 100);
  for (const t of tileValues) {
    const p = getTileMaterialProfile(t);
    assert.ok(p.normalStrength >= 0.5 && p.normalStrength <= 4.0, `normalStrength out of range for tile ${t}`);
    assert.ok(p.cavityAoStrength >= 0 && p.cavityAoStrength <= 1.0);
    assert.ok(p.porosity >= 0 && p.porosity <= 1.0);
    assert.ok(p.subsurface >= 0 && p.subsurface <= 1.0);
    assert.ok(
      p.animMode === MAT_ANIM_NONE ||
        p.animMode === MAT_ANIM_LAVA ||
        p.animMode === MAT_ANIM_EMISSIVE_FLICKER ||
        p.animMode === MAT_ANIM_END_PORTAL,
    );
  }
  assert.equal(getTileMaterialProfile(TILE.LAVA).animMode, MAT_ANIM_LAVA);
  assert.equal(getTileMaterialProfile(TILE.END_PORTAL).animMode, MAT_ANIM_END_PORTAL);
  assert.equal(getTileMaterialProfile(TILE.GLOWSTONE).animMode, MAT_ANIM_EMISSIVE_FLICKER);
  assert.ok(getTileMaterialProfile(TILE.OAK_LEAVES).subsurface >= 0.7, 'Leaves have strong backlit SSS');
  assert.ok(getTileMaterialProfile(TILE.CHEST_FRONT).bevelStrength > 0.25, 'Chest gets framed architectural bevel');
  assert.ok(getTileMaterialProfile(TILE.CHISELED_SANDSTONE).bevelStrength > 0.25, 'Chiseled sandstone gets architectural bevel');
  assert.equal(getTileMaterialProfile(TILE.BRICKS).tileWrap, true, 'Bricks wrap seamlessly across faces');

  // 2. Seamless Worley cellular & Ridge noise wrap cleanly across tile period and stay inside [0, 1]
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const w0 = worleyNoise2D(x * 0.5, y * 0.5, 4, 13);
      const wWrapX = worleyNoise2D(x * 0.5 + 4, y * 0.5, 4, 13);
      const wWrapY = worleyNoise2D(x * 0.5, y * 0.5 + 4, 4, 13);
      assert.ok(w0 >= 0 && w0 <= 1);
      assert.ok(Math.abs(w0 - wWrapX) < 1e-6, 'Worley noise must tile seamlessly in X');
      assert.ok(Math.abs(w0 - wWrapY) < 1e-6, 'Worley noise must tile seamlessly in Y');

      const r0 = ridgeNoise2D(x * 0.5, y * 0.5, 4, 29);
      const rWrap = ridgeNoise2D(x * 0.5 + 4, y * 0.5 + 4, 4, 29);
      assert.ok(r0 >= 0 && r0 <= 1);
      assert.ok(Math.abs(r0 - rWrap) < 1e-6, 'Ridge noise must tile seamlessly in X & Y');
    }
  }

  // 3. 3x3 Scharr tangent-space normal math, Cavity AO, Edge Curvature, Micro Color Grading & Roughness Modulation
  assert.deepEqual(computeScharrNormal3x3(128, 128, 128, 128, 128, 128, 128, 128, 2.6), [128, 128, 255]);
  const [nxB, nyB, nzB] = computeScharrNormal3x3(200, 128, 60, 220, 40, 200, 128, 60, 2.8);
  assert.ok(nxB > 170 && Math.abs(nyB - 128) <= 2 && nzB >= 128 && nzB < 255);
  const ux = nxB / 127.5 - 1;
  const uy = nyB / 127.5 - 1;
  const uz = nzB / 127.5 - 1;
  assert.ok(Math.abs(Math.hypot(ux, uy, uz) - 1.0) < 0.03, 'Scharr normal must remain unit-length');

  const cavDeep = computeCavityAO(60, 180, 0.8);
  const cavFlat = computeCavityAO(150, 150, 0.8);
  assert.ok(cavDeep < cavFlat && cavDeep >= 0.45 && cavFlat === 1.0);
  const curveRidge = computeEdgeCurvature(220, 110, 0.5);
  const curveCrevice = computeEdgeCurvature(80, 190, 0.5);
  assert.ok(curveRidge > 0 && curveCrevice < 0);

  const [gr, , gb] = applyMicroColorGrading(120, 120, 120, 0.6, -0.05);
  assert.ok(gb > gr, 'Deep crevices shift subtly cool');
  const [wr, , wb] = applyMicroColorGrading(120, 120, 120, 1.0, 0.12);
  assert.ok(wr > wb, 'Raised convex ridges shift subtly warm');

  const roughRidge = modulateMicroRoughness(0.7, 220, 120, 0.2);
  const roughCrevice = modulateMicroRoughness(0.7, 80, 180, 0.2);
  assert.ok(roughRidge < 0.7 && roughCrevice > 0.7);

  // 4. Dynamic rain surface wetness responds only to overworld rain
  assert.equal(computeSurfaceWetness(0, 'rain', 'overworld'), 0);
  assert.equal(computeSurfaceWetness(1, 'snow', 'overworld'), 0);
  assert.equal(computeSurfaceWetness(1, 'rain', 'nether'), 0);
  assert.equal(computeSurfaceWetness(1, 'rain', 'end'), 0);
  assert.ok(computeSurfaceWetness(1, 'rain', 'overworld') > 0.9);

  // 5. synthesizeTilePbrPass packs ORM (R=CavityAO, G=Roughness, B=Porosity) & Material (R=SSS, G=Anim, B=Metal) cleanly
  const testAtlasPx = ATLAS_PX;
  const pixelTotal = testAtlasPx * testAtlasPx;
  const pxCount = pixelTotal * 4;
  const colorBuf = new Uint8ClampedArray(pxCount);
  const heightVals = new Uint8Array(pixelTotal);
  const bumpBuf = new Uint8ClampedArray(pxCount);
  const normalBuf = new Uint8ClampedArray(pxCount);
  const roughBuf = new Uint8ClampedArray(pxCount);
  const metalBuf = new Uint8ClampedArray(pxCount);
  const emissiveBuf = new Uint8ClampedArray(pxCount);
  heightVals.fill(140);
  for (let i = 0; i < pxCount; i += 4) {
    colorBuf[i] = 140;
    colorBuf[i + 1] = 140;
    colorBuf[i + 2] = 140;
    colorBuf[i + 3] = 255;
    bumpBuf[i] = 140;
    bumpBuf[i + 1] = 140;
    bumpBuf[i + 2] = 140;
    bumpBuf[i + 3] = 255;
    roughBuf[i + 1] = 200;
    roughBuf[i + 3] = 255;
    metalBuf[i + 2] = 180;
    metalBuf[i + 3] = 255;
  }
  const glowCol = TILE.GLOWSTONE % ATLAS_GRID;
  const glowRow = Math.floor(TILE.GLOWSTONE / ATLAS_GRID);
  const glowOx = glowCol * TILE_PX;
  const glowOy = glowRow * TILE_PX;
  // Carve a deep crevice in center of Glowstone tile
  const centerPi = (glowOy + 16) * testAtlasPx + (glowOx + 16);
  const centerIdx = centerPi * 4;
  heightVals[centerPi] = 20;
  bumpBuf[centerIdx] = 20;
  bumpBuf[centerIdx + 1] = 20;
  bumpBuf[centerIdx + 2] = 20;
  // Paint a bright emissive spark right on the right edge of Glowstone tile to verify zero cross-tile halo leak
  const edgeEmissiveIdx = ((glowOy + 16) * testAtlasPx + (glowOx + 31)) * 4;
  emissiveBuf[edgeEmissiveIdx] = 255;
  emissiveBuf[edgeEmissiveIdx + 1] = 160;
  emissiveBuf[edgeEmissiveIdx + 2] = 40;
  emissiveBuf[edgeEmissiveIdx + 3] = 255;

  synthesizeTilePbrPass(
    TILE.GLOWSTONE,
    { colorBuf, heightVals, bumpBuf, normalBuf, roughBuf, metalBuf, emissiveBuf },
    testAtlasPx,
    TILE_PX,
    ATLAS_GRID,
  );
  // Deep crevice has lower ORM.r (Cavity AO) than flat texel
  const flatIdx = ((glowOy + 4) * testAtlasPx + (glowOx + 4)) * 4;
  assert.ok(roughBuf[centerIdx] < roughBuf[flatIdx], 'Carved crevice must bake darker ORM.r cavity AO');
  // Material.g carries MAT_ANIM_EMISSIVE_FLICKER and Material.b preserves metalness
  assert.equal(metalBuf[flatIdx + 1], MAT_ANIM_EMISSIVE_FLICKER);
  assert.equal(metalBuf[flatIdx + 2], 180);
  // Halo illuminates neighbor inside Glowstone tile (30, 16), but NEVER bleeds into adjacent tile (32, 16)!
  const insideNeighborIdx = ((glowOy + 16) * testAtlasPx + (glowOx + 30)) * 4;
  const outsideTileIdx = ((glowOy + 16) * testAtlasPx + (glowOx + 32)) * 4;
  assert.ok(emissiveBuf[insideNeighborIdx] > 0, 'Emissive pre-halo should softly illuminate inside neighbor');
  assert.equal(emissiveBuf[outsideTileIdx], 0, 'Emissive pre-halo must NEVER bleed across tile boundary');

  // 6. Zero-bleed per-tile mipmap pyramid strictly isolates adjacent tiles down to 1 texel/tile
  const mipSrc = new Uint8Array(64 * 64 * 4);
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      const o = (y * 64 + x) * 4;
      const inTile0 = x < 32 && y < 32;
      const inTile1 = x >= 32 && y < 32;
      if (inTile0) {
        mipSrc[o] = 255;
        mipSrc[o + 1] = 0;
        mipSrc[o + 2] = 0;
        mipSrc[o + 3] = 255;
      } else if (inTile1) {
        mipSrc[o] = 0;
        mipSrc[o + 1] = 0;
        mipSrc[o + 2] = 255;
        mipSrc[o + 3] = 255;
      } else {
        // Cutout foliage checkerboard (50% opaque green, 50% transparent) in bottom-left tile
        const opaque = (x + y) % 2 === 0;
        mipSrc[o] = opaque ? 40 : 0;
        mipSrc[o + 1] = opaque ? 200 : 0;
        mipSrc[o + 2] = opaque ? 40 : 0;
        mipSrc[o + 3] = opaque ? 255 : 0;
      }
    }
  }
  const chain = buildZeroBleedMipChain(mipSrc, 64, 2, 'albedo');
  assert.equal(chain[0].width, 64);
  assert.equal(chain[chain.length - 1].width, 1);
  // Check every level down to 2x2 (1 texel per tile): tile 0 is PURE RED (B=0), tile 1 is PURE BLUE (R=0)
  for (const lvl of chain) {
    if (lvl.width < 2) break;
    const half = lvl.width / 2;
    const t0 = ((half - 1) * lvl.width + (half - 1)) * 4;
    const t1 = ((half - 1) * lvl.width + half) * 4;
    assert.equal(lvl.data[t0], 255, `Mip ${lvl.width}: Tile 0 R must stay 255`);
    assert.equal(lvl.data[t0 + 2], 0, `Mip ${lvl.width}: Tile 0 must have ZERO blue bleed from Tile 1`);
    assert.equal(lvl.data[t1], 0, `Mip ${lvl.width}: Tile 1 must have ZERO red bleed from Tile 0`);
    assert.equal(lvl.data[t1 + 2], 255, `Mip ${lvl.width}: Tile 1 B must stay 255`);
  }
  // Cutout foliage alpha-coverage preservation: 50% opaque checkerboard yields RGB=(40,200,40) (zero dark black halo) and boosted alpha > 128
  const lvl1 = chain[1];
  const leafIdx = ((lvl1.width - 1) * lvl1.width + 0) * 4;
  assert.equal(lvl1.data[leafIdx + 1], 200, 'Alpha-weighted RGB prevents dark halos around cutout leaves');
  assert.ok(lvl1.data[leafIdx + 3] > 130, `Cutout alpha coverage preserved (>130), got ${lvl1.data[leafIdx + 3]}`);

  // Normal mip renormalization maintains unit vector length
  const normMip = downsampleAtlasPerTile(normalBuf, testAtlasPx, ATLAS_GRID, 'normal');
  const halfTile = TILE_PX >> 1;
  const nm0 = ((glowRow * halfTile + 8) * normMip.width + (glowCol * halfTile + 8)) * 4;
  const nmx = normMip.data[nm0] / 127.5 - 1;
  const nmy = normMip.data[nm0 + 1] / 127.5 - 1;
  const nmz = normMip.data[nm0 + 2] / 127.5 - 1;
  assert.ok(Math.abs(Math.hypot(nmx, nmy, nmz) - 1.0) < 0.04, 'Downsampled normal mip must stay unit-length');
});

