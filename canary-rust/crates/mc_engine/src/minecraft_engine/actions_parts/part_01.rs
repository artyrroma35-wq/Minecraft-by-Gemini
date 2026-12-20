use std::f64::consts::{PI, TAU};

use mc_audio_core::audio_mixer::AudioChannel;
use mc_gameplay::anvil::{compute_anvil_preview, get_display_item_name};
use mc_gameplay::armor::{ArmorLoadout, ArmorSlot, get_armor_spec};
use mc_gameplay::beacon::{
    BeaconEffectId, compute_beacon_pyramid_tier, has_beacon_sky_access, is_beacon_effect_unlocked,
};
use mc_gameplay::block_id::{BlockId, InventorySlot, ItemMeta, SoundMaterial, is_block_solid, item_name_ru};
use mc_gameplay::chest_storage::{chest_pos_key, get_or_create_chest_slots};
use mc_gameplay::difficulty::{DifficultyId, get_difficulty_config};
use mc_gameplay::enchanting::EnchantOffer;
use mc_gameplay::gamerules::{GameRuleId, get_game_rule_meta};
use mc_gameplay::kits::{StarterKitId, get_starter_kit};
use mc_gameplay::neo_combat::NeoCombatState;
use mc_gameplay::status_effects::{ActiveStatusEffect, StatusEffectId, get_status_effect_meta};
use mc_gameplay::trading::{VillagerTradeOffer, count_item_in_slots, execute_trade};
use mc_math::chunk_streaming::{CHUNK_SIZE, MIN_RENDER_DISTANCE};
use mc_math::shader_pack::{ShaderMode, cycle_shader_mode};
use mc_simulation::advancements::{AdvancementId, try_unlock_advancement};
use mc_simulation::dimensions::{
    DimensionId, GraphicsQuality, build_arrival_portal, get_graphics_preset_config,
};
use mc_simulation::end_dimension::{END_ARRIVAL_Z, END_ISLAND_BASE_Y, EnderDragonPhase};
use mc_simulation::gameplay_polish::trigger_equip_dip;
use mc_simulation::multiplayer_protocol::{ChatKind, ChatMessage};
use mc_simulation::neo_quests::{NeoJournalInput, evaluate_neo_journal};
use mc_simulation::neo_remaster::{ColorGradeId, get_color_grade_config};
use mc_simulation::weather_sim::WeatherType;
use mc_simulation::world_presets::{WorldPresetId, get_world_preset_config};
use mc_telemetry::i18n::t_item_name;
use mc_telemetry::photo_mode::{clamp_photo_fov, normalize_photo_time};
use mc_telemetry::player_settings::{
    PartialPlayerSettings, PlayerSettings, compute_effective_base_fov, sanitize_player_settings,
};

use crate::chat_command_system::{ChatCommandAction, GameMode, TimeOfDayPreset};
use crate::save_persistence::{SavedBeaconRef, SavedPlayerPose, SavedWorldData};

use super::types::{
    ActiveBossHud, AppState, BlueprintId, CANARY_MAX_RENDER_DISTANCE, CameraView,
    EngineAudioEvent, EngineWorld, EngineWorldBridge, HOTBAR_SIZE, SparseVoxelWorld, UndoBatch,
    VoxelEdit, WorldWaypoint, from_nav_dimension, to_nav_dimension,
};
use super::{
    MinecraftEngine, add_item_to_inventory, remove_items_from_inventory,
};

/// Returns the smithing upgrade result for a diamond tool/armor piece + Netherite ingot.
#[must_use]
pub fn smithing_netherite_upgrade(base: &InventorySlot) -> Option<InventorySlot> {
    let upgraded_id = match base.id {
        BlockId::DIAMOND_SWORD => BlockId::NETHERITE_SWORD,
        BlockId::DIAMOND_PICKAXE => BlockId::NETHERITE_PICKAXE,
        BlockId::DIAMOND_AXE => BlockId::NETHERITE_AXE,
        BlockId::DIAMOND_SHOVEL => BlockId::NETHERITE_SHOVEL,
        BlockId::DIAMOND_HELMET => BlockId::NETHERITE_HELMET,
        BlockId::DIAMOND_CHESTPLATE => BlockId::NETHERITE_CHESTPLATE,
        BlockId::DIAMOND_LEGGINGS => BlockId::NETHERITE_LEGGINGS,
        BlockId::DIAMOND_BOOTS => BlockId::NETHERITE_BOOTS,
        _ => return None,
    };
    Some(InventorySlot {
        id: upgraded_id,
        count: base.count,
        meta: base.meta.clone(),
    })
}

