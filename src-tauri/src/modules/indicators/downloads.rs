use serde::Serialize;
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use std::time::{Duration, Instant, SystemTime};

/// Индикатор активной загрузки файла (браузер или Steam)
#[derive(Debug, Clone, Serialize, Default, PartialEq, Eq)]
pub struct DownloadIndicator {
    pub name: String,
    pub source: String,
    pub percent: Option<u8>,
    pub downloaded_bytes: u64,
    pub total_bytes: Option<u64>,
    pub speed_bps: u64,
}

#[derive(Default)]
pub struct BrowserDownloadTracker {
    downloads_dir: Option<PathBuf>,
    initialized: bool,
    prev_sizes: HashMap<String, (u64, Instant)>,
}

impl BrowserDownloadTracker {
    fn resolve_dir(&mut self) -> Option<&PathBuf> {
        if !self.initialized {
            self.initialized = true;
            self.downloads_dir = dirs::download_dir().filter(|p| p.exists());
        }
        self.downloads_dir.as_ref()
    }

    /// Проверяет папку «Загрузки» на активные временные файлы браузеров (.crdownload, .part, .opdownload)
    pub fn poll(&mut self) -> Option<DownloadIndicator> {
        let dir = self.resolve_dir()?.clone();
        let entries = fs::read_dir(&dir).ok()?;
        let now_sys = SystemTime::now();
        let now_inst = Instant::now();

        let mut best: Option<(SystemTime, String, String, u64)> = None;
        let mut seen_keys = Vec::new();

        for entry in entries.flatten() {
            let file_name = entry.file_name();
            let Some(name_str) = file_name.to_str() else {
                continue;
            };
            let lower = name_str.to_lowercase();

            let en = crate::i18n::runtime_is_en();
            let (clean_name, source) = if let Some(stem) = strip_suffix_ci(name_str, &lower, ".crdownload") {
                (stem, if en { "Browser" } else { "Браузер" })
            } else if let Some(stem) = strip_suffix_ci(name_str, &lower, ".opdownload") {
                (stem, "Opera")
            } else if let Some(stem) = strip_suffix_ci(name_str, &lower, ".part") {
                (stem, "Firefox")
            } else if let Some(stem) = strip_suffix_ci(name_str, &lower, ".download") {
                (stem, if en { "Download" } else { "Загрузка" })
            } else {
                continue;
            };

            let Ok(meta) = entry.metadata() else {
                continue;
            };
            if !meta.is_file() {
                continue;
            }
            let Ok(modified) = meta.modified() else {
                continue;
            };
            // Игнорируем брошенные старые .crdownload старше 2 минут
            if let Ok(age) = now_sys.duration_since(modified) {
                if age > Duration::from_secs(120) {
                    continue;
                }
            }

            let size = meta.len();
            let key = name_str.to_string();
            seen_keys.push(key.clone());

            let is_newer = best
                .as_ref()
                .map(|(prev_mod, _, _, _)| modified > *prev_mod)
                .unwrap_or(true);
            if is_newer {
                let display = if clean_name.starts_with("Unconfirmed ") {
                    if en {
                        "Downloading file..."
                    } else {
                        "Файл загружается"
                    }
                    .to_string()
                } else {
                    clean_name.to_string()
                };
                best = Some((modified, key, format!("{source}|{display}"), size));
            }
        }

        // Чистим завершённые загрузки из кэша скоростей
        self.prev_sizes.retain(|k, _| seen_keys.contains(k));

        let (_, key, packed, size) = best?;
        let fallback_src = if crate::i18n::runtime_is_en() {
            "Download"
        } else {
            "Загрузка"
        };
        let (source, name) = packed.split_once('|').unwrap_or((fallback_src, &packed));

        let speed_bps = if let Some((prev_size, prev_time)) = self.prev_sizes.get(&key) {
            let dt = now_inst.duration_since(*prev_time).as_secs_f64();
            if dt > 0.1 && size >= *prev_size {
                ((size - *prev_size) as f64 / dt).round() as u64
            } else {
                0
            }
        } else {
            0
        };
        self.prev_sizes.insert(key, (size, now_inst));

        Some(DownloadIndicator {
            name: name.to_string(),
            source: source.to_string(),
            percent: None,
            downloaded_bytes: size,
            total_bytes: None,
            speed_bps,
        })
    }
}

fn strip_suffix_ci<'a>(orig: &'a str, lower: &str, suffix: &str) -> Option<&'a str> {
    if lower.ends_with(suffix) && orig.len() > suffix.len() {
        Some(&orig[..orig.len() - suffix.len()])
    } else {
        None
    }
}
