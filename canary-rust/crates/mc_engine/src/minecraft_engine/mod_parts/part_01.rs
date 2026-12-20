use std::collections::{BTreeMap, HashSet};

use mc_audio_core::acoustics::{AcousticProfile, NearbyWorldEmitters};
use mc_audio_core::audio_mixer::AudioSettings;
use mc_gameplay::armor::{ArmorLoadout, create_empty_armor_loadout};
use mc_gameplay::block_id::{BlockId, InventorySlot, item_max_stack};
use mc_gameplay::block_support::LavaBurnState;
use mc_gameplay::difficulty::{DifficultyId, get_difficulty_config};
use mc_gameplay::gamerules::GameRulesState;
use mc_gameplay::mob_loot::PickupFeedItem;
use mc_gameplay::neo_combat::NeoCombatState;
use mc_gameplay::status_effects::ActiveStatusEffect;
use mc_math::distant_horizons::LodBiome;
use mc_math::noise::Mulberry32;
use mc_math::raycast::VoxelHit;
use mc_math::shader_pack::ShaderMode;
use mc_simulation::advancements::{AdvancementDef, AdvancementId};
use mc_simulation::dimensions::{DimensionId, GraphicsQuality};
use mc_simulation::end_dimension::{EnderDragonState, create_initial_end_dragon_state};
use mc_simulation::gameplay_polish::{CameraFeelState, DoubleTapState};
use mc_simulation::multiplayer_protocol::ChatMessage;
use mc_simulation::neo_remaster::ColorGradeId;
use mc_simulation::physics::{PlayerPhysicsState, create_initial_player_state};
use mc_simulation::ultra_assets::UltraAssetPrefs;
use mc_simulation::world_presets::WorldPresetId;
use mc_telemetry::perf_optimizer::AdaptivePerformanceController;
use mc_telemetry::player_settings::PlayerSettings;
use mc_telemetry::render_perf::{
    RenderBackendInfo, RenderBackendInput, TruthfulFpsTracker, resolve_render_backend_info,
};
use mc_telemetry::world_stats::PersistedWorldStats;

use crate::atmosphere_particles::BiomeAtmosphereSystem;
use crate::beacon_system::BeaconSystem;
use crate::campfire_jukebox_system::CampfireJukeboxSystem;
use crate::chat_command_system::{ChatCommandSystem, GameMode};
use crate::chunk_worker_manager::ChunkWorkerManager;
use crate::distant_horizons::DistantHorizonsSystem;
use crate::drop_system::DropSystem;
use crate::end_boss::EndBossRenderer;
use crate::end_dimension_system::EndDimensionSystem;
use crate::explosion_light_system::ExplosionLightSystem;
use crate::geo_markers::GeoPlaceMarkerSystem;
use crate::horse_system::HorseRidingSystem;
use crate::input_binding_system::{InputAction, InputBindingSystem};
use crate::map_sampler::MinimapSampler;
use crate::particles::VoxelParticleSystem;
use crate::player_avatar::PlayerAvatarRig;
use crate::post_processing::ShaderPostPipeline;
use crate::projectile_system::ProjectileSystem;
use crate::save_persistence::SavePersistenceStore;
use crate::tnt_system::TntSystem;
use crate::ultra_models::UltraModelSystem;
use crate::vehicle_system::VehicleSystem;
use crate::weather::WeatherSystem;
use crate::world_simulation_system::WorldSimulationSystem;

pub use types::*;

/// Central pure-Rust voxel game engine orchestrator (`src/engine/MinecraftEngine.ts`).
#[derive(Debug)]
pub struct MinecraftEngine<W: EngineWorld = SparseVoxelWorld> {
    // --- Render backend & telemetry ---
    pub is_software_gl: bool,
    pub backend_info: RenderBackendInfo,
    pub fps_tracker: TruthfulFpsTracker,
    pub perf_controller: AdaptivePerformanceController,
    pub last_reported_fps: u32,
    pub last_reported_frame_ms: f64,

