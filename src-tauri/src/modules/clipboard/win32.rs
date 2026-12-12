use crate::modules::clipboard::storage::{
    decode_png_to_rgba, detect_text_kind, fnv1a_hex, make_text_preview, make_thumbnail_data_url,
    now_millis, now_secs, save_image_png, ClipboardEntry,
};
use crate::settings::AppConfig;
use std::path::Path;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::thread;
use std::time::Duration;
use tauri::{AppHandle, Manager};

#[cfg(windows)]
use windows::{
    core::w,
    Win32::{
        Foundation::{HANDLE, HGLOBAL, HWND, LPARAM, LRESULT, WPARAM},
        Graphics::Gdi::{BITMAPINFOHEADER, BI_BITFIELDS, BI_RGB},
        System::{
            DataExchange::{
                AddClipboardFormatListener, CloseClipboard, EmptyClipboard, GetClipboardData,
                GetClipboardOwner, IsClipboardFormatAvailable, OpenClipboard,
                RegisterClipboardFormatW, SetClipboardData,
            },
            LibraryLoader::GetModuleHandleW,
            Memory::{GlobalAlloc, GlobalLock, GlobalSize, GlobalUnlock, GMEM_MOVEABLE},
            Threading::{
                OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_FORMAT,
                PROCESS_QUERY_LIMITED_INFORMATION,
            },
        },
        UI::{
            Input::KeyboardAndMouse::{
                SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_KEYUP,
                VIRTUAL_KEY, VK_CONTROL, VK_V,
            },
            Shell::DROPFILES,
            WindowsAndMessaging::{
                CreateWindowExW, DefWindowProcW, DispatchMessageW, GetForegroundWindow,
                GetMessageW, GetWindowThreadProcessId, RegisterClassW, TranslateMessage,
                HWND_MESSAGE, MSG, WINDOW_EX_STYLE, WINDOW_STYLE, WNDCLASSW,
            },
        },
    },
};

const WM_CLIPBOARDUPDATE: u32 = 0x031D;
const CF_DIB: u32 = 8;
const CF_UNICODETEXT: u32 = 13;
const CF_HDROP: u32 = 15;
const CF_DIBV5: u32 = 17;

/// Временная подавлялка захвата, чтобы обратная запись при клике/вставке не создавала лишних уведомлений
static SUPPRESS_CAPTURE_UNTIL_MS: AtomicU64 = AtomicU64::new(0);
static LISTENER_APP: Mutex<Option<AppHandle>> = Mutex::new(None);

#[cfg(windows)]
struct GuardFormats {
    exclude_monitor: u32,
    can_history: u32,
}

#[cfg(windows)]
static GUARD_FORMATS: Mutex<Option<GuardFormats>> = Mutex::new(None);

/// Подавляет захват событий буфера на duration_ms (используется при вставке из истории)
pub fn suppress_capture_for(duration_ms: u64) {
    let until = now_millis().saturating_add(duration_ms);
    SUPPRESS_CAPTURE_UNTIL_MS.store(until, Ordering::Relaxed);
}

fn is_capture_suppressed() -> bool {
    now_millis() < SUPPRESS_CAPTURE_UNTIL_MS.load(Ordering::Relaxed)
}

