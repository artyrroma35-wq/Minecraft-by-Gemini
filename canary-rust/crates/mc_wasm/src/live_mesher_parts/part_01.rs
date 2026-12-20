const CHUNK_SIZE: usize = 16;
const CHUNK_HEIGHT: usize = 64;
const CHUNK_BYTE_LEN: usize = CHUNK_SIZE * CHUNK_HEIGHT * CHUNK_SIZE; // 16,384

const MAX_BLOCK_LIGHT: u8 = 15;
const LIGHT_HALO: usize = 4;
const LIGHT_GRID_W: usize = CHUNK_SIZE + LIGHT_HALO * 2; // 24
const LIGHT_GRID_SLICE: usize = LIGHT_GRID_W * LIGHT_GRID_W; // 576
pub const LIGHT_GRID_TOTAL: usize = CHUNK_HEIGHT * LIGHT_GRID_SLICE; // 36,864

const PADDED_W: usize = CHUNK_SIZE + 2; // 18
const PADDED_SLICE: usize = PADDED_W * PADDED_W; // 324
const PADDED_H: usize = CHUNK_HEIGHT + 2; // 66
const PADDED_TOTAL: usize = PADDED_H * PADDED_SLICE; // 21,384

// Block metadata flag bits uploaded once from TypeScript's block registry
pub const MFLAG_FULL_OPAQUE_CUBE: u32 = 1 << 0;
pub const MFLAG_OPAQUE: u32 = 1 << 1;
pub const MFLAG_LIQUID: u32 = 1 << 2;
pub const MFLAG_WATER: u32 = 1 << 3;
pub const MFLAG_LAVA: u32 = 1 << 4;
pub const MFLAG_GLASS: u32 = 1 << 5;
pub const MFLAG_ICE: u32 = 1 << 6;
pub const MFLAG_LEAVES: u32 = 1 << 7;
pub const MFLAG_GRASS: u32 = 1 << 8;
pub const MFLAG_CROSS: u32 = 1 << 9;
pub const MFLAG_TALL_GRASS: u32 = 1 << 10;
pub const MFLAG_HAS_FACES: u32 = 1 << 11;
pub const MFLAG_SPECIAL_SHAPE: u32 = 1 << 12;

const AO_CURVE: [f32; 4] = [0.44, 0.65, 0.83, 1.0];

const CORNER_UV_SIGNS: [[i32; 2]; 4] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];

#[derive(Debug, Clone, Copy)]
struct FaceSpec {
    dir: [i32; 3],
    corners: [[f32; 3]; 4],
    uv_order: [[u8; 2]; 4],
    shade: f32,
    u_axis: [i32; 3],
    v_axis: [i32; 3],
}

