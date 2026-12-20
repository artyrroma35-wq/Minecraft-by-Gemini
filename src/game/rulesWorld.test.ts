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


test('player physics resolves gravity, floor collision, jumping, and fall damage', () => {
  const flatGround = (_x: number, y: number, _z: number): BlockId => (y <= 10 ? BlockId.Grass : BlockId.Air);
  const p = createInitialPlayerState(0.5, 11.0, 0.5, 0);

  // Step onto ground
  for (let i = 0; i < 10; i++) {
    stepPlayerPhysics(
      p,
      { forward: 0, strafe: 0, jumpHeld: false, jumpJustPressed: false, sprint: false, sneak: false, creative: false },
      0.016,
      flatGround,
    );
  }
  assert.equal(p.onGround, true);
  assert.equal(p.y, 11);

  // Jump upward
  stepPlayerPhysics(
    p,
    { forward: 0, strafe: 0, jumpHeld: true, jumpJustPressed: true, sprint: false, sneak: false, creative: false },
    0.016,
    flatGround,
  );
  assert.equal(p.onGround, false);
  assert.ok(p.vy > 7);

  // Drop from height 20 -> expect fall damage on landing at y=11 (9 blocks -> 6 damage)
  const highDrop = createInitialPlayerState(0.5, 20.0, 0.5, 0);
  highDrop.fallStartY = 20.0;
  let tookDamage = 0;
  for (let i = 0; i < 120; i++) {
    stepPlayerPhysics(
      highDrop,
      { forward: 0, strafe: 0, jumpHeld: false, jumpJustPressed: false, sprint: false, sneak: false, creative: false },
      0.016,
      flatGround,
    );
    if (highDrop.lastFallDamage > 0) {
      tookDamage = highDrop.lastFallDamage;
      break;
    }
  }
  assert.ok(tookDamage >= 5, `expected >= 5 fall damage, got ${tookDamage}`);
});

test('audio mixer computes bus gains, environmental soundscape targets, movement SFX, and settings persistence', () => {
  // 1. Bus gain calculation & mute / clamping
  assert.equal(computeBusGain(0.8, 0.5, false), 0.4);
  assert.equal(computeBusGain(0.8, 0.5, true), 0);
  assert.equal(computeBusGain(2.0, 0.5, false), 0.5);
  assert.equal(computeBusGain(-0.4, 0.5, false), 0);

  // 2. Clear daytime forest -> birdsong active, gentle wind, no rain/underwater
  const clearDay = computeAmbientMix({
    biome: 'Oak Forest',
    weather: 'none',
    weatherIntensity: 0,
    isNight: false,
    underwater: false,
    sheltered: false,
    altitude: 26,
  });
  assert.equal(clearDay.wildlifeMode, 'birds');
  assert.equal(clearDay.rainGain, 0);
  assert.equal(clearDay.underwaterGain, 0);
  assert.ok(clearDay.windGain > 0);

  // 3. Outdoor rain vs sheltered rain -> indoor shelter muffles cutoff & lowers rain gain
  const outdoorRain = computeAmbientMix({
    biome: 'Plains',
    weather: 'rain',
    weatherIntensity: 1,
    isNight: false,
    underwater: false,
    sheltered: false,
    altitude: 26,
  });
  const shelteredRain = computeAmbientMix({
    biome: 'Plains',
    weather: 'rain',
    weatherIntensity: 1,
    isNight: false,
    underwater: false,
    sheltered: true,
    altitude: 26,
  });
  assert.equal(outdoorRain.wildlifeMode, 'none');
  assert.ok(outdoorRain.rainGain > shelteredRain.rainGain);
  assert.ok(outdoorRain.rainFilterHz > shelteredRain.rainFilterHz);

  // 4. Snowstorm boosts wind without rain, clear night activates crickets, underwater silences surface layers
  const snowMix = computeAmbientMix({
    biome: 'Snowy Peaks',
    weather: 'snow',
    weatherIntensity: 1,
    isNight: false,
    underwater: false,
    sheltered: false,
    altitude: 42,
  });
  assert.equal(snowMix.rainGain, 0);
  assert.ok(snowMix.windGain > clearDay.windGain * 3);

  const nightMix = computeAmbientMix({
    biome: 'Plains',
    weather: 'none',
    weatherIntensity: 0,
    isNight: true,
    underwater: false,
    sheltered: false,
    altitude: 26,
  });
  assert.equal(nightMix.wildlifeMode, 'crickets');

  const waterMix = computeAmbientMix({
    biome: 'Plains',
    weather: 'rain',
    weatherIntensity: 1,
    isNight: false,
    underwater: true,
    sheltered: false,
    altitude: 22,
  });
  assert.equal(waterMix.rainGain, 0);
  assert.equal(waterMix.windGain, 0);
  assert.ok(waterMix.underwaterGain > 0.15);

  // 5. Movement transition SFX classification
  assert.equal(getMovementSfxKind(false, true, false, false, 1.2), 'land_soft');
  assert.equal(getMovementSfxKind(false, true, false, false, 4.5), 'land_heavy');
  assert.equal(getMovementSfxKind(true, false, false, true, 0), 'splash_enter');
  assert.equal(getMovementSfxKind(false, false, true, false, 0), 'splash_exit');
  assert.equal(getMovementSfxKind(true, true, false, false, 0), 'none');

  // 6. Audio settings serialize/parse roundtrip & malformed fallback
  const saved = serializeAudioSettings({ master: 0.7, sfx: 0.8, ambient: 0.4, music: 0.25, muted: true });
  assert.deepEqual(parseAudioSettings(saved), { master: 0.7, sfx: 0.8, ambient: 0.4, music: 0.25, muted: true });
  assert.deepEqual(parseAudioSettings('not-valid-json'), DEFAULT_AUDIO_SETTINGS);
});

