use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{AppHandle, Manager};

/// Runtime-кэш текущего языка для синхронных/Win32 хелперов без блокировки Mutex
static RUNTIME_IS_EN: AtomicBool = AtomicBool::new(false);

/// Поддерживаемые языки интерфейса: "ru" | "en"
pub fn default_app_language() -> String {
    match option_env!("WINLET_DEFAULT_LANG") {
        Some(raw) if raw.eq_ignore_ascii_case("en") => "en".to_string(),
        _ => "ru".to_string(),
    }
}

pub fn normalize_language(raw: &str) -> String {
    if raw.trim().eq_ignore_ascii_case("en") {
        "en".to_string()
    } else {
        "ru".to_string()
    }
}

pub fn is_en_code(lang: &str) -> bool {
    lang.eq_ignore_ascii_case("en")
}

pub fn set_runtime_language(lang: &str) {
    RUNTIME_IS_EN.store(is_en_code(lang), Ordering::Relaxed);
}

pub fn runtime_is_en() -> bool {
    RUNTIME_IS_EN.load(Ordering::Relaxed)
}

/// Возвращает локализованную строку по текущему runtime-языку (0% CPU, без аллокаций)
pub fn pick<'a>(ru: &'a str, en: &'a str) -> &'a str {
    if runtime_is_en() {
        en
    } else {
        ru
    }
}

/// Читает текущий язык интерфейса из состояния AppConfig (fallback на compile-time default)
pub fn app_is_en(app: &AppHandle) -> bool {
    if let Some(cfg_state) = app.try_state::<std::sync::Mutex<crate::settings::AppConfig>>() {
        if let Ok(guard) = cfg_state.lock() {
            return is_en_code(&guard.language);
        }
    }
    runtime_is_en()
}

/// Возвращает локализованную строку по коду языка
pub fn tr<'a>(lang: &str, ru: &'a str, en: &'a str) -> &'a str {
    if is_en_code(lang) {
        en
    } else {
        ru
    }
}

/// Возвращает локализованную строку для AppHandle
#[allow(dead_code)]
pub fn tr_app<'a>(app: &AppHandle, ru: &'a str, en: &'a str) -> &'a str {
    if app_is_en(app) {
        en
    } else {
        ru
    }
}
