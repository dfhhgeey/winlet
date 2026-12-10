use serde::Serialize;

#[cfg(windows)]
use windows::Win32::System::Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS};

/// Состояние батареи устройства
#[derive(Debug, Clone, Serialize, Default, PartialEq, Eq)]
pub struct BatteryInfo {
    /// Есть ли физическая батарея (false для стационарных ПК)
    pub present: bool,
    /// Текущий заряд в процентах (0..=100)
    pub percent: u8,
    /// Подключено ли внешнее питание / идёт ли зарядка
    pub charging: bool,
}

/// Считывает состояние батареи через Win32 GetSystemPowerStatus
#[cfg(windows)]
pub fn read_battery() -> BatteryInfo {
    let mut status = SYSTEM_POWER_STATUS::default();
    let ok = unsafe { GetSystemPowerStatus(&mut status).is_ok() };
    if !ok {
        return BatteryInfo::default();
    }

    // Бит 128 означает отсутствие системной батареи, 255 — неизвестный статус
    if (status.BatteryFlag & 128) != 0
        || status.BatteryFlag == 255
        || status.BatteryLifePercent == 255
    {
        return BatteryInfo::default();
    }

    let charging = status.ACLineStatus == 1 || (status.BatteryFlag & 8) != 0;
    BatteryInfo {
        present: true,
        percent: status.BatteryLifePercent.min(100),
        charging,
    }
}

#[cfg(not(windows))]
pub fn read_battery() -> BatteryInfo {
    BatteryInfo::default()
}
