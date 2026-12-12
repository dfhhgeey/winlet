use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::io::{BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::PathBuf;
use std::sync::{mpsc, Arc, Mutex};
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager, State};

pub const AGENTS_HOOK_PORT: u16 = 17825;

/// Активный статус ИИ-агента (Antigravity или OpenCode)
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct AgentStatusItem {
    /// `"antigravity" | "opencode"`
    pub agent: String,
    pub label: String,
    /// `"thinking" | "working" | "waiting" | "done" | "error" | "idle"`
    pub state: String,
    pub detail: String,
    pub cwd: Option<String>,
    pub updated_at: u64,
}

/// Запрос к пользователю на действие от ИИ-агента («Разрешить / Запретить / Выбрать»)
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AgentDecisionItem {
    pub id: String,
    pub agent: String,
    pub label: String,
    pub title: String,
    pub detail: String,
    /// `"approve" | "choice"`
    pub kind: String,
    pub options: Vec<String>,
    pub created_at: u64,
}

/// Запись журнала событий ИИ-агентов
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AgentHistoryItem {
    pub id: String,
    pub agent: String,
    pub label: String,
    pub summary: String,
    pub outcome: String,
    pub created_at: u64,
}

/// Снимок состояния модуля ИИ-агентов для фронтенда
#[derive(Debug, Clone, Serialize)]
pub struct AgentsSnapshotPayload {
    pub port: u16,
    pub active_agents: Vec<AgentStatusItem>,
    pub pending_decisions: Vec<AgentDecisionItem>,
    pub history: Vec<AgentHistoryItem>,
    pub opencode_plugin_installed: bool,
    pub opencode_plugin_path: String,
    pub antigravity_hook_cmd: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct AgentDecisionReply {
    /// `"allow" | "deny" | "select" | "cancel" | "timeout"`
    pub decision: String,
    pub selected: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct AgentToastEvent {
    pub agent: String,
    pub label: String,
    pub state: String,
    pub detail: String,
}

#[derive(Debug, Deserialize)]
struct IncomingStatusReq {
    #[serde(default)]
    agent: String,
    #[serde(default)]
    state: String,
    #[serde(default)]
    detail: String,
    #[serde(default)]
    message: String,
    #[serde(default)]
    title: String,
    #[serde(default)]
    cwd: Option<String>,
}

#[derive(Debug, Deserialize)]
struct IncomingDecisionReq {
    #[serde(default)]
    agent: String,
    #[serde(default)]
    title: String,
    #[serde(default)]
    detail: String,
    #[serde(default)]
    kind: String,
    #[serde(default)]
    options: Vec<String>,
    #[serde(default)]
    timeout_sec: Option<u64>,
}

struct AgentsInner {
    port: u16,
    agents: HashMap<String, AgentStatusItem>,
    pending: Vec<AgentDecisionItem>,
    waiters: HashMap<String, mpsc::Sender<AgentDecisionReply>>,
    history: Vec<AgentHistoryItem>,
}

impl Default for AgentsInner {
    fn default() -> Self {
        Self {
            port: AGENTS_HOOK_PORT,
            agents: HashMap::new(),
            pending: Vec::new(),
            waiters: HashMap::new(),
            history: Vec::new(),
        }
    }
}

#[derive(Default)]
pub struct AgentsBridgeState {
    inner: Arc<Mutex<AgentsInner>>,
}

fn now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn now_millis() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0)
}

/// Нормализует имя агента: поддерживаются Antigravity и OpenCode
fn normalize_agent_id(raw: &str) -> (String, String) {
    let lower = raw.trim().to_lowercase();
    if lower.contains("opencode") || lower.contains("open-code") || lower == "oc" {
        ("opencode".to_string(), "OpenCode".to_string())
    } else {
        ("antigravity".to_string(), "Antigravity".to_string())
    }
}

