use crate::modules::clipboard::add_video_to_history_silent;
use crate::modules::clipboard::storage::make_thumbnail_data_url;
use crate::modules::clipboard::win32::write_file_to_clipboard;
use crate::modules::screenshot::capture::show_island_no_activate;
use crate::modules::screenshot::ScreenshotToastPayload;
use serde::Serialize;
use std::fs;
use std::mem::size_of;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager, State};

#[cfg(windows)]
use windows::{
    core::HSTRING,
    Win32::{
        Foundation::HWND,
        Graphics::Gdi::{
            BitBlt, CreateCompatibleDC, CreateDIBSection, DeleteDC, DeleteObject, GdiFlush, GetDC,
            ReleaseDC, SelectObject, BITMAPINFO, BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS, SRCCOPY,
        },
        Media::MediaFoundation::{
            IMFAttributes, IMFMediaBuffer, IMFSample, IMFSinkWriter, MFCreateAttributes,
            MFCreateMediaType, MFCreateMemoryBuffer, MFCreateSample, MFCreateSinkWriterFromURL,
            MFMediaType_Video, MFShutdown, MFStartup, MFVideoFormat_H264, MFVideoFormat_RGB32,
            MFVideoInterlace_Progressive, MFSTARTUP_NOSOCKET, MF_MT_AVG_BITRATE,
            MF_MT_DEFAULT_STRIDE, MF_MT_FRAME_RATE, MF_MT_FRAME_SIZE, MF_MT_INTERLACE_MODE,
            MF_MT_MAJOR_TYPE, MF_MT_PIXEL_ASPECT_RATIO, MF_MT_SUBTYPE,
            MF_READWRITE_ENABLE_HARDWARE_TRANSFORMS, MF_SINK_WRITER_DISABLE_THROTTLING, MF_VERSION,
        },
        System::{
            Com::{CoInitializeEx, CoUninitialize, COINIT_MULTITHREADED},
            SystemInformation::GetLocalTime,
        },
        UI::WindowsAndMessaging::{
            DrawIconEx, GetCursorInfo, GetIconInfo, GetSystemMetrics, SetWindowDisplayAffinity,
            CURSORINFO, CURSOR_SHOWING, DI_NORMAL, HICON, ICONINFO, SM_CXSCREEN, SM_CYSCREEN,
            WDA_EXCLUDEFROMCAPTURE, WDA_NONE,
        },
    },
};

/// Состояние записи экрана, передаваемое во фронтенд (в пилюлю и вкладку «Главная»)
#[derive(Debug, Clone, Serialize)]
pub struct RecordingStatePayload {
    pub recording: bool,
    pub elapsed_sec: u64,
    pub width: u32,
    pub height: u32,
    pub fps: u32,
}

impl Default for RecordingStatePayload {
    fn default() -> Self {
        Self {
            recording: false,
            elapsed_sec: 0,
            width: 0,
            height: 0,
            fps: 30,
        }
    }
}

struct ActiveSession {
    stop_flag: Arc<AtomicBool>,
    cancel_flag: Arc<AtomicBool>,
    payload: RecordingStatePayload,
}

/// Управляемое состояние записи экрана (в простое не держит потоков и не грузит CPU)
#[derive(Default)]
pub struct RecorderState {
    session: Mutex<Option<ActiveSession>>,
}

/// Возвращает каталог Pictures\Island и путь к новому MP4-файлу записи
fn next_recording_path() -> Result<PathBuf, String> {
    let base = dirs::picture_dir()
        .or_else(dirs::home_dir)
        .unwrap_or_else(|| PathBuf::from("."));
    let dir = base.join("Island");
    fs::create_dir_all(&dir).map_err(|e| {
        if crate::i18n::runtime_is_en() {
            format!("Failed to create folder {dir:?}: {e}")
        } else {
            format!("Не удалось создать папку {dir:?}: {e}")
        }
    })?;

    #[cfg(windows)]
    let name = {
        let st = unsafe { GetLocalTime() };
        format!(
            "Recording_{:04}-{:02}-{:02}_{:02}-{:02}-{:02}.mp4",
            st.wYear, st.wMonth, st.wDay, st.wHour, st.wMinute, st.wSecond
        )
    };
    #[cfg(not(windows))]
    let name = format!("Recording_{}.mp4", crate::modules::clipboard::storage::now_secs());

    Ok(dir.join(name))
}

