pub mod layout_fix;

use crate::core::window::restore_previous_foreground;
use crate::modules::voice::layout_fix::{fix_active_window_layout, LayoutFixedEvent};
use std::thread;
use std::time::Duration;
use tauri::{AppHandle, Manager};

#[cfg(windows)]
use windows::Win32::UI::Input::KeyboardAndMouse::{
    SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_EXTENDEDKEY, KEYEVENTF_KEYUP,
    VIRTUAL_KEY, VK_CONTROL, VK_LSHIFT, VK_LWIN, VK_MENU, VK_RCONTROL, VK_RMENU, VK_RSHIFT,
    VK_SHIFT,
};

#[cfg(windows)]
fn kb(vk: VIRTUAL_KEY, up: bool, extended: bool) -> INPUT {
    let mut flags = windows::Win32::UI::Input::KeyboardAndMouse::KEYBD_EVENT_FLAGS(0);
    if up {
        flags |= KEYEVENTF_KEYUP;
    }
    if extended {
        flags |= KEYEVENTF_EXTENDEDKEY;
    }
    INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 {
            ki: KEYBDINPUT {
                wVk: vk,
                wScan: 0,
                dwFlags: flags,
                time: 0,
                dwExtraInfo: 0,
            },
        },
    }
}

/// Запускает нативный нейросетевой голосовой ввод Windows 11 (Win+H)
/// в предыдущем активном окне пользователя или в текущем фокусированном поле острова
pub fn trigger_windows_voice_typing(app: &AppHandle, restore_prev_window: bool) {
    #[cfg(windows)]
    {
        if restore_prev_window {
            if let Some(win) = app.get_webview_window("island") {
                restore_previous_foreground(app, &win);
            }
            thread::sleep(Duration::from_millis(100));
        } else {
            thread::sleep(Duration::from_millis(60));
        }

        // Отпускаем модификаторы глобального хоткея, затем отправляем Win+H
        let release = [
            kb(VK_CONTROL, true, false),
            kb(VK_RCONTROL, true, true),
            kb(VK_SHIFT, true, false),
            kb(VK_LSHIFT, true, false),
            kb(VK_RSHIFT, true, true),
            kb(VK_MENU, true, false),
            kb(VK_RMENU, true, true),
        ];
        unsafe {
            SendInput(&release, std::mem::size_of::<INPUT>() as i32);
        }
        thread::sleep(Duration::from_millis(40));

        let win_h = [
            kb(VK_LWIN, false, false),
            kb(VIRTUAL_KEY(0x48), false, false), // 'H'
            kb(VIRTUAL_KEY(0x48), true, false),
            kb(VK_LWIN, true, false),
        ];
        unsafe {
            SendInput(&win_h, std::mem::size_of::<INPUT>() as i32);
        }
    }

    #[cfg(not(windows))]
    {
        let _ = (app, restore_prev_window);
    }
}

/// Tauri-команда: включить голосовой ввод Windows (Win+H) в активном окне или редакторе «Текст»
#[tauri::command]
pub async fn start_voice_typing(app: AppHandle, restore_prev_window: bool) -> Result<(), String> {
    let en = crate::i18n::app_is_en(&app);
    tauri::async_runtime::spawn_blocking(move || {
        trigger_windows_voice_typing(&app, restore_prev_window);
    })
    .await
    .map_err(|e| {
        if en {
            format!("Failed to start voice typing: {e}")
        } else {
            format!("Ошибка запуска голосового ввода: {e}")
        }
    })
}

/// Tauri-команда: исправить раскладку выделенного текста или последнего слова в предыдущем окне
#[tauri::command]
pub async fn fix_selection_layout(
    app: AppHandle,
    restore_prev_window: bool,
) -> Result<LayoutFixedEvent, String> {
    let en = crate::i18n::app_is_en(&app);
    tauri::async_runtime::spawn_blocking(move || {
        if restore_prev_window {
            if let Some(win) = app.get_webview_window("island") {
                restore_previous_foreground(&app, &win);
            }
            thread::sleep(Duration::from_millis(80));
        }
        fix_active_window_layout(&app)
    })
    .await
    .map_err(|e| {
        if en {
            format!("Layout fix error: {e}")
        } else {
            format!("Ошибка исправления раскладки: {e}")
        }
    })?
}
