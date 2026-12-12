import { tr } from '../../core/i18n';
import {
  GEMINI_API_PROVIDER_ID,
  type ChatConfig,
  type ChatStatusPayload,
  type GeminiChatMessage,
  type GeminiImageAttachment,
} from '../../core/types';
import { icons } from '../../ui/icons';

export const GEMINI_MODELS: Array<{ id: string; label: string }> = [
  { id: 'gemini-4-hydrogen', label: 'Hydrogen' },
  { id: 'gemini-4-neon', label: 'Neon' },
  { id: 'gemini-4-carbon', label: 'Carbon' },
  { id: 'gemini-3.5-flash', label: '3.5 Flash' },
];

export interface ChatUiState {
  activeProviderId: string;
  statuses: Record<string, ChatStatusPayload>;
  feedback: { kind: 'info' | 'success' | 'error'; message: string } | null;
  geminiMessages: GeminiChatMessage[];
  geminiPendingImages: GeminiImageAttachment[];
  geminiDraft: string;
  geminiStreaming: boolean;
  geminiRequestId: string | null;
  geminiError: string | null;
  geminiModelMenuOpen: boolean;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Лёгкое и безопасное форматирование ответа модели (блоки кода, inline code, жирный, переносы) */
export function formatGeminiMessageHtml(raw: string): string {
  const segments = raw.split(/(```[\s\S]*?```)/g);
  return segments
    .map((seg) => {
      if (seg.startsWith('```') && seg.endsWith('```') && seg.length >= 6) {
        const inner = seg.slice(3, -3).replace(/^[a-zA-Z0-9_+-]+\r?\n/, '');
        return `<pre class="chat-gemini-code"><code>${escapeHtml(inner.trim())}</code></pre>`;
      }
      let safe = escapeHtml(seg);
      safe = safe.replace(/`([^`\n]+)`/g, '<code class="chat-gemini-inline-code">$1</code>');
      safe = safe.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
      safe = safe.replace(/\n/g, '<br>');
      return safe;
    })
    .join('');
}

/** Собирает весь диалог Gemini API в единый читаемый текст для копирования */
export function formatGeminiTranscript(messages: GeminiChatMessage[]): string {
  return messages
    .map((m) => {
      const author = m.role === 'user' ? tr('Вы', 'You') : 'Gemini';
      const parts: string[] = [];
      if (m.images && m.images.length > 0) {
        const names = m.images.map((img, i) => img.name || `photo_${i + 1}`).join(', ');
        parts.push(`[${tr('Фото', 'Images')}: ${names}]`);
      }
      if (m.text && m.text.trim().length > 0) {
        parts.push(m.text.trim());
      }
      if (parts.length === 0) return '';
      return `${author}:\n${parts.join('\n')}`;
    })
    .filter(Boolean)
    .join('\n\n');
}

export function renderGeminiMessagesHtml(ui: ChatUiState): string {
  if (ui.geminiMessages.length === 0) {
    return `
      <div class="chat-gemini-empty">
        <div class="chat-gemini-empty-icon">${icons.sparkles(20)}</div>
        <div class="chat-gemini-empty-title">${tr('Gemini API готов к работе', 'Gemini API is ready')}</div>
        <div class="chat-gemini-empty-desc">${tr('Задайте любой вопрос или прикрепите фото/скриншот — ответы приходят стримингом напрямую через ai.google.com без браузера.', 'Ask any question or attach a photo/screenshot — responses stream directly via ai.google.com with no browser.')}</div>
      </div>
    `;
  }

  return ui.geminiMessages
    .map((m, idx) => {
      const isUser = m.role === 'user';
      const isStreamingThis =
        !isUser && ui.geminiStreaming && idx === ui.geminiMessages.length - 1;
      const imagesHtml =
        m.images && m.images.length > 0
          ? `<div class="chat-gemini-msg-images">${m.images
              .map(
                (img) =>
                  `<img class="chat-gemini-msg-img" src="data:${escapeHtml(img.mime_type)};base64,${img.data_base64}" alt="${escapeHtml(img.name || tr('Фото', 'Photo'))}" title="${escapeHtml(img.name || tr('Фото', 'Photo'))}" />`,
              )
              .join('')}</div>`
          : '';
      const bodyHtml = m.text
        ? `<div class="chat-gemini-text">${formatGeminiMessageHtml(m.text)}</div>`
        : isStreamingThis
          ? '<div class="chat-gemini-text"><span class="chat-gemini-typing"><span></span><span></span><span></span></span></div>'
          : '';
      const hasCopyText = Boolean(m.text && m.text.trim().length > 0 && !isStreamingThis);
      return `
        <div class="chat-gemini-msg ${isUser ? 'is-user' : 'is-model'}">
          <div class="chat-gemini-bubble ${hasCopyText ? 'has-copy' : ''}">
            ${imagesHtml}
            ${bodyHtml}
            ${
              hasCopyText
                ? `<button type="button" class="chat-gemini-copy-btn" data-gemini-copy-idx="${idx}" title="${isUser ? tr('Копировать сообщение', 'Copy message') : tr('Копировать ответ', 'Copy reply')}">${icons.copy(11)}</button>`
                : ''
            }
          </div>
        </div>
      `;
    })
    .join('');
}

// Отрисовывает вкладку «Чат»: встроенный Gemini API и веб-провайдеры ChatGPT/Gemini/DeepSeek
export function renderChatTab(cfg: ChatConfig, ui: ChatUiState): string {
  const providers = cfg.providers;
  const hasApiKey = Boolean(cfg.gemini_api_key && cfg.gemini_api_key.trim().length > 0);
  const isGeminiApi = ui.activeProviderId === GEMINI_API_PROVIDER_ID;
  const active = isGeminiApi
    ? null
    : providers.find((p) => p.id === ui.activeProviderId) ?? providers[0] ?? null;

  const apiDotClass = ui.geminiStreaming
    ? 'is-loading'
    : hasApiKey
      ? 'is-ready'
      : '';

  const apiSubtabHtml = `
    <button
      type="button"
      class="chat-subtab-btn ${isGeminiApi ? 'is-active' : ''}"
      data-chat-provider="${GEMINI_API_PROVIDER_ID}"
      title="${tr('Прямой Gemini API (ai.google.com)', 'Direct Gemini API (ai.google.com)')}"
    >
      ${apiDotClass ? `<span class="chat-subtab-dot ${apiDotClass}"></span>` : ''}
      <span>Gemini API</span>
    </button>
  `;

  const webSubtabsHtml = providers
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
          class="chat-subtab-btn ${!isGeminiApi && active?.id === p.id ? 'is-active' : ''}"
          data-chat-provider="${escapeHtml(p.id)}"
          title="${escapeHtml(p.url)}"
        >
          ${dotClass ? `<span class="chat-subtab-dot ${dotClass}"></span>` : ''}
          <span>${escapeHtml(p.name)}</span>
        </button>
      `;
    })
    .join('');