fn normalize_state(raw: &str) -> String {
    match raw.trim().to_lowercase().as_str() {
        "thinking" | "planning" => "thinking".to_string(),
        "working" | "running" | "busy" | "tool" | "editing" => "working".to_string(),
        "waiting" | "approval" | "permission" | "input" => "waiting".to_string(),
        "done" | "finished" | "completed" | "success" => "done".to_string(),
        "error" | "failed" => "error".to_string(),
        _ => "idle".to_string(),
    }
}

fn opencode_plugin_path() -> PathBuf {
    let home = dirs::home_dir().unwrap_or_else(|| PathBuf::from("."));
    home.join(".config")
        .join("opencode")
        .join("plugins")
        .join("win-island.js")
}

/// PowerShell 5.1 по умолчанию шлёт строки в Latin-1 (превращая кириллицу в ????),
/// поэтому в команде явно кодируем JSON в UTF-8 байты.
fn build_antigravity_hook_snippet(port: u16) -> String {
    let detail = crate::i18n::pick("Выполняет задачу", "Working on task");
    format!(
        r#"$b = [System.Text.Encoding]::UTF8.GetBytes('{{"agent":"antigravity","state":"working","detail":"{detail}"}}'); Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:{port}/hook/status" -ContentType "application/json; charset=utf-8" -Body $b"#
    )
}

/// Декодирует тело запроса как UTF-8 с запасным разбором CP1251 (если клиент отправил кириллицу в Win-1251)
fn decode_body_utf8_or_cp1251(bytes: &[u8]) -> String {
    if let Ok(s) = std::str::from_utf8(bytes) {
        return s.to_string();
    }
    let mut out = String::with_capacity(bytes.len());
    for &b in bytes {
        let ch = match b {
            0x00..=0x7F => b as char,
            0xA8 => 'Ё',
            0xB8 => 'ё',
            0xC0..=0xDF => char::from_u32(0x0410 + (b - 0xC0) as u32).unwrap_or('?'),
            0xE0..=0xFF => char::from_u32(0x0430 + (b - 0xE0) as u32).unwrap_or('?'),
            _ => ' ',
        };
        out.push(ch);
    }
    out
}

fn build_opencode_plugin_source(port: u16) -> String {
    let en = crate::i18n::runtime_is_en();
    let d_done_status = if en { "Task completed" } else { "Задача завершена" };
    let d_working = if en { "Working on task" } else { "Работает над задачей" };
    let d_idle = if en { "Ready, waiting for next prompt" } else { "Готово, ждёт следующего запроса" };
    let d_err = if en { "Session error" } else { "Ошибка сессии" };
    let d_tool = if en { "tool" } else { "инструмент" };
    let d_running = if en { "Running: " } else { "Выполняет: " };
    format!(
        r#"// Win Island — локальный хук-плагин для OpenCode (Этап 18)
// Автоматически отправляет статусы работы и запросы подтверждения на остров Win Island.
const BASE = "http://127.0.0.1:{port}";

async function postJson(path, body, timeoutMs = 4000) {{
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {{
    const res = await fetch(BASE + path, {{
      method: "POST",
      headers: {{ "Content-Type": "application/json" }},
      body: JSON.stringify(body),
      signal: ctrl.signal,
    }});
    if (!res.ok) return null;
    return await res.json();
  }} catch (_) {{
    return null;
  }} finally {{
    clearTimeout(timer);
  }}
}}

export const WinIslandPlugin = async ({{ directory }}) => {{
  return {{
    event: async ({{ event }}) => {{
      const type = event?.type || "";
      if (type === "session.status") {{
        const st = event?.properties?.status?.type || "working";
        await postJson("/hook/status", {{
          agent: "opencode",
          state: st === "idle" ? "done" : "working",
          detail: st === "idle" ? "{d_done_status}" : "{d_working}",
          cwd: directory,
        }});
      }} else if (type === "session.idle") {{
        await postJson("/hook/status", {{
          agent: "opencode",
          state: "done",
          detail: "{d_idle}",
          cwd: directory,
        }});
      }} else if (type === "session.error") {{
        await postJson("/hook/status", {{
          agent: "opencode",
          state: "error",
          detail: String(event?.properties?.error || "{d_err}"),
          cwd: directory,
        }});
      }}
    }},
    "tool.execute.before": async (input) => {{
      const toolName = input?.tool || "{d_tool}";
      await postJson("/hook/status", {{
        agent: "opencode",
        state: "working",
        detail: "{d_running}" + toolName,
        cwd: directory,
      }});
    }},
  }};
}};
"#
    )
}

