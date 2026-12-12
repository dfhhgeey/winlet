//! Серверные утилиты этапа 4: криптовалютные курсы, запуск shell-макросов и мини-хаб Steam.

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use std::process::Command;
use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

const CRYPTO_CACHE_TTL_SECS: u64 = 600;

/// Котировки основных криптовалют в USD (без API-ключей)
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct CryptoRatesPayload {
    pub updated_at_sec: u64,
    pub prices_usd: HashMap<String, f64>,
    pub stale: bool,
}

/// Результат выполнения пользовательского макроса
#[derive(Debug, Clone, Serialize)]
pub struct MacroRunResult {
    pub ok: bool,
    pub output: String,
}

/// Установленная игра Steam
#[derive(Debug, Clone, Serialize)]
pub struct SteamGameEntry {
    pub app_id: u32,
    pub name: String,
    pub last_updated: u64,
    pub size_gb: f32,
}

/// Состояние библиотеки и запуска Steam
#[derive(Debug, Clone, Serialize, Default)]
pub struct SteamHubPayload {
    pub installed: bool,
    pub running_app_id: u32,
    pub games: Vec<SteamGameEntry>,
}

fn now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn crypto_cache_path() -> PathBuf {
    dirs::config_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("win-island")
        .join("crypto_cache.json")
}

fn load_crypto_disk_cache() -> Option<CryptoRatesPayload> {
    let raw = fs::read_to_string(crypto_cache_path()).ok()?;
    serde_json::from_str::<CryptoRatesPayload>(&raw).ok()
}

fn save_crypto_disk_cache(payload: &CryptoRatesPayload) {
    let path = crypto_cache_path();
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    if let Ok(json) = serde_json::to_string(payload) {
        let _ = fs::write(path, json);
    }
}

async fn fetch_coingecko(client: &reqwest::Client) -> Option<HashMap<String, f64>> {
    let url = "https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum,the-open-network,solana&vs_currencies=usd";
    let resp = client.get(url).send().await.ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let val = resp.json::<serde_json::Value>().await.ok()?;
    let mut prices = HashMap::new();
    for (cg_id, sym) in [
        ("bitcoin", "BTC"),
        ("ethereum", "ETH"),
        ("the-open-network", "TON"),
        ("solana", "SOL"),
    ] {
        if let Some(p) = val
            .get(cg_id)
            .and_then(|obj| obj.get("usd"))
            .and_then(|x| x.as_f64())
        {
            if p > 0.0 {
                prices.insert(sym.to_string(), p);
            }
        }
    }
    if prices.is_empty() {
        None
    } else {
        Some(prices)
    }
}

async fn fetch_binance_fallback(client: &reqwest::Client) -> Option<HashMap<String, f64>> {
    #[derive(Deserialize)]
    struct BinTicker {
        symbol: String,
        price: String,
    }
    let url = "https://api.binance.com/api/v3/ticker/price?symbols=%5B%22BTCUSDT%22,%22ETHUSDT%22,%22TONUSDT%22,%22SOLUSDT%22%5D";
    let resp = client.get(url).send().await.ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let list = resp.json::<Vec<BinTicker>>().await.ok()?;
    let mut prices = HashMap::new();
    for item in list {
        let Ok(p) = item.price.parse::<f64>() else {
            continue;
        };
        if p <= 0.0 {
            continue;
        }
        let sym = item.symbol.trim_end_matches("USDT");
        prices.insert(sym.to_string(), p);
    }
    if prices.is_empty() {
        None
    } else {
        Some(prices)
    }
}

/// Загружает котировки BTC/ETH/TON/SOL в USD с кэшем 10 минут
pub async fn get_crypto_rates(
    cache: &Mutex<Option<CryptoRatesPayload>>,
    force_refresh: bool,
    en: bool,
) -> Result<CryptoRatesPayload, String> {
    let now = now_secs();
    let mut fallback_stale: Option<CryptoRatesPayload> = None;

    if let Ok(guard) = cache.lock() {
        if let Some(ref c) = *guard {
            if !force_refresh && now.saturating_sub(c.updated_at_sec) < CRYPTO_CACHE_TTL_SECS {
                return Ok(c.clone());
            }
            fallback_stale = Some(c.clone());
        }
    }

    if fallback_stale.is_none() {
        if let Some(disk) = load_crypto_disk_cache() {
            if !force_refresh && now.saturating_sub(disk.updated_at_sec) < CRYPTO_CACHE_TTL_SECS {
                if let Ok(mut guard) = cache.lock() {
                    *guard = Some(disk.clone());
                }
                return Ok(disk);
            }
            fallback_stale = Some(disk);
        }
    }

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(6))
        .user_agent("WinIsland/1.0")
        .build()
        .map_err(|e| format!("HTTP client error: {e}"))?;

    let fresh = match fetch_coingecko(&client).await {
        Some(p) => Some(p),
        None => fetch_binance_fallback(&client).await,
    };

    if let Some(prices) = fresh {
        let payload = CryptoRatesPayload {
            updated_at_sec: now,
            prices_usd: prices,
            stale: false,
        };
        if let Ok(mut guard) = cache.lock() {
            *guard = Some(payload.clone());
        }
        save_crypto_disk_cache(&payload);
        return Ok(payload);
    }

    if let Some(mut stale) = fallback_stale {
        stale.stale = true;
        return Ok(stale);
    }

    Err(if en {
        "Failed to load crypto rates".to_string()
    } else {
        "Не удалось загрузить криптокурсы".to_string()
    })
}