const FACES: [FaceSpec; 6] = [
    FaceSpec {
        dir: [0, 1, 0],
        corners: [[0.0, 1.0, 1.0], [1.0, 1.0, 1.0], [1.0, 1.0, 0.0], [0.0, 1.0, 0.0]],
        uv_order: [[0, 0], [1, 0], [1, 1], [0, 1]],
        shade: 1.0,
        u_axis: [1, 0, 0],
        v_axis: [0, 0, -1],
    },
    FaceSpec {
        dir: [0, -1, 0],
        corners: [[0.0, 0.0, 0.0], [1.0, 0.0, 0.0], [1.0, 0.0, 1.0], [0.0, 0.0, 1.0]],
        uv_order: [[0, 0], [1, 0], [1, 1], [0, 1]],
        shade: 0.56,
        u_axis: [1, 0, 0],
        v_axis: [0, 0, 1],
    },
    FaceSpec {
        dir: [1, 0, 0],
        corners: [[1.0, 0.0, 1.0], [1.0, 0.0, 0.0], [1.0, 1.0, 0.0], [1.0, 1.0, 1.0]],
        uv_order: [[0, 0], [1, 0], [1, 1], [0, 1]],
        shade: 0.84,
        u_axis: [0, 0, -1],
        v_axis: [0, 1, 0],
    },
    FaceSpec {
        dir: [-1, 0, 0],
        corners: [[0.0, 0.0, 0.0], [0.0, 0.0, 1.0], [0.0, 1.0, 1.0], [0.0, 1.0, 0.0]],
        uv_order: [[0, 0], [1, 0], [1, 1], [0, 1]],
        shade: 0.78,
        u_axis: [0, 0, 1],
        v_axis: [0, 1, 0],
    },
    FaceSpec {
        dir: [0, 0, 1],
        corners: [[0.0, 0.0, 1.0], [1.0, 0.0, 1.0], [1.0, 1.0, 1.0], [0.0, 1.0, 1.0]],
        uv_order: [[0, 0], [1, 0], [1, 1], [0, 1]],
        shade: 0.9,
        u_axis: [1, 0, 0],
        v_axis: [0, 1, 0],
    },
    FaceSpec {
        dir: [0, 0, -1],
        corners: [[1.0, 0.0, 0.0], [0.0, 0.0, 0.0], [0.0, 1.0, 0.0], [1.0, 1.0, 0.0]],
        uv_order: [[0, 0], [1, 0], [1, 1], [0, 1]],
        shade: 0.72,
        u_axis: [-1, 0, 0],
        v_axis: [0, 1, 0],
    },
];

#[derive(Debug, Clone, Copy, Default)]
struct BlockMeta {
    flags: u32,
    emission: u8,
    em_r: u8,
    em_g: u8,
    em_b: u8,
    face_tiles: [u8; 6],
}

#[derive(Debug, Clone, Copy, Default)]
struct TileUv {
    u0: f32,
    v0: f32,
    u1: f32,
    v1: f32,
    u_span: f32,
    v_span: f32,
}

#[derive(Debug)]
pub struct RustMeshBuffer {
    pub positions: Vec<f32>,
    pub normals: Vec<f32>,
    pub uvs: Vec<f32>,
    pub tile_rects: Vec<f32>,
    pub colors: Vec<f32>,
    pub sways: Vec<f32>,
    pub indices: Vec<u32>,
    pub bounds: [f32; 10], // [minX, minY, minZ, maxX, maxY, maxZ, cx, cy, cz, radius]
    pub vertex_count: u32,
    min_x: f32,
    min_y: f32,
    min_z: f32,
    max_x: f32,
    max_y: f32,
    max_z: f32,
    with_tile_rect: bool,
    with_sway: bool,
}

impl RustMeshBuffer {
    fn new(cap_verts: usize, with_tile_rect: bool, with_sway: bool) -> Self {
        Self {
            positions: Vec::with_capacity(cap_verts * 3),
            normals: Vec::with_capacity(cap_verts * 3),
            uvs: Vec::with_capacity(cap_verts * 2),
            tile_rects: if with_tile_rect {
                Vec::with_capacity(cap_verts * 4)
            } else {
                Vec::new()
            },
            colors: Vec::with_capacity(cap_verts * 3),
            sways: if with_sway {
                Vec::with_capacity(cap_verts)
            } else {
                Vec::new()
            },
            indices: Vec::with_capacity((cap_verts * 3) / 2),
            bounds: [0.0; 10],
            vertex_count: 0,
            min_x: f32::INFINITY,
            min_y: f32::INFINITY,
            min_z: f32::INFINITY,
            max_x: f32::NEG_INFINITY,
            max_y: f32::NEG_INFINITY,
            max_z: f32::NEG_INFINITY,
            with_tile_rect,
            with_sway,
        }
    }

    fn reset(&mut self) {
        self.positions.clear();
        self.normals.clear();
        self.uvs.clear();
        if self.with_tile_rect {
            self.tile_rects.clear();
        }
        self.colors.clear();
        if self.with_sway {
            self.sways.clear();
        }
        self.indices.clear();
        self.vertex_count = 0;
        self.min_x = f32::INFINITY;
        self.min_y = f32::INFINITY;
        self.min_z = f32::INFINITY;
        self.max_x = f32::NEG_INFINITY;
        self.max_y = f32::NEG_INFINITY;
        self.max_z = f32::NEG_INFINITY;
        self.bounds = [0.0; 10];
    }

