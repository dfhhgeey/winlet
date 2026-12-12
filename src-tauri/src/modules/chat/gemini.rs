//! Нативный клиент Gemini API (Google AI Studio / ai.google.com) со стримингом SSE.
//! Работает напрямую через reqwest + rustls (~0% CPU в покое).

use crate::modules::chat::ChatState;
use crate::settings::AppConfig;
use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Emitter, State};

#[cfg(windows)]
use windows::{
    core::w,
    Win32::{
        System::Com::{
            CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, CLSCTX_INPROC_SERVER,
            COINIT_APARTMENTTHREADED,
        },
        UI::Shell::{
            Common::COMDLG_FILTERSPEC, FileOpenDialog, IFileOpenDialog, FOS_ALLOWMULTISELECT,
            FOS_FILEMUSTEXIST, FOS_FORCEFILESYSTEM, SIGDN_FILESYSPATH,
        },
    },
};

const MAX_ATTACHMENT_BYTES: usize = 15 * 1024 * 1024;
const MAX_ATTACHMENTS_PER_MSG: usize = 4;

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct GeminiImageAttachment {
    pub mime_type: String,
    pub data_base64: String,
    #[serde(default)]
    pub name: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct GeminiChatMessage {
    pub role: String, // "user" | "model"
    pub text: String,
    #[serde(default)]
    pub images: Vec<GeminiImageAttachment>,
}

#[derive(Debug, Clone, Serialize)]
pub struct GeminiChunkPayload {
    pub request_id: String,
    pub delta: String,
    pub done: bool,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct GeminiModelInfo {
    pub id: String,
    pub display_name: String,
}

fn emit_chunk(app: &AppHandle, request_id: &str, delta: &str, done: bool, error: Option<String>) {
    let _ = app.emit(
        "chat:gemini-chunk",
        GeminiChunkPayload {
            request_id: request_id.to_string(),
            delta: delta.to_string(),
            done,
            error,
        },
    );
}

fn format_api_error(status: reqwest::StatusCode, body: &str) -> String {
    let api_msg = serde_json::from_str::<serde_json::Value>(body)
        .ok()
        .and_then(|v| {
            v.get("error")
                .and_then(|e| e.get("message"))
                .and_then(|m| m.as_str())
                .map(str::to_string)
        });

    let en = crate::i18n::runtime_is_en();
    let code = status.as_u16();
    match (code, api_msg) {
        (400, Some(m)) if m.to_ascii_lowercase().contains("api key") => {
            if en {
                "Invalid Gemini API key. Check the key in Settings."
            } else {
                "Неверный API-ключ Gemini. Проверьте ключ в Настройках."
            }
            .to_string()
        }
        (401 | 403, _) => {
            if en {
                "Access denied (401/403). Check your Gemini API key and model permissions."
            } else {
                "Доступ запрещён (401/403). Проверьте API-ключ Gemini и права на модель."
            }
            .to_string()
        }
        (404, Some(m)) => {
            if en {
                format!("Model unavailable (404): {m}")
            } else {
                format!("Модель недоступна (404): {m}")
            }
        }
        (404, None) => {
            if en {
                "Selected Gemini model is unavailable (404). Choose another model."
            } else {
                "Выбранная модель Gemini недоступна (404). Выберите другую модель."
            }
            .to_string()
        }
        (429, _) => {
            if en {
                "Rate limit exceeded (429). Wait a bit or switch to Flash."
            } else {
                "Превышен лимит запросов (429). Подождите немного или переключитесь на Flash."
            }
            .to_string()
        }
        (_, Some(m)) => {
            if en {
                format!("Gemini API error ({code}): {m}")
            } else {
                format!("Ошибка Gemini API ({code}): {m}")
            }
        }
        (_, None) => {
            if en {
                format!("Gemini API error (HTTP {code})")
            } else {
                format!("Ошибка Gemini API (HTTP {code})")
            }
        }
    }
}

fn extract_text_from_sse_json(json_str: &str) -> Option<String> {
    let val: serde_json::Value = serde_json::from_str(json_str).ok()?;
    let parts = val
        .get("candidates")?
        .get(0)?
        .get("content")?
        .get("parts")?
        .as_array()?;

    let mut out = String::new();
    for part in parts {
        if let Some(t) = part.get("text").and_then(|x| x.as_str()) {
            out.push_str(t);
        }
    }
    if out.is_empty() {
        None
    } else {
        Some(out)
    }
}

/// Tauri-команда: отправить историю сообщений в Gemini API и стримить ответ событиями `chat:gemini-chunk`
#[tauri::command]
pub async fn gemini_send_message(
    app: AppHandle,
    chat_state: State<'_, ChatState>,
    cfg_state: State<'_, Mutex<AppConfig>>,
    request_id: String,
    messages: Vec<GeminiChatMessage>,
    model: Option<String>,
) -> Result<(), String> {
    let (api_key, default_model) = cfg_state
        .lock()
        .map(|g| {
            (
                g.chat.gemini_api_key.trim().to_string(),
                g.chat.gemini_model.trim().to_string(),
            )
        })
        .unwrap_or_default();

    let en = crate::i18n::app_is_en(&app);
    if api_key.is_empty() {
        return Err(if en {
            "Gemini API key not set. Open Settings → Shortcuts & Chat and add your key."
        } else {
            "Не указан API-ключ Gemini. Откройте Настройки → Ярлыки и Чат и добавьте ключ."
        }
        .to_string());
    }

    let model_id = model
        .map(|m| m.trim().to_string())
        .filter(|m| !m.is_empty())
        .unwrap_or_else(|| {
            if default_model.is_empty() {
                "gemini-4-hydrogen".to_string()
            } else {
                default_model
            }
        });

    let sanitized_model: String = model_id
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '.' | '_'))
        .collect();
    if sanitized_model.is_empty() {
        return Err(if en {
            "Invalid Gemini model name"
        } else {
            "Некорректное имя модели Gemini"
        }
        .to_string());
    }

    let cancel_flag = Arc::new(AtomicBool::new(false));
    {
        if let Ok(mut guard) = chat_state.inner.lock() {
            if let Some(prev) = guard.gemini_cancel.replace(Arc::clone(&cancel_flag)) {
                prev.store(true, Ordering::Relaxed);
            }
        }
    }

    // Ограничиваем контекст последними 24 сообщениями, чтобы запрос оставался быстрым
    let slice_start = messages.len().saturating_sub(24);
    let contents: Vec<serde_json::Value> = messages[slice_start..]
        .iter()
        .filter(|m| !m.text.trim().is_empty() || !m.images.is_empty())
        .map(|m| {
            let role = if m.role == "model" { "model" } else { "user" };
            let mut parts: Vec<serde_json::Value> = Vec::new();
            for img in &m.images {
                if !img.data_base64.trim().is_empty() {
                    parts.push(serde_json::json!({
                        "inlineData": {
                            "mimeType": img.mime_type,
                            "data": img.data_base64
                        }
                    }));
                }
            }
            if !m.text.trim().is_empty() {
                parts.push(serde_json::json!({ "text": m.text }));
            }
            serde_json::json!({
                "role": role,
                "parts": parts
            })
        })
        .collect();

    if contents.is_empty() {
        return Err(if en {
            "Enter a message or attach an image"
        } else {
            "Введите сообщение или прикрепите фото"
        }
        .to_string());
    }

    let url = format!(
        "https://generativelanguage.googleapis.com/v1beta/models/{sanitized_model}:streamGenerateContent?alt=sse"
    );

    let client = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(12))
        .timeout(Duration::from_secs(120))
        .build()
        .map_err(|e| {
            if en {
                format!("HTTP client error: {e}")
            } else {
                format!("Ошибка HTTP-клиента: {e}")
            }
        })?;

    let mut resp = match client
        .post(&url)
        .header("Content-Type", "application/json")
        .header("x-goog-api-key", &api_key)
        .json(&serde_json::json!({ "contents": contents }))
        .send()
        .await
    {
        Ok(r) => r,
        Err(e) => {
            let msg = if en {
                format!("Cannot reach Gemini API (ai.google.dev): {e}")
            } else {
                format!("Нет связи с Gemini API (ai.google.dev): {e}")
            };
            emit_chunk(&app, &request_id, "", true, Some(msg.clone()));
            return Err(msg);
        }
    };

    if !resp.status().is_success() {
        let status = resp.status();
        let err_body = resp.text().await.unwrap_or_default();
        let msg = format_api_error(status, &err_body);
        emit_chunk(&app, &request_id, "", true, Some(msg.clone()));
        return Err(msg);
    }

    let mut buffer = String::new();
    let mut got_any_text = false;

    while let Some(chunk) = match resp.chunk().await {
        Ok(c) => c,
        Err(e) => {
            if cancel_flag.load(Ordering::Relaxed) {
                emit_chunk(&app, &request_id, "", true, None);
                return Ok(());
            }
            let msg = if en {
                format!("Gemini response stream interrupted: {e}")
            } else {
                format!("Обрыв потока ответа Gemini: {e}")
            };
            emit_chunk(&app, &request_id, "", true, Some(msg.clone()));
            return Err(msg);
        }
    } {
        if cancel_flag.load(Ordering::Relaxed) {
            emit_chunk(&app, &request_id, "", true, None);
            return Ok(());
        }

        buffer.push_str(&String::from_utf8_lossy(&chunk));

        while let Some(pos) = buffer.find('\n') {
            let line = buffer[..pos].trim_end_matches('\r').to_string();
            buffer.drain(..=pos);

            let Some(data) = line.strip_prefix("data:") else {
                continue;
            };
            let trimmed = data.trim();
            if trimmed.is_empty() || trimmed == "[DONE]" {
                continue;
            }
            if let Some(delta) = extract_text_from_sse_json(trimmed) {
                got_any_text = true;
                emit_chunk(&app, &request_id, &delta, false, None);
            }
        }
    }

    // Обработка возможного остатка в буфере без завершающего \n
    let leftover = buffer.trim();
    if let Some(data) = leftover.strip_prefix("data:") {
        let trimmed = data.trim();
        if !trimmed.is_empty() && trimmed != "[DONE]" {
            if let Some(delta) = extract_text_from_sse_json(trimmed) {
                got_any_text = true;
                emit_chunk(&app, &request_id, &delta, false, None);
            }
        }
    }

    if !got_any_text && !cancel_flag.load(Ordering::Relaxed) {
        emit_chunk(
            &app,
            &request_id,
            "",
            true,
            Some(
                if en {
                    "Gemini returned an empty response (content filter may have triggered)."
                } else {
                    "Gemini вернул пустой ответ (возможно сработал фильтр контента)."
                }
                .to_string(),
            ),
        );
    } else {
        emit_chunk(&app, &request_id, "", true, None);
    }

    Ok(())
}

