pub mod mixer;
pub mod monitors;
pub mod radios;

use crate::modules::control::mixer::{
    list_audio_sessions, set_session_volume_by_key, toggle_session_mute_by_key, AudioSessionInfo,
};
use crate::modules::control::monitors::{
    list_monitors_brightness, set_single_monitor_brightness, MonitorBrightnessInfo,
};
use crate::modules::control::radios::{
    read_radios_state, toggle_bluetooth, toggle_wifi, RadioToggleInfo,
};
use crate::modules::launcher::actions::open_shell_item;
use crate::modules::media::volume::{VolumePayload, VolumeState};
use crate::modules::stats::battery::{read_battery, BatteryInfo};
use crate::modules::stats::system::{read_ram, CpuSampler, NetworkSampler};
use crate::modules::stats::StatsState;
use serde::Serialize;
use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Manager};

#[cfg(windows)]
use windows::Win32::System::SystemInformation::GetTickCount64;

/// Снимок нагрузки ПК для вкладки «Управление»
#[derive(Debug, Clone, Serialize, Default)]
pub struct PcLoadSnapshot {
    pub cpu_percent: u8,
    pub ram_percent: u8,
    pub ram_used_gb: f32,
    pub ram_total_gb: f32,
    pub net_down_bps: u64,
    pub net_up_bps: u64,
    pub battery: Option<BatteryInfo>,
    pub uptime_sec: u64,
}

/// Полный снимок вкладки «Управление»
#[derive(Debug, Clone, Serialize)]
pub struct ControlSnapshot {
    pub wifi: RadioToggleInfo,
    pub bluetooth: RadioToggleInfo,
    pub monitors: Vec<MonitorBrightnessInfo>,
    pub master_volume: VolumePayload,
    pub sessions: Vec<AudioSessionInfo>,
    pub load: PcLoadSnapshot,
}

/// Лёгкий живой апдейт для открытой вкладки «Управление» (вызывается только пока вкладка открыта)
#[derive(Debug, Clone, Serialize)]
pub struct ControlLiveUpdate {
    pub master_volume: VolumePayload,
    pub sessions: Vec<AudioSessionInfo>,
    pub load: PcLoadSnapshot,
}

/// Состояние модуля «Управление» (сэмплеры нагрузки и кэш иконок приложений для микшера)
#[derive(Default)]
pub struct ControlState {
    pub cpu_sampler: Arc<Mutex<CpuSampler>>,
    pub net_sampler: Arc<Mutex<NetworkSampler>>,
    pub icon_cache: Arc<Mutex<HashMap<String, Option<String>>>>,
}

fn read_uptime_sec() -> u64 {
    #[cfg(windows)]
    {
        unsafe { GetTickCount64() / 1000 }
    }
    #[cfg(not(windows))]
    {
        0
    }
}

fn sample_pc_load(state: &ControlState, stats_cpu_hint: Option<u8>) -> PcLoadSnapshot {
    let cpu_percent = state
        .cpu_sampler
        .lock()
        .ok()
        .and_then(|mut s| s.sample())
        .or(stats_cpu_hint)
        .unwrap_or(0);

    let (ram_percent, ram_used_gb, ram_total_gb) = read_ram().unwrap_or((0, 0.0, 0.0));

    let net = state
        .net_sampler
        .lock()
        .ok()
        .and_then(|mut s| s.sample())
        .unwrap_or_default();

    let battery_raw = read_battery();
    let battery = if battery_raw.present {
        Some(battery_raw)
    } else {
        None
    };

    PcLoadSnapshot {
        cpu_percent,
        ram_percent,
        ram_used_gb,
        ram_total_gb,
        net_down_bps: net.down_bps,
        net_up_bps: net.up_bps,
        battery,
        uptime_sec: read_uptime_sec(),
    }
}

/// Полный снимок для открытия вкладки «Управление» (выполняется в фоновом пуле, без блокировки UI)
#[tauri::command]
pub async fn get_control_snapshot(app: AppHandle) -> Result<ControlSnapshot, String> {
    let bt_devices = app
        .state::<StatsState>()
        .latest
        .lock()
        .map(|g| g.bluetooth.clone())
        .unwrap_or_default();
    let cpu_hint = app
        .state::<StatsState>()
        .latest
        .lock()
        .ok()
        .and_then(|g| g.cpu_percent);
    let master_volume = app
        .state::<VolumeState>()
        .latest
        .lock()
        .map(|g| g.clone())
        .unwrap_or_default();

    let ctrl_state = app.state::<ControlState>();
    let cpu_sampler = Arc::clone(&ctrl_state.cpu_sampler);
    let net_sampler = Arc::clone(&ctrl_state.net_sampler);
    let icon_cache = Arc::clone(&ctrl_state.icon_cache);

    tauri::async_runtime::spawn_blocking(move || {
        let local_state = ControlState {
            cpu_sampler,
            net_sampler,
            icon_cache,
        };
        let load = sample_pc_load(&local_state, cpu_hint);
        let is_laptop = load.battery.is_some();
        let (wifi, bluetooth) = read_radios_state(&bt_devices);
        let monitors = list_monitors_brightness(is_laptop);
        let sessions = list_audio_sessions(&local_state.icon_cache);

        ControlSnapshot {
            wifi,
            bluetooth,
            monitors,
            master_volume,
            sessions,
            load,
        }
    })
    .await
    .map_err(|e| {
        if crate::i18n::runtime_is_en() {
            format!("Failed to gather control data: {e}")
        } else {
            format!("Ошибка сбора данных управления: {e}")
        }
    })
}

