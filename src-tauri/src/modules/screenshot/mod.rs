pub mod capture;
pub mod hotkey;
pub mod ocr;
pub mod qr;

use crate::modules::clipboard::storage::{decode_png_bytes_to_rgba, now_millis};
use crate::modules::clipboard::win32::{write_rgba_to_clipboard, write_text_to_clipboard};
use crate::modules::clipboard::{
    add_rgba_image_to_history_silent, add_text_to_history_silent,
};
use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use capture::{
    capture_virtual_screen_hidden, crop_rgba, save_png_to_pictures_island,
    show_island_no_activate, CapturedScreen,
};
use serde::Serialize;
use std::collections::HashMap;
use std::path::Path;
use std::sync::Mutex;
use std::time::Duration;
use tauri::{ipc::Response, AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindowBuilder};

#[cfg(windows)]
use windows::Win32::{
    Foundation::HWND,
    UI::WindowsAndMessaging::{
        GetWindowLongPtrW, SetForegroundWindow, SetWindowLongPtrW, SetWindowPos, GWL_EXSTYLE,
        HWND_TOPMOST, SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_SHOWWINDOW, WS_EX_APPWINDOW,
        WS_EX_TOOLWINDOW,
    },
};

/// Буфер замороженного кадра на время работы оверлея (очищается сразу после закрытия)
#[derive(Default)]
pub struct ScreenshotState {
    pub screen: Mutex<Option<CapturedScreen>>,
}

/// Буфер картинок для закреплённых поверх экрана окон (`pin-*`)
#[derive(Default)]
pub struct PinImageState {
    pub images: Mutex<HashMap<String, Vec<u8>>>,
}

#[derive(Debug, Clone, Serialize)]
pub struct OverlayMetadata {
    pub vx: i32,
    pub vy: i32,
    pub width: u32,
    pub height: u32,
}

