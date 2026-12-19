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
    Foundation::{ERROR_ALREADY_EXISTS, GetLastError, HANDLE, HWND, LPARAM, LRESULT, POINT, RECT, WPARAM},
    System::LibraryLoader::GetModuleHandleW,
    System::Threading::CreateMutexW,
    UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON},
    UI::WindowsAndMessaging::{
        CreateWindowExW, DefWindowProcW, DispatchMessageW, FindWindowW, GetCursorPos,
        GetForegroundWindow, GetMessageW, GetWindowLongPtrW, GetWindowRect, IsWindow,
        RegisterClassW, SetForegroundWindow, SetWindowLongPtrW, SetWindowPos, ShowWindow,
        TranslateMessage, CW_USEDEFAULT, GWL_EXSTYLE, HWND_TOPMOST, MSG, SWP_FRAMECHANGED,
        SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SWP_NOZORDER, SW_SHOWNOACTIVATE,
        WM_DISPLAYCHANGE, WM_SETTINGCHANGE, WNDCLASSW, WS_EX_APPWINDOW, WS_EX_NOACTIVATE,
        WS_EX_TOOLWINDOW, WS_OVERLAPPED,
    },
};

/// Логические координаты холста главного окна острова (совпадают с state-machine.ts)
const ISLAND_LOGICAL_WIDTH: f64 = 720.0;
const ISLAND_TOP_Y: f64 = 10.0;
const ISLAND_EXPANDED_HEIGHT: f64 = 452.0;
const ISLAND_BOTTOM_ANCHOR: f64 = ISLAND_TOP_Y + ISLAND_EXPANDED_HEIGHT;

/// Логический левый верхний угол пилюли внутри полотна окна для заданной привязки и направления
fn pill_logical_origin(anchor: &str, expand_up: bool, pill_w: f64, pill_h: f64) -> (f64, f64) {
    let x = match anchor {
        "left" => 8.0,
        "right" => (ISLAND_LOGICAL_WIDTH - pill_w - 8.0).max(8.0),
        _ => (ISLAND_LOGICAL_WIDTH - pill_w) / 2.0,
    };
    let y = if expand_up {
        (ISLAND_BOTTOM_ANCHOR - pill_h).max(ISLAND_TOP_Y)
    } else {
        ISLAND_TOP_Y
    };
    (x, y)
}

fn read_idle_size(app: &AppHandle) -> (f64, f64) {
    app.try_state::<crate::core::hit_test::HitRegionState>()
        .and_then(|s| s.last_idle_size.lock().ok().map(|g| *g))
        .unwrap_or((226.0, 36.0))
}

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
    let idle_size = read_idle_size(app);

    center_window_top_with_pref(window, &preferred, &pos_cfg, idle_size)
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

fn find_monitor_containing(window: &WebviewWindow, px: i32, py: i32) -> Option<tauri::Monitor> {
    let all = window.available_monitors().unwrap_or_default();
    all.into_iter().find(|mon| {
        let pos = mon.position();
        let size = mon.size();
        px >= pos.x
            && px < pos.x + size.width as i32
            && py >= pos.y
            && py < pos.y + size.height as i32
    })
}