fn build_snapshot(inner: &AgentsInner) -> AgentsSnapshotPayload {
    let now = now_secs();
    // Скрываем старые статусы «done/idle» старше 20 минут из активного списка
    let mut active_agents: Vec<AgentStatusItem> = inner
        .agents
        .values()
        .filter(|a| {
            let age = now.saturating_sub(a.updated_at);
            if matches!(a.state.as_str(), "working" | "thinking" | "waiting") {
                age < 1800
            } else {
                age < 600
            }
        })
        .cloned()
        .collect();
    active_agents.sort_by(|a, b| b.updated_at.cmp(&a.updated_at));

    let plugin_path = opencode_plugin_path();
    AgentsSnapshotPayload {
        port: inner.port,
        active_agents,
        pending_decisions: inner.pending.clone(),
        history: inner.history.clone(),
        opencode_plugin_installed: plugin_path.exists(),
        opencode_plugin_path: plugin_path.to_string_lossy().to_string(),
        antigravity_hook_cmd: build_antigravity_hook_snippet(inner.port),
    }
}

fn emit_agents_snapshot(app: &AppHandle, inner_arc: &Arc<Mutex<AgentsInner>>) {
    if let Ok(guard) = inner_arc.lock() {
        let snap = build_snapshot(&guard);
        let _ = app.emit("island:agents-updated", &snap);
    }
}

/// Запускает локальный loopback-сервер хуков (127.0.0.1:17825).
/// В простое заблокирован на accept() -> 0% CPU.
pub fn start_agents_hook_server(app: AppHandle) {
    let inner_arc = {
        let state = app.state::<AgentsBridgeState>();
        Arc::clone(&state.inner)
    };

    thread::spawn(move || {
        let listener = match TcpListener::bind(("127.0.0.1", AGENTS_HOOK_PORT))
            .or_else(|_| TcpListener::bind(("127.0.0.1", 0)))
        {
            Ok(l) => l,
            Err(err) => {
                eprintln!("Failed to bind AI agents hook server: {err}");
                return;
            }
        };

        if let Ok(addr) = listener.local_addr() {
            if let Ok(mut guard) = inner_arc.lock() {
                guard.port = addr.port();
            }
        }

        for stream_res in listener.incoming() {
            let Ok(stream) = stream_res else {
                continue;
            };
            let app_c = app.clone();
            let inner_c = Arc::clone(&inner_arc);
            thread::spawn(move || {
                handle_hook_connection(stream, &app_c, &inner_c);
            });
        }
    });
}

