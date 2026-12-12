use serde::Serialize;

#[cfg(windows)]
use std::mem::size_of;
#[cfg(windows)]
use std::os::windows::process::CommandExt;
#[cfg(windows)]
use std::process::Command;

#[cfg(windows)]
use windows::Win32::{
    Devices::Display::{
        DestroyPhysicalMonitors, GetMonitorBrightness, GetNumberOfPhysicalMonitorsFromHMONITOR,
        GetPhysicalMonitorsFromHMONITOR, SetMonitorBrightness, PHYSICAL_MONITOR,
    },
    Foundation::{BOOL, LPARAM, RECT},
    Graphics::Gdi::{EnumDisplayMonitors, GetMonitorInfoW, HDC, HMONITOR, MONITORINFOEXW},
    UI::WindowsAndMessaging::MONITORINFOF_PRIMARY,
};

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// Информация об одном мониторе с поддержкой программного управления яркостью
#[derive(Debug, Clone, Serialize)]
pub struct MonitorBrightnessInfo {
    pub id: String,
    pub name: String,
    pub brightness: u32,
    pub is_primary: bool,
    pub is_wmi: bool,
}

#[cfg(windows)]
unsafe extern "system" fn collect_hmonitors_proc(
    hmonitor: HMONITOR,
    _hdc: HDC,
    _rect: *mut RECT,
    lparam: LPARAM,
) -> BOOL {
    let list = &mut *(lparam.0 as *mut Vec<HMONITOR>);
    list.push(hmonitor);
    BOOL(1)
}

#[cfg(windows)]
fn list_hmonitors() -> Vec<HMONITOR> {
    let mut monitors: Vec<HMONITOR> = Vec::new();
    unsafe {
        let _ = EnumDisplayMonitors(
            None,
            None,
            Some(collect_hmonitors_proc),
            LPARAM((&mut monitors as *mut Vec<HMONITOR>) as isize),
        );
    }
    monitors
}

#[cfg(windows)]
fn utf16_slice_to_string(buf: &[u16]) -> String {
    let end = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
    String::from_utf16_lossy(&buf[..end]).trim().to_string()
}

#[cfg(windows)]
fn read_wmi_brightness() -> Option<u32> {
    let out = Command::new("powershell.exe")
        .creation_flags(CREATE_NO_WINDOW)
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            "(Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness -ErrorAction SilentlyContinue | Select-Object -First 1).CurrentBrightness",
        ])
        .output()
        .ok()?;
    if !out.status.success() {
        return None;
    }
    let txt = String::from_utf8_lossy(&out.stdout);
    txt.trim().parse::<u32>().ok().map(|v| v.min(100))
}

#[cfg(windows)]
fn set_wmi_brightness(clamped: u32) -> bool {
    let cmd = format!(
        "$m = Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods -ErrorAction SilentlyContinue | Select-Object -First 1; if ($m) {{ Invoke-CimMethod -InputObject $m -MethodName WmiSetBrightness -Arguments @{{ Brightness = [byte]{clamped}; Timeout = [uint32]1 }} | Out-Null; 'OK' }}"
    );
    if let Ok(out) = Command::new("powershell.exe")
        .creation_flags(CREATE_NO_WINDOW)
        .args(["-NoProfile", "-NonInteractive", "-Command", &cmd])
        .output()
    {
        return String::from_utf8_lossy(&out.stdout).contains("OK");
    }
    false
}

