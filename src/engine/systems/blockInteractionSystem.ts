import * as THREE from 'three/webgpu';
import type { AdvancementId } from '../../game/advancements';
import {
  type ArmorLoadout,
  type ArmorSlot,
  equipArmorPiece,
  getArmorStats,
  isWearingElytra,
} from '../../game/armor';
import {
  BlockId,
  getItemDef,
  isGravityBlock,
  toggleDoorBlock,
} from '../../game/blocks';
import {
  addItemToInventory,
  consumeSlotItem,
  countItemInInventory,
  type InventorySlot,
  removeItemsFromInventory,
} from '../../game/crafting';
import { type DimensionId, igniteNetherPortalAt } from '../../game/dimensions';
import {
  type ActiveStatusEffect,
  type EnchantmentId,
  upsertStatusEffect,
} from '../../game/enchanting';
import {
  applyFireworkBoost,
  computeFireworkBurstColors,
  placeEyeInPortalFrame,
  STRONGHOLD_PORTAL_X,
  STRONGHOLD_PORTAL_Z,
} from '../../game/endDimension';
import {
  computeConduitPower,
  computeTridentThrow,
  rollPiglinBarter,
  shouldTriggerChannelingLightning,
} from '../../game/expansions';
import {
  canTillBlock,
  isHoeItem,
  resolveLiquidReaction,
  rollFishingCatch,
} from '../../game/farming';
import type { FluidSimulation } from '../../game/fluids';
import { tItemName } from '../../game/i18n';
import {
  getCampfireCookResult,
  getMusicDiscInfo,
  isMusicDisc,
} from '../../game/jukebox';
import { getBlockEmission } from '../../game/lighting';
import {
  blockIntersectsPlayer,
  PLAYER_EYE_HEIGHT,
  type PlayerPhysicsState,
} from '../../game/physics';
import { isRailBlock } from '../../game/rails';
import { raycastVoxel, type VoxelHit } from '../../game/raycast';
import {
  facingFromLook,
  isPistonBlock,
  type RedstoneEngine,
  type RedstoneEvalResult,
} from '../../game/redstone';
import type { VoxelWorld } from '../../game/world';
import type { AudioManager } from '../audio';
import type { EndBossRenderer } from '../endBoss';
import type { MobEntity, MobManager } from '../mobs';
import type { MultiplayerClient } from '../multiplayerClient';
import type { VoxelParticleSystem } from '../particles';
import type { PlayerAvatarRig } from '../playerAvatar';
import type { SkySystem } from '../sky';
import type { CampfireJukeboxSystem } from './campfireJukeboxSystem';
import type { HorseRidingSystem } from './horseSystem';
import type { VehicleSystem } from './vehicleSystem';

const _camDir = new THREE.Vector3();

export const CARDINAL_LIQUID_DIRS: readonly [number, number, number][] = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];

export type { BlockInteractionHost } from './blockInteractionParts/blockInteractionTypes';
import type { BlockInteractionHost } from './blockInteractionParts/blockInteractionTypes';
import { executeFunctionalAndItemActions } from './blockInteractionParts/blockInteractionFunctional';

