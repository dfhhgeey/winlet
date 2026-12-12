use crate::modules::indicators::downloads::DownloadIndicator;
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Instant, SystemTime};

#[cfg(windows)]
use windows::{
    core::PCWSTR,
    Win32::{
        Foundation::CloseHandle,
        System::{
            Diagnostics::ToolHelp::{
                CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
                TH32CS_SNAPPROCESS,
            },
            Registry::{
                RegCloseKey, RegOpenKeyExW, RegQueryValueExW, HKEY, HKEY_CURRENT_USER, KEY_READ,
                REG_DWORD, REG_SZ, REG_VALUE_TYPE,
            },
            Threading::{
                GetProcessIoCounters, OpenProcess, IO_COUNTERS, PROCESS_QUERY_LIMITED_INFORMATION,
            },
        },
    },
};

/// Статус клиента Steam (запущенная игра и активная загрузка)
#[derive(Debug, Clone, Serialize, Default, PartialEq, Eq)]
pub struct SteamStatus {
    pub running: bool,
    pub game_name: Option<String>,
    pub download: Option<DownloadIndicator>,
}

/// Статус OBS Studio (эфир, запись, буфер повтора или ожидание)
#[derive(Debug, Clone, Serialize, Default, PartialEq, Eq)]
pub struct ObsStatus {
    pub running: bool,
    /// `"streaming" | "recording" | "replay" | "idle"`
    pub state: String,
}

/// Якорь для живой интерполяции прогресса Steam между сбросами `appmanifest_*.acf` на диск
struct SteamProgressAnchor {
    app_id: u32,
    manifest_bytes: u64,
    io_write_base: u64,
    last_bytes: u64,
    last_time: Instant,
}

#[derive(Default)]
pub struct AppsStatusTracker {
    obs_log_cache: Option<(PathBuf, u64, String)>,
    steam_anchor: Option<SteamProgressAnchor>,
}

