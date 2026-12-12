pub mod brightness;
pub mod currency;
pub mod search;
pub mod timers;

use crate::core::tray::{open_settings_window_inner, toggle_island_visibility};
use crate::core::window::{remember_foreground_window, restore_previous_foreground};
use currency::{CurrencyRatesPayload, CurrencyRatesState};
use search::{search_apps_and_files, CommandSearchItem};
use std::path::Path;
use std::process::Command;
use tauri::{
    AppHandle, Emitter, Manager, PhysicalPosition, Position, State, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder,
};
use timers::{TimerEntry, TimerState};

#[cfg(windows)]
use windows::Win32::{
    Foundation::HWND,
    UI::WindowsAndMessaging::{
        GetWindowLongPtrW, IsWindowVisible, SetForegroundWindow, SetWindowLongPtrW, SetWindowPos,
        ShowWindow, GWL_EXSTYLE, HWND_TOPMOST, SWP_FRAMECHANGED, SWP_NOMOVE, SWP_NOSIZE,
        SWP_SHOWWINDOW, SW_HIDE, WS_EX_APPWINDOW, WS_EX_TOOLWINDOW,
    },
};

const PALETTE_LABEL: &str = "command-palette";
const PALETTE_WIDTH: f64 = 620.0;
const PALETTE_HEIGHT: f64 = 436.0;

fn position_palette_top_center(win: &WebviewWindow) {
    let monitor = win
        .primary_monitor()
        .ok()
        .flatten()
        .or_else(|| win.current_monitor().ok().flatten());
    let Some(mon) = monitor else {
        return;
    };
    let mon_pos = mon.position();
    let mon_size = mon.size();
    let Ok(win_size) = win.outer_size() else {
        return;
    };
    let x = mon_pos.x + ((mon_size.width as i32 - win_size.width as i32) / 2);
    let y = mon_pos.y + ((mon_size.height as i32) * 16 / 100).max(72);
    let _ = win.set_position(Position::Physical(PhysicalPosition::new(x, y)));
}

#[cfg(windows)]
fn apply_palette_styles(win: &WebviewWindow) {
    let Ok(raw_hwnd) = win.hwnd() else {
        return;
    };
    let hwnd = HWND(raw_hwnd.0 as *mut core::ffi::c_void);
    unsafe {
        let mut ex_style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
        ex_style |= WS_EX_TOOLWINDOW.0 as isize;
        ex_style &= !(WS_EX_APPWINDOW.0 as isize);
        SetWindowLongPtrW(hwnd, GWL_EXSTYLE, ex_style);
        let _ = SetWindowPos(
            hwnd,
            HWND_TOPMOST,
            0,
            0,
            0,
            0,
            SWP_NOMOVE | SWP_NOSIZE | SWP_FRAMECHANGED,
        );
    }
}

/// Переключает видимость командной строки по Alt+Space (ленивое создание окна при первом вызове)
pub async fn toggle_command_palette_inner(app: AppHandle) -> Result<(), String> {
    if let Some(existing) = app.get_webview_window(PALETTE_LABEL) {
        #[cfg(windows)]
        let is_vis = existing
            .hwnd()
            .ok()
            .map(|h| unsafe { IsWindowVisible(HWND(h.0 as *mut core::ffi::c_void)).as_bool() })
            .unwrap_or(false);
        #[cfg(not(windows))]
        let is_vis = existing.is_visible().unwrap_or(false);

        if is_vis {
            hide_palette_window(&app);
            return Ok(());
        }

        if let Some(island) = app.get_webview_window("island") {
            remember_foreground_window(&app, &island);
        }

        let app_clone = app.clone();
        let _ = app.run_on_main_thread(move || {
            if let Some(win) = app_clone.get_webview_window(PALETTE_LABEL) {
                position_palette_top_center(&win);
                #[cfg(windows)]
                if let Ok(raw_hwnd) = win.hwnd() {
                    let hwnd = HWND(raw_hwnd.0 as *mut core::ffi::c_void);
                    unsafe {
                        let _ = SetWindowPos(
                            hwnd,
                            HWND_TOPMOST,
                            0,
                            0,
                            0,
                            0,
                            SWP_NOMOVE | SWP_NOSIZE | SWP_SHOWWINDOW,
                        );
                        let _ = SetForegroundWindow(hwnd);
                    }
                }
                let _ = win.set_focus();
                let _ = win.emit("command:opened", ());
            }
        });
        return Ok(());
    }

    if let Some(island) = app.get_webview_window("island") {
        remember_foreground_window(&app, &island);
    }

    let en = crate::i18n::app_is_en(&app);
    let win = WebviewWindowBuilder::new(
        &app,
        PALETTE_LABEL,
        WebviewUrl::App("index.html?mode=command".into()),
    )
    .title(if en {
        "Command Palette — Win Island"
    } else {
        "Командная строка — Win Island"
    })
    .inner_size(PALETTE_WIDTH, PALETTE_HEIGHT)
    .resizable(false)
    .decorations(false)
    .transparent(true)
    .shadow(false)
    .skip_taskbar(true)
    .always_on_top(true)
    .focused(true)
    .visible(true)
    .build()
    .map_err(|e| {
        if en {
            format!("Failed to open Command Palette: {e}")
        } else {
            format!("Не удалось открыть командную строку: {e}")
        }
    })?;

    let app_clone = app.clone();
    let _ = app.run_on_main_thread(move || {
        if let Some(w) = app_clone.get_webview_window(PALETTE_LABEL) {
            position_palette_top_center(&w);
            #[cfg(windows)]
            apply_palette_styles(&w);
            let _ = w.set_focus();
            let _ = w.emit("command:opened", ());
        }
    });
    let _ = win;
    Ok(())
}

