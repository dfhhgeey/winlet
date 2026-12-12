use crate::modules::clipboard::add_text_to_history_silent;
use crate::modules::phone::web_ui::build_mobile_web_page;
use crate::modules::phone::{
    is_image_ext, is_probable_url, now_secs, sanitize_filename, unique_target_path,
    PhoneReceivedEvent, PhoneTransferItem,
};
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::{BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;
use tauri::{AppHandle, Emitter};

/// Максимальный размер одного загружаемого с телефона файла (512 МБ)
const MAX_UPLOAD_BYTES: usize = 512 * 1024 * 1024;
const MAX_TEXT_BYTES: usize = 256 * 1024;

pub struct ServerContext {
    pub app: AppHandle,
    pub running: Arc<AtomicBool>,
    pub token: String,
    pub host_label: String,
    pub receive_dir: PathBuf,
    pub items: Arc<Mutex<Vec<PhoneTransferItem>>>,
}

/// Запускает цикл приёма HTTP-соединений в отдельном потоке (в простое заблокирован на accept() -> 0% CPU)
pub fn spawn_http_server(listener: TcpListener, ctx: Arc<ServerContext>) {
    thread::spawn(move || {
        for stream_res in listener.incoming() {
            if !ctx.running.load(Ordering::Relaxed) {
                break;
            }
            let Ok(stream) = stream_res else {
                continue;
            };
            let client_ctx = Arc::clone(&ctx);
            thread::spawn(move || {
                handle_connection(stream, &client_ctx);
            });
        }
    });
}

fn handle_connection(mut stream: TcpStream, ctx: &ServerContext) {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(30)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(30)));

    let mut reader = BufReader::new(match stream.try_clone() {
        Ok(s) => s,
        Err(_) => return,
    });

    // Читаем заголовки HTTP до \r\n\r\n (максимум 16 КБ)
    let mut header_bytes = Vec::with_capacity(1024);
    let mut byte_buf = [0u8; 1];
    while header_bytes.len() < 16_384 {
        match reader.read(&mut byte_buf) {
            Ok(0) => return,
            Ok(_) => {
                header_bytes.push(byte_buf[0]);
                if header_bytes.ends_with(b"\r\n\r\n") {
                    break;
                }
            }
            Err(_) => return,
        }
    }

    let header_str = String::from_utf8_lossy(&header_bytes);
    let mut lines = header_str.lines();
    let Some(request_line) = lines.next() else {
        return;
    };
    let mut parts = request_line.split_whitespace();
    let method = parts.next().unwrap_or("");
    let raw_target = parts.next().unwrap_or("/");

    let mut content_length: usize = 0;
    for line in lines {
        if let Some((k, v)) = line.split_once(':') {
            if k.trim().eq_ignore_ascii_case("content-length") {
                content_length = v.trim().parse().unwrap_or(0);
            }
        }
    }

    let (path, query_str) = raw_target.split_once('?').unwrap_or((raw_target, ""));
    let query = parse_query(query_str);

    // Проверка токена сессии для всех маршрутов
    if query.get("t").map(String::as_str) != Some(ctx.token.as_str()) {
        write_response(
            &mut stream,
            "403 Forbidden",
            "text/plain; charset=utf-8",
            b"Access denied: invalid session token. Scan the QR code on PC.",
            None,
        );
        return;
    }

    match (method, path) {
        ("GET", "/") => {
            let en = crate::i18n::app_is_en(&ctx.app);
            let html = build_mobile_web_page(&ctx.token, &ctx.host_label, en);
            write_response(
                &mut stream,
                "200 OK",
                "text/html; charset=utf-8",
                html.as_bytes(),
                None,
            );
        }
        ("GET", "/api/items") => {
            let list = ctx.items.lock().map(|g| g.clone()).unwrap_or_default();
            let body = serde_json::to_vec(&list).unwrap_or_else(|_| b"[]".to_vec());
            write_response(
                &mut stream,
                "200 OK",
                "application/json; charset=utf-8",
                &body,
                None,
            );
        }
        ("GET", p) if p.starts_with("/api/file/") => {
            let id = url_decode(&p["/api/file/".len()..]);
            let force_dl = query.get("dl").map(String::as_str) == Some("1");
            serve_shared_file(&mut stream, ctx, &id, force_dl);
        }
        ("POST", "/api/text") => {
            if content_length == 0 || content_length > MAX_TEXT_BYTES {
                write_response(
                    &mut stream,
                    "400 Bad Request",
                    "text/plain; charset=utf-8",
                    b"Invalid text length",
                    None,
                );
                return;
            }
            let mut body = vec![0u8; content_length];
            if reader.read_exact(&mut body).is_err() {
                return;
            }
            let text = String::from_utf8_lossy(&body).trim().to_string();
            if text.is_empty() {
                write_response(
                    &mut stream,
                    "400 Bad Request",
                    "text/plain; charset=utf-8",
                    b"Empty text",
                    None,
                );
                return;
            }

            let en = crate::i18n::app_is_en(&ctx.app);
            let is_link = is_probable_url(&text);
            let item = PhoneTransferItem {
                id: format!("ph_txt_{}", now_secs_millis()),
                direction: "from_phone".to_string(),
                kind: if is_link { "link" } else { "text" }.to_string(),
                name: if is_link {
                    if en { "Link from phone" } else { "Ссылка с телефона" }.to_string()
                } else {
                    if en { "Text from phone" } else { "Текст с телефона" }.to_string()
                },
                text: Some(text.clone()),
                file_path: None,
                size_bytes: text.len() as u64,
                created_at: now_secs(),
            };

            // Добавляем в историю буфера острова, чтобы текст не потерялся
            add_text_to_history_silent(&ctx.app, text.clone());
            push_item_and_notify(ctx, item);

            write_response(&mut stream, "200 OK", "application/json", b"{\"ok\":true}", None);
        }
        ("POST", "/api/upload") => {
            if content_length == 0 || content_length > MAX_UPLOAD_BYTES {
                write_response(
                    &mut stream,
                    "413 Payload Too Large",
                    "text/plain; charset=utf-8",
                    b"File empty or exceeds 512 MB limit",
                    None,
                );
                return;
            }
            let raw_name = query
                .get("name")
                .map(|s| url_decode(s))
                .unwrap_or_else(|| format!("phone_file_{}", now_secs()));
            let safe_name = sanitize_filename(&raw_name);
            let _ = fs::create_dir_all(&ctx.receive_dir);
            let target_path = unique_target_path(&ctx.receive_dir, &safe_name);

            let Ok(mut out_file) = File::create(&target_path) else {
                write_response(
                    &mut stream,
                    "500 Internal Server Error",
                    "text/plain; charset=utf-8",
                    b"Cannot create file on PC",
                    None,
                );
                return;
            };

            // Потоковая запись на диск чанками по 64 КБ (минимум RAM)
            let mut remaining = content_length;
            let mut buf = [0u8; 65_536];
            while remaining > 0 {
                let to_read = remaining.min(buf.len());
                match reader.read(&mut buf[..to_read]) {
                    Ok(0) => break,
                    Ok(n) => {
                        if out_file.write_all(&buf[..n]).is_err() {
                            let _ = fs::remove_file(&target_path);
                            return;
                        }
                        remaining -= n;
                    }
                    Err(_) => {
                        let _ = fs::remove_file(&target_path);
                        return;
                    }
                }
            }
            let _ = out_file.flush();
            let actual_size = fs::metadata(&target_path).map(|m| m.len()).unwrap_or(0);

            let ext = target_path
                .extension()
                .and_then(|e| e.to_str())
                .unwrap_or("");
            let kind = if is_image_ext(ext) { "photo" } else { "file" };
            let final_name = target_path
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or(&safe_name)
                .to_string();

            let item = PhoneTransferItem {
                id: format!("ph_file_{}", now_secs_millis()),
                direction: "from_phone".to_string(),
                kind: kind.to_string(),
                name: final_name,
                text: None,
                file_path: Some(target_path.to_string_lossy().to_string()),
                size_bytes: actual_size,
                created_at: now_secs(),
            };

            push_item_and_notify(ctx, item);
            write_response(&mut stream, "200 OK", "application/json", b"{\"ok\":true}", None);
        }
        _ => {
            write_response(
                &mut stream,
                "404 Not Found",
                "text/plain; charset=utf-8",
                b"Not found",
                None,
            );
        }
    }
}

