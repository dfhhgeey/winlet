use serde::Serialize;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, Position, WebviewWindow};

#[cfg(windows)]
use std::sync::atomic::{AtomicBool, Ordering};
#[cfg(windows)]
use std::thread;
#[cfg(windows)]
use std::time::Duration;

#[cfg(windows)]
use windows::core::{w, PCWSTR};
#[cfg(windows)]
use windows::Win32::{
    Foundation::{ERROR_ALREADY_EXISTS, GetLastError, HANDLE, HWND, LPARAM, LRESULT, WPARAM},
    System::LibraryLoader::GetModuleHandleW,
    System::Threading::CreateMutexW,
    UI::WindowsAndMessaging::{
        CreateWindowExW, DefWindowProcW, DispatchMessageW, FindWindowW, GetForegroundWindow,
        GetMessageW, GetWindowLongPtrW, IsWindow, RegisterClassW, SetForegroundWindow,
        SetWindowLongPtrW, SetWindowPos, ShowWindow, TranslateMessage, CW_USEDEFAULT, GWL_EXSTYLE,
        HWND_TOPMOST, MSG, SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE,
        SW_SHOWNOACTIVATE, WM_DISPLAYCHANGE, WM_SETTINGCHANGE, WNDCLASSW, WS_EX_APPWINDOW,
        WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW, WS_OVERLAPPED,
    },
};

/// Логическая ширина холста главного окна острова (совпадает с CANVAS_WIDTH во фронтенде)
const ISLAND_LOGICAL_WIDTH: f64 = 720.0;

/// Хранит последний HWND окна пользователя до наведения/фокуса на остров
#[derive(Default)]
pub struct LastForegroundHwnd(pub Mutex<isize>);

/// Информация о подключённом мониторе для окна «Настройки → Общие»
#[derive(Debug, Clone, Serialize)]
pub struct MonitorEntry {
    pub id: String,
    pub name: String,
    pub width: u32,
    pub height: u32,
    pub x: i32,
    pub y: i32,
    pub scale_factor: f64,
    pub is_primary: bool,
}

/// Удерживает системный именованный мьютекс одиночного экземпляра приложения
#[cfg(windows)]
pub struct SingleInstanceGuard(pub isize);

#[cfg(not(windows))]
pub struct SingleInstanceGuard;

#[cfg(windows)]
impl Drop for SingleInstanceGuard {
    fn drop(&mut self) {
        if self.0 != 0 {
            unsafe {
                let _ = windows::Win32::Foundation::CloseHandle(HANDLE(
                    self.0 as *mut core::ffi::c_void,
                ));
            }
        }
    }
}

/// Защита от запуска дубликата приложения:
/// если Win Island уже работает, мягко возвращает его окно поверх экрана и возвращает None.
pub fn acquire_single_instance() -> Option<SingleInstanceGuard> {
    #[cfg(windows)]
    {
        unsafe {
            let handle = CreateMutexW(None, false, w!("Local\\WinIslandSingleInstanceMutex"));
            match handle {
                Ok(h) => {
                    if GetLastError() == ERROR_ALREADY_EXISTS {
                        // Пытаемся поднять уже работающий остров, не крадя фокус
                        if let Ok(existing) = FindWindowW(PCWSTR::null(), w!("Win Island")) {
                            if existing.0 as isize != 0 {
                                let _ = ShowWindow(existing, SW_SHOWNOACTIVATE);
                                let _ = SetWindowPos(
                                    existing,
                                    HWND_TOPMOST,
                                    0,
                                    0,
                                    0,
                                    0,
                                    SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
                                );
                            }
                        }
                        let _ = windows::Win32::Foundation::CloseHandle(h);
                        return None;
                    }
                    Some(SingleInstanceGuard(h.0 as isize))
                }
                Err(_) => Some(SingleInstanceGuard(0)),
            }
        }
    }

    #[cfg(not(windows))]
    {
        Some(SingleInstanceGuard)
    }
}

/// Стабильный идентификатор монитора на основе системного имени и индекса
fn build_monitor_id(mon: &tauri::Monitor, idx: usize) -> String {
    if let Some(raw_name) = mon.name() {
        let trimmed = raw_name.trim();
        if !trimmed.is_empty() {
            return trimmed.to_string();
        }
    }
    format!("monitor:{idx}")
}

