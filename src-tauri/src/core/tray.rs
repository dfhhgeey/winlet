use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::window::Color;
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder};

#[cfg(windows)]
use windows::Win32::{
    Foundation::HWND,
    UI::WindowsAndMessaging::{
        SetWindowPos, ShowWindow, HWND_TOPMOST, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SW_HIDE,
        SW_SHOWNOACTIVATE,
    },
};

/// Состояние иконки трея и ручного скрытия острова
#[derive(Default)]
pub struct TrayState {
    pub settings_item: Mutex<Option<MenuItem<tauri::Wry>>>,
    pub toggle_item: Mutex<Option<MenuItem<tauri::Wry>>>,
    pub quit_item: Mutex<Option<MenuItem<tauri::Wry>>>,
    pub island_hidden: AtomicBool,
    pub auto_hidden: AtomicBool,
}

/// Создаёт иконку Win Island в системном трее с пунктами «Настройки», «Скрыть остров», «Выход»
pub fn setup_tray(app: &AppHandle) -> Result<(), String> {
    let en = crate::i18n::app_is_en(app);
    let settings_label = if en { "Settings" } else { "Настройки" };
    let toggle_label = if en { "Hide island" } else { "Скрыть остров" };
    let quit_label = if en { "Quit" } else { "Выход" };

    let settings_item = MenuItem::with_id(app, "tray_settings", settings_label, true, None::<&str>)
        .map_err(|e| format!("Tray menu item error: {e}"))?;
    let toggle_item =
        MenuItem::with_id(app, "tray_toggle", toggle_label, true, None::<&str>)
            .map_err(|e| format!("Tray menu item error: {e}"))?;
    let sep = PredefinedMenuItem::separator(app)
        .map_err(|e| format!("Tray separator error: {e}"))?;
    let quit_item = MenuItem::with_id(app, "tray_quit", quit_label, true, None::<&str>)
        .map_err(|e| format!("Tray menu item error: {e}"))?;

    if let Some(state) = app.try_state::<TrayState>() {
        if let Ok(mut guard) = state.settings_item.lock() {
            *guard = Some(settings_item.clone());
        }
        if let Ok(mut guard) = state.toggle_item.lock() {
            *guard = Some(toggle_item.clone());
        }
        if let Ok(mut guard) = state.quit_item.lock() {
            *guard = Some(quit_item.clone());
        }
    }

    let menu = Menu::with_items(app, &[&settings_item, &toggle_item, &sep, &quit_item])
        .map_err(|e| format!("Tray menu build error: {e}"))?;

    let mut builder = TrayIconBuilder::with_id("win-island-tray")
        .menu(&menu)
        .tooltip("Win Island")
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "tray_settings" => {
                let handle = app.clone();
                tauri::async_runtime::spawn(async move {
                    let _ = open_settings_window_inner(handle).await;
                });
            }
            "tray_toggle" => {
                toggle_island_visibility(app);
            }
            "tray_quit" => {
                crate::modules::chat::hide_all_chat_webviews_sync(app);
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::DoubleClick {
                button: MouseButton::Left,
                ..
            } = event
            {
                let handle = tray.app_handle().clone();
                tauri::async_runtime::spawn(async move {
                    let _ = open_settings_window_inner(handle).await;
                });
            } else if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                // Одиночный ЛКМ по иконке в трее быстро показывает скрытый остров
                let app = tray.app_handle();
                if is_island_hidden(app) {
                    toggle_island_visibility(app);
                }
            }
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }

    builder
        .build(app)
        .map_err(|e| format!("Failed to build tray icon: {e}"))?;

    Ok(())
}

/// Обновляет текст пунктов меню трея и заголовок окна настроек при смене языка
pub fn refresh_tray_language(app: &AppHandle) {
    let en = crate::i18n::app_is_en(app);
    if let Some(state) = app.try_state::<TrayState>() {
        let hidden = state.island_hidden.load(Ordering::Relaxed);
        if let Ok(guard) = state.settings_item.lock() {
            if let Some(ref item) = *guard {
                let _ = item.set_text(if en { "Settings" } else { "Настройки" });
            }
        }
        if let Ok(guard) = state.toggle_item.lock() {
            if let Some(ref item) = *guard {
                let _ = item.set_text(match (en, hidden) {
                    (true, true) => "Show island",
                    (true, false) => "Hide island",
                    (false, true) => "Показать остров",
                    (false, false) => "Скрыть остров",
                });
            }
        }
        if let Ok(guard) = state.quit_item.lock() {
            if let Some(ref item) = *guard {
                let _ = item.set_text(if en { "Quit" } else { "Выход" });
            }
        }
    }
    if let Some(win) = app.get_webview_window("settings") {
        let _ = win.set_title(if en {
            "Settings — Win Island"
        } else {
            "Настройки — Win Island"
        });
    }
}

/// Возвращает true, если остров сейчас скрыт пользователем (через трей или хоткей)
pub fn is_island_hidden(app: &AppHandle) -> bool {
    app.try_state::<TrayState>()
        .map(|s| s.island_hidden.load(Ordering::Relaxed))
        .unwrap_or(false)
}