/// Выполняет пользовательский shell-макрос в фоне без мигания окна консоли
pub fn run_shell_macro_now(command: &str, shell: &str, en: bool) -> MacroRunResult {
    let trimmed = command.trim();
    if trimmed.is_empty() {
        return MacroRunResult {
            ok: false,
            output: if en {
                "Empty command".to_string()
            } else {
                "Пустая команда".to_string()
            },
        };
    }

    #[cfg(windows)]
    let out_res = if shell == "cmd" {
        Command::new("cmd")
            .args(["/C", trimmed])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
    } else {
        let ps_cmd = format!(
            "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; {trimmed}"
        );
        Command::new("powershell")
            .args(["-NoProfile", "-NonInteractive", "-Command", &ps_cmd])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
    };

    #[cfg(not(windows))]
    let out_res = Command::new("sh").args(["-c", trimmed]).output();

    match out_res {
        Ok(out) => {
            let stdout = String::from_utf8_lossy(&out.stdout).trim().to_string();
            let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
            let combined = if !stdout.is_empty() {
                stdout
            } else if !stderr.is_empty() {
                stderr
            } else if out.status.success() {
                if en {
                    "Completed successfully".to_string()
                } else {
                    "Выполнено успешно".to_string()
                }
            } else {
                if en {
                    format!("Exit code: {:?}", out.status.code())
                } else {
                    format!("Код выхода: {:?}", out.status.code())
                }
            };
            let compact: String = combined.lines().next().unwrap_or(&combined).chars().take(160).collect();
            MacroRunResult {
                ok: out.status.success(),
                output: compact,
            }
        }
        Err(e) => MacroRunResult {
            ok: false,
            output: if en {
                format!("Launch error: {e}")
            } else {
                format!("Ошибка запуска: {e}")
            },
        },
    }
}

/// Сканирует установленные игры из локальных библиотек Steam (vdf + acf)
pub fn read_steam_hub() -> SteamHubPayload {
    #[cfg(windows)]
    {
        use crate::modules::indicators::apps_status::{
            collect_steam_library_dirs, parse_vdf_kv, read_hkcu_dword, read_hkcu_string,
        };

        let Some(steam_path_str) = read_hkcu_string(r"Software\Valve\Steam", "SteamPath") else {
            return SteamHubPayload::default();
        };
        let steam_path = PathBuf::from(steam_path_str);
        if !steam_path.exists() {
            return SteamHubPayload {
                installed: false,
                ..Default::default()
            };
        }

        let running_app_id = read_hkcu_dword(r"Software\Valve\Steam", "RunningAppID").unwrap_or(0);
        let mut games: Vec<SteamGameEntry> = Vec::new();
        let mut seen = std::collections::HashSet::new();

        for lib_dir in collect_steam_library_dirs(&steam_path) {
            let Ok(entries) = fs::read_dir(&lib_dir) else {
                continue;
            };
            for entry in entries.flatten() {
                let fname = entry.file_name();
                let Some(name_str) = fname.to_str() else {
                    continue;
                };
                let Some(app_id_str) = name_str
                    .strip_prefix("appmanifest_")
                    .and_then(|s| s.strip_suffix(".acf"))
                else {
                    continue;
                };
                let Ok(app_id) = app_id_str.parse::<u32>() else {
                    continue;
                };
                if app_id == 228_980 || !seen.insert(app_id) {
                    continue;
                }
                let Ok(content) = fs::read_to_string(entry.path()) else {
                    continue;
                };
                let Some(name) = parse_vdf_kv(&content, "name").map(str::trim) else {
                    continue;
                };
                if name.is_empty() || name.contains("Steamworks Common Redistributables") {
                    continue;
                }
                let last_updated = parse_vdf_kv(&content, "LastUpdated")
                    .and_then(|v| v.parse::<u64>().ok())
                    .unwrap_or(0);
                let size_bytes = parse_vdf_kv(&content, "SizeOnDisk")
                    .and_then(|v| v.parse::<u64>().ok())
                    .unwrap_or(0);
                let size_gb = (size_bytes as f64 / (1024.0 * 1024.0 * 1024.0)) as f32;

                games.push(SteamGameEntry {
                    app_id,
                    name: name.to_string(),
                    last_updated,
                    size_gb: (size_gb * 10.0).round() / 10.0,
                });
            }
        }

        // Текущую запущенную игру поднимаем наверх, остальные — по дате обновления/запуска
        games.sort_by(|a, b| {
            let a_run = a.app_id == running_app_id;
            let b_run = b.app_id == running_app_id;
            b_run
                .cmp(&a_run)
                .then_with(|| b.last_updated.cmp(&a.last_updated))
                .then_with(|| a.name.cmp(&b.name))
        });
        games.truncate(12);

        SteamHubPayload {
            installed: true,
            running_app_id,
            games,
        }
    }

    #[cfg(not(windows))]
    {
        SteamHubPayload::default()
    }
}
