use crate::modules::clipboard::{add_rgba_image_to_history_silent, win32::write_rgba_to_clipboard};
use crate::modules::clipboard::storage::encode_rgba_png;
use std::fs;
use std::mem::size_of;
use std::path::PathBuf;
use std::sync::mpsc;
use std::thread;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};

#[cfg(windows)]
use windows::Win32::{
    Foundation::{HWND, SYSTEMTIME},
    Graphics::{
        Dwm::DwmFlush,
        Gdi::{
            BitBlt, CreateCompatibleBitmap, CreateCompatibleDC, DeleteDC, DeleteObject, GetDC,
            GetDIBits, ReleaseDC, SelectObject, BITMAPINFO, BITMAPINFOHEADER, BI_RGB,
            DIB_RGB_COLORS, HGDIOBJ, SRCCOPY,
        },
    },
    System::SystemInformation::GetLocalTime,
    UI::WindowsAndMessaging::{
        GetSystemMetrics, SetWindowDisplayAffinity, SetWindowPos, ShowWindow, HWND_TOPMOST,
        SM_CXVIRTUALSCREEN, SM_CYVIRTUALSCREEN, SM_XVIRTUALSCREEN, SM_YVIRTUALSCREEN,
        SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SW_HIDE, SW_SHOWNOACTIVATE, WDA_EXCLUDEFROMCAPTURE,
        WDA_NONE,
    },
};

/// Замороженный снимок всего виртуального экрана на время работы оверлея
pub struct CapturedScreen {
    pub vx: i32,
    pub vy: i32,
    pub width: u32,
    pub height: u32,
    /// Сырые пиксели в формате RGBA8888 (top-down)
    pub rgba: Vec<u8>,
    /// Готовый PNG для быстрой бинарной передачи во фронтенд оверлея
    pub png_bytes: Vec<u8>,
}

/// Синхронно сворачивает и скрывает главное окно острова через главный поток и DWM,
/// чтобы даже раскрытое меню или DirectComposition WebView2 не попали в захват экрана
pub fn hide_island_for_capture(app: &AppHandle) {
    let _ = app.emit("island:force-collapse", ());

    #[cfg(windows)]
    {
        let app_clone = app.clone();
        let (tx, rx) = mpsc::sync_channel::<()>(1);
        let scheduled = app.run_on_main_thread(move || {
            crate::modules::chat::hide_all_chat_webviews_sync(&app_clone);
            if let Some(window) = app_clone.get_webview_window("island") {
                let _ = window.set_ignore_cursor_events(true);
                if let Ok(raw_hwnd) = window.hwnd() {
                    let hwnd = HWND(raw_hwnd.0 as *mut core::ffi::c_void);
                    unsafe {
                        // Не вызываем window.hide(): в tao/wry оно выставляет WindowFlags::VISIBLE=false
                        // и WebView2.SetIsVisible(false), из-за чего следующий set_ignore_cursor_events
                        // снова скрывает окно. Чистого Win32 SW_HIDE + WDA_EXCLUDEFROMCAPTURE достаточно.
                        let _ = SetWindowDisplayAffinity(hwnd, WDA_EXCLUDEFROMCAPTURE);
                        let _ = ShowWindow(hwnd, SW_HIDE);
                    }
                }
            }
            let _ = tx.send(());
        });

        if scheduled.is_ok() {
            let _ = rx.recv_timeout(Duration::from_millis(300));
        }

        // Ждём завершения композиции кадров DWM без острова
        unsafe {
            let _ = DwmFlush();
            let _ = DwmFlush();
        }
        thread::sleep(Duration::from_millis(120));
    }

    #[cfg(not(windows))]
    thread::sleep(Duration::from_millis(120));
}

