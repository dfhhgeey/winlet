use base64::{engine::general_purpose::STANDARD, Engine as _};
use serde::Serialize;
use std::sync::{mpsc, Arc, Mutex};
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager, State};

#[cfg(windows)]
use windows::{
    Foundation::{EventRegistrationToken, TypedEventHandler},
    Media::Control::{
        CurrentSessionChangedEventArgs, GlobalSystemMediaTransportControlsSession,
        GlobalSystemMediaTransportControlsSessionManager,
        GlobalSystemMediaTransportControlsSessionPlaybackStatus, MediaPropertiesChangedEventArgs,
        PlaybackInfoChangedEventArgs, SessionsChangedEventArgs, TimelinePropertiesChangedEventArgs,
    },
    Storage::Streams::DataReader,
    Win32::System::Com::{CoInitializeEx, COINIT_MULTITHREADED},
};

/// Смещение эпохи Windows FILETIME (1601) относительно Unix Epoch (1970) в единицах 100 нс
#[cfg(windows)]
const WINDOWS_TO_UNIX_EPOCH_100NS: i64 = 116_444_736_000_000_000;

/// Максимальный размер обложки для декодирования в Data URL (4 МБ)
#[cfg(windows)]
const MAX_THUMBNAIL_BYTES: usize = 4 * 1024 * 1024;

/// Снимок состояния текущего медиа-плеера из Windows GSMTC
#[derive(Debug, Clone, Serialize, Default, PartialEq, Eq)]
pub struct MediaStatePayload {
    pub active: bool,
    pub is_playing: bool,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub source_app: String,
    pub thumbnail: Option<String>,
    pub position_ms: u64,
    pub duration_ms: u64,
    pub can_seek: bool,
    pub can_next: bool,
    pub can_prev: bool,
    pub timeline_updated_at_ms: u64,
    pub track_key: String,
}

/// Команды управления воспроизведением
pub enum MediaCommand {
    SessionChanged,
    Refresh,
    PlayPause,
    Next,
    Prev,
    Seek(u64),
}

/// Общее состояние медиаплеера для Tauri-команд
pub struct MediaState {
    pub latest: Arc<Mutex<MediaStatePayload>>,
    pub cmd_tx: Mutex<Option<mpsc::Sender<MediaCommand>>>,
}

impl Default for MediaState {
    fn default() -> Self {
        Self {
            latest: Arc::new(Mutex::new(MediaStatePayload::default())),
            cmd_tx: Mutex::new(None),
        }
    }
}

#[tauri::command]
pub fn get_media_state(state: State<'_, MediaState>) -> MediaStatePayload {
    state.latest.lock().map(|g| g.clone()).unwrap_or_default()
}

#[tauri::command]
pub fn media_play_pause(state: State<'_, MediaState>) {
    send_media_cmd(&state, MediaCommand::PlayPause);
}

#[tauri::command]
pub fn media_next(state: State<'_, MediaState>) {
    send_media_cmd(&state, MediaCommand::Next);
}

#[tauri::command]
pub fn media_prev(state: State<'_, MediaState>) {
    send_media_cmd(&state, MediaCommand::Prev);
}

#[tauri::command]
pub fn media_seek(state: State<'_, MediaState>, position_ms: u64) {
    send_media_cmd(&state, MediaCommand::Seek(position_ms));
}

fn send_media_cmd(state: &MediaState, cmd: MediaCommand) {
    if let Ok(guard) = state.cmd_tx.lock() {
        if let Some(tx) = guard.as_ref() {
            let _ = tx.send(cmd);
        }
    }
}

#[cfg(windows)]
struct SessionSubscription {
    session: GlobalSystemMediaTransportControlsSession,
    media_token: EventRegistrationToken,
    playback_token: EventRegistrationToken,
    timeline_token: EventRegistrationToken,
}

#[cfg(windows)]
impl SessionSubscription {
    fn detach(self) {
        let _ = self.session.RemoveMediaPropertiesChanged(self.media_token);
        let _ = self.session.RemovePlaybackInfoChanged(self.playback_token);
        let _ = self.session.RemoveTimelinePropertiesChanged(self.timeline_token);
    }
}

