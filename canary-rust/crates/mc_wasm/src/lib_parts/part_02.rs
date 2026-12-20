impl WasmKernelState {

    fn step_player_physics(&mut self, dt: f32) {
        let sin_y = self.yaw.sin();
        let cos_y = self.yaw.cos();
        let fwd_x = -sin_y;
        let fwd_z = -cos_y;
        let right_x = cos_y;
        let right_z = -sin_y;

        let mut wish_x = fwd_x * self.in_forward + right_x * self.in_strafe;
        let mut wish_z = fwd_z * self.in_forward + right_z * self.in_strafe;
        let len = (wish_x * wish_x + wish_z * wish_z).sqrt();
        if len > 1.0 {
            wish_x /= len;
            wish_z /= len;
        }

        let feet_block = self.get_block(
            self.px.floor() as i32,
            (self.py + 0.2).floor() as i32,
            self.pz.floor() as i32,
        );
        self.in_water = feet_block == BlockId::WATER;

        let speed = if self.flying {
            if self.in_sprint { 14.0 } else { 9.0 }
        } else if self.in_water {
            3.4
        } else if self.in_sprint {
            7.2
        } else {
            4.8
        };

        self.vx = wish_x * speed;
        self.vz = wish_z * speed;

        if self.flying {
            let up = if self.in_jump {
                7.5
            } else if self.in_crouch {
                -7.5
            } else {
                0.0
            };
            self.vy = up;
        } else if self.in_water {
            self.vy = if self.in_jump {
                3.6
            } else {
                (self.vy - 6.0 * dt).max(-2.5)
            };
        } else {
            if self.in_jump && self.on_ground {
                self.vy = 8.4;
                self.on_ground = false;
                self.audio_live.trigger_sfx(SfxKind::Footstep, 0.45, 0.0);
            }
            self.vy = (self.vy - 24.0 * dt).max(-38.0);
        }

        // Axis-separated AABB collision (player radius 0.3, height 1.75)
        let nx = self.px + self.vx * dt;
        if !self.collides_aabb(nx, self.py, self.pz) {
            self.px = nx;
        }
        let nz = self.pz + self.vz * dt;
        if !self.collides_aabb(self.px, self.py, nz) {
            self.pz = nz;
        }
        let ny = self.py + self.vy * dt;
        if !self.collides_aabb(self.px, ny, self.pz) {
            self.py = ny;
            self.on_ground = false;
        } else {
            if self.vy < 0.0 {
                self.py = self.py.floor();
                self.on_ground = true;
            }
            self.vy = 0.0;
        }

        // Prevent falling out of world
        if self.py < 2.0 {
            self.py = self.surface_y_at(self.px.floor() as i32, self.pz.floor() as i32) + 2.0;
            self.vy = 0.0;
        }

        // Procedural Rust footstep audio
        let horiz_speed = (self.vx * self.vx + self.vz * self.vz).sqrt();
        if self.on_ground && horiz_speed > 0.5 && !self.flying {
            self.step_accum += horiz_speed * dt;
            if self.step_accum >= 2.2 {
                self.step_accum = 0.0;
                self.audio_live.trigger_sfx(SfxKind::Footstep, 0.35, 0.0);
            }
        }

        // Dynamic chunk streaming when crossing chunk boundary
        let pcx = (self.px.floor() as i32).div_euclid(CHUNK_SIZE as i32);
        let pcz = (self.pz.floor() as i32).div_euclid(CHUNK_SIZE as i32);
        if pcx != self.center_cx || pcz != self.center_cz {
            if self.ensure_chunks_around(pcx, pcz) {
                self.rebuild_gpu_world_mesh();
            }
        }
    }

    fn collides_aabb(&self, x: f32, y: f32, z: f32) -> bool {
        let r = 0.28;
        let min_x = (x - r).floor() as i32;
        let max_x = (x + r).floor() as i32;
        let min_y = (y + 0.02).floor() as i32;
        let max_y = (y + 1.72).floor() as i32;
        let min_z = (z - r).floor() as i32;
        let max_z = (z + r).floor() as i32;

        for bx in min_x..=max_x {
            for by in min_y..=max_y {
                for bz in min_z..=max_z {
                    if is_solid(self.get_block(bx, by, bz)) {
                        return true;
                    }
                }
            }
        }
        false
    }

    fn update_raycast(&mut self) {
        self.target = RayHit::default();
        self.wireframe_vertices.clear();
        if self.screen != AppScreen::Playing {
            return;
        }

        let ox = self.px;
        let oy = self.py + 1.62;
        let oz = self.pz;
        let cp = self.pitch.cos();
        let dx = -self.yaw.sin() * cp;
        let dy = self.pitch.sin();
        let dz = -self.yaw.cos() * cp;

        let mut prev = (ox.floor() as i32, oy.floor() as i32, oz.floor() as i32);
        let steps = 96;
        let max_dist = 6.0f32;
        for s in 1..=steps {
            let t = (s as f32 / steps as f32) * max_dist;
            let bx = (ox + dx * t).floor() as i32;
            let by = (oy + dy * t).floor() as i32;
            let bz = (oz + dz * t).floor() as i32;
            if (bx, by, bz) == prev {
                continue;
            }
            let blk = self.get_block(bx, by, bz);
            if blk != BlockId::AIR && blk != BlockId::WATER {
                self.target = RayHit {
                    hit: true,
                    bx,
                    by,
                    bz,
                    px: prev.0,
                    py: prev.1,
                    pz: prev.2,
                };
                push_box_wireframe(&mut self.wireframe_vertices, bx as f32, by as f32, bz as f32);
                return;
            }
            prev = (bx, by, bz);
        }
    }

    fn update_camera_and_uniforms(&mut self, aspect: f32) {
        let (cam_x, cam_y, cam_z, view) = if self.screen == AppScreen::Title {
            let radius = 18.0f32;
            let cx = self.px + self.title_orbit_angle.cos() * radius;
            let cz = self.pz + self.title_orbit_angle.sin() * radius;
            let cy = self.py + 9.5;
            let view = mat4_look_at([cx, cy, cz], [self.px, self.py + 1.8, self.pz], [0.0, 1.0, 0.0]);
            (cx, cy, cz, view)
        } else {
            let ex = self.px;
            let ey = self.py + 1.62;
            let ez = self.pz;
            let cp = self.pitch.cos();
            let fx = -self.yaw.sin() * cp;
            let fy = self.pitch.sin();
            let fz = -self.yaw.cos() * cp;
            let view = mat4_look_at([ex, ey, ez], [ex + fx, ey + fy, ez + fz], [0.0, 1.0, 0.0]);
            (ex, ey, ez, view)
        };

        let proj = mat4_perspective(72.0_f32.to_radians(), aspect.clamp(0.4, 4.0), 0.1, 220.0);
        self.camera_mvp = mat4_mul(proj, view);

        let sky_u = self.sky.build_uniforms();
        let head_block = self.get_block(
            cam_x.floor() as i32,
            cam_y.floor() as i32,
            cam_z.floor() as i32,
        );
        let underwater = if head_block == BlockId::WATER { 1.0 } else { 0.0 };

        // Crisp sunlit Minecraft sky & sun vector directly from DynamicSkySystem
        let sun_x = sky_u.sun_dir[0];
        let sun_y = sky_u.sun_dir[1].max(0.35);
        let sun_z = sky_u.sun_dir[2];
        let daylight = (sky_u.sun_dir[1] * 0.5 + 0.65).clamp(0.45, 1.0);
        let fog_dist = (self.stream_radius as f32) * 15.2;

        self.uniforms = [
            cam_x,
            cam_y,
            cam_z,
            self.time_sec,
            sun_x,
            sun_y,
            sun_z,
            daylight,
            sky_u.zenith_color[0].max(0.32),
            sky_u.zenith_color[1].max(0.58),
            sky_u.zenith_color[2].max(0.90),
            fog_dist,
            sky_u.horizon_color[0].max(0.64),
            sky_u.horizon_color[1].max(0.80),
            sky_u.horizon_color[2].max(0.96),
            underwater,
        ];
    }

    fn rebuild_hud_buffer(&mut self, screen_w: f32, screen_h: f32) {
        self.hud_quads.clear();
        if self.screen != AppScreen::Playing {
            return;
        }
        let cmds = build_hud_draw_list(&HudRenderInput {
            screen_w: screen_w.max(320.0),
            screen_h: screen_h.max(240.0),
            is_mobile: screen_w < 768.0,
            creative: self.creative,
            health: self.engine.hp as f32,
            max_health: self.engine.max_hp as f32,
            hunger: self.engine.hunger as f32,
            armor: 8,
            oxygen: 10.0,
            xp_level: (self.blocks_mined + self.blocks_placed) / 5,
            xp_progress: (((self.blocks_mined + self.blocks_placed) % 5) as f32) / 5.0,
            selected_slot: self.selected_slot,
            hotbar: &self.hotbar[..9.min(self.hotbar.len())],
            boss_title: None,
            boss_hp_frac: 1.0,
            toast: None,
            show_minimap: false,
        });

        for cmd in cmds {
            match cmd {
                UiDrawCommand::Quad { rect, color_rgba, .. } => {
                    self.hud_quads.extend_from_slice(&[
                        rect.x,
                        rect.y,
                        rect.w,
                        rect.h,
                        f32::from(color_rgba[0]) / 255.0,
                        f32::from(color_rgba[1]) / 255.0,
                        f32::from(color_rgba[2]) / 255.0,
                        f32::from(color_rgba[3]) / 255.0,
                        0.0,
                        0.0,
                    ]);
                }
                UiDrawCommand::IconSprite { rect, item_id, count } => {
                    let (r, g, b) = block_face_color(BlockId(item_id), 0);
                    self.hud_quads.extend_from_slice(&[
                        rect.x,
                        rect.y,
                        rect.w,
                        rect.h,
                        r,
                        g,
                        b,
                        1.0,
                        f32::from(item_id),
                        count as f32,
                    ]);
                }
                UiDrawCommand::Label { .. } => {}
            }
        }
    }
}