    // --- Worlds (Overworld, Nether, End) ---
    pub overworld: W,
    pub nether: W,
    pub end: W,
    pub dimension: DimensionId,
    pub world_preset: WorldPresetId,
    pub nether_arrival_built: bool,
    pub render_distance: i32,
    pub graphics_quality: GraphicsQuality,
    pub active_near_radius: i32,
    pub rendered_chunks: HashSet<u32>,
    pub(crate) pending_chunks_scratch: Vec<(i32, i32, f64)>,
    pub(crate) last_stream_chunk_x: i32,
    pub(crate) last_stream_chunk_z: i32,
    pub(crate) last_stream_terrain_version: u64,
    pub(crate) chunks_fully_streamed: bool,

    // --- Core engine subsystems ---
    pub sky: SkyState,
    pub camera: CameraState,
    pub camera_view: CameraView,
    pub camera_feel: CameraFeelState,
    pub viewmodel: ViewmodelState,
    pub mobs: EngineMobSim,
    pub drop_system: DropSystem,
    pub particle_system: VoxelParticleSystem,
    pub weather_system: WeatherSystem,
    pub atmosphere_particles: BiomeAtmosphereSystem,
    pub distant_horizons: DistantHorizonsSystem,
    pub post_pipeline: ShaderPostPipeline,
    pub beacon_system: BeaconSystem,
    pub campfire_jukebox: CampfireJukeboxSystem,
    pub tnt_system: TntSystem,
    pub projectile_system: ProjectileSystem,
    pub vehicle_system: VehicleSystem,
    pub horse_system: HorseRidingSystem,
    pub end_dimension_system: EndDimensionSystem,
    pub end_boss: EndBossRenderer,
    pub end_dragon: EnderDragonState,
    pub world_sim: WorldSimulationSystem,
    pub explosion_light: ExplosionLightSystem,
    pub chat_command_system: ChatCommandSystem,
    pub chunk_workers: ChunkWorkerManager,
    pub geo_markers: GeoPlaceMarkerSystem,
    pub ultra_models: UltraModelSystem,
    pub input_bindings: InputBindingSystem,
    pub minimap_sampler: MinimapSampler,
    pub avatar: PlayerAvatarRig,
    pub save_store: SavePersistenceStore,

    // --- Shaders, atmosphere & Ultra assets ---
    pub shader_mode: ShaderMode,
    pub color_grade: ColorGradeId,
    pub shader_pack_enabled: bool,
    pub water_time: f64,
    pub handheld_light_label: String,
    pub photo_fov_override: Option<f64>,
    pub ultra_asset_prefs: UltraAssetPrefs,
    pub textures_4k_ready: bool,
    pub textures_4k_resolution: String,

    // --- Sound 2.0 & event queue ---
    pub audio_settings: AudioSettings,
    pub muted: bool,
    pub sound2_enabled: bool,
    pub acoustic_probe_accum: f64,
    pub cached_acoustic_profile: AcousticProfile,
    pub cached_world_emitters: NearbyWorldEmitters,
    pub last_player_sheltered: bool,
    pub audio_events: Vec<EngineAudioEvent>,

    // --- Game state & player vitals ---
    pub app_state: AppState,
    pub mode: GameMode,
    pub difficulty: DifficultyId,
    pub player: PlayerPhysicsState,
    pub custom_spawn: Option<[f64; 3]>,
    pub hp: u32,
    pub max_hp: u32,
    pub hunger: u32,
    pub max_hunger: u32,
    pub oxygen: f64,
    pub max_oxygen: f64,
    pub xp_level: u32,
    pub xp_progress: f64,
    pub inventory: Vec<Option<InventorySlot>>,
    pub offhand_slot: Option<InventorySlot>,
    pub armor: ArmorLoadout,
    pub selected_slot: usize,
    pub using_crafting_table: bool,
    pub chest_storages: BTreeMap<String, Vec<Option<InventorySlot>>>,
    pub opened_chests: HashSet<String>,
    pub active_chest_key: Option<String>,
    pub active_beacon_pos: Option<[i32; 3]>,
    pub active_enchant_bookshelves: u32,
    pub status_effects: Vec<ActiveStatusEffect>,
    pub lava_burn_state: LavaBurnState,
    pub blocking_with_shield: bool,
    pub bow_charging: bool,
    pub bow_charge: f64,
    pub attack_cooldown: f64,
    pub active_boss: Option<ActiveBossHud>,
    pub target_mob_info: Option<InspectedMobHud>,