/// Запускает event-driven слушатель GSMTC без поллинга в простое
#[cfg(windows)]
pub fn start_media_listener(app: AppHandle) {
    let (tx, rx) = mpsc::channel::<MediaCommand>();
    {
        let state = app.state::<MediaState>();
        if let Ok(mut guard) = state.cmd_tx.lock() {
            *guard = Some(tx.clone());
        };
    }

    let latest_arc = {
        let state = app.state::<MediaState>();
        Arc::clone(&state.latest)
    };

    thread::spawn(move || {
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        }

        let manager = loop {
            match GlobalSystemMediaTransportControlsSessionManager::RequestAsync()
                .and_then(|op| op.get())
            {
                Ok(mgr) => break mgr,
                Err(_) => {
                    thread::sleep(Duration::from_secs(3));
                }
            }
        };

        // Подписка на смену активной сессии или списка плееров
        {
            let tx_c = tx.clone();
            let h = TypedEventHandler::<
                GlobalSystemMediaTransportControlsSessionManager,
                CurrentSessionChangedEventArgs,
            >::new(move |_, _| {
                let _ = tx_c.send(MediaCommand::SessionChanged);
                Ok(())
            });
            let _ = manager.CurrentSessionChanged(&h);
        }
        {
            let tx_s = tx.clone();
            let h = TypedEventHandler::<
                GlobalSystemMediaTransportControlsSessionManager,
                SessionsChangedEventArgs,
            >::new(move |_, _| {
                let _ = tx_s.send(MediaCommand::SessionChanged);
                Ok(())
            });
            let _ = manager.SessionsChanged(&h);
        }

        let mut active_sub: Option<SessionSubscription> = None;
        let mut thumb_cache: Option<(String, Option<String>)> = None;
        let mut last_sent: Option<MediaStatePayload> = None;

        // Первичное чтение активного плеера при старте
        attach_active_session(&manager, &tx, &mut active_sub);
        publish_snapshot(&app, &latest_arc, active_sub.as_ref().map(|s| &s.session), &mut thumb_cache, &mut last_sent);

        while let Ok(cmd) = rx.recv() {
            let mut need_reattach = false;
            let mut need_refresh = false;

            apply_media_command(cmd, &active_sub, &mut need_reattach, &mut need_refresh);

            // Короткий дебаунс (40 мс), чтобы объединить пачку одновременных событий GSMTC
            if need_refresh || need_reattach {
                while let Ok(more) = rx.recv_timeout(Duration::from_millis(40)) {
                    apply_media_command(more, &active_sub, &mut need_reattach, &mut need_refresh);
                }
            }

            if need_reattach {
                attach_active_session(&manager, &tx, &mut active_sub);
            }

            if need_refresh {
                publish_snapshot(
                    &app,
                    &latest_arc,
                    active_sub.as_ref().map(|s| &s.session),
                    &mut thumb_cache,
                    &mut last_sent,
                );
            }
        }
    });
}

#[cfg(windows)]
fn apply_media_command(
    cmd: MediaCommand,
    active_sub: &Option<SessionSubscription>,
    need_reattach: &mut bool,
    need_refresh: &mut bool,
) {
    match cmd {
        MediaCommand::SessionChanged => {
            *need_reattach = true;
            *need_refresh = true;
        }
        MediaCommand::Refresh => {
            *need_refresh = true;
        }
        MediaCommand::PlayPause => {
            if let Some(sub) = active_sub.as_ref() {
                if let Ok(op) = sub.session.TryTogglePlayPauseAsync() {
                    let _ = op.get();
                }
            }
            *need_refresh = true;
        }
        MediaCommand::Next => {
            if let Some(sub) = active_sub.as_ref() {
                if let Ok(op) = sub.session.TrySkipNextAsync() {
                    let _ = op.get();
                }
            }
            *need_refresh = true;
        }
        MediaCommand::Prev => {
            if let Some(sub) = active_sub.as_ref() {
                if let Ok(op) = sub.session.TrySkipPreviousAsync() {
                    let _ = op.get();
                }
            }
            *need_refresh = true;
        }
        MediaCommand::Seek(pos_ms) => {
            if let Some(sub) = active_sub.as_ref() {
                let ticks = (pos_ms as i64).saturating_mul(10_000);
                if let Ok(op) = sub.session.TryChangePlaybackPositionAsync(ticks) {
                    let _ = op.get();
                }
            }
            *need_refresh = true;
        }
    }
}