fn handle_hook_connection(
    mut stream: TcpStream,
    app: &AppHandle,
    inner_arc: &Arc<Mutex<AgentsInner>>,
) {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(10)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(10)));

    let mut reader = BufReader::new(match stream.try_clone() {
        Ok(s) => s,
        Err(_) => return,
    });

    let mut header_bytes = Vec::with_capacity(512);
    let mut b = [0u8; 1];
    while header_bytes.len() < 8192 {
        match reader.read(&mut b) {
            Ok(0) => return,
            Ok(_) => {
                header_bytes.push(b[0]);
                if header_bytes.ends_with(b"\r\n\r\n") {
                    break;
                }
            }
            Err(_) => return,
        }
    }

    let header_str = String::from_utf8_lossy(&header_bytes);
    let mut lines = header_str.lines();
    let Some(req_line) = lines.next() else {
        return;
    };
    let mut parts = req_line.split_whitespace();
    let method = parts.next().unwrap_or("");
    let path = parts
        .next()
        .unwrap_or("/")
        .split('?')
        .next()
        .unwrap_or("/");

    let mut content_length = 0usize;
    for line in lines {
        if let Some((k, v)) = line.split_once(':') {
            if k.trim().eq_ignore_ascii_case("content-length") {
                content_length = v.trim().parse().unwrap_or(0);
            }
        }
    }

    if method == "GET" && (path == "/hook/health" || path == "/") {
        let port = inner_arc
            .lock()
            .map(|g| g.port)
            .unwrap_or(AGENTS_HOOK_PORT);
        let body = format!(
            r#"{{"ok":true,"app":"win-island","port":{port},"agents":["antigravity","opencode"]}}"#
        );
        write_json(&mut stream, "200 OK", &body);
        return;
    }

    if method != "POST" || content_length > 65_536 {
        write_json(&mut stream, "400 Bad Request", r#"{"ok":false}"#);
        return;
    }

    let mut body_buf = vec![0u8; content_length];
    if content_length > 0 && reader.read_exact(&mut body_buf).is_err() {
        return;
    }

    let body_text = decode_body_utf8_or_cp1251(&body_buf);

    match path {
        "/hook/status" => {
            let Ok(req) = serde_json::from_str::<IncomingStatusReq>(&body_text) else {
                write_json(
                    &mut stream,
                    "400 Bad Request",
                    r#"{"ok":false,"error":"invalid json"}"#,
                );
                return;
            };
            let (agent, label) = normalize_agent_id(&req.agent);
            let state = normalize_state(&req.state);
            let detail = if !req.detail.trim().is_empty() {
                req.detail.trim().to_string()
            } else if !req.message.trim().is_empty() {
                req.message.trim().to_string()
            } else if !req.title.trim().is_empty() {
                req.title.trim().to_string()
            } else {
                let en = crate::i18n::app_is_en(app);
                match state.as_str() {
                    "thinking" => if en { "Analyzing task…" } else { "Анализирует задачу…" },
                    "working" => if en { "Performing actions…" } else { "Выполняет действия…" },
                    "waiting" => if en { "Waiting for approval" } else { "Ждёт подтверждения" },
                    "done" => if en { "Task completed" } else { "Задача завершена" },
                    "error" => if en { "Execution error" } else { "Ошибка выполнения" },
                    _ => if en { "Idle" } else { "В ожидании" },
                }
                .to_string()
            };

            let item = AgentStatusItem {
                agent: agent.clone(),
                label: label.clone(),
                state: state.clone(),
                detail: detail.clone(),
                cwd: req.cwd,
                updated_at: now_secs(),
            };

            if let Ok(mut guard) = inner_arc.lock() {
                guard.agents.insert(agent.clone(), item);
                if matches!(state.as_str(), "done" | "error") {
                    guard.history.insert(
                        0,
                        AgentHistoryItem {
                            id: format!("hist_{}", now_millis()),
                            agent: agent.clone(),
                            label: label.clone(),
                            summary: detail.clone(),
                            outcome: state.clone(),
                            created_at: now_secs(),
                        },
                    );
                    if guard.history.len() > 25 {
                        guard.history.truncate(25);
                    }
                }
            }

            emit_agents_snapshot(app, inner_arc);

            if matches!(state.as_str(), "done" | "error") {
                let _ = app.emit(
                    "island:agent-toast",
                    AgentToastEvent {
                        agent,
                        label,
                        state,
                        detail,
                    },
                );
            }

            write_json(&mut stream, "200 OK", r#"{"ok":true}"#);
        }
        "/hook/decision" => {
            let Ok(req) = serde_json::from_str::<IncomingDecisionReq>(&body_text) else {
                write_json(
                    &mut stream,
                    "400 Bad Request",
                    r#"{"ok":false,"error":"invalid json"}"#,
                );
                return;
            };
            let (agent, label) = normalize_agent_id(&req.agent);
            let kind = if req.kind.eq_ignore_ascii_case("choice") && !req.options.is_empty() {
                "choice".to_string()
            } else {
                "approve".to_string()
            };
            let title = if req.title.trim().is_empty() {
                let en = crate::i18n::app_is_en(app);
                if kind == "choice" {
                    if en {
                        format!("{label}: choose an option")
                    } else {
                        format!("{label}: выберите вариант")
                    }
                } else if en {
                    format!("{label} requests permission")
                } else {
                    format!("{label} запрашивает разрешение")
                }
            } else {
                req.title.trim().to_string()
            };
            let detail = req.detail.trim().to_string();
            let timeout = Duration::from_secs(req.timeout_sec.unwrap_or(120).clamp(5, 300));
            let id = format!("dec_{}", now_millis());

            let decision_item = AgentDecisionItem {
                id: id.clone(),
                agent: agent.clone(),
                label: label.clone(),
                title: title.clone(),
                detail: detail.clone(),
                kind,
                options: req.options.into_iter().take(4).collect(),
                created_at: now_secs(),
            };

            let (tx, rx) = mpsc::channel::<AgentDecisionReply>();
            if let Ok(mut guard) = inner_arc.lock() {
                guard.pending.insert(0, decision_item.clone());
                guard.waiters.insert(id.clone(), tx);
                guard.agents.insert(
                    agent.clone(),
                    AgentStatusItem {
                        agent: agent.clone(),
                        label: label.clone(),
                        state: "waiting".to_string(),
                        detail: title.clone(),
                        cwd: None,
                        updated_at: now_secs(),
                    },
                );
            }

            emit_agents_snapshot(app, inner_arc);
            let _ = app.emit("island:agent-decision", &decision_item);

            // Блокирующее ожидание клика пользователя на острове (0% CPU)
            let reply = match rx.recv_timeout(timeout) {
                Ok(r) => r,
                Err(_) => {
                    if let Ok(mut guard) = inner_arc.lock() {
                        guard.pending.retain(|p| p.id != id);
                        guard.waiters.remove(&id);
                    }
                    emit_agents_snapshot(app, inner_arc);
                    AgentDecisionReply {
                        decision: "timeout".to_string(),
                        selected: None,
                    }
                }
            };

            let body = serde_json::to_string(&reply).unwrap_or_else(|_| r#"{"decision":"timeout"}"#.to_string());
            write_json(&mut stream, "200 OK", &body);
        }
        _ => {
            write_json(&mut stream, "404 Not Found", r#"{"ok":false}"#);
        }
    }
}

fn write_json(stream: &mut TcpStream, status: &str, body: &str) {
    let resp = format!(
        "HTTP/1.1 {status}\r\nContent-Type: application/json; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
    let _ = stream.write_all(resp.as_bytes());
    let _ = stream.flush();
}

#[tauri::command]
pub fn get_agents_state(state: State<'_, AgentsBridgeState>) -> AgentsSnapshotPayload {
    state
        .inner
        .lock()
        .map(|g| build_snapshot(&g))
        .unwrap_or_else(|_| build_snapshot(&AgentsInner::default()))
}

#[tauri::command]
pub fn resolve_agent_decision(
    app: AppHandle,
    state: State<'_, AgentsBridgeState>,
    id: String,
    decision: String,
    selected: Option<String>,
) -> AgentsSnapshotPayload {
    let snap = {
        let Ok(mut guard) = state.inner.lock() else {
            return build_snapshot(&AgentsInner::default());
        };
        let removed = guard
            .pending
            .iter()
            .position(|p| p.id == id)
            .map(|idx| guard.pending.remove(idx));

        if let Some(tx) = guard.waiters.remove(&id) {
            let _ = tx.send(AgentDecisionReply {
                decision: decision.clone(),
                selected: selected.clone(),
            });
        }

        if let Some(item) = removed {
            let en = crate::i18n::app_is_en(&app);
            let outcome_label = match decision.as_str() {
                "allow" => if en { "Allowed" } else { "Разрешено" }.to_string(),
                "deny" => if en { "Denied" } else { "Запрещено" }.to_string(),
                "select" => {
                    let sel = selected.clone().unwrap_or_default();
                    if en {
                        format!("Selected: {sel}")
                    } else {
                        format!("Выбрано: {sel}")
                    }
                }
                _ => if en { "Cancelled" } else { "Отменено" }.to_string(),
            };
            guard.history.insert(
                0,
                AgentHistoryItem {
                    id: format!("hist_{}", now_millis()),
                    agent: item.agent.clone(),
                    label: item.label.clone(),
                    summary: if item.detail.is_empty() {
                        item.title.clone()
                    } else {
                        format!("{} — {}", item.title, item.detail)
                    },
                    outcome: outcome_label.clone(),
                    created_at: now_secs(),
                },
            );
            if guard.history.len() > 25 {
                guard.history.truncate(25);
            }
            guard.agents.insert(
                item.agent.clone(),
                AgentStatusItem {
                    agent: item.agent,
                    label: item.label,
                    state: if decision == "deny" {
                        "idle".to_string()
                    } else {
                        "working".to_string()
                    },
                    detail: outcome_label,
                    cwd: None,
                    updated_at: now_secs(),
                },
            );
        }

        build_snapshot(&guard)
    };

    let _ = app.emit("island:agents-updated", &snap);
    snap
}

#[tauri::command]
pub fn install_opencode_plugin(
    app: AppHandle,
    state: State<'_, AgentsBridgeState>,
) -> Result<AgentsSnapshotPayload, String> {
    let port = state
        .inner
        .lock()
        .map(|g| g.port)
        .unwrap_or(AGENTS_HOOK_PORT);
    let en = crate::i18n::app_is_en(&app);
    let path = opencode_plugin_path();
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| {
            if en {
                format!("Failed to create plugin directory: {e}")
            } else {
                format!("Не удалось создать папку плагина: {e}")
            }
        })?;
    }
    fs::write(&path, build_opencode_plugin_source(port)).map_err(|e| {
        if en {
            format!("Failed to write OpenCode plugin: {e}")
        } else {
            format!("Не удалось записать плагин OpenCode: {e}")
        }
    })?;

    let snap = state
        .inner
        .lock()
        .map(|g| build_snapshot(&g))
        .unwrap_or_else(|_| build_snapshot(&AgentsInner::default()));
    let _ = app.emit("island:agents-updated", &snap);
    Ok(snap)
}

#[tauri::command]
pub fn uninstall_opencode_plugin(
    app: AppHandle,
    state: State<'_, AgentsBridgeState>,
) -> Result<AgentsSnapshotPayload, String> {
    let en = crate::i18n::app_is_en(&app);
    let path = opencode_plugin_path();
    if path.exists() {
        fs::remove_file(&path).map_err(|e| {
            if en {
                format!("Failed to remove OpenCode plugin: {e}")
            } else {
                format!("Не удалось удалить плагин OpenCode: {e}")
            }
        })?;
    }
    let snap = state
        .inner
        .lock()
        .map(|g| build_snapshot(&g))
        .unwrap_or_else(|_| build_snapshot(&AgentsInner::default()));
    let _ = app.emit("island:agents-updated", &snap);
    Ok(snap)
}

#[tauri::command]
pub fn clear_agents_history(
    app: AppHandle,
    state: State<'_, AgentsBridgeState>,
) -> AgentsSnapshotPayload {
    let snap = {
        let Ok(mut guard) = state.inner.lock() else {
            return build_snapshot(&AgentsInner::default());
        };
        guard.history.clear();
        guard
            .agents
            .retain(|_, a| matches!(a.state.as_str(), "working" | "thinking" | "waiting"));
        build_snapshot(&guard)
    };
    let _ = app.emit("island:agents-updated", &snap);
    snap
}
