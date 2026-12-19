pub mod gemini;

use crate::core::window::restore_previous_foreground;
use crate::modules::clipboard::win32::read_clipboard_text_now;
use crate::settings::{AppConfig, ChatProviderConfig};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::net::ToSocketAddrs;
use std::path::PathBuf;
use std::sync::atomic::AtomicBool;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::webview::PageLoadEvent;
use tauri::window::Color;
use tauri::{AppHandle, Emitter, Manager, State, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

#[cfg(windows)]
use windows::Win32::{
    Foundation::HWND,
    Graphics::Dwm::{DwmSetWindowAttribute, DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_ROUND},
    UI::WindowsAndMessaging::{
        GetForegroundWindow, GetWindowLongPtrW, SetWindowLongPtrW, SetWindowPos, ShowWindow,
        GWL_EXSTYLE, GWLP_HWNDPARENT, HWND_TOPMOST, SWP_FRAMECHANGED, SWP_NOACTIVATE,
        SWP_SHOWWINDOW, SW_HIDE, WS_EX_APPWINDOW, WS_EX_TOOLWINDOW,
    },
};

/// Логические координаты прямоугольника области чата внутри окна острова (CSS px)
#[derive(Debug, Clone, Copy, Deserialize)]
pub struct ChatRect {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

/// Статус конкретного веб-провайдера, передаваемый во фронтенд
#[derive(Debug, Clone, Serialize)]
pub struct ChatStatusPayload {
    pub provider_id: String,
    /// "idle" | "loading" | "ready" | "error"
    pub status: String,
    pub message: Option<String>,
    pub current_url: Option<String>,
}

#[derive(Debug, Clone)]
struct ProviderRuntime {
    label: String,
    base_url: String,
    current_url: String,
    status: String,
    error_message: Option<String>,
    ever_ready: bool,
    load_seq: u64,
}

#[derive(Default)]
pub(crate) struct ChatInner {
    /// Созданные лениво окна провайдеров (ключ = provider_id)
    providers: HashMap<String, ProviderRuntime>,
    /// Провайдер, который должен быть показан, когда вкладка «Чат» открыта
    active_provider: Option<String>,
    /// Флаг видимости панели чата (true только при раскрытом острове на вкладке «Чат»)
    panel_visible: bool,
    /// Последний известный прямоугольник хоста внутри окна острова
    last_rect: Option<ChatRect>,
    /// Флаг отмены активного стрима Gemini API
    pub(crate) gemini_cancel: Option<Arc<AtomicBool>>,
}

/// Управляемое состояние встроенных веб-окон чата (0% CPU и 0 МБ RAM до первого открытия)
#[derive(Default)]
pub struct ChatState {
    pub(crate) inner: Mutex<ChatInner>,
}

pub const CALENDAR_PROVIDER_ID: &str = "google-calendar";

/// Возвращает выделенную папку профиля WebView2 для сохранения сессий и логинов чата/календаря
fn chat_webview_profile_dir() -> PathBuf {
    crate::settings::app_data_dir().join("chat-webview")
}

fn provider_window_label(provider_id: &str) -> String {
    let sanitized: String = provider_id
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c.to_ascii_lowercase()
            } else {
                '-'
            }
        })
        .collect();
    format!("chat-{sanitized}")
}

fn find_provider_config(app: &AppHandle, provider_id: &str) -> Option<ChatProviderConfig> {
    let cfg = app.try_state::<Mutex<AppConfig>>()?;
    let guard = cfg.lock().ok()?;
    if provider_id == CALENDAR_PROVIDER_ID {
        let url = if guard.calendar_url.trim().is_empty() {
            crate::settings::default_calendar_url()
        } else {
            guard.calendar_url.trim().to_string()
        };
        return Some(ChatProviderConfig {
            id: CALENDAR_PROVIDER_ID.to_string(),
            name: "Google Calendar".to_string(),
            url,
        });
    }
    guard
        .chat
        .providers
        .iter()
        .find(|p| p.id == provider_id)
        .cloned()
}

fn emit_status(app: &AppHandle, payload: &ChatStatusPayload) {
    let _ = app.emit("chat:status", payload);
}

fn is_webview_error_url(url: &str) -> bool {
    let lower = url.to_ascii_lowercase();
    lower.starts_with("chrome-error://")
        || lower.starts_with("edge-error://")
        || lower.starts_with("edge://")
        || lower == "about:blank"
}

