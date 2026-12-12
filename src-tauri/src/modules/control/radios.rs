use crate::modules::stats::bluetooth::BluetoothDeviceBattery;
use serde::Serialize;

#[cfg(windows)]
use std::ffi::c_void;
#[cfg(windows)]
use windows::{
    Devices::Radios::{Radio, RadioAccessStatus, RadioKind, RadioState},
    Win32::{
        Foundation::HANDLE,
        NetworkManagement::WiFi::{
            wlan_interface_state_connected, wlan_intf_opcode_current_connection, WlanCloseHandle,
            WlanEnumInterfaces, WlanFreeMemory, WlanOpenHandle, WlanQueryInterface,
            WLAN_CONNECTION_ATTRIBUTES, WLAN_INTERFACE_INFO_LIST,
        },
        System::Com::{CoInitializeEx, COINIT_MULTITHREADED},
    },
};

/// Состояние беспроводного модуля (Wi-Fi или Bluetooth) для вкладки «Управление»
#[derive(Debug, Clone, Serialize, Default)]
pub struct RadioToggleInfo {
    pub available: bool,
    pub enabled: bool,
    pub status_text: String,
    pub can_toggle: bool,
}

/// Читает текущее имя подключённой Wi-Fi сети (SSID) через нативный WlanApi без запуска подпроцессов
#[cfg(windows)]
fn read_connected_wifi_ssid() -> Option<String> {
    unsafe {
        let mut negotiated_version = 0u32;
        let mut client_handle = HANDLE::default();
        if WlanOpenHandle(2, None, &mut negotiated_version, &mut client_handle) != 0 {
            return None;
        }

        let mut list_ptr: *mut WLAN_INTERFACE_INFO_LIST = std::ptr::null_mut();
        let mut result: Option<String> = None;

        if WlanEnumInterfaces(client_handle, None, &mut list_ptr) == 0 && !list_ptr.is_null() {
            let count = (*list_ptr).dwNumberOfItems as usize;
            let items = std::slice::from_raw_parts((*list_ptr).InterfaceInfo.as_ptr(), count);

            for iface in items {
                if iface.isState != wlan_interface_state_connected {
                    continue;
                }
                let mut data_size = 0u32;
                let mut data_ptr: *mut c_void = std::ptr::null_mut();
                let q = WlanQueryInterface(
                    client_handle,
                    &iface.InterfaceGuid,
                    wlan_intf_opcode_current_connection,
                    None,
                    &mut data_size,
                    &mut data_ptr,
                    None,
                );
                if q == 0 && !data_ptr.is_null() {
                    let attrs = &*(data_ptr as *const WLAN_CONNECTION_ATTRIBUTES);
                    let ssid_len = (attrs.wlanAssociationAttributes.dot11Ssid.uSSIDLength as usize)
                        .min(attrs.wlanAssociationAttributes.dot11Ssid.ucSSID.len());
                    if ssid_len > 0 {
                        let bytes =
                            &attrs.wlanAssociationAttributes.dot11Ssid.ucSSID[..ssid_len];
                        let ssid = String::from_utf8_lossy(bytes).trim().to_string();
                        if !ssid.is_empty() {
                            result = Some(ssid);
                        }
                    }
                    WlanFreeMemory(data_ptr);
                    if result.is_some() {
                        break;
                    }
                }
            }
            WlanFreeMemory(list_ptr as *const c_void);
        }

        let _ = WlanCloseHandle(client_handle, None);
        result
    }
}

#[cfg(not(windows))]
fn read_connected_wifi_ssid() -> Option<String> {
    None
}