/// Включает или отключает исключение окна острова из захвата экрана (WDA_EXCLUDEFROMCAPTURE),
/// чтобы пилюля с таймером оставалась видна пользователю, но не попадала в видеозапись
fn set_island_capture_excluded(app: &AppHandle, excluded: bool) {
    #[cfg(windows)]
    {
        let app_clone = app.clone();
        let _ = app.run_on_main_thread(move || {
            if let Some(window) = app_clone.get_webview_window("island") {
                if let Ok(raw_hwnd) = window.hwnd() {
                    let hwnd = HWND(raw_hwnd.0 as *mut core::ffi::c_void);
                    unsafe {
                        let _ = SetWindowDisplayAffinity(
                            hwnd,
                            if excluded {
                                WDA_EXCLUDEFROMCAPTURE
                            } else {
                                WDA_NONE
                            },
                        );
                    }
                }
            }
        });
    }
    #[cfg(not(windows))]
    let _ = (app, excluded);
}

fn emit_recording_state(app: &AppHandle, payload: &RecordingStatePayload) {
    let _ = app.emit("island:recording-state", payload);
}

/// Tauri-команда: получить текущее состояние записи экрана
#[tauri::command]
pub fn get_recording_state(state: State<'_, RecorderState>) -> RecordingStatePayload {
    state
        .session
        .lock()
        .ok()
        .and_then(|g| g.as_ref().map(|s| s.payload.clone()))
        .unwrap_or_default()
}