/// Переводит логические CSS-координаты хоста чата в физические экранные координаты Windows
fn compute_physical_rect(island: &WebviewWindow, rect: ChatRect) -> Option<(i32, i32, i32, i32)> {
    let pos = island.outer_position().ok()?;
    let scale = island.scale_factor().unwrap_or(1.0);
    let px = pos.x + (rect.x * scale).round() as i32;
    let py = pos.y + (rect.y * scale).round() as i32;
    let pw = (rect.width * scale).round().max(120.0) as i32;
    let ph = (rect.height * scale).round().max(120.0) as i32;
    Some((px, py, pw, ph))
}

/// Применяет Win32-стили для окна-вставки чата: скрытие из Alt+Tab/таскбара,
/// привязка владельца к острову (всегда строго поверх острова) и скругление углов Win11
#[cfg(windows)]
fn apply_chat_window_styles(island: &WebviewWindow, chat_win: &WebviewWindow) {
    let Ok(raw_chat) = chat_win.hwnd() else {
        return;
    };
    let chat_hwnd = HWND(raw_chat.0 as *mut core::ffi::c_void);

    unsafe {
        let mut ex_style = GetWindowLongPtrW(chat_hwnd, GWL_EXSTYLE);
        ex_style |= WS_EX_TOOLWINDOW.0 as isize;
        ex_style &= !(WS_EX_APPWINDOW.0 as isize);
        SetWindowLongPtrW(chat_hwnd, GWL_EXSTYLE, ex_style);

        if let Ok(raw_island) = island.hwnd() {
            SetWindowLongPtrW(chat_hwnd, GWLP_HWNDPARENT, raw_island.0 as isize);
        }

        let corner = DWMWCP_ROUND;
        let _ = DwmSetWindowAttribute(
            chat_hwnd,
            DWMWA_WINDOW_CORNER_PREFERENCE,
            (&corner as *const _) as *const core::ffi::c_void,
            std::mem::size_of_val(&corner) as u32,
        );
    }
}

#[cfg(windows)]
fn position_and_show_chat_hwnd(chat_win: &WebviewWindow, px: i32, py: i32, pw: i32, ph: i32) {
    let Ok(raw_chat) = chat_win.hwnd() else {
        return;
    };
    let chat_hwnd = HWND(raw_chat.0 as *mut core::ffi::c_void);
    unsafe {
        let _ = SetWindowPos(
            chat_hwnd,
            HWND_TOPMOST,
            px,
            py,
            pw,
            ph,
            SWP_NOACTIVATE | SWP_SHOWWINDOW | SWP_FRAMECHANGED,
        );
    }
}

#[cfg(windows)]
fn hide_chat_hwnd(app: &AppHandle, chat_win: &WebviewWindow) {
    let Ok(raw_chat) = chat_win.hwnd() else {
        return;
    };
    let chat_hwnd = HWND(raw_chat.0 as *mut core::ffi::c_void);
    let was_focused = unsafe { GetForegroundWindow() == chat_hwnd };
    unsafe {
        let _ = ShowWindow(chat_hwnd, SW_HIDE);
    }
    if was_focused {
        if let Some(island) = app.get_webview_window("island") {
            restore_previous_foreground(app, &island);
        }
    }
}

/// Синхронно скрывает все окна чата на главном потоке (вызывается в т.ч. перед захватом экрана)
pub fn hide_all_chat_webviews_sync(app: &AppHandle) {
    let labels: Vec<String> = app
        .try_state::<ChatState>()
        .and_then(|s| {
            s.inner.lock().ok().map(|mut g| {
                g.panel_visible = false;
                g.providers.values().map(|p| p.label.clone()).collect()
            })
        })
        .unwrap_or_default();

    for label in labels {
        if let Some(win) = app.get_webview_window(&label) {
            #[cfg(windows)]
            hide_chat_hwnd(app, &win);
            #[cfg(not(windows))]
            let _ = win.hide();
        }
    }
}

