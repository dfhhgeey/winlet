/// Мобильный веб-интерфейс (HTML/CSS/JS), отдаваемый телефону по локальной сети без внешних CDN
pub fn build_mobile_web_page(token: &str, host_label: &str) -> String {
    let safe_token = escape_js(token);
    let safe_host = escape_html(host_label);

    format!(
        r#"<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover" />
<title>Win Island — Обмен с ПК</title>
<style>
  :root {{
    --bg: #0b0c12;
    --card: #141722;
    --card-border: rgba(255,255,255,0.09);
    --text: #f3f6fc;
    --muted: #93a0b8;
    --accent: #60a5fa;
    --green: #34d399;
    --danger: #f87171;
  }}
  * {{ box-sizing: border-box; -webkit-tap-highlight-color: transparent; }}
  body {{
    margin: 0;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    background: var(--bg);
    color: var(--text);
    padding: 16px 14px 36px;
    max-width: 560px;
    margin-inline: auto;
  }}
  header {{
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    margin-bottom: 14px;
  }}
  .brand {{
    display: flex;
    align-items: center;
    gap: 9px;
  }}
  .pill-logo {{
    width: 34px;
    height: 18px;
    border-radius: 999px;
    background: #000;
    border: 1.5px solid var(--accent);
    box-shadow: 0 0 12px rgba(96,165,250,0.45);
  }}
  h1 {{ font-size: 17px; margin: 0; font-weight: 700; }}
  .host {{ font-size: 11.5px; color: var(--muted); }}
  .status-dot {{
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 11.5px;
    color: var(--green);
    background: rgba(52,211,153,0.12);
    border: 1px solid rgba(52,211,153,0.28);
    padding: 4px 10px;
    border-radius: 999px;
  }}
  .status-dot::before {{
    content: "";
    width: 7px;
    height: 7px;
    border-radius: 999px;
    background: var(--green);
  }}
  .card {{
    background: var(--card);
    border: 1px solid var(--card-border);
    border-radius: 16px;
    padding: 14px;
    margin-bottom: 12px;
  }}
  .card-title {{
    font-size: 12.5px;
    font-weight: 600;
    color: var(--muted);
    margin: 0 0 10px;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }}
  .upload-row {{
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 9px;
    margin-bottom: 10px;
  }}
  .btn {{
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    border: 1px solid var(--card-border);
    background: rgba(255,255,255,0.06);
    color: var(--text);
    border-radius: 12px;
    padding: 12px 12px;
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
    text-decoration: none;
    transition: transform 100ms ease, background 150ms ease;
  }}
  .btn:active {{ transform: scale(0.97); }}
  .btn-primary {{
    background: rgba(96,165,250,0.2);
    border-color: rgba(96,165,250,0.45);
    color: #dbeafe;
  }}
  .btn-photo {{
    background: rgba(52,211,153,0.16);
    border-color: rgba(52,211,153,0.38);
    color: #d1fae5;
  }}
  .btn-sm {{
    padding: 7px 11px;
    font-size: 12.5px;
    border-radius: 9px;
  }}
  .text-box {{
    width: 100%;
    min-height: 68px;
    resize: vertical;
    background: rgba(0,0,0,0.32);
    border: 1px solid var(--card-border);
    border-radius: 12px;
    padding: 10px 12px;
    color: var(--text);
    font-family: inherit;
    font-size: 14px;
    outline: none;
    margin-bottom: 8px;
  }}
  .text-box:focus {{ border-color: var(--accent); }}
  .progress-wrap {{
    display: none;
    margin-top: 8px;
    background: rgba(255,255,255,0.08);
    border-radius: 999px;
    height: 8px;
    overflow: hidden;
  }}
  .progress-bar {{
    height: 100%;
    width: 0%;
    background: linear-gradient(90deg, var(--accent), var(--green));
    transition: width 120ms linear;
  }}
  .upload-msg {{
    font-size: 12.5px;
    color: var(--muted);
    margin-top: 6px;
    min-height: 16px;
  }}
  .feed {{
    display: flex;
    flex-direction: column;
    gap: 9px;
  }}
  .item {{
    background: rgba(255,255,255,0.035);
    border: 1px solid var(--card-border);
    border-radius: 13px;
    padding: 11px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }}
  .item-top {{
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-size: 11.5px;
    color: var(--muted);
  }}
  .badge {{
    padding: 2px 7px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 600;
  }}
  .badge-pc {{ background: rgba(96,165,250,0.18); color: #93c5fd; }}
  .badge-phone {{ background: rgba(52,211,153,0.18); color: #6ee7b7; }}
  .item-title {{
    font-size: 14px;
    font-weight: 600;
    word-break: break-word;
  }}
  .item-text {{
    font-size: 13.5px;
    line-height: 1.45;
    white-space: pre-wrap;
    word-break: break-word;
    color: #e2e8f0;
  }}
  .item-img {{
    width: 100%;
    max-height: 240px;
    object-fit: cover;
    border-radius: 10px;
    border: 1px solid var(--card-border);
  }}
  .item-actions {{
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }}
  .empty {{
    text-align: center;
    color: var(--muted);
    font-size: 13px;
    padding: 18px 8px;
  }}
</style>
</head>
<body>
  <header>
    <div class="brand">
      <div class="pill-logo"></div>
      <div>
        <h1>Win Island</h1>
        <div class="host">{safe_host}</div>
      </div>
    </div>
    <span class="status-dot" id="conn-status">В сети</span>
  </header>

  <section class="card">
    <div class="card-title">Отправить на ПК</div>
    <div class="upload-row">
      <label class="btn btn-photo">
        📷 Фото / Видео
        <input type="file" id="inp-photo" accept="image/*,video/*" multiple hidden />
      </label>
      <label class="btn btn-primary">
        📁 Любые файлы
        <input type="file" id="inp-file" multiple hidden />
      </label>
    </div>
    <textarea id="inp-text" class="text-box" placeholder="Введите текст или вставьте ссылку для ПК…"></textarea>
    <button type="button" class="btn btn-primary" id="btn-send-text" style="width:100%">Отправить текст на ПК</button>
    <div class="progress-wrap" id="prog-wrap"><div class="progress-bar" id="prog-bar"></div></div>
    <div class="upload-msg" id="upload-msg"></div>
  </section>

  <section class="card">
    <div class="card-title">Общая лента (ПК ↔ Телефон)</div>
    <div class="feed" id="feed"><div class="empty">Пока пусто. Отправьте файл, фото или текст с ПК или телефона.</div></div>
  </section>

<script>
const TOKEN = "{safe_token}";
const feedEl = document.getElementById('feed');
const msgEl = document.getElementById('upload-msg');
const progWrap = document.getElementById('prog-wrap');
const progBar = document.getElementById('prog-bar');
const textEl = document.getElementById('inp-text');
const connEl = document.getElementById('conn-status');

function esc(s) {{
  return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}}

function fmtSize(b) {{
  if (!b) return '';
  if (b < 1024) return b + ' Б';
  if (b < 1048576) return (b/1024).toFixed(1) + ' КБ';
  return (b/1048576).toFixed(1) + ' МБ';
}}

function setStatus(txt, isErr) {{
  msgEl.textContent = txt;
  msgEl.style.color = isErr ? '#f87171' : '#93c5fd';
}}

async function uploadFiles(fileList) {{
  const files = Array.from(fileList || []);
  if (!files.length) return;
  progWrap.style.display = 'block';
  for (let i = 0; i < files.length; i++) {{
    const f = files[i];
    setStatus('Отправка ' + (i+1) + '/' + files.length + ': ' + f.name + '…');
    await new Promise((resolve) => {{
      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/upload?t=' + encodeURIComponent(TOKEN) + '&name=' + encodeURIComponent(f.name));
      xhr.upload.onprogress = (e) => {{
        if (e.lengthComputable) {{
          progBar.style.width = Math.round((e.loaded / e.total) * 100) + '%';
        }}
      }};
      xhr.onload = () => {{
        if (xhr.status >= 200 && xhr.status < 300) {{
          setStatus('Отправлено на ПК: ' + f.name);
        }} else {{
          setStatus('Ошибка отправки: ' + (xhr.responseText || xhr.status), true);
        }}
        resolve();
      }};
      xhr.onerror = () => {{
        setStatus('Нет связи с ПК', true);
        resolve();
      }};
      xhr.send(f);
    }});
  }}
  setTimeout(() => {{ progWrap.style.display = 'none'; progBar.style.width = '0%'; }}, 700);
  await loadFeed();
}}

document.getElementById('inp-photo').addEventListener('change', (e) => {{
  uploadFiles(e.target.files);
  e.target.value = '';
}});

document.getElementById('inp-file').addEventListener('change', (e) => {{
  uploadFiles(e.target.files);
  e.target.value = '';
}});

document.getElementById('btn-send-text').addEventListener('click', async () => {{
  const text = textEl.value.trim();
  if (!text) return;
  setStatus('Отправка текста…');
  try {{
    const res = await fetch('/api/text?t=' + encodeURIComponent(TOKEN), {{
      method: 'POST',
      headers: {{ 'Content-Type': 'text/plain; charset=utf-8' }},
      body: text,
    }});
    if (res.ok) {{
      textEl.value = '';
      setStatus('Текст отправлен на ПК');
      await loadFeed();
    }} else {{
      setStatus('Ошибка: ' + res.status, true);
    }}
  }} catch (err) {{
    setStatus('Нет связи с ПК', true);
  }}
}});

async function copyText(str) {{
  try {{
    await navigator.clipboard.writeText(str);
    setStatus('Скопировано в буфер телефона');
  }} catch (_) {{
    const ta = document.createElement('textarea');
    ta.value = str;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    setStatus('Скопировано в буфер телефона');
  }}
}}

let lastFeedJson = '';
async function loadFeed() {{
  try {{
    const res = await fetch('/api/items?t=' + encodeURIComponent(TOKEN));
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const items = await res.json();
    connEl.textContent = 'В сети';
    connEl.style.color = '#34d399';
    const sig = JSON.stringify(items);
    if (sig === lastFeedJson) return;
    lastFeedJson = sig;

    if (!items.length) {{
      feedEl.innerHTML = '<div class="empty">Пока пусто. Отправьте файл, фото или текст с ПК или телефона.</div>';
      return;
    }}

    feedEl.innerHTML = items.map((it) => {{
      const dirBadge = it.direction === 'from_pc'
        ? '<span class="badge badge-pc">С ПК</span>'
        : '<span class="badge badge-phone">С телефона</span>';
      const fileUrl = '/api/file/' + encodeURIComponent(it.id) + '?t=' + encodeURIComponent(TOKEN);
      let body = '';
      let actions = '';
      if (it.kind === 'photo') {{
        body = '<img class="item-img" src="' + fileUrl + '" alt="" loading="lazy" />' +
               '<div class="item-title">' + esc(it.name) + '</div>';
        actions = '<a class="btn btn-sm btn-primary" href="' + fileUrl + '&dl=1" download="' + esc(it.name) + '">⬇ Скачать фото</a>';
      }} else if (it.kind === 'file') {{
        body = '<div class="item-title">📄 ' + esc(it.name) + '</div>';
        actions = '<a class="btn btn-sm btn-primary" href="' + fileUrl + '&dl=1" download="' + esc(it.name) + '">⬇ Скачать (' + fmtSize(it.size_bytes) + ')</a>';
      }} else if (it.kind === 'link') {{
        const href = /^https?:\/\//i.test(it.text || '') ? it.text : ('https://' + (it.text || ''));
        body = '<div class="item-text">' + esc(it.text) + '</div>';
        actions = '<a class="btn btn-sm btn-primary" href="' + esc(href) + '" target="_blank" rel="noopener">↗ Открыть</a>' +
                  '<button type="button" class="btn btn-sm" data-copy="' + esc(it.text) + '">Копировать</button>';
      }} else {{
        body = '<div class="item-text">' + esc(it.text) + '</div>';
        actions = '<button type="button" class="btn btn-sm btn-primary" data-copy="' + esc(it.text) + '">Копировать текст</button>';
      }}
      return '<div class="item"><div class="item-top">' + dirBadge + '<span>' + fmtSize(it.size_bytes) + '</span></div>' + body + '<div class="item-actions">' + actions + '</div></div>';
    }}).join('');
  }} catch (_) {{
    connEl.textContent = 'Отключён';
    connEl.style.color = '#f87171';
  }}
}}

feedEl.addEventListener('click', (e) => {{
  const btn = e.target.closest('[data-copy]');
  if (btn) copyText(btn.getAttribute('data-copy') || '');
}});

loadFeed();
setInterval(loadFeed, 2200);
</script>
</body>
</html>"#
    )
}

fn escape_html(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}

fn escape_js(s: &str) -> String {
    s.replace('\\', "\\\\").replace('"', "\\\"")
}