    #[inline]
    #[allow(clippy::too_many_arguments)]
    fn push_vertex(
        &mut self,
        px: f32,
        py: f32,
        pz: f32,
        nx: f32,
        ny: f32,
        nz: f32,
        u: f32,
        v: f32,
        tr_u0: f32,
        tr_v0: f32,
        tr_u_span: f32,
        tr_v_span: f32,
        r: f32,
        g: f32,
        b: f32,
        sway: f32,
    ) {
        self.positions.push(px);
        self.positions.push(py);
        self.positions.push(pz);
        if px < self.min_x {
            self.min_x = px;
        }
        if px > self.max_x {
            self.max_x = px;
        }
        if py < self.min_y {
            self.min_y = py;
        }
        if py > self.max_y {
            self.max_y = py;
        }
        if pz < self.min_z {
            self.min_z = pz;
        }
        if pz > self.max_z {
            self.max_z = pz;
        }

        self.normals.push(nx);
        self.normals.push(ny);
        self.normals.push(nz);

        self.uvs.push(u);
        self.uvs.push(v);

        if self.with_tile_rect {
            self.tile_rects.push(tr_u0);
            self.tile_rects.push(tr_v0);
            self.tile_rects.push(tr_u_span);
            self.tile_rects.push(tr_v_span);
        }

        self.colors.push(r);
        self.colors.push(g);
        self.colors.push(b);

        if self.with_sway {
            self.sways.push(sway);
        }

        self.vertex_count += 1;
    }

    #[inline]
    fn push_quad_indices(&mut self, base: u32, flip_diag: bool) {
        if flip_diag {
            self.indices.push(base);
            self.indices.push(base + 1);
            self.indices.push(base + 3);
            self.indices.push(base + 1);
            self.indices.push(base + 2);
            self.indices.push(base + 3);
        } else {
            self.indices.push(base);
            self.indices.push(base + 1);
            self.indices.push(base + 2);
            self.indices.push(base);
            self.indices.push(base + 2);
            self.indices.push(base + 3);
        }
    }

    fn finalize_bounds(&mut self) {
        if self.vertex_count == 0 {
            self.bounds = [0.0; 10];
            return;
        }
        let cx = (self.min_x + self.max_x) * 0.5;
        let cy = (self.min_y + self.max_y) * 0.5;
        let cz = (self.min_z + self.max_z) * 0.5;
        let dx = self.max_x - cx;
        let dy = self.max_y - cy;
        let dz = self.max_z - cz;
        let radius = (dx * dx + dy * dy + dz * dz).sqrt();
        self.bounds = [
            self.min_x,
            self.min_y,
            self.min_z,
            self.max_x,
            self.max_y,
            self.max_z,
            cx,
            cy,
            cz,
            radius,
        ];
    }
}

/// Authoritative Pure-Rust Chunk Lighting & Mesher State.
#[derive(Debug)]
pub struct LiveMeshEngine {
    block_meta: [BlockMeta; 256],
    tile_uvs: [TileUv; 256],
    water_tile: u8,

    // Staging 3x3 chunk neighborhood (9 * 16,384 = 147,456 bytes)
    pub neighbors_buf: Vec<u8>,

    // 3D Lighting Grid (24 x 64 x 24 = 36,864)
    pub block_levels: Vec<u8>,
    pub light_r: Vec<u8>,
    pub light_g: Vec<u8>,
    pub light_b: Vec<u8>,
    pub sky_levels: Vec<u8>,
    pub has_block_light: bool,
    light_queue: Vec<u32>,
    last_block_light_dirty_end: usize,

