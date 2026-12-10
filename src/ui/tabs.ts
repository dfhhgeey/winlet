import type {
  AgentsSnapshotPayload,
  AppShortcut,
  ChatConfig,
  ClipboardConfig,
  ClipboardEntry,
  LyricsPayload,
  MediaStatePayload,
  NotesData,
  PillWidgetsConfig,
  RecordingStatePayload,
  ScreenshotConfig,
  ShelfItem,
  SystemStatsPayload,
  TabId,
  TimerEntry,
  VolumePayload,
  WeatherConfig,
  WeatherPayload,
} from '../core/types';
import { renderAgentsTab } from '../modules/agents';
import { renderChatTab, type ChatUiState } from '../modules/chat';
import { renderClipboardTab, type ClipboardUiState } from '../modules/clipboard';
import { renderControlTab, type ControlUiState } from '../modules/control';
import { renderActionTiles, renderShortcutsDock } from '../modules/launcher';
import { renderHomePlayer } from '../modules/media';
import type { CoverPalette } from '../modules/media/color';
import { renderNotesTab, type NotesUiState } from '../modules/notes';
import { renderPhoneTab, type PhoneUiState } from '../modules/phone';
import { renderShelfTab } from '../modules/shelf';
import { renderTextToolsTab, type TextToolsUiState } from '../modules/text-tools';
import { renderWeatherTab, type WeatherUiState } from '../modules/weather';
import { icons } from './icons';

export interface TabDefinition {
  id: TabId;
  label: string;
  icon: string;
}

export const TABS: TabDefinition[] = [
  { id: 'home', label: 'Главная', icon: icons.home(12) },
  { id: 'weather', label: 'Погода', icon: icons.weather(12) },
  { id: 'chat', label: 'Чат', icon: icons.chat(12) },
  { id: 'clipboard', label: 'Буфер', icon: icons.clipboard(12) },
  { id: 'text', label: 'Текст', icon: icons.text(12) },
  { id: 'shelf', label: 'Полка', icon: icons.shelf(12) },
  { id: 'notes', label: 'Заметки', icon: icons.notes(12) },
  { id: 'control', label: 'Управление', icon: icons.sliders(12) },
  { id: 'phone', label: 'Телефон', icon: icons.smartphone(12) },
];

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
  recording: RecordingStatePayload;
  shelfItems: ShelfItem[];
  shelfDragHover: boolean;
  notesData: NotesData;
  notesUi: NotesUiState;
  timers: TimerEntry[];
  controlUi: ControlUiState;
  phoneUi: PhoneUiState;
  agentsSnap: AgentsSnapshotPayload;
}

// Формирует HTML содержимого для каждой вкладки
export function renderTabBody(tabId: TabId, ctx: TabsRenderContext): string {
  switch (tabId) {
    case 'home':
      return `
        <div class="tab-panel tab-home" data-tab="home">
          <div class="home-top-split">
            <div id="home-player-slot" class="home-player-slot">
              ${renderHomePlayer(ctx.media, ctx.volume, ctx.lyrics, ctx.palette)}
            </div>
            <div id="home-tiles-slot" class="home-tiles-slot">
              ${renderActionTiles(ctx.recording)}
            </div>
          </div>
          <div id="home-shortcuts-slot" class="home-shortcuts-slot">
            ${renderShortcutsDock(ctx.shortcuts, ctx.fileDragHover)}
          </div>
        </div>
      `;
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
    case 'control':
      return `<div id="control-tab-slot" class="control-tab-slot">${renderControlTab(ctx.controlUi, ctx.volume)}</div>`;
    case 'phone':
      return `<div id="phone-tab-slot" class="phone-tab-slot">${renderPhoneTab(ctx.phoneUi)}</div>`;
    case 'agents':
      return `<div id="agents-tab-slot" class="agents-tab-slot">${renderAgentsTab(ctx.agentsSnap)}</div>`;
  }
}
