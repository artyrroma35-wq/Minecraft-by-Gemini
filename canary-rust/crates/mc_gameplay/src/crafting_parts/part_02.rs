pub const SMELT_RECIPES: &[SmeltRecipe] = &[
    SmeltRecipe { input: BlockId::IRON_ORE, output: BlockId::IRON_INGOT, xp: 4 },
    SmeltRecipe { input: BlockId::GOLD_ORE, output: BlockId::GOLD_INGOT, xp: 6 },
    SmeltRecipe { input: BlockId::ANCIENT_DEBRIS, output: BlockId::NETHERITE_SCRAP, xp: 15 },
    SmeltRecipe { input: BlockId::SAND, output: BlockId::GLASS, xp: 2 },
    SmeltRecipe { input: BlockId::COBBLESTONE, output: BlockId::STONE, xp: 2 },
    SmeltRecipe { input: BlockId::OAK_LOG, output: BlockId::COAL, xp: 2 },
    SmeltRecipe { input: BlockId::RAW_PORKCHOP, output: BlockId::COOKED_PORKCHOP, xp: 3 },
    SmeltRecipe { input: BlockId::RAW_BEEF, output: BlockId::COOKED_BEEF, xp: 3 },
    SmeltRecipe { input: BlockId::RAW_CHICKEN, output: BlockId::COOKED_CHICKEN, xp: 3 },
    SmeltRecipe { input: BlockId::RAW_FISH, output: BlockId::COOKED_FISH, xp: 3 },
];

pub const FUEL_PRIORITY: &[BlockId] = &[
    BlockId::COAL,
    BlockId::OAK_PLANKS,
    BlockId::OAK_LOG,
    BlockId::BIRCH_LOG,
    BlockId::SPRUCE_LOG,
    BlockId::STICK,
];

pub const BREW_RECIPES: &[BrewRecipe] = &[
    BrewRecipe {
        base: BlockId::WATER_BUCKET,
        reagent: BlockId::GOLDEN_APPLE,
        output: BlockId::POTION_HEALING,
    },
    BrewRecipe {
        base: BlockId::WATER_BUCKET,
        reagent: BlockId::FEATHER,
        output: BlockId::POTION_SWIFTNESS,
    },
    BrewRecipe {
        base: BlockId::WATER_BUCKET,
        reagent: BlockId::GLOW_BERRIES,
        output: BlockId::POTION_REGEN,
    },
    BrewRecipe {
        base: BlockId::WATER_BUCKET,
        reagent: BlockId::BLAZE_ROD,
        output: BlockId::POTION_FIRE_RES,
    },
];

pub const SMITHING_RECIPES: &[SmithingRecipe] = &[
    SmithingRecipe { base: BlockId::DIAMOND_PICKAXE, addition: BlockId::NETHERITE_INGOT, output: BlockId::NETHERITE_PICKAXE },
    SmithingRecipe { base: BlockId::DIAMOND_SWORD, addition: BlockId::NETHERITE_INGOT, output: BlockId::NETHERITE_SWORD },
    SmithingRecipe { base: BlockId::DIAMOND_AXE, addition: BlockId::NETHERITE_INGOT, output: BlockId::NETHERITE_AXE },
    SmithingRecipe { base: BlockId::DIAMOND_SHOVEL, addition: BlockId::NETHERITE_INGOT, output: BlockId::NETHERITE_SHOVEL },
    SmithingRecipe { base: BlockId::DIAMOND_HELMET, addition: BlockId::NETHERITE_INGOT, output: BlockId::NETHERITE_HELMET },
    SmithingRecipe { base: BlockId::DIAMOND_CHESTPLATE, addition: BlockId::NETHERITE_INGOT, output: BlockId::NETHERITE_CHESTPLATE },
    SmithingRecipe { base: BlockId::DIAMOND_LEGGINGS, addition: BlockId::NETHERITE_INGOT, output: BlockId::NETHERITE_LEGGINGS },
    SmithingRecipe { base: BlockId::DIAMOND_BOOTS, addition: BlockId::NETHERITE_INGOT, output: BlockId::NETHERITE_BOOTS },
];

