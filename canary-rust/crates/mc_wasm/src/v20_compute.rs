//! Rust V2.0 Compute Kernel (`mc_wasm`, ABI 20000)
//!
//! Adds two pure-Rust, zero-`unsafe` real-time simulation subsystems over linear memory:
//! 1. Bounded 3D fluid cellular automaton (`32×32×32` local volume) supporting:
//!    - Gravity waterfall/lavafall flow
//!    - Distance-limited horizontal spread (`Water: 7`, `Overworld Lava: 3`, `Nether Lava: 6`)
//!    - Water + Lava reactions (`Cobblestone`, `Obsidian`, `Stone`)
//!    - Packed delta output buffer `[x, y, z, cell_code]` for zero-GC host updates
//! 2. 3D grid A* pathfinder (`32×32×32` walkable/hazard volume) for the MineAI 3D companion
//!    and smart mobs:
//!    - Safe step-up / step-down (+/- 1 block height transitions)
//!    - Hazard/lava penalty & cliff avoidance
//!    - Packed waypoint output buffer `[x, y, z]`
//!
//! Zero `unsafe` code (`#[forbid(unsafe_code)]` workspace lint).

use std::cmp::Ordering;
use std::collections::{BinaryHeap, VecDeque};
use std::sync::{Mutex, OnceLock};

pub const V20_ABI_VERSION: u32 = 20_000;
pub const V20_VOL_SIZE: usize = 32;
pub const V20_VOL_LEN: usize = V20_VOL_SIZE * V20_VOL_SIZE * V20_VOL_SIZE; // 32,768

// Cell encodings in the local 32x32x32 fluid volume
pub const CELL_AIR: u8 = 0;
pub const CELL_SOLID: u8 = 1;
pub const CELL_WATER: u8 = 2;
pub const CELL_LAVA: u8 = 3;
pub const CELL_COBBLESTONE: u8 = 4;
pub const CELL_OBSIDIAN: u8 = 5;
pub const CELL_STONE: u8 = 6;

// Hazard / walkability encodings in the A* volume
pub const NAV_OPEN: u8 = 0;
pub const NAV_SOLID: u8 = 1;
pub const NAV_HAZARD: u8 = 2; // lava / fire / deep drop penalty

pub const FLUID_SOURCE_LEVEL: u8 = 8;
pub const FLUID_FALLING_LEVEL: u8 = 9;
pub const WATER_MAX_SPREAD: u8 = 7;
pub const LAVA_MAX_SPREAD_OVERWORLD: u8 = 3;
pub const LAVA_MAX_SPREAD_NETHER: u8 = 6;

const MAX_DELTA_EVENTS: usize = 4096;
const MAX_PATH_LEN: usize = 512;

#[inline]
fn vol_idx(x: usize, y: usize, z: usize) -> usize {
    (y << 10) | (z << 5) | x
}

#[inline]
fn unpack_idx(idx: usize) -> (usize, usize, usize) {
    let x = idx & 31;
    let z = (idx >> 5) & 31;
    let y = (idx >> 10) & 31;
    (x, y, z)
}

#[derive(Debug, Clone, Copy, Eq, PartialEq)]
struct AStarNode {
    idx: usize,
    g_cost: u32,
    f_cost: u32,
}

impl Ord for AStarNode {
    fn cmp(&self, other: &Self) -> Ordering {
        // Reverse order for min-heap
        other
            .f_cost
            .cmp(&self.f_cost)
            .then_with(|| other.g_cost.cmp(&self.g_cost))
    }
}

impl PartialOrd for AStarNode {
    fn partial_cmp(&self, other: &Self) -> Option<Ordering> {
        Some(self.cmp(other))
    }
}

