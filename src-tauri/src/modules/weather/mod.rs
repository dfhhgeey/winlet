use crate::settings::{config_path, AppConfig, WeatherConfig};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use std::sync::{mpsc, Arc, Mutex};
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager, State};

/// Почасовой элемент прогноза
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct HourlyForecastItem {
    pub time_iso: String,
    pub hour_label: String,
    pub temp_c: i32,
    pub weather_code: u16,
    pub is_day: bool,
    pub precip_prob: u8,
    pub precip_mm: f32,
}

/// Дневной элемент прогноза на неделю
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct DailyForecastItem {
    pub date_iso: String,
    pub day_label: String,
    pub weather_code: u16,
    pub temp_min: i32,
    pub temp_max: i32,
    pub precip_prob: u8,
    pub precip_mm: f32,
}

/// Полный снимок погоды для пилюли и вкладки «Погода»
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct WeatherPayload {
    pub city: String,
    pub latitude: f64,
    pub longitude: f64,
    pub temp_c: i32,
    pub feels_like_c: i32,
    pub weather_code: u16,
    pub condition: String,
    pub theme: String,
    pub is_day: bool,
    pub wind_speed_ms: f32,
    pub wind_dir_deg: u16,
    pub wind_dir_label: String,
    pub humidity: u8,
    pub pressure_mmhg: u16,
    pub pressure_hpa: u16,
    pub sunrise: String,
    pub sunset: String,
    pub precip_mm: f32,
    pub daily_precip_mm: f32,
    pub precip_prob: u8,
    pub uv_index: f32,
    pub uv_label: String,
    pub today_min: i32,
    pub today_max: i32,
    pub rain_alert: Option<String>,
    pub hourly: Vec<HourlyForecastItem>,
    pub daily: Vec<DailyForecastItem>,
    pub updated_at_ms: u64,
    pub stale: bool,
}

/// Результат геокодинга города Open-Meteo
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CitySearchResult {
    pub name: String,
    pub admin1: String,
    pub country: String,
    pub latitude: f64,
    pub longitude: f64,
}

/// Состояние погоды и канал пробуждения фонового обновлятеля
pub struct WeatherState {
    pub latest: Arc<Mutex<Option<WeatherPayload>>>,
    pub refresh_tx: Mutex<Option<mpsc::Sender<()>>>,
}

impl Default for WeatherState {
    fn default() -> Self {
        Self {
            latest: Arc::new(Mutex::new(load_weather_cache())),
            refresh_tx: Mutex::new(None),
        }
    }
}

fn cache_path() -> PathBuf {
    let base = config_path()
        .parent()
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("."));
    base.join("weather_cache.json")
}

fn load_weather_cache() -> Option<WeatherPayload> {
    let raw = fs::read_to_string(cache_path()).ok()?;
    serde_json::from_str::<WeatherPayload>(&raw).ok()
}

fn save_weather_cache(payload: &WeatherPayload) {
    let path = cache_path();
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    if let Ok(json) = serde_json::to_string(payload) {
        let _ = fs::write(path, json);
    }
}

#[tauri::command]
pub fn get_weather(state: State<'_, WeatherState>) -> Option<WeatherPayload> {
    state.latest.lock().ok().and_then(|g| g.clone())
}

#[tauri::command]
pub fn refresh_weather(app: AppHandle) {
    trigger_weather_refresh(&app);
}

pub fn trigger_weather_refresh(app: &AppHandle) {
    let state = app.state::<WeatherState>();
    if let Ok(guard) = state.refresh_tx.lock() {
        if let Some(tx) = guard.as_ref() {
            let _ = tx.send(());
        }
    };
}