/// Inserts or refreshes a timed status effect on the player.
pub fn upsert_status_effect(
    effects: &mut Vec<ActiveStatusEffect>,
    id: StatusEffectId,
    duration_sec: f64,
) {
    if let Some(existing) = effects.iter_mut().find(|e| e.id == id) {
        existing.remaining_sec = existing.remaining_sec.max(duration_sec);
        existing.duration_sec = existing.duration_sec.max(duration_sec);
    } else {
        effects.push(ActiveStatusEffect {
            id,
            remaining_sec: duration_sec,
            duration_sec,
        });
    }
}

#[must_use]
pub fn has_status_effect(effects: &[ActiveStatusEffect], id: StatusEffectId) -> bool {
    effects.iter().any(|e| e.id == id && e.remaining_sec > 0.0)
}

pub fn tick_status_effects(effects: &mut Vec<ActiveStatusEffect>, dt: f64) {
    for eff in effects.iter_mut() {
        eff.remaining_sec -= dt;
    }
    effects.retain(|e| e.remaining_sec > 0.0);
}

#[must_use]
fn item_label(id: BlockId) -> &'static str {
    t_item_name(id.0).unwrap_or_else(|| item_name_ru(id))
}

impl<W: EngineWorld> MinecraftEngine<W> {
    // --- Difficulty & Game Rules ---

    pub fn set_difficulty(&mut self, next: DifficultyId, announce: bool) {
        self.difficulty = next;
        let cfg = get_difficulty_config(next);
        if !cfg.hostiles_allowed {
            self.mobs.despawn_hostiles();
            self.hunger = self.max_hunger;
        }
        if announce {
            self.show_toast(format!("Сложность: {}", cfg.label_ru));
        }
        self.hud_dirty = true;
    }

    #[must_use]
    pub const fn get_game_rule(&self, rule: GameRuleId) -> bool {
        self.game_rules.get(rule)
    }

    pub fn set_game_rule(&mut self, rule: GameRuleId, value: bool, announce: bool) {
        self.game_rules.set(rule, value);
        if announce {
            let meta = get_game_rule_meta(rule);
            self.show_toast(format!(
                "Правило «{}»: {}",
                meta.label_ru,
                if value { "ВКЛ" } else { "ВЫКЛ" }
            ));
        }
        self.hud_dirty = true;
    }

    // --- Modals & Overlays ---

    pub fn open_inventory(&mut self, crafting_table: bool) {
        if self.app_state == AppState::Playing {
            self.clear_all_inputs();
            self.chat_open = false;
            self.using_crafting_table = crafting_table;
            self.app_state = AppState::Inventory;
            self.hud_dirty = true;
        } else if self.app_state.is_resumable_overlay() && self.app_state != AppState::Paused {
            self.resume_game();
        }
    }

    pub fn open_furnace(&mut self) {
        if self.app_state == AppState::Playing {
            self.clear_all_inputs();
            self.using_crafting_table = false;
            self.app_state = AppState::Furnace;
            self.hud_dirty = true;
        }
    }

    pub fn open_anvil(&mut self) {
        if self.app_state == AppState::Playing {
            self.clear_all_inputs();
            self.using_crafting_table = false;
            self.active_chest_key = None;
            self.active_beacon_pos = None;
            self.app_state = AppState::Anvil;
            self.hud_dirty = true;
        }
    }

    pub fn open_trade(&mut self) {
        if self.app_state == AppState::Playing {
            self.clear_all_inputs();
            self.using_crafting_table = false;
            self.active_chest_key = None;
            self.app_state = AppState::Trade;
            self.hud_dirty = true;
        }
    }