#[cfg(windows)]
fn to_wide_null(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

#[cfg(windows)]
pub(crate) fn read_hkcu_dword(subkey: &str, value_name: &str) -> Option<u32> {
    let wkey = to_wide_null(subkey);
    let wval = to_wide_null(value_name);
    let mut hkey = HKEY::default();
    if unsafe { RegOpenKeyExW(HKEY_CURRENT_USER, PCWSTR(wkey.as_ptr()), 0, KEY_READ, &mut hkey) }
        .is_err()
    {
        return None;
    }
    let mut val_type = REG_VALUE_TYPE::default();
    let mut data: u32 = 0;
    let mut size = std::mem::size_of::<u32>() as u32;
    let ok = unsafe {
        RegQueryValueExW(
            hkey,
            PCWSTR(wval.as_ptr()),
            None,
            Some(&mut val_type),
            Some(&mut data as *mut u32 as *mut u8),
            Some(&mut size),
        )
        .is_ok()
    };
    unsafe {
        let _ = RegCloseKey(hkey);
    }
    if ok && val_type == REG_DWORD {
        Some(data)
    } else {
        None
    }
}

#[cfg(windows)]
pub(crate) fn read_hkcu_string(subkey: &str, value_name: &str) -> Option<String> {
    let wkey = to_wide_null(subkey);
    let wval = to_wide_null(value_name);
    let mut hkey = HKEY::default();
    if unsafe { RegOpenKeyExW(HKEY_CURRENT_USER, PCWSTR(wkey.as_ptr()), 0, KEY_READ, &mut hkey) }
        .is_err()
    {
        return None;
    }
    let mut val_type = REG_VALUE_TYPE::default();
    let mut size = 0u32;
    let ok1 = unsafe {
        RegQueryValueExW(
            hkey,
            PCWSTR(wval.as_ptr()),
            None,
            Some(&mut val_type),
            None,
            Some(&mut size),
        )
        .is_ok()
    };
    if !ok1 || val_type != REG_SZ || size < 2 || size > 4096 {
        unsafe {
            let _ = RegCloseKey(hkey);
        }
        return None;
    }
    let mut buf = vec![0u16; (size as usize + 1) / 2];
    let ok2 = unsafe {
        RegQueryValueExW(
            hkey,
            PCWSTR(wval.as_ptr()),
            None,
            Some(&mut val_type),
            Some(buf.as_mut_ptr() as *mut u8),
            Some(&mut size),
        )
        .is_ok()
    };
    unsafe {
        let _ = RegCloseKey(hkey);
    }
    if !ok2 {
        return None;
    }
    let end = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
    let s = String::from_utf16_lossy(&buf[..end]).trim().to_string();
    if s.is_empty() {
        None
    } else {
        Some(s)
    }
}

/// Быстрый один проход по процессам для проверки `steam.exe` (с PID) и `obs64.exe`/`obs32.exe`
#[cfg(windows)]
fn detect_steam_and_obs_processes() -> (Option<u32>, bool) {
    let mut steam_pid: Option<u32> = None;
    let mut obs_running = false;
    unsafe {
        let Ok(snap) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else {
            return (None, false);
        };
        let mut entry = PROCESSENTRY32W {
            dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32,
            ..Default::default()
        };
        if Process32FirstW(snap, &mut entry).is_ok() {
            loop {
                let end = entry
                    .szExeFile
                    .iter()
                    .position(|&c| c == 0)
                    .unwrap_or(entry.szExeFile.len());
                let name = String::from_utf16_lossy(&entry.szExeFile[..end]);
                if name.eq_ignore_ascii_case("steam.exe") {
                    steam_pid = Some(entry.th32ProcessID);
                } else if name.eq_ignore_ascii_case("obs64.exe")
                    || name.eq_ignore_ascii_case("obs32.exe")
                {
                    obs_running = true;
                }
                if steam_pid.is_some() && obs_running {
                    break;
                }
                if Process32NextW(snap, &mut entry).is_err() {
                    break;
                }
            }
        }
        let _ = CloseHandle(snap);
    }
    (steam_pid, obs_running)
}

#[cfg(not(windows))]
fn detect_steam_and_obs_processes() -> (Option<u32>, bool) {
    (None, false)
}

/// Читает суммарный объём записи диска `steam.exe` (живой прогресс между сбросами `.acf`)
#[cfg(windows)]
fn read_process_io_write_bytes(pid: u32) -> Option<u64> {
    unsafe {
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let mut counters = IO_COUNTERS::default();
        let ok = GetProcessIoCounters(handle, &mut counters).is_ok();
        let _ = CloseHandle(handle);
        if ok {
            Some(counters.WriteTransferCount)
        } else {
            None
        }
    }
}

#[cfg(not(windows))]
fn read_process_io_write_bytes(_pid: u32) -> Option<u64> {
    None
}

pub(crate) fn parse_vdf_kv<'a>(text: &'a str, key: &str) -> Option<&'a str> {
    let needle = format!("\"{key}\"");
    for line in text.lines() {
        let trimmed = line.trim();
        if !trimmed.starts_with(&needle) {
            continue;
        }
        let rest = trimmed[needle.len()..].trim();
        if let Some(after_q) = rest.strip_prefix('"') {
            if let Some(end_q) = after_q.find('"') {
                return Some(&after_q[..end_q]);
            }
        }
    }
    None
}

pub(crate) fn collect_steam_library_dirs(steam_path: &Path) -> Vec<PathBuf> {
    let mut dirs_out = Vec::new();
    let main_apps = steam_path.join("steamapps");
    if main_apps.exists() {
        dirs_out.push(main_apps.clone());
    }
    let vdf_path = main_apps.join("libraryfolders.vdf");
    if let Ok(content) = fs::read_to_string(&vdf_path) {
        for line in content.lines() {
            let trimmed = line.trim();
            if trimmed.starts_with("\"path\"") {
                if let Some(val) = parse_vdf_kv(trimmed, "path") {
                    let unescaped = val.replace("\\\\", "\\");
                    let candidate = PathBuf::from(unescaped).join("steamapps");
                    if candidate.exists() && !dirs_out.iter().any(|d| d == &candidate) {
                        dirs_out.push(candidate);
                    }
                }
            }
        }
    }
    dirs_out
}

