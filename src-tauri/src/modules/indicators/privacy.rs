use serde::Serialize;

#[cfg(windows)]
use std::collections::HashMap;
#[cfg(windows)]
use std::path::Path;
#[cfg(windows)]
use std::time::{SystemTime, UNIX_EPOCH};
#[cfg(windows)]
use windows::{
    core::{GUID, Interface, PCWSTR, PWSTR},
    Win32::{
        Devices::{
            DeviceAndDriverInstallation::{
                SetupDiDestroyDeviceInfoList, SetupDiEnumDeviceInfo, SetupDiGetClassDevsW,
                SetupDiGetDevicePropertyW, DIGCF_PRESENT, SP_DEVINFO_DATA,
            },
            Properties::{DEVPROPKEY, DEVPROPTYPE},
        },
        Foundation::{CloseHandle, FILETIME, S_OK},
        Media::Audio::{
            eCapture, AudioSessionStateActive, IAudioSessionControl2, IAudioSessionManager2,
            IMMDeviceEnumerator, MMDeviceEnumerator, DEVICE_STATE_ACTIVE,
        },
        System::{
            Com::{CoCreateInstance, CoInitializeEx, CLSCTX_ALL, COINIT_MULTITHREADED},
            Diagnostics::ToolHelp::{
                CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
                TH32CS_SNAPPROCESS,
            },
            Registry::{
                RegCloseKey, RegEnumKeyExW, RegOpenKeyExW, RegQueryValueExW, HKEY,
                HKEY_CURRENT_USER, KEY_READ, REG_QWORD, REG_VALUE_TYPE,
            },
            SystemInformation::GetTickCount64,
            Threading::{
                GetProcessTimes, OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32,
                PROCESS_QUERY_LIMITED_INFORMATION,
            },
        },
    },
};

/// Статус занятости микрофона и веб-камеры
#[derive(Debug, Clone, Serialize, Default, PartialEq, Eq)]
pub struct PrivacyIndicator {
    pub mic_active: bool,
    pub mic_apps: Vec<String>,
    pub cam_active: bool,
    pub cam_apps: Vec<String>,
}

#[cfg(windows)]
const GUID_DEVCLASS_CAMERA: GUID = GUID::from_u128(0xCA3E7AB9_B4C3_4AE6_8251_579EF933890F);

#[cfg(windows)]
const DEVPKEY_DEVICE_POWER_DATA: DEVPROPKEY = DEVPROPKEY {
    fmtid: GUID::from_u128(0xA45C254E_DF1C_4EFD_8020_67D146A850E0),
    pid: 32,
};

