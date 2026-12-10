import type { ChatConfig, ChatStatusPayload } from '../../core/types';
import { icons } from '../../ui/icons';

export interface ChatUiState {
  activeProviderId: string;
  statuses: Record<string, ChatStatusPayload>;
  feedback: { kind: 'info' | 'success' | 'error'; message: string } | null;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Отрисовывает вкладку «Чат»: подвкладки провайдеров, кнопки действий и контейнер под встроенный WebView2
export function renderChatTab(cfg: ChatConfig, ui: ChatUiState): string {
  const providers = cfg.providers;
  const active =
    providers.find((p) => p.id === ui.activeProviderId) ?? providers[0] ?? null;

  if (!active) {
    return `
      <div class="tab-panel tab-placeholder">
        <div class="placeholder-icon">${icons.chat(20)}</div>
        <h3 class="placeholder-title">Нет провайдеров чата</h3>
        <p class="placeholder-desc">Добавьте URL провайдеров в config.json (раздел chat.providers).</p>
      </div>
    `;
  }

  const st = ui.statuses[active.id];
  const statusKind = st?.status ?? 'idle';

  const subtabsHtml = providers
    .map((p) => {
      const pStatus = ui.statuses[p.id]?.status;
      const dotClass =
        pStatus === 'ready'
          ? 'is-ready'
          : pStatus === 'loading'
            ? 'is-loading'
            : pStatus === 'error'
              ? 'is-error'
              : '';
      return `
        <button
          type="button"
          class="chat-subtab-btn ${p.id === active.id ? 'is-active' : ''}"
          data-chat-provider="${escapeHtml(p.id)}"
          title="${escapeHtml(p.url)}"
        >
          ${dotClass ? `<span class="chat-subtab-dot ${dotClass}"></span>` : ''}
          <span>${escapeHtml(p.name)}</span>
        </button>
      `;
    })
    .join('');

  let hostInnerHtml: string;
  if (statusKind === 'error') {
    const errText =
      st?.message ||
      `Не удалось открыть ${active.name}. Проверьте подключение к сети или VPN.`;
    hostInnerHtml = `
      <div class="chat-host-state is-error">
        <div class="chat-host-icon is-error">${icons.alertTriangle(22)}</div>
        <div class="chat-host-title">${escapeHtml(active.name)} недоступен</div>
        <div class="chat-host-desc">${escapeHtml(errText)}</div>
        <div class="chat-host-actions">
          <button type="button" id="btn-chat-retry" class="chat-host-btn is-primary">
            ${icons.refresh(13)}
            <span>Повторить</span>
          </button>
          <button type="button" id="btn-chat-error-browser" class="chat-host-btn">
            ${icons.externalLink(13)}
            <span>Открыть в браузере</span>
          </button>
        </div>
      </div>
    `;
  } else if (statusKind === 'ready') {
    hostInnerHtml = `
      <div class="chat-host-state is-ready-bg">
        <div class="chat-host-sub">Открыт ${escapeHtml(active.name)}…</div>
      </div>
    `;
  } else {
    hostInnerHtml = `
      <div class="chat-host-state">
        <div class="chat-host-spinner">${icons.loader(20)}</div>
        <div class="chat-host-title">Загрузка ${escapeHtml(active.name)}…</div>
        <div class="chat-host-desc">Первый запуск создаёт изолированный профиль WebView2 — сессия и вход сохраняются между запусками.</div>
        <button type="button" id="btn-chat-error-browser" class="chat-host-btn">
          ${icons.externalLink(13)}
          <span>Открыть в браузере</span>
        </button>
      </div>
    `;
  }

  const feedbackHtml = ui.feedback
    ? `<span id="chat-toolbar-feedback" class="chat-feedback is-${ui.feedback.kind}">${escapeHtml(ui.feedback.message)}</span>`
    : `<span id="chat-toolbar-feedback" class="chat-feedback is-hidden"></span>`;

  return `
    <div class="tab-panel tab-chat" data-tab="chat">
      <div class="chat-toolbar">
        <div class="chat-subtabs" role="tablist">
          ${subtabsHtml}
        </div>

        <div class="chat-toolbar-right">
          ${feedbackHtml}
          <button
            type="button"
            id="btn-chat-new"
            class="chat-tool-btn"
            title="Новый чат (${escapeHtml(active.name)})"
          >
            ${icons.plus(13)}
            <span>Новый</span>
          </button>
          <button
            type="button"
            id="btn-chat-paste"
            class="chat-tool-btn"
            title="Вставить текст из буфера обмена в поле ввода чата"
          >
            ${icons.clipboardPaste(13)}
            <span>Вставить</span>
          </button>
          <button
            type="button"
            id="btn-chat-reload"
            class="chat-tool-icon-btn"
            title="Обновить страницу"
          >
            ${icons.refresh(13)}
          </button>
          <button
            type="button"
            id="btn-chat-browser"
            class="chat-tool-icon-btn"
            title="Открыть в браузере"
          >
            ${icons.externalLink(13)}
          </button>
        </div>
      </div>

      <div id="chat-webview-host" class="chat-webview-host" data-provider="${escapeHtml(active.id)}">
        ${hostInnerHtml}
      </div>
    </div>
  `;
}
