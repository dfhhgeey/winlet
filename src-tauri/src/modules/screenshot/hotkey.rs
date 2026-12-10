use crate::settings::AppConfig;
use std::sync::atomic::{AtomicIsize, Ordering};
use std::sync::Mutex;
use std::thread;
use tauri::{AppHandle, Manager};

#[cfg(windows)]
use windows::{
    core::w,
    Win32::{
        Foundation::{HWND, LPARAM, LRESULT, WPARAM},
        System::LibraryLoader::GetModuleHandleW,
        UI::{
            Input::KeyboardAndMouse::{
                RegisterHotKey, UnregisterHotKey, HOT_KEY_MODIFIERS, MOD_ALT, MOD_CONTROL,
                MOD_NOREPEAT, MOD_SHIFT, MOD_WIN,
            },
            WindowsAndMessaging::{
                CreateWindowExW, DefWindowProcW, DispatchMessageW, GetMessageW, PostMessageW,
                RegisterClassW, TranslateMessage, HWND_MESSAGE, MSG, WINDOW_EX_STYLE,
                WINDOW_STYLE, WM_HOTKEY, WNDCLASSW,
            },
        },
    },
};

const HOTKEY_ID_REGION: i32 = 1;
const HOTKEY_ID_TOGGLE_ISLAND: i32 = 2;
const HOTKEY_ID_COMMAND: i32 = 3;
const HOTKEY_ID_LAYOUT_FIX: i32 = 4;
const HOTKEY_ID_VOICE: i32 = 5;
const WM_RELOAD_HOTKEY: u32 = 0x8001; // WM_APP + 1

static HOTKEY_APP: Mutex<Option<AppHandle>> = Mutex::new(None);
static TARGET_REGION_HOTKEY: Mutex<String> = Mutex::new(String::new());
static TARGET_TOGGLE_HOTKEY: Mutex<String> = Mutex::new(String::new());
static TARGET_COMMAND_HOTKEY: Mutex<String> = Mutex::new(String::new());
static TARGET_LAYOUT_FIX_HOTKEY: Mutex<String> = Mutex::new(String::new());
static TARGET_VOICE_HOTKEY: Mutex<String> = Mutex::new(String::new());
static HOTKEY_HWND: AtomicIsize = AtomicIsize::new(0);

/// Проверяет, можно ли распарсить строковое описание хоткея (например, "Ctrl+Shift+S")
pub fn is_valid_hotkey(hotkey: &str) -> bool {
    parse_hotkey(hotkey).is_some()
}

/// Разбирает строку вида "Ctrl+Shift+S" на (модификаторы Win32, код клавиши VK)
pub fn parse_hotkey(raw: &str) -> Option<(u32, u32)> {
    let mut mods: u32 = MOD_NOREPEAT.0;
    let mut has_mod = false;
    let mut vk: Option<u32> = None;

    for part in raw.split('+').map(str::trim).filter(|p| !p.is_empty()) {
        let upper = part.to_uppercase();
        match upper.as_str() {
            "CTRL" | "CONTROL" => {
                mods |= MOD_CONTROL.0;
                has_mod = true;
            }
            "SHIFT" => {
                mods |= MOD_SHIFT.0;
                has_mod = true;
            }
            "ALT" => {
                mods |= MOD_ALT.0;
                has_mod = true;
            }
            "WIN" | "META" | "SUPER" => {
                mods |= MOD_WIN.0;
                has_mod = true;
            }
            "SPACE" => vk = Some(0x20),
            "PAUSE" => vk = Some(0x13),
            "PRINTSCREEN" | "PRTSC" | "SNAPSHOT" => vk = Some(0x2C),
            _ if upper.len() == 1 => {
                let ch = upper.chars().next()?;
                if ch.is_ascii_uppercase() || ch.is_ascii_digit() {
                    vk = Some(ch as u32);
                } else {
                    return None;
                }
            }
            _ if upper.starts_with('F') => {
                let num: u32 = upper[1..].parse().ok()?;
                if (1..=12).contains(&num) {
                    vk = Some(0x70 + (num - 1));
                } else {
                    return None;
                }
            }
            _ => return None,
        }
    }

    let key = vk?;
    // Обычные буквы/цифры требуем с модификатором, PrintScreen/Pause/F-клавиши можно и так
    if !has_mod && !(0x70..=0x7B).contains(&key) && key != 0x2C && key != 0x13 {
        return None;
    }

    Some((mods, key))
}