#[cfg(not(windows))]
pub fn start_media_listener(_app: AppHandle) {}

#[cfg(windows)]
fn pick_best_session(
    manager: &GlobalSystemMediaTransportControlsSessionManager,
) -> Option<GlobalSystemMediaTransportControlsSession> {
    let current = manager.GetCurrentSession().ok();
    if let Some(ref cur) = current {
        if let Ok(info) = cur.GetPlaybackInfo() {
            if info.PlaybackStatus()
                == Ok(GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing)
            {
                return current;
            }
        }
    }

    if let Ok(sessions) = manager.GetSessions() {
        let count = sessions.Size().unwrap_or(0);
        for i in 0..count {
            if let Ok(s) = sessions.GetAt(i) {
                if let Ok(info) = s.GetPlaybackInfo() {
                    if info.PlaybackStatus()
                        == Ok(GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing)
                    {
                        return Some(s);
                    }
                }
            }
        }
        if current.is_none() && count > 0 {
            return sessions.GetAt(0).ok();
        }
    }

    current
}

#[cfg(windows)]
fn attach_active_session(
    manager: &GlobalSystemMediaTransportControlsSessionManager,
    tx: &mpsc::Sender<MediaCommand>,
    slot: &mut Option<SessionSubscription>,
) {
    let next = pick_best_session(manager);

    let same_id = match (slot.as_ref(), next.as_ref()) {
        (Some(old), Some(new)) => {
            let old_id = old.session.SourceAppUserModelId().ok();
            let new_id = new.SourceAppUserModelId().ok();
            old_id.is_some() && old_id == new_id && std::ptr::eq(old.session.as_raw(), new.as_raw())
        }
        (None, None) => true,
        _ => false,
    };

    if same_id {
        return;
    }

    if let Some(old) = slot.take() {
        old.detach();
    }

    let Some(session) = next else {
        return;
    };

    let media_token = {
        let tx_m = tx.clone();
        let h = TypedEventHandler::<
            GlobalSystemMediaTransportControlsSession,
            MediaPropertiesChangedEventArgs,
        >::new(move |_, _| {
            let _ = tx_m.send(MediaCommand::Refresh);
            Ok(())
        });
        session.MediaPropertiesChanged(&h).unwrap_or_default()
    };

    let playback_token = {
        let tx_p = tx.clone();
        let h = TypedEventHandler::<
            GlobalSystemMediaTransportControlsSession,
            PlaybackInfoChangedEventArgs,
        >::new(move |_, _| {
            let _ = tx_p.send(MediaCommand::Refresh);
            Ok(())
        });
        session.PlaybackInfoChanged(&h).unwrap_or_default()
    };

    let timeline_token = {
        let tx_t = tx.clone();
        let h = TypedEventHandler::<
            GlobalSystemMediaTransportControlsSession,
            TimelinePropertiesChangedEventArgs,
        >::new(move |_, _| {
            let _ = tx_t.send(MediaCommand::Refresh);
            Ok(())
        });
        session.TimelinePropertiesChanged(&h).unwrap_or_default()
    };

    *slot = Some(SessionSubscription {
        session,
        media_token,
        playback_token,
        timeline_token,
    });
}

#[cfg(windows)]
fn publish_snapshot(
    app: &AppHandle,
    latest_arc: &Arc<Mutex<MediaStatePayload>>,
    session: Option<&GlobalSystemMediaTransportControlsSession>,
    thumb_cache: &mut Option<(String, Option<String>)>,
    last_sent: &mut Option<MediaStatePayload>,
) {
    let payload = match session {
        Some(s) => read_session_payload(s, thumb_cache),
        None => {
            *thumb_cache = None;
            MediaStatePayload::default()
        }
    };

    if last_sent.as_ref() != Some(&payload) {
        if let Ok(mut guard) = latest_arc.lock() {
            *guard = payload.clone();
        }
        let _ = app.emit("island:media-update", &payload);
        *last_sent = Some(payload);
    }
}