#[tauri::command]
pub async fn search_weather_cities(
    app: AppHandle,
    query: String,
) -> Result<Vec<CitySearchResult>, String> {
    let en = crate::i18n::app_is_en(&app);
    let trimmed = query.trim();
    if trimmed.chars().count() < 2 {
        return Ok(Vec::new());
    }

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(5))
        .user_agent("WinIsland/0.1.0")
        .build()
        .map_err(|e| format!("HTTP client error: {e}"))?;

    #[derive(Deserialize)]
    struct GeoResponse {
        results: Option<Vec<GeoItem>>,
    }
    #[derive(Deserialize)]
    struct GeoItem {
        name: String,
        #[serde(default)]
        admin1: String,
        #[serde(default)]
        country: String,
        latitude: f64,
        longitude: f64,
    }

    let resp = client
        .get("https://geocoding-api.open-meteo.com/v1/search")
        .query(&[
            ("name", trimmed),
            ("count", "6"),
            ("language", if en { "en" } else { "ru" }),
            ("format", "json"),
        ])
        .send()
        .await
        .map_err(|e| format!("City search failed: {e}"))?;

    if !resp.status().is_success() {
        return Ok(Vec::new());
    }

    let parsed = resp
        .json::<GeoResponse>()
        .await
        .unwrap_or(GeoResponse { results: None });

    Ok(parsed
        .results
        .unwrap_or_default()
        .into_iter()
        .map(|item| CitySearchResult {
            name: item.name,
            admin1: item.admin1,
            country: item.country,
            latitude: item.latitude,
            longitude: item.longitude,
        })
        .collect())
}

/// Запускает фоновый поток обновления погоды раз в 10-60 минут (по умолчанию 15 мин).
/// Между обновлениями поток спит на канале mpsc -> 0% CPU в простое.
pub fn start_weather_poller(app: AppHandle) {
    let (tx, rx) = mpsc::channel::<()>();
    {
        let state = app.state::<WeatherState>();
        if let Ok(mut guard) = state.refresh_tx.lock() {
            *guard = Some(tx);
        };
    }

    let latest_arc = {
        let state = app.state::<WeatherState>();
        Arc::clone(&state.latest)
    };

    thread::spawn(move || {
        let mut cached_ip_loc: Option<(String, f64, f64)> = None;

        // Проверяем, свеж ли дисковый кэш, чтобы не дёргать сеть лишний раз, но на старте
        // даём небольшую паузу 400 мс и обновляем, если данных нет или они старше 10 мин
        thread::sleep(Duration::from_millis(400));

        loop {
            let (weather_cfg, en) = {
                let cfg_state = app.state::<Mutex<AppConfig>>();
                cfg_state
                    .lock()
                    .map(|c| (c.weather.clone(), crate::i18n::is_en_code(&c.language)))
                    .unwrap_or_else(|_| (WeatherConfig::default(), crate::i18n::runtime_is_en()))
            };

            let updated = tauri::async_runtime::block_on(fetch_weather_with_fallback(
                &weather_cfg,
                &mut cached_ip_loc,
                en,
            ));

            match updated {
                Ok(payload) => {
                    save_weather_cache(&payload);
                    if let Ok(mut guard) = latest_arc.lock() {
                        *guard = Some(payload.clone());
                    }
                    let _ = app.emit("island:weather-update", &payload);
                }
                Err(_) => {
                    // Нет сети: сохраняем последние известные данные и помечаем их stale = true
                    let stale_copy = latest_arc.lock().ok().and_then(|mut guard| {
                        if let Some(ref mut existing) = *guard {
                            if !existing.stale {
                                existing.stale = true;
                                Some(existing.clone())
                            } else {
                                None
                            }
                        } else {
                            None
                        }
                    });
                    if let Some(payload) = stale_copy {
                        let _ = app.emit("island:weather-update", &payload);
                    }
                }
            }

            let wait_mins = weather_cfg.refresh_interval_min.clamp(10, 60);
            match rx.recv_timeout(Duration::from_secs(wait_mins * 60)) {
                Ok(()) => {
                    // При ручном обновлении/смене города сбрасываем кэш IP только если режим авто
                    if weather_cfg.auto_location {
                        cached_ip_loc = None;
                    }
                    // Сливаем возможные дубли сигналов
                    while rx.try_recv().is_ok() {}
                }
                Err(mpsc::RecvTimeoutError::Timeout) => {}
                Err(mpsc::RecvTimeoutError::Disconnected) => break,
            }
        }
    });
}

