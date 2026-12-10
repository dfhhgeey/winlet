import type { AppShortcut, RecordingStatePayload } from '../../core/types';
import { icons } from '../../ui/icons';
import { formatRecDuration } from '../stats';

export type ActionTileId =
  | 'region'
  | 'fullscreen'
  | 'qr'
  | 'ocr'
  | 'picker'
  | 'record'
  | 'voice'
  | 'terminal';

interface ActionTileDef {
  id: ActionTileId;
  label: string;
  icon: string;
  wide?: boolean;
  ready: boolean;
}

const ACTION_TILES: ActionTileDef[] = [
  { id: 'region', label: 'Область', icon: icons.crop(15), ready: true },
  { id: 'fullscreen', label: 'Весь экран', icon: icons.monitor(15), ready: true },
  { id: 'qr', label: 'QR-код', icon: icons.qr(15), ready: true },
  { id: 'ocr', label: 'Текст с экрана', icon: icons.scanText(15), ready: true },
  { id: 'picker', label: 'Пипетка', icon: icons.pipette(15), ready: true },
  { id: 'record', label: 'Запись экрана', icon: icons.video(15), ready: true },
  { id: 'voice', label: 'Голос в текст', icon: icons.mic(15), ready: true },
  { id: 'terminal', label: 'Терминал', icon: icons.terminal(15), ready: true },
];

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Рендерит сетку из 7 быстрых плиток-действий справа от плеера
export function renderActionTiles(recording?: RecordingStatePayload): string {
  const isRec = Boolean(recording?.recording);
  const tilesHtml = ACTION_TILES.map((tile) => {
    const recActive = tile.id === 'record' && isRec;
    const label = recActive
      ? `Стоп · ${formatRecDuration(recording?.elapsed_sec ?? 0)}`
      : tile.label;
    const icon = recActive ? '<span class="rec-live-dot"></span>' : tile.icon;
    const title = recActive
      ? 'Нажмите, чтобы остановить запись и сохранить MP4'
      : tile.label;

    return `
      <button
        type="button"
        class="action-tile ${tile.wide ? 'is-wide' : ''} ${tile.ready ? 'is-ready' : 'is-stub'} ${recActive ? 'is-recording' : ''}"
        data-action-tile="${tile.id}"
        title="${title}"
      >
        <span class="action-tile-icon">${icon}</span>
        <span class="action-tile-label">${label}</span>
      </button>
    `;
  }).join('');

  return `<div class="action-tiles-grid">${tilesHtml}</div>`;
}

// Рендерит нижний ряд закреплённых ярлыков приложений с кнопкой «+»
export function renderShortcutsDock(
  shortcuts: AppShortcut[],
  isDragHover = false,
): string {
  const itemsHtml = shortcuts
    .map((sc) => {
      const imgHtml = sc.icon
        ? `<img class="shortcut-icon-img" src="${sc.icon}" alt="" draggable="false" />`
        : `<span class="shortcut-icon-fallback">${icons.appFallback(17)}</span>`;

      return `
        <button
          type="button"
          class="shortcut-item"
          data-shortcut-id="${escapeHtml(sc.id)}"
          data-shortcut-path="${escapeHtml(sc.path)}"
          title="${escapeHtml(sc.name)} — ЛКМ: запуск · Перетащить: порядок · ПКМ: удалить"
        >
          <span class="shortcut-icon-box">${imgHtml}</span>
          <span class="shortcut-name">${escapeHtml(sc.name)}</span>
        </button>
      `;
    })
    .join('');

  const hintHtml =
    shortcuts.length === 0
      ? '<span class="shortcuts-empty-hint">Перетащите .exe или .lnk сюда</span>'
      : '';

  return `
    <div class="shortcuts-dock ${isDragHover ? 'is-drop-hover' : ''}" id="shortcuts-dock">
      <div class="shortcuts-list" id="shortcuts-list">
        ${itemsHtml}
        ${hintHtml}
      </div>
      <button
        type="button"
        class="shortcut-add-btn"
        id="btn-add-shortcut"
        title="Добавить приложение (.exe / .lnk)"
      >
        ${icons.plus(16)}
      </button>
    </div>
  `;
}

export interface ShortcutsDockHandlers {
  onLaunch: (path: string) => void;
  onRemove: (id: string) => void;
  onReorder: (orderedIds: string[]) => void;
}

// Подключает перетаскивание порядка иконок, запуск по клику и удаление по ПКМ
export function bindShortcutsDockInteractions(
  dockRoot: HTMLElement,
  handlers: ShortcutsDockHandlers,
): void {
  let dragState: {
    btn: HTMLButtonElement;
    startX: number;
    dragging: boolean;
  } | null = null;

  dockRoot.addEventListener('contextmenu', (event) => {
    const btn = (event.target as HTMLElement).closest<HTMLButtonElement>('.shortcut-item');
    if (!btn) return;
    event.preventDefault();
    const id = btn.dataset.shortcutId;
    if (id) {
      handlers.onRemove(id);
    }
  });

  dockRoot.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    const btn = (event.target as HTMLElement).closest<HTMLButtonElement>('.shortcut-item');
    if (!btn) return;

    dragState = {
      btn,
      startX: event.clientX,
      dragging: false,
    };
    btn.setPointerCapture(event.pointerId);
  });

  dockRoot.addEventListener('pointermove', (event) => {
    if (!dragState) return;
    const dx = event.clientX - dragState.startX;

    if (!dragState.dragging && Math.abs(dx) > 6) {
      dragState.dragging = true;
      dragState.btn.classList.add('is-dragging');
    }

    if (!dragState.dragging) return;

    const list = dockRoot.querySelector<HTMLElement>('#shortcuts-list');
    if (!list) return;

    const items = Array.from(list.querySelectorAll<HTMLButtonElement>('.shortcut-item'));
    for (const item of items) {
      if (item === dragState.btn) continue;
      const rect = item.getBoundingClientRect();
      const midX = rect.left + rect.width / 2;
      const draggingIdx = items.indexOf(dragState.btn);
      const targetIdx = items.indexOf(item);

      if (draggingIdx < targetIdx && event.clientX > midX) {
        list.insertBefore(dragState.btn, item.nextSibling);
        break;
      } else if (draggingIdx > targetIdx && event.clientX < midX) {
        list.insertBefore(dragState.btn, item);
        break;
      }
    }
  });

  const finishPointer = (event: PointerEvent, cancelled: boolean): void => {
    if (!dragState) return;
    const { btn, dragging } = dragState;
    dragState = null;

    btn.classList.remove('is-dragging');
    try {
      if (btn.hasPointerCapture(event.pointerId)) {
        btn.releasePointerCapture(event.pointerId);
      }
    } catch {
      // Безопасно игнорируем
    }

    if (cancelled) return;

    if (dragging) {
      const list = dockRoot.querySelector<HTMLElement>('#shortcuts-list');
      if (!list) return;
      const orderedIds = Array.from(
        list.querySelectorAll<HTMLButtonElement>('.shortcut-item'),
      )
        .map((el) => el.dataset.shortcutId || '')
        .filter(Boolean);
      if (orderedIds.length > 0) {
        handlers.onReorder(orderedIds);
      }
    } else {
      const path = btn.dataset.shortcutPath;
      if (path) {
        handlers.onLaunch(path);
      }
    }
  };

  dockRoot.addEventListener('pointerup', (e) => finishPointer(e, false));
  dockRoot.addEventListener('pointercancel', (e) => finishPointer(e, true));
}
