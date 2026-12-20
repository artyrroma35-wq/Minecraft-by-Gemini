use std::collections::{HashMap, HashSet};
use std::f64::consts::TAU;

use mc_audio_core::acoustics::{
    AcousticDimension, AcousticProfile, AcousticZoneId, NearbyWorldEmitters,
    acoustic_zone_label_ru,
};
use mc_audio_core::audio_mixer::AudioSettings;
use mc_gameplay::armor::ArmorLoadout;
use mc_gameplay::beacon::BeaconEffectId;
use mc_gameplay::block_id::{BlockId, InventorySlot, SoundMaterial, is_block_solid};
use mc_gameplay::difficulty::DifficultyId;
use mc_gameplay::gamerules::GameRulesState;
use mc_gameplay::mob_loot::PickupFeedItem;
use mc_gameplay::status_effects::ActiveStatusEffect;
use mc_math::chunk_streaming::CHUNK_SIZE;
use mc_math::distant_horizons::{LodBiome, LodTerrainSampler, LodWorldPreset};
use mc_math::graphics_math::fast_chunk_key;
use mc_math::noise::SeededNoise;
use mc_math::shader_pack::ShaderMode;
use mc_math::waypoint_nav::DimensionId as NavDimensionId;
use mc_simulation::advancements::{AdvancementDef, AdvancementId};
use mc_simulation::dimensions::{DimensionId, GraphicsQuality, PortalWorldAdapter};
use mc_simulation::end_dimension::EndWorldAdapter;
use mc_simulation::fluids::FluidWorldAdapter;
use mc_simulation::multiplayer_protocol::ChatMessage;
use mc_simulation::neo_remaster::ColorGradeId;
use mc_simulation::ultra_assets::UltraAssetPrefs;
use mc_simulation::weather_sim::WeatherType;
use mc_simulation::world_presets::WorldPresetId;
use mc_telemetry::perf_optimizer::pack_block_key;
use mc_telemetry::player_settings::PlayerSettings;
use mc_telemetry::render_perf::RenderBackendKind;
use mc_telemetry::world_stats::PersistedWorldStats;

use crate::chat_command_system::{GameMode, TimeOfDayPreset};
use crate::save_persistence::WorldModification;

