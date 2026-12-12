pub mod drag_out;

use crate::modules::clipboard::storage::{
    decode_png_to_rgba, fnv1a_hex, make_thumbnail_data_url, now_millis, now_secs,
};
use crate::modules::clipboard::win32::write_file_to_clipboard;
use crate::modules::launcher::icon::extract_file_icon_data_url;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, State};

#[cfg(windows)]
use windows::{
    core::w,
    Win32::{
        System::Com::{
            CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, CLSCTX_INPROC_SERVER,
            COINIT_APARTMENTTHREADED,
        },
        UI::Shell::{
            FileOpenDialog, IFileOpenDialog, FOS_ALLOWMULTISELECT, FOS_FILEMUSTEXIST,
            FOS_FORCEFILESYSTEM, SIGDN_FILESYSPATH,
        },
    },
};

/// Один файл или папка на «Полке» временного хранения
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ShelfItem {
    pub id: String,
    pub name: String,
    pub path: String,
    pub size_bytes: u64,
    pub is_dir: bool,
    pub ext: String,
    #[serde(default)]
    pub icon: Option<String>,
    #[serde(default)]
    pub thumbnail: Option<String>,
    pub added_at: u64,
}

/// Управляемое состояние Полки (в памяти + сохранение в %APPDATA%\win-island\shelf.json)
pub struct ShelfState {
    pub items: Mutex<Vec<ShelfItem>>,
    pub active_tab_is_shelf: AtomicBool,
}

impl Default for ShelfState {
    fn default() -> Self {
        Self {
            items: Mutex::new(load_shelf()),
            active_tab_is_shelf: AtomicBool::new(false),
        }
    }
}

fn shelf_file_path() -> PathBuf {
    dirs::config_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("win-island")
        .join("shelf.json")
}

fn load_shelf() -> Vec<ShelfItem> {
    let Ok(raw) = fs::read_to_string(shelf_file_path()) else {
        return Vec::new();
    };
    let mut items = serde_json::from_str::<Vec<ShelfItem>>(&raw).unwrap_or_default();
    // Фильтруем несуществующие файлы при старте
    items.retain(|it| Path::new(&it.path).exists());
    items
}

fn save_shelf(items: &[ShelfItem]) -> Result<(), String> {
    let path = shelf_file_path();
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Failed to create shelf dir: {e}"))?;
    }
    let json = serde_json::to_string_pretty(items)
        .map_err(|e| format!("Failed to serialize shelf: {e}"))?;
    fs::write(path, json).map_err(|e| format!("Failed to write shelf.json: {e}"))?;
    Ok(())
}

/// Проверяет, являются ли все перетаскиваемые пути ярлыками/исполняемыми файлами
pub fn are_all_shortcut_paths(paths: &[String]) -> bool {
    if paths.is_empty() {
        return false;
    }
    paths.iter().all(|p| {
        let ext = Path::new(p)
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| e.to_ascii_lowercase())
            .unwrap_or_default();
        matches!(ext.as_str(), "exe" | "lnk" | "bat" | "cmd" | "url")
    })
}

fn build_shelf_item(raw_path: &str) -> Option<ShelfItem> {
    let trimmed = raw_path.trim().trim_matches('"');
    let path = Path::new(trimmed);
    if !path.exists() {
        return None;
    }
    let meta = fs::metadata(path).ok();
    let is_dir = meta.as_ref().map(|m| m.is_dir()).unwrap_or(false);
    let size_bytes = if is_dir {
        0
    } else {
        meta.as_ref().map(|m| m.len()).unwrap_or(0)
    };
    let name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or(trimmed)
        .to_string();
    let ext = if is_dir {
        "folder".to_string()
    } else {
        path.extension()
            .and_then(|e| e.to_str())
            .map(|e| e.to_ascii_lowercase())
            .unwrap_or_default()
    };

    // Для PNG-файлов умеренного размера сразу делаем миниатюру-превью
    let thumbnail = if ext == "png" && size_bytes > 0 && size_bytes < 12 * 1024 * 1024 {
        decode_png_to_rgba(path)
            .ok()
            .and_then(|(w, h, rgba)| make_thumbnail_data_url(&rgba, w, h))
    } else {
        None
    };

    let icon = if thumbnail.is_none() {
        extract_file_icon_data_url(trimmed)
    } else {
        None
    };

    let hash = fnv1a_hex(trimmed.to_lowercase().as_bytes());
    Some(ShelfItem {
        id: format!("shf_{}_{}", now_millis(), &hash[..6]),
        name,
        path: trimmed.to_string(),
        size_bytes,
        is_dir,
        ext,
        icon,
        thumbnail,
        added_at: now_secs(),
    })
}

/// Добавляет один или несколько файлов на Полку (вызывается из DragDrop или диалога выбора)
pub fn add_shelf_items_from_paths(
    app: &AppHandle,
    paths: Vec<String>,
) -> Result<Vec<ShelfItem>, String> {
    let Some(state) = app.try_state::<ShelfState>() else {
        return Ok(Vec::new());
    };

    let mut newly_added = Vec::new();
    let updated = {
        let mut guard = state
            .items
            .lock()
            .map_err(|_| "Failed to lock shelf state".to_string())?;

        for raw in paths {
            let trimmed = raw.trim().trim_matches('"').to_string();
            if trimmed.is_empty() {
                continue;
            }
            if guard
                .iter()
                .any(|existing| existing.path.eq_ignore_ascii_case(&trimmed))
            {
                continue;
            }
            if let Some(item) = build_shelf_item(&trimmed) {
                newly_added.push(item.clone());
                guard.insert(0, item);
            }
        }
        // Разумный лимит до 40 файлов на полке
        if guard.len() > 40 {
            guard.truncate(40);
        }
        let cloned = guard.clone();
        let _ = save_shelf(&cloned);
        cloned
    };

    if !newly_added.is_empty() {
        let _ = app.emit("island:shelf-updated", &updated);
    }
    Ok(newly_added)
}