/// Запускает фоновый поток глобальных хоткеев (блокирующий GetMessageW, ~0% CPU)
pub fn start_hotkey_listener(app: AppHandle) {
    let (initial_region, initial_toggle, initial_command, initial_layout, initial_voice) = app
        .try_state::<Mutex<AppConfig>>()
        .and_then(|s| {
            s.lock().ok().map(|c| {
                (
                    c.screenshot.region_hotkey.clone(),
                    c.toggle_island_hotkey.clone(),
                    c.command_hotkey.clone(),
                    c.layout_fix_hotkey.clone(),
                    c.voice_hotkey.clone(),
                )
            })
        })
        .unwrap_or_else(|| {
            (
                "Ctrl+Shift+S".to_string(),
                "Ctrl+Shift+I".to_string(),
                "Alt+Space".to_string(),
                "Ctrl+Shift+L".to_string(),
                "Ctrl+Shift+M".to_string(),
            )
        });

    if let Ok(mut guard) = HOTKEY_APP.lock() {
        *guard = Some(app);
    }
    if let Ok(mut guard) = TARGET_REGION_HOTKEY.lock() {
        *guard = initial_region;
    }
    if let Ok(mut guard) = TARGET_TOGGLE_HOTKEY.lock() {
        *guard = initial_toggle;
    }
    if let Ok(mut guard) = TARGET_COMMAND_HOTKEY.lock() {
        *guard = initial_command;
    }
    if let Ok(mut guard) = TARGET_LAYOUT_FIX_HOTKEY.lock() {
        *guard = initial_layout;
    }
    if let Ok(mut guard) = TARGET_VOICE_HOTKEY.lock() {
        *guard = initial_voice;
    }

    #[cfg(windows)]
    thread::spawn(|| unsafe {
        let hmodule = GetModuleHandleW(None).unwrap_or_default();
        let class_name = w!("WinIslandHotkeyClass");
        let wc = WNDCLASSW {
            lpfnWndProc: Some(hotkey_wnd_proc),
            hInstance: hmodule.into(),
            lpszClassName: class_name,
            ..Default::default()
        };
        RegisterClassW(&wc);

        let Ok(hwnd) = CreateWindowExW(
            WINDOW_EX_STYLE(0),
            class_name,
            w!("WinIslandHotkeyListener"),
            WINDOW_STYLE(0),
            0,
            0,
            0,
            0,
            HWND_MESSAGE,
            None,
            hmodule,
            None,
        ) else {
            eprintln!("Failed to create hotkey message window");
            return;
        };

        HOTKEY_HWND.store(hwnd.0 as isize, Ordering::Relaxed);
        apply_registered_hotkey(hwnd);

        let mut msg = MSG::default();
        while GetMessageW(&mut msg, None, 0, 0).as_bool() {
            let _ = TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }
    });
}

/// Перерегистрирует глобальный хоткей скриншота области
pub fn reload_hotkey(_app: &AppHandle, hotkey: &str) {
    if let Ok(mut guard) = TARGET_REGION_HOTKEY.lock() {
        *guard = hotkey.to_string();
    }
    post_reload();
}

/// Перерегистрирует все глобальные хоткеи (область + остров + командная строка + раскладка + голос)
pub fn reload_all_hotkeys(
    _app: &AppHandle,
    region_hotkey: &str,
    toggle_hotkey: &str,
    command_hotkey: &str,
    layout_fix_hotkey: &str,
    voice_hotkey: &str,
) {
    if let Ok(mut guard) = TARGET_REGION_HOTKEY.lock() {
        *guard = region_hotkey.to_string();
    }
    if let Ok(mut guard) = TARGET_TOGGLE_HOTKEY.lock() {
        *guard = toggle_hotkey.to_string();
    }
    if let Ok(mut guard) = TARGET_COMMAND_HOTKEY.lock() {
        *guard = command_hotkey.to_string();
    }
    if let Ok(mut guard) = TARGET_LAYOUT_FIX_HOTKEY.lock() {
        *guard = layout_fix_hotkey.to_string();
    }
    if let Ok(mut guard) = TARGET_VOICE_HOTKEY.lock() {
        *guard = voice_hotkey.to_string();
    }
    post_reload();
}

fn post_reload() {
    #[cfg(windows)]
    {
        let raw = HOTKEY_HWND.load(Ordering::Relaxed);
        if raw != 0 {
            let hwnd = HWND(raw as *mut core::ffi::c_void);
            unsafe {
                let _ = PostMessageW(hwnd, WM_RELOAD_HOTKEY, WPARAM(0), LPARAM(0));
            }
        }
    }
}

