#[cfg(windows)]
use std::os::windows::process::CommandExt;
use std::process::Command;

#[cfg(windows)]
use windows::Win32::{
    Devices::Display::{
        DestroyPhysicalMonitors, GetMonitorBrightness, GetNumberOfPhysicalMonitorsFromHMONITOR,
        GetPhysicalMonitorsFromHMONITOR, SetMonitorBrightness, PHYSICAL_MONITOR,
    },
    Foundation::{BOOL, LPARAM, RECT},
    Graphics::Gdi::{EnumDisplayMonitors, HDC, HMONITOR},
};

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[cfg(windows)]
unsafe extern "system" fn collect_monitors_proc(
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
            Some(collect_monitors_proc),
            LPARAM((&mut monitors as *mut Vec<HMONITOR>) as isize),
        );
    }
    monitors
}

/// Читает яркость через DDC/CI (внешние мониторы) или через WMI (экраны ноутбуков)
pub fn get_screen_brightness() -> Option<u32> {
    #[cfg(windows)]
    {
        // 1. Сначала быстрый нативный DDC/CI (dxva2)
        for hmon in list_hmonitors() {
            unsafe {
                let mut count = 0u32;
                if GetNumberOfPhysicalMonitorsFromHMONITOR(hmon, &mut count).is_err() || count == 0 {
                    continue;
                }
                let mut phys = vec![PHYSICAL_MONITOR::default(); count as usize];
                if GetPhysicalMonitorsFromHMONITOR(hmon, &mut phys).is_err() {
                    continue;
                }
                let mut min_b = 0u32;
                let mut cur_b = 0u32;
                let mut max_b = 0u32;
                let ok = GetMonitorBrightness(phys[0].hPhysicalMonitor, &mut min_b, &mut cur_b, &mut max_b) != 0;
                let _ = DestroyPhysicalMonitors(&phys);
                if ok && max_b > min_b {
                    let pct = ((cur_b.saturating_sub(min_b)) * 100) / (max_b - min_b);
                    return Some(pct.min(100));
                }
            }
        }

        // 2. Fallback для встроенной матрицы ноутбука через WMI
        if let Ok(out) = Command::new("powershell.exe")
            .creation_flags(CREATE_NO_WINDOW)
            .args([
                "-NoProfile",
                "-NonInteractive",
                "-Command",
                "(Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness -ErrorAction SilentlyContinue | Select-Object -First 1).CurrentBrightness",
            ])
            .output()
        {
            if out.status.success() {
                let txt = String::from_utf8_lossy(&out.stdout);
                if let Ok(val) = txt.trim().parse::<u32>() {
                    return Some(val.min(100));
                }
            }
        }
    }

    None
}

/// Устанавливает яркость мониторов (0..=100): сначала DDC/CI для всех поддерживаемых, затем WMI для ноутбука
pub fn set_screen_brightness(percent: u32) -> Result<u32, String> {
    let clamped = percent.min(100);

    #[cfg(windows)]
    {
        let mut applied_any = false;

        for hmon in list_hmonitors() {
            unsafe {
                let mut count = 0u32;
                if GetNumberOfPhysicalMonitorsFromHMONITOR(hmon, &mut count).is_err() || count == 0 {
                    continue;
                }
                let mut phys = vec![PHYSICAL_MONITOR::default(); count as usize];
                if GetPhysicalMonitorsFromHMONITOR(hmon, &mut phys).is_err() {
                    continue;
                }
                for pm in &phys {
                    let mut min_b = 0u32;
                    let mut cur_b = 0u32;
                    let mut max_b = 0u32;
                    if GetMonitorBrightness(pm.hPhysicalMonitor, &mut min_b, &mut cur_b, &mut max_b) != 0
                        && max_b > min_b
                    {
                        let target = min_b + ((max_b - min_b) * clamped + 50) / 100;
                        if SetMonitorBrightness(pm.hPhysicalMonitor, target) != 0 {
                            applied_any = true;
                        }
                    }
                }
                let _ = DestroyPhysicalMonitors(&phys);
            }
        }

        // Пытаемся также обновить встроенный дисплей ноутбука (если DDC/CI не сработал)
        if !applied_any {
            let cmd = format!(
                "$m = Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods -ErrorAction SilentlyContinue | Select-Object -First 1; if ($m) {{ Invoke-CimMethod -InputObject $m -MethodName WmiSetBrightness -Arguments @{{ Brightness = [byte]{clamped}; Timeout = [uint32]1 }} | Out-Null; 'OK' }}"
            );
            if let Ok(out) = Command::new("powershell.exe")
                .creation_flags(CREATE_NO_WINDOW)
                .args(["-NoProfile", "-NonInteractive", "-Command", &cmd])
                .output()
            {
                let stdout = String::from_utf8_lossy(&out.stdout);
                if stdout.contains("OK") {
                    applied_any = true;
                }
            }
        }

        if applied_any {
            return Ok(clamped);
        }
        return Err(crate::i18n::pick(
            "Монитор не поддерживает программное управление яркостью (проверьте DDC/CI в меню монитора)",
            "Monitor does not support software brightness control (check DDC/CI in monitor menu)",
        )
        .to_string());
    }

    #[cfg(not(windows))]
    {
        Ok(clamped)
    }
}