    // --- Progression, Neo Journal, raids, chat, waypoints, multiplayer ---
    pub blocks_mined: u32,
    pub blocks_placed: u32,
    pub mobs_defeated: u32,
    pub structures_built: u32,
    pub biomes_visited: HashSet<LodBiome>,
    pub last_visited_biome: Option<LodBiome>,
    pub biome_banner_ru: Option<String>,
    pub biome_banner_timer: f64,
    pub neo_combat: NeoCombatState,
    pub completed_neo_challenges: HashSet<String>,
    pub neo_journal_check_accum: f64,
    pub game_rules: GameRulesState,
    pub world_stats: PersistedWorldStats,
    pub build_undo_history: Vec<UndoBatch>,
    pub last_death_pos: Option<DeathLocation>,
    pub unlocked_advancements: HashSet<AdvancementId>,
    pub advancement_banner: Option<AdvancementDef>,
    pub advancement_banner_timer: f64,
    pub pickup_feed: Vec<PickupFeedItem>,
    pub next_pickup_uid: u64,
    pub hotbar_pulse_tokens: [u32; HOTBAR_SIZE],
    pub backpack_pulse_token: u32,
    pub raid: RaidHudState,
    pub totem_flash: f64,
    pub darkness_pulse: f64,
    pub conduit_active: bool,
    pub conduit_check_accum: f64,
    pub hopper_accum: f64,
    pub chat_open: bool,
    pub chat_messages: Vec<ChatMessage>,
    pub waypoints: Vec<WorldWaypoint>,
    pub multiplayer: MultiplayerHudSnapshot,

    // --- Feel, mining, timers & portal ---
    pub damage_flash: f64,
    pub camera_trauma: f64,
    pub hitstop_timer: f64,
    pub hit_marker_timer: f64,
    pub hit_marker_crit: bool,
    pub last_hit_mob_id: Option<u32>,
    pub last_hit_mob_timer: f64,
    pub player_settings: PlayerSettings,
    pub double_tap_sprint: DoubleTapState,
    pub spyglass_zooming: bool,
    pub quick_zooming: bool,
    pub portal_timer: f64,
    pub portal_cooldown: f64,
    pub portal_overlay: f64,
    pub pressure_plate_cooldown: f64,
    pub regen_timer: f64,
    pub regen_effect_accum: f64,
    pub hunger_drain_dist: f64,
    pub footstep_dist: f64,
    pub swim_stroke_dist: f64,
    pub walk_bob_phase: f64,
    pub swing_timer: f64,
    pub was_on_ground: bool,
    pub was_in_water: bool,
    pub air_peak_y: f64,
    pub toast_message: Option<String>,
    pub toast_timer: f64,
    pub title_orbit_angle: f64,

    // --- Mining & raycast ---
    pub current_target: Option<VoxelHit>,
    pub ray_hit_scratch: VoxelHit,
    pub mining_block_pos: Option<[i32; 3]>,
    pub mining_elapsed: f64,
    pub mining_duration: f64,
    pub mine_tick_accum: f64,