    pub fn open_smithing(&mut self) {
        if self.app_state == AppState::Playing {
            self.clear_all_inputs();
            self.chat_open = false;
            self.app_state = AppState::Smithing;
            self.hud_dirty = true;
        }
    }

    pub fn open_world_map(&mut self) {
        if self.app_state == AppState::WorldMap {
            self.resume_game();
            return;
        }
        if matches!(self.app_state, AppState::Playing | AppState::Paused) {
            self.clear_all_inputs();
            self.chat_open = false;
            self.app_state = AppState::WorldMap;
            self.hud_dirty = true;
        }
    }

    pub fn open_advancements(&mut self) {
        if self.app_state == AppState::Advancements {
            self.resume_game();
            return;
        }
        if matches!(self.app_state, AppState::Playing | AppState::Paused) {
            self.clear_all_inputs();
            self.chat_open = false;
            self.app_state = AppState::Advancements;
            self.hud_dirty = true;
        }
    }

    pub fn open_multiplayer(&mut self, initial_room_id: Option<&str>) {
        if let Some(id) = initial_room_id {
            let trimmed = id.trim();
            if !trimmed.is_empty() {
                self.multiplayer.room_id = trimmed.to_ascii_uppercase();
            }
        }
        if self.app_state == AppState::Multiplayer {
            self.resume_game();
            return;
        }
        if self.app_state == AppState::Title {
            self.start_game(None, None);
        }
        self.clear_all_inputs();
        self.chat_open = false;
        self.app_state = AppState::Multiplayer;
        self.hud_dirty = true;
    }

    pub fn open_google_drive(&mut self) {
        if self.app_state == AppState::GDrive {
            self.resume_game();
            return;
        }
        self.gdrive_opened_from_title = self.app_state == AppState::Title;
        self.clear_all_inputs();
        self.chat_open = false;
        self.app_state = AppState::GDrive;
        self.hud_dirty = true;
    }

    pub fn open_google_sheets(&mut self) {
        if self.app_state == AppState::GSheets {
            self.resume_game();
            return;
        }
        self.gsheets_opened_from_title = self.app_state == AppState::Title
            || (self.app_state == AppState::Workspace && self.workspace_opened_from_title)
            || (self.app_state == AppState::Gmail && self.gmail_opened_from_title);
        self.workspace_opened_from_title = false;
        self.gmail_opened_from_title = false;
        self.clear_all_inputs();
        self.chat_open = false;
        self.app_state = AppState::GSheets;
        self.hud_dirty = true;
    }

    pub fn open_gmail(&mut self) {
        if self.app_state == AppState::Gmail {
            self.resume_game();
            return;
        }
        self.gmail_opened_from_title = self.app_state == AppState::Title
            || (self.app_state == AppState::Workspace && self.workspace_opened_from_title);
        self.workspace_opened_from_title = false;
        self.clear_all_inputs();
        self.chat_open = false;
        self.app_state = AppState::Gmail;
        self.hud_dirty = true;
    }

    pub fn open_google_maps(&mut self) {
        if self.app_state == AppState::GMaps {
            self.resume_game();
            return;
        }
        self.gmaps_opened_from_title = self.app_state == AppState::Title
            || (self.app_state == AppState::Workspace && self.workspace_opened_from_title);
        self.workspace_opened_from_title = false;
        self.clear_all_inputs();
        self.chat_open = false;
        self.app_state = AppState::GMaps;
        self.hud_dirty = true;
    }

    pub fn open_google_workspace(&mut self) {
        if self.app_state == AppState::Workspace {
            self.resume_game();
            return;
        }
        self.workspace_opened_from_title = self.app_state == AppState::Title;
        self.clear_all_inputs();
        self.chat_open = false;
        self.app_state = AppState::Workspace;
        self.hud_dirty = true;
    }

