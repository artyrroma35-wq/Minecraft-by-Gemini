import { BlockId, getItemDef } from './blocks';
import type { EnchantmentId } from './enchanting';

export interface ItemStack {
  id: BlockId;
  count: number;
  durability?: number;
  enchants?: Partial<Record<EnchantmentId, number>>;
  customName?: string;
}

export type InventorySlot = ItemStack | null;

export const HOTBAR_SIZE = 9;
export const INVENTORY_SIZE = 36; // 0..8 hotbar, 9..35 main inventory

export interface CraftingRecipe {
  id: string;
  name: string;
  /** Compact pattern rows where null is empty; e.g. 1x1, 2x2, or 3x3 */
  pattern: (BlockId | null)[][];
  /** If true, any ingredient arrangement with matching counts works */
  shapeless?: boolean;
  output: ItemStack;
  requiresTable: boolean;
}

const B = BlockId;

import { RECIPES_PART_1 } from './craftingParts/recipesPart1';
import { RECIPES_PART_2 } from './craftingParts/recipesPart2';
export const RECIPES: CraftingRecipe[] = [...RECIPES_PART_1, ...RECIPES_PART_2];

export interface SmeltRecipe {
  id: string;
  input: BlockId;
  output: ItemStack;
  xp: number;
  label: string;
}

export const SMELT_RECIPES: SmeltRecipe[] = [
  { id: 'smelt_pork', input: B.RawPorkchop, output: { id: B.CookedPorkchop, count: 1 }, xp: 0.2, label: 'Cooked Porkchop (+8 Food)' },
  { id: 'smelt_beef', input: B.RawBeef, output: { id: B.CookedBeef, count: 1 }, xp: 0.2, label: 'Steak (+8 Food)' },
  { id: 'smelt_chicken', input: B.RawChicken, output: { id: B.CookedChicken, count: 1 }, xp: 0.18, label: 'Roast Chicken (+6 Food)' },
  { id: 'smelt_fish', input: B.RawFish, output: { id: B.CookedFish, count: 1 }, xp: 0.18, label: 'Cooked Fish (+6 Food)' },
  { id: 'smelt_glass', input: B.Sand, output: { id: B.Glass, count: 1 }, xp: 0.12, label: 'Clear Glass' },
  { id: 'smelt_stone', input: B.Cobblestone, output: { id: B.Stone, count: 1 }, xp: 0.12, label: 'Smooth Stone' },
  { id: 'smelt_charcoal_oak', input: B.OakLog, output: { id: B.Coal, count: 1 }, xp: 0.16, label: 'Charcoal (Oak)' },
  { id: 'smelt_charcoal_birch', input: B.BirchLog, output: { id: B.Coal, count: 1 }, xp: 0.16, label: 'Charcoal (Birch)' },
  { id: 'smelt_charcoal_spruce', input: B.SpruceLog, output: { id: B.Coal, count: 1 }, xp: 0.16, label: 'Charcoal (Spruce)' },
  { id: 'smelt_iron', input: B.IronOre, output: { id: B.IronIngot, count: 1 }, xp: 0.35, label: 'Iron Ingot' },
  { id: 'smelt_gold', input: B.GoldOre, output: { id: B.GoldIngot, count: 1 }, xp: 0.45, label: 'Золотой слиток' },
  { id: 'smelt_quartz', input: B.QuartzOre, output: { id: B.Quartz, count: 2 }, xp: 0.3, label: 'Кварц Нижнего мира' },
  { id: 'smelt_ancient_debris', input: B.AncientDebris, output: { id: B.NetheriteScrap, count: 1 }, xp: 1.0, label: 'Незеритовый лом (+1.0 XP)' },
];

export const FUEL_PRIORITY: BlockId[] = [
  B.BlazeRod,
  B.Coal,
  B.OakPlanks,
  B.OakLog,
  B.BirchLog,
  B.SpruceLog,
  B.Stick,
];

export function findAvailableFuel(slots: InventorySlot[], excludeInput?: BlockId): BlockId | null {
  for (const fuelId of FUEL_PRIORITY) {
    const needed = fuelId === excludeInput ? 2 : 1;
    if (countItemInInventory(slots, fuelId) >= needed) {
      return fuelId;
    }
  }
  return null;
}

export function canSmeltRecipe(slots: InventorySlot[], recipe: SmeltRecipe): boolean {
  if (countItemInInventory(slots, recipe.input) < 1) return false;
  return findAvailableFuel(slots, recipe.input) !== null;
}

