use serde::Serialize;
use std::time::Instant;

#[cfg(windows)]
use std::mem::size_of;
#[cfg(windows)]
use windows::core::PCWSTR;
#[cfg(windows)]
use windows::Win32::{
    Foundation::FILETIME,
    NetworkManagement::{
        IpHelper::{FreeMibTable, GetIfTable2, MIB_IF_ROW2, MIB_IF_TABLE2},
        Ndis::IfOperStatusUp,
    },
    Storage::FileSystem::{
        GetDiskFreeSpaceExW, GetDriveTypeW, GetLogicalDriveStringsW, GetVolumeInformationW,
    },
    System::{
        SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX},
        Threading::GetSystemTimes,
    },
};

/// Информация о локальном/съёмном диске для виджета «Монитор ПК»
#[derive(Debug, Clone, Serialize, Default, PartialEq)]
pub struct DiskInfo {
    pub letter: String,
    pub path: String,
    pub label: String,
    pub total_gb: f32,
    pub free_gb: f32,
    pub used_percent: u8,
}

/// Скорость сети в байтах в секунду
#[derive(Debug, Clone, Serialize, Default, PartialEq, Eq)]
pub struct NetworkSpeed {
    pub down_bps: u64,
    pub up_bps: u64,
}

/// Сэмплер загрузки CPU по дельте системных счётчиков GetSystemTimes
#[derive(Default)]
pub struct CpuSampler {
    prev: Option<(u64, u64, u64)>,
}

impl CpuSampler {
    pub fn reset(&mut self) {
        self.prev = None;
    }

    #[cfg(windows)]
    pub fn sample(&mut self) -> Option<u8> {
        let mut idle_ft = FILETIME::default();
        let mut kernel_ft = FILETIME::default();
        let mut user_ft = FILETIME::default();

        let ok = unsafe {
            GetSystemTimes(Some(&mut idle_ft), Some(&mut kernel_ft), Some(&mut user_ft)).is_ok()
        };
        if !ok {
            return None;
        }

        let idle = filetime_to_u64(idle_ft);
        let kernel = filetime_to_u64(kernel_ft);
        let user = filetime_to_u64(user_ft);

        let result = if let Some((prev_idle, prev_kernel, prev_user)) = self.prev {
            let d_idle = idle.saturating_sub(prev_idle);
            let d_kernel = kernel.saturating_sub(prev_kernel);
            let d_user = user.saturating_sub(prev_user);
            let d_total = d_kernel.saturating_sub(0).saturating_add(d_user);

            if d_total == 0 {
                0
            } else {
                let busy = d_total.saturating_sub(d_idle);
                ((busy as f64 / d_total as f64) * 100.0)
                    .round()
                    .clamp(0.0, 100.0) as u8
            }
        } else {
            0
        };

        self.prev = Some((idle, kernel, user));
        Some(result)
    }

    #[cfg(not(windows))]
    pub fn sample(&mut self) -> Option<u8> {
        None
    }
}

#[cfg(windows)]
fn filetime_to_u64(ft: FILETIME) -> u64 {
    ((ft.dwHighDateTime as u64) << 32) | (ft.dwLowDateTime as u64)
}

/// Возвращает (процент использования, занято ГБ, всего ГБ)
#[cfg(windows)]
pub fn read_ram() -> Option<(u8, f32, f32)> {
    let mut mem = MEMORYSTATUSEX {
        dwLength: size_of::<MEMORYSTATUSEX>() as u32,
        ..Default::default()
    };

    let ok = unsafe { GlobalMemoryStatusEx(&mut mem).is_ok() };
    if !ok || mem.ullTotalPhys == 0 {
        return None;
    }

    let total_gb = mem.ullTotalPhys as f64 / (1024.0 * 1024.0 * 1024.0);
    let used_bytes = mem.ullTotalPhys.saturating_sub(mem.ullAvailPhys);
    let used_gb = used_bytes as f64 / (1024.0 * 1024.0 * 1024.0);

    Some((
        (mem.dwMemoryLoad as u8).min(100),
        round_1(used_gb),
        round_1(total_gb),
    ))
}

#[cfg(not(windows))]
pub fn read_ram() -> Option<(u8, f32, f32)> {
    None
}

fn round_1(val: f64) -> f32 {
    ((val * 10.0).round() / 10.0) as f32
}

/// Сэмплер скорости сети через IP Helper API (GetIfTable2)
#[derive(Default)]
pub struct NetworkSampler {
    prev: Option<(u64, u64, Instant)>,
}

impl NetworkSampler {
    pub fn reset(&mut self) {
        self.prev = None;
    }

