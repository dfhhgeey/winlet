import { tr } from '../../core/i18n';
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

export function getActionTiles(): ActionTileDef[] {
  return [
    { id: 'region', label: tr('Область', 'Region'), icon: icons.crop(15), ready: true },
    { id: 'fullscreen', label: tr('Весь экран', 'Full screen'), icon: icons.monitor(15), ready: true },
    { id: 'qr', label: tr('QR-код', 'QR Code'), icon: icons.qr(15), ready: true },
    { id: 'ocr', label: tr('Текст с экрана', 'Screen OCR'), icon: icons.scanText(15), ready: true },
    { id: 'picker', label: tr('Пипетка', 'Eyedropper'), icon: icons.pipette(15), ready: true },
    { id: 'record', label: tr('Запись экрана', 'Record screen'), icon: icons.video(15), ready: true },
    { id: 'voice', label: tr('Голос в текст', 'Voice typing'), icon: icons.mic(15), ready: true },
    { id: 'terminal', label: tr('Терминал', 'Terminal'), icon: icons.terminal(15), ready: true },
  ];
}

export const ACTION_TILES: ActionTileDef[] = getActionTiles();

export function getActionTileCatalog(): Array<{ id: ActionTileId; label: string }> {
  return getActionTiles().map((t) => ({ id: t.id, label: t.label }));
}

export const ACTION_TILE_CATALOG: Array<{ id: ActionTileId; label: string }> = ACTION_TILES.map(
  (t) => ({ id: t.id, label: t.label }),
);

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Рендерит сетку быстрых плиток-действий (все 8 или выбранные в Конструкторе)
export function renderActionTiles(
  recording?: RecordingStatePayload,
  allowedIds?: ActionTileId[],
): string {
  const isRec = Boolean(recording?.recording);
  const filterSet =
    allowedIds && allowedIds.length > 0 ? new Set<ActionTileId>(allowedIds) : null;
  const allTiles = getActionTiles();
  const visibleTiles = filterSet
    ? allTiles.filter((t) => filterSet.has(t.id))
    : allTiles;
  const tilesHtml = visibleTiles.map((tile) => {
    const recActive = tile.id === 'record' && isRec;
    const label = recActive
      ? `${tr('Стоп', 'Stop')} · ${formatRecDuration(recording?.elapsed_sec ?? 0)}`
      : tile.label;
    const icon = recActive ? '<span class="rec-live-dot"></span>' : tile.icon;
    const title = recActive
      ? tr('Нажмите, чтобы остановить запись и сохранить MP4', 'Click to stop recording and save MP4')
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

// Рендерит ряд закреплённых ярлыков приложений с кнопкой «+» (общий или тематический док виджета)
export function renderShortcutsDock(
  shortcuts: AppShortcut[],
  isDragHover = false,
  customDockWidgetId?: string,
): string {
  const isCustom = Boolean(customDockWidgetId);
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
          title="${escapeHtml(sc.name)} — ${tr('ЛКМ: запуск · Перетащить: порядок · ПКМ: удалить', 'Click: launch · Drag: reorder · Right-click: remove')}"
        >
          <span class="shortcut-icon-box">${imgHtml}</span>
          <span class="shortcut-name">${escapeHtml(sc.name)}</span>
        </button>
      `;
    })
    .join('');

  const hintHtml =
    shortcuts.length === 0
      ? `<span class="shortcuts-empty-hint">${isCustom ? tr('Нажмите «+», чтобы добавить ярлыки в эту полку', 'Click “+” to add shortcuts to this dock') : tr('Перетащите .exe или .lnk сюда', 'Drop .exe or .lnk here')}</span>`
      : '';

  return `
    <div
      class="shortcuts-dock ${isDragHover ? 'is-drop-hover' : ''}"
      ${isCustom ? `data-custom-dock-id="${escapeHtml(customDockWidgetId || '')}"` : 'id="shortcuts-dock"'}
    >
      <div class="shortcuts-list" ${isCustom ? '' : 'id="shortcuts-list"'}>
        ${itemsHtml}
        ${hintHtml}
      </div>
      <button
        type="button"
        class="shortcut-add-btn"
        ${isCustom ? `data-custom-dock-add="${escapeHtml(customDockWidgetId || '')}"` : 'id="btn-add-shortcut"'}
        title="${tr('Добавить приложение (.exe / .lnk)', 'Add application (.exe / .lnk)')}"
      >
        ${icons.plus(16)}
      </button>
    </div>
  `;
}

export interface ShortcutsDockHandlers {
  onLaunch: (path: string) => void;
  onRemove: (id: string, customDockId?: string) => void;
  onReorder: (orderedIds: string[], customDockId?: string) => void;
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
    const customDockId = btn.closest<HTMLElement>('[data-custom-dock-id]')?.dataset.customDockId;
    if (id) {
      handlers.onRemove(id, customDockId);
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

    const list = dragState.btn.closest<HTMLElement>('.shortcuts-list');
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
      const list = btn.closest<HTMLElement>('.shortcuts-list');
      if (!list) return;
      const customDockId = list.closest<HTMLElement>('[data-custom-dock-id]')?.dataset.customDockId;
      const orderedIds = Array.from(
        list.querySelectorAll<HTMLButtonElement>('.shortcut-item'),
      )
        .map((el) => el.dataset.shortcutId || '')
        .filter(Boolean);
      if (orderedIds.length > 0) {
        handlers.onReorder(orderedIds, customDockId);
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