export function smeltRecipeOnce(slots: InventorySlot[], recipe: SmeltRecipe): { ok: boolean; fuelUsed: BlockId | null } {
  const fuel = findAvailableFuel(slots, recipe.input);
  if (!fuel || countItemInInventory(slots, recipe.input) < 1) {
    return { ok: false, fuelUsed: null };
  }
  removeItemsFromInventory(slots, recipe.input, 1);
  removeItemsFromInventory(slots, fuel, 1);
  addItemToInventory(slots, recipe.output.id, recipe.output.count);
  return { ok: true, fuelUsed: fuel };
}

export function createStarterInventory(creative: boolean): InventorySlot[] {
  const slots: InventorySlot[] = new Array(INVENTORY_SIZE).fill(null);
  if (creative) {
    slots[0] = { id: BlockId.Grass, count: 64 };
    slots[1] = { id: BlockId.Stone, count: 64 };
    slots[2] = { id: BlockId.OakPlanks, count: 64 };
    slots[3] = { id: BlockId.OakLog, count: 64 };
    slots[4] = { id: BlockId.Bricks, count: 64 };
    slots[5] = { id: BlockId.Glass, count: 64 };
    slots[6] = { id: BlockId.Torch, count: 64 };
    slots[7] = { id: BlockId.Glowstone, count: 64 };
    slots[8] = { id: BlockId.TNT, count: 64 };
  } else {
    slots[0] = { id: BlockId.WoodPickaxe, count: 1 };
    slots[1] = { id: BlockId.WoodAxe, count: 1 };
    slots[2] = { id: BlockId.WoodShovel, count: 1 };
    slots[3] = { id: BlockId.WoodSword, count: 1 };
    slots[4] = { id: BlockId.OakPlanks, count: 16 };
    slots[5] = { id: BlockId.Cobblestone, count: 12 };
    slots[6] = { id: BlockId.Torch, count: 8 };
    slots[7] = { id: BlockId.CraftingTable, count: 1 };
    slots[8] = { id: BlockId.Apple, count: 4 };
    // Starter armor pieces in backpack so Survival players can equip right away
    slots[9] = { id: BlockId.LeatherHelmet, count: 1 };
    slots[10] = { id: BlockId.IronChestplate, count: 1 };
  }
  return slots;
}

export function canAcceptItemInInventory(slots: InventorySlot[], id: BlockId): boolean {
  if (id === BlockId.Air) return false;
  const maxStack = getItemDef(id).stackSize;
  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i];
    if (!slot || (slot.id === id && slot.count < maxStack && !slot.enchants && slot.durability === undefined)) {
      return true;
    }
  }
  return false;
}

export function addItemToInventoryDetailed(
  slots: InventorySlot[],
  id: BlockId,
  count: number,
): { added: number; affectedSlots: number[] } {
  if (id === BlockId.Air || count <= 0) return { added: 0, affectedSlots: [] };
  const def = getItemDef(id);
  const maxStack = def.stackSize;
  let remaining = count;
  const affectedSlots: number[] = [];

  // First merge into existing plain stacks
  if (maxStack > 1) {
    for (let i = 0; i < slots.length && remaining > 0; i++) {
      const slot = slots[i];
      if (slot && slot.id === id && slot.count < maxStack && !slot.enchants && slot.durability === undefined) {
        const add = Math.min(remaining, maxStack - slot.count);
        slot.count += add;
        remaining -= add;
        affectedSlots.push(i);
      }
    }
  }

  // Then fill empty slots
  for (let i = 0; i < slots.length && remaining > 0; i++) {
    if (!slots[i]) {
      const add = Math.min(remaining, maxStack);
      const stack: ItemStack = { id, count: add };
      if (def.maxDurability) {
        stack.durability = def.maxDurability;
      }
      slots[i] = stack;
      remaining -= add;
      affectedSlots.push(i);
    }
  }

  return { added: count - remaining, affectedSlots };
}

export function addItemToInventory(slots: InventorySlot[], id: BlockId, count: number): number {
  return addItemToInventoryDetailed(slots, id, count).added;
}

export function countItemInInventory(slots: InventorySlot[], id: BlockId): number {
  let total = 0;
  for (const s of slots) {
    if (s && s.id === id) total += s.count;
  }
  return total;
}

