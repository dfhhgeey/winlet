use crate::modules::launcher::icon::extract_file_icon_data_url;
use serde::Serialize;
use std::collections::HashMap;
use std::path::Path;
use std::sync::Mutex;

#[cfg(windows)]
use windows::{
    core::{Interface, PWSTR},
    Win32::{
        Foundation::{CloseHandle, S_OK},
        Media::Audio::{
            eMultimedia, eRender, AudioSessionStateActive, AudioSessionStateExpired,
            IAudioSessionControl2, IAudioSessionManager2, IMMDeviceEnumerator, ISimpleAudioVolume,
            MMDeviceEnumerator,
        },
        System::{
            Com::{CoCreateInstance, CoInitializeEx, CoTaskMemFree, CLSCTX_ALL, COINIT_MULTITHREADED},
            Threading::{
                OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32,
                PROCESS_QUERY_LIMITED_INFORMATION,
            },
        },
    },
};

/// Информация об аудиосессии одного приложения для микшера громкости
#[derive(Debug, Clone, Serialize)]
pub struct AudioSessionInfo {
    /// Уникальный ключ группировки (`system`, `exe:chrome.exe`, `pid:1234`)
    pub key: String,
    pub pid: u32,
    pub name: String,
    pub icon: Option<String>,
    pub volume: u8,
    pub muted: bool,
    pub is_active: bool,
    pub is_system: bool,
}

#[cfg(windows)]
fn query_process_exe_path(pid: u32) -> Option<String> {
    if pid == 0 {
        return None;
    }
    unsafe {
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let mut buf = vec![0u16; 512];
        let mut len = buf.len() as u32;
        let ok = QueryFullProcessImageNameW(handle, PROCESS_NAME_WIN32, PWSTR(buf.as_mut_ptr()), &mut len).is_ok();
        let _ = CloseHandle(handle);
        if ok && len > 0 {
            Some(String::from_utf16_lossy(&buf[..len as usize]))
        } else {
            None
        }
    }
}

fn friendly_app_name(raw_display: Option<&str>, exe_path: Option<&str>, pid: u32) -> String {
    if let Some(disp) = raw_display {
        let trimmed = disp.trim();
        if !trimmed.is_empty() && !trimmed.starts_with('@') {
            return trimmed.to_string();
        }
    }

    if let Some(path) = exe_path {
        if let Some(stem) = Path::new(path).file_stem().and_then(|s| s.to_str()) {
            let lower = stem.to_lowercase();
            let mapped = match lower.as_str() {
                "chrome" => Some("Google Chrome"),
                "msedge" => Some("Microsoft Edge"),
                "firefox" => Some("Firefox"),
                "opera" => Some("Opera"),
                "brave" => Some("Brave"),
                "browser" => Some(if crate::i18n::runtime_is_en() {
                    "Yandex Browser"
                } else {
                    "Яндекс Браузер"
                }),
                "discord" => Some("Discord"),
                "telegram" => Some("Telegram"),
                "spotify" => Some("Spotify"),
                "yandexmusic" => Some(if crate::i18n::runtime_is_en() {
                    "Yandex Music"
                } else {
                    "Яндекс Музыка"
                }),
                "steam" | "steamwebhelper" => Some("Steam"),
                "obs64" | "obs32" => Some("OBS Studio"),
                "vlc" => Some("VLC"),
                "mpv" => Some("mpv"),
                "code" => Some("VS Code"),
                "aimp" => Some("AIMP"),
                "foobar2000" => Some("foobar2000"),
                _ => None,
            };
            if let Some(pretty) = mapped {
                return pretty.to_string();
            }
            // Делаем первую букву заглавной для аккуратного вида
            let mut chars = stem.chars();
            if let Some(first) = chars.next() {
                return format!("{}{}", first.to_uppercase(), chars.as_str());
            }
        }
    }

    if crate::i18n::runtime_is_en() {
        format!("Process {pid}")
    } else {
        format!("Процесс {pid}")
    }
}

fn session_group_key(is_system: bool, exe_path: Option<&str>, pid: u32) -> String {
    if is_system {
        return "system".to_string();
    }
    if let Some(path) = exe_path {
        if let Some(file_name) = Path::new(path).file_name().and_then(|s| s.to_str()) {
            return format!("exe:{}", file_name.to_lowercase());
        }
    }
    format!("pid:{pid}")
}

fn get_cached_icon(
    exe_path: Option<&str>,
    icon_cache: &Mutex<HashMap<String, Option<String>>>,
) -> Option<String> {
    let path = exe_path?;
    let cache_key = path.to_lowercase();

    if let Ok(guard) = icon_cache.lock() {
        if let Some(cached) = guard.get(&cache_key) {
            return cached.clone();
        }
    }

    let extracted = extract_file_icon_data_url(path);
    if let Ok(mut guard) = icon_cache.lock() {
        if guard.len() > 96 {
            guard.clear();
        }
        guard.insert(cache_key, extracted.clone());
    }
    extracted
}