#[cfg(windows)]
fn find_active_steam_download(
    steam_path: &Path,
    steam_pid: u32,
    anchor_slot: &mut Option<SteamProgressAnchor>,
) -> Option<DownloadIndicator> {
    let now_inst = Instant::now();

    for lib_dir in collect_steam_library_dirs(steam_path) {
        let Ok(entries) = fs::read_dir(&lib_dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let fname = entry.file_name();
            let Some(name_str) = fname.to_str() else {
                continue;
            };
            let Some(app_id_str) = name_str
                .strip_prefix("appmanifest_")
                .and_then(|s| s.strip_suffix(".acf"))
            else {
                continue;
            };
            let Ok(app_id) = app_id_str.parse::<u32>() else {
                continue;
            };

            // Ключевая проверка: Steam держит `Updating = 1` в реестре ТОЛЬКО пока загрузка активна
            // (при нажатии паузы Steam мгновенно ставит `Updating = 0`).
            let reg_key = format!(r"Software\Valve\Steam\Apps\{app_id}");
            if read_hkcu_dword(&reg_key, "Updating").unwrap_or(0) != 1 {
                continue;
            }

            let Ok(content) = fs::read_to_string(entry.path()) else {
                continue;
            };

            let bytes_to_stage: u64 = parse_vdf_kv(&content, "BytesToStage")
                .and_then(|s| s.parse().ok())
                .unwrap_or(0);
            let bytes_staged: u64 = parse_vdf_kv(&content, "BytesStaged")
                .and_then(|s| s.parse().ok())
                .unwrap_or(0);
            let bytes_to_dl: u64 = parse_vdf_kv(&content, "BytesToDownload")
                .and_then(|s| s.parse().ok())
                .unwrap_or(0);
            let bytes_dl: u64 = parse_vdf_kv(&content, "BytesDownloaded")
                .and_then(|s| s.parse().ok())
                .unwrap_or(0);

            // Общий % обновления в интерфейсе Steam соответствует `BytesStaged / BytesToStage`
            // (если staging > 0), иначе `BytesDownloaded / BytesToDownload`.
            let (manifest_done, total_bytes) = if bytes_to_stage > 0 {
                (bytes_staged, bytes_to_stage)
            } else if bytes_to_dl > 0 {
                (bytes_dl, bytes_to_dl)
            } else {
                continue;
            };

            let io_write = read_process_io_write_bytes(steam_pid).unwrap_or(0);

            // Между редкими сбросами `.acf` прибавляем дельту записи `steam.exe`,
            // а при каждом новом значении в `.acf` перепривязываем якорь к точному значению Steam.
            let (effective_done, speed_bps) = match anchor_slot.as_mut() {
                Some(anc) if anc.app_id == app_id => {
                    if manifest_done != anc.manifest_bytes {
                        anc.manifest_bytes = manifest_done;
                        anc.io_write_base = io_write;
                    }
                    let io_delta = io_write.saturating_sub(anc.io_write_base);
                    let est = manifest_done
                        .saturating_add(io_delta)
                        .min(total_bytes.saturating_sub(1));
                    let dt = now_inst.duration_since(anc.last_time).as_secs_f64();
                    let spd = if dt > 0.2 && est >= anc.last_bytes {
                        ((est - anc.last_bytes) as f64 / dt).round() as u64
                    } else {
                        0
                    };
                    anc.last_bytes = est;
                    anc.last_time = now_inst;
                    (est, spd)
                }
                _ => {
                    *anchor_slot = Some(SteamProgressAnchor {
                        app_id,
                        manifest_bytes: manifest_done,
                        io_write_base: io_write,
                        last_bytes: manifest_done,
                        last_time: now_inst,
                    });
                    (manifest_done, 0)
                }
            };

            let game_name = parse_vdf_kv(&content, "name")
                .unwrap_or_else(|| crate::i18n::pick("Загрузка Steam", "Steam download"))
                .to_string();
            let pct = ((effective_done as f64 / total_bytes as f64) * 100.0)
                .floor()
                .clamp(0.0, 99.0) as u8;

            return Some(DownloadIndicator {
                name: game_name,
                source: "Steam".to_string(),
                percent: Some(pct),
                downloaded_bytes: effective_done,
                total_bytes: Some(total_bytes),
                speed_bps,
            });
        }
    }

    *anchor_slot = None;
    None
}