#[derive(Debug)]
pub struct V20ComputeState {
    // Fluid volume state
    fluid_cells: Box<[u8; V20_VOL_LEN]>,
    fluid_levels: Box<[u8; V20_VOL_LEN]>,
    fluid_queued: Box<[u8; V20_VOL_LEN]>,
    fluid_queue: VecDeque<usize>,
    fluid_is_nether: bool,
    pub fluid_deltas: Vec<u8>, // packed 4 bytes per event: [x, y, z, cell_code]
    pub fluid_steps_total: u32,
    pub fluid_reactions_total: u32,

    // A* pathfinding state
    nav_cells: Box<[u8; V20_VOL_LEN]>,
    pub path_out: Vec<u8>, // packed 3 bytes per waypoint: [x, y, z]
    pub path_len: u32,
    pub path_nodes_explored: u32,
    pub path_calls_total: u32,
}

impl Default for V20ComputeState {
    fn default() -> Self {
        Self {
            fluid_cells: Box::new([CELL_AIR; V20_VOL_LEN]),
            fluid_levels: Box::new([0u8; V20_VOL_LEN]),
            fluid_queued: Box::new([0u8; V20_VOL_LEN]),
            fluid_queue: VecDeque::with_capacity(1024),
            fluid_is_nether: false,
            fluid_deltas: Vec::with_capacity(MAX_DELTA_EVENTS * 4),
            fluid_steps_total: 0,
            fluid_reactions_total: 0,

            nav_cells: Box::new([NAV_OPEN; V20_VOL_LEN]),
            path_out: Vec::with_capacity(MAX_PATH_LEN * 3),
            path_len: 0,
            path_nodes_explored: 0,
            path_calls_total: 0,
        }
    }
}

impl V20ComputeState {
    pub fn reset_fluid(&mut self, is_nether: bool) {
        self.fluid_cells.fill(CELL_AIR);
        self.fluid_levels.fill(0);
        self.fluid_queued.fill(0);
        self.fluid_queue.clear();
        self.fluid_deltas.clear();
        self.fluid_is_nether = is_nether;
    }

    fn enqueue(&mut self, idx: usize) {
        if idx < V20_VOL_LEN
            && self.fluid_queued[idx] == 0
            && (self.fluid_cells[idx] == CELL_WATER || self.fluid_cells[idx] == CELL_LAVA)
        {
            self.fluid_queued[idx] = 1;
            self.fluid_queue.push_back(idx);
        }
    }

    fn enqueue_neighbors(&mut self, x: usize, y: usize, z: usize) {
        if x > 0 {
            self.enqueue(vol_idx(x - 1, y, z));
        }
        if x + 1 < V20_VOL_SIZE {
            self.enqueue(vol_idx(x + 1, y, z));
        }
        if z > 0 {
            self.enqueue(vol_idx(x, y, z - 1));
        }
        if z + 1 < V20_VOL_SIZE {
            self.enqueue(vol_idx(x, y, z + 1));
        }
        if y > 0 {
            self.enqueue(vol_idx(x, y - 1, z));
        }
        if y + 1 < V20_VOL_SIZE {
            self.enqueue(vol_idx(x, y + 1, z));
        }
    }

    fn push_delta(&mut self, x: usize, y: usize, z: usize, code: u8) {
        if self.fluid_deltas.len() < MAX_DELTA_EVENTS * 4 {
            self.fluid_deltas.push(x as u8);
            self.fluid_deltas.push(y as u8);
            self.fluid_deltas.push(z as u8);
            self.fluid_deltas.push(code);
        }
    }

    pub fn set_fluid_cell(&mut self, x: usize, y: usize, z: usize, code: u8, level: u8) -> u32 {
        if x >= V20_VOL_SIZE || y >= V20_VOL_SIZE || z >= V20_VOL_SIZE {
            return 0;
        }
        let idx = vol_idx(x, y, z);
        self.fluid_cells[idx] = code;
        self.fluid_levels[idx] = if code == CELL_WATER || code == CELL_LAVA {
            level.min(FLUID_FALLING_LEVEL)
        } else {
            0
        };
        self.enqueue(idx);
        self.enqueue_neighbors(x, y, z);
        1
    }

