//! Переключатель устройств аудиовыхода Windows (Core Audio + COM IPolicyConfig).
//! Работает только по запросу пользователя (~0% CPU в простое).

use serde::Serialize;

#[cfg(windows)]
use windows::{
    core::{GUID, HRESULT, PCWSTR},
    Win32::{
        Media::Audio::{
            eCommunications, eConsole, eMultimedia, eRender, ERole, IMMDeviceEnumerator,
            MMDeviceEnumerator, DEVICE_STATE_ACTIVE,
        },
        System::Com::{
            CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize,
            StructuredStorage::PropVariantClear, CLSCTX_ALL, COINIT_MULTITHREADED, STGM_READ,
        },
        UI::Shell::PropertiesSystem::PROPERTYKEY,
    },
};

#[cfg(windows)]
const VT_LPWSTR_VAL: u16 = 31;

/// Описание активного устройства вывода звука
#[derive(Debug, Clone, Serialize)]
pub struct AudioOutputInfo {
    pub id: String,
    pub name: String,
    pub is_default: bool,
}

#[cfg(windows)]
const PKEY_DEVICE_FRIENDLY_NAME: PROPERTYKEY = PROPERTYKEY {
    fmtid: GUID::from_u128(0xa45c254e_df1c_4efd_8020_67d146a850e0),
    pid: 14,
};

#[cfg(windows)]
const CLSID_POLICY_CONFIG: GUID = GUID::from_u128(0x870af99c_171d_4f9e_af0d_e63df40c2bc9);

#[cfg(windows)]
#[windows_core::interface("f8679f50-850a-41cf-9c72-430f290290c8")]
unsafe trait IPolicyConfig: windows_core::IUnknown {
    unsafe fn get_mix_format(&self, device_name: PCWSTR, format: *mut *mut u8) -> HRESULT;
    unsafe fn get_device_format(
        &self,
        device_name: PCWSTR,
        default: i32,
        format: *mut *mut u8,
    ) -> HRESULT;
    unsafe fn reset_device_format(&self, device_name: PCWSTR) -> HRESULT;
    unsafe fn set_device_format(
        &self,
        device_name: PCWSTR,
        endpoint_format: *const u8,
        mix_format: *const u8,
    ) -> HRESULT;
    unsafe fn get_processing_period(
        &self,
        device_name: PCWSTR,
        default: i32,
        default_period: *mut i64,
        min_period: *mut i64,
    ) -> HRESULT;
    unsafe fn set_processing_period(&self, device_name: PCWSTR, period: *const i64) -> HRESULT;
    unsafe fn get_share_mode(&self, device_name: PCWSTR, mode: *mut u8) -> HRESULT;
    unsafe fn set_share_mode(&self, device_name: PCWSTR, mode: *const u8) -> HRESULT;
    unsafe fn get_property_value(
        &self,
        device_name: PCWSTR,
        fx_store: i32,
        key: *const PROPERTYKEY,
        value: *mut u8,
    ) -> HRESULT;
    unsafe fn set_property_value(
        &self,
        device_name: PCWSTR,
        fx_store: i32,
        key: *const PROPERTYKEY,
        value: *const u8,
    ) -> HRESULT;
    unsafe fn set_default_endpoint(&self, device_name: PCWSTR, role: ERole) -> HRESULT;
}

#[cfg(windows)]
unsafe fn pwstr_to_string_and_free(pwstr: windows::core::PWSTR) -> Option<String> {
    if pwstr.is_null() {
        return None;
    }
    let res = pwstr.to_string().ok();
    CoTaskMemFree(Some(pwstr.0 as *const core::ffi::c_void));
    res
}

