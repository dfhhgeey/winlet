//! Серверная часть дополнительных виджетов этапа 3 для конструктора вкладок.

pub mod audio_outputs;
pub mod extra;
pub mod power_timer;
pub mod system_tools;

use audio_outputs::{list_audio_outputs, set_default_audio_output, AudioOutputInfo};
use extra::{
    get_crypto_rates, read_steam_hub, run_shell_macro_now, CryptoRatesPayload, MacroRunResult,
    SteamHubPayload,
};
use power_timer::{cancel_timer, get_status, start_timer, PowerTimerShared, PowerTimerStatus};
use std::sync::{Arc, Mutex};
use system_tools::{
    clean_temp_files_now, empty_recycle_bin_now, kill_process_by_pid, read_cleanup_stats,
    read_gpu_status, read_local_ports, read_top_processes, CleanTempResult, CleanupStats,
    GpuStatusInfo, LocalPortInfo, ProcessInfo, ProcessSamplerState,
};
use tauri::{AppHandle, State};

/// Состояние серверных виджетов этапа 3 и 4
#[derive(Default)]
pub struct WidgetsState {
    pub proc_sampler: Mutex<ProcessSamplerState>,
    pub power_timer: Arc<PowerTimerShared>,
    pub crypto_cache: Mutex<Option<CryptoRatesPayload>>,
}

#[tauri::command]
pub async fn widgets_get_top_processes(
    state: State<'_, WidgetsState>,
    sort_by: Option<String>,
) -> Result<Vec<ProcessInfo>, String> {
    let sort = sort_by.unwrap_or_else(|| "cpu".to_string());
    Ok(read_top_processes(&state.proc_sampler, &sort))
}

#[tauri::command]
pub async fn widgets_kill_process(app: AppHandle, pid: u32) -> Result<(), String> {
    kill_process_by_pid(pid, crate::i18n::app_is_en(&app))
}

#[tauri::command]
pub async fn widgets_get_power_timer(state: State<'_, WidgetsState>) -> Result<PowerTimerStatus, String> {
    Ok(get_status(&state.power_timer))
}

#[tauri::command]
pub async fn widgets_start_power_timer(
    app: AppHandle,
    state: State<'_, WidgetsState>,
    mode: String,
    minutes: u32,
) -> Result<PowerTimerStatus, String> {
    start_timer(&app, &state.power_timer, mode, minutes)
}

#[tauri::command]
pub async fn widgets_cancel_power_timer(
    app: AppHandle,
    state: State<'_, WidgetsState>,
) -> Result<PowerTimerStatus, String> {
    cancel_timer(&app, &state.power_timer)
}

#[tauri::command]
pub async fn widgets_get_cleanup_stats() -> Result<CleanupStats, String> {
    tauri::async_runtime::spawn_blocking(read_cleanup_stats)
        .await
        .map_err(|e| format!("Cleanup scan failed: {e}"))
}

#[tauri::command]
pub async fn widgets_empty_recycle_bin(app: AppHandle) -> Result<CleanupStats, String> {
    let en = crate::i18n::app_is_en(&app);
    tauri::async_runtime::spawn_blocking(move || {
        empty_recycle_bin_now(en)?;
        Ok(read_cleanup_stats())
    })
    .await
    .map_err(|e| format!("Recycle bin clean failed: {e}"))?
}

#[tauri::command]
pub async fn widgets_clean_temp_files() -> Result<(CleanTempResult, CleanupStats), String> {
    tauri::async_runtime::spawn_blocking(|| {
        let res = clean_temp_files_now();
        let stats = read_cleanup_stats();
        Ok((res, stats))
    })
    .await
    .map_err(|e| format!("Temp clean failed: {e}"))?
}

#[tauri::command]
pub async fn widgets_list_audio_outputs() -> Result<Vec<AudioOutputInfo>, String> {
    tauri::async_runtime::spawn_blocking(list_audio_outputs)
        .await
        .map_err(|e| format!("Audio outputs query failed: {e}"))
}

#[tauri::command]
pub async fn widgets_set_audio_output(
    app: AppHandle,
    device_id: String,
) -> Result<Vec<AudioOutputInfo>, String> {
    let en = crate::i18n::app_is_en(&app);
    tauri::async_runtime::spawn_blocking(move || set_default_audio_output(&device_id, en))
        .await
        .map_err(|e| format!("Audio output switch failed: {e}"))?
}

#[tauri::command]
pub async fn widgets_get_gpu_status() -> Result<GpuStatusInfo, String> {
    tauri::async_runtime::spawn_blocking(read_gpu_status)
        .await
        .map_err(|e| format!("GPU status query failed: {e}"))
}

#[tauri::command]
pub async fn widgets_get_local_ports() -> Result<Vec<LocalPortInfo>, String> {
    tauri::async_runtime::spawn_blocking(read_local_ports)
        .await
        .map_err(|e| format!("Local ports scan failed: {e}"))
}

#[tauri::command]
pub async fn widgets_get_crypto_rates(
    app: AppHandle,
    state: State<'_, WidgetsState>,
    force_refresh: Option<bool>,
) -> Result<CryptoRatesPayload, String> {
    get_crypto_rates(
        &state.crypto_cache,
        force_refresh.unwrap_or(false),
        crate::i18n::app_is_en(&app),
    )
    .await
}

#[tauri::command]
pub async fn widgets_run_macro(
    app: AppHandle,
    command: String,
    shell: Option<String>,
) -> Result<MacroRunResult, String> {
    let en = crate::i18n::app_is_en(&app);
    let sh = shell.unwrap_or_else(|| "powershell".to_string());
    tauri::async_runtime::spawn_blocking(move || run_shell_macro_now(&command, &sh, en))
        .await
        .map_err(|e| format!("Macro execution failed: {e}"))
}

#[tauri::command]
pub async fn widgets_get_steam_hub() -> Result<SteamHubPayload, String> {
    tauri::async_runtime::spawn_blocking(read_steam_hub)
        .await
        .map_err(|e| format!("Steam scan failed: {e}"))
}