fn center_window_top_with_pref(
    window: &WebviewWindow,
    preferred: &str,
    pos_cfg: &crate::settings::IslandPositionConfig,
    idle_size: (f64, f64),
) -> Result<(), String> {
    let (idle_w, idle_h) = idle_size;

    // Плавающий режим с сохранёнными координатами пилюли
    if pos_cfg.floating {
        if let (Some(fx), Some(fy)) = (pos_cfg.float_x, pos_cfg.float_y) {
            let probe_x = fx + (idle_w * 0.5).round() as i32;
            let probe_y = fy + (idle_h * 0.5).round() as i32;
            let monitor = find_monitor_containing(window, probe_x, probe_y)
                .or_else(|| {
                    let pref = preferred.trim();
                    if !pref.is_empty() && pref != "primary" {
                        window
                            .available_monitors()
                            .unwrap_or_default()
                            .into_iter()
                            .enumerate()
                            .find(|(idx, mon)| build_monitor_id(mon, *idx) == pref)
                            .map(|(_, mon)| mon)
                    } else {
                        None
                    }
                })
                .or_else(|| window.primary_monitor().ok().flatten())
                .or_else(|| window.current_monitor().ok().flatten())
                .ok_or_else(|| "No monitor detected".to_string())?;

            let mon_pos = monitor.position();
            let mon_size = monitor.size();
            let mon_x = mon_pos.x;
            let mon_y = mon_pos.y;
            let mon_w = mon_size.width as i32;
            let mon_h = mon_size.height as i32;
            let target_scale = monitor.scale_factor().max(0.5);

            let pill_w_phys = (idle_w * target_scale).round() as i32;
            let pill_h_phys = (idle_h * target_scale).round() as i32;
            let max_pill_x = (mon_x + mon_w - pill_w_phys - 4).max(mon_x + 4);
            let max_pill_y = (mon_y + mon_h - pill_h_phys - 4).max(mon_y + 2);
            let pill_left = fx.clamp(mon_x + 4, max_pill_x);
            let pill_top = fy.clamp(mon_y + 2, max_pill_y);

            let (pill_log_x, pill_log_y) =
                pill_logical_origin(&pos_cfg.anchor, pos_cfg.expand_up, idle_w, idle_h);
            let win_x = pill_left - (pill_log_x * target_scale).round() as i32;
            let win_y = pill_top - (pill_log_y * target_scale).round() as i32;

            window
                .set_position(Position::Physical(PhysicalPosition::new(win_x, win_y)))
                .map_err(|e| format!("Failed to position window: {e}"))?;
            return Ok(());
        }
    }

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

/// Плавно перетаскивает окно острова вслед за курсором в плавающем режиме (Win32)
/// и после отпускания ЛКМ сохраняет позицию, автопривязку и направление раскрытия в config.json.
#[tauri::command]
pub async fn start_island_drag(app: AppHandle) -> Result<crate::settings::AppConfig, String> {
    #[cfg(windows)]
    {
        tauri::async_runtime::spawn_blocking(move || -> Result<crate::settings::AppConfig, String> {
            struct DragReset(AppHandle);
            impl Drop for DragReset {
                fn drop(&mut self) {
                    crate::core::hit_test::set_dragging_for_app(&self.0, false);
                }
            }

            let window = app
                .get_webview_window("island")
                .ok_or_else(|| "Island window not found".to_string())?;
            let raw_hwnd = window
                .hwnd()
                .map_err(|e| format!("Failed to acquire HWND: {e}"))?;
            let hwnd = HWND(raw_hwnd.0 as *mut core::ffi::c_void);

            crate::core::hit_test::set_dragging_for_app(&app, true);
            let _reset_guard = DragReset(app.clone());

            let mut start_cursor = POINT::default();
            let mut start_rect = RECT::default();
            unsafe {
                if GetCursorPos(&mut start_cursor).is_err()
                    || GetWindowRect(hwnd, &mut start_rect).is_err()
                {
                    return Err("Failed to read cursor/window position".to_string());
                }
            }

            let mut last_pos = (start_rect.left, start_rect.top);
            loop {
                let lmb_down = unsafe { (GetAsyncKeyState(VK_LBUTTON.0 as i32) as u16 & 0x8000) != 0 };
                if !lmb_down {
                    break;
                }
                let mut cur = POINT::default();
                if unsafe { GetCursorPos(&mut cur).is_ok() } {
                    let nx = start_rect.left + (cur.x - start_cursor.x);
                    let ny = start_rect.top + (cur.y - start_cursor.y);
                    if (nx, ny) != last_pos {
                        unsafe {
                            let _ = SetWindowPos(
                                hwnd,
                                HWND_TOPMOST,
                                nx,
                                ny,
                                0,
                                0,
                                SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOZORDER,
                            );
                        }
                        last_pos = (nx, ny);
                    }
                }
                thread::sleep(Duration::from_millis(8));
            }

            let mut final_rect = RECT::default();
            unsafe {
                let _ = GetWindowRect(hwnd, &mut final_rect);
            }
            let scale = window.scale_factor().unwrap_or(1.0).max(0.5);

            let (region, idle_w, idle_h) = {
                if let Some(hit_state) = app.try_state::<crate::core::hit_test::HitRegionState>() {
                    let r = hit_state.region.lock().map(|g| *g).unwrap_or_default();
                    let (iw, ih) = hit_state
                        .last_idle_size
                        .lock()
                        .map(|g| *g)
                        .unwrap_or((226.0, 36.0));
                    (r, iw, ih)
                } else {
                    (crate::core::hit_test::HitRegion::default(), 226.0, 36.0)
                }
            };

            let center_x = final_rect.left + ((region.x + region.width * 0.5) * scale).round() as i32;
            let center_y = final_rect.top + ((region.y + region.height * 0.5) * scale).round() as i32;

            let monitor = find_monitor_containing(&window, center_x, center_y)
                .or_else(|| window.current_monitor().ok().flatten())
                .or_else(|| window.primary_monitor().ok().flatten())
                .ok_or_else(|| "No monitor detected".to_string())?;

            let mon_pos = monitor.position();
            let mon_size = monitor.size();
            let mon_x = mon_pos.x;
            let mon_y = mon_pos.y;
            let mon_w = mon_size.width as i32;
            let mon_h = mon_size.height as i32;
            let mon_scale = monitor.scale_factor().max(0.5);

            let (pill_left, pill_top, anchor, expand_up, adj_win_x, adj_win_y) = if !region.expanded {
                let raw_pill_left = final_rect.left + (region.x * scale).round() as i32;
                let raw_pill_top = final_rect.top + (region.y * scale).round() as i32;
                let pill_w_phys = (idle_w * mon_scale).round() as i32;
                let pill_h_phys = (idle_h * mon_scale).round() as i32;
                let max_pill_x = (mon_x + mon_w - pill_w_phys - 4).max(mon_x + 4);
                let max_pill_y = (mon_y + mon_h - pill_h_phys - 4).max(mon_y + 2);
                let mut pl = raw_pill_left.clamp(mon_x + 4, max_pill_x);
                let mut pt = raw_pill_top.clamp(mon_y + 2, max_pill_y);

                // Мягкое примагничивание к верхней кромке и горизонтальному центру экрана
                let snap_px = (16.0 * mon_scale).round() as i32;
                if (pt - mon_y) <= snap_px {
                    pt = mon_y + (ISLAND_TOP_Y * mon_scale).round() as i32;
                }
                if ((pl + pill_w_phys / 2) - (mon_x + mon_w / 2)).abs() <= snap_px {
                    pl = mon_x + (mon_w - pill_w_phys) / 2;
                }

                // Автовыбор привязки, чтобы раскрытая панель шириной 704px не уходила за экран
                let pill_cx = pl + pill_w_phys / 2;
                let half_exp = (352.0 * mon_scale).round() as i32;
                let anc = if pill_cx - half_exp < mon_x + 4 {
                    "left".to_string()
                } else if pill_cx + half_exp > mon_x + mon_w - 4 {
                    "right".to_string()
                } else {
                    "center".to_string()
                };

                // Если ниже пилюли не хватает места — раскрываем панель вверх
                let up = (pt + (ISLAND_BOTTOM_ANCHOR * mon_scale).round() as i32)
                    > (mon_y + mon_h - 4);

                let (pill_log_x, pill_log_y) = pill_logical_origin(&anc, up, idle_w, idle_h);
                let wx = pl - (pill_log_x * mon_scale).round() as i32;
                let wy = pt - (pill_log_y * mon_scale).round() as i32;
                (pl, pt, anc, up, wx, wy)
            } else {
                // Перетащили раскрытую панель за верхнюю шапку: удерживаем панель в пределах монитора
                let min_wx = mon_x + 4 - (8.0 * mon_scale).round() as i32;
                let max_wx = (mon_x + mon_w - 4 - (712.0 * mon_scale).round() as i32).max(min_wx);
                let min_wy = mon_y + 2 - (ISLAND_TOP_Y * mon_scale).round() as i32;
                let max_wy =
                    (mon_y + mon_h - 4 - (ISLAND_BOTTOM_ANCHOR * mon_scale).round() as i32)
                        .max(min_wy);
                let wx = final_rect.left.clamp(min_wx, max_wx);
                let wy = final_rect.top.clamp(min_wy, max_wy);

                let (anc, up) = app
                    .try_state::<Mutex<crate::settings::AppConfig>>()
                    .and_then(|s| {
                        s.lock()
                            .ok()
                            .map(|cfg| (cfg.island_position.anchor.clone(), cfg.island_position.expand_up))
                    })
                    .unwrap_or_else(|| ("center".to_string(), false));
                let (pill_log_x, pill_log_y) = pill_logical_origin(&anc, up, idle_w, idle_h);
                let pl = wx + (pill_log_x * mon_scale).round() as i32;
                let pt = wy + (pill_log_y * mon_scale).round() as i32;
                (pl, pt, anc, up, wx, wy)
            };

            unsafe {
                let _ = SetWindowPos(
                    hwnd,
                    HWND_TOPMOST,
                    adj_win_x,
                    adj_win_y,
                    0,
                    0,
                    SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOZORDER,
                );
            }

            let updated = {
                let cfg_state = app
                    .try_state::<Mutex<crate::settings::AppConfig>>()
                    .ok_or_else(|| "Config state unavailable".to_string())?;
                let mut guard = cfg_state
                    .lock()
                    .map_err(|_| "Failed to lock config state".to_string())?;
                guard.island_position = crate::settings::IslandPositionConfig {
                    anchor,
                    offset_x: 0,
                    offset_y: 0,
                    floating: true,
                    float_x: Some(pill_left),
                    float_y: Some(pill_top),
                    expand_up,
                };
                let cloned = guard.clone();
                crate::settings::save_config(&cloned)?;
                cloned
            };

            let _ = app.emit("island:config-updated", &updated);
            Ok(updated)
        })
        .await
        .map_err(|e| format!("Drag task failed: {e}"))?
    }

    #[cfg(not(windows))]
    {
        let _ = app;
        Err("Floating drag is supported on Windows only".to_string())
    }
}