/// Tauri-команда: остановить текущую генерацию ответа Gemini API
#[tauri::command]
pub fn gemini_cancel_generation(chat_state: State<'_, ChatState>) {
    if let Ok(mut guard) = chat_state.inner.lock() {
        if let Some(flag) = guard.gemini_cancel.take() {
            flag.store(true, Ordering::Relaxed);
        }
    }
}

/// Tauri-команда: получить актуальный список доступных моделей для текущего API-ключа
#[tauri::command]
pub async fn gemini_list_models(
    cfg_state: State<'_, Mutex<AppConfig>>,
) -> Result<Vec<GeminiModelInfo>, String> {
    let api_key = cfg_state
        .lock()
        .map(|g| g.chat.gemini_api_key.trim().to_string())
        .unwrap_or_default();

    let en = crate::i18n::runtime_is_en();
    if api_key.is_empty() {
        return Err(if en {
            "Enter your Gemini API key first"
        } else {
            "Сначала укажите API-ключ Gemini"
        }
        .to_string());
    }

    let client = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(20))
        .build()
        .map_err(|e| {
            if en {
                format!("HTTP client error: {e}")
            } else {
                format!("Ошибка HTTP-клиента: {e}")
            }
        })?;

    let resp = client
        .get("https://generativelanguage.googleapis.com/v1beta/models?pageSize=100")
        .header("x-goog-api-key", &api_key)
        .send()
        .await
        .map_err(|e| {
            if en {
                format!("Failed to fetch model list: {e}")
            } else {
                format!("Ошибка запроса списка моделей: {e}")
            }
        })?;

    if !resp.status().is_success() {
        let status = resp.status();
        let body = resp.text().await.unwrap_or_default();
        return Err(format_api_error(status, &body));
    }

    let json: serde_json::Value = resp.json().await.map_err(|e| {
        if en {
            format!("Failed to parse model list: {e}")
        } else {
            format!("Ошибка разбора ответа моделей: {e}")
        }
    })?;

    let mut out = Vec::new();
    if let Some(arr) = json.get("models").and_then(|m| m.as_array()) {
        for item in arr {
            let Some(full_name) = item.get("name").and_then(|n| n.as_str()) else {
                continue;
            };
            let id = full_name.strip_prefix("models/").unwrap_or(full_name).to_string();
            let methods_ok = item
                .get("supportedGenerationMethods")
                .and_then(|s| s.as_array())
                .map(|m| m.iter().any(|x| x.as_str() == Some("generateContent")))
                .unwrap_or(false);
            if !methods_ok {
                continue;
            }
            let lower = id.to_ascii_lowercase();
            if lower.contains("embedding")
                || lower.contains("tts")
                || lower.contains("imagen")
                || lower.contains("veo")
                || lower.contains("aqa")
            {
                continue;
            }
            let display_name = item
                .get("displayName")
                .and_then(|d| d.as_str())
                .unwrap_or(&id)
                .to_string();
            out.push(GeminiModelInfo { id, display_name });
        }
    }

    Ok(out)
}

