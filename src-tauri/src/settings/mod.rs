pub mod autostart;

use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, State};

/// Элемент ряда ярлыков приложений на вкладке «Главная»
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct AppShortcut {
    pub id: String,
    pub name: String,
    pub path: String,
    /// Кэшированная системная иконка в формате PNG Data URL
    #[serde(default)]
    pub icon: Option<String>,
}

fn default_true() -> bool {
    true
}

/// Настройки видимости и частоты опроса виджетов в компактной пилюле
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(default)]
pub struct PillWidgetsConfig {
    /// Показывать заряд батареи ноутбука (на ПК скрывается автоматически)
    pub show_battery: bool,
    /// Показывать заряд подключённых Bluetooth-устройств
    pub show_bluetooth: bool,
    /// Показывать загрузку процессора
    pub show_cpu: bool,
    /// Показывать использование оперативной памяти
    pub show_ram: bool,
    /// Показывать текущую скорость сети (вход/выход)
    pub show_network: bool,
    /// Интервал опроса системных метрик (мс, от 1000 до 5000)
    pub metrics_interval_ms: u64,
    /// Индикаторы занятости микрофона и камеры (этап 15)
    #[serde(default = "default_true")]
    pub show_privacy: bool,
    /// Индикатор раскладки клавиатуры и Caps Lock (этап 15)
    #[serde(default = "default_true")]
    pub show_keyboard: bool,
    /// Индикатор активных загрузок (браузеры и Steam, этап 15)
    #[serde(default = "default_true")]
    pub show_downloads: bool,
    /// Дублирование и счётчик уведомлений Windows (этап 15)
    #[serde(default = "default_true")]
    pub show_win_notifications: bool,
    /// Короткий индикатор «Скопировано» в пилюле (этап 15)
    #[serde(default = "default_true")]
    pub show_copied_badge: bool,
    /// Индикаторы статуса Steam и OBS Studio (этап 15)
    #[serde(default = "default_true")]
    pub show_apps_status: bool,
    /// Показывать текущую строку текста песни прямо в свёрнутой пилюле (этап 16)
    #[serde(default = "default_true")]
    pub show_pill_lyrics: bool,
}

impl Default for PillWidgetsConfig {
    fn default() -> Self {
        Self {
            show_battery: true,
            show_bluetooth: true,
            show_cpu: true,
            show_ram: true,
            show_network: false,
            metrics_interval_ms: 1500,
            show_privacy: true,
            show_keyboard: true,
            show_downloads: true,
            show_win_notifications: true,
            show_copied_badge: true,
            show_apps_status: true,
            show_pill_lyrics: true,
        }
    }
}

/// Настройки источника и обновления погоды (Open-Meteo)
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct WeatherConfig {
    /// Определять город автоматически по IP
    pub auto_location: bool,
    /// Вручную выбранный город
    pub manual_city: String,
    /// Широта выбранного города
    pub manual_lat: Option<f64>,
    /// Долгота выбранного города
    pub manual_lon: Option<f64>,
    /// Интервал обновления кэша в минутах (10..=60)
    pub refresh_interval_min: u64,
}

impl Default for WeatherConfig {
    fn default() -> Self {
        Self {
            auto_location: true,
            manual_city: String::new(),
            manual_lat: None,
            manual_lon: None,
            refresh_interval_min: 15,
        }
    }
}

/// Настройки локальной истории и фильтров буфера обмена
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(default)]
pub struct ClipboardConfig {
    /// Максимум хранимых записей (незакреплённые сверх лимита удаляются)
    pub max_items: usize,
    /// Показывать уведомление в пилюле при копировании нового фрагмента
    pub show_copy_notification: bool,
    /// Имена exe-процессов (без учёта регистра), из которых не сохраняем буфер
    pub excluded_processes: Vec<String>,
}

/// Настройки инструментов захвата экрана и глобального хоткея
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(default)]
pub struct ScreenshotConfig {
    /// Глобальная горячая клавиша запуска выделения области (например Ctrl+Shift+S)
    pub region_hotkey: String,
}

impl Default for ScreenshotConfig {
    fn default() -> Self {
        Self {
            region_hotkey: "Ctrl+Shift+S".to_string(),
        }
    }
}

/// Провайдер встроенного веб-чата ИИ (подвкладка во вкладке «Чат»)
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ChatProviderConfig {
    pub id: String,
    pub name: String,
    pub url: String,
}

