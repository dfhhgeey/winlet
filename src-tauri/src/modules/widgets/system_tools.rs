//! Системные виджеты этапа 3: процессы, очистка Корзины/Temp, GPU и локальные порты.
//! Все операции выполняются только по требованию (при открытом виджете или клике), 0% CPU в фоне.

use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::mem::size_of;
use std::path::Path;
use std::process::Command;
use std::sync::Mutex;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
use windows::{
    core::Interface,
    Win32::{
        Foundation::{CloseHandle, FILETIME},
        Graphics::Dxgi::{
            CreateDXGIFactory1, IDXGIAdapter3, IDXGIFactory1, DXGI_ADAPTER_FLAG_SOFTWARE,
            DXGI_MEMORY_SEGMENT_GROUP_LOCAL, DXGI_QUERY_VIDEO_MEMORY_INFO,
        },
        NetworkManagement::IpHelper::{
            GetExtendedTcpTable, MIB_TCP6TABLE_OWNER_PID, MIB_TCPTABLE_OWNER_PID,
            TCP_TABLE_OWNER_PID_LISTENER,
        },
        System::{
            Diagnostics::ToolHelp::{
                CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
                TH32CS_SNAPPROCESS,
            },
            ProcessStatus::{GetProcessMemoryInfo, PROCESS_MEMORY_COUNTERS},
            Threading::{
                GetProcessTimes, GetSystemTimes, OpenProcess, QueryFullProcessImageNameW,
                TerminateProcess, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION,
                PROCESS_TERMINATE,
            },
        },
        UI::Shell::{
            SHEmptyRecycleBinW, SHQueryRecycleBinW, SHERB_NOCONFIRMATION, SHERB_NOPROGRESSUI,
            SHERB_NOSOUND, SHQUERYRBINFO,
        },
    },
};

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// Информация об одном процессе для виджета Топ-5
#[derive(Debug, Clone, Serialize)]
pub struct ProcessInfo {
    pub pid: u32,
    pub name: String,
    pub cpu_percent: f32,
    pub ram_mb: f32,
}

/// Статистика Корзины и временных файлов Windows
#[derive(Debug, Clone, Serialize, Default)]
pub struct CleanupStats {
    pub recycle_bytes: u64,
    pub recycle_items: u64,
    pub temp_bytes: u64,
}

/// Итог очистки папки Temp
#[derive(Debug, Clone, Serialize, Default)]
pub struct CleanTempResult {
    pub freed_bytes: u64,
    pub skipped_count: u32,
}

/// Состояние видеокарты (через nvidia-smi с резервом на DXGI)
#[derive(Debug, Clone, Serialize, Default)]
pub struct GpuStatusInfo {
    pub available: bool,
    pub name: String,
    pub load_percent: Option<u8>,
    pub temp_c: Option<u32>,
    pub vram_used_mb: Option<u32>,
    pub vram_total_mb: Option<u32>,
}

/// Слушающий локальный TCP-порт и связанный с ним процесс
#[derive(Debug, Clone, Serialize)]
pub struct LocalPortInfo {
    pub port: u16,
    pub pid: u32,
    pub process_name: String,
    pub proto: String,
}

#[derive(Default)]
pub struct ProcessSamplerState {
    prev_sys_total: u64,
    prev_proc_times: HashMap<u32, u64>,
}

#[cfg(windows)]
fn ft_to_u64(ft: FILETIME) -> u64 {
    ((ft.dwHighDateTime as u64) << 32) | (ft.dwLowDateTime as u64)
}

#[cfg(windows)]
fn read_sys_total_time() -> u64 {
    let mut idle = FILETIME::default();
    let mut kernel = FILETIME::default();
    let mut user = FILETIME::default();
    unsafe {
        if GetSystemTimes(Some(&mut idle), Some(&mut kernel), Some(&mut user)).is_ok() {
            return ft_to_u64(kernel).saturating_add(ft_to_u64(user));
        }
    }
    0
}

#[cfg(windows)]
fn utf16_cstr_to_string(buf: &[u16]) -> String {
    let end = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
    String::from_utf16_lossy(&buf[..end])
}