  const feedbackHtml = ui.feedback
    ? `<span id="chat-toolbar-feedback" class="chat-feedback is-${ui.feedback.kind}">${escapeHtml(ui.feedback.message)}</span>`
    : `<span id="chat-toolbar-feedback" class="chat-feedback is-hidden"></span>`;

  if (isGeminiApi) {
    const activeModel = (cfg.gemini_model || 'gemini-4-hydrogen').trim();
    const baseModels = [...GEMINI_MODELS];
    if (!baseModels.some((m) => m.id === activeModel)) {
      const short = activeModel.replace(/^gemini-/i, '');
      baseModels.unshift({ id: activeModel, label: short.length > 14 ? `${short.slice(0, 13)}…` : short });
    }
    const matchedModel = baseModels.find((m) => m.id === activeModel);
    const shortRaw = activeModel.replace(/^gemini-/i, '');
    const activeLabel = matchedModel
      ? matchedModel.label
      : shortRaw.length > 11
        ? `${shortRaw.slice(0, 10)}…`
        : shortRaw;
    const modelOptionsHtml = baseModels.map(
      (m) => `
        <button
          type="button"
          class="chat-gemini-model-option ${activeModel === m.id ? 'is-active' : ''}"
          data-gemini-model="${escapeHtml(m.id)}"
          title="${escapeHtml(m.id)}"
          role="menuitemradio"
          aria-checked="${activeModel === m.id ? 'true' : 'false'}"
        >
          <span class="chat-gemini-model-opt-name">${escapeHtml(m.label)}</span>
          <span class="chat-gemini-model-opt-id">${escapeHtml(m.id)}</span>
        </button>
      `,
    ).join('');
    const modelPickerHtml = hasApiKey
      ? `
        <div class="chat-gemini-model-wrap">
          <button
            type="button"
            id="btn-chat-gemini-model-menu"
            class="chat-gemini-model-trigger ${ui.geminiModelMenuOpen ? 'is-open' : ''}"
            title="${tr('Модель Gemini', 'Gemini model')}: ${escapeHtml(activeModel)}"
            aria-expanded="${ui.geminiModelMenuOpen ? 'true' : 'false'}"
          >
            <span class="chat-gemini-model-label">${escapeHtml(activeLabel)}</span>
            ${icons.chevronDown(11)}
          </button>
          ${ui.geminiModelMenuOpen ? `<div class="chat-gemini-model-menu" role="menu">${modelOptionsHtml}</div>` : ''}
        </div>
      `
      : '';

    const pendingHtml =
      ui.geminiPendingImages.length > 0
        ? `
          <div class="chat-gemini-attachments" id="chat-gemini-attachments">
            ${ui.geminiPendingImages
              .map(
                (img, idx) => `
              <div class="chat-gemini-att-item" title="${escapeHtml(img.name || `${tr('Фото', 'Photo')} ${idx + 1}`)}">
                <img class="chat-gemini-att-thumb" src="data:${escapeHtml(img.mime_type)};base64,${img.data_base64}" alt="${escapeHtml(img.name || tr('Фото', 'Photo'))}" />
                <button type="button" class="chat-gemini-att-rm" data-gemini-rm-img="${idx}" title="${tr('Убрать фото', 'Remove image')}">×</button>
              </div>
            `,
              )
              .join('')}
          </div>
        `
        : '';

    const bodyHtml = !hasApiKey
      ? `
        <div class="chat-host-state">
          <div class="chat-host-icon is-key">${icons.sparkles(22)}</div>
          <div class="chat-host-title">${tr('Требуется ключ Gemini API', 'Gemini API key required')}</div>
          <div class="chat-host-desc">${tr('Добавьте API-ключ из Google AI Studio (ai.google.com) в Настройках — после этого чат будет работать напрямую и со стримингом.', 'Add your Google AI Studio API key (ai.google.com) in Settings to unlock native streaming chat.')}</div>
          <div class="chat-host-actions">
            <button type="button" id="btn-chat-open-settings" class="chat-host-btn is-primary">
              ${icons.settings(13)}
              <span>${tr('Указать ключ в Настройках', 'Set key in Settings')}</span>
            </button>
            <button type="button" id="btn-chat-get-key" class="chat-host-btn">
              ${icons.externalLink(13)}
              <span>${tr('Получить ключ (ai.google.com)', 'Get API key (ai.google.com)')}</span>
            </button>
          </div>
        </div>
      `
      : `
        <div class="chat-gemini-shell">
          <div class="chat-gemini-messages" id="chat-gemini-messages">
            ${renderGeminiMessagesHtml(ui)}
          </div>
          ${
            ui.geminiError
              ? `<div class="chat-gemini-error" id="chat-gemini-error">${escapeHtml(ui.geminiError)}</div>`
              : ''
          }
          ${pendingHtml}
          <div class="chat-gemini-composer">
            <button
              type="button"
              id="btn-chat-gemini-attach"
              class="chat-gemini-attach-btn"
              title="${tr('Прикрепить фото (PNG/JPG/WEBP) или вставьте Ctrl+V', 'Attach image (PNG/JPG/WEBP) or paste with Ctrl+V')}"
            >${icons.image(15)}</button>
            <textarea
              id="chat-gemini-input"
              class="chat-gemini-input"
              rows="1"
              placeholder="${tr('Спросить Gemini или вставить фото (Enter — отправить)…', 'Ask Gemini or paste an image (Enter to send)…')}"
            >${escapeHtml(ui.geminiDraft)}</textarea>
            ${
              ui.geminiStreaming
                ? `<button type="button" id="btn-chat-gemini-stop" class="chat-gemini-send-btn is-stop" title="${tr('Остановить', 'Stop')}">${icons.close(14)}</button>`
                : `<button type="button" id="btn-chat-gemini-send" class="chat-gemini-send-btn" title="${tr('Отправить (Enter)', 'Send (Enter)')}">${icons.send(14)}</button>`
            }
          </div>
        </div>
      `;

    return `
      <div class="tab-panel tab-chat" data-tab="chat">
        <div class="chat-toolbar">
          <div class="chat-subtabs" role="tablist">
            ${apiSubtabHtml}
            ${webSubtabsHtml}
          </div>

          <div class="chat-toolbar-right">
            ${feedbackHtml}
            ${modelPickerHtml}
            ${
              hasApiKey
                ? `
            <button
              type="button"
              id="btn-chat-copy-all"
              class="chat-tool-icon-btn ${ui.geminiMessages.length === 0 ? 'is-muted' : ''}"
              title="${tr('Копировать весь чат', 'Copy full chat')}"
            >
              ${icons.copy(13)}
            </button>
            `
                : ''
            }
            <button
              type="button"
              id="btn-chat-new"
              class="chat-tool-btn"
              title="${tr('Очистить переписку (Новый чат)', 'Clear conversation (New chat)')}"
            >
              ${icons.plus(13)}
              <span>${tr('Новый', 'New')}</span>
            </button>
            <button
              type="button"
              id="btn-chat-paste"
              class="chat-tool-btn"
              title="${tr('Вставить текст или фото из буфера', 'Paste text or image from clipboard')}"
            >
              ${icons.clipboardPaste(13)}
              <span>${tr('Вставить', 'Paste')}</span>
            </button>
            <button
              type="button"
              id="btn-chat-open-settings"
              class="chat-tool-icon-btn"
              title="${tr('Ключ Gemini API в Настройках', 'Gemini API key in Settings')}"
            >
              ${icons.settings(13)}
            </button>
          </div>
        </div>

        <div id="chat-webview-host" class="chat-webview-host is-native-gemini" data-provider="${GEMINI_API_PROVIDER_ID}">
          ${bodyHtml}
        </div>
      </div>
    `;
  }

