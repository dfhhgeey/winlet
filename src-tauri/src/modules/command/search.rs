use crate::settings::AppConfig;
use serde::Serialize;
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::{AppHandle, Manager};

/// Элемент выдачи поиска программ и файлов в командной строке
#[derive(Debug, Clone, Serialize)]
pub struct CommandSearchItem {
    /// "app" | "file"
    pub kind: String,
    pub name: String,
    pub path: String,
    pub subtitle: String,
}

#[derive(Debug, Clone)]
struct IndexedApp {
    name: String,
    name_lower: String,
    keywords_lower: String,
    path: String,
    subtitle: String,
}

/// Ленивый кэш индекса установленных программ (заполняется только при первом поиске)
#[derive(Default)]
pub struct AppIndexState {
    apps: Mutex<Option<(bool, Vec<IndexedApp>)>>,
}

fn collect_start_menu_links(
    dir: &Path,
    depth: usize,
    out: &mut Vec<IndexedApp>,
    seen: &mut HashSet<String>,
    en: bool,
) {
    if depth > 4 {
        return;
    }
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            collect_start_menu_links(&path, depth + 1, out, seen, en);
            continue;
        }
        let ext = path
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| e.to_ascii_lowercase())
            .unwrap_or_default();
        if ext != "lnk" && ext != "exe" && ext != "url" {
            continue;
        }
        let Some(stem) = path.file_stem().and_then(|s| s.to_str()) else {
            continue;
        };
        let lower_stem = stem.to_lowercase();
        // Пропускаем служебные ярлыки удаления и справок
        if lower_stem.contains("uninstall")
            || lower_stem.contains("удалить")
            || lower_stem.contains("деинстал")
            || lower_stem.contains("readme")
            || lower_stem.contains("help")
        {
            continue;
        }
        if !seen.insert(lower_stem.clone()) {
            continue;
        }
        let full = path.to_string_lossy().to_string();
        let parent_name = path
            .parent()
            .and_then(|p| p.file_name())
            .and_then(|n| n.to_str())
            .unwrap_or(if en { "App" } else { "Приложение" })
            .to_string();

        out.push(IndexedApp {
            name: stem.to_string(),
            name_lower: lower_stem,
            keywords_lower: parent_name.to_lowercase(),
            path: full,
            subtitle: if en {
                format!("App · {parent_name}")
            } else {
                format!("Приложение · {parent_name}")
            },
        });
    }
}

fn build_app_index(app: &AppHandle, en: bool) -> Vec<IndexedApp> {
    let mut out = Vec::new();
    let mut seen = HashSet::new();

    // 1. Встроенные системные утилиты Windows (с русскими и английскими синонимами)
    let builtins: &[(&str, &str, &str, &str)] = &[
        ("Блокнот", "Notepad", "notepad блокнот заметки text", "notepad.exe"),
        ("Калькулятор", "Calculator", "calc calculator калькулятор", "calc.exe"),
        ("Проводник", "File Explorer", "explorer проводник файлы папки", "explorer.exe"),
        ("Диспетчер задач", "Task Manager", "taskmgr task manager диспетчер задач", "taskmgr.exe"),
        ("Параметры Windows", "Windows Settings", "settings параметры настройки windows", "ms-settings:"),
        ("Панель управления", "Control Panel", "control panel панель управления", "control.exe"),
        ("PowerShell", "PowerShell", "powershell pwsh терминал консоль", "powershell.exe"),
        ("Командная строка (CMD)", "Command Prompt (CMD)", "cmd командная строка консоль", "cmd.exe"),
        ("Paint", "Paint", "mspaint paint рисование", "mspaint.exe"),
    ];
    for (ru_name, en_name, kw, cmd) in builtins {
        let name = if en { *en_name } else { *ru_name };
        seen.insert(name.to_lowercase());
        out.push(IndexedApp {
            name: name.to_string(),
            name_lower: name.to_lowercase(),
            keywords_lower: (*kw).to_string(),
            path: (*cmd).to_string(),
            subtitle: if en {
                "Windows System App".to_string()
            } else {
                "Системное приложение Windows".to_string()
            },
        });
    }

    // 2. Закреплённые ярлыки из Win Island
    if let Some(cfg_state) = app.try_state::<Mutex<AppConfig>>() {
        if let Ok(cfg) = cfg_state.lock() {
            for sc in &cfg.shortcuts {
                let low = sc.name.to_lowercase();
                if seen.insert(low.clone()) {
                    out.push(IndexedApp {
                        name: sc.name.clone(),
                        name_lower: low,
                        keywords_lower: sc.path.to_lowercase(),
                        path: sc.path.clone(),
                        subtitle: if en {
                            "Win Island Shortcut".to_string()
                        } else {
                            "Ярлык Win Island".to_string()
                        },
                    });
                }
            }
        }
    }

    // 3. Ярлыки меню «Пуск» текущего пользователя и всех пользователей
    if let Ok(appdata) = std::env::var("APPDATA") {
        let user_start = PathBuf::from(appdata)
            .join("Microsoft")
            .join("Windows")
            .join("Start Menu")
            .join("Programs");
        collect_start_menu_links(&user_start, 0, &mut out, &mut seen, en);
    }
    if let Ok(progdata) = std::env::var("ProgramData") {
        let common_start = PathBuf::from(progdata)
            .join("Microsoft")
            .join("Windows")
            .join("Start Menu")
            .join("Programs");
        collect_start_menu_links(&common_start, 0, &mut out, &mut seen, en);
    }

    out
}