test('Pillar 2: farming, crop hydration, wheat harvesting, bread/hoe recipes, breeding foods, and fishing work accurately', () => {
  // 1. Hoe tilling & crop growth progression
  assert.equal(isHoeItem(BlockId.WoodHoe), true);
  assert.equal(isHoeItem(BlockId.IronHoe), true);
  assert.equal(isHoeItem(BlockId.StonePickaxe), false);
  assert.equal(canTillBlock(BlockId.Grass, BlockId.Air), true);
  assert.equal(canTillBlock(BlockId.Dirt, BlockId.Air), true);
  assert.equal(canTillBlock(BlockId.Grass, BlockId.Stone), false);
  assert.equal(canTillBlock(BlockId.Stone, BlockId.Air), false);

  assert.equal(isWheatCropBlock(BlockId.WheatStage0), true);
  assert.equal(getNextWheatStage(BlockId.WheatStage0), BlockId.WheatStage1);
  assert.equal(getNextWheatStage(BlockId.WheatStage1), BlockId.WheatStage2);
  assert.equal(getNextWheatStage(BlockId.WheatStage2), null);

  // 2. Hydration check detects water within 4 blocks
  const world = new VoxelWorld('farm-seed');
  world.getChunk(0, 0);
  world.setBlock(8, 30, 8, BlockId.Farmland);
  world.setBlock(11, 30, 8, BlockId.Water);
  assert.equal(isFarmlandHydrated(world, 8, 30, 8), true);
  world.setBlock(11, 30, 8, BlockId.Dirt);
  // Make sure surrounding area around (8,30,8) has no water
  for (let dz = -4; dz <= 4; dz++) {
    for (let dx = -4; dx <= 4; dx++) {
      world.setBlock(8 + dx, 30, 8 + dz, BlockId.Dirt);
      world.setBlock(8 + dx, 31, 8 + dz, BlockId.Air);
    }
  }
  assert.equal(isFarmlandHydrated(world, 8, 30, 8), false);

  // 3. Crop harvest yields wheat + seeds + Fortune bonus
  const unripe = rollCropHarvest(BlockId.WheatStage0, 0, () => 0.5);
  assert.deepEqual(unripe, { wheatCount: 0, seedCount: 1 });
  const ripeFortune = rollCropHarvest(BlockId.WheatStage2, 2, () => 0.5);
  assert.equal(ripeFortune.wheatCount, 3);
  assert.ok(ripeFortune.seedCount >= 3);

  // 4. Mob breeding foods & fishing catches
  assert.equal(canBreedMobWithItem('cow', BlockId.Wheat), true);
  assert.equal(canBreedMobWithItem('sheep', BlockId.Wheat), true);
  assert.equal(canBreedMobWithItem('pig', BlockId.Apple), true);
  assert.equal(canBreedMobWithItem('chicken', BlockId.WheatSeeds), true);
  assert.equal(canBreedMobWithItem('cow', BlockId.Bone), false);

  assert.equal(rollFishingCatch(() => 0.2).id, BlockId.RawFish);
  assert.equal(rollFishingCatch(() => 0.98).id, BlockId.GoldIngot);

  // 5. Bread crafting & Chicken/Fish furnace smelting
  const breadMatch = findMatchingRecipe(
    [
      BlockId.Wheat, BlockId.Wheat, BlockId.Wheat,
      null, null, null,
      null, null, null,
    ],
    3,
  );
  assert.equal(breadMatch?.output.id, BlockId.Bread);
  assert.ok(SMELT_RECIPES.some((r) => r.input === BlockId.RawChicken && r.output.id === BlockId.CookedChicken));
  assert.ok(SMELT_RECIPES.some((r) => r.input === BlockId.RawFish && r.output.id === BlockId.CookedFish));
});