#[derive(Debug, Clone, Serialize)]
pub struct ScreenshotToastPayload {
    pub title: String,
    pub subtitle: Option<String>,
    pub open_path: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct OcrResultPayload {
    pub text: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct QrResultPayload {
    pub text: String,
    pub is_url: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct ColorPickedPayload {
    pub hex: String,
    pub rgb: String,
}

/// Небольшая асинхронная пауза, чтобы фронтенд острова успел обработать событие до показа окна
async fn yield_for_island_event_ms(ms: u64) {
    let _ = tauri::async_runtime::spawn_blocking(move || {
        std::thread::sleep(Duration::from_millis(ms));
    })
    .await;
}

/// Мгновенно прячет окно оверлея (без уничтожения и без преждевременного показа острова)
fn hide_overlay_window(app: &AppHandle) {
    let app_clone = app.clone();
    let _ = app.run_on_main_thread(move || {
        if let Some(win) = app_clone.get_webview_window("screenshot-overlay") {
            let _ = win.hide();
        }
    });
}

/// Захватывает виртуальный экран (скрывая остров) и открывает полноэкранный оверлей нужного режима
pub async fn open_overlay_async(app: AppHandle, tool: String) -> Result<(), String> {
    if let Some(existing) = app.get_webview_window("screenshot-overlay") {
        let _ = existing.destroy();
    }

    let app_for_capture = app.clone();
    let captured = tauri::async_runtime::spawn_blocking(move || -> Result<CapturedScreen, String> {
        capture_virtual_screen_hidden(&app_for_capture, false)
    })
    .await
    .map_err(|e| format!("Capture task failed: {e}"))??;

    let vx = captured.vx;
    let vy = captured.vy;
    let vw = captured.width as i32;
    let vh = captured.height as i32;

    if let Some(state) = app.try_state::<ScreenshotState>() {
        if let Ok(mut guard) = state.screen.lock() {
            *guard = Some(captured);
        }
    }

    let safe_tool = match tool.as_str() {
        "ocr" | "qr" | "picker" | "record" => tool,
        _ => "region".to_string(),
    };
    let url = format!("index.html?mode=overlay&tool={safe_tool}");

    let overlay = WebviewWindowBuilder::new(&app, "screenshot-overlay", WebviewUrl::App(url.into()))
        .title("Win Island Overlay")
        .visible(false)
        .decorations(false)
        .transparent(true)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        .shadow(false)
        .focused(true)
        .build()
        .map_err(|e| {
            cleanup_overlay_state(&app);
            if crate::i18n::app_is_en(&app) {
                format!("Failed to create overlay window: {e}")
            } else {
                format!("Не удалось создать окно оверлея: {e}")
            }
        })?;

    #[cfg(windows)]
    {
        let app_clone = app.clone();
        let _ = app.run_on_main_thread(move || {
            if let Some(win) = app_clone.get_webview_window("screenshot-overlay") {
                if let Ok(raw_hwnd) = win.hwnd() {
                    let hwnd = HWND(raw_hwnd.0 as *mut core::ffi::c_void);
                    unsafe {
                        let mut ex_style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
                        ex_style |= WS_EX_TOOLWINDOW.0 as isize;
                        ex_style &= !(WS_EX_APPWINDOW.0 as isize);
                        SetWindowLongPtrW(hwnd, GWL_EXSTYLE, ex_style);

                        let _ = SetWindowPos(
                            hwnd,
                            HWND_TOPMOST,
                            vx,
                            vy,
                            vw,
                            vh,
                            SWP_FRAMECHANGED | SWP_SHOWWINDOW,
                        );
                        let _ = SetForegroundWindow(hwnd);
                    }
                }
            }
        });
        let _ = overlay;
    }
    #[cfg(not(windows))]
    let _ = (vx, vy, vw, vh, overlay);

    Ok(())
}

/// Закрывает окно оверлея (если оно открыто) и гарантированно освобождает память кадра
pub fn close_overlay_and_restore(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("screenshot-overlay") {
        let _ = win.destroy();
    }
    cleanup_overlay_state(app);
}

/// Очищает захваченный буфер экрана и возвращает видимость острова без перехвата фокуса
pub fn cleanup_overlay_state(app: &AppHandle) {
    if let Some(state) = app.try_state::<ScreenshotState>() {
        if let Ok(mut guard) = state.screen.lock() {
            *guard = None;
        }
    }
    show_island_no_activate(app);
}

/// Освобождает PNG-буфер закрытого закреплённого окна
pub fn remove_pin_image(app: &AppHandle, label: &str) {
    if let Some(state) = app.try_state::<PinImageState>() {
        if let Ok(mut guard) = state.images.lock() {
            guard.remove(label);
        }
    }
}

#[tauri::command]
pub async fn start_screenshot_overlay(app: AppHandle, tool: String) -> Result<(), String> {
    open_overlay_async(app, tool).await
}

#[tauri::command]
pub async fn close_screenshot_overlay(app: AppHandle) {
    let _ = app.emit("island:force-collapse", ());
    yield_for_island_event_ms(25).await;
    close_overlay_and_restore(&app);
}

#[tauri::command]
pub fn get_overlay_metadata(
    app: AppHandle,
    state: State<'_, ScreenshotState>,
) -> Result<OverlayMetadata, String> {
    let guard = state
        .screen
        .lock()
        .map_err(|_| "Failed to lock screenshot state".to_string())?;
    let screen = guard.as_ref().ok_or_else(|| {
        crate::i18n::tr_app(
            &app,
            "Снимок экрана уже очищен",
            "Screenshot buffer has already been cleared",
        )
        .to_string()
    })?;
    Ok(OverlayMetadata {
        vx: screen.vx,
        vy: screen.vy,
        width: screen.width,
        height: screen.height,
    })
}

#[tauri::command]
pub fn get_overlay_screenshot(
    app: AppHandle,
    state: State<'_, ScreenshotState>,
) -> Result<Response, String> {
    let guard = state
        .screen
        .lock()
        .map_err(|_| "Failed to lock screenshot state".to_string())?;
    let screen = guard.as_ref().ok_or_else(|| {
        crate::i18n::tr_app(&app, "Снимок экрана отсутствует", "Screenshot is missing").to_string()
    })?;
    Ok(Response::new(screen.png_bytes.clone()))
}

#[tauri::command]
pub async fn complete_screenshot_region(
    app: AppHandle,
    state: State<'_, ScreenshotState>,
    pin_state: State<'_, PinImageState>,
    action: String,
    png_base64: String,
    crop_x: i32,
    crop_y: i32,
    crop_w: u32,
    crop_h: u32,
) -> Result<(), String> {
    // Сразу прячем оверлей и запоминаем смещение виртуального экрана
    hide_overlay_window(&app);

    let (vx, vy) = state
        .screen
        .lock()
        .ok()
        .and_then(|mut g| g.take().map(|s| (s.vx, s.vy)))
        .unwrap_or((0, 0));

    let clean_b64 = png_base64
        .split(',')
        .next_back()
        .unwrap_or(&png_base64)
        .trim()
        .to_string();

    let en = crate::i18n::app_is_en(&app);
    let png_bytes = tauri::async_runtime::spawn_blocking(move || {
        BASE64.decode(clean_b64).map_err(|e| {
            if en {
                format!("Invalid PNG from editor: {e}")
            } else {
                format!("Некорректный PNG от редактора: {e}")
            }
        })
    })
    .await
    .map_err(|e| format!("PNG decode task failed: {e}"))??;

    match action.as_str() {
        "copy" => {
            let (w, h, rgba) = tauri::async_runtime::spawn_blocking(move || {
                decode_png_bytes_to_rgba(&png_bytes)
            })
            .await
            .map_err(|e| format!("Decode task failed: {e}"))??;

            write_rgba_to_clipboard(w, h, &rgba, true)?;
            let _ = add_rgba_image_to_history_silent(&app, w, h, &rgba);

            // Сначала переводим остров в состояние notification, затем показываем окно
            let _ = app.emit(
                "island:screenshot-toast",
                ScreenshotToastPayload {
                    title: if en {
                        "Screenshot copied"
                    } else {
                        "Скриншот скопирован"
                    }
                    .to_string(),
                    subtitle: Some(format!("{w} × {h} px")),
                    open_path: None,
                },
            );
            yield_for_island_event_ms(40).await;
            close_overlay_and_restore(&app);
        }
        "to_island" => {
            let (w, h, rgba) = tauri::async_runtime::spawn_blocking(move || {
                decode_png_bytes_to_rgba(&png_bytes)
            })
            .await
            .map_err(|e| format!("Decode task failed: {e}"))??;

            write_rgba_to_clipboard(w, h, &rgba, true)?;
            add_rgba_image_to_history_silent(&app, w, h, &rgba)?;

            let _ = app.emit(
                "island:screenshot-toast",
                ScreenshotToastPayload {
                    title: if en {
                        "Saved to Island clipboard"
                    } else {
                        "Отправлено в буфер острова"
                    }
                    .to_string(),
                    subtitle: Some(format!("{w} × {h} px")),
                    open_path: None,
                },
            );
            yield_for_island_event_ms(40).await;
            close_overlay_and_restore(&app);
        }
        "save" => {
            let saved_path = tauri::async_runtime::spawn_blocking(move || {
                save_png_to_pictures_island(&png_bytes)
            })
            .await
            .map_err(|e| format!("Save task failed: {e}"))??;

            let file_name = Path::new(&saved_path)
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or("Screenshot.png")
                .to_string();

            // Сначала отправляем тост с кнопкой «Открыть», ждём 40 мс и только потом возвращаем окно острова
            let _ = app.emit(
                "island:screenshot-toast",
                ScreenshotToastPayload {
                    title: if en {
                        "Screenshot saved"
                    } else {
                        "Скриншот сохранён"
                    }
                    .to_string(),
                    subtitle: Some(file_name),
                    open_path: Some(saved_path),
                },
            );
            yield_for_island_event_ms(40).await;
            close_overlay_and_restore(&app);
        }
        "pin" => {
            let label = format!("pin-{}", now_millis());
            if let Ok(mut guard) = pin_state.images.lock() {
                guard.insert(label.clone(), png_bytes);
            }

            let _ = app.emit("island:force-collapse", ());
            yield_for_island_event_ms(25).await;
            close_overlay_and_restore(&app);
            yield_for_island_event_ms(35).await;

            let win_w = crop_w.max(32) as i32;
            let win_h = crop_h.max(32) as i32;
            let url = format!("index.html?mode=pin&id={label}");

            // Создаём окно из async-потока Tokio (без deadlock главного UI-потока WebView2)
            let pin_win =
                WebviewWindowBuilder::new(&app, &label, WebviewUrl::App(url.into()))
                    .title("Win Island Pin")
                    .visible(false)
                    .decorations(false)
                    .transparent(true)
                    .always_on_top(true)
                    .skip_taskbar(true)
                    .resizable(false)
                    .shadow(true)
                    .focused(false)
                    .build()
                    .map_err(|e| {
                        remove_pin_image(&app, &label);
                        if en {
                            format!("Failed to create pin window: {e}")
                        } else {
                            format!("Не удалось создать окно закрепления: {e}")
                        }
                    })?;

            #[cfg(windows)]
            {
                let app_clone = app.clone();
                let label_clone = label.clone();
                let _ = app.run_on_main_thread(move || {
                    if let Some(win) = app_clone.get_webview_window(&label_clone) {
                        if let Ok(raw_hwnd) = win.hwnd() {
                            let hwnd = HWND(raw_hwnd.0 as *mut core::ffi::c_void);
                            unsafe {
                                let mut ex_style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
                                ex_style |= WS_EX_TOOLWINDOW.0 as isize;
                                ex_style &= !(WS_EX_APPWINDOW.0 as isize);
                                SetWindowLongPtrW(hwnd, GWL_EXSTYLE, ex_style);

                                let _ = SetWindowPos(
                                    hwnd,
                                    HWND_TOPMOST,
                                    vx + crop_x,
                                    vy + crop_y,
                                    win_w,
                                    win_h,
                                    SWP_FRAMECHANGED | SWP_NOACTIVATE | SWP_SHOWWINDOW,
                                );
                            }
                        }
                    }
                });
                let _ = pin_win;
            }
            #[cfg(not(windows))]
            let _ = (vx, vy, win_w, win_h, pin_win);
        }
        _ => {
            let _ = app.emit("island:force-collapse", ());
            yield_for_island_event_ms(25).await;
            close_overlay_and_restore(&app);
            return Err(if en {
                format!("Unknown screenshot action: {action}")
            } else {
                format!("Неизвестное действие скриншота: {action}")
            });
        }
    }

    Ok(())
}

#[tauri::command]
pub fn get_pinned_image(
    app: AppHandle,
    state: State<'_, PinImageState>,
    id: String,
) -> Result<Response, String> {
    let guard = state
        .images
        .lock()
        .map_err(|_| "Failed to lock pin state".to_string())?;
    let bytes = guard.get(&id).ok_or_else(|| {
        crate::i18n::tr_app(
            &app,
            "Закреплённое изображение не найдено",
            "Pinned image not found",
        )
        .to_string()
    })?;
    Ok(Response::new(bytes.clone()))
}

#[tauri::command]
pub async fn close_pin_window(app: AppHandle, label: String) {
    remove_pin_image(&app, &label);
    if let Some(win) = app.get_webview_window(&label) {
        let _ = win.destroy();
    }
}

#[tauri::command]
pub async fn run_ocr_selection(
    app: AppHandle,
    state: State<'_, ScreenshotState>,
    x: i32,
    y: i32,
    w: u32,
    h: u32,
) -> Result<(), String> {
    let (cw, ch, rgba) = {
        let mut guard = state
            .screen
            .lock()
            .map_err(|_| "Failed to lock screenshot state".to_string())?;
        let screen = guard.take().ok_or_else(|| {
            crate::i18n::tr_app(&app, "Снимок экрана отсутствует", "Screenshot is missing")
                .to_string()
        })?;
        crop_rgba(&screen, x, y, w, h)?
    };

    // Сразу прячем оверлей, но остров НЕ показываем до завершения OCR и отправки тоста
    hide_overlay_window(&app);

    let text = tauri::async_runtime::spawn_blocking(move || ocr::recognize_rgba_text(cw, ch, &rgba))
        .await
        .map_err(|e| format!("OCR task failed: {e}"))??;

    let clean = text.trim().to_string();
    if !clean.is_empty() {
        write_text_to_clipboard(&clean)?;
        add_text_to_history_silent(&app, clean.clone());
    }

    let _ = app.emit("island:ocr-result", OcrResultPayload { text: clean });
    yield_for_island_event_ms(40).await;
    close_overlay_and_restore(&app);
    Ok(())
}

/// Определяет, является ли строка ссылкой (включая домены без схемы вроде google.com)
fn is_probable_url(text: &str) -> bool {
    let trimmed = text.trim();
    if trimmed.is_empty() || trimmed.contains(char::is_whitespace) || trimmed.contains('\\') {
        return false;
    }
    let lower = trimmed.to_lowercase();
    if lower.starts_with("https://")
        || lower.starts_with("http://")
        || lower.starts_with("www.")
    {
        return true;
    }
    if lower.contains('@') {
        return false;
    }
    let host = lower.split('/').next().unwrap_or("");
    let host = host.split(':').next().unwrap_or("");
    if host.starts_with('.') || host.ends_with('.') || !host.contains('.') {
        return false;
    }
    let valid_chars = host
        .bytes()
        .all(|b| b.is_ascii_alphanumeric() || b == b'.' || b == b'-');
    if !valid_chars {
        return false;
    }
    let tld = host.rsplit('.').next().unwrap_or("");
    (2..=12).contains(&tld.len()) && tld.bytes().all(|b| b.is_ascii_alphabetic())
}

#[tauri::command]
pub async fn run_qr_selection(
    app: AppHandle,
    state: State<'_, ScreenshotState>,
    region: Option<[i32; 4]>,
) -> Result<(), String> {
    let (cw, ch, rgba) = {
        let mut guard = state
            .screen
            .lock()
            .map_err(|_| "Failed to lock screenshot state".to_string())?;
        let screen = guard.take().ok_or_else(|| {
            crate::i18n::tr_app(&app, "Снимок экрана отсутствует", "Screenshot is missing")
                .to_string()
        })?;
        if let Some([rx, ry, rw, rh]) = region {
            if rw > 4 && rh > 4 {
                crop_rgba(&screen, rx, ry, rw as u32, rh as u32)?
            } else {
                (screen.width, screen.height, screen.rgba)
            }
        } else {
            (screen.width, screen.height, screen.rgba)
        }
    };

    // Сразу прячем оверлей, но остров возвращаем только ПОСЛЕ декодирования QR и показа уведомления
    hide_overlay_window(&app);

    let decoded =
        tauri::async_runtime::spawn_blocking(move || qr::decode_qr_from_rgba(cw, ch, &rgba))
            .await
            .map_err(|e| format!("QR task failed: {e}"))?;

    if let Some(ref text) = decoded {
        write_text_to_clipboard(text)?;
        add_text_to_history_silent(&app, text.clone());
        let is_url = is_probable_url(text);
        let _ = app.emit(
            "island:qr-result",
            QrResultPayload {
                text: text.clone(),
                is_url,
            },
        );
    } else {
        let _ = app.emit(
            "island:qr-result",
            QrResultPayload {
                text: String::new(),
                is_url: false,
            },
        );
    }

    yield_for_island_event_ms(40).await;
    close_overlay_and_restore(&app);
    Ok(())
}

#[tauri::command]
pub async fn complete_color_picker(app: AppHandle, r: u8, g: u8, b: u8) -> Result<(), String> {
    hide_overlay_window(&app);
    let hex = format!("#{r:02X}{g:02X}{b:02X}");
    let rgb = format!("RGB({r}, {g}, {b})");
    write_text_to_clipboard(&hex)?;
    add_text_to_history_silent(&app, hex.clone());
    let _ = app.emit("island:color-picked", ColorPickedPayload { hex, rgb });
    yield_for_island_event_ms(40).await;
    close_overlay_and_restore(&app);
    Ok(())
}

#[tauri::command]
pub async fn open_external_target(target: String) -> Result<(), String> {
    let trimmed = target.trim().to_string();
    if trimmed.is_empty() {
        return Err(crate::i18n::pick("Пустой адрес", "Empty URL or path").to_string());
    }
    let normalized = if !Path::new(&trimmed).exists()
        && !trimmed.contains("://")
        && is_probable_url(&trimmed)
    {
        format!("https://{trimmed}")
    } else {
        trimmed
    };
    tauri::async_runtime::spawn_blocking(move || {
        crate::modules::launcher::actions::open_shell_item(&normalized)
    })
    .await
    .map_err(|e| format!("Open target task failed: {e}"))?
}
