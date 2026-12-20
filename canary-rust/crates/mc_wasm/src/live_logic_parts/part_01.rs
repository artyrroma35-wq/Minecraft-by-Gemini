use std::collections::HashMap;

pub const LIVE_CHUNK_SIZE: usize = 16;
pub const LIVE_CHUNK_HEIGHT: usize = 64;
pub const LIVE_CHUNK_LEN: usize = LIVE_CHUNK_SIZE * LIVE_CHUNK_HEIGHT * LIVE_CHUNK_SIZE; // 16384

pub const PHYSICS_IO_LEN: usize = 40;
pub const RAYCAST_OUT_LEN: usize = 8;
pub const MOB_STRIDE: usize = 16;

// Block property special bitflags (u16)
pub const PROP_WATER: u16 = 1 << 0;
pub const PROP_LAVA: u16 = 1 << 1;
pub const PROP_LADDER: u16 = 1 << 2;
pub const PROP_COBWEB: u16 = 1 << 3;
pub const PROP_ICE: u16 = 1 << 4;
pub const PROP_SOUL_SAND: u16 = 1 << 5;
pub const PROP_SLIME: u16 = 1 << 6;
pub const PROP_HAY_BALE: u16 = 1 << 7;
pub const PROP_BED: u16 = 1 << 8;

// Player physics constants (exact 1:1 parity with src/game/physics.ts)
const PLAYER_HALF_WIDTH: f32 = 0.3;
const PLAYER_HEIGHT: f32 = 1.8;
const PLAYER_EYE_HEIGHT: f32 = 1.62;
const GRAVITY: f32 = 28.0;
const JUMP_VELOCITY: f32 = 9.05;
const WALK_SPEED: f32 = 4.6;
const SPRINT_SPEED: f32 = 6.7;
const SNEAK_SPEED: f32 = 2.1;
const FLY_SPEED: f32 = 11.5;

// Mob flags bitmask in mobs_io[base + 8]
const MOB_FLAG_HOVERING: u32 = 1 << 0;
const MOB_FLAG_DOLPHIN: u32 = 1 << 1;
const MOB_FLAG_GUARDIAN: u32 = 1 << 2;
const MOB_FLAG_WITHER: u32 = 1 << 3;
const MOB_FLAG_CHICKEN: u32 = 1 << 4;
const MOB_FLAG_SPIDER: u32 = 1 << 5;
const MOB_FLAG_CAN_AGGRO: u32 = 1 << 6;

#[derive(Debug)]
pub struct LiveVoxelStore {
    chunks: HashMap<(i32, i32), Box<[u8; LIVE_CHUNK_LEN]>>,
    pub chunk_upload_buf: Box<[u8; LIVE_CHUNK_LEN]>,
    block_height_code: [u8; 256],
    block_flags: [u16; 256],
    pub physics_io: [f32; PHYSICS_IO_LEN],
    pub raycast_out: [f32; RAYCAST_OUT_LEN],
    pub mobs_io: Vec<f32>,

    // Live telemetry counters
    pub physics_steps: u32,
    pub raycast_calls: u32,
    pub mob_batch_steps: u32,
    pub mob_entities_stepped: u32,
    pub block_edits_synced: u32,
}

impl Default for LiveVoxelStore {
    fn default() -> Self {
        let mut block_height_code = [1u8; 256];
        block_height_code[0] = 0; // Air is non-solid by default
        Self {
            chunks: HashMap::with_capacity(64),
            chunk_upload_buf: Box::new([0u8; LIVE_CHUNK_LEN]),
            block_height_code,
            block_flags: [0u16; 256],
            physics_io: [0.0; PHYSICS_IO_LEN],
            raycast_out: [0.0; RAYCAST_OUT_LEN],
            mobs_io: Vec::with_capacity(64 * MOB_STRIDE),
            physics_steps: 0,
            raycast_calls: 0,
            mob_batch_steps: 0,
            mob_entities_stepped: 0,
            block_edits_synced: 0,
        }
    }
}

impl LiveVoxelStore {
    pub fn clear_world(&mut self) {
        self.chunks.clear();
    }

    pub fn set_block_prop(&mut self, id: u32, height_code: u32, flags: u32) {
        let idx = (id & 255) as usize;
        self.block_height_code[idx] = (height_code & 255) as u8;
        self.block_flags[idx] = (flags & 0xFFFF) as u16;
    }

    pub fn commit_chunk(&mut self, cx: i32, cz: i32) {
        let entry = self
            .chunks
            .entry((cx, cz))
            .or_insert_with(|| Box::new([0u8; LIVE_CHUNK_LEN]));
        entry.copy_from_slice(&*self.chunk_upload_buf);
    }

    pub fn evict_chunk(&mut self, cx: i32, cz: i32) {
        self.chunks.remove(&(cx, cz));
    }

    pub fn set_block(&mut self, wx: i32, wy: i32, wz: i32, id: u8) -> bool {
        if !(0..LIVE_CHUNK_HEIGHT as i32).contains(&wy) {
            return false;
        }
        let cx = wx >> 4;
        let cz = wz >> 4;
        let lx = (wx & 15) as usize;
        let lz = (wz & 15) as usize;
        let idx = ((wy as usize) << 8) | (lz << 4) | lx;
        if let Some(chunk) = self.chunks.get_mut(&(cx, cz)) {
            chunk[idx] = id;
            self.block_edits_synced = self.block_edits_synced.wrapping_add(1);
            true
        } else {
            false
        }
    }

