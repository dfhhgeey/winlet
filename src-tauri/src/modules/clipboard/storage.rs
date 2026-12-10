use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use png::{BitDepth, ColorType, Decoder, Encoder, Transformations};
use serde::{Deserialize, Serialize};
use std::fs;
use std::io::Cursor;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

/// Одна запись в локальной истории буфера обмена
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ClipboardEntry {
    pub id: String,
    /// Тип содержимого: "text" | "link" | "image" | "video"
    pub kind: String,
    /// Полный текст или URL (для kind == "text" | "link")
    #[serde(default)]
    pub text: Option<String>,
    /// Короткое превью для списка и уведомления в пилюле
    pub preview: String,
    /// Путь к PNG-файлу на диске (для kind == "image")
    #[serde(default)]
    pub image_path: Option<String>,
    /// Путь к видеофайлу MP4 на диске (для kind == "video")
    #[serde(default)]
    pub file_path: Option<String>,
    /// Длительность записи экрана в секундах (для kind == "video")
    #[serde(default)]
    pub duration_sec: Option<u64>,
    /// Компактная миниатюра PNG Data URL для быстрого отображения в UI
    #[serde(default)]
    pub thumbnail: Option<String>,
    #[serde(default)]
    pub width: Option<u32>,
    #[serde(default)]
    pub height: Option<u32>,
    #[serde(default)]
    pub pinned: bool,
    pub created_at: u64,
    pub hash: String,
}

/// Возвращает каталог хранения истории буфера: %APPDATA%\win-island\clipboard
pub fn clipboard_dir() -> PathBuf {
    dirs::config_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("win-island")
        .join("clipboard")
}

/// Каталог с сохранёнными картинками буфера обмена
pub fn images_dir() -> PathBuf {
    clipboard_dir().join("images")
}

fn history_file_path() -> PathBuf {
    clipboard_dir().join("history.json")
}

/// Текущее Unix-время в секундах
pub fn now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

/// Текущее Unix-время в миллисекундах
pub fn now_millis() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// Стабильный 64-битный FNV-1a хеш в hex-строке для дедупликации записей
pub fn fnv1a_hex(bytes: &[u8]) -> String {
    let mut hash: u64 = 0xcbf29ce484222325;
    for &b in bytes {
        hash ^= b as u64;
        hash = hash.wrapping_mul(0x100000001b3);
    }
    format!("{hash:016x}")
}

/// Определяет, является ли скопированный текст ссылкой
pub fn detect_text_kind(text: &str) -> &'static str {
    let trimmed = text.trim();
    if !trimmed.contains(char::is_whitespace)
        && (trimmed.starts_with("https://")
            || trimmed.starts_with("http://")
            || trimmed.starts_with("www."))
    {
        "link"
    } else {
        "text"
    }
}

/// Строит компактное однострочное превью текста (до max_chars символов)
pub fn make_text_preview(text: &str, max_chars: usize) -> String {
    let normalized = text
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");
    if normalized.chars().count() <= max_chars {
        normalized
    } else {
        let cut: String = normalized.chars().take(max_chars.saturating_sub(1)).collect();
        format!("{cut}…")
    }
}

/// Загружает сохранённую историю буфера с диска (старые/битые ссылки на файлы пропускаются аккуратно)
pub fn load_history() -> Vec<ClipboardEntry> {
    let path = history_file_path();
    let Ok(raw) = fs::read_to_string(path) else {
        return Vec::new();
    };
    let mut items = serde_json::from_str::<Vec<ClipboardEntry>>(&raw).unwrap_or_default();
    items.retain(|item| {
        if item.kind == "image" {
            item.image_path
                .as_ref()
                .map(|p| Path::new(p).exists())
                .unwrap_or(false)
        } else {
            item.text.as_ref().map(|t| !t.trim().is_empty()).unwrap_or(false)
        }
    });
    items
}

/// Сохраняет историю буфера в %APPDATA%\win-island\clipboard\history.json
pub fn save_history(items: &[ClipboardEntry]) -> Result<(), String> {
    let dir = clipboard_dir();
    fs::create_dir_all(&dir).map_err(|e| format!("Failed to create clipboard dir: {e}"))?;
    let json = serde_json::to_string_pretty(items)
        .map_err(|e| format!("Failed to serialize clipboard history: {e}"))?;
    fs::write(history_file_path(), json)
        .map_err(|e| format!("Failed to write clipboard history: {e}"))?;
    Ok(())
}

/// Кодирует буфер RGBA8888 в PNG-байты
pub fn encode_rgba_png(rgba: &[u8], width: u32, height: u32) -> Result<Vec<u8>, String> {
    let mut out = Vec::new();
    {
        let mut encoder = Encoder::new(&mut out, width, height);
        encoder.set_color(ColorType::Rgba);
        encoder.set_depth(BitDepth::Eight);
        let mut writer = encoder
            .write_header()
            .map_err(|e| format!("PNG header error: {e}"))?;
        writer
            .write_image_data(rgba)
            .map_err(|e| format!("PNG write error: {e}"))?;
    }
    Ok(out)
}