impl Default for WasmKernelState {
    fn default() -> Self {
        Self::new_with_seed(482_917_304, false)
    }
}

static KERNEL: OnceLock<Mutex<WasmKernelState>> = OnceLock::new();

fn with_kernel<R>(f: impl FnOnce(&mut WasmKernelState) -> R) -> R {
    let lock = KERNEL.get_or_init(|| Mutex::new(WasmKernelState::default()));
    let mut guard = lock.lock().unwrap_or_else(|e| e.into_inner());
    f(&mut guard)
}

#[inline]
fn is_solid(block: BlockId) -> bool {
    let flags = BLOCK_FLAGS_LUT[block.0 as usize];
    (flags & BFLAG_SOLID) != 0 && (flags & BFLAG_LIQUID) == 0
}

const FACE_NORMALS: [(i32, i32, i32); 6] = [
    (0, 1, 0),  // 0: +Y Top
    (0, -1, 0), // 1: -Y Bottom
    (1, 0, 0),  // 2: +X East
    (-1, 0, 0), // 3: -X West
    (0, 0, 1),  // 4: +Z South
    (0, 0, -1), // 5: -Z North
];

// Counter-clockwise quad corners for outward facing triangles
const FACE_CORNERS: [[[f32; 3]; 4]; 6] = [
    // +Y Top
    [[0.0, 1.0, 1.0], [1.0, 1.0, 1.0], [1.0, 1.0, 0.0], [0.0, 1.0, 0.0]],
    // -Y Bottom
    [[0.0, 0.0, 0.0], [1.0, 0.0, 0.0], [1.0, 0.0, 1.0], [0.0, 0.0, 1.0]],
    // +X East
    [[1.0, 0.0, 1.0], [1.0, 0.0, 0.0], [1.0, 1.0, 0.0], [1.0, 1.0, 1.0]],
    // -X West
    [[0.0, 0.0, 0.0], [0.0, 0.0, 1.0], [0.0, 1.0, 1.0], [0.0, 1.0, 0.0]],
    // +Z South
    [[0.0, 0.0, 1.0], [1.0, 0.0, 1.0], [1.0, 1.0, 1.0], [0.0, 1.0, 1.0]],
    // -Z North
    [[1.0, 0.0, 0.0], [0.0, 0.0, 0.0], [0.0, 1.0, 0.0], [1.0, 1.0, 0.0]],
];