/// Tauri-команда: запустить запись экрана (region = Some([abs_x, abs_y, w, h]) или None для всего основного экрана)
#[tauri::command]
pub async fn start_screen_recording(
    app: AppHandle,
    state: State<'_, RecorderState>,
    region: Option<[i32; 4]>,
    fps: Option<u32>,
) -> Result<(), String> {
    // Закрываем оверлей выбора области, если он открыт, и возвращаем остров
    if let Some(win) = app.get_webview_window("screenshot-overlay") {
        let _ = win.destroy();
    }
    crate::modules::screenshot::cleanup_overlay_state(&app);
    show_island_no_activate(&app);

    let target_fps = fps.unwrap_or(30).clamp(15, 60);

    #[cfg(windows)]
    let (cap_x, cap_y, raw_w, raw_h) = match region {
        Some([x, y, w, h]) if w >= 64 && h >= 64 => (x, y, w as u32, h as u32),
        _ => unsafe {
            let sw = GetSystemMetrics(SM_CXSCREEN).max(64) as u32;
            let sh = GetSystemMetrics(SM_CYSCREEN).max(64) as u32;
            (0, 0, sw, sh)
        },
    };
    #[cfg(not(windows))]
    let (cap_x, cap_y, raw_w, raw_h) = {
        let _ = region;
        (0, 0, 1280u32, 720u32)
    };

    // Кодек H.264 требует чётных размеров кадра по ширине и высоте
    let width = (raw_w & !1).max(64);
    let height = (raw_h & !1).max(64);

    let output_path = next_recording_path()?;
    let stop_flag = Arc::new(AtomicBool::new(false));
    let cancel_flag = Arc::new(AtomicBool::new(false));

    let initial_payload = RecordingStatePayload {
        recording: true,
        elapsed_sec: 0,
        width,
        height,
        fps: target_fps,
    };

    let en = crate::i18n::app_is_en(&app);
    {
        let mut guard = state
            .session
            .lock()
            .map_err(|_| "Failed to lock recorder state".to_string())?;
        if guard.is_some() {
            return Err(if en {
                "Screen recording is already in progress"
            } else {
                "Запись экрана уже идёт"
            }
            .to_string());
        }
        *guard = Some(ActiveSession {
            stop_flag: Arc::clone(&stop_flag),
            cancel_flag: Arc::clone(&cancel_flag),
            payload: initial_payload.clone(),
        });
    }

    // Исключаем остров из видеозахвата, но оставляем видимым с индикатором таймера
    set_island_capture_excluded(&app, true);
    emit_recording_state(&app, &initial_payload);

    let app_for_thread = app.clone();
    thread::spawn(move || {
        // Небольшая пауза, чтобы оверлей точно исчез из композиции DWM перед первым кадром
        thread::sleep(Duration::from_millis(120));

        let result = run_recording_loop(
            &app_for_thread,
            output_path.clone(),
            cap_x,
            cap_y,
            width,
            height,
            target_fps,
            Arc::clone(&stop_flag),
            Arc::clone(&cancel_flag),
        );

        // Всегда снимаем флаг исключения и очищаем сессию при выходе из цикла записи
        set_island_capture_excluded(&app_for_thread, false);
        if let Some(rec_state) = app_for_thread.try_state::<RecorderState>() {
            if let Ok(mut guard) = rec_state.session.lock() {
                *guard = None;
            }
        }
        emit_recording_state(&app_for_thread, &RecordingStatePayload::default());

        let was_cancelled = cancel_flag.load(Ordering::Relaxed);
        let en = crate::i18n::app_is_en(&app_for_thread);
        match result {
            Ok((duration_sec, thumbnail)) => {
                if was_cancelled {
                    let _ = fs::remove_file(&output_path);
                    let _ = app_for_thread.emit(
                        "island:screenshot-toast",
                        ScreenshotToastPayload {
                            title: if en {
                                "Screen recording cancelled"
                            } else {
                                "Запись экрана отменена"
                            }
                            .to_string(),
                            subtitle: None,
                            open_path: None,
                        },
                    );
                    return;
                }

                let path_str = output_path.to_string_lossy().to_string();
                let size_mb = fs::metadata(&output_path)
                    .map(|m| m.len() as f64 / (1024.0 * 1024.0))
                    .unwrap_or(0.0);

                // Копируем MP4-файл в системный буфер (CF_HDROP) и в историю буфера острова
                let _ = write_file_to_clipboard(&output_path, true);
                add_video_to_history_silent(
                    &app_for_thread,
                    path_str.clone(),
                    duration_sec,
                    width,
                    height,
                    thumbnail,
                );

                let mins = duration_sec / 60;
                let secs = duration_sec % 60;
                let unit_mb = if en { "MB" } else { "МБ" };
                let _ = app_for_thread.emit(
                    "island:screenshot-toast",
                    ScreenshotToastPayload {
                        title: if en {
                            "Recording saved, copied to clipboard"
                        } else {
                            "Запись сохранена, в буфере"
                        }
                        .to_string(),
                        subtitle: Some(format!(
                            "{:02}:{:02} · {width}×{height} · {:.1} {unit_mb}",
                            mins, secs, size_mb
                        )),
                        open_path: Some(path_str),
                    },
                );
            }
            Err(err) => {
                let _ = fs::remove_file(&output_path);
                let _ = app_for_thread.emit(
                    "island:screenshot-toast",
                    ScreenshotToastPayload {
                        title: if en {
                            "Screen recording failed"
                        } else {
                            "Ошибка записи экрана"
                        }
                        .to_string(),
                        subtitle: Some(err),
                        open_path: None,
                    },
                );
            }
        }
    });

    Ok(())
}