async fn fetch_weather_with_fallback(
    cfg: &WeatherConfig,
    cached_ip_loc: &mut Option<(String, f64, f64)>,
    en: bool,
) -> Result<WeatherPayload, String> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(6))
        .user_agent("WinIsland/0.1.0")
        .build()
        .map_err(|e| format!("HTTP client build failed: {e}"))?;

    let (city, lat, lon) = if !cfg.auto_location {
        if let (Some(lat), Some(lon)) = (cfg.manual_lat, cfg.manual_lon) {
            let name = if cfg.manual_city.trim().is_empty() {
                if en { "Selected city" } else { "Выбранный город" }.to_string()
            } else {
                cfg.manual_city.trim().to_string()
            };
            (name, lat, lon)
        } else {
            resolve_ip_location(&client, cached_ip_loc, en).await?
        }
    } else {
        resolve_ip_location(&client, cached_ip_loc, en).await?
    };

    fetch_open_meteo(&client, &city, lat, lon, en).await
}

async fn resolve_ip_location(
    client: &reqwest::Client,
    cached: &mut Option<(String, f64, f64)>,
    en: bool,
) -> Result<(String, f64, f64), String> {
    if let Some(loc) = cached {
        return Ok(loc.clone());
    }

    let fallback_city = if en { "My city" } else { "Мой город" };

    // 1. ipwho.is (HTTPS, локализованный город)
    #[derive(Deserialize)]
    struct IpWho {
        success: Option<bool>,
        city: Option<String>,
        latitude: Option<f64>,
        longitude: Option<f64>,
    }
    let ipwho_url = if en {
        "https://ipwho.is/?lang=en"
    } else {
        "https://ipwho.is/?lang=ru"
    };
    if let Ok(resp) = client.get(ipwho_url).send().await {
        if let Ok(data) = resp.json::<IpWho>().await {
            if data.success.unwrap_or(false) {
                if let (Some(lat), Some(lon)) = (data.latitude, data.longitude) {
                    let city = data
                        .city
                        .filter(|s| !s.trim().is_empty())
                        .unwrap_or_else(|| fallback_city.to_string());
                    let res = (city, lat, lon);
                    *cached = Some(res.clone());
                    return Ok(res);
                }
            }
        }
    }

    // 2. geojs.io (HTTPS fallback)
    #[derive(Deserialize)]
    struct GeoJs {
        city: Option<String>,
        latitude: Option<String>,
        longitude: Option<String>,
    }
    if let Ok(resp) = client.get("https://get.geojs.io/v1/ip/geo.json").send().await {
        if let Ok(data) = resp.json::<GeoJs>().await {
            if let (Some(lat_s), Some(lon_s)) = (data.latitude, data.longitude) {
                if let (Ok(lat), Ok(lon)) = (lat_s.parse::<f64>(), lon_s.parse::<f64>()) {
                    let city = data
                        .city
                        .filter(|s| !s.trim().is_empty())
                        .unwrap_or_else(|| fallback_city.to_string());
                    let res = (city, lat, lon);
                    *cached = Some(res.clone());
                    return Ok(res);
                }
            }
        }
    }

    // 3. ip-api.com (fallback)
    #[derive(Deserialize)]
    struct IpApi {
        status: Option<String>,
        city: Option<String>,
        lat: Option<f64>,
        lon: Option<f64>,
    }
    let ipapi_url = if en {
        "http://ip-api.com/json/?lang=en&fields=status,city,lat,lon"
    } else {
        "http://ip-api.com/json/?lang=ru&fields=status,city,lat,lon"
    };
    if let Ok(resp) = client.get(ipapi_url).send().await {
        if let Ok(data) = resp.json::<IpApi>().await {
            if data.status.as_deref() == Some("success") {
                if let (Some(lat), Some(lon)) = (data.lat, data.lon) {
                    let city = data
                        .city
                        .filter(|s| !s.trim().is_empty())
                        .unwrap_or_else(|| fallback_city.to_string());
                    let res = (city, lat, lon);
                    *cached = Some(res.clone());
                    return Ok(res);
                }
            }
        }
    }

    Err("Failed to detect location by IP".to_string())
}

