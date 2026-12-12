import type { TabWidgetInstance, TabWidgetKind } from '../../core/types';

export const WIDGET_GRID_COLS = 2;
export const WIDGET_GRID_ROWS = 4;
export const WIDGET_GRID_TOTAL_CELLS = WIDGET_GRID_COLS * WIDGET_GRID_ROWS;

export function getDefaultWidgetDimensions(kind: TabWidgetKind): {
  cols: 1 | 2;
  rows: number;
} {
  switch (kind) {
    case 'player_full':
    case 'action_tiles':
      return { cols: 1, rows: 3 };
    case 'shortcuts_dock':
    case 'player_mini':
      return { cols: 2, rows: 1 };
    case 'weather_mini':
    case 'volume_mixer':
    case 'pc_monitor':
    case 'pinned_note':
    case 'todo_list':
    case 'habit_tracker':
    case 'tally_counter':
    case 'random_picker':
    case 'top_processes':
    case 'audio_outputs':
    case 'local_ports':
    case 'currency_rates':
    case 'shell_macros':
    case 'web_bookmarks':
    case 'steam_hub':
      return { cols: 1, rows: 2 };
    case 'quick_timers':
    case 'date_countdown':
    case 'eye_break':
    case 'power_timer':
    case 'cleanup_tool':
    case 'gpu_status':
    case 'pass_uuid_gen':
    case 'ambient_noise':
    default:
      return { cols: 1, rows: 1 };
  }
}

export function getWidgetCols(w: TabWidgetInstance): 1 | 2 {
  return w.span === 'full' ? 2 : 1;
}

export function getWidgetRows(w: TabWidgetInstance): number {
  const raw = typeof w.rows === 'number' && w.rows > 0 ? w.rows : getDefaultWidgetDimensions(w.kind).rows;
  return Math.max(1, Math.min(WIDGET_GRID_ROWS, Math.round(raw)));
}

export interface GridPlacement {
  col: number;
  row: number;
  cols: 1 | 2;
  rows: number;
}

export interface GridSimulationResult {
  fits: boolean;
  usedCells: number;
  totalCells: number;
  placements: Map<string, GridPlacement>;
}

// Проверяет размещение виджетов в строгой сетке 2×4 (grid-auto-flow: dense) без скролла
export function simulateWidgetGrid(widgets: TabWidgetInstance[]): GridSimulationResult {
  const occupied: boolean[][] = Array.from({ length: WIDGET_GRID_ROWS }, () =>
    Array.from({ length: WIDGET_GRID_COLS }, () => false),
  );
  const placements = new Map<string, GridPlacement>();
  let fits = true;
  let usedCells = 0;

  for (const w of widgets) {
    const cols = getWidgetCols(w);
    const rows = getWidgetRows(w);
    usedCells += cols * rows;

    let placed = false;
    for (let r = 0; r <= WIDGET_GRID_ROWS - rows && !placed; r++) {
      for (let c = 0; c <= WIDGET_GRID_COLS - cols && !placed; c++) {
        let free = true;
        for (let dr = 0; dr < rows && free; dr++) {
          for (let dc = 0; dc < cols && free; dc++) {
            if (occupied[r + dr][c + dc]) free = false;
          }
        }
        if (free) {
          for (let dr = 0; dr < rows; dr++) {
            for (let dc = 0; dc < cols; dc++) {
              occupied[r + dr][c + dc] = true;
            }
          }
          placements.set(w.id, { col: c + 1, row: r + 1, cols, rows });
          placed = true;
        }
      }
    }

    if (!placed) {
      fits = false;
    }
  }

  return {
    fits,
    usedCells: Math.min(WIDGET_GRID_TOTAL_CELLS, usedCells),
    totalCells: WIDGET_GRID_TOTAL_CELLS,
    placements,
  };
}

export function canAddWidgetToGrid(
  current: TabWidgetInstance[],
  candidate: TabWidgetInstance,
): boolean {
  return simulateWidgetGrid([...current, candidate]).fits;
}

export function canResizeWidgetInGrid(
  current: TabWidgetInstance[],
  widgetId: string,
  nextCols: 1 | 2,
  nextRows: number,
): boolean {
  const clampedRows = Math.max(1, Math.min(WIDGET_GRID_ROWS, Math.round(nextRows)));
  const next = current.map((w) =>
    w.id === widgetId
      ? { ...w, span: nextCols === 2 ? 'full' : 'half', rows: clampedRows }
      : w,
  );
  return simulateWidgetGrid(next).fits;
}