fn compute_face_ao(state: &WasmKernelState, wx: i32, wy: i32, wz: i32, face: u8) -> [f32; 4] {
    let (nx, ny, nz) = FACE_NORMALS[face as usize];
    let ax = wx + nx;
    let ay = wy + ny;
    let az = wz + nz;

    let mut out = [1.0f32; 4];
    for (idx, &[vx, vy, vz]) in FACE_CORNERS[face as usize].iter().enumerate() {
        let sx = if vx > 0.5 { 1 } else { -1 };
        let sy = if vy > 0.5 { 1 } else { -1 };
        let sz = if vz > 0.5 { 1 } else { -1 };
        let (s1, s2, corner) = match face {
            0 | 1 => (
                is_solid(state.get_block(ax + sx, ay, az)),
                is_solid(state.get_block(ax, ay, az + sz)),
                is_solid(state.get_block(ax + sx, ay, az + sz)),
            ),
            2 | 3 => (
                is_solid(state.get_block(ax, ay + sy, az)),
                is_solid(state.get_block(ax, ay, az + sz)),
                is_solid(state.get_block(ax, ay + sy, az + sz)),
            ),
            _ => (
                is_solid(state.get_block(ax + sx, ay, az)),
                is_solid(state.get_block(ax, ay + sy, az)),
                is_solid(state.get_block(ax + sx, ay + sy, az)),
            ),
        };
        let occ = if s1 && s2 {
            3
        } else {
            u8::from(s1) + u8::from(s2) + u8::from(corner)
        };
        out[idx] = match occ {
            0 => 1.0,
            1 => 0.84,
            2 => 0.68,
            _ => 0.52,
        };
    }
    out
}

