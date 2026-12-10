use serde::Serialize;

#[cfg(windows)]
use std::path::Path;
#[cfg(windows)]
use windows::{
    core::{PCWSTR, PWSTR},
    Win32::System::Registry::{
        RegCloseKey, RegEnumKeyExW, RegOpenKeyExW, RegQueryValueExW, HKEY, HKEY_CURRENT_USER,
        KEY_READ, REG_QWORD, REG_VALUE_TYPE,
    },
};

/// Статус занятости микрофона и веб-камеры (Windows CapabilityAccessManager)
#[derive(Debug, Clone, Serialize, Default, PartialEq, Eq)]
pub struct PrivacyIndicator {
    pub mic_active: bool,
    pub mic_apps: Vec<String>,
    pub cam_active: bool,
    pub cam_apps: Vec<String>,
}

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

/// Превращает имя ключа реестра (например `C:#Program Files#Discord#Discord.exe` или UWP AUMID) в аккуратное имя приложения
#[cfg(windows)]
fn prettify_consent_app_name(raw_key: &str) -> String {
    if raw_key.contains('#') {
        let path_like = raw_key.replace('#', "\\");
        if let Some(stem) = Path::new(&path_like).file_stem().and_then(|s| s.to_str()) {
            let lower = stem.to_lowercase();
            return match lower.as_str() {
                "chrome" => "Google Chrome".to_string(),
                "msedge" => "Microsoft Edge".to_string(),
                "firefox" => "Firefox".to_string(),
                "discord" => "Discord".to_string(),
                "telegram" => "Telegram".to_string(),
                "obs64" | "obs32" => "OBS Studio".to_string(),
                "zoom" => "Zoom".to_string(),
                "skype" => "Skype".to_string(),
                _ => {
                    let mut chars = stem.chars();
                    if let Some(first) = chars.next() {
                        format!("{}{}", first.to_uppercase(), chars.as_str())
                    } else {
                        stem.to_string()
                    }
                }
            };
        }
    }

    // UWP пакеты вида Microsoft.WindowsCamera_8wekyb3d8bbwe
    let base = raw_key.split('_').next().unwrap_or(raw_key);
    let tail = base.rsplit('.').next().unwrap_or(base);
    tail.to_string()
}

#[cfg(windows)]
fn scan_consent_subkey(parent_path: &str, out: &mut Vec<String>) {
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
            scan_consent_subkey(&nested, out);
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
            // Активная сессия микрофона/камеры: время старта > 0 и время остановки == 0
            if start > 0 && stop == 0 {
                let pretty = prettify_consent_app_name(&sub_name);
                if !out.iter().any(|x| x.eq_ignore_ascii_case(&pretty)) {
                    out.push(pretty);
                }
            }
        }
    }

    unsafe {
        let _ = RegCloseKey(parent);
    }
}

/// Проверяет, какие приложения сейчас активно используют микрофон и веб-камеру
pub fn read_privacy_status() -> PrivacyIndicator {
    #[cfg(windows)]
    {
        let mut mic_apps = Vec::new();
        let mut cam_apps = Vec::new();
        scan_consent_subkey(
            r"Software\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\microphone",
            &mut mic_apps,
        );
        scan_consent_subkey(
            r"Software\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\webcam",
            &mut cam_apps,
        );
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
