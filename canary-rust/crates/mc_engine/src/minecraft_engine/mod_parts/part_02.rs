impl<W: EngineWorld> MinecraftEngine<W> {
    /// Creates a `MinecraftEngine` around custom `EngineWorld` implementations.
    #[must_use]
    pub fn with_worlds(
        overworld: W,
        nether: W,
        end: W,
        preset: WorldPresetId,
        is_software_gl: bool,
    ) -> Self {
        let spawn = overworld.find_safe_spawn();
        let backend_info = resolve_render_backend_info(RenderBackendInput {
            is_webgpu_backend: !is_software_gl,
            is_software: is_software_gl,
            adapter_description: None,
        });
        let player = create_initial_player_state(spawn[0], spawn[1], spawn[2], 0.0);
        let seed_hash = mc_math::noise::hash_string(overworld.seed());

        Self {
            is_software_gl,
            backend_info,
            fps_tracker: TruthfulFpsTracker::new(1000.0),
            perf_controller: AdaptivePerformanceController::new(16.67, 0.72),
            last_reported_fps: 60,
            last_reported_frame_ms: 16.67,

            overworld,
            nether,
            end,
            dimension: DimensionId::Overworld,
            world_preset: preset,
            nether_arrival_built: false,
            render_distance: 6,
            graphics_quality: GraphicsQuality::High,
            active_near_radius: 6,
            rendered_chunks: HashSet::with_capacity(256),
            pending_chunks_scratch: Vec::with_capacity(128),
            last_stream_chunk_x: i32::MAX,
            last_stream_chunk_z: i32::MAX,
            last_stream_terrain_version: 0,
            chunks_fully_streamed: false,

            sky: SkyState::default(),
            camera: CameraState {
                position: [spawn[0], spawn[1] + 1.62, spawn[2]],
                ..CameraState::default()
            },
            camera_view: CameraView::First,
            camera_feel: CameraFeelState::default(),
            viewmodel: ViewmodelState::default(),
            mobs: EngineMobSim::new(),
            drop_system: DropSystem::new(),
            particle_system: VoxelParticleSystem::new(260, 140),
            weather_system: WeatherSystem::new(900, 120),
            atmosphere_particles: BiomeAtmosphereSystem::new(),
            distant_horizons: DistantHorizonsSystem::new(),
            post_pipeline: ShaderPostPipeline::new(is_software_gl),
            beacon_system: BeaconSystem::new(),
            campfire_jukebox: CampfireJukeboxSystem::new(),
            tnt_system: TntSystem::new(),
            projectile_system: ProjectileSystem::new(),
            vehicle_system: VehicleSystem::new(),
            horse_system: HorseRidingSystem::new(),
            end_dimension_system: EndDimensionSystem::new(),
            end_boss: EndBossRenderer::new(),
            end_dragon: create_initial_end_dragon_state(24),
            world_sim: WorldSimulationSystem::new(),
            explosion_light: ExplosionLightSystem::new(),
            chat_command_system: ChatCommandSystem,
            chunk_workers: ChunkWorkerManager::new(4),
            geo_markers: GeoPlaceMarkerSystem::new(),
            ultra_models: UltraModelSystem::new(),
            input_bindings: InputBindingSystem::new(),
            minimap_sampler: MinimapSampler::new(21, 2),
            avatar: PlayerAvatarRig::new(),
            save_store: SavePersistenceStore::new(),

            shader_mode: ShaderMode::V2,
            color_grade: ColorGradeId::Neo,
            shader_pack_enabled: true,
            water_time: 0.0,
            handheld_light_label: String::new(),
            photo_fov_override: None,
            ultra_asset_prefs: UltraAssetPrefs::default(),
            textures_4k_ready: false,
            textures_4k_resolution: "512×512".to_string(),

            audio_settings: AudioSettings::default(),
            muted: false,
            sound2_enabled: true,
            acoustic_probe_accum: 0.25,
            cached_acoustic_profile: default_acoustic_profile(),
            cached_world_emitters: NearbyWorldEmitters::default(),
            last_player_sheltered: false,
            audio_events: Vec::with_capacity(32),

            app_state: AppState::Title,
            mode: GameMode::Survival,
            difficulty: DifficultyId::Normal,
            player,
            custom_spawn: None,
            hp: 20,
            max_hp: 20,
            hunger: 20,
            max_hunger: 20,
            oxygen: 10.0,
            max_oxygen: 10.0,
            xp_level: 0,
            xp_progress: 0.0,
            inventory: create_starter_inventory(false),
            offhand_slot: None,
            armor: create_empty_armor_loadout(),
            selected_slot: 0,
            using_crafting_table: false,
            chest_storages: BTreeMap::new(),
            opened_chests: HashSet::new(),
            active_chest_key: None,
            active_beacon_pos: None,
            active_enchant_bookshelves: 0,
            status_effects: Vec::new(),
            lava_burn_state: LavaBurnState::default(),
            blocking_with_shield: false,
            bow_charging: false,
            bow_charge: 0.0,
            attack_cooldown: 0.0,
            active_boss: None,
            target_mob_info: None,

            blocks_mined: 0,
            blocks_placed: 0,
            mobs_defeated: 0,
            structures_built: 0,
            biomes_visited: HashSet::new(),
            last_visited_biome: None,
            biome_banner_ru: None,
            biome_banner_timer: 0.0,
            neo_combat: NeoCombatState::default(),
            completed_neo_challenges: HashSet::new(),
            neo_journal_check_accum: 0.0,
            game_rules: GameRulesState::default(),
            world_stats: PersistedWorldStats::default(),
            build_undo_history: Vec::with_capacity(20),
            last_death_pos: None,
            unlocked_advancements: HashSet::new(),
            advancement_banner: None,
            advancement_banner_timer: 0.0,
            pickup_feed: Vec::new(),
            next_pickup_uid: 1,
            hotbar_pulse_tokens: [0; HOTBAR_SIZE],
            backpack_pulse_token: 0,
            raid: RaidHudState::default(),
            totem_flash: 0.0,
            darkness_pulse: 0.0,
            conduit_active: false,
            conduit_check_accum: 0.0,
            hopper_accum: 0.0,
            chat_open: false,
            chat_messages: Vec::new(),
            waypoints: Vec::new(),
            multiplayer: MultiplayerHudSnapshot::default(),

            damage_flash: 0.0,
            camera_trauma: 0.0,
            hitstop_timer: 0.0,
            hit_marker_timer: 0.0,
            hit_marker_crit: false,
            last_hit_mob_id: None,
            last_hit_mob_timer: 0.0,
            player_settings: PlayerSettings::default(),
            double_tap_sprint: DoubleTapState::default(),
            spyglass_zooming: false,
            quick_zooming: false,
            portal_timer: 0.0,
            portal_cooldown: 0.0,
            portal_overlay: 0.0,
            pressure_plate_cooldown: 0.0,
            regen_timer: 0.0,
            regen_effect_accum: 0.0,
            hunger_drain_dist: 0.0,
            footstep_dist: 0.0,
            swim_stroke_dist: 0.0,
            walk_bob_phase: 0.0,
            swing_timer: 0.0,
            was_on_ground: true,
            was_in_water: false,
            air_peak_y: spawn[1],
            toast_message: None,
            toast_timer: 0.0,
            title_orbit_angle: 0.25,

            current_target: None,
            ray_hit_scratch: VoxelHit::default(),
            mining_block_pos: None,
            mining_elapsed: 0.0,
            mining_duration: 1.0,
            mine_tick_accum: 0.0,

            keys: HashSet::new(),
            jump_just_pressed: false,
            last_space_tap_ms: 0.0,
            left_mouse_down: false,
            right_mouse_held: false,
            right_mouse_just_pressed: false,
            pointer_locked: false,
            touch_mode: false,
            virtual_forward: 0.0,
            virtual_strafe: 0.0,
            virtual_jump_held: false,
            virtual_sprint: false,
            virtual_sneak: false,
            virtual_mining: false,

            overlay_had_pointer_lock: false,
            gdrive_opened_from_title: false,
            gsheets_opened_from_title: false,
            gmail_opened_from_title: false,
            gmaps_opened_from_title: false,
            workspace_opened_from_title: false,
            hud_sync_accum: 0.0,
            hud_dirty: true,
            last_hud_snapshot: None,
            rng: Mulberry32::new(seed_hash ^ 0x9e37_79b9),
            disposed: false,
        }
    }

    #[must_use]
    #[inline]
    pub fn active_world(&self) -> &W {
        match self.dimension {
            DimensionId::Overworld => &self.overworld,
            DimensionId::Nether => &self.nether,
            DimensionId::End => &self.end,
        }
    }

    #[inline]
    pub fn active_world_mut(&mut self) -> &mut W {
        match self.dimension {
            DimensionId::Overworld => &mut self.overworld,
            DimensionId::Nether => &mut self.nether,
            DimensionId::End => &mut self.end,
        }
    }

    #[must_use]
    #[inline]
    pub fn held_item(&self) -> Option<BlockId> {
        self.inventory
            .get(self.selected_slot)
            .and_then(|s| s.as_ref().map(|slot| slot.id))
    }

    #[must_use]
    pub fn has_spyglass(&self) -> bool {
        self.offhand_slot
            .as_ref()
            .is_some_and(|s| s.id == BlockId::SPYGLASS)
            || self
                .inventory
                .iter()
                .flatten()
                .any(|s| s.id == BlockId::SPYGLASS)
    }

    /// Drains all audio events queued since the last call.
    pub fn drain_audio_events(&mut self) -> Vec<EngineAudioEvent> {
        std::mem::take(&mut self.audio_events)
    }

    pub(crate) fn push_audio(&mut self, ev: EngineAudioEvent) {
        if !self.muted || matches!(ev, EngineAudioEvent::SilenceAmbient) {
            self.audio_events.push(ev);
        }
    }

    pub(crate) fn show_toast(&mut self, msg: impl Into<String>) {
        self.toast_message = Some(msg.into());
        self.toast_timer = 2.6;
        self.hud_dirty = true;
    }

    pub(crate) fn clear_world_entities(&mut self) {
        self.chunk_workers.invalidate_all();
        self.distant_horizons.clear();
        self.drop_system.clear();
        self.tnt_system.clear();
        self.projectile_system.clear();
        self.vehicle_system.clear_all();
        self.beacon_system.clear();
        self.campfire_jukebox.clear_campfires();
        let _ = self.campfire_jukebox.take_active_jukebox();
        self.world_sim.fluids.clear();
        self.world_sim.reset_timers();
        self.mobs.clear_all();
        self.end_boss.clear_dimension_projectiles();
        self.particle_system.clear();
        self.active_boss = None;
    }

    pub fn clear_all_inputs(&mut self) {
        self.keys.clear();
        self.left_mouse_down = false;
        self.right_mouse_held = false;
        self.blocking_with_shield = false;
        self.spyglass_zooming = false;
        self.horse_system.reset_jump_charge();
        self.virtual_forward = 0.0;
        self.virtual_strafe = 0.0;
        self.virtual_jump_held = false;
        self.virtual_mining = false;
        self.input_bindings.clear_pointer_and_touch();
        self.reset_mining();
    }

    // --- Lifecycle Controls ---

    pub fn start_game(&mut self, mode: Option<GameMode>, difficulty: Option<DifficultyId>) {
        if let Some(m) = mode {
            self.mode = m;
        }
        if let Some(d) = difficulty {
            self.set_difficulty(d, false);
        }
        if self.app_state == AppState::Title {
            self.inventory = create_starter_inventory(self.mode == GameMode::Creative);
            self.hp = self.max_hp;
            self.hunger = self.max_hunger;
            self.oxygen = self.max_oxygen;
        }
        if !get_difficulty_config(self.difficulty).hostiles_allowed {
            self.mobs.despawn_hostiles();
        }
        self.clear_all_inputs();
        self.using_crafting_table = false;
        self.app_state = AppState::Playing;
        self.viewmodel.visible = self.camera_view == CameraView::First;
        self.hud_dirty = true;
    }

    pub fn resume_game(&mut self) {
        if (self.app_state == AppState::GDrive && self.gdrive_opened_from_title)
            || (self.app_state == AppState::GSheets && self.gsheets_opened_from_title)
            || (self.app_state == AppState::Gmail && self.gmail_opened_from_title)
            || (self.app_state == AppState::GMaps && self.gmaps_opened_from_title)
            || (self.app_state == AppState::Workspace && self.workspace_opened_from_title)
        {
            self.gdrive_opened_from_title = false;
            self.gsheets_opened_from_title = false;
            self.gmail_opened_from_title = false;
            self.gmaps_opened_from_title = false;
            self.workspace_opened_from_title = false;
            self.return_to_title();
            return;
        }
        if self.app_state.is_resumable_overlay() {
            self.clear_all_inputs();
            self.chat_open = false;
            self.using_crafting_table = false;
            self.active_chest_key = None;
            self.active_beacon_pos = None;
            self.overlay_had_pointer_lock = false;
            self.app_state = AppState::Playing;
            self.hud_dirty = true;
        }
    }

    pub fn pause_game(&mut self) {
        if self.app_state == AppState::Playing || self.app_state.is_resumable_overlay() {
            self.clear_all_inputs();
            self.chat_open = false;
            self.using_crafting_table = false;
            self.active_chest_key = None;
            self.active_beacon_pos = None;
            self.app_state = AppState::Paused;
            self.push_audio(EngineAudioEvent::SilenceAmbient);
            self.hud_dirty = true;
        }
    }

    pub fn return_to_title(&mut self) {
        self.clear_all_inputs();
        self.using_crafting_table = false;
        self.active_chest_key = None;
        self.app_state = AppState::Title;
        self.push_audio(EngineAudioEvent::SilenceAmbient);
        self.viewmodel.visible = false;
        self.viewmodel.highlight_visible = false;
        self.viewmodel.crack_visible = false;
        self.hud_dirty = true;
    }

    pub fn respawn_player(&mut self) {
        let spawn = self
            .custom_spawn
            .unwrap_or_else(|| self.active_world().find_safe_spawn());
        self.player = create_initial_player_state(spawn[0], spawn[1], spawn[2], 0.0);
        self.air_peak_y = spawn[1];
        let msg = match (self.custom_spawn.is_some(), self.game_rules.keep_inventory) {
            (true, true) => "Возрождение у кровати · Инвентарь и опыт сохранены",
            (true, false) => "Возрождение у вашей кровати",
            (false, true) => "Возрождение · Инвентарь и опыт сохранены",
            (false, false) => "Возрождение в точке спавна",
        };
        self.show_toast(msg);
        self.hp = self.max_hp;
        self.hunger = self.max_hunger;
        self.oxygen = self.max_oxygen;
        self.lava_burn_state = LavaBurnState::default();
        self.damage_flash = 0.0;
        self.app_state = AppState::Playing;
        self.viewmodel.visible = self.camera_view == CameraView::First;
        self.hud_dirty = true;
    }

    // --- Virtual & Keyboard/Mouse Input Dispatch ---

    pub fn set_virtual_move(&mut self, forward: f64, strafe: f64) {
        self.virtual_forward = forward.clamp(-1.0, 1.0);
        self.virtual_strafe = strafe.clamp(-1.0, 1.0);
    }

    pub fn set_virtual_jump(&mut self, held: bool, now_ms: f64) {
        if held && !self.virtual_jump_held && self.app_state == AppState::Playing {
            if self.mode == GameMode::Creative
                && self.last_space_tap_ms > 0.0
                && (now_ms - self.last_space_tap_ms) < 320.0
            {
                self.player.flying = !self.player.flying;
                self.player.vy = 0.0;
                self.last_space_tap_ms = 0.0;
                self.show_toast(if self.player.flying {
                    "Полёт включён"
                } else {
                    "Полёт выключен"
                });
            } else {
                self.last_space_tap_ms = now_ms;
                self.jump_just_pressed = true;
            }
        }
        self.virtual_jump_held = held;
    }

    pub fn set_virtual_sprint(&mut self, active: bool) {
        self.virtual_sprint = active;
    }

    pub fn set_virtual_sneak(&mut self, active: bool) {
        self.virtual_sneak = active;
    }

    pub fn set_virtual_mining(&mut self, held: bool) {
        if held && !self.virtual_mining && self.app_state == AppState::Playing {
            self.swing_timer = 0.24;
            self.push_audio(EngineAudioEvent::Swing);
            self.try_attack_mob();
        } else if !held && self.virtual_mining {
            self.reset_mining();
        }
        self.virtual_mining = held;
    }

    pub fn trigger_virtual_use(&mut self) {
        if self.app_state == AppState::Playing {
            self.right_mouse_just_pressed = true;
        }
    }

    pub fn set_key(&mut self, code: &str, pressed: bool) {
        if pressed {
            self.keys.insert(code.to_string());
        } else {
            self.keys.remove(code);
        }
    }

    /// Dispatches a decoded `InputAction` from `InputBindingSystem`.
    pub fn apply_input_action(&mut self, action: InputAction) {
        match action {
            InputAction::StartGame => self.start_game(None, None),
            InputAction::PauseGame => self.pause_game(),
            InputAction::ResumeGame => self.resume_game(),
            InputAction::SetChatOpen(open) => self.set_chat_open(open),
            InputAction::OpenInventory => self.open_inventory(false),
            InputAction::OpenWorldMap => self.open_world_map(),
            InputAction::OpenAdvancements => self.open_advancements(),
            InputAction::ToggleCameraView => self.toggle_camera_view(),
            InputAction::CycleWeather => self.cycle_weather(),
            InputAction::ToggleMute => self.toggle_mute(),
            InputAction::SelectHotbarSlot(idx) => self.select_hotbar_slot(idx),
            InputAction::SwapOffhand => self.swap_offhand(),
            InputAction::DropActiveItem => self.drop_active_item(),
            InputAction::ToggleShaderPack => self.toggle_shader_pack(),
            InputAction::PickTargetBlock => {
                let _ = self.pick_target_block();
            }
            InputAction::UndoLastBuild => {
                let _ = self.undo_last_build();
            }
            InputAction::ToggleCreativeFlight => {
                self.player.flying = !self.player.flying;
                self.player.vy = 0.0;
                self.show_toast(if self.player.flying {
                    "Полёт включён"
                } else {
                    "Полёт выключен"
                });
            }
            InputAction::JumpPressed => self.jump_just_pressed = true,
            InputAction::AttackOrBreakMinecart => {
                self.left_mouse_down = true;
                self.swing_timer = 0.24;
                self.push_audio(EngineAudioEvent::Swing);
                self.try_attack_mob();
            }
            InputAction::TriggerRightUse => {
                self.right_mouse_held = true;
                self.right_mouse_just_pressed = true;
            }
            InputAction::StartBowCharge => {
                self.bow_charging = true;
                self.bow_charge = 0.15;
            }
            InputAction::ReleaseBowShot(charge) => {
                self.bow_charging = false;
                self.bow_charge = 0.0;
                self.shoot_arrow(charge);
            }
            InputAction::ResetMining => {
                self.left_mouse_down = false;
                self.reset_mining();
            }
            InputAction::BeginHorseJumpCharge => self.horse_system.begin_jump_charge(),
            InputAction::ReleaseHorseJump => self.horse_system.reset_jump_charge(),
            InputAction::LookDelta {
                yaw_delta,
                pitch_delta,
            } => {
                self.player.yaw -= yaw_delta;
                self.player.pitch = (self.player.pitch - pitch_delta).clamp(-1.55, 1.55);
            }
        }
    }

    pub fn dispose(&mut self) {
        self.disposed = true;
        self.clear_world_entities();
        self.chunk_workers.dispose();
        self.end_boss.dispose();
        self.post_pipeline.dispose();
        self.push_audio(EngineAudioEvent::SilenceAmbient);
    }
}