/// Tauri-команда: остановить текущую запись экрана и сохранить MP4
#[tauri::command]
pub fn stop_screen_recording(state: State<'_, RecorderState>) -> Result<(), String> {
    let guard = state
        .session
        .lock()
        .map_err(|_| "Failed to lock recorder state".to_string())?;
    let Some(session) = guard.as_ref() else {
        return Ok(());
    };
    session.stop_flag.store(true, Ordering::SeqCst);
    Ok(())
}

/// Tauri-команда: отменить запись экрана без сохранения файла
#[tauri::command]
pub fn cancel_screen_recording(state: State<'_, RecorderState>) -> Result<(), String> {
    let guard = state
        .session
        .lock()
        .map_err(|_| "Failed to lock recorder state".to_string())?;
    let Some(session) = guard.as_ref() else {
        return Ok(());
    };
    session.cancel_flag.store(true, Ordering::SeqCst);
    session.stop_flag.store(true, Ordering::SeqCst);
    Ok(())
}

#[inline]
fn pack_u32_pair(hi: u32, lo: u32) -> u64 {
    ((hi as u64) << 32) | (lo as u64)
}

#[cfg(windows)]
fn create_h264_sink_writer(
    output_path: &PathBuf,
    width: u32,
    height: u32,
    fps: u32,
) -> Result<(IMFSinkWriter, u32), String> {
    unsafe {
        let mut attrs_opt: Option<IMFAttributes> = None;
        MFCreateAttributes(&mut attrs_opt, 2)
            .map_err(|e| format!("MFCreateAttributes failed: {e}"))?;
        let attrs = attrs_opt.ok_or_else(|| "MFCreateAttributes returned null".to_string())?;
        let _ = attrs.SetUINT32(&MF_READWRITE_ENABLE_HARDWARE_TRANSFORMS, 1);
        let _ = attrs.SetUINT32(&MF_SINK_WRITER_DISABLE_THROTTLING, 1);

        let url = HSTRING::from(output_path.to_string_lossy().as_ref());
        let writer = MFCreateSinkWriterFromURL(&url, None, &attrs).map_err(|e| {
            if crate::i18n::runtime_is_en() {
                format!("Failed to create MP4 recording file: {e}")
            } else {
                format!("Не удалось создать MP4-файл записи: {e}")
            }
        })?;

        // Выходной поток: H.264 MP4
        let out_type =
            MFCreateMediaType().map_err(|e| format!("MFCreateMediaType(out) failed: {e}"))?;
        out_type
            .SetGUID(&MF_MT_MAJOR_TYPE, &MFMediaType_Video)
            .map_err(|e| format!("SetGUID major(out) failed: {e}"))?;
        out_type
            .SetGUID(&MF_MT_SUBTYPE, &MFVideoFormat_H264)
            .map_err(|e| format!("SetGUID subtype(out) failed: {e}"))?;

        let bitrate = ((width as u64 * height as u64 * fps as u64) / 6)
            .clamp(2_500_000, 14_000_000) as u32;
        out_type
            .SetUINT32(&MF_MT_AVG_BITRATE, bitrate)
            .map_err(|e| format!("SetUINT32 bitrate failed: {e}"))?;
        out_type
            .SetUINT32(&MF_MT_INTERLACE_MODE, MFVideoInterlace_Progressive.0 as u32)
            .map_err(|e| format!("SetUINT32 interlace(out) failed: {e}"))?;
        out_type
            .SetUINT64(&MF_MT_FRAME_SIZE, pack_u32_pair(width, height))
            .map_err(|e| format!("SetUINT64 frame_size(out) failed: {e}"))?;
        out_type
            .SetUINT64(&MF_MT_FRAME_RATE, pack_u32_pair(fps, 1))
            .map_err(|e| format!("SetUINT64 frame_rate(out) failed: {e}"))?;
        out_type
            .SetUINT64(&MF_MT_PIXEL_ASPECT_RATIO, pack_u32_pair(1, 1))
            .map_err(|e| format!("SetUINT64 aspect(out) failed: {e}"))?;

        let stream_index = writer
            .AddStream(&out_type)
            .map_err(|e| format!("AddStream(H264) failed: {e}"))?;

        // Входной поток: top-down RGB32 (BGRA), положительный шаг строки width * 4
        let in_type =
            MFCreateMediaType().map_err(|e| format!("MFCreateMediaType(in) failed: {e}"))?;
        in_type
            .SetGUID(&MF_MT_MAJOR_TYPE, &MFMediaType_Video)
            .map_err(|e| format!("SetGUID major(in) failed: {e}"))?;
        in_type
            .SetGUID(&MF_MT_SUBTYPE, &MFVideoFormat_RGB32)
            .map_err(|e| format!("SetGUID subtype(in) failed: {e}"))?;
        in_type
            .SetUINT32(&MF_MT_INTERLACE_MODE, MFVideoInterlace_Progressive.0 as u32)
            .map_err(|e| format!("SetUINT32 interlace(in) failed: {e}"))?;
        in_type
            .SetUINT64(&MF_MT_FRAME_SIZE, pack_u32_pair(width, height))
            .map_err(|e| format!("SetUINT64 frame_size(in) failed: {e}"))?;
        in_type
            .SetUINT64(&MF_MT_FRAME_RATE, pack_u32_pair(fps, 1))
            .map_err(|e| format!("SetUINT64 frame_rate(in) failed: {e}"))?;
        in_type
            .SetUINT64(&MF_MT_PIXEL_ASPECT_RATIO, pack_u32_pair(1, 1))
            .map_err(|e| format!("SetUINT64 aspect(in) failed: {e}"))?;
        in_type
            .SetUINT32(&MF_MT_DEFAULT_STRIDE, width * 4)
            .map_err(|e| format!("SetUINT32 stride(in) failed: {e}"))?;

        writer
            .SetInputMediaType(stream_index, &in_type, None)
            .map_err(|e| format!("SetInputMediaType(RGB32) failed: {e}"))?;

        writer
            .BeginWriting()
            .map_err(|e| format!("BeginWriting failed: {e}"))?;

        Ok((writer, stream_index))
    }
}

