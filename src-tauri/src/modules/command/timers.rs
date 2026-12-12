use serde::Serialize;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Mutex;
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager};

#[cfg(windows)]
use windows::Win32::System::Diagnostics::Debug::MessageBeep;
#[cfg(windows)]
use windows::Win32::UI::WindowsAndMessaging::MB_ICONASTERISK;

/// Активный таймер или напоминание, созданные из командной строки
#[derive(Debug, Clone, Serialize)]
pub struct TimerEntry {
    pub id: String,
    pub label: String,
    pub is_reminder: bool,
    pub total_sec: u64,
    pub remaining_sec: u64,
    pub ends_at_ms: u64,
}

/// Уведомление о сработавшем таймере/напоминании
#[derive(Debug, Clone, Serialize)]
pub struct TimerFiredPayload {
    pub label: String,
    pub is_reminder: bool,
}

/// Управляемое состояние таймеров (поток-тикер запускается ТОЛЬКО пока есть активный таймер → 0% CPU в простое)
#[derive(Default)]
pub struct TimerState {
    items: Mutex<Vec<TimerEntry>>,
    ticker_running: AtomicBool,
    next_id: AtomicU64,
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn play_timer_sound() {
    #[cfg(windows)]
    unsafe {
        let _ = MessageBeep(MB_ICONASTERISK);
    }
}

impl TimerState {
    pub fn snapshot(&self) -> Vec<TimerEntry> {
        let now = now_ms();
        self.items
            .lock()
            .map(|guard| {
                guard
                    .iter()
                    .map(|t| {
                        let rem = t.ends_at_ms.saturating_sub(now).div_ceil(1000);
                        TimerEntry {
                            remaining_sec: rem,
                            ..t.clone()
                        }
                    })
                    .collect()
            })
            .unwrap_or_default()
    }

    pub fn add_timer(
        &self,
        app: &AppHandle,
        label: String,
        duration_sec: u64,
        is_reminder: bool,
    ) -> Result<TimerEntry, String> {
        let clamped_sec = duration_sec.clamp(1, 24 * 3600);
        let id = format!("tmr_{}", self.next_id.fetch_add(1, Ordering::Relaxed) + 1);
        let ends_at_ms = now_ms().saturating_add(clamped_sec * 1000);
        let en = crate::i18n::app_is_en(app);
        let clean_label = if label.trim().is_empty() {
            if is_reminder {
                if en { "Reminder" } else { "Напоминание" }
            } else if en {
                "Timer"
            } else {
                "Таймер"
            }
            .to_string()
        } else {
            label.trim().to_string()
        };

        let entry = TimerEntry {
            id,
            label: clean_label,
            is_reminder,
            total_sec: clamped_sec,
            remaining_sec: clamped_sec,
            ends_at_ms,
        };

        let list = {
            let mut guard = self
                .items
                .lock()
                .map_err(|_| "Failed to lock timer state".to_string())?;
            guard.push(entry.clone());
            guard.sort_by_key(|t| t.ends_at_ms);
            guard.clone()
        };

        let _ = app.emit("island:timers-updated", &list);
        self.ensure_ticker_started(app.clone());
        Ok(entry)
    }

    pub fn cancel_timer(&self, app: &AppHandle, id: &str) -> Vec<TimerEntry> {
        let list = {
            let mut guard = self.items.lock().unwrap_or_else(|e| e.into_inner());
            guard.retain(|t| t.id != id);
            guard.clone()
        };
        let _ = app.emit("island:timers-updated", &list);
        list
    }

    fn ensure_ticker_started(&self, app: AppHandle) {
        if self
            .ticker_running
            .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
            .is_err()
        {
            return;
        }

        thread::spawn(move || {
            loop {
                thread::sleep(Duration::from_secs(1));

                let Some(state) = app.try_state::<TimerState>() else {
                    break;
                };

                let now = now_ms();
                let mut fired: Vec<TimerFiredPayload> = Vec::new();
                let (remaining_list, is_empty) = {
                    let Ok(mut guard) = state.items.lock() else {
                        break;
                    };
                    let mut kept = Vec::with_capacity(guard.len());
                    for mut t in guard.drain(..) {
                        if now >= t.ends_at_ms {
                            fired.push(TimerFiredPayload {
                                label: t.label,
                                is_reminder: t.is_reminder,
                            });
                        } else {
                            t.remaining_sec = t.ends_at_ms.saturating_sub(now).div_ceil(1000);
                            kept.push(t);
                        }
                    }
                    let empty = kept.is_empty();
                    *guard = kept.clone();
                    (kept, empty)
                };

                let _ = app.emit("island:timers-updated", &remaining_list);

                for f in fired {
                    play_timer_sound();
                    let _ = app.emit("island:timer-fired", &f);
                }

                if is_empty {
                    state.ticker_running.store(false, Ordering::SeqCst);
                    // Двойная проверка на случай, если новый таймер добавили в момент завершения цикла
                    let has_more = state
                        .items
                        .lock()
                        .map(|g| !g.is_empty())
                        .unwrap_or(false);
                    if has_more
                        && state
                            .ticker_running
                            .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
                            .is_ok()
                    {
                        continue;
                    }
                    break;
                }
            }
        });
    }
}