fn block_face_color(block: BlockId, face: u8) -> (f32, f32, f32) {
    match block {
        BlockId::GRASS => match face {
            0 => (0.43, 0.72, 0.27), // Lush grass top
            1 => (0.50, 0.36, 0.24), // Dirt bottom
            _ => (0.52, 0.39, 0.25), // Dirt side (fragment shader paints crisp grass overhang)
        },
        BlockId::DIRT | BlockId::FARMLAND => (0.52, 0.37, 0.24),
        BlockId::STONE | BlockId::GRAVEL => (0.52, 0.53, 0.55),
        BlockId::COBBLESTONE => (0.46, 0.47, 0.49),
        BlockId::BEDROCK => (0.18, 0.18, 0.20),
        BlockId::SAND | BlockId::SANDSTONE => (0.86, 0.81, 0.58),
        BlockId::WATER => (0.20, 0.52, 0.86),
        BlockId::LAVA => (0.95, 0.36, 0.08),
        BlockId::OAK_LOG => match face {
            0 | 1 => (0.64, 0.52, 0.34),
            _ => (0.40, 0.30, 0.18),
        },
        BlockId::BIRCH_LOG => (0.86, 0.85, 0.81),
        BlockId::SPRUCE_LOG => (0.26, 0.19, 0.12),
        BlockId::OAK_LEAVES => (0.27, 0.56, 0.20),
        BlockId::BIRCH_LEAVES => (0.39, 0.64, 0.28),
        BlockId::SPRUCE_LEAVES => (0.20, 0.42, 0.24),
        BlockId::OAK_PLANKS => (0.71, 0.56, 0.34),
        BlockId::SNOW => (0.93, 0.96, 0.99),
        BlockId::ICE => (0.62, 0.82, 0.98),
        BlockId::BRICKS => (0.64, 0.32, 0.26),
        BlockId::GLASS => (0.76, 0.89, 0.96),
        BlockId::GLOWSTONE => (0.98, 0.86, 0.42),
        BlockId::OBSIDIAN => (0.14, 0.10, 0.20),
        BlockId::COAL_ORE => (0.38, 0.39, 0.40),
        BlockId::IRON_ORE => (0.62, 0.56, 0.52),
        BlockId::GOLD_ORE => (0.76, 0.68, 0.34),
        BlockId::DIAMOND_ORE => (0.40, 0.72, 0.76),
        BlockId::EMERALD_ORE => (0.34, 0.72, 0.44),
        BlockId::REDSTONE_ORE => (0.68, 0.34, 0.34),
        BlockId::CACTUS => (0.24, 0.58, 0.24),
        BlockId::FLOWER_RED => (0.86, 0.20, 0.20),
        BlockId::FLOWER_YELLOW => (0.95, 0.84, 0.18),
        BlockId::TALL_GRASS => (0.34, 0.64, 0.22),
        BlockId::NETHERRACK => (0.46, 0.18, 0.18),
        _ => (0.62, 0.60, 0.58),
    }
}

