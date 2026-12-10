use crate::modules::stats::publish_bluetooth_update;
use crate::settings::AppConfig;
use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::sync::{mpsc, Mutex};
use std::thread;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager};

#[cfg(windows)]
use windows::{
    core::{implement, IInspectable, Interface, GUID, HSTRING, PCWSTR},
    Devices::{
        Bluetooth::{BluetoothConnectionStatus, BluetoothDevice, BluetoothLEDevice},
        Enumeration::{DeviceInformation, DeviceInformationKind},
        Radios::{Radio, RadioKind, RadioState},
    },
    Foundation::{
        Collections::{IIterable, IIterable_Impl, IIterator, IIterator_Impl},
        IPropertyValue, PropertyType, TypedEventHandler,
    },
    Win32::{
        Devices::{
            DeviceAndDriverInstallation::{
                SetupDiDestroyDeviceInfoList, SetupDiEnumDeviceInfo, SetupDiGetClassDevsW,
                SetupDiGetDeviceInstanceIdW, SetupDiGetDevicePropertyW, DIGCF_ALLCLASSES,
                DIGCF_PRESENT, HDEVINFO, SP_DEVINFO_DATA,
            },
            Properties::{
                DEVPROPKEY, DEVPROPTYPE, DEVPROP_TYPE_BYTE, DEVPROP_TYPE_GUID, DEVPROP_TYPE_INT32,
                DEVPROP_TYPE_STRING, DEVPROP_TYPE_UINT32,
            },
        },
        System::Com::{CoInitializeEx, COINIT_MULTITHREADED},
    },
};

/// Информация о заряде подключённого Bluetooth-устройства
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct BluetoothDeviceBattery {
    pub name: String,
    pub percent: u8,
}

#[cfg(windows)]
const DEVPKEY_BLUETOOTH_BATTERY: DEVPROPKEY = DEVPROPKEY {
    fmtid: GUID::from_u128(0x104EA319_6EE2_4701_BD47_8DDBF425BBE5),
    pid: 2,
};

#[cfg(windows)]
const DEVPKEY_DEVICE_FRIENDLY_NAME: DEVPROPKEY = DEVPROPKEY {
    fmtid: GUID::from_u128(0xA45C254E_DF1C_4EFD_8020_67D146A850E0),
    pid: 14,
};

#[cfg(windows)]
const DEVPKEY_DEVICE_DESC: DEVPROPKEY = DEVPROPKEY {
    fmtid: GUID::from_u128(0xA45C254E_DF1C_4EFD_8020_67D146A850E0),
    pid: 2,
};

#[cfg(windows)]
const DEVPKEY_DEVICE_CLASS: DEVPROPKEY = DEVPROPKEY {
    fmtid: GUID::from_u128(0xA45C254E_DF1C_4EFD_8020_67D146A850E0),
    pid: 9,
};

#[cfg(windows)]
const DEVPKEY_DEVICE_PARENT: DEVPROPKEY = DEVPROPKEY {
    fmtid: GUID::from_u128(0x4340A6C5_93FA_4706_972C_7B648008A5A7),
    pid: 8,
};

#[cfg(windows)]
const DEVPKEY_DEVICE_CONTAINER_ID: DEVPROPKEY = DEVPROPKEY {
    fmtid: GUID::from_u128(0x8C7ED206_3F8A_4827_B3AB_AE9E1FAEFC6C),
    pid: 2,
};

/// События реактивного монитора Bluetooth
#[cfg(windows)]
enum BtEvent {
    RadioStateChanged(bool),
    DeviceStatusChanged { addr: u64, connected: bool },
}

/// Закэшированный объект Bluetooth-устройства для подписки на события и быстрой проверки статуса
#[cfg(windows)]
struct TrackedBtDevice {
    name: String,
    connected: bool,
    percent: Option<u8>,
    classic: Option<BluetoothDevice>,
    le: Option<BluetoothLEDevice>,
}

/// Промежуточная запись после PnP-скана
#[cfg(windows)]
struct ScannedBtBattery {
    addr: u64,
    name: String,
    percent: u8,
}

/// Внутреннее представление PnP-узла
#[cfg(windows)]
#[derive(Debug, Clone)]
struct PnpNode {
    instance_id: String,
    friendly_name: Option<String>,
    device_desc: Option<String>,
    class_name: Option<String>,
    parent_id: Option<String>,
    container_id: Option<[u8; 16]>,
    battery_percent: Option<u8>,
}