/// Выставляет и показывает активное окно чата, скрывая остальные подвкладки
fn sync_window_visibility_on_main(app: &AppHandle, show_label: Option<String>, rect: Option<ChatRect>) {
    let all_labels: Vec<String> = app
        .try_state::<ChatState>()
        .and_then(|s| {
            s.inner
                .lock()
                .ok()
                .map(|g| g.providers.values().map(|p| p.label.clone()).collect())
        })
        .unwrap_or_default();

    let app_clone = app.clone();
    let _ = app.run_on_main_thread(move || {
        let island = app_clone.get_webview_window("island");

        for label in all_labels {
            let should_show = show_label.as_deref() == Some(label.as_str());
            let Some(chat_win) = app_clone.get_webview_window(&label) else {
                continue;
            };

            if should_show {
                if let (Some(ref isl), Some(r)) = (&island, rect) {
                    if let Some((px, py, pw, ph)) = compute_physical_rect(isl, r) {
                        #[cfg(windows)]
                        {
                            apply_chat_window_styles(isl, &chat_win);
                            position_and_show_chat_hwnd(&chat_win, px, py, pw, ph);
                        }
                    }
                }
            } else {
                #[cfg(windows)]
                hide_chat_hwnd(&app_clone, &chat_win);
                #[cfg(not(windows))]
                let _ = chat_win.hide();
            }
        }
    });
}

/// Быстрая проверка DNS-доступности хоста, чтобы при отсутствии интернета сразу показать понятную ошибку
async fn check_host_dns(url: &Url) -> Result<(), String> {
    let en = crate::i18n::runtime_is_en();
    let Some(host) = url.host_str().map(str::to_string) else {
        return Err(if en {
            "Invalid website URL"
        } else {
            "Некорректный адрес сайта"
        }
        .to_string());
    };
    let port = url.port_or_known_default().unwrap_or(443);

    let res = tauri::async_runtime::spawn_blocking(move || {
        (host.as_str(), port)
            .to_socket_addrs()
            .map(|mut iter| iter.next().is_some())
            .unwrap_or(false)
    })
    .await
    .unwrap_or(false);

    if res {
        Ok(())
    } else {
        Err(if en {
            "No network connection or failed to resolve host. Check your internet/VPN."
        } else {
            "Нет подключения к сети или не удалось разрешить адрес сайта. Проверьте интернет/VPN."
        }
        .to_string())
    }
}

/// Запускает 15-секундный сторожевой таймер: если сайт завис (например, заблокирован провайдером),
/// прячет пустое окно и показывает понятное сообщение с кнопками «Повторить» и «Открыть в браузере»
fn spawn_load_watchdog(app: AppHandle, provider_id: String, provider_name: String, seq: u64) {
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_secs(15));
        let en = crate::i18n::app_is_en(&app);
        let should_error = app
            .try_state::<ChatState>()
            .and_then(|s| {
                let mut g = s.inner.lock().ok()?;
                let rt = g.providers.get_mut(&provider_id)?;
                if rt.load_seq == seq && rt.status == "loading" && !rt.ever_ready {
                    let msg = if en {
                        format!(
                            "{provider_name} is not responding. You may be offline or the site is restricted — check your VPN or open in browser."
                        )
                    } else {
                        format!(
                            "{provider_name} не отвечает. Возможно, нет сети или сайт ограничен провайдером — проверьте VPN или откройте в браузере."
                        )
                    };
                    rt.status = "error".to_string();
                    rt.error_message = Some(msg.clone());
                    Some((rt.current_url.clone(), msg))
                } else {
                    None
                }
            });

        if let Some((cur_url, msg)) = should_error {
            sync_window_visibility_on_main(&app, None, None);
            emit_status(
                &app,
                &ChatStatusPayload {
                    provider_id,
                    status: "error".to_string(),
                    message: Some(msg),
                    current_url: Some(cur_url),
                },
            );
        }
    });
}

