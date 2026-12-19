pub mod autostart;

use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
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
    /// Показывать выбранный курс валюты или крипты в свёрнутой пилюле (этап 4 конструктора)
    #[serde(default)]
    pub show_currency: bool,
    /// Выбранная пара для пилюли (`USD/RUB`, `EUR/RUB`, `BTC/USD`, `ETH/USD`, `TON/USD`)
    #[serde(default = "default_currency_pair")]
    pub currency_pair: String,
}

fn default_currency_pair() -> String {
    "USD/RUB".to_string()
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
            show_currency: false,
            currency_pair: default_currency_pair(),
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

fn default_gemini_model() -> String {
    "gemini-4-hydrogen".to_string()
}

/// Настройки вкладки «Чат» (список веб-провайдеров, активная подвкладка и ключ Gemini API)
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(default)]
pub struct ChatConfig {
    pub providers: Vec<ChatProviderConfig>,
    pub active_provider_id: String,
    /// Ключ Gemini API (ai.google.com / aistudio.google.com)
    #[serde(default)]
    pub gemini_api_key: String,
    /// Выбранная модель Gemini API (например gemini-2.5-flash)
    #[serde(default = "default_gemini_model")]
    pub gemini_model: String,
}

impl Default for ChatConfig {
    fn default() -> Self {
        Self {
            providers: default_chat_providers(),
            active_provider_id: "chatgpt".to_string(),
            gemini_api_key: String::new(),
            gemini_model: default_gemini_model(),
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

fn default_pos_anchor() -> String {
    "center".to_string()
}

fn default_expand_mode() -> String {
    "hover".to_string()
}

fn default_visibility_mode() -> String {
    "always".to_string()
}

pub fn default_calendar_url() -> String {
    "https://calendar.google.com/calendar/u/0/r".to_string()
}

static APP_DATA_INFO: OnceLock<(PathBuf, bool)> = OnceLock::new();

fn resolve_app_data_info() -> (PathBuf, bool) {
    let has_cli_portable = std::env::args().any(|a| a.eq_ignore_ascii_case("--portable"));
    if let Ok(exe_path) = std::env::current_exe() {
        if let Some(exe_dir) = exe_path.parent() {
            let has_marker = exe_dir.join("portable").exists()
                || exe_dir.join("portable.txt").exists()
                || exe_dir.join("data").is_dir();
            let has_direct_cfg = exe_dir.join("config.json").is_file();

            if has_cli_portable || has_marker || has_direct_cfg {
                let candidate = if has_direct_cfg && !has_marker && !has_cli_portable {
                    exe_dir.to_path_buf()
                } else {
                    exe_dir.join("data")
                };
                if fs::create_dir_all(&candidate).is_ok() {
                    let probe = candidate.join(".write_probe");
                    if fs::write(&probe, b"").is_ok() {
                        let _ = fs::remove_file(&probe);
                        return (candidate, true);
                    }
                }
            }
        }
    }
    let base = dirs::config_dir().unwrap_or_else(|| PathBuf::from("."));
    (base.join("win-island"), false)
}

/// Активный каталог данных приложения (%APPDATA%\win-island или <exe_dir>\data в portable-режиме)
pub fn app_data_dir() -> PathBuf {
    APP_DATA_INFO.get_or_init(resolve_app_data_info).0.clone()
}

/// true, если приложение работает в portable-режиме (данные хранятся рядом с exe)
pub fn is_portable_mode() -> bool {
    APP_DATA_INFO.get_or_init(resolve_app_data_info).1
}

#[derive(Debug, Clone, Serialize)]
pub struct StorageInfo {
    pub path: String,
    pub portable: bool,
}

#[tauri::command]
pub fn get_storage_info() -> StorageInfo {
    let dir = app_data_dir();
    StorageInfo {
        path: dir.to_string_lossy().to_string(),
        portable: is_portable_mode(),
    }
}

#[tauri::command]
pub fn open_data_dir() -> Result<(), String> {
    let dir = app_data_dir();
    let _ = fs::create_dir_all(&dir);
    #[cfg(windows)]
    {
        std::process::Command::new("explorer.exe")
            .arg(&dir)
            .spawn()
            .map_err(|e| format!("Failed to open data folder: {e}"))?;
    }
    Ok(())
}

/// Настройки положения острова на экране (привязка, точные отступы и плавающий режим)
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(default)]
pub struct IslandPositionConfig {
    /// Горизонтальная привязка: "left" | "center" | "right"
    #[serde(default = "default_pos_anchor")]
    pub anchor: String,
    /// Горизонтальный сдвиг в логических пикселях (-800..=800)
    pub offset_x: i32,
    /// Отступ сверху от кромки монитора в логических пикселях (0..=300)
    pub offset_y: i32,
    /// Плавающий режим: свободное перетаскивание пилюли мышкой по всему экрану
    #[serde(default)]
    pub floating: bool,
    /// Сохранённая физическая X-координата левого края пилюли в плавающем режиме
    #[serde(default)]
    pub float_x: Option<i32>,
    /// Сохранённая физическая Y-координата верхнего края пилюли в плавающем режиме
    #[serde(default)]
    pub float_y: Option<i32>,
    /// Автоматическое раскрытие панели вверх, если пилюля в нижней части экрана
    #[serde(default)]
    pub expand_up: bool,
}

impl Default for IslandPositionConfig {
    fn default() -> Self {
        Self {
            anchor: default_pos_anchor(),
            offset_x: 0,
            offset_y: 0,
            floating: false,
            float_x: None,
            float_y: None,
            expand_up: false,
        }
    }
}

fn default_widget_span() -> String {
    "full".to_string()
}

/// Экземпляр виджета на «Главной» или пользовательской вкладке
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct TabWidgetInstance {
    pub id: String,
    pub kind: String,
    /// Ширина блока в 2-колоночной сетке: "half" | "full"
    #[serde(default = "default_widget_span")]
    pub span: String,
    /// Высота блока в строках сетки (1..=4, 0 = авто по типу виджета)
    #[serde(default)]
    pub rows: u8,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub settings: serde_json::Value,
}

impl Default for TabWidgetInstance {
    fn default() -> Self {
        Self {
            id: String::new(),
            kind: "weather_mini".to_string(),
            span: default_widget_span(),
            rows: 0,
            title: String::new(),
            settings: serde_json::json!({}),
        }
    }
}

fn default_custom_tab_icon() -> String {
    "sparkles".to_string()
}

/// Пользовательская вкладка со своим именем, иконкой и списком виджетов
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct CustomTabConfig {
    pub id: String,
    pub label: String,
    #[serde(default = "default_custom_tab_icon")]
    pub icon: String,
    pub widgets: Vec<TabWidgetInstance>,
}

impl Default for CustomTabConfig {
    fn default() -> Self {
        Self {
            id: String::new(),
            label: crate::i18n::pick("Моя вкладка", "My tab").to_string(),
            icon: default_custom_tab_icon(),
            widgets: Vec::new(),
        }
    }
}

pub fn default_builtin_tab_order() -> Vec<String> {
    vec![
        "home".to_string(),
        "weather".to_string(),
        "chat".to_string(),
        "clipboard".to_string(),
        "text".to_string(),
        "shelf".to_string(),
        "notes".to_string(),
        "calendar".to_string(),
        "control".to_string(),
        "phone".to_string(),
    ]
}

pub fn default_home_widgets() -> Vec<TabWidgetInstance> {
    vec![
        TabWidgetInstance {
            id: "home-player".to_string(),
            kind: "player_full".to_string(),
            span: "half".to_string(),
            rows: 3,
            title: String::new(),
            settings: serde_json::json!({}),
        },
        TabWidgetInstance {
            id: "home-tiles".to_string(),
            kind: "action_tiles".to_string(),
            span: "half".to_string(),
            rows: 3,
            title: String::new(),
            settings: serde_json::json!({}),
        },
        TabWidgetInstance {
            id: "home-dock".to_string(),
            kind: "shortcuts_dock".to_string(),
            span: "full".to_string(),
            rows: 1,
            title: String::new(),
            settings: serde_json::json!({}),
        },
    ]
}

/// Настройки видимости, порядка вкладок, «Главной» и пользовательских вкладок (Конструктор Вкладок)
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct TabsConfig {
    #[serde(default = "default_builtin_tab_order")]
    pub order: Vec<String>,
    #[serde(default)]
    pub hidden_tabs: Vec<String>,
    #[serde(default = "default_home_widgets")]
    pub home_widgets: Vec<TabWidgetInstance>,
    #[serde(default)]
    pub custom_tabs: Vec<CustomTabConfig>,
}

impl Default for TabsConfig {
    fn default() -> Self {
        Self {
            order: default_builtin_tab_order(),
            hidden_tabs: Vec::new(),
            home_widgets: default_home_widgets(),
            custom_tabs: Vec::new(),
        }
    }
}

/// Основная конфигурация приложения, сохраняемая в %APPDATA%\win-island\config.json
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct AppConfig {
    /// Язык интерфейса: "ru" | "en"
    #[serde(default = "crate::i18n::default_app_language")]
    pub language: String,
    /// Режим раскрытия острова: "hover" (по наведению) | "click" (по клику ЛКМ)
    #[serde(default = "default_expand_mode")]
    pub expand_mode: String,
    /// Режим видимости острова: "always" | "hide_maximized" | "desktop_only"
    #[serde(default = "default_visibility_mode")]
    pub visibility_mode: String,
    /// URL встроенной вкладки «Календарь» (по умолчанию Google Calendar)
    #[serde(default = "default_calendar_url")]
    pub calendar_url: String,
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
    /// Положение островка на экране (привязка и сдвиги X/Y)
    #[serde(default)]
    pub island_position: IslandPositionConfig,
    /// Конфигурация Конструктора Вкладок (видимость, порядок, Главная, свои вкладки)
    #[serde(default)]
    pub tabs: TabsConfig,
}

impl Default for AppConfig {
    fn default() -> Self {
        Self {
            language: crate::i18n::default_app_language(),
            expand_mode: default_expand_mode(),
            visibility_mode: default_visibility_mode(),
            calendar_url: default_calendar_url(),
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
            island_position: IslandPositionConfig::default(),
            tabs: TabsConfig::default(),
        }
    }
}

/// Базовые ярлыки при первом запуске (добавляются только если файлы реально существуют)
fn default_shortcuts() -> Vec<AppShortcut> {
    let en = crate::i18n::is_en_code(&crate::i18n::default_app_language());
    let candidates = [
        ("explorer", if en { "Explorer" } else { "Проводник" }, r"C:\Windows\explorer.exe"),
        ("notepad", if en { "Notepad" } else { "Блокнот" }, r"C:\Windows\System32\notepad.exe"),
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

/// Возвращает путь к файлу конфигурации (portable data\config.json или %APPDATA%\win-island\config.json)
pub fn config_path() -> PathBuf {
    app_data_dir().join("config.json")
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
            // Миграция устаревших дефолтов Gemini 2.0/2.5 на актуальное семейство Gemini 4
            match parsed.chat.gemini_model.as_str() {
                "" | "gemini-2.5-flash" => {
                    parsed.chat.gemini_model = "gemini-4-hydrogen".to_string();
                    dirty = true;
                }
                "gemini-2.5-pro" => {
                    parsed.chat.gemini_model = "gemini-4-carbon".to_string();
                    dirty = true;
                }
                "gemini-2.0-flash" => {
                    parsed.chat.gemini_model = "gemini-3.5-flash".to_string();
                    dirty = true;
                }
                _ => {}
            }
            if !raw.contains("\"tabs\"") {
                dirty = true;
            }
            if !raw.contains("\"island_position\"") {
                dirty = true;
            }
            if !raw.contains("\"expand_mode\"") {
                dirty = true;
            }
            if parsed.expand_mode != "click" {
                parsed.expand_mode = "hover".to_string();
            }
            if !raw.contains("\"visibility_mode\"") {
                dirty = true;
            }
            if !matches!(
                parsed.visibility_mode.as_str(),
                "always" | "hide_maximized" | "desktop_only"
            ) {
                parsed.visibility_mode = default_visibility_mode();
                dirty = true;
            }
            if !raw.contains("\"calendar_url\"") || parsed.calendar_url.trim().is_empty() {
                parsed.calendar_url = default_calendar_url();
                dirty = true;
            }
            if !parsed.tabs.order.iter().any(|id| id == "calendar") {
                parsed.tabs = normalize_tabs_config(parsed.tabs);
                dirty = true;
            }
            if !parsed.island_position.floating {
                parsed.island_position.float_x = None;
                parsed.island_position.float_y = None;
                parsed.island_position.expand_up = false;
            }
            parsed.autostart = autostart::is_autostart_enabled();
            parsed.language = crate::i18n::normalize_language(&parsed.language);
            crate::i18n::set_runtime_language(&parsed.language);
            if dirty {
                let _ = save_config(&parsed);
            }
            parsed
        }
        Err(_) => {
            let mut default_cfg = AppConfig::default();
            default_cfg.autostart = autostart::is_autostart_enabled();
            crate::i18n::set_runtime_language(&default_cfg.language);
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
        return Err(crate::i18n::tr_app(
            &app,
            "Некорректное сочетание клавиш (нужен модификатор + клавиша)",
            "Invalid hotkey (modifier + key required)",
        )
        .to_string());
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
    if chat.active_provider_id != "gemini-api"
        && !chat.providers.iter().any(|p| p.id == chat.active_provider_id)
    {
        chat.active_provider_id = chat.providers[0].id.clone();
    }
    chat.gemini_api_key = chat.gemini_api_key.trim().to_string();
    let trimmed_model = chat.gemini_model.trim().to_string();
    chat.gemini_model = if trimmed_model.is_empty() {
        default_gemini_model()
    } else {
        trimmed_model
    };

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

/// Нормализует и сохраняет настройки Конструктора Вкладок
fn normalize_tabs_config(mut tabs: TabsConfig) -> TabsConfig {
    let builtins = default_builtin_tab_order();
    let custom_ids: Vec<String> = tabs
        .custom_tabs
        .iter()
        .map(|c| c.id.clone())
        .filter(|id| !id.is_empty())
        .collect();

    let mut clean_order: Vec<String> = Vec::new();
    for id in tabs.order {
        let valid_builtin = builtins.iter().any(|b| b == &id);
        let valid_custom = custom_ids.iter().any(|c| c == &id);
        if (valid_builtin || valid_custom) && !clean_order.contains(&id) {
            clean_order.push(id);
        }
    }
    for b in builtins {
        if !clean_order.contains(&b) {
            clean_order.push(b);
        }
    }
    for c in custom_ids {
        if !clean_order.contains(&c) {
            clean_order.push(c);
        }
    }

    tabs.hidden_tabs
        .retain(|h| clean_order.iter().any(|id| id == h));
    // Защита: хотя бы одна вкладка должна оставаться видимой
    let has_visible = clean_order
        .iter()
        .any(|id| !tabs.hidden_tabs.iter().any(|h| h == id));
    if !has_visible {
        if let Some(first) = clean_order.first() {
            tabs.hidden_tabs.retain(|h| h != first);
        }
    }

    for w in &mut tabs.home_widgets {
        if w.rows > 4 {
            w.rows = 4;
        }
    }
    for ct in &mut tabs.custom_tabs {
        if ct.label.trim().is_empty() {
            ct.label = crate::i18n::pick("Новая вкладка", "New tab").to_string();
        } else {
            ct.label = ct.label.trim().chars().take(24).collect();
        }
        if ct.icon.trim().is_empty() {
            ct.icon = default_custom_tab_icon();
        }
        for w in &mut ct.widgets {
            if w.rows > 4 {
                w.rows = 4;
            }
        }
    }

    tabs.order = clean_order;
    tabs
}

/// Tauri-команда: сохранить настройки Конструктора Вкладок
#[tauri::command]
pub fn update_tabs_config(
    app: AppHandle,
    state: State<'_, Mutex<AppConfig>>,
    tabs: TabsConfig,
) -> Result<AppConfig, String> {
    let clean = normalize_tabs_config(tabs);
    let updated = {
        let mut guard = state
            .lock()
            .map_err(|_| "Failed to lock config state".to_string())?;
        guard.tabs = clean;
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
    pub language: Option<String>,
    pub expand_mode: Option<String>,
    pub visibility_mode: Option<String>,
    pub calendar_url: Option<String>,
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
    pub island_position: Option<IslandPositionConfig>,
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
    let err_lang = update
        .language
        .as_deref()
        .map(crate::i18n::normalize_language)
        .unwrap_or_else(|| {
            state
                .lock()
                .map(|g| g.language.clone())
                .unwrap_or_else(|_| crate::i18n::default_app_language())
        });

    if let Some(ref hk) = update.toggle_island_hotkey {
        if !crate::modules::screenshot::hotkey::is_valid_hotkey(hk) {
            return Err(crate::i18n::tr(
                &err_lang,
                "Некорректный хоткей показа/скрытия острова (нужен модификатор + клавиша)",
                "Invalid show/hide island hotkey (modifier + key required)",
            )
            .to_string());
        }
    }
    if let Some(ref hk) = update.command_hotkey {
        if !crate::modules::screenshot::hotkey::is_valid_hotkey(hk) {
            return Err(crate::i18n::tr(
                &err_lang,
                "Некорректный хоткей командной строки (нужен модификатор + клавиша)",
                "Invalid command palette hotkey (modifier + key required)",
            )
            .to_string());
        }
    }
    if let Some(ref hk) = update.region_hotkey {
        if !crate::modules::screenshot::hotkey::is_valid_hotkey(hk) {
            return Err(crate::i18n::tr(
                &err_lang,
                "Некорректный хоткей скриншота области (нужен модификатор + клавиша)",
                "Invalid region screenshot hotkey (modifier + key required)",
            )
            .to_string());
        }
    }
    if let Some(ref hk) = update.layout_fix_hotkey {
        if !crate::modules::screenshot::hotkey::is_valid_hotkey(hk) {
            return Err(crate::i18n::tr(
                &err_lang,
                "Некорректный хоткей исправления раскладки",
                "Invalid layout fix hotkey",
            )
            .to_string());
        }
    }
    if let Some(ref hk) = update.voice_hotkey {
        if !crate::modules::screenshot::hotkey::is_valid_hotkey(hk) {
            return Err(crate::i18n::tr(
                &err_lang,
                "Некорректный хоткей голосового ввода",
                "Invalid voice typing hotkey",
            )
            .to_string());
        }
    }

    let mut autostart_state = None;
    if let Some(enable) = update.autostart {
        let actual = autostart::set_autostart_registry(enable)?;
        autostart_state = Some(actual);
    }

    let (updated, reload_hotkeys, monitor_changed, skin_changed, lang_changed, vis_changed) = {
        let mut guard = state
            .lock()
            .map_err(|_| "Failed to lock config state".to_string())?;
        let mut hk_changed = false;
        let mut mon_changed = false;
        let mut sk_changed = false;
        let mut lng_changed = false;
        let mut v_changed = false;

        if let Some(lang) = update.language {
            let clean = crate::i18n::normalize_language(&lang);
            if guard.language != clean {
                guard.language = clean;
                lng_changed = true;
            }
        }
        if let Some(mode) = update.expand_mode {
            guard.expand_mode = if mode.eq_ignore_ascii_case("click") {
                "click".to_string()
            } else {
                "hover".to_string()
            };
        }
        if let Some(vis) = update.visibility_mode {
            let clean = match vis.trim() {
                "hide_maximized" => "hide_maximized".to_string(),
                "desktop_only" => "desktop_only".to_string(),
                _ => default_visibility_mode(),
            };
            if guard.visibility_mode != clean {
                guard.visibility_mode = clean;
                v_changed = true;
            }
        }
        if let Some(cal_url) = update.calendar_url {
            let trimmed = cal_url.trim().to_string();
            if trimmed.is_empty() {
                guard.calendar_url = default_calendar_url();
            } else if trimmed.starts_with("https://") || trimmed.starts_with("http://") {
                guard.calendar_url = trimmed;
            }
        }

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
        if let Some(pos) = update.island_position {
            let clean_anchor = match pos.anchor.as_str() {
                "left" | "center" | "right" => pos.anchor,
                _ => default_pos_anchor(),
            };
            let clean_pos = if pos.floating {
                IslandPositionConfig {
                    anchor: clean_anchor,
                    offset_x: pos.offset_x.clamp(-800, 800),
                    offset_y: pos.offset_y.clamp(0, 300),
                    floating: true,
                    float_x: pos.float_x,
                    float_y: pos.float_y,
                    expand_up: if pos.float_x.is_some() && pos.float_y.is_some() {
                        pos.expand_up
                    } else {
                        false
                    },
                }
            } else {
                IslandPositionConfig {
                    anchor: clean_anchor,
                    offset_x: pos.offset_x.clamp(-800, 800),
                    offset_y: pos.offset_y.clamp(0, 300),
                    floating: false,
                    float_x: None,
                    float_y: None,
                    expand_up: false,
                }
            };
            if guard.island_position != clean_pos {
                guard.island_position = clean_pos;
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
        (cloned, hk_changed, mon_changed, sk_changed, lng_changed, v_changed)
    };

    if vis_changed {
        crate::core::hit_test::set_visibility_mode_for_app(&app, &updated.visibility_mode);
    }

    if lang_changed {
        crate::i18n::set_runtime_language(&updated.language);
        crate::core::tray::refresh_tray_language(&app);
        crate::modules::weather::trigger_weather_refresh(&app);
    }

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