#[cfg(windows)]
fn read_session_payload(
    session: &GlobalSystemMediaTransportControlsSession,
    thumb_cache: &mut Option<(String, Option<String>)>,
) -> MediaStatePayload {
    let source_raw = session
        .SourceAppUserModelId()
        .map(|s| s.to_string_lossy())
        .unwrap_or_default();
    let source_app = normalize_source_name(&source_raw);

    let Ok(props) = session
        .TryGetMediaPropertiesAsync()
        .and_then(|op| op.get())
    else {
        return MediaStatePayload::default();
    };

    let title = props
        .Title()
        .map(|s| s.to_string_lossy().trim().to_string())
        .unwrap_or_default();
    let artist = props
        .Artist()
        .map(|s| s.to_string_lossy().trim().to_string())
        .unwrap_or_default();
    let album = props
        .AlbumTitle()
        .map(|s| s.to_string_lossy().trim().to_string())
        .unwrap_or_default();

    if title.is_empty() && artist.is_empty() {
        return MediaStatePayload::default();
    }

    let playback = session.GetPlaybackInfo().ok();
    let is_playing = playback
        .as_ref()
        .and_then(|p| p.PlaybackStatus().ok())
        .map(|st| st == GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing)
        .unwrap_or(false);

    let controls = playback.as_ref().and_then(|p| p.Controls().ok());
    let can_seek = controls
        .as_ref()
        .and_then(|c| c.IsPlaybackPositionEnabled().ok())
        .unwrap_or(false);
    let can_next = controls
        .as_ref()
        .and_then(|c| c.IsNextEnabled().ok())
        .unwrap_or(true);
    let can_prev = controls
        .as_ref()
        .and_then(|c| c.IsPreviousEnabled().ok())
        .unwrap_or(true);

    let now_unix_ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);

    let (position_ms, duration_ms) = if let Ok(tl) = session.GetTimelineProperties() {
        let start = tl.StartTime().map(|t| t.Duration).unwrap_or(0).max(0);
        let end = tl.EndTime().map(|t| t.Duration).unwrap_or(0).max(start);
        let raw_pos = tl.Position().map(|t| t.Duration).unwrap_or(start).max(start);
        let dur_ms = ((end - start) / 10_000) as u64;
        let mut pos_ms = ((raw_pos - start) / 10_000) as u64;

        if is_playing {
            if let Ok(last_upd) = tl.LastUpdatedTime() {
                if last_upd.UniversalTime > 0 {
                    let now_win = (now_unix_ms as i64)
                        .saturating_mul(10_000)
                        .saturating_add(WINDOWS_TO_UNIX_EPOCH_100NS);
                    let elapsed_ms = ((now_win - last_upd.UniversalTime) / 10_000).clamp(0, 86_400_000) as u64;
                    pos_ms = pos_ms.saturating_add(elapsed_ms);
                }
            }
        }
        if dur_ms > 0 {
            pos_ms = pos_ms.min(dur_ms);
        }
        (pos_ms, dur_ms)
    } else {
        (0, 0)
    };

    let track_key = format!("{}|{}|{}", title, artist, album);

    // Читаем обложку только при смене трека или если она ещё не была закэширована
    let thumbnail = match thumb_cache {
        Some((cached_key, cached_thumb)) if cached_key == &track_key && cached_thumb.is_some() => {
            cached_thumb.clone()
        }
        _ => {
            let loaded = props
                .Thumbnail()
                .ok()
                .and_then(|t| read_thumbnail_data_url(&t));
            *thumb_cache = Some((track_key.clone(), loaded.clone()));
            loaded
        }
    };

    MediaStatePayload {
        active: true,
        is_playing,
        title,
        artist,
        album,
        source_app,
        thumbnail,
        position_ms,
        duration_ms,
        can_seek,
        can_next,
        can_prev,
        timeline_updated_at_ms: now_unix_ms,
        track_key,
    }
}

