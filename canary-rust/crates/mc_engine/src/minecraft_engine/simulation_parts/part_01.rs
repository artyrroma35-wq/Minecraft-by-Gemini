use std::f64::consts::{PI, TAU};

use mc_audio_core::acoustics::{probe_voxel_acoustics, scan_nearby_world_emitters};
use mc_audio_core::audio_mixer::{MovementSfxKind, get_movement_sfx_kind};
use mc_gameplay::armor::{
    MAX_ARMOR_DEFENSE, MAX_ARMOR_TOUGHNESS, compute_armor_totals, compute_mitigated_damage,
};
use mc_gameplay::beacon::{
    BeaconEffectId, compute_beacon_pyramid_tier, has_beacon_sky_access,
};
use mc_gameplay::block_id::{
    BlockId, SoundMaterial, block_particle_color, block_sound_material, is_block_solid,
    item_name_ru,
};
use mc_gameplay::block_support::{
    collect_unsupported_column_blocks, step_lava_burn_damage,
};
use mc_gameplay::chest_storage::{chest_pos_key, get_or_create_chest_slots};
use mc_gameplay::difficulty::{
    get_difficulty_config, scale_hunger_drain, scale_incoming_damage,
};
use mc_gameplay::enchanting::{
    consume_item_durability, get_efficiency_speed_multiplier, get_sharpness_bonus_damage,
    roll_fortune_bonus_count,
};
use mc_gameplay::farming::{is_wheat_crop_block, roll_crop_harvest};
use mc_gameplay::mob_loot::roll_mob_loot;
use mc_gameplay::neo_combat::{evaluate_aerial_crit, register_combat_hit, step_neo_combat};
use mc_gameplay::status_effects::StatusEffectId;
use mc_gameplay::trading::count_item_in_slots;
use mc_math::chunk_streaming::{
    CHUNK_SIZE, compute_chunk_cache_limit, compute_worker_streaming_caps,
    for_each_concentric_circular_chunk, is_chunk_in_circular_radius,
};
use mc_math::distant_horizons::LodBiome;
use mc_math::graphics_math::fast_chunk_key;
use mc_math::raycast::raycast_voxel_bounded_into;
use mc_simulation::advancements::{
    AdvancementId, TOTAL_ADVANCEMENTS, compute_drop_throw_velocity,
};
use mc_simulation::dimensions::{DimensionId, ignite_nether_portal_at};
use mc_simulation::end_dimension::{damage_ender_dragon, place_eye_in_portal_frame};
use mc_simulation::gameplay_polish::{
    CameraFeelInput, is_sword_item, step_camera_feel, trigger_damage_tilt,
};
use mc_simulation::neo_remaster::compute_handheld_light_spec;
use mc_simulation::physics::{
    MovementInput, PLAYER_EYE_HEIGHT, block_intersects_player, step_player_physics,
};
use mc_simulation::weather_sim::WeatherType;
use mc_telemetry::hud_prefs::compute_heading_degrees;
use mc_telemetry::i18n::t_item_name;
use mc_telemetry::player_settings::{
    AutoJumpState, compute_effective_base_fov, should_trigger_auto_jump,
};

use crate::chat_command_system::GameMode;
use crate::drop_system::DropEvent;
use crate::end_boss::EndBossRenderer;
use crate::projectile_system::{ProjectileKind, ProjectileMobTarget, ProjectileOwner};

use super::actions::{has_status_effect, tick_status_effects, upsert_status_effect};
use super::types::{
    ActiveBeaconHud, AppState, CameraView, CardinalDirection, DeathLocation, EngineAudioEvent,
    EngineWorld, EngineWorldBridge, EngineWorldRefBridge, HOTBAR_SIZE, HudSnapshot,
    InspectedMobHud, UltraAssetsHudStatus, VibrationSource, to_acoustic_dimension,
    to_nav_dimension,
};
use super::{MinecraftEngine, add_item_to_inventory, consume_slot_item};

#[must_use]
fn item_label(id: BlockId) -> &'static str {
    t_item_name(id.0).unwrap_or_else(|| item_name_ru(id))
}

#[must_use]
const fn biome_label_ru(biome: LodBiome) -> &'static str {
    match biome {
        LodBiome::Plains => "Равнины",
        LodBiome::OakForest => "Дубовый лес",
        LodBiome::BirchForest => "Берёзовый лес",
        LodBiome::Taiga => "Тайга",
        LodBiome::Swamp => "Болото",
        LodBiome::Desert => "Пустыня",
        LodBiome::SnowyPeaks => "Снежные пики",
        LodBiome::NetherWastes => "Пустоши Незера",
        LodBiome::SoulValley => "Долина песка душ",
        LodBiome::NetherFortress => "Крепость Незера",
        LodBiome::TheEnd => "Край",
    }
}