pub const SEA_LEVEL: i32 = 20;
pub const HOTBAR_SIZE: usize = 9;
pub const INVENTORY_SIZE: usize = 36;
pub const CANARY_MAX_RENDER_DISTANCE: i32 = 512;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WorldWaypoint {
    pub id: String,
    pub name: String,
    pub x: i32,
    pub y: i32,
    pub z: i32,
    pub dimension: NavDimensionId,
    pub color: String,
    pub created_at_ms: u64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum AppState {
    Title,
    Playing,
    Inventory,
    Furnace,
    Chest,
    Enchant,
    Trade,
    Anvil,
    Beacon,
    Smithing,
    WorldMap,
    Advancements,
    Multiplayer,
    GDrive,
    GSheets,
    Gmail,
    GMaps,
    Workspace,
    Paused,
    GameOver,
}

impl AppState {
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Title => "title",
            Self::Playing => "playing",
            Self::Inventory => "inventory",
            Self::Furnace => "furnace",
            Self::Chest => "chest",
            Self::Enchant => "enchant",
            Self::Trade => "trade",
            Self::Anvil => "anvil",
            Self::Beacon => "beacon",
            Self::Smithing => "smithing",
            Self::WorldMap => "worldmap",
            Self::Advancements => "advancements",
            Self::Multiplayer => "multiplayer",
            Self::GDrive => "gdrive",
            Self::GSheets => "gsheets",
            Self::Gmail => "gmail",
            Self::GMaps => "gmaps",
            Self::Workspace => "workspace",
            Self::Paused => "paused",
            Self::GameOver => "gameover",
        }
    }

    #[must_use]
    pub const fn is_resumable_overlay(self) -> bool {
        matches!(
            self,
            Self::Paused
                | Self::Inventory
                | Self::Furnace
                | Self::Chest
                | Self::Enchant
                | Self::Trade
                | Self::Anvil
                | Self::Beacon
                | Self::Smithing
                | Self::WorldMap
                | Self::Advancements
                | Self::Multiplayer
                | Self::GDrive
                | Self::GSheets
                | Self::Gmail
                | Self::GMaps
                | Self::Workspace
        )
    }

    #[must_use]
    pub const fn is_modal_in_play(self) -> bool {
        matches!(
            self,
            Self::Inventory
                | Self::Furnace
                | Self::Chest
                | Self::Enchant
                | Self::Trade
                | Self::Anvil
                | Self::Beacon
        )
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CameraView {
    First,
    Third,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TimeLabel {
    Dawn,
    Day,
    Sunset,
    Night,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CardinalDirection {
    N,
    NE,
    E,
    SE,
    S,
    SW,
    W,
    NW,
}

impl CardinalDirection {
    #[must_use]
    pub fn from_yaw(yaw: f64) -> Self {
        let deg = ((-yaw.to_degrees()) % 360.0 + 360.0) % 360.0;
        let idx = (((deg + 22.5) / 45.0).floor() as usize) % 8;
        match idx {
            0 => Self::N,
            1 => Self::NE,
            2 => Self::E,
            3 => Self::SE,
            4 => Self::S,
            5 => Self::SW,
            6 => Self::W,
            _ => Self::NW,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ActiveBeaconHud {
    pub x: i32,
    pub y: i32,
    pub z: i32,
    pub tier: u8,
    pub sky_clear: bool,
    pub effect: Option<BeaconEffectId>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct ActiveBossHud {
    pub name: String,
    pub hp: u32,
    pub max_hp: u32,
}

#[derive(Debug, Clone, PartialEq)]
pub struct InspectedMobHud {
    pub id: u32,
    pub kind: String,
    pub name: String,
    pub hp: u32,
    pub max_hp: u32,
    pub hostile: bool,
    pub tamed: bool,
    pub is_baby: bool,
    pub distance: f64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct DeathLocation {
    pub x: i32,
    pub y: i32,
    pub z: i32,
    pub dimension: DimensionId,
}

#[derive(Debug, Clone, PartialEq)]
pub struct MultiplayerPlayerHud {
    pub id: String,
    pub name: String,
    pub color: String,
    pub dimension: DimensionId,
    pub x: f64,
    pub y: f64,
    pub z: f64,
}

#[derive(Debug, Clone, PartialEq)]
pub struct MultiplayerHudSnapshot {
    pub connected: bool,
    pub room_id: String,
    pub room_seed: String,
    pub player_name: String,
    pub error_message: Option<String>,
    pub players: Vec<MultiplayerPlayerHud>,
}

impl Default for MultiplayerHudSnapshot {
    fn default() -> Self {
        Self {
            connected: false,
            room_id: "SURVIVAL-1".to_string(),
            room_seed: "MINECRAFT-42".to_string(),
            player_name: "Стив".to_string(),
            error_message: None,
            players: Vec::new(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RaidHudState {
    pub active: bool,
    pub wave: u8,
    pub max_waves: u8,
    pub remaining_mobs: u32,
}

impl Default for RaidHudState {
    fn default() -> Self {
        Self {
            active: false,
            wave: 0,
            max_waves: 3,
            remaining_mobs: 0,
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct UltraAssetsHudStatus {
    pub prefs: UltraAssetPrefs,
    pub textures_4k_ready: bool,
    pub textures_4k_resolution: String,
    pub models_loaded: usize,
    pub models_total: usize,
    pub flac_enabled: bool,
}

#[derive(Debug, Clone, PartialEq)]
pub struct CameraState {
    pub position: [f64; 3],
    pub yaw: f64,
    pub pitch: f64,
    pub roll: f64,
    pub fov: f64,
    pub aspect: f64,
    pub forward: [f64; 3],
}

impl Default for CameraState {
    fn default() -> Self {
        Self {
            position: [0.5, 28.0, 0.5],
            yaw: 0.0,
            pitch: 0.0,
            roll: 0.0,
            fov: 72.0,
            aspect: 16.0 / 9.0,
            forward: [0.0, 0.0, -1.0],
        }
    }
}

impl CameraState {
    #[inline]
    pub fn recompute_forward(&mut self) {
        let cp = self.pitch.cos();
        self.forward = [-self.yaw.sin() * cp, self.pitch.sin(), -self.yaw.cos() * cp];
    }
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct ViewmodelState {
    pub visible: bool,
    pub position: [f64; 3],
    pub rotation: [f64; 3],
    pub held_item: Option<BlockId>,
    pub offhand_item: Option<BlockId>,
    pub crack_visible: bool,
    pub crack_stage: u8,
    pub highlight_visible: bool,
    pub highlight_pos: [i32; 3],
    pub highlight_interactive: bool,
}

impl Default for ViewmodelState {
    fn default() -> Self {
        Self {
            visible: false,
            position: [0.0; 3],
            rotation: [0.0; 3],
            held_item: None,
            offhand_item: None,
            crack_visible: false,
            crack_stage: 0,
            highlight_visible: false,
            highlight_pos: [0; 3],
            highlight_interactive: false,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct SkyState {
    pub time_of_day: f64,
    pub day_count: u32,
    pub weather: WeatherType,
    pub weather_blend: f64,
    pub daylight: f64,
    pub sun_dir: [f64; 3],
    pub sky_zenith_rgb: [f32; 3],
    pub sky_horizon_rgb: [f32; 3],
    pub sun_glow_rgb: [f32; 3],
    weather_cycle_timer: f64,
}

impl Default for SkyState {
    fn default() -> Self {
        Self {
            time_of_day: 0.22,
            day_count: 1,
            weather: WeatherType::Clear,
            weather_blend: 0.0,
            daylight: 0.95,
            sun_dir: [0.4, 0.85, 0.35],
            sky_zenith_rgb: [0.23, 0.51, 0.96],
            sky_horizon_rgb: [0.66, 0.85, 1.0],
            sun_glow_rgb: [1.0, 0.95, 0.8],
            weather_cycle_timer: 180.0,
        }
    }
}

impl SkyState {
    #[must_use]
    pub fn is_night(&self) -> bool {
        self.time_of_day >= 0.54 && self.time_of_day <= 0.96
    }

    #[must_use]
    pub fn time_label(&self) -> TimeLabel {
        if self.time_of_day < 0.08 || self.time_of_day >= 0.94 {
            TimeLabel::Dawn
        } else if self.time_of_day < 0.44 {
            TimeLabel::Day
        } else if self.time_of_day < 0.55 {
            TimeLabel::Sunset
        } else {
            TimeLabel::Night
        }
    }

    pub fn set_preset(&mut self, preset: TimeOfDayPreset) {
        self.time_of_day = match preset {
            TimeOfDayPreset::Dawn => 0.026,
            TimeOfDayPreset::Day => 0.22,
            TimeOfDayPreset::Sunset => 0.48,
            TimeOfDayPreset::Night => 0.75,
        };
    }

    pub fn set_weather(&mut self, weather: WeatherType, immediate: bool) {
        self.weather = weather;
        if immediate {
            self.weather_blend = if weather == WeatherType::Clear {
                0.0
            } else {
                1.0
            };
        }
    }

    pub fn update(
        &mut self,
        dt: f64,
        dimension: DimensionId,
        do_daylight_cycle: bool,
        do_weather_cycle: bool,
    ) {
        if do_daylight_cycle && dimension == DimensionId::Overworld {
            self.time_of_day += dt / 600.0;
            if self.time_of_day >= 1.0 {
                self.time_of_day -= 1.0;
                self.day_count = self.day_count.saturating_add(1);
            }
        }
        if do_weather_cycle && dimension == DimensionId::Overworld {
            self.weather_cycle_timer -= dt;
            if self.weather_cycle_timer <= 0.0 {
                self.weather_cycle_timer = 180.0;
                self.weather = match self.weather {
                    WeatherType::Clear => WeatherType::Rain,
                    WeatherType::Rain => WeatherType::Clear,
                    WeatherType::Snow => WeatherType::Clear,
                };
            }
        }
        let target_blend = if self.weather == WeatherType::Clear || dimension != DimensionId::Overworld
        {
            0.0
        } else {
            1.0
        };
        self.weather_blend += (target_blend - self.weather_blend) * (dt * 1.4).min(1.0);

        let angle = self.time_of_day * TAU;
        let sx = angle.cos();
        let sy = angle.sin();
        let sz = -0.24;
        let len = (sx * sx + sy * sy + sz * sz).sqrt().max(1e-6);
        self.sun_dir = [sx / len, sy / len, sz / len];
        self.daylight = (sy * 1.2 + 0.25).clamp(0.06, 1.0);
    }
}

/// Typed audio events emitted by `MinecraftEngine` for the WebAudio / cpal / FLAC backend.
#[derive(Debug, Clone, PartialEq)]
pub enum EngineAudioEvent {
    Swing,
    Pickup,
    ItemDrop,
    Hurt,
    Advancement,
    AnvilClang,
    BeaconActivate,
    ChestOpen,
    DragonRoar,
    EndermanScream,
    EndermanTeleport,
    CreeperHiss,
    BowShoot,
    TotemResurrect,
    RaidHorn,
    WardenSonicBoom,
    SculkClick,
    SteamHiss,
    AmethystChime,
    SpyglassClick(bool),
    WaterSplash(bool),
    SwimStroke,
    Jump(SoundMaterial),
    Land { material: SoundMaterial, heavy: bool },
    Footstep {
        material: SoundMaterial,
        sprinting: bool,
        sneaking: bool,
        wet: bool,
        armored: bool,
    },
    MineTick { material: SoundMaterial, progress: f64 },
    BlockBreak(SoundMaterial),
    BlockPlace(SoundMaterial),
    DoorToggle(bool),
    SilenceAmbient,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct VoxelEdit {
    pub x: i32,
    pub y: i32,
    pub z: i32,
    pub block_id: BlockId,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct UndoBatch {
    pub label: String,
    pub dimension: DimensionId,
    pub previous_blocks: Vec<VoxelEdit>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BlueprintId {
    OakCabin,
    WatchTower,
    StoneBridge,
    NetherShrine,
}

impl BlueprintId {
    #[must_use]
    pub const fn label_ru(self) -> &'static str {
        match self {
            Self::OakCabin => "Дубовая хижина",
            Self::WatchTower => "Сторожевая башня",
            Self::StoneBridge => "Каменный мост",
            Self::NetherShrine => "Святилище Незера",
        }
    }

    #[must_use]
    pub fn parse(raw: &str) -> Option<Self> {
        match raw.trim().to_ascii_lowercase().as_str() {
            "cabin" | "house" | "oak_cabin" | "хижина" | "дом" => Some(Self::OakCabin),
            "tower" | "watch_tower" | "башня" => Some(Self::WatchTower),
            "bridge" | "stone_bridge" | "мост" => Some(Self::StoneBridge),
            "shrine" | "nether_shrine" | "святилище" => Some(Self::NetherShrine),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum VibrationSource {
    Step,
    Sprint,
    Mine,
    Place,
    Projectile,
    Explosion,
}

impl VibrationSource {
    #[must_use]
    pub const fn loudness(self, sneaking: bool) -> u8 {
        if sneaking && matches!(self, Self::Step | Self::Sprint) {
            return 0;
        }
        match self {
            Self::Step => 4,
            Self::Sprint => 8,
            Self::Mine | Self::Place => 10,
            Self::Projectile => 12,
            Self::Explosion => 15,
        }
    }
}

/// Lightweight mob entity representation bridged to `MobManager`.
#[derive(Debug, Clone, PartialEq)]
pub struct EngineMob {
    pub id: u32,
    pub kind: String,
    pub x: f64,
    pub y: f64,
    pub z: f64,
    pub vx: f64,
    pub vy: f64,
    pub vz: f64,
    pub hp: f64,
    pub max_hp: u32,
    pub hostile: bool,
    pub tamed: bool,
    pub is_baby: bool,
    pub dead: bool,
    pub dying_timer: f64,
}

#[derive(Debug, Clone, Default)]
pub struct EngineMobSim {
    pub mobs: Vec<EngineMob>,
    next_id: u32,
}

impl EngineMobSim {
    #[must_use]
    pub fn new() -> Self {
        Self {
            mobs: Vec::new(),
            next_id: 1,
        }
    }

    pub fn spawn_mob(&mut self, kind: &str, x: f64, y: f64, z: f64) -> u32 {
        let id = self.next_id;
        self.next_id = self.next_id.saturating_add(1);
        let (max_hp, hostile) = match kind {
            "wither_boss" => (300, true),
            "warden" => (200, true),
            "ravager" => (80, true),
            "guardian" => (40, true),
            "zombie" | "skeleton" | "creeper" | "blaze" | "enderman" | "pillager" | "evoker" => {
                (20, true)
            }
            "iron_golem" => (100, false),
            "horse" => (24, false),
            _ => (10, false),
        };
        self.mobs.push(EngineMob {
            id,
            kind: kind.to_string(),
            x,
            y,
            z,
            vx: 0.0,
            vy: 0.0,
            vz: 0.0,
            hp: f64::from(max_hp),
            max_hp,
            hostile,
            tamed: false,
            is_baby: false,
            dead: false,
            dying_timer: 0.0,
        });
        id
    }

    pub fn despawn_hostiles(&mut self) {
        self.mobs.retain(|m| !m.hostile);
    }

    pub fn clear_all(&mut self) {
        self.mobs.clear();
    }
}