export function removeItemsFromInventory(slots: InventorySlot[], id: BlockId, count: number): boolean {
  if (countItemInInventory(slots, id) < count) return false;
  let remaining = count;
  for (let i = 0; i < slots.length && remaining > 0; i++) {
    const slot = slots[i];
    if (slot && slot.id === id) {
      const take = Math.min(remaining, slot.count);
      slot.count -= take;
      remaining -= take;
      if (slot.count <= 0) {
        slots[i] = null;
      }
    }
  }
  return true;
}

export function consumeSlotItem(slots: InventorySlot[], slotIndex: number, amount = 1): boolean {
  const slot = slots[slotIndex];
  if (!slot || slot.count < amount) return false;
  slot.count -= amount;
  if (slot.count <= 0) {
    slots[slotIndex] = null;
  }
  return true;
}

/** Trims empty outer rows and columns from a square crafting grid */
function trimGrid(grid: (BlockId | null)[], gridSize: number): (BlockId | null)[][] {
  let minR = gridSize;
  let maxR = -1;
  let minC = gridSize;
  let maxC = -1;

  for (let r = 0; r < gridSize; r++) {
    for (let c = 0; c < gridSize; c++) {
      if (grid[r * gridSize + c] !== null) {
        if (r < minR) minR = r;
        if (r > maxR) maxR = r;
        if (c < minC) minC = c;
        if (c > maxC) maxC = c;
      }
    }
  }

  if (maxR < minR || maxC < minC) return [];

  const result: (BlockId | null)[][] = [];
  for (let r = minR; r <= maxR; r++) {
    const row: (BlockId | null)[] = [];
    for (let c = minC; c <= maxC; c++) {
      row.push(grid[r * gridSize + c]);
    }
    result.push(row);
  }
  return result;
}

export function findMatchingRecipe(
  grid: (BlockId | null)[],
  gridSize: 2 | 3,
): CraftingRecipe | null {
  const trimmed = trimGrid(grid, gridSize);
  if (trimmed.length === 0) return null;

  const flatCounts = new Map<BlockId, number>();
  let totalInputs = 0;
  for (const id of grid) {
    if (id !== null) {
      flatCounts.set(id, (flatCounts.get(id) ?? 0) + 1);
      totalInputs++;
    }
  }

  for (const recipe of RECIPES) {
    if (recipe.requiresTable && gridSize < 3) continue;

    if (recipe.shapeless) {
      const reqCounts = new Map<BlockId, number>();
      let reqTotal = 0;
      for (const row of recipe.pattern) {
        for (const id of row) {
          if (id !== null) {
            reqCounts.set(id, (reqCounts.get(id) ?? 0) + 1);
            reqTotal++;
          }
        }
      }
      if (reqTotal !== totalInputs || reqCounts.size !== flatCounts.size) continue;
      let match = true;
      for (const [id, cnt] of reqCounts.entries()) {
        if (flatCounts.get(id) !== cnt) {
          match = false;
          break;
        }
      }
      if (match) return recipe;
    } else {
      const pRows = recipe.pattern.length;
      const pCols = recipe.pattern[0].length;
      if (trimmed.length !== pRows || trimmed[0].length !== pCols) continue;
      let match = true;
      for (let r = 0; r < pRows && match; r++) {
        for (let c = 0; c < pCols; c++) {
          if (trimmed[r][c] !== recipe.pattern[r][c]) {
            match = false;
            break;
          }
        }
      }
      if (match) return recipe;
    }
  }

  return null;
}

export function getRecipeIngredients(recipe: CraftingRecipe): Map<BlockId, number> {
  const req = new Map<BlockId, number>();
  for (const row of recipe.pattern) {
    for (const id of row) {
      if (id !== null) {
        req.set(id, (req.get(id) ?? 0) + 1);
      }
    }
  }
  return req;
}

export function canQuickCraft(slots: InventorySlot[], recipe: CraftingRecipe, hasTable: boolean): boolean {
  if (recipe.requiresTable && !hasTable) return false;
  const req = getRecipeIngredients(recipe);
  for (const [id, count] of req.entries()) {
    if (countItemInInventory(slots, id) < count) return false;
  }
  return true;
}

export function quickCraftRecipe(
  slots: InventorySlot[],
  recipe: CraftingRecipe,
  hasTable: boolean,
): boolean {
  if (!canQuickCraft(slots, recipe, hasTable)) return false;
  const req = getRecipeIngredients(recipe);
  for (const [id, count] of req.entries()) {
    removeItemsFromInventory(slots, id, count);
  }
  addItemToInventory(slots, recipe.output.id, recipe.output.count);
  return true;
}