/// Человекочитаемое имя монитора для интерфейса настроек
fn format_monitor_label(mon: &tauri::Monitor, idx: usize, is_primary: bool) -> String {
    let size = mon.size();
    let dpi_pct = (mon.scale_factor() * 100.0).round() as u32;
    let en = crate::i18n::runtime_is_en();
    let prefix = if is_primary {
        if en { "Primary" } else { "Основной" }.to_string()
    } else if en {
        format!("Monitor {}", idx + 1)
    } else {
        format!("Монитор {}", idx + 1)
    };
    format!("{prefix} · {}×{} ({dpi_pct}%)", size.width, size.height)
}

/// Возвращает список всех подключённых мониторов с координатами и DPI
pub fn collect_monitors(window: &WebviewWindow) -> Vec<MonitorEntry> {
    let primary_pos = window
        .primary_monitor()
        .ok()
        .flatten()
        .map(|m| (*m.position(), *m.size()));

    let monitors = window.available_monitors().unwrap_or_default();
    monitors
        .iter()
        .enumerate()
        .map(|(idx, mon)| {
            let pos = *mon.position();
            let size = *mon.size();
            let is_primary = primary_pos
                .map(|(p, s)| p.x == pos.x && p.y == pos.y && s.width == size.width && s.height == size.height)
                .unwrap_or(idx == 0);
            MonitorEntry {
                id: build_monitor_id(mon, idx),
                name: format_monitor_label(mon, idx, is_primary),
                width: size.width,
                height: size.height,
                x: pos.x,
                y: pos.y,
                scale_factor: mon.scale_factor(),
                is_primary,
            }
        })
        .collect()
}

/// Начальная настройка главного окна острова: позиция по центру верхней кромки,
/// исключение из панели задач и Alt+Tab, отключение перехвата фокуса и проброс кликов
pub fn configure_island_window(app: &AppHandle, window: &WebviewWindow) -> Result<(), String> {
    center_window_top_for_app(app, window)?;

    #[cfg(windows)]
    apply_windows_island_styles(window, false)?;

    // Изначально пропускаем клики сквозь прозрачную область до наведения на пилюлю
    window
        .set_ignore_cursor_events(true)
        .map_err(|e| format!("Failed to set ignore cursor events: {e}"))?;

    Ok(())
}

/// Выбирает целевой монитор по настройке preferred_monitor (с безопасным откатом на основной)
/// и ставит окно согласно настройке island_position с учётом DPI целевого монитора
pub fn center_window_top_for_app(app: &AppHandle, window: &WebviewWindow) -> Result<(), String> {
    let (preferred, pos_cfg) = app
        .try_state::<Mutex<crate::settings::AppConfig>>()
        .and_then(|s| {
            s.lock()
                .ok()
                .map(|cfg| (cfg.preferred_monitor.clone(), cfg.island_position.clone()))
        })
        .unwrap_or_default();

    center_window_top_with_pref(window, &preferred, &pos_cfg)
}

fn compute_window_xy(
    mon_pos: PhysicalPosition<i32>,
    mon_w: i32,
    mon_h: i32,
    win_w: i32,
    target_scale: f64,
    pos_cfg: &crate::settings::IslandPositionConfig,
) -> (i32, i32) {
    let base_x = match pos_cfg.anchor.as_str() {
        "left" => mon_pos.x,
        "right" => mon_pos.x + (mon_w - win_w),
        _ => mon_pos.x + ((mon_w - win_w) / 2),
    };
    let shift_x = ((pos_cfg.offset_x.clamp(-800, 800) as f64) * target_scale).round() as i32;
    let max_x = mon_pos.x + (mon_w - win_w).max(0);
    let clamped_x = (base_x + shift_x).clamp(mon_pos.x, max_x.max(mon_pos.x));

    let shift_y = ((pos_cfg.offset_y.clamp(0, 300) as f64) * target_scale).round() as i32;
    let max_y = mon_pos.y + (mon_h - 120).max(0);
    let clamped_y = (mon_pos.y + shift_y).clamp(mon_pos.y, max_y.max(mon_pos.y));
    (clamped_x, clamped_y)
}