/// Возвращает список активных аудиовыходов и отмечает устройство по умолчанию
pub fn list_audio_outputs() -> Vec<AudioOutputInfo> {
    #[cfg(windows)]
    unsafe {
        let hr = CoInitializeEx(None, COINIT_MULTITHREADED);
        let did_init = hr.is_ok();

        let result = (|| -> Vec<AudioOutputInfo> {
            let Ok(enumerator): windows::core::Result<IMMDeviceEnumerator> =
                CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)
            else {
                return Vec::new();
            };

            let default_id = enumerator
                .GetDefaultAudioEndpoint(eRender, eMultimedia)
                .ok()
                .and_then(|dev| dev.GetId().ok())
                .and_then(|p| pwstr_to_string_and_free(p))
                .unwrap_or_default();

            let Ok(collection) = enumerator.EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE) else {
                return Vec::new();
            };
            let Ok(count) = collection.GetCount() else {
                return Vec::new();
            };

            let mut out = Vec::new();
            for idx in 0..count {
                let Ok(device) = collection.Item(idx) else {
                    continue;
                };
                let Some(id) = device
                    .GetId()
                    .ok()
                    .and_then(|p| pwstr_to_string_and_free(p))
                else {
                    continue;
                };

                let mut friendly_name = String::new();
                if let Ok(store) = device.OpenPropertyStore(STGM_READ) {
                    if let Ok(mut prop) = store.GetValue(&PKEY_DEVICE_FRIENDLY_NAME) {
                        let raw = prop.as_raw();
                        if raw.Anonymous.Anonymous.vt == VT_LPWSTR_VAL {
                            let pwsz = raw.Anonymous.Anonymous.Anonymous.pwszVal;
                            if !pwsz.is_null() {
                                if let Ok(s) = windows::core::PWSTR(pwsz).to_string() {
                                    friendly_name = s;
                                }
                            }
                        }
                        let _ = PropVariantClear(&mut prop);
                    }
                }

                if friendly_name.trim().is_empty() {
                    friendly_name = id.clone();
                }

                out.push(AudioOutputInfo {
                    is_default: id == default_id,
                    id,
                    name: friendly_name,
                });
            }

            // Текущее устройство по умолчанию поднимаем вверх для удобства
            out.sort_by(|a, b| b.is_default.cmp(&a.is_default).then(a.name.cmp(&b.name)));
            out
        })();

        if did_init {
            CoUninitialize();
        }
        result
    }

    #[cfg(not(windows))]
    {
        Vec::new()
    }
}

/// Устанавливает выбранное устройство аудиовыходом по умолчанию для всех ролей Windows
pub fn set_default_audio_output(device_id: &str, en: bool) -> Result<Vec<AudioOutputInfo>, String> {
    let trimmed = device_id.trim();
    if trimmed.is_empty() {
        return Err(if en {
            "Empty device ID".to_string()
        } else {
            "Пустой идентификатор устройства".to_string()
        });
    }

    #[cfg(windows)]
    unsafe {
        let hr = CoInitializeEx(None, COINIT_MULTITHREADED);
        let did_init = hr.is_ok();

        let res = (|| -> Result<(), String> {
            let policy: IPolicyConfig = CoCreateInstance(&CLSID_POLICY_CONFIG, None, CLSCTX_ALL)
                .map_err(|e| {
                    if en {
                        format!("IPolicyConfig unavailable: {e}")
                    } else {
                        format!("IPolicyConfig недоступен: {e}")
                    }
                })?;

            let wide: Vec<u16> = trimmed.encode_utf16().chain(std::iter::once(0)).collect();
            let ptr = PCWSTR(wide.as_ptr());

            for role in [eConsole, eMultimedia, eCommunications] {
                let call_hr = policy.set_default_endpoint(ptr, role);
                if call_hr.is_err() {
                    return Err(if en {
                        format!("Failed to switch audio output: {:?}", call_hr)
                    } else {
                        format!("Ошибка переключения аудиовыхода: {:?}", call_hr)
                    });
                }
            }
            Ok(())
        })();

        if did_init {
            CoUninitialize();
        }
        res?;
    }

    Ok(list_audio_outputs())
}