    pub fn open_chest(&mut self, x: i32, y: i32, z: i32) {
        if self.app_state != AppState::Playing {
            return;
        }
        let dim_str = match self.dimension {
            DimensionId::Overworld => "overworld",
            DimensionId::Nether => "nether",
            DimensionId::End => "end",
        };
        let key = chest_pos_key(dim_str, x, y, z);
        let is_first_open = !self.opened_chests.contains(&key) && !self.chest_storages.contains_key(&key);
        let slots = get_or_create_chest_slots(&mut self.chest_storages, &key);
        let has_diamond = slots.iter().flatten().any(|s| s.id == BlockId::DIAMOND);
        if is_first_open {
            self.opened_chests.insert(key.clone());
            self.add_xp(0.35);
            self.unlock_advancement(AdvancementId::TreasureHunter);
            if has_diamond {
                self.unlock_advancement(AdvancementId::Diamonds);
            }
            self.particle_system
                .emit_burst(x as f32 + 0.5, y as f32 + 1.0, z as f32 + 0.5, "#ffdf6b", 14, false);
        }
        self.push_audio(EngineAudioEvent::ChestOpen);
        self.clear_all_inputs();
        self.using_crafting_table = false;
        self.active_chest_key = Some(key);
        self.app_state = AppState::Chest;
        self.hud_dirty = true;
    }

    pub fn update_active_chest(
        &mut self,
        next_chest: Vec<Option<InventorySlot>>,
        next_inventory: Vec<Option<InventorySlot>>,
    ) {
        if let Some(key) = self.active_chest_key.clone() {
            self.chest_storages.insert(key, next_chest);
        }
        self.inventory = next_inventory;
        self.hud_dirty = true;
    }

    pub fn open_enchanting_table(&mut self, x: i32, y: i32, z: i32) {
        if self.app_state != AppState::Playing {
            return;
        }
        let mut shelves = 0u32;
        for dy in -1..=2 {
            for dz in -3..=3 {
                for dx in -3..=3 {
                    if self.active_world().get_block(x + dx, y + dy, z + dz) == BlockId::BOOKSHELF {
                        shelves += 1;
                    }
                }
            }
        }
        self.active_enchant_bookshelves = shelves.min(15);
        self.clear_all_inputs();
        self.using_crafting_table = false;
        self.active_chest_key = None;
        self.app_state = AppState::Enchant;
        self.hud_dirty = true;
    }

    // --- Forging, Enchanting, Trading, Beacons ---

    pub fn apply_anvil_forge(
        &mut self,
        primary_idx: usize,
        secondary_idx: Option<usize>,
        custom_name: &str,
    ) -> bool {
        let Some(primary) = self.inventory.get(primary_idx).and_then(|s| s.clone()) else {
            return false;
        };
        let secondary = secondary_idx
            .filter(|&i| i != primary_idx)
            .and_then(|i| self.inventory.get(i).and_then(|s| s.clone()));
        let Some(preview) = compute_anvil_preview(&primary, secondary.as_ref(), custom_name) else {
            self.show_toast("Невозможно объединить эти предметы на наковальне");
            return false;
        };
        if self.mode != GameMode::Creative && self.xp_level < preview.xp_cost {
            self.show_toast(format!("Нужен {} ур. опыта для ковки!", preview.xp_cost));
            return false;
        }
        if self.mode != GameMode::Creative {
            self.xp_level = self.xp_level.saturating_sub(preview.xp_cost);
        }
        let display_name = get_display_item_name(&preview.result);
        self.inventory[primary_idx] = Some(preview.result);
        if let (Some(sec_idx), Some(sec)) = (secondary_idx.filter(|&i| i != primary_idx), secondary) {
            if sec.count > 1 {
                let mut next_sec = sec;
                next_sec.count -= 1;
                self.inventory[sec_idx] = Some(next_sec);
            } else {
                self.inventory[sec_idx] = None;
            }
        }
        self.push_audio(EngineAudioEvent::AnvilClang);
        self.particle_system.emit_burst(
            self.player.x as f32,
            (self.player.y + 1.1) as f32,
            self.player.z as f32,
            "#facc15",
            14,
            false,
        );
        self.show_toast(format!("Выковано: {display_name}!"));
        true
    }