/// Читает состояние Wi-Fi и Bluetooth адаптеров через Windows.Devices.Radios
pub fn read_radios_state(bt_devices: &[BluetoothDeviceBattery]) -> (RadioToggleInfo, RadioToggleInfo) {
    #[cfg(windows)]
    {
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        }

        let mut wifi_found = false;
        let mut wifi_on = false;
        let mut bt_found = false;
        let mut bt_on = false;

        if let Ok(op) = Radio::GetRadiosAsync() {
            if let Ok(radios) = op.get() {
                if let Ok(count) = radios.Size() {
                    for i in 0..count {
                        let Ok(radio) = radios.GetAt(i) else {
                            continue;
                        };
                        let Ok(kind) = radio.Kind() else {
                            continue;
                        };
                        let state = radio.State().unwrap_or(RadioState::Unknown);
                        match kind {
                            RadioKind::WiFi => {
                                wifi_found = true;
                                if state == RadioState::On {
                                    wifi_on = true;
                                }
                            }
                            RadioKind::Bluetooth => {
                                bt_found = true;
                                if state == RadioState::On {
                                    bt_on = true;
                                }
                            }
                            _ => {}
                        }
                    }
                }
            }
        }

        let wifi = if !wifi_found {
            // Запасная проверка: если Wi-Fi подключён через WlanApi, но Radio не перечислился
            if let Some(ssid) = read_connected_wifi_ssid() {
                RadioToggleInfo {
                    available: true,
                    enabled: true,
                    status_text: ssid,
                    can_toggle: false,
                }
            } else {
                RadioToggleInfo {
                    available: false,
                    enabled: false,
                    status_text: crate::i18n::pick("Нет адаптера", "No adapter").to_string(),
                    can_toggle: false,
                }
            }
        } else if wifi_on {
            let ssid = read_connected_wifi_ssid()
                .unwrap_or_else(|| crate::i18n::pick("Включён", "On").to_string());
            RadioToggleInfo {
                available: true,
                enabled: true,
                status_text: ssid,
                can_toggle: true,
            }
        } else {
            RadioToggleInfo {
                available: true,
                enabled: false,
                status_text: crate::i18n::pick("Выключен", "Off").to_string(),
                can_toggle: true,
            }
        };

        let bluetooth = if !bt_found {
            RadioToggleInfo {
                available: false,
                enabled: false,
                status_text: crate::i18n::pick("Нет адаптера", "No adapter").to_string(),
                can_toggle: false,
            }
        } else if bt_on {
            let status_text = if bt_devices.len() == 1 {
                format!("{} · {}%", bt_devices[0].name, bt_devices[0].percent)
            } else if bt_devices.len() > 1 {
                if crate::i18n::runtime_is_en() {
                    format!("Connected: {}", bt_devices.len())
                } else {
                    format!("Подключено: {}", bt_devices.len())
                }
            } else {
                crate::i18n::pick("Включён", "On").to_string()
            };
            RadioToggleInfo {
                available: true,
                enabled: true,
                status_text,
                can_toggle: true,
            }
        } else {
            RadioToggleInfo {
                available: true,
                enabled: false,
                status_text: crate::i18n::pick("Выключен", "Off").to_string(),
                can_toggle: true,
            }
        };

        (wifi, bluetooth)
    }

    #[cfg(not(windows))]
    {
        let _ = bt_devices;
        (RadioToggleInfo::default(), RadioToggleInfo::default())
    }
}

/// Включает или выключает радио-модуль указанного типа (Wi-Fi / Bluetooth)
#[cfg(windows)]
fn set_radio_kind_state(kind: RadioKind, enable: bool) -> Result<(), String> {
    let en = crate::i18n::runtime_is_en();
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
    }

    if let Ok(req_op) = Radio::RequestAccessAsync() {
        if let Ok(access) = req_op.get() {
            if access != RadioAccessStatus::Allowed {
                return Err(if en {
                    "No system permission to toggle radio adapter"
                } else {
                    "Нет системных прав для переключения радио-модуля"
                }
                .to_string());
            }
        }
    }

    let radios = Radio::GetRadiosAsync()
        .map_err(|e| {
            if en {
                format!("Failed to list adapters: {e}")
            } else {
                format!("Не удалось получить список адаптеров: {e}")
            }
        })?
        .get()
        .map_err(|e| {
            if en {
                format!("Failed to read adapters: {e}")
            } else {
                format!("Ошибка чтения адаптеров: {e}")
            }
        })?;

    let target_state = if enable {
        RadioState::On
    } else {
        RadioState::Off
    };

    let count = radios.Size().unwrap_or(0);
    let mut matched = false;
    for i in 0..count {
        let Ok(radio) = radios.GetAt(i) else {
            continue;
        };
        if radio.Kind().ok() == Some(kind) {
            matched = true;
            let op = radio.SetStateAsync(target_state).map_err(|e| {
                if en {
                    format!("Failed to change adapter state: {e}")
                } else {
                    format!("Не удалось изменить состояние адаптера: {e}")
                }
            })?;
            let status = op.get().map_err(|e| {
                if en {
                    format!("Failed to apply adapter state: {e}")
                } else {
                    format!("Ошибка применения состояния: {e}")
                }
            })?;
            if status != RadioAccessStatus::Allowed {
                return Err(if en {
                    "Windows denied changing the adapter state"
                } else {
                    "Windows запретила переключение адаптера"
                }
                .to_string());
            }
        }
    }

    if !matched {
        return Err(if en {
            "Radio adapter not found on system"
        } else {
            "Адаптер не найден в системе"
        }
        .to_string());
    }

    Ok(())
}

pub fn toggle_wifi(enable: bool, bt_devices: &[BluetoothDeviceBattery]) -> Result<RadioToggleInfo, String> {
    #[cfg(windows)]
    {
        set_radio_kind_state(RadioKind::WiFi, enable)?;
        // Небольшая пауза, чтобы драйвер обновил статус перед чтением
        std::thread::sleep(std::time::Duration::from_millis(160));
        let (wifi, _) = read_radios_state(bt_devices);
        Ok(wifi)
    }

    #[cfg(not(windows))]
    {
        let _ = (enable, bt_devices);
        Err(crate::i18n::pick("Доступно только в Windows", "Available on Windows only").to_string())
    }
}

pub fn toggle_bluetooth(
    enable: bool,
    bt_devices: &[BluetoothDeviceBattery],
) -> Result<RadioToggleInfo, String> {
    #[cfg(windows)]
    {
        set_radio_kind_state(RadioKind::Bluetooth, enable)?;
        std::thread::sleep(std::time::Duration::from_millis(160));
        let (_, bt) = read_radios_state(bt_devices);
        Ok(bt)
    }

    #[cfg(not(windows))]
    {
        let _ = (enable, bt_devices);
        Err(crate::i18n::pick("Доступно только в Windows", "Available on Windows only").to_string())
    }
}