fn score_match(name_lower: &str, keywords_lower: &str, q: &str) -> i32 {
    if name_lower == q {
        return 1000;
    }
    if name_lower.starts_with(q) {
        return 700 - (name_lower.len() as i32).min(200);
    }
    if name_lower
        .split(|c: char| !c.is_alphanumeric())
        .any(|word| word.starts_with(q))
    {
        return 520;
    }
    if name_lower.contains(q) {
        return 360;
    }
    if keywords_lower.contains(q) {
        return 180;
    }
    0
}

/// Быстрый ограниченный поиск файлов в основных папках пользователя (без фонового индексатора)
fn search_user_files(q: &str, limit: usize, en: bool) -> Vec<(i32, CommandSearchItem)> {
    let mut roots: Vec<(&str, PathBuf)> = Vec::new();
    if let Some(d) = dirs::desktop_dir() {
        roots.push((if en { "Desktop" } else { "Рабочий стол" }, d));
    }
    if let Some(d) = dirs::document_dir() {
        roots.push((if en { "Documents" } else { "Документы" }, d));
    }
    if let Some(d) = dirs::download_dir() {
        roots.push((if en { "Downloads" } else { "Загрузки" }, d));
    }
    if let Some(d) = dirs::picture_dir() {
        roots.push((if en { "Pictures" } else { "Изображения" }, d));
    }

    let mut matches: Vec<(i32, CommandSearchItem)> = Vec::new();
    let mut inspected: usize = 0;
    let max_inspect: usize = 1600;

    fn walk(
        dir: &Path,
        root_label: &str,
        depth: usize,
        q: &str,
        inspected: &mut usize,
        max_inspect: usize,
        en: bool,
        out: &mut Vec<(i32, CommandSearchItem)>,
    ) {
        if depth > 3 || *inspected >= max_inspect {
            return;
        }
        let Ok(entries) = fs::read_dir(dir) else {
            return;
        };
        for entry in entries.flatten() {
            if *inspected >= max_inspect {
                break;
            }
            *inspected += 1;
            let path = entry.path();
            let Some(name_os) = path.file_name() else {
                continue;
            };
            let name = name_os.to_string_lossy().to_string();
            if name.starts_with('.') || name.eq_ignore_ascii_case("desktop.ini") || name == "node_modules" {
                continue;
            }
            let lower = name.to_lowercase();
            let sc = score_match(&lower, "", q);
            if sc > 0 {
                let is_dir = path.is_dir();
                out.push((
                    sc + if is_dir { -20 } else { 0 },
                    CommandSearchItem {
                        kind: "file".to_string(),
                        name,
                        path: path.to_string_lossy().to_string(),
                        subtitle: if is_dir {
                            if en {
                                format!("Folder · {root_label}")
                            } else {
                                format!("Папка · {root_label}")
                            }
                        } else if en {
                            format!("File · {root_label}")
                        } else {
                            format!("Файл · {root_label}")
                        },
                    },
                ));
            }
            if path.is_dir() && depth < 3 {
                walk(&path, root_label, depth + 1, q, inspected, max_inspect, en, out);
            }
        }
    }

    for (label, root) in roots {
        walk(&root, label, 0, q, &mut inspected, max_inspect, en, &mut matches);
    }

    matches.sort_by(|a, b| b.0.cmp(&a.0));
    matches.truncate(limit);
    matches
}

/// Выполняет поиск программ и файлов по строке запроса
pub fn search_apps_and_files(app: &AppHandle, raw_query: &str) -> Vec<CommandSearchItem> {
    let en = crate::i18n::app_is_en(app);
    let trimmed = raw_query.trim();
    if trimmed.is_empty() {
        return Vec::new();
    }

    let (files_only, effective_q) = if let Some(rest) = trimmed
        .strip_prefix("файл ")
        .or_else(|| trimmed.strip_prefix("file "))
        .or_else(|| trimmed.strip_prefix("f "))
    {
        (true, rest.trim().to_lowercase())
    } else {
        (false, trimmed.to_lowercase())
    };

    if effective_q.is_empty() {
        return Vec::new();
    }

    let mut ranked: Vec<(i32, CommandSearchItem)> = Vec::new();

    if !files_only {
        let apps: Vec<IndexedApp> = if let Some(state) = app.try_state::<AppIndexState>() {
            let mut guard = state.apps.lock().unwrap_or_else(|e| e.into_inner());
            let need_rebuild = match guard.as_ref() {
                Some((cached_en, _)) => *cached_en != en,
                None => true,
            };
            if need_rebuild {
                *guard = Some((en, build_app_index(app, en)));
            }
            guard
                .as_ref()
                .map(|(_, v)| v.clone())
                .unwrap_or_default()
        } else {
            build_app_index(app, en)
        };

        for item in apps {
            let sc = score_match(&item.name_lower, &item.keywords_lower, &effective_q);
            if sc > 0 {
                ranked.push((
                    sc + 80, // Программы слегка приоритетнее файлов при равном совпадении
                    CommandSearchItem {
                        kind: "app".to_string(),
                        name: item.name,
                        path: item.path,
                        subtitle: item.subtitle,
                    },
                ));
            }
        }
    }

    if files_only || effective_q.chars().count() >= 2 {
        ranked.extend(search_user_files(&effective_q, if files_only { 10 } else { 6 }, en));
    }

    ranked.sort_by(|a, b| b.0.cmp(&a.0));
    ranked.truncate(10);
    ranked.into_iter().map(|(_, item)| item).collect()
}