#[derive(Deserialize)]
struct OpenMeteoResponse {
    current: OpenMeteoCurrent,
    #[serde(default)]
    minutely_15: Option<OpenMeteoMinutely>,
    hourly: OpenMeteoHourly,
    daily: OpenMeteoDaily,
}

#[derive(Deserialize)]
struct OpenMeteoCurrent {
    time: String,
    temperature_2m: f64,
    apparent_temperature: f64,
    relative_humidity_2m: f64,
    precipitation: f64,
    weather_code: u16,
    surface_pressure: f64,
    wind_speed_10m: f64,
    wind_direction_10m: f64,
    is_day: u8,
    #[serde(default)]
    uv_index: f64,
}

#[derive(Deserialize)]
struct OpenMeteoMinutely {
    time: Vec<String>,
    #[serde(default)]
    precipitation: Vec<f64>,
    #[serde(default)]
    weather_code: Vec<u16>,
}

#[derive(Deserialize)]
struct OpenMeteoHourly {
    time: Vec<String>,
    temperature_2m: Vec<f64>,
    #[serde(default)]
    precipitation_probability: Vec<Option<u8>>,
    #[serde(default)]
    precipitation: Vec<f64>,
    weather_code: Vec<u16>,
    #[serde(default)]
    is_day: Vec<u8>,
}

#[derive(Deserialize)]
struct OpenMeteoDaily {
    time: Vec<String>,
    weather_code: Vec<u16>,
    temperature_2m_max: Vec<f64>,
    temperature_2m_min: Vec<f64>,
    sunrise: Vec<String>,
    sunset: Vec<String>,
    #[serde(default)]
    precipitation_sum: Vec<f64>,
    #[serde(default)]
    precipitation_probability_max: Vec<Option<u8>>,
}