#[cfg(windows)]
fn to_wide_null(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

#[cfg(windows)]
fn read_reg_qword(hkey: HKEY, name: &str) -> Option<u64> {
    let wname = to_wide_null(name);
    let mut val_type = REG_VALUE_TYPE::default();
    let mut data: u64 = 0;
    let mut size = std::mem::size_of::<u64>() as u32;
    let status = unsafe {
        RegQueryValueExW(
            hkey,
            PCWSTR(wname.as_ptr()),
            None,
            Some(&mut val_type),
            Some(&mut data as *mut u64 as *mut u8),
            Some(&mut size),
        )
    };
    if status.is_ok() && val_type == REG_QWORD && size == 8 {
        Some(data)
    } else {
        None
    }
}

#[cfg(windows)]
fn prettify_exe_stem(stem: &str) -> String {
    match stem.to_lowercase().as_str() {
        "chrome" => "Google Chrome".to_string(),
        "msedge" => "Microsoft Edge".to_string(),
        "firefox" => "Firefox".to_string(),
        "opera" => "Opera".to_string(),
        "brave" => "Brave".to_string(),
        "browser" => crate::i18n::pick("Яндекс Браузер", "Yandex Browser").to_string(),
        "discord" => "Discord".to_string(),
        "telegram" => "Telegram".to_string(),
        "obs64" | "obs32" => "OBS Studio".to_string(),
        "zoom" => "Zoom".to_string(),
        "skype" => "Skype".to_string(),
        "steam" | "steamwebhelper" => "Steam".to_string(),
        _ => {
            let mut chars = stem.chars();
            if let Some(first) = chars.next() {
                format!("{}{}", first.to_uppercase(), chars.as_str())
            } else {
                stem.to_string()
            }
        }
    }
}

/// Превращает имя ключа реестра (например `C:#Program Files#Discord#Discord.exe` или UWP AUMID) в аккуратное имя приложения
#[cfg(windows)]
fn prettify_consent_app_name(raw_key: &str) -> String {
    if raw_key.contains('#') {
        let path_like = raw_key.replace('#', "\\");
        if let Some(stem) = Path::new(&path_like).file_stem().and_then(|s| s.to_str()) {
            return prettify_exe_stem(stem);
        }
    }

    // UWP пакеты вида Microsoft.WindowsCamera_8wekyb3d8bbwe
    let base = raw_key.split('_').next().unwrap_or(raw_key);
    let tail = base.rsplit('.').next().unwrap_or(base);
    tail.to_string()
}

#[cfg(windows)]
fn push_unique_app(out: &mut Vec<String>, name: String) {
    if !name.trim().is_empty() && !out.iter().any(|x| x.eq_ignore_ascii_case(&name)) {
        out.push(name);
    }
}

#[cfg(windows)]
fn query_pid_pretty_name(pid: u32) -> Option<String> {
    if pid <= 4 {
        return None;
    }
    unsafe {
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let mut buf = vec![0u16; 320];
        let mut len = buf.len() as u32;
        let ok = QueryFullProcessImageNameW(
            handle,
            PROCESS_NAME_WIN32,
            PWSTR(buf.as_mut_ptr()),
            &mut len,
        )
        .is_ok();
        let _ = CloseHandle(handle);
        if ok && len > 0 {
            let full = String::from_utf16_lossy(&buf[..len as usize]);
            let stem = Path::new(&full).file_stem().and_then(|s| s.to_str())?;
            Some(prettify_exe_stem(stem))
        } else {
            None
        }
    }
}

/// Читает живые активные сессии захвата звука через Windows Core Audio (WASAPI eCapture)
#[cfg(windows)]
fn collect_active_capture_apps(own_pid: u32, out: &mut Vec<String>) {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);

        let Ok(enumerator): windows::core::Result<IMMDeviceEnumerator> =
            CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)
        else {
            return;
        };
        let Ok(collection) = enumerator.EnumAudioEndpoints(eCapture, DEVICE_STATE_ACTIVE) else {
            return;
        };
        let Ok(dev_count) = collection.GetCount() else {
            return;
        };

        for d_idx in 0..dev_count {
            let Ok(device) = collection.Item(d_idx) else {
                continue;
            };
            let Ok(manager): windows::core::Result<IAudioSessionManager2> =
                device.Activate(CLSCTX_ALL, None)
            else {
                continue;
            };
            let Ok(ses_enum) = manager.GetSessionEnumerator() else {
                continue;
            };
            let Ok(ses_count) = ses_enum.GetCount() else {
                continue;
            };

            for s_idx in 0..ses_count {
                let Ok(ctrl) = ses_enum.GetSession(s_idx) else {
                    continue;
                };
                if ctrl.GetState() != Ok(AudioSessionStateActive) {
                    continue;
                }
                let Ok(ctrl2) = ctrl.cast::<IAudioSessionControl2>() else {
                    continue;
                };
                if ctrl2.IsSystemSoundsSession() == S_OK {
                    continue;
                }
                let pid = ctrl2.GetProcessId().unwrap_or(0);
                if pid <= 4 || pid == own_pid {
                    continue;
                }
                let name = query_pid_pretty_name(pid).unwrap_or_else(|| format!("PID {pid}"));
                push_unique_app(out, name);
            }
        }
    }
}