/// Лениво создаёт WebviewWindow для провайдера при первом открытии его подвкладки
async fn ensure_provider_window(
    app: &AppHandle,
    provider: &ChatProviderConfig,
    rect: ChatRect,
) -> Result<(String, bool), String> {
    let label = provider_window_label(&provider.id);

    if app.get_webview_window(&label).is_some() {
        let is_ready = app
            .try_state::<ChatState>()
            .and_then(|s| {
                s.inner
                    .lock()
                    .ok()
                    .and_then(|g| g.providers.get(&provider.id).map(|p| p.status == "ready" || p.ever_ready))
            })
            .unwrap_or(true);
        return Ok((label, is_ready));
    }

    let en = crate::i18n::app_is_en(app);
    let parsed_url = Url::parse(&provider.url).map_err(|e| {
        if en {
            format!("Invalid provider URL {}: {e}", provider.name)
        } else {
            format!("Некорректный URL провайдера {}: {e}", provider.name)
        }
    })?;

    // Быстро проверяем DNS до создания тяжёлого WebView2, чтобы без сети не мигал белый/ошибочный экран
    if let Err(net_err) = check_host_dns(&parsed_url).await {
        if let Some(state) = app.try_state::<ChatState>() {
            if let Ok(mut g) = state.inner.lock() {
                g.providers.insert(
                    provider.id.clone(),
                    ProviderRuntime {
                        label: label.clone(),
                        base_url: provider.url.clone(),
                        current_url: provider.url.clone(),
                        status: "error".to_string(),
                        error_message: Some(net_err.clone()),
                        ever_ready: false,
                        load_seq: 1,
                    },
                );
            }
        }
        emit_status(
            app,
            &ChatStatusPayload {
                provider_id: provider.id.clone(),
                status: "error".to_string(),
                message: Some(net_err),
                current_url: Some(provider.url.clone()),
            },
        );
        return Ok((label, false));
    }

    let profile_dir = chat_webview_profile_dir();
    let _ = std::fs::create_dir_all(&profile_dir);

    let seq = {
        let state = app.state::<ChatState>();
        let mut g = state
            .inner
            .lock()
            .map_err(|_| "Failed to lock chat state".to_string())?;
        let next_seq = g
            .providers
            .get(&provider.id)
            .map(|p| p.load_seq + 1)
            .unwrap_or(1);
        g.providers.insert(
            provider.id.clone(),
            ProviderRuntime {
                label: label.clone(),
                base_url: provider.url.clone(),
                current_url: provider.url.clone(),
                status: "loading".to_string(),
                error_message: None,
                ever_ready: false,
                load_seq: next_seq,
            },
        );
        next_seq
    };

    emit_status(
        app,
        &ChatStatusPayload {
            provider_id: provider.id.clone(),
            status: "loading".to_string(),
            message: None,
            current_url: Some(provider.url.clone()),
        },
    );

    let app_for_load = app.clone();
    let pid_for_load = provider.id.clone();
    let pname_for_load = provider.name.clone();
    let label_for_load = label.clone();

    let builder = WebviewWindowBuilder::new(app, &label, WebviewUrl::External(parsed_url))
        .title(&provider.name)
        .inner_size(rect.width.max(320.0), rect.height.max(240.0))
        .decorations(false)
        .transparent(false)
        .shadow(false)
        .resizable(false)
        .skip_taskbar(true)
        .always_on_top(true)
        .focused(false)
        .visible(false)
        .background_color(Color(14, 16, 23, 255))
        .data_directory(profile_dir)
        .on_page_load(move |_webview, payload| {
            let url_str = payload.url().as_str().to_string();
            match payload.event() {
                PageLoadEvent::Started => {
                    let should_emit_loading = app_for_load
                        .try_state::<ChatState>()
                        .and_then(|s| {
                            let mut g = s.inner.lock().ok()?;
                            let rt = g.providers.get_mut(&pid_for_load)?;
                            if !is_webview_error_url(&url_str) {
                                rt.current_url = url_str.clone();
                            }
                            if !rt.ever_ready {
                                rt.status = "loading".to_string();
                                rt.error_message = None;
                                Some(true)
                            } else {
                                Some(false)
                            }
                        })
                        .unwrap_or(false);

                    if should_emit_loading {
                        emit_status(
                            &app_for_load,
                            &ChatStatusPayload {
                                provider_id: pid_for_load.clone(),
                                status: "loading".to_string(),
                                message: None,
                                current_url: Some(url_str),
                            },
                        );
                    }
                }
                PageLoadEvent::Finished => {
                    if is_webview_error_url(&url_str) {
                        let en_load = crate::i18n::app_is_en(&app_for_load);
                        let msg = if en_load {
                            format!(
                                "Failed to open {pname_for_load}: no network connection or the site is unavailable/blocked."
                            )
                        } else {
                            format!(
                                "Не удалось открыть {pname_for_load}: нет подключения к сети или сайт недоступен/заблокирован."
                            )
                        };
                        let saved_url = app_for_load
                            .try_state::<ChatState>()
                            .and_then(|s| {
                                let mut g = s.inner.lock().ok()?;
                                let rt = g.providers.get_mut(&pid_for_load)?;
                                rt.status = "error".to_string();
                                rt.error_message = Some(msg.clone());
                                rt.ever_ready = false;
                                Some(rt.current_url.clone())
                            });

                        sync_window_visibility_on_main(&app_for_load, None, None);
                        emit_status(
                            &app_for_load,
                            &ChatStatusPayload {
                                provider_id: pid_for_load.clone(),
                                status: "error".to_string(),
                                message: Some(msg),
                                current_url: saved_url,
                            },
                        );
                    } else {
                        let show_now = app_for_load
                            .try_state::<ChatState>()
                            .and_then(|s| {
                                let mut g = s.inner.lock().ok()?;
                                let active_match =
                                    g.panel_visible && g.active_provider.as_deref() == Some(&pid_for_load);
                                let last_rect = g.last_rect;
                                if let Some(rt) = g.providers.get_mut(&pid_for_load) {
                                    rt.current_url = url_str.clone();
                                    rt.status = "ready".to_string();
                                    rt.error_message = None;
                                    rt.ever_ready = true;
                                }
                                Some((active_match, last_rect))
                            });

                        emit_status(
                            &app_for_load,
                            &ChatStatusPayload {
                                provider_id: pid_for_load.clone(),
                                status: "ready".to_string(),
                                message: None,
                                current_url: Some(url_str),
                            },
                        );

                        if let Some((true, Some(r))) = show_now {
                            sync_window_visibility_on_main(
                                &app_for_load,
                                Some(label_for_load.clone()),
                                Some(r),
                            );
                        }
                    }
                }
            }
        });

    let en = crate::i18n::app_is_en(&app);
    builder.build().map_err(|e| {
        if en {
            format!("Failed to create chat window {}: {e}", provider.name)
        } else {
            format!("Не удалось создать окно чата {}: {e}", provider.name)
        }
    })?;

    spawn_load_watchdog(app.clone(), provider.id.clone(), provider.name.clone(), seq);
    Ok((label, false))
}

