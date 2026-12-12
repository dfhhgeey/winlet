import { tr } from '../../core/i18n';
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
  if (bytes < 1024) return `${bytes} ${tr('Б', 'B')}`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} ${tr('КБ', 'KB')}`;
  const mb = kb / 1024;
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} ${tr('МБ', 'MB')}`;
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
        <div class="phone-qr-card" title="${tr('Наведите камеру телефона для подключения', 'Point your phone camera to connect')}">
          ${status.qr_svg}
        </div>
        <div class="phone-url-row">
          <span class="phone-url-text" title="${escapeHtml(status.url ?? '')}">${escapeHtml(`${status.lan_ip}:${status.port}`)}</span>
          <button type="button" class="phone-mini-btn" id="btn-phone-copy-url" title="${tr('Копировать адрес ссылки', 'Copy link URL')}">
            ${icons.copy(12)}
          </button>
        </div>
      `
      : `
        <div class="phone-qr-placeholder">
          <div class="phone-qr-icon">${icons.qr(36)}</div>
          <div class="phone-qr-hint">${tr('Нажмите «Запустить», чтобы показать QR-код для телефона', 'Click "Start server" to show the QR code for your phone')}</div>
        </div>
      `;

  const feedHtml =
    items.length === 0
      ? `
        <div class="phone-feed-empty">
          <span>${tr('Лента обмена пуста', 'Transfer feed is empty')}</span>
          <small>${tr('Отправьте файл, фото или текст с ПК или отсканируйте QR-код с телефона', 'Send a file, photo, or text from your PC or scan the QR code from your phone')}</small>
        </div>
      `
      : items
          .map((it) => {
            const isPc = it.direction === 'from_pc';
            const dirLabel = isPc ? tr('ПК → Телефон', 'PC → Phone') : tr('Телефон → ПК', 'Phone → PC');
            const sizeStr = formatBytes(it.size_bytes);
            const mainText = it.kind === 'text' || it.kind === 'link' ? it.text ?? it.name : it.name;

            const actionBtns: string[] = [];
            if (it.kind === 'text' || it.kind === 'link') {
              actionBtns.push(
                `<button type="button" class="phone-item-btn" data-phone-copy-text="${escapeHtml(it.text ?? '')}" title="${tr('Копировать в буфер', 'Copy to clipboard')}">${icons.copy(12)}</button>`,
              );
              if (it.kind === 'link' && it.text) {
                actionBtns.push(
                  `<button type="button" class="phone-item-btn" data-phone-open="${escapeHtml(it.text)}" title="${tr('Открыть ссылку', 'Open link')}">${icons.externalLink(12)}</button>`,
                );
              }
            } else if (it.file_path) {
              actionBtns.push(
                `<button type="button" class="phone-item-btn" data-phone-open="${escapeHtml(it.file_path)}" title="${tr('Открыть файл', 'Open file')}">${icons.externalLink(12)}</button>`,
              );
              actionBtns.push(
                `<button type="button" class="phone-item-btn" data-phone-reveal="${escapeHtml(it.file_path)}" title="${tr('Показать в папке', 'Show in folder')}">${icons.folderOpen(12)}</button>`,
              );
            }
            actionBtns.push(
              `<button type="button" class="phone-item-btn is-del" data-phone-remove="${escapeHtml(it.id)}" title="${tr('Убрать из ленты', 'Remove from feed')}">${icons.close(12)}</button>`,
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
              <span>${tr('Подключение', 'Connection')}</span>
            </span>
            <span class="phone-srv-badge ${status.running ? 'is-online' : ''}">
              ${status.running ? tr('В сети', 'Online') : tr('Выкл', 'Off')}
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
              <span>${status.running ? tr('Остановить', 'Stop') : tr('Запустить сервер', 'Start server')}</span>
            </button>
            <button
              type="button"
              id="btn-phone-open-dir"
              class="phone-mini-btn"
              title="${tr('Открыть папку приёма', 'Open downloads folder')} (${escapeHtml(status.receive_dir)})"
            >
              ${icons.folderOpen(13)}
            </button>
          </div>
          <div class="phone-lan-note">${tr('ПК и телефон в одной Wi-Fi сети', 'PC and phone on the same Wi-Fi network')}</div>
        </div>
      </div>

      <div class="phone-right-col">
        <div class="phone-send-bar">
          <div class="phone-quick-btns">
            <button type="button" class="phone-chip-btn is-primary" id="btn-phone-send-files">
              ${icons.upload(12)}
              <span>${tr('Файлы / фото', 'Files / photos')}</span>
            </button>
            <button type="button" class="phone-chip-btn" id="btn-phone-send-clip" title="${tr('Отправить текст или ссылку из буфера обмена', 'Send text or link from clipboard')}">
              ${icons.clipboardPaste(12)}
              <span>${tr('Из буфера', 'From clipboard')}</span>
            </button>
            <button type="button" class="phone-chip-btn" id="btn-phone-send-shelf" title="${tr('Отправить все файлы с Полки', 'Send all files from Shelf')}">
              ${icons.shelf(12)}
              <span>${tr('С Полки', 'From Shelf')}</span>
            </button>
            ${
              items.length > 0
                ? `<button type="button" class="phone-chip-btn is-clear" id="btn-phone-clear" title="${tr('Очистить ленту', 'Clear feed')}">${icons.trash(12)}</button>`
                : ''
            }
          </div>

          <div class="phone-text-row">
            <input
              type="text"
              id="phone-text-input"
              class="phone-text-input"
              value="${escapeHtml(draftText)}"
              placeholder="${tr('Отправить текст или ссылку на телефон…', 'Send text or link to phone…')}"
              autocomplete="off"
            />
            <button type="button" class="phone-send-btn" id="btn-phone-send-text" title="${tr('Отправить на телефон', 'Send to phone')}">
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
