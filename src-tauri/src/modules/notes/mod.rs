use crate::modules::clipboard::storage::now_secs;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::State;

/// Папка заметок
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NoteFolder {
    pub id: String,
    pub name: String,
}

/// Одна заметка с поддержкой HTML-форматирования и привязкой к папке
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NoteItem {
    pub id: String,
    pub folder_id: String,
    pub title: String,
    pub content_html: String,
    pub plain_preview: String,
    #[serde(default)]
    pub pinned: bool,
    pub updated_at: u64,
}

/// Полное хранилище вкладки «Заметки» (%APPDATA%\win-island\notes.json)
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NotesData {
    pub folders: Vec<NoteFolder>,
    pub notes: Vec<NoteItem>,
}

impl Default for NotesData {
    fn default() -> Self {
        let now = now_secs();
        let en = crate::i18n::is_en_code(&crate::i18n::default_app_language())
            || crate::i18n::runtime_is_en();
        Self {
            folders: vec![
                NoteFolder {
                    id: "general".to_string(),
                    name: if en { "General" } else { "Общее" }.to_string(),
                },
                NoteFolder {
                    id: "work".to_string(),
                    name: if en { "Work" } else { "Работа" }.to_string(),
                },
                NoteFolder {
                    id: "ideas".to_string(),
                    name: if en { "Ideas" } else { "Идеи" }.to_string(),
                },
            ],
            notes: vec![NoteItem {
                id: "welcome_note".to_string(),
                folder_id: "general".to_string(),
                title: if en { "Quick Note" } else { "Быстрая заметка" }.to_string(),
                content_html: if en {
                    "<div>Organize notes by folder, use <b>bold</b>, <i>italic</i>, checklists, and start a timer with a ring in the pill.</div>"
                } else {
                    "<div>Здесь можно вести заметки по папкам, использовать <b>жирный</b>, <i>курсив</i>, списки и запускать таймер с кольцом в пилюле.</div>"
                }
                .to_string(),
                plain_preview: if en {
                    "Organize notes by folder, use bold, italic, checklists..."
                } else {
                    "Здесь можно вести заметки по папкам, использовать жирный, курсив, списки..."
                }
                .to_string(),
                pinned: false,
                updated_at: now,
            }],
        }
    }
}

pub struct NotesState {
    data: Mutex<NotesData>,
}

impl Default for NotesState {
    fn default() -> Self {
        Self {
            data: Mutex::new(load_notes()),
        }
    }
}

fn notes_file_path() -> PathBuf {
    dirs::config_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("win-island")
        .join("notes.json")
}

fn load_notes() -> NotesData {
    let Ok(raw) = fs::read_to_string(notes_file_path()) else {
        let def = NotesData::default();
        let _ = save_notes_to_disk(&def);
        return def;
    };
    let mut parsed = serde_json::from_str::<NotesData>(&raw).unwrap_or_default();
    if parsed.folders.is_empty() {
        let en = crate::i18n::is_en_code(&crate::i18n::default_app_language())
            || crate::i18n::runtime_is_en();
        parsed.folders.push(NoteFolder {
            id: "general".to_string(),
            name: if en { "General" } else { "Общее" }.to_string(),
        });
    }
    parsed
}

fn save_notes_to_disk(data: &NotesData) -> Result<(), String> {
    let path = notes_file_path();
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Failed to create notes dir: {e}"))?;
    }
    let json = serde_json::to_string_pretty(data)
        .map_err(|e| format!("Failed to serialize notes: {e}"))?;
    fs::write(path, json).map_err(|e| format!("Failed to write notes.json: {e}"))?;
    Ok(())
}

#[tauri::command]
pub fn get_notes_data(state: State<'_, NotesState>) -> NotesData {
    state
        .data
        .lock()
        .map(|g| g.clone())
        .unwrap_or_default()
}

#[tauri::command]
pub fn save_notes_data(state: State<'_, NotesState>, data: NotesData) -> Result<(), String> {
    let mut guard = state
        .data
        .lock()
        .map_err(|_| "Failed to lock notes state".to_string())?;
    save_notes_to_disk(&data)?;
    *guard = data;
    Ok(())
}