/// Запускает фоновый событийный слушатель буфера обмена Windows (AddClipboardFormatListener)
pub fn start_listener(app: AppHandle) {
    if let Ok(mut guard) = LISTENER_APP.lock() {
        *guard = Some(app);
    }

    #[cfg(windows)]
    thread::spawn(|| {
        unsafe {
            let fmt_exclude =
                RegisterClipboardFormatW(w!("ExcludeClipboardContentFromMonitorProcessing"));
            let fmt_history = RegisterClipboardFormatW(w!("CanIncludeInClipboardHistory"));
            if let Ok(mut guard) = GUARD_FORMATS.lock() {
                *guard = Some(GuardFormats {
                    exclude_monitor: fmt_exclude,
                    can_history: fmt_history,
                });
            }

            let hmodule = GetModuleHandleW(None).unwrap_or_default();
            let class_name = w!("WinIslandClipboardListenerClass");
            let wc = WNDCLASSW {
                lpfnWndProc: Some(clipboard_wnd_proc),
                hInstance: hmodule.into(),
                lpszClassName: class_name,
                ..Default::default()
            };
            RegisterClassW(&wc);

            let hwnd = CreateWindowExW(
                WINDOW_EX_STYLE(0),
                class_name,
                w!("WinIslandClipboardListener"),
                WINDOW_STYLE(0),
                0,
                0,
                0,
                0,
                HWND_MESSAGE,
                None,
                hmodule,
                None,
            );

            let Ok(hwnd) = hwnd else {
                eprintln!("Failed to create clipboard listener window");
                return;
            };

            if AddClipboardFormatListener(hwnd).is_err() {
                eprintln!("AddClipboardFormatListener failed");
                return;
            }

            let mut msg = MSG::default();
            while GetMessageW(&mut msg, None, 0, 0).as_bool() {
                let _ = TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
        }
    });
}

#[cfg(windows)]
unsafe extern "system" fn clipboard_wnd_proc(
    hwnd: HWND,
    msg: u32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    if msg == WM_CLIPBOARDUPDATE {
        if !is_capture_suppressed() {
            if let Some(app) = LISTENER_APP.lock().ok().and_then(|g| g.clone()) {
                handle_clipboard_update(&app);
            }
        }
        return LRESULT(0);
    }
    DefWindowProcW(hwnd, msg, wparam, lparam)
}

#[cfg(windows)]
fn open_clipboard_with_retry() -> bool {
    for attempt in 0..4 {
        if unsafe { OpenClipboard(None) }.is_ok() {
            return true;
        }
        if attempt < 3 {
            thread::sleep(Duration::from_millis(15));
        }
    }
    false
}

#[cfg(windows)]
fn get_source_process_exe() -> Option<String> {
    unsafe {
        let mut owner = GetClipboardOwner().unwrap_or_default();
        if owner.0.is_null() {
            owner = GetForegroundWindow();
        }
        if owner.0.is_null() {
            return None;
        }

        let mut pid: u32 = 0;
        GetWindowThreadProcessId(owner, Some(&mut pid));
        if pid == 0 {
            return None;
        }

        let proc_handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let mut buf = [0u16; 512];
        let mut len = buf.len() as u32;
        let ok = QueryFullProcessImageNameW(
            proc_handle,
            PROCESS_NAME_FORMAT(0),
            windows::core::PWSTR(buf.as_mut_ptr()),
            &mut len,
        )
        .is_ok();
        let _ = windows::Win32::Foundation::CloseHandle(proc_handle);

        if !ok || len == 0 {
            return None;
        }
        let full_path = String::from_utf16_lossy(&buf[..len as usize]);
        Path::new(&full_path)
            .file_name()
            .and_then(|n| n.to_str())
            .map(str::to_string)
    }
}

#[cfg(windows)]
fn should_skip_for_password_or_process(app: &AppHandle) -> bool {
    let formats = GUARD_FORMATS
        .lock()
        .ok()
        .and_then(|g| g.as_ref().map(|f| (f.exclude_monitor, f.can_history)));

    if let Some((exclude_fmt, can_history_fmt)) = formats {
        unsafe {
            // Если менеджер паролей выставил ExcludeClipboardContentFromMonitorProcessing — пропускаем
            if exclude_fmt != 0 && IsClipboardFormatAvailable(exclude_fmt).is_ok() {
                return true;
            }
            // Если явно указано CanIncludeInClipboardHistory == 0 — тоже пропускаем
            if can_history_fmt != 0 && IsClipboardFormatAvailable(can_history_fmt).is_ok() {
                if let Ok(handle) = GetClipboardData(can_history_fmt) {
                    let hmem = HGLOBAL(handle.0);
                    let ptr = GlobalLock(hmem) as *const u32;
                    let allow = if !ptr.is_null() && GlobalSize(hmem) >= 4 {
                        *ptr != 0
                    } else {
                        true
                    };
                    if !ptr.is_null() {
                        let _ = GlobalUnlock(hmem);
                    }
                    if !allow {
                        return true;
                    }
                }
            }
        }
    }

    if let Some(proc_name) = get_source_process_exe() {
        let lower = proc_name.to_lowercase();
        let excluded = app
            .try_state::<Mutex<AppConfig>>()
            .and_then(|s| {
                s.lock()
                    .ok()
                    .map(|cfg| {
                        cfg.clipboard
                            .excluded_processes
                            .iter()
                            .any(|item| item.trim().eq_ignore_ascii_case(&lower))
                    })
            })
            .unwrap_or(false);
        if excluded {
            return true;
        }
    }

    false
}

#[cfg(windows)]
fn read_clipboard_bytes(format: u32) -> Option<Vec<u8>> {
    unsafe {
        if IsClipboardFormatAvailable(format).is_err() {
            return None;
        }
        let handle = GetClipboardData(format).ok()?;
        let hmem = HGLOBAL(handle.0);
        let size = GlobalSize(hmem);
        if size == 0 {
            return None;
        }
        let ptr = GlobalLock(hmem) as *const u8;
        if ptr.is_null() {
            return None;
        }
        let slice = std::slice::from_raw_parts(ptr, size);
        let copied = slice.to_vec();
        let _ = GlobalUnlock(hmem);
        Some(copied)
    }
}

#[cfg(windows)]
fn read_clipboard_text() -> Option<String> {
    let raw = read_clipboard_bytes(CF_UNICODETEXT)?;
    if raw.len() < 2 {
        return None;
    }
    let mut units = Vec::with_capacity(raw.len() / 2);
    for pair in raw.chunks_exact(2) {
        let ch = u16::from_le_bytes([pair[0], pair[1]]);
        if ch == 0 {
            break;
        }
        units.push(ch);
    }
    if units.is_empty() {
        return None;
    }
    let text = String::from_utf16_lossy(&units);
    if text.trim().is_empty() {
        None
    } else {
        Some(text)
    }
}

fn read_u16_le(bytes: &[u8], offset: usize) -> u16 {
    u16::from_le_bytes([bytes[offset], bytes[offset + 1]])
}

fn read_u32_le(bytes: &[u8], offset: usize) -> u32 {
    u32::from_le_bytes([
        bytes[offset],
        bytes[offset + 1],
        bytes[offset + 2],
        bytes[offset + 3],
    ])
}

fn read_i32_le(bytes: &[u8], offset: usize) -> i32 {
    i32::from_le_bytes([
        bytes[offset],
        bytes[offset + 1],
        bytes[offset + 2],
        bytes[offset + 3],
    ])
}

fn mask_shift_and_bits(mask: u32) -> (u32, u32) {
    if mask == 0 {
        return (0, 0);
    }
    let shift = mask.trailing_zeros();
    let bits = (mask >> shift).count_ones();
    (shift, bits)
}

fn extract_channel(pixel: u32, mask: u32) -> u8 {
    let (shift, bits) = mask_shift_and_bits(mask);
    if bits == 0 {
        return 0;
    }
    let max_val = (1u32 << bits) - 1;
    let raw = (pixel & mask) >> shift;
    ((raw * 255 + max_val / 2) / max_val).min(255) as u8
}

/// Декодирует Win32 DIB / DIBV5 (24/32 bpp BI_RGB и BI_BITFIELDS) в RGBA8888
fn decode_dib_to_rgba(dib: &[u8]) -> Option<(u32, u32, Vec<u8>)> {
    if dib.len() < 40 {
        return None;
    }
    let header_size = read_u32_le(dib, 0) as usize;
    if header_size < 40 || dib.len() <= header_size {
        return None;
    }

    let width_i = read_i32_le(dib, 4);
    let height_i = read_i32_le(dib, 8);
    if width_i <= 0 || height_i == 0 {
        return None;
    }
    let width = width_i as u32;
    let top_down = height_i < 0;
    let height = height_i.unsigned_abs();
    // Защита от гигантских или повреждённых картинок
    if width > 8192 || height > 8192 {
        return None;
    }

    let bpp = read_u16_le(dib, 14);
    let compression = read_u32_le(dib, 16);
    let clr_used = read_u32_le(dib, 32) as usize;

    let mut pixel_offset = header_size;
    let (r_mask, g_mask, b_mask, a_mask) = if compression == BI_BITFIELDS.0 {
        if header_size == 40 {
            if dib.len() < header_size + 12 {
                return None;
            }
            let r = read_u32_le(dib, header_size);
            let g = read_u32_le(dib, header_size + 4);
            let b = read_u32_le(dib, header_size + 8);
            pixel_offset += 12;
            (r, g, b, 0u32)
        } else if header_size >= 56 {
            (
                read_u32_le(dib, 40),
                read_u32_le(dib, 44),
                read_u32_le(dib, 48),
                read_u32_le(dib, 52),
            )
        } else {
            return None;
        }
    } else if compression == BI_RGB.0 {
        if bpp <= 8 {
            let palette_entries = if clr_used == 0 { 1usize << bpp } else { clr_used };
            pixel_offset += palette_entries * 4;
        } else if clr_used > 0 {
            pixel_offset += clr_used * 4;
        }
        (0x00FF_0000, 0x0000_FF00, 0x0000_00FF, 0u32)
    } else {
        return None;
    };

    if bpp != 24 && bpp != 32 {
        return None;
    }

    let stride = (((width as usize * bpp as usize) + 31) / 32) * 4;
    let required = pixel_offset + stride * height as usize;
    if dib.len() < required {
        return None;
    }

    let mut rgba = vec![255u8; width as usize * height as usize * 4];
    let mut has_non_zero_alpha = false;

    for dst_y in 0..height as usize {
        let src_y = if top_down {
            dst_y
        } else {
            height as usize - 1 - dst_y
        };
        let row = &dib[pixel_offset + src_y * stride..pixel_offset + (src_y + 1) * stride];
        for x in 0..width as usize {
            let dst_idx = (dst_y * width as usize + x) * 4;
            if bpp == 24 {
                let s = x * 3;
                rgba[dst_idx] = row[s + 2];
                rgba[dst_idx + 1] = row[s + 1];
                rgba[dst_idx + 2] = row[s];
                rgba[dst_idx + 3] = 255;
            } else {
                let s = x * 4;
                let px = read_u32_le(row, s);
                if compression == BI_BITFIELDS.0 {
                    rgba[dst_idx] = extract_channel(px, r_mask);
                    rgba[dst_idx + 1] = extract_channel(px, g_mask);
                    rgba[dst_idx + 2] = extract_channel(px, b_mask);
                    let alpha = if a_mask != 0 {
                        extract_channel(px, a_mask)
                    } else {
                        row[s + 3]
                    };
                    if alpha != 0 {
                        has_non_zero_alpha = true;
                    }
                    rgba[dst_idx + 3] = alpha;
                } else {
                    rgba[dst_idx] = row[s + 2];
                    rgba[dst_idx + 1] = row[s + 1];
                    rgba[dst_idx + 2] = row[s];
                    let alpha = row[s + 3];
                    if alpha != 0 {
                        has_non_zero_alpha = true;
                    }
                    rgba[dst_idx + 3] = alpha;
                }
            }
        }
    }

    // Многие приложения Windows в CF_DIB оставляют альфа-байт 0 вместо 255
    if bpp == 32 && !has_non_zero_alpha {
        for chunk in rgba.chunks_exact_mut(4) {
            chunk[3] = 255;
        }
    }

    Some((width, height, rgba))
}

#[cfg(windows)]
fn handle_clipboard_update(app: &AppHandle) {
    if !open_clipboard_with_retry() {
        return;
    }

    let skipped = should_skip_for_password_or_process(app);
    let captured_text = if skipped { None } else { read_clipboard_text() };
    let captured_dib = if !skipped && captured_text.is_none() {
        read_clipboard_bytes(CF_DIBV5).or_else(|| read_clipboard_bytes(CF_DIB))
    } else {
        None
    };

    unsafe {
        let _ = CloseClipboard();
    }

    if skipped {
        return;
    }

    if let Some(text) = captured_text {
        let kind = detect_text_kind(&text).to_string();
        let preview = make_text_preview(&text, 160);
        let hash = fnv1a_hex(text.as_bytes());
        let entry = ClipboardEntry {
            id: format!("txt_{}_{}", now_millis(), &hash[..6]),
            kind,
            text: Some(text),
            preview,
            image_path: None,
            file_path: None,
            duration_sec: None,
            thumbnail: None,
            width: None,
            height: None,
            pinned: false,
            created_at: now_secs(),
            hash,
        };
        crate::modules::clipboard::record_captured_entry(app, entry);
        return;
    }

    if let Some(dib) = captured_dib {
        if let Some((width, height, rgba)) = decode_dib_to_rgba(&dib) {
            let hash = fnv1a_hex(&rgba);
            let id = format!("img_{}_{}", now_millis(), &hash[..6]);
            let thumbnail = make_thumbnail_data_url(&rgba, width, height);
            let Ok(image_path) = save_image_png(&id, &rgba, width, height) else {
                return;
            };
            let en = crate::i18n::app_is_en(app);
            let entry = ClipboardEntry {
                id,
                kind: "image".to_string(),
                text: None,
                preview: if en {
                    format!("Image {width}×{height}")
                } else {
                    format!("Изображение {width}×{height}")
                },
                image_path: Some(image_path),
                file_path: None,
                duration_sec: None,
                thumbnail,
                width: Some(width),
                height: Some(height),
                pinned: false,
                created_at: now_secs(),
                hash,
            };
            crate::modules::clipboard::record_captured_entry(app, entry);
        }
    }
}

/// Помещает текст в системный буфер обмена (с опциональным подавлением повторного захвата)
pub fn write_text_to_clipboard_opts(text: &str, suppress: bool) -> Result<(), String> {
    if suppress {
        suppress_capture_for(650);
    }

    #[cfg(windows)]
    {
        if !open_clipboard_with_retry() {
            return Err(
                crate::i18n::pick("Не удалось открыть буфер обмена", "Failed to open clipboard")
                    .to_string(),
            );
        }

        let utf16: Vec<u16> = text.encode_utf16().chain(std::iter::once(0)).collect();
        let byte_len = utf16.len() * 2;

        let res = unsafe {
            let _ = EmptyClipboard();
            let hmem = GlobalAlloc(GMEM_MOVEABLE, byte_len)
                .map_err(|e| format!("GlobalAlloc failed: {e}"));
            match hmem {
                Ok(hmem) => {
                    let ptr = GlobalLock(hmem) as *mut u16;
                    if ptr.is_null() {
                        Err("GlobalLock failed".to_string())
                    } else {
                        std::ptr::copy_nonoverlapping(utf16.as_ptr(), ptr, utf16.len());
                        let _ = GlobalUnlock(hmem);
                        SetClipboardData(CF_UNICODETEXT, HANDLE(hmem.0))
                            .map(|_| ())
                            .map_err(|e| format!("SetClipboardData failed: {e}"))
                    }
                }
                Err(e) => Err(e),
            }
        };

        unsafe {
            let _ = CloseClipboard();
        }
        return res;
    }

    #[cfg(not(windows))]
    {
        let _ = text;
        Ok(())
    }
}

/// Помещает текст в системный буфер обмена (подавляя повторный захват)
pub fn write_text_to_clipboard(text: &str) -> Result<(), String> {
    write_text_to_clipboard_opts(text, true)
}

/// Читает текущий текст из системного буфера обмена Windows (если там текст)
pub fn read_clipboard_text_now() -> Result<Option<String>, String> {
    #[cfg(windows)]
    {
        if !open_clipboard_with_retry() {
            return Err(
                crate::i18n::pick("Не удалось открыть буфер обмена", "Failed to open clipboard")
                    .to_string(),
            );
        }
        let text = read_clipboard_text();
        unsafe {
            let _ = CloseClipboard();
        }
        Ok(text)
    }

    #[cfg(not(windows))]
    {
        Ok(None)
    }
}

/// Читает текущую картинку из системного буфера обмена Windows и кодирует в PNG
pub fn read_clipboard_image_png_now() -> Result<Option<Vec<u8>>, String> {
    #[cfg(windows)]
    {
        if !open_clipboard_with_retry() {
            return Err(
                crate::i18n::pick("Не удалось открыть буфер обмена", "Failed to open clipboard")
                    .to_string(),
            );
        }
        let dib = read_clipboard_bytes(CF_DIBV5).or_else(|| read_clipboard_bytes(CF_DIB));
        unsafe {
            let _ = CloseClipboard();
        }
        let Some(dib_bytes) = dib else {
            return Ok(None);
        };
        let Some((width, height, rgba)) = decode_dib_to_rgba(&dib_bytes) else {
            return Ok(None);
        };
        let png_bytes = crate::modules::clipboard::storage::encode_rgba_png(&rgba, width, height)?;
        Ok(Some(png_bytes))
    }

    #[cfg(not(windows))]
    {
        Ok(None)
    }
}

/// Записывает буфер RGBA8888 в системный буфер обмена в формате CF_DIB
pub fn write_rgba_to_clipboard(
    width: u32,
    height: u32,
    rgba: &[u8],
    suppress: bool,
) -> Result<(), String> {
    if width == 0 || height == 0 || rgba.len() < width as usize * height as usize * 4 {
        return Err(crate::i18n::pick(
            "Некорректные размеры изображения для буфера обмена",
            "Invalid image dimensions for clipboard",
        )
        .to_string());
    }
    if suppress {
        suppress_capture_for(650);
    }

    #[cfg(windows)]
    {
        let header_size = std::mem::size_of::<BITMAPINFOHEADER>();
        let pixel_bytes = width as usize * height as usize * 4;
        let total_size = header_size + pixel_bytes;

        let mut header = BITMAPINFOHEADER::default();
        header.biSize = header_size as u32;
        header.biWidth = width as i32;
        header.biHeight = -(height as i32); // top-down DIB
        header.biPlanes = 1;
        header.biBitCount = 32;
        header.biCompression = BI_RGB.0;
        header.biSizeImage = pixel_bytes as u32;

        if !open_clipboard_with_retry() {
            return Err(
                crate::i18n::pick("Не удалось открыть буфер обмена", "Failed to open clipboard")
                    .to_string(),
            );
        }

        let res = unsafe {
            let _ = EmptyClipboard();
            let hmem = GlobalAlloc(GMEM_MOVEABLE, total_size)
                .map_err(|e| format!("GlobalAlloc failed: {e}"));
            match hmem {
                Ok(hmem) => {
                    let ptr = GlobalLock(hmem) as *mut u8;
                    if ptr.is_null() {
                        Err("GlobalLock failed".to_string())
                    } else {
                        std::ptr::copy_nonoverlapping(
                            (&header as *const BITMAPINFOHEADER) as *const u8,
                            ptr,
                            header_size,
                        );
                        let dst_pixels = std::slice::from_raw_parts_mut(
                            ptr.add(header_size),
                            pixel_bytes,
                        );
                        for (src, dst) in rgba.chunks_exact(4).zip(dst_pixels.chunks_exact_mut(4)) {
                            dst[0] = src[2];
                            dst[1] = src[1];
                            dst[2] = src[0];
                            dst[3] = src[3];
                        }
                        let _ = GlobalUnlock(hmem);
                        SetClipboardData(CF_DIB, HANDLE(hmem.0))
                            .map(|_| ())
                            .map_err(|e| format!("SetClipboardData(CF_DIB) failed: {e}"))
                    }
                }
                Err(e) => Err(e),
            }
        };

        unsafe {
            let _ = CloseClipboard();
        }
        return res;
    }

    #[cfg(not(windows))]
    {
        let _ = (width, height, rgba);
        Ok(())
    }
}

/// Загружает PNG-файл и помещает его в буфер обмена в формате CF_DIB
pub fn write_png_file_to_clipboard(path: &Path) -> Result<(), String> {
    let (width, height, rgba) = decode_png_to_rgba(path)?;
    write_rgba_to_clipboard(width, height, &rgba, true)
}

/// Помещает путь к файлу (например, MP4-запись экрана) в буфер обмена в формате CF_HDROP
pub fn write_file_to_clipboard(path: &Path, suppress: bool) -> Result<(), String> {
    if !path.exists() {
        return Err(
            crate::i18n::pick("Файл не найден на диске", "File not found on disk").to_string(),
        );
    }
    if suppress {
        suppress_capture_for(650);
    }

    #[cfg(windows)]
    {
        let full_path = path.to_string_lossy();
        // Двойной нулевой терминатор UTF-16 требуется спецификацией CF_HDROP
        let utf16: Vec<u16> = full_path
            .encode_utf16()
            .chain(std::iter::once(0))
            .chain(std::iter::once(0))
            .collect();
        let header_size = std::mem::size_of::<DROPFILES>();
        let path_bytes = utf16.len() * 2;
        let total_size = header_size + path_bytes;

        let mut drop_files = DROPFILES::default();
        drop_files.pFiles = header_size as u32;
        drop_files.fWide = windows::Win32::Foundation::BOOL(1);

        if !open_clipboard_with_retry() {
            return Err(
                crate::i18n::pick("Не удалось открыть буфер обмена", "Failed to open clipboard")
                    .to_string(),
            );
        }

        let res = unsafe {
            let _ = EmptyClipboard();
            let hmem = GlobalAlloc(GMEM_MOVEABLE, total_size)
                .map_err(|e| format!("GlobalAlloc failed: {e}"));
            match hmem {
                Ok(hmem) => {
                    let ptr = GlobalLock(hmem) as *mut u8;
                    if ptr.is_null() {
                        Err("GlobalLock failed".to_string())
                    } else {
                        std::ptr::copy_nonoverlapping(
                            (&drop_files as *const DROPFILES) as *const u8,
                            ptr,
                            header_size,
                        );
                        std::ptr::copy_nonoverlapping(
                            utf16.as_ptr() as *const u8,
                            ptr.add(header_size),
                            path_bytes,
                        );
                        let _ = GlobalUnlock(hmem);
                        SetClipboardData(CF_HDROP, HANDLE(hmem.0))
                            .map(|_| ())
                            .map_err(|e| format!("SetClipboardData(CF_HDROP) failed: {e}"))
                    }
                }
                Err(e) => Err(e),
            }
        };

        unsafe {
            let _ = CloseClipboard();
        }
        return res;
    }

    #[cfg(not(windows))]
    {
        let _ = path;
        Ok(())
    }
}

/// Эмулирует нажатие Ctrl+V для немедленной вставки в предыдущее активное окно
pub fn simulate_ctrl_v() -> Result<(), String> {
    #[cfg(windows)]
    unsafe {
        let make_key = |vk: VIRTUAL_KEY, key_up: bool| INPUT {
            r#type: INPUT_KEYBOARD,
            Anonymous: INPUT_0 {
                ki: KEYBDINPUT {
                    wVk: vk,
                    wScan: 0,
                    dwFlags: if key_up {
                        KEYEVENTF_KEYUP
                    } else {
                        Default::default()
                    },
                    time: 0,
                    dwExtraInfo: 0,
                },
            },
        };

        let inputs = [
            make_key(VK_CONTROL, false),
            make_key(VK_V, false),
            make_key(VK_V, true),
            make_key(VK_CONTROL, true),
        ];

        let sent = SendInput(&inputs, std::mem::size_of::<INPUT>() as i32);
        if sent != inputs.len() as u32 {
            return Err("SendInput failed to inject Ctrl+V".to_string());
        }
    }

    Ok(())
}