/// Запускает реактивный мониторинг Bluetooth:
/// - подписка на RadioState (при выключении адаптера сразу очищает пилюлю);
/// - подписка на ConnectionStatusChanged устройств;
/// - дешёвая проверка закэшированных объектов раз в 3 с;
/// - полный скан заряда раз в 18 с и сразу при подключении устройства.
#[cfg(windows)]
pub fn start_bluetooth_monitor(app: AppHandle) {
    thread::spawn(move || {
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        }

        let (tx, rx) = mpsc::channel::<BtEvent>();
        let mut radios = subscribe_bluetooth_radios(&tx);
        let mut radio_on = check_radios_on(&radios);
        let mut tracked: HashMap<u64, TrackedBtDevice> = HashMap::new();

        let mut last_full_scan: Option<Instant> = None;
        let mut pending_scan_at: Option<Instant> = if radio_on {
            Some(Instant::now())
        } else {
            None
        };
        let mut last_fast_check = Instant::now();
        let mut last_radio_discover = Instant::now();

        loop {
            let show_bt = {
                let cfg_state = app.state::<Mutex<AppConfig>>();
                cfg_state
                    .lock()
                    .map(|c| c.pill.show_bluetooth)
                    .unwrap_or(true)
            };

            if !show_bt {
                if !tracked.is_empty() {
                    tracked.clear();
                    publish_bluetooth_update(&app, Vec::new());
                }
                match rx.recv_timeout(Duration::from_secs(2)) {
                    Ok(BtEvent::RadioStateChanged(on)) => {
                        radio_on = on;
                    }
                    Ok(_) | Err(_) => {}
                }
                continue;
            }

            let now = Instant::now();

            // Если радио не удалось подписать на старте, раз в 15с повторяем поиск адаптера
            if radios.is_empty() && now.duration_since(last_radio_discover) >= Duration::from_secs(15) {
                radios = subscribe_bluetooth_radios(&tx);
                radio_on = check_radios_on(&radios);
                last_radio_discover = now;
            }

            if !radio_on {
                if clear_all_tracked(&mut tracked) {
                    publish_bluetooth_update(&app, Vec::new());
                }
            } else {
                // Полный скан заряда PnP (раз в 18с или отложенно после подключения устройства)
                let due_periodic = last_full_scan
                    .map(|t| now.duration_since(t) >= Duration::from_secs(18))
                    .unwrap_or(true);
                let due_pending = pending_scan_at.map(|t| now >= t).unwrap_or(false);

                if due_periodic || due_pending {
                    pending_scan_at = None;
                    last_full_scan = Some(now);
                    perform_full_scan(&tx, &mut tracked);
                    publish_bluetooth_update(&app, collect_visible_devices(&tracked));
                } else if now.duration_since(last_fast_check) >= Duration::from_secs(3) {
                    // Дешёвая резервная проверка статуса подключения раз в 3 секунды по кэшу
                    last_fast_check = now;
                    let radio_still_on = check_radios_on(&radios);
                    if !radio_still_on {
                        radio_on = false;
                        clear_all_tracked(&mut tracked);
                        publish_bluetooth_update(&app, Vec::new());
                    } else if refresh_cached_connections(&mut tracked) {
                        publish_bluetooth_update(&app, collect_visible_devices(&tracked));
                    }
                }
            }

            // Вычисляем точный таймаут ожидания события, чтобы в простое поток спал
            let wait_ms = compute_next_wait(
                radio_on,
                last_full_scan,
                pending_scan_at,
                last_fast_check,
            );

            match rx.recv_timeout(wait_ms) {
                Ok(ev) => {
                    let mut dirty = false;
                    dirty |= handle_bt_event(
                        ev,
                        &mut radio_on,
                        &mut tracked,
                        &mut pending_scan_at,
                    );
                    // Дренируем накопившиеся подряд события
                    while let Ok(more) = rx.try_recv() {
                        dirty |= handle_bt_event(
                            more,
                            &mut radio_on,
                            &mut tracked,
                            &mut pending_scan_at,
                        );
                    }
                    if dirty {
                        publish_bluetooth_update(&app, collect_visible_devices(&tracked));
                    }
                }
                Err(mpsc::RecvTimeoutError::Timeout) => {}
                Err(mpsc::RecvTimeoutError::Disconnected) => break,
            }
        }
    });
}

#[cfg(not(windows))]
pub fn start_bluetooth_monitor(_app: AppHandle) {}