/// Проверяет питание устройств класса Camera через DEVPKEY_Device_PowerData (PowerDeviceD0 == 1)
#[cfg(windows)]
fn is_any_camera_powered_d0() -> bool {
    unsafe {
        let Ok(hdev) = SetupDiGetClassDevsW(
            Some(&GUID_DEVCLASS_CAMERA),
            PCWSTR::null(),
            None,
            DIGCF_PRESENT,
        ) else {
            return false;
        };

        let mut active = false;
        let mut idx = 0u32;
        loop {
            let mut dev_info = SP_DEVINFO_DATA {
                cbSize: std::mem::size_of::<SP_DEVINFO_DATA>() as u32,
                ..Default::default()
            };
            if SetupDiEnumDeviceInfo(hdev, idx, &mut dev_info).is_err() {
                break;
            }
            idx += 1;

            let mut prop_type = DEVPROPTYPE::default();
            let mut buf = [0u8; 64];
            let mut req_size = 0u32;
            if SetupDiGetDevicePropertyW(
                hdev,
                &dev_info,
                &DEVPKEY_DEVICE_POWER_DATA,
                &mut prop_type,
                Some(&mut buf),
                Some(&mut req_size),
                0,
            )
            .is_ok()
                && req_size >= 8
            {
                // CM_POWER_DATA.PD_MostRecentPowerState: 1 = PowerDeviceD0 (включена)
                let power_state = u32::from_le_bytes([buf[4], buf[5], buf[6], buf[7]]);
                if power_state == 1 {
                    active = true;
                    break;
                }
            }
        }

        let _ = SetupDiDestroyDeviceInfoList(hdev);
        active
    }
}

#[cfg(windows)]
struct RawConsentCandidate {
    sub_name: String,
    start_ft: u64,
    is_non_packaged: bool,
}

#[cfg(windows)]
fn approx_boot_filetime() -> u64 {
    const EPOCH_DIFF_100NS: u64 = 116_444_736_000_000_000;
    let now_ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    let now_ft = EPOCH_DIFF_100NS.saturating_add(now_ms.saturating_mul(10_000));
    let uptime_100ns = unsafe { GetTickCount64() }.saturating_mul(10_000);
    now_ft
        .saturating_sub(uptime_100ns)
        .saturating_sub(60 * 10_000_000)
}

#[cfg(windows)]
fn collect_running_proc_starts() -> HashMap<String, u64> {
    let mut map: HashMap<String, u64> = HashMap::new();
    unsafe {
        let Ok(snap) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else {
            return map;
        };
        let mut entry = PROCESSENTRY32W {
            dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32,
            ..Default::default()
        };
        if Process32FirstW(snap, &mut entry).is_ok() {
            loop {
                let pid = entry.th32ProcessID;
                if pid > 4 {
                    if let Ok(handle) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) {
                        let mut buf = vec![0u16; 320];
                        let mut len = buf.len() as u32;
                        if QueryFullProcessImageNameW(
                            handle,
                            PROCESS_NAME_WIN32,
                            PWSTR(buf.as_mut_ptr()),
                            &mut len,
                        )
                        .is_ok()
                            && len > 0
                        {
                            let full_lower =
                                String::from_utf16_lossy(&buf[..len as usize]).to_lowercase();
                            let mut cr = FILETIME::default();
                            let mut ex = FILETIME::default();
                            let mut kr = FILETIME::default();
                            let mut us = FILETIME::default();
                            if GetProcessTimes(handle, &mut cr, &mut ex, &mut kr, &mut us).is_ok() {
                                let cr_u64 =
                                    ((cr.dwHighDateTime as u64) << 32) | (cr.dwLowDateTime as u64);
                                map.entry(full_lower)
                                    .and_modify(|e| {
                                        if cr_u64 < *e {
                                            *e = cr_u64;
                                        }
                                    })
                                    .or_insert(cr_u64);
                            }
                        }
                        let _ = CloseHandle(handle);
                    }
                }
                if Process32NextW(snap, &mut entry).is_err() {
                    break;
                }
            }
        }
        let _ = CloseHandle(snap);
    }
    map
}

