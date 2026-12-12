pub mod storage;
pub mod win32;

use crate::core::window::restore_previous_foreground;
use crate::settings::AppConfig;
use serde::Serialize;
use std::path::Path;
use std::sync::Mutex;
use std::thread;
use std::time::Duration;
use storage::{
    detect_text_kind, fnv1a_hex, load_history, make_text_preview, make_thumbnail_data_url,
    now_millis, now_secs, prune_to_limit, remove_entry_files, save_history, save_image_png,
    ClipboardEntry,
};
use tauri::{AppHandle, Emitter, Manager, State, WebviewWindow};

/// Состояние истории буфера обмена в памяти
pub struct ClipboardState {
    pub items: Mutex<Vec<ClipboardEntry>>,
}

impl Default for ClipboardState {
    fn default() -> Self {
        Self {
            items: Mutex::new(load_history()),
        }
    }
}

/// Событие для показа короткого уведомления в пилюле («Скопировано: …»)
#[derive(Debug, Clone, Serialize)]
pub struct ClipboardCopiedPayload {
    pub kind: String,
    pub preview: String,
}

/// Запускает системный слушатель буфера обмена без поллинга
pub fn start_clipboard_listener(app: AppHandle) {
    win32::start_listener(app);
}

/// Регистрирует новую запись буфера обмена, обновляет историю и при allow_toast уведомляет фронтенд
pub fn record_entry(app: &AppHandle, mut entry: ClipboardEntry, allow_toast: bool) {
    let (max_items, emit_copied) = app
        .try_state::<Mutex<AppConfig>>()
        .and_then(|s| {
            s.lock().ok().map(|c| {
                (
                    c.clipboard.max_items,
                    c.clipboard.show_copy_notification || c.pill.show_copied_badge,
                )
            })
        })
        .unwrap_or((100, true));

    let Some(state) = app.try_state::<ClipboardState>() else {
        return;
    };

    let updated = {
        let Ok(mut guard) = state.items.lock() else {
            return;
        };

        // Если такой же фрагмент уже лежит самым верхним — просто обновляем время и не шумим уведомлением
        if let Some(first) = guard.first_mut() {
            if first.hash == entry.hash && first.kind == entry.kind {
                first.created_at = now_secs();
                if let Some(new_img) = entry.image_path.as_ref() {
                    if first.image_path.as_ref() != Some(new_img) {
                        let _ = std::fs::remove_file(new_img);
                    }
                }
                let cloned = guard.clone();
                let _ = save_history(&cloned);
                let _ = app.emit("clipboard:updated", &cloned);
                return;
            }
        }

        // Дедупликация среди старых записей: сохраняем статус pinned, поднимаем наверх
        if let Some(existing_idx) = guard
            .iter()
            .position(|item| item.hash == entry.hash && item.kind == entry.kind)
        {
            let existing = guard.remove(existing_idx);
            entry.pinned = existing.pinned;
            if entry.kind == "image" {
                remove_entry_files(&existing);
            }
        }

        let preview = entry.preview.clone();
        let kind = entry.kind.clone();
        guard.insert(0, entry);
        prune_to_limit(&mut guard, max_items.clamp(10, 500));

        let cloned = guard.clone();
        let _ = save_history(&cloned);

        if allow_toast && emit_copied {
            let _ = app.emit(
                "clipboard:copied",
                ClipboardCopiedPayload { kind, preview },
            );
        }

        cloned
    };

    let _ = app.emit("clipboard:updated", &updated);
}

/// Регистрирует перехваченную запись с показом тоста пилюли (если включено в настройках)
pub fn record_captured_entry(app: &AppHandle, entry: ClipboardEntry) {
    record_entry(app, entry, true);
}

/// Тихо добавляет текст или ссылку в историю буфера (без общего тоста «Скопировано»)
pub fn add_text_to_history_silent(app: &AppHandle, text: String) {
    if text.trim().is_empty() {
        return;
    }
    let kind = detect_text_kind(&text).to_string();
    let preview = make_text_preview(&text, 160);
    let hash = fnv1a_hex(text.as_bytes());
    let entry = ClipboardEntry {
        id: format!("txt_{}_{}", now_millis(), &hash[..6]),
        kind,
        text: Some(text),
        preview,
        image_path: None,
        file_path: None,
        duration_sec: None,
        thumbnail: None,
        width: None,
        height: None,
        pinned: false,
        created_at: now_secs(),
        hash,
    };
    record_entry(app, entry, false);
}

/// Тихо сохраняет RGBA-изображение в историю буфера (без общего тоста «Скопировано»)
pub fn add_rgba_image_to_history_silent(
    app: &AppHandle,
    width: u32,
    height: u32,
    rgba: &[u8],
) -> Result<(), String> {
    let hash = fnv1a_hex(rgba);
    let id = format!("img_{}_{}", now_millis(), &hash[..6]);
    let thumbnail = make_thumbnail_data_url(rgba, width, height);
    let image_path = save_image_png(&id, rgba, width, height)?;
    let en = crate::i18n::app_is_en(app);
    let entry = ClipboardEntry {
        id,
        kind: "image".to_string(),
        text: None,
        preview: if en {
            format!("Image {width}×{height}")
        } else {
            format!("Изображение {width}×{height}")
        },
        image_path: Some(image_path),
        file_path: None,
        duration_sec: None,
        thumbnail,
        width: Some(width),
        height: Some(height),
        pinned: false,
        created_at: now_secs(),
        hash,
    };
    record_entry(app, entry, false);
    Ok(())
}