#[cfg(windows)]
fn compute_next_wait(
    radio_on: bool,
    last_full_scan: Option<Instant>,
    pending_scan_at: Option<Instant>,
    last_fast_check: Instant,
) -> Duration {
    if !radio_on {
        return Duration::from_secs(3);
    }
    let now = Instant::now();
    let next_fast = Duration::from_secs(3).saturating_sub(now.duration_since(last_fast_check));
    let next_full = last_full_scan
        .map(|t| Duration::from_secs(18).saturating_sub(now.duration_since(t)))
        .unwrap_or(Duration::ZERO);
    let next_pending = pending_scan_at
        .map(|t| t.saturating_duration_since(now))
        .unwrap_or(Duration::from_secs(18));

    next_fast.min(next_full).min(next_pending).max(Duration::from_millis(100))
}

#[cfg(windows)]
fn handle_bt_event(
    ev: BtEvent,
    radio_on: &mut bool,
    tracked: &mut HashMap<u64, TrackedBtDevice>,
    pending_scan_at: &mut Option<Instant>,
) -> bool {
    match ev {
        BtEvent::RadioStateChanged(on) => {
            if *radio_on == on {
                return false;
            }
            *radio_on = on;
            if !on {
                *pending_scan_at = None;
                clear_all_tracked(tracked);
                true
            } else {
                *pending_scan_at = Some(Instant::now() + Duration::from_millis(650));
                false
            }
        }
        BtEvent::DeviceStatusChanged { addr, connected } => {
            if let Some(dev) = tracked.get_mut(&addr) {
                if !connected {
                    let changed = dev.connected || dev.percent.is_some();
                    dev.connected = false;
                    // Не храним в кэше заряд отключённого устройства
                    dev.percent = None;
                    return changed;
                } else {
                    dev.connected = true;
                    *pending_scan_at = Some(Instant::now() + Duration::from_millis(450));
                    return false;
                }
            }
            false
        }
    }
}

#[cfg(windows)]
fn clear_all_tracked(tracked: &mut HashMap<u64, TrackedBtDevice>) -> bool {
    let mut changed = false;
    for dev in tracked.values_mut() {
        if dev.connected || dev.percent.is_some() {
            dev.connected = false;
            dev.percent = None;
            changed = true;
        }
    }
    changed
}

#[cfg(windows)]
fn collect_visible_devices(tracked: &HashMap<u64, TrackedBtDevice>) -> Vec<BluetoothDeviceBattery> {
    let mut items: Vec<BluetoothDeviceBattery> = tracked
        .values()
        .filter_map(|dev| {
            if dev.connected {
                dev.percent.map(|percent| BluetoothDeviceBattery {
                    name: dev.name.clone(),
                    percent,
                })
            } else {
                None
            }
        })
        .collect();
    items.sort_by(|a, b| a.name.cmp(&b.name));
    items
}

/// Подписывается на состояние Bluetooth-адаптеров через Windows.Devices.Radios
#[cfg(windows)]
fn subscribe_bluetooth_radios(tx: &mpsc::Sender<BtEvent>) -> Vec<Radio> {
    let mut bt_radios = Vec::new();
    let Ok(op) = Radio::GetRadiosAsync() else {
        return bt_radios;
    };
    let Ok(radios) = op.get() else {
        return bt_radios;
    };
    let Ok(count) = radios.Size() else {
        return bt_radios;
    };

    for i in 0..count {
        let Ok(radio) = radios.GetAt(i) else {
            continue;
        };
        if radio.Kind() != Ok(RadioKind::Bluetooth) {
            continue;
        }

        let tx_clone = tx.clone();
        let handler = TypedEventHandler::<Radio, IInspectable>::new(move |sender, _| {
            if let Some(r) = sender.as_ref() {
                let on = r.State() == Ok(RadioState::On);
                let _ = tx_clone.send(BtEvent::RadioStateChanged(on));
            }
            Ok(())
        });
        let _ = radio.StateChanged(&handler);
        bt_radios.push(radio);
    }

    bt_radios
}

#[cfg(windows)]
fn check_radios_on(radios: &[Radio]) -> bool {
    if radios.is_empty() {
        // Если радиоинтерфейс недоступен через Radios API, не блокируем PnP-проверку
        return true;
    }
    radios.iter().any(|r| r.State() == Ok(RadioState::On))
}

/// Дешёвая проверка закэшированных объектов BluetoothDevice/BluetoothLEDevice без PnP-скана
#[cfg(windows)]
fn refresh_cached_connections(tracked: &mut HashMap<u64, TrackedBtDevice>) -> bool {
    let mut changed = false;
    for dev in tracked.values_mut() {
        let classic_conn = dev
            .classic
            .as_ref()
            .and_then(|d| d.ConnectionStatus().ok())
            .map(|s| s == BluetoothConnectionStatus::Connected)
            .unwrap_or(false);

        let le_conn = if classic_conn {
            false
        } else {
            dev.le
                .as_ref()
                .and_then(|d| d.ConnectionStatus().ok())
                .map(|s| s == BluetoothConnectionStatus::Connected)
                .unwrap_or(false)
        };

        let now_connected = classic_conn || le_conn;
        if dev.connected && !now_connected {
            dev.connected = false;
            dev.percent = None;
            changed = true;
        } else if !dev.connected && now_connected {
            dev.connected = true;
            changed = true;
        }
    }
    changed
}