  if (!active) {
    return `
      <div class="tab-panel tab-placeholder">
        <div class="placeholder-icon">${icons.chat(20)}</div>
        <h3 class="placeholder-title">${tr('Нет провайдеров чата', 'No chat providers')}</h3>
        <p class="placeholder-desc">${tr('Добавьте URL провайдеров в Настройках (раздел Ярлыки и Чат).', 'Add provider URLs in Settings (Apps & Chat section).')}</p>
      </div>
    `;
  }

  const st = ui.statuses[active.id];
  const statusKind = st?.status ?? 'idle';

  let hostInnerHtml: string;
  if (statusKind === 'error') {
    const errText =
      st?.message ||
      tr(
        `Не удалось открыть ${active.name}. Проверьте подключение к сети или VPN.`,
        `Could not open ${active.name}. Check your internet connection or VPN.`,
      );
    hostInnerHtml = `
      <div class="chat-host-state is-error">
        <div class="chat-host-icon is-error">${icons.alertTriangle(22)}</div>
        <div class="chat-host-title">${escapeHtml(active.name)} ${tr('недоступен', 'unavailable')}</div>
        <div class="chat-host-desc">${escapeHtml(errText)}</div>
        <div class="chat-host-actions">
          <button type="button" id="btn-chat-retry" class="chat-host-btn is-primary">
            ${icons.refresh(13)}
            <span>${tr('Повторить', 'Retry')}</span>
          </button>
          <button type="button" id="btn-chat-error-browser" class="chat-host-btn">
            ${icons.externalLink(13)}
            <span>${tr('Открыть в браузере', 'Open in browser')}</span>
          </button>
        </div>
      </div>
    `;
  } else if (statusKind === 'ready') {
    hostInnerHtml = `
      <div class="chat-host-state is-ready-bg">
        <div class="chat-host-sub">${tr('Открыт', 'Loaded')} ${escapeHtml(active.name)}…</div>
      </div>
    `;
  } else {
    hostInnerHtml = `
      <div class="chat-host-state">
        <div class="chat-host-spinner">${icons.loader(20)}</div>
        <div class="chat-host-title">${tr('Загрузка', 'Loading')} ${escapeHtml(active.name)}…</div>
        <div class="chat-host-desc">${tr('Первый запуск создаёт изолированный профиль WebView2 — сессия и вход сохраняются между запусками.', 'First launch creates an isolated WebView2 profile so your login session persists across restarts.')}</div>
        <button type="button" id="btn-chat-error-browser" class="chat-host-btn">
          ${icons.externalLink(13)}
          <span>${tr('Открыть в браузере', 'Open in browser')}</span>
        </button>
      </div>
    `;
  }