/// Настройки вкладки «Чат» (список веб-провайдеров и активная подвкладка)
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(default)]
pub struct ChatConfig {
    pub providers: Vec<ChatProviderConfig>,
    pub active_provider_id: String,
}

impl Default for ChatConfig {
    fn default() -> Self {
        Self {
            providers: default_chat_providers(),
            active_provider_id: "chatgpt".to_string(),
        }
    }
}

/// Базовый набор провайдеров встроенного ИИ-чата (без API-ключей)
pub fn default_chat_providers() -> Vec<ChatProviderConfig> {
    vec![
        ChatProviderConfig {
            id: "chatgpt".to_string(),
            name: "ChatGPT".to_string(),
            url: "https://chatgpt.com/".to_string(),
        },
        ChatProviderConfig {
            id: "gemini".to_string(),
            name: "Gemini".to_string(),
            url: "https://gemini.google.com/app".to_string(),
        },
        ChatProviderConfig {
            id: "deepseek".to_string(),
            name: "DeepSeek".to_string(),
            url: "https://chat.deepseek.com/".to_string(),
        },
    ]
}

impl Default for ClipboardConfig {
    fn default() -> Self {
        Self {
            max_items: 100,
            show_copy_notification: true,
            excluded_processes: vec![
                "KeePass.exe".to_string(),
                "KeePassXC.exe".to_string(),
                "1Password.exe".to_string(),
                "Bitwarden.exe".to_string(),
                "LastPass.exe".to_string(),
                "Dashlane.exe".to_string(),
                "Enpass.exe".to_string(),
                "RoboForm.exe".to_string(),
            ],
        }
    }
}

fn default_seasonal_mode() -> String {
    "auto".to_string()
}

fn default_pill_skin() -> String {
    "cat".to_string()
}

fn default_layout_fix_hotkey() -> String {
    "Ctrl+Shift+L".to_string()
}

fn default_voice_hotkey() -> String {
    "Ctrl+Shift+M".to_string()
}

/// Основная конфигурация приложения, сохраняемая в %APPDATA%\win-island\config.json
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct AppConfig {
    /// Задержка перед раскрытием панели при наведении (мс)
    pub expand_delay_ms: u64,
    /// Задержка перед схлопыванием панели после ухода курсора (мс)
    pub collapse_delay_ms: u64,
    /// Множитель скорости пружинных анимаций (1.0 — стандартная)
    pub animation_speed: f64,
    /// Тема оформления: "obsidian" | "midnight" | "graphite" | "oled"
    pub theme: String,
    /// Акцентный цвет интерфейса в HEX
    pub accent_color: String,
    /// Масштаб компактной пилюли (0.85..=1.15)
    pub pill_scale: f64,
    /// Пульсация края острова в такт музыке (этап 16)
    #[serde(default = "default_true")]
    pub music_pulse: bool,
    /// Сезонный режим (снег и гирлянда): "auto" | "winter" | "off" (этап 16)
    #[serde(default = "default_seasonal_mode")]
    pub seasonal_mode: String,
    /// Скин «жильца» пилюли (Этап 20–21)
    #[serde(default = "default_pill_skin")]
    pub pill_skin: String,
    /// Пользовательский цвет жильца в формате #RRGGBB (пустая строка = авто/родной цвет)
    #[serde(default)]
    pub pill_skin_color: String,
    /// Предпочитаемый монитор для отображения острова ("" или "primary" — основной)
    #[serde(default)]
    pub preferred_monitor: String,
    /// Глобальная горячая клавиша скрытия/показа острова (например Ctrl+Shift+I)
    pub toggle_island_hotkey: String,
    /// Глобальная горячая клавиша командной строки (по умолчанию Alt+Space)
    pub command_hotkey: String,
    /// Глобальная горячая клавиша исправления раскладки в любом окне (Этап 19)
    #[serde(default = "default_layout_fix_hotkey")]
    pub layout_fix_hotkey: String,
    /// Глобальная горячая клавиша голосового ввода (Этап 19)
    #[serde(default = "default_voice_hotkey")]
    pub voice_hotkey: String,
    /// Автозапуск с Windows (синхронизируется с реестром HKCU\...\Run)
    pub autostart: bool,
    /// Виджеты в пилюле (Idle)
    pub pill: PillWidgetsConfig,
    /// Закреплённые ярлыки приложений в доке «Главной»
    pub shortcuts: Vec<AppShortcut>,
    /// Настройки погоды
    pub weather: WeatherConfig,
    /// Настройки буфера обмена
    pub clipboard: ClipboardConfig,
    /// Настройки скриншотов и хоткея
    pub screenshot: ScreenshotConfig,
    /// Настройки встроенных веб-чатов ИИ (Этап 9a)
    pub chat: ChatConfig,
}