/// Полный скан устройств, отчётов о заряде и регистрация подписок ConnectionStatusChanged
#[cfg(windows)]
fn perform_full_scan(
    tx: &mpsc::Sender<BtEvent>,
    tracked: &mut HashMap<u64, TrackedBtDevice>,
) {
    let mut conn_cache: HashMap<u64, (bool, Option<BluetoothDevice>, Option<BluetoothLEDevice>)> =
        HashMap::new();

    let mut scanned = scan_pnp_batteries(&mut conn_cache);
    if scanned.is_empty() {
        scanned = scan_winrt_batteries(&mut conn_cache);
    }

    let mut active_addrs = HashSet::new();
    for item in scanned {
        active_addrs.insert(item.addr);
        if let Some(existing) = tracked.get_mut(&item.addr) {
            existing.name = item.name;
            existing.connected = true;
            existing.percent = Some(item.percent);
        } else {
            let (classic, le) = match conn_cache.remove(&item.addr) {
                Some((_, c, l)) => (c, l),
                None => query_bt_handles(item.addr),
            };
            subscribe_device_status(item.addr, classic.as_ref(), le.as_ref(), tx);
            tracked.insert(
                item.addr,
                TrackedBtDevice {
                    name: item.name,
                    connected: true,
                    percent: Some(item.percent),
                    classic,
                    le,
                },
            );
        }
    }

    // Сбрасываем заряд у устройств, которые исчезли из активного скана или отключились
    for (&addr, dev) in tracked.iter_mut() {
        if !active_addrs.contains(&addr) {
            dev.connected = false;
            dev.percent = None;
        }
    }
}

#[cfg(windows)]
fn subscribe_device_status(
    addr: u64,
    classic: Option<&BluetoothDevice>,
    le: Option<&BluetoothLEDevice>,
    tx: &mpsc::Sender<BtEvent>,
) {
    if let Some(dev) = classic {
        let tx_c = tx.clone();
        let handler = TypedEventHandler::<BluetoothDevice, IInspectable>::new(move |sender, _| {
            if let Some(d) = sender.as_ref() {
                let connected = d.ConnectionStatus() == Ok(BluetoothConnectionStatus::Connected);
                let _ = tx_c.send(BtEvent::DeviceStatusChanged { addr, connected });
            }
            Ok(())
        });
        let _ = dev.ConnectionStatusChanged(&handler);
    }

    if let Some(dev) = le {
        let tx_l = tx.clone();
        let handler = TypedEventHandler::<BluetoothLEDevice, IInspectable>::new(move |sender, _| {
            if let Some(d) = sender.as_ref() {
                let connected = d.ConnectionStatus() == Ok(BluetoothConnectionStatus::Connected);
                let _ = tx_l.send(BtEvent::DeviceStatusChanged { addr, connected });
            }
            Ok(())
        });
        let _ = dev.ConnectionStatusChanged(&handler);
    }
}

#[cfg(windows)]
fn query_bt_handles(addr: u64) -> (Option<BluetoothDevice>, Option<BluetoothLEDevice>) {
    let classic = BluetoothDevice::FromBluetoothAddressAsync(addr)
        .ok()
        .and_then(|op| op.get().ok());
    let le = BluetoothLEDevice::FromBluetoothAddressAsync(addr)
        .ok()
        .and_then(|op| op.get().ok());
    (classic, le)
}

#[cfg(windows)]
fn check_or_cache_connected(
    addr: u64,
    cache: &mut HashMap<u64, (bool, Option<BluetoothDevice>, Option<BluetoothLEDevice>)>,
) -> bool {
    if let Some((connected, _, _)) = cache.get(&addr) {
        return *connected;
    }

    let (classic, le) = query_bt_handles(addr);
    let classic_conn = classic
        .as_ref()
        .and_then(|d| d.ConnectionStatus().ok())
        .map(|s| s == BluetoothConnectionStatus::Connected)
        .unwrap_or(false);
    let le_conn = if classic_conn {
        false
    } else {
        le.as_ref()
            .and_then(|d| d.ConnectionStatus().ok())
            .map(|s| s == BluetoothConnectionStatus::Connected)
            .unwrap_or(false)
    };

    let connected = classic_conn || le_conn;
    cache.insert(addr, (connected, classic, le));
    connected
}