/// Переключает видимость острова через Win32 ShowWindow (не ломая tao WindowFlags::VISIBLE)
pub fn toggle_island_visibility(app: &AppHandle) -> bool {
    let en = crate::i18n::app_is_en(app);
    let next_hidden = app
        .try_state::<TrayState>()
        .map(|s| {
            let prev = s.island_hidden.load(Ordering::Relaxed);
            let next = !prev;
            s.island_hidden.store(next, Ordering::Relaxed);
            s.auto_hidden.store(false, Ordering::Relaxed);
            if let Ok(guard) = s.toggle_item.lock() {
                if let Some(ref item) = *guard {
                    let _ = item.set_text(match (en, next) {
                        (true, true) => "Show island",
                        (true, false) => "Hide island",
                        (false, true) => "Показать остров",
                        (false, false) => "Скрыть остров",
                    });
                }
            }
            next
        })
        .unwrap_or(false);

    if next_hidden {
        let _ = app.emit("island:force-collapse", ());
    }

    #[cfg(windows)]
    {
        let app_clone = app.clone();
        let _ = app.run_on_main_thread(move || {
            if next_hidden {
                crate::modules::chat::hide_all_chat_webviews_sync(&app_clone);
            }
            if let Some(window) = app_clone.get_webview_window("island") {
                if next_hidden {
                    let _ = window.set_ignore_cursor_events(true);
                }
                if let Ok(raw_hwnd) = window.hwnd() {
                    let hwnd = HWND(raw_hwnd.0 as *mut core::ffi::c_void);
                    unsafe {
                        if next_hidden {
                            let _ = ShowWindow(hwnd, SW_HIDE);
                        } else {
                            let _ = crate::core::window::center_window_top_for_app(&app_clone, &window);
                            let _ = ShowWindow(hwnd, SW_SHOWNOACTIVATE);
                            let _ = SetWindowPos(
                                hwnd,
                                HWND_TOPMOST,
                                0,
                                0,
                                0,
                                0,
                                SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
                            );
                        }
                    }
                }
            }
        });
    }

    let _ = app.emit("island:visibility-changed", next_hidden);
    next_hidden
}

/// Автоматически скрывает или возвращает остров по режиму видимости (не трогая ручное скрытие)
pub fn set_island_auto_hidden(app: &AppHandle, hidden: bool) {
    let should_apply = app
        .try_state::<TrayState>()
        .map(|s| {
            if s.island_hidden.load(Ordering::Relaxed) {
                return false;
            }
            let prev = s.auto_hidden.swap(hidden, Ordering::Relaxed);
            prev != hidden
        })
        .unwrap_or(false);

    if !should_apply {
        return;
    }

    if hidden {
        let _ = app.emit("island:force-collapse", ());
    }

    #[cfg(windows)]
    {
        let app_clone = app.clone();
        let _ = app.run_on_main_thread(move || {
            if hidden {
                crate::modules::chat::hide_all_chat_webviews_sync(&app_clone);
            } else if is_island_hidden(&app_clone) {
                return;
            }
            if let Some(window) = app_clone.get_webview_window("island") {
                if hidden {
                    let _ = window.set_ignore_cursor_events(true);
                }
                if let Ok(raw_hwnd) = window.hwnd() {
                    let hwnd = HWND(raw_hwnd.0 as *mut core::ffi::c_void);
                    unsafe {
                        if hidden {
                            let _ = ShowWindow(hwnd, SW_HIDE);
                        } else {
                            let _ = ShowWindow(hwnd, SW_SHOWNOACTIVATE);
                            let _ = SetWindowPos(
                                hwnd,
                                HWND_TOPMOST,
                                0,
                                0,
                                0,
                                0,
                                SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
                            );
                        }
                    }
                }
            }
        });
    }
}

/// Открывает отдельное окно настроек (или активирует уже открытое)
pub async fn open_settings_window_inner(app: AppHandle) -> Result<(), String> {
    if let Some(existing) = app.get_webview_window("settings") {
        let _ = existing.unminimize();
        let _ = existing.show();
        let _ = existing.set_focus();
        return Ok(());
    }

    let en = crate::i18n::app_is_en(&app);
    let win = WebviewWindowBuilder::new(
        &app,
        "settings",
        WebviewUrl::App("index.html?mode=settings".into()),
    )
    .title(if en {
        "Settings — Win Island"
    } else {
        "Настройки — Win Island"
    })
    .inner_size(840.0, 620.0)
    .min_inner_size(680.0, 480.0)
    .resizable(true)
    .decorations(true)
    .transparent(false)
    .skip_taskbar(false)
    .always_on_top(false)
    .center()
    .background_color(Color(13, 15, 22, 255))
    .build()
    .map_err(|e| {
        if en {
            format!("Failed to open settings window: {e}")
        } else {
            format!("Не удалось открыть окно настроек: {e}")
        }
    })?;

    let _ = win.set_focus();
    Ok(())
}

/// Tauri-команда: открыть окно настроек
#[tauri::command]
pub async fn open_settings_window(app: AppHandle) -> Result<(), String> {
    open_settings_window_inner(app).await
}

/// Tauri-команда: узнать, скрыт ли остров
#[tauri::command]
pub fn get_island_hidden(app: AppHandle) -> bool {
    is_island_hidden(&app)
}

/// Tauri-команда: скрыть или показать остров
#[tauri::command]
pub async fn toggle_island_visible_cmd(app: AppHandle) -> Result<bool, String> {
    Ok(toggle_island_visibility(&app))
}