impl Default for AppConfig {
    fn default() -> Self {
        Self {
            expand_delay_ms: 120,
            collapse_delay_ms: 400,
            animation_speed: 1.0,
            theme: "obsidian".to_string(),
            accent_color: "#60a5fa".to_string(),
            pill_scale: 1.0,
            music_pulse: true,
            seasonal_mode: "auto".to_string(),
            pill_skin: "cat".to_string(),
            pill_skin_color: String::new(),
            preferred_monitor: String::new(),
            toggle_island_hotkey: "Ctrl+Shift+I".to_string(),
            command_hotkey: "Alt+Space".to_string(),
            layout_fix_hotkey: "Ctrl+Shift+L".to_string(),
            voice_hotkey: "Ctrl+Shift+M".to_string(),
            autostart: false,
            pill: PillWidgetsConfig::default(),
            shortcuts: default_shortcuts(),
            weather: WeatherConfig::default(),
            clipboard: ClipboardConfig::default(),
            screenshot: ScreenshotConfig::default(),
            chat: ChatConfig::default(),
        }
    }
}

/// Базовые ярлыки при первом запуске (добавляются только если файлы реально существуют)
fn default_shortcuts() -> Vec<AppShortcut> {
    let candidates = [
        ("explorer", "Проводник", r"C:\Windows\explorer.exe"),
        ("notepad", "Блокнот", r"C:\Windows\System32\notepad.exe"),
    ];

    candidates
        .iter()
        .filter(|(_, _, p)| Path::new(p).exists())
        .map(|(id, name, p)| AppShortcut {
            id: (*id).to_string(),
            name: (*name).to_string(),
            path: (*p).to_string(),
            icon: None,
        })
        .collect()
}

/// Возвращает путь к файлу конфигурации в AppData
pub fn config_path() -> PathBuf {
    let base = dirs::config_dir().unwrap_or_else(|| PathBuf::from("."));
    base.join("win-island").join("config.json")
}

/// Загружает конфиг с диска; при отсутствии файла возвращает дефолт,
/// а при появлении новых полей в схеме дописывает их в config.json
pub fn load_config() -> AppConfig {
    let path = config_path();
    match fs::read_to_string(&path) {
        Ok(raw) => {
            let (mut parsed, mut dirty) = match serde_json::from_str::<AppConfig>(&raw) {
                Ok(cfg) => (cfg, false),
                Err(_) => {
                    // Сохраняем резервную копию повреждённого файла, чтобы не терять данные молча
                    let backup = path.with_extension("json.corrupt.bak");
                    let _ = fs::write(&backup, &raw);
                    (AppConfig::default(), true)
                }
            };
            if !raw.contains("\"pill\"") {
                dirty = true;
            }
            if !raw.contains("\"shortcuts\"") {
                parsed.shortcuts = default_shortcuts();
                dirty = true;
            }
            if !raw.contains("\"weather\"") {
                dirty = true;
            }
            if !raw.contains("\"clipboard\"") {
                dirty = true;
            }
            if !raw.contains("\"screenshot\"") {
                dirty = true;
            }
            if !raw.contains("\"chat\"") || parsed.chat.providers.is_empty() {
                parsed.chat = ChatConfig::default();
                dirty = true;
            }
            if !raw.contains("\"theme\"") {
                parsed.theme = "obsidian".to_string();
                dirty = true;
            }
            if !raw.contains("\"pill_scale\"") {
                parsed.pill_scale = 1.0;
                dirty = true;
            }
            if !raw.contains("\"toggle_island_hotkey\"") {
                parsed.toggle_island_hotkey = "Ctrl+Shift+I".to_string();
                dirty = true;
            }
            if !raw.contains("\"command_hotkey\"") {
                parsed.command_hotkey = "Alt+Space".to_string();
                dirty = true;
            }
            parsed.autostart = autostart::is_autostart_enabled();
            if dirty {
                let _ = save_config(&parsed);
            }
            parsed
        }
        Err(_) => {
            let mut default_cfg = AppConfig::default();
            default_cfg.autostart = autostart::is_autostart_enabled();
            let _ = save_config(&default_cfg);
            default_cfg
        }
    }
}

