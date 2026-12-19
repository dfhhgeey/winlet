use serde::Serialize;
use std::sync::atomic::{AtomicBool, AtomicU8, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager, State};

#[cfg(windows)]
use windows::Win32::{
    Foundation::{HWND, POINT, RECT},
    Graphics::Gdi::{GetMonitorInfoW, MonitorFromWindow, MONITORINFO, MONITOR_DEFAULTTONEAREST},
    UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON, VK_RBUTTON},
    UI::WindowsAndMessaging::{
        GetClassNameW, GetCursorPos, GetForegroundWindow, GetWindowRect, GetWindowThreadProcessId,
        IsWindowVisible, IsZoomed,
    },
};

/// Прямоугольник активной области острова в логических координатах окна (CSS px)
#[derive(Debug, Clone, Copy)]
pub struct HitRegion {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    pub expanded: bool,
}

impl Default for HitRegion {
    fn default() -> Self {
        // Стартовые габариты пилюли Idle по центру окна шириной 720px
        Self {
            x: 245.0,
            y: 10.0,
            width: 230.0,
            height: 38.0,
            expanded: false,
        }
    }
}

/// Состояние активной зоны острова для hit-test и трекинга взгляда жильца
pub struct HitRegionState {
    pub region: Arc<Mutex<HitRegion>>,
    /// Включено ли слежение глаз жильца за курсором (false, если выбран скин "none")
    pub gaze_enabled: Arc<AtomicBool>,
    /// Флаг активного перетаскивания окна в плавающем режиме
    pub dragging: Arc<AtomicBool>,
    /// Последние известные логические габариты пилюли в свёрнутом состоянии
    pub last_idle_size: Arc<Mutex<(f64, f64)>>,
    /// Режим автоскрытия: 0 = always, 1 = hide_maximized, 2 = desktop_only
    pub visibility_mode: Arc<AtomicU8>,
}

impl Default for HitRegionState {
    fn default() -> Self {
        Self {
            region: Arc::new(Mutex::new(HitRegion::default())),
            gaze_enabled: Arc::new(AtomicBool::new(true)),
            dragging: Arc::new(AtomicBool::new(false)),
            last_idle_size: Arc::new(Mutex::new((226.0, 36.0))),
            visibility_mode: Arc::new(AtomicU8::new(0)),
        }
    }
}

pub fn parse_visibility_mode(raw: &str) -> u8 {
    match raw {
        "hide_maximized" => 1,
        "desktop_only" => 2,
        _ => 0,
    }
}

pub fn set_visibility_mode_for_app(app: &AppHandle, mode: &str) {
    let code = parse_visibility_mode(mode);
    if let Some(state) = app.try_state::<HitRegionState>() {
        state.visibility_mode.store(code, Ordering::Relaxed);
    }
    if code == 0 {
        crate::core::tray::set_island_auto_hidden(app, false);
    }
}