    // Precomputed lighting coordinate LUTs
    idx_to_gx: Vec<u8>,
    idx_to_gz: Vec<u8>,
    idx_to_y: Vec<u8>,
    gx_to_dx: [u8; LIGHT_GRID_W],
    gx_to_lx: [u8; LIGHT_GRID_W],
    gz_to_dz3: [u8; LIGHT_GRID_W],
    gz_to_lz4: [usize; LIGHT_GRID_W],

    // 18 x 66 x 18 padded halo
    pad_blocks: Vec<u8>,
    pad_opaque: Vec<u8>,
    last_padded_dirty_end: usize,

    // 2D greedy scratch (16 x 64 = 1,024)
    greedy_mask: Vec<i32>,
    greedy_tile: Vec<u16>,
    greedy_light: Vec<u8>,
    greedy_sky: Vec<u8>,
    greedy_ao: Vec<u8>,
    greedy_emissive: Vec<u8>,
    greedy_foliage: Vec<u8>,

    // Output GPU buffers (layer 0 = opaque, 1 = cutout, 2 = water)
    pub opaque: RustMeshBuffer,
    pub cutout: RustMeshBuffer,
    pub water: RustMeshBuffer,

    // Packed local coords (y << 8) | (lz << 4) | lx for rare special blocks (slabs/fences/torches/pistons)
    pub special_coords: Vec<u16>,

    // Live runtime telemetry
    pub chunks_meshed: u32,
    pub light_grids_computed: u32,
    pub vertices_built: u32,
    pub indices_built: u32,
}

impl Default for LiveMeshEngine {
    fn default() -> Self {
        let mut idx_to_gx = vec![0u8; LIGHT_GRID_TOTAL];
        let mut idx_to_gz = vec![0u8; LIGHT_GRID_TOTAL];
        let mut idx_to_y = vec![0u8; LIGHT_GRID_TOTAL];
        for y in 0..CHUNK_HEIGHT {
            let y_off = y * LIGHT_GRID_SLICE;
            for gz in 0..LIGHT_GRID_W {
                let z_off = y_off + gz * LIGHT_GRID_W;
                for gx in 0..LIGHT_GRID_W {
                    let idx = z_off + gx;
                    idx_to_gx[idx] = gx as u8;
                    idx_to_gz[idx] = gz as u8;
                    idx_to_y[idx] = y as u8;
                }
            }
        }

        let mut gx_to_dx = [0u8; LIGHT_GRID_W];
        let mut gx_to_lx = [0u8; LIGHT_GRID_W];
        let mut gz_to_dz3 = [0u8; LIGHT_GRID_W];
        let mut gz_to_lz4 = [0usize; LIGHT_GRID_W];
        for g in 0..LIGHT_GRID_W {
            let o = g as i32 - LIGHT_HALO as i32;
            if o < 0 {
                gx_to_dx[g] = 0;
                gx_to_lx[g] = (o + CHUNK_SIZE as i32) as u8;
                gz_to_dz3[g] = 0;
                gz_to_lz4[g] = ((o + CHUNK_SIZE as i32) as usize) << 4;
            } else if o >= CHUNK_SIZE as i32 {
                gx_to_dx[g] = 2;
                gx_to_lx[g] = (o - CHUNK_SIZE as i32) as u8;
                gz_to_dz3[g] = 6;
                gz_to_lz4[g] = ((o - CHUNK_SIZE as i32) as usize) << 4;
            } else {
                gx_to_dx[g] = 1;
                gx_to_lx[g] = o as u8;
                gz_to_dz3[g] = 3;
                gz_to_lz4[g] = (o as usize) << 4;
            }
        }

        Self {
            block_meta: [BlockMeta::default(); 256],
            tile_uvs: [TileUv::default(); 256],
            water_tile: 0,
            neighbors_buf: vec![0u8; 9 * CHUNK_BYTE_LEN],
            block_levels: vec![0u8; LIGHT_GRID_TOTAL],
            light_r: vec![0u8; LIGHT_GRID_TOTAL],
            light_g: vec![0u8; LIGHT_GRID_TOTAL],
            light_b: vec![0u8; LIGHT_GRID_TOTAL],
            sky_levels: vec![0u8; LIGHT_GRID_TOTAL],
            has_block_light: false,
            light_queue: vec![0u32; LIGHT_GRID_TOTAL],
            last_block_light_dirty_end: LIGHT_GRID_TOTAL,
            idx_to_gx,
            idx_to_gz,
            idx_to_y,
            gx_to_dx,
            gx_to_lx,
            gz_to_dz3,
            gz_to_lz4,
            pad_blocks: vec![0u8; PADDED_TOTAL],
            pad_opaque: vec![0u8; PADDED_TOTAL],
            last_padded_dirty_end: PADDED_TOTAL,
            greedy_mask: vec![0i32; CHUNK_SIZE * CHUNK_HEIGHT],
            greedy_tile: vec![0u16; CHUNK_SIZE * CHUNK_HEIGHT],
            greedy_light: vec![0u8; CHUNK_SIZE * CHUNK_HEIGHT],
            greedy_sky: vec![0u8; CHUNK_SIZE * CHUNK_HEIGHT],
            greedy_ao: vec![0u8; CHUNK_SIZE * CHUNK_HEIGHT],
            greedy_emissive: vec![0u8; CHUNK_SIZE * CHUNK_HEIGHT],
            greedy_foliage: vec![0u8; CHUNK_SIZE * CHUNK_HEIGHT],
            opaque: RustMeshBuffer::new(4096, true, false),
            cutout: RustMeshBuffer::new(1024, false, true),
            water: RustMeshBuffer::new(512, false, false),
            special_coords: Vec::with_capacity(64),
            chunks_meshed: 0,
            light_grids_computed: 0,
            vertices_built: 0,
            indices_built: 0,
        }
    }
}