    pub fn open_beacon(&mut self, x: i32, y: i32, z: i32) {
        if self.app_state != AppState::Playing {
            return;
        }
        self.sync_beacon_at(x, y, z, None);
        self.clear_all_inputs();
        self.using_crafting_table = false;
        self.active_chest_key = None;
        self.active_beacon_pos = Some([x, y, z]);
        self.app_state = AppState::Beacon;
        self.hud_dirty = true;
    }

    pub fn sync_beacon_at(
        &mut self,
        x: i32,
        y: i32,
        z: i32,
        override_effect: Option<Option<BeaconEffectId>>,
    ) {
        let world_ref = match self.dimension {
            DimensionId::Overworld => &self.overworld,
            DimensionId::Nether => &self.nether,
            DimensionId::End => &self.end,
        };
        let _ = self.beacon_system.sync_at(
            |bx, by, bz| world_ref.get_block(bx, by, bz),
            x,
            y,
            z,
            override_effect,
        );
    }

    pub fn set_beacon_effect(&mut self, effect: Option<BeaconEffectId>) -> bool {
        let Some([x, y, z]) = self.active_beacon_pos else {
            return false;
        };
        let tier = compute_beacon_pyramid_tier(|bx, by, bz| self.active_world().get_block(bx, by, bz), x, y, z);
        let sky_clear = has_beacon_sky_access(
            |bx, by, bz| self.active_world().get_block(bx, by, bz),
            |id| is_block_solid(id) && id != BlockId::GLASS && id != BlockId::BEACON,
            x,
            y,
            z,
            64,
        );
        if let Some(eff) = effect
            && (!sky_clear || !is_beacon_effect_unlocked(eff, tier))
        {
            self.show_toast("Постройте большую пирамиду из драгоценных блоков под маяком!");
            return false;
        }
        self.sync_beacon_at(x, y, z, Some(effect));
        if let Some(eff) = effect {
            self.push_audio(EngineAudioEvent::BeaconActivate);
            self.unlock_advancement(AdvancementId::Beaconator);
            self.particle_system.emit_burst(
                x as f32 + 0.5,
                y as f32 + 1.2,
                z as f32 + 0.5,
                "#67e8f9",
                22,
                false,
            );
            let label = match eff {
                BeaconEffectId::Speed => "Скорость",
                BeaconEffectId::Haste => "Спешка",
                BeaconEffectId::JumpBoost => "Прыгучесть",
                BeaconEffectId::Regeneration => "Регенерация",
            };
            self.show_toast(format!("Маяк активирован: {label}!"));
        } else {
            self.show_toast("Аура маяка отключена");
        }
        true
    }

    pub fn execute_villager_trade(&mut self, offer: &VillagerTradeOffer) -> bool {
        let hero_discount = has_status_effect(&self.status_effects, StatusEffectId::HeroOfVillage);
        let mut effective = offer.clone();
        if hero_discount {
            effective.cost_count = ((f64::from(effective.cost_count) * 0.65).floor() as u32).max(1);
        }
        if self.mode == GameMode::Creative {
            let added = add_item_to_inventory(
                &mut self.inventory,
                effective.reward_id,
                effective.reward_count,
            );
            if added == 0 {
                self.show_toast("Инвентарь переполнен");
                return false;
            }
        } else {
            let Some(next_inv) = execute_trade(&self.inventory, &effective) else {
                self.show_toast("Недостаточно ресурсов для обмена");
                return false;
            };
            self.inventory = next_inv;
        }
        self.add_xp(0.32);
        self.unlock_advancement(AdvancementId::VillagerTrader);
        self.push_audio(EngineAudioEvent::Pickup);
        self.show_toast(format!(
            "Обмен выполнен: {}× {}!",
            effective.reward_count,
            item_label(effective.reward_id)
        ));
        true
    }