/// Основной скан по всем present-устройствам Windows (DIGCF_PRESENT | DIGCF_ALLCLASSES)
#[cfg(windows)]
fn scan_pnp_batteries(
    conn_cache: &mut HashMap<u64, (bool, Option<BluetoothDevice>, Option<BluetoothLEDevice>)>,
) -> Vec<ScannedBtBattery> {
    let Ok(hdev) = (unsafe {
        SetupDiGetClassDevsW(None, PCWSTR::null(), None, DIGCF_ALLCLASSES | DIGCF_PRESENT)
    }) else {
        return Vec::new();
    };

    let mut nodes = Vec::new();
    let mut by_instance_id: HashMap<String, usize> = HashMap::new();
    let mut by_container: HashMap<[u8; 16], Vec<usize>> = HashMap::new();

    let mut index = 0u32;
    loop {
        let mut dev_info = SP_DEVINFO_DATA {
            cbSize: std::mem::size_of::<SP_DEVINFO_DATA>() as u32,
            ..Default::default()
        };

        let ok = unsafe { SetupDiEnumDeviceInfo(hdev, index, &mut dev_info).is_ok() };
        if !ok {
            break;
        }
        index += 1;

        let Some(instance_id) = read_instance_id(hdev, &dev_info) else {
            continue;
        };

        let friendly_name = read_device_string(hdev, &dev_info, &DEVPKEY_DEVICE_FRIENDLY_NAME);
        let device_desc = read_device_string(hdev, &dev_info, &DEVPKEY_DEVICE_DESC);
        let class_name = read_device_string(hdev, &dev_info, &DEVPKEY_DEVICE_CLASS);
        let parent_id = read_device_string(hdev, &dev_info, &DEVPKEY_DEVICE_PARENT);
        let container_id = read_device_guid(hdev, &dev_info, &DEVPKEY_DEVICE_CONTAINER_ID);
        let battery_percent = read_battery_property(hdev, &dev_info);

        let idx = nodes.len();
        by_instance_id.insert(instance_id.to_uppercase(), idx);
        if let Some(cid) = container_id {
            by_container.entry(cid).or_default().push(idx);
        }

        nodes.push(PnpNode {
            instance_id,
            friendly_name,
            device_desc,
            class_name,
            parent_id,
            container_id,
            battery_percent,
        });
    }

    unsafe {
        let _ = SetupDiDestroyDeviceInfoList(hdev);
    }

    let mut out = Vec::new();
    let mut seen_containers: HashSet<[u8; 16]> = HashSet::new();
    let mut seen_names: HashSet<String> = HashSet::new();

    for (idx, node) in nodes.iter().enumerate() {
        let Some(pct) = node.battery_percent.filter(|&p| p <= 100) else {
            continue;
        };

        let Some(bt_addr) = resolve_node_bt_mac(idx, &nodes, &by_container) else {
            continue;
        };
        if !check_or_cache_connected(bt_addr, conn_cache) {
            continue;
        }

        if let Some(cid) = node.container_id {
            if !seen_containers.insert(cid) {
                continue;
            }
        }

        let resolved_name = resolve_parent_bt_name(idx, &nodes, &by_instance_id, &by_container);
        let dedup_key = resolved_name.to_lowercase();
        if seen_names.insert(dedup_key) {
            out.push(ScannedBtBattery {
                addr: bt_addr,
                name: resolved_name,
                percent: pct,
            });
        }
    }

    out
}

/// Извлекает 48-битный MAC-адрес Bluetooth из InstanceId узла (12 hex перед _C00000000 и др.)
#[cfg(windows)]
fn extract_bt_mac(instance_id: &str) -> Option<u64> {
    let upper = instance_id.to_uppercase();

    if let Some(pos) = upper.find("_C00000000") {
        if pos >= 12 {
            let candidate = &upper[pos - 12..pos];
            if candidate.bytes().all(|b| b.is_ascii_hexdigit()) {
                if let Ok(addr) = u64::from_str_radix(candidate, 16) {
                    if addr != 0 {
                        return Some(addr);
                    }
                }
            }
        }
    }

    if let Some(pos) = upper.find("DEV_") {
        let rest = &upper[pos + 4..];
        if rest.len() >= 12 {
            let candidate = &rest[..12];
            if candidate.bytes().all(|b| b.is_ascii_hexdigit()) {
                if let Ok(addr) = u64::from_str_radix(candidate, 16) {
                    if addr != 0 {
                        return Some(addr);
                    }
                }
            }
        }
    }

    for part in upper.split(['\\', '&', '_', '#']).rev() {
        if part.len() == 12 && part.bytes().all(|b| b.is_ascii_hexdigit()) {
            if let Ok(addr) = u64::from_str_radix(part, 16) {
                if addr != 0 {
                    return Some(addr);
                }
            }
        }
    }

    None
}

