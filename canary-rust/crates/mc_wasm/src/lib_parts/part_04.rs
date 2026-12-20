#[unsafe(no_mangle)]
pub extern "C" fn rust_mesh_light_levels_ptr() -> *const u8 {
    with_mesher(|m| m.block_levels.as_ptr())
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_mesh_light_r_ptr() -> *const u8 {
    with_mesher(|m| m.light_r.as_ptr())
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_mesh_light_g_ptr() -> *const u8 {
    with_mesher(|m| m.light_g.as_ptr())
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_mesh_light_b_ptr() -> *const u8 {
    with_mesher(|m| m.light_b.as_ptr())
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_mesh_light_sky_ptr() -> *const u8 {
    with_mesher(|m| m.sky_levels.as_ptr())
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_mesh_chunks_meshed() -> u32 {
    with_mesher(|m| m.chunks_meshed)
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_mesh_light_grids_computed() -> u32 {
    with_mesher(|m| m.light_grids_computed)
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_mesh_vertices_built() -> u32 {
    with_mesher(|m| m.vertices_built)
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_mesh_indices_built() -> u32 {
    with_mesher(|m| m.indices_built)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn wasm_c_abi_exports_run_full_pure_rust_gpu_audio_hud_pipeline() {
        assert_eq!(canary_version(), 15_000);
        assert_eq!(canary_init_engine(1337, 0), 1);
        assert!(canary_gpu_vertex_floats() > 10_000);
        assert!(canary_gpu_index_count() > 3_000);
        assert!(canary_mob_vertex_floats() > 1_000);

        canary_set_screen(1);
        canary_set_move(1.0, 0.0, 1, 1);
        assert!(canary_frame(1.0 / 60.0, 1440.0, 900.0) >= 1);
        assert!(canary_hud_quad_count() >= 20);
        assert!(canary_player_health() > 0.0);

        let stereo_samples = canary_audio_pull_stereo(512);
        assert_eq!(stereo_samples, 1024);

        let merged = canary_binary_greedy_mesh_chunk(1337, 0, 0);
        assert!(merged > 0);
        assert!(canary_last_mesh_quads_raw() > merged);

        let disk = canary_concentric_disk_count(64.0);
        assert!(disk > 12_000);

        let rms = canary_audio_render_71(512);
        assert!(rms > 0.001 && rms.is_finite());

        assert!(canary_audio_ir_192k_len() > 400_000);
        assert_eq!(canary_mob_soa_step(32, 10), 32);
    }
}