#[cfg(windows)]
fn query_proc_stem(pid: u32) -> Option<String> {
    if pid == 0 {
        return None;
    }
    if pid == 4 {
        return Some("System".to_string());
    }
    unsafe {
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let mut buf = vec![0u16; 320];
        let mut len = buf.len() as u32;
        let ok = QueryFullProcessImageNameW(
            handle,
            PROCESS_NAME_WIN32,
            windows::core::PWSTR(buf.as_mut_ptr()),
            &mut len,
        )
        .is_ok();
        let _ = CloseHandle(handle);
        if ok && len > 0 {
            let full = String::from_utf16_lossy(&buf[..len as usize]);
            let stem = Path::new(&full)
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or(&full)
                .to_string();
            Some(stem)
        } else {
            None
        }
    }
}

/// Возвращает Топ-5 процессов, отсортированных по CPU или RAM
pub fn read_top_processes(sampler: &Mutex<ProcessSamplerState>, sort_by: &str) -> Vec<ProcessInfo> {
    #[cfg(windows)]
    unsafe {
        let sys_total_now = read_sys_total_time();

        let Ok(snap) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else {
            return Vec::new();
        };

        let mut entry = PROCESSENTRY32W {
            dwSize: size_of::<PROCESSENTRY32W>() as u32,
            ..Default::default()
        };

        struct RawProc {
            pid: u32,
            name: String,
            proc_time: u64,
            ram_mb: f32,
        }

        let mut raw_list = Vec::new();
        if Process32FirstW(snap, &mut entry).is_ok() {
            loop {
                let pid = entry.th32ProcessID;
                if pid > 0 {
                    let raw_name = utf16_cstr_to_string(&entry.szExeFile);
                    let clean_name = raw_name
                        .strip_suffix(".exe")
                        .or_else(|| raw_name.strip_suffix(".EXE"))
                        .unwrap_or(&raw_name)
                        .to_string();

                    if let Ok(handle) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) {
                        let mut cr = FILETIME::default();
                        let mut ex = FILETIME::default();
                        let mut kr = FILETIME::default();
                        let mut us = FILETIME::default();
                        let proc_time = if GetProcessTimes(
                            handle,
                            &mut cr,
                            &mut ex,
                            &mut kr,
                            &mut us,
                        )
                        .is_ok()
                        {
                            ft_to_u64(kr).saturating_add(ft_to_u64(us))
                        } else {
                            0
                        };

                        let mut mem = PROCESS_MEMORY_COUNTERS {
                            cb: size_of::<PROCESS_MEMORY_COUNTERS>() as u32,
                            ..Default::default()
                        };
                        let ram_mb = if GetProcessMemoryInfo(
                            handle,
                            &mut mem,
                            size_of::<PROCESS_MEMORY_COUNTERS>() as u32,
                        )
                        .is_ok()
                        {
                            (mem.WorkingSetSize as f64 / (1024.0 * 1024.0)) as f32
                        } else {
                            0.0
                        };
                        let _ = CloseHandle(handle);

                        raw_list.push(RawProc {
                            pid,
                            name: clean_name,
                            proc_time,
                            ram_mb,
                        });
                    }
                }
                if Process32NextW(snap, &mut entry).is_err() {
                    break;
                }
            }
        }
        let _ = CloseHandle(snap);

        let mut guard = match sampler.lock() {
            Ok(g) => g,
            Err(_) => return Vec::new(),
        };

        let sys_delta = sys_total_now.saturating_sub(guard.prev_sys_total);
        let mut out: Vec<ProcessInfo> = Vec::with_capacity(raw_list.len());
        let mut next_map: HashMap<u32, u64> = HashMap::with_capacity(raw_list.len());

        for item in raw_list {
            let cpu_percent = if sys_delta > 0 && guard.prev_sys_total > 0 {
                if let Some(&prev_t) = guard.prev_proc_times.get(&item.pid) {
                    let d = item.proc_time.saturating_sub(prev_t);
                    ((d as f64 / sys_delta as f64) * 100.0).clamp(0.0, 100.0) as f32
                } else {
                    0.0
                }
            } else {
                0.0
            };
            next_map.insert(item.pid, item.proc_time);
            out.push(ProcessInfo {
                pid: item.pid,
                name: item.name,
                cpu_percent: (cpu_percent * 10.0).round() / 10.0,
                ram_mb: (item.ram_mb * 10.0).round() / 10.0,
            });
        }

        guard.prev_sys_total = sys_total_now;
        guard.prev_proc_times = next_map;

        if sort_by == "ram" {
            out.sort_by(|a, b| {
                b.ram_mb
                    .partial_cmp(&a.ram_mb)
                    .unwrap_or(std::cmp::Ordering::Equal)
            });
        } else {
            out.sort_by(|a, b| {
                b.cpu_percent
                    .partial_cmp(&a.cpu_percent)
                    .unwrap_or(std::cmp::Ordering::Equal)
                    .then_with(|| {
                        b.ram_mb
                            .partial_cmp(&a.ram_mb)
                            .unwrap_or(std::cmp::Ordering::Equal)
                    })
            });
        }

        out.truncate(5);
        out
    }

    #[cfg(not(windows))]
    {
        let _ = (sampler, sort_by);
        Vec::new()
    }
}