#[cfg(windows)]
fn resolve_node_bt_mac(
    node_idx: usize,
    nodes: &[PnpNode],
    by_container: &HashMap<[u8; 16], Vec<usize>>,
) -> Option<u64> {
    let node = &nodes[node_idx];
    if let Some(addr) = extract_bt_mac(&node.instance_id) {
        return Some(addr);
    }

    if let Some(cid) = node.container_id {
        if let Some(siblings) = by_container.get(&cid) {
            for &sib_idx in siblings {
                if let Some(addr) = extract_bt_mac(&nodes[sib_idx].instance_id) {
                    return Some(addr);
                }
            }
        }
    }

    None
}

#[cfg(windows)]
fn resolve_parent_bt_name(
    start_idx: usize,
    nodes: &[PnpNode],
    by_instance_id: &HashMap<String, usize>,
    by_container: &HashMap<[u8; 16], Vec<usize>>,
) -> String {
    let start_node = &nodes[start_idx];

    let mut cur_parent = start_node.parent_id.as_deref();
    for _ in 0..5 {
        let Some(pid) = cur_parent else {
            break;
        };
        let Some(&p_idx) = by_instance_id.get(&pid.to_uppercase()) else {
            break;
        };
        let p_node = &nodes[p_idx];
        if is_primary_bt_node(p_node) {
            if let Some(name) = pick_meaningful_name(p_node) {
                return name;
            }
        }
        cur_parent = p_node.parent_id.as_deref();
    }

    if let Some(cid) = start_node.container_id {
        if let Some(siblings) = by_container.get(&cid) {
            for &sib_idx in siblings {
                let sib = &nodes[sib_idx];
                if is_primary_bt_node(sib) {
                    if let Some(name) = pick_meaningful_name(sib) {
                        return name;
                    }
                }
            }
            for &sib_idx in siblings {
                let sib = &nodes[sib_idx];
                if sib.class_name.as_deref() == Some("Bluetooth") {
                    if let Some(name) = pick_meaningful_name(sib) {
                        return name;
                    }
                }
            }
        }
    }

    let mut cur_parent = start_node.parent_id.as_deref();
    for _ in 0..3 {
        let Some(pid) = cur_parent else {
            break;
        };
        let Some(&p_idx) = by_instance_id.get(&pid.to_uppercase()) else {
            break;
        };
        let p_node = &nodes[p_idx];
        if let Some(name) = pick_meaningful_name(p_node) {
            return name;
        }
        cur_parent = p_node.parent_id.as_deref();
    }

    pick_meaningful_name(start_node).unwrap_or_else(|| "Bluetooth".to_string())
}

#[cfg(windows)]
fn is_primary_bt_node(node: &PnpNode) -> bool {
    let upper = node.instance_id.to_uppercase();
    upper.starts_with("BTHENUM\\DEV_") || upper.starts_with("BTHLE\\DEV_")
}

#[cfg(windows)]
fn pick_meaningful_name(node: &PnpNode) -> Option<String> {
    let raw = node
        .friendly_name
        .as_deref()
        .or(node.device_desc.as_deref())?;
    let clean = normalize_bt_name(raw);
    let lower = clean.to_lowercase();
    if clean.is_empty()
        || lower == "microsoft bluetooth enumerator"
        || lower == "microsoft bluetooth le enumerator"
        || lower == "bluetooth device"
        || lower == "bluetooth hands-free audio"
        || lower == "bluetooth avrcp transport"
        || lower.starts_with("bluetooth device (")
    {
        return None;
    }
    Some(clean)
}

#[cfg(windows)]
fn read_instance_id(hdev: HDEVINFO, dev_info: &SP_DEVINFO_DATA) -> Option<String> {
    let mut buf = [0u16; 512];
    let mut req_chars = 0u32;
    let ok = unsafe {
        SetupDiGetDeviceInstanceIdW(hdev, dev_info, Some(&mut buf), Some(&mut req_chars)).is_ok()
    };
    if !ok {
        return None;
    }
    let len = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
    let s = String::from_utf16_lossy(&buf[..len]).trim().to_string();
    if s.is_empty() {
        None
    } else {
        Some(s)
    }
}