async fn fetch_open_meteo(
    client: &reqwest::Client,
    city: &str,
    lat: f64,
    lon: f64,
    en: bool,
) -> Result<WeatherPayload, String> {
    let lat_s = format!("{lat:.4}");
    let lon_s = format!("{lon:.4}");

    let resp = client
        .get("https://api.open-meteo.com/v1/forecast")
        .query(&[
            ("latitude", lat_s.as_str()),
            ("longitude", lon_s.as_str()),
            ("timezone", "auto"),
            ("forecast_days", "7"),
            ("wind_speed_unit", "ms"),
            (
                "current",
                "temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,surface_pressure,wind_speed_10m,wind_direction_10m,is_day,uv_index",
            ),
            ("minutely_15", "precipitation,weather_code"),
            (
                "hourly",
                "temperature_2m,precipitation_probability,precipitation,weather_code,is_day",
            ),
            (
                "daily",
                "weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_sum,precipitation_probability_max",
            ),
        ])
        .send()
        .await
        .map_err(|e| format!("Open-Meteo request failed: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("Open-Meteo HTTP {}", resp.status()));
    }

    let data = resp
        .json::<OpenMeteoResponse>()
        .await
        .map_err(|e| format!("Open-Meteo JSON error: {e}"))?;

    let is_day = data.current.is_day != 0;
    let code = data.current.weather_code;
    let (condition, theme) = describe_wmo(code, is_day, en);

    let wind_deg = data.current.wind_direction_10m.round().clamp(0.0, 360.0) as u16;
    let pressure_hpa = data.current.surface_pressure.round().max(0.0) as u16;
    let pressure_mmhg = (data.current.surface_pressure * 0.75006156).round().max(0.0) as u16;

    let sunrise = data
        .daily
        .sunrise
        .first()
        .and_then(|s| s.split_once('T').map(|(_, hm)| hm.to_string()))
        .unwrap_or_else(|| "--:--".to_string());
    let sunset = data
        .daily
        .sunset
        .first()
        .and_then(|s| s.split_once('T').map(|(_, hm)| hm.to_string()))
        .unwrap_or_else(|| "--:--".to_string());

    let today_min = data
        .daily
        .temperature_2m_min
        .first()
        .map(|v| v.round() as i32)
        .unwrap_or_else(|| data.current.temperature_2m.round() as i32);
    let today_max = data
        .daily
        .temperature_2m_max
        .first()
        .map(|v| v.round() as i32)
        .unwrap_or_else(|| data.current.temperature_2m.round() as i32);

    let daily_precip_mm = round_1(data.daily.precipitation_sum.first().copied().unwrap_or(0.0));
    let current_hour_prefix = format!("{}:00", &data.current.time[..13.min(data.current.time.len())]);

    // Отбираем ближайшие 16 часов начиная с текущего
    let mut hourly = Vec::new();
    let mut current_hour_prob = 0u8;
    for (idx, time_iso) in data.hourly.time.iter().enumerate() {
        if *time_iso < current_hour_prefix {
            continue;
        }
        let temp_c = data
            .hourly
            .temperature_2m
            .get(idx)
            .map(|v| v.round() as i32)
            .unwrap_or(0);
        let h_code = data.hourly.weather_code.get(idx).copied().unwrap_or(0);
        let h_day = data.hourly.is_day.get(idx).copied().unwrap_or(1) != 0;
        let prob = data
            .hourly
            .precipitation_probability
            .get(idx)
            .and_then(|v| *v)
            .unwrap_or(0);
        let p_mm = round_1(data.hourly.precipitation.get(idx).copied().unwrap_or(0.0));

        if hourly.is_empty() {
            current_hour_prob = prob;
        }

        let hour_label = if hourly.is_empty() {
            if en { "Now" } else { "Сейчас" }.to_string()
        } else {
            time_iso
                .split_once('T')
                .map(|(_, hm)| hm.to_string())
                .unwrap_or_else(|| time_iso.clone())
        };

        hourly.push(HourlyForecastItem {
            time_iso: time_iso.clone(),
            hour_label,
            temp_c,
            weather_code: h_code,
            is_day: h_day,
            precip_prob: prob,
            precip_mm: p_mm,
        });

        if hourly.len() >= 16 {
            break;
        }
    }

    // Дневной прогноз на 7 дней
    let mut daily = Vec::new();
    for (idx, date_iso) in data.daily.time.iter().enumerate() {
        let d_code = data.daily.weather_code.get(idx).copied().unwrap_or(0);
        let t_min = data
            .daily
            .temperature_2m_min
            .get(idx)
            .map(|v| v.round() as i32)
            .unwrap_or(0);
        let t_max = data
            .daily
            .temperature_2m_max
            .get(idx)
            .map(|v| v.round() as i32)
            .unwrap_or(0);
        let prob = data
            .daily
            .precipitation_probability_max
            .get(idx)
            .and_then(|v| *v)
            .unwrap_or(0);
        let p_mm = round_1(data.daily.precipitation_sum.get(idx).copied().unwrap_or(0.0));

        daily.push(DailyForecastItem {
            date_iso: date_iso.clone(),
            day_label: format_day_label(idx, date_iso, en),
            weather_code: d_code,
            temp_min: t_min,
            temp_max: t_max,
            precip_prob: prob,
            precip_mm: p_mm,
        });
    }

    let rain_alert = detect_next_hour_rain(&data, &hourly, en);

    let uv_val = round_1(data.current.uv_index);
    let precip_prob = data
        .daily
        .precipitation_probability_max
        .first()
        .and_then(|v| *v)
        .unwrap_or(current_hour_prob)
        .max(current_hour_prob);

    let updated_at_ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);

    Ok(WeatherPayload {
        city: city.to_string(),
        latitude: lat,
        longitude: lon,
        temp_c: data.current.temperature_2m.round() as i32,
        feels_like_c: data.current.apparent_temperature.round() as i32,
        weather_code: code,
        condition: condition.to_string(),
        theme: theme.to_string(),
        is_day,
        wind_speed_ms: round_1(data.current.wind_speed_10m),
        wind_dir_deg: wind_deg,
        wind_dir_label: wind_direction_label(wind_deg, en).to_string(),
        humidity: data.current.relative_humidity_2m.round().clamp(0.0, 100.0) as u8,
        pressure_mmhg,
        pressure_hpa,
        sunrise,
        sunset,
        precip_mm: round_1(data.current.precipitation),
        daily_precip_mm,
        precip_prob,
        uv_index: uv_val,
        uv_label: uv_level_label(uv_val, en).to_string(),
        today_min,
        today_max,
        rain_alert,
        hourly,
        daily,
        updated_at_ms,
        stale: false,
    })
}

