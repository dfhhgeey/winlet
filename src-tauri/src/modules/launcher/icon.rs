use base64::{engine::general_purpose::STANDARD, Engine as _};
use std::mem::size_of;

#[cfg(windows)]
use windows::{
    core::PCWSTR,
    Win32::{
        Graphics::Gdi::{
            DeleteObject, GetDC, GetDIBits, GetObjectW, ReleaseDC, BITMAP, BITMAPINFO,
            BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS, HGDIOBJ,
        },
        Storage::FileSystem::FILE_ATTRIBUTE_NORMAL,
        UI::{
            Shell::{SHGetFileInfoW, SHFILEINFOW, SHGFI_ICON, SHGFI_LARGEICON},
            WindowsAndMessaging::{DestroyIcon, GetIconInfo, ICONINFO},
        },
    },
};

/// Извлекает системную иконку файла (.exe, .lnk и др.) и кодирует её в PNG Data URL
#[cfg(windows)]
pub fn extract_file_icon_data_url(path: &str) -> Option<String> {
    let wide: Vec<u16> = path.encode_utf16().chain(Some(0)).collect();
    let mut shfi = SHFILEINFOW::default();

    let res = unsafe {
        SHGetFileInfoW(
            PCWSTR(wide.as_ptr()),
            FILE_ATTRIBUTE_NORMAL,
            Some(&mut shfi),
            size_of::<SHFILEINFOW>() as u32,
            SHGFI_ICON | SHGFI_LARGEICON,
        )
    };

    if res == 0 || shfi.hIcon.is_invalid() {
        return None;
    }

    let hicon = shfi.hIcon;
    let encoded = unsafe { hicon_to_png_data_url(hicon) };
    unsafe {
        let _ = DestroyIcon(hicon);
    }
    encoded
}

#[cfg(not(windows))]
pub fn extract_file_icon_data_url(_path: &str) -> Option<String> {
    None
}

#[cfg(windows)]
unsafe fn hicon_to_png_data_url(
    hicon: windows::Win32::UI::WindowsAndMessaging::HICON,
) -> Option<String> {
    let mut icon_info = ICONINFO::default();
    if GetIconInfo(hicon, &mut icon_info).is_err() {
        return None;
    }

    let color_bmp = icon_info.hbmColor;
    let mask_bmp = icon_info.hbmMask;

    let result = if !color_bmp.is_invalid() {
        read_color_icon_rgba(color_bmp, mask_bmp)
    } else {
        None
    };

    if !color_bmp.is_invalid() {
        let _ = DeleteObject(HGDIOBJ(color_bmp.0));
    }
    if !mask_bmp.is_invalid() {
        let _ = DeleteObject(HGDIOBJ(mask_bmp.0));
    }

    let (width, height, rgba) = result?;
    encode_rgba_to_data_url(width, height, &rgba)
}

#[cfg(windows)]
unsafe fn read_color_icon_rgba(
    color_bmp: windows::Win32::Graphics::Gdi::HBITMAP,
    mask_bmp: windows::Win32::Graphics::Gdi::HBITMAP,
) -> Option<(u32, u32, Vec<u8>)> {
    let mut bmp = BITMAP::default();
    if GetObjectW(
        HGDIOBJ(color_bmp.0),
        size_of::<BITMAP>() as i32,
        Some(&mut bmp as *mut _ as *mut core::ffi::c_void),
    ) == 0
    {
        return None;
    }

    let width = bmp.bmWidth.max(1) as u32;
    let height = bmp.bmHeight.unsigned_abs().max(1);
    if width > 256 || height > 256 {
        return None;
    }

    let hdc = GetDC(None);
    if hdc.is_invalid() {
        return None;
    }

    let mut bmi = BITMAPINFO {
        bmiHeader: BITMAPINFOHEADER {
            biSize: size_of::<BITMAPINFOHEADER>() as u32,
            biWidth: width as i32,
            // Отрицательная высота задаёт top-down порядок строк (сверху вниз)
            biHeight: -(height as i32),
            biPlanes: 1,
            biBitCount: 32,
            biCompression: BI_RGB.0,
            ..Default::default()
        },
        ..Default::default()
    };

    let mut pixels = vec![0u8; (width * height * 4) as usize];
    let lines = GetDIBits(
        hdc,
        color_bmp,
        0,
        height,
        Some(pixels.as_mut_ptr() as *mut core::ffi::c_void),
        &mut bmi,
        DIB_RGB_COLORS,
    );

    if lines == 0 {
        ReleaseDC(None, hdc);
        return None;
    }

    // Проверяем, есть ли реальный альфа-канал (у старых иконок без альфы все alpha == 0)
    let has_alpha = pixels.chunks_exact(4).any(|px| px[3] != 0);
    if !has_alpha && !mask_bmp.is_invalid() {
        let mut mask_pixels = vec![0u8; (width * height * 4) as usize];
        let mask_lines = GetDIBits(
            hdc,
            mask_bmp,
            0,
            height,
            Some(mask_pixels.as_mut_ptr() as *mut core::ffi::c_void),
            &mut bmi,
            DIB_RGB_COLORS,
        );
        if mask_lines > 0 {
            for (px, mpx) in pixels.chunks_exact_mut(4).zip(mask_pixels.chunks_exact(4)) {
                // В маске 0 = непрозрачный пиксель, >0 = прозрачный фон
                px[3] = if mpx[0] == 0 { 255 } else { 0 };
            }
        } else {
            for px in pixels.chunks_exact_mut(4) {
                px[3] = 255;
            }
        }
    }

    ReleaseDC(None, hdc);

    // Переводим BGRA -> RGBA
    for px in pixels.chunks_exact_mut(4) {
        px.swap(0, 2);
    }

    Some((width, height, pixels))
}

fn encode_rgba_to_data_url(width: u32, height: u32, rgba: &[u8]) -> Option<String> {
    let mut png_bytes = Vec::new();
    {
        let mut encoder = png::Encoder::new(&mut png_bytes, width, height);
        encoder.set_color(png::ColorType::Rgba);
        encoder.set_depth(png::BitDepth::Eight);
        let mut writer = encoder.write_header().ok()?;
        writer.write_image_data(rgba).ok()?;
    }
    let b64 = STANDARD.encode(png_bytes);
    Some(format!("data:image/png;base64,{b64}"))
}