/// Возвращает список всех мониторов, поддерживающих регулировку яркости (DDC/CI и встроенный экран ноутбука WMI)
pub fn list_monitors_brightness(include_wmi_probe: bool) -> Vec<MonitorBrightnessInfo> {
    #[cfg(windows)]
    {
        let mut results: Vec<MonitorBrightnessInfo> = Vec::new();
        let hmonitors = list_hmonitors();
        let mut has_primary_ddc = false;

        for (mon_idx, hmon) in hmonitors.iter().copied().enumerate() {
            unsafe {
                let mut info = MONITORINFOEXW::default();
                info.monitorInfo.cbSize = size_of::<MONITORINFOEXW>() as u32;
                let is_primary = GetMonitorInfoW(hmon, &mut info.monitorInfo).as_bool()
                    && (info.monitorInfo.dwFlags & MONITORINFOF_PRIMARY) != 0;

                let mut count = 0u32;
                if GetNumberOfPhysicalMonitorsFromHMONITOR(hmon, &mut count).is_err() || count == 0
                {
                    continue;
                }
                let mut phys = vec![PHYSICAL_MONITOR::default(); count as usize];
                if GetPhysicalMonitorsFromHMONITOR(hmon, &mut phys).is_err() {
                    continue;
                }

                for (phys_idx, pm) in phys.iter().enumerate() {
                    let mut min_b = 0u32;
                    let mut cur_b = 0u32;
                    let mut max_b = 0u32;
                    if GetMonitorBrightness(pm.hPhysicalMonitor, &mut min_b, &mut cur_b, &mut max_b)
                        != 0
                        && max_b > min_b
                    {
                        let pct = (((cur_b.saturating_sub(min_b)) * 100) / (max_b - min_b)).min(100);
                        let desc_buf = pm.szPhysicalMonitorDescription;
                        let raw_desc = utf16_slice_to_string(&desc_buf);
                        let display_num = mon_idx + 1;
                        let name = if raw_desc.is_empty()
                            || raw_desc.eq_ignore_ascii_case("Generic PnP Monitor")
                            || raw_desc.eq_ignore_ascii_case("Универсальный монитор PnP")
                        {
                            let en = crate::i18n::runtime_is_en();
                            if is_primary {
                                if en {
                                    format!("Primary Monitor ({display_num})")
                                } else {
                                    format!("Основной монитор ({display_num})")
                                }
                            } else if en {
                                format!("Monitor {display_num}")
                            } else {
                                format!("Монитор {display_num}")
                            }
                        } else {
                            raw_desc
                        };

                        if is_primary {
                            has_primary_ddc = true;
                        }
                        results.push(MonitorBrightnessInfo {
                            id: format!("ddc:{mon_idx}:{phys_idx}"),
                            name,
                            brightness: pct,
                            is_primary,
                            is_wmi: false,
                        });
                    }
                }

                let _ = DestroyPhysicalMonitors(&phys);
            }
        }

        // Проверяем встроенную матрицу ноутбука через WMI, если DDC/CI не нашёл мониторов или ноутбучный экран не в DDC
        if results.is_empty() || (include_wmi_probe && !has_primary_ddc) {
            if let Some(wmi_pct) = read_wmi_brightness() {
                results.insert(
                    0,
                    MonitorBrightnessInfo {
                        id: "wmi:0".to_string(),
                        name: crate::i18n::pick("Экран ноутбука", "Laptop display").to_string(),
                        brightness: wmi_pct,
                        is_primary: true,
                        is_wmi: true,
                    },
                );
            }
        }

        results
    }

    #[cfg(not(windows))]
    {
        let _ = include_wmi_probe;
        Vec::new()
    }
}

/// Устанавливает яркость конкретного монитора (`ddc:i:j` или `wmi:0`)
pub fn set_single_monitor_brightness(monitor_id: &str, percent: u32) -> Result<u32, String> {
    let en = crate::i18n::runtime_is_en();
    let clamped = percent.min(100);

    #[cfg(windows)]
    {
        if monitor_id == "wmi:0" {
            return if set_wmi_brightness(clamped) {
                Ok(clamped)
            } else {
                Err(if en {
                    "Failed to change laptop display brightness"
                } else {
                    "Не удалось изменить яркость экрана ноутбука"
                }
                .to_string())
            };
        }

        if let Some(rest) = monitor_id.strip_prefix("ddc:") {
            let mut parts = rest.split(':');
            let mon_idx: usize = parts
                .next()
                .and_then(|s| s.parse().ok())
                .ok_or_else(|| {
                    if en {
                        "Invalid monitor ID"
                    } else {
                        "Неверный идентификатор монитора"
                    }
                    .to_string()
                })?;
            let phys_idx: usize = parts
                .next()
                .and_then(|s| s.parse().ok())
                .ok_or_else(|| {
                    if en {
                        "Invalid monitor index"
                    } else {
                        "Неверный индекс монитора"
                    }
                    .to_string()
                })?;

            let hmonitors = list_hmonitors();
            let Some(&hmon) = hmonitors.get(mon_idx) else {
                return Err(if en {
                    "Monitor not found"
                } else {
                    "Монитор не найден"
                }
                .to_string());
            };

            unsafe {
                let mut count = 0u32;
                if GetNumberOfPhysicalMonitorsFromHMONITOR(hmon, &mut count).is_err() || count == 0
                {
                    return Err(if en {
                        "Failed to access monitor"
                    } else {
                        "Не удалось получить доступ к монитору"
                    }
                    .to_string());
                }
                let mut phys = vec![PHYSICAL_MONITOR::default(); count as usize];
                if GetPhysicalMonitorsFromHMONITOR(hmon, &mut phys).is_err() {
                    return Err(if en {
                        "Failed to read physical monitors"
                    } else {
                        "Ошибка чтения физических мониторов"
                    }
                    .to_string());
                }

                let mut ok = false;
                if let Some(pm) = phys.get(phys_idx) {
                    let mut min_b = 0u32;
                    let mut cur_b = 0u32;
                    let mut max_b = 0u32;
                    if GetMonitorBrightness(pm.hPhysicalMonitor, &mut min_b, &mut cur_b, &mut max_b)
                        != 0
                        && max_b > min_b
                    {
                        let target = min_b + ((max_b - min_b) * clamped + 50) / 100;
                        ok = SetMonitorBrightness(pm.hPhysicalMonitor, target) != 0;
                    }
                }
                let _ = DestroyPhysicalMonitors(&phys);

                return if ok {
                    Ok(clamped)
                } else {
                    Err(if en {
                        "Monitor rejected brightness change (DDC/CI)"
                    } else {
                        "Монитор отклонил изменение яркости (DDC/CI)"
                    }
                    .to_string())
                };
            }
        }

        Err(if en {
            "Unknown monitor type"
        } else {
            "Неизвестный тип монитора"
        }
        .to_string())
    }

    #[cfg(not(windows))]
    {
        let _ = monitor_id;
        Ok(clamped)
    }
}