/// Определяет, ожидается ли дождь в ближайшие 60 минут по данным minutely_15 и hourly
fn detect_next_hour_rain(
    data: &OpenMeteoResponse,
    hourly: &[HourlyForecastItem],
    en: bool,
) -> Option<String> {
    if let Some(ref m15) = data.minutely_15 {
        let now_str = data.current.time.as_str();
        let mut checked = 0usize;

        for (idx, t_str) in m15.time.iter().enumerate() {
            if t_str.as_str() < now_str {
                continue;
            }
            checked += 1;
            let p_mm = m15.precipitation.get(idx).copied().unwrap_or(0.0);
            let m_code = m15.weather_code.get(idx).copied().unwrap_or(0);
            if p_mm >= 0.1 || is_rain_wmo(m_code) {
                let mins = (checked as u32) * 15;
                if checked == 1 && (p_mm >= 0.1 || is_rain_wmo(data.current.weather_code)) {
                    return Some(
                        if en {
                            "Rain will continue for the next hour"
                        } else {
                            "В ближайший час сохранится дождь"
                        }
                        .to_string(),
                    );
                }
                return Some(if en {
                    format!("Rain expected in the next {} min", mins.min(60))
                } else {
                    format!("В ближайшие {} мин ожидается дождь", mins.min(60))
                });
            }
            if checked >= 4 {
                break;
            }
        }
    }

    // Фоллбэк по ближайшему часовому интервалу
    for item in hourly.iter().take(2) {
        if item.precip_mm >= 0.1 || is_rain_wmo(item.weather_code) {
            let pct = item.precip_prob.max(50);
            return Some(if en {
                format!("Rain expected within the next hour ({pct}%)")
            } else {
                format!("В ближайший час ожидается дождь ({pct}%)")
            });
        }
        if item.precip_prob >= 60 {
            let pct = item.precip_prob;
            return Some(if en {
                format!("Rain likely within the next hour ({pct}%)")
            } else {
                format!("В ближайший час вероятен дождь ({pct}%)")
            });
        }
    }

    None
}

fn is_rain_wmo(code: u16) -> bool {
    matches!(
        code,
        51 | 53 | 55 | 56 | 57 | 61 | 63 | 65 | 66 | 67 | 80 | 81 | 82 | 95 | 96 | 99
    )
}