fn infer_image_mime(path: &Path) -> Option<&'static str> {
    let ext = path.extension()?.to_str()?.to_ascii_lowercase();
    match ext.as_str() {
        "png" => Some("image/png"),
        "jpg" | "jpeg" => Some("image/jpeg"),
        "webp" => Some("image/webp"),
        "gif" => Some("image/gif"),
        _ => None,
    }
}

#[cfg(windows)]
fn pick_image_files_dialog() -> Vec<String> {
    let mut results = Vec::new();
    unsafe {
        let hr = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        let inited = hr.is_ok();

        if let Ok(dialog) =
            CoCreateInstance::<_, IFileOpenDialog>(&FileOpenDialog, None, CLSCTX_INPROC_SERVER)
        {
            let en = crate::i18n::runtime_is_en();
            let _ = dialog.SetTitle(if en {
                w!("Select images for Gemini")
            } else {
                w!("Выберите фото для Gemini")
            });
            let filters = [COMDLG_FILTERSPEC {
                pszName: if en {
                    w!("Images (PNG, JPG, WEBP, GIF)")
                } else {
                    w!("Изображения (PNG, JPG, WEBP, GIF)")
                },
                pszSpec: w!("*.png;*.jpg;*.jpeg;*.webp;*.gif"),
            }];
            let _ = dialog.SetFileTypes(&filters);
            if let Ok(opts) = dialog.GetOptions() {
                let _ = dialog.SetOptions(
                    opts | FOS_ALLOWMULTISELECT | FOS_FILEMUSTEXIST | FOS_FORCEFILESYSTEM,
                );
            }
            if dialog.Show(None).is_ok() {
                if let Ok(arr) = dialog.GetResults() {
                    if let Ok(count) = arr.GetCount() {
                        for i in 0..count {
                            if let Ok(item) = arr.GetItemAt(i) {
                                if let Ok(pwstr) = item.GetDisplayName(SIGDN_FILESYSPATH) {
                                    if let Ok(s) = pwstr.to_string() {
                                        results.push(s);
                                    }
                                    CoTaskMemFree(Some(pwstr.0 as *const _));
                                }
                            }
                        }
                    }
                }
            }
        }

        if inited {
            CoUninitialize();
        }
    }
    results
}