    pub fn get_fluid_cell(&self, x: usize, y: usize, z: usize) -> u8 {
        if x >= V20_VOL_SIZE || y >= V20_VOL_SIZE || z >= V20_VOL_SIZE {
            return CELL_AIR;
        }
        self.fluid_cells[vol_idx(x, y, z)]
    }

    pub fn get_fluid_level(&self, x: usize, y: usize, z: usize) -> u8 {
        if x >= V20_VOL_SIZE || y >= V20_VOL_SIZE || z >= V20_VOL_SIZE {
            return 0;
        }
        self.fluid_levels[vol_idx(x, y, z)]
    }

    pub fn step_fluid(&mut self, max_updates: usize) -> u32 {
        self.fluid_deltas.clear();
        let limit = max_updates.clamp(1, 2048);
        let mut processed = 0usize;

        while processed < limit {
            let Some(idx) = self.fluid_queue.pop_front() else {
                break;
            };
            self.fluid_queued[idx] = 0;
            processed += 1;

            let (x, y, z) = unpack_idx(idx);
            let cell = self.fluid_cells[idx];
            if cell != CELL_WATER && cell != CELL_LAVA {
                continue;
            }

            let other = if cell == CELL_WATER {
                CELL_LAVA
            } else {
                CELL_WATER
            };
            let max_spread = if cell == CELL_WATER {
                WATER_MAX_SPREAD
            } else if self.fluid_is_nether {
                LAVA_MAX_SPREAD_NETHER
            } else {
                LAVA_MAX_SPREAD_OVERWORLD
            };
            let mut lvl = self.fluid_levels[idx];
            if lvl == 0 {
                lvl = FLUID_SOURCE_LEVEL;
                self.fluid_levels[idx] = lvl;
            }

            // 1. Validate adjacent Water + Lava contact reaction
            if cell == CELL_LAVA {
                let mut reacted = false;
                let dirs: [(isize, isize, isize); 5] = [
                    (1, 0, 0),
                    (-1, 0, 0),
                    (0, 0, 1),
                    (0, 0, -1),
                    (0, 1, 0),
                ];
                for (dx, dy, dz) in dirs {
                    let nx = x as isize + dx;
                    let ny = y as isize + dy;
                    let nz = z as isize + dz;
                    if nx < 0
                        || ny < 0
                        || nz < 0
                        || nx >= V20_VOL_SIZE as isize
                        || ny >= V20_VOL_SIZE as isize
                        || nz >= V20_VOL_SIZE as isize
                    {
                        continue;
                    }
                    let nidx = vol_idx(nx as usize, ny as usize, nz as usize);
                    if self.fluid_cells[nidx] == other {
                        let hardened = if lvl == FLUID_SOURCE_LEVEL {
                            CELL_OBSIDIAN
                        } else {
                            CELL_COBBLESTONE
                        };
                        self.fluid_cells[idx] = hardened;
                        self.fluid_levels[idx] = 0;
                        self.fluid_reactions_total = self.fluid_reactions_total.wrapping_add(1);
                        self.push_delta(x, y, z, hardened);
                        self.enqueue_neighbors(x, y, z);
                        reacted = true;
                        break;
                    }
                }
                if reacted {
                    continue;
                }
            }

            // 2. Gravity downward flow
            if y > 0 {
                let bidx = vol_idx(x, y - 1, z);
                let below = self.fluid_cells[bidx];
                if below == other {
                    let blvl = self.fluid_levels[bidx];
                    let hardened = if cell == CELL_WATER {
                        if blvl == FLUID_SOURCE_LEVEL {
                            CELL_OBSIDIAN
                        } else {
                            CELL_STONE
                        }
                    } else {
                        CELL_COBBLESTONE
                    };
                    self.fluid_cells[bidx] = hardened;
                    self.fluid_levels[bidx] = 0;
                    self.fluid_reactions_total = self.fluid_reactions_total.wrapping_add(1);
                    self.push_delta(x, y - 1, z, hardened);
                    self.enqueue_neighbors(x, y - 1, z);
                    continue;
                }
                if below == CELL_AIR {
                    self.fluid_cells[bidx] = cell;
                    self.fluid_levels[bidx] = FLUID_FALLING_LEVEL;
                    self.push_delta(x, y - 1, z, cell);
                    self.enqueue(bidx);
                    self.enqueue_neighbors(x, y - 1, z);
                    if lvl != FLUID_SOURCE_LEVEL {
                        continue;
                    }
                } else if below == cell && self.fluid_levels[bidx] < FLUID_FALLING_LEVEL && self.fluid_levels[bidx] != FLUID_SOURCE_LEVEL {
                    self.fluid_levels[bidx] = FLUID_FALLING_LEVEL;
                    self.enqueue(bidx);
                    if lvl != FLUID_SOURCE_LEVEL {
                        continue;
                    }
                }
            }

            // 3. Horizontal distance-limited spread
            let next_lvl = if lvl == FLUID_SOURCE_LEVEL || lvl == FLUID_FALLING_LEVEL {
                max_spread
            } else if lvl > 1 {
                lvl - 1
            } else {
                0
            };
            if next_lvl == 0 {
                continue;
            }

            let hdirs: [(isize, isize); 4] = [(1, 0), (-1, 0), (0, 1), (0, -1)];
            for (dx, dz) in hdirs {
                let nx = x as isize + dx;
                let nz = z as isize + dz;
                if nx < 0 || nz < 0 || nx >= V20_VOL_SIZE as isize || nz >= V20_VOL_SIZE as isize {
                    continue;
                }
                let ux = nx as usize;
                let uz = nz as usize;
                let nidx = vol_idx(ux, y, uz);
                let ncell = self.fluid_cells[nidx];
                if ncell == other {
                    let nlvl = self.fluid_levels[nidx];
                    let hardened = if cell == CELL_LAVA {
                        if lvl == FLUID_SOURCE_LEVEL {
                            CELL_OBSIDIAN
                        } else {
                            CELL_COBBLESTONE
                        }
                    } else if nlvl == FLUID_SOURCE_LEVEL {
                        CELL_OBSIDIAN
                    } else {
                        CELL_COBBLESTONE
                    };
                    self.fluid_cells[nidx] = hardened;
                    self.fluid_levels[nidx] = 0;
                    self.fluid_reactions_total = self.fluid_reactions_total.wrapping_add(1);
                    self.push_delta(ux, y, uz, hardened);
                    self.enqueue_neighbors(ux, y, uz);
                } else if ncell == CELL_AIR {
                    self.fluid_cells[nidx] = cell;
                    self.fluid_levels[nidx] = next_lvl;
                    self.push_delta(ux, y, uz, cell);
                    self.enqueue(nidx);
                } else if ncell == cell {
                    let cur_n = self.fluid_levels[nidx];
                    if cur_n != FLUID_SOURCE_LEVEL && cur_n < next_lvl {
                        self.fluid_levels[nidx] = next_lvl;
                        self.enqueue(nidx);
                    }
                }
            }
        }

        self.fluid_steps_total = self.fluid_steps_total.wrapping_add(1);
        (self.fluid_deltas.len() / 4) as u32
    }