/// Сохраняет конфиг на диск, создавая родительские директории при необходимости
pub fn save_config(cfg: &AppConfig) -> Result<(), String> {
    let path = config_path();
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Failed to create config dir: {e}"))?;
    }
    let json = serde_json::to_string_pretty(cfg)
        .map_err(|e| format!("Failed to serialize config: {e}"))?;
    // Атомарная запись через временный файл защищает конфиг от обрыва питания
    let tmp_path = path.with_extension("json.tmp");
    if fs::write(&tmp_path, &json).is_ok() {
        if fs::rename(&tmp_path, &path).is_ok() {
            return Ok(());
        }
        let _ = fs::remove_file(&tmp_path);
    }
    fs::write(&path, json).map_err(|e| format!("Failed to write config: {e}"))?;
    Ok(())
}

/// Tauri-команда для получения текущей конфигурации на фронтенде
#[tauri::command]
pub fn get_config(state: State<'_, Mutex<AppConfig>>) -> AppConfig {
    let mut cfg = state
        .lock()
        .map(|guard| guard.clone())
        .unwrap_or_default();
    cfg.autostart = autostart::is_autostart_enabled();
    cfg
}

/// Tauri-команда для обновления настроек виджетов пилюли и сохранения в config.json
#[tauri::command]
pub fn update_pill_config(
    app: AppHandle,
    state: State<'_, Mutex<AppConfig>>,
    mut pill: PillWidgetsConfig,
) -> Result<AppConfig, String> {
    pill.metrics_interval_ms = pill.metrics_interval_ms.clamp(1000, 5000);

    let updated = {
        let mut guard = state
            .lock()
            .map_err(|_| "Failed to lock config state".to_string())?;
        guard.pill = pill;
        let cloned = guard.clone();
        save_config(&cloned)?;
        cloned
    };
    let _ = app.emit("island:config-updated", &updated);
    Ok(updated)
}

/// Tauri-команда для сохранения настроек города/погоды и немедленного обновления прогноза
#[tauri::command]
pub fn update_weather_config(
    app: AppHandle,
    state: State<'_, Mutex<AppConfig>>,
    mut weather: WeatherConfig,
) -> Result<AppConfig, String> {
    weather.refresh_interval_min = weather.refresh_interval_min.clamp(10, 60);

    let updated = {
        let mut guard = state
            .lock()
            .map_err(|_| "Failed to lock config state".to_string())?;
        guard.weather = weather;
        let cloned = guard.clone();
        save_config(&cloned)?;
        cloned
    };

    crate::modules::weather::trigger_weather_refresh(&app);
    let _ = app.emit("island:config-updated", &updated);
    Ok(updated)
}

/// Tauri-команда для сохранения настроек буфера обмена и применения лимита
#[tauri::command]
pub fn update_clipboard_config(
    app: AppHandle,
    state: State<'_, Mutex<AppConfig>>,
    mut clipboard: ClipboardConfig,
) -> Result<AppConfig, String> {
    clipboard.max_items = clipboard.max_items.clamp(10, 500);
    let max_items = clipboard.max_items;

    let updated = {
        let mut guard = state
            .lock()
            .map_err(|_| "Failed to lock config state".to_string())?;
        guard.clipboard = clipboard;
        let cloned = guard.clone();
        save_config(&cloned)?;
        cloned
    };

    crate::modules::clipboard::apply_history_limit(&app, max_items);
    let _ = app.emit("island:config-updated", &updated);
    Ok(updated)
}