/// Показывает главное окно острова обратно поверх всех окон без перехвата фокуса
pub fn show_island_no_activate(app: &AppHandle) {
    #[cfg(windows)]
    {
        let app_clone = app.clone();
        let _ = app.run_on_main_thread(move || {
            if let Some(window) = app_clone.get_webview_window("island") {
                if let Ok(raw_hwnd) = window.hwnd() {
                    let hwnd = HWND(raw_hwnd.0 as *mut core::ffi::c_void);
                    unsafe {
                        let _ = SetWindowDisplayAffinity(hwnd, WDA_NONE);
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
        });
    }
    #[cfg(not(windows))]
    let _ = app;
}

/// Снимает весь виртуальный экран (все мониторы с физическим разрешением) в RGBA8888 + PNG
#[cfg(windows)]
pub fn capture_virtual_screen() -> Result<CapturedScreen, String> {
    unsafe {
        let vx = GetSystemMetrics(SM_XVIRTUALSCREEN);
        let vy = GetSystemMetrics(SM_YVIRTUALSCREEN);
        let vw = GetSystemMetrics(SM_CXVIRTUALSCREEN);
        let vh = GetSystemMetrics(SM_CYVIRTUALSCREEN);

        if vw <= 0 || vh <= 0 {
            return Err("Invalid virtual screen dimensions".to_string());
        }

        let width = vw as u32;
        let height = vh as u32;

        let screen_dc = GetDC(None);
        if screen_dc.is_invalid() {
            return Err("Failed to acquire screen DC".to_string());
        }

        let mem_dc = CreateCompatibleDC(screen_dc);
        if mem_dc.is_invalid() {
            ReleaseDC(None, screen_dc);
            return Err("Failed to create memory DC".to_string());
        }

        let hbm = CreateCompatibleBitmap(screen_dc, vw, vh);
        if hbm.is_invalid() {
            let _ = DeleteDC(mem_dc);
            ReleaseDC(None, screen_dc);
            return Err("Failed to create compatible bitmap".to_string());
        }

        let old_obj = SelectObject(mem_dc, HGDIOBJ(hbm.0));
        let blt_ok = BitBlt(mem_dc, 0, 0, vw, vh, screen_dc, vx, vy, SRCCOPY).is_ok();
        SelectObject(mem_dc, old_obj);

        if !blt_ok {
            let _ = DeleteObject(HGDIOBJ(hbm.0));
            let _ = DeleteDC(mem_dc);
            ReleaseDC(None, screen_dc);
            return Err("BitBlt failed".to_string());
        }

        let pixels_size = (width as usize) * (height as usize) * 4;
        let mut bgra = vec![0u8; pixels_size];

        let mut bmi = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: vw,
                // Отрицательная высота = сразу top-down строки сверху вниз
                biHeight: -vh,
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB.0,
                biSizeImage: pixels_size as u32,
                ..Default::default()
            },
            ..Default::default()
        };

        let lines = GetDIBits(
            mem_dc,
            hbm,
            0,
            height,
            Some(bgra.as_mut_ptr() as *mut core::ffi::c_void),
            &mut bmi,
            DIB_RGB_COLORS,
        );

        let _ = DeleteObject(HGDIOBJ(hbm.0));
        let _ = DeleteDC(mem_dc);
        ReleaseDC(None, screen_dc);

        if lines == 0 {
            return Err("GetDIBits failed".to_string());
        }

        // Переставляем каналы BGRA -> RGBA и выставляем полную непрозрачность альфы
        let mut rgba = vec![255u8; pixels_size];
        for (src, dst) in bgra.chunks_exact(4).zip(rgba.chunks_exact_mut(4)) {
            dst[0] = src[2];
            dst[1] = src[1];
            dst[2] = src[0];
            dst[3] = 255;
        }

        let png_bytes = encode_rgba_png(&rgba, width, height)?;

        Ok(CapturedScreen {
            vx,
            vy,
            width,
            height,
            rgba,
            png_bytes,
        })
    }
}

#[cfg(not(windows))]
pub fn capture_virtual_screen() -> Result<CapturedScreen, String> {
    Err("Supported on Windows only".to_string())
}

/// Безопасно вырезает прямоугольник из захваченного виртуального экрана
pub fn crop_rgba(
    screen: &CapturedScreen,
    x: i32,
    y: i32,
    w: u32,
    h: u32,
) -> Result<(u32, u32, Vec<u8>), String> {
    if screen.width == 0 || screen.height == 0 {
        return Err("Empty captured screen".to_string());
    }

    let sx = x.clamp(0, screen.width as i32 - 1) as u32;
    let sy = y.clamp(0, screen.height as i32 - 1) as u32;
    let cw = w.min(screen.width.saturating_sub(sx));
    let ch = h.min(screen.height.saturating_sub(sy));

    if cw == 0 || ch == 0 {
        return Err(crate::i18n::pick("Выделена пустая область", "Selected region is empty").to_string());
    }

    let mut out = vec![0u8; (cw as usize) * (ch as usize) * 4];
    let row_bytes = (cw as usize) * 4;
    let src_stride = (screen.width as usize) * 4;

    for row in 0..ch as usize {
        let src_off = ((sy as usize) + row) * src_stride + (sx as usize) * 4;
        let dst_off = row * row_bytes;
        out[dst_off..dst_off + row_bytes].copy_from_slice(&screen.rgba[src_off..src_off + row_bytes]);
    }

    Ok((cw, ch, out))
}

/// Единая точка захвата виртуального экрана: полностью скрывает остров и при restore_after возвращает его
pub fn capture_virtual_screen_hidden(
    app: &AppHandle,
    restore_after: bool,
) -> Result<CapturedScreen, String> {
    hide_island_for_capture(app);
    let res = capture_virtual_screen();
    if restore_after || res.is_err() {
        show_island_no_activate(app);
    }
    res
}

/// Захватывает весь экран (скрывая остров), кладёт в системный буфер и историю острова
pub fn capture_fullscreen_to_clipboard(app: &AppHandle) -> Result<(u32, u32), String> {
    let screen = capture_virtual_screen_hidden(app, true)?;
    write_rgba_to_clipboard(screen.width, screen.height, &screen.rgba, true)?;
    let _ = add_rgba_image_to_history_silent(app, screen.width, screen.height, &screen.rgba);

    Ok((screen.width, screen.height))
}

/// Сохраняет PNG-файл в папку Pictures\Island и возвращает полный путь
pub fn save_png_to_pictures_island(png_bytes: &[u8]) -> Result<String, String> {
    let base_pictures = dirs::picture_dir()
        .or_else(|| dirs::home_dir().map(|h| h.join("Pictures")))
        .unwrap_or_else(|| PathBuf::from("."));
    let target_dir = base_pictures.join("Island");
    fs::create_dir_all(&target_dir).map_err(|e| {
        if crate::i18n::runtime_is_en() {
            format!("Failed to create Pictures\\Island folder: {e}")
        } else {
            format!("Не удалось создать папку Pictures\\Island: {e}")
        }
    })?;

    #[cfg(windows)]
    let (y, mo, d, h, mi, s, ms) = unsafe {
        let st: SYSTEMTIME = GetLocalTime();
        (
            st.wYear,
            st.wMonth,
            st.wDay,
            st.wHour,
            st.wMinute,
            st.wSecond,
            st.wMilliseconds,
        )
    };
    #[cfg(not(windows))]
    let (y, mo, d, h, mi, s, ms) = (2026u16, 1u16, 1u16, 0u16, 0u16, 0u16, 0u16);

    let mut path = target_dir.join(format!(
        "Screenshot_{y:04}-{mo:02}-{d:02}_{h:02}-{mi:02}-{s:02}.png"
    ));
    if path.exists() {
        path = target_dir.join(format!(
            "Screenshot_{y:04}-{mo:02}-{d:02}_{h:02}-{mi:02}-{s:02}_{ms:03}.png"
        ));
    }

    fs::write(&path, png_bytes).map_err(|e| {
        if crate::i18n::runtime_is_en() {
            format!("Failed to save PNG: {e}")
        } else {
            format!("Не удалось сохранить PNG: {e}")
        }
    })?;
    Ok(path.to_string_lossy().to_string())
}
