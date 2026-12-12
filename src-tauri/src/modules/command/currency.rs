use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

const FX_CACHE_TTL_SECS: u64 = 6 * 3600;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CurrencyRatesPayload {
    pub base: String,
    pub updated_at_sec: u64,
    pub rates: HashMap<String, f64>,
    pub stale: bool,
}

#[derive(Debug, Deserialize)]
struct OpenErApiResponse {
    result: Option<String>,
    rates: Option<HashMap<String, f64>>,
}

/// Кэш курсов валют (ленивая загрузка без ключа, хранение в памяти и на диске 6 часов)
#[derive(Default)]
pub struct CurrencyRatesState {
    cached: Mutex<Option<CurrencyRatesPayload>>,
}

fn fx_cache_path() -> PathBuf {
    dirs::config_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("win-island")
        .join("fx_cache.json")
}

fn now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn load_disk_cache() -> Option<CurrencyRatesPayload> {
    let raw = fs::read_to_string(fx_cache_path()).ok()?;
    serde_json::from_str::<CurrencyRatesPayload>(&raw).ok()
}

fn save_disk_cache(payload: &CurrencyRatesPayload) {
    let path = fx_cache_path();
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    if let Ok(json) = serde_json::to_string(payload) {
        let _ = fs::write(path, json);
    }
}

impl CurrencyRatesState {
    /// Возвращает актуальные курсы валют (относительно USD), используя кэш или Open ER API без ключа
    pub async fn get_rates(&self) -> Result<CurrencyRatesPayload, String> {
        let now = now_secs();

        // 1. Проверяем кэш в памяти
        let mut fallback_stale: Option<CurrencyRatesPayload> = None;
        if let Ok(guard) = self.cached.lock() {
            if let Some(ref c) = *guard {
                if now.saturating_sub(c.updated_at_sec) < FX_CACHE_TTL_SECS {
                    return Ok(c.clone());
                }
                fallback_stale = Some(c.clone());
            }
        }

        // 2. Проверяем кэш на диске
        if fallback_stale.is_none() {
            if let Some(disk) = load_disk_cache() {
                if now.saturating_sub(disk.updated_at_sec) < FX_CACHE_TTL_SECS {
                    if let Ok(mut guard) = self.cached.lock() {
                        *guard = Some(disk.clone());
                    }
                    return Ok(disk);
                }
                fallback_stale = Some(disk);
            }
        }

        // 3. Запрашиваем свежие курсы с бесплатного API без ключа
        let client = reqwest::Client::builder()
            .timeout(Duration::from_secs(6))
            .user_agent("WinIsland/0.1.0")
            .build()
            .map_err(|e| format!("HTTP client error: {e}"))?;

        let fetched = async {
            let en = crate::i18n::runtime_is_en();
            let resp = client
                .get("https://open.er-api.com/v6/latest/USD")
                .send()
                .await
                .map_err(|_| {
                    if en {
                        "No network connection to load exchange rates"
                    } else {
                        "Нет подключения к сети для загрузки курсов валют"
                    }
                    .to_string()
                })?;

            if !resp.status().is_success() {
                let code = resp.status().as_u16();
                return Err(if en {
                    format!("Currency rate server returned HTTP {code}")
                } else {
                    format!("Сервер курсов вернул HTTP {code}")
                });
            }

            let parsed = resp.json::<OpenErApiResponse>().await.map_err(|e| {
                if en {
                    format!("Failed to parse exchange rates: {e}")
                } else {
                    format!("Ошибка разбора курсов валют: {e}")
                }
            })?;

            if parsed.result.as_deref() == Some("error") {
                return Err(if en {
                    "Exchange rate API returned an error"
                } else {
                    "API курсов валют вернул ошибку"
                }
                .to_string());
            }
            let rates = parsed.rates.filter(|r| !r.is_empty()).ok_or_else(|| {
                if en {
                    "Empty exchange rates response"
                } else {
                    "Пустой ответ курсов валют"
                }
                .to_string()
            })?;

            Ok(CurrencyRatesPayload {
                base: "USD".to_string(),
                updated_at_sec: now,
                rates,
                stale: false,
            })
        }
        .await;

        match fetched {
            Ok(fresh) => {
                save_disk_cache(&fresh);
                if let Ok(mut guard) = self.cached.lock() {
                    *guard = Some(fresh.clone());
                }
                Ok(fresh)
            }
            Err(err) => {
                if let Some(mut stale) = fallback_stale {
                    stale.stale = true;
                    return Ok(stale);
                }
                Err(err)
            }
        }
    }
}