/// Tauri-команда для обновления глобального хоткея скриншота области
#[tauri::command]
pub fn update_screenshot_config(
    app: AppHandle,
    state: State<'_, Mutex<AppConfig>>,
    mut screenshot: ScreenshotConfig,
) -> Result<AppConfig, String> {
    let trimmed = screenshot.region_hotkey.trim().to_string();
    if trimmed.is_empty() {
        screenshot.region_hotkey = "Ctrl+Shift+S".to_string();
    } else {
        screenshot.region_hotkey = trimmed;
    }

    if !crate::modules::screenshot::hotkey::is_valid_hotkey(&screenshot.region_hotkey) {
        return Err("Некорректное сочетание клавиш (нужен модификатор + клавиша)".to_string());
    }

    let hotkey = screenshot.region_hotkey.clone();
    let updated = {
        let mut guard = state
            .lock()
            .map_err(|_| "Failed to lock config state".to_string())?;
        guard.screenshot = screenshot;
        let cloned = guard.clone();
        save_config(&cloned)?;
        cloned
    };

    crate::modules::screenshot::hotkey::reload_hotkey(&app, &hotkey);
    let _ = app.emit("island:config-updated", &updated);
    Ok(updated)
}

/// Tauri-команда для сохранения настроек вкладки «Чат» (провайдеры и выбранная подвкладка)
#[tauri::command]
pub fn update_chat_config(
    app: AppHandle,
    state: State<'_, Mutex<AppConfig>>,
    mut chat: ChatConfig,
) -> Result<AppConfig, String> {
    if chat.providers.is_empty() {
        chat.providers = default_chat_providers();
    }
    if !chat.providers.iter().any(|p| p.id == chat.active_provider_id) {
        chat.active_provider_id = chat.providers[0].id.clone();
    }

    let updated = {
        let mut guard = state
            .lock()
            .map_err(|_| "Failed to lock config state".to_string())?;
        guard.chat = chat;
        let cloned = guard.clone();
        save_config(&cloned)?;
        cloned
    };
    let _ = app.emit("island:config-updated", &updated);
    Ok(updated)
}

/// Входные параметры обновления общих настроек, оформления и хоткеев из окна настроек
#[derive(Debug, Clone, Deserialize)]
pub struct GeneralSettingsUpdate {
    pub theme: Option<String>,
    pub accent_color: Option<String>,
    pub expand_delay_ms: Option<u64>,
    pub collapse_delay_ms: Option<u64>,
    pub animation_speed: Option<f64>,
    pub pill_scale: Option<f64>,
    pub music_pulse: Option<bool>,
    pub seasonal_mode: Option<String>,
    pub pill_skin: Option<String>,
    pub pill_skin_color: Option<String>,
    pub preferred_monitor: Option<String>,
    pub toggle_island_hotkey: Option<String>,
    pub command_hotkey: Option<String>,
    pub layout_fix_hotkey: Option<String>,
    pub voice_hotkey: Option<String>,
    pub region_hotkey: Option<String>,
    pub autostart: Option<bool>,
}