/// Читает все активные и недавние аудиосессии программ на текущем устройстве вывода (Core Audio)
pub fn list_audio_sessions(
    icon_cache: &Mutex<HashMap<String, Option<String>>>,
) -> Vec<AudioSessionInfo> {
    #[cfg(windows)]
    {
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);

            let Ok(enumerator): windows::core::Result<IMMDeviceEnumerator> =
                CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)
            else {
                return Vec::new();
            };
            let Ok(device) = enumerator.GetDefaultAudioEndpoint(eRender, eMultimedia) else {
                return Vec::new();
            };
            let Ok(manager): windows::core::Result<IAudioSessionManager2> =
                device.Activate(CLSCTX_ALL, None)
            else {
                return Vec::new();
            };
            let Ok(session_enum) = manager.GetSessionEnumerator() else {
                return Vec::new();
            };
            let Ok(count) = session_enum.GetCount() else {
                return Vec::new();
            };

            let mut grouped: HashMap<String, AudioSessionInfo> = HashMap::new();

            for i in 0..count {
                let Ok(ctrl) = session_enum.GetSession(i) else {
                    continue;
                };
                let state = ctrl.GetState().unwrap_or(AudioSessionStateExpired);
                if state == AudioSessionStateExpired {
                    continue;
                }

                let Ok(ctrl2) = ctrl.cast::<IAudioSessionControl2>() else {
                    continue;
                };
                let Ok(simple_vol) = ctrl.cast::<ISimpleAudioVolume>() else {
                    continue;
                };

                let is_system = ctrl2.IsSystemSoundsSession() == S_OK;
                let pid = ctrl2.GetProcessId().unwrap_or(0);
                let is_system_effective = is_system || pid == 0;

                let display_name = ctrl.GetDisplayName().ok().and_then(|pwstr| {
                    if pwstr.is_null() {
                        None
                    } else {
                        let s = pwstr.to_string().ok();
                        CoTaskMemFree(Some(pwstr.0 as *const core::ffi::c_void));
                        s
                    }
                });

                let exe_path = if is_system_effective {
                    None
                } else {
                    query_process_exe_path(pid)
                };

                let key = session_group_key(is_system_effective, exe_path.as_deref(), pid);
                let volume = simple_vol
                    .GetMasterVolume()
                    .map(|v| (v * 100.0).round().clamp(0.0, 100.0) as u8)
                    .unwrap_or(100);
                let muted = simple_vol.GetMute().map(|b| b.as_bool()).unwrap_or(false);
                let is_active = state == AudioSessionStateActive;

                if let Some(existing) = grouped.get_mut(&key) {
                    // Если у приложения несколько сессий, считаем его активным, если активна хотя бы одна
                    if is_active {
                        existing.is_active = true;
                        existing.volume = volume;
                        existing.muted = muted;
                    }
                } else {
                    let name = if is_system_effective {
                        crate::i18n::pick("Системные звуки", "System sounds").to_string()
                    } else {
                        friendly_app_name(display_name.as_deref(), exe_path.as_deref(), pid)
                    };
                    let icon = get_cached_icon(exe_path.as_deref(), icon_cache);

                    grouped.insert(
                        key.clone(),
                        AudioSessionInfo {
                            key,
                            pid,
                            name,
                            icon,
                            volume,
                            muted,
                            is_active,
                            is_system: is_system_effective,
                        },
                    );
                }
            }

            let mut list: Vec<AudioSessionInfo> = grouped.into_values().collect();
            list.sort_by(|a, b| {
                // Сначала активные приложения, затем неактивные, системные звуки в конце
                a.is_system
                    .cmp(&b.is_system)
                    .then_with(|| b.is_active.cmp(&a.is_active))
                    .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
            });
            list
        }
    }

    #[cfg(not(windows))]
    {
        let _ = icon_cache;
        Vec::new()
    }
}