test('Pillar 6: 3D BFS block-light propagation, hostile spawn light suppression, and chicken/wolf/spider animations & loot', () => {
  // 1. Block emissions & 3D BFS falloff around a placed Torch / Redstone Lamp
  assert.equal(getBlockEmission(BlockId.Glowstone), 15);
  assert.equal(getBlockEmission(BlockId.Lava), 15);
  assert.equal(getBlockEmission(BlockId.RedstoneLampOn), 15);
  assert.equal(getBlockEmission(BlockId.RedstoneLampOff), 0);
  assert.equal(getBlockEmission(BlockId.Torch), 14);

  const world = new VoxelWorld('light-seed');
  world.getChunk(0, 0);
  for (let dz = 4; dz <= 12; dz++) {
    for (let dx = 4; dx <= 12; dx++) {
      world.setBlock(dx, 48, dz, BlockId.Stone);
      world.setBlock(dx, 49, dz, BlockId.Air);
      world.setBlock(dx, 50, dz, BlockId.Air);
    }
  }
  world.setBlock(8, 49, 8, BlockId.Torch);

  const grid = computeChunkBlockLight(world, 0, 0);
  assert.equal(grid.sample(8, 49, 8), 14);
  assert.equal(grid.sample(9, 49, 8), 13);
  assert.equal(grid.sample(10, 49, 8), 12);
  assert.ok(grid.sample(11, 49, 8) === 11);

  // Hostile spawn suppression: lit areas (> 7) block hostile spawns; dark areas (<= 7) allow spawns
  const nearTorchLight = sampleWorldBlockLight(world, 9, 49, 8);
  assert.ok(nearTorchLight >= 12);
  assert.equal(canHostileSpawnAtLight(nearTorchLight), false);
  assert.equal(canHostileSpawnAtLight(4), true);

  // Block light warms vertex colors smoothly
  const [lr, lg, lb] = applyBlockLightTint(0.5, 0.5, 0.5, 14);
  assert.ok(lr > 0.7 && lr > lb, 'Torch block light should visibly brighten and warm vertex tint');

  // 2. New mobs (chicken, wolf, spider) loot tables and animation states
  assert.equal(isMobLootKind('chicken'), true);
  assert.equal(isMobLootKind('wolf'), true);
  assert.equal(isMobLootKind('spider'), true);
  assert.ok(rollMobLoot('chicken', () => 0.1).some((d) => d.id === BlockId.RawChicken));
  assert.ok(rollMobLoot('chicken', () => 0.1).some((d) => d.id === BlockId.Feather));
  assert.ok(rollMobLoot('spider', () => 0.1).some((d) => d.id === BlockId.SpiderString));

  for (const kind of ['chicken', 'wolf', 'spider'] as const) {
    const st = createMobAnimState(0, () => 0.5);
    const pose = stepMobAnimation(
      st,
      kind,
      { horizSpeed: 2.0, targetYaw: 0.4, distToPlayer: 6, angleToPlayer: 0.2, telegraphTimer: 0 },
      0.08,
      () => 0.5,
    );
    assert.ok(Number.isFinite(pose.bodyBobY) && Number.isFinite(pose.visualYaw));
  }
});

