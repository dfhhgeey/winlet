use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::Mutex;
use std::time::Duration;
use tauri::State;

/// Одна строка синхронизированного LRC-текста
#[derive(Debug, Clone, Serialize)]
pub struct LyricLine {
    pub time_ms: u64,
    pub text: String,
}

/// Результат поиска текста песни через LRCLIB
#[derive(Debug, Clone, Serialize)]
pub struct LyricsPayload {
    pub track_key: String,
    pub synced: bool,
    pub lines: Vec<LyricLine>,
    pub plain: Option<String>,
}

/// Кэш результатов LRCLIB по ключу трека (включая отрицательный кэш None)
pub struct LyricsCache {
    pub map: Mutex<HashMap<String, Option<LyricsPayload>>>,
}

impl Default for LyricsCache {
    fn default() -> Self {
        Self {
            map: Mutex::new(HashMap::new()),
        }
    }
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct LrcLibRecord {
    synced_lyrics: Option<String>,
    plain_lyrics: Option<String>,
}

/// Загружает текст песни с LRCLIB (сначала точный /api/get, затем fallback /api/search)
#[tauri::command]
pub async fn fetch_lyrics(
    cache: State<'_, LyricsCache>,
    track_key: String,
    title: String,
    artist: String,
    album: String,
    duration_ms: u64,
) -> Result<Option<LyricsPayload>, String> {
    if title.trim().is_empty() {
        return Ok(None);
    }

    if let Ok(guard) = cache.map.lock() {
        if let Some(cached) = guard.get(&track_key) {
            return Ok(cached.clone());
        }
    }

    let (clean_title, clean_artist) = normalize_track_query(&title, &artist);
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(5))
        .user_agent("WinIsland/0.1.0")
        .build()
        .map_err(|e| format!("HTTP client error: {e}"))?;

    let mut record = fetch_exact_get(&client, &clean_title, &clean_artist, &album, duration_ms).await;
    if record.is_none() {
        record = fetch_search_best(&client, &clean_title, &clean_artist).await;
    }

    let payload = record.and_then(|rec| build_lyrics_payload(&track_key, rec));

    if let Ok(mut guard) = cache.map.lock() {
        // Ограничиваем размер кэша в памяти
        if guard.len() > 80 {
            guard.clear();
        }
        guard.insert(track_key, payload.clone());
    }

    Ok(payload)
}

async fn fetch_exact_get(
    client: &reqwest::Client,
    title: &str,
    artist: &str,
    album: &str,
    duration_ms: u64,
) -> Option<LrcLibRecord> {
    if artist.is_empty() {
        return None;
    }

    let mut params = vec![
        ("track_name", title.to_string()),
        ("artist_name", artist.to_string()),
    ];
    if !album.trim().is_empty() {
        params.push(("album_name", album.trim().to_string()));
    }
    if duration_ms >= 5000 {
        params.push(("duration", (duration_ms / 1000).to_string()));
    }

    let resp = client
        .get("https://lrclib.net/api/get")
        .query(&params)
        .send()
        .await
        .ok()?;

    if !resp.status().is_success() {
        return None;
    }

    resp.json::<LrcLibRecord>().await.ok()
}

async fn fetch_search_best(
    client: &reqwest::Client,
    title: &str,
    artist: &str,
) -> Option<LrcLibRecord> {
    let query = if artist.is_empty() {
        title.to_string()
    } else {
        format!("{artist} {title}")
    };

    let resp = client
        .get("https://lrclib.net/api/search")
        .query(&[("q", query)])
        .send()
        .await
        .ok()?;

    if !resp.status().is_success() {
        return None;
    }

    let list = resp.json::<Vec<LrcLibRecord>>().await.ok()?;
    // Предпочитаем запись с синхронизированным LRC-текстом
    let with_synced = list.iter().position(|r| {
        r.synced_lyrics
            .as_deref()
            .map(|s| !s.trim().is_empty())
            .unwrap_or(false)
    });
    if let Some(idx) = with_synced {
        return list.into_iter().nth(idx);
    }

    list.into_iter().find(|r| {
        r.plain_lyrics
            .as_deref()
            .map(|s| !s.trim().is_empty())
            .unwrap_or(false)
    })
}

fn build_lyrics_payload(track_key: &str, rec: LrcLibRecord) -> Option<LyricsPayload> {
    if let Some(raw_lrc) = rec.synced_lyrics.as_deref() {
        let lines = parse_lrc(raw_lrc);
        if !lines.is_empty() {
            return Some(LyricsPayload {
                track_key: track_key.to_string(),
                synced: true,
                lines,
                plain: rec.plain_lyrics,
            });
        }
    }

    if let Some(raw_plain) = rec.plain_lyrics {
        let trimmed = raw_plain.trim().to_string();
        if !trimmed.is_empty() {
            return Some(LyricsPayload {
                track_key: track_key.to_string(),
                synced: false,
                lines: Vec::new(),
                plain: Some(trimmed),
            });
        }
    }

    None
}

/// Парсит строки формата `[mm:ss.xx] текст` (включая множественные таймкоды в одной строке)
fn parse_lrc(raw: &str) -> Vec<LyricLine> {
    let mut lines = Vec::new();

    for line in raw.lines() {
        let mut rest = line.trim();
        let mut timestamps = Vec::new();

        while rest.starts_with('[') {
            let Some(close_idx) = rest.find(']') else {
                break;
            };
            let tag = &rest[1..close_idx];
            if let Some(ms) = parse_lrc_timestamp(tag) {
                timestamps.push(ms);
            }
            rest = rest[close_idx + 1..].trim_start();
        }

        if timestamps.is_empty() {
            continue;
        }

        let text = rest.trim().to_string();
        if text.is_empty() {
            continue;
        }

        for time_ms in timestamps {
            lines.push(LyricLine {
                time_ms,
                text: text.clone(),
            });
        }
    }

    lines.sort_by_key(|l| l.time_ms);
    lines
}

fn parse_lrc_timestamp(tag: &str) -> Option<u64> {
    let (min_str, sec_part) = tag.split_once(':')?;
    let mins: u64 = min_str.trim().parse().ok()?;

    let (sec_str, frac_ms) = if let Some((s, frac)) = sec_part.split_once('.') {
        let f_clean = frac.trim();
        let ms = match f_clean.len() {
            0 => 0,
            1 => f_clean.parse::<u64>().ok()? * 100,
            2 => f_clean.parse::<u64>().ok()? * 10,
            _ => f_clean[..3].parse::<u64>().ok()?,
        };
        (s, ms)
    } else {
        (sec_part, 0)
    };

    let secs: u64 = sec_str.trim().parse().ok()?;
    Some((mins * 60 + secs) * 1000 + frac_ms)
}

fn normalize_track_query(raw_title: &str, raw_artist: &str) -> (String, String) {
    let mut title = raw_title.trim().to_string();
    let mut artist = raw_artist.trim().to_string();

    for marker in [
        "(Official Video)",
        "(Official Music Video)",
        "[Official Video]",
        "(Official Audio)",
        "[Official Audio]",
        "(Lyric Video)",
        "(Lyrics)",
        "[Lyrics]",
        "• YouTube",
        "| YouTube",
    ] {
        if let Some(pos) = title.to_lowercase().find(&marker.to_lowercase()) {
            title = title[..pos].trim().to_string();
        }
    }

    // В браузерах вроде YouTube исполнитель часто приходит в заголовке через " - "
    if artist.is_empty() {
        if let Some((left, right)) = title.split_once(" - ") {
            artist = left.trim().to_string();
            title = right.trim().to_string();
        }
    }

    (title, artist)
}