/// Определяет реальный MIME-тип изображения по сигнатуре (magic bytes),
/// отсеивая пустые, текстовые или повреждённые потоки (например, из HTTP-источников GSMTC)
#[cfg(windows)]
fn detect_image_mime(bytes: &[u8]) -> Option<&'static str> {
    if bytes.len() < 12 {
        return None;
    }
    if bytes.starts_with(&[0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]) {
        return Some("image/png");
    }
    if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        return Some("image/jpeg");
    }
    if &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        return Some("image/webp");
    }
    if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
        return Some("image/gif");
    }
    if bytes.starts_with(b"BM") {
        return Some("image/bmp");
    }
    if &bytes[4..8] == b"ftyp" && (&bytes[8..12] == b"avif" || &bytes[8..12] == b"avis") {
        return Some("image/avif");
    }
    None
}

#[cfg(windows)]
fn read_thumbnail_data_url(
    thumb_ref: &windows::Storage::Streams::IRandomAccessStreamReference,
) -> Option<String> {
    let stream = thumb_ref.OpenReadAsync().ok()?.get().ok()?;
    let declared_size = stream.Size().unwrap_or(0);
    if declared_size as usize > MAX_THUMBNAIL_BYTES {
        return None;
    }

    let input = stream.GetInputStreamAt(0).ok()?;
    let reader = DataReader::CreateDataReader(&input).ok()?;
    // Сетевые и chunked-потоки (как в Metrolist / YouTube Music) отдают данные порциями —
    // читаем в цикле до EOF, а не одним вызовом LoadAsync.
    let _ = reader.SetInputStreamOptions(
        windows::Storage::Streams::InputStreamOptions::Partial,
    );

    let mut bytes: Vec<u8> = if declared_size > 0 {
        Vec::with_capacity((declared_size as usize).min(MAX_THUMBNAIL_BYTES))
    } else {
        Vec::new()
    };

    const CHUNK: u32 = 32_768;
    loop {
        let remaining = MAX_THUMBNAIL_BYTES.saturating_sub(bytes.len());
        if remaining == 0 {
            break;
        }
        let to_read = (remaining as u32).min(CHUNK);
        let loaded = match reader.LoadAsync(to_read).and_then(|op| op.get()) {
            Ok(n) => n,
            Err(_) => break,
        };
        if loaded == 0 {
            break;
        }
        let mut chunk = vec![0u8; loaded as usize];
        if reader.ReadBytes(&mut chunk).is_err() {
            break;
        }
        bytes.extend_from_slice(&chunk);
        if declared_size > 0 && bytes.len() as u64 >= declared_size {
            break;
        }
    }

    let _ = reader.Close();

    let mime = detect_image_mime(&bytes)?;
    let b64 = STANDARD.encode(&bytes);
    Some(format!("data:{mime};base64,{b64}"))
}

fn normalize_source_name(raw: &str) -> String {
    let lower = raw.to_lowercase();
    if lower.contains("yandex") {
        return crate::i18n::pick("Яндекс Музыка", "Yandex Music").to_string();
    }
    if lower.contains("metrolist") {
        return "Metrolist".to_string();
    }
    if lower.contains("spotify") {
        return "Spotify".to_string();
    }
    if lower.contains("chrome") {
        return "Chrome".to_string();
    }
    if lower.contains("msedge") || lower.contains("edge") {
        return "Edge".to_string();
    }
    if lower.contains("firefox") {
        return "Firefox".to_string();
    }
    if lower.contains("opera") {
        return "Opera".to_string();
    }
    if lower.contains("brave") {
        return "Brave".to_string();
    }
    if lower.contains("zune") || lower.contains("mediaplayer") {
        return crate::i18n::pick("Медиаплеер", "Media Player").to_string();
    }
    if lower.contains("vlc") {
        return "VLC".to_string();
    }
    if lower.contains("aimp") {
        return "AIMP".to_string();
    }
    if lower.contains("foobar") {
        return "foobar2000".to_string();
    }

    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return crate::i18n::pick("Медиа", "Media").to_string();
    }
    let clean = trimmed
        .rsplit(['\\', '/'])
        .next()
        .unwrap_or(trimmed)
        .split('!')
        .next()
        .unwrap_or(trimmed)
        .trim_end_matches(".exe");

    clean.to_string()
}

#[cfg(windows)]
use windows::core::Interface as _;
