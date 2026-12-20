import { CARDINAL_LIQUID_DIRS } from '../blockInteractionSystem';
import * as THREE from 'three/webgpu';
import type { AdvancementId } from '../../../game/advancements';
import {
  type ArmorLoadout,
  type ArmorSlot,
  equipArmorPiece,
  getArmorStats,
  isWearingElytra,
} from '../../../game/armor';
import {
  BlockId,
  getItemDef,
  isGravityBlock,
  toggleDoorBlock,
} from '../../../game/blocks';
import {
  addItemToInventory,
  consumeSlotItem,
  countItemInInventory,
  type InventorySlot,
  removeItemsFromInventory,
} from '../../../game/crafting';
import { type DimensionId, igniteNetherPortalAt } from '../../../game/dimensions';
import {
  type ActiveStatusEffect,
  type EnchantmentId,
  upsertStatusEffect,
} from '../../../game/enchanting';
import {
  applyFireworkBoost,
  computeFireworkBurstColors,
  placeEyeInPortalFrame,
  STRONGHOLD_PORTAL_X,
  STRONGHOLD_PORTAL_Z,
} from '../../../game/endDimension';
import {
  computeConduitPower,
  computeTridentThrow,
  rollPiglinBarter,
  shouldTriggerChannelingLightning,
} from '../../../game/expansions';
import {
  canTillBlock,
  isHoeItem,
  resolveLiquidReaction,
  rollFishingCatch,
} from '../../../game/farming';
import type { FluidSimulation } from '../../../game/fluids';
import { tItemName } from '../../../game/i18n';
import {
  getCampfireCookResult,
  getMusicDiscInfo,
  isMusicDisc,
} from '../../../game/jukebox';
import { getBlockEmission } from '../../../game/lighting';
import {
  blockIntersectsPlayer,
  PLAYER_EYE_HEIGHT,
  type PlayerPhysicsState,
} from '../../../game/physics';
import { isRailBlock } from '../../../game/rails';
import { raycastVoxel, type VoxelHit } from '../../../game/raycast';
import {
  facingFromLook,
  isPistonBlock,
  type RedstoneEngine,
  type RedstoneEvalResult,
} from '../../../game/redstone';
import type { VoxelWorld } from '../../../game/world';
import type { AudioManager } from '../../audio';
import type { EndBossRenderer } from '../../endBoss';
import type { MobEntity, MobManager } from '../../mobs';
import type { MultiplayerClient } from '../../multiplayerClient';
import type { VoxelParticleSystem } from '../../particles';
import type { PlayerAvatarRig } from '../../playerAvatar';
import type { SkySystem } from '../../sky';
import type { CampfireJukeboxSystem } from '../campfireJukeboxSystem';
import type { HorseRidingSystem } from '../horseSystem';
import type { VehicleSystem } from '../vehicleSystem';
import type { BlockInteractionHost } from './blockInteractionTypes';

const _camDir = new THREE.Vector3();

