pub mod apps_status;
pub mod downloads;
pub mod input;
pub mod privacy;
pub mod win_notifs;

use crate::modules::indicators::apps_status::{AppsStatusTracker, ObsStatus, SteamStatus};
use crate::modules::indicators::downloads::{BrowserDownloadTracker, DownloadIndicator};
use crate::modules::indicators::input::{read_keyboard_state, KeyboardIndicator};
use crate::modules::indicators::privacy::{read_privacy_status, PrivacyIndicator};
use crate::modules::indicators::win_notifs::WinNotificationsWatcher;
use crate::settings::AppConfig;
use serde::Serialize;
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager, State};

/// Снимок всех активных индикаторов пилюли (этап 15)
#[derive(Debug, Clone, Serialize, Default, PartialEq, Eq)]
pub struct PillIndicatorsPayload {
    pub privacy: PrivacyIndicator,
    pub keyboard: KeyboardIndicator,
    pub download: Option<DownloadIndicator>,
    pub steam: SteamStatus,
    pub obs: ObsStatus,
}

/// Состояние индикаторов пилюли
pub struct IndicatorsState {
    pub latest: Arc<Mutex<PillIndicatorsPayload>>,
}

impl Default for IndicatorsState {
    fn default() -> Self {
        Self {
            latest: Arc::new(Mutex::new(PillIndicatorsPayload::default())),
        }
    }
}

#[tauri::command]
pub fn get_pill_indicators(state: State<'_, IndicatorsState>) -> PillIndicatorsPayload {
    state.latest.lock().map(|g| g.clone()).unwrap_or_default()
}

/// Единый лёгкий фоновый монитор индикаторов пилюли (микрофон/камера, раскладка/Caps,
/// загрузки браузеров/Steam, уведомления Windows, статус Steam и OBS).
/// Выключенные в настройках категории вообще не опрашивают систему (~0% CPU в простое).
pub fn start_indicators_monitor(app: AppHandle) {
    let latest_arc = {
        let state = app.state::<IndicatorsState>();
        Arc::clone(&state.latest)
    };

    thread::spawn(move || {
        let own_pid = std::process::id();
        let mut dl_tracker = BrowserDownloadTracker::default();
        let mut apps_tracker = AppsStatusTracker::default();
        let mut notif_watcher = WinNotificationsWatcher::default();

        let mut last_slow_poll: Option<Instant> = None;
        let mut last_apps_poll: Option<Instant> = None;

        let mut cur_privacy = PrivacyIndicator::default();
        let mut cur_keyboard = KeyboardIndicator {
            layout: "EN".to_string(),
            caps_lock: false,
        };
        let mut cur_browser_dl: Option<DownloadIndicator> = None;
        let mut cur_steam = SteamStatus::default();
        let mut cur_obs = ObsStatus::default();

        loop {
            let pill = {
                let cfg_state = app.state::<Mutex<AppConfig>>();
                cfg_state
                    .lock()
                    .map(|c| c.pill.clone())
                    .unwrap_or_default()
            };

            let any_enabled = pill.show_privacy
                || pill.show_keyboard
                || pill.show_downloads
                || pill.show_win_notifications
                || pill.show_apps_status;

            if !any_enabled {
                let empty = PillIndicatorsPayload::default();
                let mut changed = false;
                if let Ok(mut guard) = latest_arc.lock() {
                    if *guard != empty {
                        *guard = empty.clone();
                        changed = true;
                    }
                }
                if changed {
                    let _ = app.emit("island:indicators-update", &empty);
                }
                thread::sleep(Duration::from_millis(2000));
                continue;
            }

            let now = Instant::now();

            // 1. Быстрая проверка раскладки и Caps Lock (~0.01 мс в памяти)
            if pill.show_keyboard {
                cur_keyboard = read_keyboard_state(&cur_keyboard.layout, own_pid);
            } else {
                cur_keyboard = KeyboardIndicator::default();
            }

            // 2. Раз в 2 сек: микрофон/камера, загрузки браузеров, уведомления Windows
            let do_slow = last_slow_poll
                .map(|t| now.duration_since(t) >= Duration::from_secs(2))
                .unwrap_or(true);
            if do_slow {
                last_slow_poll = Some(now);

                if pill.show_privacy {
                    cur_privacy = read_privacy_status();
                } else {
                    cur_privacy = PrivacyIndicator::default();
                }

                if pill.show_downloads {
                    cur_browser_dl = dl_tracker.poll();
                } else {
                    cur_browser_dl = None;
                }

                if pill.show_win_notifications {
                    let fresh_toasts = notif_watcher.poll_new();
                    for toast in fresh_toasts {
                        let _ = app.emit("island:win-notification", &toast);
                    }
                }
            }

            // 3. Раз в 3 сек: Steam (игра + загрузка) и OBS Studio
            let need_apps = pill.show_apps_status || pill.show_downloads;
            let do_apps = last_apps_poll
                .map(|t| now.duration_since(t) >= Duration::from_secs(3))
                .unwrap_or(true);
            if need_apps && do_apps {
                last_apps_poll = Some(now);
                let (st, ob) = apps_tracker.poll();
                cur_steam = st;
                cur_obs = ob;
            } else if !need_apps {
                cur_steam = SteamStatus::default();
                cur_obs = ObsStatus::default();
            }

            // Объединяем активную загрузку (приоритет у Steam с точным %, иначе браузер)
            let active_download = if pill.show_downloads {
                cur_steam.download.clone().or_else(|| cur_browser_dl.clone())
            } else {
                None
            };

            let next = PillIndicatorsPayload {
                privacy: cur_privacy.clone(),
                keyboard: cur_keyboard.clone(),
                download: active_download,
                steam: if pill.show_apps_status {
                    cur_steam.clone()
                } else {
                    SteamStatus::default()
                },
                obs: if pill.show_apps_status {
                    cur_obs.clone()
                } else {
                    ObsStatus::default()
                },
            };

            let mut changed = false;
            if let Ok(mut guard) = latest_arc.lock() {
                if *guard != next {
                    *guard = next.clone();
                    changed = true;
                }
            }
            if changed {
                let _ = app.emit("island:indicators-update", &next);
            }

            // Если раскладка включена — тик 280 мс (мгновенный отклик на Alt+Shift / Caps),
            // иначе спим сразу 1000 мс
            let sleep_ms = if pill.show_keyboard { 280 } else { 1000 };
            thread::sleep(Duration::from_millis(sleep_ms));
        }
    });
}