test('Pack 2: The End dimension (Stronghold Portal, Floating Island & Spires, Enderman Gaze, Ender Dragon & Crystals, Elytra & Fireworks)', () => {
  // 1. Eye of Ender, Firework Rocket & Purpur Block crafting recipes
  const eyeRecipe = findMatchingRecipe([BlockId.EnderPearl, BlockId.BlazeRod, null, null], 2);
  assert.equal(eyeRecipe?.output.id, BlockId.EyeOfEnder);
  assert.equal(eyeRecipe?.output.count, 2);

  const rocketRecipe = findMatchingRecipe([BlockId.Gunpowder, BlockId.Feather, null, null], 2);
  assert.equal(rocketRecipe?.output.id, BlockId.FireworkRocket);
  assert.ok((rocketRecipe?.output.count ?? 0) >= 3);

  const purpurRecipe = findMatchingRecipe(
    [BlockId.EndStone, BlockId.EndStone, BlockId.EndStone, BlockId.EndStone],
    2,
  );
  assert.equal(purpurRecipe?.output.id, BlockId.PurpurBlock);

  // 2. Elytra equips in the chestplate slot and toggles isWearingElytra
  let loadout = createEmptyArmorLoadout();
  assert.equal(isWearingElytra(loadout), false);
  const eq = equipArmorPiece(loadout, BlockId.Elytra);
  assert.ok(eq);
  assert.equal(eq.slot, 'chestplate');
  loadout = eq.nextLoadout;
  assert.equal(isWearingElytra(loadout), true);

  // 3. Overworld Stronghold End Portal Sanctuary & completing the 12-frame ring lights the 3x3 End Portal!
  const ow = new VoxelWorld('pack2-stronghold', 'overworld');
  ow.getChunk(2, 1);
  // Find the Stronghold End Portal Frame Y level around (STRONGHOLD_PORTAL_X, STRONGHOLD_PORTAL_Z)
  let portalY = -1;
  for (let y = 10; y < 50; y++) {
    if (ow.getBlock(STRONGHOLD_PORTAL_X, y, STRONGHOLD_PORTAL_Z + 2) === BlockId.EndPortalFrame) {
      portalY = y;
      break;
    }
  }
  assert.ok(portalY > 10, 'Overworld Stronghold generates an End Portal Frame ring');
  // Fill the 3 open front frames with Eyes of Ender -> 3rd Eye lights the 3x3 EndPortal!
  const r1 = placeEyeInPortalFrame(ow, STRONGHOLD_PORTAL_X - 1, portalY, STRONGHOLD_PORTAL_Z + 2);
  assert.equal(r1.slotted, true);
  assert.equal(r1.portalActivated, false);
  const r2 = placeEyeInPortalFrame(ow, STRONGHOLD_PORTAL_X, portalY, STRONGHOLD_PORTAL_Z + 2);
  assert.equal(r2.slotted, true);
  assert.equal(r2.portalActivated, false);
  const r3 = placeEyeInPortalFrame(ow, STRONGHOLD_PORTAL_X + 1, portalY, STRONGHOLD_PORTAL_Z + 2);
  assert.equal(r3.slotted, true);
  assert.equal(r3.portalActivated, true, 'Slotting the 12th Eye of Ender activates the 3x3 End Portal');
  assert.equal(ow.getBlock(STRONGHOLD_PORTAL_X, portalY, STRONGHOLD_PORTAL_Z), BlockId.EndPortal);

  // 4. The End floating End Stone island, Obsidian arrival platform, Bedrock Exit Fountain & 6 Obsidian Pillars
  const endWorld = new VoxelWorld('pack2-end', 'end');
  for (let dz = -2; dz <= 2; dz++) {
    for (let dx = -2; dx <= 2; dx++) {
      endWorld.getChunk(dx, dz);
    }
  }
  assert.equal(endWorld.getBiomeAt(0, 0), 'The End');
  assert.equal(endWorld.getBlock(0, END_ISLAND_BASE_Y, END_ARRIVAL_Z), BlockId.Obsidian, 'Safe Obsidian arrival deck');
  assert.equal(endWorld.getBlock(0, END_ISLAND_BASE_Y + 2, 0), BlockId.Bedrock, 'Central Bedrock Exit Fountain spine');
  assert.equal(endWorld.getBlock(8, END_ISLAND_BASE_Y, 8), BlockId.EndStone, 'Floating End Stone island terrain');
  const pillars = computeEndPillarPositions(END_ISLAND_BASE_Y);
  assert.equal(pillars.length, 6);
  for (const p of pillars) {
    assert.equal(endWorld.getBlock(p.x, p.topY + 1, p.z), BlockId.Bedrock, 'Obsidian spire topped with Bedrock pedestal');
    assert.equal(endWorld.getBlock(p.x, p.topY, p.z), BlockId.Obsidian, 'Obsidian spire shaft');
  }

  // 5. Enderman eye-contact gaze aggro triggers when looking directly at Enderman's eyes, ignores looking away
  assert.equal(
    isPlayerLookingAtEnderman(0, 26.6, 10, 0, 0, -1, 0, 24.2, 0),
    true,
    'Direct gaze at Enderman eyes provokes aggro',
  );
  assert.equal(
    isPlayerLookingAtEnderman(0, 26.6, 10, 1, 0, 0, 0, 24.2, 0),
    false,
    'Looking away does not provoke Enderman',
  );
  assert.equal(isMobLootKind('enderman'), true);
  assert.ok(rollMobLoot('enderman', () => 0.1).some((d) => d.id === BlockId.EnderPearl));

  // 6. Ender Dragon boss AI: End Crystals heal via beam, destroying crystal deals feedback damage, slaying opens Return Portal & Dragon Egg
  const dragon = createInitialEndDragonState(END_ISLAND_BASE_Y);
  assert.equal(dragon.hp, END_DRAGON_MAX_HP);
  assert.equal(dragon.crystals.length, 6);

  // Damage dragon, then verify nearby End Crystal heals it over time
  damageEnderDragon(dragon, 40);
  const hpAfterHit = dragon.hp;
  assert.equal(hpAfterHit, END_DRAGON_MAX_HP - 40);
  let healed = false;
  for (let i = 0; i < 40; i++) {
    stepEnderDragonState(dragon, 0.1, 0, END_ISLAND_BASE_Y + 1, 15, END_ISLAND_BASE_Y);
    if (dragon.hp > hpAfterHit) {
      healed = true;
      break;
    }
  }
  assert.equal(healed, true, 'Alive End Crystal heals wounded Ender Dragon via purple beam');
  assert.ok(dragon.healingCrystalId !== null);

  // Destroying the active healing crystal deals 10 HP feedback shock to the Dragon!
  const activeCrystalId = dragon.healingCrystalId!;
  const hpBeforeShock = dragon.hp;
  const shatter = destroyEndCrystal(dragon, activeCrystalId);
  assert.equal(shatter.destroyed, true);
  assert.equal(shatter.feedbackDamage, 10);
  assert.ok(dragon.hp <= hpBeforeShock - 10 + 1e-6);

  // Slay the Dragon -> transitions to dying -> dead -> defeatedJustNow triggers Return Portal & Dragon Egg!
  damageEnderDragon(dragon, 500);
  assert.equal(dragon.phase, 'dying');
  let defeatedEvent = false;
  for (let i = 0; i < 50; i++) {
    const step = stepEnderDragonState(dragon, 0.1, 0, END_ISLAND_BASE_Y + 1, 15, END_ISLAND_BASE_Y);
    if (step.defeatedJustNow) defeatedEvent = true;
  }
  assert.equal(defeatedEvent, true);
  assert.equal(dragon.phase, 'dead');
  activateEndReturnPortal(endWorld, END_ISLAND_BASE_Y);
  assert.equal(endWorld.getBlock(1, END_ISLAND_BASE_Y + 1, 1), BlockId.EndPortal, 'Return End Portal lights in fountain');
  assert.equal(endWorld.getBlock(0, END_ISLAND_BASE_Y + 4, 0), BlockId.DragonEgg, 'Dragon Egg trophy spawns atop fountain');

  // 7. Elytra aerodynamic gliding + Firework Rocket propulsion
  const glider = createInitialPlayerState(0, 48, 0, 0);
  glider.onGround = false;
  glider.vy = -4;
  // Pressing jump in mid-air while wearing Elytra deploys wings!
  stepPlayerPhysics(
    glider,
    {
      forward: 1,
      strafe: 0,
      jumpHeld: true,
      jumpJustPressed: true,
      sprint: false,
      sneak: false,
      creative: false,
      wearingElytra: true,
    },
    0.05,
    () => BlockId.Air,
  );
  assert.equal(glider.gliding, true, 'Mid-air jump while wearing Elytra engages gliding');
  const preGlideSpeed = Math.hypot(glider.vx, glider.vz);
  const glided = stepElytraGlide({ vx: glider.vx, vy: -6, vz: glider.vz }, 0, -0.3, 0.1);
  assert.ok(Math.hypot(glided.vx, glided.vz) > preGlideSpeed, 'Elytra converts descent into forward glide speed');

  const boosted = applyFireworkBoost(glided, 0, 0.25);
  assert.ok(Math.hypot(boosted.vx, boosted.vy, boosted.vz) >= 18, 'Firework Rocket boosts Elytra into high-speed flight');
  assert.equal(computeFireworkBurstColors(42).length, 3);
});

