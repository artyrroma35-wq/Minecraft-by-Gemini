//! Frame-by-frame simulation loop (`step`), combat & damage mitigation,
//! mining & right-click block/item interaction, explosions, projectiles,
//! directional circular chunk streaming (up to 512-chunk Canary radius),
//! Sound 2.0 voxel acoustics, and HUD snapshot construction for `MinecraftEngine`.


include!("simulation_parts/part_01.rs");
include!("simulation_parts/part_02.rs");
include!("simulation_parts/part_03.rs");
include!("simulation_parts/part_04.rs");
include!("simulation_parts/part_05.rs");