#[cfg(windows)]
pub fn pick_multiple_files_dialog() -> Vec<String> {
    let mut results = Vec::new();
    unsafe {
        let hr = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        let inited = hr.is_ok();

        if let Ok(dialog) =
            CoCreateInstance::<_, IFileOpenDialog>(&FileOpenDialog, None, CLSCTX_INPROC_SERVER)
        {
            let _ = dialog.SetTitle(if crate::i18n::runtime_is_en() {
                w!("Select files for Shelf")
            } else {
                w!("Выберите файлы для Полки")
            });
            if let Ok(opts) = dialog.GetOptions() {
                let _ = dialog.SetOptions(
                    opts | FOS_ALLOWMULTISELECT | FOS_FILEMUSTEXIST | FOS_FORCEFILESYSTEM,
                );
            }
            if dialog.Show(None).is_ok() {
                if let Ok(arr) = dialog.GetResults() {
                    if let Ok(count) = arr.GetCount() {
                        for i in 0..count {
                            if let Ok(item) = arr.GetItemAt(i) {
                                if let Ok(pwstr) = item.GetDisplayName(SIGDN_FILESYSPATH) {
                                    if let Ok(s) = pwstr.to_string() {
                                        results.push(s);
                                    }
                                    CoTaskMemFree(Some(pwstr.0 as *const _));
                                }
                            }
                        }
                    }
                }
            }
        }

        if inited {
            CoUninitialize();
        }
    }
    results
}

#[tauri::command]
pub fn get_shelf_items(state: State<'_, ShelfState>) -> Vec<ShelfItem> {
    state
        .items
        .lock()
        .map(|g| g.clone())
        .unwrap_or_default()
}

#[tauri::command]
pub fn set_shelf_tab_active(state: State<'_, ShelfState>, active: bool) {
    state.active_tab_is_shelf.store(active, Ordering::Relaxed);
}

#[tauri::command]
pub async fn pick_and_add_shelf_files(app: AppHandle) -> Result<Vec<ShelfItem>, String> {
    #[cfg(windows)]
    let paths = tauri::async_runtime::spawn_blocking(pick_multiple_files_dialog)
        .await
        .map_err(|e| format!("Dialog task failed: {e}"))?;
    #[cfg(not(windows))]
    let paths: Vec<String> = Vec::new();

    if paths.is_empty() {
        return Ok(Vec::new());
    }
    add_shelf_items_from_paths(&app, paths)
}

#[tauri::command]
pub fn remove_shelf_item(
    app: AppHandle,
    state: State<'_, ShelfState>,
    id: String,
) -> Result<Vec<ShelfItem>, String> {
    let updated = {
        let mut guard = state
            .items
            .lock()
            .map_err(|_| "Failed to lock shelf state".to_string())?;
        guard.retain(|it| it.id != id);
        let cloned = guard.clone();
        save_shelf(&cloned)?;
        cloned
    };
    let _ = app.emit("island:shelf-updated", &updated);
    Ok(updated)
}

#[tauri::command]
pub fn clear_shelf_items(
    app: AppHandle,
    state: State<'_, ShelfState>,
) -> Result<Vec<ShelfItem>, String> {
    {
        let mut guard = state
            .items
            .lock()
            .map_err(|_| "Failed to lock shelf state".to_string())?;
        guard.clear();
        save_shelf(&guard)?;
    }
    let empty: Vec<ShelfItem> = Vec::new();
    let _ = app.emit("island:shelf-updated", &empty);
    Ok(empty)
}

/// Запускает нативное перетаскивание одного или нескольких файлов с Полки в другие окна Windows
#[tauri::command]
pub fn start_shelf_drag(paths: Vec<String>) -> Result<(), String> {
    drag_out::start_native_file_drag(paths)
}

/// Копирует файл с Полки в буфер обмена Windows (CF_HDROP)
#[tauri::command]
pub fn copy_shelf_file_to_clipboard(path: String) -> Result<(), String> {
    write_file_to_clipboard(Path::new(&path), true)
}

/// Показывает файл с Полки в Проводнике Windows
#[tauri::command]
pub fn reveal_shelf_file(app: AppHandle, path: String) -> Result<(), String> {
    let en = crate::i18n::app_is_en(&app);
    if !Path::new(&path).exists() {
        return Err(if en {
            "File not found on disk"
        } else {
            "Файл не найден на диске"
        }
        .to_string());
    }
    Command::new("explorer.exe")
        .arg(format!("/select,{path}"))
        .spawn()
        .map_err(|e| {
            if en {
                format!("Failed to open Explorer: {e}")
            } else {
                format!("Не удалось открыть Проводник: {e}")
            }
        })?;
    Ok(())
}