/// Tauri-команда: открыть системный выбор фото и вернуть вложения в Base64 для Gemini API
#[tauri::command]
pub async fn gemini_pick_images() -> Result<Vec<GeminiImageAttachment>, String> {
    #[cfg(windows)]
    let paths = tauri::async_runtime::spawn_blocking(pick_image_files_dialog)
        .await
        .map_err(|e| format!("Dialog task failed: {e}"))?;
    #[cfg(not(windows))]
    let paths: Vec<String> = Vec::new();

    let en = crate::i18n::runtime_is_en();
    let mut out = Vec::new();
    for raw in paths.into_iter().take(MAX_ATTACHMENTS_PER_MSG) {
        let path = Path::new(&raw);
        let Some(mime) = infer_image_mime(path) else {
            continue;
        };
        let Ok(meta) = fs::metadata(path) else {
            continue;
        };
        if meta.len() == 0 || meta.len() as usize > MAX_ATTACHMENT_BYTES {
            return Err(if en {
                "File is too large (15 MB limit per image)"
            } else {
                "Файл слишком большой (лимит 15 МБ на одно фото)"
            }
            .to_string());
        }
        let bytes = fs::read(path).map_err(|e| {
            if en {
                format!("Failed to read file: {e}")
            } else {
                format!("Не удалось прочитать файл: {e}")
            }
        })?;
        let name = path
            .file_name()
            .and_then(|n| n.to_str())
            .map(str::to_string);
        out.push(GeminiImageAttachment {
            mime_type: mime.to_string(),
            data_base64: BASE64.encode(&bytes),
            name,
        });
    }

    Ok(out)
}

/// Tauri-команда: прочитать картинку из буфера обмена Windows в Base64 PNG для Gemini API
#[tauri::command]
pub fn gemini_read_clipboard_image() -> Result<Option<GeminiImageAttachment>, String> {
    let en = crate::i18n::runtime_is_en();
    let Some(png_bytes) = crate::modules::clipboard::win32::read_clipboard_image_png_now()? else {
        return Ok(None);
    };
    if png_bytes.len() > MAX_ATTACHMENT_BYTES {
        return Err(if en {
            "Clipboard image is too large (15 MB limit)"
        } else {
            "Изображение в буфере слишком большое (лимит 15 МБ)"
        }
        .to_string());
    }
    Ok(Some(GeminiImageAttachment {
        mime_type: "image/png".to_string(),
        data_base64: BASE64.encode(&png_bytes),
        name: Some("clipboard.png".to_string()),
    }))
}