    pub fn count_active_fluid_cells(&self) -> u32 {
        let mut count = 0u32;
        for &c in self.fluid_cells.iter() {
            if c == CELL_WATER || c == CELL_LAVA {
                count += 1;
            }
        }
        count
    }

    // --- 3D Grid A* Pathfinding for MineAI Companion & Smart Mobs ---

    pub fn reset_nav(&mut self) {
        self.nav_cells.fill(NAV_OPEN);
        self.path_out.clear();
        self.path_len = 0;
        self.path_nodes_explored = 0;
    }

    pub fn set_nav_cell(&mut self, x: usize, y: usize, z: usize, code: u8) -> u32 {
        if x >= V20_VOL_SIZE || y >= V20_VOL_SIZE || z >= V20_VOL_SIZE {
            return 0;
        }
        self.nav_cells[vol_idx(x, y, z)] = code;
        1
    }

    #[inline]
    fn is_walkable(&self, x: usize, y: usize, z: usize) -> Option<u32> {
        if x >= V20_VOL_SIZE || y >= V20_VOL_SIZE || z >= V20_VOL_SIZE {
            return None;
        }
        let feet = self.nav_cells[vol_idx(x, y, z)];
        if feet == NAV_SOLID {
            return None;
        }
        if y + 1 < V20_VOL_SIZE && self.nav_cells[vol_idx(x, y + 1, z)] == NAV_SOLID {
            return None;
        }
        if feet == NAV_HAZARD {
            return Some(12);
        }
        if y == 0 {
            return Some(2);
        }
        let below = self.nav_cells[vol_idx(x, y - 1, z)];
        if below == NAV_SOLID {
            Some(1)
        } else if below == NAV_HAZARD {
            Some(18)
        } else {
            // Unstable air under feet — cliff drop penalty
            Some(6)
        }
    }

