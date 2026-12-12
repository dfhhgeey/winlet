use crate::modules::clipboard::win32::{
    read_clipboard_text_now, suppress_capture_for, write_text_to_clipboard,
};
use serde::Serialize;
use std::thread;
use std::time::Duration;
use tauri::{AppHandle, Emitter};

#[cfg(windows)]
use windows::Win32::UI::{
    Input::KeyboardAndMouse::{
        SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_EXTENDEDKEY,
        KEYEVENTF_KEYUP, VIRTUAL_KEY, VK_C, VK_CONTROL, VK_LEFT, VK_LSHIFT, VK_MENU, VK_RCONTROL,
        VK_RMENU, VK_RSHIFT, VK_SHIFT, VK_V,
    },
    WindowsAndMessaging::{GetForegroundWindow, PostMessageW, WM_INPUTLANGCHANGEREQUEST},
};

#[derive(Debug, Clone, Serialize)]
pub struct LayoutFixedEvent {
    pub original: String,
    pub converted: String,
}

const EN_LAYOUT: &str = r#"`qwertyuiop[]asdfghjkl;'zxcvbnm,./~QWERTYUIOP{}ASDFGHJKL:"ZXCVBNM<>?@#$^&"#;
const RU_LAYOUT: &str = r#"ёйцукенгшщзхъфывапролджэячсмитьбю.ЁЙЦУКЕНГШЩЗХЪФЫВАПРОЛДЖЭЯЧСМИТЬБЮ,"№;:?"#;

/// Автоматически определяет преобладающую раскладку и переводит текст QWERTY ↔ ЙЦУКЕН
pub fn convert_layout_ru_en(input: &str) -> String {
    let mut cyr_count = 0usize;
    let mut lat_count = 0usize;
    for ch in input.chars() {
        if ('а'..='я').contains(&ch) || ('А'..='Я').contains(&ch) || ch == 'ё' || ch == 'Ё' {
            cyr_count += 1;
        } else if ch.is_ascii_alphabetic() {
            lat_count += 1;
        }
    }

    let en_chars: Vec<char> = EN_LAYOUT.chars().collect();
    let ru_chars: Vec<char> = RU_LAYOUT.chars().collect();
    let ru_to_en = cyr_count > lat_count;

    input
        .chars()
        .map(|ch| {
            if ru_to_en {
                ru_chars
                    .iter()
                    .position(|&c| c == ch)
                    .and_then(|i| en_chars.get(i).copied())
                    .unwrap_or(ch)
            } else {
                en_chars
                    .iter()
                    .position(|&c| c == ch)
                    .and_then(|i| ru_chars.get(i).copied())
                    .unwrap_or(ch)
            }
        })
        .collect()
}

#[cfg(windows)]
fn kb_input(vk: VIRTUAL_KEY, up: bool, extended: bool) -> INPUT {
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

#[cfg(windows)]
fn release_modifiers() {
    let inputs = [
        kb_input(VK_CONTROL, true, false),
        kb_input(VK_RCONTROL, true, true),
        kb_input(VK_SHIFT, true, false),
        kb_input(VK_LSHIFT, true, false),
        kb_input(VK_RSHIFT, true, true),
        kb_input(VK_MENU, true, false),
        kb_input(VK_RMENU, true, true),
    ];
    unsafe {
        SendInput(&inputs, std::mem::size_of::<INPUT>() as i32);
    }
}

#[cfg(windows)]
fn send_ctrl_key(vk: VIRTUAL_KEY) {
    let inputs = [
        kb_input(VK_CONTROL, false, false),
        kb_input(vk, false, false),
        kb_input(vk, true, false),
        kb_input(VK_CONTROL, true, false),
    ];
    unsafe {
        SendInput(&inputs, std::mem::size_of::<INPUT>() as i32);
    }
}

#[cfg(windows)]
fn send_select_prev_word() {
    let inputs = [
        kb_input(VK_CONTROL, false, false),
        kb_input(VK_SHIFT, false, false),
        kb_input(VK_LEFT, false, true),
        kb_input(VK_LEFT, true, true),
        kb_input(VK_SHIFT, true, false),
        kb_input(VK_CONTROL, true, false),
    ];
    unsafe {
        SendInput(&inputs, std::mem::size_of::<INPUT>() as i32);
    }
}

/// Исправляет раскладку выделенного текста (или последнего набранного слова)
/// в текущем активном окне Windows и переключает язык ввода окна.
pub fn fix_active_window_layout(app: &AppHandle) -> Result<LayoutFixedEvent, String> {
    #[cfg(windows)]
    {
        // Даём модификаторам хоткея отпуститься и принудительно снимаем залипание
        thread::sleep(Duration::from_millis(90));
        release_modifiers();
        thread::sleep(Duration::from_millis(30));

        // Подавляем запись временных операций в историю буфера острова
        suppress_capture_for(1400);

        let backup_clip = read_clipboard_text_now().ok().flatten();
        let sentinel = "__WIN_ISLAND_LAYOUT_SENTINEL__";
        let _ = write_text_to_clipboard(sentinel);
        thread::sleep(Duration::from_millis(25));

        // 1. Пробуем скопировать уже выделенный пользователем текст
        send_ctrl_key(VK_C);
        thread::sleep(Duration::from_millis(90));
        let mut copied = read_clipboard_text_now().ok().flatten().unwrap_or_default();

        // 2. Если ничего не было выделено — выделяем последнее слово (Ctrl+Shift+Left) и копируем его
        if copied.is_empty() || copied == sentinel {
            send_select_prev_word();
            thread::sleep(Duration::from_millis(45));
            send_ctrl_key(VK_C);
            thread::sleep(Duration::from_millis(90));
            copied = read_clipboard_text_now().ok().flatten().unwrap_or_default();
        }

        if copied.is_empty() || copied == sentinel {
            if let Some(prev) = backup_clip {
                let _ = write_text_to_clipboard(&prev);
            }
            return Err(crate::i18n::tr_app(
                app,
                "Не найден выделенный текст или слово для исправления раскладки",
                "No selected text or word found to fix layout",
            )
            .to_string());
        }

        let converted = convert_layout_ru_en(&copied);
        if converted == copied {
            if let Some(prev) = backup_clip {
                let _ = write_text_to_clipboard(&prev);
            }
            return Err(crate::i18n::tr_app(
                app,
                "Текст не требует исправления раскладки",
                "Text does not need keyboard layout fixing",
            )
            .to_string());
        }

        write_text_to_clipboard(&converted)?;
        thread::sleep(Duration::from_millis(30));
        send_ctrl_key(VK_V);
        thread::sleep(Duration::from_millis(80));

        // Переключаем раскладку активного окна (INPUTLANGCHANGE_FORWARD = 0x0002)
        unsafe {
            let fg = GetForegroundWindow();
            if !fg.0.is_null() {
                let _ = PostMessageW(
                    fg,
                    WM_INPUTLANGCHANGEREQUEST,
                    windows::Win32::Foundation::WPARAM(0x0002),
                    windows::Win32::Foundation::LPARAM(0),
                );
            }
        }

        // Возвращаем прежний буфер обмена пользователя
        if let Some(prev) = backup_clip {
            thread::sleep(Duration::from_millis(120));
            suppress_capture_for(400);
            let _ = write_text_to_clipboard(&prev);
        }

        let payload = LayoutFixedEvent {
            original: copied,
            converted,
        };
        let _ = app.emit("island:layout-fixed", &payload);
        Ok(payload)
    }

    #[cfg(not(windows))]
    {
        let _ = app;
        Err(crate::i18n::pick("Доступно только в Windows", "Available on Windows only").to_string())
    }
}