/// Creates a 36-slot starter inventory for survival or creative mode.
#[must_use]
pub fn create_starter_inventory(creative: bool) -> Vec<Option<InventorySlot>> {
    let mut slots: Vec<Option<InventorySlot>> = vec![None; INVENTORY_SIZE];
    if creative {
        let hotbar = [
            (BlockId::GRASS, 64),
            (BlockId::STONE, 64),
            (BlockId::OAK_PLANKS, 64),
            (BlockId::GLASS, 64),
            (BlockId::TORCH, 64),
            (BlockId::TNT, 64),
            (BlockId::DIAMOND_PICKAXE, 1),
            (BlockId::DIAMOND_SWORD, 1),
            (BlockId::FIREWORK_ROCKET, 64),
        ];
        for (i, &(id, count)) in hotbar.iter().enumerate() {
            slots[i] = Some(make_item_slot(id, count));
        }
    } else {
        slots[0] = Some(make_item_slot(BlockId::WOOD_PICKAXE, 1));
        slots[1] = Some(make_item_slot(BlockId::WOOD_SWORD, 1));
        slots[2] = Some(make_item_slot(BlockId::TORCH, 12));
        slots[3] = Some(make_item_slot(BlockId::BREAD, 4));
    }
    slots
}

#[must_use]
pub fn make_item_slot(id: BlockId, count: u32) -> InventorySlot {
    let max_dur = item_max_durability(id);
    if max_dur > 0 {
        InventorySlot::with_meta(
            id,
            count.min(item_max_stack(id)),
            ItemMeta {
                durability: Some(max_dur),
                max_durability: Some(max_dur),
                ..ItemMeta::default()
            },
        )
    } else {
        InventorySlot::new(id, count.min(item_max_stack(id)))
    }
}

/// Counts total items of `id` across all slots.
#[must_use]
pub fn count_item_in_inventory(slots: &[Option<InventorySlot>], id: BlockId) -> u32 {
    slots
        .iter()
        .flatten()
        .filter(|s| s.id == id)
        .map(|s| s.count)
        .sum()
}

/// Checks if at least 1 unit of `id` can fit into `slots`.
#[must_use]
pub fn can_accept_item_in_inventory(slots: &[Option<InventorySlot>], id: BlockId) -> bool {
    let max_stack = item_max_stack(id);
    slots.iter().any(|slot| match slot {
        None => true,
        Some(s) => s.id == id && s.meta.is_none() && s.count < max_stack,
    })
}

/// Adds up to `count` items into `slots`, returning the leftover count that did not fit.
pub fn add_item_to_inventory(
    slots: &mut [Option<InventorySlot>],
    id: BlockId,
    count: u32,
) -> u32 {
    if count == 0 || id == BlockId::AIR {
        return 0;
    }
    let max_stack = item_max_stack(id);
    let mut remaining = count;

    if max_stack > 1 {
        for slot in slots.iter_mut() {
            if remaining == 0 {
                break;
            }
            if let Some(s) = slot
                && s.id == id
                && s.meta.is_none()
                && s.count < max_stack
            {
                let add = remaining.min(max_stack - s.count);
                s.count += add;
                remaining -= add;
            }
        }
    }

    for slot in slots.iter_mut() {
        if remaining == 0 {
            break;
        }
        if slot.is_none() {
            let add = remaining.min(max_stack);
            *slot = Some(make_item_slot(id, add));
            remaining -= add;
        }
    }
    remaining
}

/// Removes exactly `count` items of `id` from `slots`; returns `false` without mutating if insufficient.
pub fn remove_items_from_inventory(
    slots: &mut [Option<InventorySlot>],
    id: BlockId,
    count: u32,
) -> bool {
    if count_item_in_inventory(slots, id) < count {
        return false;
    }
    let mut rem = count;
    for slot in slots.iter_mut() {
        if rem == 0 {
            break;
        }
        if let Some(s) = slot
            && s.id == id
        {
            let take = rem.min(s.count);
            s.count -= take;
            rem -= take;
            if s.count == 0 {
                *slot = None;
            }
        }
    }
    true
}