#[cfg(windows)]
unsafe fn draw_cursor_on_dc(
    mem_dc: windows::Win32::Graphics::Gdi::HDC,
    cap_x: i32,
    cap_y: i32,
) {
    let mut ci = CURSORINFO {
        cbSize: size_of::<CURSORINFO>() as u32,
        ..Default::default()
    };
    if GetCursorInfo(&mut ci).is_err() || (ci.flags.0 & CURSOR_SHOWING.0) == 0 {
        return;
    }
    let hicon = HICON(ci.hCursor.0);
    let mut ii = ICONINFO::default();
    let (hot_x, hot_y) = if GetIconInfo(hicon, &mut ii).is_ok() {
        let hx = ii.xHotspot as i32;
        let hy = ii.yHotspot as i32;
        if !ii.hbmMask.is_invalid() {
            let _ = DeleteObject(ii.hbmMask);
        }
        if !ii.hbmColor.is_invalid() {
            let _ = DeleteObject(ii.hbmColor);
        }
        (hx, hy)
    } else {
        (0, 0)
    };

    let draw_x = ci.ptScreenPos.x - cap_x - hot_x;
    let draw_y = ci.ptScreenPos.y - cap_y - hot_y;
    let _ = DrawIconEx(mem_dc, draw_x, draw_y, hicon, 0, 0, 0, None, DI_NORMAL);
}

#[cfg(windows)]
fn bgra_top_down_to_thumbnail(bgra: &[u8], width: u32, height: u32) -> Option<String> {
    let mut rgba = vec![0u8; bgra.len()];
    for (src, dst) in bgra.chunks_exact(4).zip(rgba.chunks_exact_mut(4)) {
        dst[0] = src[2];
        dst[1] = src[1];
        dst[2] = src[0];
        dst[3] = 255;
    }
    make_thumbnail_data_url(&rgba, width, height)
}

