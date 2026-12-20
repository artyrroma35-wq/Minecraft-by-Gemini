//! `mc_wasm` — Full Pure-Rust WebAssembly (`wasm32-unknown-unknown`) Engine & GPU/Audio/HUD Kernel.
//!
//! Owns 100% of game state, `-64..319` paletted world generation, `u64` Binary Greedy Meshing,
//! GPU-ready float32 vertex/index buffers, 3D SoA Mob simulation + dynamic mesh generation,
//! AABB player physics & raycast block editing, `DynamicSkySystem` + perspective MVP camera math,
//! `mc_ui` HUD draw-command buffer generation, and 32-bit float procedural DSP audio output.
//!
//! Zero Three.js, zero React, zero TypeScript gameplay logic required in the browser host.

pub mod glb_loader;
pub mod live_logic;
pub mod live_mesher;
pub mod v15_compute;
pub mod v20_compute;

include!("lib_parts/part_01.rs");
include!("lib_parts/part_02.rs");
include!("lib_parts/part_03.rs");
include!("lib_parts/part_04.rs");
