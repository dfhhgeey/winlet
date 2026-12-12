pub mod battery;
pub mod bluetooth;
pub mod system;

use crate::modules::stats::battery::{read_battery, BatteryInfo};
use crate::modules::stats::bluetooth::BluetoothDeviceBattery;
use crate::modules::stats::system::{read_disks, read_ram, CpuSampler, DiskInfo, NetworkSampler, NetworkSpeed};
use crate::settings::AppConfig;
use serde::Serialize;
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager, State};

/// Снимок системных метрик и состояния питания для пилюли и главной вкладки
#[derive(Debug, Clone, Serialize, Default, PartialEq)]
pub struct SystemStatsPayload {
    pub battery: Option<BatteryInfo>,
    pub bluetooth: Vec<BluetoothDeviceBattery>,
    pub cpu_percent: Option<u8>,
    pub ram_percent: Option<u8>,
    pub ram_used_gb: Option<f32>,
    pub ram_total_gb: Option<f32>,
    pub network: Option<NetworkSpeed>,
}

/// Состояние последнего снимка системных метрик
pub struct StatsState {
    pub latest: Arc<Mutex<SystemStatsPayload>>,
}

impl Default for StatsState {
    fn default() -> Self {
        Self {
            latest: Arc::new(Mutex::new(SystemStatsPayload::default())),
        }
    }
}

/// Tauri-команда для получения актуального снимка системных метрик
#[tauri::command]
pub fn get_system_stats(state: State<'_, StatsState>) -> SystemStatsPayload {
    state
        .latest
        .lock()
        .map(|g| g.clone())
        .unwrap_or_default()
}

/// Tauri-команда: получить список дисков и занятого места (вызывается по запросу виджета)
#[tauri::command]
pub fn get_disks_info() -> Vec<DiskInfo> {
    read_disks()
}

/// Мгновенно обновляет список Bluetooth-устройств в StatsState и оповещает фронтенд
pub fn publish_bluetooth_update(app: &AppHandle, devices: Vec<BluetoothDeviceBattery>) {
    let state = app.state::<StatsState>();
    let mut changed = false;
    let snapshot = {
        let Ok(mut guard) = state.latest.lock() else {
            return;
        };
        if guard.bluetooth != devices {
            guard.bluetooth = devices;
            changed = true;
        }
        guard.clone()
    };

    if changed {
        let _ = app.emit("island:stats-update", &snapshot);
    }
}

/// Запускает фоновый опрос системных метрик (батарея, CPU, RAM, сеть).
/// Bluetooth управляется отдельно реактивным монитором в bluetooth.rs.
pub fn start_stats_poller(app: AppHandle) {
    let latest_arc = {
        let state = app.state::<StatsState>();
        Arc::clone(&state.latest)
    };

    thread::spawn(move || {
        let mut cpu_sampler = CpuSampler::default();
        let mut net_sampler = NetworkSampler::default();

        let mut cached_battery: Option<BatteryInfo> = None;
        let mut last_battery_poll: Option<Instant> = None;

        // Предпрогрев базового счётчика CPU для корректной дельты на первом цикле
        let initial_pill = {
            let cfg_state = app.state::<Mutex<AppConfig>>();
            cfg_state
                .lock()
                .map(|c| c.pill.clone())
                .unwrap_or_default()
        };
        if initial_pill.show_cpu {
            let _ = cpu_sampler.sample();
            thread::sleep(Duration::from_millis(120));
        }

        loop {
            let pill = {
                let cfg_state = app.state::<Mutex<AppConfig>>();
                cfg_state
                    .lock()
                    .map(|c| c.pill.clone())
                    .unwrap_or_default()
            };

            let any_sys_enabled =
                pill.show_battery || pill.show_cpu || pill.show_ram || pill.show_network;

            if !any_sys_enabled {
                cpu_sampler.reset();
                net_sampler.reset();
                let mut emit_payload = None;
                if let Ok(mut guard) = latest_arc.lock() {
                    let bt = if pill.show_bluetooth {
                        guard.bluetooth.clone()
                    } else {
                        Vec::new()
                    };
                    let next = SystemStatsPayload {
                        bluetooth: bt,
                        ..Default::default()
                    };
                    if *guard != next {
                        *guard = next.clone();
                        emit_payload = Some(next);
                    }
                }
                if let Some(payload) = emit_payload {
                    let _ = app.emit("island:stats-update", &payload);
                }
                thread::sleep(Duration::from_millis(2000));
                continue;
            }

            let now = Instant::now();

            // Батарея опрашивается раз в 5 секунд, только если включена
            let battery = if pill.show_battery {
                let should_poll = last_battery_poll
                    .map(|t| now.duration_since(t) >= Duration::from_secs(5))
                    .unwrap_or(true);
                if should_poll {
                    cached_battery = Some(read_battery());
                    last_battery_poll = Some(now);
                }
                cached_battery.clone()
            } else {
                cached_battery = None;
                last_battery_poll = None;
                None
            };

            let cpu_percent = if pill.show_cpu {
                cpu_sampler.sample()
            } else {
                cpu_sampler.reset();
                None
            };

            let (ram_percent, ram_used_gb, ram_total_gb) = if pill.show_ram {
                match read_ram() {
                    Some((pct, used, total)) => (Some(pct), Some(used), Some(total)),
                    None => (None, None, None),
                }
            } else {
                (None, None, None)
            };

            let network = if pill.show_network {
                net_sampler.sample()
            } else {
                net_sampler.reset();
                None
            };

            // Атомарно обновляем системные поля, сохраняя актуальный список Bluetooth
            let mut emit_payload = None;
            if let Ok(mut guard) = latest_arc.lock() {
                let bluetooth = if pill.show_bluetooth {
                    guard.bluetooth.clone()
                } else {
                    Vec::new()
                };
                let next = SystemStatsPayload {
                    battery,
                    bluetooth,
                    cpu_percent,
                    ram_percent,
                    ram_used_gb,
                    ram_total_gb,
                    network,
                };
                if *guard != next {
                    *guard = next.clone();
                    emit_payload = Some(next);
                }
            }

            if let Some(payload) = emit_payload {
                let _ = app.emit("island:stats-update", &payload);
            }

            let sleep_ms = pill.metrics_interval_ms.clamp(1000, 5000);
            thread::sleep(Duration::from_millis(sleep_ms));
        }
    });
}