fn push_item_and_notify(ctx: &ServerContext, item: PhoneTransferItem) {
    let event_payload = PhoneReceivedEvent {
        kind: item.kind.clone(),
        name: item.name.clone(),
        text: item.text.clone(),
        file_path: item.file_path.clone(),
    };
    let snapshot = {
        let Ok(mut guard) = ctx.items.lock() else {
            return;
        };
        guard.insert(0, item);
        if guard.len() > 60 {
            guard.truncate(60);
        }
        guard.clone()
    };
    let _ = ctx.app.emit("island:phone-updated", &snapshot);
    let _ = ctx.app.emit("island:phone-received", &event_payload);
}

fn serve_shared_file(stream: &mut TcpStream, ctx: &ServerContext, id: &str, force_dl: bool) {
    let found = ctx
        .items
        .lock()
        .ok()
        .and_then(|guard| guard.iter().find(|i| i.id == id).cloned());

    let Some(item) = found else {
        write_response(stream, "404 Not Found", "text/plain", b"Item not found", None);
        return;
    };
    let Some(path_str) = item.file_path else {
        write_response(stream, "404 Not Found", "text/plain", b"No file", None);
        return;
    };
    let path = Path::new(&path_str);
    let Ok(mut file) = File::open(path) else {
        write_response(stream, "404 Not Found", "text/plain", b"File missing", None);
        return;
    };
    let size = file.metadata().map(|m| m.len()).unwrap_or(0);
    let mime = guess_mime(path);
    let disposition = if force_dl {
        let safe = item.name.replace('"', "'");
        Some(format!("attachment; filename=\"{safe}\""))
    } else {
        None
    };

    let mut hdr = format!(
        "HTTP/1.1 200 OK\r\nContent-Type: {mime}\r\nContent-Length: {size}\r\nCache-Control: no-store\r\nConnection: close\r\n"
    );
    if let Some(disp) = disposition {
        hdr.push_str(&format!("Content-Disposition: {disp}\r\n"));
    }
    hdr.push_str("\r\n");

    if stream.write_all(hdr.as_bytes()).is_err() {
        return;
    }

    let mut buf = [0u8; 65_536];
    loop {
        match file.read(&mut buf) {
            Ok(0) => break,
            Ok(n) => {
                if stream.write_all(&buf[..n]).is_err() {
                    break;
                }
            }
            Err(_) => break,
        }
    }
    let _ = stream.flush();
}