export function executeRightClickAction(h: BlockInteractionHost): void {
  const heldStack = h.inventory[h.selectedSlot];
  const heldId = heldStack?.id ?? null;

  // 0. Dismount active vehicle or mount nearby Boat / Minecart
  if (h.ridingHorseId !== null) {
    h.dismountHorse();
    return;
  }
  if (h.ridingMinecartId !== null) {
    h.dismountMinecart();
    return;
  }
  if (h.ridingBoatId !== null) {
    h.dismountBoat();
    return;
  }
  const mountedVehicle = h.vehicleSystem.tryMountNearby(h.player);
  if (mountedVehicle === 'minecart') {
    h.sound.playMinecartClick();
    h.showToast('Вы сели в вагонетку · W/S — ехать, C или Shift — выйти');
    h.emitHud(true);
    return;
  }
  if (mountedVehicle === 'boat') {
    h.showToast('Вы сели в лодку · WASD — грести, Shift/Пробел — выйти');
    h.emitHud(true);
    return;
  }

  // 1. Interact with mobs: Mount Horse, Trade with Villager, Piglin Barter, Tame/Heal Wolf, or Breed
  {
    h.camera.getWorldDirection(_camDir);
    const eyeY = h.player.y + (h.player.sneaking ? PLAYER_EYE_HEIGHT - 0.22 : PLAYER_EYE_HEIGHT);
    const hitMob = h.mobs.hitTestRay(
      h.player.x,
      eyeY,
      h.player.z,
      _camDir.x,
      _camDir.y,
      _camDir.z,
      4.4,
    );
    if (hitMob) {
      if (hitMob.kind === 'horse') {
        if (!hitMob.tamed) {
          hitMob.tamed = true;
          if (heldId === BlockId.Saddle && h.mode === 'survival') {
            consumeSlotItem(h.inventory, h.selectedSlot, 1);
            h.updateHeldViewmodel();
          }
        }
        if (hitMob.saddleMesh) hitMob.saddleMesh.visible = true;
        h.horseSystem.mount(hitMob, h.player);
        h.sound.playHorseNeigh();
        h.spawnParticles(hitMob.x, hitMob.y + 1.3, hitMob.z, '#facc15', 10);
        h.unlockAdvancement('saddle_up');
        h.showToast('Вы оседлали лошадь! WASD — скакать · Зажмите Пробел — прыжок · C — слезть');
        h.emitHud(true);
        return;
      }
      if (hitMob.kind === 'villager') {
        h.openTrade();
        return;
      }
      if (hitMob.kind === 'piglin' && heldId === BlockId.GoldIngot) {
        if (h.mode === 'survival') {
          consumeSlotItem(h.inventory, h.selectedSlot, 1);
          h.updateHeldViewmodel();
        }
        const reward = rollPiglinBarter();
        h.spawnDrop(reward.id, reward.count, hitMob.x, hitMob.y + 1.1, hitMob.z);
        h.sound.playPickup();
        h.setSwingTimer(0.22);
        h.spawnParticles(hitMob.x, hitMob.y + 1.2, hitMob.z, '#facc15', 14);
        h.showToast(`Пиглин обменял золото на ${reward.count}× ${tItemName(reward.id)}!`);
        h.emitHud(true);
        return;
      }
      if (heldId !== null) {
        const mobAction = h.mobs.tryInteractWithMob(hitMob, heldId);
        if (mobAction) {
          if (mobAction.consumed && h.mode === 'survival') {
            consumeSlotItem(h.inventory, h.selectedSlot, 1);
            h.updateHeldViewmodel();
          }
          h.setSwingTimer(0.22);
          h.sound.playPickup();
          h.spawnParticles(hitMob.x, hitMob.y + 1.0, hitMob.z, '#ff66a3', 12);
          if (mobAction.outcome === 'tamed') {
            h.addXp(0.45);
            h.showToast('Волк приручён! Верный спутник будет следовать за вами и защищать.');
          } else if (mobAction.outcome === 'healed') {
            h.showToast('Приручённый волк исцелён!');
          } else {
            h.addXp(0.25);
            h.showToast('Родился детёныш!');
          }
          h.emitHud(true);
          return;
        }
      }
    }
  }

  // 1a. Place Minecart directly onto Rail or Powered Rail
  if (heldId === BlockId.Minecart && h.currentTarget && isRailBlock(h.currentTarget.blockId)) {
    const rx = h.currentTarget.x + 0.5;
    const ry = h.currentTarget.y + 0.08;
    const rz = h.currentTarget.z + 0.5;
    h.spawnMinecart(rx, ry, rz, h.player.yaw);
    if (h.mode === 'survival') {
      consumeSlotItem(h.inventory, h.selectedSlot, 1);
      h.updateHeldViewmodel();
    }
    h.sound.playMinecartClick();
    h.setSwingTimer(0.22);
    h.unlockAdvancement('iron_rails');
    h.showToast('Вагонетка установлена на рельсы! ПКМ по вагонетке — сесть.');
    h.emitHud(true);
    return;
  }

  // 1b. Flint & Steel: Ignite TNT or Nether Portal on Obsidian
  if (heldId === BlockId.FlintAndSteel && h.currentTarget) {
    const tx = h.currentTarget.x;
    const ty = h.currentTarget.y;
    const tz = h.currentTarget.z;
    if (h.currentTarget.blockId === BlockId.TNT) {
      h.igniteTnt(tx, ty, tz);
      h.wearSelectedSlotDurability(1);
      return;
    }
    if (h.currentTarget.blockId === BlockId.Obsidian) {
      const res = igniteNetherPortalAt(h.world, tx, ty, tz);
      if (res.ignited) {
        h.markLightAreaDirty(tx, tz);
        h.wearSelectedSlotDurability(1);
        h.sound.playAdvancement();
        h.spawnParticles(res.center.x, res.center.y, res.center.z, '#c084fc', 24);
        h.setSwingTimer(0.24);
        h.showToast(
          res.frameBuilt
            ? 'Портал в Незер построен и зажжён! Войдите внутрь для перехода!'
            : 'Портал в Незер активирован! Войдите внутрь!',
        );
        h.emitHud(true);
        return;
      }
    }
    h.sound.playBlockPlace('stone');
    h.spawnParticles(tx + 0.5, ty + 1.0, tz + 0.5, '#fb923c', 6);
    h.showToast('Используйте огниво на обсидиане для портала в Незер или на динамите!');
    h.emitHud(true);
    return;
  }

  // 1c. Ender Pearl
  if (heldId === BlockId.EnderPearl) {
    h.throwEnderPearl();
    return;
  }

  // 1c-aqua. Trident throw (Loyalty return + Channeling lightning strike in rain)
  if (heldId === BlockId.Trident) {
    h.camera.getWorldDirection(_camDir);
    const eyeY = h.player.y + (h.player.sneaking ? PLAYER_EYE_HEIGHT - 0.22 : PLAYER_EYE_HEIGHT);
    const throwSpec = computeTridentThrow(_camDir.x, _camDir.y, _camDir.z, h.player.headInWater);
    h.spawnArrow(
      h.player.x + _camDir.x * 0.7,
      eyeY,
      h.player.z + _camDir.z * 0.7,
      throwSpec.vx,
      throwSpec.vy,
      throwSpec.vz,
      'player',
      'arrow',
      throwSpec.damage,
    );
    h.sound.playTridentThrow();
    h.setSwingTimer(0.24);
    h.wearSelectedSlotDurability(1);
    if (shouldTriggerChannelingLightning(h.sky.weather, h.dimension)) {
      const hitMob = h.mobs.hitTestRay(h.player.x, eyeY, h.player.z, _camDir.x, _camDir.y, _camDir.z, 26);
      if (hitMob) {
        h.sound.playLightningThunder();
        h.spawnParticles(hitMob.x, hitMob.y + 1.4, hitMob.z, '#7dd3fc', 26);
        const killed = h.mobs.damageMob(hitMob, 10, h.player.x, h.player.z);
        if (killed) h.handleMobKilled(hitMob);
        h.showToast('⚡ Громовержец! Молния поразила цель!');
      }
    }
    h.unlockAdvancement('aquatic_explorer');
    h.emitHud(true);
    return;
  }

  // 1c-xbow. Crossbow rapid high-velocity bolt
  if (heldId === BlockId.Crossbow) {
    const hasArrow = h.mode === 'creative' || countItemInInventory(h.inventory, BlockId.Arrow) > 0;
    if (!hasArrow) {
      h.showToast('Нужны стрелы для арбалета!');
      h.emitHud(true);
      return;
    }
    if (h.mode === 'survival') {
      removeItemsFromInventory(h.inventory, BlockId.Arrow, 1);
    }
    h.camera.getWorldDirection(_camDir);
    const eyeY = h.player.y + (h.player.sneaking ? PLAYER_EYE_HEIGHT - 0.22 : PLAYER_EYE_HEIGHT);
    h.spawnArrow(
      h.player.x + _camDir.x * 0.7,
      eyeY,
      h.player.z + _camDir.z * 0.7,
      _camDir.x * 34,
      _camDir.y * 34 + 0.6,
      _camDir.z * 34,
      'player',
      'arrow',
      9,
    );
    h.sound.playBowShoot();
    h.setSwingTimer(0.18);
    h.wearSelectedSlotDurability(1);
    h.emitHud(true);
    return;
  }

  // 1c-raid. Ominous Banner starts Pillager Raid
  if (heldId === BlockId.OminousBanner) {
    if (h.mode === 'survival') {
      consumeSlotItem(h.inventory, h.selectedSlot, 1);
      h.updateHeldViewmodel();
    }
    h.startPillagerRaid();
    return;
  }

  // 1c2. Eye of Ender: Slot into End Portal Frame or throw to guide toward Stronghold
  if (heldId === BlockId.EyeOfEnder) {
    if (h.currentTarget && h.currentTarget.blockId === BlockId.EndPortalFrame) {
      const res = placeEyeInPortalFrame(
        h.world,
        h.currentTarget.x,
        h.currentTarget.y,
        h.currentTarget.z,
      );
      if (res.slotted) {
        h.markLightAreaDirty(h.currentTarget.x, h.currentTarget.z);
        if (h.mode === 'survival') {
          consumeSlotItem(h.inventory, h.selectedSlot, 1);
          h.updateHeldViewmodel();
        }
        h.setSwingTimer(0.24);
        if (res.portalActivated) {
          h.sound.playEndPortalActivate();
          h.spawnParticles(
            h.currentTarget.x + 0.5,
            h.currentTarget.y + 1.0,
            h.currentTarget.z + 0.5,
            '#34d399',
            28,
          );
          h.showToast('Портал в Край активирован! Прыгайте внутрь, чтобы отправиться в Край!');
        } else {
          h.sound.playAdvancement();
          h.spawnParticles(
            h.currentTarget.x + 0.5,
            h.currentTarget.y + 1.0,
            h.currentTarget.z + 0.5,
            '#34d399',
            12,
          );
          h.showToast('Око Края вставлено в рамку портала!');
        }
        h.emitHud(true);
        return;
      }
    }
    const eyeY = h.player.y + (h.player.sneaking ? PLAYER_EYE_HEIGHT - 0.22 : PLAYER_EYE_HEIGHT);
    const destX = h.dimension === 'overworld' ? STRONGHOLD_PORTAL_X : 0;
    const destZ = h.dimension === 'overworld' ? STRONGHOLD_PORTAL_Z : 0;
    h.endBoss.spawnThrownEye(h.player.x, eyeY + 0.3, h.player.z, destX, destZ);
    if (h.mode === 'survival') {
      consumeSlotItem(h.inventory, h.selectedSlot, 1);
      h.updateHeldViewmodel();
    }
    h.setSwingTimer(0.22);
    h.sound.playSwing();
    h.showToast(
      h.dimension === 'overworld'
        ? `Око Края указывает путь к Крепости (${STRONGHOLD_PORTAL_X}, ${STRONGHOLD_PORTAL_Z})!`
        : 'Око Края летит к центральному фонтану Дракона!',
    );
    h.emitHud(true);
    return;
  }

  // 1c3. Firework Rocket: Elytra boost OR celebratory sky starburst
  if (heldId === BlockId.FireworkRocket) {
    h.camera.getWorldDirection(_camDir);
    const colors = computeFireworkBurstColors(Math.floor(performance.now()));
    const canElytraBoost = !h.player.onGround && (h.player.gliding || isWearingElytra(h.getArmor()));
    if (canElytraBoost) {
      h.player.gliding = true;
      h.player.flying = false;
      const boosted = applyFireworkBoost(h.player, h.player.yaw, h.player.pitch);
      h.player.vx = boosted.vx;
      h.player.vy = boosted.vy;
      h.player.vz = boosted.vz;
      h.endBoss.spawnFireworkRocket(
        h.player.x - _camDir.x * 0.8,
        h.player.y + 0.9,
        h.player.z - _camDir.z * 0.8,
        _camDir.x * 8,
        _camDir.y * 8 + 2,
        _camDir.z * 8,
        0.55,
        colors,
      );
      h.unlockAdvancement('sky_is_the_limit');
      h.sound.playFireworkLaunch();
      h.spawnParticles(h.player.x, h.player.y + 0.8, h.player.z, colors[0], 14);
      h.showToast('Ускорение фейерверком! Полёт на элитрах!');
    } else {
      const lx = h.currentTarget ? h.currentTarget.x + 0.5 : h.player.x + _camDir.x * 1.4;
      const ly = h.currentTarget ? h.currentTarget.y + 1.05 : h.player.y + 1.2;
      const lz = h.currentTarget ? h.currentTarget.z + 0.5 : h.player.z + _camDir.z * 1.4;
      h.endBoss.spawnFireworkRocket(
        lx,
        ly,
        lz,
        (Math.random() - 0.5) * 1.8,
        15.5,
        (Math.random() - 0.5) * 1.8,
        0.95,
        colors,
      );
      h.sound.playFireworkLaunch();
      h.spawnParticles(lx, ly, lz, '#fef08a', 8);
    }
    if (h.mode === 'survival') {
      consumeSlotItem(h.inventory, h.selectedSlot, 1);
      h.updateHeldViewmodel();
    }
    h.setSwingTimer(0.2);
    h.emitHud(true);
    return;
  }

  // 1d. Oak Boat: Place on water or ground
  if (heldId === BlockId.Boat) {
    h.camera.getWorldDirection(_camDir);
    const eyeY = h.player.y + (h.player.sneaking ? PLAYER_EYE_HEIGHT - 0.22 : PLAYER_EYE_HEIGHT);
    const hit = raycastVoxel(
      h.player.x,
      eyeY,
      h.player.z,
      _camDir.x,
      _camDir.y,
      _camDir.z,
      6.0,
      h.boundGetBlock,
      true,
    );
    if (hit) {
      const bx = hit.x + 0.5;
      const by = hit.y + (hit.blockId === BlockId.Water ? 0.85 : 1.02);
      const bz = hit.z + 0.5;
      h.spawnBoat(bx, by, bz, h.player.yaw);
      if (h.mode === 'survival') {
        consumeSlotItem(h.inventory, h.selectedSlot, 1);
        h.updateHeldViewmodel();
      }
      h.sound.playWaterSplash(false);
      h.setSwingTimer(0.22);
      h.showToast('Дубовая лодка спущена! ПКМ — сесть.');
      h.emitHud(true);
      return;
    }
  }

  // 1e. Golden Apple: Always edible with Regeneration + Fire Resistance
  if (heldId === BlockId.GoldenApple) {
    h.setHunger(h.maxHunger);
    h.setHp(Math.min(h.maxHp, h.getHp() + 8));
    let effects = upsertStatusEffect(h.getStatusEffects(), 'regeneration', 25);
    effects = upsertStatusEffect(effects, 'fire_resistance', 60);
    h.setStatusEffects(effects);
    if (h.mode === 'survival') {
      consumeSlotItem(h.inventory, h.selectedSlot, 1);
      h.updateHeldViewmodel();
    }
    h.sound.playEat();
    h.setSwingTimer(0.24);
    h.spawnParticles(h.player.x, h.player.y + 1.3, h.player.z, '#facc15', 14);
    h.showToast('Съедено Золотое яблоко! (+8 HP, Регенерация и Огнестойкость)');
    h.emitHud(true);
    return;
  }

  executeFunctionalAndItemActions(h);
}
