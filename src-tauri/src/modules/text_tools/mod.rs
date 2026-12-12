pub mod translate;

use crate::core::window::restore_previous_foreground;
use crate::modules::clipboard::add_text_to_history_silent;
use crate::modules::clipboard::win32::{
    read_clipboard_text_now, simulate_ctrl_v, write_text_to_clipboard,
};
use std::time::Duration;
use tauri::{AppHandle, State, WebviewWindow};
use translate::{TranslateResponse, TranslationServiceState};

/// Tauri-команда: перевести текст через настроенный провайдер (с кэшем и авто-направлением RU↔EN)
#[tauri::command]
pub async fn translate_text(
    service: State<'_, TranslationServiceState>,
    text: String,
    source_lang: String,
    target_lang: String,
) -> Result<TranslateResponse, String> {
    service.translate(text, source_lang, target_lang).await
}

/// Tauri-команда: скопировать результат редактора в буфер обмена и тихо сохранить в историю острова
#[tauri::command]
pub fn copy_text_to_clipboard(app: AppHandle, text: String) -> Result<(), String> {
    if text.is_empty() {
        return Err(
            crate::i18n::tr_app(&app, "Поле текста пустое", "Text field is empty").to_string(),
        );
    }
    write_text_to_clipboard(&text)?;
    add_text_to_history_silent(&app, text);
    Ok(())
}

/// Tauri-команда: прочитать текст из системного буфера обмена для кнопки «Вставить из буфера»
#[tauri::command]
pub fn read_system_clipboard_text() -> Result<Option<String>, String> {
    read_clipboard_text_now()
}

/// Tauri-команда: вставить результат из вкладки «Текст» в предыдущее активное окно (Ctrl+V)
#[tauri::command]
pub async fn paste_text_to_previous_window(
    app: AppHandle,
    window: WebviewWindow,
    text: String,
) -> Result<(), String> {
    if text.is_empty() {
        return Err(
            crate::i18n::tr_app(&app, "Поле текста пустое", "Text field is empty").to_string(),
        );
    }
    write_text_to_clipboard(&text)?;
    add_text_to_history_silent(&app, text);

    let app_clone = app.clone();
    let win_clone = window.clone();
    tauri::async_runtime::spawn_blocking(move || {
        restore_previous_foreground(&app_clone, &win_clone);
        std::thread::sleep(Duration::from_millis(60));
        simulate_ctrl_v()
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}
