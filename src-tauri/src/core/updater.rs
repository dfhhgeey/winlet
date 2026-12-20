use serde::{Deserialize, Serialize};
use std::fs;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager, State};

const GITHUB_LATEST_RELEASE_API: &str =
    "https://api.github.com/repos/dfhhgeey/winlet/releases/latest";
const GITHUB_LATEST_RELEASE_WEB: &str = "https://github.com/dfhhgeey/winlet/releases/latest";
const GITHUB_EXPANDED_ASSETS_PREFIX: &str =
    "https://github.com/dfhhgeey/winlet/releases/expanded_assets/";
const GITHUB_DOWNLOAD_HREF_PREFIX: &str = "/dfhhgeey/winlet/releases/download/";
const GITHUB_RELEASES_PAGE: &str = "https://github.com/dfhhgeey/winlet/releases";
const CURRENT_VERSION: &str = env!("CARGO_PKG_VERSION");

#[derive(Debug, Clone, Deserialize)]
struct GithubWebLatestResponse {
    tag_name: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct ReleaseAsset {
    pub name: String,
    pub browser_download_url: String,
}

#[derive(Debug, Clone, Deserialize)]
struct GithubReleaseResponse {
    tag_name: String,
    #[serde(default)]
    html_url: String,
    #[serde(default)]
    body: String,
    #[serde(default)]
    assets: Vec<ReleaseAsset>,
}

/// Состояние проверки и загрузки обновлений из GitHub Releases
#[derive(Debug, Clone, Serialize)]
pub struct UpdateInfoPayload {
    /// "idle" | "up_to_date" | "available" | "downloading" | "error"
    pub status: String,
    pub current_version: String,
    pub latest_version: Option<String>,
    pub release_url: Option<String>,
    pub release_notes: Option<String>,
    pub asset_name: Option<String>,
    pub download_url: Option<String>,
    pub is_portable: bool,
    pub message: Option<String>,
    pub checked_at_sec: u64,
}

impl Default for UpdateInfoPayload {
    fn default() -> Self {
        Self {
            status: "idle".to_string(),
            current_version: CURRENT_VERSION.to_string(),
            latest_version: None,
            release_url: Some(GITHUB_RELEASES_PAGE.to_string()),
            release_notes: None,
            asset_name: None,
            download_url: None,
            is_portable: crate::settings::is_portable_mode(),
            message: None,
            checked_at_sec: 0,
        }
    }
}

#[derive(Default)]
pub struct UpdaterState {
    pub latest: Mutex<UpdateInfoPayload>,
    pub busy: AtomicBool,
}

fn now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

/// Разбирает версию вида `v1.3.0`, `1.2.1-beta.1`, `1.4` в `(major, minor, patch)`
pub fn parse_semver(raw: &str) -> Option<(u64, u64, u64)> {
    let trimmed = raw.trim();
    let stripped = trimmed
        .strip_prefix('v')
        .or_else(|| trimmed.strip_prefix('V'))
        .unwrap_or(trimmed);
    let core = stripped
        .split(['-', '+'])
        .next()
        .unwrap_or(stripped)
        .trim();
    if core.is_empty() {
        return None;
    }
    let mut parts = core.split('.');
    let major = parts.next()?.parse::<u64>().ok()?;
    let minor = parts.next().unwrap_or("0").parse::<u64>().ok()?;
    let patch = parts.next().unwrap_or("0").parse::<u64>().ok()?;
    Some((major, minor, patch))
}

pub fn is_newer_version(latest: &str, current: &str) -> bool {
    match (parse_semver(latest), parse_semver(current)) {
        (Some(l), Some(c)) => l > c,
        _ => false,
    }
}

/// Подбирает подходящий файл релиза под текущую сборку (portable / NSIS) и язык (RU / EN)
pub fn pick_release_asset(
    assets: &[ReleaseAsset],
    is_en: bool,
    is_portable: bool,
) -> Option<(String, String)> {
    if is_portable {
        let primary = if is_en {
            "portable_eng.zip"
        } else {
            "portable_rus.zip"
        };
        if let Some(a) = assets
            .iter()
            .find(|a| a.name.to_ascii_lowercase().ends_with(primary))
        {
            return Some((a.name.clone(), a.browser_download_url.clone()));
        }
        if let Some(a) = assets.iter().find(|a| {
            let low = a.name.to_ascii_lowercase();
            low.contains("portable") && low.ends_with(".zip")
        }) {
            return Some((a.name.clone(), a.browser_download_url.clone()));
        }
    }

    let primary_exe = if is_en {
        "eng-setup.exe"
    } else {
        "rus-setup.exe"
    };
    if let Some(a) = assets
        .iter()
        .find(|a| a.name.to_ascii_lowercase().ends_with(primary_exe))
    {
        return Some((a.name.clone(), a.browser_download_url.clone()));
    }
    if let Some(a) = assets
        .iter()
        .find(|a| a.name.to_ascii_lowercase().ends_with("-setup.exe"))
    {
        return Some((a.name.clone(), a.browser_download_url.clone()));
    }
    assets
        .iter()
        .find(|a| a.name.to_ascii_lowercase().ends_with(".exe"))
        .map(|a| (a.name.clone(), a.browser_download_url.clone()))
}

fn sanitize_filename(name: &str) -> String {
    let clean: String = name
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_' | ' '))
        .collect();
    if clean.trim().is_empty() {
        "winlet-update.exe".to_string()
    } else {
        clean.trim().to_string()
    }
}

fn update_cached(app: &AppHandle, payload: &UpdateInfoPayload) {
    if let Some(state) = app.try_state::<UpdaterState>() {
        if let Ok(mut guard) = state.latest.lock() {
            *guard = payload.clone();
        }
    }
}

fn read_cached(app: &AppHandle) -> UpdateInfoPayload {
    app.try_state::<UpdaterState>()
        .and_then(|s| s.latest.lock().ok().map(|g| g.clone()))
        .unwrap_or_default()
}

/// Извлекает тег релиза из URL вида `https://github.com/dfhhgeey/winlet/releases/tag/v1.3.0`
pub fn parse_tag_from_release_url(url: &str) -> Option<String> {
    let (_, tail) = url.split_once("/releases/tag/")?;
    let tag = tail.split(['?', '#', '/']).next()?.trim();
    if tag.is_empty() {
        None
    } else {
        Some(tag.to_string())
    }
}

/// Извлекает список ассетов релиза из HTML-ответа GitHub `expanded_assets/<tag>`
pub fn parse_expanded_assets_html(html: &str) -> Vec<ReleaseAsset> {
    let marker = format!("href=\"{GITHUB_DOWNLOAD_HREF_PREFIX}");
    let mut assets = Vec::new();
    let mut seen = std::collections::HashSet::new();
    let mut rest = html;

    while let Some(idx) = rest.find(&marker) {
        let after_quote = &rest[idx + "href=\"".len()..];
        let Some(end_quote) = after_quote.find('"') else {
            break;
        };
        let raw_path = &after_quote[..end_quote];
        let clean_path = raw_path.split(['?', '#']).next().unwrap_or(raw_path).trim();
        rest = &after_quote[end_quote + 1..];

        if !clean_path.starts_with(GITHUB_DOWNLOAD_HREF_PREFIX) || !seen.insert(clean_path.to_string())
        {
            continue;
        }
        let name = clean_path.rsplit('/').next().unwrap_or("").trim();
        if name.is_empty() {
            continue;
        }
        assets.push(ReleaseAsset {
            name: name.to_string(),
            browser_download_url: format!("https://github.com{clean_path}"),
        });
    }

    assets
}

async fn fetch_latest_via_web(client: &reqwest::Client) -> Result<GithubReleaseResponse, String> {
    let resp = client
        .get(GITHUB_LATEST_RELEASE_WEB)
        .header("User-Agent", format!("winlet/{CURRENT_VERSION}"))
        .header("Accept", "application/json")
        .send()
        .await
        .map_err(|e| format!("network: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("HTTP {}", resp.status()));
    }

    let final_url = resp.url().to_string();
    let text = resp.text().await.map_err(|e| format!("body: {e}"))?;

    let tag_name = serde_json::from_str::<GithubWebLatestResponse>(&text)
        .ok()
        .map(|parsed| parsed.tag_name.trim().to_string())
        .filter(|t| !t.is_empty())
        .or_else(|| parse_tag_from_release_url(&final_url))
        .ok_or_else(|| "missing tag_name".to_string())?;

    let html_url = format!("https://github.com/dfhhgeey/winlet/releases/tag/{tag_name}");
    let mut assets = Vec::new();

    if is_newer_version(&tag_name, CURRENT_VERSION) {
        let assets_url = format!("{GITHUB_EXPANDED_ASSETS_PREFIX}{tag_name}");
        if let Ok(assets_resp) = client
            .get(&assets_url)
            .header("User-Agent", format!("winlet/{CURRENT_VERSION}"))
            .send()
            .await
        {
            if assets_resp.status().is_success() {
                if let Ok(assets_html) = assets_resp.text().await {
                    assets = parse_expanded_assets_html(&assets_html);
                }
            }
        }
    }

    Ok(GithubReleaseResponse {
        tag_name,
        html_url,
        body: String::new(),
        assets,
    })
}

async fn fetch_latest_via_api(client: &reqwest::Client) -> Result<GithubReleaseResponse, String> {
    let resp = client
        .get(GITHUB_LATEST_RELEASE_API)
        .header("User-Agent", format!("winlet/{CURRENT_VERSION}"))
        .header("Accept", "application/vnd.github+json")
        .send()
        .await
        .map_err(|e| format!("network: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("HTTP {}", resp.status()));
    }

    resp.json::<GithubReleaseResponse>()
        .await
        .map_err(|e| format!("json: {e}"))
}

/// Проверяет последний релиз на GitHub Releases (основной канал: web без rate limit API, запасной: API)
pub async fn fetch_latest_release(app: &AppHandle, manual: bool) -> UpdateInfoPayload {
    let en = crate::i18n::app_is_en(app);
    let is_portable = crate::settings::is_portable_mode();
    let prev = read_cached(app);

    let client = match reqwest::Client::builder()
        .timeout(Duration::from_secs(12))
        .build()
    {
        Ok(c) => c,
        Err(err) => {
            eprintln!("[updater] HTTP client error: {err}");
            if !manual {
                return prev;
            }
            let payload = UpdateInfoPayload {
                status: "error".to_string(),
                current_version: CURRENT_VERSION.to_string(),
                is_portable,
                message: Some(
                    if en {
                        "Failed to initialize HTTP client for update check"
                    } else {
                        "Не удалось создать HTTP-клиент для проверки обновлений"
                    }
                    .to_string(),
                ),
                checked_at_sec: now_secs(),
                ..prev
            };
            update_cached(app, &payload);
            let _ = app.emit("island:update-status", &payload);
            return payload;
        }
    };

    let web_res = fetch_latest_via_web(&client).await;
    let release = match web_res {
        Ok(rel) if !is_newer_version(&rel.tag_name, CURRENT_VERSION) || !rel.assets.is_empty() => {
            rel
        }
        web_other => match fetch_latest_via_api(&client).await {
            Ok(api_rel) => api_rel,
            Err(api_err) => match web_other {
                Ok(web_rel) => {
                    eprintln!(
                        "[updater] API fallback failed ({api_err}), using web release metadata without direct assets"
                    );
                    web_rel
                }
                Err(web_err) => {
                    eprintln!("[updater] Update check failed (web: {web_err}; api: {api_err})");
                    if !manual {
                        return prev;
                    }
                    let msg = if web_err.starts_with("HTTP ") {
                        if en {
                            format!("GitHub returned {web_err}")
                        } else {
                            format!("GitHub вернул ошибку {web_err}")
                        }
                    } else if en {
                        "No internet connection or GitHub is unreachable".to_string()
                    } else {
                        "Нет соединения с интернетом или GitHub недоступен".to_string()
                    };
                    let payload = UpdateInfoPayload {
                        status: "error".to_string(),
                        current_version: CURRENT_VERSION.to_string(),
                        is_portable,
                        message: Some(msg),
                        checked_at_sec: now_secs(),
                        ..prev
                    };
                    update_cached(app, &payload);
                    let _ = app.emit("island:update-status", &payload);
                    return payload;
                }
            },
        },
    };

    let clean_tag = release.tag_name.trim().to_string();
    let release_url = if release.html_url.trim().is_empty() {
        GITHUB_RELEASES_PAGE.to_string()
    } else {
        release.html_url.trim().to_string()
    };
    let notes_preview = {
        let trimmed = release.body.trim();
        if trimmed.is_empty() {
            None
        } else {
            Some(trimmed.chars().take(1200).collect::<String>())
        }
    };

    let payload = if is_newer_version(&clean_tag, CURRENT_VERSION) {
        let picked = pick_release_asset(&release.assets, en, is_portable);
        UpdateInfoPayload {
            status: "available".to_string(),
            current_version: CURRENT_VERSION.to_string(),
            latest_version: Some(clean_tag),
            release_url: Some(release_url),
            release_notes: notes_preview,
            asset_name: picked.as_ref().map(|(n, _)| n.clone()),
            download_url: picked.map(|(_, u)| u),
            is_portable,
            message: None,
            checked_at_sec: now_secs(),
        }
    } else {
        UpdateInfoPayload {
            status: "up_to_date".to_string(),
            current_version: CURRENT_VERSION.to_string(),
            latest_version: Some(clean_tag),
            release_url: Some(release_url),
            release_notes: None,
            asset_name: None,
            download_url: None,
            is_portable,
            message: None,
            checked_at_sec: now_secs(),
        }
    };

    let changed = prev.status != payload.status || prev.latest_version != payload.latest_version;
    update_cached(app, &payload);

    if manual || changed {
        let _ = app.emit("island:update-status", &payload);
    }
    if payload.status == "available" && (manual || changed) {
        let _ = app.emit("island:update-available", &payload);
    }

    payload
}

/// Фоновая проверка обновлений: через 15 секунд после старта и далее раз в 24 часа (~0% CPU)
pub fn start_update_checker(app: AppHandle) {
    thread::spawn(move || {
        thread::sleep(Duration::from_secs(15));
        loop {
            let _ = tauri::async_runtime::block_on(fetch_latest_release(&app, false));
            thread::sleep(Duration::from_secs(24 * 60 * 60));
        }
    });
}

#[tauri::command]
pub fn get_update_state(state: State<'_, UpdaterState>) -> UpdateInfoPayload {
    state
        .latest
        .lock()
        .map(|g| g.clone())
        .unwrap_or_default()
}

#[tauri::command]
pub async fn check_for_updates(app: AppHandle) -> UpdateInfoPayload {
    fetch_latest_release(&app, true).await
}

/// Скачивает подходящий установщик (rus/eng) или portable-архив и запускает обновление
#[tauri::command]
pub async fn install_available_update(
    app: AppHandle,
    state: State<'_, UpdaterState>,
) -> Result<String, String> {
    if state
        .busy
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_err()
    {
        return Err(crate::i18n::tr_app(
            &app,
            "Обновление уже скачивается",
            "Update is already downloading",
        )
        .to_string());
    }

    struct BusyReset(AppHandle);
    impl Drop for BusyReset {
        fn drop(&mut self) {
            if let Some(s) = self.0.try_state::<UpdaterState>() {
                s.busy.store(false, Ordering::SeqCst);
            }
        }
    }
    let _guard = BusyReset(app.clone());

    let en = crate::i18n::app_is_en(&app);
    let cached = state
        .latest
        .lock()
        .map(|g| g.clone())
        .unwrap_or_default();

    let (Some(download_url), Some(raw_name)) = (cached.download_url.clone(), cached.asset_name.clone())
    else {
        let fallback_url = cached
            .release_url
            .unwrap_or_else(|| GITHUB_RELEASES_PAGE.to_string());
        let _ = crate::modules::screenshot::open_external_target(fallback_url);
        return Ok(if en {
            "Opened GitHub Releases page in browser"
        } else {
            "Открыта страница релизов на GitHub"
        }
        .to_string());
    };

    let downloading = UpdateInfoPayload {
        status: "downloading".to_string(),
        message: Some(if en {
            format!("Downloading {raw_name}…")
        } else {
            format!("Скачивание {raw_name}…")
        }),
        ..cached.clone()
    };
    update_cached(&app, &downloading);
    let _ = app.emit("island:update-status", &downloading);

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(120))
        .build()
        .map_err(|e| format!("HTTP client error: {e}"))?;

    let resp = client
        .get(&download_url)
        .header("User-Agent", format!("winlet/{CURRENT_VERSION}"))
        .send()
        .await;

    let bytes = match resp {
        Ok(r) if r.status().is_success() => match r.bytes().await {
            Ok(b) if b.len() > 64 * 1024 => b,
            Ok(_) => {
                let err_msg = if en {
                    "Downloaded update file is incomplete or too small"
                } else {
                    "Скачанный файл обновления повреждён или слишком мал"
                }
                .to_string();
                let restored = UpdateInfoPayload {
                    status: "available".to_string(),
                    message: Some(err_msg.clone()),
                    ..cached
                };
                update_cached(&app, &restored);
                let _ = app.emit("island:update-status", &restored);
                return Err(err_msg);
            }
            Err(err) => {
                let err_msg = if en {
                    format!("Failed to read update download: {err}")
                } else {
                    format!("Ошибка при чтении файла обновления: {err}")
                };
                let restored = UpdateInfoPayload {
                    status: "available".to_string(),
                    message: Some(err_msg.clone()),
                    ..cached
                };
                update_cached(&app, &restored);
                let _ = app.emit("island:update-status", &restored);
                return Err(err_msg);
            }
        },
        Ok(r) => {
            let err_msg = if en {
                format!("Download failed (HTTP {})", r.status())
            } else {
                format!("Не удалось скачать обновление (HTTP {})", r.status())
            };
            let restored = UpdateInfoPayload {
                status: "available".to_string(),
                message: Some(err_msg.clone()),
                ..cached
            };
            update_cached(&app, &restored);
            let _ = app.emit("island:update-status", &restored);
            return Err(err_msg);
        }
        Err(err) => {
            let err_msg = if en {
                format!("Download error: {err}")
            } else {
                format!("Ошибка сети при скачивании: {err}")
            };
            let restored = UpdateInfoPayload {
                status: "available".to_string(),
                message: Some(err_msg.clone()),
                ..cached
            };
            update_cached(&app, &restored);
            let _ = app.emit("island:update-status", &restored);
            return Err(err_msg);
        }
    };

    let tmp_dir = std::env::temp_dir().join("winlet-update");
    fs::create_dir_all(&tmp_dir).map_err(|e| format!("Failed to create temp dir: {e}"))?;
    let target_path = tmp_dir.join(sanitize_filename(&raw_name));
    fs::write(&target_path, &bytes).map_err(|e| format!("Failed to save update file: {e}"))?;

    let is_zip = target_path
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.eq_ignore_ascii_case("zip"))
        .unwrap_or(false);

    if cached.is_portable || is_zip {
        #[cfg(windows)]
        {
            let _ = std::process::Command::new("explorer.exe")
                .arg(format!("/select,{}", target_path.to_string_lossy()))
                .spawn();
        }
        let restored = UpdateInfoPayload {
            status: "available".to_string(),
            message: Some(
                if en {
                    "Portable archive downloaded — unzip it over win-island.exe"
                } else {
                    "Portable-архив скачан — распакуйте его с заменой win-island.exe"
                }
                .to_string(),
            ),
            ..cached
        };
        update_cached(&app, &restored);
        let _ = app.emit("island:update-status", &restored);
        return Ok(restored.message.unwrap_or_default());
    }

    #[cfg(windows)]
    {
        std::process::Command::new(&target_path)
            .arg("/UPDATE")
            .spawn()
            .map_err(|e| format!("Failed to launch installer: {e}"))?;
    }

    crate::modules::chat::hide_all_chat_webviews_sync(&app);
    let app_exit = app.clone();
    thread::spawn(move || {
        thread::sleep(Duration::from_millis(250));
        app_exit.exit(0);
    });

    Ok(if en {
        "Installer launched, closing app to finish update…"
    } else {
        "Установщик запущен, закрываю приложение для обновления…"
    }
    .to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_semver_variants() {
        assert_eq!(parse_semver("1.3.0"), Some((1, 3, 0)));
        assert_eq!(parse_semver("v1.3.2"), Some((1, 3, 2)));
        assert_eq!(parse_semver("V2.0.1-rc.1"), Some((2, 0, 1)));
        assert_eq!(parse_semver("1.4"), Some((1, 4, 0)));
        assert_eq!(parse_semver("invalid"), None);
    }

    #[test]
    fn compares_versions_correctly() {
        assert!(is_newer_version("v1.3.1", "1.3.0"));
        assert!(is_newer_version("v2.0.0", "1.9.9"));
        assert!(!is_newer_version("v1.3.0", "1.3.0"));
        assert!(!is_newer_version("v1.2.9", "1.3.0"));
        assert!(!is_newer_version("bad", "1.3.0"));
    }

    #[test]
    fn picks_matching_asset_for_lang_and_mode() {
        let assets = vec![
            ReleaseAsset {
                name: "Win.Island_1.4.0_x64_rus-setup.exe".to_string(),
                browser_download_url: "https://example.com/rus.exe".to_string(),
            },
            ReleaseAsset {
                name: "Win.Island_1.4.0_x64_eng-setup.exe".to_string(),
                browser_download_url: "https://example.com/eng.exe".to_string(),
            },
            ReleaseAsset {
                name: "Win.Island_1.4.0_x64_portable_rus.zip".to_string(),
                browser_download_url: "https://example.com/rus.zip".to_string(),
            },
            ReleaseAsset {
                name: "Win.Island_1.4.0_x64_portable_eng.zip".to_string(),
                browser_download_url: "https://example.com/eng.zip".to_string(),
            },
        ];

        assert_eq!(
            pick_release_asset(&assets, false, false).map(|a| a.1),
            Some("https://example.com/rus.exe".to_string())
        );
        assert_eq!(
            pick_release_asset(&assets, true, false).map(|a| a.1),
            Some("https://example.com/eng.exe".to_string())
        );
        assert_eq!(
            pick_release_asset(&assets, false, true).map(|a| a.1),
            Some("https://example.com/rus.zip".to_string())
        );
        assert_eq!(
            pick_release_asset(&assets, true, true).map(|a| a.1),
            Some("https://example.com/eng.zip".to_string())
        );
    }

    #[test]
    fn parses_tag_from_release_url_variants() {
        assert_eq!(
            parse_tag_from_release_url("https://github.com/dfhhgeey/winlet/releases/tag/v1.3.0"),
            Some("v1.3.0".to_string())
        );
        assert_eq!(
            parse_tag_from_release_url(
                "https://github.com/dfhhgeey/winlet/releases/tag/v1.4.2?ref=app#notes"
            ),
            Some("v1.4.2".to_string())
        );
        assert_eq!(
            parse_tag_from_release_url("https://github.com/dfhhgeey/winlet/releases/latest"),
            None
        );
    }

    #[test]
    fn parses_expanded_assets_html_and_picks_asset() {
        let html = r#"
            <ul>
                <li><a href="/dfhhgeey/winlet/releases/download/v1.4.0/Win.Island_1.4.0_x64_rus-setup.exe">RUS</a></li>
                <li><a href="/dfhhgeey/winlet/releases/download/v1.4.0/Win.Island_1.4.0_x64_rus-setup.exe">DUP</a></li>
                <li><a href="/dfhhgeey/winlet/releases/download/v1.4.0/Win.Island_1.4.0_x64_eng-setup.exe">ENG</a></li>
                <li><a href="/dfhhgeey/winlet/releases/download/v1.4.0/Win.Island_1.4.0_x64_portable_rus.zip">PRUS</a></li>
            </ul>
        "#;
        let assets = parse_expanded_assets_html(html);
        assert_eq!(assets.len(), 3);
        assert_eq!(
            pick_release_asset(&assets, false, false).map(|a| a.1),
            Some("https://github.com/dfhhgeey/winlet/releases/download/v1.4.0/Win.Island_1.4.0_x64_rus-setup.exe".to_string())
        );
        assert_eq!(
            pick_release_asset(&assets, true, false).map(|a| a.1),
            Some("https://github.com/dfhhgeey/winlet/releases/download/v1.4.0/Win.Island_1.4.0_x64_eng-setup.exe".to_string())
        );
        assert_eq!(
            pick_release_asset(&assets, false, true).map(|a| a.1),
            Some("https://github.com/dfhhgeey/winlet/releases/download/v1.4.0/Win.Island_1.4.0_x64_portable_rus.zip".to_string())
        );
    }
}