/// Consumes `amount` items from a specific slot index.
pub fn consume_slot_item(
    slots: &mut [Option<InventorySlot>],
    slot_index: usize,
    amount: u32,
) -> bool {
    let Some(slot) = slots.get_mut(slot_index) else {
        return false;
    };
    let Some(stack) = slot else {
        return false;
    };
    if stack.count < amount {
        return false;
    }
    stack.count -= amount;
    if stack.count == 0 {
        *slot = None;
    }
    true
}

/// Extracts ingredient totals for a recipe.
#[must_use]
pub fn get_recipe_ingredients(recipe: &CraftingRecipe) -> BTreeMap<BlockId, u32> {
    let mut map = BTreeMap::new();
    for &id in recipe.pattern {
        if id != BlockId::AIR {
            *map.entry(id).or_insert(0) += 1;
        }
    }
    map
}

/// Matches a `grid_size x grid_size` crafting grid (2 or 3) against `RECIPES`.
#[must_use]
pub fn find_matching_recipe(
    grid: &[BlockId],
    grid_size: usize,
    has_table: bool,
) -> Option<&'static CraftingRecipe> {
    if grid.len() != grid_size * grid_size {
        return None;
    }
    let mut min_x = grid_size;
    let mut min_y = grid_size;
    let mut max_x = 0usize;
    let mut max_y = 0usize;
    let mut non_empty = BTreeMap::<BlockId, u32>::new();

    for y in 0..grid_size {
        for x in 0..grid_size {
            let id = grid[y * grid_size + x];
            if id != BlockId::AIR {
                min_x = min_x.min(x);
                min_y = min_y.min(y);
                max_x = max_x.max(x);
                max_y = max_y.max(y);
                *non_empty.entry(id).or_insert(0) += 1;
            }
        }
    }
    if non_empty.is_empty() {
        return None;
    }
    let box_w = max_x - min_x + 1;
    let box_h = max_y - min_y + 1;

    for recipe in RECIPES {
        if recipe.requires_table && !has_table {
            continue;
        }
        if recipe.shapeless {
            if get_recipe_ingredients(recipe) == non_empty {
                return Some(recipe);
            }
        } else if recipe.width == box_w && recipe.height == box_h {
            let mut exact = true;
            let mut mirrored = true;
            for ry in 0..box_h {
                for rx in 0..box_w {
                    let cell = grid[(min_y + ry) * grid_size + (min_x + rx)];
                    let p_norm = recipe.pattern[ry * box_w + rx];
                    let p_flip = recipe.pattern[ry * box_w + (box_w - 1 - rx)];
                    if cell != p_norm {
                        exact = false;
                    }
                    if cell != p_flip {
                        mirrored = false;
                    }
                }
            }
            if exact || mirrored {
                return Some(recipe);
            }
        }
    }
    None
}

/// Checks whether the player can quick-craft `recipe` from `slots`.
#[must_use]
pub fn can_quick_craft(
    slots: &[Option<InventorySlot>],
    recipe: &CraftingRecipe,
    has_table: bool,
) -> bool {
    if recipe.requires_table && !has_table {
        return false;
    }
    if !can_accept_item_in_inventory(slots, recipe.output) {
        return false;
    }
    get_recipe_ingredients(recipe)
        .into_iter()
        .all(|(id, need)| count_item_in_inventory(slots, id) >= need)
}

/// Executes a quick-craft transaction atomically.
pub fn quick_craft_recipe(
    slots: &mut [Option<InventorySlot>],
    recipe: &CraftingRecipe,
    has_table: bool,
) -> bool {
    if !can_quick_craft(slots, recipe, has_table) {
        return false;
    }
    for (id, need) in get_recipe_ingredients(recipe) {
        let _ = remove_items_from_inventory(slots, id, need);
    }
    let _ = add_item_to_inventory(slots, recipe.output, recipe.output_count);
    true
}

/// Finds the highest-priority fuel item available in `slots`.
#[must_use]
pub fn find_available_fuel(
    slots: &[Option<InventorySlot>],
    exclude_input: Option<BlockId>,
) -> Option<BlockId> {
    for &fuel in FUEL_PRIORITY {
        let needed = if exclude_input == Some(fuel) { 2 } else { 1 };
        if count_item_in_inventory(slots, fuel) >= needed {
            return Some(fuel);
        }
    }
    None
}

