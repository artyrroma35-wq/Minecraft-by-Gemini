impl<W: EngineWorld> MinecraftEngine<W> {

    // --- HUD Snapshot Construction ---

    #[must_use]
    pub fn build_hud_snapshot(&self) -> HudSnapshot {
        let armor_totals = compute_armor_totals(self.armor);
        let biome = self
            .active_world()
            .get_biome_at(self.player.x.floor() as i32, self.player.z.floor() as i32);
        let active_beacon = self.active_beacon_pos.map(|[x, y, z]| {
            let tier = compute_beacon_pyramid_tier(
                |bx, by, bz| self.active_world().get_block(bx, by, bz),
                x,
                y,
                z,
            );
            let sky_clear = has_beacon_sky_access(
                |bx, by, bz| self.active_world().get_block(bx, by, bz),
                |id| is_block_solid(id) && id != BlockId::GLASS && id != BlockId::BEACON,
                x,
                y,
                z,
                64,
            );
            ActiveBeaconHud {
                x,
                y,
                z,
                tier,
                sky_clear,
                effect: self.beacon_system.effect_at(x, y, z),
            }
        });
        let active_chest_slots = self
            .active_chest_key
            .as_ref()
            .and_then(|k| self.chest_storages.get(k).cloned());
        let mining_progress = if self.mining_block_pos.is_some()
            && self.mining_duration.is_finite()
            && self.mining_duration > 0.0
        {
            (self.mining_elapsed / self.mining_duration).clamp(0.0, 1.0)
        } else {
            0.0
        };
        let ultra_stats = self.ultra_models.stats();

        HudSnapshot {
            app_state: self.app_state,
            mode: self.mode,
            difficulty: self.difficulty,
            world_preset: self.world_preset,
            dimension: self.dimension,
            graphics_quality: self.graphics_quality,
            shader_pack_enabled: self.shader_pack_enabled,
            shader_mode: self.shader_mode,
            color_grade: self.color_grade,
            handheld_light_label: self.handheld_light_label.clone(),
            combo_streak: self.neo_combat.streak,
            combo_best_streak: self.neo_combat.best_streak,
            combo_last_crit: self.neo_combat.last_crit,
            structures_built: self.structures_built,
            biomes_visited_count: self.biomes_visited.len(),
            biome_banner_ru: self.biome_banner_ru.clone(),
            seed: self.active_world().seed().to_string(),
            hp: self.hp,
            max_hp: self.max_hp,
            hunger: self.hunger,
            max_hunger: self.max_hunger,
            oxygen: self.oxygen,
            max_oxygen: self.max_oxygen,
            armor: self.armor,
            armor_defense: armor_totals.defense,
            max_armor_defense: MAX_ARMOR_DEFENSE,
            armor_toughness: armor_totals.toughness,
            max_armor_toughness: MAX_ARMOR_TOUGHNESS,
            xp_level: self.xp_level,
            xp_progress: self.xp_progress,
            selected_slot: self.selected_slot,
            inventory: self.inventory.clone(),
            offhand_slot: self.offhand_slot.clone(),
            x: self.player.x,
            y: self.player.y,
            z: self.player.z,
            facing: CardinalDirection::from_yaw(self.player.yaw),
            heading_deg: compute_heading_degrees(self.player.yaw),
            biome,
            time_label: self.sky.time_label(),
            time_of_day: self.sky.time_of_day,
            weather: self.sky.weather,
            camera_view: self.camera_view,
            day_count: self.sky.day_count,
            flying: self.player.flying,
            gliding: self.player.gliding,
            underwater: self.player.head_in_water,
            in_lava: self.player.in_lava,
            blocking_with_shield: self.blocking_with_shield,
            riding_boat: self.vehicle_system.riding_boat_id.is_some(),
            riding_horse: self.horse_system.riding_horse_id.is_some(),
            riding_minecart: self.vehicle_system.riding_minecart_id.is_some(),
            horse_jump_charge: self.horse_system.jump_charge,
            spyglass_zooming: self.spyglass_zooming,
            quick_zooming: self.quick_zooming,
            now_playing_disc: self
                .campfire_jukebox
                .active_jukebox
                .as_ref()
                .map(|j| format!("{:?}", j.disc_id)),
            active_beacon,
            beacon_effect: self.beacon_system.active_aura,
            bow_charge: self.bow_charge,
            attack_charge: (1.0 - self.attack_cooldown / 0.55).clamp(0.0, 1.0),
            portal_overlay: self.portal_overlay,
            active_boss: self.active_boss.clone(),
            target_mob: self.target_mob_info.clone(),
            hit_marker: self.hit_marker_timer,
            hit_marker_crit: self.hit_marker_crit,
            status_effects: self.status_effects.clone(),
            active_chest_slots,
            active_enchant_bookshelves: self.active_enchant_bookshelves,
            damage_flash: self.damage_flash,
            pointer_locked: self.pointer_locked,
            target_block_id: self.current_target.map(|h| BlockId(h.block_id)),
            target_block_name: self
                .current_target
                .map(|h| item_label(BlockId(h.block_id)).to_string()),
            target_block_pos: self.current_target.map(|h| [h.x, h.y, h.z]),
            arrow_count: count_item_in_slots(&self.inventory, BlockId::ARROW),
            mining_progress,
            blocks_mined: self.blocks_mined,
            blocks_placed: self.blocks_placed,
            mobs_defeated: self.mobs_defeated,
            game_rules: self.game_rules,
            stats: self.world_stats,
            last_death_pos: self.last_death_pos,
            undo_depth: self.build_undo_history.len(),
            using_crafting_table: self.using_crafting_table,
            has_custom_spawn: self.custom_spawn.is_some(),
            muted: self.muted,
            audio_settings: self.audio_settings,
            sound2_enabled: self.sound2_enabled,
            acoustic_zone_label: self.cached_acoustic_profile.label_ru,
            nearby_emitters: self.cached_world_emitters,
            player_settings: self.player_settings,
            render_distance: self.render_distance,
            toast_message: self.toast_message.clone(),
            advancement_banner: self.advancement_banner,
            advancements_unlocked: self.unlocked_advancements.len(),
            advancements_total: TOTAL_ADVANCEMENTS,
            unlocked_advancement_ids: self.unlocked_advancements.iter().copied().collect(),
            pickup_feed: self.pickup_feed.clone(),
            hotbar_pulse_tokens: self.hotbar_pulse_tokens,
            backpack_pulse_token: self.backpack_pulse_token,
            raid: self.raid.clone(),
            totem_flash: self.totem_flash,
            darkness_pulse: self.darkness_pulse,
            conduit_active: self.conduit_active,
            hero_of_village: has_status_effect(&self.status_effects, StatusEffectId::HeroOfVillage),
            chat_open: self.chat_open,
            chat_messages: self.chat_messages.clone(),
            waypoints: self.waypoints.clone(),
            fps: self.last_reported_fps,
            frame_time_ms: self.last_reported_frame_ms,
            render_backend: self.backend_info.kind,
            render_backend_label: self.backend_info.badge_label.clone(),
            is_software_renderer: self.is_software_gl,
            ultra_assets: UltraAssetsHudStatus {
                prefs: self.ultra_asset_prefs,
                textures_4k_ready: self.textures_4k_ready,
                textures_4k_resolution: self.textures_4k_resolution.clone(),
                models_loaded: ultra_stats.loaded,
                models_total: ultra_stats.total,
                flac_enabled: self.ultra_asset_prefs.enable_flac_audio,
            },
            multiplayer: self.multiplayer.clone(),
        }
    }

    #[must_use]
    pub fn last_hud(&self) -> Option<&HudSnapshot> {
        self.last_hud_snapshot.as_ref()
    }
}