fn mob_palette(kind: MobKind) -> ([f32; 3], [f32; 3], [f32; 3], bool, f32) {
    match kind {
        MobKind::Pig => ([0.94, 0.62, 0.66], [0.96, 0.68, 0.70], [0.84, 0.52, 0.56], false, 0.85),
        MobKind::Cow => ([0.34, 0.24, 0.18], [0.42, 0.32, 0.26], [0.28, 0.20, 0.15], false, 1.0),
        MobKind::Sheep => ([0.93, 0.92, 0.89], [0.76, 0.68, 0.60], [0.72, 0.64, 0.56], false, 0.92),
        MobKind::Wolf => ([0.76, 0.76, 0.78], [0.82, 0.82, 0.84], [0.62, 0.62, 0.65], false, 0.75),
        MobKind::Horse => ([0.52, 0.31, 0.16], [0.44, 0.25, 0.13], [0.34, 0.18, 0.10], false, 1.25),
        MobKind::Zombie => ([0.22, 0.56, 0.58], [0.32, 0.58, 0.28], [0.24, 0.26, 0.58], true, 1.0),
        MobKind::Skeleton => ([0.84, 0.84, 0.80], [0.90, 0.90, 0.86], [0.74, 0.74, 0.70], true, 1.0),
        MobKind::Villager => ([0.54, 0.36, 0.22], [0.80, 0.64, 0.50], [0.38, 0.26, 0.16], true, 1.0),
        _ => ([0.20, 0.42, 0.44], [0.26, 0.56, 0.58], [0.14, 0.24, 0.28], true, 1.25),
    }
}

#[allow(clippy::too_many_arguments)]
fn push_oriented_box(
    out: &mut Vec<f32>,
    ox: f32,
    oy: f32,
    oz: f32,
    cy: f32,
    sy: f32,
    lx: f32,
    ly: f32,
    lz: f32,
    w: f32,
    h: f32,
    d: f32,
    rgb: [f32; 3],
    block_tag: f32,
) {
    let hw = w * 0.5;
    let hh = h * 0.5;
    let hd = d * 0.5;
    let xform = |x: f32, y: f32, z: f32| -> [f32; 3] {
        let rx = lx + x;
        let rz = lz + z;
        [ox + rx * cy + rz * sy, oy + ly + y, oz - rx * sy + rz * cy]
    };

    let faces: [([f32; 3], [[f32; 3]; 4]); 6] = [
        ([0.0, 1.0, 0.0], [[-hw, hh, hd], [hw, hh, hd], [hw, hh, -hd], [-hw, hh, -hd]]),
        ([0.0, -1.0, 0.0], [[-hw, -hh, -hd], [hw, -hh, -hd], [hw, -hh, hd], [-hw, -hh, hd]]),
        ([1.0, 0.0, 0.0], [[hw, -hh, hd], [hw, -hh, -hd], [hw, hh, -hd], [hw, hh, hd]]),
        ([-1.0, 0.0, 0.0], [[-hw, -hh, -hd], [-hw, -hh, hd], [-hw, hh, hd], [-hw, hh, -hd]]),
        ([0.0, 0.0, 1.0], [[-hw, -hh, hd], [hw, -hh, hd], [hw, hh, hd], [-hw, hh, hd]]),
        ([0.0, 0.0, -1.0], [[hw, -hh, -hd], [-hw, -hh, -hd], [-hw, hh, -hd], [hw, hh, -hd]]),
    ];

    for (n, corners) in faces {
        let rn = [n[0] * cy + n[2] * sy, n[1], -n[0] * sy + n[2] * cy];
        let p = [
            xform(corners[0][0], corners[0][1], corners[0][2]),
            xform(corners[1][0], corners[1][1], corners[1][2]),
            xform(corners[2][0], corners[2][1], corners[2][2]),
            xform(corners[3][0], corners[3][1], corners[3][2]),
        ];
        for &idx in &[0usize, 1, 2, 0, 2, 3] {
            out.extend_from_slice(&[
                p[idx][0], p[idx][1], p[idx][2], rn[0], rn[1], rn[2], rgb[0], rgb[1], rgb[2], 1.0,
                block_tag,
            ]);
        }
    }
}

