//! Pure-Rust Live Chunk Lighting & 4K PBR Geometry Mesher (`mc_wasm`).
//!
//! Computes 100% of chunk graphics buffers in compiled Rust WASM linear memory:
//! - 3D RGB Colored Block-Light BFS + Overworld Skylight Columns & Lateral Spill (`24x64x24` halo)
//! - Flat `18x66x18` padded block & opacity halo
//! - Pass 1: Cutout flora cross-billboards (with `aSway = 0.82`), Leaves (`aSway = 0.24`),
//!   Glass, Ice, Lava, and non-flat Water faces with smooth AO + smooth RGB lighting
//! - Pass 2: Full-opaque 2D-slice Greedy Meshing with 8-neighbor smooth AO, smooth RGB lighting,
//!   diagonal anisotropy flip, 4x4 organic grass foliage tinting, and 4K PBR `aTileRect` UVs
//! - Pass 2B: Capped 4x4 Greedy Flat Water surfaces (`y + 0.88`)
//! - O(1) analytical AABB + BoundingSphere bounds per layer (`opaque`, `cutout`, `water`)
//!
//! TypeScript + Three.js purely displays these Rust-generated `Float32Array`/`Uint32Array` buffers.


include!("live_mesher_parts/part_01.rs");
include!("live_mesher_parts/part_02.rs");
include!("live_mesher_parts/part_03.rs");
include!("live_mesher_parts/part_04.rs");
include!("live_mesher_parts/part_05.rs");