  return `
    <div class="tab-panel tab-chat" data-tab="chat">
      <div class="chat-toolbar">
        <div class="chat-subtabs" role="tablist">
          ${apiSubtabHtml}
          ${webSubtabsHtml}
        </div>

        <div class="chat-toolbar-right">
          ${feedbackHtml}
          <button
            type="button"
            id="btn-chat-new"
            class="chat-tool-btn"
            title="${tr('Новый чат', 'New chat')} (${escapeHtml(active.name)})"
          >
            ${icons.plus(13)}
            <span>${tr('Новый', 'New')}</span>
          </button>
          <button
            type="button"
            id="btn-chat-paste"
            class="chat-tool-btn"
            title="${tr('Вставить текст из буфера обмена в поле ввода чата', 'Paste clipboard text into chat input')}"
          >
            ${icons.clipboardPaste(13)}
            <span>${tr('Вставить', 'Paste')}</span>
          </button>
          <button
            type="button"
            id="btn-chat-reload"
            class="chat-tool-icon-btn"
            title="${tr('Обновить страницу', 'Reload page')}"
          >
            ${icons.refresh(13)}
          </button>
          <button
            type="button"
            id="btn-chat-browser"
            class="chat-tool-icon-btn"
            title="${tr('Открыть в браузере', 'Open in browser')}"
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