fn push_box_wireframe(out: &mut Vec<f32>, x: f32, y: f32, z: f32) {
    let e = 0.006;
    let x0 = x - e;
    let y0 = y - e;
    let z0 = z - e;
    let x1 = x + 1.0 + e;
    let y1 = y + 1.0 + e;
    let z1 = z + 1.0 + e;
    let segs = [
        ([x0, y0, z0], [x1, y0, z0]),
        ([x1, y0, z0], [x1, y0, z1]),
        ([x1, y0, z1], [x0, y0, z1]),
        ([x0, y0, z1], [x0, y0, z0]),
        ([x0, y1, z0], [x1, y1, z0]),
        ([x1, y1, z0], [x1, y1, z1]),
        ([x1, y1, z1], [x0, y1, z1]),
        ([x0, y1, z1], [x0, y1, z0]),
        ([x0, y0, z0], [x0, y1, z0]),
        ([x1, y0, z0], [x1, y1, z0]),
        ([x1, y0, z1], [x1, y1, z1]),
        ([x0, y0, z1], [x0, y1, z1]),
    ];
    for (a, b) in segs {
        out.extend_from_slice(&a);
        out.extend_from_slice(&b);
    }
}

fn mat4_perspective(fov_y_rad: f32, aspect: f32, near: f32, far: f32) -> [f32; 16] {
    let f = 1.0 / (fov_y_rad * 0.5).tan();
    let nf = 1.0 / (near - far);
    [
        f / aspect, 0.0, 0.0, 0.0,
        0.0, f, 0.0, 0.0,
        0.0, 0.0, (far + near) * nf, -1.0,
        0.0, 0.0, 2.0 * far * near * nf, 0.0,
    ]
}

fn mat4_look_at(eye: [f32; 3], target: [f32; 3], up: [f32; 3]) -> [f32; 16] {
    let mut zx = eye[0] - target[0];
    let mut zy = eye[1] - target[1];
    let mut zz = eye[2] - target[2];
    let zlen = (zx * zx + zy * zy + zz * zz).sqrt().max(1e-6);
    zx /= zlen;
    zy /= zlen;
    zz /= zlen;

    let mut xx = up[1] * zz - up[2] * zy;
    let mut xy = up[2] * zx - up[0] * zz;
    let mut xz = up[0] * zy - up[1] * zx;
    let xlen = (xx * xx + xy * xy + xz * xz).sqrt().max(1e-6);
    xx /= xlen;
    xy /= xlen;
    xz /= xlen;

    let yx = zy * xz - zz * xy;
    let yy = zz * xx - zx * xz;
    let yz = zx * xy - zy * xx;

    [
        xx, yx, zx, 0.0,
        xy, yy, zy, 0.0,
        xz, yz, zz, 0.0,
        -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
        -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
        -(zx * eye[0] + zy * eye[1] + zz * eye[2]),
        1.0,
    ]
}

fn mat4_mul(a: [f32; 16], b: [f32; 16]) -> [f32; 16] {
    let mut out = [0.0f32; 16];
    for col in 0..4 {
        for row in 0..4 {
            out[col * 4 + row] = a[row] * b[col * 4]
                + a[4 + row] * b[col * 4 + 1]
                + a[8 + row] * b[col * 4 + 2]
                + a[12 + row] * b[col * 4 + 3];
        }
    }
    out
}

