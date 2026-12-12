//! Таймер сна, выключения и перезагрузки ПК на Condvar (0% CPU во время ожидания).

use serde::Serialize;
use std::process::Command;
use std::sync::{Arc, Condvar, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[cfg(windows)]
#[link(name = "powrprof")]
extern "system" {
    fn SetSuspendState(hibernate: u8, force: u8, wakeup_events_disabled: u8) -> u8;
}

/// Состояние таймера питания ПК
#[derive(Debug, Clone, Serialize, Default)]
pub struct PowerTimerStatus {
    pub active: bool,
    pub mode: String, // "sleep" | "shutdown" | "reboot"
    pub target_unix_ms: u64,
    pub total_sec: u32,
}

#[derive(Default)]
struct PowerTimerInner {
    status: PowerTimerStatus,
    generation: u64,
}

pub struct PowerTimerShared {
    inner: Mutex<PowerTimerInner>,
    cv: Condvar,
}

impl Default for PowerTimerShared {
    fn default() -> Self {
        Self {
            inner: Mutex::new(PowerTimerInner::default()),
            cv: Condvar::new(),
        }
    }
}

fn now_unix_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn emit_power_status(app: &AppHandle, status: &PowerTimerStatus) {
    let _ = app.emit("island:power-timer-updated", status);
}

fn execute_power_action(mode: &str) {
    #[cfg(windows)]
    match mode {
        "sleep" => unsafe {
            let _ = SetSuspendState(0, 0, 0);
        },
        "reboot" => {
            let _ = Command::new("shutdown")
                .args(["/r", "/t", "0"])
                .creation_flags(CREATE_NO_WINDOW)
                .spawn();
        }
        _ => {
            let _ = Command::new("shutdown")
                .args(["/s", "/t", "0"])
                .creation_flags(CREATE_NO_WINDOW)
                .spawn();
        }
    }
    #[cfg(not(windows))]
    {
        let _ = mode;
    }
}

pub fn get_status(shared: &Arc<PowerTimerShared>) -> PowerTimerStatus {
    shared
        .inner
        .lock()
        .map(|g| g.status.clone())
        .unwrap_or_default()
}

/// Запускает отложенное действие питания на одном спящем потоке Condvar
pub fn start_timer(
    app: &AppHandle,
    shared: &Arc<PowerTimerShared>,
    mode: String,
    minutes: u32,
) -> Result<PowerTimerStatus, String> {
    let clamped_mins = minutes.clamp(1, 720);
    let normalized_mode = match mode.as_str() {
        "sleep" | "shutdown" | "reboot" => mode,
        _ => "sleep".to_string(),
    };
    let total_sec = clamped_mins * 60;
    let target_unix_ms = now_unix_ms().saturating_add(u64::from(total_sec) * 1000);

    let en = crate::i18n::app_is_en(app);
    let (status, gen) = {
        let mut guard = shared
            .inner
            .lock()
            .map_err(|_| {
                if en {
                    "Failed to lock power timer".to_string()
                } else {
                    "Не удалось заблокировать таймер питания".to_string()
                }
            })?;
        guard.generation = guard.generation.wrapping_add(1);
        guard.status = PowerTimerStatus {
            active: true,
            mode: normalized_mode.clone(),
            target_unix_ms,
            total_sec,
        };
        shared.cv.notify_all();
        (guard.status.clone(), guard.generation)
    };

    emit_power_status(app, &status);

    let shared_clone = Arc::clone(shared);
    let app_clone = app.clone();
    std::thread::spawn(move || {
        let mut guard = match shared_clone.inner.lock() {
            Ok(g) => g,
            Err(_) => return,
        };

        loop {
            if !guard.status.active || guard.generation != gen {
                return;
            }
            let now = now_unix_ms();
            if now >= guard.status.target_unix_ms {
                let mode_to_run = guard.status.mode.clone();
                guard.status.active = false;
                let updated = guard.status.clone();
                drop(guard);
                emit_power_status(&app_clone, &updated);
                execute_power_action(&mode_to_run);
                return;
            }
            let wait_ms = guard.status.target_unix_ms - now;
            let res = shared_clone
                .cv
                .wait_timeout(guard, Duration::from_millis(wait_ms));
            match res {
                Ok((g, _)) => guard = g,
                Err(_) => return,
            }
        }
    });

    Ok(status)
}

/// Отменяет активный таймер питания и сразу пробуждает спящий поток
pub fn cancel_timer(
    app: &AppHandle,
    shared: &Arc<PowerTimerShared>,
) -> Result<PowerTimerStatus, String> {
    let en = crate::i18n::app_is_en(app);
    let status = {
        let mut guard = shared
            .inner
            .lock()
            .map_err(|_| {
                if en {
                    "Failed to lock power timer".to_string()
                } else {
                    "Не удалось заблокировать таймер питания".to_string()
                }
            })?;
        guard.generation = guard.generation.wrapping_add(1);
        guard.status.active = false;
        shared.cv.notify_all();
        guard.status.clone()
    };

    emit_power_status(app, &status);
    Ok(status)
}