/// Быстрое обновление нагрузки ПК и списка аудиосессий (только пока открыта вкладка «Управление»)
#[tauri::command]
pub async fn get_control_live_metrics(app: AppHandle) -> Result<ControlLiveUpdate, String> {
    let en = crate::i18n::app_is_en(&app);
    let cpu_hint = app
        .state::<StatsState>()
        .latest
        .lock()
        .ok()
        .and_then(|g| g.cpu_percent);
    let master_volume = app
        .state::<VolumeState>()
        .latest
        .lock()
        .map(|g| g.clone())
        .unwrap_or_default();

    let ctrl_state = app.state::<ControlState>();
    let cpu_sampler = Arc::clone(&ctrl_state.cpu_sampler);
    let net_sampler = Arc::clone(&ctrl_state.net_sampler);
    let icon_cache = Arc::clone(&ctrl_state.icon_cache);

    tauri::async_runtime::spawn_blocking(move || {
        let local_state = ControlState {
            cpu_sampler,
            net_sampler,
            icon_cache,
        };
        let load = sample_pc_load(&local_state, cpu_hint);
        let sessions = list_audio_sessions(&local_state.icon_cache);
        ControlLiveUpdate {
            master_volume,
            sessions,
            load,
        }
    })
    .await
    .map_err(|e| {
        if en {
            format!("Failed to refresh metrics: {e}")
        } else {
            format!("Ошибка обновления метрик: {e}")
        }
    })
}

#[tauri::command]
pub async fn toggle_wifi_radio(app: AppHandle, enable: bool) -> Result<RadioToggleInfo, String> {
    let en = crate::i18n::app_is_en(&app);
    let bt_devices = app
        .state::<StatsState>()
        .latest
        .lock()
        .map(|g| g.bluetooth.clone())
        .unwrap_or_default();

    tauri::async_runtime::spawn_blocking(move || toggle_wifi(enable, &bt_devices))
        .await
        .map_err(|e| {
            if en {
                format!("Failed to toggle Wi-Fi: {e}")
            } else {
                format!("Ошибка переключения Wi-Fi: {e}")
            }
        })?
}

#[tauri::command]
pub async fn toggle_bluetooth_radio(
    app: AppHandle,
    enable: bool,
) -> Result<RadioToggleInfo, String> {
    let en = crate::i18n::app_is_en(&app);
    let bt_devices = app
        .state::<StatsState>()
        .latest
        .lock()
        .map(|g| g.bluetooth.clone())
        .unwrap_or_default();

    tauri::async_runtime::spawn_blocking(move || toggle_bluetooth(enable, &bt_devices))
        .await
        .map_err(|e| {
            if en {
                format!("Failed to toggle Bluetooth: {e}")
            } else {
                format!("Ошибка переключения Bluetooth: {e}")
            }
        })?
}

#[tauri::command]
pub async fn set_monitor_brightness(monitor_id: String, percent: u32) -> Result<u32, String> {
    tauri::async_runtime::spawn_blocking(move || {
        set_single_monitor_brightness(&monitor_id, percent)
    })
    .await
    .map_err(|e| {
        if crate::i18n::runtime_is_en() {
            format!("Brightness change error: {e}")
        } else {
            format!("Ошибка изменения яркости: {e}")
        }
    })?
}

#[tauri::command]
pub async fn set_app_session_volume(session_key: String, volume: u8) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || set_session_volume_by_key(&session_key, volume))
        .await
        .map_err(|e| {
            if crate::i18n::runtime_is_en() {
                format!("App volume error: {e}")
            } else {
                format!("Ошибка громкости приложения: {e}")
            }
        })?
}

#[tauri::command]
pub async fn toggle_app_session_mute(session_key: String) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || toggle_session_mute_by_key(&session_key))
        .await
        .map_err(|e| {
            if crate::i18n::runtime_is_en() {
                format!("App mute error: {e}")
            } else {
                format!("Ошибка отключения звука приложения: {e}")
            }
        })?
}

/// Открывает системный раздел «Параметры Windows» по безопасному белому списку URI
#[tauri::command]
pub async fn open_windows_settings(uri: String) -> Result<(), String> {
    let en = crate::i18n::runtime_is_en();
    let allowed = matches!(
        uri.as_str(),
        "ms-settings:network-wifi"
            | "ms-settings:bluetooth"
            | "ms-settings:display"
            | "ms-settings:apps-volume"
    );
    if !allowed {
        return Err(if en {
            "Invalid system URI"
        } else {
            "Недопустимый системный URI"
        }
        .to_string());
    }
    tauri::async_runtime::spawn_blocking(move || open_shell_item(&uri))
        .await
        .map_err(|e| {
            if en {
                format!("Failed to open Windows Settings: {e}")
            } else {
                format!("Не удалось открыть параметры Windows: {e}")
            }
        })?
}