/// Tauri-команда: открыть/показать подвкладку провайдера в заданном прямоугольнике хоста
#[tauri::command]
pub async fn show_chat_webview(
    app: AppHandle,
    state: State<'_, ChatState>,
    provider_id: String,
    rect: ChatRect,
) -> Result<ChatStatusPayload, String> {
    let en = crate::i18n::app_is_en(&app);
    let provider = find_provider_config(&app, &provider_id).ok_or_else(|| {
        if en {
            format!("Provider '{provider_id}' not found in config.json")
        } else {
            format!("Провайдер '{provider_id}' не найден в config.json")
        }
    })?;

    {
        let mut g = state
            .inner
            .lock()
            .map_err(|_| "Failed to lock chat state".to_string())?;
        g.active_provider = Some(provider_id.clone());
        g.panel_visible = true;
        g.last_rect = Some(rect);
    }

    let (label, is_ready) = ensure_provider_window(&app, &provider, rect).await?;

    // Проверяем, не закрыл ли пользователь остров пока создавалось окно
    let (still_visible_and_active, status_payload) = {
        let g = state
            .inner
            .lock()
            .map_err(|_| "Failed to lock chat state".to_string())?;
        let active_match =
            g.panel_visible && g.active_provider.as_deref() == Some(provider_id.as_str());
        let rt = g.providers.get(&provider_id);
        let payload = ChatStatusPayload {
            provider_id: provider_id.clone(),
            status: rt.map(|r| r.status.clone()).unwrap_or_else(|| "loading".to_string()),
            message: rt.and_then(|r| r.error_message.clone()),
            current_url: rt
                .map(|r| r.current_url.clone())
                .or_else(|| Some(provider.url.clone())),
        };
        (active_match, payload)
    };

    if still_visible_and_active && is_ready && status_payload.status != "error" {
        sync_window_visibility_on_main(&app, Some(label), Some(rect));
    } else {
        // Скрываем другие открытые подвкладки, оставляя видимой заглушку загрузки/ошибки
        sync_window_visibility_on_main(&app, None, None);
    }

    Ok(status_payload)
}

/// Tauri-команда: мгновенно скрыть все окна чата без перезагрузки страниц
#[tauri::command]
pub async fn hide_chat_webviews(app: AppHandle) -> Result<(), String> {
    let app_clone = app.clone();
    let _ = app.run_on_main_thread(move || {
        hide_all_chat_webviews_sync(&app_clone);
    });
    Ok(())
}