    #[inline]
    pub fn chunk_count(&self) -> u32 {
        self.chunks.len() as u32
    }

    #[inline]
    pub fn get_block(&self, wx: i32, wy: i32, wz: i32) -> u8 {
        if !(0..LIVE_CHUNK_HEIGHT as i32).contains(&wy) {
            return 0;
        }
        let cx = wx >> 4;
        let cz = wz >> 4;
        match self.chunks.get(&(cx, cz)) {
            Some(chunk) => {
                let lx = (wx & 15) as usize;
                let lz = (wz & 15) as usize;
                chunk[((wy as usize) << 8) | (lz << 4) | lx]
            }
            None => 0,
        }
    }

    #[inline]
    fn solid_height(&self, id: u8) -> f32 {
        match self.block_height_code[id as usize] {
            0 => 0.0,
            2 => 0.5,
            3 => 0.75,
            4 => 1.35,
            _ => 1.0,
        }
    }

    #[inline]
    fn is_solid(&self, id: u8) -> bool {
        self.block_height_code[id as usize] != 0
    }

    #[inline]
    fn has_flag(&self, id: u8, flag: u16) -> bool {
        (self.block_flags[id as usize] & flag) != 0
    }

    fn aabb_intersects_solid(&self, x: f32, y: f32, z: f32) -> bool {
        let min_x = (x - PLAYER_HALF_WIDTH).floor() as i32;
        let max_x = (x + PLAYER_HALF_WIDTH).floor() as i32;
        let min_y = (y - 0.5).floor() as i32;
        let max_y = (y + PLAYER_HEIGHT - 0.001).floor() as i32;
        let min_z = (z - PLAYER_HALF_WIDTH).floor() as i32;
        let max_z = (z + PLAYER_HALF_WIDTH).floor() as i32;

        for by in min_y..=max_y {
            for bz in min_z..=max_z {
                for bx in min_x..=max_x {
                    let h = self.solid_height(self.get_block(bx, by, bz));
                    if h <= 0.0 {
                        continue;
                    }
                    let block_top = by as f32 + h;
                    if block_top > y + 0.001 && (by as f32) < y + PLAYER_HEIGHT - 0.001 {
                        return true;
                    }
                }
            }
        }
        false
    }

    fn find_highest_floor_top(&self, x: f32, y: f32, z: f32) -> f32 {
        let min_x = (x - PLAYER_HALF_WIDTH).floor() as i32;
        let max_x = (x + PLAYER_HALF_WIDTH).floor() as i32;
        let min_y = (y - 0.5).floor() as i32;
        let max_y = (y + PLAYER_HEIGHT - 0.001).floor() as i32;
        let min_z = (z - PLAYER_HALF_WIDTH).floor() as i32;
        let max_z = (z + PLAYER_HALF_WIDTH).floor() as i32;

        let mut highest = y.floor() + 1.0;
        let mut found = false;
        for by in min_y..=max_y {
            for bz in min_z..=max_z {
                for bx in min_x..=max_x {
                    let h = self.solid_height(self.get_block(bx, by, bz));
                    if h <= 0.0 {
                        continue;
                    }
                    let top = by as f32 + h;
                    if top > y + 0.001 && (by as f32) < y + PLAYER_HEIGHT - 0.001 {
                        if !found || top > highest {
                            highest = top;
                            found = true;
                        }
                    }
                }
            }
        }
        highest
    }

    fn has_support_below(&self, x: f32, y: f32, z: f32) -> bool {
        let below_y = (y - 0.08).floor() as i32;
        let min_x = (x - PLAYER_HALF_WIDTH).floor() as i32;
        let max_x = (x + PLAYER_HALF_WIDTH).floor() as i32;
        let min_z = (z - PLAYER_HALF_WIDTH).floor() as i32;
        let max_z = (z + PLAYER_HALF_WIDTH).floor() as i32;
        for bz in min_z..=max_z {
            for bx in min_x..=max_x {
                if self.is_solid(self.get_block(bx, below_y, bz)) {
                    return true;
                }
            }
        }
        false
    }

    fn is_touching_lava(&self, x: f32, y: f32, z: f32) -> bool {
        const LAVA_Y_OFFSETS: [f32; 4] = [0.02, 0.45, 0.95, 1.45];
        let r = PLAYER_HALF_WIDTH * 0.85;
        let min_x = (x - r).floor() as i32;
        let max_x = (x + r).floor() as i32;
        let min_z = (z - r).floor() as i32;
        let max_z = (z + r).floor() as i32;
        for &yo in &LAVA_Y_OFFSETS {
            let by = (y + yo).floor() as i32;
            for bx in min_x..=max_x {
                for bz in min_z..=max_z {
                    if self.has_flag(self.get_block(bx, by, bz), PROP_LAVA) {
                        return true;
                    }
                }
            }
        }
        false
    }
}
