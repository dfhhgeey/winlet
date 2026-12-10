import type { PhoneStatusPayload, PhoneTransferItem } from '../../core/types';
import { icons } from '../../ui/icons';

export interface PhoneUiState {
  status: PhoneStatusPayload;
  busy: boolean;
  draftText: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatBytes(bytes: number): string {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} Б`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} КБ`;
  const mb = kb / 1024;
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} МБ`;
}

function itemKindIcon(kind: PhoneTransferItem['kind']): string {
  switch (kind) {
    case 'photo':
      return icons.image(13);
    case 'link':
      return icons.link(13);
    case 'text':
      return icons.fileText(13);
    default:
      return icons.upload(13);
  }
}

export function renderPhoneTab(ui: PhoneUiState): string {
  const { status, busy, draftText } = ui;
  const items = status.items;

  const qrBlock =
    status.running && status.qr_svg
      ? `
        <div class="phone-qr-card" title="Наведите камеру телефона для подключения">
          ${status.qr_svg}
        </div>
        <div class="phone-url-row">
          <span class="phone-url-text" title="${escapeHtml(status.url ?? '')}">${escapeHtml(`${status.lan_ip}:${status.port}`)}</span>
          <button type="button" class="phone-mini-btn" id="btn-phone-copy-url" title="Копировать адрес ссылки">
            ${icons.copy(12)}
          </button>
        </div>
      `
      : `
        <div class="phone-qr-placeholder">
          <div class="phone-qr-icon">${icons.qr(36)}</div>
          <div class="phone-qr-hint">Нажмите «Запустить», чтобы показать QR-код для телефона</div>
        </div>
      `;

  const feedHtml =
    items.length === 0
      ? `
        <div class="phone-feed-empty">
          <span>Лента обмена пуста</span>
          <small>Отправьте файл, фото или текст с ПК или отсканируйте QR-код с телефона</small>
        </div>
      `
      : items
          .map((it) => {
            const isPc = it.direction === 'from_pc';
            const dirLabel = isPc ? 'ПК → Телефон' : 'Телефон → ПК';
            const sizeStr = formatBytes(it.size_bytes);
            const mainText = it.kind === 'text' || it.kind === 'link' ? it.text ?? it.name : it.name;

            const actionBtns: string[] = [];
            if (it.kind === 'text' || it.kind === 'link') {
              actionBtns.push(
                `<button type="button" class="phone-item-btn" data-phone-copy-text="${escapeHtml(it.text ?? '')}" title="Копировать в буфер">${icons.copy(12)}</button>`,
              );
              if (it.kind === 'link' && it.text) {
                actionBtns.push(
                  `<button type="button" class="phone-item-btn" data-phone-open="${escapeHtml(it.text)}" title="Открыть ссылку">${icons.externalLink(12)}</button>`,
                );
              }
            } else if (it.file_path) {
              actionBtns.push(
                `<button type="button" class="phone-item-btn" data-phone-open="${escapeHtml(it.file_path)}" title="Открыть файл">${icons.externalLink(12)}</button>`,
              );
              actionBtns.push(
                `<button type="button" class="phone-item-btn" data-phone-reveal="${escapeHtml(it.file_path)}" title="Показать в папке">${icons.folderOpen(12)}</button>`,
              );
            }
            actionBtns.push(
              `<button type="button" class="phone-item-btn is-del" data-phone-remove="${escapeHtml(it.id)}" title="Убрать из ленты">${icons.close(12)}</button>`,
            );

            return `
              <div class="phone-item ${isPc ? 'is-from-pc' : 'is-from-phone'}">
                <span class="phone-item-icon is-${it.kind}">${itemKindIcon(it.kind)}</span>
                <div class="phone-item-body">
                  <div class="phone-item-title" title="${escapeHtml(mainText)}">${escapeHtml(mainText)}</div>
                  <div class="phone-item-meta">
                    <span class="phone-dir-badge ${isPc ? 'is-pc' : 'is-ph'}">${dirLabel}</span>
                    ${sizeStr ? `<span>${sizeStr}</span>` : ''}
                  </div>
                </div>
                <div class="phone-item-actions">
                  ${actionBtns.join('')}
                </div>
              </div>
            `;
          })
          .join('');

  return `
    <div class="tab-panel tab-phone" data-tab="phone">
      <div class="phone-left-col">
        <div class="phone-qr-panel">
          <div class="phone-panel-head">
            <span class="phone-panel-title">
              ${icons.smartphone(13)}
              <span>Подключение</span>
            </span>
            <span class="phone-srv-badge ${status.running ? 'is-online' : ''}">
              ${status.running ? 'В сети' : 'Выкл'}
            </span>
          </div>

          ${qrBlock}

          <div class="phone-srv-actions">
            <button
              type="button"
              id="btn-phone-toggle-srv"
              class="phone-srv-btn ${status.running ? 'is-stop' : 'is-start'}"
              ${busy ? 'disabled' : ''}
            >
              ${busy ? icons.loader(13) : icons.power(13)}
              <span>${status.running ? 'Остановить' : 'Запустить сервер'}</span>
            </button>
            <button
              type="button"
              id="btn-phone-open-dir"
              class="phone-mini-btn"
              title="Открыть папку приёма (${escapeHtml(status.receive_dir)})"
            >
              ${icons.folderOpen(13)}
            </button>
          </div>
          <div class="phone-lan-note">ПК и телефон в одной Wi-Fi сети</div>
        </div>
      </div>

      <div class="phone-right-col">
        <div class="phone-send-bar">
          <div class="phone-quick-btns">
            <button type="button" class="phone-chip-btn is-primary" id="btn-phone-send-files">
              ${icons.upload(12)}
              <span>Файлы / фото</span>
            </button>
            <button type="button" class="phone-chip-btn" id="btn-phone-send-clip" title="Отправить текст или ссылку из буфера обмена">
              ${icons.clipboardPaste(12)}
              <span>Из буфера</span>
            </button>
            <button type="button" class="phone-chip-btn" id="btn-phone-send-shelf" title="Отправить все файлы с Полки">
              ${icons.shelf(12)}
              <span>С Полки</span>
            </button>
            ${
              items.length > 0
                ? `<button type="button" class="phone-chip-btn is-clear" id="btn-phone-clear" title="Очистить ленту">${icons.trash(12)}</button>`
                : ''
            }
          </div>

          <div class="phone-text-row">
            <input
              type="text"
              id="phone-text-input"
              class="phone-text-input"
              value="${escapeHtml(draftText)}"
              placeholder="Отправить текст или ссылку на телефон…"
              autocomplete="off"
            />
            <button type="button" class="phone-send-btn" id="btn-phone-send-text" title="Отправить на телефон">
              ${icons.send(13)}
            </button>
          </div>
        </div>

        <div class="phone-feed-list" id="phone-feed-list">
          ${feedHtml}
        </div>
      </div>
    </div>
  `;
}