/// Прячет окно командной строки без уничтожения WebView2 (следующий Alt+Space откроется мгновенно)
pub fn hide_palette_window(app: &AppHandle) {
    let app_clone = app.clone();
    let _ = app.run_on_main_thread(move || {
        if let Some(win) = app_clone.get_webview_window(PALETTE_LABEL) {
            #[cfg(windows)]
            if let Ok(raw_hwnd) = win.hwnd() {
                unsafe {
                    let _ = ShowWindow(HWND(raw_hwnd.0 as *mut core::ffi::c_void), SW_HIDE);
                }
            }
            #[cfg(not(windows))]
            let _ = win.hide();
        }
        if let Some(island) = app_clone.get_webview_window("island") {
            restore_previous_foreground(&app_clone, &island);
        }
    });
}

#[tauri::command]
pub async fn open_command_palette(app: AppHandle) -> Result<(), String> {
    toggle_command_palette_inner(app).await
}

#[tauri::command]
pub async fn hide_command_palette(app: AppHandle) -> Result<(), String> {
    hide_palette_window(&app);
    Ok(())
}

#[tauri::command]
pub async fn search_command_items(
    app: AppHandle,
    query: String,
) -> Result<Vec<CommandSearchItem>, String> {
    tauri::async_runtime::spawn_blocking(move || search_apps_and_files(&app, &query))
        .await
        .map_err(|e| format!("Search join error: {e}"))
}

#[tauri::command]
pub async fn launch_command_path(
    app: AppHandle,
    path: String,
    reveal_in_folder: Option<bool>,
) -> Result<(), String> {
    hide_palette_window(&app);

    let en = crate::i18n::app_is_en(&app);
    if reveal_in_folder.unwrap_or(false) && Path::new(&path).exists() {
        let _ = Command::new("explorer.exe")
            .arg(format!("/select,{path}"))
            .spawn()
            .map_err(|e| {
                if en {
                    format!("Failed to open Explorer: {e}")
                } else {
                    format!("Не удалось открыть Проводник: {e}")
                }
            })?;
        return Ok(());
    }

    crate::modules::screenshot::open_external_target(path).await
}

#[tauri::command]
pub async fn get_currency_rates(
    state: State<'_, CurrencyRatesState>,
) -> Result<CurrencyRatesPayload, String> {
    state.get_rates().await
}

#[tauri::command]
pub fn get_active_timers(state: State<'_, TimerState>) -> Vec<TimerEntry> {
    state.snapshot()
}

#[tauri::command]
pub fn add_timer(
    app: AppHandle,
    state: State<'_, TimerState>,
    label: String,
    duration_sec: u64,
    is_reminder: bool,
) -> Result<TimerEntry, String> {
    state.add_timer(&app, label, duration_sec, is_reminder)
}

#[tauri::command]
pub fn cancel_timer(
    app: AppHandle,
    state: State<'_, TimerState>,
    id: String,
) -> Vec<TimerEntry> {
    state.cancel_timer(&app, &id)
}

#[tauri::command]
pub async fn get_brightness() -> Option<u32> {
    tauri::async_runtime::spawn_blocking(brightness::get_screen_brightness)
        .await
        .ok()
        .flatten()
}

#[tauri::command]
pub async fn set_brightness(percent: u32) -> Result<u32, String> {
    tauri::async_runtime::spawn_blocking(move || brightness::set_screen_brightness(percent))
        .await
        .map_err(|e| format!("Brightness task error: {e}"))?
}

/// Выполняет быструю системную команду острова, выбранную в командной строке
#[tauri::command]
pub async fn run_command_island_action(app: AppHandle, action: String) -> Result<(), String> {
    hide_palette_window(&app);
    match action.as_str() {
        "region" | "ocr" | "qr" | "picker" | "record" => {
            crate::modules::screenshot::open_overlay_async(app, action).await
        }
        "settings" => open_settings_window_inner(app).await,
        "toggle_island" => {
            toggle_island_visibility(&app);
            Ok(())
        }
        _ => Ok(()),
    }
}