/// Завершает процесс по PID (защищает критические системные PID и сам Win Island)
pub fn kill_process_by_pid(pid: u32, en: bool) -> Result<(), String> {
    if pid == 0 || pid == 4 || pid == std::process::id() {
        return Err(if en {
            "Cannot terminate this critical system process".to_string()
        } else {
            "Нельзя завершить этот системный процесс".to_string()
        });
    }

    #[cfg(windows)]
    unsafe {
        let handle = OpenProcess(PROCESS_TERMINATE, false, pid).map_err(|_| {
            if en {
                "Access denied or process already exited".to_string()
            } else {
                "Нет прав или процесс уже завершён".to_string()
            }
        })?;
        let res = TerminateProcess(handle, 1).map_err(|e| {
            if en {
                format!("Failed to terminate process: {e}")
            } else {
                format!("Не удалось завершить процесс: {e}")
            }
        });
        let _ = CloseHandle(handle);
        res
    }

    #[cfg(not(windows))]
    {
        Ok(())
    }
}

fn dir_size_bytes(root: &Path) -> u64 {
    let mut total: u64 = 0;
    let mut stack = vec![root.to_path_buf()];
    let mut visited_dirs = 0usize;

    while let Some(dir) = stack.pop() {
        visited_dirs += 1;
        if visited_dirs > 4000 {
            break;
        }
        let Ok(rd) = fs::read_dir(&dir) else {
            continue;
        };
        for entry in rd.flatten() {
            let path = entry.path();
            let Ok(meta) = fs::symlink_metadata(&path) else {
                continue;
            };
            if meta.file_type().is_symlink() {
                continue;
            }
            if meta.is_dir() {
                stack.push(path);
            } else {
                total = total.saturating_add(meta.len());
            }
        }
    }
    total
}

/// Возвращает размер Корзины и папки Temp
pub fn read_cleanup_stats() -> CleanupStats {
    #[cfg(windows)]
    let (recycle_bytes, recycle_items) = unsafe {
        let mut info = SHQUERYRBINFO {
            cbSize: size_of::<SHQUERYRBINFO>() as u32,
            i64Size: 0,
            i64NumItems: 0,
        };
        if SHQueryRecycleBinW(None, &mut info).is_ok() {
            (info.i64Size.max(0) as u64, info.i64NumItems.max(0) as u64)
        } else {
            (0, 0)
        }
    };
    #[cfg(not(windows))]
    let (recycle_bytes, recycle_items) = (0, 0);

    let temp_bytes = dir_size_bytes(&std::env::temp_dir());
    CleanupStats {
        recycle_bytes,
        recycle_items,
        temp_bytes,
    }
}

/// Очищает Корзину Windows без диалогов подтверждения
pub fn empty_recycle_bin_now(en: bool) -> Result<(), String> {
    #[cfg(windows)]
    unsafe {
        let flags = SHERB_NOCONFIRMATION | SHERB_NOPROGRESSUI | SHERB_NOSOUND;
        let hr = SHEmptyRecycleBinW(None, None, flags);
        if hr.is_err() {
            // Когда корзина уже пуста, Windows возвращает E_UNEXPECTED (0x8000FFFF)
            let code = hr.unwrap_err().code().0 as u32;
            if code != 0x8000_FFFF {
                return Err(if en {
                    format!("Failed to empty Recycle Bin (0x{code:08X})")
                } else {
                    format!("Не удалось очистить корзину (0x{code:08X})")
                });
            }
        }
    }
    Ok(())
}