fn describe_wmo(code: u16, is_day: bool, en: bool) -> (&'static str, &'static str) {
    let pick = |ru: &'static str, en_s: &'static str| if en { en_s } else { ru };
    match code {
        0 => (pick("Ясно", "Clear"), if is_day { "sunny" } else { "night" }),
        1 => (
            pick("Преимущественно ясно", "Mainly clear"),
            if is_day { "sunny" } else { "night" },
        ),
        2 => (
            pick("Переменная облачность", "Partly cloudy"),
            if is_day { "cloudy" } else { "night" },
        ),
        3 => (
            pick("Пасмурно", "Overcast"),
            if is_day { "cloudy" } else { "night" },
        ),
        45 | 48 => (
            pick("Туман", "Fog"),
            if is_day { "cloudy" } else { "night" },
        ),
        51 | 53 | 55 => (pick("Морось", "Drizzle"), "rain"),
        56 | 57 => (pick("Ледяная морось", "Freezing drizzle"), "rain"),
        61 => (pick("Небольшой дождь", "Light rain"), "rain"),
        63 => (pick("Дождь", "Rain"), "rain"),
        65 => (pick("Сильный дождь", "Heavy rain"), "rain"),
        66 | 67 => (pick("Ледяной дождь", "Freezing rain"), "rain"),
        71 => (pick("Небольшой снег", "Light snow"), "snow"),
        73 => (pick("Снег", "Snow"), "snow"),
        75 | 77 => (pick("Снегопад", "Heavy snow"), "snow"),
        80..=82 => (pick("Ливень", "Showers"), "rain"),
        85 | 86 => (pick("Снежный ливень", "Snow showers"), "snow"),
        95 | 96 | 99 => (pick("Гроза", "Thunderstorm"), "storm"),
        _ => (
            pick("Облачно", "Cloudy"),
            if is_day { "cloudy" } else { "night" },
        ),
    }
}

fn wind_direction_label(deg: u16, en: bool) -> &'static str {
    const DIRS_RU: [&str; 8] = ["С", "СВ", "В", "ЮВ", "Ю", "ЮЗ", "З", "СЗ"];
    const DIRS_EN: [&str; 8] = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
    let idx = (((deg as f32 + 22.5) / 45.0).floor() as usize) % 8;
    if en { DIRS_EN[idx] } else { DIRS_RU[idx] }
}

fn uv_level_label(uv: f32, en: bool) -> &'static str {
    let pick = |ru: &'static str, en_s: &'static str| if en { en_s } else { ru };
    if uv < 3.0 {
        pick("Низкий", "Low")
    } else if uv < 6.0 {
        pick("Умеренный", "Moderate")
    } else if uv < 8.0 {
        pick("Высокий", "High")
    } else if uv < 11.0 {
        pick("Очень высокий", "Very high")
    } else {
        pick("Экстремальный", "Extreme")
    }
}

fn format_day_label(idx: usize, date_iso: &str, en: bool) -> String {
    if idx == 0 {
        return if en { "Today" } else { "Сегодня" }.to_string();
    }
    if idx == 1 {
        return if en { "Tomorrow" } else { "Завтра" }.to_string();
    }

    let parts: Vec<&str> = date_iso.split('-').collect();
    if parts.len() == 3 {
        if let (Ok(y), Ok(m), Ok(d)) = (
            parts[0].parse::<i32>(),
            parts[1].parse::<i32>(),
            parts[2].parse::<i32>(),
        ) {
            const DOW_RU: [&str; 7] = ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];
            const DOW_EN: [&str; 7] = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
            let d_idx = day_of_week(y, m, d);
            return if en { DOW_EN[d_idx] } else { DOW_RU[d_idx] }.to_string();
        }
    }

    date_iso.to_string()
}

/// Алгоритм Томохико Сакамото: 0 = Воскресенье, 1 = Понедельник, ..., 6 = Суббота
fn day_of_week(mut y: i32, m: i32, d: i32) -> usize {
    const T: [i32; 12] = [0, 3, 2, 5, 0, 3, 5, 1, 4, 6, 2, 4];
    if m < 3 {
        y -= 1;
    }
    let idx = (y + y / 4 - y / 100 + y / 400 + T[(m - 1).clamp(0, 11) as usize] + d) % 7;
    idx.rem_euclid(7) as usize
}

fn round_1(v: f64) -> f32 {
    ((v * 10.0).round() / 10.0) as f32
}