fn center_window_top_with_pref(
    window: &WebviewWindow,
    preferred: &str,
    pos_cfg: &crate::settings::IslandPositionConfig,
) -> Result<(), String> {
    let pref = preferred.trim();
    let target_monitor = if !pref.is_empty() && pref != "primary" {
        let all = window.available_monitors().unwrap_or_default();
        all.into_iter()
            .enumerate()
            .find(|(idx, mon)| build_monitor_id(mon, *idx) == pref)
            .map(|(_, mon)| mon)
    } else {
        None
    };

    let monitor = match target_monitor {
        Some(m) => m,
        None => window
            .primary_monitor()
            .map_err(|e| format!("Failed to get primary monitor: {e}"))?
            .or_else(|| window.current_monitor().ok().flatten())
            .ok_or_else(|| "No monitor detected".to_string())?,
    };

    let mon_pos = monitor.position();
    let mon_size = monitor.size();
    let target_scale = monitor.scale_factor().max(0.5);

    // Оцениваем физическую ширину окна для DPI целевого монитора:
    // при переносе на монитор с другим DPI outer_size() сначала ещё в старом масштабе,
    // поэтому берём расчётную ширину ISLAND_LOGICAL_WIDTH * target_scale.
    let expected_width = (ISLAND_LOGICAL_WIDTH * target_scale).round() as i32;
    let current_width = window
        .outer_size()
        .map(|s| s.width as i32)
        .unwrap_or(expected_width);
    let current_scale = window.scale_factor().unwrap_or(target_scale);
    let win_width = if (current_scale - target_scale).abs() > 0.02 {
        expected_width
    } else {
        current_width
    };

    let (x, y) = compute_window_xy(
        *mon_pos,
        mon_size.width as i32,
        mon_size.height as i32,
        win_width,
        target_scale,
        pos_cfg,
    );

    window
        .set_position(Position::Physical(PhysicalPosition::new(x, y)))
        .map_err(|e| format!("Failed to position window: {e}"))?;

    // После смены монитора с другим DPI Windows может изменить фактическую ширину окна —
    // делаем мгновенную доводку по уже обновлённому outer_size().
    if let Ok(actual_size) = window.outer_size() {
        let (final_x, final_y) = compute_window_xy(
            *mon_pos,
            mon_size.width as i32,
            mon_size.height as i32,
            actual_size.width as i32,
            target_scale,
            pos_cfg,
        );
        if (final_x - x).abs() > 1 || (final_y - y).abs() > 1 {
            let _ = window.set_position(Position::Physical(PhysicalPosition::new(final_x, final_y)));
        }
    }

    Ok(())
}

/// Применяет расширенные стили окна Windows:
/// WS_EX_TOOLWINDOW (скрыть из Alt+Tab), убрать WS_EX_APPWINDOW (скрыть из таскбара),
/// WS_EX_NOACTIVATE (не перехватывать фокус), HWND_TOPMOST (поверх всех окон)
#[cfg(windows)]
fn apply_windows_island_styles(window: &WebviewWindow, focusable: bool) -> Result<(), String> {
    let raw_hwnd = window
        .hwnd()
        .map_err(|e| format!("Failed to acquire HWND: {e}"))?;
    let hwnd = HWND(raw_hwnd.0 as *mut core::ffi::c_void);

    unsafe {
        let mut ex_style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
        ex_style |= WS_EX_TOOLWINDOW.0 as isize;
        ex_style &= !(WS_EX_APPWINDOW.0 as isize);

        if focusable {
            ex_style &= !(WS_EX_NOACTIVATE.0 as isize);
        } else {
            ex_style |= WS_EX_NOACTIVATE.0 as isize;
        }

        SetWindowLongPtrW(hwnd, GWL_EXSTYLE, ex_style);

        let _ = SetWindowPos(
            hwnd,
            HWND_TOPMOST,
            0,
            0,
            0,
            0,
            SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_FRAMECHANGED,
        );
    }

    Ok(())
}