#[cfg(windows)]
unsafe fn apply_registered_hotkey(hwnd: HWND) {
    let _ = UnregisterHotKey(hwnd, HOTKEY_ID_REGION);
    let _ = UnregisterHotKey(hwnd, HOTKEY_ID_TOGGLE_ISLAND);
    let _ = UnregisterHotKey(hwnd, HOTKEY_ID_COMMAND);
    let _ = UnregisterHotKey(hwnd, HOTKEY_ID_LAYOUT_FIX);
    let _ = UnregisterHotKey(hwnd, HOTKEY_ID_VOICE);

    let pairs: [(i32, String); 5] = [
        (
            HOTKEY_ID_REGION,
            TARGET_REGION_HOTKEY
                .lock()
                .map(|g| g.clone())
                .unwrap_or_else(|_| "Ctrl+Shift+S".to_string()),
        ),
        (
            HOTKEY_ID_TOGGLE_ISLAND,
            TARGET_TOGGLE_HOTKEY
                .lock()
                .map(|g| g.clone())
                .unwrap_or_else(|_| "Ctrl+Shift+I".to_string()),
        ),
        (
            HOTKEY_ID_COMMAND,
            TARGET_COMMAND_HOTKEY
                .lock()
                .map(|g| g.clone())
                .unwrap_or_else(|_| "Alt+Space".to_string()),
        ),
        (
            HOTKEY_ID_LAYOUT_FIX,
            TARGET_LAYOUT_FIX_HOTKEY
                .lock()
                .map(|g| g.clone())
                .unwrap_or_else(|_| "Ctrl+Shift+L".to_string()),
        ),
        (
            HOTKEY_ID_VOICE,
            TARGET_VOICE_HOTKEY
                .lock()
                .map(|g| g.clone())
                .unwrap_or_else(|_| "Ctrl+Shift+M".to_string()),
        ),
    ];

    let mut used: Vec<String> = Vec::new();
    for (id, hk) in pairs {
        let lower = hk.to_lowercase();
        if lower.is_empty() || used.contains(&lower) {
            continue;
        }
        if let Some((mods, vk)) = parse_hotkey(&hk) {
            if let Err(err) = RegisterHotKey(hwnd, id, HOT_KEY_MODIFIERS(mods), vk) {
                eprintln!("Failed to register hotkey '{hk}': {err}");
            } else {
                used.push(lower);
            }
        }
    }
}

#[cfg(windows)]
unsafe extern "system" fn hotkey_wnd_proc(
    hwnd: HWND,
    msg: u32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    if msg == WM_RELOAD_HOTKEY {
        apply_registered_hotkey(hwnd);
        return LRESULT(0);
    }

    if msg == WM_HOTKEY {
        let id = wparam.0 as i32;
        if id == HOTKEY_ID_REGION {
            if let Some(app) = HOTKEY_APP.lock().ok().and_then(|g| g.clone()) {
                tauri::async_runtime::spawn(async move {
                    let _ = crate::modules::screenshot::open_overlay_async(app, "region".to_string()).await;
                });
            }
            return LRESULT(0);
        }
        if id == HOTKEY_ID_TOGGLE_ISLAND {
            if let Some(app) = HOTKEY_APP.lock().ok().and_then(|g| g.clone()) {
                crate::core::tray::toggle_island_visibility(&app);
            }
            return LRESULT(0);
        }
        if id == HOTKEY_ID_COMMAND {
            if let Some(app) = HOTKEY_APP.lock().ok().and_then(|g| g.clone()) {
                tauri::async_runtime::spawn(async move {
                    let _ = crate::modules::command::toggle_command_palette_inner(app).await;
                });
            }
            return LRESULT(0);
        }
        if id == HOTKEY_ID_LAYOUT_FIX {
            if let Some(app) = HOTKEY_APP.lock().ok().and_then(|g| g.clone()) {
                tauri::async_runtime::spawn_blocking(move || {
                    let _ = crate::modules::voice::layout_fix::fix_active_window_layout(&app);
                });
            }
            return LRESULT(0);
        }
        if id == HOTKEY_ID_VOICE {
            if let Some(app) = HOTKEY_APP.lock().ok().and_then(|g| g.clone()) {
                tauri::async_runtime::spawn_blocking(move || {
                    crate::modules::voice::trigger_windows_voice_typing(&app, false);
                });
            }
            return LRESULT(0);
        }
    }

    DefWindowProcW(hwnd, msg, wparam, lparam)
}
