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

export interface BlockInteractionHost {
  readonly camera: THREE.PerspectiveCamera;
  readonly world: VoxelWorld;
  readonly dimension: DimensionId;
  readonly mode: 'survival' | 'creative';
  readonly player: PlayerPhysicsState;
  readonly inventory: (InventorySlot | null)[];
  readonly selectedSlot: number;
  readonly currentTarget: VoxelHit | null;
  readonly maxHp: number;
  readonly maxHunger: number;
  readonly sound: AudioManager;
  readonly sky: SkySystem;
  readonly mobs: MobManager;
  readonly redstone: RedstoneEngine;
  readonly fluids: FluidSimulation;
  readonly endBoss: EndBossRenderer;
  readonly avatar: PlayerAvatarRig;
  readonly particleSystem: VoxelParticleSystem;
  readonly vehicleSystem: VehicleSystem;
  readonly horseSystem: HorseRidingSystem;
  readonly campfireJukebox: CampfireJukeboxSystem;
  readonly multiplayer: MultiplayerClient | null;
  readonly remoteBlockApplying: boolean;
  readonly boundGetBlock: (x: number, y: number, z: number) => BlockId;

  readonly ridingHorseId: number | null;
  readonly ridingMinecartId: number | null;
  readonly ridingBoatId: number | null;

  getHp(): number;
  setHp(hp: number): void;
  getHunger(): number;
  setHunger(hunger: number): void;
  getArmor(): ArmorLoadout;
  setArmor(loadout: ArmorLoadout): void;
  readonly armorEnchants: Partial<Record<ArmorSlot, Partial<Record<EnchantmentId, number>>>>;
  getStatusEffects(): ActiveStatusEffect[];
  setStatusEffects(effects: ActiveStatusEffect[]): void;
  setSwingTimer(t: number): void;
  setCustomSpawn(pos: { x: number; y: number; z: number }): void;
  setConduitActive(active: boolean): void;
  incrementBlocksPlaced(): number;

  dismountHorse(): void;
  dismountMinecart(): void;
  dismountBoat(): void;
  openTrade(): void;
  openChest(x: number, y: number, z: number): void;
  openEnchantingTable(x: number, y: number, z: number): void;
  openInventory(craftingTable: boolean): void;
  openFurnace(): void;
  openAnvil(): void;
  openBeacon(x: number, y: number, z: number): void;
  openSmithing(): void;
  openBrewingStand(x: number, y: number, z: number): void;
  awakenCryptAltar(x: number, y: number, z: number): void;
  throwSplashPotion(kind: 'harming' | 'healing'): void;
  onPotionConsumed(): void;
  checkWitherSummonAt(x: number, y: number, z: number): void;

  updateHeldViewmodel(): void;
  wearSelectedSlotDurability(amount: number): void;
  spawnParticles(x: number, y: number, z: number, color: string, count: number): void;
  spawnDrop(id: BlockId, count: number, x: number, y: number, z: number): void;
  spawnMinecart(x: number, y: number, z: number, yaw: number): void;
  spawnBoat(x: number, y: number, z: number, yaw: number): void;
  spawnArrow(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    owner: 'player' | 'mob',
    kind: 'arrow' | 'pearl',
    damage: number,
  ): void;
  shootArrow(charge?: number): void;
  throwEnderPearl(): void;
  igniteTnt(x: number, y: number, z: number): void;
  startPillagerRaid(): void;
  handleMobKilled(mob: MobEntity): void;
  markLightAreaDirty(x: number, z: number): void;
  applyRedstoneResult(res: RedstoneEvalResult): void;
  stopActiveJukebox(dropDisc: boolean): void;
  syncBeaconAt(x: number, y: number, z: number): void;
  refreshBeaconsNear(x: number, y: number, z: number): void;
  triggerAcousticVibration(
    x: number,
    y: number,
    z: number,
    kind: 'step' | 'sprint' | 'place' | 'mine' | 'projectile' | 'explosion',
  ): void;
  settleGravityAt(x: number, y: number, z: number): void;
  addXp(amount: number): void;
  unlockAdvancement(id: AdvancementId): void;
  showToast(msg: string): void;
  emitHud(force: boolean): void;
}

/**
 * Executes all right-click / use-item / functional-block / block-placement interactions
 * cleanly outside MinecraftEngine's main orchestrator.
 */