/// Фоновый слушатель системных событий смены разрешения, DPI и подключения мониторов.
/// Использует скрытое окно и блокирующий GetMessageW — 0% CPU в простое.
pub fn start_display_watcher(app: AppHandle) {
    #[cfg(windows)]
    {
        static WATCHER_PENDING: AtomicBool = AtomicBool::new(false);
        static WATCHER_APP: Mutex<Option<AppHandle>> = Mutex::new(None);

        if let Ok(mut guard) = WATCHER_APP.lock() {
            *guard = Some(app);
        }

        unsafe extern "system" fn wnd_proc(
            hwnd: HWND,
            msg: u32,
            wparam: WPARAM,
            lparam: LPARAM,
        ) -> LRESULT {
            if msg == WM_DISPLAYCHANGE || msg == WM_SETTINGCHANGE {
                if !WATCHER_PENDING.swap(true, Ordering::SeqCst) {
                    thread::spawn(|| {
                        // Небольшой debounce, чтобы Windows завершила перестройку мониторов и DPI
                        thread::sleep(Duration::from_millis(280));
                        WATCHER_PENDING.store(false, Ordering::SeqCst);

                        let maybe_app = WATCHER_APP.lock().ok().and_then(|g| g.clone());
                        if let Some(app_handle) = maybe_app {
                            let app_for_main = app_handle.clone();
                            let _ = app_handle.run_on_main_thread(move || {
                                if let Some(win) = app_for_main.get_webview_window("island") {
                                    let _ = center_window_top_for_app(&app_for_main, &win);
                                    let _ = apply_windows_island_styles(&win, false);
                                    let _ = win.emit("island:display-changed", ());
                                }
                            });
                        }
                    });
                }
            }
            DefWindowProcW(hwnd, msg, wparam, lparam)
        }

        thread::spawn(|| unsafe {
            let hinstance = GetModuleHandleW(None).unwrap_or_default();
            let class_name = w!("WinIslandDisplayWatcherClass");
            let wc = WNDCLASSW {
                lpfnWndProc: Some(wnd_proc),
                hInstance: hinstance.into(),
                lpszClassName: class_name,
                ..Default::default()
            };
            let _ = RegisterClassW(&wc);

            let Ok(hwnd) = CreateWindowExW(
                WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE,
                class_name,
                w!("WinIslandDisplayWatcher"),
                WS_OVERLAPPED,
                CW_USEDEFAULT,
                CW_USEDEFAULT,
                0,
                0,
                HWND::default(),
                None,
                hinstance,
                None,
            ) else {
                return;
            };
            if hwnd.0 as isize == 0 {
                return;
            }

            let mut msg = MSG::default();
            while GetMessageW(&mut msg, HWND::default(), 0, 0).as_bool() {
                let _ = TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
        });
    }

    #[cfg(not(windows))]
    let _ = app;
}

/// Запоминает текущее активное окно Windows, если это не сам остров
pub fn remember_foreground_window(app: &AppHandle, island_window: &WebviewWindow) {
    #[cfg(windows)]
    {
        let Ok(raw_island) = island_window.hwnd() else {
            return;
        };
        let island_ptr = raw_island.0 as isize;
        let fg = unsafe { GetForegroundWindow() };
        let fg_ptr = fg.0 as isize;
        if fg_ptr == 0 || fg_ptr == island_ptr {
            return;
        }
        if let Some(state) = app.try_state::<LastForegroundHwnd>() {
            if let Ok(mut guard) = state.0.lock() {
                *guard = fg_ptr;
            }
        }
    }

    #[cfg(not(windows))]
    let _ = (app, island_window);
}

/// Возвращает фокус в предыдущее окно пользователя перед эмуляцией вставки Ctrl+V
pub fn restore_previous_foreground(app: &AppHandle, island_window: &WebviewWindow) {
    #[cfg(windows)]
    {
        let _ = apply_windows_island_styles(island_window, false);

        let Ok(raw_island) = island_window.hwnd() else {
            return;
        };
        let island_ptr = raw_island.0 as isize;

        let target_ptr = app
            .try_state::<LastForegroundHwnd>()
            .and_then(|s| s.0.lock().ok().map(|g| *g))
            .unwrap_or(0);

        if target_ptr == 0 || target_ptr == island_ptr {
            return;
        }

        let target_hwnd = HWND(target_ptr as *mut core::ffi::c_void);
        unsafe {
            if !IsWindow(target_hwnd).as_bool() {
                return;
            }
            let current_fg = GetForegroundWindow();
            if current_fg != target_hwnd {
                let _ = SetForegroundWindow(target_hwnd);
            }
        }
    }

    #[cfg(not(windows))]
    let _ = (app, island_window);
}

/// Tauri-команда для временного разрешения фокуса (например, при клике в поле ввода)
#[tauri::command]
pub fn set_window_focusable(
    app: AppHandle,
    window: WebviewWindow,
    focusable: bool,
) -> Result<(), String> {
    #[cfg(windows)]
    {
        if focusable {
            remember_foreground_window(&app, &window);
        }
        apply_windows_island_styles(&window, focusable)?;
        if focusable {
            let _ = window.set_focus();
        }
    }

    #[cfg(not(windows))]
    let _ = (app, window, focusable);

    Ok(())
}

/// Tauri-команда для повторного центрирования окна острова на выбранном/основном мониторе
#[tauri::command]
pub fn recenter_island(app: AppHandle) -> Result<(), String> {
    let window = app
        .get_webview_window("island")
        .ok_or_else(|| "Island window not found".to_string())?;
    center_window_top_for_app(&app, &window)
}

/// Tauri-команда: вернуть список всех доступных мониторов с разрешением и масштабом DPI
#[tauri::command]
pub fn list_monitors(app: AppHandle) -> Result<Vec<MonitorEntry>, String> {
    let window = app
        .get_webview_window("island")
        .ok_or_else(|| "Island window not found".to_string())?;
    Ok(collect_monitors(&window))
}