/// Устанавливает громкость (0..=100) для всех аудиосессий, совпадающих с ключом `session_key`
pub fn set_session_volume_by_key(session_key: &str, volume: u8) -> Result<(), String> {
    let clamped = volume.min(100);
    let scalar = (clamped as f32) / 100.0;

    #[cfg(windows)]
    {
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);

            let en = crate::i18n::runtime_is_en();
            let enumerator: IMMDeviceEnumerator =
                CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL).map_err(|e| {
                    if en {
                        format!("Core Audio unavailable: {e}")
                    } else {
                        format!("Core Audio недоступен: {e}")
                    }
                })?;
            let device = enumerator
                .GetDefaultAudioEndpoint(eRender, eMultimedia)
                .map_err(|e| {
                    if en {
                        format!("No active audio device: {e}")
                    } else {
                        format!("Нет активного аудиоустройства: {e}")
                    }
                })?;
            let manager: IAudioSessionManager2 = device.Activate(CLSCTX_ALL, None).map_err(|e| {
                if en {
                    format!("Failed to open session mixer: {e}")
                } else {
                    format!("Не удалось открыть микшер сессий: {e}")
                }
            })?;
            let session_enum = manager.GetSessionEnumerator().map_err(|e| {
                if en {
                    format!("Failed to enumerate sessions: {e}")
                } else {
                    format!("Ошибка перечисления сессий: {e}")
                }
            })?;
            let count = session_enum.GetCount().unwrap_or(0);

            for i in 0..count {
                let Ok(ctrl) = session_enum.GetSession(i) else {
                    continue;
                };
                if ctrl.GetState().unwrap_or(AudioSessionStateExpired) == AudioSessionStateExpired {
                    continue;
                }
                let Ok(ctrl2) = ctrl.cast::<IAudioSessionControl2>() else {
                    continue;
                };
                let is_system = ctrl2.IsSystemSoundsSession() == S_OK;
                let pid = ctrl2.GetProcessId().unwrap_or(0);
                let is_system_effective = is_system || pid == 0;
                let exe_path = if is_system_effective {
                    None
                } else {
                    query_process_exe_path(pid)
                };
                let key = session_group_key(is_system_effective, exe_path.as_deref(), pid);
                if key == session_key {
                    if let Ok(vol) = ctrl.cast::<ISimpleAudioVolume>() {
                        if clamped > 0 {
                            let _ = vol.SetMute(false, std::ptr::null());
                        }
                        let _ = vol.SetMasterVolume(scalar, std::ptr::null());
                    }
                }
            }
        }
        Ok(())
    }

    #[cfg(not(windows))]
    {
        let _ = (session_key, scalar);
        Ok(())
    }
}

/// Переключает mute для всех аудиосессий, совпадающих с ключом `session_key`
pub fn toggle_session_mute_by_key(session_key: &str) -> Result<bool, String> {
    #[cfg(windows)]
    {
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);

            let en = crate::i18n::runtime_is_en();
            let enumerator: IMMDeviceEnumerator =
                CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL).map_err(|e| {
                    if en {
                        format!("Core Audio unavailable: {e}")
                    } else {
                        format!("Core Audio недоступен: {e}")
                    }
                })?;
            let device = enumerator
                .GetDefaultAudioEndpoint(eRender, eMultimedia)
                .map_err(|e| {
                    if en {
                        format!("No active audio device: {e}")
                    } else {
                        format!("Нет активного аудиоустройства: {e}")
                    }
                })?;
            let manager: IAudioSessionManager2 = device.Activate(CLSCTX_ALL, None).map_err(|e| {
                if en {
                    format!("Failed to open session mixer: {e}")
                } else {
                    format!("Не удалось открыть микшер сессий: {e}")
                }
            })?;
            let session_enum = manager.GetSessionEnumerator().map_err(|e| {
                if en {
                    format!("Failed to enumerate sessions: {e}")
                } else {
                    format!("Ошибка перечисления сессий: {e}")
                }
            })?;
            let count = session_enum.GetCount().unwrap_or(0);

            let mut target_mute: Option<bool> = None;

            for i in 0..count {
                let Ok(ctrl) = session_enum.GetSession(i) else {
                    continue;
                };
                if ctrl.GetState().unwrap_or(AudioSessionStateExpired) == AudioSessionStateExpired {
                    continue;
                }
                let Ok(ctrl2) = ctrl.cast::<IAudioSessionControl2>() else {
                    continue;
                };
                let is_system = ctrl2.IsSystemSoundsSession() == S_OK;
                let pid = ctrl2.GetProcessId().unwrap_or(0);
                let is_system_effective = is_system || pid == 0;
                let exe_path = if is_system_effective {
                    None
                } else {
                    query_process_exe_path(pid)
                };
                let key = session_group_key(is_system_effective, exe_path.as_deref(), pid);
                if key == session_key {
                    if let Ok(vol) = ctrl.cast::<ISimpleAudioVolume>() {
                        let next = match target_mute {
                            Some(val) => val,
                            None => {
                                let cur = vol.GetMute().map(|b| b.as_bool()).unwrap_or(false);
                                target_mute = Some(!cur);
                                !cur
                            }
                        };
                        let _ = vol.SetMute(next, std::ptr::null());
                    }
                }
            }

            Ok(target_mute.unwrap_or(false))
        }
    }

    #[cfg(not(windows))]
    {
        let _ = session_key;
        Ok(false)
    }
}