#[cfg(windows)]
fn read_battery_property(hdev: HDEVINFO, dev_info: &SP_DEVINFO_DATA) -> Option<u8> {
    let mut prop_type = DEVPROPTYPE::default();
    let mut buf = [0u8; 8];
    let mut req_size = 0u32;

    let ok = unsafe {
        SetupDiGetDevicePropertyW(
            hdev,
            dev_info,
            &DEVPKEY_BLUETOOTH_BATTERY,
            &mut prop_type,
            Some(&mut buf),
            Some(&mut req_size),
            0,
        )
        .is_ok()
    };

    if !ok || req_size == 0 {
        return None;
    }

    if prop_type == DEVPROP_TYPE_BYTE {
        return Some(buf[0]);
    }
    if prop_type == DEVPROP_TYPE_UINT32 && req_size >= 4 {
        let val = u32::from_le_bytes([buf[0], buf[1], buf[2], buf[3]]);
        return u8::try_from(val).ok();
    }
    if prop_type == DEVPROP_TYPE_INT32 && req_size >= 4 {
        let val = i32::from_le_bytes([buf[0], buf[1], buf[2], buf[3]]);
        return u8::try_from(val).ok();
    }

    None
}

#[cfg(windows)]
fn read_device_guid(
    hdev: HDEVINFO,
    dev_info: &SP_DEVINFO_DATA,
    key: &DEVPROPKEY,
) -> Option<[u8; 16]> {
    let mut prop_type = DEVPROPTYPE::default();
    let mut buf = [0u8; 16];
    let mut req_size = 0u32;

    let ok = unsafe {
        SetupDiGetDevicePropertyW(
            hdev,
            dev_info,
            key,
            &mut prop_type,
            Some(&mut buf),
            Some(&mut req_size),
            0,
        )
        .is_ok()
    };

    if !ok || prop_type != DEVPROP_TYPE_GUID || req_size != 16 || buf.iter().all(|&b| b == 0) {
        return None;
    }

    Some(buf)
}

#[cfg(windows)]
fn read_device_string(
    hdev: HDEVINFO,
    dev_info: &SP_DEVINFO_DATA,
    key: &DEVPROPKEY,
) -> Option<String> {
    let mut prop_type = DEVPROPTYPE::default();
    let mut buf = [0u8; 512];
    let mut req_size = 0u32;

    let ok = unsafe {
        SetupDiGetDevicePropertyW(
            hdev,
            dev_info,
            key,
            &mut prop_type,
            Some(&mut buf),
            Some(&mut req_size),
            0,
        )
        .is_ok()
    };

    if !ok || prop_type != DEVPROP_TYPE_STRING || req_size < 2 {
        return None;
    }

    let byte_len = (req_size as usize).min(buf.len());
    let wide: Vec<u16> = buf[..byte_len]
        .chunks_exact(2)
        .map(|c| u16::from_le_bytes([c[0], c[1]]))
        .take_while(|&ch| ch != 0)
        .collect();

    let s = String::from_utf16_lossy(&wide).trim().to_string();
    if s.is_empty() {
        None
    } else {
        Some(s)
    }
}

#[cfg(windows)]
#[implement(IIterable<HSTRING>)]
struct HStringList(Vec<HSTRING>);

#[cfg(windows)]
impl IIterable_Impl<HSTRING> for HStringList_Impl {
    fn First(&self) -> windows::core::Result<IIterator<HSTRING>> {
        Ok(HStringIter {
            items: self.0.clone(),
            index: std::sync::atomic::AtomicUsize::new(0),
        }
        .into())
    }
}

#[cfg(windows)]
#[implement(IIterator<HSTRING>)]
struct HStringIter {
    items: Vec<HSTRING>,
    index: std::sync::atomic::AtomicUsize,
}

#[cfg(windows)]
impl IIterator_Impl<HSTRING> for HStringIter_Impl {
    fn Current(&self) -> windows::core::Result<HSTRING> {
        let idx = self.index.load(std::sync::atomic::Ordering::Relaxed);
        self.items
            .get(idx)
            .cloned()
            .ok_or_else(windows::core::Error::empty)
    }

    fn HasCurrent(&self) -> windows::core::Result<bool> {
        let idx = self.index.load(std::sync::atomic::Ordering::Relaxed);
        Ok(idx < self.items.len())
    }

    fn MoveNext(&self) -> windows::core::Result<bool> {
        let next = self.index.fetch_add(1, std::sync::atomic::Ordering::Relaxed) + 1;
        Ok(next < self.items.len())
    }