    // --- Input & virtual touch state ---
    pub keys: HashSet<String>,
    pub jump_just_pressed: bool,
    pub last_space_tap_ms: f64,
    pub left_mouse_down: bool,
    pub right_mouse_held: bool,
    pub right_mouse_just_pressed: bool,
    pub pointer_locked: bool,
    pub touch_mode: bool,
    pub virtual_forward: f64,
    pub virtual_strafe: f64,
    pub virtual_jump_held: bool,
    pub virtual_sprint: bool,
    pub virtual_sneak: bool,
    pub virtual_mining: bool,

    // --- Overlay flags & HUD emission ---
    pub(crate) overlay_had_pointer_lock: bool,
    pub(crate) gdrive_opened_from_title: bool,
    pub(crate) gsheets_opened_from_title: bool,
    pub(crate) gmail_opened_from_title: bool,
    pub(crate) gmaps_opened_from_title: bool,
    pub(crate) workspace_opened_from_title: bool,
    pub(crate) hud_sync_accum: f64,
    pub(crate) hud_dirty: bool,
    pub(crate) last_hud_snapshot: Option<HudSnapshot>,
    pub(crate) rng: Mulberry32,
    pub disposed: bool,
}

/// Builds the 36-slot starter inventory (matching `createStarterInventory` in `crafting.ts`).
#[must_use]
pub fn create_starter_inventory(creative: bool) -> Vec<Option<InventorySlot>> {
    let mut slots = vec![None; INVENTORY_SIZE];
    if creative {
        slots[0] = Some(InventorySlot::new(BlockId::DIAMOND_PICKAXE, 1));
        slots[1] = Some(InventorySlot::new(BlockId::DIAMOND_SWORD, 1));
        slots[2] = Some(InventorySlot::new(BlockId::OAK_PLANKS, 64));
        slots[3] = Some(InventorySlot::new(BlockId::COBBLESTONE, 64));
        slots[4] = Some(InventorySlot::new(BlockId::GLASS, 64));
        slots[5] = Some(InventorySlot::new(BlockId::TORCH, 64));
        slots[6] = Some(InventorySlot::new(BlockId::OBSIDIAN, 64));
        slots[7] = Some(InventorySlot::new(BlockId::FLINT_AND_STEEL, 1));
        slots[8] = Some(InventorySlot::new(BlockId::TNT, 64));
    } else {
        slots[0] = Some(InventorySlot::new(BlockId::WOOD_PICKAXE, 1));
        slots[1] = Some(InventorySlot::new(BlockId::WOOD_SWORD, 1));
        slots[2] = Some(InventorySlot::new(BlockId::TORCH, 8));
        slots[3] = Some(InventorySlot::new(BlockId::BREAD, 4));
        slots[4] = Some(InventorySlot::new(BlockId::OAK_PLANKS, 16));
    }
    slots
}

/// Adds `count` of `id` into `slots` (stacking up to `item_max_stack`). Returns amount added.
pub fn add_item_to_inventory(
    slots: &mut [Option<InventorySlot>],
    id: BlockId,
    mut count: u32,
) -> u32 {
    if count == 0 || id == BlockId::AIR {
        return 0;
    }
    let max_stack = item_max_stack(id).max(1);
    let initial = count;
    for slot in slots.iter_mut().flatten() {
        if slot.id == id && slot.meta.is_none() && slot.count < max_stack {
            let room = max_stack - slot.count;
            let add = room.min(count);
            slot.count += add;
            count -= add;
            if count == 0 {
                return initial;
            }
        }
    }
    for slot in slots.iter_mut() {
        if slot.is_none() {
            let add = max_stack.min(count);
            *slot = Some(InventorySlot::new(id, add));
            count -= add;
            if count == 0 {
                return initial;
            }
        }
    }
    initial - count
}

/// Removes up to `count` items of `id` from `slots`. Returns `true` if the full amount was removed.
pub fn remove_items_from_inventory(
    slots: &mut [Option<InventorySlot>],
    id: BlockId,
    mut count: u32,
) -> bool {
    let available: u32 = slots
        .iter()
        .flatten()
        .filter(|s| s.id == id)
        .map(|s| s.count)
        .sum();
    if available < count {
        return false;
    }
    for slot in slots.iter_mut() {
        if count == 0 {
            break;
        }
        if let Some(item) = slot
            && item.id == id
        {
            if item.count <= count {
                count -= item.count;
                *slot = None;
            } else {
                item.count -= count;
                count = 0;
            }
        }
    }
    true
}