    #[cfg(windows)]
    pub fn sample(&mut self) -> Option<NetworkSpeed> {
        let mut table_ptr: *mut MIB_IF_TABLE2 = std::ptr::null_mut();
        let status = unsafe { GetIfTable2(&mut table_ptr) };
        if status.is_err() || table_ptr.is_null() {
            return None;
        }

        let (total_in, total_out) = unsafe {
            let table = &*table_ptr;
            let count = table.NumEntries as usize;
            let rows = std::slice::from_raw_parts(table.Table.as_ptr(), count);

            let (hw_in, hw_out, hw_found) = sum_interfaces(rows, true);
            let totals = if hw_found {
                (hw_in, hw_out)
            } else {
                let (fb_in, fb_out, _) = sum_interfaces(rows, false);
                (fb_in, fb_out)
            };

            FreeMibTable(table_ptr as *const core::ffi::c_void);
            totals
        };

        let now = Instant::now();
        let speed = if let Some((prev_in, prev_out, prev_time)) = self.prev {
            let elapsed = now.duration_since(prev_time).as_secs_f64();
            if elapsed > 0.05 {
                let d_in = total_in.saturating_sub(prev_in) as f64 / elapsed;
                let d_out = total_out.saturating_sub(prev_out) as f64 / elapsed;
                NetworkSpeed {
                    down_bps: d_in.round().max(0.0) as u64,
                    up_bps: d_out.round().max(0.0) as u64,
                }
            } else {
                NetworkSpeed::default()
            }
        } else {
            NetworkSpeed::default()
        };

        self.prev = Some((total_in, total_out, now));
        Some(speed)
    }

    #[cfg(not(windows))]
    pub fn sample(&mut self) -> Option<NetworkSpeed> {
        None
    }
}

#[cfg(windows)]
fn sum_interfaces(rows: &[MIB_IF_ROW2], hardware_only: bool) -> (u64, u64, bool) {
    let mut sum_in: u64 = 0;
    let mut sum_out: u64 = 0;
    let mut found = false;

    for row in rows {
        // Пропускаем неактивные, loopback (24) и tunnel (131) интерфейсы
        if row.OperStatus != IfOperStatusUp || row.Type == 24 || row.Type == 131 {
            continue;
        }

        let flags = row.InterfaceAndOperStatusFlags._bitfield;
        let is_hardware = (flags & 0x01) != 0;
        let is_filter = (flags & 0x02) != 0;

        if is_filter {
            continue;
        }
        if hardware_only && !is_hardware {
            continue;
        }

        sum_in = sum_in.saturating_add(row.InOctets);
        sum_out = sum_out.saturating_add(row.OutOctets);
        found = true;
    }

    (sum_in, sum_out, found)
}

/// Читает локальные и съёмные диски Windows с объёмом и свободным местом (без опроса в фоне)
pub fn read_disks() -> Vec<DiskInfo> {
    #[cfg(windows)]
    {
        let mut buf = vec![0u16; 256];
        let len = unsafe { GetLogicalDriveStringsW(Some(&mut buf)) } as usize;
        if len == 0 {
            return Vec::new();
        }
        let slice = &buf[..len.min(buf.len())];
        let mut out = Vec::new();
        for part in slice.split(|&c| c == 0) {
            if part.is_empty() {
                continue;
            }
            let root = String::from_utf16_lossy(part);
            let mut root_w: Vec<u16> = part.to_vec();
            root_w.push(0);

            let drive_type = unsafe { GetDriveTypeW(PCWSTR(root_w.as_ptr())) };
            // 3 = DRIVE_FIXED, 2 = DRIVE_REMOVABLE
            if drive_type != 3 && drive_type != 2 {
                continue;
            }

            let mut free_avail: u64 = 0;
            let mut total_bytes: u64 = 0;
            let mut total_free: u64 = 0;
            let ok_space = unsafe {
                GetDiskFreeSpaceExW(
                    PCWSTR(root_w.as_ptr()),
                    Some(&mut free_avail),
                    Some(&mut total_bytes),
                    Some(&mut total_free),
                )
                .is_ok()
            };
            if !ok_space || total_bytes == 0 {
                continue;
            }

            let mut vol_name = vec![0u16; 128];
            let ok_vol = unsafe {
                GetVolumeInformationW(
                    PCWSTR(root_w.as_ptr()),
                    Some(&mut vol_name),
                    None,
                    None,
                    None,
                    None,
                )
                .is_ok()
            };
            let label = if ok_vol {
                let end = vol_name.iter().position(|&c| c == 0).unwrap_or(vol_name.len());
                String::from_utf16_lossy(&vol_name[..end]).trim().to_string()
            } else {
                String::new()
            };

            let total_gb = round_1(total_bytes as f64 / (1024.0 * 1024.0 * 1024.0));
            let free_gb = round_1(total_free as f64 / (1024.0 * 1024.0 * 1024.0));
            let used_bytes = total_bytes.saturating_sub(total_free);
            let used_percent = ((used_bytes as f64 / total_bytes as f64) * 100.0)
                .round()
                .clamp(0.0, 100.0) as u8;
            let letter = root.trim_end_matches('\\').to_string();

            out.push(DiskInfo {
                letter,
                path: root,
                label,
                total_gb,
                free_gb,
                used_percent,
            });
        }
        out
    }

    #[cfg(not(windows))]
    {
        Vec::new()
    }
}