    #[inline]
    fn heuristic(ax: usize, ay: usize, az: usize, bx: usize, by: usize, bz: usize) -> u32 {
        let dx = ax.abs_diff(bx) as u32;
        let dy = ay.abs_diff(by) as u32;
        let dz = az.abs_diff(bz) as u32;
        dx + dy + dz
    }

    pub fn find_path(
        &mut self,
        sx: usize,
        sy: usize,
        sz: usize,
        gx: usize,
        gy: usize,
        gz: usize,
        max_expansions: usize,
    ) -> u32 {
        self.path_out.clear();
        self.path_len = 0;
        self.path_nodes_explored = 0;
        self.path_calls_total = self.path_calls_total.wrapping_add(1);

        if sx >= V20_VOL_SIZE
            || sy >= V20_VOL_SIZE
            || sz >= V20_VOL_SIZE
            || gx >= V20_VOL_SIZE
            || gy >= V20_VOL_SIZE
            || gz >= V20_VOL_SIZE
        {
            return 0;
        }

        let start = vol_idx(sx, sy, sz);
        let goal = vol_idx(gx, gy, gz);
        if start == goal {
            self.path_out.push(sx as u8);
            self.path_out.push(sy as u8);
            self.path_out.push(sz as u8);
            self.path_len = 1;
            return 1;
        }

        let mut g_score = vec![u32::MAX; V20_VOL_LEN];
        let mut came_from = vec![u32::MAX; V20_VOL_LEN];
        let mut closed = vec![0u8; V20_VOL_LEN];
        let mut open = BinaryHeap::new();

        g_score[start] = 0;
        open.push(AStarNode {
            idx: start,
            g_cost: 0,
            f_cost: Self::heuristic(sx, sy, sz, gx, gy, gz),
        });

        let limit = max_expansions.clamp(32, 8192);
        let mut found = false;
        let mut explored = 0u32;

        while let Some(current) = open.pop() {
            if closed[current.idx] != 0 {
                continue;
            }
            closed[current.idx] = 1;
            explored += 1;

            if current.idx == goal {
                found = true;
                break;
            }
            if explored as usize >= limit {
                break;
            }

            let (cx, cy, cz) = unpack_idx(current.idx);
            let hdirs: [(isize, isize); 4] = [(1, 0), (-1, 0), (0, 1), (0, -1)];
            let y_offsets: [isize; 3] = [0, 1, -1];

            for (dx, dz) in hdirs {
                let nx_i = cx as isize + dx;
                let nz_i = cz as isize + dz;
                if nx_i < 0
                    || nz_i < 0
                    || nx_i >= V20_VOL_SIZE as isize
                    || nz_i >= V20_VOL_SIZE as isize
                {
                    continue;
                }
                let nx = nx_i as usize;
                let nz = nz_i as usize;

                for dy in y_offsets {
                    let ny_i = cy as isize + dy;
                    if ny_i < 0 || ny_i >= V20_VOL_SIZE as isize {
                        continue;
                    }
                    let ny = ny_i as usize;
                    let nidx = vol_idx(nx, ny, nz);
                    if closed[nidx] != 0 {
                        continue;
                    }
                    let Some(step_cost) = self.is_walkable(nx, ny, nz) else {
                        continue;
                    };
                    let extra = if dy != 0 { 1 } else { 0 };
                    let tentative_g = current.g_cost.saturating_add(step_cost + extra);
                    if tentative_g < g_score[nidx] {
                        g_score[nidx] = tentative_g;
                        came_from[nidx] = current.idx as u32;
                        let h = Self::heuristic(nx, ny, nz, gx, gy, gz);
                        open.push(AStarNode {
                            idx: nidx,
                            g_cost: tentative_g,
                            f_cost: tentative_g.saturating_add(h),
                        });
                    }
                }
            }
        }

        self.path_nodes_explored = explored;
        if !found {
            return 0;
        }

        let mut rev = Vec::with_capacity(64);
        let mut cursor = goal;
        rev.push(cursor);
        while cursor != start {
            let prev = came_from[cursor];
            if prev == u32::MAX || rev.len() >= MAX_PATH_LEN {
                break;
            }
            cursor = prev as usize;
            rev.push(cursor);
        }
        rev.reverse();

        for idx in rev {
            let (wx, wy, wz) = unpack_idx(idx);
            self.path_out.push(wx as u8);
            self.path_out.push(wy as u8);
            self.path_out.push(wz as u8);
        }
        self.path_len = (self.path_out.len() / 3) as u32;
        self.path_len
    }
}

