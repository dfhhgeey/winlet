import { tr } from '../core/i18n';
import { DEFAULT_TABS_CONFIG } from '../core/ipc';
import type {
  AgentsSnapshotPayload,
  AppShortcut,
  ChatConfig,
  ChatStatusPayload,
  ClipboardConfig,
  ClipboardEntry,
  DiskInfo,
  LyricsPayload,
  MediaStatePayload,
  NotesData,
  PillWidgetsConfig,
  RecordingStatePayload,
  ScreenshotConfig,
  ShelfItem,
  SystemStatsPayload,
  TabId,
  TabsConfig,
  TabWidgetInstance,
  TimerEntry,
  VolumePayload,
  WeatherConfig,
  WeatherPayload,
} from '../core/types';
import { renderAgentsTab } from '../modules/agents';
import { renderCalendarTab } from '../modules/calendar';
import { renderChatTab, type ChatUiState } from '../modules/chat';
import { renderClipboardTab, type ClipboardUiState } from '../modules/clipboard';
import { renderControlTab, type ControlUiState } from '../modules/control';
import type { CoverPalette } from '../modules/media/color';
import { renderNotesTab, type NotesUiState } from '../modules/notes';
import { renderPhoneTab, type PhoneUiState } from '../modules/phone';
import { renderShelfTab } from '../modules/shelf';
import { renderTextToolsTab, type TextToolsUiState } from '../modules/text-tools';
import { renderWeatherTab, type WeatherUiState } from '../modules/weather';
import {
  renderComposableTab,
  type ExtraWidgetsRuntime,
  type EyeBreakRuntimeState,
  type RandomPickerRuntimeState,
  type SystemWidgetsRuntime,
} from '../modules/widgets';
import { icons } from './icons';

export interface TabDefinition {
  id: TabId;
  label: string;
  icon: string;
  isCustom?: boolean;
}

export function getTabs(): TabDefinition[] {
  return [
    { id: 'home', label: tr('Главная', 'Home'), icon: icons.home(12) },
    { id: 'weather', label: tr('Погода', 'Weather'), icon: icons.weather(12) },
    { id: 'chat', label: tr('Чат', 'Chat'), icon: icons.chat(12) },
    { id: 'clipboard', label: tr('Буфер', 'Clipboard'), icon: icons.clipboard(12) },
    { id: 'text', label: tr('Текст', 'Text'), icon: icons.text(12) },
    { id: 'shelf', label: tr('Полка', 'Shelf'), icon: icons.shelf(12) },
    { id: 'notes', label: tr('Заметки', 'Notes'), icon: icons.notes(12) },
    { id: 'calendar', label: tr('Календарь', 'Calendar'), icon: icons.calendar(12) },
    { id: 'control', label: tr('Управление', 'Control'), icon: icons.sliders(12) },
    { id: 'phone', label: tr('Телефон', 'Phone'), icon: icons.smartphone(12) },
  ];
}

export const TABS: TabDefinition[] = getTabs();

export function getCustomTabIcons(): Array<{ id: string; label: string; render: (s?: number) => string }> {
  return [
    { id: 'sparkles', label: tr('Звёзды', 'Sparkles'), render: (s = 13) => icons.sparkles(s) },
    { id: 'folder', label: tr('Папка', 'Folder'), render: (s = 13) => icons.folder(s) },
    { id: 'gamepad', label: tr('Игры', 'Games'), render: (s = 13) => icons.gamepad(s) },
    { id: 'terminal', label: tr('Код', 'Code'), render: (s = 13) => icons.terminal(s) },
    { id: 'activity', label: tr('Монитор', 'Monitor'), render: (s = 13) => icons.activity(s) },
    { id: 'clock', label: tr('Таймер', 'Timer'), render: (s = 13) => icons.clock(s) },
    { id: 'music', label: tr('Музыка', 'Music'), render: (s = 13) => icons.music(s) },
    { id: 'sliders', label: tr('Пульт', 'Controls'), render: (s = 13) => icons.sliders(s) },
    { id: 'bot', label: tr('Бот', 'Bot'), render: (s = 13) => icons.bot(s) },
    { id: 'palette', label: tr('Палитра', 'Palette'), render: (s = 13) => icons.palette(s) },
  ];
}

export const CUSTOM_TAB_ICONS = getCustomTabIcons();

export function getCustomTabIconSvg(iconId: string, size = 12): string {
  const found = getCustomTabIcons().find((item) => item.id === iconId);
  return found ? found.render(size) : icons.sparkles(size);
}

// Возвращает итоговый упорядоченный список видимых вкладок для шапки острова
export function getVisibleTabs(tabsCfg?: TabsConfig): TabDefinition[] {
  const cfg = tabsCfg || DEFAULT_TABS_CONFIG;
  const hidden = new Set(cfg.hidden_tabs || []);
  const byId = new Map<string, TabDefinition>();
  const tabsList = getTabs();
  for (const t of tabsList) {
    byId.set(t.id, t);
  }
  for (const ct of cfg.custom_tabs || []) {
    byId.set(ct.id, {
      id: ct.id,
      label: ct.label || tr('Вкладка', 'Tab'),
      icon: getCustomTabIconSvg(ct.icon, 12),
      isCustom: true,
    });
  }

  const orderedIds: string[] = [];
  for (const id of cfg.order || []) {
    if (byId.has(id) && !orderedIds.includes(id)) {
      orderedIds.push(id);
    }
  }
  for (const id of byId.keys()) {
    if (!orderedIds.includes(id)) {
      orderedIds.push(id);
    }
  }

  const visible = orderedIds.filter((id) => !hidden.has(id)).map((id) => byId.get(id)!);
  return visible.length > 0 ? visible : [tabsList[0]];
}

