//! Pure Rust 2024 port of `src/engine/MinecraftEngine.ts`.
//!
//! Orchestrates tri-dimension worlds (Overworld / Nether / End), player physics,
//! zero-GC 3D DDA voxel raycasting, mining & placement, melee/ranged/End-boss combat,
//! fluids & crops, Sound 2.0 3D voxel acoustics, circular 512-chunk streaming,
//! builder tools with undo stack, modals/crafting/anvil/smithing/trading/beacons,
//! save/load snapshots, and throttled `HudSnapshot` emission — with zero `unsafe`.


pub mod actions;
pub mod simulation;
pub mod types;

#[cfg(test)]
mod tests;

include!("mod_parts/part_01.rs");
include!("mod_parts/part_02.rs");
