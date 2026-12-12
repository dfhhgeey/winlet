import { tr } from '../../core/i18n';
import type { ClipboardConfig, ClipboardEntry } from '../../core/types';
import { icons } from '../../ui/icons';

export interface ClipboardUiState {
  query: string;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Форматирует время создания записи для отображения в списке
function formatRelativeTime(createdAtSec: number): string {
  const diffSec = Math.max(0, Math.floor(Date.now() / 1000) - createdAtSec);
  if (diffSec < 60) return tr('только что', 'just now');
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} ${tr('мин назад', 'm ago')}`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} ${tr('ч назад', 'h ago')}`;

  const date = new Date(createdAtSec * 1000);
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `${dd}.${mm} ${hh}:${min}`;
}

function kindIcon(kind: ClipboardEntry['kind']): string {
  switch (kind) {
    case 'link':
      return icons.link(14);
    case 'image':
      return icons.image(14);
    case 'video':
      return icons.video(14);
    default:
      return icons.fileText(14);
  }
}

function kindLabel(kind: ClipboardEntry['kind']): string {
  switch (kind) {
    case 'link':
      return tr('Ссылка', 'Link');
    case 'image':
      return tr('Картинка', 'Image');
    case 'video':
      return tr('Запись экрана', 'Recording');
    default:
      return tr('Текст', 'Text');
  }
}

// Отрисовывает вкладку «Буфер» с поиском, фильтрацией, закреплением и вставкой по клику
export function renderClipboardTab(
  entries: ClipboardEntry[],
  cfg: ClipboardConfig,
  ui: ClipboardUiState,
): string {
  const query = ui.query.trim().toLowerCase();

  // Закреплённые всегда держим выше остальных с сохранением свежести внутри групп
  const ordered = [
    ...entries.filter((e) => e.pinned),
    ...entries.filter((e) => !e.pinned),
  ];

  const filtered = query
    ? ordered.filter(
        (item) =>
          item.preview.toLowerCase().includes(query) ||
          (item.text && item.text.toLowerCase().includes(query)),
      )
    : ordered;

  const listHtml =
    filtered.length === 0
      ? `
        <div class="clipboard-empty">
          <div class="clipboard-empty-icon">${icons.clipboard(22)}</div>
          <div class="clipboard-empty-title">
            ${entries.length === 0 ? tr('История буфера пока пуста', 'Clipboard history is empty') : tr('Ничего не найдено', 'Nothing found')}
          </div>
          <div class="clipboard-empty-sub">
            ${
              entries.length === 0
                ? tr('Скопируйте текст, ссылку или картинку — запись сразу появится здесь. Пароли не сохраняются.', 'Copy any text, link, or image and it will appear here. Passwords are excluded.')
                : tr('Попробуйте изменить поисковый запрос.', 'Try a different search query.')
            }
          </div>
        </div>
      `
      : filtered
          .map((item) => {
            const isVisual = item.kind === 'image' || item.kind === 'video';
            const bodyHtml = isVisual
              ? `
                <div class="clipboard-image-row">
                  ${
                    item.thumbnail
                      ? `<img class="clipboard-thumb" src="${item.thumbnail}" alt="" />`
                      : ''
                  }
                  <div class="clipboard-item-text-wrap">
                    <div class="clipboard-item-preview">${escapeHtml(item.preview)}</div>
                    <div class="clipboard-item-meta">
                      <span>${kindLabel(item.kind)}</span>
                      <span>·</span>
                      <span>${formatRelativeTime(item.created_at)}</span>
                      ${item.pinned ? `<span class="clipboard-pin-tag">${tr('Закреплено', 'Pinned')}</span>` : ''}
                    </div>
                  </div>
                </div>
              `
              : `
                <div class="clipboard-item-text-wrap">
                  <div class="clipboard-item-preview ${item.kind === 'link' ? 'is-link' : ''}">${escapeHtml(item.preview)}</div>
                  <div class="clipboard-item-meta">
                    <span>${kindLabel(item.kind)}</span>
                    <span>·</span>
                    <span>${formatRelativeTime(item.created_at)}</span>
                    ${item.pinned ? `<span class="clipboard-pin-tag">${tr('Закреплено', 'Pinned')}</span>` : ''}
                  </div>
                </div>
              `;

            const openFileBtn =
              item.kind === 'video' && item.file_path
                ? `
                  <button
                    type="button"
                    class="clipboard-act-btn is-open"
                    data-clipboard-open="${escapeHtml(item.file_path)}"
                    title="${tr('Открыть видеозапись', 'Open video recording')}"
                  >
                    ${icons.play(12)}
                  </button>
                `
                : '';

            return `
              <div
                class="clipboard-item ${item.pinned ? 'is-pinned' : ''}"
                data-clipboard-id="${escapeHtml(item.id)}"
                title="${item.kind === 'video' ? tr('Нажмите, чтобы вставить MP4-файл в активное окно', 'Click to paste MP4 file into active window') : tr('Нажмите, чтобы вставить в активное окно', 'Click to paste into active window')}"
              >
                <div class="clipboard-type-badge is-${item.kind}">
                  ${kindIcon(item.kind)}
                </div>
                <div class="clipboard-item-main">
                  ${bodyHtml}
                </div>
                <div class="clipboard-item-actions">
                  ${openFileBtn}
                  <button
                    type="button"
                    class="clipboard-act-btn ${item.pinned ? 'is-pinned' : ''}"
                    data-clipboard-pin="${escapeHtml(item.id)}"
                    title="${item.pinned ? tr('Открепить', 'Unpin') : tr('Закрепить', 'Pin')}"
                  >
                    ${item.pinned ? icons.pinOff(13) : icons.pin(13)}
                  </button>
                  <button
                    type="button"
                    class="clipboard-act-btn is-danger"
                    data-clipboard-delete="${escapeHtml(item.id)}"
                    title="${tr('Удалить запись', 'Delete item')}"
                  >
                    ${icons.trash(13)}
                  </button>
                </div>
              </div>
            `;
          })
          .join('');

  return `
    <div class="tab-panel tab-clipboard" data-tab="clipboard">
      <div class="clipboard-toolbar">
        <div class="clipboard-search-box">
          <span class="clipboard-search-icon">${icons.search(13)}</span>
          <input
            type="text"
            id="clipboard-search"
            class="clipboard-search-input"
            value="${escapeHtml(ui.query)}"
            placeholder="${tr('Поиск по истории', 'Search history')} (${entries.length}/${cfg.max_items})…"
            autocomplete="off"
          />
          ${
            ui.query
              ? `<button type="button" id="btn-clipboard-search-clear" class="clipboard-search-clear" title="${tr('Сбросить поиск', 'Clear search')}">${icons.close(12)}</button>`
              : ''
          }
        </div>

        <button
          type="button"
          id="btn-clipboard-notif-toggle"
          class="clipboard-tool-btn ${cfg.show_copy_notification ? 'is-active' : ''}"
          title="${tr('Показывать уведомление в пилюле при новом копировании', 'Show pill toast on new copy')}"
        >
          ${icons.bell(13)}
          <span>${tr('Уведомлять', 'Notify')}</span>
        </button>

        <button
          type="button"
          id="btn-clipboard-clear"
          class="clipboard-tool-btn is-danger"
          ${entries.length === 0 ? 'disabled' : ''}
          title="${tr('Удалить все незакреплённые записи', 'Clear all unpinned items')}"
        >
          ${icons.trash(13)}
          <span>${tr('Очистить всё', 'Clear all')}</span>
        </button>
      </div>

      <div class="clipboard-list">
        ${listHtml}
      </div>
    </div>
  `;
}