#[must_use]
const fn is_block_placeable(id: BlockId) -> bool {
    id.0 > 0 && (id.0 < 100 || (id.0 >= 203 && id.0 <= 225))
}

#[must_use]
const fn is_interactive_block(id: BlockId) -> bool {
    matches!(
        id,
        BlockId::CRAFTING_TABLE
            | BlockId::FURNACE
            | BlockId::CHEST
            | BlockId::ENCHANTING_TABLE
            | BlockId::ANVIL
            | BlockId::BEACON
            | BlockId::SMITHING_TABLE
            | BlockId::JUKEBOX
            | BlockId::CAMPFIRE
            | BlockId::DOOR_CLOSED
            | BlockId::DOOR_OPEN
            | BlockId::BED
    )
}

#[must_use]
fn base_attack_damage(held: Option<BlockId>) -> u32 {
    match held {
        Some(BlockId::NETHERITE_SWORD) => 9,
        Some(BlockId::DIAMOND_SWORD | BlockId::TRIDENT) => 8,
        Some(BlockId::IRON_SWORD | BlockId::DIAMOND_AXE | BlockId::NETHERITE_AXE) => 7,
        Some(BlockId::STONE_SWORD | BlockId::IRON_AXE) => 6,
        Some(BlockId::WOOD_SWORD | BlockId::STONE_AXE) => 5,
        Some(BlockId::WOOD_AXE | BlockId::DIAMOND_PICKAXE | BlockId::NETHERITE_PICKAXE) => 4,
        Some(BlockId::IRON_PICKAXE | BlockId::STONE_PICKAXE) => 3,
        _ => 2,
    }
}

#[must_use]
fn mining_duration_seconds(
    block: BlockId,
    held: Option<BlockId>,
    creative: bool,
    efficiency_mult: f64,
) -> f64 {
    if block == BlockId::BEDROCK && !creative {
        return f64::INFINITY;
    }
    if creative {
        return 0.05;
    }
    let base = match block {
        BlockId::OBSIDIAN | BlockId::ANCIENT_DEBRIS => 4.2,
        BlockId::DIAMOND_ORE | BlockId::EMERALD_ORE | BlockId::IRON_ORE | BlockId::GOLD_ORE => 1.8,
        BlockId::STONE | BlockId::COBBLESTONE | BlockId::BRICKS | BlockId::COAL_ORE => 1.25,
        BlockId::OAK_LOG | BlockId::BIRCH_LOG | BlockId::SPRUCE_LOG | BlockId::OAK_PLANKS => 0.9,
        BlockId::DIRT | BlockId::GRASS | BlockId::SAND | BlockId::GRAVEL => 0.45,
        BlockId::TORCH | BlockId::TALL_GRASS | BlockId::WHEAT_STAGE_0 | BlockId::WHEAT_STAGE_2 => {
            0.08
        }
        _ => 0.75,
    };
    let tool_speed = match held {
        Some(BlockId::NETHERITE_PICKAXE | BlockId::NETHERITE_AXE | BlockId::NETHERITE_SHOVEL) => 4.5,
        Some(BlockId::DIAMOND_PICKAXE | BlockId::DIAMOND_AXE | BlockId::DIAMOND_SHOVEL) => 3.8,
        Some(BlockId::IRON_PICKAXE | BlockId::IRON_AXE | BlockId::IRON_SHOVEL) => 2.8,
        Some(BlockId::STONE_PICKAXE | BlockId::STONE_AXE | BlockId::STONE_SHOVEL) => 2.0,
        Some(BlockId::WOOD_PICKAXE | BlockId::WOOD_AXE | BlockId::WOOD_SHOVEL) => 1.45,
        _ => 1.0,
    };
    (base / (tool_speed * efficiency_mult.max(1.0))).max(0.06)
}

#[must_use]
const fn is_ore_block(id: BlockId) -> bool {
    matches!(
        id,
        BlockId::COAL_ORE
            | BlockId::IRON_ORE
            | BlockId::GOLD_ORE
            | BlockId::DIAMOND_ORE
            | BlockId::EMERALD_ORE
            | BlockId::QUARTZ_ORE
            | BlockId::ANCIENT_DEBRIS
    )
}

#[must_use]
const fn is_gravity_block(id: BlockId) -> bool {
    matches!(id, BlockId::SAND | BlockId::GRAVEL)
}