// Возвращает список виджетов для «Главной» или пользовательской вкладки (иначе null)
export function getWidgetsForTab(
  tabId: TabId,
  tabsCfg?: TabsConfig,
): TabWidgetInstance[] | null {
  const cfg = tabsCfg || DEFAULT_TABS_CONFIG;
  if (tabId === 'home') {
    return Array.isArray(cfg.home_widgets)
      ? cfg.home_widgets
      : DEFAULT_TABS_CONFIG.home_widgets;
  }
  const custom = (cfg.custom_tabs || []).find((c) => c.id === tabId);
  return custom ? custom.widgets || [] : null;
}

export interface TabsRenderContext {
  stats: SystemStatsPayload;
  pill: PillWidgetsConfig;
  media: MediaStatePayload;
  volume: VolumePayload;
  lyrics: LyricsPayload | null;
  palette: CoverPalette;
  shortcuts: AppShortcut[];
  fileDragHover: boolean;
  weather: WeatherPayload | null;
  weatherConfig: WeatherConfig;
  weatherUi: WeatherUiState;
  clipboard: ClipboardEntry[];
  clipboardConfig: ClipboardConfig;
  clipboardUi: ClipboardUiState;
  screenshotConfig: ScreenshotConfig;
  textToolsUi: TextToolsUiState;
  chatConfig: ChatConfig;
  chatUi: ChatUiState;
  calendarUrl: string;
  calendarStatus?: ChatStatusPayload;
  recording: RecordingStatePayload;
  shelfItems: ShelfItem[];
  shelfDragHover: boolean;
  notesData: NotesData;
  notesUi: NotesUiState;
  timers: TimerEntry[];
  controlUi: ControlUiState;
  phoneUi: PhoneUiState;
  agentsSnap: AgentsSnapshotPayload;
  tabsConfig?: TabsConfig;
  disks: DiskInfo[];
  countdownEditingIds?: Set<string>;
  eyeBreakStates?: Map<string, EyeBreakRuntimeState>;
  randomResults?: Map<string, RandomPickerRuntimeState>;
  systemWidgets?: SystemWidgetsRuntime;
  extraWidgets?: ExtraWidgetsRuntime;
}

// Формирует HTML содержимого для каждой вкладки
export function renderTabBody(tabId: TabId, ctx: TabsRenderContext): string {
  const customOrHomeWidgets = getWidgetsForTab(tabId, ctx.tabsConfig);
  if (customOrHomeWidgets !== null) {
    const visibleTabIds = getVisibleTabs(ctx.tabsConfig).map((t) => t.id);
    return renderComposableTab({
      tabId,
      widgets: customOrHomeWidgets,
      stats: ctx.stats,
      media: ctx.media,
      volume: ctx.volume,
      lyrics: ctx.lyrics,
      palette: ctx.palette,
      shortcuts: ctx.shortcuts,
      fileDragHover: ctx.fileDragHover,
      weather: ctx.weather,
      recording: ctx.recording,
      notesData: ctx.notesData,
      timers: ctx.timers,
      controlSnapshot: ctx.controlUi.snapshot,
      disks: ctx.disks,
      visibleTabIds,
      countdownEditingIds: ctx.countdownEditingIds,
      eyeBreakStates: ctx.eyeBreakStates,
      randomResults: ctx.randomResults,
      systemWidgets: ctx.systemWidgets,
      extraWidgets: ctx.extraWidgets,
      pillConfig: ctx.pill,
    });
  }

  switch (tabId) {
    case 'weather':
      return `<div id="weather-tab-slot" class="weather-tab-slot">${renderWeatherTab(ctx.weather, ctx.weatherConfig, ctx.weatherUi)}</div>`;
    case 'chat':
      return `<div id="chat-tab-slot" class="chat-tab-slot">${renderChatTab(ctx.chatConfig, ctx.chatUi)}</div>`;
    case 'clipboard':
      return `<div id="clipboard-tab-slot" class="clipboard-tab-slot">${renderClipboardTab(ctx.clipboard, ctx.clipboardConfig, ctx.clipboardUi)}</div>`;
    case 'text':
      return `<div id="text-tab-slot" class="text-tab-slot">${renderTextToolsTab(ctx.textToolsUi)}</div>`;
    case 'shelf':
      return `<div id="shelf-tab-slot" class="shelf-tab-slot">${renderShelfTab(ctx.shelfItems, ctx.shelfDragHover)}</div>`;
    case 'notes':
      return `<div id="notes-tab-slot" class="notes-tab-slot">${renderNotesTab(ctx.notesData, ctx.notesUi, ctx.timers)}</div>`;
    case 'calendar':
      return `<div id="calendar-tab-slot" class="chat-tab-slot">${renderCalendarTab(ctx.calendarUrl, ctx.calendarStatus)}</div>`;
    case 'control':
      return `<div id="control-tab-slot" class="control-tab-slot">${renderControlTab(ctx.controlUi, ctx.volume)}</div>`;
    case 'phone':
      return `<div id="phone-tab-slot" class="phone-tab-slot">${renderPhoneTab(ctx.phoneUi)}</div>`;
    case 'agents':
      return `<div id="agents-tab-slot" class="agents-tab-slot">${renderAgentsTab(ctx.agentsSnap)}</div>`;
    default:
      return '';
  }
}