/// Checks if a furnace smelt recipe can execute.
#[must_use]
pub fn can_smelt_recipe(slots: &[Option<InventorySlot>], recipe: &SmeltRecipe) -> bool {
    count_item_in_inventory(slots, recipe.input) >= 1
        && find_available_fuel(slots, Some(recipe.input)).is_some()
        && can_accept_item_in_inventory(slots, recipe.output)
}

/// Executes a single furnace smelt, returning the fuel item consumed.
pub fn smelt_recipe_once(
    slots: &mut [Option<InventorySlot>],
    recipe: &SmeltRecipe,
) -> Option<BlockId> {
    if !can_smelt_recipe(slots, recipe) {
        return None;
    }
    let fuel = find_available_fuel(slots, Some(recipe.input))?;
    let _ = remove_items_from_inventory(slots, recipe.input, 1);
    let _ = remove_items_from_inventory(slots, fuel, 1);
    let _ = add_item_to_inventory(slots, recipe.output, 1);
    Some(fuel)
}

/// Finds a matching smithing upgrade recipe.
#[must_use]
pub fn find_smithing_recipe(base: BlockId, addition: BlockId) -> Option<&'static SmithingRecipe> {
    SMITHING_RECIPES
        .iter()
        .find(|r| r.base == base && r.addition == addition)
}

/// Finds a matching brewing recipe.
#[must_use]
pub fn find_brew_recipe(base: BlockId, reagent: BlockId) -> Option<&'static BrewRecipe> {
    BREW_RECIPES
        .iter()
        .find(|r| r.base == base && r.reagent == reagent)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shaped_mirrored_and_shapeless_recipes_match() {
        // 3x3 diamond pickaxe
        let grid = [
            BlockId::DIAMOND, BlockId::DIAMOND, BlockId::DIAMOND,
            A,                BlockId::STICK,   A,
            A,                BlockId::STICK,   A,
        ];
        let r = find_matching_recipe(&grid, 3, true).expect("diamond pickaxe");
        assert_eq!(r.output, BlockId::DIAMOND_PICKAXE);

        // Mirrored iron axe
        let axe = [
            BlockId::IRON_INGOT, BlockId::IRON_INGOT, A,
            BlockId::STICK,      BlockId::IRON_INGOT, A,
            BlockId::STICK,      A,                   A,
        ];
        let r_axe = find_matching_recipe(&axe, 3, true).expect("mirrored iron axe");
        assert_eq!(r_axe.output, BlockId::IRON_AXE);

        // 2x2 shapeless Eye of Ender
        let eye = [BlockId::BLAZE_ROD, A, A, BlockId::ENDER_PEARL];
        let r_eye = find_matching_recipe(&eye, 2, false).expect("eye of ender");
        assert_eq!(r_eye.output, BlockId::EYE_OF_ENDER);
    }

    #[test]
    fn quick_craft_and_smelting_update_inventory_atomically() {
        let mut inv = vec![None; INVENTORY_SIZE];
        add_item_to_inventory(&mut inv, BlockId::OAK_LOG, 2);
        add_item_to_inventory(&mut inv, BlockId::IRON_ORE, 2);
        add_item_to_inventory(&mut inv, BlockId::COAL, 2);

        let planks = RECIPES.iter().find(|r| r.id == "oak_planks").unwrap();
        assert!(quick_craft_recipe(&mut inv, planks, false));
        assert_eq!(count_item_in_inventory(&inv, BlockId::OAK_PLANKS), 4);

        let iron_smelt = SMELT_RECIPES.iter().find(|r| r.input == BlockId::IRON_ORE).unwrap();
        let fuel = smelt_recipe_once(&mut inv, iron_smelt).expect("smelt iron");
        assert_eq!(fuel, BlockId::COAL);
        assert_eq!(count_item_in_inventory(&inv, BlockId::IRON_INGOT), 1);

        let smith = find_smithing_recipe(BlockId::DIAMOND_SWORD, BlockId::NETHERITE_INGOT)
            .expect("netherite sword");
        assert_eq!(smith.output, BlockId::NETHERITE_SWORD);
    }
}