fn with_v20<R>(f: impl FnOnce(&mut V20ComputeState) -> R) -> R {
    static STATE: OnceLock<Mutex<V20ComputeState>> = OnceLock::new();
    let mutex = STATE.get_or_init(|| Mutex::new(V20ComputeState::default()));
    let mut guard = mutex.lock().unwrap_or_else(|e| e.into_inner());
    f(&mut guard)
}

// --- C-ABI Exports (Rust V2.0, ABI 20000) ---

#[unsafe(no_mangle)]
pub extern "C" fn rust_v20_abi_version() -> u32 {
    V20_ABI_VERSION
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_v20_fluid_reset(is_nether: u32) {
    with_v20(|s| s.reset_fluid(is_nether != 0));
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_v20_fluid_set_cell(x: u32, y: u32, z: u32, code: u32, level: u32) -> u32 {
    with_v20(|s| s.set_fluid_cell(x as usize, y as usize, z as usize, code as u8, level as u8))
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_v20_fluid_get_cell(x: u32, y: u32, z: u32) -> u32 {
    with_v20(|s| s.get_fluid_cell(x as usize, y as usize, z as usize) as u32)
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_v20_fluid_get_level(x: u32, y: u32, z: u32) -> u32 {
    with_v20(|s| s.get_fluid_level(x as usize, y as usize, z as usize) as u32)
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_v20_fluid_step(max_updates: u32) -> u32 {
    with_v20(|s| s.step_fluid(max_updates as usize))
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_v20_fluid_deltas_ptr() -> *const u8 {
    with_v20(|s| s.fluid_deltas.as_ptr())
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_v20_fluid_active_count() -> u32 {
    with_v20(|s| s.count_active_fluid_cells())
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_v20_fluid_reactions_total() -> u32 {
    with_v20(|s| s.fluid_reactions_total)
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_v20_fluid_steps_total() -> u32 {
    with_v20(|s| s.fluid_steps_total)
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_v20_nav_reset() {
    with_v20(|s| s.reset_nav());
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_v20_nav_set_cell(x: u32, y: u32, z: u32, code: u32) -> u32 {
    with_v20(|s| s.set_nav_cell(x as usize, y as usize, z as usize, code as u8))
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_v20_path_find(
    sx: u32,
    sy: u32,
    sz: u32,
    gx: u32,
    gy: u32,
    gz: u32,
    max_expansions: u32,
) -> u32 {
    with_v20(|s| {
        s.find_path(
            sx as usize,
            sy as usize,
            sz as usize,
            gx as usize,
            gy as usize,
            gz as usize,
            max_expansions as usize,
        )
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_v20_path_out_ptr() -> *const u8 {
    with_v20(|s| s.path_out.as_ptr())
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_v20_path_len() -> u32 {
    with_v20(|s| s.path_len)
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_v20_path_nodes_explored() -> u32 {
    with_v20(|s| s.path_nodes_explored)
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_v20_path_calls_total() -> u32 {
    with_v20(|s| s.path_calls_total)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn v20_abi_and_fluid_spread_and_reactions() {
        assert_eq!(rust_v20_abi_version(), 20_000);
        let mut st = V20ComputeState::default();
        st.reset_fluid(false);

        // Build solid floor at y=4
        for x in 0..16 {
            for z in 0..16 {
                st.set_fluid_cell(x, 4, z, CELL_SOLID, 0);
            }
        }
        // Place water source at (4, 5, 4) and lava source at (6, 5, 4)
        st.set_fluid_cell(4, 5, 4, CELL_WATER, FLUID_SOURCE_LEVEL);
        st.set_fluid_cell(6, 5, 4, CELL_LAVA, FLUID_SOURCE_LEVEL);
        st.step_fluid(64);
        st.step_fluid(64);

        // Water spreads outward into (5,5,4) and touches lava source at (6,5,4), hardening it into obsidian
        assert!(st.count_active_fluid_cells() >= 2);
        assert!(st.fluid_reactions_total >= 1);
        assert_eq!(st.get_fluid_cell(6, 5, 4), CELL_OBSIDIAN);
    }

    #[test]
    fn v20_fluid_waterfall_falls_down() {
        let mut st = V20ComputeState::default();
        st.reset_fluid(false);
        st.set_fluid_cell(8, 10, 8, CELL_WATER, FLUID_SOURCE_LEVEL);
        st.step_fluid(16);
        assert_eq!(st.get_fluid_cell(8, 9, 8), CELL_WATER);
        assert_eq!(st.get_fluid_level(8, 9, 8), FLUID_FALLING_LEVEL);
    }

    #[test]
    fn v20_astar_navigates_around_wall_and_lava() {
        let mut st = V20ComputeState::default();
        st.reset_nav();
        // Floor at y=0
        for x in 0..12 {
            for z in 0..12 {
                st.set_nav_cell(x, 0, z, NAV_SOLID);
            }
        }
        // Wall blocking direct line at x=5, z=0..5
        for z in 0..6 {
            st.set_nav_cell(5, 1, z, NAV_SOLID);
            st.set_nav_cell(5, 2, z, NAV_SOLID);
        }
        // Lava hazard right at gap (5,1,6)
        st.set_nav_cell(5, 1, 6, NAV_HAZARD);

        let len = st.find_path(2, 1, 2, 8, 1, 2, 2048);
        assert!(len > 6);
        assert_eq!(st.path_out[0], 2);
        assert_eq!(st.path_out[1], 1);
        assert_eq!(st.path_out[2], 2);
        let last = (len as usize - 1) * 3;
        assert_eq!(st.path_out[last], 8);
        assert_eq!(st.path_out[last + 1], 1);
        assert_eq!(st.path_out[last + 2], 2);
        // Should avoid hazard cell (5,1,6) by detouring through z >= 7
        let stepped_on_lava = (0..len as usize).any(|i| {
            st.path_out[i * 3] == 5 && st.path_out[i * 3 + 1] == 1 && st.path_out[i * 3 + 2] == 6
        });
        assert!(!stepped_on_lava);
    }
}
