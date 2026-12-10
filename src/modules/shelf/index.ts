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
  if (isDir) return 'Папка';
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} ГБ`;
}

// Отрисовывает вкладку «Полка» (временное хранилище файлов с drag-in и нативным drag-out)
export function renderShelfTab(items: ShelfItem[], dragHover: boolean): string {
  const countLabel =
    items.length === 0
      ? 'Пусто'
      : items.length === 1
        ? '1 файл'
        : `${items.length} шт.`;

  const bodyHtml =
    items.length === 0
      ? `
        <div class="shelf-empty ${dragHover ? 'is-drop-hover' : ''}" id="shelf-drop-zone">
          <div class="shelf-empty-icon">${icons.shelf(24)}</div>
          <div class="shelf-empty-title">
            ${dragHover ? 'Отпустите файлы на Полку' : 'Полка для файлов пуста'}
          </div>
          <div class="shelf-empty-sub">
            Перетащите сюда любые файлы или папки из Проводника — затем хватайте карточку и вытаскивайте её в Telegram, браузер или другое окно.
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
                  title="Потяните в любое окно Windows · Двойной клик: открыть"
                >
                  <div class="shelf-card-actions">
                    <button
                      type="button"
                      class="shelf-mini-btn"
                      data-shelf-copy="${escapeHtml(item.path)}"
                      title="Скопировать файл (Ctrl+V)"
                    >${icons.copy(11)}</button>
                    <button
                      type="button"
                      class="shelf-mini-btn"
                      data-shelf-reveal="${escapeHtml(item.path)}"
                      title="Показать в Проводнике"
                    >${icons.folderOpen(11)}</button>
                    <button
                      type="button"
                      class="shelf-mini-btn is-danger"
                      data-shelf-remove="${escapeHtml(item.id)}"
                      title="Убрать с полки"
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
          <span class="shelf-tip">Тяните карточку прямо в нужное окно</span>
        </div>

        <div class="shelf-toolbar-actions">
          ${
            items.length > 1
              ? `
                <button
                  type="button"
                  id="btn-shelf-drag-all"
                  class="shelf-tool-btn is-accent"
                  title="Зажмите и перетащите сразу все файлы с полки в нужное окно"
                >
                  ${icons.shelf(13)}
                  <span>Вытащить все (${items.length})</span>
                </button>
              `
              : ''
          }
          <button
            type="button"
            id="btn-shelf-add"
            class="shelf-tool-btn"
            title="Выбрать файлы с диска"
          >
            ${icons.plus(13)}
            <span>Добавить</span>
          </button>
          <button
            type="button"
            id="btn-shelf-clear"
            class="shelf-tool-btn is-danger"
            ${items.length === 0 ? 'disabled' : ''}
            title="Очистить полку (файлы на диске не удаляются)"
          >
            ${icons.trash(13)}
            <span>Очистить</span>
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
