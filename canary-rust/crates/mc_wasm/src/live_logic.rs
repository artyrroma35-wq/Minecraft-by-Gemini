//! Ultra-fast Pure-Rust Live Gameplay Logic Kernel for the Hybrid Architecture.
//!
//! Owns the active `16x64x16` chunk voxel store, exact AABB player physics & block collisions,
//! zero-allocation Amanatides & Woo 3D DDA voxel raycasting, and batched mob physics,
//! herd separation, hazard lookahead, spider climbing, and step-up jumping — all executing
//! natively in WebAssembly linear memory while TypeScript + Three.js handles rendering.


include!("live_logic_parts/part_01.rs");
include!("live_logic_parts/part_02.rs");
include!("live_logic_parts/part_03.rs");