fn write_response(
    stream: &mut TcpStream,
    status: &str,
    content_type: &str,
    body: &[u8],
    extra_header: Option<&str>,
) {
    let mut header = format!(
        "HTTP/1.1 {status}\r\nContent-Type: {content_type}\r\nContent-Length: {}\r\nCache-Control: no-store\r\nConnection: close\r\n",
        body.len()
    );
    if let Some(ex) = extra_header {
        header.push_str(ex);
        header.push_str("\r\n");
    }
    header.push_str("\r\n");
    let _ = stream.write_all(header.as_bytes());
    let _ = stream.write_all(body);
    let _ = stream.flush();
}

fn parse_query(q: &str) -> HashMap<String, String> {
    let mut map = HashMap::new();
    for pair in q.split('&') {
        if pair.is_empty() {
            continue;
        }
        if let Some((k, v)) = pair.split_once('=') {
            map.insert(k.to_string(), v.to_string());
        }
    }
    map
}

fn url_decode(s: &str) -> String {
    let bytes = s.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(hex) = std::str::from_utf8(&bytes[i + 1..i + 3]) {
                if let Ok(val) = u8::from_str_radix(hex, 16) {
                    out.push(val);
                    i += 3;
                    continue;
                }
            }
        } else if bytes[i] == b'+' {
            out.push(b' ');
            i += 1;
            continue;
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).to_string()
}

fn guess_mime(path: &Path) -> &'static str {
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_lowercase())
        .unwrap_or_default();
    match ext.as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "gif" => "image/gif",
        "bmp" => "image/bmp",
        "svg" => "image/svg+xml",
        "mp4" => "video/mp4",
        "webm" => "video/webm",
        "mp3" => "audio/mpeg",
        "wav" => "audio/wav",
        "pdf" => "application/pdf",
        "txt" | "md" | "log" => "text/plain; charset=utf-8",
        "json" => "application/json",
        "zip" => "application/zip",
        _ => "application/octet-stream",
    }
}

fn now_secs_millis() -> u128 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0)
}
