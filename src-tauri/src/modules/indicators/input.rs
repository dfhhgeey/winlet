use serde::Serialize;

#[cfg(windows)]
use windows::Win32::{
    Foundation::HWND,
    UI::{
        Input::KeyboardAndMouse::{GetKeyState, GetKeyboardLayout, VK_CAPITAL},
        WindowsAndMessaging::{GetForegroundWindow, GetWindowThreadProcessId},
    },
};

/// Индикатор текущей раскладки клавиатуры и состояния Caps Lock
#[derive(Debug, Clone, Serialize, Default, PartialEq, Eq)]
pub struct KeyboardIndicator {
    pub layout: String,
    pub caps_lock: bool,
}

#[cfg(windows)]
fn primary_lang_code(primary_id: u16) -> &'static str {
    match primary_id {
        0x01 => "AR",
        0x02 => "BG",
        0x04 => "ZH",
        0x05 => "CS",
        0x06 => "DA",
        0x07 => "DE",
        0x08 => "EL",
        0x09 => "EN",
        0x0A => "ES",
        0x0B => "FI",
        0x0C => "FR",
        0x0D => "HE",
        0x0E => "HU",
        0x10 => "IT",
        0x11 => "JA",
        0x12 => "KO",
        0x13 => "NL",
        0x14 => "NO",
        0x15 => "PL",
        0x16 => "PT",
        0x18 => "RO",
        0x19 => "RU",
        0x1A => "SR",
        0x1B => "SK",
        0x1D => "SV",
        0x1E => "TH",
        0x1F => "TR",
        0x22 => "UK",
        0x23 => "BE",
        0x24 => "SL",
        0x25 => "ET",
        0x26 => "LV",
        0x27 => "LT",
        0x29 => "FA",
        0x2A => "VI",
        0x2B => "HY",
        0x2C => "AZ",
        0x37 => "KA",
        0x39 => "HI",
        0x3F => "KK",
        0x43 => "UZ",
        _ => "EN",
    }
}

/// Читает текущую раскладку активного окна пользователя и состояние Caps Lock.
/// Если активно окно самого Win Island, сохраняет предыдущую раскладку, чтобы не мигало.
pub fn read_keyboard_state(prev_layout: &str, own_pid: u32) -> KeyboardIndicator {
    #[cfg(windows)]
    {
        let caps_lock = unsafe { (GetKeyState(VK_CAPITAL.0 as i32) & 0x0001) != 0 };

        let mut layout = if prev_layout.is_empty() {
            "EN".to_string()
        } else {
            prev_layout.to_string()
        };

        unsafe {
            let fg: HWND = GetForegroundWindow();
            if !fg.0.is_null() {
                let mut fg_pid = 0u32;
                let tid = GetWindowThreadProcessId(fg, Some(&mut fg_pid));
                if tid != 0 && fg_pid != own_pid {
                    let hkl = GetKeyboardLayout(tid);
                    let lang_id = (hkl.0 as usize & 0xFFFF) as u16;
                    if lang_id != 0 {
                        let primary = lang_id & 0x03FF;
                        layout = primary_lang_code(primary).to_string();
                    }
                }
            }
        }

        KeyboardIndicator { layout, caps_lock }
    }

    #[cfg(not(windows))]
    {
        let _ = own_pid;
        KeyboardIndicator {
            layout: if prev_layout.is_empty() {
                "EN".to_string()
            } else {
                prev_layout.to_string()
            },
            caps_lock: false,
        }
    }
}