/// Tauri-команда: перейти по указанному URL внутри уже открытого встроенного webview (например, смена вида календаря)
#[tauri::command]
pub async fn navigate_chat_webview(
    app: AppHandle,
    state: State<'_, ChatState>,
    provider_id: String,
    url: String,
) -> Result<(), String> {
    let parsed = Url::parse(url.trim()).map_err(|e| format!("Invalid URL: {e}"))?;
    let label = provider_window_label(&provider_id);
    if let Some(win) = app.get_webview_window(&label) {
        if let Ok(mut g) = state.inner.lock() {
            if let Some(rt) = g.providers.get_mut(&provider_id) {
                rt.current_url = url.trim().to_string();
            }
        }
        win.navigate(parsed)
            .map_err(|e| format!("Failed to navigate webview: {e}"))?;
    }
    Ok(())
}

/// Tauri-команда: перезагрузить текущую страницу провайдера (или пересоздать после сетевой ошибки)
#[tauri::command]
pub async fn reload_chat_webview(
    app: AppHandle,
    state: State<'_, ChatState>,
    provider_id: String,
    rect: ChatRect,
) -> Result<(), String> {
    let en = crate::i18n::app_is_en(&app);
    let provider = find_provider_config(&app, &provider_id).ok_or_else(|| {
        if en {
            format!("Provider '{provider_id}' not found")
        } else {
            format!("Провайдер '{provider_id}' не найден")
        }
    })?;
    let label = provider_window_label(&provider_id);

    if let Some(win) = app.get_webview_window(&label) {
        let current_url = {
            let mut g = state
                .inner
                .lock()
                .map_err(|_| "Failed to lock chat state".to_string())?;
            g.active_provider = Some(provider_id.clone());
            g.panel_visible = true;
            g.last_rect = Some(rect);
            if let Some(rt) = g.providers.get_mut(&provider_id) {
                rt.load_seq += 1;
                let seq = rt.load_seq;
                rt.status = "loading".to_string();
                rt.error_message = None;
                rt.ever_ready = false;
                let url = if is_webview_error_url(&rt.current_url) || rt.current_url.is_empty() {
                    rt.base_url.clone()
                } else {
                    rt.current_url.clone()
                };
                Some((url, seq))
            } else {
                None
            }
        };

        let (target_url, seq) = current_url.unwrap_or_else(|| (provider.url.clone(), 1));
        if let Ok(parsed) = Url::parse(&target_url) {
            if let Err(net_err) = check_host_dns(&parsed).await {
                if let Ok(mut g) = state.inner.lock() {
                    if let Some(rt) = g.providers.get_mut(&provider_id) {
                        rt.status = "error".to_string();
                        rt.error_message = Some(net_err.clone());
                    }
                }
                sync_window_visibility_on_main(&app, None, None);
                emit_status(
                    &app,
                    &ChatStatusPayload {
                        provider_id,
                        status: "error".to_string(),
                        message: Some(net_err),
                        current_url: Some(target_url),
                    },
                );
                return Ok(());
            }
            emit_status(
                &app,
                &ChatStatusPayload {
                    provider_id: provider_id.clone(),
                    status: "loading".to_string(),
                    message: None,
                    current_url: Some(target_url),
                },
            );
            sync_window_visibility_on_main(&app, None, None);
            let _ = win.navigate(parsed);
            spawn_load_watchdog(app.clone(), provider_id, provider.name, seq);
            return Ok(());
        }
    }

    // Если окна ещё не было (например, первый старт упал по DNS) — создаём с нуля
    let _ = show_chat_webview(app, state, provider_id, rect).await?;
    Ok(())
}

/// Tauri-команда: открыть новый чат (переход на базовый URL провайдера)
#[tauri::command]
pub async fn new_chat_webview(
    app: AppHandle,
    state: State<'_, ChatState>,
    provider_id: String,
    rect: ChatRect,
) -> Result<(), String> {
    let en = crate::i18n::app_is_en(&app);
    let provider = find_provider_config(&app, &provider_id).ok_or_else(|| {
        if en {
            format!("Provider '{provider_id}' not found")
        } else {
            format!("Провайдер '{provider_id}' не найден")
        }
    })?;
    let label = provider_window_label(&provider_id);

    if let Some(win) = app.get_webview_window(&label) {
        let parsed = Url::parse(&provider.url).map_err(|e| {
            if en {
                format!("Invalid URL {}: {e}", provider.url)
            } else {
                format!("Некорректный URL {}: {e}", provider.url)
            }
        })?;
        if let Ok(mut g) = state.inner.lock() {
            g.active_provider = Some(provider_id.clone());
            g.panel_visible = true;
            g.last_rect = Some(rect);
            if let Some(rt) = g.providers.get_mut(&provider_id) {
                rt.current_url = provider.url.clone();
                rt.status = "ready".to_string();
                rt.error_message = None;
            }
        }
        let _ = win.navigate(parsed);
        sync_window_visibility_on_main(&app, Some(label), Some(rect));
        return Ok(());
    }

    let _ = show_chat_webview(app, state, provider_id, rect).await?;
    Ok(())
}