/// Consumes `amount` items from a specific inventory slot index.
pub fn consume_slot_item(slots: &mut [Option<InventorySlot>], idx: usize, amount: u32) -> bool {
    let Some(slot_ref) = slots.get_mut(idx) else {
        return false;
    };
    let Some(item) = slot_ref else {
        return false;
    };
    if item.count < amount {
        return false;
    }
    if item.count == amount {
        *slot_ref = None;
    } else {
        item.count -= amount;
    }
    true
}

impl MinecraftEngine<SparseVoxelWorld> {
    /// Creates a new `MinecraftEngine` with built-in deterministic `SparseVoxelWorld` instances.
    #[must_use]
    pub fn new(seed: &str, is_software_gl: bool) -> Self {
        let preset = WorldPresetId::Default;
        let overworld = SparseVoxelWorld::new(seed, DimensionId::Overworld, preset);
        let nether = SparseVoxelWorld::new(seed, DimensionId::Nether, preset);
        let end = SparseVoxelWorld::new(seed, DimensionId::End, preset);
        Self::with_worlds(overworld, nether, end, preset, is_software_gl)
    }

    /// Resets all three dimensions with a new seed, mode, and world preset.
    pub fn reset_world_with_seed(
        &mut self,
        seed: &str,
        mode: GameMode,
        preset: WorldPresetId,
    ) {
        self.overworld = SparseVoxelWorld::new(seed, DimensionId::Overworld, preset);
        self.nether = SparseVoxelWorld::new(seed, DimensionId::Nether, preset);
        self.end = SparseVoxelWorld::new(seed, DimensionId::End, preset);
        self.world_preset = preset;
        self.mode = mode;
        self.dimension = DimensionId::Overworld;
        self.nether_arrival_built = false;
        self.custom_spawn = None;
        self.clear_world_entities();
        let spawn = self.overworld.find_safe_spawn();
        self.player = create_initial_player_state(spawn[0], spawn[1], spawn[2], 0.0);
        self.air_peak_y = spawn[1];
        self.hp = self.max_hp;
        self.hunger = self.max_hunger;
        self.oxygen = self.max_oxygen;
        self.xp_level = 0;
        self.xp_progress = 0.0;
        self.inventory = create_starter_inventory(mode == GameMode::Creative);
        self.offhand_slot = None;
        self.armor = create_empty_armor_loadout();
        self.avatar.update_armor(&self.armor);
        self.selected_slot = 0;
        self.chest_storages.clear();
        self.opened_chests.clear();
        self.active_chest_key = None;
        self.active_beacon_pos = None;
        self.status_effects.clear();
        self.lava_burn_state = LavaBurnState::default();
        self.blocks_mined = 0;
        self.blocks_placed = 0;
        self.mobs_defeated = 0;
        self.structures_built = 0;
        self.biomes_visited.clear();
        self.last_visited_biome = None;
        self.biome_banner_ru = None;
        self.biome_banner_timer = 0.0;
        self.neo_combat = NeoCombatState::default();
        self.completed_neo_challenges.clear();
        self.world_stats = PersistedWorldStats::default();
        self.build_undo_history.clear();
        self.last_death_pos = None;
        self.unlocked_advancements.clear();
        self.advancement_banner = None;
        self.raid = RaidHudState::default();
        self.end_dragon = create_initial_end_dragon_state(24);
        self.end_dimension_system.reset_for_new_world();
        self.rendered_chunks.clear();
        self.last_stream_chunk_x = i32::MAX;
        self.last_stream_chunk_z = i32::MAX;
        self.chunks_fully_streamed = false;
        self.hud_dirty = true;
    }
}