#[cfg(windows)]
fn scan_consent_subkey(
    parent_path: &str,
    boot_ft: u64,
    is_non_packaged: bool,
    out: &mut Vec<RawConsentCandidate>,
) {
    let wpath = to_wide_null(parent_path);
    let mut parent = HKEY::default();
    if unsafe { RegOpenKeyExW(HKEY_CURRENT_USER, PCWSTR(wpath.as_ptr()), 0, KEY_READ, &mut parent) }
        .is_err()
    {
        return;
    }

    let mut idx = 0u32;
    let mut name_buf = vec![0u16; 512];
    loop {
        let mut name_len = name_buf.len() as u32;
        let res = unsafe {
            RegEnumKeyExW(
                parent,
                idx,
                PWSTR(name_buf.as_mut_ptr()),
                &mut name_len,
                None,
                PWSTR::null(),
                None,
                None,
            )
        };
        if res.is_err() {
            break;
        }
        idx += 1;

        let sub_name = String::from_utf16_lossy(&name_buf[..name_len as usize]);
        if sub_name.eq_ignore_ascii_case("NonPackaged") {
            let nested = format!("{parent_path}\\NonPackaged");
            scan_consent_subkey(&nested, boot_ft, true, out);
            continue;
        }

        let full_sub = to_wide_null(&sub_name);
        let mut child = HKEY::default();
        if unsafe { RegOpenKeyExW(parent, PCWSTR(full_sub.as_ptr()), 0, KEY_READ, &mut child) }
            .is_ok()
        {
            let start = read_reg_qword(child, "LastUsedTimeStart").unwrap_or(0);
            let stop = read_reg_qword(child, "LastUsedTimeStop").unwrap_or(1);
            unsafe {
                let _ = RegCloseKey(child);
            }
            if start > 0 && stop == 0 && start >= boot_ft {
                out.push(RawConsentCandidate {
                    sub_name,
                    start_ft: start,
                    is_non_packaged,
                });
            }
        }
    }

    unsafe {
        let _ = RegCloseKey(parent);
    }
}

#[cfg(windows)]
fn resolve_verified_apps(
    candidates: Vec<RawConsentCandidate>,
    proc_starts: &Option<HashMap<String, u64>>,
    out: &mut Vec<String>,
) {
    for c in candidates {
        if c.is_non_packaged {
            let Some(ref procs) = proc_starts else {
                continue;
            };
            let exe_lower = c.sub_name.replace('#', "\\").to_lowercase();
            let Some(&proc_cr) = procs.get(&exe_lower) else {
                continue;
            };
            if c.start_ft.saturating_add(10 * 10_000_000) < proc_cr {
                continue;
            }
        }
        push_unique_app(out, prettify_consent_app_name(&c.sub_name));
    }
}

/// Проверяет, какие приложения сейчас активно используют микрофон и веб-камеру
pub fn read_privacy_status() -> PrivacyIndicator {
    #[cfg(windows)]
    {
        let own_pid = std::process::id();
        let mut mic_apps = Vec::new();
        let mut cam_apps = Vec::new();

        // 1. Живые потоки захвата микрофона через Core Audio (мгновенный отклик без задержек реестра)
        collect_active_capture_apps(own_pid, &mut mic_apps);

        // 2. Реестр CapabilityAccessManager (дополняет UWP/веб-камеру с отсечением зависших старых записей)
        let boot_ft = approx_boot_filetime();
        let mut mic_raw = Vec::new();
        let mut cam_raw = Vec::new();
        scan_consent_subkey(
            r"Software\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\microphone",
            boot_ft,
            false,
            &mut mic_raw,
        );
        scan_consent_subkey(
            r"Software\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\webcam",
            boot_ft,
            false,
            &mut cam_raw,
        );

        let need_proc_check = mic_raw.iter().any(|c| c.is_non_packaged)
            || cam_raw.iter().any(|c| c.is_non_packaged);
        let proc_starts = if need_proc_check {
            Some(collect_running_proc_starts())
        } else {
            None
        };

        resolve_verified_apps(mic_raw, &proc_starts, &mut mic_apps);
        resolve_verified_apps(cam_raw, &proc_starts, &mut cam_apps);

        // 3. Резервная аппаратная проверка камеры (PowerDeviceD0), если реестр не обновился
        if cam_apps.is_empty() && is_any_camera_powered_d0() {
            cam_apps.push(crate::i18n::pick("Камера", "Camera").to_string());
        }

        PrivacyIndicator {
            mic_active: !mic_apps.is_empty(),
            mic_apps,
            cam_active: !cam_apps.is_empty(),
            cam_apps,
        }
    }

    #[cfg(not(windows))]
    {
        PrivacyIndicator::default()
    }
}
