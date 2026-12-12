import { tr } from '../../core/i18n';
import type { ShelfItem } from '../../core/types';
import { icons } from '../../ui/icons';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatBytes(bytes: number, isDir: boolean): string {
  if (isDir) return tr('Папка', 'Folder');
  if (bytes < 1024) return `${bytes} ${tr('Б', 'B')}`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} ${tr('КБ', 'KB')}`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} ${tr('МБ', 'MB')}`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} ${tr('ГБ', 'GB')}`;
}

// Отрисовывает вкладку «Полка» (временное хранилище файлов с drag-in и нативным drag-out)
export function renderShelfTab(items: ShelfItem[], dragHover: boolean): string {
  const countLabel =
    items.length === 0
      ? tr('Пусто', 'Empty')
      : items.length === 1
        ? tr('1 файл', '1 file')
        : tr(`${items.length} шт.`, `${items.length} items`);

  const bodyHtml =
    items.length === 0
      ? `
        <div class="shelf-empty ${dragHover ? 'is-drop-hover' : ''}" id="shelf-drop-zone">
          <div class="shelf-empty-icon">${icons.shelf(24)}</div>
          <div class="shelf-empty-title">
            ${dragHover ? tr('Отпустите файлы на Полку', 'Drop files onto the Shelf') : tr('Полка для файлов пуста', 'File shelf is empty')}
          </div>
          <div class="shelf-empty-sub">
            ${tr(
              'Перетащите сюда любые файлы или папки из Проводника — затем хватайте карточку и вытаскивайте её в Telegram, браузер или другое окно.',
              'Drag any files or folders here from Explorer — then grab a card and drop it into Telegram, a browser, or another app.',
            )}
          </div>
        </div>
      `
      : `
        <div class="shelf-grid ${dragHover ? 'is-drop-hover' : ''}" id="shelf-drop-zone">
          ${items
            .map((item) => {
              const visualHtml = item.thumbnail
                ? `<img class="shelf-thumb" src="${item.thumbnail}" alt="" draggable="false" />`
                : item.icon
                  ? `<img class="shelf-icon-img" src="${item.icon}" alt="" draggable="false" />`
                  : `<span class="shelf-icon-fallback">${item.is_dir ? icons.folder(20) : icons.fileText(20)}</span>`;

              return `
                <div
                  class="shelf-card"
                  data-shelf-id="${escapeHtml(item.id)}"
                  data-shelf-path="${escapeHtml(item.path)}"
                  title="${tr('Потяните в любое окно Windows · Двойной клик: открыть', 'Drag into any Windows window · Double-click: open')}"
                >
                  <div class="shelf-card-actions">
                    <button
                      type="button"
                      class="shelf-mini-btn"
                      data-shelf-copy="${escapeHtml(item.path)}"
                      title="${tr('Скопировать файл (Ctrl+V)', 'Copy file (Ctrl+V)')}"
                    >${icons.copy(11)}</button>
                    <button
                      type="button"
                      class="shelf-mini-btn"
                      data-shelf-reveal="${escapeHtml(item.path)}"
                      title="${tr('Показать в Проводнике', 'Reveal in Explorer')}"
                    >${icons.folderOpen(11)}</button>
                    <button
                      type="button"
                      class="shelf-mini-btn is-danger"
                      data-shelf-remove="${escapeHtml(item.id)}"
                      title="${tr('Убрать с полки', 'Remove from shelf')}"
                    >${icons.close(11)}</button>
                  </div>

                  <div class="shelf-card-visual">${visualHtml}</div>
                  <div class="shelf-card-name">${escapeHtml(item.name)}</div>
                  <div class="shelf-card-meta">${formatBytes(item.size_bytes, item.is_dir)}</div>
                </div>
              `;
            })
            .join('')}
        </div>
      `;

  return `
    <div class="tab-panel tab-shelf" data-tab="shelf">
      <div class="shelf-toolbar">
        <div class="shelf-title-group">
          <span class="shelf-badge">${countLabel}</span>
          <span class="shelf-tip">${tr('Тяните карточку прямо в нужное окно', 'Drag a card straight into any window')}</span>
        </div>

        <div class="shelf-toolbar-actions">
          ${
            items.length > 1
              ? `
                <button
                  type="button"
                  id="btn-shelf-drag-all"
                  class="shelf-tool-btn is-accent"
                  title="${tr('Зажмите и перетащите сразу все файлы с полки в нужное окно', 'Hold and drag all files from the shelf into a target window')}"
                >
                  ${icons.shelf(13)}
                  <span>${tr('Вытащить все', 'Drag all')} (${items.length})</span>
                </button>
              `
              : ''
          }
          <button
            type="button"
            id="btn-shelf-add"
            class="shelf-tool-btn"
            title="${tr('Выбрать файлы с диска', 'Pick files from disk')}"
          >
            ${icons.plus(13)}
            <span>${tr('Добавить', 'Add')}</span>
          </button>
          <button
            type="button"
            id="btn-shelf-clear"
            class="shelf-tool-btn is-danger"
            ${items.length === 0 ? 'disabled' : ''}
            title="${tr('Очистить полку (файлы на диске не удаляются)', 'Clear shelf (files on disk are not deleted)')}"
          >
            ${icons.trash(13)}
            <span>${tr('Очистить', 'Clear')}</span>
          </button>
        </div>
      </div>

      ${bodyHtml}
    </div>
  `;
}

export interface ShelfDragHandlers {
  onStartDrag: (paths: string[]) => void;
  onOpenFile: (path: string) => void;
}

// Подключает нативное вытаскивание файлов (pointerdown + сдвиг > 5px → OLE DoDragDrop)
export function bindShelfDragOut(
  root: HTMLElement,
  getAllPaths: () => string[],
  handlers: ShelfDragHandlers,
): void {
  let pending: { paths: string[]; startX: number; startY: number; triggered: boolean } | null = null;

  root.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    const target = event.target as HTMLElement;
    if (target.closest('.shelf-mini-btn')) return;

    const dragAllBtn = target.closest<HTMLElement>('#btn-shelf-drag-all');
    if (dragAllBtn) {
      const paths = getAllPaths();
      if (paths.length > 0) {
        pending = { paths, startX: event.clientX, startY: event.clientY, triggered: false };
      }
      return;
    }

    const card = target.closest<HTMLElement>('.shelf-card');
    if (card && card.dataset.shelfPath) {
      pending = {
        paths: [card.dataset.shelfPath],
        startX: event.clientX,
        startY: event.clientY,
        triggered: false,
      };
    }
  });

  root.addEventListener('pointermove', (event) => {
    if (!pending || pending.triggered) return;
    const dist = Math.hypot(event.clientX - pending.startX, event.clientY - pending.startY);
    if (dist > 5) {
      pending.triggered = true;
      const paths = pending.paths;
      pending = null;
      handlers.onStartDrag(paths);
    }
  });

  const clearPending = (): void => {
    pending = null;
  };
  window.addEventListener('pointerup', clearPending);
  window.addEventListener('pointercancel', clearPending);

  root.addEventListener('dblclick', (event) => {
    const target = event.target as HTMLElement;
    if (target.closest('.shelf-mini-btn')) return;
    const card = target.closest<HTMLElement>('.shelf-card');
    if (card && card.dataset.shelfPath) {
      handlers.onOpenFile(card.dataset.shelfPath);
    }
  });
}