/// Tauri-команда: вставить текст из системного буфера в поле ввода открытого ИИ-чата
#[tauri::command]
pub async fn paste_clipboard_into_chat(
    app: AppHandle,
    provider_id: String,
) -> Result<String, String> {
    let en = crate::i18n::app_is_en(&app);
    let Some(clip_text) = read_clipboard_text_now()? else {
        return Err(if en {
            "Clipboard has no text"
        } else {
            "В буфере обмена нет текста"
        }
        .to_string());
    };
    let label = provider_window_label(&provider_id);
    let Some(win) = app.get_webview_window(&label) else {
        return Err(if en {
            "Chat is not loaded yet"
        } else {
            "Чат ещё не загружен"
        }
        .to_string());
    };

    let json_text = serde_json::to_string(&clip_text)
        .map_err(|e| format!("Serialize clipboard text failed: {e}"))?;

    // Универсальный скрипт вставки для ChatGPT (#prompt-textarea / contenteditable),
    // Gemini (rich-textarea / ql-editor) и DeepSeek (textarea)
    let js = format!(
        r#"(function() {{
  const text = {json_text};
  const selectors = [
    '#prompt-textarea',
    'rich-textarea [contenteditable="true"]',
    '.ql-editor[contenteditable="true"]',
    'div[contenteditable="true"][role="textbox"]',
    'textarea[placeholder]',
    'textarea',
    'div[contenteditable="true"]'
  ];
  let el = document.activeElement;
  const isEditable = (node) => node && (
    node.tagName === 'TEXTAREA' ||
    (node.tagName === 'INPUT' && node.type === 'text') ||
    node.isContentEditable
  );
  if (!isEditable(el)) {{
    el = null;
    for (const sel of selectors) {{
      const found = document.querySelector(sel);
      if (found) {{ el = found; break; }}
    }}
  }}
  if (!el) return;
  el.focus();
  if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') {{
    const proto = el.tagName === 'TEXTAREA'
      ? window.HTMLTextAreaElement.prototype
      : window.HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;
    const nextVal = el.value.slice(0, start) + text + el.value.slice(end);
    if (setter) setter.call(el, nextVal);
    else el.value = nextVal;
    const pos = start + text.length;
    try {{ el.setSelectionRange(pos, pos); }} catch (_) {{}}
    el.dispatchEvent(new Event('input', {{ bubbles: true }}));
  }} else if (el.isContentEditable) {{
    const ok = document.execCommand && document.execCommand('insertText', false, text);
    if (!ok) {{
      el.textContent = (el.textContent || '') + text;
      el.dispatchEvent(new Event('input', {{ bubbles: true }}));
    }}
  }}
}})();"#,
    );

    win.eval(&js).map_err(|e| {
        if en {
            format!("Failed to paste text into chat: {e}")
        } else {
            format!("Не удалось вставить текст в чат: {e}")
        }
    })?;

    let preview: String = clip_text.trim().chars().take(36).collect();
    Ok(preview)
}

/// Tauri-команда: открыть текущий URL чата во внешнем браузере Windows
#[tauri::command]
pub async fn open_chat_in_browser(
    app: AppHandle,
    state: State<'_, ChatState>,
    provider_id: String,
) -> Result<(), String> {
    let en = crate::i18n::app_is_en(&app);
    let provider = find_provider_config(&app, &provider_id).ok_or_else(|| {
        if en {
            format!("Provider '{provider_id}' not found")
        } else {
            format!("Провайдер '{provider_id}' не найден")
        }
    })?;

    let url = state
        .inner
        .lock()
        .ok()
        .and_then(|g| g.providers.get(&provider_id).map(|r| r.current_url.clone()))
        .filter(|u| !u.is_empty() && !is_webview_error_url(u))
        .unwrap_or(provider.url);

    crate::modules::screenshot::open_external_target(url).await
}