#[cfg(windows)]
fn run_recording_loop(
    app: &AppHandle,
    output_path: PathBuf,
    cap_x: i32,
    cap_y: i32,
    width: u32,
    height: u32,
    fps: u32,
    stop_flag: Arc<AtomicBool>,
    cancel_flag: Arc<AtomicBool>,
) -> Result<(u64, Option<String>), String> {
    unsafe {
        let com_hr = CoInitializeEx(None, COINIT_MULTITHREADED);
        let com_inited = com_hr.is_ok();

        if let Err(e) = MFStartup(MF_VERSION, MFSTARTUP_NOSOCKET) {
            if com_inited {
                CoUninitialize();
            }
            return Err(format!("MFStartup failed: {e}"));
        }

        let res = (|| -> Result<(u64, Option<String>), String> {
            let (writer, stream_index) = create_h264_sink_writer(&output_path, width, height, fps)?;

            let screen_dc = GetDC(None);
            if screen_dc.is_invalid() {
                return Err("GetDC(screen) failed".to_string());
            }
            let mem_dc = CreateCompatibleDC(screen_dc);
            if mem_dc.is_invalid() {
                let _ = ReleaseDC(None, screen_dc);
                return Err("CreateCompatibleDC failed".to_string());
            }

            let mut bmi = BITMAPINFO::default();
            bmi.bmiHeader = BITMAPINFOHEADER {
                biSize: size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: width as i32,
                biHeight: -(height as i32), // top-down BGRA32, совпадает с положительным stride
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB.0,
                ..Default::default()
            };

            let mut dib_bits: *mut core::ffi::c_void = std::ptr::null_mut();
            let dib_res = CreateDIBSection(mem_dc, &bmi, DIB_RGB_COLORS, &mut dib_bits, None, 0);
            let hbmp = match dib_res {
                Ok(b) if !b.is_invalid() && !dib_bits.is_null() => b,
                _ => {
                    let _ = DeleteDC(mem_dc);
                    let _ = ReleaseDC(None, screen_dc);
                    return Err("CreateDIBSection failed".to_string());
                }
            };

            let prev_obj = SelectObject(mem_dc, hbmp);
            let frame_bytes = (width as usize) * (height as usize) * 4;
            let frame_duration_hns: i64 = (10_000_000i64 / fps as i64).max(1);
            let frame_interval = Duration::from_secs_f64(1.0 / fps as f64);

            let start_instant = Instant::now();
            let mut last_emitted_sec: u64 = 0;
            let mut next_frame_at = start_instant;
            let mut thumbnail: Option<String> = None;
            let mut frames_written: u64 = 0;

            let loop_res: Result<(), String> = (|| {
                while !stop_flag.load(Ordering::Relaxed) {
                    let now = Instant::now();
                    if now < next_frame_at {
                        let wait = next_frame_at - now;
                        if wait > Duration::from_millis(2) {
                            thread::sleep(wait - Duration::from_millis(1));
                        }
                        continue;
                    }

                    let elapsed = now.duration_since(start_instant);
                    let elapsed_sec = elapsed.as_secs();
                    if elapsed_sec != last_emitted_sec {
                        last_emitted_sec = elapsed_sec;
                        let payload = RecordingStatePayload {
                            recording: true,
                            elapsed_sec,
                            width,
                            height,
                            fps,
                        };
                        if let Some(rec_state) = app.try_state::<RecorderState>() {
                            if let Ok(mut guard) = rec_state.session.lock() {
                                if let Some(s) = guard.as_mut() {
                                    s.payload = payload.clone();
                                }
                            }
                        }
                        emit_recording_state(app, &payload);
                    }

                    if BitBlt(
                        mem_dc,
                        0,
                        0,
                        width as i32,
                        height as i32,
                        screen_dc,
                        cap_x,
                        cap_y,
                        SRCCOPY,
                    )
                    .is_err()
                    {
                        return Err("BitBlt frame capture failed".to_string());
                    }

                    draw_cursor_on_dc(mem_dc, cap_x, cap_y);
                    let _ = GdiFlush();

                    let src_slice = std::slice::from_raw_parts(dib_bits as *const u8, frame_bytes);
                    if thumbnail.is_none() && (frames_written == 0 || frames_written == 5) {
                        thumbnail = bgra_top_down_to_thumbnail(src_slice, width, height);
                    }

                    let mf_buf: IMFMediaBuffer = MFCreateMemoryBuffer(frame_bytes as u32)
                        .map_err(|e| format!("MFCreateMemoryBuffer failed: {e}"))?;
                    let mut dst_ptr: *mut u8 = std::ptr::null_mut();
                    mf_buf
                        .Lock(&mut dst_ptr, None, None)
                        .map_err(|e| format!("IMFMediaBuffer::Lock failed: {e}"))?;
                    std::ptr::copy_nonoverlapping(src_slice.as_ptr(), dst_ptr, frame_bytes);
                    let _ = mf_buf.Unlock();
                    mf_buf
                        .SetCurrentLength(frame_bytes as u32)
                        .map_err(|e| format!("SetCurrentLength failed: {e}"))?;

                    let sample: IMFSample = MFCreateSample()
                        .map_err(|e| format!("MFCreateSample failed: {e}"))?;
                    sample
                        .AddBuffer(&mf_buf)
                        .map_err(|e| format!("AddBuffer failed: {e}"))?;

                    let timestamp_hns = (elapsed.as_nanos() / 100) as i64;
                    sample
                        .SetSampleTime(timestamp_hns)
                        .map_err(|e| format!("SetSampleTime failed: {e}"))?;
                    sample
                        .SetSampleDuration(frame_duration_hns)
                        .map_err(|e| format!("SetSampleDuration failed: {e}"))?;

                    writer
                        .WriteSample(stream_index, &sample)
                        .map_err(|e| format!("WriteSample failed: {e}"))?;

                    frames_written += 1;
                    next_frame_at += frame_interval;
                    // Если кадр чуть задержался, не копим лавину догоняющих кадров
                    let after = Instant::now();
                    if next_frame_at + frame_interval < after {
                        next_frame_at = after;
                    }
                }
                Ok(())
            })();

            let _ = SelectObject(mem_dc, prev_obj);
            let _ = DeleteObject(hbmp);
            let _ = DeleteDC(mem_dc);
            let _ = ReleaseDC(None, screen_dc);

            loop_res?;

            if !cancel_flag.load(Ordering::Relaxed) && frames_written > 0 {
                writer.Finalize().map_err(|e| {
                    if crate::i18n::runtime_is_en() {
                        format!("Failed to finalize MP4 file: {e}")
                    } else {
                        format!("Не удалось завершить MP4-файл: {e}")
                    }
                })?;
            }

            let total_secs = start_instant.elapsed().as_secs().max(1);
            Ok((total_secs, thumbnail))
        })();

        let _ = MFShutdown();
        if com_inited {
            CoUninitialize();
        }
        res
    }
}

#[cfg(not(windows))]
fn run_recording_loop(
    _app: &AppHandle,
    _output_path: PathBuf,
    _cap_x: i32,
    _cap_y: i32,
    _width: u32,
    _height: u32,
    _fps: u32,
    _stop_flag: Arc<AtomicBool>,
    _cancel_flag: Arc<AtomicBool>,
) -> Result<(u64, Option<String>), String> {
    Err(crate::i18n::pick(
        "Запись экрана поддерживается только в Windows",
        "Screen recording is only supported on Windows",
    )
    .to_string())
}