export function executeFunctionalAndItemActions(h: BlockInteractionHost): void {
  const heldStack = h.inventory[h.selectedSlot] ?? null;
  const heldId = heldStack?.id ?? null;
  // 2. Interact with functional blocks
  if (h.currentTarget && !h.player.sneaking) {
    const targetId = h.currentTarget.blockId;
    const tx = h.currentTarget.x;
    const ty = h.currentTarget.y;
    const tz = h.currentTarget.z;

    const toggledDoor = toggleDoorBlock(targetId);
    if (toggledDoor !== null) {
      h.world.setBlock(tx, ty, tz, toggledDoor);
      h.sound.playDoorToggle(toggledDoor === BlockId.DoorOpen);
      h.setSwingTimer(0.2);
      h.emitHud(true);
      return;
    }

    if (targetId === BlockId.LeverOff || targetId === BlockId.LeverOn) {
      const nextLever = targetId === BlockId.LeverOff ? BlockId.LeverOn : BlockId.LeverOff;
      const powered = nextLever === BlockId.LeverOn;
      h.world.setBlock(tx, ty, tz, nextLever);
      const rsRes = h.redstone.evaluateRegion(h.world, [{ x: tx, y: ty, z: tz }]);
      h.applyRedstoneResult(rsRes);
      h.sound.playRedstoneClick(powered);
      h.spawnParticles(tx + 0.5, ty + 0.5, tz + 0.5, powered ? '#ef4444' : '#94a3b8', 8);
      h.setSwingTimer(0.2);
      h.showToast(
        rsRes.pistonEvents.length > 0
          ? `Рычаг ${powered ? 'ВКЛ' : 'ВЫКЛ'} · Поршень ${powered ? 'выдвинут' : 'задвинут'}`
          : `Рычаг ${powered ? 'ВКЛ' : 'ВЫКЛ'}`,
      );
      h.emitHud(true);
      return;
    }

    if (targetId === BlockId.StoneButton || targetId === BlockId.StoneButtonPressed) {
      const rsRes = h.redstone.pressButton(h.world, tx, ty, tz, 1.2);
      h.applyRedstoneResult(rsRes);
      h.sound.playRedstoneClick(true);
      h.spawnParticles(tx + 0.5, ty + 0.2, tz + 0.5, '#ef4444', 6);
      h.setSwingTimer(0.18);
      h.emitHud(true);
      return;
    }

    if (targetId === BlockId.Chest) {
      h.openChest(tx, ty, tz);
      return;
    }

    if (targetId === BlockId.EnchantingTable) {
      h.openEnchantingTable(tx, ty, tz);
      return;
    }

    if (targetId === BlockId.CraftingTable) {
      h.unlockAdvancement('benchmarking');
      h.openInventory(true);
      return;
    }
    if (targetId === BlockId.Furnace) {
      h.openFurnace();
      return;
    }
    if (targetId === BlockId.Bed) {
      h.setCustomSpawn({ x: tx + 0.5, y: ty + 1.05, z: tz + 0.5 });
      if (h.sky.isNight() || h.sky.getTimeLabel() === 'Sunset') {
        h.sky.timeOfDay = 0.08;
        h.sky.dayCount++;
        h.sky.setWeather('clear');
        h.setHp(Math.min(h.maxHp, h.getHp() + 6));
        for (let i = h.mobs.mobs.length - 1; i >= 0; i--) {
          if (h.mobs.mobs[i].hostile) {
            h.mobs.damageMob(h.mobs.mobs[i], 999, h.player.x, h.player.z);
          }
        }
        h.sound.playPickup();
        h.unlockAdvancement('sweet_dreams');
        h.showToast('Вы проспали до утра · Точка возрождения установлена!');
      } else {
        h.sound.playPickup();
        h.showToast('Точка возрождения установлена! Спать можно на закате или ночью.');
      }
      h.emitHud(true);
      return;
    }
    if (targetId === BlockId.Anvil) {
      h.openAnvil();
      return;
    }
    if (targetId === BlockId.Beacon) {
      h.openBeacon(tx, ty, tz);
      return;
    }
    if (targetId === BlockId.Campfire) {
      const cookedId = getCampfireCookResult(heldId);
      if (cookedId !== null) {
        if (h.mode === 'survival') {
          consumeSlotItem(h.inventory, h.selectedSlot, 1);
          h.updateHeldViewmodel();
        }
        h.campfireJukebox.enqueueCook(tx, ty, tz, cookedId, 3.0);
        h.sound.playCampfireSizzle();
        h.setSwingTimer(0.2);
        h.spawnParticles(tx + 0.5, ty + 0.55, tz + 0.5, '#fb923c', 10);
        h.showToast(`Жарка на костре: ${tItemName(cookedId)} (3с)...`);
      } else {
        h.showToast('Возьмите сырое мясо или рыбу, чтобы пожарить на костре!');
      }
      h.emitHud(true);
      return;
    }
    if (targetId === BlockId.Jukebox) {
      if (h.campfireJukebox.isJukeboxAt(tx, ty, tz)) {
        const info = getMusicDiscInfo(h.campfireJukebox.activeJukebox!.discId);
        h.stopActiveJukebox(true);
        h.sound.playPickup();
        h.showToast(`Извлечена пластинка: ${info ? info.title : 'Пластинка'}`);
        h.emitHud(true);
        return;
      }
      if (isMusicDisc(heldId)) {
        if (h.campfireJukebox.activeJukebox) {
          h.stopActiveJukebox(true);
        }
        if (h.mode === 'survival') {
          consumeSlotItem(h.inventory, h.selectedSlot, 1);
          h.updateHeldViewmodel();
        }
        h.campfireJukebox.startJukebox(tx, ty, tz, heldId);
        h.sound.startJukeboxTrack(heldId);
        const info = getMusicDiscInfo(heldId);
        h.setSwingTimer(0.22);
        h.unlockAdvancement('music_lover');
        h.spawnParticles(tx + 0.5, ty + 1.15, tz + 0.5, info?.accent ?? '#4ade80', 12);
        h.showToast(`Сейчас играет: ♪ ${info?.title ?? 'Пластинка'}`);
        h.emitHud(true);
        return;
      }
      h.showToast('Возьмите пластинку (Cat, Stal или Pigstep), чтобы включить проигрыватель!');
      h.emitHud(true);
      return;
    }
    if (targetId === BlockId.SmithingTable) {
      h.openSmithing();
      return;
    }
    if (targetId === BlockId.BrewingStand) {
      h.openBrewingStand(tx, ty, tz);
      return;
    }
    if (targetId === BlockId.DungeonAltar) {
      h.awakenCryptAltar(tx, ty, tz);
      return;
    }
    if (targetId === BlockId.RedstoneRepeater) {
      const nextDelay = h.redstone.cycleRepeaterDelay(tx, ty, tz);
      const rsRes = h.redstone.evaluateRegion(h.world, [{ x: tx, y: ty, z: tz }]);
      h.applyRedstoneResult(rsRes);
      h.sound.playRedstoneClick(true);
      h.showToast(`Повторитель: задержка ${nextDelay} тик.`);
      h.emitHud(true);
      return;
    }
    if (targetId === BlockId.NoteBlock) {
      const pitch = h.redstone.cycleNoteBlockPitch(tx, ty, tz);
      h.sound.playNoteBlock(pitch, 'harp');
      h.spawnParticles(tx + 0.5, ty + 1.1, tz + 0.5, '#f472b6', 8);
      h.showToast(`Нотный блок: тон ${pitch}`);
      h.emitHud(true);
      return;
    }
    if (targetId === BlockId.Conduit) {
      const power = computeConduitPower(h.boundGetBlock, tx, ty, tz);
      if (power.active) {
        h.setConduitActive(true);
        h.setStatusEffects(upsertStatusEffect(h.getStatusEffects(), 'conduit_power', 45));
        h.sound.playBeaconActivate();
        h.unlockAdvancement('aquatic_explorer');
        h.showToast(`Морской проводник активен! (Рамка: ${power.frameBlocks} блоков, радиус ${power.range}м)`);
      } else {
        h.showToast(`Окружите проводник водой и призмарином (${power.frameBlocks}/8)`);
      }
      h.emitHud(true);
      return;
    }
    if (targetId === BlockId.TNT) {
      h.igniteTnt(tx, ty, tz);
      return;
    }
  }

  // 3. Drink or Throw Potions (all 9 v4.1 elixirs & splash potions)
  if (heldId !== null) {
    const heldDef = getItemDef(heldId);
    if (heldDef.potionEffect) {
      if (heldDef.potionEffect === 'splash_harming') {
        h.throwSplashPotion('harming');
      } else if (heldDef.potionEffect === 'splash_healing') {
        h.throwSplashPotion('healing');
      } else if (heldDef.potionEffect === 'healing') {
        h.setHp(Math.min(h.maxHp, h.getHp() + 8));
        h.showToast('Выпито Зелье исцеления (+8 HP)');
      } else if (heldDef.potionEffect === 'swiftness') {
        h.setStatusEffects(upsertStatusEffect(h.getStatusEffects(), 'swiftness', 60));
        h.showToast('Эффект Скорости на 60с!');
      } else if (heldDef.potionEffect === 'regeneration') {
        h.setStatusEffects(upsertStatusEffect(h.getStatusEffects(), 'regeneration', 35));
        h.showToast('Эффект Регенерации на 35с!');
      } else if (heldDef.potionEffect === 'fire_resistance') {
        h.setStatusEffects(upsertStatusEffect(h.getStatusEffects(), 'fire_resistance', 90));
        h.showToast('Эффект Огнестойкости на 90с!');
      } else if (heldDef.potionEffect === 'night_vision') {
        h.setStatusEffects(upsertStatusEffect(h.getStatusEffects(), 'night_vision', 120));
        h.showToast('Эффект Ночного зрения на 120с!');
      } else if (heldDef.potionEffect === 'jump_boost') {
        h.setStatusEffects(upsertStatusEffect(h.getStatusEffects(), 'jump_boost', 60));
        h.showToast('Эффект Прыгучести на 60с!');
      } else if (heldDef.potionEffect === 'strength') {
        h.setStatusEffects(upsertStatusEffect(h.getStatusEffects(), 'strength', 60));
        h.showToast('Эффект Силы (+60% урона) на 60с!');
      }
      if (h.mode === 'survival') {
        consumeSlotItem(h.inventory, h.selectedSlot, 1);
        h.updateHeldViewmodel();
      }
      h.onPotionConsumed();
      h.sound.playEat();
      h.setSwingTimer(0.24);
      h.spawnParticles(h.player.x, h.player.y + 1.3, h.player.z, heldDef.particleColor, 10);
      h.emitHud(true);
      return;
    }
  }

  // 4. Cast Fishing Rod into Water
  if (heldId === BlockId.FishingRod) {
    h.camera.getWorldDirection(_camDir);
    const eyeY = h.player.y + (h.player.sneaking ? PLAYER_EYE_HEIGHT - 0.22 : PLAYER_EYE_HEIGHT);
    const liquidHit = raycastVoxel(
      h.player.x,
      eyeY,
      h.player.z,
      _camDir.x,
      _camDir.y,
      _camDir.z,
      6.5,
      h.boundGetBlock,
      true,
    );
    if (liquidHit && liquidHit.blockId === BlockId.Water) {
      const caught = rollFishingCatch();
      const added = addItemToInventory(h.inventory, caught.id, caught.count);
      if (added < caught.count) {
        h.spawnDrop(caught.id, caught.count - added, h.player.x, h.player.y + 1.1, h.player.z);
      }
      h.wearSelectedSlotDurability(1);
      h.addXp(0.3);
      h.sound.playWaterSplash(true);
      h.spawnParticles(liquidHit.x + 0.5, liquidHit.y + 0.95, liquidHit.z + 0.5, '#60a5fa', 12);
      h.setSwingTimer(0.24);
      h.showToast(`Улов: ${tItemName(caught.id)}!`);
      h.emitHud(true);
    } else {
      h.showToast('Наведитесь на воду, чтобы забросить удочку');
      h.emitHud(true);
    }
    return;
  }

  // 5. Buckets: Scoop Water/Lava or Place Liquid with Obsidian/Cobblestone chemistry
  if (heldId === BlockId.BucketEmpty) {
    h.camera.getWorldDirection(_camDir);
    const eyeY = h.player.y + (h.player.sneaking ? PLAYER_EYE_HEIGHT - 0.22 : PLAYER_EYE_HEIGHT);
    const liquidHit = raycastVoxel(
      h.player.x,
      eyeY,
      h.player.z,
      _camDir.x,
      _camDir.y,
      _camDir.z,
      5.5,
      h.boundGetBlock,
      true,
    );
    if (liquidHit && (liquidHit.blockId === BlockId.Water || liquidHit.blockId === BlockId.Lava)) {
      const scooped = liquidHit.blockId;
      h.world.setBlock(liquidHit.x, liquidHit.y, liquidHit.z, BlockId.Air);
      h.fluids.onBlockChanged(h.world, liquidHit.x, liquidHit.y, liquidHit.z);
      if (scooped === BlockId.Lava) {
        h.markLightAreaDirty(liquidHit.x, liquidHit.z);
      }
      const filledBucket = scooped === BlockId.Lava ? BlockId.LavaBucket : BlockId.WaterBucket;
      if (h.mode === 'survival') {
        if (heldStack && heldStack.count > 1) {
          consumeSlotItem(h.inventory, h.selectedSlot, 1);
          addItemToInventory(h.inventory, filledBucket, 1);
        } else {
          h.inventory[h.selectedSlot] = { id: filledBucket, count: 1 };
        }
        h.updateHeldViewmodel();
      }
      h.sound.playWaterSplash(true);
      h.setSwingTimer(0.22);
      h.showToast(scooped === BlockId.Lava ? 'Набрано ведро лавы!' : 'Набрано ведро воды!');
      h.emitHud(true);
    }
    return;
  }

  if ((heldId === BlockId.WaterBucket || heldId === BlockId.LavaBucket) && h.currentTarget) {
    const px = h.currentTarget.x + h.currentTarget.nx;
    const py = h.currentTarget.y + h.currentTarget.ny;
    const pz = h.currentTarget.z + h.currentTarget.nz;
    if (py >= 1 && py < 63) {
      const liquidId = heldId === BlockId.LavaBucket ? BlockId.Lava : BlockId.Water;
      let reacted: BlockId | null = null;
      for (let i = 0; i < CARDINAL_LIQUID_DIRS.length; i++) {
        const [dx, dy, dz] = CARDINAL_LIQUID_DIRS[i];
        const nid = h.world.getBlock(px + dx, py + dy, pz + dz);
        const rxn = resolveLiquidReaction(liquidId, nid);
        if (rxn !== null) {
          h.world.setBlock(px + dx, py + dy, pz + dz, rxn);
          h.fluids.onBlockChanged(h.world, px + dx, py + dy, pz + dz);
          h.markLightAreaDirty(px + dx, pz + dz);
          reacted = rxn;
        }
      }
      if (reacted !== null) {
        h.spawnParticles(px + 0.5, py + 0.6, pz + 0.5, '#cbd5e1', 16);
        h.sound.playSteamHiss();
        h.unlockAdvancement('hydrodynamics');
        h.showToast(`Реакция жидкостей: получен ${tItemName(reacted)}!`);
      } else {
        h.fluids.placeSource(h.world, px, py, pz, liquidId);
        if (liquidId === BlockId.Lava) {
          h.markLightAreaDirty(px, pz);
        }
        h.sound.playWaterSplash(false);
      }
      if (h.mode === 'survival') {
        h.inventory[h.selectedSlot] = { id: BlockId.BucketEmpty, count: 1 };
        h.updateHeldViewmodel();
      }
      h.setSwingTimer(0.22);
      h.emitHud(true);
    }
    return;
  }

  // 6. Till Grass/Dirt into Farmland with a Hoe
  if (heldId !== null && isHoeItem(heldId) && h.currentTarget) {
    const tx = h.currentTarget.x;
    const ty = h.currentTarget.y;
    const tz = h.currentTarget.z;
    const above = h.world.getBlock(tx, ty + 1, tz);
    if (canTillBlock(h.currentTarget.blockId, above)) {
      h.world.setBlock(tx, ty, tz, BlockId.Farmland);
      h.wearSelectedSlotDurability(1);
      h.sound.playBlockPlace('grass');
      h.spawnParticles(tx + 0.5, ty + 1.0, tz + 0.5, '#6b4528', 8);
      h.setSwingTimer(0.22);
      h.emitHud(true);
      return;
    }
  }

  // 7. Plant Wheat Seeds on Farmland
  if (heldId === BlockId.WheatSeeds && h.currentTarget) {
    const tx = h.currentTarget.x;
    const ty = h.currentTarget.y;
    const tz = h.currentTarget.z;
    if (h.currentTarget.blockId === BlockId.Farmland && h.world.getBlock(tx, ty + 1, tz) === BlockId.Air) {
      h.world.setBlock(tx, ty + 1, tz, BlockId.WheatStage0);
      if (h.mode === 'survival') {
        consumeSlotItem(h.inventory, h.selectedSlot, 1);
        h.updateHeldViewmodel();
      }
      h.sound.playBlockPlace('grass');
      h.spawnParticles(tx + 0.5, ty + 1.15, tz + 0.5, '#86efac', 6);
      h.setSwingTimer(0.2);
      h.emitHud(true);
      return;
    }
  }

  // Shoot Hunter Bow
  if (heldId === BlockId.Bow) {
    h.shootArrow();
    return;
  }

  // Quick-equip held armor piece (preserving enchantments)
  if (heldId !== null) {
    const armorStats = getArmorStats(heldId);
    if (armorStats) {
      const equipped = equipArmorPiece(h.getArmor(), heldId);
      if (equipped) {
        const prevEnchants = h.armorEnchants[equipped.slot];
        h.setArmor(equipped.nextLoadout);
        h.avatar.updateArmor(equipped.nextLoadout);
        h.armorEnchants[equipped.slot] = heldStack?.enchants ? { ...heldStack.enchants } : undefined;
        if (h.mode === 'survival') {
          h.inventory[h.selectedSlot] = equipped.previousId
            ? {
                id: equipped.previousId,
                count: 1,
                enchants: prevEnchants ? { ...prevEnchants } : undefined,
              }
            : null;
          h.updateHeldViewmodel();
        }
        h.setSwingTimer(0.2);
        h.sound.playPickup();
        const toughSuffix = armorStats.toughness > 0 ? `, +${armorStats.toughness} прочн.` : '';
        h.showToast(`Надето: ${tItemName(heldId)} (+${armorStats.defense} защ.${toughSuffix})`);
        h.emitHud(true);
        return;
      }
    }
  }

  // Eat food in Survival mode if hungry
  if (heldId !== null && h.mode === 'survival') {
    const def = getItemDef(heldId);
    if (def.foodRestore && h.getHunger() < h.maxHunger) {
      h.setHunger(Math.min(h.maxHunger, h.getHunger() + def.foodRestore));
      h.setHp(Math.min(h.maxHp, h.getHp() + (def.foodRestore >= 6 ? 4 : 2)));
      consumeSlotItem(h.inventory, h.selectedSlot, 1);
      h.sound.playEat();
      h.setSwingTimer(0.24);
      h.updateHeldViewmodel();
      h.emitHud(true);
      return;
    }
  }

  // Place block on adjacent face
  if (!h.currentTarget || heldId === null) return;
  const def = getItemDef(heldId);
  if (!def.isBlock) return;

  const px = h.currentTarget.x + h.currentTarget.nx;
  const py = h.currentTarget.y + h.currentTarget.ny;
  const pz = h.currentTarget.z + h.currentTarget.nz;

  if (py < 1 || py >= 63) return;
  if (def.solid && blockIntersectsPlayer(px, py, pz, h.player.x, h.player.y, h.player.z)) {
    return;
  }

  if (h.world.setBlock(px, py, pz, heldId)) {
    if (!h.remoteBlockApplying) {
      h.multiplayer?.sendBlockDelta(h.dimension, px, py, pz, heldId);
    }
    if (isPistonBlock(heldId)) {
      h.camera.getWorldDirection(_camDir);
      h.redstone.registerPiston(px, py, pz, facingFromLook(_camDir.x, _camDir.y, _camDir.z));
    } else if (heldId === BlockId.RedstoneRepeater) {
      h.camera.getWorldDirection(_camDir);
      h.redstone.registerRepeater(px, py, pz, facingFromLook(_camDir.x, 0, _camDir.z));
    } else if (heldId === BlockId.RedstoneObserver) {
      h.camera.getWorldDirection(_camDir);
      h.redstone.registerObserver(px, py, pz, facingFromLook(_camDir.x, _camDir.y, _camDir.z));
      h.unlockAdvancement('redstone_master');
    } else if (heldId === BlockId.Hopper || heldId === BlockId.Dispenser || heldId === BlockId.NoteBlock) {
      h.unlockAdvancement('redstone_master');
    }
    if (getBlockEmission(heldId) > 0) {
      h.markLightAreaDirty(px, pz);
    }
    if (heldId === BlockId.Beacon) {
      h.syncBeaconAt(px, py, pz);
    } else {
      h.refreshBeaconsNear(px, py, pz);
    }
    if (heldId === BlockId.WitherSkeletonSkull) {
      h.checkWitherSummonAt(px, py, pz);
    }
    h.fluids.onBlockChanged(h.world, px, py, pz);
    const rsPlaced = h.redstone.evaluateRegion(h.world, [{ x: px, y: py, z: pz }]);
    h.applyRedstoneResult(rsPlaced);
    const obsPlaced = h.redstone.notifyBlockChanged(h.world, px, py, pz);
    h.applyRedstoneResult(obsPlaced);
    h.triggerAcousticVibration(px + 0.5, py + 0.5, pz + 0.5, 'place');
    if (h.incrementBlocksPlaced() >= 10) {
      h.unlockAdvancement('master_builder');
    }
    h.setSwingTimer(0.2);
    const placeListener = {
      x: h.player.x,
      y: h.player.y + PLAYER_EYE_HEIGHT,
      z: h.player.z,
      yaw: h.player.yaw,
    };
    h.sound.playSpatial(
      placeListener,
      { x: px + 0.5, y: py + 0.5, z: pz + 0.5 },
      16,
      () => {
        if (heldId === BlockId.AmethystBlock || heldId === BlockId.AmethystCluster) {
          h.sound.playAmethystChime();
        } else {
          h.sound.playBlockPlace(def.sound);
        }
      },
      h.boundGetBlock,
    );
    h.particleSystem.emitBlockPlace(px, py, pz, heldId);
    if (isGravityBlock(heldId)) {
      h.settleGravityAt(px, py, pz);
    }
    if (h.mode === 'survival') {
      consumeSlotItem(h.inventory, h.selectedSlot, 1);
      h.updateHeldViewmodel();
    }
    h.emitHud(true);
  }
}
