#[cfg(windows)]
use windows::{
    core::{w, PCWSTR},
    Win32::System::Registry::{
        RegCloseKey, RegDeleteValueW, RegOpenKeyExW, RegQueryValueExW, RegSetValueExW, HKEY,
        HKEY_CURRENT_USER, KEY_READ, KEY_SET_VALUE, REG_SZ, REG_VALUE_TYPE,
    },
};

#[cfg(windows)]
const RUN_KEY_PATH: PCWSTR = w!("Software\\Microsoft\\Windows\\CurrentVersion\\Run");
#[cfg(windows)]
const RUN_VALUE_NAME: PCWSTR = w!("WinIsland");

/// Проверяет, включён ли автозапуск Win Island в реестре текущего пользователя (HKCU\...\Run)
pub fn is_autostart_enabled() -> bool {
    #[cfg(windows)]
    unsafe {
        let mut hkey = HKEY::default();
        if RegOpenKeyExW(HKEY_CURRENT_USER, RUN_KEY_PATH, 0, KEY_READ, &mut hkey)
            .ok()
            .is_err()
        {
            return false;
        }
        let mut val_type = REG_VALUE_TYPE::default();
        let mut data_len = 0u32;
        let exists = RegQueryValueExW(
            hkey,
            RUN_VALUE_NAME,
            None,
            Some(&mut val_type),
            None,
            Some(&mut data_len),
        )
        .ok()
        .is_ok();
        let _ = RegCloseKey(hkey);
        exists && data_len > 0
    }

    #[cfg(not(windows))]
    {
        false
    }
}

/// Включает или отключает автозапуск приложения вместе с Windows через реестр HKCU
pub fn set_autostart_registry(enabled: bool) -> Result<bool, String> {
    #[cfg(windows)]
    unsafe {
        let en = crate::i18n::runtime_is_en();
        let mut hkey = HKEY::default();
        RegOpenKeyExW(HKEY_CURRENT_USER, RUN_KEY_PATH, 0, KEY_SET_VALUE, &mut hkey)
            .ok()
            .map_err(|e| {
                if en {
                    format!("Failed to open Run registry key: {e}")
                } else {
                    format!("Не удалось открыть ветку реестра Run: {e}")
                }
            })?;

        let result = if enabled {
            let exe = std::env::current_exe().map_err(|e| {
                if en {
                    format!("Failed to determine exe path: {e}")
                } else {
                    format!("Не удалось определить путь к exe: {e}")
                }
            })?;
            let quoted = format!("\"{}\"", exe.to_string_lossy());
            let utf16: Vec<u16> = quoted.encode_utf16().chain(std::iter::once(0)).collect();
            let bytes =
                std::slice::from_raw_parts(utf16.as_ptr() as *const u8, utf16.len() * 2);

            RegSetValueExW(hkey, RUN_VALUE_NAME, 0, REG_SZ, Some(bytes))
                .ok()
                .map(|_| true)
                .map_err(|e| {
                    if en {
                        format!("Failed to write autostart value: {e}")
                    } else {
                        format!("Не удалось записать ключ автозапуска: {e}")
                    }
                })
        } else {
            let _ = RegDeleteValueW(hkey, RUN_VALUE_NAME);
            Ok(false)
        };

        let _ = RegCloseKey(hkey);
        result
    }

    #[cfg(not(windows))]
    {
        Ok(enabled)
    }
}