    fn GetMany(&self, items: &mut [HSTRING]) -> windows::core::Result<u32> {
        let start = self.index.load(std::sync::atomic::Ordering::Relaxed);
        let mut copied = 0u32;
        for slot in items.iter_mut() {
            let pos = start + copied as usize;
            if let Some(val) = self.items.get(pos) {
                *slot = val.clone();
                copied += 1;
            } else {
                break;
            }
        }
        self.index
            .store(start + copied as usize, std::sync::atomic::Ordering::Relaxed);
        Ok(copied)
    }
}

/// Запасной вариант через Windows.Devices.Enumeration (WinRT DeviceInformation.FindAllAsync)
#[cfg(windows)]
fn scan_winrt_batteries(
    conn_cache: &mut HashMap<u64, (bool, Option<BluetoothDevice>, Option<BluetoothLEDevice>)>,
) -> Vec<ScannedBtBattery> {
    let battery_key = HSTRING::from("{104EA319-6EE2-4701-BD47-8DDBF425BBE5} 2");
    let props: IIterable<HSTRING> = HStringList(vec![battery_key.clone()]).into();

    let aep_aqs = HSTRING::from(
        "System.Devices.Aep.ProtocolId:=\"{e0cbf06c-cd8b-4647-bb8a-263b43f0f974}\" OR System.Devices.Aep.ProtocolId:=\"{bb7bb05e-5972-42b5-94fc-76eaa7084d49}\"",
    );

    let mut out = Vec::new();
    let mut seen = HashSet::new();

    if let Ok(op) = DeviceInformation::FindAllAsyncWithKindAqsFilterAndAdditionalProperties(
        &aep_aqs,
        &props,
        DeviceInformationKind::AssociationEndpoint,
    ) {
        if let Ok(collection) = op.get() {
            collect_winrt_collection(&collection, &battery_key, conn_cache, &mut out, &mut seen);
        }
    }

    if out.is_empty() {
        let dev_aqs = HSTRING::from("System.Devices.Present:=System.StructuredQueryType.Boolean#True");
        if let Ok(op) = DeviceInformation::FindAllAsyncWithKindAqsFilterAndAdditionalProperties(
            &dev_aqs,
            &props,
            DeviceInformationKind::Device,
        ) {
            if let Ok(collection) = op.get() {
                collect_winrt_collection(
                    &collection,
                    &battery_key,
                    conn_cache,
                    &mut out,
                    &mut seen,
                );
            }
        }
    }

    out
}

#[cfg(windows)]
fn collect_winrt_collection(
    collection: &windows::Devices::Enumeration::DeviceInformationCollection,
    battery_key: &HSTRING,
    conn_cache: &mut HashMap<u64, (bool, Option<BluetoothDevice>, Option<BluetoothLEDevice>)>,
    out: &mut Vec<ScannedBtBattery>,
    seen: &mut HashSet<String>,
) {
    let Ok(size) = collection.Size() else {
        return;
    };

    for i in 0..size {
        let Ok(info) = collection.GetAt(i) else {
            continue;
        };
        let Ok(props) = info.Properties() else {
            continue;
        };
        let Ok(raw_val) = props.Lookup(battery_key) else {
            continue;
        };
        let Ok(prop_val) = raw_val.cast::<IPropertyValue>() else {
            continue;
        };

        let percent = match prop_val.Type() {
            Ok(PropertyType::UInt8) => prop_val.GetUInt8().ok(),
            Ok(PropertyType::UInt32) => prop_val.GetUInt32().ok().and_then(|v| u8::try_from(v).ok()),
            Ok(PropertyType::Int32) => prop_val.GetInt32().ok().and_then(|v| u8::try_from(v).ok()),
            _ => None,
        };

        let Some(pct) = percent.filter(|&p| p <= 100) else {
            continue;
        };

        let id_str = info.Id().map(|s| s.to_string_lossy()).unwrap_or_default();
        let Some(addr) = extract_bt_mac(&id_str) else {
            continue;
        };
        if !check_or_cache_connected(addr, conn_cache) {
            continue;
        }

        let name = info
            .Name()
            .map(|n| normalize_bt_name(&n.to_string_lossy()))
            .unwrap_or_else(|_| "Bluetooth".to_string());

        if !name.is_empty() && seen.insert(name.to_lowercase()) {
            out.push(ScannedBtBattery {
                addr,
                name,
                percent: pct,
            });
        }
    }
}

fn normalize_bt_name(raw: &str) -> String {
    let mut name = raw.trim().to_string();
    for suffix in [
        " Hands-Free AG Audio",
        " Hands-Free AG",
        " Hands-Free",
        " Stereo",
        " Avrcp Transport",
        " Battery Service",
    ] {
        if let Some(stripped) = name.strip_suffix(suffix) {
            name = stripped.trim().to_string();
        }
    }
    name
}