    pub fn apply_smithing_upgrade(&mut self, slot_idx: usize) -> bool {
        let Some(base) = self.inventory.get(slot_idx).and_then(|s| s.clone()) else {
            self.show_toast("Выберите алмазный инструмент или броню");
            return false;
        };
        let has_ingot = self.mode == GameMode::Creative
            || count_item_in_slots(&self.inventory, BlockId::NETHERITE_INGOT) >= 1;
        if !has_ingot {
            self.show_toast("Нужен Незеритовый слиток");
            return false;
        }
        let Some(upgraded) = smithing_netherite_upgrade(&base) else {
            self.show_toast("Этот предмет нельзя улучшить незеритом");
            return false;
        };
        if self.mode != GameMode::Creative {
            let _ = remove_items_from_inventory(&mut self.inventory, BlockId::NETHERITE_INGOT, 1);
        }
        let upgraded_id = upgraded.id;
        self.inventory[slot_idx] = Some(upgraded);
        self.push_audio(EngineAudioEvent::AnvilClang);
        self.unlock_advancement(AdvancementId::NetheriteAge);
        self.particle_system.emit_burst(
            self.player.x as f32,
            (self.player.y + 1.1) as f32,
            self.player.z as f32,
            "#a855f7",
            16,
            false,
        );
        self.show_toast(format!("Выковано: {} (Незерит)!", item_label(upgraded_id)));
        true
    }

    pub fn enchant_inventory_slot(&mut self, slot_idx: usize, offer: &EnchantOffer) -> bool {
        let Some(mut slot) = self.inventory.get(slot_idx).and_then(|s| s.clone()) else {
            return false;
        };
        if self.mode != GameMode::Creative && self.xp_level < offer.xp_cost {
            self.show_toast(format!("Нужен {} ур. опыта для зачарования!", offer.xp_cost));
            return false;
        }
        if self.mode != GameMode::Creative {
            self.xp_level = self.xp_level.saturating_sub(offer.xp_cost);
        }
        let mut meta = slot.meta.unwrap_or_default();
        meta.enchant = Some((offer.id, offer.level));
        slot.meta = Some(meta);
        let id = slot.id;
        self.inventory[slot_idx] = Some(slot);
        self.push_audio(EngineAudioEvent::Advancement);
        self.show_toast(format!("Зачаровано: {} ({})!", item_label(id), offer.label));
        true
    }

    // --- Builder Tools & Undo Stack ---

    pub(crate) fn mark_light_area_dirty(&mut self, wx: i32, wz: i32) {
        let cx = wx.div_euclid(CHUNK_SIZE);
        let cz = wz.div_euclid(CHUNK_SIZE);
        for dz in -1..=1 {
            for dx in -1..=1 {
                self.active_world_mut().mark_chunk_dirty(cx + dx, cz + dz);
            }
        }
    }

    pub fn apply_batch_voxel_edits(&mut self, edits: &[VoxelEdit], label: &str) -> u32 {
        let mut previous_blocks = Vec::with_capacity(edits.len());
        let mut placed = 0u32;
        for &edit in edits {
            let prev = self.active_world().get_block(edit.x, edit.y, edit.z);
            if prev == BlockId::BEDROCK || prev == edit.block_id {
                continue;
            }
            if self
                .active_world_mut()
                .set_block(edit.x, edit.y, edit.z, edit.block_id)
            {
                previous_blocks.push(VoxelEdit {
                    x: edit.x,
                    y: edit.y,
                    z: edit.z,
                    block_id: prev,
                });
                placed += 1;
                if edit.block_id == BlockId::TORCH
                    || edit.block_id == BlockId::GLOWSTONE
                    || prev == BlockId::TORCH
                    || prev == BlockId::GLOWSTONE
                {
                    self.mark_light_area_dirty(edit.x, edit.z);
                }
            }
        }
        if !previous_blocks.is_empty() {
            if self.build_undo_history.len() >= 20 {
                self.build_undo_history.remove(0);
            }
            self.build_undo_history.push(UndoBatch {
                label: label.to_string(),
                dimension: self.dimension,
                previous_blocks,
            });
            self.blocks_placed = self.blocks_placed.saturating_add(placed);
            self.push_audio(EngineAudioEvent::BlockPlace(SoundMaterial::Wood));
            self.show_toast(format!("{label} ({placed} блоков)"));
        }
        placed
    }
}