// ============================================================================
// C-ABI WebAssembly Exports (100% Pure Rust Runtime + Benchmark Exports)
// ============================================================================

#[unsafe(no_mangle)]
pub extern "C" fn canary_version() -> u32 {
    15_000 // v1.5.0 Stable — Full Rust Compute + Worldgen + Mesher + PBR/GLB + Logic + TS WebGPU/WebGL2 Display
}

#[unsafe(no_mangle)]
pub extern "C" fn canary_init_engine(seed: u32, creative: u32) -> u32 {
    with_kernel(|k| {
        let prev_screen = k.screen;
        *k = WasmKernelState::new_with_seed(seed, creative != 0);
        k.screen = prev_screen;
        1
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn canary_set_screen(screen: u32) {
    with_kernel(|k| {
        k.screen = match screen {
            1 => AppScreen::Playing,
            2 => AppScreen::Paused,
            _ => AppScreen::Title,
        };
        if k.screen == AppScreen::Playing {
            k.audio_live.trigger_sfx(SfxKind::UiClick, 0.5, 0.0);
        }
    });
}

#[unsafe(no_mangle)]
pub extern "C" fn canary_get_screen() -> u32 {
    with_kernel(|k| k.screen as u32)
}

#[unsafe(no_mangle)]
pub extern "C" fn canary_set_creative(creative: u32) {
    with_kernel(|k| {
        k.creative = creative != 0;
        k.flying = k.creative;
    });
}

#[unsafe(no_mangle)]
pub extern "C" fn canary_is_creative() -> u32 {
    with_kernel(|k| u32::from(k.creative))
}

#[unsafe(no_mangle)]
pub extern "C" fn canary_toggle_fly() -> u32 {
    with_kernel(|k| {
        k.flying = !k.flying;
        k.vy = 0.0;
        u32::from(k.flying)
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn canary_select_slot(slot: u32) {
    with_kernel(|k| {
        k.selected_slot = (slot as usize).min(8);
        k.audio_live.trigger_sfx(SfxKind::UiClick, 0.3, 0.0);
    });
}

#[unsafe(no_mangle)]
pub extern "C" fn canary_selected_slot() -> u32 {
    with_kernel(|k| k.selected_slot as u32)
}

#[unsafe(no_mangle)]
pub extern "C" fn canary_set_input_full(
    forward: f32,
    strafe: f32,
    sprint: u32,
    jump: u32,
    crouch: u32,
) {
    with_kernel(|k| {
        k.in_forward = forward.clamp(-1.0, 1.0);
        k.in_strafe = strafe.clamp(-1.0, 1.0);
        k.in_sprint = sprint != 0;
        k.in_jump = jump != 0;
        k.in_crouch = crouch != 0;
        k.engine.set_virtual_move(f64::from(forward), f64::from(strafe));
        k.engine.set_virtual_sprint(sprint != 0);
        if jump != 0 {
            k.engine.jump_just_pressed = true;
        }
    });
}

#[unsafe(no_mangle)]
pub extern "C" fn canary_set_move(forward: f32, strafe: f32, sprint: u32, jump: u32) {
    canary_set_input_full(forward, strafe, sprint, jump, 0);
}

#[unsafe(no_mangle)]
pub extern "C" fn canary_add_look_delta(dyaw: f32, dpitch: f32) {
    with_kernel(|k| {
        k.yaw -= dyaw;
        k.pitch = (k.pitch - dpitch).clamp(-1.52, 1.52);
        k.engine.player.yaw = f64::from(k.yaw);
        k.engine.player.pitch = f64::from(k.pitch);
    });
}

#[unsafe(no_mangle)]
pub extern "C" fn canary_set_look(yaw: f32, pitch: f32) {
    with_kernel(|k| {
        k.yaw = yaw;
        k.pitch = pitch.clamp(-1.52, 1.52);
        k.engine.player.yaw = f64::from(yaw);
        k.engine.player.pitch = f64::from(k.pitch);
    });
}