/// Определяет состояние OBS Studio (эфир/запись/повтор/ожидание) по свежему лог-файлу,
/// перечитывая файл только при изменении его размера
fn read_obs_state_from_logs(cache: &mut Option<(PathBuf, u64, String)>) -> String {
    let Some(app_data) = dirs::config_dir() else {
        return "idle".to_string();
    };
    let logs_dir = app_data.join("obs-studio").join("logs");
    let Ok(entries) = fs::read_dir(&logs_dir) else {
        return "idle".to_string();
    };

    let mut newest: Option<(SystemTime, PathBuf, u64)> = None;
    for entry in entries.flatten() {
        let p = entry.path();
        if p.extension().and_then(|e| e.to_str()) != Some("txt") {
            continue;
        }
        let Ok(meta) = entry.metadata() else {
            continue;
        };
        let Ok(modified) = meta.modified() else {
            continue;
        };
        let is_newer = newest.as_ref().map(|(m, _, _)| modified > *m).unwrap_or(true);
        if is_newer {
            newest = Some((modified, p, meta.len()));
        }
    }

    let Some((_, log_path, len)) = newest else {
        return "idle".to_string();
    };

    if let Some((cached_path, cached_len, cached_state)) = cache.as_ref() {
        if *cached_path == log_path && *cached_len == len {
            return cached_state.clone();
        }
    }

    let Ok(bytes) = fs::read(&log_path) else {
        return "idle".to_string();
    };
    // Разбираем текстовые маркеры OBS Studio в хронологическом порядке
    let text = String::from_utf8_lossy(&bytes);
    let mut streaming = false;
    let mut recording = false;
    let mut replay = false;

    for line in text.lines() {
        if line.contains("==== Streaming Start ====") {
            streaming = true;
        } else if line.contains("==== Streaming Stop ====") {
            streaming = false;
        } else if line.contains("==== Recording Start ====") {
            recording = true;
        } else if line.contains("==== Recording Stop ====") {
            recording = false;
        } else if line.contains("==== Replay Buffer Start ====") {
            replay = true;
        } else if line.contains("==== Replay Buffer Stop ====") {
            replay = false;
        }
    }

    let state = if streaming {
        "streaming"
    } else if recording {
        "recording"
    } else if replay {
        "replay"
    } else {
        "idle"
    }
    .to_string();

    *cache = Some((log_path, len, state.clone()));
    state
}

impl AppsStatusTracker {
    pub fn poll(&mut self) -> (SteamStatus, ObsStatus) {
        let (steam_pid, obs_proc) = detect_steam_and_obs_processes();

        // Steam статус: игра + загрузка
        #[cfg(windows)]
        let steam = if let Some(pid) = steam_pid {
            let running_app_id = read_hkcu_dword(r"Software\Valve\Steam", "RunningAppID").unwrap_or(0);
            let game_name = if running_app_id > 0 {
                let app_key = format!(r"Software\Valve\Steam\Apps\{running_app_id}");
                read_hkcu_string(&app_key, "Name")
                    .or_else(|| Some(format!("Steam #{running_app_id}")))
            } else {
                None
            };
            let download = read_hkcu_string(r"Software\Valve\Steam", "SteamPath")
                .map(PathBuf::from)
                .and_then(|p| find_active_steam_download(&p, pid, &mut self.steam_anchor));

            SteamStatus {
                running: true,
                game_name,
                download,
            }
        } else {
            self.steam_anchor = None;
            SteamStatus::default()
        };

        #[cfg(not(windows))]
        let steam = SteamStatus::default();

        // OBS Studio статус
        let obs = if obs_proc {
            let state = read_obs_state_from_logs(&mut self.obs_log_cache);
            ObsStatus {
                running: true,
                state,
            }
        } else {
            self.obs_log_cache = None;
            ObsStatus::default()
        };

        (steam, obs)
    }
}