test('Expansion 1 & 2: Deep Caves (Sculk/Warden acoustic stealth & Sonic Boom), Amethyst/Ancient City worldgen, Conduit Power & Trident Channeling', () => {
  // 1. Sculk vibration stealth: sneaking footsteps are completely silent, sprinting/mining alert Warden
  assert.equal(getVibrationLoudness('step', true), 0);
  assert.ok(getVibrationLoudness('step', false) > 0);
  assert.ok(getVibrationLoudness('mine', false) > getVibrationLoudness('step', false));

  const wardenState = createWardenAcousticState();
  // Sneaking causes zero anger
  const sneakRes = stepWardenAcousticAlert(wardenState, { x: 0, y: 8, z: 0 }, 'step', true, 0.5);
  assert.equal(sneakRes.angerDelta, 0);
  assert.equal(wardenState.anger, 0);
  assert.equal(sneakRes.triggeredWardenSummon, false);

  // Repeated mining/explosions trigger Warden summon once anger >= 80
  stepWardenAcousticAlert(wardenState, { x: 4, y: 8, z: 4 }, 'explosion', false, 0.1);
  assert.equal(wardenState.spawned, false);
  const summonRes = stepWardenAcousticAlert(wardenState, { x: 4, y: 8, z: 4 }, 'explosion', false, 0.1);
  assert.equal(summonRes.triggeredWardenSummon, true);
  assert.equal(wardenState.spawned, true);

  // Sonic Boom pierces armor and has 18-block range cutoff
  assert.equal(computeSonicBoomDamage(20, 0), 0);
  const boomNoArmor = computeSonicBoomDamage(4, 0);
  const boomFullArmor = computeSonicBoomDamage(4, 20);
  assert.ok(boomNoArmor >= 6 && boomFullArmor >= 4 && boomFullArmor < boomNoArmor);

  // 2. Conduit Power requires submerged water + >= 8 Prismarine/SeaLantern ring blocks
  const cWorld = new VoxelWorld('conduit-test', 'overworld');
  const ch = cWorld.getChunk(0, 0);
  ch.blocks.fill(BlockId.Water);
  const getC = (x: number, y: number, z: number) => cWorld.getBlock(x, y, z);
  cWorld.setBlock(8, 20, 8, BlockId.Conduit);
  assert.equal(computeConduitPower(getC, 8, 20, 8).active, false);
  // Build prismarine frame at distance 2 around (8, 20, 8)
  for (let dx = -2; dx <= 2; dx++) {
    cWorld.setBlock(8 + dx, 18, 8, BlockId.Prismarine);
    cWorld.setBlock(8 + dx, 22, 8, BlockId.SeaLantern);
  }
  const activeConduit = computeConduitPower(getC, 8, 20, 8);
  assert.equal(activeConduit.submerged, true);
  assert.ok(activeConduit.frameBlocks >= 10);
  assert.equal(activeConduit.active, true);
  assert.ok(activeConduit.range >= 20);

  // 3. Trident throw velocity & Channeling lightning only in Overworld rain
  const dryThrow = computeTridentThrow(1, 0, 0, false);
  const wetThrow = computeTridentThrow(1, 0, 0, true);
  assert.ok(dryThrow.vx > wetThrow.vx && dryThrow.damage >= 11);
  assert.equal(shouldTriggerChannelingLightning('rain', 'overworld'), true);
  assert.equal(shouldTriggerChannelingLightning('clear', 'overworld'), false);
  assert.equal(shouldTriggerChannelingLightning('rain', 'nether'), false);
  assert.equal(shouldTriggerChannelingLightning('rain', 'end'), false);

  // 4. World generation includes Deepslate at low y, Ancient City Sculk, Sunken Shipwreck & Ocean Monument
  const ow = new VoxelWorld('BLOCKCRAFT-42', 'overworld');
  const spawnChunk = ow.getChunk(0, 0);
  let hasDeepslate = false;
  for (let z = 0; z < 16; z++) {
    for (let x = 0; x < 16; x++) {
      for (let y = 2; y <= 12; y++) {
        if (ow.getBlock(x, y, z) === BlockId.Deepslate) hasDeepslate = true;
      }
    }
  }
  assert.ok(spawnChunk.blocks.length > 0);
  assert.equal(hasDeepslate, true, 'Deep layers (y <= 12) generate Deepslate');

  // Ancient City near (-36, 9, 28) -> chunk (-3, 1)
  ow.getChunk(-3, 1);
  let hasSculk = false;
  for (let z = 16; z < 32; z++) {
    for (let x = -48; x < -32; x++) {
      for (let y = 3; y <= 18; y++) {
        const b = ow.getBlock(x, y, z);
        if (b === BlockId.SculkBlock || b === BlockId.SculkSensor) hasSculk = true;
      }
    }
  }
  assert.equal(hasSculk, true, 'Ancient City chunk generates Sculk blocks/sensors');

  // Ocean Monument near (-38, 14, -36) -> chunk (-3, -3)
  ow.getChunk(-3, -3);
  let hasPrismarine = false;
  for (let z = -48; z < -32; z++) {
    for (let x = -48; x < -32; x++) {
      for (let y = 6; y <= 26; y++) {
        const b = ow.getBlock(x, y, z);
        if (b === BlockId.Prismarine || b === BlockId.SeaLantern) hasPrismarine = true;
      }
    }
  }
  assert.equal(hasPrismarine, true, 'Ocean Monument chunk generates Prismarine/SeaLantern');
});