/// Управляет флагом перетаскивания окна, чтобы трекер не менял click-through во время drag
pub fn set_dragging_for_app(app: &AppHandle, dragging: bool) {
    if let Some(state) = app.try_state::<HitRegionState>() {
        state.dragging.store(dragging, Ordering::Relaxed);
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct PointerStatePayload {
    pub inside: bool,
}

/// Нормализованное направление взгляда жильца на курсор (-1.0..=1.0)
#[derive(Debug, Clone, Copy, Serialize)]
pub struct CursorGazePayload {
    pub x: f64,
    pub y: f64,
}

/// Обновляет флаг активности трекинга взгляда (выключается для скина «Классика» для 0 лишних IPC)
pub fn set_gaze_enabled_for_app(app: &AppHandle, enabled: bool) {
    if let Some(state) = app.try_state::<HitRegionState>() {
        state.gaze_enabled.store(enabled, Ordering::Relaxed);
    }
}

/// Tauri-команда для обновления текущей области попадания курсора со стороны фронтенда
#[tauri::command]
pub fn update_hit_region(
    state: State<'_, HitRegionState>,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
    expanded: bool,
) {
    if let Ok(mut guard) = state.region.lock() {
        *guard = HitRegion {
            x,
            y,
            width,
            height,
            expanded,
        };
    }
    if !expanded && width >= 120.0 && height >= 24.0 && height <= 72.0 {
        if let Ok(mut sz) = state.last_idle_size.lock() {
            *sz = (width, height);
        }
    }
}

/// Фоновый поток отслеживания курсора относительно пилюли:
/// переключает click-through (set_ignore_cursor_events), уведомляет фронтенд о входе/выходе
/// и передаёт квантованный вектор взгляда жильца без лишних Win32-вызовов и нагрузки в покое
pub fn start_cursor_tracker(app: AppHandle) {
    let (region_arc, gaze_arc, dragging_arc, vis_mode_arc) = {
        let state = app.state::<HitRegionState>();
        (
            Arc::clone(&state.region),
            Arc::clone(&state.gaze_enabled),
            Arc::clone(&state.dragging),
            Arc::clone(&state.visibility_mode),
        )
    };

    thread::spawn(move || {
        let mut last_inside = false;
        let mut last_gaze_q: (i32, i32) = (0, 0);
        let mut last_gaze_emit = Instant::now();
        let mut was_outside_mouse_down = false;
        let mut last_vis_check = Instant::now() - Duration::from_secs(1);

        loop {
            let Some(window) = app.get_webview_window("island") else {
                break;
            };

            if dragging_arc.load(Ordering::Relaxed) {
                was_outside_mouse_down = false;
                thread::sleep(Duration::from_millis(25));
                continue;
            }

            let vmode = vis_mode_arc.load(Ordering::Relaxed);
            if vmode != 0 && last_vis_check.elapsed() >= Duration::from_millis(160) {
                last_vis_check = Instant::now();
                if let Some(should_hide) = eval_auto_hide_state(&window, vmode) {
                    crate::core::tray::set_island_auto_hidden(&app, should_hide);
                }
            }

            if !is_window_visible(&window) {
                if last_inside {
                    last_inside = false;
                    let _ = window.set_ignore_cursor_events(true);
                }
                was_outside_mouse_down = false;
                thread::sleep(Duration::from_millis(80));
                continue;
            }

            let region = region_arc.lock().map(|g| *g).unwrap_or_default();

            let sample = sample_cursor_relative(&window, &region);

            if sample.inside != last_inside {
                last_inside = sample.inside;
                if sample.inside {
                    crate::core::window::remember_foreground_window(&app, &window);
                }
                let _ = window.set_ignore_cursor_events(!sample.inside);
                let _ = window.emit(
                    "island:pointer-state",
                    PointerStatePayload {
                        inside: sample.inside,
                    },
                );
            }

            // Детект клика вне раскрытого острова (нужен для закрытия в режиме «По клику ЛКМ»)
            if region.expanded && !sample.inside {
                let down = is_mouse_button_down();
                if down && !was_outside_mouse_down {
                    let _ = window.emit("island:outside-click", ());
                }
                was_outside_mouse_down = down;
            } else {
                was_outside_mouse_down = false;
            }

            // Слежение глаз жильца за курсором по всему экрану (только в Idle и только при движении мыши)
            if sample.valid && !region.expanded && gaze_arc.load(Ordering::Relaxed) {
                let now = Instant::now();
                if now.duration_since(last_gaze_emit) >= Duration::from_millis(45) {
                    // Жилец расположен слева с краю пилюли
                    let pet_x = region.x + 17.0;
                    let pet_y = region.y + region.height * 0.5;
                    let dx = sample.rel_x - pet_x;
                    let dy = sample.rel_y - pet_y;
                    let dist = (dx * dx + dy * dy).sqrt();
                    let (gx, gy) = if dist > 2.0 {
                        let mag = (dist / 240.0).tanh();
                        ((dx / dist) * mag, (dy / dist) * mag)
                    } else {
                        (0.0, 0.0)
                    };
                    // Квантуем вектор (шаг ~0.06), чтобы при неподвижном курсоре не слать IPC
                    let qx = (gx * 16.0).round() as i32;
                    let qy = (gy * 16.0).round() as i32;
                    if (qx, qy) != last_gaze_q {
                        last_gaze_q = (qx, qy);
                        last_gaze_emit = now;
                        let _ = window.emit(
                            "island:cursor-gaze",
                            CursorGazePayload {
                                x: (qx as f64) / 16.0,
                                y: (qy as f64) / 16.0,
                            },
                        );
                    }
                }
            }

            // Адаптивный интервал: вдали от верхней зоны экрана спим дольше для ~0% CPU
            let sleep_ms = if sample.inside || sample.near_top || region.expanded {
                25
            } else {
                80
            };
            thread::sleep(Duration::from_millis(sleep_ms));
        }
    });
}

#[derive(Default, Clone, Copy)]
struct CursorSample {
    valid: bool,
    inside: bool,
    near_top: bool,
    rel_x: f64,
    rel_y: f64,
}

#[cfg(windows)]
fn eval_auto_hide_state(island: &tauri::WebviewWindow, mode: u8) -> Option<bool> {
    if mode == 0 {
        return Some(false);
    }
    let fg = unsafe { GetForegroundWindow() };
    if fg.0 as isize == 0 {
        return Some(false);
    }
    let mut pid: u32 = 0;
    unsafe {
        GetWindowThreadProcessId(fg, Some(&mut pid));
    }
    if pid == std::process::id() {
        return None;
    }

    let mut class_buf = [0u16; 64];
    let len = unsafe { GetClassNameW(fg, &mut class_buf) };
    if len > 0 {
        let cls = String::from_utf16_lossy(&class_buf[..len as usize]);
        if matches!(
            cls.as_str(),
            "Progman"
                | "WorkerW"
                | "Shell_TrayWnd"
                | "Shell_SecondaryTrayWnd"
                | "NotifyIconOverflowWindow"
        ) {
            return Some(false);
        }
    }

    let island_hwnd = HWND(island.hwnd().ok()?.0 as *mut core::ffi::c_void);
    let fg_mon = unsafe { MonitorFromWindow(fg, MONITOR_DEFAULTTONEAREST) };
    let isl_mon = unsafe { MonitorFromWindow(island_hwnd, MONITOR_DEFAULTTONEAREST) };
    if fg_mon != isl_mon {
        return Some(false);
    }

    if mode == 2 {
        return Some(true);
    }

    if unsafe { IsZoomed(fg).as_bool() } {
        return Some(true);
    }

    let mut mi = MONITORINFO {
        cbSize: std::mem::size_of::<MONITORINFO>() as u32,
        ..Default::default()
    };
    let mut rc = RECT::default();
    if unsafe { GetMonitorInfoW(fg_mon, &mut mi).as_bool() && GetWindowRect(fg, &mut rc).is_ok() } {
        let m = mi.rcMonitor;
        if rc.left <= m.left + 2
            && rc.right >= m.right - 2
            && rc.top <= m.top + 2
            && rc.bottom >= m.bottom - 2
        {
            return Some(true);
        }
    }

    Some(false)
}

#[cfg(not(windows))]
fn eval_auto_hide_state(_island: &tauri::WebviewWindow, _mode: u8) -> Option<bool> {
    Some(false)
}

#[cfg(windows)]
fn is_mouse_button_down() -> bool {
    unsafe {
        let l = (GetAsyncKeyState(VK_LBUTTON.0 as i32) as u16) & 0x8000;
        let r = (GetAsyncKeyState(VK_RBUTTON.0 as i32) as u16) & 0x8000;
        l != 0 || r != 0
    }
}

#[cfg(not(windows))]
fn is_mouse_button_down() -> bool {
    false
}

#[cfg(windows)]
fn is_window_visible(window: &tauri::WebviewWindow) -> bool {
    let Ok(raw_hwnd) = window.hwnd() else {
        return false;
    };
    let hwnd = HWND(raw_hwnd.0 as *mut core::ffi::c_void);
    unsafe { IsWindowVisible(hwnd).as_bool() }
}

#[cfg(not(windows))]
fn is_window_visible(_window: &tauri::WebviewWindow) -> bool {
    true
}

#[cfg(windows)]
fn sample_cursor_relative(window: &tauri::WebviewWindow, region: &HitRegion) -> CursorSample {
    let Ok(raw_hwnd) = window.hwnd() else {
        return CursorSample::default();
    };
    let hwnd = HWND(raw_hwnd.0 as *mut core::ffi::c_void);
    let scale = window.scale_factor().unwrap_or(1.0).max(0.5);

    unsafe {
        let mut cursor = POINT::default();
        let mut rect = RECT::default();

        if GetCursorPos(&mut cursor).is_err() || GetWindowRect(hwnd, &mut rect).is_err() {
            return CursorSample::default();
        }

        let rel_x = (cursor.x - rect.left) as f64 / scale;
        let rel_y = (cursor.y - rect.top) as f64 / scale;

        // Небольшой мягкий допуск (4px), чтобы пилюля уверенно ловила наведение у кромки экрана
        let pad = 4.0;
        let inside = rel_x >= region.x - pad
            && rel_x <= region.x + region.width + pad
            && rel_y >= region.y - pad
            && rel_y <= region.y + region.height + pad;

        // В режиме мультимониторов не просыпаемся на 25ms, если курсор на другом экране далеко сбоку
        let near_top = rel_x >= -80.0 && rel_x <= 800.0 && rel_y >= -20.0 && rel_y <= 500.0;
        CursorSample {
            valid: true,
            inside,
            near_top,
            rel_x,
            rel_y,
        }
    }
}

#[cfg(not(windows))]
fn sample_cursor_relative(_window: &tauri::WebviewWindow, _region: &HitRegion) -> CursorSample {
    CursorSample::default()
}