/// Tauri-команда: обновить общие параметры оформления, анимаций, хоткеев и автозапуска
#[tauri::command]
pub fn update_general_settings(
    app: AppHandle,
    state: State<'_, Mutex<AppConfig>>,
    update: GeneralSettingsUpdate,
) -> Result<AppConfig, String> {
    if let Some(ref hk) = update.toggle_island_hotkey {
        if !crate::modules::screenshot::hotkey::is_valid_hotkey(hk) {
            return Err("Некорректный хоткей показа/скрытия острова (нужен модификатор + клавиша)".to_string());
        }
    }
    if let Some(ref hk) = update.command_hotkey {
        if !crate::modules::screenshot::hotkey::is_valid_hotkey(hk) {
            return Err("Некорректный хоткей командной строки (нужен модификатор + клавиша)".to_string());
        }
    }
    if let Some(ref hk) = update.region_hotkey {
        if !crate::modules::screenshot::hotkey::is_valid_hotkey(hk) {
            return Err("Некорректный хоткей скриншота области (нужен модификатор + клавиша)".to_string());
        }
    }
    if let Some(ref hk) = update.layout_fix_hotkey {
        if !crate::modules::screenshot::hotkey::is_valid_hotkey(hk) {
            return Err("Некорректный хоткей исправления раскладки".to_string());
        }
    }
    if let Some(ref hk) = update.voice_hotkey {
        if !crate::modules::screenshot::hotkey::is_valid_hotkey(hk) {
            return Err("Некорректный хоткей голосового ввода".to_string());
        }
    }

    let mut autostart_state = None;
    if let Some(enable) = update.autostart {
        let actual = autostart::set_autostart_registry(enable)?;
        autostart_state = Some(actual);
    }

    let (updated, reload_hotkeys, monitor_changed, skin_changed) = {
        let mut guard = state
            .lock()
            .map_err(|_| "Failed to lock config state".to_string())?;
        let mut hk_changed = false;
        let mut mon_changed = false;
        let mut sk_changed = false;

        if let Some(theme) = update.theme {
            if matches!(theme.as_str(), "obsidian" | "midnight" | "graphite" | "oled") {
                guard.theme = theme;
            }
        }
        if let Some(accent) = update.accent_color {
            let trimmed = accent.trim().to_string();
            if trimmed.starts_with('#') && (trimmed.len() == 7 || trimmed.len() == 4) {
                guard.accent_color = trimmed;
            }
        }
        if let Some(ms) = update.expand_delay_ms {
            guard.expand_delay_ms = ms.clamp(40, 500);
        }
        if let Some(ms) = update.collapse_delay_ms {
            guard.collapse_delay_ms = ms.clamp(150, 1200);
        }
        if let Some(speed) = update.animation_speed {
            guard.animation_speed = speed.clamp(0.5, 2.0);
        }
        if let Some(scale) = update.pill_scale {
            guard.pill_scale = scale.clamp(0.85, 1.15);
        }
        if let Some(pulse) = update.music_pulse {
            guard.music_pulse = pulse;
        }
        if let Some(mode) = update.seasonal_mode {
            if matches!(mode.as_str(), "auto" | "winter" | "off") {
                guard.seasonal_mode = mode;
            }
        }
        if let Some(skin) = update.pill_skin {
            if matches!(
                skin.as_str(),
                "none"
                    | "cat"
                    | "eyes"
                    | "spark"
                    | "pixel"
                    | "snowman"
                    | "stickman"
                    | "pendulum"
                    | "lava"
                    | "pulse"
                    | "ghost"
                    | "bot"
                    | "fox"
                    | "axolotl"
            ) {
                guard.pill_skin = skin;
                sk_changed = true;
            }
        }
        if let Some(skin_color) = update.pill_skin_color {
            let trimmed = skin_color.trim().to_string();
            if trimmed.is_empty() {
                guard.pill_skin_color = String::new();
            } else if trimmed.starts_with('#')
                && trimmed.len() == 7
                && trimmed[1..].chars().all(|c| c.is_ascii_hexdigit())
            {
                guard.pill_skin_color = trimmed.to_ascii_lowercase();
            }
        }
        if let Some(mon) = update.preferred_monitor {
            let trimmed = mon.trim().to_string();
            if guard.preferred_monitor != trimmed {
                guard.preferred_monitor = trimmed;
                mon_changed = true;
            }
        }
        if let Some(hk) = update.toggle_island_hotkey {
            guard.toggle_island_hotkey = hk.trim().to_string();
            hk_changed = true;
        }
        if let Some(hk) = update.command_hotkey {
            guard.command_hotkey = hk.trim().to_string();
            hk_changed = true;
        }
        if let Some(hk) = update.region_hotkey {
            guard.screenshot.region_hotkey = hk.trim().to_string();
            hk_changed = true;
        }
        if let Some(hk) = update.layout_fix_hotkey {
            guard.layout_fix_hotkey = hk.trim().to_string();
            hk_changed = true;
        }
        if let Some(hk) = update.voice_hotkey {
            guard.voice_hotkey = hk.trim().to_string();
            hk_changed = true;
        }
        if let Some(actual) = autostart_state {
            guard.autostart = actual;
        }

        let cloned = guard.clone();
        save_config(&cloned)?;
        (cloned, hk_changed, mon_changed, sk_changed)
    };

    if skin_changed {
        crate::core::hit_test::set_gaze_enabled_for_app(&app, updated.pill_skin != "none");
    }

    if monitor_changed {
        if let Some(island_win) = app.get_webview_window("island") {
            let _ = crate::core::window::center_window_top_for_app(&app, &island_win);
            let _ = island_win.emit("island:display-changed", ());
        }
    }

    if reload_hotkeys {
        crate::modules::screenshot::hotkey::reload_all_hotkeys(
            &app,
            &updated.screenshot.region_hotkey,
            &updated.toggle_island_hotkey,
            &updated.command_hotkey,
            &updated.layout_fix_hotkey,
            &updated.voice_hotkey,
        );
    }

    let _ = app.emit("island:config-updated", &updated);
    Ok(updated)
}