/// Удаляет незаблокированные файлы из пользовательской папки Temp
pub fn clean_temp_files_now() -> CleanTempResult {
    let temp_root = std::env::temp_dir();
    let Ok(rd) = fs::read_dir(&temp_root) else {
        return CleanTempResult::default();
    };

    let mut freed_bytes: u64 = 0;
    let mut skipped_count: u32 = 0;

    for entry in rd.flatten() {
        let path = entry.path();
        let Ok(meta) = fs::symlink_metadata(&path) else {
            continue;
        };
        if meta.file_type().is_symlink() {
            continue;
        }
        if meta.is_dir() {
            let sub_size = dir_size_bytes(&path);
            if fs::remove_dir_all(&path).is_ok() {
                freed_bytes = freed_bytes.saturating_add(sub_size);
            } else {
                skipped_count = skipped_count.saturating_add(1);
            }
        } else {
            let len = meta.len();
            if fs::remove_file(&path).is_ok() {
                freed_bytes = freed_bytes.saturating_add(len);
            } else {
                skipped_count = skipped_count.saturating_add(1);
            }
        }
    }

    CleanTempResult {
        freed_bytes,
        skipped_count,
    }
}

#[cfg(windows)]
fn query_nvidia_smi() -> Option<GpuStatusInfo> {
    let output = Command::new("nvidia-smi")
        .args([
            "--query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu",
            "--format=csv,noheader,nounits",
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .ok()?;
    if !output.status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&output.stdout);
    let line = text.lines().next()?.trim();
    if line.is_empty() {
        return None;
    }
    let parts: Vec<&str> = line.split(',').map(|s| s.trim()).collect();
    if parts.len() < 5 {
        return None;
    }
    Some(GpuStatusInfo {
        available: true,
        name: parts[0].to_string(),
        load_percent: parts[1].parse::<f32>().ok().map(|v| v.round().clamp(0.0, 100.0) as u8),
        vram_used_mb: parts[2].parse::<f32>().ok().map(|v| v.round().max(0.0) as u32),
        vram_total_mb: parts[3].parse::<f32>().ok().map(|v| v.round().max(0.0) as u32),
        temp_c: parts[4].parse::<f32>().ok().map(|v| v.round().max(0.0) as u32),
    })
}

/// Читает состояние GPU: nvidia-smi (полная телеметрия) или DXGI (любой адаптер)
pub fn read_gpu_status() -> GpuStatusInfo {
    #[cfg(windows)]
    {
        if let Some(nv) = query_nvidia_smi() {
            return nv;
        }

        unsafe {
            let Ok(factory) = CreateDXGIFactory1::<IDXGIFactory1>() else {
                return GpuStatusInfo::default();
            };

            let mut best: Option<GpuStatusInfo> = None;
            let mut best_vram: usize = 0;

            for idx in 0..8u32 {
                let Ok(adapter) = factory.EnumAdapters1(idx) else {
                    break;
                };
                let Ok(desc) = adapter.GetDesc1() else {
                    continue;
                };
                if (desc.Flags & DXGI_ADAPTER_FLAG_SOFTWARE.0 as u32) != 0 {
                    continue;
                }
                let name = utf16_cstr_to_string(&desc.Description);
                let vram_bytes = desc.DedicatedVideoMemory;
                if best.is_some() && vram_bytes <= best_vram {
                    continue;
                }
                best_vram = vram_bytes;
                let total_mb = Some((vram_bytes / (1024 * 1024)) as u32);

                let used_mb = adapter
                    .cast::<IDXGIAdapter3>()
                    .ok()
                    .and_then(|ad3| {
                        let mut mem_info = DXGI_QUERY_VIDEO_MEMORY_INFO::default();
                        ad3.QueryVideoMemoryInfo(0, DXGI_MEMORY_SEGMENT_GROUP_LOCAL, &mut mem_info)
                            .ok()
                            .map(|_| (mem_info.CurrentUsage / (1024 * 1024)) as u32)
                    });

                best = Some(GpuStatusInfo {
                    available: true,
                    name,
                    load_percent: None,
                    temp_c: None,
                    vram_used_mb: used_mb,
                    vram_total_mb: total_mb,
                });
            }

            best.unwrap_or_default()
        }
    }

    #[cfg(not(windows))]
    {
        GpuStatusInfo::default()
    }
}

/// Читает открытые локальные TCP-порты в состоянии LISTENING (IPv4 и IPv6)
pub fn read_local_ports() -> Vec<LocalPortInfo> {
    #[cfg(windows)]
    unsafe {
        let mut results: Vec<LocalPortInfo> = Vec::new();
        let mut seen: HashSet<(u16, u32)> = HashSet::new();
        let mut pid_names: HashMap<u32, String> = HashMap::new();

        let mut resolve_name = |pid: u32| -> String {
            if let Some(cached) = pid_names.get(&pid) {
                return cached.clone();
            }
            let name = query_proc_stem(pid).unwrap_or_else(|| format!("PID {pid}"));
            pid_names.insert(pid, name.clone());
            name
        };

        // IPv4 (AF_INET = 2)
        let mut size_v4: u32 = 0;
        let _ = GetExtendedTcpTable(None, &mut size_v4, false, 2, TCP_TABLE_OWNER_PID_LISTENER, 0);
        if size_v4 > 0 {
            let mut buf = vec![0u8; size_v4 as usize];
            let rc = GetExtendedTcpTable(
                Some(buf.as_mut_ptr() as *mut _),
                &mut size_v4,
                false,
                2,
                TCP_TABLE_OWNER_PID_LISTENER,
                0,
            );
            if rc == 0 && buf.len() >= size_of::<MIB_TCPTABLE_OWNER_PID>() {
                let table = &*(buf.as_ptr() as *const MIB_TCPTABLE_OWNER_PID);
                let rows = std::slice::from_raw_parts(
                    table.table.as_ptr(),
                    table.dwNumEntries as usize,
                );
                for row in rows {
                    let port = u16::from_be(row.dwLocalPort as u16);
                    let pid = row.dwOwningPid;
                    if port > 0 && seen.insert((port, pid)) {
                        results.push(LocalPortInfo {
                            port,
                            pid,
                            process_name: resolve_name(pid),
                            proto: "TCP".to_string(),
                        });
                    }
                }
            }
        }

        // IPv6 (AF_INET6 = 23)
        let mut size_v6: u32 = 0;
        let _ =
            GetExtendedTcpTable(None, &mut size_v6, false, 23, TCP_TABLE_OWNER_PID_LISTENER, 0);
        if size_v6 > 0 {
            let mut buf = vec![0u8; size_v6 as usize];
            let rc = GetExtendedTcpTable(
                Some(buf.as_mut_ptr() as *mut _),
                &mut size_v6,
                false,
                23,
                TCP_TABLE_OWNER_PID_LISTENER,
                0,
            );
            if rc == 0 && buf.len() >= size_of::<MIB_TCP6TABLE_OWNER_PID>() {
                let table = &*(buf.as_ptr() as *const MIB_TCP6TABLE_OWNER_PID);
                let rows = std::slice::from_raw_parts(
                    table.table.as_ptr(),
                    table.dwNumEntries as usize,
                );
                for row in rows {
                    let port = u16::from_be(row.dwLocalPort as u16);
                    let pid = row.dwOwningPid;
                    if port > 0 && seen.insert((port, pid)) {
                        results.push(LocalPortInfo {
                            port,
                            pid,
                            process_name: resolve_name(pid),
                            proto: "TCP6".to_string(),
                        });
                    }
                }
            }
        }

        // Сначала dev-порты (1024..49151), затем системные/эфемерные
        results.sort_by_key(|r| {
            let tier = if (1024..49152).contains(&r.port) {
                0u8
            } else if r.port < 1024 {
                1u8
            } else {
                2u8
            };
            (tier, r.port, r.pid)
        });
        results.truncate(30);
        results
    }

    #[cfg(not(windows))]
    {
        Vec::new()
    }
}