/// Сохраняет PNG-файл изображения в %APPDATA%\win-island\clipboard\images\<id>.png
pub fn save_image_png(id: &str, rgba: &[u8], width: u32, height: u32) -> Result<String, String> {
    let dir = images_dir();
    fs::create_dir_all(&dir).map_err(|e| format!("Failed to create clipboard images dir: {e}"))?;
    let png_bytes = encode_rgba_png(rgba, width, height)?;
    let file_path = dir.join(format!("{id}.png"));
    fs::write(&file_path, png_bytes)
        .map_err(|e| format!("Failed to save clipboard image: {e}"))?;
    Ok(file_path.to_string_lossy().to_string())
}

/// Генерирует компактную миниатюру PNG Data URL для карточки в интерфейсе
pub fn make_thumbnail_data_url(rgba: &[u8], width: u32, height: u32) -> Option<String> {
    if width == 0 || height == 0 || rgba.len() < (width as usize * height as usize * 4) {
        return None;
    }

    let max_w: u32 = 160;
    let max_h: u32 = 96;
    let scale = (max_w as f32 / width as f32)
        .min(max_h as f32 / height as f32)
        .min(1.0);

    let dst_w = ((width as f32 * scale).round() as u32).max(1);
    let dst_h = ((height as f32 * scale).round() as u32).max(1);

    let mut scaled = vec![0u8; dst_w as usize * dst_h as usize * 4];
    for y in 0..dst_h {
        let src_y = ((y as u64 * height as u64) / dst_h as u64).min(height as u64 - 1) as usize;
        for x in 0..dst_w {
            let src_x = ((x as u64 * width as u64) / dst_w as u64).min(width as u64 - 1) as usize;
            let src_idx = (src_y * width as usize + src_x) * 4;
            let dst_idx = (y as usize * dst_w as usize + x as usize) * 4;
            scaled[dst_idx..dst_idx + 4].copy_from_slice(&rgba[src_idx..src_idx + 4]);
        }
    }

    let png_bytes = encode_rgba_png(&scaled, dst_w, dst_h).ok()?;
    Some(format!("data:image/png;base64,{}", BASE64.encode(png_bytes)))
}

/// Декодирует PNG-файл в RGBA8888 (для обратной записи в буфер обмена при вставке)
pub fn decode_png_to_rgba(path: &Path) -> Result<(u32, u32, Vec<u8>), String> {
    let bytes = fs::read(path).map_err(|e| format!("Failed to read clipboard PNG: {e}"))?;
    decode_png_bytes_to_rgba(&bytes)
}

/// Декодирует PNG-байты из памяти в RGBA8888
pub fn decode_png_bytes_to_rgba(bytes: &[u8]) -> Result<(u32, u32, Vec<u8>), String> {
    let mut decoder = Decoder::new(Cursor::new(bytes));
    decoder.set_transformations(Transformations::EXPAND | Transformations::ALPHA);
    let mut reader = decoder
        .read_info()
        .map_err(|e| format!("Failed to decode PNG info: {e}"))?;
    let mut buf = vec![0u8; reader.output_buffer_size().unwrap_or(0)];
    let info = reader
        .next_frame(&mut buf)
        .map_err(|e| format!("Failed to decode PNG frame: {e}"))?;
    buf.truncate(info.buffer_size());

    let pixel_count = info.width as usize * info.height as usize;
    let rgba = match info.color_type {
        ColorType::Rgba => buf,
        ColorType::Rgb => {
            let mut out = Vec::with_capacity(pixel_count * 4);
            for chunk in buf.chunks_exact(3) {
                out.extend_from_slice(&[chunk[0], chunk[1], chunk[2], 255]);
            }
            out
        }
        ColorType::GrayscaleAlpha => {
            let mut out = Vec::with_capacity(pixel_count * 4);
            for chunk in buf.chunks_exact(2) {
                out.extend_from_slice(&[chunk[0], chunk[0], chunk[0], chunk[1]]);
            }
            out
        }
        ColorType::Grayscale => {
            let mut out = Vec::with_capacity(pixel_count * 4);
            for &g in &buf {
                out.extend_from_slice(&[g, g, g, 255]);
            }
            out
        }
        ColorType::Indexed => {
            return Err("Unexpected indexed PNG after EXPAND".to_string());
        }
    };

    Ok((info.width, info.height, rgba))
}

/// Удаляет PNG-файл, связанный с записью буфера обмена
pub fn remove_entry_files(entry: &ClipboardEntry) {
    if let Some(ref path) = entry.image_path {
        let _ = fs::remove_file(path);
    }
}

/// Подрезает историю до max_items, удаляя самые старые НЕзакреплённые записи и их файлы
pub fn prune_to_limit(items: &mut Vec<ClipboardEntry>, max_items: usize) {
    while items.len() > max_items {
        let Some(idx) = items.iter().rposition(|item| !item.pinned) else {
            break;
        };
        let removed = items.remove(idx);
        remove_entry_files(&removed);
    }
}