impl LiveMeshEngine {
    #[allow(clippy::too_many_arguments)]
    pub fn set_block_meta(
        &mut self,
        id: u32,
        flags: u32,
        emission: u32,
        em_r: u32,
        em_g: u32,
        em_b: u32,
        t_top: u32,
        t_bot: u32,
        t_side: u32,
        t_front: u32,
    ) {
        let idx = (id & 255) as usize;
        let top = (t_top & 255) as u8;
        let bot = (t_bot & 255) as u8;
        let side = (t_side & 255) as u8;
        let front = (t_front & 255) as u8;
        self.block_meta[idx] = BlockMeta {
            flags,
            emission: (emission & 15) as u8,
            em_r: (em_r & 15) as u8,
            em_g: (em_g & 15) as u8,
            em_b: (em_b & 15) as u8,
            face_tiles: [top, bot, side, side, front, side],
        };
        if (flags & MFLAG_WATER) != 0 {
            self.water_tile = top;
        }
    }

    pub fn set_tile_uv(&mut self, tile: u32, u0: f32, v0: f32, u1: f32, v1: f32) {
        let idx = (tile & 255) as usize;
        self.tile_uvs[idx] = TileUv {
            u0,
            v0,
            u1,
            v1,
            u_span: u1 - u0,
            v_span: v1 - v0,
        };
    }

    pub fn layer(&self, layer: u32) -> &RustMeshBuffer {
        match layer {
            0 => &self.opaque,
            1 => &self.cutout,
            _ => &self.water,
        }
    }

    #[inline]
    fn is_opaque(&self, id: u8) -> u8 {
        u8::from((self.block_meta[id as usize].flags & MFLAG_OPAQUE) != 0)
    }

    #[inline]
    fn neighbor_block(&self, present_mask: u32, slot: usize, idx: usize) -> u8 {
        if (present_mask & (1u32 << slot)) == 0 {
            return 0;
        }
        self.neighbors_buf[slot * CHUNK_BYTE_LEN + idx]
    }
}
