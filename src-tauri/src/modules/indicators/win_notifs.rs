use serde::Serialize;
use std::collections::hash_map::DefaultHasher;
use std::collections::HashSet;
use std::fs::{self, OpenOptions};
use std::hash::{Hash, Hasher};
use std::io::{Read, Seek, SeekFrom};
use std::path::PathBuf;
use std::time::SystemTime;

#[cfg(windows)]
use std::os::windows::fs::OpenOptionsExt;

/// Новое системное уведомление Windows (перехвачено без MSIX из WPN WAL-журнала)
#[derive(Debug, Clone, Serialize)]
pub struct WindowsToastEvent {
    pub title: String,
    pub body: String,
}

#[derive(Default)]
pub struct WinNotificationsWatcher {
    wal_path: Option<PathBuf>,
    initialized: bool,
    last_len: u64,
    last_modified: Option<SystemTime>,
    seen_hashes: HashSet<u64>,
}

fn hash_toast(title: &str, body: &str) -> u64 {
    let mut h = DefaultHasher::new();
    title.hash(&mut h);
    body.hash(&mut h);
    h.finish()
}

fn decode_xml_entities(input: &str) -> String {
    input
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&apos;", "'")
        .replace("&#39;", "'")
        .replace("&#10;", " ")
        .replace("&#13;", " ")
}

/// Извлекает тексты из XML-фрагментов `<toast>...</toast>` внутри бинарного WAL-файла
fn extract_toasts_from_bytes(bytes: &[u8]) -> Vec<(String, String)> {
    let text = String::from_utf8_lossy(bytes);
    let mut results = Vec::new();
    let mut cursor = 0usize;

    while let Some(rel_start) = text[cursor..].find("<toast") {
        let start = cursor + rel_start;
        let Some(rel_end) = text[start..].find("</toast>") else {
            break;
        };
        let end = start + rel_end + "</toast>".len();
        let xml = &text[start..end];
        cursor = end;

        let mut parts: Vec<String> = Vec::new();
        let mut t_cur = 0usize;
        while let Some(rel_open) = xml[t_cur..].find("<text") {
            let open_idx = t_cur + rel_open;
            let Some(rel_gt) = xml[open_idx..].find('>') else {
                break;
            };
            let content_start = open_idx + rel_gt + 1;
            let Some(rel_close) = xml[content_start..].find("</text>") else {
                break;
            };
            let raw = &xml[content_start..content_start + rel_close];
            let cleaned = decode_xml_entities(raw).trim().to_string();
            if !cleaned.is_empty() {
                parts.push(cleaned);
            }
            t_cur = content_start + rel_close + "</text>".len();
        }

        if let Some(first) = parts.first() {
            let title = first.clone();
            let body = if parts.len() > 1 {
                parts[1..].join(" · ")
            } else {
                String::new()
            };
            results.push((title, body));
        }
    }

    results
}

fn read_wal_tail(path: &PathBuf, max_tail_bytes: u64) -> Option<Vec<u8>> {
    let mut opts = OpenOptions::new();
    opts.read(true);
    #[cfg(windows)]
    {
        // FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE — не мешаем службе WPN
        opts.share_mode(0x0000_0007);
    }
    let mut file = opts.open(path).ok()?;
    let len = file.metadata().ok()?.len();
    if len == 0 {
        return Some(Vec::new());
    }
    let start = len.saturating_sub(max_tail_bytes);
    if start > 0 {
        let _ = file.seek(SeekFrom::Start(start));
    }
    let mut buf = Vec::with_capacity((len - start) as usize);
    let _ = file.read_to_end(&mut buf);
    Some(buf)
}

impl WinNotificationsWatcher {
    fn resolve_wal_path(&mut self) -> Option<PathBuf> {
        if self.wal_path.is_none() {
            if let Some(local) = dirs::data_local_dir() {
                let p = local
                    .join("Microsoft")
                    .join("Windows")
                    .join("Notifications")
                    .join("wpndatabase.db-wal");
                self.wal_path = Some(p);
            }
        }
        self.wal_path.clone()
    }

    /// Возвращает новые системные уведомления Windows, появившиеся с прошлого тика.
    /// Если WAL-файл не менялся, делает ровно один stat (~0% CPU).
    pub fn poll_new(&mut self) -> Vec<WindowsToastEvent> {
        let Some(path) = self.resolve_wal_path() else {
            return Vec::new();
        };

        let Ok(meta) = fs::metadata(&path) else {
            return Vec::new();
        };
        let len = meta.len();
        let modified = meta.modified().ok();

        if self.initialized && len == self.last_len && modified == self.last_modified {
            return Vec::new();
        }

        let is_first_run = !self.initialized;
        self.initialized = true;
        self.last_len = len;
        self.last_modified = modified;

        // Читаем до 256 КБ хвоста журнала WAL
        let Some(bytes) = read_wal_tail(&path, 262_144) else {
            return Vec::new();
        };
        let toasts = extract_toasts_from_bytes(&bytes);

        if is_first_run {
            // При старте запоминаем старые уведомления молча, чтобы не спамить историей
            for (title, body) in toasts {
                self.seen_hashes.insert(hash_toast(&title, &body));
            }
            return Vec::new();
        }

        let mut fresh = Vec::new();
        for (title, body) in toasts {
            let h = hash_toast(&title, &body);
            if self.seen_hashes.insert(h) {
                if self.seen_hashes.len() > 256 {
                    self.seen_hashes.clear();
                    self.seen_hashes.insert(h);
                }
                fresh.push(WindowsToastEvent { title, body });
            }
        }

        // Ограничиваем всплеск, если пачка пришла одновременно
        if fresh.len() > 2 {
            fresh.drain(..fresh.len() - 2);
        }

        fresh
    }
}