/// Тихо добавляет запись экрана (MP4) в историю буфера острова
pub fn add_video_to_history_silent(
    app: &AppHandle,
    file_path: String,
    duration_sec: u64,
    width: u32,
    height: u32,
    thumbnail: Option<String>,
) {
    let mins = duration_sec / 60;
    let secs = duration_sec % 60;
    let hash = fnv1a_hex(file_path.as_bytes());
    let en = crate::i18n::app_is_en(app);
    let entry = ClipboardEntry {
        id: format!("vid_{}_{}", now_millis(), &hash[..6]),
        kind: "video".to_string(),
        text: None,
        preview: if en {
            format!("Recording {:02}:{:02} ({width}×{height})", mins, secs)
        } else {
            format!("Запись {:02}:{:02} ({width}×{height})", mins, secs)
        },
        image_path: None,
        file_path: Some(file_path),
        duration_sec: Some(duration_sec),
        thumbnail,
        width: Some(width),
        height: Some(height),
        pinned: false,
        created_at: now_secs(),
        hash,
    };
    record_entry(app, entry, false);
}

/// Применяет новый лимит записей из настроек
pub fn apply_history_limit(app: &AppHandle, max_items: usize) {
    let Some(state) = app.try_state::<ClipboardState>() else {
        return;
    };
    let updated = {
        let Ok(mut guard) = state.items.lock() else {
            return;
        };
        prune_to_limit(&mut guard, max_items.clamp(10, 500));
        let cloned = guard.clone();
        let _ = save_history(&cloned);
        cloned
    };
    let _ = app.emit("clipboard:updated", updated);
}

/// Tauri-команда: вернуть всю текущую историю буфера обмена
#[tauri::command]
pub fn get_clipboard_history(state: State<'_, ClipboardState>) -> Vec<ClipboardEntry> {
    state
        .items
        .lock()
        .map(|guard| guard.clone())
        .unwrap_or_default()
}

/// Tauri-команда: закрепить или открепить запись буфера обмена
#[tauri::command]
pub fn toggle_pin_clipboard_item(
    app: AppHandle,
    state: State<'_, ClipboardState>,
    id: String,
) -> Result<Vec<ClipboardEntry>, String> {
    let updated = {
        let mut guard = state
            .items
            .lock()
            .map_err(|_| "Failed to lock clipboard state".to_string())?;
        if let Some(item) = guard.iter_mut().find(|entry| entry.id == id) {
            item.pinned = !item.pinned;
        }
        let cloned = guard.clone();
        save_history(&cloned)?;
        cloned
    };
    let _ = app.emit("clipboard:updated", &updated);
    Ok(updated)
}

/// Tauri-команда: удалить одну запись истории и её файл с диска
#[tauri::command]
pub fn delete_clipboard_item(
    app: AppHandle,
    state: State<'_, ClipboardState>,
    id: String,
) -> Result<Vec<ClipboardEntry>, String> {
    let updated = {
        let mut guard = state
            .items
            .lock()
            .map_err(|_| "Failed to lock clipboard state".to_string())?;
        if let Some(pos) = guard.iter().position(|entry| entry.id == id) {
            let removed = guard.remove(pos);
            remove_entry_files(&removed);
        }
        let cloned = guard.clone();
        save_history(&cloned)?;
        cloned
    };
    let _ = app.emit("clipboard:updated", &updated);
    Ok(updated)
}

/// Tauri-команда: очистить всю историю (по умолчанию сохраняя закреплённые или удаляя всё при include_pinned)
#[tauri::command]
pub fn clear_clipboard_history(
    app: AppHandle,
    state: State<'_, ClipboardState>,
    include_pinned: Option<bool>,
) -> Result<Vec<ClipboardEntry>, String> {
    let wipe_pinned = include_pinned.unwrap_or(false);
    let updated = {
        let mut guard = state
            .items
            .lock()
            .map_err(|_| "Failed to lock clipboard state".to_string())?;
        let mut kept = Vec::new();
        for item in guard.drain(..) {
            if !wipe_pinned && item.pinned {
                kept.push(item);
            } else {
                remove_entry_files(&item);
            }
        }
        *guard = kept;
        let cloned = guard.clone();
        save_history(&cloned)?;
        cloned
    };
    let _ = app.emit("clipboard:updated", &updated);
    Ok(updated)
}

/// Tauri-команда: вернуть выбранную запись в системный буфер и вставить в активное окно (Ctrl+V)
#[tauri::command]
pub fn paste_clipboard_item(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, ClipboardState>,
    id: String,
) -> Result<(), String> {
    let en = crate::i18n::app_is_en(&app);
    let entry = {
        let guard = state
            .items
            .lock()
            .map_err(|_| "Failed to lock clipboard state".to_string())?;
        guard
            .iter()
            .find(|item| item.id == id)
            .cloned()
            .ok_or_else(|| {
                if en {
                    "Clipboard entry not found"
                } else {
                    "Запись буфера обмена не найдена"
                }
                .to_string()
            })?
    };

    if entry.kind == "video" {
        let Some(ref path) = entry.file_path else {
            return Err(if en {
                "Video file path not found"
            } else {
                "Путь к видеозаписи не найден"
            }
            .to_string());
        };
        win32::write_file_to_clipboard(Path::new(path), true)?;
    } else if entry.kind == "image" {
        let Some(ref path) = entry.image_path else {
            return Err(if en {
                "Image file path not found"
            } else {
                "Путь к изображению не найден"
            }
            .to_string());
        };
        win32::write_png_file_to_clipboard(Path::new(path))?;
    } else if let Some(ref text) = entry.text {
        win32::write_text_to_clipboard(text)?;
    }

    restore_previous_foreground(&app, &window);
    thread::sleep(Duration::from_millis(55));
    win32::simulate_ctrl_v()?;
    Ok(())
}
